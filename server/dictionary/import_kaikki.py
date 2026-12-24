#!/usr/bin/env python3
"""Reproducible offline importer for Kaikki English-Wiktionary German data.

Accepts either the pinned German extract (`kaikki.org-dictionary-German.jsonl.gz`)
or the full multi-language raw export (`raw-wiktextract-data.jsonl.gz`) and
filters strictly to `lang_code == "de"`.

Produces deterministic, normalized, read-only gzipped JSON range shards and a
checksummed `manifest.json` suitable for server-side case-sensitive lookup.
No network requests are made by this script.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import math
import os
import re
import shutil
import sys
import tempfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

SCHEMA_VERSION = 1
MAX_WORD_LEN = 120
MAX_SENSES = 8
MAX_PLURALS = 3
MAX_GLOSS_LEN = 220
DEFAULT_SHARDS = 128

SKIP_FORM_TAGS = frozenset({"table-tags", "inflection-template", "class", "auxiliary"})
NOISE_WORDS = frozenset({"-", "—", "–", ""})
CTRL_OR_BIDI_RE = re.compile(r"[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]")
WHITESPACE_RE = re.compile(r"\s+")

VALID_POS = frozenset({
    "noun", "verb", "adj", "adv", "pron", "prep", "conj", "det", "article",
    "num", "intj", "particle", "contraction", "name", "phrase", "prep_phrase",
    "proverb", "prefix", "suffix", "infix", "interfix", "circumfix",
    "circumpos", "postp", "character", "symbol", "abbrev", "punct",
})


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def open_jsonl(path: Path):
    if path.suffix == ".gz":
        return gzip.open(path, "rt", encoding="utf-8")
    return path.open("rt", encoding="utf-8")


def normalize_token(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    text = unicodedata.normalize("NFC", value).strip()
    if not text or len(text) > MAX_WORD_LEN or text in NOISE_WORDS:
        return None
    if CTRL_OR_BIDI_RE.search(text):
        return None
    return text


def clean_gloss(value: object) -> str:
    if not isinstance(value, str):
        return ""
    text = unicodedata.normalize("NFC", value)
    text = CTRL_OR_BIDI_RE.sub("", text)
    text = WHITESPACE_RE.sub(" ", text).strip()
    if len(text) > MAX_GLOSS_LEN:
        text = text[: MAX_GLOSS_LEN - 1].rstrip() + "…"
    return text


def extract_gender(obj: dict, senses: list[dict]) -> list[str]:
    tags = {t for s in senses for t in (s.get("tags") or []) if isinstance(t, str)}
    genders: list[str] = []
    if "masculine" in tags:
        genders.append("m")
    if "feminine" in tags:
        genders.append("f")
    if "neuter" in tags:
        genders.append("n")
    if not genders:
        for ht in obj.get("head_templates") or []:
            if not isinstance(ht, dict):
                continue
            args = ht.get("args") or {}
            raw_g = args.get("1") or args.get("g") or ""
            if isinstance(raw_g, str):
                head = raw_g.split(",")[0].split(".")[0].strip()
                if head in ("m", "f", "n"):
                    genders.append(head)
                elif head == "mf":
                    genders.extend(["m", "f"])
    return sorted(set(genders))


def extract_plural(forms: list[dict], senses: list[dict]) -> list[str]:
    sense_tags = {t for s in senses for t in (s.get("tags") or []) if isinstance(t, str)}
    plurals: list[str] = []
    for f in forms:
        if not isinstance(f, dict):
            continue
        ft = f.get("tags") or []
        if "plural" in ft and "nominative" in ft and "definite" in ft:
            val = normalize_token(f.get("form"))
            if val and val not in plurals:
                plurals.append(val)
    if not plurals:
        for f in forms:
            if not isinstance(f, dict):
                continue
            ft = f.get("tags") or []
            if ft == ["plural"] or (
                "plural" in ft
                and not any(
                    k in ft
                    for k in ("nominative", "genitive", "dative", "accusative", "indefinite")
                )
            ):
                val = normalize_token(f.get("form"))
                if val and val not in plurals:
                    plurals.append(val)
    if not plurals and "no-plural" in sense_tags:
        return []
    return plurals[:MAX_PLURALS]


def make_entry_id(shard_idx: int, word: str, pos: str, ety: str, disambig: int) -> str:
    digest = hashlib.sha256(f"{word}\0{pos}\0{ety}\0{disambig}".encode("utf-8")).hexdigest()[:14]
    return f"de_{shard_idx:02x}{digest}"


def make_sense_id(entry_id: str, raw_id: str, idx: int, gloss: str) -> str:
    digest = hashlib.sha256(f"{entry_id}\0{raw_id}\0{idx}\0{gloss}".encode("utf-8")).hexdigest()[:16]
    return f"ds_{digest}"


def write_gz_json(path: Path, payload: object) -> tuple[int, int, str]:
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz = gzip.compress(raw, compresslevel=6, mtime=0)
    path.write_bytes(gz)
    return len(raw), len(gz), sha256_bytes(gz)


def build_dictionary(
    input_path: Path,
    out_dir: Path,
    source_meta: dict,
    expected_sha256: str | None,
    shard_count: int,
) -> dict:
    if not input_path.is_file():
        raise FileNotFoundError(f"Input file not found: {input_path}")
    if shard_count < 1 or shard_count > 256:
        raise ValueError("shard_count must be between 1 and 256")

    actual_sha256 = sha256_file(input_path)
    if expected_sha256 and actual_sha256 != expected_sha256:
        raise ValueError(
            f"SHA-256 mismatch: expected {expected_sha256}, got {actual_sha256}"
        )

    source_lines = 0
    german_records = 0
    skipped_no_sense = 0
    skipped_invalid = 0

    raw_entries: list[dict] = []
    # Map (word, pos, ety) -> running count for deterministic disambiguation
    key_counts: Counter[tuple[str, str, str]] = Counter()
    # Priority 1: forms[] on the entry itself, tracked by temporary entry index
    forms_from_entry: dict[str, set[int]] = defaultdict(set)
    # Priority 2: explicit form_of records, resolved after all entries are collected
    form_of_raw: list[tuple[str, str, str]] = []

    with open_jsonl(input_path) as fh:
        for line in fh:
            source_lines += 1
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid JSON at line {source_lines}") from exc
            if not isinstance(obj, dict) or obj.get("lang_code") != "de":
                continue
            german_records += 1

            word = normalize_token(obj.get("word"))
            if not word:
                skipped_invalid += 1
                continue

            pos_raw = obj.get("pos")
            pos = pos_raw.strip().lower() if isinstance(pos_raw, str) else "unknown"
            if pos not in VALID_POS:
                pos = "other"

            senses = obj.get("senses") if isinstance(obj.get("senses"), list) else []
            forms = obj.get("forms") if isinstance(obj.get("forms"), list) else []

            lex_senses: list[tuple[str, str]] = []
            seen_glosses: set[str] = set()
            saw_form_of = False
            for s in senses:
                if not isinstance(s, dict):
                    continue
                fo_list = s.get("form_of")
                if isinstance(fo_list, list) and fo_list:
                    saw_form_of = True
                    for fo in fo_list:
                        if not isinstance(fo, dict):
                            continue
                        target = normalize_token(fo.get("word"))
                        if target and target != word:
                            form_of_raw.append((word, target, pos))
                    continue
                gl_list = s.get("glosses")
                if not isinstance(gl_list, list) or not gl_list:
                    continue
                # Prefer the more specific trailing gloss when nested.
                chosen = gl_list[-1] if len(gl_list) > 1 and len(str(gl_list[-1])) > 3 else gl_list[0]
                gloss = clean_gloss(chosen)
                if not gloss or gloss.lower() in seen_glosses:
                    continue
                seen_glosses.add(gloss.lower())
                raw_id = s.get("id") if isinstance(s.get("id"), str) else ""
                lex_senses.append((raw_id, gloss))
                if len(lex_senses) >= MAX_SENSES:
                    break

            if not lex_senses:
                if not saw_form_of:
                    skipped_no_sense += 1
                continue

            ety_raw = obj.get("etymology_number")
            ety = str(ety_raw) if ety_raw is not None else "0"
            disambig = key_counts[(word, pos, ety)]
            key_counts[(word, pos, ety)] += 1

            temp_idx = len(raw_entries)
            raw_entries.append({
                "temp_idx": temp_idx,
                "w": word,
                "p": pos,
                "ety": ety,
                "disambig": disambig,
                "g": extract_gender(obj, senses) if pos == "noun" else [],
                "pl": extract_plural(forms, senses) if pos == "noun" else [],
                "s": lex_senses,
            })

            for f in forms:
                if not isinstance(f, dict):
                    continue
                ft = f.get("tags") or []
                if any(t in SKIP_FORM_TAGS for t in ft):
                    continue
                fv = normalize_token(f.get("form"))
                if not fv or fv == word or " " in fv:
                    continue
                forms_from_entry[fv].add(temp_idx)

    # Sort entries deterministically by UTF-8 byte order for range sharding and max gzip ratio.
    raw_entries.sort(key=lambda e: (e["w"].encode("utf-8"), e["p"], e["ety"], e["disambig"]))

    n_entries = len(raw_entries)
    e_shard_count = min(shard_count, max(1, n_entries))
    e_per_shard = max(1, math.ceil(n_entries / e_shard_count)) if n_entries else 1

    # Assign final entry IDs encoding the entry shard index.
    temp_to_id: dict[int, str] = {}
    entries_by_word_pos: dict[tuple[str, str], list[str]] = defaultdict(list)
    direct_by_word: dict[str, list[str]] = defaultdict(list)
    entry_buckets: list[dict[str, dict]] = [{} for _ in range(e_shard_count)]
    total_senses = 0

    for rank, item in enumerate(raw_entries):
        s_idx = min(rank // e_per_shard, e_shard_count - 1)
        eid = make_entry_id(s_idx, item["w"], item["p"], item["ety"], item["disambig"])
        temp_to_id[item["temp_idx"]] = eid
        sense_objs = [
            {"i": make_sense_id(eid, rid, i, g), "g": g}
            for i, (rid, g) in enumerate(item["s"])
        ]
        total_senses += len(sense_objs)
        compact: dict = {"w": item["w"], "p": item["p"], "s": sense_objs}
        if item["g"]:
            compact["g"] = item["g"]
        if item["pl"]:
            compact["pl"] = item["pl"]
        entry_buckets[s_idx][eid] = compact
        entries_by_word_pos[(item["w"], item["p"])].append(eid)
        direct_by_word[item["w"]].append(eid)

    # Priority 1 exact links from each entry's own forms[] table.
    forms_by_key: dict[str, set[str]] = defaultdict(set)
    exact_form_links = 0
    for fv, idxs in forms_from_entry.items():
        for t_idx in idxs:
            forms_by_key[fv].add(temp_to_id[t_idx])
            exact_form_links += 1

    # Priority 2 fallback links from form_of entries NOT already linked via forms[].
    fallback_form_links = 0
    for fv, lemma, pos in sorted(set(form_of_raw)):
        if fv in forms_from_entry:
            continue
        candidates = entries_by_word_pos.get((lemma, pos))
        if candidates:
            for eid in candidates:
                if eid not in forms_by_key[fv]:
                    forms_by_key[fv].add(eid)
                    fallback_form_links += 1

    # Build unified sorted key list covering both direct words and inflected forms.
    all_keys = sorted(
        set(direct_by_word.keys()) | set(forms_by_key.keys()),
        key=lambda k: k.encode("utf-8"),
    )
    f_shard_count = min(shard_count, max(1, len(all_keys)))
    f_per_shard = max(1, math.ceil(len(all_keys) / f_shard_count)) if all_keys else 1

    # Atomic stage directory swap so failed builds never corrupt existing data.
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    stage_dir = Path(tempfile.mkdtemp(prefix=".lesy-dict-stage-", dir=out_dir.parent))
    try:
        e_dir = stage_dir / "e"
        f_dir = stage_dir / "f"
        e_dir.mkdir()
        f_dir.mkdir()

        total_raw_bytes = 0
        total_gz_bytes = 0

        entry_shards_meta: list[dict] = []
        for s_idx, bucket in enumerate(entry_buckets):
            rel = f"e/{s_idx:02x}.json.gz"
            raw_b, gz_b, digest = write_gz_json(stage_dir / rel, bucket)
            total_raw_bytes += raw_b
            total_gz_bytes += gz_b
            entry_shards_meta.append({"file": rel, "sha256": digest, "bytes": gz_b})

        form_shards_meta: list[dict] = []
        for s_idx in range(f_shard_count):
            start = s_idx * f_per_shard
            chunk = all_keys[start : start + f_per_shard]
            if not chunk:
                break
            d_map = {k: list(direct_by_word[k]) for k in chunk if k in direct_by_word}
            f_map = {k: sorted(forms_by_key[k]) for k in chunk if k in forms_by_key}
            rel = f"f/{s_idx:02x}.json.gz"
            raw_b, gz_b, digest = write_gz_json(
                stage_dir / rel, {"d": d_map, "f": f_map}
            )
            total_raw_bytes += raw_b
            total_gz_bytes += gz_b
            form_shards_meta.append({
                "file": rel,
                "maxKey": chunk[-1],
                "sha256": digest,
                "bytes": gz_b,
            })

        manifest = {
            "schemaVersion": SCHEMA_VERSION,
            "datasetVersion": source_meta["datasetVersion"],
            "sourceUrl": source_meta["sourceUrl"],
            "sourceDumpDate": source_meta["sourceDumpDate"],
            "sourceExtractedDate": source_meta["sourceExtractedDate"],
            "sourceSha256": actual_sha256,
            "wiktextractCommit": source_meta["wiktextractCommit"],
            "wikitextprocessorCommit": source_meta["wikitextprocessorCommit"],
            "license": source_meta["license"],
            "licenseUrl": source_meta["licenseUrl"],
            "attribution": source_meta["attribution"],
            "sourceNotice": source_meta["sourceNotice"],
            "counts": {
                "sourceLines": source_lines,
                "germanRecords": german_records,
                "entries": n_entries,
                "senses": total_senses,
                "directKeys": len(direct_by_word),
                "formKeys": len(forms_by_key),
                "exactFormLinks": exact_form_links,
                "fallbackFormLinks": fallback_form_links,
                "skippedNoSense": skipped_no_sense,
                "skippedInvalid": skipped_invalid,
            },
            "sizes": {
                "rawBytes": total_raw_bytes,
                "gzipBytes": total_gz_bytes,
                "entryShardCount": len(entry_shards_meta),
                "formShardCount": len(form_shards_meta),
            },
            "entryShards": entry_shards_meta,
            "formShards": form_shards_meta,
        }
        (stage_dir / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        if out_dir.exists():
            shutil.rmtree(out_dir)
        stage_dir.rename(out_dir)
        return manifest
    except Exception:
        shutil.rmtree(stage_dir, ignore_errors=True)
        raise


def main() -> int:
    repo_root = Path(__file__).resolve().parents[2]
    default_meta = Path(__file__).resolve().parent / "source.json"

    parser = argparse.ArgumentParser(description="Import Kaikki German JSONL into read-only server shards.")
    parser.add_argument("--input", required=True, type=Path, help="Path to Kaikki JSONL or JSONL.gz file.")
    parser.add_argument("--out", default=repo_root / "data/dictionary", type=Path, help="Output directory.")
    parser.add_argument("--source-meta", default=default_meta, type=Path, help="Pinned source metadata JSON.")
    parser.add_argument("--expected-sha256", default=None, help="Override expected source SHA-256.")
    parser.add_argument("--allow-unpinned", action="store_true", help="Skip SHA-256 check (for local test fixtures only).")
    parser.add_argument("--shards", default=DEFAULT_SHARDS, type=int, help="Target shard count per table (1..256).")
    args = parser.parse_args()

    meta = json.loads(args.source_meta.read_text(encoding="utf-8"))
    expected = None if args.allow_unpinned else (args.expected_sha256 or meta.get("sourceSha256"))
    manifest = build_dictionary(
        input_path=args.input,
        out_dir=args.out,
        source_meta=meta,
        expected_sha256=expected,
        shard_count=args.shards,
    )
    print(json.dumps({
        "datasetVersion": manifest["datasetVersion"],
        "counts": manifest["counts"],
        "sizes": manifest["sizes"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())

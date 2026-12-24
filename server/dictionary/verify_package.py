#!/usr/bin/env python3
"""Verify the pinned dictionary artifacts before serverless packaging."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

VERSION = "enwiktionary-2026-10-01-kaikki-2026-10-30"
SOURCE_SHA256 = "e16ea346863a1d0bc9e0533f83015b3847ec8b0a065ad2620b76a19bb005b520"
EXPECTED_GZIP_BYTES = 9_331_079
EXPECTED_SHARDS = 128


def verify_package(root: Path) -> None:
    source_path = root / "server/dictionary/source.json"
    manifest_path = root / "data/dictionary/manifest.json"
    source = json.loads(source_path.read_text(encoding="utf-8"))
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if (
        source.get("datasetVersion") != VERSION
        or source.get("sourceSha256") != SOURCE_SHA256
        or manifest.get("datasetVersion") != VERSION
        or manifest.get("sourceSha256") != SOURCE_SHA256
        or manifest.get("license") != "CC BY-SA 4.0"
        or manifest.get("licenseUrl") != "https://creativecommons.org/licenses/by-sa/4.0/"
    ):
        raise ValueError("Dictionary package does not match the pinned source.")

    listed: set[str] = set()
    total = 0
    for kind in ("entryShards", "formShards"):
        shards = manifest.get(kind)
        if not isinstance(shards, list) or len(shards) != EXPECTED_SHARDS:
            raise ValueError(f"Unexpected {kind} count.")
        expected_prefix = "e/" if kind == "entryShards" else "f/"
        for shard in shards:
            name = shard.get("file", "")
            if (
                not isinstance(name, str)
                or not re.fullmatch(r"[ef]/[0-9a-f]{2}\.json\.gz", name)
                or not name.startswith(expected_prefix)
                or name in listed
            ):
                raise ValueError(f"Invalid dictionary shard path in {kind}.")
            listed.add(name)
            path = root / "data/dictionary" / name
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            if len(data) != shard.get("bytes") or digest != shard.get("sha256"):
                raise ValueError(f"Dictionary shard integrity check failed: {name}")
            total += len(data)

    actual = {
        path.relative_to(root / "data/dictionary").as_posix()
        for path in (root / "data/dictionary").glob("*/*.json.gz")
    }
    if actual != listed or total != EXPECTED_GZIP_BYTES:
        raise ValueError("Dictionary package contents or compressed size changed.")


def verify_client_bundle(path: Path) -> None:
    root = path.resolve()
    if not root.is_dir():
        raise ValueError("Client build directory is missing.")
    if any(root.rglob("*.json.gz")) or any(root.rglob("manifest.json")):
        raise ValueError("Dictionary data must not be present in client assets.")


def main() -> int:
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--client-dir", type=Path)
    args = parser.parse_args()
    try:
        verify_package(root)
        if args.client_dir:
            verify_client_bundle(args.client_dir)
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

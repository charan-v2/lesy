# German dictionary

The reader has a free, read-only Kaikki dictionary card for a double-tapped word and uses verified dictionary candidates for optional paragraph AI vocabulary. The dictionary request and paragraph analysis are separate: a dictionary lookup does not need consent, send a passage, call AI, or use the AI allowance. Both `npm run dev` and the local built reader serve the packaged shards without a key or remote service.

| Candidate | Data and rights | Reader fit |
|---|---|---|
| [FreeDict German–English](https://freedict.org/downloads/) | [1.9-fd1 manifest](https://freedict.org/freedict-database.json), 517,534 headwords. Source archive 18,183,480 bytes, StarDict archive 36,436,044 bytes. [Debian copyright record for deu-eng](https://metadata.ftp-master.debian.org/changelogs/main/f/freedict/freedict_2022.04.21-1_copyright) identifies Frank Richter and Einhard Leichtfuß, GPL-3.0-or-later for the dictionary. The importer has a separate AGPL license. | Direct translation pairs make a good baseline. Check the source notices and plan corresponding source distribution before shipping a derived index. Headword counts do not guarantee coverage of inflections or contextual ranking. |
| [Kaikki German](https://kaikki.org/dictionary/German/) | Pinned English Wiktionary dump `2026-10-01`, extracted `2026-10-30` by Kaikki/Wiktextract (`19f9a30` / `6f96ddf`). 371,793 records, 99,294,210 bytes gzipped (1.095 GB raw). [Wiktionary text](https://en.wiktionary.org/wiki/Wiktionary:Copyrights) is generally dual licensed CC BY-SA 4.0 and GFDL. Carry attribution and preserve share-alike terms for adapted entries. Note: the single-language `kaikki.org-dictionary-German.jsonl(.gz)` export is marked deprecated in favor of filtering `raw-wiktextract-data.jsonl.gz` (2.9 GB gz) by `lang_code == "de"`; the importer supports both formats identically. | Structured senses, part of speech, noun gender/plural, and entry-level `forms[]` links preserve German morphology and etymology splits cleanly. |

## Phase A benchmark and storage decision

Measured offline on the pinned full extract (`sourceSha256`: `e16ea346863a1d0bc9e0533f83015b3847ec8b0a065ad2620b76a19bb005b520`):

- **Extracted counts**: 103,002 lemma entries, 127,774 English senses, 98,412 distinct case-sensitive direct headwords, 402,712 distinct case-sensitive inflected forms (396,314 Priority-1 exact `forms[]` links + 18,969 Priority-2 `form_of` fallback links), 18 skipped (no sense), 1 skipped (invalid word).

| Storage option | Raw size | Compressed size | Measured lookup latency | Operational trade-off |
| --- | --- | --- | --- | --- |
| Source Kaikki JSONL | 1,095 MB (1.02 GiB) | 94.69 MiB | N/A | Too large to serve directly. |
| **Chosen: sorted normalized shards (`e/` + `f/`, 128 + 128)** | **34.37 MiB** (36,037,622 B) | **8.90 MiB** (9,331,079 B) | **2–5 ms** cold shard, **0.020 ms** warm (LRU) | Zero native deps, zero client bundle bloat, zero DB connections shared with `lesy_meter`, zero Supabase quota use, < 4% of Vercel's 250 MB function limit, deterministic & SHA-256 verified. |
| Hash-sharded normalized JSON.gz (256 + 256) | 34.37 MiB | 14.76 MiB | < 1 ms | Hash ordering loses gzip prefix compression. |
| Self-contained hash-sharded JSON.gz (256) | 108.93 MiB | 40.31 MiB | < 1 ms | Entry duplication across shards inflates size 4.5×. |
| Read-only SQLite (B-tree indexed) | 28.66 MiB | 9.28 MiB | < 0.2 ms | `node:sqlite` availability/stability varies across serverless Node images; avoids native addon risk by choosing JSON.gz shards. |
| PostgreSQL 16 (`lesy_dict` schema, `COLLATE "C"`) | **73 MiB** (26 MB `entries` + 48 MB `forms` w/ PK + word idx) | N/A | 0.014 ms local Index Only Scan (+ network hop over pooler) | Consumes ~14.6% of a 500 MB Supabase Free DB, adds pooler latency and shared connection contention with `lesy_meter`, and requires live DB writes (prohibited in Phase A). |

**Decision**: Use **read-only sorted normalized gzipped JSON range shards** (`data/dictionary/`, gitignored). Revisit a separate read-only Supabase schema (`lesy_dict` with a dedicated `SELECT`-only role) only if deployment constraints later disallow packaging the ~8.9 MiB server data alongside the function.

### Coverage verification (full pinned extract)

| Query | Status | Match | Lemma / POS | Gender / Plural | First English sense |
| --- | --- | --- | --- | --- | --- |
| `trug` | `found: true` | `form` | `tragen` (`verb`) | — | to carry, to bear (something on one's person) |
| `Trug` | `found: true` | `direct` | `Trug` (`noun`) | `m` / — | a deception, delusion, illusion |
| `Flasche` | `found: true` | `direct` | `Flasche` (`noun`) | `f` / `Flaschen` | bottle; flask; flagon |
| `flasche` | `found: false` | — | explicit miss | — | — |
| `Strömung` | `found: true` | `direct` | `Strömung` (`noun`) | `f` / `Strömungen` | current, stream, flux, flow |
| `Leuchtturm` | `found: true` | `direct` | `Leuchtturm` (`noun`) | `m` / `Leuchttürme` | lighthouse |
| `Bank` | `found: true` | `direct` (2) | `Bank` (`noun`) × 2 | `f` / `Banken`; `f` / `Bänke` | bank (financial institution); bench (which people sit on); pew |
| `bank` | `found: false` | — | explicit miss | — | — |
| `Bänke` | `found: true` | `form` (1) | `Bank` (`noun`) | `f` / `Bänke` | bench (which people sit on); pew |
| `Banken` | `found: true` | `form` (1) | `Bank` (`noun`) | `f` / `Banken` | bank (financial institution) |
| `vorbeifahren` | `found: true` | `direct` | `vorbeifahren` (`verb`) | — | to drive by, to pass |
| `vorbeigefahren` | `found: true` | `form` | `vorbeifahren` (`verb`) | — | to drive by, to pass |
| `stieg` / `eingestiegen` / `wartete` / `fuhr` | `found: true` | `form` | `steigen` / `einsteigen` / `warten` / `fahren` | — | exact verb lemmas |
| `xyzqwertz` | `found: false` | — | explicit miss | — | — |

Using each entry's own `forms[]` table as Priority 1 prevents `Bänke` and `Banken` from cross-linking to the wrong etymology of `Bank`. Pure `form_of` entries (such as rare forms absent from `forms[]`) serve only as Priority 2 fallback.

## Reproducible import

Pinned source metadata and SHA-256 live in [source.json](../server/dictionary/source.json). Raw downloads and generated `data/dictionary/` artifacts stay out of git (`.gitignore`).

```sh
# After downloading the pinned source file (or raw-wiktextract-data.jsonl.gz)
python3 server/dictionary/import_kaikki.py \
  --input /path/to/kaikki.org-dictionary-German.jsonl.gz \
  --out data/dictionary
```

The importer makes no network calls, verifies the source SHA-256 before parsing, normalizes to NFC, derives deterministic opaque IDs (`de_<16hex>` for entries, `ds_<16hex>` for senses), writes byte-identical gzipped shards (`mtime=0`), and atomically swaps in `manifest.json` with per-shard SHA-256 checksums, counts, and CC BY-SA 4.0 attribution.

## API contract (`POST /api/dictionary`)

Implemented in [api/dictionary.ts](../api/dictionary.ts) and [server/dictionary.ts](../server/dictionary.ts). Uses `LESY_DICTIONARY_DIR` (defaults to `data/dictionary`).

- **Request**: `POST /api/dictionary` with `Content-Type: application/json` and a JSON object containing only `word`.
  - Query strings, extra body fields, compressed bodies, oversized bodies and non-POST methods are rejected.
  - Normalized to NFC; length `1..64`; must contain at least one Unicode letter; rejects whitespace, control/bidi characters, `<`, `>`, `/`, `\`.
  - The browser uses same-origin credentials (never third-party credentials) so Vercel-protected previews can authenticate; it omits the referrer. The dictionary handler ignores cookies. The JSON body contains only `word`; no passage, context, book/account identifier or log payload is accepted or generated.
- **Response headers**: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`.
- **Status codes**:
  - `200`: typed JSON payload (`found: true` with up to 20 deduplicated entries, direct matches first; or explicit miss `found: false, entries: []`). Always includes `attribution`.
  - `400`: `{ "error": "invalid_query" }`.
  - `405`: non-POST request (`Allow: POST`).
  - `503`: empty body when the dictionary directory, manifest, or shard fails integrity validation (fails closed; no scraping or AI fallback).
- **Schema** (validated with Zod at runtime, exported as `DictionaryResponse`):
  ```json
  {
    "query": "Flasche",
    "found": true,
    "entries": [
      {
        "id": "de_18ed88267bb93697",
        "lemma": "Flasche",
        "pos": "noun",
        "match": "direct",
        "gender": ["f"],
        "plural": ["Flaschen"],
        "senses": [
          { "id": "ds_...", "gloss": "bottle; flask; flagon" }
        ]
      }
    ],
    "attribution": {
      "datasetVersion": "enwiktionary-2026-10-01-kaikki-2026-10-30",
      "sourceUrl": "https://kaikki.org/dictionary/German/kaikki.org-dictionary-German.jsonl.gz",
      "sourceDumpDate": "2026-10-01",
      "sourceExtractedDate": "2026-10-30",
      "license": "CC BY-SA 4.0",
      "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
      "text": "German dictionary entries from English Wiktionary contributors ..."
    }
  }
  ```

### Reader behavior, attribution and share-alike

All served entries originate from English Wiktionary (`enwiktionary` dump `2026-10-01`), extracted by Kaikki.org / Wiktextract (`2026-10-30`), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) (and GFDL per [Wiktionary:Copyrights](https://en.wiktionary.org/wiki/Wiktionary:Copyrights)). User → Privacy & data displays the attribution, dataset version, adaptation information and license/source links; cards stay focused on the reading task. When context is unavailable, common nouns precede proper-name homographs; a validated contextual AI sense takes precedence, and an adjective is preferred when the selected inflection immediately precedes a capitalized noun. Sentence prefetch omits common possessive filler forms but preserves an explicitly selected word. Repeated forms sharing a verified dictionary entry appear in one sentence vocabulary card. Word results are cached in memory (up to 200 successful queries) and identical in-flight lookups are coalesced. Misses remain explicit; network errors offer retry and never trigger AI. The browser uses same-origin credentials only to pass Vercel preview protection; the dictionary handler neither inspects nor logs cookies.

Paragraph analysis is separately consent-gated. Before reserving AI quota, the server obtains bounded dictionary candidates for useful paragraph words, including only exact dictionary-verified separable verb combinations. The provider returns candidate IDs, not glosses. The server validates candidate entry/sense IDs and maps canonical dictionary lemma, POS and English gloss into the answer. It keeps both hints and the full translation when candidates are missing or unusable. When an analysis is merged with a missing contextual word result, preserve the original hints and translation and do not reserve a second lookup for the merge.

## Reproducible serverless packaging

The pinned generated shards in `data/dictionary/` are serverless function inputs only. [vercel.json](../vercel.json) includes them in the dictionary and help functions; Vite never copies them into `dist/`. [verify_package.py](../server/dictionary/verify_package.py) verifies the pinned manifest, all 256 shard checksums and sizes, the exact 9,331,079-byte compressed total and the absence of dictionary files from the client output.

```sh
python3 server/dictionary/verify_package.py
npm run build
```

The build checks the package before bundling and verifies again against the client output afterward. The importer remains offline and reproducible; raw source downloads are not deployment inputs. Do not fetch dictionary data at runtime.

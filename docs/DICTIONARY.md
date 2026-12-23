# German lookup options

The staging cards are generated contextual help. No dictionary entries are installed or fetched. These snapshots have different units and compression formats.

| Candidate | Data and rights | Reader fit |
|---|---|---|
| [FreeDict German–English](https://freedict.org/downloads/) | [1.9-fd1 manifest](https://freedict.org/freedict-database.json), 517,534 headwords. Source archive 18,183,480 bytes, StarDict archive 36,436,044 bytes. [Debian copyright record for deu-eng](https://metadata.ftp-master.debian.org/changelogs/main/f/freedict/freedict_2022.04.21-1_copyright) identifies Frank Richter and Einhard Leichtfuß, GPL-3.0-or-later for the dictionary. The importer has a separate AGPL license. | Direct translation pairs make a good baseline. Check the source notices and plan corresponding source distribution before shipping a derived index. Headword counts do not guarantee coverage of inflections or contextual ranking. |
| [Kaikki German](https://kaikki.org/dictionary/German/) | 353,033 distinct forms on the page reviewed. The 1.0 GB German JSONL export is deprecated. For a new pipeline, filter the [English Wiktionary edition](https://kaikki.org/dictionary/rawdata.html) by German language code. That snapshot is 24.8 GB raw or 2.9 GB gzip across all languages. The German edition has German glosses. [Wiktionary text](https://en.wiktionary.org/wiki/Wiktionary:Copyrights) is generally dual licensed CC BY-SA 4.0 and GFDL. Check exceptions, carry attribution and preserve share-alike terms for adapted entries. | Structured senses, part of speech, forms, form-of links and glosses are useful for German morphology. Filter noisy or missing links. Do not ship the full dump. |

## Recommended experiment

Build a small, separately attributed Kaikki subset offline and benchmark it against FreeDict on the same original passages. Resolve word forms to candidate headwords locally. Index articles, particles and idioms separately. Compare lookup latency, installed size, coverage and first-sense accuracy. Test *wartete* → *warten*, *stieg … ein* versus *der Preis stieg*, joined *aufgehört*, and both senses of *Bank*.

Show a clearly labelled local gloss when unambiguous, with no network or quota charge. For ambiguous entries, let the reader request contextual disambiguation under the existing provider consent. Keep the dictionary local and match the generated lemma and sense on device. Do not silently send dictionary entries or more book context. Track dataset revision and source notices alongside the pack. Review license obligations before distribution.

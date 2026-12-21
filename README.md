# Lesy

*Stay in the story.*

Lesy is a prototype mobile-first EPUB reader for learners of German.

## Staging and release

- `staging` is the development and QA branch. Keep `main` for reviewed releases. Test the latest staging build before opening or merging a release PR to `main`.
- Use the stable, protected Vercel Git branch URL for routine testing. It updates to the latest successful staging deployment. Vercel still generates a separate URL for each commit; use that URL or the deployment dashboard only when verifying an exact build or isolating browser data. See [Vercel's URL guide](https://vercel.com/docs/deployments/generated-urls).
- Browser-local EPUBs and progress belong to the exact site origin. Keep using the staging branch URL if you want the same test shelf across builds. Moving from an old preview URL to staging does not move its shelf.
- Keep deployment protection enabled. Use repository-owned practice EPUBs for QA, never a user's private EPUB. Live AI, credentials and billing stay disabled until a separately approved staging pilot. No production changes are made by a staging push.

## Start reading

Use Node 24 and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. In **Library**, choose **Das letzte Licht**, **Zwei Märchen** or **Import EPUB**. Tap **Lesy** to return. Reopening a book restores the saved word’s page, even if the screen dimensions have changed.

Lesy uses one built-in text reader. Books previously imported with the Foliate experiment open at the same saved word on this site without reimport. Publisher emphasis, centering and illustrations from that experiment no longer appear. Page numbers can change with reflow.

Tap the list icon at top right for the full-page **Table of contents**. Close with × or Escape to keep your place. Declared top-level chapters at block boundaries start a new page, including in saved books with that navigation data. Nested sections, inline targets and inferred headings flow with the text. The checkmark identifies the section containing your saved word. The count includes rows above and below the visible list. **From EPUB** indicates publisher links and **Auto-generated** indicates the fallback list. Choose a chapter or subsection to jump to its page. Lesy checks both EPUB 3 navigation and EPUB 2 NCX. It keeps EPUB 3 labels at shared locations and adds missing NCX destinations in reading order. When neither provides usable links, it falls back to headings and spine chapters.

**Starting fresh** — Tap the trash icon beside an imported book and confirm **Remove book**. This deletes its saved copy and progress only in this browser on this site. The original EPUB stays in Files. Tap **Import EPUB** to read it again from the beginning. A fresh import may still show the same contents.

**Contents inside the book** — Recognized Contents sections start on a fresh page. Tap an underlined entry to jump to its local destination. Older imports can recover complete labels with a unique match in the saved index. If links are still missing, pick the same file again as described below. There is no need to remove the book. Unresolved and external links stay plain on import.

**Broken chapter links** — For a group of missing NCX fragments in one local document, Lesy cross-checks printed links and chapter headings. It can also match titles split across opening paragraphs when the complete printed list, chapter order and surviving anchors agree. Conflicting or ambiguous entries stay unresolved. Lesy runs this check on import.

**Refreshing an incomplete index** — On the same site and in the same browser, tap **Lesy → Import EPUB** and pick the original file once. Reopening a book alone cannot rebuild the index because earlier imports stored extracted prose and resolved links only. Lesy updates the most recently opened match in place when title, passage text and reading order match exactly. It preserves the saved word and avoids replacing a longer saved index with a shorter one. If the parsed text differs, the old entry and position remain intact and the new import opens separately. Library storage is specific to the browser and origin, so a different preview hostname has a separate shelf.

Double-tap a word for a German note where available. Tap **English** for the gloss. Try either “stieg” or “ein” in the train sentence.

Hold a paragraph for **Vocabulary**, **Hints** and **Translation**. Tap the book title to open **Reading controls** and choose **Paragraph help** for the first visible block. For a specific occurrence, select a numbered word on the current page and confirm with **Word help**. Turn pages with the arrows beside the page count, a horizontal swipe anywhere on the reading surface or the left and right arrow keys. The three tabs stay available when live help is off. The header shows the chapter at the saved word when known. For a live answer, try **Show more words** or **Another hint**. Tap the circular ×, tap outside the sheet or pull down on the handle to continue.

Reading works without a login. IndexedDB keeps extracted book text and progress in this browser on this origin. While a position write is pending, tab storage keeps the word index and timestamp so an immediate reload can recover them. Clearing site data removes them. Private browsing and storage eviction can limit persistence. No key or external service is required.

The adapter extracts prose from UTF-8 XHTML in spine order. Lesy honors explicit inline page breaks before blocks and omits publisher styling and images. It never runs EPUB scripts or fetches external book resources. Fixed layouts and encrypted archives (including font obfuscation) are unsupported. Preview limits are 20 MiB each for file size and expanded entries read, 500,000 characters and 10,000 blocks.

See the [engine evaluation](docs/ENGINE-FIT.md) for the import fixtures, local renderer results and migration constraints. XHTML 1.x support includes Latin-1 and common typographic character names with a standard public doctype. Lesy does not load external DTDs.

## German reading sample

[Zwei Märchen](public/grimm.epub) is a reflowable EPUB 3 with a linked contents page. Open **Brüder Grimm** directly in Library, or use Files to import a separate copy. Each keeps its own place. The historical text stays local and is outside the AI practice selections.

Jacob and Wilhelm Grimm, [Kinder- und Haus-Märchen, volume 1](https://de.wikisource.org/w/index.php?oldid=1624908&title=Kinder-_und_Haus-M%C3%A4rchen_Band_1_(1857)), seventh edition, Göttingen, Dieterich, 1857. The two complete selections retain the historical spelling.

- [Die Wichtelmänner](https://de.wikisource.org/w/index.php?oldid=3580744&title=Die_Wichtelm%C3%A4nner_(1857)), third tale only, [page 208](https://de.wikisource.org/w/index.php?oldid=2882805&title=Seite:Kinder_und_Hausm%C3%A4rchen_(Grimm)_1857_I_208.jpg).
- [Der Fuchs und die Gänse](https://de.wikisource.org/w/index.php?oldid=3433621&title=Der_Fuchs_und_die_G%C3%A4nse_(1857)), [page 431](https://de.wikisource.org/w/index.php?oldid=2883022&title=Seite:Kinder_und_Hausm%C3%A4rchen_(Grimm)_1857_I_431.jpg).

The original texts are public domain. Transcription and proofreading by German Wikisource contributors, credited in the EPUB and linked revisions. Lesy selected the texts, formatted headings and paragraphs and added navigation and a colophon. No scans, artwork, Gutenberg files or modern notes are included. Under the [Wikisource terms](https://de.wikisource.org/wiki/Wikisource:Lizenzen) and volume notice, this EPUB edition and any protected editorial contributions are available under [CC BY-SA 2.0 Germany](https://creativecommons.org/licenses/by-sa/2.0/de/). Keep attribution and license when sharing the edition. This does not restrict the public-domain texts or license the reader software.

Rebuild the identical file offline with `python3 books/grimm.py`. Validate with `epubcheck public/grimm.epub`. Run `npm run e2e -- grimm` for Library and Files checks.

## Contextual help

Choose **German sample** in Library to read [the original practice story](public/sample.epub) directly. Double-tap “stieg” in “Er stieg in den Zug ein.” or hold the sentence. On protected staging **Try practice EPUB** separately exercises the importer without a picker. No import is required for the pilot.

Help uses OpenRouter only during an approved staging window. Sign-in and selection do not submit the passage. Review the disclosure and explicitly choose **Send to OpenRouter**. If help is disabled or a selection is unsupported, the sheet reports that without showing a substitute definition, hint or translation. The local reader and production have no active provider.

The separate [friends beta](docs/ARCHITECTURE.md#friends-beta) is closed by default. During an approved staging window **Try AI examples** replaces the practice import shortcut and opens three original sentences for named testers. Imported books stay local.

## Checks

```sh
npm run build
npm run typecheck
npm test
npx playwright install chromium
npm run e2e
LESY_TEST_PREVIEW=1 npm run e2e
LESY_TEST_PRODUCTION=1 npm run e2e
```

Stop the dev server before Playwright starts its own. With an installed Chromium, skip the browser download and use `CHROMIUM_PATH=/usr/bin/chromium npm run e2e`.

Playwright builds the app and simulates mobile Chromium. The preview suite tests the built reader with isolated local fixtures. It does not verify deployed routing or authentication. The production simulation checks that the practice shortcut stays hidden. The separate [OpenRouter pilot contract](docs/ARCHITECTURE.md#live-prerequisites) uses mocked HTTP and temporary local PostgreSQL tests. The optional paid route stays closed by default. A staging key alone cannot enable it. See the [controlled staging check](docs/ARCHITECTURE.md#controlled-staging-check). Physical iPhone Safari testing is pending. Check the Files picker, native selection and callouts, pinch zoom, edge navigation, hold cancellation and dismissal over the last line.

To check simultaneous budget reservations, run `PG_BIN=/path/to/postgresql/bin node tests/limits.mjs` as a non-root Linux user with PostgreSQL 17 installed. It starts a temporary local database on a private Unix socket and uses eight independent connections. It never needs hosted database access.

## Project notes

- [Product brief](docs/PRD.md)
- [Reading interactions](docs/DESIGN.md)
- [Technical decisions](docs/ARCHITECTURE.md)
- [First implementation task and roadmap](docs/ROADMAP.md)
- [Contributor guidance](AGENTS.md)

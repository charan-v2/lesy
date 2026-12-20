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

Open the local address printed by Vite. In **Library**, choose **Das letzte Licht** or **Import EPUB**. Tap **Lesy** to return. Reopening a book restores the saved word’s page, even if the screen dimensions have changed.

Lesy uses one built-in text reader. Books previously imported with the Foliate experiment open at the same saved word on this site without reimport. Publisher emphasis, centering and illustrations from that experiment no longer appear. Page numbers can change with reflow.

Tap the list icon at top right for the full-page **Table of contents**. Close with × or Escape to keep your place. Declared top-level chapters at block boundaries start a new page, including in saved books with that navigation data. Nested sections, inline targets and inferred headings flow with the text. The checkmark identifies the section containing your saved word. The count includes rows above and below the visible list. **From EPUB** indicates publisher links and **Auto-generated** indicates the fallback list. Choose a chapter or subsection to jump to its page. Lesy checks both EPUB 3 navigation and EPUB 2 NCX. It keeps EPUB 3 labels at shared locations and adds missing NCX destinations in reading order. When neither provides usable links, it falls back to headings and spine chapters.

**Starting fresh** — Tap the trash icon beside an imported book and confirm **Remove book**. This deletes its saved copy and progress only in this browser on this site. The original EPUB stays in Files. Tap **Import EPUB** to read it again from the beginning. A fresh import may still show the same contents.

**Contents inside the book** — Recognized Contents sections start on a fresh page. Tap an underlined entry to jump to its local destination. Older imports can recover complete labels with a unique match in the saved index. If links are still missing, pick the same file again as described below. There is no need to remove the book. Unresolved and external links stay plain on import.

**Broken chapter links** — For a group of missing NCX fragments in one local document, Lesy cross-checks printed links and chapter headings. It can also match titles split across opening paragraphs when the complete printed list, chapter order and surviving anchors agree. Conflicting or ambiguous entries stay unresolved. Lesy runs this check on import.

**Refreshing an incomplete index** — On the same site and in the same browser, tap **Lesy → Import EPUB** and pick the original file once. Reopening a book alone cannot rebuild the index because earlier imports stored extracted prose and resolved links only. Lesy updates the most recently opened match in place when title, passage text and reading order match exactly. It preserves the saved word and avoids replacing a longer saved index with a shorter one. If the parsed text differs, the old entry and position remain intact and the new import opens separately. Library storage is specific to the browser and origin, so a different preview hostname has a separate shelf.

Double-tap a word for a German note where available. Tap **English** for the gloss. Try either “stieg” or “ein” in the train sentence.

Hold a paragraph for **Vocabulary**, **Hints** and **Translation**. Tap the book title to open **Reading controls** and choose **Paragraph help** for the first visible block. For a specific occurrence, select a numbered word on the current page and confirm with **Word help**. Turn pages with the arrows beside the page count, a horizontal swipe anywhere on the reading surface or the left and right arrow keys. The three tabs stay available even when a passage has no prepared notes or live provider. The header shows the chapter at the saved word when known. Try **Show more words** or **Another hint**. Tap the circular ×, tap outside the sheet or pull down on the handle to continue.

The built-in story always uses handwritten notes. Imported books have optional contextual help (below). IndexedDB keeps extracted book text and progress in this browser on this origin. While a position write is pending, tab storage keeps the word index and timestamp so an immediate reload can recover them. Clearing site data removes them. Private browsing and storage eviction can limit persistence. No key or external service is required.

The adapter extracts prose from UTF-8 XHTML in spine order. Lesy honors explicit inline page breaks before blocks and omits publisher styling and images. It never runs EPUB scripts or fetches external book resources. Fixed layouts and encrypted archives (including font obfuscation) are unsupported. Preview limits are 20 MiB each for file size and expanded entries read, 500,000 characters and 10,000 blocks.

See the [engine evaluation](docs/ENGINE-FIT.md) for the import fixtures, local renderer results and migration constraints. XHTML 1.x support includes Latin-1 and common typographic character names with a standard public doctype. Lesy does not load external DTDs.

## Contextual help for imports

**Private preview** · On the protected `staging` preview, choose **Try practice EPUB** in Library. This opens [the original practice EPUB](public/sample.epub) via the normal importer without a file picker or download prompt. Repeating the action resumes the same import. The German sample tile stays separate. Double-tap “stieg” in “Er stieg in den Zug ein.” Review the disclosure and tap **Send example to Lesy**. The prepared answer is “einsteigen” with an optional English gloss. Hold that paragraph, choose any tab and send once to see Vocabulary, two progressive Hints and Translation.

The preview uses a deterministic server demo. No external model runs. Only the practice paragraph and selected word offsets (or null for paragraph help) are sent to this site after an explicit action. The demo recognizes selected terms in the train example, “Der Preis stieg um ein Prozent.” and “Die Bank stand vor der Bank.” Other text stays local. The built-in sample tile always uses handwritten notes without the help service.

**Local demo** · Stop Vite first. Use Node 24 and open `http://127.0.0.1:5173` exactly. Use **Import EPUB** with `public/sample.epub` and tap **Show demo**. This loopback server checks availability locally before showing the action. Keep this port private.

```sh
LESY_MODE=demo npm run reader
```

The default app and production builds have imported help disabled. Neither the preview function nor the loopback server can select a live provider. No account or key is needed to read. See [the server boundary and live prerequisites](docs/ARCHITECTURE.md#assistance).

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

Playwright builds the app and simulates mobile Chromium. The preview suite runs the same Vercel handler locally with simulated branch variables. It does not verify deployed routing or authentication. The production simulation checks that the practice shortcut stays hidden. The separate [OpenRouter pilot contract](docs/ARCHITECTURE.md#live-prerequisites) uses mocked HTTP and temporary local PostgreSQL tests. The optional paid route stays closed by default. A staging key alone cannot enable it. See the [controlled staging check](docs/ARCHITECTURE.md#controlled-staging-check). Physical iPhone Safari testing is pending. Check the Files picker, native selection and callouts, pinch zoom, edge navigation, hold cancellation and dismissal over the last line.

## Project notes

- [Product brief](docs/PRD.md)
- [Reading interactions](docs/DESIGN.md)
- [Technical decisions](docs/ARCHITECTURE.md)
- [First implementation task and roadmap](docs/ROADMAP.md)
- [Contributor guidance](AGENTS.md)

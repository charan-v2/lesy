# Lesy

*Stay in the story.*

Lesy is a prototype mobile-first EPUB reader for learners of German.

## Start reading

Use Node 24 and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. In **Library**, choose **Das letzte Licht** or **Import EPUB**. Tap **Lesy** to return. Reopening a book restores the saved word’s page, even if the screen dimensions have changed.

**Experimental Foliate reader** — In Library, check **Try Foliate for this import** below the books, then choose **Import EPUB**. Lesy remembers the renderer for that book. To switch back, tap the book title and choose **Use text reader**. Existing imports and the sample keep the text reader. Picking the original file again with Foliate checked enables the experiment for a matching saved book and preserves its word position. No deletion is needed.

Tap the list icon at top right for the full-page **Table of contents**. Close with × or Escape to keep your place. Declared top-level chapters at block boundaries start a new page, including in saved books with that navigation data. Nested sections, inline targets and inferred headings flow with the text. The checkmark identifies the section containing your saved word. The count includes rows above and below the visible list. **From EPUB** indicates publisher links and **Auto-generated** indicates the fallback list. Choose a chapter or subsection to jump to its page. Lesy checks both EPUB 3 navigation and EPUB 2 NCX. It keeps EPUB 3 labels at shared locations and adds missing NCX destinations in reading order. When neither provides usable links, it falls back to headings and spine chapters.

**Starting fresh** — Tap the trash icon beside an imported book and confirm **Remove book**. This deletes its saved copy and progress only in this browser on this site. The original EPUB stays in Files. Tap **Import EPUB** to read it again from the beginning. A fresh import may still show the same contents.

**Contents inside the book** — Recognized Contents sections start on a fresh page. Tap an underlined entry to jump to its local destination. Older imports can recover complete labels with a unique match in the saved index. If links are still missing, pick the same file again as described below. There is no need to remove the book. Unresolved and external links stay plain on import.

**Broken chapter links** — For a group of missing NCX fragments in one local document, Lesy cross-checks printed links and chapter headings. It can also match titles split across opening paragraphs when the complete printed list, chapter order and surviving anchors agree. Conflicting or ambiguous entries stay unresolved. Both readers use this repair on import.

**Refreshing an incomplete index** — On the same site and in the same browser, tap **Lesy → Import EPUB** and pick the original file once. Reopening a book alone cannot rebuild the index because earlier imports stored extracted prose and resolved links only. Lesy updates the most recently opened match in place when title, passage text and reading order match exactly. It preserves the saved word and avoids replacing a longer saved index with a shorter one. If the parsed text differs, the old entry and position remain intact and the new import opens separately. Library storage is specific to the browser and origin, so a different preview hostname has a separate shelf.

Double-tap a word for a German note where available. Tap **English** for the gloss. Try either “stieg” or “ein” in the train sentence.

Hold a paragraph for **Vocabulary**, **Hints** and **Translation**. Tap the book title to open **Reading controls** and choose **Paragraph help** for the first visible block. For a specific occurrence, select a numbered word on the current page and confirm with **Word help**. Turn pages with the arrows beside the page count, a horizontal swipe anywhere on the reading surface or the left and right arrow keys. The three tabs stay available even when a passage has no prepared notes or live provider. The header shows the chapter at the saved word when known. Try **Show more words** or **Another hint**. Tap the circular ×, tap outside the sheet or pull down on the handle to continue.

The built-in story always uses handwritten notes. Imported books have optional contextual help (below). IndexedDB keeps extracted book text and progress in this browser on this origin. Clearing site data removes them. Private browsing and storage eviction can limit persistence. No key or external service is required.

The adapter extracts prose from UTF-8 XHTML in spine order. The text reader drops publisher styles and images. Foliate also supports emphasis, centered text, explicit inline page breaks and small local PNG illustrations. Neither reader runs EPUB scripts or fetches external book resources. Fixed layouts and encrypted archives (including font obfuscation) are unsupported. Preview limits are 20 MiB each for file size and expanded entries read, 500,000 characters and 10,000 blocks.

See the [engine evaluation](docs/ENGINE-FIT.md) for the import fixtures, local renderer results and migration constraints. XHTML 1.x support includes Latin-1 and common typographic character names with a standard public doctype. Lesy does not load external DTDs.

## Contextual help for imports

The default Vite app has no model connection. Stop Vite before running the local reader on the same port. Use Node 24 and open `http://127.0.0.1:5173` exactly. No account or key is needed for the demo.

```sh
LESY_MODE=demo npm run reader
```

Choose **Import EPUB** and select `public/sample.epub` through Files. Double-tap “stieg” or “ein” in “Er stieg in den Zug ein.” and tap **Show demo**. Hold that paragraph for Vocabulary, Hints and Translation. Demo answers are fixtures for this sentence and “Der Preis stieg um ein Prozent.” only. The built-in sample tile always opens the original M2 notes.

For live use on a trusted single-user machine, supply `OPENAI_API_KEY` and `LESY_MODEL` to the server process through a private environment or secret manager. Choose an OpenAI Responses model supporting Structured Outputs. Never use a `VITE_` variable for credentials. Run `npm run build`, then `LESY_MODE=live node server/index.ts`. Missing configuration disables help. Each fresh request requires **Send paragraph to OpenAI** and may incur API charges. The selected paragraph (up to 3,000 UTF-16 units), its word forms and selected word index are the only reading data sent to OpenAI. No book identifier, filename, adjacent passage or reading position is included. A paragraph request fills all three tabs. Results may be inaccurate.

The server serves only the build on loopback, checks Host, Origin and mode, and limits requests to two simultaneous and twelve per minute. Production and Vercel environments disable the provider. Do not forward this port or expose this server publicly. Hosted use requires authenticated access and per-user spending controls. No model key belongs in a browser, screenshot or log.

## Private preview and live pilot requirements

A build with the system variable `VERCEL_ENV=preview` uses only browser-local fixtures for imports. It never contacts the help endpoint. To check it, import `public/sample.epub` from Files and hold “Er stieg in den Zug ein.” The only other supported paragraph is “Der Preis stieg um ein Prozent.” Only the prepared terms within these sentences show word help. Other selections explain that live help is disabled. The built-in sample remains unchanged.

A future private live pilot requires separate implementation and approval. Setting a key alone cannot enable it.

1. Add a same-origin Node function for GET and POST at `/api/help`. Share the input, target and output validators and server-only Responses adapter. The local HTTP server is not a Vercel Function. Replace the unconditional preview fixture path with an explicit pilot gate and keep production disabled.
2. Protect the preview with Vercel Authentication and require a verified, allowlisted user session in the function. Reject unauthenticated requests, wrong origins, unsupported methods, oversized inputs and missing opt-in. Disable caching and passage logging. Require durable per-user quotas, concurrency controls and a hard aggregate spend limit before provider calls.
3. After cost approval, configure a dedicated project credential as a sensitive server-side `OPENAI_API_KEY`, a Structured Outputs model in `LESY_MODEL`, and an explicit pilot flag scoped to Preview and this branch only. Never expose credentials via client variables. Keep per-request disclosure and consent. Confirm denial paths and the spending cutoff with a fake provider before any live test.

## Checks

```sh
npm run build
npm run typecheck
npm test
npx playwright install chromium
npm run e2e
LESY_TEST_PREVIEW=1 npm run e2e
```

Stop the dev server before Playwright starts its own. With an installed Chromium, skip the browser download and use `CHROMIUM_PATH=/usr/bin/chromium npm run e2e`.

Playwright builds the app and starts the loopback server in demo mode. It simulates mobile Chromium. The SDK contract test uses a stub transport and makes no paid calls. Physical iPhone Safari testing is pending. Check the Files picker, native selection and callouts, pinch zoom, edge navigation, hold cancellation and dismissal over the last line.

## Project notes

- [Product brief](docs/PRD.md)
- [Reading interactions](docs/DESIGN.md)
- [Technical decisions](docs/ARCHITECTURE.md)
- [First implementation task and roadmap](docs/ROADMAP.md)
- [Contributor guidance](AGENTS.md)

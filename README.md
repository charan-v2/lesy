# Lesy

*Stay in the story.*

Lesy is a prototype mobile-first EPUB reader for learners of German. Double-tap a word for its meaning in context, or hold a paragraph for vocabulary, hints and an English translation. Close the sheet and continue on the same page.

## Project status

M1 is a local reader prototype. Use Node 24 and npm.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. Choose **Open EPUB** for a local file or **Read Das letzte Licht** for the original German sample in `public/sample.epub`. Swipe or use the arrow buttons. Double-tap a word or hold a paragraph. **Inspect paragraph** opens the first visible paragraph. Close the inspector to continue reading.

The inspector counts spine entries and text blocks from one. Ranges are zero-based UTF-16 offsets in whitespace-normalized text, excluding the end offset. Books stay in memory until replaced or refreshed. No key or external service is required.

The adapter extracts prose from UTF-8 XHTML in spine order. It drops styling, images and scripts and never fetches book resources. Fixed layouts and encrypted archives (including font obfuscation) are unsupported. Preview limits are 20 MiB each for file size and expanded entries read, 500,000 characters and 10,000 blocks.

## Checks

```sh
npm run build
npm run typecheck
npm test
npx playwright install chromium
npm run e2e
```

Stop the dev server before Playwright starts its own. With an installed Chromium, skip the browser download and use `CHROMIUM_PATH=/usr/bin/chromium npm run e2e`.

Playwright simulates mobile Chromium. Physical iPhone Safari testing is pending. Check the Files picker, native selection and callouts, pinch zoom, edge navigation, hold cancellation and dismissal over the last line.

## Project notes

- [Product brief](docs/PRD.md)
- [Reading interactions](docs/DESIGN.md)
- [Technical decisions](docs/ARCHITECTURE.md)
- [First implementation task and roadmap](docs/ROADMAP.md)
- [Contributor guidance](AGENTS.md)

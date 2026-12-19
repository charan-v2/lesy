# Lesy

*Stay in the story.*

Lesy is a prototype mobile-first EPUB reader for learners of German. Double-tap a word for a German note where available. Tap **English** for the gloss. Try either “stieg” or “ein” in the train sentence.

Hold a paragraph for **Vocab**, **Hints** and **Translation**. The **Paragraph** button opens the first visible block. Try **Show more words** or **Another hint**. Tap Close, tap outside the sheet or pull down on the handle to continue.

Notes are written for the built-in story only. Imported EPUBs support reading and selection without automatic explanations. Books stay in memory until replaced or refreshed. No key or external service is required.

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

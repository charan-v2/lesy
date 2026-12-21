# Technical decisions

## One reader

Vite builds a static React and TypeScript app. Local, staging and production builds use the [same Library and reader](DESIGN.md#library-and-reading-journeys). Deployment protection is independent of the app. The [local test server](../server/index.ts) serves the built files.

Samples load from the two same-origin EPUBs on disk. Files supplies a local archive. Both use the [EPUB adapter](../src/reader.ts) to validate the archive and extract plain text, chapter destinations and safe internal links. React renders text in paginated CSS columns. No EPUB script, style, image or remote target is loaded. See the [engine evaluation](ENGINE-FIT.md) for limits.

## Local data

The [Library](../src/library.ts) uses IndexedDB on the current origin. The books store holds parsed imports. The items store holds each title, saved word ordinal, last opened time and percentage. Samples use fixed IDs and save only their position record. Tab storage bridges interrupted position writes on immediate reload. Removing an import deletes its own two records in one transaction.

Word ordinals survive column reflow. The Library derives progress from the saved word and total word count, with 100% for a final page. A matching title alone never combines records. Matching spine order, paragraph numbers and all passage text allow the Library to show a previous copy under its sample with the most recent position. No stored copy is discarded.

## Selection

Word offsets and whole paragraphs stay inside the reader. The [selection sheet](../src/SelectionHelp.tsx) shows the selected text and the unavailable state. There are no account, pilot or friends API routes, model clients, stored answers or quota services in this build. Authentication, storage, consent and per-user limits require a separate product decision.

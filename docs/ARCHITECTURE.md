# Technical decisions

## Reader

Plan for an iPhone-first PWA using Vite, React, TypeScript and Tailwind. Evaluate epub.js with a real reflowable EPUB before adopting it. Keep book text and assets local. Disable embedded scripts and external resource loads. Restrict archive size and expansion.

Represent a selection by book identity, spine item, paragraph and exact text ranges. Preserve ranges across inline markup. Store a stable reading anchor such as an EPUB CFI, since page numbers change with font size. Use IndexedDB for books, anchors and cached assistance. Cache the app shell for offline reopening.

## Assistance

Use a TypeScript serverless endpoint on Vercel with a server-only OpenAI key. Validate input, limit usage and restrict access before enabling a paid endpoint. Treat book content as untrusted data. Disclose remote processing before first use. Never transmit a whole book or log passage text.

1. Look for an exact local result. Scope cache keys by book, passage, selection, text revision, language and prompt version.
2. On a word miss send its sentence and selection. Return a lemma, simple German gloss, English fallback and verified spans. In “Er stieg in den Zug ein”, either verb part should resolve to einsteigen.
3. For paragraph help send the paragraph and at most two preceding paragraphs. Start with one validated structured response for vocabulary, hints and translation. Reveal only the selected tab. Reuse matching entries for later word lookups.
4. Offline, keep reading and show saved responses. Explain when fresh assistance requires a connection.

Measure response time, cost and meaning accuracy before adding dictionary infrastructure. Model choice, cache retention and the final renderer remain open.

### M3 implementation boundary

The local Node server is the only live integration. A hosted endpoint remains deferred until authenticated access and spending limits are available. The browser checks the mode without sending text. Explicit requests contain one paragraph and either a UTF-16 selection range or null. The server maps exact word boundaries to numbered forms, calls the OpenAI Responses API with strict structured output, no tools, no automatic retries and storage disabled, then validates the result. Both sides check exact cited forms, bounds, selected occurrence, lengths and required fields. Schema checks cannot guarantee linguistic correctness.

In-memory results and pending requests are scoped to the immutable passage object, provider mode and word occurrence or paragraph for the current reader session. A verified multi-part entry can satisfy either part. Failed requests can be retried. Closing the sheet leaves the request available for reuse without updating a different selection. No assistance text is logged or persisted. Offline assistance persistence is deferred.

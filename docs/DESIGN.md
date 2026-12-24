# Reading interactions

Use a quiet, paginated page with legible serif text, generous margins and no permanent word highlights or paragraph icons.

| Intent | Interaction |
| --- | --- |
| Keep reading | A single tap on text never opens assistance |
| Turn page | Swipe horizontally across text or blank space, or use the arrows beside the page count |
| Define | Double-tap the same word |
| Explore | Hold a sentence |
| Return | Close, tap the backdrop or pull down on the handle |

Cancel a pending hold on movement, cancellation or a second pointer. Suppress the release after a recognized gesture so it cannot activate the next surface. Preserve system edge navigation and zoom. Test native selection conflicts. Provide an accessible button route to assistance.

## Library and reading journeys

Use one reader and one Library in every build. Reading and import always work locally without an account. Only the optional contextual help uses sign-in.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| LIB-1 | A new Library | Open the app on phone or desktop | Samples lists Das letzte Licht and Zwei Märchen first. Imported books has a labeled plus and no invented rows. User opens account controls when available. Otherwise it is disabled. No separate practice or beta flow. |
| LIB-2 | A sample | Tap its row, open it again or pick the same text through Files | Resume the sample without adding an import. Show only one row for an existing exact copy, using the latest position without erasing either record. Different text with the same title remains separate. |
| LIB-3 | A local EPUB | Use the plus under Imported books, cancel or confirm deletion | Open Files. Keep new books and their remove actions in Imported books only. Deleting one saved copy leaves all other positions intact. |
| LIB-4 | Any book | Open, turn, jump, resize, reload or reach the last page | The full row opens the book. Show a small decorative arrow and saved-word percentage, starting at 0% and reaching 100% on the final page. Resume by word after reflow. No start or continue labels. |
| HELP-1 | A readable page | Tap the running title, chapter line, EPUB heading or ordinary text once | No selection, controls or page movement. Only actual contents links navigate. |
| HELP-4 | Reading text | Double-tap a word or hold a sentence | Highlight the precise word or only the held sentence. Offer keyboard and screen-reader selection separately from the title. Dismiss with ×, backdrop, Escape or a downward handle drag. Restore focus and place. |
| HELP-6 | A selection | Read the sheet or switch sentence tabs | Keep Vocabulary, Hints and Translation in that order. Explain unavailability. Never invent results or submit on selection or tab change. |
| TURN-2 | The reader | Tap the contents icon or Lesy | Full-page Contents opens at the active chapter. Jump or close without moving. Lesy returns to the grouped Library. |

### Contextual help

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AI-1 | A new browser | Open a book | One dismissible tip describes both gestures. Keep text and page turns available. |
| AI-2 | No session | Choose User or deliberately ask for help | Verify an email code. Support invalid code, retry, cancel and sign-out. Preserve selection and page. Sign-in sends no book text. |
| AI-3 | Verified reader | Approve a lookup after disclosure | Send only this paragraph and optional word offsets. Show pending, then the contextual word alone or Vocabulary, Hints and Translation. Leave the sheet dismissible and ignore stale responses. |
| AI-4 | Same browser and account | Open the paragraph, a covered word or another tab | Reuse the one result across those views without another charge. An uncovered word requires a new explicit request. Clear private results on sign-out. |
| AI-5 | Signed in | Open User or help | Show remaining successful lookups out of 30 and reset at Berlin midnight. Distinguish personal and shared exhaustion. Keep reading and cached results available. |
| AI-6 | Concurrent, invalid or failed requests | Attempt a lookup | Verify identity and consent. Reserve before dispatch. Permit one pending generation per user. Enforce a lifetime $2 shared ceiling. A failed answer costs no daily lookup. Retain uncertain spend and require manual retry. |
| AI-7 | Missing configuration or unverified privacy, pricing or cap | Attempt a lookup | No generation. Show an honest unavailable state. No automatic fallback. Only the protected staging branch can dispatch. |

Plan to reuse the selection sheet, validate one structured response and test the budget against concurrent database transactions. Primary risks are sending text too early, stale selection or account results, and uncertain charges. No production activation, automatic invitations, other login methods or remote book storage. The separately specified dictionary remains free and independent of AI consent and accounting.

### Opening a book

One built-in reader handles all books. Choosing Das letzte Licht opens the practice story directly. Import EPUB opens Files and validates the selected DRM-free book locally. The Library remains visible while opening. The page and its controls appear together when the reader is ready.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| OPEN-1 | No imports | Library becomes idle or Files is dismissed | The sample and Import EPUB are available. No phantom row appears. |
| BOOK-1 | A fresh Library | Open the Grimm selection or import its EPUB through Files | The original German sample remains available. Both paths show a real printed index, chapter links, a source and license page and the same text. Both paths open the same sample. |
| BOOK-2 | The Grimm reader | Swipe across blank space, choose a chapter, resize or reopen | Move one page per swipe, start each tale on a fresh page and restore the reading position independently of the practice sample. Selection stays local. |
| OPEN-2 | A file, sample or saved book | Opening takes time | Show a visible, named “Opening book” status with Cancel in Library. No page count or page controls appear. |
| OPEN-3 | A valid book | Opening succeeds | The first visible reader frame shows readable text at the requested location with its measured current and total pages. A genuine one-page book can show 1 / 1. |
| OPEN-4 | An invalid file or failed read or save | Opening fails | Explain the error and offer Retry and Back to library. Leave the shelf and saved position intact. Retry can succeed without a duplicate. |
| OPEN-5 | An opening is pending | The reader cancels | Restore the originating control. Late success or failure cannot add a pending file, change books, steal focus or replace a later result. |
| OPEN-6 | An existing import | Reopen now or after reload | Show the page containing the saved word without reimport or an engine choice. Refreshing the same title and ordered text retains that word and one row. Different text stays separate. |
| TURN-1 | A readable page | Swipe across blank space or text, use an arrow button or press an arrow key | Move exactly one page in the requested direction within bounds. A swipe cancels selection and a hold never turns the page. |

Opening has no simulated delay, placeholder count or second renderer.

### Reading references

[Substack’s app introduction](https://on.substack.com/p/substackapp) describes one place to collect subscriptions and a focused reading experience. Lesy keeps import on the shelf and keeps the centered title between a library shortcut and a contents icon.

[Medium’s type study](https://medium.design/cast-of-characters-17eaa82755cf) explores a serif and sans-serif pairing. Lesy keeps the story in a local serif stack and uses the system sans serif for controls and the running title. The lighthouse cover is original.

### Operator check

AI-8 (historical first ticket) · Given an explicitly enabled, verified operator on staging, a deliberate empty sample request may use one fixed original sentence once. Require a fresh capped key, the pinned Cohere Command A+ FP8 route with explicit Safety Retention exclusion and atomic reservation. Return only quality checks and accounted cost. Deny visitors, custom text and replays. Preserve the full retention requirement for reader requests.

AI-9 · Given protected staging with operator enrollment enabled, when the owner requests a [Supabase PKCE magic link](https://supabase.com/docs/guides/auth/sessions/pkce-flow) and returns in the same browser, then keep the session in memory, remove the callback code and wait for a separate deliberate AI-8 action. Store only the temporary PKCE verifier across tabs. A missing verifier, wrong account or disabled setting cannot spend. Enrollment alone cannot authorize generation. Leave reader OTP unchanged.

AI-10 · Given a temporary password operator UUID and the dedicated confirmed synthetic identity on staging, when the operator signs in with Supabase password authentication, then show AI-8 consent without generating anything. Reject all other UUIDs, wrong methods, and password sessions on normal reader endpoints. No persistent operator session or reader changes.

AI-9 release check · Given a staging reset, when preflight runs, then report enrollment-only status as a boolean only if the operator setting is exactly enroll and both reader activation settings are absent. Never emit an account identifier or authorize a generation.

AI-8 failure evidence · Given an authenticated fixed sample, when generation fails, record only a fixed failure stage or numeric upstream HTTP status. Never log upstream text, input, tokens, identities or exception details. Preserve the full reservation and one-shot lock. A metadata-only build can report aggregate key usage separately.

AI-3 original provider compatibility · Given a selected word, when sending the strict structured response schema, use only [Cohere-supported keywords](https://docs.cohere.com/v2/docs/structured-outputs#unsupported-schema-features). Keep IDs as integers on the wire. Reject invalid, negative, unsafe or out-of-passage IDs locally before displaying an answer or recording success.

AI-11 · Given the confirmed staging password operator and only the failed original sample with its full $0.32 hold, when the operator explicitly chooses the corrected schema recovery, allow exactly one additional fixed sample under a distinct permanent ticket. Require zero key usage and unchanged routing, account and pool limits. Reject any other ledger history, reader activation, identity mismatch or replay. Never release the original hold or generate during preflight.

AI-12 · Given a pinned route advertising reasoning control, structured output and token limits, disable optional reasoning within the existing 1,600-token ceiling. Reject incomplete responses even with plausible answer text. Missing capabilities fail closed before reservation. Operator diagnostics may include only a fixed failure category, allowlisted completion reason and bounded numeric token counts. No automatic retries.

AI-13 · Given exactly the two failed sample tickets with both full holds, the verified fresh final password identity and the known key balance, when that operator separately confirms the reasoning-disabled fixed sample on protected staging, reserve one distinct final ticket atomically. Reject wrong identities, client text, changed history, reader activation, insufficient budget, duplicates and retries. Enrollment and preflight never generate.

### AI-14 · Paid non-thinking model check
Given three failed fixed samples and their intact holds, when a new verified staging operator consents to the same fixed sample, allow one atomic reservation only. Reject stale identities, changed input, duplicates, insufficient funds or uncertain privacy metadata. Require an exact paid ZDR endpoint excluding Safety Retention, strict structured output and complete stop. Check metadata before choosing the model, then exercise concurrent reservations and the browser with isolated fixtures. No reader activation, automatic retry or production change.

AI-15 · Given a complete structured reply, when mapping term IDs, restore spelling from the selected paragraph. Reject invalid, repeated or missing selected IDs. Report a fixed rejection category without exposing text. Keep all existing safety checks and never retry.

AI-16 · Given one verified staging test account and four unchanged failed holds, when the operator explicitly submits the fixed train sentence with “stieg” selected, reserve $0.03 before dispatch. Allow at most five attempts globally, one in flight, none after success. Deny altered input, replay and unapproved routes. Errors keep the hold. The reader’s word view, Vocabulary, Hints and Translation must reuse the same result and show 29 remaining after one success. Verify with concurrent SQL sessions, denial tests and the protected browser. No reader activation or automatic retries.

AI-17 · Given overlapping generated terms, when a selected multi-part expression also appears as individual words, keep the whole expression and disjoint vocabulary. Collapse repeated IDs inside a term. Reject ambiguous selected expressions, missing selection, invalid IDs or unsafe text. Keep the reader and cache contract strictly non-overlapping.

AI-18 · Given one failed and one successful initial QA lookup, allow one deliberate quality-v2 submission on the same synthetic account. Keep the original gate closed, isolate cached versions and charge once even across simultaneous clicks. See [German evaluation](GERMAN-EVAL.md). Only a human reading a live response can approve the teaching quality.

AI-19 · Word lookups must contain a dedicated explanation of the tapped surface form. Lesy binds it to the exact occurrence, even for repeated words. Resolve a separable partner only when its surface form identifies one other token unambiguously. Never assign an arbitrary vocabulary item to a missing focus. Test unrelated vocabulary, incorrect spelling, repeated forms and paragraph mode. Only one quality-v3 ticket may follow a failed v2.

AI-20 · A selected word gloss must remain separate from the complete paragraph translation across cached tabs. Reject a gloss duplicated as a sentence when the source contains additional words. Preserve short valid translations. Require a non-circular German paraphrase and a complete English sentence preserving subject, tense and objects. Verify the paid candidate endpoint before switching. Only the fifth QA ticket can be used and it closes on any outcome.

AI-21 · Protected staging guests read, import and request help without login. Only deliberate consent sends the bounded paragraph as context and the exact selected sentence/word. A browser gets 30 successful new sentence lookups per Berlin day. Word → sentence → all help tabs reuses that sentence result. Reject invalid credentials, parallel duplicates and over-budget requests before dispatch. A shared network throttle survives cookie replacement and expires. Reading remains available on failure. Test with isolated database races, service fixtures, mobile import and one authorized public-sample staging lookup. No production changes or account sync.

AI-22 · Given an imported sentence with a joined participle, when a lookup repeats its attached particle as a partner, bind only the selected token if the surface form and infinitive corroborate that prefix. Never attach a distant preposition in its place. Keep rejecting invented or ambiguous partners. On guest failure record only the bounded failure stage, never text, identifiers or credentials.

AI-23 · Given an upstream 429, show service congestion, keep the daily allowance and block immediate resubmission in the sheet. Never automatically retry or log a provider body. Guest holds must cover the entire allowed route context and output at enforced ceiling prices, including overhead. Older holds survive migration and failures.

AI-24 · When a failed reservation has independently verified settled charges, an operator-only adjustment can credit only the documented difference once. Preserve the original attempt, daily usage and all unrelated holds. Reject replay, mismatched evidence, pending work or inconsistent balances. No automated reconciliation or inference.

AI-25 · Following upstream throttling, verify alternatives using read-only authenticated route metadata. Require a single healthy paid structured-output endpoint, explicit Safety Retention exclusion, ZDR, no fallback, bounded price and updated provider consent before any submission. Reject outdated consent and reuse no results across routes.

AI-26 · Supersedes AI-19/22 only for optional partner metadata. Given an exact selected source and otherwise valid explanation, when an extra verb partner is missing from the passage or ambiguous, omit its association and retain the tapped occurrence. Never render or cache the rejected metadata. Keep rejecting mismatched focus, invalid vocabulary, unsafe text or incomplete answers.

AI-27 · Given valid help with faulty optional vocabulary, keep exact word focus first and filter each extra independently. Omit entries with missing, excessive, invalid or overlapping positions or unsafe text. When paragraph vocabulary is empty, say so and keep validated hints and translation accessible without retrying. Never promote an extra to replace a missing focus. This supersedes whole-answer rejection for invalid extras.

AI-28 · On protected guest staging, first intentional help shows the provider, scope for sample and imported passages, and future gesture behavior. Remember only explicit agreement in this browser. Recheck it on each new intentional selection. Never dispatch on reading, navigation, tab changes, cached hits, failure or storage changes. Withdrawal in User or a changed scope requires agreement again. Dismiss the tutorial on success or explicit dismissal. Keep the cookie and quota unchanged.
AI-29 · Show a German headword, part of speech and English contextual gloss first. Omit circular paraphrases and duplicate senses. Keep useful expressions and explicit function-word help, but omit standalone filler from Vocabulary unless it is explicitly selected; multiple token positions do not make a standalone function word useful. Give two progressive English hints quoting accurate German phrases. Distinguish prior actions from the narrative past. Translate the selected sentence naturally. Verify all views reuse one sentence result.
AI-30 · At iPhone widths the User close control clears the top curve. Only one divider precedes Original paragraph in every tab. Verify rendered bounds and spacing. No client-side bulk dictionary download, login, production release or new provider.

AI-31 · Given an approved friends beta, only the canonical production origin https://lesy-six.vercel.app on a Vercel production build of main may enable guest AI with the explicit guest flag and all historical operator/email flags absent. Staging continues to require its protected branch alias and enrollment-only configuration. Other origins and branches fail closed. Both environments use the same dedicated ledger and non-renewing $2 key, with the same cookie, consent, quota, network throttle, route and cap checks. Verify production without signing in; never expose database credentials or private book content.

AI-32 · Given a guest opens User, show AI reading help, remaining allowance and Berlin-midnight reset, and whether consent is on or off. Permit direct withdrawal. Put cookie, network, tab cache, named provider and text sharing details behind an accessible Privacy & data disclosure. Do not silently enable consent: new lookups still require the existing first-use agreement. Keep all result tabs and phone inset unchanged.

### Online German dictionary

Phase A supplies a read-only server dictionary backed by pinned English Wiktionary data via Kaikki. Phase B adds the free reader card and dictionary-backed vocabulary without putting dictionary data in the client bundle.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| DICT-1 | A valid single German word token (case-sensitive, NFC-normalized, bounded length) | `POST /api/dictionary` receives a JSON word | Return `200` with `found: true`, exact `query`, `entries` (direct lemma matches first, then inflected `form` matches with validated opaque `id` and sense IDs, `lemma`, `pos`, noun `gender`/`plural` when present, bounded English `senses`), and CC BY-SA 4.0 `attribution` + pinned `datasetVersion`. No duplicate entries within the response. |
| DICT-2 | A valid German word that differs only in casing (e.g. `trug` vs `Trug`, `bank` vs `Bank`, `flasche` vs `Flasche`) or has no entry | Lookup runs | Match strictly case-sensitively. Never silently lowercase or fuzzy-match. Return `200` with `found: false`, `entries: []`, and `attribution` for an explicit miss. |
| DICT-3 | A missing, empty, oversized, multi-token, control-character, non-POST request, or extra query/body fields | Endpoint receives the request | Reject cleanly (`400` invalid request, `405` non-POST) with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. Never log the lookup word, request body, or any user passage text. |
| DICT-4 | A missing, corrupted, or tampered dictionary artifact / manifest / shard | Endpoint attempts a lookup | Fail closed with `503` and no partial/fabricated entries, no per-lookup scraping, and no fallback to AI or remote hosts. |
| DICT-5 | A pinned Kaikki dataset import | Reproducible importer runs offline | Verify source SHA-256, filter `lang_code === "de"`, preserve exact entry-level `forms[]` links before falling back to `form_of`, emit deterministic validated IDs, compact normalized shards, and a manifest containing pinned version, checksums, counts, and CC BY-SA 4.0 attribution. |
| DICT-6 | A reader double-clicks a word, with or without an account or AI consent | The selection sheet opens | Automatically show dictionary lemma, part of speech, English senses, article/plural and inflection match, with source attribution and a subtle CC BY-SA link. Use same-origin credentials only so protected previews work; the dictionary handler ignores cookies. Keep the POST body limited to the word, with no passage, account identifier, or logging. Dictionary lookup is free and does not dispatch AI, require consent or affect quota. Contextual AI remains a separate explicit choice. |
| DICT-7 | A dictionary query is pending, repeated, missing, or unavailable | The same word is selected again or another word is selected | Coalesce identical in-flight lookups and reuse successful cached results. Keep each result bound to its own word; show an explicit miss or network error, with no guessed gloss or AI fallback. |
| DICT-8 | The Vercel functions are built | The pinned dictionary package is included | Verify the manifest and every shard against the pinned source metadata/checksum. Include shards only in the dictionary and help serverless functions; never in Vite/client assets. |
| DICT-9 | A reader double-taps a word or holds a sentence | Its free dictionary help opens or sentence vocabulary is prepared | Show the best direct or contextually corroborated entry and primary sense first. Honor a validated AI-preferred sense ID; otherwise prefer a common noun over a proper name for an uncontextualized homograph and an adjective when the inflected word precedes a noun. Keep alternative entries and senses behind **More**. Keep compact Wiktionary attribution visible with the complete source and license in an accessible disclosure. Prefetch only useful candidate words with bounded parallel word-only requests, omit filler and common possessive forms by default unless explicitly tapped, prioritize explicitly tapped words in that sentence, and deduplicate by canonical lemma without duplicate cards. When a dictionary card covers an AI term by verified exact sense or normalized canonical lemma, show the card only; retain unmatched terms and separable/phrase meanings. Never invent a gloss. Dictionary help remains available if contextual AI fails. |

### Phase B contextual paragraph analysis

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AI-33 | A reader deliberately holds one sentence and has approved the existing help consent | Sentence analysis runs | Use the full bounded paragraph only as context and generate an answer for the exact selected sentence. Return one to three useful, targeted dictionary-backed terms, prioritizing ambiguous senses and genuine separable verbs or idioms over obvious words. Return two short progressive English hints: the first directly quotes German and gives an actionable attention cue; the second quotes German and explains its role in this sentence, with a concise example. Keep a natural whole-sentence translation. Avoid repeating a German paraphrase where dictionary-backed glosses and hints already explain the term. Validate every vocabulary entry/sense against the pinned dictionary; render its canonical English gloss, not a model-invented gloss. Resolve separable verbs only when the exact combined dictionary candidate is validated. Omit unrequested standalone function words and unsupported terms without dropping hints or translation. |
| AI-34 | The same sentence is requested from another tab, help tab, or contextual word control, or a different sentence is deliberately selected | Results are requested or arrive in any order | Coalesce identical in-flight requests and reuse only complete validated results keyed by book, consent/version, exact paragraph and sentence range. Reuse one sentence answer across Vocabulary, Hints, Translation, and contextual word help; uncovered words keep their free dictionary entry and do not trigger another request for that sentence. A deliberate lookup of another sentence is a separate lookup. Preserve one successful AI lookup per new sentence, the existing 30/day allowance, consent, and shared $2 ceiling. |
| AI-35 | A reader deliberately holds a sentence and has approved contextual-AI consent | Sentence help runs | Highlight only the selected sentence, determined with `Intl.Segmenter("de", { granularity: "sentence" })` and trimmed whitespace, using UTF-16 half-open offsets into the original paragraph. Keep Vocabulary, Hints and Translation tabs. Send the existing paragraph request with the exact sentence range; use the complete paragraph as context but stream and validate only one answer against global paragraph word IDs. Do not construct dictionary candidates or generate answers for other sentences, or prefetch AI in the background. Reuse the sentence result across tabs, tabs/windows and contextual word help; a different deliberately selected sentence has its own cache and lookup. Parse NDJSON incrementally and cache only a complete validated stream scoped to book, consent/version, exact paragraph and sentence range. Show free dictionary vocabulary immediately and keep it useful on preflight or mid-stream failure. EOF without `complete`, malformed, or incomplete results are failures and never cached. Do not send on reading, navigation or tab changes; keep the existing disclosure, allowance, dismissal, focus and reader navigation behavior. |
| AI-36 | A client sends `POST /api/help` with `{ paragraph, selection, sentence: { start, end } }` and `Accept: application/x-ndjson` | The server handles one selected-sentence stream | Validate `sentence` against `Intl.Segmenter('de', { granularity: 'sentence' })` with trimmed whitespace and half-open UTF-16 offsets, containing `selection` when non-null. Keep existing preflight HTTP error responses (JSON/status) before streaming commits. Dispatch one OpenRouter `stream: true` strict structured-output request on the pinned Parasail FP8 ZDR route with no retry, no retention, existing pricing/context/output caps, consent, origin, guest, quota and ledger checks. Include bounded full-paragraph context but build dictionary candidates only for the selected sentence. Stream exactly one NDJSON `{ type: 'sentence', start, end, answer }`, using global paragraph word IDs, no invented IDs or glosses, at most three targeted vocabulary terms (one to three when useful), two short progressive English hints with a directly quoted actionable first cue and a quoted second explanation of the phrase's role plus a concise example, a whole-sentence translation, dictionary-backed content-word senses, and corroborated word focus when requested. Avoid redundant German paraphrase prose when it does not add meaning. Settle one new lookup only after validated terminal completion and usage; emit `{ type: 'complete', allowance }` then. Emit `{ type: 'error', allowance?, providerBusy? }` and retain the existing held-cost policy on truncation, malformed output, missing usage, upstream error, or client disconnect. Keep the DB connection alive through the stream and settle once even on client disconnect. Retain legacy non-stream `POST /api/help` requests for QA and existing tests. |

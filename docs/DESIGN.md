# Reading interactions

Use a quiet, paginated page with legible serif text, generous margins and no permanent word highlights or paragraph icons.

| Intent | Interaction |
| --- | --- |
| Keep reading | A single tap on text never opens assistance |
| Turn page | Swipe horizontally across text or blank space, or use the arrows beside the page count |
| Define | Double-tap the same word |
| Explore | Hold a paragraph |
| Return | Close, tap the backdrop or pull down on the handle |

Cancel a pending hold on movement, cancellation or a second pointer. Suppress the release after a recognized gesture so it cannot activate the next surface. Preserve system edge navigation and zoom. Test native selection conflicts. Provide an accessible button route to assistance.

## Bottom sheet

Use a fixed bottom sheet for v0. Keep the underlying page still even when its last line is covered. Check that dismissal returns focus to the passage. Test the trade-off on short screens before adding adaptive placement.

Paragraph tabs run horizontally in this order.

- **Vocabulary** opens first. Show German explanations, English on request and Show more words.
- **Hints** provides a small clue, then another on request. For “Das Buch gefällt mir”, point out who experiences the feeling before giving away the sentence.
- **Translation** shows the full paragraph in English on request.

Show loading and failure states inside the sheet. Allow immediate dismissal. Never replace a newer selection with a late result.

### Contextual help in the private preview

The reader never substitutes stored answers for live processing. Built-in practice uses the same help sheet without requiring an import. The server admits only fixed practice selections during an approved window.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| HELP-1 | A sample or an imported book | Read, select, switch tabs or close | No automatic request. Highlight the exact word or paragraph and keep the page still. |
| HELP-2 | An eligible word | Explicitly send after signing in | Display the validated answer for this exact occurrence with an optional English gloss. |
| HELP-3 | An eligible paragraph | Explicitly send | One request supplies Vocabulary, two progressive Hints and Translation. Tab changes send nothing. |
| HELP-4 | A pending request | Dismiss or change selection | Never display a stale answer over a new selection. |
| HELP-5 | An invalid answer, network problem or denial | A request finishes | Stop with an unavailable message. No automatic retry or substitute answer. |
| HELP-6 | The service is closed or the selection is unsupported | Open help | Explain unavailability. Keep paragraph tabs. No definitions, hints, translations or send button. |
| HELP-7 | Protected staging Library outside a friends window | Choose **Try practice EPUB** | Open the bundled original via the importer, without a picker, download prompt or help submission. Repeating it resumes one matching import even if reload interrupts the last position write. Leave the built-in sample separate. Use OPEN-2–5 for cancellation and recovery. Hide this action outside staging. |

### One-person pilot safety contract

The optional practice pilot is closed by default. Only the original train example may qualify during a short, approved staging window. No other imported text qualifies.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| PILOT-1 | A proposed request | Deployment, verified account, consent, configuration or exact input is missing or invalid | Deny before spending or sending prose. Reading keeps working. |
| PILOT-2 | An approved pilot account | Multiple attempts race, repeat or exceed either limit | Reserve one request and its maximum cost atomically before sending. Permit one in flight. Reject duplicates, storage failures and overages. Never refund an uncertain outcome. |
| PILOT-3 | A reserved, consented request | The server exercises the provider contract | Send only the selected paragraph with necessary word metadata through the restricted OpenRouter route. Validate bounded answers. Reject failures without retries, tools or weaker routing. |
| PILOT-4 | The protected staging origin during an approved practice window | Choose the pilot for “stieg” or the whole train sentence | Sign in with an email code. Show the exact paragraph and selection, name OpenRouter and downstream OpenAI, and require **Send to OpenRouter** for each new attempt. Login, tab changes and dismissal send no text. Allow a return to the selection. |
| PILOT-5 | One consented send | Pending, successful, denied or failed | Show progress and a labeled validated answer for this occurrence only, or a safe stop message. No automatic retry. A closed sheet cannot take over another selection. Exclude production, other hosts, expired windows and all other passages. |

### Friends beta

Keep this exercise separate from the one-person pilot. Reuse verified sign-in and the companion. Restrict processing to fixed examples and reserve both budgets together before requesting help. A shared URL, a stale session or a changed request must never authorize spending. No production access, general book help, signups or automatic invitations.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| BETA-1 | Approved staging window and branch origin | Choose **Try AI examples** | Open three original German sentences without Files, a download or any change to the bookshelf. When the window expires, return from examples to Library. Outside the window the route and action are closed. |
| BETA-2 | A selected word or paragraph | Sign in and review the selection | Highlight the exact occurrence, identify OpenRouter and OpenAI, disclose paid processing and require a separate send. No text leaves during selection or sign-in. Accept only fixed example and target identifiers. |
| BETA-3 | A verified named tester | Two requests compete for the final user or shared allowance | Commit both reservations or neither. Deny unknown, revoked, expired, repeated, over-limit and unavailable requests before calling the provider. No refunds on uncertainty. |
| BETA-4 | A consented example | A response arrives or fails | Show a validated answer for the current occurrence or a clear stop message. Ignore dismissed results. Never substitute an answer. One paragraph send covers all tabs. |
| BETA-5 | Identical example text across checks | Compare results | Distinguish boarding from a price increase and both senses of “Bank”. Require exact word references, gradual language hints and a faithful translation. Separate fixture evidence from live quality review. |

## Library and reading journeys

| Starting point | Action | Result |
| --- | --- | --- |
| Reader | Tap the contents icon | Open full-page Contents at the current section. Choose a row to jump and save its word, or dismiss to keep your place. |
| Reader | Tap the centered title | Open word and paragraph help controls without leaving the page. |
| Reader | Tap Lesy at top left | Return to the library, with the last opened book first. |
| Reader | Double-tap a word or hold a paragraph | Highlight the exact selection while the sheet is open. Imported books show availability and a per-request disclosure. An explicit action starts help. Only validated live responses appear. |
| Sheet | Tap ×, tap outside or pull the handle down | Remove the highlight and restore focus without moving the page. |

### Opening a book

One built-in reader handles all books. Choosing Das letzte Licht opens the practice story directly. Import EPUB opens Files and validates the selected DRM-free book locally. The Library remains visible while opening. The page and its controls appear together when the reader is ready.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| OPEN-1 | No imports | Library becomes idle or Files is dismissed | The sample and Import EPUB are available. No phantom row appears. |
| BOOK-1 | A fresh Library | Open the Grimm selection or import its EPUB through Files | The original German sample remains available. Both paths show a real printed index, chapter links, a source and license page and the same text. Only imports are removable. |
| BOOK-2 | The Grimm reader | Swipe across blank space, choose a chapter, resize or reopen | Move one page per swipe, start each tale on a fresh page and restore the reading position independently of the practice sample. Selection stays local, including during a pilot. |
| OPEN-2 | A file, sample or saved book | Opening takes time | Show a visible, named “Opening book” status with Cancel in Library. No page count or page controls appear. |
| OPEN-3 | A valid book | Opening succeeds | The first visible reader frame shows readable text at the requested location with its measured current and total pages. A genuine one-page book can show 1 / 1. |
| OPEN-4 | An invalid file or failed read or save | Opening fails | Explain the error and offer Retry and Back to library. Leave the shelf and saved position intact. Retry can succeed without a duplicate. |
| OPEN-5 | An opening is pending | The reader cancels | Restore the originating control. Late success or failure cannot add a pending file, change books, steal focus or replace a later result. |
| OPEN-6 | An existing book, including an experimental import | Continue reading now or after reload | Show the page containing the saved word without reimport or an engine choice. Refreshing the same title and ordered text retains that word and one row. Different text stays separate. |
| TURN-1 | A readable page | Swipe across blank space or text, use an arrow button or press an arrow key | Move exactly one page in the requested direction within bounds. A swipe cancels selection and a hold never turns the page. |

Opening has no simulated delay, placeholder count or second renderer.

### Reading references

[Substack’s app introduction](https://on.substack.com/p/substackapp) describes one place to collect subscriptions and a focused reading experience. Lesy keeps import on the shelf and keeps the centered title between a library shortcut and a contents icon.

[Medium’s type study](https://medium.design/cast-of-characters-17eaa82755cf) explores a serif and sans-serif pairing. Lesy keeps the story in a local serif stack and uses the system sans serif for controls and the running title. The lighthouse cover is original.

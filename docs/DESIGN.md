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

Show loading and retry states inside the sheet. Allow immediate dismissal. Never replace a newer selection with a late result.

### Contextual help in the private preview

The first server exercise uses prepared German examples only. Keep the existing reading gestures, location and tabs. Live AI, accounts and persistent help history are outside this change.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| HELP-1 | A local import | Read, select, switch tabs or close | Nothing is sent to the help endpoint. For a supported selection, explain what would go to Lesy and that the demo uses no AI. An explicit send action is required for every new request. |
| HELP-2 | A supported word | Send the example | Send only its paragraph and exact range. Show a labeled German definition and optional English gloss for that occurrence. Distinguish repeated words and separated verbs in context. |
| HELP-3 | A supported paragraph | Choose any tab and send | One request supplies Vocabulary, two progressive language hints and a plain-English Translation. Keep the chosen tab. Switching tabs or reopening the same result sends nothing further. |
| HELP-4 | A pending request | Switch tabs, dismiss or select again | Announce progress, permit closing and reuse the same pending request. Late results cannot replace newer selections, steal focus or change the page. |
| HELP-5 | A network failure or invalid answer | The request finishes | Show no partial answer. Allow explicit Retry with the same disclosure. Access denial and unsupported passages explain unavailability without prompting another send. Keep all paragraph tabs. |
| HELP-6 | An unsupported selection, the built-in story or a production deployment | Open help | Unsupported text stays on device. Keep prepared sample notes available and reading independent of the service. No live provider is reachable. |
| HELP-7 | Protected staging Library | Choose **Try practice EPUB** | Open the bundled original via the importer, without a picker, download prompt or help submission. Repeating it resumes one matching import even if reload interrupts the last position write. Leave the handwritten sample separate. Use OPEN-2–5 for cancellation and recovery. Hide this action outside staging. |

### One-person pilot safety contract

The optional practice pilot is closed by default. Keep prepared answers separate. Only the original train example may qualify during a short, approved staging window. No other imported text qualifies.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| PILOT-1 | A proposed request | Deployment, verified account, consent, configuration or exact input is missing or invalid | Deny before spending or sending prose. Reading and the prepared demo keep working. |
| PILOT-2 | An approved pilot account | Multiple attempts race, repeat or exceed either limit | Reserve one request and its maximum cost atomically before sending. Permit one in flight. Reject duplicates, storage failures and overages. Never refund an uncertain outcome. |
| PILOT-3 | A reserved, consented request | The server exercises the provider contract | Send only the selected paragraph with necessary word metadata through the restricted OpenRouter route. Validate bounded answers. Reject failures without retries, tools or weaker routing. |
| PILOT-4 | The protected staging origin during an approved practice window | Choose the pilot for “stieg” or the whole train sentence | Sign in with an email code. Show the exact paragraph and selection, name OpenRouter and downstream OpenAI, and require **Send to OpenRouter** for each new attempt. Login, tab changes and dismissal send no text. Allow a return to free help. |
| PILOT-5 | One consented send | Pending, successful, denied or failed | Show progress and a labeled validated answer for this occurrence only, or a safe stop message. No automatic retry. A closed sheet cannot take over another selection. Exclude production, other hosts, expired windows and all other passages. |

## Library and reading journeys

| Starting point | Action | Result |
| --- | --- | --- |
| Reader | Tap the contents icon | Open full-page Contents at the current section. Choose a row to jump and save its word, or dismiss to keep your place. |
| Reader | Tap the centered title | Open word and paragraph help controls without leaving the page. |
| Reader | Tap Lesy at top left | Return to the library, with the last opened book first. |
| Reader | Double-tap a word or hold a paragraph | Highlight the exact selection while the sheet is open. Imported books show availability and a per-request disclosure. An explicit action starts help. Prepared examples are clearly labeled. |
| Sheet | Tap ×, tap outside or pull the handle down | Remove the highlight and restore focus without moving the page. |

### Opening a book

One built-in reader handles all books. Choosing Das letzte Licht opens the sample with prepared notes. Import EPUB opens Files and validates the selected DRM-free book locally. The Library remains visible while opening. The page and its controls appear together when the reader is ready.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| OPEN-1 | No imports | Library becomes idle or Files is dismissed | The sample and Import EPUB are available. No phantom row appears. |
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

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

- **Vocab** opens first. Show German explanations, English on request and Show more words.
- **Hints** provides a small clue, then another on request. For “Das Buch gefällt mir”, point out who experiences the feeling before giving away the sentence.
- **Translation** shows the full paragraph in English on request.

Show loading and retry states inside the sheet. Allow immediate dismissal. Never replace a newer selection with a late result.

## Library and reading journeys

| Starting point | Action | Result |
| --- | --- | --- |
| First launch | Choose Das letzte Licht | Open the sample with prepared reading notes. |
| Library | Import EPUB → Files → choose a DRM-free book | Validate the file locally, save extracted text and open it. Cancellation leaves the shelf unchanged. Invalid files show an error without adding a book. |
| Reader | Tap the contents icon | Open full-page Contents at the current section. Choose a row to jump and save its word, or dismiss to keep your place. |
| Reader | Tap the centered title | Open word and paragraph help controls without leaving the page. |
| Reader | Tap Lesy at top left | Return to the library, with the last opened book first. |
| Library after reload | Choose Continue reading | Restore the page containing the saved word. Reimporting the same title and identical ordered passages refreshes the index in place. Different text with the same title stays separate. |
| Reader | Double-tap a word or hold a paragraph | Highlight the exact selection while the sheet is open. Imported books show availability and a per-request disclosure. An explicit action starts help. Local demo, sample and OpenAI answers have distinct labels. |
| Sheet | Tap ×, tap outside or pull the handle down | Remove the highlight and restore focus without moving the page. |

### Reading references

[Substack’s app introduction](https://on.substack.com/p/substackapp) describes one place to collect subscriptions and a focused reading experience. Lesy keeps import on the shelf and keeps the centered title between a library shortcut and a contents icon.

[Medium’s type study](https://medium.design/cast-of-characters-17eaa82755cf) explores a serif and sans-serif pairing. Lesy keeps the story in a local serif stack and uses the system sans serif for controls and the running title. The lighthouse cover is original.

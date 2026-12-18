# Reading interactions

Use a quiet, paginated page with legible serif text, generous margins and no permanent word highlights or paragraph icons.

| Intent | Interaction |
| --- | --- |
| Keep reading | A single tap on text never opens assistance |
| Turn page | Swipe horizontally or use accessible previous and next buttons |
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

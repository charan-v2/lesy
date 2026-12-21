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

## Library and reading journeys

Use one reader and one Library in every build. Account design, login, remote assistance and spending limits are deferred. Keep all reading and selection local.

| ID | Given | When | Then |
| --- | --- | --- | --- |
| LIB-1 | A new Library | Open the app on phone or desktop | Samples lists Das letzte Licht and Zwei Märchen first. Imported books has a labeled plus and no invented rows. User is visibly disabled at top right. No practice import, beta or sign-in action. |
| LIB-2 | A sample | Tap its row, open it again or pick the same text through Files | Resume the sample without adding an import. Show only one row for an existing exact copy, using the latest position without erasing either record. Different text with the same title remains separate. |
| LIB-3 | A local EPUB | Use the plus under Imported books, cancel or confirm deletion | Open Files. Keep new books and their remove actions in Imported books only. Deleting one saved copy leaves all other positions intact. |
| LIB-4 | Any book | Open, turn, jump, resize, reload or reach the last page | The full row opens the book. Show a small decorative arrow and saved-word percentage, starting at 0% and reaching 100% on the final page. Resume by word after reflow. No start or continue labels. |
| HELP-1 | A readable page | Tap the running title, chapter line, EPUB heading or ordinary text once | No selection, controls or page movement. Only actual contents links navigate. |
| HELP-4 | Reading text | Double-tap a word or hold a paragraph | Highlight the precise selection. Offer keyboard and screen-reader selection separately from the title. Dismiss with ×, backdrop, Escape or a downward handle drag. Restore focus and place. |
| HELP-6 | A selection | Read the sheet or switch paragraph tabs | Keep Vocabulary, Hints and Translation in that order. Explain unavailability. No canned answers, sign-in, submission or network requests. |
| TURN-2 | The reader | Tap the contents icon or Lesy | Full-page Contents opens at the active chapter. Jump or close without moving. Lesy returns to the grouped Library. |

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

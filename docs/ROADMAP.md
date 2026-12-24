# Implementation roadmap

## M1 · Prove the reader interaction

Build a Vite React TypeScript reader spike. Provide an original, small EPUB fixture and a local file picker. Test a renderer behind a narrow adapter. Add only a temporary selection inspector showing the selected text and its location. No AI, hosting or account setup.

### Acceptance checks

- [ ] A clean checkout has documented install, run, build, type-check and test commands and a committed lockfile.
- [ ] Open a reflowable EPUB in reading order. Handle invalid and encrypted files with a useful message.
- [ ] On a phone-width viewport, swipe forward and back without clipping or skipping text.
- [ ] Single tap does nothing to text. A double-tap identifies the exact occurrence of a repeated word. Holding selects only the sentence at the touch point, even across a page boundary.
- [ ] Swiping cancels a hold. Dismissing the inspector leaves the same page visible. Test the final line.
- [ ] Test inline emphasis, umlauts and “Er stieg in den Zug ein.” Preserve the offsets of both verb parts.
- [ ] Run Vitest and Playwright checks. Document a physical iPhone Safari run separately, recording any native gesture conflict or pending check.

### Current reader and next decisions

The [Library and reading journeys](DESIGN.md#library-and-reading-journeys) cover local reading, persistence and the selection sheet. The [staging pilot](ARCHITECTURE.md#staging-prerequisites) adds optional email-code sign-in and budgeted help. Verify the full staging journey and actual language quality before any release decision. Keep local reading account-free.

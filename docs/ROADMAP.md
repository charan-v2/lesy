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

## Next targeted improvement · Sentence-only contextual help

- [ ] Keep the whole paragraph as bounded context, but construct AI dictionary candidates and generate an answer for only the deliberately selected sentence.
- [ ] Reuse one complete, validated sentence answer across Vocabulary, Hints, Translation, contextual word help, tabs and reopenings. Key in-flight and resolved work by book, consent/version, exact paragraph and sentence range. A different deliberate sentence lookup may use a separate daily lookup.
- [ ] Emit one sentence event then terminal completion; deduct one lookup only on valid terminal success. Never cache incomplete or failed streams. Preserve free dictionary results on all AI failures.
- [ ] Cover long paragraphs and a 12-sentence original-text fixture selecting sentence two: exactly one generated answer, one candidate group, full bounded paragraph context, and one settlement. Retain realistic metadata-heavy transport-size coverage.
- [ ] Run typecheck, unit tests, build and the complete mocked Playwright suite. Live staging verification remains a separate authorized manual gate; do not run paid inference or change keys, database, caps, commit, push or deploy.

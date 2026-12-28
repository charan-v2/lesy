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

## Next targeted improvement · Bounded sentence batches and latency

- [x] Deterministically group at most two consecutive sentences under 34 combined word IDs/320 combined characters, leaving an oversized sentence alone, and preserve the original bounded paragraph context.
- [x] Stream the selected answer first, reuse the same complete batch across both covered sentences, free dictionary vocabulary, tabs and reload, and debit one lookup only on validated completion.
- [x] Compact the candidate prompt without weakening dictionary validation or the provider privacy/budget safeguards. Cover malformed, missing, reordered or duplicate events, consent withdrawal, delayed neighbor selection, and outside-batch explicit requests with synthetic regressions.
- [ ] Verify live staging on fresh original text, measure time to first answer and terminal completion, and confirm the same lookup covers its neighbor. Do not claim improved latency without measurement; production promotion requires review.

## V0 · Release readiness (scope freeze)

- [ ] AI-39: improve concrete, progressively helpful A2–B1 hints and evaluate on original cases without requiring personalization.
- [ ] Run typecheck, unit, build, phone-width browser suite; confirm staging commit and fresh live sentence batch and dictionary flow, with human-reviewed hint quality and exact quota/caching evidence.
- [ ] Confirm known limitations and remaining evaluation/device coverage before promotion. Hold production for release review. No new learning diagnostic, learner scores, login or quizzes.

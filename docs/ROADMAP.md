# Implementation roadmap

## M1 · Prove the reader interaction

Build a Vite React TypeScript reader spike. Provide an original, small EPUB fixture and a local file picker. Test a renderer behind a narrow adapter. Add only a temporary selection inspector showing the selected text and its location. No AI, hosting or account setup.

### Acceptance checks

- [ ] A clean checkout has documented install, run, build, type-check and test commands and a committed lockfile.
- [ ] Open a reflowable EPUB in reading order. Handle invalid and encrypted files with a useful message.
- [ ] On a phone-width viewport, swipe forward and back without clipping or skipping text.
- [ ] Single tap does nothing to text. A double-tap identifies the exact occurrence of a repeated word. Holding selects the full paragraph, even across a page boundary.
- [ ] Swiping cancels a hold. Dismissing the inspector leaves the same page visible. Test the final line.
- [ ] Test inline emphasis, umlauts and “Er stieg in den Zug ein.” Preserve the offsets of both verb parts.
- [ ] Run Vitest and Playwright checks. Document a physical iPhone Safari run separately, recording any native gesture conflict or pending check.

### Later milestones

2. Refine typography and add the companion sheet with deterministic examples.
3. Connect contextual AI with validated output, privacy controls and a small German evaluation set.
4. Persist books, anchors and cached explanations. Verify offline reopening.
5. Test a private deployment on an iPhone over two reading sessions. Record friction, comprehension, cost and response time.

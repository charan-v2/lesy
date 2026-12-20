# Lesy post-build checklist

This is a required manual review. No executable hook is installed.

## Before editing

- [ ] Turn the request and corrections into observable acceptance checks. The latest explicit requirement wins over earlier assumptions. Include a nearby regression risk.
- [ ] Reproduce bugs through the user's entry point. Make a fixture or test fail before the fix and pass afterward. State any gap in reproduction.

## Check affected paths

- [ ] **Reader** — Try short and long chapters, early and late pages. Swipe on text and blank space. Check one turn per swipe, selection gestures and keyboard access. Verify controls appear on the requested screen and disappear from their former location.
- [ ] **Layout** — Compare rendered text and container bounds on narrow and short screens with enlarged text. Scroll Contents, jump, resize and reopen. Verify focus and saved position.
- [ ] **Library** — Try existing imports first. Only require reimport when necessary and explain why. Via Import EPUB, vary book size, EPUB 2 NCX, EPUB 3 nav and missing links. In isolated storage, verify migration, reload, cancel, deletion and unaffected books.
- [ ] Run applicable [repository checks](../README.md#checks). For docs alone, render Markdown and follow links.

## Before handoff

- [ ] Review the diff, branch and commit. Before calling a preview live, match its deployment to the exact SHA and smoke-test the journey at the intended URL. A push or green CI alone is insufficient.
- [ ] Note **symptom → missed assumption → guardrail → evidence**. For example, clipped title → assumed visible text fits → assert bounds → failed before and passed after. Update tests or this checklist only for reusable lessons. Keep secrets, private details and copyrighted passages out. Use original or licensed fixtures.
- [ ] Give one result with changes, checks and gaps. Separate emulation from physical iPhone Safari and VoiceOver testing. Complete repeatable QA yourself.

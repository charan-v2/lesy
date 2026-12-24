# Lesy release gate

Required manual review. No executable hook or Spec Kit installation is needed.

## Before code

- [ ] Apply the latest explicit request. Write the affected Given / When / Then outcomes in [DESIGN.md](DESIGN.md) first. Keep the IDs stable. In the task or PR, record the smallest plan, non-goals, risk to adjacent behavior and data, and any unresolved decision.
- [ ] Trace each changed ID to a test or manual check. Compare the contract, plan and tests for contradictions. Reproduce each bug from the user entry point with a failing regression before fixing it. Delay real dependencies deterministically for pending states. Record any gap in reproduction.

## Reader release matrix

Run affected rows for a change and the full matrix before release. Record pass, failure or unverified with evidence for each environment. Use isolated storage and original or licensed fixtures.

| Coverage | Evidence to collect |
| --- | --- |
| [LIB-1–4](../tests/library.spec.ts) · Single Library | Check phone and desktop. Samples come first, User reflects sign-in availability and plus opens Files. Compare a matching copy and a different text sharing the title. Verify progress through reflow, reload and the final page. No duplicate samples or separate beta screens. |
| HELP-1, HELP-4, HELP-6 · Selection | Tap both the header and a printed heading. Neither opens controls. Verify deliberate gestures and keyboard selection, tabs, no automatic submissions and restored focus. |
| [AI-1–5](../tests/ai.spec.ts) · Optional help | Test first-book tip, sign-in in place, both start orders, exact consent, one charged lookup, tab reuse, uncovered words, reload, failure, dismissal, sign-out and account isolation. |
| [AI-6–7](../src/service.test.ts) · Limits | Check denied sessions, schema, route and pricing failures, no provider retry, [concurrent PostgreSQL reservations](../tests/meter.mjs), Berlin reset and the shared ceiling. Report actual OTP and inference separately from test doubles. |
| [OPEN-1–3](../tests/opening.spec.ts) · Files and Library | Empty imports, canceled picker, cold import and slow open. Inspect the first visible frame for readable text **and** measured page position. A matching counter or mounted node alone cannot pass. |
| OPEN-4–5 · Recovery | Invalid file, interrupted read or save, retry, back and cancellation followed by a late completion. Check focus, row count and saved word. |
| [OPEN-6](../tests/opening.spec.ts) · Persistence | New and existing imports. Compare the visible passage on warm reopen, reload and resize. Check matching reimport only for index changes. Cancel and confirm deletion independently. |
| Navigation and layout | Small and large EPUB 2/3, broken and nested links, early and late jumps, printed and app Contents. Check text bounds, fresh chapter starts, current marker and focus at narrow widths, short heights and enlarged text. |
| TURN-1 · [Text](../tests/mobile.spec.ts) and [blank space](../tests/contents.spec.ts) | Short and long pages. Swipe both directions on blank space and text. Verify buttons and keyboard, boundary states, tap, double-tap, hold, cancellation and the three companion tabs. Check controls on the requested screen and their absence from former locations. |
| Device coverage | Record actual iPhone Safari Files, touch, native selection, edge navigation, zoom and VoiceOver separately from desktop WebKit and mobile Chromium emulation. Never infer device success from either. |

## Before handoff

- [ ] Run applicable [checks](../README.md#checks), inspect the diff, confirm branch and SHA. For docs, render Markdown and follow links. Match the protected deployment to the exact SHA and repeat the affected journey there before reporting it live. Record access blockers. A green build cannot verify the UI.
- [ ] For each bug record symptom → missed assumption → reusable guardrail → evidence. Keep durable lessons in the contract or tests. Exclude personal details, copyrighted passages and secrets. Give one consolidated result with checks and gaps. Own repeatable QA.

Adapted from [Spec Kit’s quickstart](https://github.github.com/spec-kit/quickstart.html), [cross-artifact consistency checks](https://github.com/github/spec-kit/blob/main/docs/reference/agentic-sdd.md) and [Playwright’s user-visible testing guidance](https://playwright.dev/docs/best-practices).

AI-21 guest gate: verify protected alias, no Lesy login, denied tampered cookies, shared-network and parallel limits, import and local reading. For authorized live QA use only original samples or original QA imports. Record before/after ledger and verify one word lookup, cached paragraph tabs and unchanged allowance across views. Keep production off pending review. AI-31 authorizes the canonical production guest gate after review and exact staging verification.

AI-28–30 · Use an original multi-sentence import. Check fresh consent, remember/reload, withdrawal, provider change, no background sends and no retry on failure. Verify the allowance across all tabs, English clues, event order, selective vocabulary, direct function words and full translation. Capture the User inset and single Original paragraph divider on a phone-sized viewport. Distinguish local fixtures from paid model evidence.

AI-31–32 · Confirm the compact User sheet, disclosure expansion/collapse and withdrawal on mobile. Check denied disabled flags, other branches and other origins without any provider dispatch; verify production public access, exact SHA, quota and a single authorized real lookup after staging passes. Never raise the shared cap or enable historical routes.

DICT-1–5 · Verify pinned Kaikki SHA-256, reproducible import into `data/dictionary/`, benchmark coverage (`trug`, `Flasche`, `Strömung`, `Leuchtturm`, `Bank`, `vorbeifahren`) and explicit case-sensitive misses (`bank`, `flasche`), `Bänke`/`Banken` etymology separation, validated opaque IDs, bounded POST validation, no query/passage logging, fail-closed integrity errors and zero client bundle growth.

DICT-6–8 · On phone-sized Chromium, verify a double-tap automatically shows the real packaged dictionary entry, inflected lemma, article/plural, English senses and attribution, without consent or an AI request. Check exact POST body/privacy headers, repeated-word cache and in-flight coalescing, independent out-of-order word results, explicit miss and network retry with no AI fallback. Run the package verifier and build; confirm all 256 pinned shards are present only in the dictionary/help function artifacts and absent from Vite output.

AI-33–34 · With only synthetic provider responses, hold a multi-sentence paragraph and verify two hints, complete translation, useful dictionary-backed vocabulary and separable-verb candidates. Overlap a delayed word request with paragraph analysis, repeat the word while pending, then request a second word. Resolve responses in varying order; verify the saved analysis keeps its original hints/translation, merges only missing contextual vocabulary, and uses one successful lookup without exceeding 30/day or the existing shared $2 ceiling. Never invoke paid inference or write to a live database for local verification.

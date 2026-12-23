# Technical decisions

## One reader

Vite builds a React and TypeScript reader. The optional Vercel function handles protected staging lookups. Local, staging and production builds use the [same Library and reader](DESIGN.md#library-and-reading-journeys). Deployment protection is independent of the app. The [local test server](../server/index.ts) serves the built files.

Samples load from the two same-origin EPUBs on disk. Files supplies a local archive. Both use the [EPUB adapter](../src/reader.ts) to validate the archive and extract plain text, chapter destinations and safe internal links. React renders text in paginated CSS columns. No EPUB script, style, image or remote target is loaded. See the [engine evaluation](ENGINE-FIT.md) for limits.

## Local data

The [Library](../src/library.ts) uses IndexedDB on the current origin. The books store holds parsed imports. The items store holds each title, saved word ordinal, last opened time and percentage. Samples use fixed IDs and save only their position record. Tab storage bridges interrupted position writes on immediate reload. Removing an import deletes its own two records in one transaction.

Word ordinals survive column reflow. The Library derives progress from the saved word and total word count, with 100% for a final page. A matching title alone never combines records. Matching spine order, paragraph numbers and all passage text allow the Library to show a previous copy under its sample with the most recent position. No stored copy is discarded.

## Selection and consent

The [selection sheet](../src/SelectionHelp.tsx) identifies the exact occurrence in a paragraph. Opening a book, signing in and switching tabs never send text. An explicit lookup sends at most 1,200 characters in one paragraph and optional word offsets. No book identifier, title, neighboring context or email goes to the model. The [server](../server/service.ts) checks the branch, origin, Supabase identity and verified OTP method, consent and input boundaries. It treats the passage as data and validates the returned JSON, surface forms and offsets before accepting an answer. No tools, markup, redirects, provider fallback or automatic generation retry are available.

One explanation covers the selected word, a few related terms, two language hints and a translation. Word view filters to the exact occurrence, including separated particles. This version has no offline dictionary. Uncovered words require explicit approval. Session storage holds cached explanations keyed by book, account, location, content digest and response version. Sign-out and account change clear them. No passage, answer or content digest enters the server database. The browser can retain a selected explanation through a reload in the same tab.

## Staging prerequisites

Keep deployment protection enabled. Use the stable staging hostname. Scope all new variables to Preview and the staging Git branch, with no client prefix. Verify these independently before enabling real help.

1. In the dedicated Lesy Supabase project, enable email, confirm-email verification and new user registration for on-demand code sign-in. Configure [both confirmation and magic-link templates](https://supabase.com/docs/guides/auth/auth-email-passwordless) to show `{{ .Token }}` instead of a login link. Check OTP expiry, rate limits and sender. The [default sender](https://supabase.com/docs/guides/auth/auth-smtp) supports project team addresses only and currently limits mail to two messages per hour. Friends require verified custom SMTP or a managed send-email hook. No invitations. Confirm `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` belong to the dedicated project. Only then set `LESY_EMAIL_OTP=verified`.
2. Apply [meter.sql](../server/meter.sql) exactly once in that dedicated project. Never recreate the ledger on deploy. Configure login securely for the new `lesy_meter` role and put its transaction pooler URI in server-only `LESY_DATABASE_URL`. Use PostgreSQL scheme, username `lesy_meter.PROJECT_REF`, encoded password, the project's pooler hostname, port 6543 and database postgres without query parameters. The driver verifies the pooler hostname and certificate against the [Supabase public database CA](../server/supabase-ca.ts). Review on CA rotation and before April 2031. No admin or service-role key. The role can execute the private function and cannot edit the ledger directly.
3. Confirm [OpenRouter key metadata](https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key) shows a non-renewing $2 cap with all $2 available before the first lookup. Keep auto top-up and BYOK off. The server-side staging build checks the installed `OPENROUTER_API_KEY` and [endpoint eligibility](https://openrouter.ai/docs/api/api-reference/endpoints/list-endpoints-zdr) via read-only metadata requests. Its preflight logs booleans only. It never calls inference. Runtime repeats the checks.
4. Verify OpenRouter input/output logging, training and prompt sharing are disabled. Require [ZDR only](https://openrouter.ai/docs/guides/features/zdr) with Safety Retention excluded in account policy or a dedicated key guardrail. A request with `zdr: true` inherits the policy. ZDR still has legal and mandatory abuse-reporting exceptions. Review the single [model](https://openrouter.ai/qwen/qwen3-235b-a22b-2507), exact DeepInfra FP8 route, current [routing controls](https://openrouter.ai/docs/guides/routing/provider-selection) and [structured responses](https://openrouter.ai/docs/guides/features/structured-outputs). Require explicit false for Safety Retention on that endpoint. Only after these checks and operator approval set `LESY_ROUTE_APPROVAL=deepinfra-fp8-zdr-only-no-logging-v1` and redeploy staging. Remove approval and redeploy to stop new lookups. Disable the restricted login to stop database access. Keep usage history.

## Accounting

The private ledger serializes reservations under a singleton row lock. A UUID identifies each request. One in-flight lookup per account can cross Berlin midnight and counts on its start day. The server reserves 320,000 microdollars before dispatch. Even the 262,144-token context at $0.09 per million plus 1,600 output tokens at $0.55 per million totals $0.02447296. No request surcharge is allowed. Reserve once against a permanent 2,000,000-microdollar ceiling. A validated answer uses one daily slot and keeps the greater of rounded-up reported cost and full list token price. Failed, timed-out or ambiguous requests retain their entire reservation and cost zero successful lookups. A pending reservation expires after two minutes without releasing money. A small remaining balance may be unusable when it cannot cover the full next hold. The database stores only account and request IDs, times, status and usage. The app never logs selections or provider payloads.

Follow [AI-1 through AI-7](DESIGN.md#contextual-help) and the [phone check](../README.md#staging-help). Test doubles live only in test sources. Local tests cannot establish delivery, route eligibility or model quality for a particular hosted account.

### AI-14 · Protected staging sample

The first three tickets are spent. Keep their failed reservations. The [new function](../server/model-sample.sql) locks the pool and requires exactly those three failures, $0.96 held and a fresh confirmed synthetic account. Only the staging server matches the configured UUID and verified password session. The fixed ticket cannot be reused even after failure.

1. Verify the privacy settings above. Use [Chat Completions](https://openrouter.ai/docs/guides/features/structured-outputs) with the [non-thinking model](https://huggingface.co/Qwen/Qwen3-235B-A22B-Instruct-2507) and only [deepinfra/fp8](https://openrouter.ai/api/v1/models/qwen/qwen3-235b-a22b-2507/endpoints). Require paid pricing, explicit Safety Retention exclusion in the authenticated ZDR list, no fallback, strict JSON schema, one stopped choice and server validation.
2. Keep `LESY_SMOKE_OPERATOR=enroll`. Leave `LESY_EMAIL_OTP`, `LESY_ROUTE_APPROVAL` and `LESY_FINAL_OPERATOR_UUID` unset. For this approved test only, admin-create a confirmed `lesy-model@example.invalid` without sending email. Set `LESY_MODEL_OPERATOR_UUID` to its UUID only on staging Preview, redeploy and check `finalReady` and `sampleReady`.
3. In the signed-in protected browser open `/?operator=1&model=1`, sign in and run the fixed sample once. Never retry. Inspect usage and the ledger, unset the new UUID, redeploy, verify enrollment only and retire only this test identity. Keep the ledger.

### AI-16 · Staging reader verification

Keep previous operators disabled and enrollment only for the ordinary operator. Bind the confirmed synthetic identity in the private [QA migration](../server/qa.sql) and staging Preview `LESY_QA_OPERATOR_UUID`. The branch alias `/?operator=qa` uses password authentication in memory and the real reader help component. Only “stieg” at offsets 3–8 in “Er stieg in den Zug ein.” can be submitted. Check the word, switch to the paragraph and both hints and translation, return to the word and verify 29 remaining. Stop on success. Sign out and clear the QA UUID, then redeploy.

The 6,144-byte serialized request cap covers the entire fixed request. Even charging all 262,144 context tokens as input plus 1,600 output costs at most $0.02447296 with the pinned prices. Hold $0.03 per attempt. Record failure up front under the pool lock and track in-flight state in qa_tickets. Only timely validated success can lower that debit. Stop after one success or five attempts. Never reset this counter.

### AI-18 · Quality review

The initial QA campaign closed after its first successful generation. The [quality-v2 ticket](../server/quality.sql) requires that exact settlement and preceding failure. It shares the lock, identity, Berlin quota, $0.03 hold and five-ticket ceiling. A distinct fixed ticket and cache namespace allow one deliberate recheck at `/?operator=quality-v2`. Check 29 remaining before and 28 after, then apply the [German quality rubric](GERMAN-EVAL.md). Stop even on failure.

### AI-19 · Selected word verification

The v2 ticket closed after a missing selection. The [quality-v3 check](../server/quality-v3.sql) requires that failed ticket, exactly three earlier QA attempts and the same dedicated identity. Use `/?operator=quality-v3` for one deliberate check. The server binds the required focus explanation to the tapped occurrence independently of supplemental vocabulary. The larger schema uses a 6,144-byte request ceiling within the same full-context cost bound. Stop after submission and apply the German evaluation rubric.

### AI-20 · Final quality check

After v3 settled, a copied English gloss reached Translation. The UI reads the separate translation field and the cache retains both. Test that boundary with distinct values. For sentences of at least four words, reject a matching gloss when at least two words lie outside that term. This narrow check cannot grade fluency.

Only [ticket five](../server/quality-v4.sql) may run at `/?operator=quality-v4`. Staging verified [Qwen 235B](https://huggingface.co/Qwen/Qwen3-235B-A22B-Instruct-2507) on [DeepInfra FP8](https://openrouter.ai/api/v1/models/qwen/qwen3-235b-a22b-2507/endpoints) against the authenticated ZDR list before switching. Recheck privacy and price before dispatch. Confirm 28 remaining before, 27 after success. Stop either way, sign out and disable QA.

**Campaign closed.** The operator procedures above are historical. All five QA tickets are consumed. Keep the staging operator in enrollment-only mode, all operator UUIDs empty and reader activation flags unset. See the [verified result and remaining release checks](GERMAN-EVAL.md#protected-staging-result--2026-12-23).

## Guest beta

AI-21 supersedes the historical email and operator paths. Apply [guest.sql](../server/guest.sql) once to the dedicated staging ledger. Keep previous activation flags off and enrollment inert. Only staging Preview uses LESY_GUEST_BETA=parasail-zdr-v1. Clear that setting and redeploy to disable guest access. Vercel protection stays on.

The 30-day opaque browser cookie has 256 random bits, Secure, HttpOnly, SameSite Strict and host scope. PostgreSQL stores a digest and random account ID. The ID scopes tab cache and cannot authorize a request by itself. Clearing cookies creates a new allowance, so this is per browser, not per human. Web Locks serialize initialization where supported. Mismatched tabs must reload.

Only [Vercel’s platform IP](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for) feeds an hourly keyed digest. No raw address goes to the ledger. Each UTC hour allows 20 new browser IDs and 60 reservations per address across shared users. Expired mappings are pruned on subsequent traffic. The existing pool lock serializes network and browser reservations. Failed calls keep the full $0.04 hold. Daily quota resets at Berlin midnight. Preserve prior holds. Only deliberate consent sends the selected paragraph and necessary selection metadata to OpenRouter and Parasail.

AI-23 (historical price, replaced by AI-25) · Apply [guest-price.sql](../server/guest-price.sql) after guest.sql. For new guests reserve 30,000 microdollars per dispatch. The [pinned route](https://openrouter.ai/api/v1/models/qwen/qwen3-235b-a22b-2507/endpoints) must pass authenticated ZDR metadata checks before every call. Count the full 262,144 input context including templates and schema, plus 1,600 output tokens separately. At the enforced [price ceilings](https://openrouter.ai/docs/guides/routing/provider-selection) of $0.09 and $0.55 per million with zero request fee, the sum rounds up to 24,473 microdollars. No fallback, tools, reasoning or automatic retry. Re-evaluate before changing any bound. Settle using the hold stored on each attempt. Preserve failed holds including HTTP 429 until separate operator reconciliation. Never reconcile based on an HTTP status alone.

AI-24 · Pool balance is the sum of original attempt amounts less recorded adjustment credits. [The single reconciliation](../server/settle-recovery.sql) matches one settled length-limited generation against four dedicated-key billing snapshots. Only the database owner runs this migration. It never changes the failed outcome or grants the runtime adjustment access. A 429 or an unchanged aggregate alone cannot justify a credit.

AI-25 · Protected staging guests use Qwen3 235B Instruct 2507 on Parasail FP8 only, following repeated confirmed upstream throttling on the prior provider. Apply [parasail-price.sql](../server/parasail-price.sql) after guest-price.sql before enabling the new branch setting. The authenticated OpenRouter ZDR listing must match exactly one healthy endpoint with Safety Retention explicitly false, no reasoning, and strict output support. Require data collection denial and no fallback. At $0.14/$0.80 per million and zero fixed fee, the entire 262,144 input context plus 1,600 output tokens costs at most 37,981 microdollars rounded up. Hold 40,000 on each new guest request. Preserve old reservations on settlement. Reject stale consent and isolate old cache entries. All operator and email paths remain inactive.

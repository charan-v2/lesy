# Technical decisions

## Reader

Plan for an iPhone-first PWA using Vite, React, TypeScript and Tailwind. Evaluate epub.js with a real reflowable EPUB before adopting it. Keep book text and assets local. Disable embedded scripts and external resource loads. Restrict archive size and expansion.

Represent a selection by book identity, spine item, paragraph and exact text ranges. Preserve ranges across inline markup. Store a stable reading anchor such as an EPUB CFI, since page numbers change with font size. Use IndexedDB for books, anchors and cached assistance. Cache the app shell for offline reopening.

## Assistance

[HELP-1 through HELP-6](DESIGN.md#contextual-help-in-the-private-preview) define the interaction. The reader checks a short [practice allowlist](../src/practice.ts) locally. No preview capability lookup is needed. The built-in sample stays local. The [demo provider](../server/demo.ts) supplies prepared answers only on the server.

The [Node function](../api/help.ts) uses Vercel’s [Web Standard fetch handler](https://vercel.com/docs/functions/runtimes/node-js). Both build and runtime check [system variables](https://vercel.com/docs/environment-variables/system-environment-variables) for `VERCEL=1`, `VERCEL_ENV=preview` and `VERCEL_GIT_COMMIT_REF=feat/mobile-reader`. Missing values, other branches and production disable the hosted demo. The local test server invokes this same handler for preview checks. The optional loopback demo uses a separate local mode and a text-free availability check.

- One same-origin JSON POST to `/api/help` contains the exact practice paragraph and either a UTF-16 word range or null. The request excludes book identity, location, neighboring text and filename. No automatic retry, redirects or passage logging. Responses are private and uncached by HTTP.
- The handler checks method, origin, explicit send header, mode, media type and a 1 KiB byte limit. Both sides reject unsupported examples. Strict input and answer schemas check the selected occurrence, cited surface forms and lengths. Model output must always be treated as untrusted text. Schema checks alone cannot prove linguistic accuracy.
- The reader reuses validated results and pending requests per immutable passage, mode and exact occurrence in the current session. A verified separable verb can satisfy either part. Failures are evicted. Each new selection has its own view, so late results cannot update another sheet. No assistance history is persisted.

### Live prerequisites

Neither HTTP entry point imports the [Responses adapter](../server/provider.ts). Its [Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs) contract runs only with an injected test transport. Environment settings alone cannot turn on live requests.

1. Review a separate private pilot design. Keep [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication) and verify an allowlisted identity and session in the function on each request. Deployment access, origin and consent headers grant no spending authority.
2. Reserve a bounded cost before each call using durable, atomic per-user quotas, concurrency limits and a hard aggregate budget. Deny requests when identity or accounting is unavailable. Test denials, duplicate attempts and the cutoff with a fake provider.
3. Obtain explicit approval for cost, model, data handling and a scoped server-only credential before provisioning anything. Require provider-specific disclosure and intentional consent for each send. Keep production off and check redacted logs, latency, meaning accuracy and device behavior before expanding access.

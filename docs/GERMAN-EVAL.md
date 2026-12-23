# German explanation review

Review the live word, vocabulary, both hints and translation together. Reject a result if any check fails.

- The word card gives the dictionary headword, a natural short German paraphrase and an English gloss for that sense alone. Reject fused source words, circular definitions and full sentences as glosses.
- Compound parts match the actual occurrence. Nouns use their dictionary article. Avoid case lists and unrelated grammar labels.
- Hint one points to visible evidence. Hint two explains how it works here. Reject inaccurate tense or case, generic rules and translation spoilers.
- Only Translation gives the whole sentence in natural English. Check the same answer and remaining count after switching tabs and returning to the word.

| Original test sentence | Evidence to check |
|---|---|
| Er stieg in den Zug ein. | *einsteigen*, boarding. The finite past verb and separated particle belong together. *In den Zug* expresses direction. |
| Der Preis stieg um ein Prozent. | *steigen*, increase. *Ein* quantifies the percentage. |
| Er ist gestern eingestiegen. | Perfekt with *ist* and a single participle. |
| Sie saß auf der Bank. | *die Bank*, bench in context. The dictionary article differs from the visible dative. |

Only the first case is enabled for live QA. The others are offline review cases. Automated checks cover request structure, safety and accounting.

## Protected staging result · 2026-12-23

The signed-in operator verified one synthetic sentence at 00:31 UTC on commit `c3315443de727199971e707be723a47a04a3dfa8`. OpenRouter routed to Qwen3 235B A22B Instruct 2507 on DeepInfra FP8. The result correctly grouped the separable verb, distinguished the short English gloss from the full past-tense sentence, and gave two accurate, progressive hints. The operator checked Word → Vocabulary → Hints → Translation → Word. The daily allowance fell from 28 to 27 once and stayed there.

The fifth and final QA ticket settled at $0.000138. Six failed attempts across the entire pilot retained $1.34 in holds and three successes settled at $0.000292 total. The ledger therefore commits $1.340292 of $2. Holds are conservative accounting. Use key metadata for actual spend. The application recorded no raw prompts or completions in logs. All five QA tickets are spent. Do not rerun this campaign.

This is one live case using a dedicated test login. Friend email OTP, private EPUB assistance, broader German quality and physical iPhone behavior remain unverified. Before wider access, review the result, verify a supported mail sender and OTP delivery, test consent and account isolation with permitted material, and review the privacy and budget settings. Keep reader AI disabled pending release approval.

## Guest review

Use the original passage in tests/ai.spec.ts (AI-28). Verify English hints quote *aufgehört hatte* without translating the paragraph. The rain stopped before the later events. If named, the tense is Plusquamperfekt. *Wartete* should give *warten*, verb, *to wait*, without a circular definition. The idiom *die Daumen drücken* and separated *stieg … ein* are useful. Standalone *der* and *in* belong only in direct lookups. Translation must retain both sentences. This rubric requires human judgment. Fixtures test presentation, not generation quality.

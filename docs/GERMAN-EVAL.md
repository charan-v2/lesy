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

## AI-39 · V0 teaching-quality reference set

Original sentences written for Lesy, independent of user books. These are review targets, not provider outputs or a formal placement test. When comparing prompt versions use the same provider, exact sentence, same local context and dictionary candidates. Prefer short examples, and score each answer independently of the prompt label where practical.

For each **sentence** score four binary checks:
1. **Accurate**: the selected relationship and its meaning are linguistically correct, including tense, negation, roles and idioms; no invented information.
2. **Grounded/actionable**: the first hint quotes the useful German and tells the reader how to interpret it, not just where to look. It targets the likely blocker for an A2–B1 reader.
3. **Progressive**: the second adds a clear, reusable explanation or partial meaning of that same obstacle rather than restating or merely paraphrasing the first clue.
4. **No spoiler**: neither hint gives the complete sentence translation or speculative literary conclusions; Translation is natural and complete.

Record chosen obstacle, two hints, translation and scores for original evaluation text only (no private paragraphs). Any accuracy error or full-translation leak is a release blocker; a target of >=90% across all four checks on this set is a provisional quality gate, not evidence that actual learners improve. If the budget or time prevents running the full set, record the subset and leave the full quality gate unverified. Do not retry failed paid lookups or change the shared ceiling. Use no paid calls from automated tests.

| ID | Original sentence | Evidence / likely blocker |
|---|---|---|
| 01 | Er stieg in den Zug ein. | stieg + ein → einsteigen, getting onto a vehicle; not stieg = rose. |
| 02 | Der Preis stieg um ein Prozent. | stieg = rose; ein belongs to Prozent, not a verb particle. |
| 03 | Sie rief ihre Schwester an. | rief + an → anrufen, called by phone; past finite form. |
| 04 | Am Morgen ist er früh aufgestanden. | ist + aufgestanden forms Perfekt; finished past action. |
| 05 | Als sie ankam, hatte er schon gegessen. | hatte gegessen occurred earlier than ankam; past perfect. |
| 06 | Obwohl es regnete, machte sie sich auf den Weg. | obwohl signals contrast; sich auf den Weg machen = set off. |
| 07 | Er blieb zu Hause, weil er sich nicht wohlfühlte. | weil introduces reason; nicht negates feeling well. |
| 08 | Den Schlüssel gab sie ihrem Nachbarn. | Den Schlüssel object despite first position; sie subject; ihrem Nachbarn recipient. |
| 09 | Er hat ihr das Buch zurückgegeben. | ihr recipient, das Buch object; zurückgeben = give back. |
| 10 | Ich habe mich an seinen Namen erinnert. | sich an etwas erinnern = remember, not remind; reflexive. |
| 11 | Auf der Bank saß ein alter Mann. | Bank = bench from sitzen; auf der Bank location, not direction. |
| 12 | Morgen geht sie zur Bank, um Geld abzuheben. | Bank = financial institution; um … zu purpose; abheben = withdraw. |
| 13 | Sie nahm ihren Mut zusammen und klopfte an die Tür. | Mut zusammennehmen = gather courage; not literal taking. |
| 14 | Ich drücke dir für morgen die Daumen. | idiom die Daumen drücken = wish luck, dir recipient. |
| 15 | Das Fenster ließ sich nicht öffnen. | ließ sich + infinitive expresses could/couldn't be done; negation. |
| 16 | Seit zwei Wochen wartet er auf eine Antwort. | seit + present = still ongoing; warten auf = wait for. |
| 17 | Er musste nicht arbeiten, aber er durfte auch nicht bleiben. | musste nicht = didn't have to; durfte nicht = wasn't allowed. |
| 18 | Der Kaffee war zu heiß, um ihn sofort zu trinken. | zu … um … zu = too … to; ihn refers to Kaffee. |
| 19 | Das Kind, dem sie half, lächelte. | dem refers to Kind; helfen takes dative; main verb lächelte. |
| 20 | Dann öffnete Lina die Tür. | Dann sets time and verb appears before subject; keep concise, don't invent motive. |

For a live batch, put two sentences in one original paragraph and select the later sentence first; inspect both sets of hints and translations, lookup debit, cache, dictionary and stream timings. Retain the existing release gate and distinguish live from offline evidence. V0 stays account-free; no diagnostic or personalized profile.

### Baseline observation · 2026-12-28 · staging `6daa17c`

Original two-sentence imported EPUB, cases 06 and 05. Selected 05 first, then 06 from the same cached batch. Actual allowance 30 → 29 once, both translations accurate. First hint visible by 12.6 s and terminal result confirmed by 20.1 s from initial gesture (browser overhead included); aggregate ledger increased by 787 micros. No retry.

| Case | Observed hint pair | Review (accurate / actionable / progressive / no spoiler) |
|---|---|---|
| 05 | “Look at ‘hatte’ and the past participle ‘gegessen’. → The action of eating was completed before she arrived.” / “‘hatte gegessen’ means he finished eating earlier. → Past perfect shows one past event before another: ‘He had eaten’ before ‘she arrived’.” | 1 / 1 / 0 / 0. First nearly gives the translation; second mostly repeats it. |
| 06 | “Look at ‘machte’ and ‘auf den Weg’. → Together they mean ‘set out’ or ‘set off’.” / “‘machte sich auf den Weg’ is a separable verb phrase meaning to begin a journey. → Like ‘set out’ in English, it describes starting to go somewhere.” | 0 / 0 / 0 / 1. First omits the reflexive part; second wrongly calls the idiom a separable verb and repeats the meaning. |

This two-case baseline is 3/8 provisional checks. The actual user-reported problem is reproduced on original text; the candidate needs a fresh matching live run and a broader sample before publication.

### Candidate 1 · staging `beac208`

Same original paragraph, selected 05 first on a new tab; 29 → 28, both hints and translation available, neighbor cached. 10.3 s to first hint, completion confirmed by 25.3 s (elapsed including interaction). Ledger delta 877 micros. The model now recognized case 06 as a fixed idiom, but **both hint fields contained two labeled stages**, and the stronger hint repeated the earlier content. In case 05 the first field mixed the earlier-event clue and full past-perfect explanation; the second restated both. This fails the progression gate. Candidate 2 explicitly assigns one concise cue to `hint` and one new explanation to `strongerHint`, with examples in actual field-value form and no numbered labels. Existing provider, format, quota, cache and privacy remain unchanged.

### Candidate 2 · staging `fc0ea13`

10 original cases, 5 successful batches, allowance 28 → 23 exactly, no retry. First useful hint in ~5.6–9.8 s, terminal completion in ~8.5–19.0 s (gesture to observed state, not lab timing); ledger delta 3142 micros total for these five batches. All 10 translations were correct. All field separation defects from candidate 1 resolved. Case 05 and 06 each passed all four checks; case 01 passed. Case 02 correctly distinguished steigen but preempted the gloss in the first hint. Case 09 gave an incorrect explanation of joined participle zurückgegeben; case 08 inferred object ordering rather than using case markers. Case 12 passed with a useful purpose-clause explanation; case 11 repeated its contextual bank/bench gloss. Case 14 nearly translated the entire sentence in the second hint; case 17 gave a full paraphrase in the first and repeated the distinction in the stronger hint. **Release gate not met even though all 219 automated tests pass.** Candidate 3 steers toward a question/reading step before a gloss, and only the actual word form/role rather than general rules. Explicitly separates joined participles from detached prefixes. Rerun fresh original examples including previously failed categories.

### Candidate 3 · staging `8427890`

6 original cases, 3 successful batches, allowance 23 → 20, ledger delta 1846 micros. First useful hint in ~7.1–17.2 s, completion ~11–17.4 s. All translations correct. Cases 08/09 repaired both wrong grammar claims from candidate 2; 14 gave a short distinct clue and explanation. In 17, the model accurately distinguished lack of obligation from prohibition but added a contradictory consequence ("he could have stayed"). In 11, it correctly identified the bench but added an outdoor location not stated; in 12 the clue was vague despite the correct stronger hint. This is not a release pass. Candidate 4 prohibits implied consequences or invented context and uses the exact negated-modal distinction and contextual evidence. Keep current provider/caps; if remaining live eval has substantive inaccuracies, stop and document rather than indefinitely spending or pretending V0 is ready.

### Candidate 4 · staging `f2ddd47`

Two successful original-text batches (14/17, 03/04); translations correct, 20 → 18 lookups, first hints 10.447s and 7.6s, terminal 17.374s and 10.8s. Case 17 still added an unnecessary hypothetical implication; 03 used an ambiguous general past-tense rule. A separate fresh batch 10/07 failed with the generic `envelope-choices` stage; no successful debit, no retry. Exact cause cannot be reconstructed because no provider text was retained. The complete AI-39 reference set remains unverified. Aggregate remaining shared allowance after this attempt was $0.103229, including conservative holds.

### Release decision and next bounded comparison · 2026-12-28

Do not keep repeatedly adjusting the prompt based on a single example. Use a fixed test set with two independent scored candidates, matching input/batching/candidates, and a blind per-sentence rubric as above. The public OpenRouter [ZDR endpoint metadata](https://openrouter.ai/api/v1/endpoints/zdr) checked on this date lists Mistral Small 3.2 24B `mistralai/mistral-small-3.2-24b-instruct` at `parasail/bf16`, active, safety_retention=false, structured_outputs/response_format/max_tokens supported, no reasoning parameter, $0.09/$0.30 per million input/output tokens. The existing Qwen route is $0.14/$0.80. This is a **candidate, not demonstrated superior language quality or verified account-specific eligibility**. No live model/provider switch, no new inference, no changes to price/cost caps or retention. Before a comparison, verify the exact route against the authorized key and keep explicit strict retention exclusions, no fallback, bounded costs and provider validation. Prefer this candidate on the same host over a route that previously rate-limited the app. If neither candidate clears the gate, consider a narrower explanation contract with exact German evidence, one reading question, a contextual partial gloss and optional high-confidence lexical/grammar cues; do not make unsupported universal grammar claims. A deterministic template can constrain wording but cannot prove the model's chosen interpretation is correct.

The latest diagnostic-only patch distinguishes length, content filter, unknown finish reason, no stop, wrong index/role, and content after DONE with fixed codes and no provider content. It does not repair the historical failure or loosen validation. Test synthetic streams through the service; failure must settle once, preserve daily allowance, never retry or log raw reasons. Keep staging only. A 20-sentence matched comparison takes 10 batches per model; at $0.04 reservation each, the conservative worst-case hold for 20 dispatches is $0.80, though successful actual costs have been much lower. Do not retry failed paid requests. Remaining shared allowance cannot conservatively cover that comparison and guest testing; a separately approved bounded QA budget and usable guest-release headroom are required before the full gate can be signed off.

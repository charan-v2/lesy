import { allowHelp, permitted, dismissTip } from "./preferences";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useId,
  useEffect,
  type ReactNode,
} from "react";
import type { Passage } from "./reader";
import {
  Account,
  useAccount,
  begin,
  cachePrefix,
  helpRequest,
  refresh,
  sentenceHelpRequest,
} from "./account";
import {
  vocabulary,
  paraphrase,
  allowance,
  consent,
  limit,
  target,
  tokens,
  validate,
  mergeAnswers,
  termForWord,
  uncoveredVocabulary,
  type Answer,
  type Query,
} from "./help";
import {
  lookupDictionary,
  prefetchSentenceDictionary,
  type DictionaryEntry,
  type DictionaryResponse,
  type PrefetchedDictionary,
} from "./dictionary";
import {
  clearSentenceHelpFailure,
  coalesceSentenceHelp,
  cachedSentenceHelp,
  parseSentenceStream,
  readSentenceHelpError,
  rememberSentenceHelp,
  sentenceHelpCooling,
  sentenceHelpFailed,
  subscribeSentenceHelp,
  validateSentenceBundle,
  SentenceHelpError,
  type SentenceAnswer,
  type SentenceBundle,
  type SentenceRange,
} from "./sentenceHelp";
import { planSentenceBatch } from "./sentenceBatch";

type Hit = {
  passage: Passage;
  start: number;
  end: number;
  whole: boolean;
  sentence: { start: number; end: number };
  explicitWords?: string[];
};
function Result({
  answer,
  word,
  wordForm,
  tab,
  coveredDictionaryEntries,
}: {
  answer: Answer;
  word: number | null;
  wordForm?: string;
  tab: string;
  coveredDictionaryEntries?: DictionaryEntry[];
}) {
  if (word === null && tab === "Hints")
    return (
      <div className="result" lang="en">
        <p>{answer.hint}</p>
        <details>
          <summary lang="en">Another hint</summary>
          <p>{answer.strongerHint}</p>
        </details>
      </div>
    );
  if (word === null && tab === "Translation")
    return (
      <div className="result" lang="en">
        <p>{answer.translation}</p>
      </div>
    );
  const focused =
    word === null || wordForm === undefined
      ? undefined
      : termForWord(answer, word, wordForm);
  const terms =
    word === null
      ? coveredDictionaryEntries
        ? uncoveredVocabulary(answer.terms, coveredDictionaryEntries)
        : vocabulary(answer.terms)
      : focused
        ? [focused]
        : [];
  if (!terms.length)
    return coveredDictionaryEntries?.length ? null : <p>No vocabulary matches. Hints and Translation are available.</p>;

  return (
    <>
      {terms.map((t) => (
        <div className="result" key={t.parts[0].id}>
          <div className="definition">
            <strong lang="de">{t.lemma}</strong>
            {t.pos && <small lang="en">{t.pos}</small>}
          </div>
          <p lang="en">{t.english}</p>
          {paraphrase(t) && (
            <p className="meaning" lang="de">
              {paraphrase(t)}
            </p>
          )}
        </div>
      ))}
    </>
  );
}
async function cacheKey(
  book: string,
  passage: Passage,
  user: string,
  sentence?: SentenceRange | SentenceRange[],
) {
  const ranges = sentence
    ? Array.isArray(sentence)
      ? sentence
      : [sentence]
    : [];
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      user,
      consent,
      passage.spine,
      passage.paragraph,
      passage.text,
      ...ranges.flatMap(({ start, end }) => [start, end]),
    ]),
  );
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return cachePrefix + book + "." + Array.from(hash).join("-");
}
function Help({
  bookId,
  selection,
  tab,
}: {
  bookId: string;
  selection: Hit;
  tab: string;
}) {
  const { passage, whole, start, end } = selection;
  const { session, quota, busy, error } = useAccount();
  const [cooldown, setCooldown] = useState(false);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const [problem, report] = useState(false);
  const [cache, setCache] = useState<{
    key: string;
    user: string;
    answers: Answer[];
  }>();
  const [streamed, setStreamed] = useState<Answer[]>([]);
  const q: Query = {
    paragraph: passage.text,
    selection: whole ? null : { start, end },
  };
  const user = session?.user.id;
  const oversize = q.paragraph.length > limit;
  useEffect(() => {
    if (!user || oversize) return;
    let active = true;
    cacheKey(bookId, passage, user)
      .then((key) => {
        if (!active) return;
        let answers: Answer[] = [];
        try {
          const raw = JSON.parse(sessionStorage.getItem(key) ?? "[]");
          if (Array.isArray(raw))
            answers = raw.map((a) =>
              validate({ paragraph: passage.text, selection: null }, a),
            );
        } catch {
          /* Never trust a restored result. */
        }
        setCache({ key, user, answers });
      })
      .catch(() => report(true));
    return () => {
      active = false;
    };
  }, [user, bookId, passage, busy, oversize]);
  useEffect(() => {
    void refresh();
  }, []);
  // This component mounts once per deliberate reader selection. Consume the
  // gesture once, even if a tab switch, quota update or failed request rerenders it.
  const guest = !!session && "guest" in session;
  const remembered = guest && permitted();
  const automatic = useRef(remembered && !busy);
  useEffect(() => {
    if (!automatic.current || !cache || cache.user !== user || !quota) return;
    automatic.current = false;
    if (
      !guest ||
      !permitted() ||
      busy ||
      problem ||
      error ||
      quota.code !== "ok" ||
      !quota.remaining ||
      oversize ||
      /[\r\n\u2028\u2029]/.test(q.paragraph)
    )
      return;
    try {
      target(q);
    } catch {
      return;
    }
    void send();
  }, [cache, user, quota, busy, problem, error, guest]);
  if (!session) return <Account />;
  let word: number | null;
  try {
    if (oversize || /[\r\n\u2028\u2029]/.test(q.paragraph)) throw Error();
    word = target(q);
  } catch {
    return (
      <div className="notice">
        Select a paragraph of up to {limit} characters with readable words.
      </div>
    );
  }
  if (!cache || cache.user !== user)
    return (
      <div role="status">
        {problem
          ? "Help is unavailable on this device."
          : "Checking saved help…"}
      </div>
    );
  const answers = cache.answers;
  const wordForm = word === null ? undefined : tokens(q)[word].segment;
  const answer =
    word === null
      ? answers[0]
      : answers.find(
          (a) => wordForm && termForWord(a, word, wordForm) !== undefined,
        );
  async function send(agree = false) {
    if (!session || !cache || answer) return;
    automatic.current = false;
    if (guest && !agree && !permitted()) return;
    const finish = begin(session);
    if (!finish) return;
    if (guest && agree) allowHelp(true);
    report(false);
    try {
      const res = await helpRequest(session, q, {
        "x-lesy-consent": consent,
        "idempotency-key": crypto.randomUUID(),
      });
      const data = await res.json();
      const meter = allowance.parse(data.allowance);
      if (!res.ok) {
        if (finish(meter)) {
          report(true);
          if (res.status === 503 && data.providerBusy === true)
            setCooldown(true);
        }
        return;
      }
      const result = validate(q, data.answer);
      if (!finish(meter)) return;
      dismissTip();
      const updated = cache.answers.length
        ? [
            mergeAnswers(
              cache.answers[0],
              result,
              word === null ? undefined : word,
            ),
            ...cache.answers.slice(1),
          ]
        : [result];
      try {
        sessionStorage.setItem(cache.key, JSON.stringify(updated));
      } catch {
        /* The visible result remains usable. */
      }
      setCache({ ...cache, answers: updated });
    } catch {
      if (finish()) report(true);
    }
  }
  return (
    <Account>
      {answer ? (
        <Result answer={answer} word={word} wordForm={wordForm} tab={tab} />
      ) : busy || quota?.code === "busy" ? (
        <div role="status">Preparing reading help…</div>
      ) : cooldown ? (
        <aside role="alert">
          The AI service is busy. Your daily allowance is unchanged. Please wait
          a minute before trying again.
        </aside>
      ) : quota?.code === "network" ? (
        <aside role="alert">
          This network has reached its hourly limit. Try again next hour.
        </aside>
      ) : quota?.code === "shared" ? (
        <aside role="alert">
          The shared reading budget is used up. You can still read and use saved
          help.
        </aside>
      ) : quota?.remaining === 0 ? (
        <aside role="alert">
          You’ve used today’s 30 lookups. Try again at midnight in Berlin.
        </aside>
      ) : quota && !error ? (
        <>
          {problem && (
            <aside role="alert">
              Couldn’t get a new explanation. Try again when ready.
            </aside>
          )}
          {answers.length > 0 && (
            <span>This word isn’t in the saved explanation.</span>
          )}
          {guest ? (
            !remembered && (
              <div>
                Allow this and future AI help requests in this browser. When
                you choose AI help in a sample or imported book, OpenRouter and
                Parasail receive the current paragraph as context, the selected
                sentence and any selected word.
                Ordinary dictionary lookup sends only the selected word to
                Lesy’s dictionary; the passage stays here. Withdraw consent in
                User.
              </div>
            )
          ) : (
            <div>
              {whole
                ? "Send this paragraph as context for the selected sentence"
                : "Send this paragraph and the selected word"}{" "}
              to OpenRouter and Parasail for one lookup. The rest of the book
              stays on this device.
            </div>
          )}
          <button className="primary" onClick={() => void send(!remembered)}>
            {guest
              ? remembered
                ? problem
                  ? "Retry lookup"
                  : "Get help"
                : "Allow and get help"
              : problem
                ? "Retry lookup"
                : "Send for one lookup"}
          </button>
        </>
      ) : null}
    </Account>
  );
}
export function SelectionHelp({
  selection,
  bookId,
  dictionaryFirst = true,
}: {
  selection: Hit;
  bookId: string;
  dictionaryFirst?: boolean;
}) {
  const { passage, whole, start, end } = selection;
  const [tab, setTab] = useState("Vocabulary");
  const [preferredSenseIds, setPreferredSenseIds] = useState<string[]>([]);
  const contextualAnswer = useCallback(
    (answer: Answer | undefined) => {
      const index = target({
        paragraph: passage.text,
        selection: { start, end },
      });
      const next =
        answer?.terms.flatMap((term) =>
          term.senseId && term.parts.some((part) => part.id === index)
            ? [term.senseId]
            : [],
        ) ?? [];
      setPreferredSenseIds((current) =>
        current.length === next.length &&
        current.every((sense, position) => sense === next[position])
          ? current
          : next,
      );
    },
    [passage.text, start, end],
  );
  if (!whole && !dictionaryFirst)
    return (
      <div className="content">
        <p className="excerpt" lang="de">
          {passage.text.slice(start, end)}
        </p>
        <Help bookId={bookId} selection={selection} tab={tab} />
      </div>
    );
  if (!whole)
    return (
      <div className="content">
        <p className="excerpt" lang="de">
          {passage.text.slice(start, end)}
        </p>
        <DictionaryCard
          word={passage.text.slice(start, end)}
          preferredSenseIds={preferredSenseIds}
          preferAdjective={followsNoun(passage.text, end)}
        />
        <p className="dictionary-privacy">
          Only this word is sent to Lesy’s dictionary; the passage stays here.
        </p>
        <ContextualHelp
          bookId={bookId}
          selection={selection}
          tab={tab}
          onAnswer={contextualAnswer}
        />
      </div>
    );
  if (!dictionaryFirst)
    return (
      <ParagraphTabs tab={tab} setTab={setTab}>
        <p className="excerpt" lang="de">
          {passage.text.slice(selection.sentence.start, selection.sentence.end)}
        </p>
        <Help bookId={bookId} selection={selection} tab={tab} />
      </ParagraphTabs>
    );
  return (
    <ParagraphTabs tab={tab} setTab={setTab}>
      <p className="excerpt" lang="de">
        {passage.text.slice(selection.sentence.start, selection.sentence.end)}
      </p>
      <SentenceAnalysis bookId={bookId} selection={selection} tab={tab} />
    </ParagraphTabs>
  );
}

function SentenceVocabulary({
  items,
  sentenceText,
  answer,
  loading,
  failed,
  excludeWord,
  includeContextualTerms = true,
}: {
  items: PrefetchedDictionary[];
  sentenceText: string;
  answer?: Answer;
  loading: boolean;
  failed: boolean;
  excludeWord?: string;
  includeContextualTerms?: boolean;
}) {
  const entries = useMemo(() => {
    const groups = new Map<
      string,
      {
        word: string;
        result: DictionaryResponse;
        preferredSenseIds: Set<string>;
      }
    >();
    for (const { word, result } of items) {
      if (word.normalize("NFC") === excludeWord?.normalize("NFC")) continue;
      if (!result?.found) continue;
      const preferredSenseIds = (answer?.terms ?? []).flatMap((term) =>
        term.senseId &&
        term.parts.some((part) => part.form === word) &&
        result.entries.some((entry) =>
          entry.senses.some((sense) => sense.id === term.senseId),
        )
          ? [term.senseId]
          : [],
      );
      const primary =
        result.entries.find((entry) =>
          entry.senses.some((sense) => preferredSenseIds.includes(sense.id)),
        ) ??
        result.entries.find((entry) => entry.match === "direct") ??
        result.entries[0];
      if (!primary) continue;
      const lemma = primary.lemma.normalize("NFC").toLocaleLowerCase("de");
      let group =
        groups.get(lemma) ??
        Array.from(groups.values()).find((candidate) =>
          candidate.result.entries.some((entry) =>
            result.entries.some((next) => next.id === entry.id),
          ),
        );
      if (!group) {
        group = {
          word,
          result: { ...result, entries: [] },
          preferredSenseIds: new Set(),
        };
        groups.set(lemma, group);
      }
      for (const entry of result.entries) {
        const existing = group.result.entries.find(
          (candidate) => candidate.id === entry.id,
        );
        if (!existing) {
          group.result.entries.push(entry);
          continue;
        }
        const senses = new Map(
          existing.senses.map((sense) => [sense.id, sense]),
        );
        for (const sense of entry.senses)
          if (!senses.has(sense.id)) senses.set(sense.id, sense);
        group.result.entries[
          group.result.entries.indexOf(existing)
        ] = {
          ...existing,
          match:
            existing.match === "direct" || entry.match === "direct"
              ? "direct"
              : "form",
          senses: Array.from(senses.values()),
        };
      }
      for (const senseId of preferredSenseIds)
        group.preferredSenseIds.add(senseId);
    }
    return Array.from(groups.values());
  }, [items, answer, excludeWord]);
  const dictionaryEntries = entries.flatMap(({ result }) => result.entries);
  const seenContextual = new Set<string>();
  const contextualTerms = answer && includeContextualTerms
    ? uncoveredVocabulary(answer.terms, dictionaryEntries).filter((term) => {
        const lemma = term.lemma
          .normalize("NFC")
          .trim()
          .toLocaleLowerCase("de")
          .replace(/^(der|die|das)\s+/u, "")
          .replace(/\s+/g, " ");
        if (seenContextual.has(lemma)) return false;
        seenContextual.add(lemma);
        return true;
      })
    : [];
  const attribution = items.find(({ result }) => result)?.result?.attribution;
  const additionalItems = excludeWord
    ? items.filter(
        ({ word }) => word.normalize("NFC") !== excludeWord.normalize("NFC"),
      )
    : items;
  if (!additionalItems.length && loading)
    return <p role="status">Finding dictionary vocabulary…</p>;
  return (
    <div className="sentence-vocabulary">
      {entries.map(({ word, result, preferredSenseIds }) => (
        <DictionaryCard
          key={result.entries[0]?.lemma ?? word}
          word={word}
          prefetched={result}
          showAttribution={false}
          preferAdjective={Array.from(
            new Intl.Segmenter("de", { granularity: "word" }).segment(
              sentenceText,
            ),
          ).some(
            (part) =>
              part.isWordLike &&
              part.segment === word &&
              followsNoun(sentenceText, part.index + part.segment.length),
          )}
          preferredSenseIds={Array.from(preferredSenseIds)}
        />
      ))}
      {contextualTerms.map((term) => (
        <section
          className="contextual-vocabulary-row vocabulary-row"
          key={term.parts[0].id}
          aria-label="Contextual AI vocabulary"
        >
          <div className="definition">
            <strong lang="de">{term.lemma}</strong>
            {term.pos && <small lang="en">{term.pos}</small>}
            <small className="vocabulary-source">In context</small>
          </div>
          <p className="dictionary-sense" lang="en">
            {term.english}
          </p>
          {paraphrase(term) && (
            <p className="meaning" lang="de">
              {paraphrase(term)}
            </p>
          )}
        </section>
      ))}
      {attribution && (entries.length > 0 || contextualTerms.length > 0) && (
        <DictionaryAttribution
          attribution={attribution}
          contextual={contextualTerms.length > 0}
        />
      )}
      {loading && <p role="status">Finding more dictionary vocabulary…</p>}
      {failed && (
        <aside role="alert">
          Some dictionary entries are temporarily unavailable.
        </aside>
      )}
      {!loading && !failed && entries.length === 0 && contextualTerms.length === 0 && !excludeWord && (
        <p>No dictionary entries were found for this sentence.</p>
      )}
    </div>
  );
}

function SentenceAnalysis({
  bookId,
  selection,
  tab,
  automatic = true,
  onAnswer,
}: {
  bookId: string;
  selection: Hit;
  tab: string;
  automatic?: boolean;
  onAnswer?: (answer: Answer | undefined) => void;
}) {
  const { passage, whole, start, end, sentence } = selection;
  const { session, quota, busy, error } = useAccount();
  const [problem, report] = useState(false);
  const [cooldown, setCooldown] = useState(false);
  // A selection opened while another lookup is pending must not silently queue a paid request.
  const automaticSent = useRef(Boolean(busy));
  const [cacheReady, setCacheReady] = useState(false);
  const [cache, setCache] = useState<{
    key: string;
    user: string;
    batchId: string;
    bundle?: SentenceBundle;
  }>();
  const [streamed, setStreamed] = useState<{
    batchId: string;
    sentences: SentenceAnswer[];
  }>({ batchId: "", sentences: [] });
  const [dictionary, setDictionary] = useState<PrefetchedDictionary[]>([]);
  const [dictionaryLoading, setDictionaryLoading] = useState(true);
  const [dictionaryFailed, setDictionaryFailed] = useState(false);
  const user = session?.user.id;
  const query: Query = {
    paragraph: passage.text,
    selection: whole ? null : { start, end },
  };
  const oversize = query.paragraph.length > limit;
  let word: number | null;
  try {
    if (oversize || /[\r\n\u2028\u2029]/.test(query.paragraph)) throw Error();
    word = target(query);
  } catch {
    word = null;
  }
  const sentenceText = passage.text.slice(sentence.start, sentence.end);
  const batch = planSentenceBatch(passage.text, sentence);
  const displayBatchId = JSON.stringify([
    bookId,
    user,
    passage.spine,
    passage.paragraph,
    passage.text,
    batch?.sentences,
  ]);
  const displayBatchRef = useRef(displayBatchId);
  displayBatchRef.current = displayBatchId;
  const explicitWords = Array.from(
    new Set([
      ...(selection.explicitWords ?? []),
      ...(!whole ? [passage.text.slice(start, end)] : []),
    ]),
  );
  const explicitKey = JSON.stringify(explicitWords);
  const publishSentence = useCallback((sentence: SentenceAnswer) => {
    if (displayBatchRef.current !== displayBatchId) return;
    setStreamed((current) => {
      const currentSentences =
        current.batchId === displayBatchId ? current.sentences : [];
      const index = currentSentences.findIndex(
        (item) => item.start === sentence.start && item.end === sentence.end,
      );
      if (index < 0)
        return { batchId: displayBatchId, sentences: [...currentSentences, sentence] };
      return {
        batchId: displayBatchId,
        sentences: currentSentences.map((item, i) =>
          i === index ? sentence : item,
        ),
      };
    });
  }, [displayBatchId]);
  useEffect(() => {
    let active = true;
    setDictionary([]);
    setDictionaryLoading(true);
    setDictionaryFailed(false);
    void prefetchSentenceDictionary(sentenceText, explicitWords).then(
      (items) => {
        if (!active) return;
        setDictionary(items);
        setDictionaryLoading(false);
      },
      () => {
        if (!active) return;
        setDictionaryFailed(true);
        setDictionaryLoading(false);
      },
    );
    return () => {
      active = false;
    };
  }, [sentenceText, explicitKey, start, end, whole]);

  useEffect(() => {
    if (!user || oversize) {
      setCache(undefined);
      setCacheReady(true);
      return;
    }
    let active = true;
    let unsubscribe = () => {};
    setCacheReady(false);
    cacheKey(bookId, passage, user, batch?.sentences ?? sentence)
      .then((baseKey) => {
        if (!active) return;
        const key = `${baseKey}.sentence-v4`;
        setCooldown(sentenceHelpCooling(key));
        unsubscribe = subscribeSentenceHelp(key, publishSentence, () => {
          if (!active) return;
          setStreamed({ batchId: displayBatchId, sentences: [] });
          report(true);
          if (sentenceHelpCooling(key)) setCooldown(true);
        });
        const remembered = cachedSentenceHelp(key);
        if (remembered) {
          setCache({ key, user, batchId: displayBatchId, bundle: remembered });
          setCacheReady(true);
          return;
        }
        let bundle: SentenceBundle | undefined;
        try {
          const raw = sessionStorage.getItem(key);
          if (raw)
            bundle = validateSentenceBundle(
              passage.text,
              sentence,
              JSON.parse(raw),
            );
        } catch {
          sessionStorage.removeItem(key);
        }
        setCache({ key, user, batchId: displayBatchId, bundle });
        setCacheReady(true);
      })
      .catch(() => {
        if (!active) return;
        report(true);
        setCacheReady(true);
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [
    user,
    bookId,
    passage,
    sentence.start,
    sentence.end,
    busy,
    oversize,
    displayBatchId,
    publishSentence,
  ]);

  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(false), 60000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const guest = !!session && "guest" in session;
  const remembered = guest && permitted();
  const completeAnswer =
    cache?.batchId === displayBatchId
      ? cache.bundle?.sentences.find(
          (item) => item.start === sentence.start && item.end === sentence.end,
        )?.answer
      : undefined;
  const currentStreamed =
    streamed.batchId === displayBatchId ? streamed.sentences : [];
  const streamedAnswer = currentStreamed.find(
    (item) => item.start === sentence.start && item.end === sentence.end,
  )?.answer;
  const wordForm =
    word === null ? undefined : tokens(query)[word]?.segment;
  const answer = completeAnswer ?? streamedAnswer;
  const focused =
    word === null || wordForm === undefined
      ? undefined
      : answer
        ? termForWord(answer, word, wordForm)
        : undefined;
  const uncoveredWord =
    word !== null &&
    wordForm !== undefined &&
    !!completeAnswer &&
    !termForWord(completeAnswer, word, wordForm);
  useEffect(() => {
    onAnswer?.(answer);
  }, [answer, onAnswer]);

  async function send(agree = false, retry = false) {
    if (
      !session ||
      !cache ||
      cache.batchId !== displayBatchId ||
      completeAnswer
    )
      return;
    if (sentenceHelpCooling(cache.key)) {
      setCooldown(true);
      report(true);
      return;
    }
    if (!retry && sentenceHelpFailed(cache.key)) {
      report(true);
      return;
    }
    if (guest && !agree && !permitted()) return;
    const finish = begin(session);
    if (!finish) return;
    if (retry) clearSentenceHelpFailure(cache.key);
    if (guest && agree) allowHelp(true);
    report(false);
    setStreamed({ batchId: displayBatchId, sentences: [] });
    try {
      const request = {
        ...query,
        sentence,
      };
      const bundle = await coalesceSentenceHelp(
        cache.key,
        async (publish) => {
          const response = await sentenceHelpRequest(session, request, {
            "x-lesy-consent": consent,
            "idempotency-key": crypto.randomUUID(),
          });
          if (!response.ok) await readSentenceHelpError(response);
          return parseSentenceStream(
            response,
            passage.text,
            sentence,
            publish,
            query.selection ? target(query) ?? undefined : undefined,
          );
        },
        publishSentence,
      );
      if (!finish(bundle.allowance)) return;
      rememberSentenceHelp(cache.key, bundle);
      try {
        sessionStorage.setItem(cache.key, JSON.stringify(bundle));
      } catch {
        /* The visible result remains usable. */
      }
      dismissTip();
      setCache({ ...cache, bundle });
    } catch (reason) {
      setStreamed({ batchId: displayBatchId, sentences: [] });
      const failure =
        reason instanceof Error ? reason : new Error("Sentence help failed");
      const meter =
        failure instanceof SentenceHelpError ? failure.allowance : undefined;
      if (finish(meter)) {
        report(true);
        if (failure instanceof SentenceHelpError && failure.providerBusy)
          setCooldown(true);
      }
    }
  }

  useEffect(() => {
    const canAutomaticallySend =
      automatic &&
      remembered &&
      !automaticSent.current &&
      cacheReady &&
      cache &&
      !cache.bundle &&
      quota?.code === "ok" &&
      quota.remaining > 0 &&
      !sentenceHelpFailed(cache.key) &&
      !sentenceHelpCooling(cache.key) &&
      !problem &&
      !error &&
      !oversize;
    if (canAutomaticallySend && cache) {
      if (busy) {
        automaticSent.current = true;
        return;
      }
      automaticSent.current = true;
      void send();
    }
  }, [
    automatic,
    remembered,
    busy,
    cacheReady,
    cache,
    quota,
    problem,
    error,
    oversize,
  ]);

  const currentAnswer = answer;
  const dictionaryContent =
    tab === "Vocabulary" ? (
      <SentenceVocabulary
        items={dictionary}
        sentenceText={sentenceText}
        answer={currentAnswer}
        includeContextualTerms={whole}
        loading={dictionaryLoading}
        failed={dictionaryFailed}
        excludeWord={!whole ? passage.text.slice(start, end) : undefined}
      />
    ) : null;
  if (!session)
    return (
      <>
        {dictionaryContent}
        <Account />
      </>
    );
  if (oversize)
    return (
      <>
        {dictionaryContent}
        <div className="notice">
          Select a paragraph of up to {limit} characters with readable words.
        </div>
      </>
    );

  return (
    <Account>
      {dictionaryContent}
      {problem &&
        !cooldown &&
        !(cache && sentenceHelpCooling(cache.key)) && (
        <aside role="alert">
          Couldn’t get a complete explanation. Dictionary vocabulary remains
          available; try again when ready.
        </aside>
        )}
      {currentAnswer ? (
        <>
          {(cooldown || (cache && sentenceHelpCooling(cache.key))) && (
            <aside role="alert">
              The AI service is busy. Your daily allowance is unchanged. Please
              wait a minute before trying again.
            </aside>
          )}
          {uncoveredWord && !focused && (
            <p>
              This word isn’t in the saved explanation. The dictionary entry
              remains available.
            </p>
          )}
          {uncoveredWord && quota?.code === "shared" && (
            <aside>
              The shared reading budget is used up. You can still read and use
              saved help.
            </aside>
          )}
          {uncoveredWord && quota?.remaining === 0 && (
            <aside>
              You’ve used today’s 30 lookups. Try again at midnight in Berlin.
            </aside>
          )}
          {tab !== "Vocabulary" ? (
            <Result answer={currentAnswer} word={null} tab={tab} />
          ) : !whole && focused ? (
            <Result
              answer={currentAnswer}
              word={word}
              wordForm={wordForm}
              tab={tab}
            />
          ) : null}
          {busy && <div role="status">Preparing reading help…</div>}
          {problem &&
            !cooldown &&
            !(cache && sentenceHelpCooling(cache.key)) &&
            cacheReady &&
            cache &&
            quota?.remaining !== 0 && (
            <button className="primary" onClick={() => void send(false, true)}>
              Retry lookup
            </button>
            )}
        </>
      ) : busy || quota?.code === "busy" ? (
        <div role="status">Preparing reading help…</div>
      ) : cooldown ? (
        <aside role="alert">
          The AI service is busy. Your daily allowance is unchanged. Please wait
          a minute before trying again.
        </aside>
      ) : quota?.code === "network" ? (
        <aside role="alert">
          This network has reached its hourly limit. Try again next hour.
        </aside>
      ) : quota?.code === "shared" ? (
        <aside role="alert">
          The shared reading budget is used up. You can still read and use saved
          help.
        </aside>
      ) : quota?.remaining === 0 ? (
        <aside role="alert">
          You’ve used today’s 30 lookups. Try again at midnight in Berlin.
        </aside>
      ) : quota && !error ? (
        <>
          {cacheReady && !cache && (
            <div role="status">Preparing saved help…</div>
          )}
          {guest ? (
            !remembered && (
              <div>
                Allow this and future AI help requests in this browser. When
                you choose AI help in a sample or imported book, OpenRouter and
                Parasail receive the current paragraph as context, the selected
                sentence and any selected word. One lookup can cover this
                sentence and a neighboring sentence in the same paragraph.
                Ordinary dictionary lookup sends only the selected word to
                Lesy’s dictionary; the passage stays here. Withdraw consent in
                User.
              </div>
            )
          ) : (
            <div>
              {whole
                ? "Send this paragraph as context for the selected sentence and its neighbor when they fit one lookup"
                : "Send this paragraph and the selected word"}{" "}
              to OpenRouter and Parasail for one lookup. The rest of the book
              stays on this device.
            </div>
          )}
          <button
            className="primary"
            disabled={
              !cacheReady || !cache || cache.batchId !== displayBatchId
            }
            onClick={() => void send(!remembered, true)}
          >
            {guest
              ? remembered
                ? problem
                  ? "Retry lookup"
                  : "Get help"
                : "Allow and get help"
              : problem
                ? "Retry lookup"
                : "Send for one lookup"}
          </button>
        </>
      ) : null}
    </Account>
  );
}

function ContextualHelp({
  bookId,
  selection,
  tab,
  onAnswer,
}: {
  bookId: string;
  selection: Hit;
  tab: string;
  onAnswer: (answer: Answer | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section className="contextual-help">
      <button
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Hide contextual AI" : "Optional contextual AI"}
      </button>
      {open && (
        <SentenceAnalysis
          bookId={bookId}
          selection={selection}
          tab={tab}
          onAnswer={onAnswer}
        />
      )}
    </section>
  );
}

function posName(pos: DictionaryEntry["pos"]) {
  const names: Partial<Record<DictionaryEntry["pos"], string>> = {
    adj: "adjective",
    adv: "adverb",
    conj: "conjunction",
    det: "determiner",
    intj: "interjection",
    num: "number",
    prep: "preposition",
    pron: "pronoun",
  };
  return names[pos] ?? pos.replaceAll("_", " ");
}

function articles(entry: DictionaryEntry) {
  if (entry.pos !== "noun" || !entry.gender?.length) return "";
  return entry.gender
    .map((gender) => ({ m: "der", f: "die", n: "das" })[gender])
    .join(" / ");
}

function followsNoun(paragraph: string, end: number) {
  const remaining = paragraph.slice(end);
  const next = Array.from(
    new Intl.Segmenter("de", { granularity: "word" }).segment(remaining),
  ).find((part) => part.isWordLike);
  return (
    !!next &&
    !remaining.slice(0, next.index).trim() &&
    /^\p{Lu}/u.test(next.segment)
  );
}

function DictionaryCard({
  word,
  preferredSenseIds = [],
  preferAdjective = false,
  prefetched,
  showAttribution = true,
}: {
  word: string;
  preferredSenseIds?: string[];
  preferAdjective?: boolean;
  prefetched?: DictionaryResponse;
  showAttribution?: boolean;
}) {
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<
    | { word: string; loading: true }
    | { word: string; loading: false; result: DictionaryResponse }
    | { word: string; loading: false; error: true }
  >({ word, loading: true });
  useEffect(() => {
    let active = true;
    if (prefetched) {
      setState({ word, loading: false, result: prefetched });
      return () => {
        active = false;
      };
    }
    setState({ word, loading: true });
    void lookupDictionary(word)
      .then((result) => {
        if (active) setState({ word, loading: false, result });
      })
      .catch(() => {
        if (active) setState({ word, loading: false, error: true });
      });
    return () => {
      active = false;
    };
  }, [word, attempt, prefetched]);

  if (state.word !== word || state.loading)
    return <p role="status">Looking up the dictionary…</p>;
  if ("error" in state)
    return (
      <aside role="alert">
        Dictionary unavailable.
        <button onClick={() => retry((value) => value + 1)}>Try again</button>
      </aside>
    );
  const { result } = state;
  const primaryEntry = result.entries.find(
    (entry) =>
      preferredSenseIds.length > 0 &&
      entry.senses.some((sense) => preferredSenseIds.includes(sense.id)),
  ) ??
    (preferAdjective
      ? result.entries.find((entry) => entry.pos === "adj")
      : undefined) ??
    (result.entries.some((entry) => entry.pos === "name")
      ? result.entries.find(
          (entry) => entry.pos === "noun" && entry.match === "direct",
        )
      : undefined) ??
    result.entries.find((entry) => entry.match === "direct") ??
    result.entries[0];
  const primarySense = primaryEntry?.senses.find(
    (sense) => preferredSenseIds.includes(sense.id),
  ) ?? primaryEntry?.senses[0];
  const alternatives = result.entries.flatMap((entry) =>
    entry.senses
      .filter(
        (sense) =>
          entry !== primaryEntry || sense !== primarySense,
      )
      .map((sense) => ({ entry, sense })),
  );
  function EntryDetails({ entry }: { entry: DictionaryEntry }) {
    return (
      <>
        <div className="definition">
          <strong lang="de">{entry.lemma}</strong>
          <small lang="en">{posName(entry.pos)}</small>
        </div>
        {entry.pos === "noun" && (
          <p lang="en" className="dictionary-forms">
            {articles(entry) && <span lang="de">{articles(entry)} </span>}
            {entry.plural?.length ? (
              <>
                · plural: <span lang="de">{entry.plural.join(", ")}</span>
              </>
            ) : null}
          </p>
        )}
        {entry.match === "form" && (
          <p className="dictionary-forms">
            Inflected form of <span lang="de">{entry.lemma}</span>
          </p>
        )}
      </>
    );
  }
  return (
    <section
      className="dictionary-card vocabulary-row"
      aria-label="German dictionary"
    >
      {result.found ? (
        primaryEntry && primarySense ? (
          <div className="dictionary-entry">
            <EntryDetails entry={primaryEntry} />
            <p className="dictionary-sense" lang="en">
              {primarySense.gloss}
            </p>
            {alternatives.length > 0 && (
              <details className="dictionary-more">
                <summary>More</summary>
                {alternatives.map(({ entry, sense }) => (
                  <div className="dictionary-alternative" key={sense.id}>
                    {entry !== primaryEntry && <EntryDetails entry={entry} />}
                    <p lang="en">{sense.gloss}</p>
                  </div>
                ))}
              </details>
            )}
          </div>
        ) : (
          <p>No dictionary entry found.</p>
        )
      ) : (
        <p>No dictionary entry found.</p>
      )}
      {showAttribution && (
        <DictionaryAttribution attribution={result.attribution} />
      )}
    </section>
  );
}

function DictionaryAttribution({
  attribution,
  contextual = false,
}: {
  attribution: DictionaryResponse["attribution"];
  contextual?: boolean;
}) {
  return (
    <footer className="dictionary-attribution">
      {contextual && <span>Dictionary source:</span>}
      <a href={attribution.sourceUrl} target="_blank" rel="noreferrer">
        Wiktionary via Kaikki
      </a>
      <a href={attribution.licenseUrl} target="_blank" rel="noreferrer">
        {attribution.license}
      </a>
      {contextual && (
        <span>Contextual meanings are selected with AI. Dictionary glosses come from Wiktionary.</span>
      )}
      <details>
        <summary>Source and license</summary>
        <p>{attribution.text}</p>
        <p>
          Dataset {attribution.datasetVersion}; license: {attribution.license}.
        </p>
        <a href={attribution.sourceUrl} target="_blank" rel="noreferrer">
          Full source
        </a>
        {" · "}
        <a href={attribution.licenseUrl} target="_blank" rel="noreferrer">
          Full license
        </a>
      </details>
    </footer>
  );
}
const labels = ["Vocabulary", "Hints", "Translation"];
function ParagraphTabs({
  tab,
  setTab,
  children,
}: {
  tab: string;
  setTab: (name: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <div className="tabs" role="tablist" aria-label="Sentence help">
        {labels.map((name, i) => (
          <button
            key={name}
            id={id + name}
            role="tab"
            aria-selected={name === tab}
            tabIndex={name === tab ? 0 : -1}
            aria-controls={id}
            onClick={() => setTab(name)}
            onKeyDown={(e) => {
              const next =
                e.key === "ArrowRight"
                  ? (i + 1) % labels.length
                  : e.key === "ArrowLeft"
                    ? (i + labels.length - 1) % labels.length
                    : e.key === "Home"
                      ? 0
                      : e.key === "End"
                        ? labels.length - 1
                        : null;
              if (next === null) return;
              e.preventDefault();
              setTab(labels[next]);
              document.getElementById(id + labels[next])?.focus();
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        className="content"
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={id + tab}
        id={id}
      >
        {children}
      </div>
    </>
  );
}

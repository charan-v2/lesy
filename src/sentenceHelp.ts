import { z } from "zod";
import {
  allowance as allowanceSchema,
  limit,
  sentences as sharedSentences,
  streamEvent,
  validateSentence,
  type StreamEvent,
  type TextRange,
  type Allowance,
  type Answer,
} from "./help";
import { planSentenceBatch } from "./sentenceBatch";

export type SentenceRange = TextRange;
export type SentenceAnswer = SentenceRange & { answer: Answer };
export type SentenceBundle = {
  sentences: SentenceAnswer[];
  allowance: Allowance;
};

const MAX_STREAM_BYTES = 1_000_000;
const MAX_LINE_LENGTH = 32_000;

export class SentenceHelpError extends Error {
  constructor(
    message = "Sentence help is unavailable.",
    readonly allowance?: Allowance,
    readonly providerBusy = false,
  ) {
    super(message);
    this.name = "SentenceHelpError";
  }
}

export const sentenceRanges = sharedSentences;

function isRange(range: SentenceRange, ranges: SentenceRange[]) {
  return ranges.some(
    (candidate) =>
      candidate.start === range.start && candidate.end === range.end,
  );
}

function parseLine(
  line: string,
  paragraph: string,
  ranges: SentenceRange[],
): StreamEvent {
  if (line.length > MAX_LINE_LENGTH) throw new SentenceHelpError();
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    throw new SentenceHelpError();
  }
  const event = streamEvent.parse(raw);
  if (event.type !== "sentence") return event;

  const range = { start: event.start, end: event.end };
  if (!isRange(range, ranges)) throw new SentenceHelpError();
  const answer = validateSentence({ paragraph, selection: null }, range, event.answer);
  return { ...event, answer };
}

export function validateSentenceBundle(
  paragraph: string,
  selected: SentenceRange,
  raw: unknown,
): SentenceBundle {
  const schema = z.strictObject({
    sentences: z.array(z.unknown()),
    allowance: allowanceSchema,
  });
  const bundle = schema.parse(raw);
  const batch = planSentenceBatch(paragraph, selected)?.sentences;
  if (paragraph.length > limit || !batch)
    throw new SentenceHelpError();
  if (bundle.sentences.length !== batch.length)
    throw new SentenceHelpError();
  const found = new Set<string>();
  const sentences = bundle.sentences.map((rawSentence, index) => {
    const sentence = z
      .strictObject({
        start: z.int().nonnegative(),
        end: z.int().positive(),
        answer: z.unknown(),
      })
      .parse(rawSentence);
    const expectedRange = batch[index];
    const key = `${sentence.start}:${sentence.end}`;
    if (
      !expectedRange ||
      sentence.start !== expectedRange.start ||
      sentence.end !== expectedRange.end ||
      found.has(key)
    )
      throw new SentenceHelpError();
    found.add(key);
    return {
      ...sentence,
      answer: validateSentence(
        { paragraph, selection: null },
        { start: sentence.start, end: sentence.end },
        sentence.answer,
      ),
    };
  });
  if (found.size !== batch.length) throw new SentenceHelpError();
  return {
    sentences,
    allowance: allowanceSchema.parse(bundle.allowance),
  };
}

export async function parseSentenceStream(
  response: Response,
  paragraph: string,
  selected: SentenceRange,
  onSentence?: (sentence: SentenceAnswer) => void,
  focusId?: number,
): Promise<SentenceBundle> {
  if (
    !response.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/x-ndjson") ||
    !response.body
  )
    throw new SentenceHelpError();

  const batch = planSentenceBatch(paragraph, selected)?.sentences;
  if (paragraph.length > limit || !batch) throw new SentenceHelpError();
  const expected = [
    selected,
    ...batch.filter(
      (range) => range.start !== selected.start || range.end !== selected.end,
    ),
  ];
  const ranges = sentenceRanges(paragraph);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const found = new Map<string, SentenceAnswer>();
  let allowance: Allowance | undefined;
  let buffer = "";
  let bytes = 0;
  let complete = false;

  function consumeLine(line: string) {
    const trimmed = line.endsWith("\r") ? line.slice(0, -1) : line;
    if (!trimmed.trim()) return;
    if (complete) throw new SentenceHelpError();
    const event = parseLine(trimmed, paragraph, ranges);
    if (event.type === "error")
      throw new SentenceHelpError(
        "Sentence help is unavailable.",
        event.allowance,
        event.providerBusy,
      );
    if (event.type === "complete") {
      if (
        found.size !== expected.length ||
        expected.some((range) => !found.has(`${range.start}:${range.end}`)) ||
        !allowanceSchema.safeParse(event.allowance).success
      )
        throw new SentenceHelpError();
      allowance = event.allowance;
      complete = true;
      return;
    }

    const key = `${event.start}:${event.end}`;
    const expectedRange = expected[found.size];
    if (
      !expectedRange ||
      event.start !== expectedRange.start ||
      event.end !== expectedRange.end
    )
      throw new SentenceHelpError();
    if (found.has(key)) throw new SentenceHelpError();
    const sentence = {
      start: event.start,
      end: event.end,
      answer: event.answer,
    };
    if (
      found.size === 0 &&
      focusId !== undefined &&
      !sentence.answer.terms.some((term) =>
        term.parts.some((part) => part.id === focusId),
      )
    )
      throw new SentenceHelpError();
    found.set(key, sentence);
    onSentence?.(sentence);
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_STREAM_BYTES) throw new SentenceHelpError();
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        consumeLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
      if (buffer.length > MAX_LINE_LENGTH) throw new SentenceHelpError();
    }
    buffer += decoder.decode();
    if (buffer.trim()) consumeLine(buffer);
    if (!complete || !allowance)
      throw new SentenceHelpError("Sentence help ended before completion.");
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      /* Preserve the original parse or transport error. */
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (!complete || !allowance)
    throw new SentenceHelpError("Sentence help ended before completion.");
  return {
    sentences: batch.map(
      (range) => found.get(`${range.start}:${range.end}`)!,
    ),
    allowance,
  };
}

type SentenceListener = (sentence: SentenceAnswer) => void;
type FailureListener = (reason: unknown) => void;
type SentenceFlight = {
  promise: Promise<SentenceBundle>;
  listeners: Set<SentenceListener>;
  failureListeners: Set<FailureListener>;
  sentences: Map<string, SentenceAnswer>;
};
const inFlight = new Map<string, SentenceFlight>();
const resolved = new Map<string, SentenceBundle>();
const failed = new Map<string, unknown>();
const busyUntil = new Map<string, number>();
export function cachedSentenceHelp(key: string) {
  return resolved.get(key);
}

export function sentenceHelpFailed(key: string) {
  return failed.has(key);
}

export function sentenceHelpInFlight(key: string) {
  return inFlight.has(key);
}

export function sentenceHelpCooling(key: string) {
  const until = busyUntil.get(key);
  if (until === undefined) return false;
  if (Date.now() >= until) {
    busyUntil.delete(key);
    return false;
  }
  return true;
}

export function clearSentenceHelpFailure(key: string) {
  failed.delete(key);
  busyUntil.delete(key);
}

export function rememberSentenceHelp(key: string, bundle: SentenceBundle) {
  failed.delete(key);
  busyUntil.delete(key);
  resolved.delete(key);
  resolved.set(key, bundle);
  if (resolved.size > 64) resolved.delete(resolved.keys().next().value!);
}

export function clearSentenceHelpCache(book?: string) {
  for (const key of resolved.keys())
    if (!book || key.startsWith(`lesy.explanations.v2.${book}.`))
      resolved.delete(key);
  for (const key of failed.keys())
    if (!book || key.startsWith(`lesy.explanations.v2.${book}.`))
      failed.delete(key);
  for (const key of busyUntil.keys())
    if (!book || key.startsWith(`lesy.explanations.v2.${book}.`))
      busyUntil.delete(key);
}

export function coalesceSentenceHelp(
  key: string,
  load: (publish: SentenceListener) => Promise<SentenceBundle>,
  onSentence?: SentenceListener,
) {
  let flight = inFlight.get(key);
  if (!flight && failed.has(key)) return Promise.reject(failed.get(key));
  if (!flight) {
    const listeners = new Set<SentenceListener>();
    const failureListeners = new Set<FailureListener>();
    const sentences = new Map<string, SentenceAnswer>();
    const publish = (sentence: SentenceAnswer) => {
      sentences.set(`${sentence.start}:${sentence.end}`, sentence);
      for (const listener of listeners) listener(sentence);
    };
    const pending = Promise.resolve().then(() => load(publish));
    flight = { promise: pending, listeners, failureListeners, sentences };
    inFlight.set(key, flight);
    const current = flight;
    void pending.then(
      () => {
        failed.delete(key);
        if (inFlight.get(key) === current) inFlight.delete(key);
      },
      (reason) => {
        failed.delete(key);
        failed.set(key, reason);
        if (reason instanceof SentenceHelpError && reason.providerBusy) {
          busyUntil.set(key, Date.now() + 60_000);
          if (busyUntil.size > 64)
            busyUntil.delete(busyUntil.keys().next().value!);
        }
        if (failed.size > 64) failed.delete(failed.keys().next().value!);
        for (const listener of current.failureListeners) listener(reason);
        if (inFlight.get(key) === current) inFlight.delete(key);
      },
    );
  }
  if (onSentence) {
    flight.listeners.add(onSentence);
    for (const sentence of flight.sentences.values()) onSentence(sentence);
  }
  return flight.promise;
}

export function subscribeSentenceHelp(
  key: string,
  listener: SentenceListener,
  onFailure?: FailureListener,
) {
  const flight = inFlight.get(key);
  if (!flight) {
    if (failed.has(key)) onFailure?.(failed.get(key));
    return () => {};
  }
  flight.listeners.add(listener);
  if (onFailure) flight.failureListeners.add(onFailure);
  for (const sentence of flight.sentences.values()) listener(sentence);
  return () => {
    flight.listeners.delete(listener);
    if (onFailure) flight.failureListeners.delete(onFailure);
  };
}

export async function readSentenceHelpError(response: Response) {
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new SentenceHelpError();
  }
  const error = z
    .object({
      allowance: allowanceSchema.optional(),
      providerBusy: z.boolean().optional(),
    })
    .safeParse(raw);
  if (!error.success) throw new SentenceHelpError();
  throw new SentenceHelpError(
    "Sentence help is unavailable.",
    error.data.allowance,
    error.data.providerBusy,
  );
}

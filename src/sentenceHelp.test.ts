import { describe, expect, it, vi } from "vitest";
import {
  clearSentenceHelpFailure,
  coalesceSentenceHelp,
  parseSentenceStream,
  sentenceRanges,
  sentenceHelpFailed,
  subscribeSentenceHelp,
  type SentenceBundle,
  type SentenceAnswer,
} from "./sentenceHelp";

const paragraph = "Er trug die Flasche. Sie war leer.";
const allowance = {
  code: "ok" as const,
  remaining: 29,
  resetAt: 1_800_000_000,
};
const answer = (id: number, form: string): SentenceAnswer["answer"] => ({
  terms: [
    {
      lemma: form,
      german: "Ein geprüfter deutscher Sinn.",
      english: "a verified English gloss",
      parts: [{ id, form }],
    },
  ],
  hint: "A first hint.",
  strongerHint: "A more specific hint.",
  translation: "A complete translation.",
});

function stream(events: unknown[], chunks?: number[]) {
  const bytes = new TextEncoder().encode(
    events.map((event) => JSON.stringify(event) + "\n").join(""),
  );
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      if (!chunks) {
        controller.enqueue(bytes);
        controller.close();
        return;
      }
      let offset = 0;
      for (const size of chunks) {
        if (offset >= bytes.length) break;
        controller.enqueue(bytes.slice(offset, offset + size));
        offset += size;
      }
      if (offset < bytes.length) controller.enqueue(bytes.slice(offset));
      controller.close();
    },
  });
  return new Response(body, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8" },
  });
}

describe("AI-35 · sentence-first help stream", () => {
  it("uses trimmed UTF-16 ranges in the original paragraph", () => {
    const text = "  🧭 Er sagt „Hallo.“  Danach geht’s weiter!  ";
    const ranges = sentenceRanges(text);

    expect(ranges.map(({ start, end }) => text.slice(start, end))).toEqual([
      "🧭 Er sagt „Hallo.“",
      "Danach geht’s weiter!",
    ]);
    expect(ranges[0].start).toBe(2);
    expect(ranges[1].start).toBeGreaterThan(ranges[0].end);
  });

  it("omits punctuation-only sentence segments", () => {
    const text = "Hallo. \n\n— \nWeiter.";
    expect(
      sentenceRanges(text).map(({ start, end }) => text.slice(start, end)),
    ).toEqual(["Hallo.", "Weiter."]);
  });

  it("parses split NDJSON, keeps selected sentence first and validates global IDs", async () => {
    const ranges = sentenceRanges(paragraph);
    const events = [
      { type: "sentence", ...ranges[0], answer: answer(1, "trug") },
      {
        type: "sentence",
        ...ranges[1],
        answer: answer(6, "leer"),
      },
      { type: "complete", allowance },
    ];
    const response = stream(events, [1, 2, 7, 3, 4, 9]);
    const result = await parseSentenceStream(response, paragraph, ranges[0]);

    expect(result.sentences.map(({ start, end }) => [start, end])).toEqual(
      ranges.map(({ start, end }) => [start, end]),
    );
    expect(result.sentences[1].answer.terms[0].parts[0]).toEqual({
      id: 6,
      form: "leer",
    });
    expect(result.allowance).toEqual(allowance);
  });

  it("publishes a validated sentence before reading the terminal event", async () => {
    const ranges = sentenceRanges(paragraph);
    const first = {
      type: "sentence",
      ...ranges[1],
      answer: answer(6, "leer"),
    };
    const second = {
      type: "sentence",
      ...ranges[0],
      answer: answer(1, "trug"),
    };
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(value) {
          controller = value;
          value.enqueue(
            new TextEncoder().encode(JSON.stringify(first) + "\n"),
          );
        },
      }),
      { headers: { "content-type": "application/x-ndjson" } },
    );
    const visible: SentenceAnswer[] = [];
    let settled = false;
    const pending = parseSentenceStream(response, paragraph, ranges[1], (event) =>
      visible.push(event),
    ).then((value) => {
      settled = true;
      return value;
    });

    await vi.waitFor(() => expect(visible).toHaveLength(1));
    expect(visible[0].answer.translation).toBe("A complete translation.");
    expect(settled).toBe(false);
    controller.enqueue(
      new TextEncoder().encode(
        [
          JSON.stringify(second),
          JSON.stringify({ type: "complete", allowance }),
          "",
        ].join("\n"),
      ),
    );
    controller.close();
    await pending;
  });

  it("replays validated chunks to coalesced subscribers", async () => {
    const ranges = sentenceRanges(paragraph);
    const event: SentenceAnswer = {
      ...ranges[0],
      answer: answer(1, "trug"),
    };
    let publish!: (sentence: SentenceAnswer) => void;
    let finish!: (bundle: SentenceBundle) => void;
    const bundle = new Promise<SentenceBundle>((resolve) => {
      finish = resolve;
    });
    const first: SentenceAnswer[] = [];
    const second: SentenceAnswer[] = [];
    const pending = coalesceSentenceHelp(
      "coalesced-test",
      (send) => {
        publish = send;
        return bundle;
      },
      (sentence) => first.push(sentence),
    );
    await vi.waitFor(() => expect(publish).toBeTypeOf("function"));
    publish(event);
    coalesceSentenceHelp(
      "coalesced-test",
      async () => {
        throw new Error("Should reuse the active request");
      },
      (sentence) => second.push(sentence),
    );
    expect(first).toEqual([event]);
    expect(second).toEqual([event]);
    finish({ sentences: [event], allowance });
    await pending;
  });

  it("notifies reopened sentence subscribers of chunks and terminal failure without retrying", async () => {
    const ranges = sentenceRanges(paragraph);
    const first = { ...ranges[0], answer: answer(1, "trug") };
    const second = { ...ranges[1], answer: answer(6, "leer") };
    const key = "reopened-sentence-test";
    const failure = new Error("stream ended early");
    let publish!: (sentence: SentenceAnswer) => void;
    let reject!: (reason: Error) => void;
    let loads = 0;
    const pending = coalesceSentenceHelp(
      key,
      (send) => {
        loads++;
        publish = send;
        return new Promise<SentenceBundle>((_resolve, fail) => {
          reject = fail;
        });
      },
    );
    await vi.waitFor(() => expect(publish).toBeTypeOf("function"));
    publish(first);

    const received: SentenceAnswer[] = [];
    const failures: unknown[] = [];
    subscribeSentenceHelp(
      key,
      (sentence) => received.push(sentence),
      (reason) => failures.push(reason),
    );
    publish(second);
    reject(failure);
    await expect(pending).rejects.toBe(failure);

    expect(received).toEqual([first, second]);
    expect(failures).toEqual([failure]);
    expect(sentenceHelpFailed(key)).toBe(true);
    await expect(
      coalesceSentenceHelp(key, async () => {
        loads++;
        throw new Error("must not retry automatically");
      }),
    ).rejects.toBe(failure);
    expect(loads).toBe(1);

    clearSentenceHelpFailure(key);
    expect(sentenceHelpFailed(key)).toBe(false);
    await coalesceSentenceHelp(key, async () => {
      loads++;
      return { sentences: [first, second], allowance };
    });
    expect(loads).toBe(2);
  });

  it("rejects a second sentence before the requested sentence", async () => {
    const ranges = sentenceRanges(paragraph);
    await expect(
      parseSentenceStream(
        stream([
          { type: "sentence", ...ranges[1], answer: answer(6, "leer") },
          { type: "sentence", ...ranges[0], answer: answer(1, "trug") },
          { type: "complete", allowance },
        ]),
        paragraph,
        ranges[0],
      ),
    ).rejects.toThrow();
  });

  it("rejects EOF without complete and never accepts a partial answer", async () => {
    const ranges = sentenceRanges(paragraph);
    await expect(
      parseSentenceStream(
        stream([
          { type: "sentence", ...ranges[0], answer: answer(1, "trug") },
          { type: "sentence", ...ranges[1], answer: answer(6, "leer") },
        ]),
        paragraph,
        ranges[0],
      ),
    ).rejects.toThrow();
  });

  it("rejects malformed or out-of-sentence global word IDs", async () => {
    const ranges = sentenceRanges(paragraph);
    await expect(
      parseSentenceStream(
        stream([
          { type: "sentence", ...ranges[0], answer: answer(6, "leer") },
          { type: "sentence", ...ranges[1], answer: answer(1, "trug") },
          { type: "complete", allowance },
        ]),
        paragraph,
        ranges[0],
      ),
    ).rejects.toThrow();
  });

  it("cancels the reader when a stream event is invalid", async () => {
    let cancelled = false;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("{invalid}\n"));
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "content-type": "application/x-ndjson" } },
    );
    await expect(
      parseSentenceStream(response, paragraph, sentenceRanges(paragraph)[0]),
    ).rejects.toThrow();
    expect(cancelled).toBe(true);
  });
});

import http from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import {
  consent,
  sentences,
  sentenceWordIds,
  streamEvent,
  targetSentence,
  tokens,
  validateSentence,
  type StreamEvent,
} from "./help.ts";
import {
  dictionaryStore,
  sentenceParagraphCandidates,
} from "../server/dictionary.ts";
import { createLocalServer } from "../server/index.ts";
import { serve } from "../server/service.ts";
import { trackStreamResponse, type withDatabase } from "../server/database.ts";

const host = "lesy-git-staging-example.vercel.app";
const origin = "https://" + host;
const baseEnv: NodeJS.ProcessEnv = {
  VERCEL: "1",
  VERCEL_ENV: "preview",
  VERCEL_GIT_COMMIT_REF: "staging",
  VERCEL_BRANCH_URL: host,
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
  OPENROUTER_API_KEY: "test-only",
  LESY_DATABASE_URL: "test-only",
  LESY_SMOKE_OPERATOR: "enroll",
  LESY_GUEST_BETA: "parasail-zdr-v1",
};
const actor = crypto.randomUUID();

const paragraph =
  "Die Flasche fiel zu Boden. Er stieg in den Zug ein. Dann lachte sie laut.";
const [s0, s1, s2] = sentences(paragraph);
const wordStieg = { start: 30, end: 35 };

const route = {
  model_id: "qwen/qwen3-235b-a22b-2507",
  provider_name: "Parasail",
  tag: "parasail/fp8",
  context_length: 262144,
  status: 0,
  safety_retention: false,
  pricing: { prompt: "0.00000014", completion: "0.0000008" },
  supported_parameters: ["structured_outputs", "max_tokens", "response_format"],
};
const credit = {
  limit: 2,
  usage: 0,
  limit_remaining: 2,
  limit_reset: null,
  is_management_key: false,
  byok_usage: 0,
};

const s1Wire = {
  start: s1.start,
  end: s1.end,
  hint: "Pair ‘stieg’ with the closing word ‘ein’ to see the full action.",
  strongerHint:
    "In a main clause, the separable verb splits so the prefix ‘ein’ moves to the end.",
  translation: "He boarded the train.",
  terms: [
    {
      entryId: "de_578ce32f1c35285a",
      senseId: "ds_06fdb133fc59ad32",
      german: "ein Schienenfahrzeug",
      parts: [9],
    },
  ],
};
const s1WordWire = {
  ...s1Wire,
  focus: {
    entryId: "de_6108491a662aee6d",
    senseId: "ds_8742ad5ebc670fe3",
    german: "in ein Fahrzeug gehen",
    source: "stieg",
    partner: "ein",
  },
  terms: [
    {
      entryId: "de_578ce32f1c35285a",
      senseId: "ds_06fdb133fc59ad32",
      german: "ein Schienenfahrzeug",
      parts: [9],
    },
  ],
};
const s0Wire = {
  start: s0.start,
  end: s0.end,
  hint: "Notice the verb ‘fiel’ comes right after the subject noun.",
  strongerHint:
    "‘zu Boden’ expresses the destination downward, working with ‘fiel’ as a phrase.",
  translation: "The bottle fell to the ground.",
  terms: [
    {
      entryId: "de_18ed88267bb93697",
      senseId: "ds_c4385a823efd5cd3",
      german: "ein Behälter aus Glas",
      parts: [1],
    },
  ],
};
const s2Wire = {
  start: s2.start,
  end: s2.end,
  hint: "‘Dann’ opens the sentence so the verb ‘lachte’ stays in second position.",
  strongerHint:
    "After a time word in first position, German swaps subject ‘sie’ behind the verb.",
  translation: "Then she laughed loudly.",
  terms: [
    {
      entryId: "de_6cc77aaf8740b7d1",
      senseId: "ds_864ab4a518a3e495",
      german: "vor Freude Geräusche machen",
      parts: [12],
    },
  ],
};

function sseFrame(payload: unknown): string {
  return `data: ${typeof payload === "string" ? payload : JSON.stringify(payload)}\n\n`;
}

function makeFragmentedStream(
  pieces: string[],
  byteStep = 0,
  crlf = false,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const piece of pieces) {
        const text = crlf ? piece.replaceAll("\n", "\r\n") : piece;
        const bytes = encoder.encode(text);
        if (byteStep > 0) {
          for (let i = 0; i < bytes.length; i += byteStep) {
            controller.enqueue(bytes.subarray(i, i + byteStep));
          }
        } else {
          controller.enqueue(bytes);
        }
      }
      controller.close();
    },
  });
}

function makeChunkedSseEvents(
  content: string,
  options: {
    chunkSize?: number;
    includeUsage?: boolean;
    usage?: { cost: number; prompt_tokens: number; completion_tokens: number };
    finishReason?: string;
    includeDone?: boolean;
    model?: string;
    provider?: string;
    comment?: string;
    midError?: unknown;
  } = {},
): string[] {
  const {
    chunkSize = 11,
    includeUsage = true,
    usage = { cost: 0.0012, prompt_tokens: 700, completion_tokens: 450 },
    finishReason = "stop",
    includeDone = true,
    model = route.model_id,
    provider = "Parasail",
    comment,
    midError,
  } = options;
  const out: string[] = [];
  if (comment) out.push(`: ${comment}\n\n`);
  for (let i = 0; i < content.length; i += chunkSize) {
    const slice = content.slice(i, i + chunkSize);
    out.push(
      sseFrame({
        model,
        provider,
        choices: [
          {
            index: 0,
            delta: i === 0 ? { role: "assistant", content: slice } : { content: slice },
            finish_reason: null,
          },
        ],
      }),
    );
  }
  if (midError !== undefined) {
    out.push(sseFrame({ error: midError }));
    return out;
  }
  out.push(
    sseFrame({
      model,
      provider,
      choices: [{ index: 0, delta: {}, finish_reason: finishReason }],
    }),
  );
  if (includeUsage) {
    out.push(sseFrame({ model, provider, choices: [], usage }));
  }
  if (includeDone) out.push(sseFrame("[DONE]"));
  return out;
}

function makeMetadataHeavySseEvents(content: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < content.length; i++) {
    const payload = JSON.stringify({
      id: "gen-fixture-001",
      object: "chat.completion.chunk",
      created: 1766592000,
      model: route.model_id,
      provider: "Parasail",
      choices: [
        {
          index: 0,
          delta:
            i === 0
              ? { role: "assistant", content: content[i] }
              : { content: content[i] },
          finish_reason: null,
        },
      ],
      usage: { cost: 0.0012, prompt_tokens: 700, completion_tokens: 1600 },
    });
    out.push(`id: gen-fixture-001\ncreated: 1766592000\ndata: ${payload}\n\n`);
  }
  out.push(
    sseFrame({
      id: "gen-fixture-001",
      created: 1766592000,
      model: route.model_id,
      provider: "Parasail",
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
      usage: { cost: 0.0012, prompt_tokens: 700, completion_tokens: 1600 },
    }),
    sseFrame("[DONE]"),
  );
  return out;
}

function makeNdjsonRequest(
  body: unknown = { paragraph, selection: null, sentence: s1 },
  extraHeaders: Record<string, string> = {},
  reqOrigin = origin,
) {
  return new Request(reqOrigin + "/api/help", {
    method: "POST",
    headers: {
      origin: reqOrigin,
      accept: "application/x-ndjson",
      "content-type": "application/json",
      "x-lesy-consent": consent,
      "idempotency-key": crypto.randomUUID(),
      "x-vercel-forwarded-for": "192.0.2.11",
      "x-lesy-browser": actor,
      cookie: "__Host-lesy=" + "b".repeat(43),
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

async function readNdjson(res: Response): Promise<StreamEvent[]> {
  const text = await res.text();
  expect(text.endsWith("\n")).toBe(true);
  return text
    .trimEnd()
    .split("\n")
    .map((line) => streamEvent.parse(JSON.parse(line)));
}

function makeHarness(
  options: {
    sseResponse?: (signal?: AbortSignal | null) => Response | Promise<Response>;
    creditDelayMs?: number;
    routeDelayMs?: number;
    statusCode?: string;
    reserveCode?: string;
    successCode?: string;
    failSettlementThrows?: boolean;
  } = {},
) {
  const calls: Array<{ event: string; at: number; cost?: string | null }> = [];
  const startAt = performance.now();
  const mark = (event: string, cost?: string | null) =>
    calls.push({ event, at: performance.now() - startAt, cost });
  let providerBody = "";
  let dispatchCount = 0;

  const defaultPayload = JSON.stringify({
    selected: s1Wire,
    rest: [s0Wire],
  });

  const transport: typeof fetch = async (url, init) => {
    const u = String(url);
    if (u === "https://openrouter.ai/api/v1/key") {
      mark("cap-start");
      if (options.creditDelayMs) {
        await new Promise((r) => setTimeout(r, options.creditDelayMs));
      }
      mark("cap-end");
      return Response.json({ data: credit });
    }
    if (u === "https://openrouter.ai/api/v1/endpoints/zdr") {
      mark("zdr-start");
      if (options.routeDelayMs) {
        await new Promise((r) => setTimeout(r, options.routeDelayMs));
      }
      mark("zdr-end");
      return Response.json({ data: [route] });
    }
    if (u === "https://openrouter.ai/api/v1/chat/completions") {
      dispatchCount++;
      providerBody = String(init?.body ?? "");
      mark("dispatch");
      if (options.sseResponse) return options.sseResponse(init?.signal);
      return new Response(
        makeFragmentedStream(makeChunkedSseEvents(defaultPayload)),
        {
          status: 200,
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        },
      );
    }
    throw new Error("Unexpected URL: " + u);
  };

  const run: typeof withDatabase = async (_url, _project, fn) =>
    fn({
      async query(sql, [_user, event, id, cost]) {
        if (sql.includes("network_key")) {
          return { rows: [{ secret: "k".repeat(72) }] };
        }
        if (sql.includes("lesy_meter.guest(")) {
          if (id === "check") return { rows: [{ result: { actor } }] };
          mark("reserve");
          return {
            rows: [
              {
                result: {
                  code: options.reserveCode ?? "ok",
                  pristine: false,
                  remaining: 30,
                  resetAt: 1900000000,
                },
              },
            ],
          };
        }
        mark(event ?? "unknown", cost);
        if (event === "failed" && options.failSettlementThrows) {
          throw new Error("db failed");
        }
        return {
          rows: [
            {
              result: {
                remaining:
                  event === "success" && (options.successCode ?? "ok") === "ok"
                    ? 29
                    : 30,
                pristine: false,
                resetAt: 1900000000,
                code:
                  event === "status"
                    ? (options.statusCode ?? "ok")
                    : event === "success"
                      ? (options.successCode ?? "ok")
                      : "ok",
              },
            },
          ],
        };
      },
    });

  return {
    transport,
    run,
    calls,
    getProviderBody: () => providerBody,
    getDispatchCount: () => dispatchCount,
  };
}

describe("AI-36 · Selected-sentence NDJSON streaming", () => {
  it("computes trimmed half-open UTF-16 ranges with Intl.Segmenter('de')", () => {
    const padded = "   Er rief „hallo“!   Überall lag Schnee…   ";
    const ranges = sentences(padded);
    expect(ranges.map((r) => padded.slice(r.start, r.end))).toEqual([
      "Er rief „hallo“!",
      "Überall lag Schnee…",
    ]);
    for (const r of ranges) {
      expect(r.start).toBeGreaterThanOrEqual(0);
      expect(r.end).toBeLessThanOrEqual(padded.length);
      expect(padded.slice(r.start, r.end).trim()).toBe(
        padded.slice(r.start, r.end),
      );
    }

    const plan = targetSentence({
      paragraph,
      selection: wordStieg,
      sentence: s1,
    });
    expect(plan.selected).toEqual(s1);
    expect(plan.rest).toEqual([s0, s2]);
  });

  it("rejects invalid sentence ranges, missing sentence on NDJSON, sentence without NDJSON, and QA streaming before transport", async () => {
    const h = makeHarness();
    const cases: Array<[Request, NodeJS.ProcessEnv, number]> = [
      // Missing sentence when requesting NDJSON
      [makeNdjsonRequest({ paragraph, selection: null }), baseEnv, 400],
      // Shifted / un-trimmed / cross-boundary sentence
      [
        makeNdjsonRequest({
          paragraph,
          selection: null,
          sentence: { start: s1.start - 1, end: s1.end },
        }),
        baseEnv,
        400,
      ],
      [
        makeNdjsonRequest({
          paragraph,
          selection: null,
          sentence: { start: s0.start, end: s1.end },
        }),
        baseEnv,
        400,
      ],
      // Selection outside selected sentence
      [
        makeNdjsonRequest({ paragraph, selection: wordStieg, sentence: s0 }),
        baseEnv,
        400,
      ],
      // Sentence supplied without Accept: application/x-ndjson
      [
        makeNdjsonRequest(
          { paragraph, selection: null, sentence: s1 },
          { accept: "application/json" },
        ),
        baseEnv,
        400,
      ],
      // Missing consent / wrong origin / bad cookie
      [
        makeNdjsonRequest(
          { paragraph, selection: null, sentence: s1 },
          { "x-lesy-consent": "" },
        ),
        baseEnv,
        403,
      ],
      [
        makeNdjsonRequest(
          { paragraph, selection: null, sentence: s1 },
          { origin: "https://example.invalid" },
        ),
        baseEnv,
        403,
      ],
      [
        makeNdjsonRequest(
          { paragraph, selection: null, sentence: s1 },
          { cookie: "__Host-lesy=bad" },
        ),
        baseEnv,
        401,
      ],
    ];

    for (const [req, env, status] of cases) {
      const res = await serve(req, env, h.transport, h.run);
      expect(res.status).toBe(status);
    }

    // QA retains legacy non-stream only.
    const qaEnv = {
      ...baseEnv,
      LESY_GUEST_BETA: "",
      LESY_QA_OPERATOR_UUID: actor,
    };
    const qaRes = await serve(
      makeNdjsonRequest(
        { paragraph, selection: null, sentence: s1 },
        { "x-lesy-qa": "quality-v4", authorization: "Bearer fixture" },
      ),
      qaEnv,
      h.transport,
      h.run,
      async () => actor,
    );
    expect(qaRes.status).toBe(403);
    expect(h.getDispatchCount()).toBe(0);
  });

  it("streams one selected-sentence answer with global word IDs and strict Parasail schema", async () => {
    const hWord = makeHarness({
      sseResponse: () =>
        new Response(
          makeFragmentedStream(
            makeChunkedSseEvents(
              JSON.stringify({
                selected: s1WordWire,
                rest: [s0Wire],
              }),
              {
                chunkSize: 5,
                comment: "OPENROUTER PROCESSING",
              },
            ),
            7, // split mid-UTF-8 multibyte chars!
            true, // split CRLF line endings!
          ),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream; charset=utf-8" },
          },
        ),
    });

    const t0 = performance.now();
    const wordRes = await serve(
      makeNdjsonRequest({ paragraph, selection: wordStieg, sentence: s1 }),
      baseEnv,
      hWord.transport,
      hWord.run,
    );
    expect(wordRes.status).toBe(200);
    expect(wordRes.headers.get("content-type")).toBe(
      "application/x-ndjson; charset=utf-8",
    );
    expect(wordRes.headers.get("cache-control")).toBe("private, no-store");
    expect(wordRes.headers.get("x-content-type-options")).toBe("nosniff");

    const events = await readNdjson(wordRes);
    const elapsedMs = performance.now() - t0;
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.type)).toEqual([
      "sentence",
      "sentence",
      "complete",
    ]);

    const [first, neighbor, complete] = events;
    expect(first).toMatchObject({
      type: "sentence",
      start: s1.start,
      end: s1.end,
      answer: {
        translation: "He boarded the train.",
        terms: [
          {
            lemma: "einsteigen",
            pos: "verb",
            english: "to get in or on",
            senseId: "ds_8742ad5ebc670fe3",
            parts: [
              { id: 6, form: "stieg" },
              { id: 10, form: "ein" },
            ],
          },
          {
            lemma: "der Zug",
            pos: "noun",
            senseId: "ds_06fdb133fc59ad32",
            parts: [{ id: 9, form: "Zug" }],
          },
        ],
      },
    });
    if (first.type !== "sentence") throw new Error("Expected sentence event");
    expect(first.answer.terms.length).toBeLessThanOrEqual(3);
    expect(neighbor).toMatchObject({
      type: "sentence",
      start: s0.start,
      end: s0.end,
    });
    expect(complete).toMatchObject({
      type: "complete",
      allowance: { remaining: 29, code: "ok" },
    });

    // Verify single pinned OpenRouter streaming request and strict draft-7 schema subset
    expect(hWord.getDispatchCount()).toBe(1);
    const body = JSON.parse(hWord.getProviderBody());
    expect(body).toMatchObject({
      model: route.model_id,
      stream: true,
      max_tokens: 1600,
      provider: {
        only: ["parasail/fp8"],
        order: ["parasail/fp8"],
        allow_fallbacks: false,
        require_parameters: true,
        data_collection: "deny",
        zdr: true,
        max_price: { prompt: 0.14, completion: 0.8, request: 0 },
      },
      response_format: {
        type: "json_schema",
        json_schema: { strict: true },
      },
    });
    expect(body.reasoning).toBeUndefined();
    expect(body.thinking).toBeUndefined();
    expect(body.tools).toBeUndefined();
    expect(body.messages[0].content).toContain(
      "Analyze only the supplied selectedSentence",
    );
    // AI-39: a cue must address a concrete reading obstacle, not merely say where to look.
    expect(body.messages[0].content).toContain('For the "hint" field only: identify the likely comprehension obstacle');
    expect(body.messages[0].content).toContain("add new information about the same obstacle");
    expect(body.messages[0].content).toContain("Do not merely tell the learner to look at a word");
    expect(body.messages[0].content).toContain("never give the whole sentence translation in either hint");
    expect(body.messages[0].content).toContain("one to three");
    expect(body.messages[0].content).toContain("no numbered steps");
    expect(body.messages[0].content).toContain("the prefix is separated");
    expect(body.messages[0].content).toContain("not position");
    expect(body.messages[0].content).toContain("do not give its English gloss yet");
    expect(body.messages[0].content).toContain("never add a possible consequence");
    expect(body.messages[0].content).toContain("nicht müssen = no obligation, nicht dürfen = prohibition");
    expect(body.messages[0].content).toContain('For the "strongerHint" field only');
    expect(
      body.response_format.json_schema.schema.properties.selected.properties
        .terms.maxItems,
    ).toBe(3);
    expect(JSON.parse(body.messages[1].content)).toMatchObject({
      paragraph,
      selectedSentence: { start: s1.start, end: s1.end },
    });
    expect(
      body.response_format.json_schema.schema.properties.rest.maxItems,
    ).toBe(1);
    expect(hWord.getProviderBody()).not.toContain(actor);
    expect(hWord.calls.filter((c) => c.event === "success")).toHaveLength(1);
    expect(hWord.calls.filter((c) => c.event === "failed")).toHaveLength(0);
    expect(elapsedMs).toBeGreaterThanOrEqual(0);
  });

  it("streams a stable two-sentence batch selected-first in either request order", async () => {
    for (const selected of [s0, s1]) {
      const neighbor = selected === s0 ? s1 : s0;
      const selectedWire = selected === s0 ? s0Wire : s1Wire;
      const neighborWire = neighbor === s0 ? s0Wire : s1Wire;
      const h = makeHarness({
        sseResponse: () =>
          new Response(
            makeFragmentedStream(
              makeChunkedSseEvents(
                JSON.stringify({ selected: selectedWire, rest: [neighborWire] }),
              ),
            ),
            {
              status: 200,
              headers: { "Content-Type": "text/event-stream" },
            },
          ),
      });

      const res = await serve(
        makeNdjsonRequest({ paragraph, selection: null, sentence: selected }),
        baseEnv,
        h.transport,
        h.run,
      );
      expect(res.status).toBe(200);
      const events = await readNdjson(res);
      expect(events.map((event) => event.type)).toEqual([
        "sentence",
        "sentence",
        "complete",
      ]);
      expect(events.slice(0, 2).map((event) =>
        event.type === "sentence" ? [event.start, event.end] : null,
      )).toEqual([
        [selected.start, selected.end],
        [neighbor.start, neighbor.end],
      ]);

      const input = JSON.parse(
        JSON.parse(h.getProviderBody()).messages[1].content,
      );
      expect(input.paragraph).toBe(paragraph);
      expect(input.selectedSentence).toMatchObject({
        start: selected.start,
        end: selected.end,
        text: paragraph.slice(selected.start, selected.end),
      });
      expect(input.restSentence).toMatchObject({
        start: neighbor.start,
        end: neighbor.end,
        text: paragraph.slice(neighbor.start, neighbor.end),
      });
      expect(input.restSentences).toBeUndefined();
      expect(input.selectedSentence.candidates[0].wordId).toBeUndefined();
      if (selected === s0) {
        const compactWord = input.selectedSentence.candidates.find(
          (candidate: { w: number }) => candidate.w === 1,
        );
        expect(compactWord).toMatchObject({ w: 1, f: "Flasche" });
        const compactEntry = compactWord.e.find(
          (entry: { i: string }) => entry.i === "de_18ed88267bb93697",
        );
        expect(compactEntry).toBeDefined();
        expect(compactEntry.s).toContainEqual({
          i: "ds_c4385a823efd5cd3",
          g: expect.any(String),
        });
      }
      expect(h.calls.filter((call) => call.event === "success")).toHaveLength(1);
      expect(h.calls.filter((call) => call.event === "failed")).toHaveLength(0);
    }
  });

  it("AI-38 · harmless ASCII arrows in a generated hint do not abort the stream", async () => {
    const h = makeHarness({
      sseResponse: () => new Response(makeFragmentedStream(makeChunkedSseEvents(JSON.stringify({
        selected: { ...s1Wire, hint: "Notice ‘stieg’ -> ‘ein’ at the end." }, rest: [s0Wire],
      }))), { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    });
    const res = await serve(makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }), baseEnv, h.transport, h.run);
    const events = await readNdjson(res);
    expect(events.map(event => event.type)).toEqual(["sentence", "sentence", "complete"]);
    expect(events[0]).toMatchObject({ answer: { hint: "Notice ‘stieg’ → ‘ein’ at the end." } });
    expect(h.calls.filter(call => call.event === "success")).toHaveLength(1);
    expect(h.calls.filter(call => call.event === "failed")).toHaveLength(0);
  });

  it("AI-38 · invalid model text still fails with only fixed diagnostic codes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const [hint, reason] of [["<private>", "unsafe-character"], ["   ", "empty"], ["x".repeat(351), "length"], ["invalid\u0000control", "unsafe-character"]]) {
        warn.mockClear();
        const h = makeHarness({ sseResponse: () => new Response(makeFragmentedStream(makeChunkedSseEvents(JSON.stringify({
          selected: { ...s1Wire, hint }, rest: [s0Wire],
        }))), { status: 200, headers: { "Content-Type": "text/event-stream" } }) });
        const res = await serve(makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }), baseEnv, h.transport, h.run);
        const events = await readNdjson(res);
        expect(events).toMatchObject([{ type: "error", allowance: { remaining: 30 } }]);
        expect(h.calls.filter(call => call.event === "failed")).toHaveLength(1);
        expect(h.calls.filter(call => call.event === "success")).toHaveLength(0);
        expect(h.getDispatchCount()).toBe(1);
        expect(warn.mock.calls).toEqual([["Lesy guest failure", "answer-text", "hint", reason]]);
      }
    } finally { warn.mockRestore(); }
  });

  it("keeps an individually oversized sentence a one-answer server batch", async () => {
    const longSentence = `${"Wort ".repeat(35).trim()}.`;
    const [range] = sentences(longSentence);
    const answer = {
      start: range.start,
      end: range.end,
      hint: "Notice how the repeated word fills the sentence.",
      strongerHint: "The sentence uses the same noun many times.",
      translation: "A sentence with many repeated words.",
      terms: [],
    };
    const h = makeHarness({
      sseResponse: () =>
        new Response(
          makeFragmentedStream(
            makeChunkedSseEvents(JSON.stringify({ selected: answer, rest: [] })),
          ),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    });
    const res = await serve(
      makeNdjsonRequest({
        paragraph: longSentence,
        selection: null,
        sentence: range,
      }),
      baseEnv,
      h.transport,
      h.run,
    );
    expect(res.status).toBe(200);
    const events = await readNdjson(res);
    expect(events.map((event) => event.type)).toEqual([
      "sentence",
      "complete",
    ]);
    const input = JSON.parse(
      JSON.parse(h.getProviderBody()).messages[1].content,
    );
    expect(input.restSentence).toBeUndefined();
    expect(input.selectedSentence).toMatchObject({
      start: range.start,
      end: range.end,
    });
    expect(h.calls.filter((call) => call.event === "success")).toHaveLength(1);
  });

  it("accepts valid structured output across realistic metadata-heavy SSE frames over 256 KiB", async () => {
    const payload = JSON.stringify({ selected: s1Wire, rest: [s0Wire] });
    const events = makeMetadataHeavySseEvents(payload);
    // Transport-only overhead must not force artificial pedagogical content.
    const metadataFrame = sseFrame({
      id: "gen-fixture-001",
      object: "chat.completion.chunk",
      created: 1766592000,
      model: route.model_id,
      provider: "Parasail",
      choices: [{ index: 0, delta: {}, finish_reason: null }],
    });
    events.splice(0, 0, ...Array(1000).fill(metadataFrame));
    const wireBytes = new TextEncoder().encode(events.join("")).byteLength;
    expect(wireBytes).toBeGreaterThan(256 * 1024);
    expect(wireBytes).toBeLessThan(2 * 1024 * 1024);

    const h = makeHarness({
      sseResponse: () =>
        new Response(makeFragmentedStream(events), {
          status: 200,
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        }),
    });
    const res = await serve(
      makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }),
      baseEnv,
      h.transport,
      h.run,
    );

    expect(res.status).toBe(200);
    const output = await readNdjson(res);
    expect(output.map((event) => event.type)).toEqual([
      "sentence",
      "sentence",
      "complete",
    ]);
    expect(output.at(-1)).toMatchObject({
      type: "complete",
      allowance: { remaining: 29 },
    });
    expect(h.calls.filter((call) => call.event === "failed")).toHaveLength(0);
    expect(h.calls.filter((call) => call.event === "success")).toHaveLength(1);
    expect(h.getDispatchCount()).toBe(1);
  });

  it("emits the selected answer before upstream completion and measures synthetic timing", async () => {
    let releaseCompletion!: () => void;
    const completionGate = new Promise<void>((resolve) => {
      releaseCompletion = resolve;
    });
    const encoder = new TextEncoder();
    const prefix = `{"selected":${JSON.stringify(s1Wire)}`;
    const suffix = `,"rest":[${JSON.stringify(s0Wire)}]}`;

    const h = makeHarness({
      creditDelayMs: 60,
      routeDelayMs: 60,
      sseResponse: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            async start(controller) {
              for (const ev of makeChunkedSseEvents(prefix, {
                chunkSize: 13,
                includeUsage: false,
                includeDone: false,
              }).slice(0, -1)) {
                controller.enqueue(encoder.encode(ev));
              }
              await completionGate;
              for (const ev of makeChunkedSseEvents(suffix, {
                chunkSize: 19,
                usage: {
                  cost: 0.001,
                  prompt_tokens: 650,
                  completion_tokens: 400,
                },
              })) {
                controller.enqueue(encoder.encode(ev));
              }
              controller.close();
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    });

    const tStart = performance.now();
    const res = await serve(
      makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }),
      baseEnv,
      h.transport,
      h.run,
    );
    const preflightMs = performance.now() - tStart;
    expect(res.status).toBe(200);

    // Parallelized credit (60ms) + zdr (60ms) must overlap instead of summing to >=120ms.
    const capStart = h.calls.find((c) => c.event === "cap-start")!.at;
    const zdrStart = h.calls.find((c) => c.event === "zdr-start")!.at;
    const reserveAt = h.calls.find((c) => c.event === "reserve")!.at;
    expect(Math.abs(capStart - zdrStart)).toBeLessThan(20);
    expect(reserveAt).toBeGreaterThanOrEqual(
      Math.max(
        h.calls.find((c) => c.event === "cap-end")!.at,
        h.calls.find((c) => c.event === "zdr-end")!.at,
      ),
    );

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    const firstSentenceMs = performance.now() - tStart;
    expect(firstChunk.done).toBe(false);
    const firstEvent = streamEvent.parse(
      JSON.parse(decoder.decode(firstChunk.value).trim()),
    );
    expect(firstEvent).toMatchObject({
      type: "sentence",
      start: s1.start,
      end: s1.end,
    });

    // Release terminal completion only after proving the selected answer arrived.
    releaseCompletion();
    const restChunks: string[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      restChunks.push(decoder.decode(value, { stream: true }));
    }
    const totalMs = performance.now() - tStart;
    const remainingEvents = restChunks
      .join("")
      .trimEnd()
      .split("\n")
      .map((line) => streamEvent.parse(JSON.parse(line)));
    expect(remainingEvents.map((e) => e.type)).toEqual([
      "sentence",
      "complete",
    ]);
    expect(remainingEvents[0]).toMatchObject({
      type: "sentence",
      start: s0.start,
      end: s0.end,
    });

    console.info(
      "AI-36 synthetic timing",
      JSON.stringify({
        preflightMs: Math.round(preflightMs),
        firstSentenceMs: Math.round(firstSentenceMs),
        totalMs: Math.round(totalMs),
      }),
    );
  });

  it("prevents cross-sentence separable-verb candidates, cross-sentence parts, invented IDs, and gloss overrides", async () => {
    const crossParagraph = "Sie wollte steigen. Er trat ein.";
    const [cs0, cs1] = sentences(crossParagraph);
    const cands = await sentenceParagraphCandidates(
      dictionaryStore(process.env),
      { paragraph: crossParagraph, selection: null },
      [cs0, cs1],
    );
    // "einsteigen" must NOT be attached across cs0 ("steigen") and cs1 ("ein")
    const cs0Lemmas = cands[0].candidates.flatMap((c) =>
      c.entries.map((e) => e.lemma),
    );
    const cs1Lemmas = cands[1].candidates.flatMap((c) =>
      c.entries.map((e) => e.lemma),
    );
    expect(cs0Lemmas).not.toContain("einsteigen");
    expect(cs1Lemmas).not.toContain("einsteigen");

    // In sentence streaming: cross-sentence term part, cross-sentence partner, and invented IDs are dropped.
    const crossTerm = {
      entryId: "de_18ed88267bb93697", // Flasche (belongs to s0, NOT s1!)
      senseId: "ds_c4385a823efd5cd3",
      german: "ein Behälter",
      parts: [1],
    };
    const inventedTerm = {
      entryId: "de_deadbeefdeadbeef",
      senseId: "ds_deadbeefdeadbeef",
      german: "erfunden",
      parts: [9],
    };
    const badWordS1 = {
      ...s1WordWire,
      focus: {
        ...s1WordWire.focus,
        partner: "Boden", // lives in s0, NOT s1!
      },
      terms: [crossTerm, inventedTerm, ...s1WordWire.terms],
    };
    const h = makeHarness({
      sseResponse: () =>
        new Response(
          makeFragmentedStream(
            makeChunkedSseEvents(
              JSON.stringify({ selected: badWordS1, rest: [s0Wire] }),
            ),
          ),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    });

    const res = await serve(
      makeNdjsonRequest({ paragraph, selection: wordStieg, sentence: s1 }),
      baseEnv,
      h.transport,
      h.run,
    );
    const events = await readNdjson(res);
    expect(events[0]).toMatchObject({
      type: "sentence",
      start: s1.start,
      end: s1.end,
    });
    if (events[0].type === "sentence") {
      // Focus stays strictly on global ID 6 ("stieg"); cross-sentence partner & invented/cross terms dropped.
      expect(events[0].answer.terms[0].parts).toEqual([{ id: 6, form: "stieg" }]);
      expect(
        events[0].answer.terms.some((t) => t.lemma.includes("Flasche")),
      ).toBe(false);
      // Every part ID stays strictly inside s1's global word IDs.
      const s1Ids = new Set(sentenceWordIds({ paragraph }, s1, tokens({ paragraph })));
      for (const term of events[0].answer.terms) {
        for (const part of term.parts) {
          expect(s1Ids.has(part.id)).toBe(true);
        }
      }
      // Gloss always comes from dictionary, not invented.
      expect(events[0].answer.terms[0].english).toBe("to get in or on");
    }
    expect(() =>
      validateSentence(
        { paragraph, selection: null },
        s1,
        {
          translation: "He boarded the train.",
          hint: "Pair ‘stieg’ with ‘ein’.",
          strongerHint: "The prefix moves to the end.",
          terms: [
            {
              lemma: "die Flasche",
              german: "ein Behälter",
              english: "bottle",
              parts: [{ id: 1, form: "Flasche" }],
            },
          ],
        },
      ),
    ).toThrow();
  });

  it("fails safely without claiming success on missing usage, truncation, ordering, duplicate, wrong model/provider, cost overrun, and mid-stream errors", async () => {
    const valid = JSON.stringify({ selected: s1Wire, rest: [s0Wire] });
    const oversizedTransport = Array(7000)
      .fill(": " + "x".repeat(300) + "\n\n")
      .join("");
    expect(new TextEncoder().encode(oversizedTransport).byteLength).toBeGreaterThan(
      2 * 1024 * 1024,
    );
    const badCases: Array<{
      name: string;
      events: string[];
      byteStep?: number;
      expectBusy?: boolean;
      expectedStage?: string;
    }> = [
      {
        name: "missing usage",
        events: makeChunkedSseEvents(valid, { includeUsage: false }),
      },
      {
        name: "AI-39 finish_reason length",
        events: makeChunkedSseEvents(valid, { finishReason: "length" }),
        expectedStage: "envelope-finish-length",
      },
      {
        name: "AI-39 finish_reason content_filter",
        events: makeChunkedSseEvents(valid, { finishReason: "content_filter" }),
        expectedStage: "envelope-finish-content-filter",
      },
      {
        name: "AI-39 unknown reason never written to logs",
        events: makeChunkedSseEvents(valid, { finishReason: "private diagnostic value" }),
        expectedStage: "envelope-finish-other",
      },
      {
        name: "AI-39 missing stop",
        events: makeChunkedSseEvents(valid).filter((frame) => !frame.includes('"finish_reason":"stop"')),
        expectedStage: "envelope-finish-missing-stop",
      },
      {
        name: "AI-39 content after DONE",
        events: [...makeChunkedSseEvents(valid), sseFrame({ choices: [] })],
        expectedStage: "envelope-after-done",
      },
      {
        name: "AI-39 unexpected choice index",
        events: [sseFrame({choices: [{index: 1, delta: {content: "private"}}]})],
        expectedStage: "envelope-choice-index",
      },
      {
        name: "AI-39 unexpected role",
        events: [sseFrame({choices: [{index: 0, delta: {role: "private", content: "private"}}]})],
        expectedStage: "envelope-choice-role",
      },
      {
        name: "missing [DONE]",
        events: makeChunkedSseEvents(valid, { includeDone: false }),
      },
      {
        name: "truncated JSON",
        events: makeChunkedSseEvents(valid.slice(0, -12)),
      },
      {
        name: "rest before selected",
        events: makeChunkedSseEvents(
          JSON.stringify({ rest: [s0Wire, s2Wire], selected: s1Wire }),
        ),
      },
      {
        name: "wrong rest sentence order",
        events: makeChunkedSseEvents(
          JSON.stringify({ selected: s1Wire, rest: [s2Wire] }),
        ),
      },
      {
        name: "duplicate sentence",
        events: makeChunkedSseEvents(
          JSON.stringify({ selected: s1Wire, rest: [s0Wire, s0Wire] }),
        ),
      },
      {
        name: "missing sentence",
        events: makeChunkedSseEvents(
          JSON.stringify({ selected: s1Wire, rest: [] }),
        ),
      },
      {
        name: "rest answer improperly contains selected-word focus",
        events: makeChunkedSseEvents(
          JSON.stringify({
            selected: s1Wire,
            rest: [
              {
                ...s0Wire,
                focus: {
                  entryId: "de_18ed88267bb93697",
                  senseId: "ds_c4385a823efd5cd3",
                  german: "a glass container",
                  source: "Flasche",
                  partner: "",
                },
              },
            ],
          }),
        ),
      },
      {
        name: "wrong model",
        events: makeChunkedSseEvents(valid, { model: "other/model" }),
      },
      {
        name: "wrong provider",
        events: makeChunkedSseEvents(valid, { provider: "Other" }),
      },
      {
        name: "cost exceeds guest hold",
        events: makeChunkedSseEvents(valid, {
          usage: { cost: 0.05, prompt_tokens: 700, completion_tokens: 450 },
        }),
      },
      {
        name: "mid-stream error",
        events: makeChunkedSseEvents(
          `{"selected":${JSON.stringify(s1Wire)}`,
          { midError: { message: "upstream failure" } },
        ),
      },
      {
        name: "mid-stream 429 error",
        events: makeChunkedSseEvents(
          `{"selected":${JSON.stringify(s1Wire)}`,
          { midError: { code: 429, message: "rate limited" } },
        ),
        expectBusy: true,
      },
      {
        name: "malformed JSON",
        events: [sseFrame("not-json"), sseFrame("[DONE]")],
      },
      {
        name: "structured content exceeds its unchanged limit",
        events: makeChunkedSseEvents(valid + " ".repeat(14001), {
          chunkSize: 128,
        }),
      },
      {
        name: "SSE line exceeds its bound",
        events: [": " + "x".repeat(128 * 1024 + 1) + "\n\n"],
        byteStep: 0,
      },
      {
        name: "SSE event exceeds its bound",
        events: [Array(130).fill(": " + "x".repeat(1000) + "\n").join("") + "\n"],
        byteStep: 0,
      },
      {
        name: "total SSE transport exceeds its bound",
        events: [oversizedTransport],
        byteStep: 0,
      },
    ];

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const tc of badCases) {
        warn.mockClear();
        const h = makeHarness({
          sseResponse: () =>
            new Response(makeFragmentedStream(tc.events, tc.byteStep ?? 17), {
              status: 200,
              headers: { "Content-Type": "text/event-stream" },
            }),
        });
        const res = await serve(
          makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }),
          baseEnv,
          h.transport,
          h.run,
        );
        expect(res.status, tc.name).toBe(200);
        const events = await readNdjson(res);
        expect(events.at(-1)?.type, tc.name).toBe("error");
        expect(events.some((e) => e.type === "complete"), tc.name).toBe(false);
        const err = events.at(-1)!;
        if (err.type === "error") {
          expect(err.allowance?.remaining, tc.name).toBe(30);
          if (tc.expectBusy) expect(err.providerBusy, tc.name).toBe(true);
        }
        expect(h.getDispatchCount(), tc.name).toBe(1);
        expect(h.calls.filter((c) => c.event === "failed"), tc.name).toHaveLength(1);
        expect(h.calls.filter((c) => c.event === "success"), tc.name).toHaveLength(0);
        if (tc.expectedStage) expect(warn.mock.calls, tc.name).toEqual([["Lesy guest failure", tc.expectedStage]]);
      }
      expect(
        warn.mock.calls.every(
          ([message, stage]) =>
            message === "Lesy guest failure" &&
            typeof stage === "string" &&
            stage.length < 64,
        ),
      ).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  it("retains preflight HTTP JSON error behavior for upstream 429, 502, wrong content-type, and quota/concurrency limits", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const h429 = makeHarness({
        sseResponse: () => new Response("private", { status: 429 }),
      });
      const r429 = await serve(
        makeNdjsonRequest(),
        baseEnv,
        h429.transport,
        h429.run,
      );
      expect(r429.status).toBe(503);
      expect(await r429.json()).toMatchObject({
        providerBusy: true,
        allowance: { remaining: 30 },
      });
      expect(h429.calls.filter((c) => c.event === "failed")).toHaveLength(1);

      const hBadType = makeHarness({
        sseResponse: () =>
          Response.json({ not: "sse" }, { status: 200 }),
      });
      const rBadType = await serve(
        makeNdjsonRequest(),
        baseEnv,
        hBadType.transport,
        hBadType.run,
      );
      expect(rBadType.status).toBe(502);
      expect(await rBadType.json()).toMatchObject({
        allowance: { remaining: 30 },
      });
      expect(hBadType.calls.filter((c) => c.event === "failed")).toHaveLength(1);

      for (const code of ["personal", "shared", "busy", "duplicate"]) {
        const hLimit = makeHarness({ statusCode: code });
        const rLimit = await serve(
          makeNdjsonRequest(),
          baseEnv,
          hLimit.transport,
          hLimit.run,
        );
        expect(rLimit.status).toBe(429);
        expect((await rLimit.json()).allowance.code).toBe(code);
        expect(hLimit.getDispatchCount()).toBe(0);
      }
    } finally {
      warn.mockRestore();
    }
  });

  it("keeps DB lifecycle alive through stream and settles failed exactly once on client disconnect", async () => {
    // 1. trackStreamResponse contract: finished resolves only after stream completes
    let finishStream!: () => void;
    let dbClosed = false;
    const finished = new Promise<void>((resolve) => {
      finishStream = resolve;
    });
    const tracked = trackStreamResponse(
      new Response("ok"),
      finished.finally(() => {
        dbClosed = true;
      }),
    );
    expect(tracked.status).toBe(200);
    expect(dbClosed).toBe(false);
    finishStream();
    await new Promise((r) => setTimeout(r, 5));
    expect(dbClosed).toBe(true);

    // 2. Client disconnect mid-stream aborts upstream and settles failed ONCE
    let upstreamAborted = false;
    const encoder = new TextEncoder();
    const h = makeHarness({
      sseResponse: (signal) => {
        signal?.addEventListener("abort", () => {
          upstreamAborted = true;
        });
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const first = `{"selected":${JSON.stringify(s1Wire)},"rest":[`;
              controller.enqueue(
                encoder.encode(
                  makeChunkedSseEvents(first, {
                    chunkSize: first.length,
                    includeUsage: false,
                    includeDone: false,
                  })[0],
                ),
              );
              // Leave stream open waiting for rest...
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        );
      },
    });

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const res = await serve(
        makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }),
        baseEnv,
        h.transport,
        h.run,
      );
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      const first = await reader.read();
      expect(first.done).toBe(false);
      await reader.cancel("client closed");
      await new Promise((r) => setTimeout(r, 20));
      expect(upstreamAborted).toBe(true);
      expect(h.calls.filter((c) => c.event === "failed")).toHaveLength(1);
      expect(h.calls.filter((c) => c.event === "success")).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });

  it("streams incrementally through the local HTTP server (server/index.ts)", async () => {
    let releaseRest!: () => void;
    const restGate = new Promise<void>((resolve) => {
      releaseRest = resolve;
    });
    const encoder = new TextEncoder();
    const prefix = `{"selected":${JSON.stringify(s1Wire)}`;
    const suffix = `,"rest":[${JSON.stringify(s0Wire)}]}`;

    const h = makeHarness({
      sseResponse: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            async start(controller) {
              for (const ev of makeChunkedSseEvents(prefix, {
                chunkSize: 20,
                includeUsage: false,
                includeDone: false,
              }).slice(0, -1)) {
                controller.enqueue(encoder.encode(ev));
              }
              await restGate;
              for (const ev of makeChunkedSseEvents(suffix, {
                chunkSize: 24,
              })) {
                controller.enqueue(encoder.encode(ev));
              }
              controller.close();
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    });

    const server = createLocalServer({
      host: "127.0.0.1:0",
      origin,
      env: baseEnv,
      transport: h.transport,
      run: h.run,
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const serverHost = `127.0.0.1:${port}`;
    // Update host check by recreating with exact bound port
    await new Promise<void>((resolve) => server.close(() => resolve()));

    const boundServer = createLocalServer({
      host: serverHost,
      origin,
      env: baseEnv,
      transport: h.transport,
      run: h.run,
    });
    await new Promise<void>((resolve) =>
      boundServer.listen(port, "127.0.0.1", resolve),
    );

    try {
      const received: StreamEvent[] = [];
      await new Promise<void>((resolve, reject) => {
        const req = http.request(
          {
            hostname: "127.0.0.1",
            port,
            path: "/api/help",
            method: "POST",
            headers: {
              Host: serverHost,
              Origin: origin,
              Accept: "application/x-ndjson",
              "Content-Type": "application/json",
              "x-lesy-consent": consent,
              "idempotency-key": crypto.randomUUID(),
              "x-vercel-forwarded-for": "192.0.2.11",
              "x-lesy-browser": actor,
              Cookie: "__Host-lesy=" + "b".repeat(43),
            },
          },
          (res) => {
            expect(res.statusCode).toBe(200);
            expect(res.headers["content-type"]).toBe(
              "application/x-ndjson; charset=utf-8",
            );
            let buf = "";
            res.on("data", (chunk: Buffer) => {
              buf += chunk.toString("utf8");
              const lines = buf.split("\n");
              buf = lines.pop() ?? "";
              for (const line of lines) {
                if (!line) continue;
                received.push(streamEvent.parse(JSON.parse(line)));
                if (received.length === 1) releaseRest();
              }
            });
            res.on("end", resolve);
            res.on("error", reject);
          },
        );
        req.on("error", reject);
        req.end(JSON.stringify({ paragraph, selection: null, sentence: s1 }));
      });
      expect(received.map((e) => e.type)).toEqual([
        "sentence",
        "sentence",
        "complete",
      ]);
      expect(h.calls.filter((c) => c.event === "success")).toHaveLength(1);
    } finally {
      releaseRest();
      await new Promise<void>((resolve) => boundServer.close(() => resolve()));
    }
  });

  it("never emits provisional help when model or provider identity is missing or wrong, and flushes immediately once verified", async () => {
    const encoder = new TextEncoder();
    const valid = JSON.stringify({ selected: s1Wire, rest: [s0Wire] });

    // 1. Missing model or missing provider emits ZERO sentence events before failing.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const tc of [
        {
          name: "missing model",
          chunk: { provider: "Parasail" },
        },
        {
          name: "missing provider",
          chunk: { model: route.model_id },
        },
        {
          name: "wrong model after valid content",
          chunk: { model: "other/model", provider: "Parasail" },
        },
        {
          name: "wrong provider after valid content",
          chunk: { model: route.model_id, provider: "OtherProvider" },
        },
      ]) {
        const h = makeHarness({
          sseResponse: () =>
            new Response(
              makeFragmentedStream([
                sseFrame({
                  choices: [
                    {
                      index: 0,
                      delta: { role: "assistant", content: valid },
                      finish_reason: null,
                    },
                  ],
                }),
                sseFrame({
                  ...tc.chunk,
                  choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
                }),
                sseFrame({
                  ...tc.chunk,
                  choices: [],
                  usage: {
                    cost: 0.001,
                    prompt_tokens: 700,
                    completion_tokens: 450,
                  },
                }),
                sseFrame("[DONE]"),
              ]),
              {
                status: 200,
                headers: { "Content-Type": "text/event-stream" },
              },
            ),
        });
        const res = await serve(
          makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }),
          baseEnv,
          h.transport,
          h.run,
        );
        expect(res.status, tc.name).toBe(200);
        const events = await readNdjson(res);
        expect(
          events.filter((e) => e.type === "sentence"),
          tc.name,
        ).toHaveLength(0);
        expect(events.map((e) => e.type), tc.name).toEqual(["error"]);
        expect(h.calls.filter((c) => c.event === "failed"), tc.name).toHaveLength(1);
        expect(h.calls.filter((c) => c.event === "success"), tc.name).toHaveLength(0);
      }
    } finally {
      warn.mockRestore();
    }

    // 2. Identity arriving AFTER first sentence holds emission until both model & provider verify, then emits before EOF.
    let releaseRest!: () => void;
    let releaseIdentity!: () => void;
    const identityGate = new Promise<void>((r) => {
      releaseIdentity = r;
    });
    const restGate = new Promise<void>((r) => {
      releaseRest = r;
    });
    const prefix = `{"selected":${JSON.stringify(s1Wire)}`;
    const suffix = `,"rest":[${JSON.stringify(s0Wire)}]}`;
    let eofSent = false;

    const hDelayed = makeHarness({
      sseResponse: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            async start(controller) {
              // First chunk carries complete selected sentence but NO model/provider yet.
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    choices: [
                      {
                        index: 0,
                        delta: { role: "assistant", content: prefix },
                        finish_reason: null,
                      },
                    ],
                  }),
                ),
              );
              await identityGate;
              // Identity verified mid-stream (before rest and before EOF!).
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    model: route.model_id,
                    provider: "Parasail",
                    choices: [{ index: 0, delta: {}, finish_reason: null }],
                  }),
                ),
              );
              await restGate;
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    model: route.model_id,
                    provider: "Parasail",
                    choices: [
                      {
                        index: 0,
                        delta: { content: suffix },
                        finish_reason: "stop",
                      },
                    ],
                  }),
                ),
              );
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    model: route.model_id,
                    provider: "Parasail",
                    choices: [],
                    usage: {
                      cost: 0.001,
                      prompt_tokens: 700,
                      completion_tokens: 450,
                    },
                  }),
                ),
              );
              controller.enqueue(encoder.encode(sseFrame("[DONE]")));
              eofSent = true;
              controller.close();
            },
          }),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
    });

    const res = await serve(
      makeNdjsonRequest({ paragraph, selection: null, sentence: s1 }),
      baseEnv,
      hDelayed.transport,
      hDelayed.run,
    );
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let gotFirst = false;
    const readPromise = reader.read().then((chunk) => {
      gotFirst = true;
      return chunk;
    });
    // Wait briefly: sentence MUST remain buffered while identity is unverified.
    await new Promise((r) => setTimeout(r, 25));
    expect(gotFirst).toBe(false);

    // Release identity ONLY — EOF still blocked behind restGate!
    releaseIdentity();
    const firstChunk = await readPromise;
    expect(eofSent).toBe(false);
    expect(firstChunk.done).toBe(false);
    expect(
      streamEvent.parse(JSON.parse(decoder.decode(firstChunk.value).trim())),
    ).toMatchObject({ type: "sentence", start: s1.start, end: s1.end });

    releaseRest();
    const tail: string[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      tail.push(decoder.decode(value, { stream: true }));
    }
    const restEvents = tail
      .join("")
      .trimEnd()
      .split("\n")
      .map((line) => streamEvent.parse(JSON.parse(line)));
    expect(restEvents.map((e) => e.type)).toEqual(["sentence", "complete"]);
    expect(eofSent).toBe(true);
  });

  it("batches sentence two of a 12-sentence paragraph and settles once", async () => {
    const twelveSentences = [
      "Der Morgen war kühl und klar.",
      "Lina öffnete das alte Fenster.",
      "Ein leiser Wind zog durch den Raum.",
      "Sie kochte starken Kaffee in der Küche.",
      "Dann nahm sie ihren Mantel vom Haken.",
      "Die Straße war noch fast leer.",
      "Ein Hund rannte über den kleinen Platz.",
      "Am Bahnhof warteten nur wenige Leute.",
      "Der Zug kam pünktlich auf Gleis zwei.",
      "Lina fand einen Platz am Fenster.",
      "Die Stadt verschwand langsam hinter Bäumen.",
      "Endlich begann ihre lange Reise nach Süden.",
    ];
    const longParagraph = twelveSentences.join(" ");
    expect(longParagraph.length).toBeLessThanOrEqual(1200);
    const ranges = sentences(longParagraph);
    expect(ranges).toHaveLength(12);

    const chosen = ranges[1];
    const cands = await sentenceParagraphCandidates(
      dictionaryStore(process.env),
      { paragraph: longParagraph, selection: null },
      [chosen, ranges[0]],
    );
    expect(cands).toHaveLength(2);
    expect(cands[0].candidates.length).toBeGreaterThan(0);
    expect(cands[0].wordIds.length).toBeGreaterThan(0);
    expect(new TextEncoder().encode(JSON.stringify(cands[0].candidates)).byteLength).toBeLessThanOrEqual(32 * 1024);
    expect(
      cands[0].wordIds.every(
        (id) => {
          const word = tokens({ paragraph: longParagraph })[id];
          return (
            word.index >= chosen.start &&
            word.index + word.segment.length <= chosen.end
          );
        },
      ),
    ).toBe(true);
    expect(
      cands[1].wordIds.every((id) => {
        const word = tokens({ paragraph: longParagraph })[id];
        return (
          word.index >= ranges[0].start &&
          word.index + word.segment.length <= ranges[0].end
        );
      }),
    ).toBe(true);

    const selectedWire = {
      start: chosen.start,
      end: chosen.end,
      hint: "Notice ‘öffnete’ and the object it acts on.",
      strongerHint: "The verb ‘öffnete’ describes Lina opening the old window.",
      translation: "Lina opened the old window.",
      terms: [],
    };
    let releaseCompletion!: () => void;
    const completionGate = new Promise<void>((r) => {
      releaseCompletion = r;
    });
    let eofSent = false;
    const encoder = new TextEncoder();
    const hOk = makeHarness({
      sseResponse: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            async start(controller) {
              const prefix = `{"selected":${JSON.stringify(selectedWire)}`;
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    model: route.model_id,
                    provider: "Parasail",
                    choices: [
                      {
                        index: 0,
                        delta: { role: "assistant", content: prefix },
                        finish_reason: null,
                      },
                    ],
                  }),
                ),
              );
              await completionGate;
              const neighborWire = {
                start: ranges[0].start,
                end: ranges[0].end,
                hint: "Notice the time and place in the first sentence.",
                strongerHint: "The cool, clear morning describes the setting.",
                translation: "The morning was cool and clear.",
                terms: [],
              };
              const suffix = `,"rest":[${JSON.stringify(neighborWire)}]}`;
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    model: route.model_id,
                    provider: "Parasail",
                    choices: [
                      {
                        index: 0,
                        delta: { content: suffix },
                        finish_reason: "stop",
                      },
                    ],
                  }),
                ),
              );
              controller.enqueue(
                encoder.encode(
                  sseFrame({
                    model: route.model_id,
                    provider: "Parasail",
                    choices: [],
                    usage: {
                      cost: 0.002,
                      prompt_tokens: 1800,
                      completion_tokens: 1450,
                    },
                  }),
                ),
              );
              controller.enqueue(encoder.encode(sseFrame("[DONE]")));
              eofSent = true;
              controller.close();
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        ),
    });

    const okRes = await serve(
      makeNdjsonRequest({
        paragraph: longParagraph,
        selection: null,
        sentence: chosen,
      }),
      baseEnv,
      hOk.transport,
      hOk.run,
    );
    expect(okRes.status).toBe(200);
    const reader = okRes.body!.getReader();
    const decoder = new TextDecoder();
    const first = await reader.read();
    expect(eofSent).toBe(false);
    expect(
      streamEvent.parse(JSON.parse(decoder.decode(first.value).trim())),
    ).toMatchObject({ type: "sentence", start: chosen.start, end: chosen.end });
    const providerInput = JSON.parse(
      JSON.parse(hOk.getProviderBody()).messages[1].content,
    );
    expect(providerInput.paragraph).toBe(longParagraph);
    expect(providerInput.selectedSentence).toMatchObject({
      start: chosen.start,
      end: chosen.end,
      text: longParagraph.slice(chosen.start, chosen.end),
    });
    expect(providerInput.restSentence).toMatchObject({
      start: ranges[0].start,
      end: ranges[0].end,
      text: twelveSentences[0],
    });
    expect(JSON.stringify(providerInput.selectedSentence.candidates).length).toBeLessThan(JSON.stringify(cands[0].candidates).length);
    for (const [wireIndex, candidate] of cands.entries()) {
      const inputSentence =
        wireIndex === 0
          ? providerInput.selectedSentence
          : providerInput.restSentence;
      expect(inputSentence.candidates).toHaveLength(
        candidate.candidates.length,
      );
      for (const original of candidate.candidates) {
        const compact = inputSentence.candidates.find(
          (item: { w: number }) => item.w === original.wordId,
        );
        expect(compact).toMatchObject({
          w: original.wordId,
          f: original.surface,
          e: original.entries.map((entry) => ({
            i: entry.id,
            l: entry.lemma,
            p: entry.pos,
            ...(entry.gender ? { g: entry.gender } : {}),
            ...(entry.plural ? { pl: entry.plural } : {}),
            s: entry.senses.map((sense) => ({
              i: sense.id,
              g: sense.gloss,
            })),
          })),
        });
      }
    }

    releaseCompletion();
    const chunks: string[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(decoder.decode(value, { stream: true }));
    }
    const restEvents = chunks
      .join("")
      .trimEnd()
      .split("\n")
      .map((line) => streamEvent.parse(JSON.parse(line)));
    expect(restEvents).toHaveLength(2);
    expect(restEvents[0]).toMatchObject({
      type: "sentence",
      start: ranges[0].start,
      end: ranges[0].end,
    });
    expect(restEvents[1]).toMatchObject({
      type: "complete",
      allowance: { remaining: 29 },
    });
    expect(hOk.calls.filter((c) => c.event === "success")).toHaveLength(1);
    expect(hOk.calls.filter((c) => c.event === "failed")).toHaveLength(0);

    // Truncated selected answer fails safely without a successful settlement.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const truncated = `{"selected":${JSON.stringify(selectedWire).slice(0, -5)}`;
      const hTrunc = makeHarness({
        sseResponse: () =>
          new Response(
            makeFragmentedStream(
              makeChunkedSseEvents(truncated, {
                chunkSize: 60,
                finishReason: "length",
                usage: {
                  cost: 0.0022,
                  prompt_tokens: 1800,
                  completion_tokens: 1600,
                },
              }),
            ),
            { status: 200, headers: { "Content-Type": "text/event-stream" } },
          ),
      });
      const truncRes = await serve(
        makeNdjsonRequest({
          paragraph: longParagraph,
          selection: null,
          sentence: chosen,
        }),
        baseEnv,
        hTrunc.transport,
        hTrunc.run,
      );
      const truncEvents = await readNdjson(truncRes);
      expect(truncEvents.some((e) => e.type === "complete")).toBe(false);
      expect(truncEvents.at(-1)).toMatchObject({
        type: "error",
        allowance: { remaining: 30 },
      });
      expect(hTrunc.calls.filter((c) => c.event === "failed")).toHaveLength(1);
      expect(hTrunc.calls.filter((c) => c.event === "success")).toHaveLength(0);
    } finally {
      warn.mockRestore();
    }
  });
});

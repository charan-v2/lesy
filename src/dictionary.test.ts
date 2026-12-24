import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import endpoint from "../api/dictionary.ts";
import {
  DictionaryStore,
  dictionaryResponseSchema,
  paragraphCandidates,
  serveDictionary,
} from "../server/dictionary.ts";
import {
  lookupDictionary,
  prefetchSentenceDictionary,
} from "./dictionary.ts";

const importer = path.resolve(process.cwd(), "server/dictionary/import_kaikki.py");

// Compact synthetic fixture in Kaikki/Wiktextract JSONL format exercising
// German case sensitivity, umlauts, noun gender/plural, etymology-specific
// plurals (Bank/Bänke vs Bank/Banken), Priority-1 forms[] vs Priority-2 form_of,
// non-German filtering, and separable verbs.
const fixtureLines = [
  {
    lang_code: "en",
    word: "Bank",
    pos: "noun",
    senses: [{ id: "en-bank-en-1", glosses: ["English record must be ignored"] }],
  },
  {
    lang_code: "de",
    word: "tragen",
    pos: "verb",
    senses: [
      { id: "en-tragen-de-verb-1", glosses: ["to carry, to bear"] },
      { id: "en-tragen-de-verb-2", glosses: ["to wear"] },
    ],
    forms: [
      { form: "trug", tags: ["first-person", "indicative", "preterite", "singular"] },
      { form: "tragen", tags: ["infinitive"] },
      { form: "strong", tags: ["table-tags"] },
    ],
  },
  {
    lang_code: "de",
    word: "trug",
    pos: "verb",
    senses: [
      {
        id: "en-trug-de-verb-1",
        glosses: ["first/third-person singular preterite of tragen"],
        tags: ["form-of", "preterite"],
        form_of: [{ word: "tragen" }],
      },
    ],
  },
  {
    lang_code: "de",
    word: "steigen",
    pos: "verb",
    senses: [{ id: "en-steigen-de-verb-1", glosses: ["to climb; to board"] }],
    forms: [{ form: "stieg", tags: ["preterite"] }],
  },
  {
    lang_code: "de",
    word: "einsteigen",
    pos: "verb",
    senses: [{ id: "en-einsteigen-de-verb-1", glosses: ["to get on"] }],
  },
  {
    lang_code: "de",
    word: "Trug",
    pos: "noun",
    senses: [
      {
        id: "en-Trug-de-noun-1",
        glosses: ["a deception, delusion, illusion"],
        tags: ["masculine", "no-plural"],
      },
    ],
    forms: [{ form: "Truges", tags: ["genitive"] }],
  },
  {
    lang_code: "de",
    word: "Flasche",
    pos: "noun",
    senses: [{ id: "en-Flasche-de-noun-1", glosses: ["bottle; flask"] }],
    head_templates: [{ args: { "1": "f" } }],
    forms: [{ form: "Flaschen", tags: ["definite", "nominative", "plural"] }],
  },
  {
    lang_code: "de",
    word: "Strömung",
    pos: "noun",
    senses: [
      { id: "en-Strömung-de-noun-1", glosses: ["current, stream, flow"], tags: ["feminine"] },
    ],
    forms: [{ form: "Strömungen", tags: ["plural"] }],
  },
  {
    lang_code: "de",
    word: "Leuchtturm",
    pos: "noun",
    senses: [{ id: "en-Leuchtturm-de-noun-1", glosses: ["lighthouse"], tags: ["masculine"] }],
    forms: [{ form: "Leuchttürme", tags: ["definite", "nominative", "plural"] }],
  },
  {
    lang_code: "de",
    word: "Zug",
    pos: "name",
    senses: [{ id: "en-Zug-place-1", glosses: ["a town in Switzerland"] }],
  },
  {
    lang_code: "de",
    word: "Zug",
    pos: "noun",
    senses: [{ id: "en-Zug-train-1", glosses: ["a train"] }],
    head_templates: [{ args: { "1": "m" } }],
    forms: [{ form: "Züge", tags: ["plural"] }],
  },
  {
    lang_code: "de",
    word: "grün",
    pos: "adj",
    senses: [{ id: "en-gruen-adj-1", glosses: ["green"] }],
    forms: [{ form: "grüne", tags: ["inflected"] }],
  },
  {
    lang_code: "de",
    word: "grünen",
    pos: "verb",
    senses: [{ id: "en-gruenen-verb-1", glosses: ["to make green"] }],
    forms: [{ form: "grüne", tags: ["subjunctive"] }],
  },
  {
    lang_code: "de",
    word: "seiner",
    pos: "det",
    senses: [{ id: "en-seiner-det-1", glosses: ["his, its, their"] }],
  },
  {
    lang_code: "de",
    word: "Bank",
    pos: "noun",
    etymology_number: "1",
    senses: [{ id: "en-Bank-de-noun-1", glosses: ["bench"], tags: ["feminine"] }],
    forms: [{ form: "Bänke", tags: ["definite", "nominative", "plural"] }],
  },
  {
    lang_code: "de",
    word: "Bank",
    pos: "noun",
    etymology_number: "2",
    senses: [
      { id: "en-Bank-de-noun-2", glosses: ["bank (financial institution)"], tags: ["feminine"] },
    ],
    forms: [{ form: "Banken", tags: ["definite", "nominative", "plural"] }],
  },
  // Ambiguous form_of records must NOT override exact forms[] links above.
  {
    lang_code: "de",
    word: "Bänke",
    pos: "noun",
    senses: [{ id: "en-Baenke-1", glosses: ["plural of Bank"], form_of: [{ word: "Bank" }] }],
  },
  {
    lang_code: "de",
    word: "Banken",
    pos: "noun",
    senses: [{ id: "en-Banken-1", glosses: ["plural of Bank"], form_of: [{ word: "Bank" }] }],
  },
  // Fallback form_of link NOT present in lemma's forms[] table.
  {
    lang_code: "de",
    word: "vorbeigefahren",
    pos: "verb",
    senses: [
      {
        id: "en-vorbeigefahren-1",
        glosses: ["past participle of vorbeifahren"],
        form_of: [{ word: "vorbeifahren" }],
      },
    ],
  },
  {
    lang_code: "de",
    word: "vorbeifahren",
    pos: "verb",
    senses: [{ id: "en-vorbeifahren-1", glosses: ["to drive by, to pass"] }],
    forms: [{ form: "fuhr vorbei", tags: ["preterite"] }],
  },
];

function runImporter(inputPath: string, outDir: string, extraArgs: string[] = []) {
  return execFileSync("python3", [importer, "--input", inputPath, "--out", outDir, ...extraArgs], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

let tempRoot = "";
let fixtureFile = "";
let dictDir = "";
let dictDirRepeat = "";
let tamperedDir = "";
let missingDir = "";

beforeAll(() => {
  tempRoot = mkdtempSync(path.join(tmpdir(), "lesy-dict-test-"));
  fixtureFile = path.join(tempRoot, "fixture.jsonl");
  dictDir = path.join(tempRoot, "dict-a");
  dictDirRepeat = path.join(tempRoot, "dict-b");
  tamperedDir = path.join(tempRoot, "dict-tampered");
  missingDir = path.join(tempRoot, "does-not-exist");

  writeFileSync(
    fixtureFile,
    fixtureLines.map((row) => JSON.stringify(row)).join("\n") + "\n",
    "utf8",
  );
  runImporter(fixtureFile, dictDir, ["--allow-unpinned", "--shards", "4"]);
  runImporter(fixtureFile, dictDirRepeat, ["--allow-unpinned", "--shards", "4"]);
  runImporter(fixtureFile, tamperedDir, ["--allow-unpinned", "--shards", "4"]);

  const manifest = JSON.parse(readFileSync(path.join(tamperedDir, "manifest.json"), "utf8"));
  const firstFormShard = path.join(tamperedDir, manifest.formShards[0].file);
  const bytes = readFileSync(firstFormShard);
  bytes[bytes.length - 1] ^= 0xff;
  writeFileSync(firstFormShard, bytes);
});

afterAll(() => {
  if (tempRoot) rmSync(tempRoot, { recursive: true, force: true });
});

async function getDict(query: string, dir = dictDir) {
  const req = new Request("https://example.test/api/dictionary", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ word: query }),
  });
  return serveDictionary(req, { LESY_DICTIONARY_DIR: dir });
}

describe("DICT-1 · Online dictionary lookup contract", () => {
  it("returns direct entries with validated IDs, gender, plural, senses, and CC BY-SA attribution", async () => {
    for (const [word, expectedGender, expectedPlural] of [
      ["Flasche", ["f"], ["Flaschen"]],
      ["Strömung", ["f"], ["Strömungen"]],
      ["Leuchtturm", ["m"], ["Leuchttürme"]],
    ] as const) {
      const res = await getDict(word);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-options") ?? res.headers.get("x-content-type-options")).toBe("nosniff");
      const body = dictionaryResponseSchema.parse(await res.json());
      expect(body.found).toBe(true);
      expect(body.query).toBe(word);
      expect(body.entries).toHaveLength(1);
      expect(body.entries[0].lemma).toBe(word);
      expect(body.entries[0].pos).toBe("noun");
      expect(body.entries[0].match).toBe("direct");
      expect(body.entries[0].gender).toEqual(expectedGender);
      expect(body.entries[0].plural).toEqual(expectedPlural);
      expect(body.entries[0].id).toMatch(/^de_[0-9a-f]{16}$/);
      expect(body.entries[0].senses[0].id).toMatch(/^ds_[0-9a-f]{16}$/);
      expect(body.attribution.license).toBe("CC BY-SA 4.0");
      expect(body.attribution.datasetVersion).toBe("enwiktionary-2026-10-01-kaikki-2026-10-30");
    }
  });

  it("normalizes NFD umlauts to NFC and resolves inflected and fallback forms", async () => {
    const nfd = "Stro\u0308mung";
    const resNfd = await getDict(nfd);
    const bodyNfd = dictionaryResponseSchema.parse(await resNfd.json());
    expect(bodyNfd.found).toBe(true);
    expect(bodyNfd.query).toBe("Strömung");

    const resTrug = await getDict("trug");
    const bodyTrug = dictionaryResponseSchema.parse(await resTrug.json());
    expect(bodyTrug.found).toBe(true);
    expect(bodyTrug.entries).toHaveLength(1);
    expect(bodyTrug.entries[0]).toMatchObject({
      lemma: "tragen",
      pos: "verb",
      match: "form",
    });

    // Priority-2 fallback form_of link works when absent from forms[].
    const resPart = await getDict("vorbeigefahren");
    const bodyPart = dictionaryResponseSchema.parse(await resPart.json());
    expect(bodyPart.found).toBe(true);
    expect(bodyPart.entries[0]).toMatchObject({
      lemma: "vorbeifahren",
      pos: "verb",
      match: "form",
    });
  });

  it("keeps distinct etymologies separate and filters non-German records", async () => {
    const bankBody = dictionaryResponseSchema.parse(await (await getDict("Bank")).json());
    expect(bankBody.entries).toHaveLength(2);
    expect(bankBody.entries.every((e) => e.pos === "noun" && e.match === "direct")).toBe(true);
    expect(bankBody.entries.map((e) => e.plural)).toEqual([["Bänke"], ["Banken"]]);
    expect(bankBody.entries.every((e) => !e.senses.some((s) => /ignored/i.test(s.gloss)))).toBe(true);

    // Exact forms[] link keeps Bänke -> bench only, Banken -> financial bank only.
    const baenke = dictionaryResponseSchema.parse(await (await getDict("Bänke")).json());
    expect(baenke.entries).toHaveLength(1);
    expect(baenke.entries[0].plural).toEqual(["Bänke"]);
    expect(baenke.entries[0].senses[0].gloss).toBe("bench");

    const banken = dictionaryResponseSchema.parse(await (await getDict("Banken")).json());
    expect(banken.entries).toHaveLength(1);
    expect(banken.entries[0].plural).toEqual(["Banken"]);
    expect(banken.entries[0].senses[0].gloss).toMatch(/financial/);
  });

  it("preserves both grüne inflections and both direct Zug senses in the packaged index", async () => {
    const grune = dictionaryResponseSchema.parse(
      await (await getDict("grüne")).json(),
    );
    expect(
      grune.entries.map(({ lemma, pos, match }) => ({ lemma, pos, match })),
    ).toEqual(
      expect.arrayContaining([
        { lemma: "grün", pos: "adj", match: "form" },
        { lemma: "grünen", pos: "verb", match: "form" },
      ]),
    );

    const zug = dictionaryResponseSchema.parse(
      await (await getDict("Zug")).json(),
    );
    expect(
      zug.entries.map(({ lemma, pos, match }) => ({ lemma, pos, match })),
    ).toEqual(
      expect.arrayContaining([
        { lemma: "Zug", pos: "name", match: "direct" },
        { lemma: "Zug", pos: "noun", match: "direct" },
      ]),
    );
  });

  it("serves requests through the api/dictionary.ts handler entry point", async () => {
    const prev = process.env.LESY_DICTIONARY_DIR;
    process.env.LESY_DICTIONARY_DIR = dictDir;
    try {
      const res = await endpoint.fetch(
        new Request("https://example.test/api/dictionary", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ word: "Leuchtturm" }),
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const data = dictionaryResponseSchema.parse(await res.json());
      expect(data.found).toBe(true);
      expect(data.entries[0].senses[0].gloss).toBe("lighthouse");
    } finally {
      if (prev === undefined) delete process.env.LESY_DICTIONARY_DIR;
      else process.env.LESY_DICTIONARY_DIR = prev;
    }
  });
});

describe("DICT-2 · Strict case sensitivity and explicit misses", () => {
  it("distinguishes Trug from trug and returns explicit misses for wrong casing or unknown words", async () => {
    const upper = dictionaryResponseSchema.parse(await (await getDict("Trug")).json());
    expect(upper.found).toBe(true);
    expect(upper.entries).toHaveLength(1);
    expect(upper.entries[0]).toMatchObject({
      lemma: "Trug",
      pos: "noun",
      gender: ["m"],
      match: "direct",
    });

    for (const miss of ["bank", "flasche", "xyzunbekannt", "constructor", "__proto__", "toString"]) {
      const res = await getDict(miss);
      expect(res.status).toBe(200);
      const body = dictionaryResponseSchema.parse(await res.json());
      expect(body.found).toBe(false);
      expect(body.entries).toEqual([]);
      expect(body.attribution.license).toBe("CC BY-SA 4.0");
    }
  });
});

describe("DICT-3 · Request bounds, methods, and zero logging", () => {
  it("rejects invalid queries and non-GET methods without logging query text", async () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "info").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];
    try {
      const badRequests = [
        new Request("https://example.test/api/dictionary", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ word: "" }),
        }),
        ...[
          { word: "der Hund" },
          { word: "a".repeat(65) },
          { word: "12345" },
          { word: "Bank", paragraph: "private passage" },
          { word: "Bank", accountId: "private-id" },
          { word: "Bank\n" },
          { word: "<script>" },
        ].map(
          (body) =>
            new Request("https://example.test/api/dictionary", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }),
        ),
        new Request("https://example.test/api/dictionary?word=Bank", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ word: "Bank" }),
        }),
        new Request("https://example.test/api/dictionary", {
          method: "POST",
          headers: { "content-type": "text/plain" },
          body: JSON.stringify({ word: "Bank" }),
        }),
        new Request("https://example.test/api/dictionary", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "x".repeat(2048),
        }),
      ];
      for (const bad of badRequests) {
        const res = await serveDictionary(bad, { LESY_DICTIONARY_DIR: dictDir });
        expect(res.status).toBe(400);
        expect(res.headers.get("cache-control")).toBe("private, no-store");
        expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      }

      const postRes = await serveDictionary(
        new Request("https://example.test/api/dictionary", { method: "GET" }),
        { LESY_DICTIONARY_DIR: dictDir },
      );
      expect(postRes.status).toBe(405);
      expect(postRes.headers.get("allow")).toBe("POST");

      await getDict("Strömung");
      await getDict("unbekannteswort");
      await getDict("Bank", tamperedDir);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });
});

describe("DICT-8 · Paragraph vocabulary candidates", () => {
  it("omits declined possessive fillers unless the selected word is explicit", async () => {
    const text = "Er dankte seiner Schwester für die Hilfe.";
    const start = text.indexOf("seiner");
    const unselected = await paragraphCandidates(new DictionaryStore(dictDir), {
      paragraph: text,
      selection: null,
    });
    expect(unselected.some(({ surface }) => surface === "seiner")).toBe(false);

    const selected = await paragraphCandidates(new DictionaryStore(dictDir), {
      paragraph: text,
      selection: { start, end: start + "seiner".length },
    });
    expect(selected.some(({ surface }) => surface === "seiner")).toBe(true);
  });

  it("adds only verified combined separable-verb senses to both exact word positions", async () => {
    const candidates = await paragraphCandidates(
      new DictionaryStore(dictDir),
      { paragraph: "Er stieg in den Zug ein.", selection: null },
    );
    for (const wordId of [1, 5]) {
      const entry = candidates
        .find((candidate) => candidate.wordId === wordId)
        ?.entries.find((item) => item.lemma === "einsteigen");
      expect(entry?.pos).toBe("verb");
      expect(entry?.senses[0].gloss).toBe("to get on");
      expect(entry?.senses[0].id).toMatch(/^ds_[0-9a-f]{16}$/);
    }
  });

  it("keeps a verified separable candidate among other direct entries at its particle", async () => {
    const attribution = {
      datasetVersion: "fixture",
      sourceUrl: "https://example.test/",
      sourceDumpDate: "2026-10-01",
      sourceExtractedDate: "2026-10-30",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      text: "Fixture attribution",
    };
    const distractors = Array.from({ length: 4 }, (_, index) => ({
      id: `de_${String(index + 10).padStart(16, "0")}`,
      lemma: "Eintrag" + index,
      pos: "noun" as const,
      match: "direct" as const,
      senses: [
        {
          id: `ds_${String(index + 10).padStart(16, "0")}`,
          gloss: "unrelated entry",
        },
      ],
    }));
    const store = new (class extends DictionaryStore {
      override async lookup(query: string) {
        const entries =
          query === "stieg"
            ? [
                {
                  id: "de_0000000000000001",
                  lemma: "steigen",
                  pos: "verb" as const,
                  match: "form" as const,
                  senses: [
                    { id: "ds_0000000000000001", gloss: "to climb" },
                  ],
                },
              ]
            : query === "ein"
              ? distractors
              : query === "einsteigen"
                ? [
                    {
                      id: "de_0000000000000002",
                      lemma: "einsteigen",
                      pos: "verb" as const,
                      match: "direct" as const,
                      senses: [
                        { id: "ds_0000000000000002", gloss: "to board" },
                      ],
                    },
                  ]
                : [];
        return {
          query,
          found: entries.length > 0,
          entries,
          attribution,
        };
      }
    })(dictDir);
    const candidates = await paragraphCandidates(store, {
      paragraph: "Er stieg in den Zug ein.",
      selection: null,
    });

    expect(
      candidates
        .find((candidate) => candidate.wordId === 5)
        ?.entries.map(({ id }) => id),
    ).toContain("de_0000000000000002");
  });

  it("bounds serialized candidates while retaining the selected occurrence", async () => {
    let nextId = 0;
    const largeStore = new (class extends DictionaryStore {
      override async lookup(query: string) {
        const entries = Array.from({ length: 4 }, () => {
          const entry = nextId++;
          return {
            id: `de_${entry.toString(16).padStart(16, "0")}`,
            lemma: query,
            pos: "noun" as const,
            match: "direct" as const,
            senses: Array.from({ length: 4 }, (_, index) => {
              const sense = nextId++;
              return {
                id: `ds_${sense.toString(16).padStart(16, "0")}`,
                gloss: String.fromCharCode(97 + index).repeat(220),
              };
            }),
          };
        });
        return {
          query,
          found: true,
          entries,
          attribution: {
            datasetVersion: "fixture",
            sourceUrl: "https://example.test/",
            sourceDumpDate: "2026-10-01",
            sourceExtractedDate: "2026-10-30",
            license: "CC BY-SA 4.0",
            licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
            text: "Fixture attribution",
          },
        };
      }
    })(dictDir);
    const forms = Array.from(
      { length: 30 },
      (_, index) =>
        "wort" +
        String.fromCharCode(97 + Math.floor(index / 26)) +
        String.fromCharCode(97 + (index % 26)),
    );
    const paragraph = forms.join(" ");
    const final = forms.at(-1)!;
    const start = paragraph.lastIndexOf(final);
    const candidates = await paragraphCandidates(largeStore, {
      paragraph,
      selection: { start, end: start + final.length },
    });

    expect(
      Buffer.byteLength(JSON.stringify(candidates), "utf8"),
    ).toBeLessThanOrEqual(32 * 1024);
    expect(candidates[0]).toMatchObject({
      wordId: 29,
      surface: final,
    });
  });
});

describe("DICT-4 · Fail closed on missing or tampered artifacts", () => {
  it("returns 503 with no fallback or fetch when dictionary data is missing or corrupted", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const missingRes = await getDict("Bank", missingDir);
      expect(missingRes.status).toBe(503);
      expect(await missingRes.text()).toBe("");

      const tamperedRes = await getDict("Bank", tamperedDir);
      expect(tamperedRes.status).toBe(503);
      expect(await tamperedRes.text()).toBe("");

      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe("DICT-5 · Reproducible importer and checksum verification", () => {
  it("produces byte-identical manifests and shards across runs and rejects bad checksums", () => {
    const m1 = readFileSync(path.join(dictDir, "manifest.json"));
    const m2 = readFileSync(path.join(dictDirRepeat, "manifest.json"));
    expect(createHash("sha256").update(m1).digest("hex")).toBe(
      createHash("sha256").update(m2).digest("hex"),
    );

    const parsed = JSON.parse(m1.toString("utf8"));
    for (const meta of [...parsed.entryShards, ...parsed.formShards]) {
      const b1 = readFileSync(path.join(dictDir, meta.file));
      const b2 = readFileSync(path.join(dictDirRepeat, meta.file));
      expect(b1.equals(b2)).toBe(true);
    }

    const badOut = path.join(tempRoot, "bad-sha-out");
    expect(() =>
      runImporter(fixtureFile, badOut, ["--expected-sha256", "0".repeat(64)]),
    ).toThrow();
  });
});

describe("DICT-6 · Browser lookup privacy, coalescing, and retries", () => {
  const response = (query: string) => ({
    query,
    found: false,
    entries: [],
    attribution: {
      datasetVersion: "fixture",
      sourceUrl: "https://kaikki.org/dictionary/German/",
      sourceDumpDate: "2026-10-01",
      sourceExtractedDate: "2026-10-30",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      text: "Fixture attribution",
    },
  });

  it("uses a same-origin bounded POST and coalesces concurrent and cached lookups", async () => {
    let finish!: (value: Response) => void;
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const first = lookupDictionary("lesy-cache-fixture");
      const second = lookupDictionary("lesy-cache-fixture");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("/api/dictionary");
      expect(init).toMatchObject({
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        body: JSON.stringify({ word: "lesy-cache-fixture" }),
      });
      expect(init?.headers).toEqual({ "content-type": "application/json" });
      finish(new Response(JSON.stringify(response("lesy-cache-fixture"))));
      const [a, b] = await Promise.all([first, second]);
      expect(a).toEqual(b);
      expect(await lookupDictionary("lesy-cache-fixture")).toEqual(a);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not cache network failures and permits an explicit retry", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(response("lesy-retry-fixture"))),
      );
    vi.stubGlobal("fetch", fetchMock);
    try {
      await expect(lookupDictionary("lesy-retry-fixture")).rejects.toThrow(
        "offline",
      );
      await expect(lookupDictionary("lesy-retry-fixture")).resolves.toMatchObject(
        { found: false, entries: [] },
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("omits standalone filler such as bis from free sentence prefetch", async () => {
    const words: string[] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const { word } = JSON.parse(String(init?.body)) as { word: string };
        words.push(word);
        return new Response(JSON.stringify(response(word)));
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      await prefetchSentenceDictionary("Er ging bis zum Garten.");
      expect(words).not.toContain("bis");
      expect(words).toContain("Garten");
      await prefetchSentenceDictionary("Er ging bis zum Garten.", ["bis"]);
      expect(words).toContain("bis");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("omits declined possessives from prefetch unless explicitly tapped", async () => {
    const words: string[] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const { word } = JSON.parse(String(init?.body)) as { word: string };
        words.push(word);
        return new Response(JSON.stringify(response(word)));
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const sentence = "Er dankte seiner Schwester für die Hilfe.";
      await prefetchSentenceDictionary(sentence);
      expect(words).not.toContain("seiner");
      await prefetchSentenceDictionary(sentence, ["seiner"]);
      expect(words).toContain("seiner");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

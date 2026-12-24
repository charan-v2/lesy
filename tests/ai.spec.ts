import { importBook } from "./helpFixture";
import { test, expect, type Locator, type Page } from "@playwright/test";
const uid = "a905ef72-c483-4942-92e0-ae40c2f91001";
const term = (id: number, form: string) => ({
  lemma: form,
  german: "Ein Begriff",
  english: "term",
  parts: [{ id, form }],
});
const train = {
  terms: [
    {
      lemma: "einsteigen",
      german: "In einen Zug gehen.",
      english: "to board",
      parts: [
        { form: "stieg", id: 1 },
        { form: "ein", id: 5 },
      ],
    },
    term(4, "Zug"),
  ],
  hint: "Look at the last word.",
  strongerHint: "Die Vorsilbe steht am Ende.",
  translation: "He got on the train.",
};
const carry = {
  terms: [
    {
      lemma: "tragen",
      pos: "verb",
      german: "etwas mit sich nehmen",
      english: "to carry",
      parts: [{ id: 1, form: "trug" }],
    },
    {
      lemma: "die Flasche",
      pos: "noun",
      german: "ein Behälter für Getränke",
      english: "bottle",
      parts: [{ id: 3, form: "Flasche" }],
    },
  ],
  hint: "Notice what he has with him.",
  strongerHint: "The verb describes carrying something.",
  translation: "He carried the bottle. It was empty.",
};
async function setup(
  page: Page,
  qa = false,
  empty = false,
  guest = false,
) {
  const calls: unknown[] = [];
  const dictionaryCalls: {
    word: string;
    method: string;
    body: unknown;
    cookie: string | undefined;
  }[] = [];
  let remaining = qa ? 28 : 30,
    shared = false,
    fail = false,
    congested = false,
    release: (() => void) | undefined,
    delay = false,
    account = uid,
    delayedDictionaryWord: string | undefined,
    releaseDictionary: (() => void) | undefined;
  const allowance = () => ({
    remaining,
    resetAt: Math.floor(Date.now() / 1000) + 3600,
    code: shared ? "shared" : remaining === 0 ? "personal" : "ok",
  });
  await page.route("https://test.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    const user = { email: "local@example.invalid", id: account };
    if (qa && path.endsWith("/token")) {
      expect(route.request().postDataJSON().email).toBe(
        "lesy-qa@example.invalid",
      );
      return route.fulfill({
        json: {
          access_token: "test-only",
          refresh_token: "fixture",
          expires_in: 3600,
          token_type: "bearer",
          user,
        },
      });
    }
    if (path.endsWith("/verify")) {
      if (route.request().postDataJSON().token !== "12345678")
        return route.fulfill({ status: 403, json: { message: "invalid" } });
      return route.fulfill({
        json: {
          access_token: "test-only",
          refresh_token: "test-only",
          expires_in: 3600,
          token_type: "bearer",
          user,
        },
      });
    }
    if (!path.endsWith("/otp") && !path.endsWith("/logout"))
      return route.abort();
    return route.fulfill({ json: {} });
  });
  await page.route("**/api/dictionary", async (route) => {
    const req = route.request();
    const body = req.postDataJSON();
    dictionaryCalls.push({
      word: body.word,
      method: req.method(),
      body,
      cookie: req.headers().cookie,
    });
    const response = await route.fetch();
    if (body.word === delayedDictionaryWord)
      await new Promise<void>((resolve) => {
        releaseDictionary = resolve;
      });
    return route.fulfill({ response });
  });
  await page.route("**/api/help", async (route) => {
    const req = route.request();
    if (qa) expect(req.headers()["x-lesy-qa"]).toBe("quality-v4");
    if (req.method() === "GET")
      return route.fulfill({
        json: guest
          ? { guest: uid }
          : {
              authUrl: "https://test.supabase.co",
              publicKey: "sb_publishable_fixture",
              password: qa,
            },
      });
    if (guest) expect(req.headers()["x-lesy-browser"]).toBe(uid);
    else expect(req.headers().authorization).toBe("Bearer test-only");
    if (req.headers()["x-lesy-action"] === "allowance")
      return route.fulfill({ json: { allowance: allowance() } });
    expect(req.headers()["x-lesy-consent"]).toBe(
      "openrouter-parasail-fp8-intentional-books-v3",
    );
    const q = req.postDataJSON();
    calls.push(q);
    if (delay)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    if (congested)
      return route.fulfill({
        status: 503,
        json: { allowance: allowance(), providerBusy: true },
      });
    if (fail) {
      fail = false;
      return route.fulfill({ status: 502, json: { allowance: allowance() } });
    }
    remaining--;
    return route.fulfill({
      json: {
        answer:
          q.paragraph === "Er trug die Flasche. Sie war leer."
            ? carry
            : q.selection?.start === 0
            ? { ...train, terms: [term(0, "Er")] }
            : empty
              ? { ...train, terms: [] }
              : train,
        allowance: allowance(),
      },
    });
  });
  await page.goto(qa ? "/?operator=quality-v4" : "/");
  if (!qa) await expect(page.getByLabel("User", { exact: true })).toBeEnabled();
  return {
    calls,
    dictionaryCalls,
    stop: () => {
      shared = true;
    },
    congest: () => {
      congested = true;
    },
    fail: () => {
      fail = true;
    },
    wait: () => {
      delay = true;
    },
    release: () => release?.(),
    delayDictionary: (word: string) => {
      delayedDictionaryWord = word;
    },
    releaseDictionary: () => releaseDictionary?.(),
    exhaust: () => {
      remaining = 0;
    },
    switch: () => {
      account = crypto.randomUUID();
    },
  };
}
async function enter(page: Page) {
  await page.getByText("Das letzte Licht", { exact: true }).tap();
  await page.getByLabel("Dismiss tip").tap();
  await page.locator("#running-title").tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
const verb = (page: Page) =>
  page.locator("article").getByText("stieg", { exact: true });
async function word(page: Page, text = "stieg") {
  const el = page.locator("article p").nth(1).getByText(text, { exact: true });
  await el.tap();
  await el.tap();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Optional contextual AI" })
    .tap();
}
async function wordOnly(page: Page, paragraph: Locator, text: string) {
  const el = paragraph.getByText(text, { exact: true });
  await el.tap();
  await el.tap();
}
async function paragraph(page: Page, selected = verb(page)) {
  const box = (await selected.boundingBox())!;
  const c = await page.context().newCDPSession(page);
  await c.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + 5, y: box.y + 5 }],
  });
  await page.waitForTimeout(650);
  await c.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.getByRole("tab")).toHaveCount(3);
}
async function login(page: Page) {
  const sheet = page.getByRole("dialog");
  await sheet
    .getByLabel("Email", { exact: true })
    .fill("local@example.invalid");
  await sheet.getByText("Email me a code").tap();
  const code = sheet.getByLabel(/Code sent/);
  await code.fill("00000000");
  await sheet.getByText("Verify code").tap();
  await expect(sheet.getByRole("alert")).toContainText("Check the code");
  await code.fill("12345678");
  await sheet.getByText("Verify code").tap();
  await expect(sheet).toContainText("midnight in Berlin");
}
async function close(page: Page) {
  await page.getByRole("dialog").getByLabel("Close", { exact: true }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
for (const first of ["word", "paragraph"]) {
  test(
    "AI-1 AI-2 AI-3 AI-4 · " +
      first +
      " first, one consent, all tabs, exact selection, private cache",
    async ({ page }) => {
      const qa = await setup(page);
      await enter(page);
      const pos = await page.locator("footer small").innerText();
      if (first === "word") await word(page);
      else await paragraph(page);
      await login(page);
      await expect(page.locator("article .selected")).toHaveText(
        first === "word" ? "stieg" : "Er stieg in den Zug ein.",
      );
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText(
        first === "word" ? "paragraph and the selected word" : "this paragraph",
      );
      expect(qa.calls).toEqual([]);
      await page.getByText("Send for one lookup").tap();
      await expect(dialog).toContainText("einsteigen");
      await expect(dialog).toContainText("29 of 30");
      if (first === "word")
        await expect(dialog.getByRole("tab")).toHaveCount(0);
      expect(qa.calls).toEqual([
        {
          paragraph: "Er stieg in den Zug ein.",
          selection: first === "word" ? { start: 3, end: 8 } : null,
        },
      ]);
      await close(page);
      await paragraph(page);
      await expect(dialog).toContainText("einsteigen");
      await dialog.getByText("Hints", { exact: true }).tap();
      await expect(dialog).toContainText(train.hint);
      await dialog.getByText("Translation", { exact: true }).tap();
      await expect(dialog).toContainText(train.translation);
      await close(page);
      await word(page, "ein");
      await expect(dialog).toContainText("einsteigen");
      await close(page);
      await word(page, "Er");
      await expect(dialog).toContainText("isn’t in the saved explanation");
      await close(page);
      await expect(page.locator("footer small")).toHaveText(pos);
      await page.reload();
      await page.getByText("Das letzte Licht").tap();
      await expect(page.getByLabel("Dismiss tip")).toHaveCount(0);
      await word(page);
      await expect(dialog).toContainText("einsteigen");
      expect(qa.calls).toHaveLength(1);
      await close(page);
      await page.getByLabel("Lesy library").tap();
      await page.getByLabel("User", { exact: true }).tap();
      await expect(dialog).toContainText("29 of 30");
      await dialog.getByText("Sign out").tap();
      await expect(dialog).toContainText("Email me a code");
      expect(
        await page.evaluate(() =>
          Object.keys(sessionStorage).filter((k) =>
            k.startsWith("lesy.explanations."),
          ),
        ),
      ).toEqual([]);
      qa.switch();
      await login(page);
      await close(page);
      await page.getByText("Das letzte Licht").tap();
      await word(page);
      await expect(dialog).toContainText("Send for one lookup");
      expect(qa.calls).toHaveLength(1);
    },
  );
}
test("AI-5 AI-6 · manual retry, dismiss pending, stale result cannot replace another selection", async ({
  page,
}) => {
  const qa = await setup(page);
  await enter(page);
  await word(page);
  await login(page);
  qa.fail();
  await page.getByText("Send for one lookup").tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Retry lookup");
  await expect(dialog).toContainText("30 of 30");
  qa.wait();
  await page.getByText("Retry lookup").tap();
  await expect(dialog).toContainText("Preparing reading help");
  await expect.poll(() => qa.calls.length).toBe(2);
  await close(page);
  await word(page, "Er");
  qa.release();
  await expect(dialog).toContainText("29 of 30");
  await expect(dialog).not.toContainText("einsteigen");
  await close(page);
  qa.exhaust();
  await word(page, "Er");
  await expect(dialog).toContainText("used today’s 30");
  await expect(
    dialog.getByRole("button", { name: "Send for one lookup" }),
  ).toHaveCount(0);
});

test("AI-4 AI-5 · a new word needs consent, shared limit preserves cached results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const qa = await setup(page);
  await enter(page);
  await word(page);
  await login(page);
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Send for one lookup").tap();
  await expect(dialog).toContainText("einsteigen");
  await close(page);
  await word(page, "Er");
  await expect(dialog).toContainText("isn’t in the saved explanation");
  expect(qa.calls).toHaveLength(1);
  await dialog.getByText("Send for one lookup").tap();
  await expect(dialog).toContainText("28 of 30");
  expect(qa.calls).toHaveLength(2);
  await close(page);
  qa.stop();
  await word(page, "in");
  await expect(dialog).toContainText("shared reading budget");
  await close(page);
  await word(page);
  await expect(dialog).toContainText("einsteigen");
  expect(qa.calls).toHaveLength(2);
});
test("AI-16 · protected sample reuses reader tabs, source occurrence and cache", async ({
  page,
}) => {
  const { calls } = await setup(page, true);
  await page.getByLabel("Operator password").fill("temporary");
  await page.getByText("Sign in for sample").click();
  await expect(page.getByText("Send for one lookup")).toBeVisible();
  expect(calls).toHaveLength(0);
  await page.getByText("Send for one lookup").click();
  await expect(page.getByText("einsteigen")).toBeVisible();
  await expect(page.getByText(/27 of 30/).first()).toBeVisible();

  await expect(
    page.getByText(train.terms[0].english, { exact: false }),
  ).toBeVisible();
  await page.getByText("Show paragraph").click();
  await expect(page.getByText("einsteigen")).toBeVisible();
  await page.getByRole("tab", { name: "Hints" }).click();
  await expect(page.getByText(train.hint)).toBeVisible();
  await page.getByText("Another hint").click();
  await expect(page.getByText(train.strongerHint)).toBeVisible();
  await page.getByRole("tab", { name: "Translation" }).click();
  await expect(page.getByText(train.translation)).toBeVisible();
  await expect(page.getByRole("tabpanel")).not.toContainText(
    train.terms[0].english,
  );
  await page.getByText("Show word").click();
  await expect(page.getByText("einsteigen")).toBeVisible();
  expect(calls).toEqual([
    { paragraph: "Er stieg in den Zug ein.", selection: { start: 3, end: 8 } },
  ]);
  await page.getByText("Sign out").click();
  await expect(page.getByLabel("Operator password")).toBeVisible();
});
test("AI-21 guest opens sample without login and caches one consented lookup", async ({
  page,
}) => {
  let sent = 0;
  await page.route("**/api/help", async (r) => {
    const req = r.request();
    if (req.method() === "GET") return r.fulfill({ json: { guest: uid } });
    expect(req.headers()["x-lesy-browser"]).toBe(uid);
    expect(req.headers().authorization).toBeUndefined();
    if (req.headers()["x-lesy-action"] !== "allowance") {
      expect(req.headers()["x-lesy-consent"]).toContain("parasail");
      expect(req.postDataJSON()).toEqual({
        paragraph: "Er stieg in den Zug ein.",
        selection: { start: 3, end: 8 },
      });
      sent++;
    }
    return r.fulfill({
      json: {
        allowance: {
          code: "ok",
          remaining: 30 - sent,
          resetAt: Math.floor(Date.now() / 1000) + 3600,
        },
        answer: train,
      },
    });
  });
  await page.goto("/");
  await enter(page);
  await word(page);
  await expect(page.getByText(/30 of 30/)).toBeVisible();
  expect(sent).toBe(0);
  await page.getByText("Allow and get help").tap();
  await expect(page.getByText("einsteigen")).toBeVisible();
  await close(page);
  await paragraph(page);
  await page.getByRole("tab", { name: "Translation" }).tap();
  await expect(page.getByText(train.translation)).toBeVisible();
  await expect(page.getByText(/29 of 30/)).toBeVisible();
  expect(sent).toBe(1);
});

test("AI-23 · upstream congestion keeps allowance without automatic retry", async ({
  page,
}) => {
  const qa = await setup(page);
  await enter(page);
  await word(page);
  await login(page);
  await expect(page.getByRole("dialog")).toContainText(
    "OpenRouter and Parasail",
  );
  qa.congest();
  await page.getByText("Send for one lookup").tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("The AI service is busy");
  await expect(dialog).toContainText("30 of 30");
  await expect(dialog.getByText("Retry lookup")).toHaveCount(0);
  expect(qa.calls).toHaveLength(1);
});

test("AI-27 · empty vocabulary retains cached paragraph tabs", async ({
  page,
}) => {
  const qa = await setup(page, false, true);
  await enter(page);
  await paragraph(page);
  await login(page);
  await page.getByText("Send for one lookup").tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("No vocabulary matches");
  await dialog.getByRole("tab", { name: "Hints" }).tap();
  await expect(dialog).toContainText(train.hint);
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(dialog).toContainText(train.translation);
  await expect(dialog).toContainText("29 of 30");
  expect(qa.calls).toHaveLength(1);
});

test("AI-28 AI-29 AI-30 · guest consent, imported paragraph, selective cards and revocation", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const passage =
    "Lina wartete, bis der Regen aufgehört hatte. Dann stieg sie in den Zug ein und drückte ihm die Daumen.";
  const hint = "Look at “aufgehört hatte” after “bis”.";
  const strongerHint =
    "The past perfect (Plusquamperfekt) marks what had happened before Lina boarded.";
  const translation =
    "Lina waited until the rain had stopped. Then she got on the train and kept her fingers crossed for him.";
  const waiting = {
    ...term(1, "wartete"),
    lemma: "warten",
    pos: "verb",
    english: "to wait",
    german: "auf etwas warten",
  };
  const article = {
    ...term(3, "der"),
    pos: "article",
    english: "the",
    german: "bestimmter Artikel",
  };
  const cards = [
    waiting,
    article,
    term(10, "in"),
    {
      ...term(8, "stieg"),
      lemma: "einsteigen",
      pos: "verb",
      english: "to board",
      parts: [
        { id: 8, form: "stieg" },
        { id: 13, form: "ein" },
      ],
    },
    {
      ...term(15, "drückte"),
      lemma: "die Daumen drücken",
      pos: "phrase",
      english: "to keep one's fingers crossed",
      parts: [
        { id: 15, form: "drückte" },
        { id: 17, form: "die" },
        { id: 18, form: "Daumen" },
      ],
    },
  ];
  let sent = 0;
  await page.route("**/api/help", async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: { guest: uid } });
    let answer;
    if (!req.headers()["x-lesy-action"]) {
      const q = req.postDataJSON();
      expect(q.paragraph).toBe(passage);
      expect(q.paragraph.slice(q.selection.start, q.selection.end)).toBe(
        sent ? "der" : "wartete",
      );
      sent++;
      answer = {
        terms: sent === 1 ? cards.filter((t) => t !== article) : [article],
        hint,
        strongerHint,
        translation,
      };
    }
    return route.fulfill({
      json: {
        answer,
        allowance: {
          code: "ok",
          remaining: 30 - sent,
          resetAt: Math.floor(Date.now() / 1000) + 3600,
        },
      },
    });
  });
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem("lesy.help.permission", "other-provider"),
  );
  await importBook(page, passage);
  await expect(page.getByLabel("Dismiss tip")).toBeVisible();
  await page.locator("#running-title").tap();
  expect(sent).toBe(0);
  await word(page, "wartete");
  const d = page.getByRole("dialog");
  await expect(d).toContainText("OpenRouter and Parasail");
  expect(sent).toBe(0);
  await d.getByText("Allow and get help").tap();
  await expect(d).toContainText("to wait");
  await expect(d).toContainText("verb");
  await expect(d).not.toContainText("auf etwas warten");
  await close(page);
  await expect(page.getByLabel("Dismiss tip")).toHaveCount(0);
  await paragraph(
    page,
    page.locator("article p").nth(1).getByText("wartete", { exact: true }),
  );
  await expect(d).toContainText("die Daumen drücken");
  await expect(d.locator(".result strong")).toHaveText([
    "warten",
    "einsteigen",
    "die Daumen drücken",
  ]);
  for (const tab of ["Vocabulary", "Hints", "Translation"]) {
    await d.getByRole("tab", { name: tab }).tap();
    await expect(d.locator(".original")).toHaveCSS("border-top-width", "1px");
    await expect(d.locator(".result").last()).toHaveCSS(
      "border-bottom-width",
      "0px",
    );
    if (tab === "Hints") {
      await expect(d).toContainText(hint);
      await d.getByText("Another hint").tap();
      await expect(d.getByText(strongerHint)).toBeVisible();
    }
    if (tab === "Translation")
      await expect(d.getByText(translation)).toBeVisible();
    await expect(d).toContainText("29 of 30");
    await page.screenshot({ path: info.outputPath(tab + ".png") });
  }
  await close(page);
  await page.reload();
  await page.getByText("Private title").tap();
  await word(page, "wartete");
  await expect(d).toContainText("to wait");
  expect(sent).toBe(1);
  await close(page);
  await word(page, "der");
  await expect(d).toContainText("article");
  await expect(d).toContainText("28 of 30");
  expect(sent).toBe(2);
  await close(page);
  await page.getByLabel("Lesy library").tap();
  await page.getByLabel("User", { exact: true }).tap();
  const top = (await d.boundingBox())!.y;
  expect(
    (await d.getByLabel("Close").boundingBox())!.y - top,
  ).toBeGreaterThanOrEqual(15);
  await expect(d.getByText("AI reading help", { exact: true })).toBeVisible();
  await expect(d.getByText("AI help is on")).toBeVisible();
  await expect(d.getByText(/30-day cookie/)).toBeHidden();
  await d.getByText("Privacy & data", { exact: true }).tap();
  await expect(d.getByText(/30-day cookie/)).toBeVisible();
  await expect(d.getByText(/OpenRouter and Parasail/)).toBeVisible();
  await d.getByText("Privacy & data", { exact: true }).tap();
  await page.screenshot({ path: info.outputPath("user.png") });
  await d.getByText("Withdraw consent").tap();
  await expect(d.getByText("AI help is off")).toBeVisible();
  await expect(d).toContainText("ask before");
  await d.getByLabel("Close").tap();
  await page.getByText("Private title").tap();
  await word(page, "Regen");
  await expect(d.getByText("Allow and get help")).toBeVisible();
  expect(sent).toBe(2);
});
test("AI-28 · remembered guest failure never resends on tab changes", async ({
  page,
}) => {
  let calls = 0;
  const quota = {
    code: "ok",
    remaining: 30,
    resetAt: Math.floor(Date.now() / 1000) + 600,
  };
  await page.route("**/api/help", async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fulfill({ json: { guest: uid } });
    if (req.headers()["x-lesy-action"] === "allowance")
      return route.fulfill({ json: { allowance: quota } });
    calls++;
    return route.fulfill({ status: 502, json: { allowance: quota } });
  });
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem(
      "lesy.help.permission",
      "openrouter-parasail-fp8-intentional-books-v3",
    ),
  );
  await page.getByText("Das letzte Licht", { exact: true }).tap();
  await page.locator("#running-title").tap();
  await verb(page).tap();
  expect(calls).toBe(0);
  await paragraph(page);
  const d = page.getByRole("dialog");
  await expect(d).toContainText("Retry lookup");
  for (const name of ["Hints", "Translation", "Vocabulary"])
    await d.getByRole("tab", { name }).tap();
  await expect(d).toContainText("30 of 30");
  expect(calls).toBe(1);
  await close(page);
  await expect(page.getByLabel("Dismiss tip")).toBeVisible();
});

test("DICT-1 DICT-2 AI-5 · pending word lookup, paragraph analysis and another word stay independent", async ({
  page,
}) => {
  const qa = await setup(page, false, false, true);
  qa.delayDictionary("trug");
  qa.wait();
  await page.goto("/");
  await page.evaluate(() =>
    localStorage.setItem(
      "lesy.help.permission",
      "openrouter-parasail-fp8-intentional-books-v3",
    ),
  );
  await importBook(
    page,
    "Die Flasche lag auf dem Tisch.",
    "Er trug die Flasche. Sie war leer.",
  );
  await page.getByText("Private title", { exact: true }).tap();
  await page.locator("#running-title").tap();
  const first = page.locator("article p").first();

  await wordOnly(page, first, "trug");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("status")).toContainText(
    "Looking up the dictionary",
  );
  await expect.poll(() => qa.dictionaryCalls.length).toBe(1);
  expect(qa.dictionaryCalls[0]).toEqual({
    word: "trug",
    method: "POST",
    body: { word: "trug" },
    cookie: undefined,
  });
  await close(page);

  await wordOnly(page, first, "trug");
  await expect(dialog.getByRole("status")).toContainText(
    "Looking up the dictionary",
  );
  await expect.poll(() => qa.dictionaryCalls.length).toBe(1);
  await close(page);

  await paragraph(page, first.getByText("trug", { exact: true }));
  await expect.poll(() => qa.calls.length).toBe(1);
  expect(qa.calls[0]).toEqual({
    paragraph: "Er trug die Flasche. Sie war leer.",
    selection: null,
  });
  await expect(dialog.getByRole("status")).toContainText(
    "Preparing reading help",
  );
  await close(page);

  const second = page.locator("article p").nth(1);
  await wordOnly(page, second, "Flasche");
  await expect(dialog.getByLabel("German dictionary")).toBeVisible();
  await expect(dialog).toContainText("Flasche");
  await expect(dialog.locator(".dictionary-forms")).toContainText("die");
  await expect(dialog).toContainText("plural:");
  await expect(dialog).toContainText("Flaschen");
  await expect(dialog.getByRole("link", { name: "CC BY-SA 4.0" })).toHaveAttribute(
    "href",
    "https://creativecommons.org/licenses/by-sa/4.0/",
  );
  await expect.poll(() => qa.dictionaryCalls.length).toBe(2);
  expect(qa.dictionaryCalls.map(({ word }) => word)).toEqual(["trug", "Flasche"]);
  expect(qa.calls).toHaveLength(1);
  await qa.releaseDictionary();
  qa.release();
  await expect(dialog).toContainText("bottle");
  await close(page);
  await paragraph(page, first.getByText("trug", { exact: true }));
  await expect(dialog).toContainText("to carry");
  await dialog.getByRole("tab", { name: "Translation" }).tap();
  await expect(dialog).toContainText("He carried the bottle. It was empty.");
  await dialog.getByRole("tab", { name: "Vocabulary" }).tap();
  await expect(dialog.locator(".result strong")).toHaveText([
    "tragen",
    "die Flasche",
  ]);
  expect(qa.calls).toHaveLength(1);
});

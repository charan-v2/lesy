import { test, expect, type Page, type Route } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixtureAnswer } from "../tests/answers";
import { train, price, banks, exampleQuery } from "../src/practice";

// Isolated browser fixture. Neither the host nor any Auth or paid endpoint
// can be contacted. Only the synthetic build receives a fake public config.
async function exercise(
  page: Page,
  branch: "friends" | "pilot",
  run: (sent: unknown[], authCalls: string[]) => Promise<void>,
  routeFriends?: (route: Route, n: number) => Promise<void>,
) {
  const dir = await mkdtemp(join(tmpdir(), "lesy-ui-"));
  const host = "test-staging.vercel.app";
  const origin = "https://" + host;
  const auth = "https://fixture.supabase.co";
  const sent: unknown[] = [];
  const authCalls: string[] = [];
  const unexpected: string[] = [];
  try {
    execFileSync("node_modules/.bin/vite", ["build", "--outDir", dir], {
      stdio: "pipe",
      env: {
        PATH: process.env.PATH,
        VERCEL: "1",
        VERCEL_ENV: "preview",
        VERCEL_BRANCH_URL: host,
        VERCEL_GIT_COMMIT_REF: "staging",
        SUPABASE_URL: auth,
        SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
        ...(branch === "friends"
          ? {
              LESY_FRIENDS_START: new Date(Date.now() - 10000).toISOString(),
              LESY_FRIENDS_APPROVAL: "examples-only-v1",
            }
          : {
              LESY_PILOT_START: new Date(Date.now() - 10000).toISOString(),
              LESY_PILOT_APPROVAL: "practice-only-v1",
            }),
      },
    });
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (
        url.origin === origin &&
        (url.pathname === "/" ||
          url.pathname === "/sample.epub" ||
          url.pathname === "/grimm.epub" ||
          url.pathname === "/light.svg" ||
          /^\/assets\/[\w.-]+$/.test(url.pathname))
      )
        return route.fulfill({
          path: join(dir, url.pathname === "/" ? "index.html" : url.pathname),
        });
      if (
        url.origin === auth &&
        /^\/auth\/v1\/(otp|verify)$/.test(url.pathname)
      ) {
        if (req.method() === "OPTIONS")
          return route.fulfill({
            headers: {
              "Access-Control-Allow-Origin": origin,
              "Access-Control-Allow-Headers": "*",
              "Access-Control-Allow-Methods": "POST",
            },
          });
        expect(req.postData()).not.toContain(train);
        authCalls.push(url.pathname);
        if (url.pathname.endsWith("/otp"))
          expect(req.postDataJSON().create_user).toBe(false);
        return route.fulfill({
          headers: { "Access-Control-Allow-Origin": origin },
          json: url.pathname.endsWith("/otp")
            ? {}
            : {
                access_token: "fixture-session",
                refresh_token: "fixture-refresh",
                token_type: "bearer",
                expires_in: 3600,
                user: { id: crypto.randomUUID() },
              },
        });
      }
      if (routeFriends && url.href === origin + "/api/friends") {
        const q = req.postDataJSON();
        expect(Object.keys(q).sort()).toEqual(["example", "word"]);
        expect(req.headers().authorization).toBe("Bearer fixture-session");
        expect(req.headers()["x-lesy-consent"]).toBe(
          "send-example-to-openrouter",
        );
        sent.push(q);
        return routeFriends(route, sent.length);
      }
      if (!routeFriends && url.href === origin + "/api/pilot") {
        const q = req.postDataJSON();
        expect(req.headers().authorization).toBe("Bearer fixture-session");
        expect(req.headers()["x-lesy-consent"]).toBe("send-to-openrouter");
        sent.push(q);
        if (sent.length > 2) return route.fulfill({ status: 429 });
        return route.fulfill({ json: fixtureAnswer(q) });
      }
      unexpected.push(url.href);
      return route.abort();
    });
    await page.goto(origin);
    await run(sent, authCalls);
    expect(unexpected).toEqual([]);
    expect(
      await page.evaluate(() => JSON.stringify([sessionStorage, localStorage])),
    ).not.toContain("fixture-session");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("PILOT-4 PILOT-5 · OTP, word and paragraph consent, validated result and denial", async ({
  page,
}) => {
  await exercise(page, "pilot", async (sent, authCalls) => {
    await page.getByText("German sample", { exact: true }).tap();
    const verb = page.locator("article").getByText("stieg", { exact: true });
    const dialog = page.getByRole("dialog");
    const launch = dialog.getByText("OpenRouter pilot", { exact: true });
    const send = dialog.getByRole("button", { name: "Send to OpenRouter" });
    await verb.tap();
    await verb.tap();
    await launch.tap();
    await dialog
      .getByLabel("Email", { exact: true })
      .fill("reader@example.invalid");
    await dialog.getByText("Email me a code").tap();
    await dialog.getByLabel("Email code").fill("123456");
    await dialog.getByText("Verify code").tap();
    await expect(dialog).toContainText(train);
    await expect(dialog).toContainText("processing by OpenAI");
    expect(authCalls).toEqual(["/auth/v1/otp", "/auth/v1/verify"]);
    expect(sent).toEqual([]);
    await send.tap();
    await expect(dialog.locator("h3")).toHaveText("einsteigen");
    await dialog.getByLabel("Close").tap();
    const box = (await verb.boundingBox())!;
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await dialog.getByText("Translation").tap();
    await launch.tap();
    expect(sent).toHaveLength(1);
    await send.tap();
    await expect(dialog).toContainText("He got on the train.");
    await dialog.getByText("Hints").tap();
    await expect(dialog).toContainText("Schau auf das letzte Wort.");
    await dialog.getByText("Vocabulary").tap();
    await expect(dialog.locator("h3")).toHaveText(["einsteigen", "der Zug"]);
    expect(sent).toEqual([
      { paragraph: train, selection: { start: 3, end: 8 } },
      { paragraph: train, selection: null },
    ]);
    await dialog.getByLabel("Close").tap();
    await verb.tap();
    await verb.tap();
    await launch.tap();
    await send.tap();
    await expect(dialog.getByRole("alert")).toContainText("No automatic retry");
    await dialog.getByText("Back to selection").tap();
    await expect(launch).toBeVisible();
    expect(sent).toHaveLength(3);
  });
});

test("BETA-1 BETA-2 BETA-4 BETA-5 · direct practice, precise consent, stale and invalid replies", async ({
  page,
}) => {
  await page.setViewportSize({ width: 340, height: 650 });
  let release!: () => void;
  const blocked = new Promise<void>((r) => {
    release = r;
  });
  await exercise(
    page,
    "friends",
    async (sent, authCalls) => {
      const enter = page.getByText("Try AI examples", { exact: true });
      await enter.tap();
      await expect(page.locator("input[type=file]")).toHaveCount(0);
      await expect(page.locator("section p")).toHaveText([train, price, banks]);
      if (process.env.LESY_CAPTURE)
        await page.screenshot({ path: "/tmp/lesy-beta-examples.png" });
      const words = page.getByRole("button", { name: "Bank", exact: true });
      await words.last().tap();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("Email", { exact: true })
        .fill("reader@example.invalid");
      await dialog.getByText("Email me a code").tap();
      await dialog.getByLabel("Email code").fill("123456");
      await dialog.getByText("Verify code").tap();
      await expect(dialog.locator("mark")).toHaveText("Bank");
      expect(
        await dialog
          .locator("mark")
          .evaluate((el) => el.previousSibling?.textContent),
      ).toBe("Die Bank stand vor der ");
      if (process.env.LESY_CAPTURE)
        await page.screenshot({ path: "/tmp/lesy-beta-consent.png" });
      expect(authCalls).toEqual(["/auth/v1/otp", "/auth/v1/verify"]);
      expect(sent).toEqual([]);
      const send = dialog.getByText("Send to OpenRouter");
      const close = dialog.getByLabel("Close");
      await send.tap();
      await expect(dialog.getByRole("status")).toBeVisible();
      await close.tap();
      await words.first().tap();
      const replied = page.waitForResponse((r) =>
        r.url().endsWith("/api/friends"),
      );
      release();
      await replied;
      await expect(dialog.locator("mark")).toHaveText("Bank");
      await expect(dialog.locator("h3")).toHaveCount(0);
      await send.tap();
      await expect(dialog).toContainText("Ein langer Sitz");
      expect(sent).toEqual([
        { example: "banks", word: 5 },
        { example: "banks", word: 1 },
      ]);
      await close.tap();
      await page.getByText("Paragraph help").first().tap();
      await send.tap();
      await dialog.getByText("Translation").tap();
      await expect(dialog).toContainText("He got on the train.");
      await dialog.getByText("Hints").tap();
      await dialog.getByText("Another hint").tap();
      await expect(dialog).toContainText("trennbares Verb");
      expect(sent).toHaveLength(3);
      await close.tap();
      for (const message of ["No automatic retry", "allowance"]) {
        await page.getByText("stieg", { exact: true }).last().tap();
        await send.tap();
        await expect(dialog.getByRole("alert")).toContainText(message);
        await expect(dialog.locator("h3")).toHaveCount(0);
        await close.tap();
      }
      expect(sent).toHaveLength(5);
      await page.getByRole("button", { name: "Library" }).tap();
      await expect(enter).toBeFocused();
      await expect(
        page.getByText("Imported EPUB", { exact: true }),
      ).toHaveCount(0);
    },
    async (route, n) => {
      if (n === 1) await blocked;
      if (n === 4) return route.fulfill({ json: { terms: [] } });
      if (n === 5) return route.fulfill({ status: 429 });
      return route.fulfill({
        json: fixtureAnswer(exampleQuery(route.request().postDataJSON())!),
      });
    },
  );
});

test("BETA-1 · an expired window closes an open example without sending", async ({
  page,
}) => {
  await page.clock.install();
  await exercise(page, "friends", async (sent, authCalls) => {
    await page.getByText("Try AI examples").tap();
    await page.getByText("Paragraph help").first().tap();
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await page.clock.fastForward(86400000);
    await expect(page.getByText("Try practice EPUB")).toBeVisible({
      timeout: 1500,
    });
    await expect(page.getByText("Try AI examples")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(sent).toEqual([]);
    expect(authCalls).toEqual([]);
  });
});

test("BOOK-2 · Grimm cannot start a request during the solo pilot", async ({
  page,
}) => {
  await exercise(page, "pilot", async (sent, authCalls) => {
    await page.getByText("Zwei Märchen", { exact: true }).tap();
    await page.locator("article .printed-link").first().tap();
    const word = page.locator("article p").getByText("Wiege", { exact: true });
    await word.tap();
    await word.tap();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("unavailable for this selection");
    await expect(dialog.getByText("OpenRouter pilot")).toHaveCount(0);
    await dialog.getByLabel("Close").tap();
    const box = (await word.boundingBox())!;
    await page.mouse.move(box.x + 3, box.y + 4);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await dialog.getByText("Translation").tap();
    await expect(dialog).toContainText("unavailable for this selection");
    await expect(dialog.getByText("OpenRouter pilot")).toHaveCount(0);
    expect(sent).toEqual([]);
    expect(authCalls).toEqual([]);
  });
});

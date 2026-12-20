import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demo } from "../server/demo";
import { train } from "../src/practice";

// Isolated browser fixture. Neither the host nor any Auth or paid endpoint
// can be contacted. Only the synthetic build receives a fake public config.
test("PILOT-4 PILOT-5 · OTP, word and paragraph consent, validated result and denial", async ({
  page,
}) => {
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
        LESY_PILOT_START: new Date(Date.now() - 10000).toISOString(),
        LESY_PILOT_APPROVAL: "practice-only-v1",
      },
    });
    await page.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (
        url.origin === origin &&
        (url.pathname === "/" ||
          url.pathname === "/sample.epub" ||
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
      if (url.href === origin + "/api/pilot") {
        const q = req.postDataJSON();
        expect(req.headers().authorization).toBe("Bearer fixture-session");
        expect(req.headers()["x-lesy-consent"]).toBe("send-to-openrouter");
        sent.push(q);
        if (sent.length > 2) return route.fulfill({ status: 429 });
        return route.fulfill({ json: demo(q) });
      }
      unexpected.push(url.href);
      return route.abort();
    });
    await page.goto(origin);
    await page.getByText("Try practice EPUB").tap();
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
    await dialog.getByText("Back to free demo").tap();
    await expect(dialog.getByText("Send example to Lesy")).toBeVisible();
    expect(sent).toHaveLength(3);
    expect(unexpected).toEqual([]);
    expect(
      await page.evaluate(() => JSON.stringify([sessionStorage, localStorage])),
    ).not.toContain("fixture-session");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

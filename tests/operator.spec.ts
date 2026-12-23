import { test, expect } from "@playwright/test";
test("AI-9 · PKCE callback waits for a separate one-shot action", async ({
  page,
}) => {
  let paid = 0;
  await page.route("**/api/help", async (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({
        json: { authUrl: "https://test.supabase.co", publicKey: "fixture" },
      });
    expect(req.headers()["x-lesy-action"]).toBe("operator-sample");
    expect(req.postData()).toBeNull();
    paid++;
    await route.fulfill({
      json: { verb: true, translation: true, micros: 567 },
    });
  });
  await page.route("https://test.supabase.co/**", async (route) => {
    const req = route.request();
    if (req.url().includes("/otp")) {
      expect(req.postDataJSON().code_challenge_method).toBe("s256");
      return route.fulfill({ json: {} });
    }
    if (req.url().includes("/token")) {
      expect(req.postDataJSON().code_verifier).toBeTruthy();
      return route.fulfill({
        json: {
          access_token: "sample-token",
          refresh_token: "sample-refresh",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "fixture" },
        },
      });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/?operator=1&code=orphan");
  await expect(page.getByText(/Access unavailable/)).toBeVisible();
  await page.goto("/?operator=1");
  await page.getByLabel("Owner email").fill("owner@example.invalid");
  await page.getByText("Send sign-in link").click();
  await expect(page.getByText(/Open the email/)).toBeVisible();
  await page.goto("/?operator=1&code=fixture");
  await expect(page.getByText("Run one paid sample")).toBeVisible();
  expect(page.url()).not.toContain("code=");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "sample-token",
  );
  expect(paid).toBe(0);
  await page.getByText("Run one paid sample").click();
  await expect(page.getByText(/Translation passed/)).toBeVisible();
  expect(paid).toBe(1);
});

test("AI-10 · password sign-in alone never dispatches a sample", async ({
  page,
}) => {
  let posts = 0;
  await page.route("**/api/help", async (r) => {
    if (r.request().method() !== "GET") posts++;
    await r.fulfill({
      json: {
        authUrl: "https://test.supabase.co",
        publicKey: "fixture",
        password: true,
      },
    });
  });
  await page.route("https://test.supabase.co/**", async (r) => {
    if (r.request().url().includes("/token")) {
      expect(r.request().url()).toContain("grant_type=password");
      expect(r.request().postDataJSON().email).toBe(
        "lesy-smoke@example.invalid",
      );
      return r.fulfill({
        json: {
          access_token: "test-session",
          refresh_token: "test-refresh",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "fixture" },
        },
      });
    }
    return r.fulfill({ json: {} });
  });
  await page.goto("/?operator=1");
  await page.getByLabel("Operator password").fill("temporary-fixture");
  await page.getByText("Sign in for sample").click();
  await expect(page.getByText("Run one paid sample")).toBeVisible();
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
  ).not.toMatch(/test-session|test-refresh|temporary-fixture/);
  await page.getByText("Cancel").click();
  await expect(page.getByText("Cancelled.")).toBeVisible();
  expect(posts).toBe(0);
});

test("AI-11 · recovery needs distinct explicit consent and no client text", async ({
  page,
}) => {
  let posts = 0;
  await page.route("**/api/help", async (r) => {
    if (r.request().method() !== "GET") {
      posts++;
      expect(r.request().headers()["x-lesy-action"]).toBe(
        "operator-schema-recovery",
      );
      expect(r.request().headers()["x-lesy-consent"]).toBe(
        "one-schema-recovery-deepinfra-zdr",
      );
      expect(r.request().postData()).toBeNull();
      return r.fulfill({ status: 409 });
    }
    await r.fulfill({
      json: {
        authUrl: "https://test.supabase.co",
        publicKey: "fixture",
        password: true,
      },
    });
  });
  await page.route("https://test.supabase.co/**", async (r) => {
    if (r.request().url().includes("/token")) {
      expect(r.request().url()).toContain("grant_type=password");
      expect(r.request().postDataJSON().email).toBe(
        "lesy-smoke@example.invalid",
      );
      return r.fulfill({
        json: {
          access_token: "test-session",
          refresh_token: "test-refresh",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "fixture" },
        },
      });
    }
    return r.fulfill({ json: {} });
  });
  await page.goto("/?operator=1&recovery=1");
  await page.getByLabel("Operator password").fill("temporary-fixture");
  await page.getByText("Sign in for sample").click();
  await expect(page.getByText("Run one paid recovery sample")).toBeVisible();
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
  ).not.toMatch(/test-session|test-refresh|temporary-fixture/);
  expect(posts).toBe(0);
  await page.getByText("Run one paid recovery sample").click();
  await expect(page.getByText(/Stopped .*409/)).toBeVisible();
  expect(posts).toBe(1);
});

test("AI-14 · Qwen sample needs distinct explicit consent and no client text", async ({
  page,
}) => {
  let posts = 0;
  await page.route("**/api/help", async (r) => {
    if (r.request().method() !== "GET") {
      posts++;
      expect(r.request().headers()["x-lesy-action"]).toBe("operator-model");
      expect(r.request().headers()["x-lesy-consent"]).toBe(
        "one-model-deepinfra-zdr",
      );
      expect(r.request().postData()).toBeNull();
      return r.fulfill({ status: 409 });
    }
    await r.fulfill({
      json: {
        authUrl: "https://test.supabase.co",
        publicKey: "fixture",
        password: true,
      },
    });
  });
  await page.route("https://test.supabase.co/**", async (r) => {
    if (r.request().url().includes("/token")) {
      expect(r.request().url()).toContain("grant_type=password");
      expect(r.request().postDataJSON().email).toBe(
        "lesy-model@example.invalid",
      );
      return r.fulfill({
        json: {
          access_token: "test-session",
          refresh_token: "test-refresh",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "fixture" },
        },
      });
    }
    return r.fulfill({ json: {} });
  });
  await page.goto("/?operator=1&model=1");
  await page.getByLabel("Operator password").fill("temporary-fixture");
  await page.getByText("Sign in for sample").click();
  await expect(page.getByText("Run one paid Qwen sample")).toBeVisible();
  await expect(
    page.getByText(/Qwen3 235B on DeepInfra via OpenRouter/),
  ).toBeVisible();
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
  ).not.toMatch(/test-session|test-refresh|temporary-fixture/);
  expect(posts).toBe(0);
  await page.getByText("Run one paid Qwen sample").click();
  await expect(page.getByText(/Stopped .*409/)).toBeVisible();
  expect(posts).toBe(1);
});

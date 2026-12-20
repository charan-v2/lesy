import { test, expect } from "@playwright/test";

test("HELP-7 · open the practice import directly and resume it without duplicate rows", async ({
  page,
}) => {
  const events: string[] = [];
  page.on("filechooser", () => events.push("picker"));
  page.on("download", () => events.push("download"));
  page.on("request", (r) => {
    if (/\/(sample.epub|api\/help)$/.test(r.url()))
      events.push(new URL(r.url()).pathname);
  });
  await page.goto("/");
  const practice = page.getByRole("button", { name: "Try practice EPUB" });
  await expect(practice).toBeInViewport({ timeout: 1500 });
  expect(events).toEqual([]);
  await practice.tap();
  const word = page.locator("article").getByText("stieg", { exact: true });
  await expect(word).toBeInViewport();
  await word.tap();
  await word.tap();
  const send = page.getByRole("button", { name: "Send example to Lesy" });
  await expect(send).toBeVisible();
  expect(events).toEqual(["/sample.epub"]);
  await send.tap();
  await expect(page.getByRole("dialog").locator("h3")).toHaveText("einsteigen");
  await page.getByLabel("Close").tap();
  // Model a navigation that unloads the document before IndexedDB can
  // deliver the existence check and queue the new position write.
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.getKey;
    IDBObjectStore.prototype.getKey = function (...params) {
      const req = get.apply(this, params);
      if (this.name === "items") {
        IDBObjectStore.prototype.getKey = get;
        req.addEventListener(
          "success",
          (event) => event.stopImmediatePropagation(),
          { capture: true },
        );
      }
      return req;
    };
  });
  await page.getByLabel("Next page").tap();
  const count = page.locator("footer small");
  await expect(count).toHaveText(/^2 \//);
  const saved = await count.textContent();
  const words = page.locator("article [data-start]");
  const first = await words.evaluateAll((nodes) =>
    nodes.findIndex((n) => {
      const r = n.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.width > 0;
    }),
  );
  expect(first).toBeGreaterThan(0);
  await page.reload();
  await practice.tap();
  await expect(count).toHaveText(saved!);
  await expect(words.nth(first)).toBeInViewport({ ratio: 0.99 });
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(sessionStorage).filter((key) =>
          key.startsWith("lesy.pending."),
        ),
      ),
    )
    .toEqual([]);
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Imported EPUB", { exact: true })).toHaveCount(1);
  await expect(page.getByText("German sample", { exact: true })).toBeVisible();
  expect(events).toEqual(["/sample.epub", "/api/help", "/sample.epub"]);
});

test("HELP-7 · interrupted practice fetch retries through the normal importer", async ({
  page,
}) => {
  await page.route("**/sample.epub", (r) => r.fulfill({ status: 503 }), {
    times: 1,
  });
  await page.goto("/");
  await page.getByText("Try practice EPUB").tap();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Imported EPUB", { exact: true })).toHaveCount(0);
  await page.getByText("Retry").tap();
  await expect(
    page.locator("article").getByText("stieg", { exact: true }),
  ).toBeInViewport();
});

test("HELP-7 OPEN-5 · cancelled practice fetch cannot replace the sample", async ({
  page,
}) => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/sample.epub",
    async (route) => {
      await blocked;
      await route.continue();
    },
    { times: 1 },
  );
  await page.goto("/");
  const first = page.waitForRequest("**/sample.epub");
  const practice = page.getByText("Try practice EPUB");
  await practice.tap();
  await first;
  await page.getByRole("button", { name: "Cancel" }).tap();
  await expect(practice).toBeFocused();
  await page.getByText("German sample", { exact: true }).tap();
  await expect(
    page.locator("article").getByText("stieg", { exact: true }),
  ).toBeInViewport();
  release();
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("German sample", { exact: true })).toBeVisible();
  await expect(page.getByText("Imported EPUB", { exact: true })).toHaveCount(0);
});

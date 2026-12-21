import { test, expect, type Page } from "@playwright/test";
import { navFixture } from "./navFixture";

async function pick(page: Page, valid = true) {
  const buffer = valid
    ? Buffer.from(await (await navFixture("breaks")).arrayBuffer())
    : Buffer.from("invalid");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await picker
  ).setFiles({ name: "Reise.epub", mimeType: "application/epub+zip", buffer });
}

// Pause only the next real File read. Drive the app from the picker throughout.
async function delayFile(page: Page) {
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      File.prototype.arrayBuffer = read;
      await new Promise<void>((resolve) =>
        window.addEventListener("release-file", () => resolve(), {
          once: true,
        }),
      );
      return read.call(this);
    };
  });
  return () =>
    page.evaluate(() => window.dispatchEvent(new Event("release-file")));
}
async function pending(page: Page) {
  await expect(
    page.getByRole("status", { name: "Opening book" }),
  ).toBeInViewport({ timeout: 1500 });
  await expect(page.getByText("Opening book…")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeEnabled();
  await expect(page.locator("footer, article")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^(Previous|Next) page$/ }),
  ).toHaveCount(0);
}

// Check the first frame with either part of the reader, before waiting for
// a later render that could mask a placeholder counter or a blank page.
async function watchFirstFrame(page: Page) {
  await page.evaluate(() => {
    const html = document.documentElement;
    delete html.dataset.firstPage;
    function frame() {
      if (!document.querySelector("article, footer"))
        return requestAnimationFrame(frame);
      const word = Array.from(
        document.querySelectorAll<HTMLElement>("article [data-start]"),
      ).find((node) => {
        const r = node.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          node ===
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        );
      });
      const count = document.querySelector<HTMLElement>("footer small");
      html.dataset.firstPage =
        word?.innerText +
        " " +
        (count?.checkVisibility() ? count.innerText : "");
    }
    requestAnimationFrame(frame);
  });
}
async function ready(page: Page, word: string, count: string) {
  await expect(
    page.locator("article").getByText(word, { exact: true }),
  ).toBeInViewport();
  await expect(page.locator("footer small")).toHaveText(count);
  await expect(page.locator("html")).toHaveAttribute(
    "data-first-page",
    word + " " + count,
  );
  await expect(page.getByRole("status")).toHaveCount(0);
}

test("OPEN-1 OPEN-2 OPEN-3 OPEN-6 · delayed Files import and first readable frame on warm and cold resume", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Das letzte Licht")).toBeVisible();
  await page.locator("input[type=file]").setInputFiles([]);
  await expect(
    page.getByRole("region", { name: "Imported books" }).locator(".volume"),
  ).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveCount(0);
  const release = await delayFile(page);
  await watchFirstFrame(page);
  await pick(page);
  await pending(page);
  await release();
  await ready(page, "Anfang", "1 / 3");
  await page.getByLabel("Next page").tap();
  for (const cold of [false, true]) {
    await page.getByLabel("Lesy library").tap();
    if (cold) await page.reload();
    await watchFirstFrame(page);
    await page.getByText("Die Reise").tap();
    await ready(page, "Stadtlicht", "2 / 3");
  }
});

test("OPEN-4 · invalid Files selection, back and retry after a transient saved-book read failure", async ({
  page,
}) => {
  await page.goto("/");
  await pick(page, false);
  await expect(page.getByRole("alert")).toContainText("valid reflowable EPUB");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible({
    timeout: 1500,
  });
  await page.getByRole("button", { name: "Back to library" }).tap();
  await expect(page.getByRole("button", { name: "Import EPUB" })).toBeFocused();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await pick(page);
  await page.getByLabel("Next page").tap();
  await page.getByLabel("Lesy library").tap();
  await page.evaluate(() => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key) {
      if (this.name === "books") {
        IDBObjectStore.prototype.get = get;
        throw new DOMException("Temporary read failure", "UnknownError");
      }
      return get.call(this, key);
    };
  });
  await page.getByText("Die Reise").tap();
  await expect(page.getByRole("alert")).toContainText("open");
  await expect(page.locator("footer")).toHaveCount(0);
  await watchFirstFrame(page);
  await page.getByRole("button", { name: "Retry" }).tap();
  await ready(page, "Stadtlicht", "2 / 3");
  await page.getByLabel("Lesy library").tap();
  await expect(page.getByText("Die Reise")).toHaveCount(1);
});

test("OPEN-5 · cancelled file cannot take over a newer selection or add a row", async ({
  page,
}) => {
  await page.goto("/");
  const release = await delayFile(page);
  await pick(page);
  await pending(page);
  await page.getByRole("button", { name: "Cancel", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Import EPUB" })).toBeFocused();
  await page.getByText("Das letzte Licht").tap();
  await expect(
    page.locator("article").getByText("stieg", { exact: true }),
  ).toBeInViewport();
  const controls = page.getByRole("button", { name: "Table of contents" });
  await controls.focus();
  await release();
  await page.getByLabel("Next page").tap();
  await page.getByLabel("Previous page").tap();
  await expect(page.locator("article")).toBeFocused();
  await expect(page.locator("#running-title")).toHaveText("Das letzte Licht");
  await page.getByLabel("Lesy library").tap();
  await page.reload();
  await expect(page.getByText("Das letzte Licht")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Imported books" }).locator(".volume"),
  ).toHaveCount(0);
});

test("OPEN-2 OPEN-5 · a delayed saved book cannot displace the new book or its focus", async ({
  page,
}) => {
  await page.goto("/");
  await pick(page);
  await page.getByLabel("Next page").tap();
  await page.getByLabel("Lesy library").tap();
  const volume = page.getByRole("button", { name: /^Die Reise/ });
  await expect(volume).toBeVisible();
  // Hold a conflicting transaction like another tab, then wait for the
  // queued read to drain before checking the active book and focus.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("lesy");
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const lock = db.transaction("books", "readwrite");
          let waiting = true;
          function hold() {
            if (waiting) lock.objectStore("books").count().onsuccess = hold;
          }
          hold();
          window.addEventListener(
            "unlock",
            () => {
              waiting = false;
              const drained = db.transaction("books", "readwrite");
              drained.oncomplete = () => {
                db.close();
                window.dispatchEvent(new Event("drained"));
              };
            },
            { once: true },
          );
          resolve();
        };
      }),
  );
  await volume.tap();
  await pending(page);
  await page.getByRole("button", { name: "Cancel", exact: true }).tap();
  await expect(volume).toBeFocused();
  await page.getByText("Das letzte Licht").tap();
  const controls = page.getByRole("button", { name: "Table of contents" });
  await controls.focus();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener(
          "drained",
          () => requestAnimationFrame(() => resolve()),
          { once: true },
        );
        window.dispatchEvent(new Event("unlock"));
      }),
  );
  await expect(controls).toBeFocused();
  await expect(
    page.locator("article").getByText("stieg", { exact: true }),
  ).toBeInViewport();
  await page.getByLabel("Lesy library").tap();
  await watchFirstFrame(page);
  await volume.tap();
  await ready(page, "Stadtlicht", "2 / 3");
});

for (const failure of ["throw", "abort"] as const)
  test(`OPEN-4 · storage ${failure} rolls back, retry adds exactly one book`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate((failure) => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name !== "books") return put.call(this, value, key);
        IDBObjectStore.prototype.put = put;
        if (failure === "throw")
          throw new DOMException("Test interrupted save", "QuotaExceededError");
        const request = put.call(this, value, key);
        request.addEventListener("success", () => this.transaction.abort());
        return request;
      };
    }, failure);
    await pick(page);
    await expect(page.getByRole("alert")).toContainText("save");
    await expect(page.getByText("Die Reise")).toHaveCount(0);
    await watchFirstFrame(page);
    await page.getByRole("button", { name: "Retry" }).tap();
    await ready(page, "Anfang", "1 / 3");
    await page.getByLabel("Lesy library").tap();
    await page.reload();
    await expect(page.getByText("Die Reise")).toHaveCount(1);
  });

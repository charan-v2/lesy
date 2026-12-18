import { test, expect } from "@playwright/test";
test("picker recovers from invalid files and identifies the second occurrence", async ({
  page,
}) => {
  await page.goto("/");
  const picker = page.locator("input");
  await picker.setInputFiles({
    name: "invalid.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from("bad"),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("Open EPUB").tap();
  await (await chooser).setFiles("public/sample.epub");
  const lights = page
    .locator("article span")
    .getByText("Licht", { exact: true });
  await lights.first().tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeHidden();
  await lights.nth(1).tap();
  await expect(dialog).toBeHidden();
  await lights.nth(1).tap();
  await expect(dialog).toContainText("[20, 25)");
  await expect(dialog.locator("p")).toHaveText("Licht");
  await page.getByText("Close").tap();
  await expect(page.locator("article")).toBeFocused();
});
test("swipes cancel holds and a last-line hold selects across pages", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText(/Read Das/).tap();
  const indicator = page.locator("footer small");
  await expect(indicator).toHaveText(/^1 \/ [2-9]/);
  const session = await page.context().newCDPSession(page);
  async function touch(
    type: "touchStart" | "touchMove" | "touchEnd",
    x = 0,
    y = 300,
  ) {
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  }
  for (const [x, n] of [
    [300, 2],
    [90, 1],
  ]) {
    await touch("touchStart", x);
    await touch("touchMove", 390 - x);
    await page.waitForTimeout(620);
    await expect(page.locator("dialog")).toBeHidden();
    await touch("touchEnd");
    await expect(indicator).toHaveText(new RegExp("^" + n + " /"));
  }
  const last = () =>
    page.locator("article span").evaluateAll((nodes) => {
      const frame = document.querySelector(".frame")!.getBoundingClientRect();
      const visible = nodes
        .map((n) => n.getBoundingClientRect())
        .filter((r) => r.left >= frame.left - 1 && r.right <= frame.right + 1);
      const r = visible.at(-1)!;
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  const pos = await last();
  await touch("touchStart", pos.x, pos.y);
  await page.waitForTimeout(650);
  await touch("touchEnd");
  await expect(page.locator("dialog p")).toHaveText(
    await page.locator("article p").nth(2).innerText(),
  );
  await page.getByText("Close").tap();
  expect(await last()).toEqual(pos);
  await page.getByLabel("Next page").tap();
  await expect(indicator).toHaveText(/^2 /);
  await page.getByLabel("Previous page").tap();
  expect(await last()).toEqual(pos);
});
test("each word fits on exactly one page on a short screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await page.getByText(/Read Das/).tap();
  await expect(page.locator("footer small")).toHaveText(/^1 \/ [2-9]/);
  const spans = page.locator("article span");
  const seen: number[] = [];
  const next = page.getByLabel("Next page");
  do {
    seen.push(
      ...(await spans.evaluateAll((nodes) => {
        const frame = document.querySelector(".frame")!.getBoundingClientRect();
        return nodes.flatMap((n, i) => {
          const r = n.getBoundingClientRect();
          return r.left >= frame.left - 1 &&
            r.right <= frame.right + 1 &&
            r.top >= frame.top - 1 &&
            r.bottom <= frame.bottom + 1
            ? [i]
            : [];
        });
      })),
    );
    if (await next.isDisabled()) break;
    await next.tap();
  } while (true);
  expect(seen).toEqual(
    Array.from({ length: await spans.count() }, (_, i) => i),
  );
});

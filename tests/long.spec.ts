import { test, expect, type Page } from "@playwright/test";
import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";

async function longBook() {
  const zip = new ZipWriter(new Uint8ArrayWriter());
  const entries = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="book.opf"/></container>',
    "book.opf":
      '<package><metadata><dc:title>Weite Wege</dc:title></metadata><manifest><item id="a" href="a.xhtml"/><item id="nav" href="nav.xhtml" properties="nav"/></manifest><spine><itemref idref="a"/></spine></package>',
    "a.xhtml":
      "<html><body>" +
      Array.from(
        { length: 9500 },
        (_, i) => '<p id="p' + i + '">Halt' + i + " am alten Bahnhof.</p>",
      ).join("") +
      "</body></html>",
    "nav.xhtml":
      '<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>' +
      Array.from(
        { length: 95 },
        (_, i) =>
          '<li><a href="a.xhtml#p' + i * 100 + '">Weg ' + i + "</a></li>",
      ).join("") +
      "</ol></nav></body></html>",
  };
  for (const [path, data] of Object.entries(entries))
    await zip.add(path, new TextReader(data));
  return Buffer.from(await zip.close());
}

// Each synthetic paragraph is a single line. Group by actual block rectangles,
// independently of the reader's stride, transform and page count calculations.
async function checkPage(page: Page) {
  const info = await page.evaluate(() => {
    const root = document.querySelector("article")!;
    const frame = root.parentElement!;
    const clip = frame.getBoundingClientRect();
    const [number, total] = document
      .querySelector("footer small")!
      .textContent.split("/")
      .map(Number);
    const columns: number[][] = [];
    const visible: number[] = [];
    let lastX = -Infinity,
      clipped = 0;
    for (const [i, block] of Array.from(root.children).entries()) {
      const r = block.getBoundingClientRect();
      if (r.left > lastX + 1) {
        columns.push([]);
        lastX = r.left;
      }
      columns.at(-1)!.push(i);
      if (r.right <= clip.left + 0.1 || r.left >= clip.right - 0.1) continue;
      visible.push(i);
      if (Math.abs(r.left - clip.left) > 0.1 || r.right > clip.right + 0.1)
        clipped++;
      for (const line of block.querySelector(".prose")!.getClientRects()) {
        if (
          line.left < clip.left - 0.1 ||
          line.right > clip.right + 0.1 ||
          line.top < clip.top - 0.1 ||
          line.bottom > clip.bottom + 0.1
        )
          clipped++;
      }
    }
    return {
      number,
      total,
      actual: columns.length,
      expected: columns[number - 1],
      visible,
      clipped,
      width: clip.width,
      scroll: frame.scrollLeft,
    };
  });
  expect(info.total).toBe(info.actual);
  expect(info.visible.length).toBeGreaterThan(0);
  expect(info.visible).toEqual(info.expected);
  expect(info.clipped).toBe(0);
  expect(info.scroll).toBe(0);
  return info;
}

test("fractional mobile frame keeps one aligned column through late jumps, turns, reopen and resize", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 395, height: 750 });
  await page.goto("/");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await picker
  ).setFiles({
    name: "long.epub",
    mimeType: "application/epub+zip",
    buffer: await longBook(),
  });
  const open = page.getByRole("button", { name: "Table of contents" });
  const opening = { timeout: 16000 };
  await expect(open).toBeVisible(opening);
  await expect(page.locator("footer small")).toHaveText(/1 \/ \d{3,}/);
  const early = await checkPage(page);
  expect(early.total).toBeGreaterThan(700);
  expect(Number.isInteger(early.width)).toBe(false);
  await page.keyboard.press("ArrowRight");
  expect((await checkPage(page)).visible[0]).toBe(early.visible.at(-1)! + 1);
  await open.tap();
  await page.getByRole("button", { name: "Weg 86", exact: true }).tap();
  const jump = await checkPage(page);
  expect(jump.number).toBeGreaterThan(700);
  expect(jump.visible).toContain(8600);
  await open.tap();
  await expect(page.locator(".toc-source")).toHaveText(
    "From EPUB · 95 entries",
  );
  await expect(page.locator(".chapters button")).toHaveCount(95);
  await expect(page.locator(".chapters [aria-current]")).toBeInViewport();
  expect((await checkPage(page)).visible).toEqual(jump.visible);
  await page.getByRole("button", { name: "Close" }).tap();
  await page.keyboard.press("ArrowRight");
  const late = await checkPage(page);
  expect(late.visible[0]).toBe(jump.visible.at(-1)! + 1);
  await page.getByRole("button", { name: "Sentence help" }).focus();
  await page.getByRole("button", { name: "Sentence help", exact: true }).tap();
  expect(
    await page.locator("article").evaluate((article) =>
      Array.from(article.querySelectorAll(".selected"))
        .map((node) => node.textContent)
        .join(""),
    ),
  ).toBe(`Halt${late.visible[0]} am alten Bahnhof.`);
  await page.getByRole("button", { name: "Close" }).tap();
  await expect(page.locator("article")).toBeFocused();
  await expect(page.locator("footer small")).toHaveText(
    late.number + " / " + late.total,
  );
  await page.getByLabel("Lesy library").tap();
  await page.reload();
  await page.getByText("Weite Wege").tap();
  await expect(page.locator("footer small")).toHaveText(
    late.number + " / " + late.total,
    opening,
  );
  expect((await checkPage(page)).visible).toEqual(late.visible);
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(page.locator("footer small")).not.toHaveText(
    late.number + " / " + late.total,
  );
  const resized = await checkPage(page);
  expect(resized.visible).toContain(late.visible[0]);
  await page.keyboard.press("ArrowLeft");
  expect((await checkPage(page)).visible.at(-1)).toBe(resized.visible[0] - 1);
  await open.tap();
  await page.getByRole("button", { name: "Weg 0", exact: true }).tap();
  expect((await checkPage(page)).number).toBe(1);
});

test("Files explains text limits without adding a partial book", async ({
  page,
}) => {
  await page.goto("/");
  const zip = new ZipWriter(new Uint8ArrayWriter());
  for (const [path, data] of Object.entries({
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="book.opf"/></container>',
    "book.opf":
      '<package><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>',
    "a.xhtml":
      "<html><body><p>" + "Ein Tag. ".repeat(56000) + "</p></body></html>",
  }))
    await zip.add(path, new TextReader(data));
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import EPUB" }).tap();
  await (
    await picker
  ).setFiles({
    name: "large.epub",
    mimeType: "application/epub+zip",
    buffer: Buffer.from(await zip.close()),
  });
  await expect(page.getByRole("alert")).toContainText("500,000 characters");
  await expect(page.locator(".volume")).toHaveCount(2);
  await expect(page.getByText("Zwei Märchen")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Imported books" }).locator(".volume"),
  ).toHaveCount(0);
  await page.getByText("Das letzte Licht").tap();
  await expect(page.locator("article")).toBeVisible();
});

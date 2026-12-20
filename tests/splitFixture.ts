import {
  ZipWriter,
  Uint8ArrayWriter,
  TextReader,
  Uint8ArrayReader,
} from "@zip.js/zip.js";

// Original EPUB 2. The first twelve NCX and printed links predate splitting.
// Physical order is deliberately different from the numbers.
export async function splitFixture(ambiguous = false) {
  const numbers = Array.from({ length: 14 }, (_, i) => i + 1);
  const order = [3, 2, 1, ...numbers.slice(3)];
  const path = (n: number) =>
    n <= 12 ? "early.html#section" + n : "part" + n + ".html";
  const xhtml = (body: string) =>
    '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="de"><head><title>Inselwege</title></head><body>' +
    body +
    "</body></html>";
  const files: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    "book.opf": `<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Inselwege</dc:title><dc:identifier id="id">urn:lesy:islands</dc:identifier><dc:language>de</dc:language></metadata><manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="icon" href="sun.png" media-type="image/png"/><item id="open" href="early.html" media-type="application/xhtml+xml"/>${numbers.map((n) => '<item id="p' + n + '" href="part' + n + '.html" media-type="application/xhtml+xml"/>').join("")}</manifest><spine toc="ncx"><itemref idref="open"/>${order.map((n) => '<itemref idref="p' + n + '"/>').join("")}</spine></package>`,
    "toc.ncx":
      '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head/><docTitle><text>Inselwege</text></docTitle><navMap>' +
      numbers
        .map(
          (n) =>
            '<navPoint id="n' +
            n +
            '" playOrder="' +
            n +
            '"><navLabel><text>Kapitel ' +
            n +
            '</text></navLabel><content src="' +
            path(n) +
            '"/></navPoint>',
        )
        .join("") +
      "</navMap></ncx>",
    "early.html": xhtml(
      '<p style="text-align:center">Im <em>Wind</em> über den Inseln.</p><p>Er stieg in den Zug ein.</p><img src="sun.png" alt="Sonne"/><p>Ein Tag am Meer.</p><h1>Contents</h1>' +
        numbers
          .map((n) => '<p><a href="' + path(n) + '">Kapitel ' + n + "</a></p>")
          .join("") +
        '<script>document.body.dataset.ran="yes"</script><img src="https://example.invalid/no.png"/><iframe src="https://example.invalid/frame"></iframe><style>@import "https://example.invalid/style";</style>',
    ),
  };
  for (const n of numbers)
    files["part" + n + ".html"] = xhtml(
      '<h1 id="island' +
        n +
        '">Kapitel ' +
        n +
        "</h1><p>Insel" +
        n +
        " lag im Licht.</p>" +
        (n === 6
          ? '<p style="page-break-before:always">Südufer</p><p>' +
            "Ein heller Tag. ".repeat(100) +
            "</p>"
          : "") +
        (ambiguous && n === 14 ? "<h1>Kapitel 1</h1>" : ""),
    );
  const zip = new ZipWriter(new Uint8ArrayWriter());
  for (const [name, body] of Object.entries(files))
    await zip.add(name, new TextReader(body), {
      level: name === "mimetype" ? 0 : 6,
    });
  // Original 36px sunset drawn from a circle and a horizon.
  await zip.add(
    "sun.png",
    new Uint8ArrayReader(
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAACQAAAAkCAYAAADhAJiYAAAAZ0lEQVR4nO3VwQ3AIAwEQQrKgzpoIgWlP9qBDoCAwSexK91/5I9DoFvKXyytSSCO4mYx5qhViCnMGrOE2oWZRkmBdmN+oU5hhlGAlDBdFCBAgK4DeaCaGEBqH38I497zpqI073sQEVWKJSTrYJeHFgAAAABJRU5ErkJggg==",
        "base64",
      ),
    ),
  );
  return Buffer.from(await zip.close());
}

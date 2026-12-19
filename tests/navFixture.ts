import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";

export async function navFixture(
  kind:
    | "breaks"
    | "preface"
    | "both"
    | "ncx"
    | "missing"
    | "malformed"
    | "invalid"
    | "nav" = "nav",
) {
  const zip = new ZipWriter(new Uint8ArrayWriter());
  const bad = [
    "https://example.invalid",
    "//outside.invalid",
    "javascript:alert(1)",
    "../a.xhtml#gone",
    "../b.xhtml#%zz",
    "../other.xhtml",
  ];
  const nav =
    '<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="landmarks"><a href="../a.xhtml">Ignored</a></nav><nav epub:type="toc"><ol><li><a href="../a.xhtml">Der <em>Beginn</em></a><ol><li><a href="../a.xhtml#sp%C3%A4t">Später</a></li></ol></li><li><a href="../b.xhtml#start">Am Hafen</a></li>' +
    bad.map((h) => '<li><a href="' + h + '">Invalid</a></li>').join("") +
    "</ol></nav></body></html>";
  const ncx =
    '<ncx><navMap><navPoint><navLabel><text>Teil eins</text></navLabel><content src="a.xhtml"/><navPoint><navLabel><text>Abschnitt</text></navLabel><content src="a.xhtml#spät"/></navPoint></navPoint><navPoint><navLabel><text>Teil zwei</text></navLabel><content src="b.xhtml#start"/></navPoint></navMap></ncx>';
  const entries: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="OPS/book.opf"/></container>',
    "OPS/book.opf":
      '<package><metadata><dc:title>Die Reise</dc:title></metadata><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/><item id="nav" href="aux/nav.xhtml" properties="nav scripted"/><item id="n" href="contents.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="n"><itemref idref="a"/><itemref idref="b"/></spine></package>',
    "OPS/a.xhtml":
      "<html><body><h1>Anfang</h1><p>Er stieg in den Zug ein.</p><p>" +
      "Der Wind wehte leise. ".repeat(34) +
      '<span id="spät">Sternenlicht</span> am Horizont. ' +
      "Das Schiff kam näher. ".repeat(36) +
      "</p></body></html>",
    "OPS/b.xhtml":
      '<html><body><section id="start"><h1>Hafen</h1><p>Endlich da.</p></section></body></html>',
  };
  if (kind === "breaks") {
    entries["OPS/a.xhtml"] =
      '<html><body><h1>Anfang</h1><p id="credit">Impressum</p><h2 id="part">Innenhof</h2><p>Der Abend kam.</p><h1 id="second">Stadtlicht</h1><p>Alles war still.</p><h2>Nebenweg</h2><p>Wir blieben.</p></body></html>';
    entries["OPS/aux/nav.xhtml"] =
      '<nav epub:type="toc"><ol><li><a href="../a.xhtml">Eins</a></li><li><a href="../a.xhtml#credit">Impressum</a><ol><li><a href="../a.xhtml#part">Innenhof</a></li></ol></li><li><a href="../a.xhtml#second">Zwei</a></li><li><a href="../a.xhtml#second">Wiederholung</a></li><li><a href="../b.xhtml">Drei</a></li></ol></nav>';
  } else if (kind === "preface") {
    entries["OPS/book.opf"] = entries["OPS/book.opf"].replace(
      "Die Reise",
      "Die Reise durch die leisen Straßen der alten Hafenstadt",
    );
    entries["OPS/aux/nav.xhtml"] =
      '<nav epub:type="toc"><a href="../a.xhtml#spät">Unter dem Sternenhimmel am Ende der langen Reise</a></nav>';
  } else if (kind !== "missing")
    entries["OPS/aux/nav.xhtml"] =
      kind === "invalid"
        ? '<nav epub:type="toc"><a href="junk">Bad</a></nav>'
        : kind === "nav" || kind === "both"
          ? nav
          : "<broken>";
  if (kind === "ncx" || kind === "both") entries["OPS/contents.ncx"] = ncx;
  for (const [path, data] of Object.entries(entries))
    await zip.add(path, new TextReader(data));
  return new Blob([await zip.close()]);
}

// Many destinations in one resource, with the final two links using plain IDs.
export async function chapterFixture(
  kind: "short-nav" | "aliases" | "markers" | "split",
  edition = "A",
  count = 15,
) {
  const zip = new ZipWriter(new Uint8ArrayWriter());
  const chapters = Array.from({ length: count }, (_, i) => i + 1);
  const href = (i: number) =>
    "Text/Gr%C3%BCn%20und%20Blau.xhtml#spr%C3%BCnge" + i;
  function marker(i: number) {
    const id = "sprünge" + i;
    if (i > 13 || (kind !== "aliases" && kind !== "markers"))
      return '<section id="' + id + '"></section>';
    if (kind === "aliases")
      return '<a id="other' + i + '" name="' + id + '"></a>';
    return i % 2
      ? '<span id="' + id + '" hidden="hidden"/>'
      : '<svg id="' + id + '"><text>Ignored</text></svg>';
  }
  const headings = chapters
    .map(
      (i) =>
        "<div>" +
        marker(i) +
        "<p>Station" +
        i +
        "</p><p>" +
        "Ein Weg durch den Wald. ".repeat(26) +
        "</p></div>",
    )
    .join("");
  const nav = chapters
    .filter((i) =>
      kind === "short-nav" ? i > 13 : kind === "split" ? i > 7 : true,
    )
    .map(
      (i) =>
        '<li><a href="../' +
        href(i) +
        '"><span>Ort <em>' +
        i +
        "</em></span></a></li>",
    )
    .join("");
  const ncx = chapters
    .filter((i) => kind !== "split" || i <= 9)
    .map(
      (i) =>
        "<navPoint><navLabel><text>Ort " +
        i +
        '</text></navLabel><content src="' +
        href(i) +
        '"/></navPoint>',
    )
    .join("");
  const entries: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="OPS/book.opf"/></container>',
    "OPS/book.opf":
      '<package><metadata><dc:title>Fernwege</dc:title></metadata><manifest><item id="prose" href="Text/Gr%C3%BCn%20und%20Blau.xhtml"/><item id="nav" properties="nav" href="Aux/index.xhtml"/><item id="toc" href="book.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="toc"><itemref idref="prose"/></spine></package>',
    "OPS/Text/Grün und Blau.xhtml":
      "<html><body>" +
      headings +
      "<p>Fassung " +
      edition +
      "</p></body></html>",
    "OPS/Aux/index.xhtml":
      '<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>' +
      nav +
      '<li><a href="../Text/Gr%C3%BCn%20und%20Blau.xhtml#missing">Broken</a></li><li><a href="https://outside.invalid/">External</a></li></ol></nav></body></html>',
  };
  if (kind === "short-nav" || kind === "split")
    entries["OPS/book.ncx"] =
      "<ncx><navMap>" +
      ncx +
      '<navPoint><navLabel><text>Broken</text></navLabel><content src="missing.xhtml"/></navPoint></navMap></ncx>';
  for (const [path, data] of Object.entries(entries))
    await zip.add(path, new TextReader(data));
  return new Blob([await zip.close()]);
}

import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";

export async function navFixture(
  kind: "both" | "ncx" | "missing" | "malformed" | "invalid" | "nav" = "nav",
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
  if (kind !== "missing")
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

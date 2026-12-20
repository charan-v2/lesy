import { ZipWriter, Uint8ArrayWriter, TextReader } from "@zip.js/zip.js";

// Original converted EPUB. Opening titles span three or four ordinary blocks.
// Every early address is stale. Only the final two named anchors still work.
export async function convertedFixture(
  kind:
    | "normal"
    | "intact"
    | "separate"
    | "shared"
    | "semantic"
    | "exact"
    | "duplicate"
    | "unbracketed"
    | "switched"
    | "mismatch"
    | "untitled"
    | "one-anchor"
    | "ambiguous-swap"
    | "extra-change"
    | "stale"
    | "first-swap" = "normal",
  continuation?:
    | "numbered"
    | "prefix"
    | "gaps"
    | "skipped"
    | "missing"
    | "repeated"
    | "decimal"
    | "competing"
    | "prose"
    | "long"
    | "third"
    | "heading"
    | "section"
    | "link"
    | "anchor"
    | "page"
    | "spine",
) {
  const nums = Array.from({ length: 14 }, (_, i) => i + 1);
  const bodies = nums.map((n) => "bay" + n);
  if (kind === "switched") [bodies[0], bodies[1]] = [bodies[1], bodies[0]];
  const order = [
    "lead",
    "map",
    "credits",
    "foreword",
    ...bodies,
    "list",
    "notes",
    "end",
  ];
  const fragment = (n: number) => "pier" + String(n).padStart(2, "0");
  const dest = (n: number) =>
    (n <= 12 && kind !== "intact" ? "lead" : "bay" + n) + ".htm#" + fragment(n);
  const names =
    "Silber Bernstein Moos Kupfer Glas Muscheln Kalk Leinen Schiefer Papier Basalt Marmor Wachs Gold".split(
      " ",
    );
  const label = (n: number) =>
    "Bei der Brücke aus " + names[n - 1] + " leuchten helle Laternen";
  const entry = (n: number, prefix = n + ". ") =>
    "<p><span>" +
    prefix +
    '</span><span><a href="' +
    (kind === "stale" && n < 13 ? "lead.htm#old" + n : dest(n)) +
    '"><span>Bei der </span>Brücke aus ' +
    (kind === "mismatch" && n === 4 ? "Eis" : names[n - 1]) +
    " leuchten <b>helle</b> Laternen</a></span></p>";
  const chapters = nums
    .map(
      (n) =>
        '<navPoint id="k' +
        n +
        '"><navLabel><text>' +
        label(n) +
        '</text></navLabel><content src="' +
        dest(n) +
        '"/></navPoint>',
    )
    .join("");
  function numberedEntry(n: number) {
    if (!continuation) return entry(n);
    let ordinal = n;
    if (n === 7 && continuation === "skipped") ordinal++;
    if (n === 7 && continuation === "repeated") ordinal--;
    let prefix =
      continuation === "missing" && n === 14
        ? ""
        : continuation === "gaps"
          ? "Kapitel " + ordinal + " • "
          : ordinal + ". Kapitel • ";
    if (n === 12 && continuation === "decimal") prefix = "1.2 Kapitel • ";
    if (n === 7 && continuation === "competing")
      prefix = '<a href="notes.htm">7</a>. Kapitel • ';
    if (n === 7 && continuation === "prose") prefix = "Hier lesen wir ";
    const linked = entry(n, prefix);
    if (n === 14 || continuation === "prefix") return linked;
    const line = "<p><span>Zwischen den Wellen</span></p>";
    if (n === 6) {
      if (continuation === "long")
        return linked + "<p>" + "Weiter am Wasser. ".repeat(10) + "</p>";
      if (continuation === "third") return linked + line.repeat(3);
      if (continuation === "heading") return linked + "<h2>Teil zwei</h2>";
      if (continuation === "section")
        return linked + "<section><p>Zwischen den Wellen</p></section>";
      if (continuation === "anchor")
        return linked + '<p><a name="other"></a>Teil zwei</p>';
      if (continuation === "link")
        return linked + '<p><a href="notes.htm">Anmerkung</a></p>';
      if (continuation === "page")
        return linked + '<p style="break-before:page">Teil zwei</p>';
    }
    return linked + line.repeat([1, 2, 6, 13].includes(n) ? 2 : 1);
  }
  const start = (n: number) => {
    const anchor =
      (n > 12 || kind === "intact") && !(kind === "one-anchor" && n === 13)
        ? '<a name="' + fragment(n) + '"></a>'
        : "";
    const change =
      (kind === "first-swap" ? n === 1 : n === 4 && kind !== "exact") ||
      (kind === "unbracketed" && n === 3);
    const tail = change ? "helle leuchten" : "leuchten helle";
    return (
      anchor +
      "<p>BEI DER</p><p>Bru&#x308;cke aus</p><p><em>" +
      names[n - 1] +
      "</em> " +
      tail +
      (n % 2 ? "</p><p>" : "<br/>") +
      (kind === "extra-change" && n === 4 ? "Lichter" : "Laternen") +
      "</p>" +
      (n % 2 ? "" : "<p>Am frühen Morgen</p>")
    );
  };
  const files: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfile full-path="harbour.opf"/></container>',
    "harbour.opf":
      '<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Hafenlicht</dc:title></metadata><manifest><item id="toc" href="n.ncx" media-type="application/x-dtbncx+xml"/>' +
      order
        .map(
          (id) =>
            '<item id="' +
            id +
            '" href="' +
            id +
            '.htm" media-type="application/xhtml+xml"/>',
        )
        .join("") +
      '</manifest><spine toc="toc">' +
      order.map((id) => '<itemref idref="' + id + '"/>').join("") +
      "</spine></package>",
    "n.ncx": "<ncx><navMap>" + chapters + "</navMap></ncx>",
  };
  for (const id of order) {
    const n = Number(id.slice(3));
    let html = "<p>Am Wasser.</p>";
    if (id === "list")
      html =
        (kind === "untitled" ? "" : "<p>Inhalt</p>") +
        nums
          .slice(0, continuation === "spine" ? 7 : 14)
          .map(numberedEntry)
          .join("");
    if (id === "notes" && continuation === "spine")
      html = nums.slice(7).map(numberedEntry).join("");
    if (id.startsWith("bay"))
      html =
        start(n) +
        "<p>Boje" +
        n +
        " tanzte. " +
        "Am Kai schaukelte ein Boot neben dem nächsten. ".repeat(6) +
        "</p>";
    if (kind === "duplicate" && id === "notes") html = start(3);
    if (kind === "ambiguous-swap" && id === "notes") html = start(4);
    if (["intact", "separate", "shared", "semantic"].includes(kind)) {
      const list =
        (kind === "shared" ? '<p style="page-break-before: always">' : "<p>") +
        "Wegweiser</p>" +
        nums.map((n) => entry(n)).join("");
      if (id === "bay14")
        html =
          start(14) +
          "<p>Abendrot</p>" +
          (kind === "shared"
            ? list
            : kind === "semantic"
              ? '<section role="doc-toc">' + list + "</section>"
              : "");
      if (id === "list")
        html =
          kind === "separate" || kind === "intact"
            ? list
            : "<p>Hinter dem Hafen.</p>";
    }
    files[id + ".htm"] =
      '<html xmlns="http://www.w3.org/1999/xhtml"><body>' +
      html +
      "</body></html>";
  }
  const zip = new ZipWriter(new Uint8ArrayWriter());
  for (const [name, body] of Object.entries(files))
    await zip.add(name, new TextReader(body), {
      level: name === "mimetype" ? 0 : 6,
    });
  return Buffer.from(await zip.close());
}

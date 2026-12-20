import { ZipWriter, TextReader, Uint8ArrayWriter } from "@zip.js/zip.js";

// Small, original books with the printed contents in or beside a chapter.
export async function printedFixture(
  kind: "same" | "separate" | "guide" | "plain" | "landmark" | "nav" = "same",
) {
  const same = kind === "same";
  const url = (id: string) => (same ? "" : "story.xhtml") + "#" + id;
  const link = (id: string, label: string) =>
    '<a href="' + url(id) + '">' + label + "</a>";
  const shell = (text: string) =>
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Flusswege</title></head><body>' +
    text +
    "</body></html>";
  const signposted = kind === "guide" || kind === "landmark" || kind === "nav";
  const opening = '<p id="note">Ein Boot wartet am Ufer.</p>';
  const prose =
    '<h1 id="first">Fährhaus</h1><p>Der Weg folgt dem Fluss.</p><p>' +
    "Ein Rad rollt vorbei. ".repeat(90) +
    '<span id="spät">Sommerregen</span> fiel.</p><h1 id="last">Deich</h1><p>Das Meer war nah. <a href="#first">Ein Rückblick</a></p>';
  const items =
    kind === "plain"
      ? "<p>Redaktion</p><p>Fährhaus</p><p>Deich</p><p>Echo</p>"
      : '<p><a href="opening.xhtml#note">Vorspiel</a></p><p>' +
        link("first", "Zur <em>Fähre</em>") +
        "</p><p>" +
        link("sp%C3%A4t", "Am Steg") +
        " · " +
        link("last", "Deich") +
        '</p><p><a href="https://example.invalid/">Fährhaus</a></p><p>' +
        link("missing", "Fehlt") +
        "</p>";
  const heading = signposted ? "Wegweiser" : "Contents";
  const list =
    kind === "nav"
      ? '<nav epub:type="toc"><h1>Wegweiser</h1>' + items + "</nav>"
      : '<section id="index"' +
        (kind === "separate" ? ' role="doc-toc"' : "") +
        "><h1>" +
        heading +
        "</h1>" +
        items +
        "</section>";
  const printed =
    list +
    (kind === "nav" || kind === "separate"
      ? "<p>Ein Hinweis " + link("last", "zur Reise") + "</p>"
      : "");
  const index = [
    ["opening.xhtml#note", "Vorspiel"],
    ...(signposted
      ? []
      : [[(same ? "story" : "index") + ".xhtml#index", "Contents"]]),
    ["story.xhtml#first", "Fährhaus"],
    ["story.xhtml#sp%C3%A4t", "Sommerregen"],
    ["story.xhtml#last", "Deich"],
    ["story.xhtml#last", "Echo"],
    ["story.xhtml#first", "Echo"],
  ];
  const files: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml":
      '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
    "OPS/book.opf":
      '<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Flusswege</dc:title></metadata><manifest><item id="o" href="opening.xhtml"/><item id="i" href="index.xhtml"/><item id="s" href="story.xhtml"/><item id="n" href="nav.xhtml" properties="nav"/></manifest><spine><itemref idref="o"/>' +
      (same ? "" : '<itemref idref="i"/>') +
      '<itemref idref="s"/></spine>' +
      (kind === "guide"
        ? '<guide><reference type="toc" href="index.xhtml#index"/></guide>'
        : "") +
      "</package>",
    "OPS/opening.xhtml": shell(opening),
    "OPS/story.xhtml": shell(
      (same ? "<p>Ein leiser Gruß.</p>" + printed : "") + prose,
    ),
    "OPS/index.xhtml": shell(printed),
    "OPS/nav.xhtml": shell(
      '<nav epub:type="toc"><ol>' +
        index
          .map(
            ([href, label]) =>
              '<li><a href="' + href + '">' + label + "</a></li>",
          )
          .join("") +
        "</ol></nav>" +
        (kind === "landmark"
          ? '<nav epub:type="landmarks"><a epub:type="toc" href="index.xhtml#index">Übersicht</a></nav>'
          : ""),
    ),
  };
  const zip = new ZipWriter(new Uint8ArrayWriter());
  for (const [name, value] of Object.entries(files))
    await zip.add(name, new TextReader(value), {
      level: name === "mimetype" ? 0 : 6,
    });
  return Buffer.from(await zip.close());
}

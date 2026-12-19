import { SaxesParser } from "saxes";

export const dc = "http://purl.org/dc/elements/1.1/";
export const epub = "http://www.idpf.org/2007/ops";

// XHTML 1.x uses named characters that bare XML does not define. Supply
// Latin-1 and common typography locally, never fetching or interpreting a DTD.
const latin1 = `nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr
deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest
Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml
ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig
agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml
eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml`;
const characters = {
  ...Object.fromEntries(
    latin1.split(/\s+/).map((name, i) => [name, String.fromCharCode(160 + i)]),
  ),
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  sbquo: "‚",
  ldquo: "“",
  rdquo: "”",
  bdquo: "„",
  lsaquo: "‹",
  rsaquo: "›",
  bull: "•",
  dagger: "†",
  Dagger: "‡",
  euro: "€",
  trade: "™",
  ensp: "\u2002",
  emsp: "\u2003",
  thinsp: "\u2009",
};

export function epubXml() {
  const parser = new SaxesParser({
    xmlns: true,
    // Some old packages omit declarations for the conventional prefixes.
    additionalNamespaces: { dc, epub },
    resolvePrefix: (prefix: string) =>
      prefix ? "urn:unbound:" + prefix : undefined,
  });
  parser.on("doctype", (declaration) => {
    if (/^\s*html\s+PUBLIC\s+["']-\/\/W3C\/\/DTD XHTML 1\./i.test(declaration))
      Object.assign(parser.ENTITIES, characters);
  });
  return parser;
}

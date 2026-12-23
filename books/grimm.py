"""Rebuild the two public-domain Grimm texts offline with Python 3.

Sources, revision IDs, contributor credits and license are in the colophon
below. Preserve them in any redistributed edition. No images or modern notes.
"""
from pathlib import Path
from zipfile import ZipFile, ZipInfo

title = "Zwei Märchen"
stories = {
    "wichtel": ("Die Wichtelmänner · Drittes Märchen", """
<p>Einer Mutter war ihr Kind von den Wichtelmännern aus der Wiege geholt, und ein Wechselbalg mit dickem Kopf und starren Augen hineingelegt, der nichts als essen und trinken wollte. In ihrer Noth gieng sie zu ihrer Nachbarin und fragte sie um Rath. Die Nachbarin sagte sie sollte den Wechselbalg in die Küche tragen, auf den Herd setzen, Feuer anmachen und in zwei Eierschalen Wasser kochen: das bringe den Wechselbalg zum Lachen, und wenn er lache, dann sei es aus mit ihm.</p>
<p>Die Frau that alles wie die Nachbarin gesagt hatte. Wie sie die Eierschalen mit Wasser über das Feuer setzte, sprach der Klotzkopf</p>
<p>„nun bin ich so alt<br/>wie der Westerwald,<br/>und hab nicht gesehen daß jemand in Schalen kocht.“</p>
<p>Und fieng an darüber zu lachen. Indem er lachte kam auf einmal eine Menge von Wichtelmännerchen, die brachten das rechte Kind, setzten es auf den Herd und nahmen den Wechselbalg wieder mit fort.</p>"""),
    "fuchs": ("Der Fuchs und die Gänse", """
<p>Der Fuchs kam einmal auf eine Wiese, wo eine Herde schöner fetter Gänse saß, da lachte er und sprach „ich komme ja wie gerufen, ihr sitzt hübsch beisammen, so kann ich eine nach der andern auffressen.“ Die Gänse gackerten vor Schrecken, sprangen auf, fiengen an zu jammern und kläglich um ihr Leben zu bitten.</p>
<p>Der Fuchs aber wollte auf nichts hören und sprach „da ist keine Gnade, ihr müßt sterben.“ Endlich nahm sich eine das Herz und sagte „sollen wir armen Gänse doch einmal unser jung frisch Leben lassen, so erzeige uns die einzige Gnade und erlaub uns noch ein Gebet, damit wir nicht in unsern Sünden sterben: hernach wollen wir uns auch in eine Reihe stellen, damit du dir immer die fetteste aussuchen kannst.“ „Ja,“ sagte der Fuchs, „das ist billig, und ist eine fromme Bitte: betet, ich will so lange warten.“ Also fieng die erste ein recht langes Gebet an, immer „ga! ga!“ und weil sie gar nicht aufhören wollte, wartete die zweite nicht, bis die Reihe an sie kam, sondern fieng auch an „ga! ga!“ Die dritte und vierte folgte ihr, und bald gackerten sie alle zusammen.</p>
<p>(Und wenn sie ausgebetet haben, soll das Märchen weiter erzählt werden, sie beten aber alleweile noch immer fort.)</p>"""),
    "quellen": ("Quellen und Lizenz", """
<p>Jacob und Wilhelm Grimm, <a href="https://de.wikisource.org/w/index.php?oldid=1624908&amp;title=Kinder-_und_Haus-M%C3%A4rchen_Band_1_(1857)">Kinder- und Haus-Märchen</a>, Band 1, 7. Auflage. Göttingen, Dieterich, 1857.</p>
<p><a href="https://de.wikisource.org/w/index.php?oldid=3580744&amp;title=Die_Wichtelm%C3%A4nner_(1857)">Nr. 39, Die Wichtelmänner</a>, nur das dritte Märchen, <a href="https://de.wikisource.org/w/index.php?oldid=2882805&amp;title=Seite:Kinder_und_Hausm%C3%A4rchen_(Grimm)_1857_I_208.jpg">Seite 208</a>.</p>
<p><a href="https://de.wikisource.org/w/index.php?oldid=3433621&amp;title=Der_Fuchs_und_die_G%C3%A4nse_(1857)">Nr. 86, Der Fuchs und die Gänse</a>, <a href="https://de.wikisource.org/w/index.php?oldid=2883022&amp;title=Seite:Kinder_und_Hausm%C3%A4rchen_(Grimm)_1857_I_431.jpg">Seite 431</a>.</p>
<p>Die Originaltexte sind gemeinfrei. Transkription und Korrektur durch die Mitwirkenden der deutschsprachigen Wikisource. Auswahl, Überschriften, Absatzgestaltung und Navigation für Lesy. Ohne Abbildungen und Anmerkungen.</p>
<p>Diese EPUB-Ausgabe einschließlich etwaiger geschützter redaktioneller Beiträge steht unter <a href="https://creativecommons.org/licenses/by-sa/2.0/de/">Creative Commons Namensnennung – Weitergabe unter gleichen Bedingungen 2.0 Deutschland</a>. Die Gemeinfreiheit der Originaltexte bleibt unberührt.</p>"""),
}
links = "\n".join(f'<li><a href="{key}.xhtml#{key}">{label}</a></li>'
                  for key, (label, _) in stories.items())
nav = f"""<nav epub:type="toc" id="inhalt">
<h1>Inhalt</h1><ol>{links}</ol></nav>"""
chapters = {"inhalt": ("Inhalt", nav)}
for key, (label, text) in stories.items():
    chapters[key] = (label, f'<section id="{key}"><h1>{label}</h1>{text}</section>')

container = """<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>"""
items = []
for key in chapters:
    prop = ' properties="nav"' if key == "inhalt" else ""
    items.append(f'<item id="{key}" href="{key}.xhtml" media-type="application/xhtml+xml"{prop}/>')
spine = "".join(f'<itemref idref="{key}"/>' for key in chapters)
package = f"""<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="de">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:42302d4a-6521-4b44-b094-b0397e3b0fa1</dc:identifier>
<dc:title>{title}</dc:title><dc:language>de</dc:language>
<dc:creator>Jacob Grimm</dc:creator><dc:creator>Wilhelm Grimm</dc:creator>
<dc:contributor>Mitwirkende der deutschsprachigen Wikisource</dc:contributor>
<dc:source>https://de.wikisource.org/w/index.php?oldid=1624908&amp;title=Kinder-_und_Haus-M%C3%A4rchen_Band_1_(1857)</dc:source>
<dc:rights>Gemeinfreie Originaltexte. EPUB: https://creativecommons.org/licenses/by-sa/2.0/de/</dc:rights>
<meta property="dcterms:modified">2026-12-21T00:00:00Z</meta>
</metadata>
<manifest>{''.join(items)}</manifest><spine>{spine}</spine></package>"""

with ZipFile(Path(__file__).resolve().parents[1] / "public/grimm.epub", "w") as out:
    # Fixed ZIP headers and stored entries keep rebuilds byte-identical.
    out.writestr(ZipInfo("mimetype"), "application/epub+zip")
    out.writestr(ZipInfo("META-INF/container.xml"), container)
    out.writestr(ZipInfo("book.opf"), package)
    for key, (label, body) in chapters.items():
        out.writestr(ZipInfo(key + ".xhtml"), f"""<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="de" xml:lang="de">
<head><title>{label}</title></head><body>{body}</body></html>""")

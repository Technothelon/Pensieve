#!/usr/bin/env python3
"""Prepare an iBooks-style enhanced epub for the library reader.

Usage: prepare_book.py <book.epub> [library_dir] [fonts_dir]

Produces <library_dir>/books/<id>/ containing the unpacked book with:
  - fonts deobfuscated (Apple SHA-1 variant, falling back to IDPF)
  - missing @font-face targets filled in from fonts_dir (same basename)
  - widget touch detection patched for Android
  - Apple debug-script tags stripped
  - cover.jpg + meta.json (title, author)
and updates <library_dir>/books/list.json.
Also emits an importable converted epub under <library_dir>/converted/,
then validates it (single STORED mimetype first, OPF parses, every
spine/manifest href resolves). Exits non-zero when validation fails.

Everything is built in a temporary folder beside the library's books and
checked first. Only a book that passes replaces an earlier conversion of
the same title, so a failed run leaves the old book, its converted epub
and list.json as they were. An archive entry that would land outside the
book's folder (an absolute path or "..") stops the conversion.
"""
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import unquote

MARGIN_NOTE = "prepared by prepare_book.py"

FONT_MEDIA = {".ttf": "application/x-font-ttf", ".otf": "application/x-font-otf",
              ".woff": "font/woff", ".woff2": "font/woff2"}
# Designed index treatment, injected into the Apple Table of Contents
# page's own stylesheet (not the app): the publisher's giant display
# type becomes a centered number/title rhythm. Scoped to p.s1/s2/s4,
# which on index pages are title/spacer/entries. !important throughout:
# the reader app layers its own !important chapter rules on top.
TOC_DESIGN_CSS = """
/* Pensieve index design (converter-injected): centered number + title
 * rhythm with tight page margins, replacing the giant display type. */
html body{margin-left:2% !important;margin-right:2% !important;}
body > p.s1{text-align:center !important;text-indent:0 !important;font-family:"HarryPotterFawkes-Regular",Georgia,serif !important;font-size:2.4rem !important;line-height:1.25 !important;margin:0 0 1.2em !important;}
body > p.s2{display:none !important;}
body > p.s4{text-align:center !important;text-indent:0 !important;margin:0 0 1.8em !important;font-size:1.3rem !important;}
body > p.s4 > span:first-child{display:block !important;font-family:"HarryPotterFawkes-Regular",Georgia,serif !important;font-size:1.1em !important;letter-spacing:.35em !important;color:#C8CACB !important;margin-bottom:.5em !important;text-align:center !important;}
body > p.s4 a{display:inline !important;font-family:"HarryPotterFawkes-Regular",Georgia,serif !important;font-size:1.5em !important;line-height:1.3 !important;}
"""
# Files that are never useful inside the converted book. signatures.xml is
# dropped deliberately: its hashes cover the pre-patch bytes, so keeping it
# would ship a manifest that disagrees with the content.
JUNK_NAMES = {".DS_Store", "Thumbs.db"}
JUNK_PATHS = {"META-INF/signatures.xml"}

def parse_opf(data: bytes):
    ns = {"opf": "http://www.idpf.org/2007/opf", "dc": "http://purl.org/dc/elements/1.1/"}
    root = ET.fromstring(data)
    uid = root.get("unique-identifier", "uid")
    title = author = identifier = ""
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag == "title" and not title:
            title = (el.text or "").strip()
        elif tag == "creator" and not author:
            author = (el.text or "").strip()
        elif tag == "identifier" and el.get("id") == uid:
            identifier = (el.text or "").strip()
    return title, author, identifier

def try_deobfuscate(data: bytes, key: bytes) -> bytes:
    out = bytearray(data)
    for i in range(min(1040, len(out))):
        out[i] ^= key[i % len(key)]
    return bytes(out)

def valid_font(d: bytes) -> bool:
    return d[:4] in (b"\x00\x01\x00\x00", b"OTTO", b"true", b"ttcf")

def slugify(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:40] or "book"

class UnsafePath(Exception):
    pass

def inside(root: Path, name: str) -> Path:
    """Where archive path `name` goes under `root`; UnsafePath if it would land outside."""
    if not name or name.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", name) or ".." in re.split(r"[/\\]", name):
        raise UnsafePath(name)
    dest = (root / name).resolve()
    try:
        dest.relative_to(root.resolve())
    except ValueError:
        raise UnsafePath(name)
    return dest

def replace_dir(new: Path, final: Path):
    """Put `new` where `final` is, keeping the old folder until the swap has worked."""
    old = None
    if final.exists():
        old = Path(tempfile.mkdtemp(prefix=f".{final.name}-old-", dir=final.parent))
        old.rmdir()
        final.rename(old)
    try:
        new.rename(final)
    except BaseException:
        if old is not None:
            old.rename(final)
        raise
    if old is not None:
        shutil.rmtree(old, ignore_errors=True)

def write_atomic(path: Path, text: str):
    fd, tmp = tempfile.mkstemp(prefix=f".{path.name}-", dir=path.parent)
    try:
        with os.fdopen(fd, "w") as f:
            f.write(text)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise

def main():
    epub = Path(sys.argv[1]).expanduser().resolve()
    library = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else \
        Path(__file__).resolve().parent.parent / "HP-Library"
    fonts_dir = Path(sys.argv[3]).expanduser().resolve() if len(sys.argv) > 3 else None
    if fonts_dir and not fonts_dir.is_dir():
        print(f"fonts dir not found: {fonts_dir}", file=sys.stderr)
        return 1
    books_dir = library / "books"
    books_dir.mkdir(parents=True, exist_ok=True)

    zf = zipfile.ZipFile(epub)

    # locate the opf via the container
    container = zf.read("META-INF/container.xml").decode()
    opf_path = re.search(r'full-path="([^"]+)"', container).group(1)
    opf_bytes = zf.read(opf_path)
    title, author, identifier = parse_opf(opf_bytes)
    book_id = slugify(title)
    final = books_dir / book_id
    conv = library / "converted"
    conv.mkdir(exist_ok=True)
    epub_out = conv / (book_id + ".epub")
    # Built here and checked; moved into place only if it passes.
    out = Path(tempfile.mkdtemp(prefix=f".{book_id}-new-", dir=books_dir))
    fd, tmp_name = tempfile.mkstemp(prefix=f".{book_id}-", suffix=".epub", dir=conv)
    os.close(fd)
    epub_tmp = Path(tmp_name)
    try:
        code = convert(zf, epub, fonts_dir, opf_path, opf_bytes, title, author, identifier,
                       book_id, out, epub_tmp)
        if code:
            print(f"    nothing replaced: books/{book_id} and converted/{book_id}.epub are as they were",
                  file=sys.stderr)
            return code
        if final.exists():
            print(f"book '{book_id}' already exists in library; replacing")
        replace_dir(out, final)
        os.replace(epub_tmp, epub_out)
        meta = json.loads((final / "meta.json").read_text())
        index_path = books_dir / "list.json"
        index = json.loads(index_path.read_text()) if index_path.exists() else []
        index = [b for b in index if b["id"] != book_id]
        index.append({"id": book_id, "title": meta["title"], "author": meta["author"],
                      "cover": f"books/{book_id}/cover.jpg" if meta["cover"] else None})
        write_atomic(index_path, json.dumps(index, indent=2))
        print(f"    converted epub: {epub_out}")
        print("    validation passed")
        return 0
    except UnsafePath as e:
        print(f"UNSAFE PATH in archive: {e} (it would be written outside the book's folder)", file=sys.stderr)
        print(f"    nothing replaced: books/{book_id} and converted/{book_id}.epub are as they were",
              file=sys.stderr)
        return 1
    finally:
        if out.exists():
            shutil.rmtree(out, ignore_errors=True)
        epub_tmp.unlink(missing_ok=True)

def convert(zf, epub, fonts_dir, opf_path, opf_bytes, title, author, identifier, book_id, out, epub_out):
    """Unpacks and prepares the book into `out` and writes the converted epub to `epub_out`. 0 if it validates."""
    inside(out, opf_path)

    # encryption map (opf-relative, URL-decoded: iBooks ships %20-style URIs)
    enc_map = {}
    try:
        enc = zf.read("META-INF/encryption.xml").decode()
        opf_parent = str(Path(opf_path).parent).replace("\\", "/")
        for uri in re.findall(r'CipherReference URI="([^"]+)"', enc):
            uri = unquote(uri)
            rel = uri[len(opf_parent) + 1:] if uri.startswith(opf_parent + "/") else uri
            enc_map[rel] = uri
    except KeyError:
        pass

    keys = []
    if identifier:
        keys.append(("apple-sha1", hashlib.sha1(identifier.encode()).digest()))
        try:
            keys.append(("idpf", bytes.fromhex(identifier.replace("-", ""))[::-1]))
        except ValueError:
            pass

    n_deob = 0
    n_touch = n_apb = n_dbg = n_gate = 0
    opf_parent = str(Path(opf_path).parent).replace("\\", "/")
    for name in zf.namelist():
        if name.endswith("/"):
            continue
        if Path(name).name in JUNK_NAMES or name in JUNK_PATHS:
            continue
        dest = inside(out, name)
        dest.parent.mkdir(parents=True, exist_ok=True)
        data = zf.read(name)

        rel = name[len(opf_parent) + 1:] if name.startswith(opf_parent + "/") else name
        if rel in enc_map:  # obfuscated font
            for label, key in keys:
                cand = try_deobfuscate(data, key)
                if valid_font(cand):
                    data, n_deob = cand, n_deob + 1
                    print(f"  font deobfuscated ({label}): {name}")
                    break
            else:
                print(f"  WARNING: could not deobfuscate {name}")

        # widget patches: modern touch detection + strip debug scripts +
        # neutralise the apb:/// iBooks bridge navigations
        if name.endswith(".js") and b"createTouch" in data:
            data = data.replace(b"'createTouch' in document", b"'ontouchstart' in window")
            n_touch += 1
        if name.endswith(".js") and b"apb:///" in data:
            data = data.replace(b"window.location = 'apb", b"window.__apb = 'apb")
            n_apb += 1
        if name.endswith(".html") and b"10.2.1.16:8080" in data:
            data = b"\n".join(l for l in data.split(b"\n") if b"10.2.1.16:8080" not in l)
            n_dbg += 1
        # widget autoplay gate: widgets call .play() from their own resize/
        # didEnterWidgetMode handlers, which would defeat the reader's
        # visibility-based lazy playback. Route every play() through a
        # gate the reader engine controls (window.__hpWidgetCanPlay).
        if name.endswith(".js") and b".play()" in data and b"__hpWidgetCanPlay" not in data:
            data = data.replace(b".play()", b'.play?function(){return!0===window.__hpWidgetCanPlay}:function(){return!1}.call(this)')
            n_gate += 1

        dest.write_bytes(data)

    # cover: iTunesArtwork or manifest cover
    cover = None
    for cand in ("iTunesArtwork", "cover.jpg", "cover.png"):
        try:
            cdata = zf.read(cand)
            (out / "cover.jpg").write_bytes(cdata)
            cover = "cover.jpg"
            break
        except KeyError:
            continue
    meta = {"id": book_id, "title": title or epub.stem,
            "author": author or "Unknown", "cover": cover,
            "opf": opf_path, "prepared": MARGIN_NOTE}
    (out / "meta.json").write_text(json.dumps(meta, indent=2))

    # designed index pages: Apple marks chapter links with ibooks:///
    # chapter-guid URLs, found only on Table of Contents pages. Append
    # the index treatment to such a page's own first stylesheet (text
    # append — no markup parsing, no manifest changes).
    n_toc = 0
    toc_done = set()
    link_re = re.compile(r'<link\b[^>]*>', re.I)
    attr_re = re.compile(r'(\w+)\s*=\s*["\']([^"\']+)["\']')
    for xhtml in sorted(out.rglob("*.xhtml")) + sorted(out.rglob("*.html")):
        try:
            text = xhtml.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if text.count("ibooks:///") < 3:
            continue
        for tag in link_re.findall(text):
            attrs = {k.lower(): v for k, v in attr_re.findall(tag)}
            if attrs.get("rel", "").lower() != "stylesheet" or not attrs.get("href"):
                continue
            css_path = (xhtml.parent / unquote(attrs["href"])).resolve()
            try:
                css_path.relative_to(out.resolve())
            except ValueError:
                continue
            if not css_path.is_file() or str(css_path) in toc_done:
                continue
            with open(css_path, "a", encoding="utf-8") as f:
                f.write("\n" + TOC_DESIGN_CSS)
            toc_done.add(str(css_path))
            n_toc += 1
            print(f"  index design injected: {css_path.relative_to(out)}")
            break

    # fill in @font-face targets missing from the source (Apple ships the
    # CSS referencing fonts it does not embed). Resolve each url() against
    # its CSS file; a same-basename file in fonts_dir completes the circuit
    # with no CSS edits. Injected files are added to the OPF manifest.
    n_fonts = 0
    if fonts_dir:
        pool = {}
        for f in fonts_dir.iterdir():
            if f.is_file() and f.suffix.lower() in FONT_MEDIA:
                pool.setdefault(f.name, f)
        wanted = {}  # archive path -> source file
        for css in sorted(out.rglob("*.css")):
            try:
                text = css.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            for m in re.finditer(r'url\(\s*["\']?([^"\')?#]+)', text):
                target = (css.parent / unquote(m.group(1))).resolve()
                try:
                    target.relative_to(out.resolve())
                except ValueError:
                    continue  # escapes the book; leave alone
                if not target.is_file() and target.name in pool:
                    wanted[str(target)] = pool[target.name]
        injected = {}  # opf-relative href -> archive path
        for target, src in sorted(wanted.items()):
            Path(target).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, target)
            n_fonts += 1
            print(f"  font injected: {Path(target).relative_to(out)}")
            rel = str(Path(target).relative_to(out)).replace("\\", "/")
            if rel.startswith(opf_parent + "/"):
                injected[rel[len(opf_parent) + 1:]] = rel
        if injected:
            opf_file = inside(out, opf_path)
            tree = ET.parse(str(opf_file))
            root = tree.getroot()
            ns = "{http://www.idpf.org/2007/opf}"
            manifest = root.find(f"{ns}manifest")
            have = {it.get("href") for it in manifest.findall(f"{ns}item")}
            ids = {it.get("id") for it in manifest.findall(f"{ns}item")}
            k = 1
            for href, _ in sorted(injected.items()):
                if href in have:
                    continue
                while f"font{k}" in ids:
                    k += 1
                ext = Path(href).suffix.lower()
                item = ET.SubElement(manifest, f"{ns}item")
                item.set("id", f"font{k}")
                item.set("href", href)
                item.set("media-type", FONT_MEDIA.get(ext, "application/octet-stream"))
                ids.add(f"font{k}")
                k += 1
            tree.write(str(opf_file), encoding="utf-8", xml_declaration=True)

    # also emit a single converted .epub (importable into the app)
    with zipfile.ZipFile(epub_out, "w") as z:
        z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        for f in sorted(out.rglob("*")):
            # mimetype is already the first (STORED) entry; writing the
            # extracted copy again would create a duplicate-name archive
            # that strict parsers reject.
            if f.is_file() and f.name not in ("meta.json", "mimetype"):
                z.write(f, f.relative_to(out))
    print(f"OK  {title!r} by {author!r} -> books/{book_id} "
          f"({n_deob} deobfuscated, {n_fonts} injected, {n_toc} index pages, touch {n_touch}, "
          f"apb {n_apb}, dbg-strip {n_dbg}, play-gate {n_gate})")

    # validate the converted epub before anyone imports it
    errors = []
    try:
        with zipfile.ZipFile(epub_out) as z:
            names = z.namelist()
            if z.testzip() is not None:
                errors.append("zip integrity check failed")
            if names.count("mimetype") != 1:
                errors.append(f"mimetype entries: {names.count('mimetype')} (want 1)")
            elif names[0] != "mimetype" or z.getinfo("mimetype").compress_type != zipfile.ZIP_STORED:
                errors.append("mimetype must be first and uncompressed")
            try:
                oz = z.read(opf_path)
            except KeyError:
                errors.append(f"opf missing from archive: {opf_path}")
                oz = None
            if oz is not None:
                try:
                    oroot = ET.fromstring(oz)
                except ET.ParseError as e:
                    errors.append(f"opf does not parse: {e}")
                    oroot = None
                if oroot is not None:
                    ns = {"opf": "http://www.idpf.org/2007/opf"}
                    items = {i.get("id"): i.get("href") for i in oroot.findall("opf:manifest/opf:item", ns)}
                    opd = str(Path(opf_path).parent).replace("\\", "/")
                    missing = set()
                    for ref in oroot.findall("opf:spine/opf:itemref", ns):
                        href = items.get(ref.get("idref"))
                        if href is None:
                            errors.append(f"spine idref {ref.get('idref')!r} not in manifest")
                        elif f"{opd}/{href}" not in names and href not in names:
                            missing.add(href)
                    for href in sorted(missing):
                        errors.append(f"spine target missing from archive: {href}")
                    n_man = len(items)
                    n_spine = len(oroot.findall("opf:spine/opf:itemref", ns))
                    print(f"    validated: opf ok, manifest {n_man} items, spine {n_spine} refs resolve")
    except zipfile.BadZipFile as e:
        errors.append(f"not a valid zip: {e}")
    if errors:
        print("VALIDATION FAILED:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main() or 0)

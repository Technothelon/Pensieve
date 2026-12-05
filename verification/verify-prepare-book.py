#!/usr/bin/env python3
"""Checks tools/prepare_book.py: archive paths stay inside the book's folder,
and a failed conversion leaves the earlier conversion and list.json as they were.

Usage: python3 verification/verify-prepare-book.py
"""
import hashlib
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

TOOL = Path(__file__).resolve().parent.parent / "tools" / "prepare_book.py"
passed = failed = 0


def check(name, ok, detail=""):
    global passed, failed
    if ok:
        passed += 1
        print(f"  ok   {name}")
    else:
        failed += 1
        print(f"  FAIL {name} {detail}")


CONTAINER = """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="{opf}" media-type="application/oebps-package+xml"/></rootfiles>
</container>"""

OPF = """<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Test Book</dc:title><dc:creator>A. Writer</dc:creator>
    <dc:identifier id="uid">urn:uuid:1234</dc:identifier>
  </metadata>
  <manifest><item id="c1" href="{href}" media-type="application/xhtml+xml"/></manifest>
  <spine><itemref idref="c1"/></spine>
</package>"""


def make_epub(path, text="Chapter one.", spine_href="ch1.xhtml", extra=None, opf_path="OEBPS/content.opf"):
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", CONTAINER.format(opf=opf_path))
        z.writestr("OEBPS/content.opf", OPF.format(href=spine_href))
        z.writestr("OEBPS/ch1.xhtml", f"<html><body><p>{text}</p></body></html>")
        for name, data in (extra or {}).items():
            z.writestr(zipfile.ZipInfo(name), data)


def run(epub, library):
    return subprocess.run([sys.executable, str(TOOL), str(epub), str(library)], capture_output=True, text=True)


def snapshot(root):
    """Every file under root with its hash, so any change shows."""
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(root.rglob("*")) if p.is_file()}


def leftovers(library):
    return [p.name for d in (library / "books", library / "converted") if d.exists()
            for p in d.iterdir() if p.name.startswith(".")]


with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    lib = tmp / "work" / "lib"
    lib.mkdir(parents=True)

    print("A good book converts")
    make_epub(tmp / "good.epub")
    r = run(tmp / "good.epub", lib)
    check("exit 0", r.returncode == 0, r.stderr)
    check("book folder written", (lib / "books/test-book/OEBPS/ch1.xhtml").is_file())
    check("meta.json written", (lib / "books/test-book/meta.json").is_file())
    check("list.json lists it", '"test-book"' in (lib / "books/list.json").read_text())
    check("converted epub written", (lib / "converted/test-book.epub").is_file())
    check("no temporary folders left", leftovers(lib) == [], leftovers(lib))
    before = snapshot(lib)

    print("A book that fails validation replaces nothing")
    make_epub(tmp / "broken.epub", text="New text.", spine_href="missing.xhtml")
    r = run(tmp / "broken.epub", lib)
    check("exit 1", r.returncode == 1, r.stdout)
    check("says validation failed", "VALIDATION FAILED" in r.stderr, r.stderr)
    check("says nothing was replaced", "nothing replaced" in r.stderr, r.stderr)
    check("old book, converted epub and list.json unchanged", snapshot(lib) == before)
    check("no temporary folders left", leftovers(lib) == [], leftovers(lib))

    for label, name in [("one level up", "../escape.txt"), ("three levels up", "../../../escape.txt"),
                        ("inside then up", "OEBPS/../../../escape.txt"), ("absolute", "/tmp/escape-prepare-book.txt"),
                        ("backslashes", "..\\..\\escape.txt")]:
        print(f"An archive entry {label} stops the conversion")
        make_epub(tmp / "evil.epub", text="Evil.", extra={name: b"escaped"})
        r = run(tmp / "evil.epub", lib)
        check("exit 1", r.returncode == 1, r.stdout + r.stderr)
        check("says the path is unsafe", "UNSAFE PATH" in r.stderr, r.stderr)
        escaped = [p for p in tmp.rglob("*escape*")] + [p for p in Path("/tmp").glob("escape-prepare-book.txt")]
        check("nothing written outside", escaped == [], escaped)
        check("old book unchanged", snapshot(lib) == before)
        check("no temporary folders left", leftovers(lib) == [], leftovers(lib))

    print("A package path outside the book stops the conversion")
    make_epub(tmp / "evil-opf.epub", opf_path="../content.opf")
    r = run(tmp / "evil-opf.epub", lib)
    check("exit 1", r.returncode == 1, r.stdout + r.stderr)
    check("old book unchanged", snapshot(lib) == before)

    print("A good new version replaces the old one")
    make_epub(tmp / "v2.epub", text="Second edition.")
    r = run(tmp / "v2.epub", lib)
    check("exit 0", r.returncode == 0, r.stderr)
    check("new text in place", "Second edition." in (lib / "books/test-book/OEBPS/ch1.xhtml").read_text())
    with zipfile.ZipFile(lib / "converted/test-book.epub") as z:
        check("converted epub is the new one", b"Second edition." in z.read("OEBPS/ch1.xhtml"))
    check("listed once", (lib / "books/list.json").read_text().count('"test-book"') == 1)
    check("no temporary folders left", leftovers(lib) == [], leftovers(lib))

print(f"{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)

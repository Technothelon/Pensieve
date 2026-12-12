#!/usr/bin/env python3
"""Build the reader's offline dictionary from kaikki.org's English Wiktionary extract.

    tools/build-dictionary.py SOURCE.jsonl.gz OUT.dict [--stats]

SOURCE is kaikki.org-dictionary-English.jsonl.gz (https://kaikki.org/dictionary/English/),
one Wiktionary entry per line. Only the definitions are kept: no examples, etymology,
pronunciation or translations.

The app doesn't carry OUT.dict: it downloads it from a release of this repository
(dictionary-2026-10-01 holds the current one). A new build goes in a new release, with
licenses/Offline-dictionary.txt beside it, and its URL, size and SHA-256 go in Downloads.kt
(Downloads.DICTIONARY) and app/build.gradle.kts (the unit tests' copy).

OUT.dict layout (all integers big-endian), read by OfflineDictionary.kt:
  "PNSVDCT1"                       8-byte magic
  blocks                           zlib streams; each holds UTF-8 lines "key\\tpayload\\n",
                                   keys in byte order, about BLOCK bytes before compression
  index                            per block: u16 key length, first key, u32 offset, u32 length
  footer (16 bytes)                u32 block count, u32 index offset, u32 key count, "PDX1"

key is the lower-cased word with curly apostrophes made straight (see key()), and payload is
a JSON list of entries, in Wiktionary's order:
  {"w": word, "p": part of speech, "s": [definitions], "f": [words it is a form of]}
"f" is present only when every definition is an inflection: "past tense of …", "plural of …".
"""
import gzip
import json
import os
import struct
import subprocess
import sys
import tempfile
import unicodedata
import zlib

BLOCK = 32 * 1024
MAX_SENSES = 12          # per word and part of speech; Wiktionary's first senses are the main ones
MAX_GLOSS = 320          # characters
MAX_FORMS = 3
SKIP_POS = {"punct"}


def key(word):
    return unicodedata.normalize("NFC", word).replace("’", "'").replace("‘", "'").lower()


def clean(text):
    text = " ".join(text.split())
    return text if len(text) <= MAX_GLOSS else text[:MAX_GLOSS - 1].rstrip() + "…"


def entry(row):
    """One source line as a dictionary entry, or None when it has no usable definition."""
    word, pos = row.get("word"), row.get("pos")
    if not word or not pos or pos in SKIP_POS or "\t" in word or "\n" in word:
        return None
    senses, forms, pointers = [], [], True
    for s in row.get("senses", []):
        g = s.get("raw_glosses") or s.get("glosses")
        if not g or "no-gloss" in s.get("tags", ()):
            continue
        last = g[-1]
        if len(g) > 1 and last.lstrip().startswith(("...", "…")):
            last = g[-2] + " " + last          # a subsense that only continues its parent
        text = clean(last)
        if text and text not in senses:
            senses.append(text)
        # Inflections only: "Alternative spelling of …" and "Initialism of …" say enough themselves.
        targets = s.get("form_of") or []
        if not targets:
            pointers = False
        for target in targets:
            w = target.get("word")
            if w and w != word and w not in forms:
                forms.append(w)
    if not senses:
        return None
    e = {"w": word, "p": pos, "s": senses}
    # Only an entry that is nothing but "past tense of swing", "plural of leaf" and the like
    # points on: the card then shows swing's own definitions too.
    if forms and pointers:
        e["f"] = forms
    return e


def merge(entries):
    """Entries of one key: rows with the same word and part of speech become one."""
    out, at = [], {}
    for e in entries:
        k = (e["w"], e["p"])
        if k not in at:
            at[k] = len(out)
            out.append({"w": e["w"], "p": e["p"], "s": [], **({"f": []} if "f" in e else {})})
        m = out[at[k]]
        for s in e["s"]:
            if s not in m["s"]:
                m["s"].append(s)
        for f in e.get("f", ()):
            m.setdefault("f", [])
            if f not in m["f"]:
                m["f"].append(f)
    for m in out:
        m["s"] = m["s"][:MAX_SENSES]
        if "f" in m:
            m["f"] = m["f"][:MAX_FORMS]
            if not m["f"]:
                del m["f"]
    return out


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    source, target, stats = sys.argv[1], sys.argv[2], "--stats" in sys.argv
    work = tempfile.mkdtemp(prefix="dict-", dir=os.path.dirname(os.path.abspath(target)))
    ordered = os.path.join(work, "sorted.tsv")
    counts = {}
    rows = kept = 0
    # Byte order on the key, stable so Wiktionary's order survives within a key. Fed through a pipe,
    # with compressed temporary files, to keep disk use low.
    sorter = subprocess.Popen(["sort", "-t", "\t", "-k1,1", "-s", "-S", "1G", "-T", work, "--compress-program=gzip", "-o", ordered],
                              stdin=subprocess.PIPE, env={**os.environ, "LC_ALL": "C"})
    with gzip.open(source, "rt", encoding="utf-8") as src, open(sorter.stdin.fileno(), "w", encoding="utf-8", closefd=False) as out:
        for seq, line in enumerate(src):
            rows += 1
            row = json.loads(line)
            if row.get("lang_code") != "en":
                continue
            e = entry(row)
            if not e:
                continue
            kept += 1
            text = json.dumps(e, ensure_ascii=False, separators=(",", ":"))
            out.write(f"{key(e['w'])}\t{seq:09d}\t{text}\n")
            c = counts.setdefault(e["p"], [0, 0])
            c[0] += 1
            c[1] += len(text.encode())
    sorter.stdin.close()
    if sorter.wait() != 0:
        sys.exit("sort failed")

    index, block, first, keys, filled = [], [], None, 0, 0
    with open(target, "wb") as out:
        out.write(b"PNSVDCT1")

        def flush():
            nonlocal block, first, filled
            if not block:
                return
            data = zlib.compress(b"".join(block), 9)
            index.append((first, out.tell(), len(data)))
            out.write(data)
            block, first, filled = [], None, 0

        def emit(k, entries):
            nonlocal first, keys, filled
            line = (k + "\t" + json.dumps(merge(entries), ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
            if first is None:
                first = k
            block.append(line)
            filled += len(line)
            keys += 1
            if filled >= BLOCK:
                flush()

        with open(ordered, encoding="utf-8") as src:
            current, group = None, []
            for line in src:
                k, _, text = line.rstrip("\n").split("\t", 2)
                if k != current:
                    if group:
                        emit(current, group)
                    current, group = k, []
                group.append(json.loads(text))
            if group:
                emit(current, group)
        flush()
        at = out.tell()
        for k, offset, length in index:
            kb = k.encode("utf-8")
            out.write(struct.pack(">H", len(kb)) + kb + struct.pack(">II", offset, length))
        out.write(struct.pack(">III", len(index), at, keys) + b"PDX1")
    os.remove(ordered)
    os.rmdir(work)
    size = os.path.getsize(target)
    print(f"{rows} source rows, {kept} entries, {keys} keys, {len(index)} blocks, {size / 1e6:.1f} MB")
    if stats:
        for pos, (n, b) in sorted(counts.items(), key=lambda x: -x[1][1]):
            print(f"  {pos:14} {n:8} entries {b / 1e6:7.1f} MB of JSON")


if __name__ == "__main__":
    main()

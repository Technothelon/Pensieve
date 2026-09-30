#!/usr/bin/env python3
"""Deobfuscate the IDPF-listed fonts in the extracted epub.

Apple's iBooks variant of the IDPF font-obfuscation scheme XORs the
first 1040 bytes with the book's unique-identifier UUID string's
SHA-1 digest (all 20 bytes, repeating).
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "extracted"
UUID = "DBA01EB6-08B2-4F49-82FB-2B1E4155AF9C"

key = hashlib.sha1(UUID.encode()).digest()
enc = (ROOT / "META-INF" / "encryption.xml").read_text()

for uri in re.findall(r'CipherReference URI="([^"]+)"', enc):
    p = ROOT / uri
    data = bytearray(p.read_bytes())
    for i in range(min(1040, len(data))):
        data[i] ^= key[i % len(key)]
    sig = bytes(data[:4])
    ok = sig in (b"\x00\x01\x00\x00", b"OTTO", b"true", b"ttcf")
    print(f"{'OK ' if ok else 'BAD'} {uri} sig={sig!r}")
    if ok:
        p.write_bytes(bytes(data))

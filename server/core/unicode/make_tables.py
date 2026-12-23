#!/usr/bin/env python3
"""Writes ../nfc_tables.blood from the Unicode data that comes with Python.

    python3 server/core/unicode/make_tables.py

Every record is fixed-width hexadecimal text, sorted, so that `nfc.blood` can search it where it lies.
Composed and decomposed forms never change once a character exists, so a newer Python only ever adds lines.
"""
import pathlib
import sys
import unicodedata as u

every = [c for c in range(0x110000) if not 0xD800 <= c <= 0xDFFF]
hangul = range(0xAC00, 0xAC00 + 11172)

apart = []
for c in every:
    d = u.decomposition(chr(c))
    if c in hangul or not d or d.startswith("<"):
        continue
    parts = [int(x, 16) for x in d.split()]
    apart.append((c, parts[0], parts[1] if len(parts) > 1 else 0))

together = []
for c, a, b in apart:
    if b and u.normalize("NFC", chr(a) + chr(b)) == chr(c):
        together.append((a, b, c))
together.sort()

order = []
for c in every:
    k = u.combining(chr(c))
    if not k:
        continue
    if order and order[-1][1] == c - 1 and order[-1][2] == k:
        order[-1][1] = c
    else:
        order.append([c, c, k])


def digest(form: str) -> int:
    """FNV-1a over every character there is, put in that form. The tests compute the same."""
    h = 0xCBF29CE484222325
    for c in every:
        for b in u.normalize(form, chr(c)).encode() + b"\n":
            h = (h ^ b) * 0x100000001B3 & 0xFFFFFFFFFFFFFFFF
    return h


out = pathlib.Path(__file__).resolve().parent.parent / "nfc_tables.blood"
out.write_text(f'''/// Made by unicode/make_tables.py from Unicode {u.unidata_version}. Do not edit.
/// Copyright (c) 1991-2026 Unicode, Inc. Used under the Unicode License V3: see unicode/LICENSE.txt.
namespace core

/// {len(apart)} characters that come apart: itself, first part, second part (0 when there is none). Five digits each.
priv const NFD_APART: str = "{"".join(f"{c:05x}{a:05x}{b:05x}" for c, a, b in apart)}"
/// {len(together)} pairs that go together: first, second, result.
priv const NFC_TOGETHER: str = "{"".join(f"{a:05x}{b:05x}{c:05x}" for a, b, c in together)}"
/// {len(order)} runs of marks and their combining class: from, to, class.
priv const MARK_ORDER: str = "{"".join(f"{a:05x}{b:05x}{k:05x}" for a, b, k in order)}"

/// What the tests must come to when they put every character there is in each form.
priv const NFC_DIGEST: u64 = 0x{digest("NFC"):016x}
priv const NFD_DIGEST: u64 = 0x{digest("NFD"):016x}
''')
print(f"{out}: Unicode {u.unidata_version}, {len(apart)} apart, {len(together)} together, {len(order)} runs", file=sys.stderr)

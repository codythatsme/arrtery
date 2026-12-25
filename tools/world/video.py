"""Small but genuine Matroska files, and subtitles.

A pretend post says it is 4 GB. What it holds is about 200 KB: a valid file whose header gives the right running time,
picture size and languages, padded with noise that is always the same for the same post. On disk it is as long as the
post says and takes no more room than that, because the rest is a hole.
"""
import base64
import hashlib
import struct
import zlib

THREE = {"en": "eng", "da": "dan", "fr": "fre", "ja": "jpn", "de": "ger", "sv": "swe", "no": "nor", "es": "spa",
         "nl": "dut", "pt": "por", "it": "ita"}
SIZE = 200_000

# One black H.264 frame for each picture size, with the codec's own header. Without it no player believes the file.
FRAMES = {
    720: (1280, "AWQAMv/hABtnZAAyrHIEQFAFuwEQAAADABAAAAMDAPGDGEYBAAdo6EODksiw/fj4AA==",
          "eNpjYGDkTu1oZGCt/7d6ybPwzVtcO29wGDm8YGBghiHW2Q0MDM0gZhGIOAYkGHMbkBQMG6S/EADGKg91"),
    1080: (1920, "AWQAM//hAB1nZAAzrHIEQHgCJ+XARAAAAwAEAAADAMA8YMYRgAEAB2joQ4OSyLD9+PgA",
           "eNpjYGCySu1oZGCt/7d6ybPwzVtcO29wGDm8YGBgRkLCyg0gmiUGzOP+AabcwGKMD1GVjqIRg1QWAgAFyhC+"),
    2160: (3840, "AWQAPP/hABxnZAA8rHIEQDwAQ+wEQAAAAwBAAAAMA8IBBhGAAQAHaOhDg5LIsP34+AA=",
           "eNpjYODoS+1oZGCt/7d6ybPwzVtcO29wGDm8YGBgxoKYbh9A4SsqoHD5ElC4PA0oXO4p2A0dRaNoFI2iUTSKRtEIR/wfAbCuF2A="),
    480: (720, "AWQAKP/hABtnZAAorHIEQLQ9sBEAAAMAAQAAAwAwDxgxhGABAAdo6EODksiw/fj4AA==",
          "eNpjYGAoS+1oZGCt/7d6ybPwzVtcO29wGDm8YGBghiBGDQuGsw58CUwSDOkNcFGKUeFBAGTNDsI="),
}


def _el(ident, data):
    n = len(data)
    # Always an eight-byte length: simple, and allowed.
    return bytes.fromhex(ident) + struct.pack(">Q", (1 << 56) | n) + data


def _u(ident, n):
    return _el(ident, n.to_bytes(max(1, (n.bit_length() + 7) // 8), "big"))


def _f(ident, x):
    return _el(ident, struct.pack(">d", x))


def _s(ident, text):
    return _el(ident, text.encode())


MADE_BY = "arrtery pretend world"


def matroska(seed, minutes, height, sound=("en",), captions=(), title="", size=SIZE, grown=0):
    """`height` is a key of FRAMES. `sound` and `captions` are two-letter languages. `grown`: how large it is meant to be. It
    says so where a video says who made it, for whoever got it the long way and cannot ask: see `grow`."""
    width, header, frame = FRAMES[height]
    tracks = _el("AE", _u("D7", 1) + _u("73C5", 1) + _u("83", 1) + _s("86", "V_MPEG4/ISO/AVC")
                 + _el("63A2", base64.b64decode(header)) + _el("E0", _u("B0", width) + _u("BA", height)))
    number = 1
    for lang in sound:
        number += 1
        tracks += _el("AE", _u("D7", number) + _u("73C5", number) + _u("83", 2) + _s("22B59C", THREE.get(lang, "und"))
                      + _s("86", "A_AC3") + _el("E1", _f("B5", 48000.0) + _u("9F", 6)))
    for lang in captions:
        number += 1
        tracks += _el("AE", _u("D7", number) + _u("73C5", number) + _u("83", 17) + _s("22B59C", THREE.get(lang, "und"))
                      + _s("86", "S_TEXT/UTF8"))
    info = _u("2AD7B1", 1_000_000) + _f("4489", minutes * 60_000.0) + _s("7BA9", title) \
        + _s("4D80", MADE_BY) + _s("5741", MADE_BY + (", as large as {}".format(grown) if grown else ""))
    noise = hashlib.shake_256(str(seed).encode()).digest(size)
    cluster = _u("E7", 0) + _el("A3", b"\x81\x00\x00\x80" + zlib.decompress(base64.b64decode(frame)))
    head = _el("1A45DFA3", _u("4286", 1) + _u("42F7", 1) + _u("42F2", 4) + _u("42F3", 8) + _s("4282", "matroska")
               + _u("4287", 4) + _u("4285", 2))
    body = _el("1549A966", info) + _el("1654AE6B", tracks) + _el("1F43B675", cluster)
    padding = max(0, size - len(head) - len(body) - 21)
    return head + _el("18538067", body + _el("EC", noise[:padding]))


def grow(path, size):
    """Makes the file at `path` as long as it should be. What is added is one empty element, which players pass over,
    and a hole in the file. Whoever copies it byte by byte does copy gigabytes: move it, or let the disk clone it."""
    with open(path, "r+b") as f:
        have = f.seek(0, 2)
        if size > have + 9:
            f.write(b"\xec" + struct.pack(">Q", (1 << 56) | (size - have - 9)))
            f.truncate(size)


def moviehash(data, size=0):
    """The hash OpenSubtitles uses: the size plus the first and last 64 KB read as little-endian numbers. `size`: of the
    file once it has grown to that."""
    grown = size > len(data) + 65536 + 9
    total = size if grown else len(data)
    for part in (data[:65536], bytes(65536) if grown else data[-65536:]):
        total += sum(struct.unpack("<8192Q", part))
    return "{:016x}".format(total & 0xFFFFFFFFFFFFFFFF)


LINES = {
    "en": ["Did you lock the harbour?", "It was open when I got here.", "Then somebody has the other key.",
           "Nobody has the other key.", "Put the kettle on. This will take a while."],
    "es": ["¿Cerraste el puerto?", "Estaba abierto cuando llegué.", "Entonces alguien tiene la otra llave.",
           "Nadie tiene la otra llave.", "Pon la tetera. Esto va para largo."],
    "de": ["Hast du den Hafen abgeschlossen?", "Er war offen, als ich kam.", "Dann hat jemand den anderen Schlüssel.",
           "Niemand hat den anderen Schlüssel.", "Setz Wasser auf. Das dauert."],
    "fr": ["Tu as fermé le port ?", "Il était ouvert quand je suis arrivé.", "Alors quelqu'un a l'autre clé.",
           "Personne n'a l'autre clé.", "Mets l'eau à chauffer. Ce sera long."],
    "nl": ["Heb je de haven afgesloten?", "Hij was open toen ik kwam.", "Dan heeft iemand de andere sleutel.",
           "Niemand heeft de andere sleutel.", "Zet water op. Dit gaat even duren."],
}


def srt(minutes, lang, deaf=False, most=None):
    def stamp(s):
        return "{:02d}:{:02d}:{:02d},000".format(int(s) // 3600, int(s) // 60 % 60, int(s) % 60)
    lines, out = LINES.get(lang, LINES["en"]), []
    count = most or max(5, int(minutes * 2))
    for i in range(count):
        at = 20 + i * (minutes * 60 - 60) / count
        text = lines[i % len(lines)]
        if deaf and i % 5 == 0:
            text = "[door creaks]\n" + text
        out.append("{}\n{} --> {}\n{}\n".format(i + 1, stamp(at), stamp(at + 3), text))
    return "\n".join(out)

"""Archives as posts have them: RAR 4 and 5 in volumes, 7z and zip, locked or not, and files cut in pieces.

    rar5([("film.mkv", data)], volume=50_000_000, password="x", names=True)   -> [("name.part1.rar", Roll), …]
    python3 tools/world/archives.py FOLDER                                     one of each kind, for the tests of server/shared/unpack

`data` is bytes, or a `Film`: a beginning and then nothing but noughts, as long as it is said to be. What comes back are
`Roll`s, which know their size and hand out any piece of themselves, so a pretend film of 8 GB in 200 volumes takes no room.
Behind a lock everything has to be there, so those are for small files. Written from the RAR 5 technical note, public
descriptions of RAR 4, 7zFormat.txt, APPNOTE and WinZip's page about AES. Nothing in here packs a RAR: posts store them.
"""
import functools
import hashlib
import hmac
import json
import lzma
import os
import shutil
import struct
import subprocess
import sys
import zlib


# What is in them ------------------------------------------------------------------------------------------------------

def _times(matrix, vector):
    out, i = 0, 0
    while vector:
        if vector & 1:
            out ^= matrix[i]
        vector >>= 1
        i += 1
    return out


@functools.lru_cache(None)
def _noughts(power):
    """What 2**power noughts do to a CRC, as a matrix of 32 columns."""
    if power == 0:
        step = [0xEDB88320] + [1 << n for n in range(31)]       # one bit
        for _ in range(3):
            step = [_times(step, x) for x in step]
        return tuple(step)
    half = _noughts(power - 1)
    return tuple(_times(half, x) for x in half)


def crc_of_noughts(n, before=0):
    """The CRC-32 of something with the CRC `before`, and `n` noughts behind it."""
    x, power = before ^ 0xFFFFFFFF, 0
    while n:
        if n & 1:
            x = _times(_noughts(power), x)
        n >>= 1
        power += 1
    return x ^ 0xFFFFFFFF


class Film:
    """`head`, and noughts up to `size`."""

    def __init__(self, head, size):
        self.head, self.size = head, max(size, len(head))

    def read(self, at, n):
        n = max(0, min(n, self.size - at))
        some = self.head[at:at + n]
        return some + bytes(n - len(some))

    def crc(self, at, n):
        some = self.head[at:at + n]
        return crc_of_noughts(n - len(some), zlib.crc32(some))


def _film(data):
    return data if isinstance(data, Film) else Film(bytes(data), len(data))


class Roll:
    """Pieces of bytes and of films, end to end."""

    def __init__(self, *parts):
        self.parts, self.size = [], 0
        for p in parts:
            self.add(p)

    def add(self, part, at=0, n=None):
        n = (part.size if isinstance(part, Film) else len(part)) - at if n is None else n
        self.parts.append((part, at, n))
        self.size += n

    def read(self, at, n):
        out, start = [], 0
        for part, from_, size in self.parts:
            a, b = max(at, start), min(at + n, start + size)
            if a < b:
                k = from_ + a - start
                out.append(part.read(k, b - a) if isinstance(part, Film) else part[k:k + b - a])
            start += size
        return b"".join(out)

    def __bytes__(self):
        return self.read(0, self.size)

    def __len__(self):
        return self.size


# Locks ----------------------------------------------------------------------------------------------------------------

def _xt(x):
    return (x << 1) ^ (0x11B if x & 0x80 else 0)


@functools.lru_cache(None)
def _tables():
    box, p, q = [0x63] + [0] * 255, 1, 1
    while True:
        p = (p ^ _xt(p)) & 0xFF
        q ^= q << 1
        q ^= q << 2
        q = (q ^ q << 4) & 0xFF
        if q & 0x80:
            q ^= 0x09
        r = q << 8 | q
        box[p] = (q ^ r >> 7 ^ r >> 6 ^ r >> 5 ^ r >> 4 ^ 0x63) & 0xFF
        if p == 1:
            break
    a = [(_xt(s) & 0xFF) << 24 | s << 16 | s << 8 | (_xt(s) ^ s) & 0xFF for s in box]
    return box, a, [x >> 8 | (x & 0xFF) << 24 for x in a], [x >> 16 | (x & 0xFFFF) << 16 for x in a], [x >> 24 | (x & 0xFFFFFF) << 8 for x in a]


def _aes(key, data, iv=None):
    """Locks whole blocks, each mixed with the one before when there is an `iv`. By hand, and slowly: 100 KB in a second or two."""
    box, a, b, c, d = _tables()
    n, words, round_ = len(key) // 4, list(struct.unpack(">{}I".format(len(key) // 4), key)), 1
    for i in range(n, 4 * (n + 7)):
        t = words[-1]
        if i % n == 0:
            t = (t << 8 | t >> 24) & 0xFFFFFFFF
        if i % n == 0 or (n > 6 and i % n == 4):
            t = box[t >> 24] << 24 | box[t >> 16 & 255] << 16 | box[t >> 8 & 255] << 8 | box[t & 255]
        if i % n == 0:
            t, round_ = t ^ round_ << 24, _xt(round_) & 0xFF
        words.append(words[i - n] ^ t)
    out, last = [], struct.unpack(">4I", iv) if iv else (0, 0, 0, 0)
    for at in range(0, len(data), 16):
        s = [x ^ y ^ k for x, y, k in zip(struct.unpack_from(">4I", data, at), last, words)]
        for r in range(4, 4 * (n + 6), 4):
            s = [a[s[i] >> 24] ^ b[s[(i + 1) & 3] >> 16 & 255] ^ c[s[(i + 2) & 3] >> 8 & 255] ^ d[s[(i + 3) & 3] & 255] ^ words[r + i] for i in range(4)]
        r = 4 * (n + 6)
        s = [(box[s[i] >> 24] << 24 | box[s[(i + 1) & 3] >> 16 & 255] << 16 | box[s[(i + 2) & 3] >> 8 & 255] << 8 | box[s[(i + 3) & 3] & 255]) ^ words[r + i] for i in range(4)]
        out.append(struct.pack(">4I", *s))
        if iv:
            last = s
    return b"".join(out)


def lock(key, data, iv=None):
    """The same by `openssl`, where there is one and it is worth starting a program."""
    if len(data) > 20_000 and shutil.which("openssl"):
        how = ["openssl", "enc", "-e", "-aes-{}-{}".format(len(key) * 8, "cbc" if iv else "ecb"), "-K", key.hex(), "-nopad"] + (["-iv", iv.hex()] if iv else [])
        p = subprocess.run(how, input=data, capture_output=True)
        if p.returncode == 0 and len(p.stdout) == len(data):
            return p.stdout
    return _aes(key, data, iv)


def _whole(data):
    return data + bytes(-len(data) % 16)


def _salt(seed, n):
    """Different for everything that is locked, and the same each time."""
    return hashlib.sha256(repr(seed).encode()).digest()[:n]


# RAR 5 ----------------------------------------------------------------------------------------------------------------

def _v(n):
    out = b""
    while n > 127:
        out += bytes([n & 127 | 128])
        n >>= 7
    return out + bytes([n])


ROUNDS = 15


@functools.lru_cache(None)
def _key5(password, salt):
    word = password.encode()
    key, tag, check = (hashlib.pbkdf2_hmac("sha256", word, salt, (1 << ROUNDS) + more) for more in (0, 16, 32))
    short = bytes(check[i] ^ check[i + 8] ^ check[i + 16] ^ check[i + 24] for i in range(8))
    return key, tag, short + hashlib.sha256(short).digest()[:4]


def _hidden(tag, crc):
    out = 0
    for x in struct.unpack("<8I", hmac.new(tag, struct.pack("<I", crc), "sha256").digest()):
        out ^= x
    return out


def _head5(kind, flags, body, extra=b"", packed=None):
    inside = _v(kind) + _v(flags | (1 if extra else 0) | (2 if packed is not None else 0))
    inside += (_v(len(extra)) if extra else b"") + (_v(packed) if packed is not None else b"") + body + extra
    inside = _v(len(inside)) + inside
    return struct.pack("<I", zlib.crc32(inside)) + inside


def _names(name, count, old, parts=2):
    if count == 1:
        return [name + ".rar"]
    if old:
        return [name + ".rar"] + ["{}.{}{:02}".format(name, chr(ord("r") + i // 100), i % 100) for i in range(count - 1)]
    wide = max(parts, len(str(count)))
    return ["{}.part{:0{}}.rar".format(name, i + 1, wide) for i in range(count)]


def rar5(files, name="post", volume=0, password="", names=False, old=False, hidden=True, extra=None, wrong=None):
    """`names`: they are locked as well. `extra(name)`: more records for its header, and `wrong(kind, bytes)` may change any
    header before its checksum is made, for tests of what a liar would write."""
    def head(kind, flags, body, more=b"", packed=None):
        if wrong:
            body = wrong(kind, body)
        return _head5(kind, flags, body, more, packed)

    def front(index):
        first = b"Rar!\x1a\x07\x01\x00"
        main = head(1, 0, _v((1 if volume else 0) | (2 if volume and index else 0)) + (_v(index) if volume and index else b""))
        if not names:
            return first + main
        return first + _head5(4, 0, _v(0) + _v(1) + bytes([ROUNDS]) + _salt("names", 16) + _key5(password, _salt("names", 16))[2]) + shut(main, index, 0)

    def shut(header, index, number):
        if not names:
            return header
        iv = _salt((index, number, header), 16)
        return iv + lock(_key5(password, _salt("names", 16))[0], _whole(header), iv)

    def of(film, name_, packed, crc, before, after, stream):
        more = extra(name_) if extra else b""
        if password:
            salt, iv = _salt(name_, 16), _salt((name_, 1), 16)
            tweak = hidden and not after
            key, tag, check = _key5(password, salt)
            record = _v(1) + _v(0) + _v(1 | (2 if tweak else 0)) + bytes([ROUNDS]) + salt + iv + check
            more = _v(len(record)) + record + more
            crc = _hidden(tag, crc) if tweak else crc
        body = _v(4) + _v(film.size) + _v(0o100644) + struct.pack("<I", crc) + _v(0) + _v(1) + _v(len(name_.encode())) + name_.encode()
        return head(2, (8 if before else 0) | (16 if after else 0), body, more, packed)

    out, now, number = [], Roll(front(0)), 1
    end = 32 + (32 if names else 0)
    for name_, data in files:
        film = _film(data)
        if password:
            data = lock(_key5(password, _salt(name_, 16))[0], _whole(film.read(0, film.size)), _salt((name_, 1), 16))
            stream = Film(data, len(data))
        else:
            stream = film
        at = 0
        while True:
            most = stream.size - at
            if volume:
                room = volume - now.size - len(of(film, name_, volume, 0, True, True, stream)) - end - (32 if names else 0)
                if most and room < 16 and now.size > len(front(1)) + 64:
                    now.add(shut(head(5, 0, _v(1)), len(out), 99))
                    out.append(now)
                    now, number = Roll(front(len(out))), 1
                    continue
                most = min(most, max(16, room // 16 * 16))
            after = at + most < stream.size
            crc = stream.crc(at, most) if after else film.crc(0, film.size)
            now.add(shut(of(film, name_, most, crc, at > 0, after, stream), len(out), number))
            number += 1
            now.add(stream, at, most)
            at += most
            if not after:
                break
            now.add(shut(head(5, 0, _v(1)), len(out), 99))
            out.append(now)
            now, number = Roll(front(len(out))), 1
    now.add(shut(head(5, 0, _v(0)), len(out), 99))
    out.append(now)
    return list(zip(_names(name, len(out), old), out))


# RAR 4 ----------------------------------------------------------------------------------------------------------------

@functools.lru_cache(None)
def _key4(password, salt):
    seed = bytearray(password.encode("utf-16-le") + salt)
    h, iv, done = hashlib.sha1(), bytearray(), 0
    for i in range(0x40000):
        h.update(seed)
        if len(seed) > 64:
            # RAR spoils what it was given, wherever a whole block of it lies in one piece.
            at = 64 - (done & 63)
            while at + 64 <= len(seed):
                w = list(struct.unpack_from(">16I", seed, at))
                for t in range(16, 80):
                    x = w[(t - 3) & 15] ^ w[(t - 8) & 15] ^ w[(t - 14) & 15] ^ w[t & 15]
                    w[t & 15] = (x << 1 | x >> 31) & 0xFFFFFFFF
                struct.pack_into("<16I", seed, at, *w)
                at += 64
        h.update(struct.pack("<I", i)[:3])
        done += len(seed) + 3
        if i % 0x4000 == 0:
            iv.append(h.digest()[19])
    return struct.pack("<4I", *struct.unpack(">4I", h.digest()[:16])), bytes(iv)


def _head4(kind, flags, body):
    inside = struct.pack("<BHH", kind, flags, 7 + len(body)) + body
    return struct.pack("<H", zlib.crc32(inside) & 0xFFFF) + inside


def _name4(name):
    """Plain letters as they are. Anything else twice: badly for old programs, and then two bytes each."""
    if name.isascii():
        return name.encode(), 0
    wide = name.encode("utf-16-le")
    out = bytearray(name.encode("ascii", "replace") + b"\0" + b"\0")
    for i in range(0, len(wide), 8):
        some = wide[i:i + 8]
        out.append(sum(2 << (6 - 2 * k) for k in range(len(some) // 2)))
        out += some
    return bytes(out), 0x200


def rar4(files, name="post", volume=0, password="", names=False, old=False, method=0x30):
    def front(index):
        flags = (1 if volume else 0) | (0x10 if volume and not old else 0) | (0x100 if volume and index == 0 else 0) | (0x80 if names else 0)
        return b"Rar!\x1a\x07\x00" + _head4(0x73, flags, bytes(6))

    def shut(header):
        if not names:
            return header
        salt = _salt("names", 8)
        key, iv = _key4(password, salt)
        return salt + lock(key, _whole(header), iv)

    def of(film, name_, packed, crc, before, after):
        raw, wide = _name4(name_)
        large = film.size >> 32 or packed >> 32
        flags = 0x8000 | (1 if before else 0) | (2 if after else 0) | (0x404 if password else 0) | wide | (0x100 if large else 0) | 0xC0
        body = struct.pack("<IIBIIBBHI", packed & 0xFFFFFFFF, film.size & 0xFFFFFFFF, 3, crc, 0x58210000, 29, method, len(raw), 0o100644)
        body += (struct.pack("<II", packed >> 32, film.size >> 32) if large else b"") + raw + (_salt(name_, 8) if password else b"")
        return _head4(0x74, flags, body)

    def ending(index, last):
        return shut(_head4(0x7B, 0x4000 | 8 | (0 if last else 1), struct.pack("<H", index)))

    out, now = [], Roll(front(0))
    for name_, data in files:
        film = _film(data)
        if password:
            key, iv = _key4(password, _salt(name_, 8))
            data = lock(key, _whole(film.read(0, film.size)), iv)
            stream = Film(data, len(data))
        else:
            stream = film
        at = 0
        while True:
            most = stream.size - at
            if volume:
                room = volume - now.size - len(shut(of(film, name_, 1 << 33 if film.size >> 32 else 0, 0, True, True))) - 40
                if most and room < 16 and now.size > 120:
                    now.add(ending(len(out), False))
                    out.append(now)
                    now = Roll(front(len(out)))
                    continue
                most = min(most, max(16, room // 16 * 16))
            after = at + most < stream.size
            crc = stream.crc(at, most) if after else film.crc(0, film.size)
            now.add(shut(of(film, name_, most, crc, at > 0, after)))
            now.add(stream, at, most)
            at += most
            if not after:
                break
            now.add(ending(len(out), False))
            out.append(now)
            now = Roll(front(len(out)))
    now.add(ending(len(out), True))
    out.append(now)
    return list(zip(_names(name, len(out), old), out))


# 7z -------------------------------------------------------------------------------------------------------------------

def _n(x):
    """The ones at the top of the first byte say how many bytes follow."""
    for more in range(8):
        if x < 1 << (7 * more + 7):
            first = (0xFF00 >> more) & 0xFF
            return bytes([first | x >> (8 * more)]) + (x & (1 << 8 * more) - 1).to_bytes(more, "little")
    return b"\xff" + x.to_bytes(8, "little")


def _packed(data, how, window=1 << 20):
    """(data, method, what it has to know)"""
    if how == "copy":
        return data, b"\x00", b""
    one = {"id": lzma.FILTER_LZMA2 if how == "lzma2" else lzma.FILTER_LZMA1, "dict_size": window, "lc": 3, "lp": 0, "pb": 2}
    out = lzma.compress(data, lzma.FORMAT_RAW, filters=[one])
    if how == "lzma2":
        return out, b"\x21", bytes([next(p for p in range(41) if (2 | p & 1) << (p // 2 + 11) >= window)])
    return out, b"\x03\x01\x01", bytes([93]) + struct.pack("<I", window)


def _key7(password, salt=b""):
    word = salt + password.encode("utf-16-le")
    return hashlib.sha256(b"".join(word + struct.pack("<Q", i) for i in range(1 << 19))).digest()


def _streams(at, blocks, parts=True):
    """`blocks`: [(packed size, [(method, about, size)], [(size, crc)])], the last coder first."""
    out = b"\x06" + _n(at) + _n(len(blocks)) + b"\x09" + b"".join(_n(b[0]) for b in blocks) + b"\x00"
    out += b"\x07\x0b" + _n(len(blocks)) + b"\x00"
    for _, coders, _ in blocks:
        out += _n(len(coders)) + b"".join(bytes([len(m) | (0x20 if a else 0)]) + m + (_n(len(a)) + a if a else b"") for m, a, _ in coders)
        out += b"".join(_n(i) + _n(i + 1) for i in range(len(coders) - 1))
    out += b"\x0c" + b"".join(_n(size) for b in blocks for _, _, size in b[1])
    if not parts:
        return out + b"\x0a\x01" + b"".join(struct.pack("<I", b[2][0][1]) for b in blocks) + b"\x00" + b"\x00"
    out += b"\x00" + b"\x08\x0d" + b"".join(_n(len(b[2])) for b in blocks)
    sizes = b"".join(_n(size) for b in blocks for size, _ in b[2][:-1])
    out += (b"\x09" + sizes if sizes else b"") + b"\x0a\x01" + b"".join(struct.pack("<I", crc) for b in blocks for _, crc in b[2])
    return out + b"\x00" + b"\x00"


def seven(files, name="post", password="", names=False, how="lzma2", volume=0, window=1 << 20, attributes=None):
    """All files in one block. `attributes`: {name: what the system notes about it}"""
    full = [(n, bytes(_film(d).read(0, _film(d).size))) for n, d in files if len(_film(d).read(0, 1))]
    empty = [n for n, d in files if not _film(d).size]
    body, blocks = b"", []

    def put(data, how, parts, seed):
        nonlocal body
        packed, method, about = _packed(data, how, window)
        coders = [(method, about, len(data))]
        if password:
            iv = _salt(seed, 16)
            coders.append((b"\x06\xf1\x07\x01", bytes([0x40 | 19, 15]) + iv, len(packed)))
            packed = lock(_key7(password), _whole(packed), iv)
        at, body = len(body), body + packed
        return at, (len(packed), coders, parts)

    if full:
        blocks.append(put(b"".join(d for _, d in full), how, [(len(d), zlib.crc32(d)) for _, d in full], "data")[1])
    head = b"\x01" + (b"\x04" + _streams(0, blocks) if blocks else b"")
    said = [n for n, _ in full] + empty
    head += b"\x05" + _n(len(said))
    if empty:
        bits = lambda flags: bytes(sum(1 << (7 - k) for k, f in enumerate(flags[i:i + 8]) if f) for i in range(0, len(flags), 8))    # noqa: E731
        one = bits([False] * len(full) + [True] * len(empty))
        two = bits([not n.endswith("/") for n in empty])
        head += b"\x0e" + _n(len(one)) + one + b"\x0f" + _n(len(two)) + two
    words = b"\x00" + b"".join(n.rstrip("/").encode("utf-16-le") + b"\0\0" for n in said)
    head += b"\x11" + _n(len(words)) + words
    if attributes:
        some = b"\x01\x00" + b"".join(struct.pack("<I", attributes.get(n, 0x20)) for n in said)
        head += b"\x15" + _n(len(some)) + some
    head += b"\x00\x00"
    if names:
        at, block = put(head, "lzma", [(len(head), zlib.crc32(head))], "names")
        head = b"\x17" + _streams(at, [block], parts=False)
    start = struct.pack("<QQI", len(body), len(head), zlib.crc32(head))
    whole = b"7z\xbc\xaf\x27\x1c\x00\x04" + struct.pack("<I", zlib.crc32(start)) + start + body + head
    return pieces(name + ".7z", whole, volume) if volume else [(name + ".7z", Roll(whole))]


# zip ------------------------------------------------------------------------------------------------------------------

def _step(x):
    for _ in range(8):
        x = x >> 1 ^ (0xEDB88320 if x & 1 else 0)
    return x


_STEPS = [_step(i) for i in range(256)]


def _old_lock(password, data):
    """PKWARE's first lock, from 1990."""
    a, b, c, out = 0x12345678, 0x23456789, 0x34567890, bytearray()
    for i, x in enumerate(password.encode() + data):
        if i >= len(password.encode()):
            t = (c | 2) & 0xFFFF
            out.append(x ^ (t * (t ^ 1) >> 8 & 255))
        a = _STEPS[(a ^ x) & 255] ^ a >> 8
        b = ((b + (a & 255)) * 134775813 + 1) & 0xFFFFFFFF
        c = _STEPS[(c ^ b >> 24) & 255] ^ c >> 8
    return bytes(out)


def _count_lock(key, data):
    """WinZip's: a counter is locked, the smallest digit first, and mixed in."""
    blocks = b"".join(i.to_bytes(16, "little") for i in range(1, len(data) // 16 + 2))
    n = len(data)
    return (int.from_bytes(data, "big") ^ int.from_bytes(lock(key, blocks)[:n], "big")).to_bytes(n, "big")


def zipped(files, name="post", password="", how="deflate", strength=3, volume=0, modes=None):
    """`strength`: 1 to 3 for WinZip's AES, 0 for the lock from 1990. `modes`: {name: what Unix notes about it}"""
    body, listed = b"", b""
    for n, data in files:
        film = _film(data)
        data = film.read(0, film.size)
        crc, raw = zlib.crc32(data), n.encode()
        method, packed = 0, data
        if how == "deflate" and data:
            z = zlib.compressobj(9, zlib.DEFLATED, -15)
            method, packed = 8, z.compress(data) + z.flush()
        flags, extra = 0x800, b""
        if password and data:
            flags |= 1
            if strength:
                size = 8 + strength * 8
                salt = _salt(n, size // 2)
                keys = hashlib.pbkdf2_hmac("sha1", password.encode(), salt, 1000, size * 2 + 2)
                packed = _count_lock(keys[:size], packed)
                packed = salt + keys[-2:] + packed + hmac.new(keys[size:size * 2], packed, "sha1").digest()[:10]
                extra, method, crc = struct.pack("<HHHHBH", 0x9901, 7, 2, 0x4541, strength, method), 99, 0
            else:
                packed = _old_lock(password, _salt(n, 11) + bytes([crc >> 24]) + packed)
        about = struct.pack("<HHHHIIIHH", flags, method, 0, 0x5821, crc, len(packed), len(data), len(raw), len(extra))
        listed += b"PK\x01\x02" + struct.pack("<HH", 0x31E, 51) + about + struct.pack("<HHHII", 0, 0, 0, (modes or {}).get(n, 0o100644) << 16, len(body)) + raw + extra
        body += b"PK\x03\x04" + struct.pack("<H", 51) + about + raw + extra + packed
    whole = body + listed + b"PK\x05\x06" + struct.pack("<HHHHIIH", 0, 0, len(files), len(files), len(listed), len(body), 0)
    return pieces(name + ".zip", whole, volume) if volume else [(name + ".zip", Roll(whole))]


# in pieces --------------------------------------------------------------------------------------------------------------

def pieces(name, data, size):
    """name.001, name.002 and so on."""
    film, out = _film(data), []
    for at in range(0, film.size, size):
        r = Roll()
        r.add(film, at, min(size, film.size - at))
        out.append(("{}.{:03}".format(name, len(out) + 1), r))
    return out


# one of each --------------------------------------------------------------------------------------------------------------

# RAR 4 treats passwords of more than 28 letters in a way of its own.
LONG = "a password with thirty letters"


def samples():
    """{kind: (files of the archive, password, what is in it)}"""
    text = b"".join(b"The %d lanterns of the harbour were counted twice. " % (i * i % 9973) for i in range(8000))
    film = b"\x1aE\xdf\xa3" + b"".join(hashlib.sha256(b"%d" % i).digest() for i in range(9000))
    # Longer than the window it is packed with, so that copies go round its end.
    long = b"".join(text[i * 977 % 300_000:][:30_000] + film[i * 311 % 200_000:][:3_000] for i in range(60))
    files = [("Paper Lanterns/film.mkv", film), ("Paper Lanterns/film.srt", text), ("empty.nfo", b""), ("räksmörgås.txt", text[:777])]
    big = files + [("long.txt", long)]
    v = 70_000
    out = {
        "rar5": (rar5(files), "", files),
        "rar5-volumes": (rar5(files, volume=v), "", files),
        "rar5-old-names": (rar5(files, volume=v, old=True), "", files),
        "rar5-locked": (rar5(files, volume=v, password="lantern"), "lantern", files),
        "rar5-plain-sums": (rar5(files, volume=v, password="lantern", hidden=False), "lantern", files),
        "rar5-locked-names": (rar5(files, volume=v, password=LONG, names=True), LONG, files),
        "rar4": (rar4(files), "", files),
        "rar4-volumes": (rar4(files, volume=v), "", files),
        "rar4-old-names": (rar4(files, volume=v, old=True), "", files),
        "rar4-locked": (rar4(files, volume=v, password="lantern"), "lantern", files),
        "rar4-locked-names": (rar4(files, volume=v, password=LONG, names=True), LONG, files),
        "7z-copy": (seven(files, how="copy", volume=v), "", files),
        "7z-lzma": (seven(big, how="lzma"), "", big),
        "7z-lzma2": (seven(big, how="lzma2", volume=v), "", big),
        "7z-locked": (seven(files, how="copy", password="lantern"), "lantern", files),
        "7z-locked-names": (seven(big, password=LONG, names=True), LONG, big),
        "zip-store": (zipped(files, how="store"), "", files),
        "zip-deflate": (zipped(big, volume=v), "", big),
        "zip-aes": (zipped(files, password="lantern"), "lantern", files),
        "zip-aes-128": (zipped(files, password="lantern", strength=1, how="store"), "lantern", files),
        "zip-old-lock": (zipped(files, password="lantern", strength=0), "lantern", files),
        "pieces": (pieces("film.mkv", film, v), "", [("film.mkv", film)]),
        # What posts are made of now and then: a zip with a RAR in it.
        "inside": (zipped([(n, bytes(r)) for n, r in rar5(files, name="inner", volume=v)] + [("readme.txt", b"Hello.")], how="store"), "", files + [("readme.txt", b"Hello.")]),
    }
    return out


def main(folder):
    told = {}
    for kind, (files, password, inside) in samples().items():
        os.makedirs(os.path.join(folder, kind))
        for name, roll in files:
            with open(os.path.join(folder, kind, name), "wb") as f:
                f.write(bytes(roll))
        told[kind] = {"files": [n for n, _ in files], "password": password, "inside": [{"name": n, "bytes": len(d), "crc": zlib.crc32(d)} for n, d in inside]}
    with open(os.path.join(folder, "told.json"), "w") as f:
        json.dump(told, f)


if __name__ == "__main__":
    main(sys.argv[1])

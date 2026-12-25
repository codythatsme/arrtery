"""Writes sets of .par2 files, as they are posted beside a download so that what gets lost can be mended.

Written from the Parity Volume Set Specification 2.0, and by itself: arrtery's own reader (server/shared/par2) shares
nothing with it, so that neither can hide a mistake of the other.

    par2.create([("Tide.mkv", b"...")], base="Tide", block=4096, recovery=7)

gives {"Tide.par2": ..., "Tide.vol000+01.par2": ..., "Tide.vol001+02.par2": ..., "Tide.vol003+04.par2": ...}. The first has
no recovery blocks and says what there is. A megabyte with ten recovery blocks takes about a tenth of a second.
"""
import hashlib
import struct
import zlib

FIELD = 0x1100B
MOST_BLOCKS = 32768


def _md5(data):
    return hashlib.md5(data).digest()


def packet(set_id, kind, body):
    """One packet: a mark to find it by, how long it is, a checksum of the rest, whose it is, what it is."""
    body += bytes(-len(body) % 4)
    rest = set_id + b"PAR 2.0\0" + kind.ljust(8, b"\0") + body
    return b"PAR2\0PKT" + struct.pack("<Q", 32 + len(rest)) + _md5(rest) + rest


# The field: words of sixteen bits, where adding is an exclusive or ------------------------------------------------

_powers = [1]
for _ in range(65534):
    x = _powers[-1] << 1
    _powers.append(x ^ FIELD if x >> 16 else x)


def constants(n):
    """Which power of two each block has: all that go through every word there is."""
    return [i for i in range(65535) if i % 3 and i % 5 and i % 17 and i % 257][:n]


def _tables(by):
    """What a word times two to this power is, from its lower and from its upper half: the lower and the upper half of
    each, as tables for bytes.translate."""
    bits = [_powers[(by + i) % 65535] for i in range(16)]
    out = []
    for half in (bits[:8], bits[8:]):
        words = [0]
        for bit in half:
            words += [w ^ bit for w in words]
        out += [bytes(w & 255 for w in words), bytes(w >> 8 for w in words)]
    return out


def recovery_block(blocks, exponent):
    """The sum of all blocks, each times its constant to the power of `exponent`."""
    size = len(blocks[0])
    low = high = 0
    for block, by in zip(blocks, constants(len(blocks))):
        ll, lh, hl, hh = _tables(by * exponent % 65535)
        even, odd = block[0::2], block[1::2]
        low ^= int.from_bytes(even.translate(ll), "little") ^ int.from_bytes(odd.translate(hl), "little")
        high ^= int.from_bytes(even.translate(lh), "little") ^ int.from_bytes(odd.translate(hh), "little")
    out = bytearray(size)
    out[0::2] = low.to_bytes(size // 2, "little")
    out[1::2] = high.to_bytes(size // 2, "little")
    return bytes(out)


# The files ----------------------------------------------------------------------------------------------------------

def size_of_block(total, blocks=100):
    """Such that this many bytes are about so many blocks."""
    return max(4, -(-total // blocks) + 3 & ~3)


def volumes(recovery, first=0):
    """[(first exponent, how many)]: one, two, four and so on, as nearly everybody cuts them up."""
    out, n = [], 1
    while recovery > 0:
        n = min(n, recovery)
        out.append((first, n))
        first, recovery, n = first + n, recovery - n, n * 2
    return out


def create(files, base="post", block=None, recovery=0, first=0, cut=None, creator="arrtery's pretend world"):
    """{name: bytes} for `files`, a list of (name, bytes). `recovery`: how many recovery blocks. `cut`: [(first exponent, how
    many)], one for each volume, where they should not be one, two, four..."""
    block = block or size_of_block(sum(len(data) for _, data in files))
    if block % 4 or block <= 0:
        raise ValueError("a block is a multiple of four bytes long")
    known = []
    for name, data in files:
        if not data and not name:
            raise ValueError("a file without a name")
        # The specification does not say whether the zeros behind the name count for the id. For everybody else they do not.
        about = _md5(data[:16384]) + struct.pack("<Q", len(data)) + name.encode()
        known.append((_md5(about), about, data))
    # In the order of their ids, taken for numbers whose last byte is the highest. That order also counts the blocks.
    known.sort(key=lambda k: k[0][::-1])
    main = struct.pack("<QI", block, len(known)) + b"".join(k[0] for k in known)
    ours = _md5(main)
    packets, blocks = [packet(ours, b"Main", main)], []
    for ident, about, data in known:
        own = [data[i:i + block].ljust(block, b"\0") for i in range(0, len(data), block)]
        packets.append(packet(ours, b"FileDesc", ident + _md5(data) + about))
        packets.append(packet(ours, b"IFSC", ident + b"".join(_md5(b) + struct.pack("<I", zlib.crc32(b)) for b in own)))
        blocks += own
    if len(blocks) > MOST_BLOCKS:
        raise ValueError("{} blocks are more than there can be".format(len(blocks)))
    packets.append(packet(ours, b"Creator", creator.encode()))
    out = {base + ".par2": b"".join(packets)}
    if not blocks:
        return out
    cut = volumes(recovery, first) if cut is None else cut
    wide = max(3, len(str(max([a + n for a, n in cut], default=0))))
    for start, n in cut:
        # Everything that says what there is stands in every volume again, some of it between the recovery blocks.
        body = b""
        for i, e in enumerate(range(start, start + n)):
            body += packet(ours, b"RecvSlic", struct.pack("<I", e) + recovery_block(blocks, e)) + packets[i % len(packets)]
        out["{}.vol{:0{w}}+{:02}.par2".format(base, start, n, w=wide)] = body + b"".join(packets)
    return out

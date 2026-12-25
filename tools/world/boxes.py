"""What people put their files into before they post them: archives, and what repairs them.

`BOXES` has one maker for each kind of archive: (files, password, volume) -> [(name of the volume without its beginning,
bytes)]. `files` is [(name, bytes)]. `repair` makes what mends them. Whoever teaches this world another kind puts it in
there, and into `HABITS` in upload.py whose habit it is.
"""
import struct
import zlib

from . import par2

CRC = [0] * 256
for _i in range(256):
    _c = _i
    for _ in range(8):
        _c = _c >> 1 ^ (0xEDB88320 if _c & 1 else 0)
    CRC[_i] = _c


def zipped(files, password="", volume=0):
    """A zip as APPNOTE.TXT describes it, nothing in it made smaller. With a password it is locked in the old way, which is all
    that everybody can open."""
    out, index = [], []
    at = 0
    for name, data in files:
        raw, crc = name.encode(), zlib.crc32(data)
        flags = 0x800 | (1 if password else 0)
        body = locked(data, password.encode(), crc) if password else data
        # version, flags, stored, time, day, checksum, both sizes, length of the name, nothing extra
        about = struct.pack("<HHHHHIIIHH", 20, flags, 0, 0x6000, 0x5D98, crc, len(body), len(data), len(raw), 0)
        head = b"PK\x03\x04" + about + raw
        index.append(b"PK\x01\x02" + struct.pack("<H", 20) + about + struct.pack("<HHHII", 0, 0, 0, 0, at) + raw)
        out += [head, body]
        at += len(head) + len(body)
    table = b"".join(index)
    out += [table, b"PK\x05\x06" + struct.pack("<HHHHIIH", 0, 0, len(index), len(index), len(table), at, 0)]
    return [(".zip", b"".join(out))]


def locked(data, password, crc):
    a, b, c = 0x12345678, 0x23456789, 0x34567890
    table = CRC

    def turn(a, b, c, byte):
        a = a >> 8 ^ table[(a ^ byte) & 255]
        b = ((b + (a & 255)) * 134775813 + 1) & 0xFFFFFFFF
        return a, b, c >> 8 ^ table[(c ^ b >> 24) & 255]
    for byte in password:
        a, b, c = turn(a, b, c, byte)
    out = bytearray()
    # Twelve bytes that say nothing, and the last of them whether the password was right.
    for byte in b"pretending.." [:11] + bytes([crc >> 24]) + data:
        t = (c | 2) & 0xFFFF
        out.append(byte ^ (t * (t ^ 1) >> 8 & 255))
        a, b, c = turn(a, b, c, byte)
    return bytes(out)


BOXES = {"zip": zipped}


def repair(files):
    """What people post beside an archive: enough to mend a tenth of it, in pieces of which a reader takes no more than it needs."""
    return [(name[4:], data) for name, data in par2.create(files, base="post", block=par2.size_of_block(sum(len(d) for _, d in files), 60), recovery=9).items()]

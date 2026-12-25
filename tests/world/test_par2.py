"""The sets that the pretend world posts are the ones that everybody else would have made."""
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
from world import par2                  # noqa: E402


def steps(n, by):
    return bytes((i * i * by + i * 7) & 255 for i in range(n))


FILES = [("Tide.bin", steps(1003, 31)), ("Tide é.nfo", steps(130, 5))]
# The checksum of each packet that par2cmdline 1.0.0 writes about these files, with blocks of 200 bytes.
THEIRS = {
    b"FileDesc": {"5464921b39a364daca0c82f6392431a0", "5015c809b120dbbac26980e6485cadc3"},              # checksums
    b"IFSC\0\0\0\0": {"9da9fd28516b7df15e1aa023492b9a6d", "a1fd6ee4c3166ca9e52995c4e1d550f2"},          # checksums
    b"Main\0\0\0\0": {"680087839aa44b0d94cf8739be4fe354"},                                              # checksum
    b"RecvSlic": {"f1b821db6300e83a383452620b9be744", "2a613b961e30d24ec9ea677ddbb8a9e5", "c611877a798158a84cd9fff74446075d"},  # checksums
}


def packets(data):
    """[(kind, checksum, all of it)]"""
    at = 0
    while at < len(data):
        assert data[at:at + 8] == b"PAR2\0PKT"
        long = int.from_bytes(data[at + 8:at + 16], "little")
        yield data[at + 56:at + 64], data[at + 16:at + 32].hex(), data[at:at + long]
        at += long


def product(a, b):
    out = 0
    for i in range(16):
        if b >> i & 1:
            out ^= a << i
    for i in range(30, 15, -1):
        if out >> i & 1:
            out ^= 0x1100B << (i - 16)
    return out


class Par2(unittest.TestCase):
    def test_every_packet_is_the_one_a_well_known_program_writes(self):
        ours = {}
        for data in par2.create(FILES, "Tide", 200, 3).values():
            for kind, checksum, _ in packets(data):
                ours.setdefault(kind, set()).add(checksum)
        del ours[b"Creator\0"]
        self.assertEqual(ours, THEIRS)

    def test_volumes_are_named_by_what_is_in_them_and_say_everything_again(self):
        made = par2.create(FILES, "Tide", 200, 6, first=9)
        self.assertEqual(list(made), ["Tide.par2", "Tide.vol009+01.par2", "Tide.vol010+02.par2", "Tide.vol012+03.par2"])
        first = {k for k, _, _ in packets(made["Tide.par2"])}
        self.assertEqual(first, {b"Main\0\0\0\0", b"FileDesc", b"IFSC\0\0\0\0", b"Creator\0"})
        for name in list(made)[1:]:
            self.assertEqual({k for k, _, _ in packets(made[name])}, first | {b"RecvSlic"})
        exponents = [int.from_bytes(p[64:68], "little") for name in made for k, _, p in packets(made[name]) if k == b"RecvSlic"]
        self.assertEqual(exponents, [9, 10, 11, 12, 13, 14])

    def test_recovery_blocks_are_sums_in_the_field(self):
        blocks = [steps(8, 3), steps(8, 5), steps(8, 11)]
        self.assertEqual([par2._powers[c] for c in par2.constants(11)], [2, 4, 16, 128, 256, 2048, 8192, 16384, 4107, 32856, 17132])
        for exponent in (0, 1, 2, 70):
            want = []
            for w in range(0, 8, 2):
                total = 0
                for block, constant in zip(blocks, (2, 4, 16)):
                    by = 1
                    for _ in range(exponent):
                        by = product(by, constant)
                    total ^= product(int.from_bytes(block[w:w + 2], "little"), by)
                want.append(total.to_bytes(2, "little"))
            self.assertEqual(par2.recovery_block(blocks, exponent), b"".join(want))

    def test_it_is_quick_and_refuses_nonsense(self):
        began = time.monotonic()
        par2.create([("film.mkv", steps(251, 3) * 8000)], "film", 40_000, 10)
        self.assertLess(time.monotonic() - began, 5)
        for block in (0, 6, -4):
            with self.assertRaises(ValueError):
                par2.create(FILES, "Tide", block or 1)
        with self.assertRaises(ValueError):
            par2.create([("large", bytes(4 * 32769))], "large", 4)
        self.assertEqual(list(par2.create([("empty.nfo", b"")], "empty", 4, 3)), ["empty.par2"])


if __name__ == "__main__":
    unittest.main()

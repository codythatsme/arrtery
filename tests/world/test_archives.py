"""What the pretend world's archives are, held against the formats' documents and what Python itself can read. That real programs
open every one of them was tried by hand with rar 6.24, 7-Zip 24.09 and bsdtar, which are not here."""
import io
import os
import struct
import sys
import tempfile
import unittest
import zipfile
import zlib

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "tools", "world"))
import archives     # noqa: E402

FILM = b"\x1aE\xdf\xa3" + bytes(range(256)) * 700


class Archives(unittest.TestCase):
    def test_noughts_have_the_sum_that_zlib_says(self):
        for n in (0, 1, 7, 4096, 1_000_003):
            self.assertEqual(archives.crc_of_noughts(n, zlib.crc32(b"abc")), zlib.crc32(b"abc" + bytes(n)))

    def test_aes_is_that_of_the_standard(self):
        plain = bytes.fromhex("00112233445566778899aabbccddeeff")  # check: invented
        for size, want in ((16, "69c4e0d86a7b0430d8cdb78070b4c55a"), (32, "8ea2b7ca516745bfeafc49904b496089")):  # check: invented
            self.assertEqual(archives._aes(bytes(range(size)), plain).hex(), want)

    def test_both_ways_to_lock_say_the_same(self):
        data, iv = bytes(range(256)) * 100, bytes(range(16))
        self.assertEqual(archives.lock(bytes(range(32)), data, iv), archives._aes(bytes(range(32)), data, iv))

    def test_a_film_of_eight_gigabytes_takes_no_room(self):
        film = archives.Film(FILM, 8_000_000_000)
        volumes = archives.rar5([("film.mkv", film)], volume=50_000_000)
        self.assertEqual([n for n, _ in volumes][::160], ["post.part001.rar", "post.part161.rar"])
        self.assertTrue(all(len(r) <= 50_000_000 for _, r in volumes))
        self.assertGreater(sum(len(r) for _, r in volumes), 8_000_000_000)
        self.assertEqual(volumes[0][1].read(0, 7), b"Rar!\x1a\x07\x01")
        self.assertIn(FILM[:64], volumes[0][1].read(0, 400))
        self.assertEqual(volumes[7][1].read(1_000_000, 16), bytes(16))

    def test_headers_have_their_sums(self):
        first = bytes(archives.rar5([("a.txt", b"abc")])[0][1])
        self.assertEqual(struct.unpack_from("<I", first, 8)[0], zlib.crc32(first[12:12 + 1 + first[12]]))
        old = bytes(archives.rar4([("a.txt", b"abc")])[0][1])
        self.assertEqual(struct.unpack_from("<H", old, 7)[0], zlib.crc32(old[9:20]) & 0xFFFF)

    def test_volumes_are_named_as_rar_names_them(self):
        files = [("film.mkv", FILM)]
        self.assertEqual([n for n, _ in archives.rar4(files, volume=70_000, old=True)], ["post.rar", "post.r00", "post.r01"])
        self.assertEqual([n for n, _ in archives.rar4(files, volume=70_000)][:2], ["post.part01.rar", "post.part02.rar"])
        self.assertEqual(archives._names("x", 103, True)[-2:], ["x.s00", "x.s01"])

    def test_python_reads_the_zips(self):
        files = [("a/film.mkv", FILM), ("räksmörgås.txt", b"Hello. " * 99), ("empty", b"")]
        for how in ({}, {"how": "store"}, {"password": "lantern", "strength": 0}):
            with zipfile.ZipFile(io.BytesIO(bytes(archives.zipped(files, **how)[0][1]))) as z:
                self.assertEqual([(n, z.read(n, pwd=b"lantern")) for n in z.namelist()], files)

    def test_pieces_are_the_whole(self):
        cut = archives.pieces("film.mkv", FILM, 50_000)
        self.assertEqual(cut[1][0], "film.mkv.002")
        self.assertEqual(b"".join(bytes(r) for _, r in cut), FILM)

    def test_one_of_each_is_written(self):
        with tempfile.TemporaryDirectory() as folder:
            archives.main(folder)
            self.assertIn("told.json", os.listdir(folder))
            self.assertGreater(len(os.listdir(folder)), 20)


if __name__ == "__main__":
    unittest.main()

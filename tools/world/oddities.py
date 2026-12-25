"""Posts that are put together in a way nobody thinks of first: names with folders in them, sets for repairs that describe
something else as well, archives that do not open beside a film. They are written into a folder for the tests of arrtery's own
engine (server/extensions/usenet/oddities_tests.blood), which fetches them from news servers of its own.

    python3 tools/world/oddities.py FOLDER

leaves a folder for each, and `told.json` with what is in it, which articles are gone, and what should come of it.
"""
import hashlib
import json
import os
import sys
import zlib

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from world import archives, par2     # noqa: E402

FILM = "a.film.mkv"
# How much is free on the disk, where that matters. The last gigabyte is left alone.
ROOM = {"more than there is room for": 1_000_500_000}


NOTHING_SAYS = "failed Flaw.Missing: Some of it is missing, and nothing says how to repair it."


def film(seed, n=40_000):
    return b"\x1aE\xdf\xa3" + b"".join(hashlib.sha256(b"%d %d" % (seed, i)).digest() for i in range(n // 32))


def rar(files, base="x", volume=9_000, **more):
    return [(name, bytes(roll)) for name, roll in archives.rar5(files, base, volume, **more)]


def set_of(files, recovery=0, base="x", block=2_000, **more):
    return list(par2.create(files, base=base, block=block, recovery=recovery, **more).items())


def oddities():
    """{what: (files as posted, "file.article" of what is gone, what it comes to, {name: bytes} that is handed over)}"""
    a, b, text = film(1), film(2), b"1\n00:00:01,000 --> 00:00:02,000\nHello.\n"
    volumes, long, cyrillic = rar([(FILM, a)]), "Paper.Lanterns." + "x" * 170, "Бумажные.фонари." + "ж" * 90
    folders = [("Season 1/" + FILM, a), ("Subs/a.film.en.srt", text)]
    deep = "/".join(["d" * 199] * 7) + "/" + FILM
    done = lambda *files: ("done", dict(files))
    # Nine thousand blocks that are not what they should be, and as many that could stand in for them, if anybody believed them.
    much = film(3, 36_000)
    all_wrong = set_of([(FILM, much)], base="much", block=4)
    main = all_wrong[0][1]
    all_wrong.append(("much.vol0+9100.par2", main + b"".join(par2.packet(main[32:48], b"RecvSlic", i.to_bytes(4, "little") + b"none") for i in range(9_100))))
    words = text * 200
    season = [("s01e01.mkv", a), ("s01e02.mkv", b), ("s01e03.mkv", much)]
    ones = set_of([("s01e01.mkv", a)], 9, base="s01e01")
    # Each episode with a set of its own, first the film, then what describes it, then its volumes.
    each = [season[0], (ones[0]), season[1]] + set_of([season[1]], 9, base="s01e02") + ones[1:] + [season[2]] + set_of([season[2]], 9, base="s01e03")
    first, second = rar([("e1.mkv", a)], "s01e01"), rar([("e2.mkv", b)], "s01e02")
    packed = second + set_of(second, 9, base="s01e02") + first + set_of(first, 9, base="s01e01")
    twice = lambda n, m: [(FILM, a)] + set_of([(FILM, a)], n) + set_of([(FILM, a), ("a.film.nfo", text)], m, base="y")
    out = {
        # Whoever posts a folder has it in the names.
        "folders": ([(FILM, a), ("a.film.en.srt", text)] + set_of(folders), [], *done(*folders)),
        "folders, and a piece is gone": ([(FILM, a), ("a.film.en.srt", text)] + set_of(folders, 3), ["0.4"], *done(*folders)),
        "two episodes, one of them in a folder": ([("s01e01.mkv", a), ("s01e02.mkv", b)] + set_of([("s01e01.mkv", a), ("Extra/s01e02.mkv", b)]), [], *done(("s01e01.mkv", a), ("Extra/s01e02.mkv", b))),
        "archives in a folder": (volumes + set_of([("Disc 1/" + n, d) for n, d in volumes]), [], *done((FILM, a))),
        # A sample that the list leaves out, and one whose articles are gone. Something else that was never posted.
        "a sample nobody posted": (volumes + set_of(volumes + [("x-sample.mkv", b)], 1), [], *done((FILM, a))),
        "a sample that is gone": ([("x-sample.mkv", b)] + volumes + set_of(volumes + [("x-sample.mkv", b)], 1), ["0.{}".format(i) for i in range(14)], *done((FILM, a))),
        "a second film nobody posted": ([(FILM, a)] + set_of([(FILM, a), ("bonus.mkv", b)], 1), [], *done((FILM, a))),
        "names that only the set knows, and too few to repair": ([("0c81f3e2d190bc", a)] + set_of([(FILM, a), ("bonus.mkv", b)], 1), [], *done((FILM, a))),
        "a set of something else": (volumes + set_of(volumes, 1) + set_of([("other.mkv", b)], 1, base="other"), [], *done((FILM, a))),
        "a set of something else, and a piece is gone": (volumes + set_of(volumes, 3) + set_of([("other.mkv", b)], 1, base="other"), ["1.1"], *done((FILM, a))),
        # And what does matter.
        "a volume nobody posted": (volumes[:2] + volumes[3:] + set_of(volumes, 1), [], "failed Flaw.Missing: Not all of it was posted. One of its files is not there. It is x.part03.rar.", {}),
        "a film that was broken when it was posted": ([(FILM, a[:9_000] + b"?" * 9_000 + a[18_000:])] + set_of([(FILM, a)], 1), [], "failed Flaw.Damaged: It was broken when it was posted, and 4 more pieces would be needed to repair it than there are.", {}),
        # The set describes what is in the archives.
        "a set of the film inside": (volumes + set_of([(FILM, a)], 1), [], *done((FILM, a))),
        # With enough in the only file of it to put the film together out of them.
        "a set of the film inside, and enough of it": (volumes + set_of([(FILM, a)], 9, cut=[(0, 9)])[1:], [], *done((FILM, a))),
        # It comes to three megabytes, and there is half of one.
        "more than there is room for": ([(n, bytes(r)) for n, r in archives.zipped([(FILM, a[:200] + bytes(3_000_000))], "x")], [],
                                        "waiting Cause.Storage: There is not enough room to unpack it. 1 GB more are needed where downloads are kept.", {}),
        # What a disk refuses is not the disk's fault.
        "volumes with long names": ([(long + n[1:], d) for n, d in volumes], [], *done((FILM, a))),
        "volumes with long Cyrillic names": ([(cyrillic + n[1:], d) for n, d in volumes], [], *done((FILM, a))),
        "six hundred folders": ([(FILM, a)] + set_of([("d/" * 600 + FILM, a)]), [], *done(("d/" * 7 + FILM, a))),
        "a film where another has its folder": ([("x.mkv", a), ("b.mkv", b)] + set_of([("x.mkv", a), ("x.mkv/b.mkv", b)]), [], "done", None),
        "a path as long as no disk takes": (rar([(deep, a)]), [], *done(("d" * 199 + "/" + "d" * 199 + "/" + FILM, a))),
        "more to repair than there is memory for": ([(FILM, bytes(len(much)))] + all_wrong, [], "failed Flaw.Damaged: 9001 pieces of it are missing, and to work out as many takes more memory than arrtery takes for it.", {}),
        # Beside a film nobody misses it.
        "subtitles behind a lock": (volumes + rar([("a.film.srt", text)], "x.subs", 0, password="lantern"), [], *done((FILM, a))),
        "subtitles behind a lock, and the film as it is": ([(FILM, a)] + rar([("a.film.srt", text)], "x.subs", 0, password="lantern"), [], *done((FILM, a))),
        "a film behind a lock": (rar([(FILM, a)], password="lantern"), [], "failed Flaw.Locked: It is locked, and nobody said with which password.", {}),
        # A hole that no set speaks of. Whoever plays it finds noughts in it, and it says how long it is all the same.
        "an episode with a hole, and the index of its set is gone": (each, ["2.4", "3.0"], *done(*season)),
        "archives of an episode with a hole, and the index of its set is gone": (packed, ["1.1", "{}.0".format(len(second) + 0)], *done(("e1.mkv", a), ("e2.mkv", b))),
        "an episode with a hole, and only the others have a set": ([("s01e01.mkv", a)] + set_of([("s01e01.mkv", a)], 9, base="s01e01") + [("s01e02.mkv", b)], ["{}.4".format(len(ones) + 1)], NOTHING_SAYS, {}),
        "a film with a hole beside archives that have a set": (volumes + set_of(volumes, 9) + [("b.film.mkv", b)], ["{}.4".format(len(volumes) + len(set_of(volumes, 9)))], NOTHING_SAYS, {}),
        "a film with a hole, and a set about its subtitles": ([(FILM, a), ("a.film.srt", words)] + set_of([("a.film.srt", words)], 9, base="a.film.srt"), ["0.4"], NOTHING_SAYS, {}),
        "subtitles with a hole beside a film that is whole": ([(FILM, a), ("a.film.srt", words)] + set_of([(FILM, a)], 9), ["1.1"], *done((FILM, a))),
        "a film with a hole, too little to repair it, and enough for its subtitles": ([(FILM, a), ("a.film.srt", words)] + set_of([(FILM, a)], 1) + set_of([("a.film.srt", words)], 9, base="a.film.srt"), ["0.4"], "failed Flaw.Missing: 1 more pieces would be needed to repair it, and nobody has them.", {}),
        "a set of the film inside, enough of it, and a hole in an archive": (volumes + set_of([(FILM, a)], 9, cut=[(0, 9)]), ["1.1"], NOTHING_SAYS, {}),
        # The subject is a riddle that ends like an archive, and nothing at all came of one of them.
        "a volume that is gone, and only its set knows its name": ([("0c81f3e2d190bc.part{}.rar".format(i + 1), d) for i, (_, d) in enumerate(volumes)] + set_of(volumes, 9), ["2.{}".format(i) for i in range(4)], *done((FILM, a))),
        # Two sets for one film. Whichever is looked at first, one of them has enough.
        "a set with too little, and one with enough": (twice(1, 9), ["0.1", "0.7"], *done((FILM, a))),
        "a set with enough, and one with too little": (twice(9, 1), ["0.1", "0.7"], *done((FILM, a))),
        # Nothing is wrong with the film.
        "a film that is whole, and the only file that describes it is not": ([(FILM, a)] + set_of([(FILM, a)]), ["1.0"], *done((FILM, a))),
        "programs beside a film": ([(FILM, a), ("codec.exe", b"MZ" + bytes(500)), ("play me.lnk", bytes(80))], [], *done((FILM, a))),
        "a program and no film": ([("a.film.exe", b"MZ" + bytes(500))], [], "failed Flaw.Unfit: There is a program in it, and no video.", {}),
    }
    return out


def main(folder):
    told = []
    for i, (what, (files, gone, said, there)) in enumerate(oddities().items()):
        os.makedirs(os.path.join(folder, str(i)))
        for k, (_, data) in enumerate(files):
            with open(os.path.join(folder, str(i), str(k)), "wb") as f:
                f.write(data)
        told.append({"what": what, "files": [n for n, _ in files], "gone": gone, "said": said, "room": ROOM.get(what, 0),
                     "there": None if there is None else sorted("{} {} {}".format(n, len(d), zlib.crc32(d)) for n, d in there.items())})
    with open(os.path.join(folder, "told.json"), "w") as f:
        json.dump(told, f)


if __name__ == "__main__":
    main(sys.argv[1])

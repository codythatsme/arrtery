"""What people put their files into before they post them, and what they post beside it to mend it.

`BOXES` has a maker for each kind: (files, base, password, volume) -> [(name of a file, bytes)]. `files` is [(name, bytes)],
`base` what all of it is called, and `volume` how large one file may be. How archives look inside is in archives.py, and what
is there for repairs in par2.py.
"""
from . import archives, par2


def _all(rolls):
    return [(name, roll if isinstance(roll, bytes) else roll.read(0, len(roll))) for name, roll in rolls]


BOXES = {
    "rar": lambda files, base, password, volume: _all(archives.rar5(files, base, volume, password)),
    # Behind a lock that hides the names of what is in it as well.
    "rar-shut": lambda files, base, password, volume: _all(archives.rar5(files, base, volume, password, names=bool(password))),
    # .rar, .r00, .r01, as it was done for twenty years.
    "rar4": lambda files, base, password, volume: _all(archives.rar4(files, base, volume, password, old=True)),
    # .7z.001, .7z.002
    "7z": lambda files, base, password, volume: _all(archives.seven(files, base, password, how="copy", volume=volume)),
    # The same made smaller first, as nobody should do with a video and some do all the same.
    "7z-packed": lambda files, base, password, volume: _all(archives.seven(files, base, password, names=bool(password), how="lzma", volume=volume)),
    "zip": lambda files, base, password, volume: _all(archives.zipped(files, base, password)),
}


def repair(files, base, recovery=9):
    """Enough to mend a sixth of it, in pieces of which a reader takes no more than it needs."""
    block = par2.size_of_block(sum(len(d) for _, d in files), 60)
    return list(par2.create(files, base=base, block=block, recovery=recovery).items())

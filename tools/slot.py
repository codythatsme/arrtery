#!/usr/bin/env python3
"""Run a heavy command when one of a few machine-wide slots is free, at low priority.

    ./dev slot blood build app.main

Several checkouts may be building at once. Compilers here use one to two gigabytes each.
ARRTERY_SLOTS sets how many run together (default 2).

    tools/slot.py --alone blood check

takes no slot, but waits for other commands started this way in this checkout. Two Bloods in one checkout
do not wait for each other: the older gives up with "superseded by a newer owner".
"""
import fcntl
import os
import pathlib
import sys
import time

def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if sys.argv[1] == "--alone":
        folder = pathlib.Path(__file__).resolve().parent.parent / ".dev"
        folder.mkdir(exist_ok=True)
        f = open(folder / "blood.lock", "w")
        fcntl.flock(f, fcntl.LOCK_EX)
        os.set_inheritable(f.fileno(), True)
        os.execvp(sys.argv[2], sys.argv[2:])
    if os.environ.get("ARRTERY_IN_SLOT"):
        os.execvp(sys.argv[1], sys.argv[1:])
    home = pathlib.Path.home() / ".cache" / "arrtery" / "slots"
    home.mkdir(parents=True, exist_ok=True)
    slots = max(1, int(os.environ.get("ARRTERY_SLOTS", "2")))
    files = [open(home / str(i), "w") for i in range(slots)]
    began, told = time.monotonic(), False
    while True:
        for f in files:
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                continue
            os.set_inheritable(f.fileno(), True)  # the lock lives as long as the command does
            os.environ["ARRTERY_IN_SLOT"] = "1"
            os.nice(10)
            os.execvp(sys.argv[1], sys.argv[1:])
        if not told and time.monotonic() - began > 5:
            print("waiting for a build slot", file=sys.stderr)
            told = True
        time.sleep(0.25)

main()

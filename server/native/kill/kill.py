#!/usr/bin/env python3
"""Kill a process that is writing to the database, again and again, and look for what it was told is safe.

    server/native/kill/kill.py [program] [rounds]        # native.kill.main, 40: about 20 seconds

`native.kill.main` writes rows and `store.kill.main` keeps a download book. Every line the writer said must be said
again by its check afterwards, from a sound file, with nothing written by halves.
"""
import os
import pathlib
import random
import signal
import subprocess
import sys
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parents[3]


def build(name: str, folder: str) -> str:
    program = f"{folder}/writer"
    blood = ["blood", "build", name, "--dev", "-o", program]
    path = f"{pathlib.Path.home()}/.blood/bin:{os.environ['PATH']}"
    slot = [sys.executable, str(ROOT / "tools" / "slot.py")]
    subprocess.run([*slot, "--alone", *slot, *blood], cwd=ROOT, check=True, env={**os.environ, "PATH": path})
    return program


def main() -> None:
    name = next((a for a in sys.argv[1:] if not a.isdigit()), "native.kill.main")
    rounds = next((int(a) for a in sys.argv[1:] if a.isdigit()), 40)
    dice = random.Random(int(os.environ.get("SEED", time.time_ns())))
    told = 0
    with tempfile.TemporaryDirectory() as folder:
        program = build(name, folder)
        for turn in range(rounds):
            if turn % 10 == 0:  # a fresh one now and then keeps it small
                database, safe = f"{folder}/{turn}.db", set()
            writer = subprocess.Popen([program, database, "write"], stdout=subprocess.PIPE)
            time.sleep(dice.uniform(0.02, 0.4))
            writer.send_signal(signal.SIGKILL)
            said = writer.communicate()[0].split(b"\n")[:-1]  # a last line without its end was never said
            if writer.returncode != -signal.SIGKILL:
                sys.exit(f"round {turn}: the writer ended by itself")
            safe.update(said)
            told += len(said)
            if not os.path.exists(database):
                continue  # it had not even begun
            check = subprocess.run([program, database, "check"], stdout=subprocess.PIPE, timeout=60)
            sound, *there = check.stdout.splitlines() or [b"unreadable"]
            if check.returncode or sound != b"sound":
                sys.exit(f"round {turn}: the database is {sound.decode()}")
            lost = safe - set(there)
            if lost:
                sys.exit(f"round {turn}: {len(lost)} things were reported safe and are gone")
    if told < rounds:
        sys.exit("the writer was killed before it wrote anything, so this proved nothing")
    print(f"= killed {rounds} times: {told} things reported safe, all there, every file sound")


main()

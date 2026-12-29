#!/usr/bin/env python3
"""Run Blood's tests, or the browser app's, and end with one line that says how many ran.

    tools/unit.py --blood [-k NAME] [--tag TAG] [--skip-tag TAG]… [--db FOLDER] TARGET…
    tools/unit.py --ui [-k NAME]

What a failing test of tests/ left in out/e2e/<number>/ gets its name, and the last that its server said is shown.
"""
import argparse
import math
import os
import pathlib
import re
import shutil
import signal
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
STRICT = os.environ.get("ARRTERY_STRICT") == "1"


def blood(a):
    timeout = 1800
    if "week" in a.tag:
        # The mock clock also runs for a day after the household settles down.
        days = float(os.environ.get("ARRTERY_DAYS", "7"))
        pace = float(os.environ.get("ARRTERY_PACE", "330"))
        if not math.isfinite(days) or not math.isfinite(pace) or days < 0.25 or pace < 1:
            sys.exit("Use at least a quarter of a day and a pace of at least 1.")
        timeout += math.ceil((days + 1) * 86400 / pace)
    argv = ["blood"] + (["--db", a.db] if a.db else []) + ["test", *a.targets, f"--timeout={timeout}", "--slowest", "3"]
    argv += [w for t in a.tag for w in ("--tag", t)] + [w for t in a.skip_tag for w in ("--skip-tag", t)] + (["-k", a.k] if a.k else [])
    p = subprocess.run(argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
    if p.returncode and "no matching tests" in p.stdout:
        # `./dev` looks at the first line for this.
        print("skip tests: no Blood test in {} is called {}".format(" ".join(a.targets), a.k) if a.k else "there are no tests in {}".format(" ".join(a.targets)))
        return 0 if a.k else 1
    print(p.stdout, end="")
    evidence(p.stdout)
    slow = ["{} {:.0f}s".format(name, int(ms) / 1000) for ms, name in re.findall(r"^\s+(\d+) ms\s+\w+\.(.+)$", p.stdout, re.M) if int(ms) > 20_000]
    return ended(p, count(p.stdout, r"\bpassed=(\d+)"), count(p.stdout, r"\bskipped=(\d+)"), slow)


def evidence(said):
    """Every test is a process, which knows its number but not its name. What it left is kept by the mock server that it started,
    and that needs a moment to notice."""
    for name, number in re.findall(r"^\w+\.(.+) \(depth [^\n]*\n[^\n]*: kept in out/e2e/(\d+)$", said, re.M):
        there = ROOT / "out" / "e2e" / re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:100]
        if os.environ.get("ARRTERY_USENET") == "own":       # the same tests, at the same time
            there = there.with_name(there.name + "-own")
        here, end = ROOT / "out" / "e2e" / number, time.monotonic() + 10
        while not (here / "requests.json").exists() and time.monotonic() < end:
            time.sleep(0.1)
        if not here.exists():
            continue
        shutil.rmtree(there, ignore_errors=True)
        here.rename(there)
        print("\n{}: kept in {}".format(name, there.relative_to(ROOT)))
        for log in sorted(there.glob("server*.log")):
            print("{}, the last of it:\n{}".format(log.name, "\n".join(log.read_text(errors="replace").splitlines()[-15:])))


def ui(a):
    cmd = ["node", "--test", "--test-reporter=tap"]
    if a.k:
        cmd.append("--test-name-pattern=" + re.escape(a.k))
    p = subprocess.run(cmd + sorted(str(path) for path in pathlib.Path("app/tests").glob("*.test.ts")),
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    ran = count(p.stdout, r"(?m)^# pass (\d+)")
    skipped = count(p.stdout, r"(?m)^# (?:skipped|todo) (\d+)")
    if a.k and p.returncode == 0 and not ran:
        print("skip tests: no UI test is called {}".format(a.k))
        return 0
    print(p.stdout, end="")
    return ended(p, ran, skipped)


def count(text, pattern):
    return sum(int(n) for n in re.findall(pattern, text))


def ended(p, ran, skipped, slow=()):
    if STRICT and skipped:
        print("{} were skipped, and ./dev verify wants everything.".format(skipped))
    print("= {} tests".format(ran) + (", {} SKIPPED".format(skipped) if skipped else "") + ("  (the longest: {})".format(", ".join(slow)) if slow else ""))
    return p.returncode or (1 if STRICT and skipped else 0)


def stop(*_):
    raise KeyboardInterrupt


def main():
    # `./dev` ends a part with TERM. Leave by the door, so that what the tests started is stopped too.
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    which = p.add_mutually_exclusive_group(required=True)
    which.add_argument("--blood", action="store_true")
    which.add_argument("--ui", action="store_true")
    p.add_argument("-k", metavar="NAME")
    p.add_argument("--db", metavar="FOLDER", help="Blood's store. Two of them at once in one checkout need two")
    p.add_argument("--tag", action="append", default=[])
    p.add_argument("--skip-tag", action="append", default=[])
    p.add_argument("targets", nargs="*")
    a = p.parse_args()
    sys.exit(blood(a) if a.blood else ui(a))


if __name__ == "__main__":
    main()

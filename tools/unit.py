#!/usr/bin/env python3
"""Run Python tests, or Blood's, or Rust's, and end with one line that says how many ran and what was skipped.

    tools/unit.py tests/world [-k NAME]         a folder
    tools/unit.py tests/e2e/test_x.py [-k NAME] a file
    tools/unit.py --blood [-k NAME]
    tools/unit.py --rust [-k NAME]

With ARRTERY_STRICT=1, which ./dev verify sets, a test may be skipped only when tests/not-yet.txt names it.
"""
import collections
import os
import re
import signal
import subprocess
import sys
import time
import unittest


class Result(unittest.TextTestResult):
    slow = ()

    def startTest(self, test):
        self.began = time.monotonic()
        super().startTest(test)

    def stopTest(self, test):
        took = time.monotonic() - self.began
        if took > 5:
            self.slow = self.slow + ("{} {:.0f}s".format(test.id().split(".")[-1], took),)
        super().stopTest(test)


STRICT = os.environ.get("ARRTERY_STRICT") == "1"
NOT_YET = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tests", "not-yet.txt")


def not_yet():
    """The tests that wait for something, by name."""
    if not os.path.exists(NOT_YET):
        return set()
    with open(NOT_YET) as f:
        return {line.split()[0] for line in f if line.strip() and not line.startswith("#")}


def ids(suite):
    for t in suite:
        if isinstance(t, unittest.TestSuite):
            yield from ids(t)
        else:
            yield t.id()


def unplanned(there, skipped):
    """What is wrong with what was skipped: a test that should have run, or one that is said to wait and does not."""
    listed = {t for t in not_yet() if t.split(".")[0] in {i.split(".")[0] for i in there}}
    for t in sorted(set(skipped) - listed):
        yield "{} was skipped, and tests/not-yet.txt does not name it: {}".format(t, skipped[t])
    for t in sorted(listed - set(skipped)):
        yield "tests/not-yet.txt names {}, which {}. Take it out there.".format(t, "ran" if t in there else "is no test")


def python(where, name):
    folder = where if os.path.isdir(where) else os.path.dirname(where)
    sys.path.insert(0, os.path.abspath(folder))
    loader = unittest.TestLoader()
    if name:
        loader.testNamePatterns = [name if "*" in name else "*{}*".format(name)]
    suite = loader.discover(folder, pattern="test_*.py" if os.path.isdir(where) else os.path.basename(where))
    if not suite.countTestCases():
        print("skip tests: nothing in {} is called {}".format(where, name) if name else "there are no tests in {}".format(where))
        return 0 if name else 1
    there = set(ids(suite))
    result = unittest.TextTestRunner(stream=sys.stdout, verbosity=2, resultclass=Result, buffer=True).run(suite)
    why = collections.Counter(reason for _, reason in result.skipped)
    said = "{} tests".format(result.testsRun - len(result.skipped))
    said += "".join(", {} SKIPPED: {}".format(n, r) for r, n in why.items())
    if result.slow:
        said += "  (slow: {})".format(", ".join(result.slow))
    wrong = list(unplanned(there, {t.id(): why for t, why in result.skipped})) if STRICT and not name else []
    for w in wrong:
        print(w)
    print("= " + said)
    return 0 if result.wasSuccessful() and not wrong else 1


def blood(name):
    p = subprocess.run(["blood", "test", "--timeout=300"] + (["-k", name] if name else []), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if not (name and "no matching tests" in p.stdout):
        print(p.stdout, end="")
    if name and "no matching tests" in p.stdout:
        # `./dev` looks at the first line for this.
        print("skip tests: no Blood test is called {}".format(name))
        return 0
    return ended(p, sum(int(n) for n in re.findall(r"\bpassed=(\d+)", p.stdout)), sum(int(n) for n in re.findall(r"\bskipped=(\d+)", p.stdout)))


def rust(name):
    p = subprocess.run(["cargo", "test", "--workspace"] + ([name] if name else []), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    ran, ignored = (sum(int(n) for n in re.findall(r"^test result: .*?\b(\d+) " + how, p.stdout, re.M)) for how in ("passed", "ignored"))
    if name and p.returncode == 0 and not ran + ignored:
        print("skip tests: no Rust test is called {}".format(name))
        return 0
    print(p.stdout, end="")
    return ended(p, ran, ignored)


def ended(p, ran, skipped):
    if STRICT and skipped:
        print("{} were skipped. Only Python's tests can be put off, in tests/not-yet.txt.".format(skipped))
    print("= {} tests".format(ran) + (", {} SKIPPED".format(skipped) if skipped else ""))
    return p.returncode or (1 if STRICT and skipped else 0)


def stop(*_):
    raise KeyboardInterrupt


def main():
    # `./dev` ends a part with TERM. Leave by the door, so that what the tests started is stopped too.
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    args = sys.argv[1:]
    name = None
    if "-k" in args:
        i = args.index("-k")
        name = args[i + 1]
        del args[i:i + 2]
    if len(args) != 1:
        sys.exit(__doc__)
    sys.exit(blood(name) if args[0] == "--blood" else rust(name) if args[0] == "--rust" else python(args[0], name))


if __name__ == "__main__":
    main()

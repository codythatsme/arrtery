#!/usr/bin/env python3
"""Run Python tests, or Blood's, and end with one line that says how many ran and what was skipped.

    tools/unit.py tests/world [-k NAME]         a folder
    tools/unit.py tests/e2e/test_x.py [-k NAME] a file
    tools/unit.py --blood [-k NAME]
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
    result = unittest.TextTestRunner(stream=sys.stdout, verbosity=2, resultclass=Result, buffer=True).run(suite)
    why = collections.Counter(reason for _, reason in result.skipped)
    said = "{} tests".format(result.testsRun - len(result.skipped))
    said += "".join(", {} SKIPPED: {}".format(n, r) for r, n in why.items())
    if result.slow:
        said += "  (slow: {})".format(", ".join(result.slow))
    print("= " + said)
    return 0 if result.wasSuccessful() else 1


def blood(name):
    p = subprocess.run(["blood", "test", "--timeout=300"] + (["-k", name] if name else []), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if not (name and "no matching tests" in p.stdout):
        print(p.stdout, end="")
    if name and "no matching tests" in p.stdout:
        # `./dev` looks at the first line for this.
        print("skip tests: no Blood test is called {}".format(name))
        return 0
    print("= {} tests".format(sum(int(n) for n in re.findall(r"\bpassed=(\d+)", p.stdout))))
    return p.returncode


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
    sys.exit(blood(name) if args[0] == "--blood" else python(args[0], name))


if __name__ == "__main__":
    main()

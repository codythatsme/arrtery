"""What needs a machine of its own: Docker, systemd, an emulator, other systems. CI has such machines, and `./dev machine`
is what it runs there. On anybody's own computer it does nothing unless ARRTERY_MACHINE=1 says that it may: it starts
containers, installs a service and uses sudo."""
import json
import os
import pathlib
import subprocess
import sys
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "tests" / "e2e")]
import fetch        # noqa: E402
import pack         # noqa: E402

MAY = os.environ.get("ARRTERY_MACHINE") == "1" and sys.platform == "linux"
WHY = "it needs a Linux machine of its own, and ARRTERY_MACHINE=1 to say that this is one"
FOLDER = ROOT / "out" / "arrtery-{}-{}".format(pack.version(), fetch.MACHINE)


def run(*argv, ends=0, **more):
    """What it said, on both outputs. With `ends=None` it may end as it likes."""
    r = subprocess.run([str(a) for a in argv], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=more.pop("wait", 300), **more)
    if ends is not None and r.returncode != ends:
        raise AssertionError("{} ended with {}:\n{}".format(" ".join(map(str, argv)), r.returncode, r.stdout))
    return r.stdout


def soon(look, wait=60, what=""):
    end, last = time.monotonic() + wait, None
    while time.monotonic() < end:
        try:
            last = look()
            if last:
                return last
        except (AssertionError, OSError, ValueError, KeyError) as e:
            last = e
        time.sleep(0.3)
    raise AssertionError("not within {} seconds: {}. Last seen: {!r}".format(wait, what, last))


def as_json(text):
    return json.loads(text)


@unittest.skipUnless(MAY, WHY)
class Machine(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not FOLDER.is_dir():
            raise unittest.SkipTest("./dev build has not packed anything")

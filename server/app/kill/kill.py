#!/usr/bin/env python3
"""Kill arrtery at every step of putting files in their places, and resolution what became of them.

    server/app/kill/kill.py [tale…]        # all of them: about half a minute

Each tale in scenarios.blood is told once in peace. Then it is told again for every step it took, with SIGKILL just before
that step and just after it, and once more on the way back. Between two starts every file has to be somewhere, whole.
In the end everything has to be exactly as if nothing had happened.
"""
import collections
import concurrent.futures
import os
import pathlib
import shutil
import signal
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[3]
TALES = ["film", "pack", "lent", "linked", "better", "better-linked", "taken", "taken-here"]
AT_ONCE = 4


def build(folder):
    program = folder + "/filer"
    slot = [sys.executable, str(ROOT / "tools" / "slot.py")]
    path = "{}/.blood/bin:{}".format(pathlib.Path.home(), os.environ["PATH"])
    subprocess.run([*slot, "--alone", *slot, "blood", "build", "app.kill.main", "--dev", "-o", program], cwd=ROOT, check=True, env={**os.environ, "PATH": path})
    return program


class Trouble(Exception):
    pass


class Told:
    """One telling of a tale, in a folder of its own."""

    def __init__(self, program, folder):
        self.program, self.folder = program, folder

    def run(self, *how, dies=False):
        r = subprocess.run([self.program, self.folder, *map(str, how)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=60)
        if r.returncode != (-signal.SIGKILL if dies else 0):
            raise Trouble("it ended with {} and said: {}{}".format(r.returncode, r.stdout[-500:], r.stderr[-500:]))
        return r.stdout.splitlines()

    def check(self):
        """Everything there is. News of two files that came while arrtery kept dying may be one piece of news."""
        lines = self.run("check")
        return sorted([x for x in lines if not x.startswith("news ")] + list({x for x in lines if x.startswith("news ")}))

    def disk(self, lines=None):
        """{path: what is in it}, without our own files at the top of the roots."""
        out = {}
        for line in lines or self.run("check"):
            if line.startswith("disk "):
                _, what, path = line.split(" ", 2)
                if not path.endswith("/.arrtery-folder"):
                    out[path] = what
        return out


def more(a, b):
    """The lines that `a` has and `b` has not, or not as often."""
    return sorted((collections.Counter(a) - collections.Counter(b)).elements())


def is_half(path):
    name = path.rsplit("/", 1)[1]
    return name.startswith(".arrtery-") and name.endswith(".part")


def look(before, after, there):
    """What must be true at any moment. `before` and `after`: how it all began, and how it ends when nobody interferes."""
    known = set(before.values())
    for path, what in there.items():
        if is_half(path):
            continue
        if what not in known:
            raise Trouble("{} is not whole".format(path))
    for what in set(after.values()):
        if what not in {w for p, w in there.items() if not is_half(p)}:
            raise Trouble("a file that should be here in the end is nowhere, not even where it came from")
    for path, what in before.items():
        # Whatever stays where it is in the end stays there all the time.
        if after.get(path) == what and there.get(path) != what:
            raise Trouble("{} was changed, and nobody asked for that".format(path))
    # An old copy goes only when the new one is in its place, so there is never less to watch than there was.
    if len(watchable(there)) < len(watchable(before)):
        raise Trouble("an old copy is gone before there is another: {}".format(sorted(watchable(there))))


def watchable(there):
    return [p for p in there if p.split("/")[0] in ("films", "tv") and "/down/" not in p and p.rsplit(".", 1)[1] in ("mkv", "avi")]


def tell(program, tale, folder):
    first = Told(program, folder + "/first")
    os.mkdir(first.folder)
    first.run("set", tale)
    before = first.disk()
    calm = Told(program, folder + "/calm")
    # The paths in the books are whole ones, so each telling is laid out by itself.
    os.mkdir(calm.folder)
    calm.run("set", tale)
    said = calm.run("go")
    if not said[-1].startswith("steps ") or len(said) != 1:
        raise Trouble("{}: {}".format(tale, " ".join(said)))
    steps, end = int(said[-1].split()[1]), calm.check()
    after = calm.disk(end)

    def one(step, when):
        there = folder + "/{}-{}".format(step, when)
        t = Told(program, there)
        try:
            os.mkdir(there)
            t.run("set", tale)
            t.run("go", step, when, dies=True)
            look(before, after, t.disk())
            # Whoever starts it again may have the same bad luck, sooner or later.
            try:
                t.run("go", max(1, step // 2), "after", dies=True)
            except Trouble:
                pass  # there was not that much left to do
            look(before, after, t.disk())
            t.run("go")
            now = t.check()
            if now != end:
                raise Trouble("it did not end as it should:\n  - " + "\n  - ".join(more(end, now)) + "\n  + " + "\n  + ".join(more(now, end)))
        except (Trouble, subprocess.TimeoutExpired) as e:
            raise Trouble("{}, killed {} step {} of {}: {}".format(tale, when, step, steps, e))
        finally:
            shutil.rmtree(there, ignore_errors=True)

    with concurrent.futures.ThreadPoolExecutor(AT_ONCE) as pool:
        for done in [pool.submit(one, step, when) for step in range(1, steps + 1) for when in ("before", "after")]:
            done.result()
    return steps


def main():
    names = sys.argv[1:] or TALES
    total = 0
    with tempfile.TemporaryDirectory(prefix="arrtery-kill-") as folder:
        folder = os.path.realpath(folder)
        program = os.environ.get("ARRTERY_FILER") or build(folder)
        for name in names:
            os.mkdir(folder + "/" + name)
            try:
                steps = tell(program, name, folder + "/" + name)
            except Trouble as e:
                sys.exit(str(e))
            print("{}: {} steps".format(name, steps), flush=True)
            total += steps
    print("= killed before and after each of {} steps in {} tales: every file whole, none lost, none twice".format(total, len(names)))


if __name__ == "__main__":
    main()

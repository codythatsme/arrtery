#!/usr/bin/env python3
"""The databases of the releases, in server/store/released/<number>.sql. Every later version is tested with each of them.

    tools/schemas.py               what is wrong with them: one that a release had is never changed
    tools/schemas.py --release     and the one of this version has to be there. release.yml asks that

`./dev freeze` writes the one of this version. docs/releasing.md says when.
"""
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FOLDER = "server/store/released"


def number(root=ROOT):
    """That of this version: one more than there are steps."""
    return int(re.search(r"priv const STEPS: \[str; (\d+)\]", (root / "server/store/upgrade.blood").read_text()).group(1)) + 1


def git(root, *words):
    return subprocess.run(["git"] + list(words), cwd=root, capture_output=True, check=True).stdout


def releases(root):
    """Every release that git knows here, the oldest first."""
    return git(root, "tag", "--list", "v[0-9]*", "--sort=v:refname").decode().split()


def released(root):
    """{"1.sql": the first release that had it}"""
    out = {}
    for tag in releases(root):
        for path in git(root, "ls-tree", "--name-only", tag, FOLDER + "/").decode().split("\n"):
            if path.endswith(".sql"):
                out.setdefault(path.rsplit("/", 1)[1], tag)
    return out


def wrong(root=ROOT, release=False):
    for name, tag in released(root).items():
        there = root / FOLDER / name
        if not there.exists():
            yield "{}/{} was released with {} and is gone".format(FOLDER, name, tag)
        elif there.read_bytes() != git(root, "show", "{}:{}/{}".format(tag, FOLDER, name)):
            yield "{}/{} was released with {} and is another one now: leave it, and add a step to STEPS in server/store/upgrade.blood".format(FOLDER, name, tag)
    if release and not (root / FOLDER / "{}.sql".format(number(root))).exists():
        yield "{}/{}.sql is not there: run ./dev freeze, and commit it".format(FOLDER, number(root))


def main():
    found = list(wrong(release="--release" in sys.argv[1:]))
    print("\n".join(found) or "= schema {}".format(number()))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())

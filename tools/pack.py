#!/usr/bin/env python3
"""Puts what people run into one folder, and that into one archive with its checksum. ./dev build runs it at the end.

    tools/pack.py [--out DIR] [--program FILE] [--web DIR]

    out/arrtery-0.1.0-linux-x86_64/         arrtery, web/, build.json, LICENSE, LICENCES.txt, README.txt
    out/arrtery-linux-x86_64.tar.gz         that folder
    out/arrtery-linux-x86_64.tar.gz.sha256  as `shasum -a 256` writes it

The archive's name has no version in it, so that GitHub's "latest" leads to it by one address for good; the folder inside
has. The same source packed twice is the same archive, byte for byte, as far as the compilers do their part.
"""
import argparse
import gzip
import hashlib
import io
import json
import os
import pathlib
import platform
import re
import shutil
import subprocess
import sys
import tarfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch    # noqa: E402
import pins     # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
README = """arrtery {version}

List commands   ./arrtery --help
Start it        ./arrtery serve
Open it         http://localhost:4747, within the first hour, and make it yours
As a service    ./arrtery service install
Check access    ./arrtery status --json
Explore         ./arrtery help --search subtitles
Shell setup     ./arrtery completion bash  (also zsh and fish)
Remote use      ./arrtery status --server https://media.example --json
Guide           https://github.com/{repo}/blob/main/docs/cli.md

https://github.com/{repo}
"""


def version():
    """The one place that says it."""
    return re.search(r'pub const VERSION: str = "([^"]+)"', (ROOT / "server" / "arrtery" / "web.blood").read_text()).group(1)


def repo():
    return re.search(r'pub const MADE_AT: str = "([^"]+)"', (ROOT / "server" / "app" / "updates.blood").read_text()).group(1)


def git(*words):
    return subprocess.run(["git"] + list(words), cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()


def details():
    """What `arrtery version` and the page about it say."""
    changed = "+" if git("status", "--porcelain", "--untracked-files=no") else ""
    # The server requires this field in its build report.
    return {"version": version(), "commit": git("rev-parse", "HEAD") + changed, "made": int(git("log", "-1", "--format=%ct")), "target": fetch.MACHINE,
            "processor": PROCESSORS[fetch.MACHINE], "blood": pins.BLOOD, "rune": "unused"}


# What `build_release` in ./dev asks of the compiler, in words for somebody who wonders whether it runs on theirs.
PROCESSORS = {"macos-arm64": "Apple M1 or newer", "linux-x86_64": "any 64-bit Intel or AMD", "linux-arm64": "any 64-bit ARM"}


def fill(folder, program, web, about):
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    shutil.copy(program, folder / "arrtery")
    (folder / "arrtery").chmod(0o755)
    shutil.copytree(web, folder / "web")
    (folder / "build.json").write_text(json.dumps(about, indent=2) + "\n")
    shutil.copy(ROOT / "LICENSE", folder / "LICENSE")
    shutil.copy(web / "licences.txt", folder / "LICENCES.txt")
    (folder / "README.txt").write_text(README.format(version=about["version"], repo=repo()))


def pack(folder, archive, at):
    """No name, number or moment of whoever packs it is in there."""
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w", format=tarfile.PAX_FORMAT) as tar:
        for path in [folder] + sorted(folder.rglob("*")):
            info = tar.gettarinfo(str(path), folder.name + str(path)[len(str(folder)):])
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            info.mtime = at
            info.mode = 0o755 if path.is_dir() or path == folder / "arrtery" else 0o644
            if path.is_file():
                with open(path, "rb") as f:
                    tar.addfile(info, f)
            else:
                tar.addfile(info)
    body = gzip.compress(raw.getvalue(), 9, mtime=0)
    archive.write_bytes(body)
    digest = hashlib.sha256(body).hexdigest()
    archive.with_name(archive.name + ".sha256").write_text("{}  {}\n".format(digest, archive.name))
    return digest


def says(program):
    """It has to run here, and know what it is."""
    r = subprocess.run([str(program), "version"], capture_output=True, text=True, timeout=30)
    if r.returncode:
        sys.exit("what was packed does not run: {}{}".format(r.stdout, r.stderr))
    return r.stdout


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--out", type=pathlib.Path, default=ROOT / "out")
    ask.add_argument("--program", type=pathlib.Path, default=ROOT / "out" / "arrtery-release")
    ask.add_argument("--web", type=pathlib.Path, default=ROOT / "out" / "web")
    want = ask.parse_args()
    if not fetch.MACHINE:
        sys.exit("arrtery is not made for {} on {}".format(platform.system(), platform.machine()))
    about = details()
    folder = want.out.resolve() / "arrtery-{}-{}".format(about["version"], fetch.MACHINE)
    fill(folder, want.program, want.web, about)
    said = says(folder / "arrtery")
    if about["commit"][:12] not in said or about["version"] not in said.splitlines()[0]:
        sys.exit("it does not know what it was made from:\n" + said)
    archive = want.out.resolve() / "arrtery-{}.tar.gz".format(fetch.MACHINE)
    digest = pack(folder, archive, about["made"])
    print(said, end="")
    print("{}  {}".format(digest, archive.name))
    print("= {} {:.1f} MB".format(archive.name, archive.stat().st_size / 1e6))


if __name__ == "__main__":
    main()

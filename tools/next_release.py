#!/usr/bin/env python3
"""Builds an invented next release of arrtery, for the tests of updating: out/arrtery-next.

    tools/next_release.py       says its version

It is this source with a higher version, and with a schema that has one table more. The step that upgrades a database to it
takes a moment, so that a test can end it in the middle, and fails where a setting called "no upgrade" exists. It is built
again when the source has changed, by one at a time.
"""
import fcntl
import hashlib
import os
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
THERE, PROGRAM = ROOT / "out" / "next", ROOT / "out" / "arrtery-next"
WHAT = ("server", "tools", "tests", "workspace.blood", "package.lock")

TABLE = "CREATE TABLE next_release(id INTEGER PRIMARY KEY, said TEXT NOT NULL) STRICT;"
STEP = TABLE + """
    INSERT INTO next_release(said) WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 1500000) SELECT 'counted to ' || max(x) FROM n;
    INSERT INTO next_release(said) SELECT 'the owner is ' || name FROM owner;
    INSERT INTO next_release(said) SELECT NULL FROM setting WHERE name = 'no upgrade';"""


def replaced(text, pattern, with_what):
    out, n = re.subn(pattern, lambda m: with_what(m), text, count=1, flags=re.S)
    if n != 1:
        sys.exit("tools/next_release.py does not find {} any more".format(pattern))
    return out


def current():
    return re.search(r'pub const VERSION: str = "([^"]+)"', (ROOT / "server/arrtery/web.blood").read_text()).group(1)


def version():
    first, second, _ = current().split(".")
    return "{}.{}.0".format(first, int(second) + 1)


def change(there):
    web, schema, upgrade = there / "server/arrtery/web.blood", there / "server/store/schema.blood", there / "server/store/upgrade.blood"
    web.write_text(replaced(web.read_text(), r'pub const VERSION: str = "[^"]+"', lambda m: 'pub const VERSION: str = "{}"'.format(version())))
    schema.write_text(replaced(schema.read_text(), r'(priv const SCHEMA: str = ".*?)\n"', lambda m: "{}\n    {}\n\"".format(m.group(1), TABLE)))
    upgrade.write_text(replaced(upgrade.read_text(), r"priv const STEPS: \[str; (\d+)\] = \[(.*?)\]\n",
                                lambda m: "priv const STEPS: [str; {}] = [{}\n    \"{}\"\n]\n".format(int(m.group(1)) + 1, m.group(2).rstrip(), STEP)))


def source():
    listed = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "--", *WHAT], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split("\n")
    return [f for f in sorted(listed) if f and (ROOT / f).is_file()]


def build():
    (ROOT / "out").mkdir(exist_ok=True)
    with open(ROOT / "out" / ".next.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        files, print_ = source(), hashlib.sha256()
        for f in files:
            print_.update(f.encode() + b"\0" + (ROOT / f).read_bytes())
        mark = THERE / "built-from"
        if PROGRAM.exists() and mark.exists() and mark.read_text() == print_.hexdigest():
            return
        # What Blood remembers stays, which makes the next build a short one.
        for f in WHAT:
            shutil.rmtree(THERE / f, ignore_errors=True)
        for f in files:
            (THERE / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / f, THERE / f)
        change(THERE)
        env = dict(os.environ, PATH="{}/.blood/bin:{}".format(pathlib.Path.home(), os.environ["PATH"]))
        r = subprocess.run([sys.executable, str(ROOT / "tools/slot.py"), "blood", "build", "app.dev.main", "--dev", "-o", str(PROGRAM) + ".part"], cwd=THERE, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        if r.returncode:
            sys.exit("the invented next release does not build:\n" + r.stdout[-4000:])
        os.replace(str(PROGRAM) + ".part", PROGRAM)
        mark.write_text(print_.hexdigest())


if __name__ == "__main__":
    build()
    print("= arrtery " + version())

#!/usr/bin/env python3
"""Draw and check every screen, then use the browser build in Chromium. `./dev ui` builds it and runs this.

    ui/shots.py [--build] [--quick | --played] [--out DIR]

--build runs ui/build.py first. --quick stops after the drawings, which need no browser build, and
--played leaves them out.
Pictures and element trees land in out/ui/.
"""
import argparse
import os
import pathlib
import subprocess
import sys

UI = pathlib.Path(__file__).resolve().parent
REPO = UI.parent

args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
args.add_argument("--build", action="store_true")
args.add_argument("--quick", action="store_true")
args.add_argument("--played", action="store_true")
args.add_argument("--out", type=pathlib.Path, default=REPO / "out" / "ui")
want = args.parse_args()
want.out = want.out.resolve()

env = dict(os.environ)
env.setdefault("CARGO_TARGET_DIR", str(pathlib.Path.home() / ".cache" / "arrtery" / "target"))
env["PATH"] = f"{pathlib.Path.home() / '.cargo' / 'bin'}:{env['PATH']}"  # rustup's cargo reads rust-toolchain.toml
slot = REPO / "tools" / "slot.py"
proof = str(pathlib.Path(env["CARGO_TARGET_DIR"]) / "debug" / "arrtery-proof")
steps = [
    [sys.executable, str(slot), "cargo", "build", "--locked", "--bin", "arrtery-proof"],
    [proof, "--out", str(want.out)],
] if not want.played else []
if not want.quick:
    steps += [[sys.executable, str(UI / "build.py")]] if want.build else []
    steps += [["node", str(UI / "browser.mjs"), "--out", str(want.out)]]
for step in steps:
    if subprocess.run(step, cwd=UI, env=env).returncode:
        sys.exit(f"failed: {' '.join(step)}")
made = [p for p in want.out.glob("*.png") if p.name.startswith("browser-") == want.played or not (want.played or want.quick)]
print(f"= {len(made)} pictures in {want.out}")

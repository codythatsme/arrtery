#!/usr/bin/env python3
"""Prove the app: draw and check every screen, then build it for the browser and use it there.

    ui/prove.py [--quick] [--out DIR]

--quick stops after the drawings. Pictures and element trees land in out/ui/.
"""
import argparse
import os
import pathlib
import subprocess
import sys

UI = pathlib.Path(__file__).resolve().parent
REPO = UI.parent

args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
args.add_argument("--quick", action="store_true")
args.add_argument("--out", type=pathlib.Path, default=REPO / "out" / "ui")
want = args.parse_args()
want.out = want.out.resolve()

env = dict(os.environ)
env.setdefault("CARGO_TARGET_DIR", str(pathlib.Path.home() / ".cache" / "arrtery" / "target"))
env["PATH"] = f"{pathlib.Path.home() / '.cargo' / 'bin'}:{env['PATH']}"  # rustup's cargo reads rust-toolchain.toml
proof = str(pathlib.Path(env["CARGO_TARGET_DIR"]) / "debug" / "arrtery-proof")
steps = [
    [sys.executable, str(REPO / "dev" / "slot.py"), "cargo", "build", "--locked", "--bin", "arrtery-proof"],
    [proof, "--out", str(want.out)],
]
if not want.quick:
    steps += [[str(UI / "build.py")], ["node", str(UI / "browser.mjs"), "--out", str(want.out)]]
for step in steps:
    if subprocess.run(step, cwd=UI, env=env).returncode:
        sys.exit(f"failed: {' '.join(step)}")

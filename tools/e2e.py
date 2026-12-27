#!/usr/bin/env python3
"""Divide whole test files between two Blood stores, using recent test times."""
import argparse
import json
import pathlib
import re

STORES = (".dev/blood-e2e", ".dev/blood-e2e-two")


def durations():
    samples = {}
    for group, store in enumerate(STORES):
        path = pathlib.Path(store) / "test-runs/timings.json"
        try:
            history = json.loads(path.read_bytes())
            if history["schema_version"] != 1:
                continue
            modified = path.stat().st_mtime
            for case in history["entries"]:
                name, ms = case["id"], case["ms"]
                if isinstance(ms, int) and ms > 0 and isinstance(name, str):
                    # A store retains timings after a case moves. Prefer the latest run that saw it.
                    age = history["tick"] - case["seen"]
                    sample = (-age, modified, group, ms)
                    if name not in samples or sample > samples[name]:
                        samples[name] = sample
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return {name: (group, ms) for name, (_, _, group, ms) in samples.items()}


def divide(files, skip):
    times = durations()
    measured, size, home = {}, {}, {}
    for name in files:
        text = pathlib.Path(name).read_text()
        # Tags affect the estimate only. Blood still sees every file and selects the tests.
        cases = re.findall(r'((?:@tag\("[^"]+"\)\s*)*)\btest "([^"\n]+)"', text)
        active = ["tests." + case for tags, case in cases if not any(f'@tag("{tag}")' in tags for tag in skip)]
        size[name] = max(1, len(text)) if active or not cases else 1
        known = [times[case] for case in active if case in times]
        if known:
            measured[name] = sum(ms for _, ms in known)
            home[name] = max(known, key=lambda hit: hit[1])[0]

    # Estimate new files by size on the same scale as the measured ones.
    scale = sum(measured.values()) / sum(size[f] for f in measured) if measured else 1
    weight = {f: measured.get(f, size[f] * scale) for f in files}
    half = sum(weight.values()) / 2
    totals = [0, 0]
    for name in sorted(files, key=weight.get, reverse=True):
        # Blood starts the longest cases first, but only in a store that has already seen them.
        group = 0 if totals[0] <= totals[1] else 1
        if name in home and totals[home[name]] + weight[name] <= half:
            group = home[name]
        totals[group] += weight[name]
        print(group, name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-tag", action="append", default=[])
    parser.add_argument("files", nargs="+")
    args = parser.parse_args()
    divide(args.files, args.skip_tag)

#!/usr/bin/env python3
"""Balance whole files across local Blood stores or GitHub runners."""
import argparse
import json
import pathlib
import re

STORES = (".dev/blood-e2e", ".dev/blood-e2e-two")
PLAN = pathlib.Path("out/shards.json")
SHARDS = [f"e2e-{i}" for i in range(4)]


def durations(paths):
    samples = {}
    for group, path in enumerate(paths):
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


def divide(files, skip, paths):
    times = durations(paths)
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
    share = sum(weight.values()) / len(paths)
    totals = [0] * len(paths)
    groups = [[] for _ in paths]
    for name in sorted(files, key=weight.get, reverse=True):
        # Blood starts the longest cases first, but only in a store that has already seen them.
        group = totals.index(min(totals))
        if name in home and totals[home[name]] + weight[name] <= share:
            group = home[name]
        totals[group] += weight[name]
        groups[group].append(name)
    return groups


def ci_files():
    # The installation tests need the invented next release and run in their own job.
    return sorted(str(f) for folder in ("tests/e2e", "tests/support")
                  for f in pathlib.Path(folder).glob("*_tests.blood")
                  if str(f) != "tests/e2e/updates_installed_tests.blood")


def check(plan):
    if set(plan) != set(SHARDS) or not all(plan.values()) or sorted(f for group in plan.values() for f in group) != ci_files():
        raise SystemExit("Every end-to-end file must appear in exactly one nonempty shard")


def plan_ci():
    paths = [pathlib.Path(f"out/timings/{name}.json") for name in SHARDS]
    plan = dict(zip(SHARDS, divide(ci_files(), ("release", "week", "freeze"), paths), strict=True))
    check(plan)
    PLAN.write_text(json.dumps(plan))
    print(json.dumps(["browser", "updates", "release", *SHARDS]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--skip-tag", action="append", default=[])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--plan", action="store_true")
    mode.add_argument("--shard", metavar="NAME")
    parser.add_argument("files", nargs="*")
    args = parser.parse_args()
    if args.plan:
        plan_ci()
    elif args.shard:
        plan = json.loads(PLAN.read_text())
        check(plan)
        print(*plan[args.shard], sep="\n")
    elif args.files:
        paths = [pathlib.Path(store) / "test-runs/timings.json" for store in STORES]
        for group, files in enumerate(divide(args.files, args.skip_tag, paths)):
            for name in files:
                print(group, name)
    else:
        parser.error("Give the files to divide")

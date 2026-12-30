"""Compare fresh, idle media managers in rootless Podman on Linux with cgroup v2."""
import json
import platform
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from statistics import median


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def read_key(path, key):
    return int(dict(line.split() for line in path.read_text().splitlines())[key])


def inspect(kind, name):
    return json.loads(run("podman", kind, "inspect", name))[0]


def check(pid, port):
    result = run("podman", "unshare", "nsenter", "--net", "-t", str(pid),
                 "curl", "-fsSL", "--max-time", "10", "--max-redirs", "4",
                 "--noproxy", "*", "-H", "Accept: text/html",
                 "-o", "/dev/null", "-w", "%{http_code}", f"http://127.0.0.1:{port}/")
    if result != "200":
        raise RuntimeError(f"Setup page returned {result}")


def measure(images):
    ids, groups = {}, {}
    try:
        for name, image in images.items():
            cid = run("podman", "run", "--detach", "--network", "none", "--no-healthcheck",
                      "--pull", "never", image["ref"])
            ids[name] = cid
            pid = inspect("container", cid)["State"]["Pid"]
            cgroup = Path(f"/proc/{pid}/cgroup").read_text().strip().split("::")[1]
            if not cgroup.startswith("/") or cgroup == "/":
                raise RuntimeError("Expected per-container cgroup v2")
            groups[name] = (pid, Path("/sys/fs/cgroup" + cgroup))
        if len(set(group for _, group in groups.values())) != len(ids):
            raise RuntimeError("Containers must use separate cgroups")

        # Give offline startup checks time to finish, visit each UI once, then let it settle.
        time.sleep(75)
        for name, (pid, group) in groups.items():
            check(pid, images[name]["port"])
        time.sleep(60)
        readings = {name: [] for name in ids}
        start = time.monotonic()
        for step in range(13):
            time.sleep(max(0, start + step * 5 - time.monotonic()))
            if time.monotonic() - start - step * 5 > 1:
                raise RuntimeError("Sampling delay exceeded one second")
            for name, (_, group) in groups.items():
                readings[name].append([read_key(group / "memory.stat", "anon"),
                                       read_key(group / "cpu.stat", "usage_usec")])
        for name, (pid, _) in groups.items():
            if inspect("container", ids[name])["State"]["Pid"] != pid:
                raise RuntimeError(f"{name} stopped or restarted")
            check(pid, images[name]["port"])
        return readings
    finally:
        if ids:
            run("podman", "rm", "-f", "-t", "8", "-v", *ids.values())


def main():
    metadata = json.loads(Path(__file__).with_name("images.json").read_text())
    images = metadata["images"]
    info = dict(date=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                system=platform.system(), kernel=platform.release(), architecture=platform.machine(),
                cpu=next(line.split(":")[1].strip() for line in Path("/proc/cpuinfo").read_text().splitlines()
                         if line.startswith("model name")),
                ram_kib=int(Path("/proc/meminfo").read_text().splitlines()[0].split()[1]),
                podman=run("podman", "--version"), **metadata)
    for name, image in images.items():
        if name != "arrtery" and subprocess.run(["podman", "image", "exists", image["ref"]]).returncode:
            run("podman", "pull", image["ref"])
        image["image_digest"] = inspect("image", image["ref"])["Id"]
    info["samples"] = []
    for i in range(5):
        print(f"Round {i + 1} of 5", file=sys.stderr, flush=True)
        result = measure(images)
        info["samples"].append(result)
        for name, series in result.items():
            print(name, round(median(s[0] for s in series) / 2**20, 1), "MiB",
                  (series[-1][1] - series[0][1]) / 1000, "CPU ms", file=sys.stderr)
    print(json.dumps(info, indent=2))


if __name__ == "__main__":
    main()

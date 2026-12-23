#!/usr/bin/env python3
"""Fetch pinned tools, check them, and put them in ~/.cache/arrtery/tools. Doing it again does nothing.

    tools/fetch.py              everything `./dev` needs on this machine
    tools/fetch.py chrome       one thing, and print where it is
    tools/fetch.py apt          the packages this Debian or Ubuntu needs, for apt-get install
"""
import hashlib
import io
import os
import pathlib
import platform
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
import zipfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pins     # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
TOOLS = pathlib.Path(os.environ.get("ARRTERY_TOOLS", pathlib.Path.home() / ".cache" / "arrtery" / "tools"))
MACHINE = {("Darwin", "arm64"): "macos-arm64", ("Linux", "x86_64"): "linux-x86_64", ("Linux", "aarch64"): "linux-arm64"}.get((platform.system(), platform.machine()))


def say(text):
    print(text, file=sys.stderr, flush=True)


def download(url, digest, kind="sha256"):
    say("fetching " + url)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                data = r.read()
            break
        except OSError as e:
            if attempt == 2:
                sys.exit("could not fetch {}: {}".format(url, e))
            say("  again: {}".format(e))
    got = hashlib.new(kind, data).hexdigest()
    if got != digest:
        sys.exit("{} is not the file we pinned.\n  expected {}\n  got      {}".format(url, digest, got))
    return data


def place(name, unpack):
    """Unpack beside the final name and rename, so that a tool is there completely or not at all."""
    final = TOOLS / name
    if final.is_dir():
        return final
    TOOLS.mkdir(parents=True, exist_ok=True)
    part = pathlib.Path(tempfile.mkdtemp(prefix=".part-", dir=TOOLS))
    try:
        unpack(part)
        try:
            part.rename(final)
        except OSError:
            if not final.is_dir():      # another checkout may have been faster
                raise
    finally:
        shutil.rmtree(part, ignore_errors=True)
    return final


def chrome():
    if os.environ.get("ARRTERY_CHROME"):
        return pathlib.Path(os.environ["ARRTERY_CHROME"])
    where = {"macos-arm64": "mac-arm64", "linux-x86_64": "linux64", "linux-arm64": "linux-arm64"}[MACHINE]

    def unpack(part):
        data = download("https://storage.googleapis.com/chrome-for-testing-public/{0}/{1}/chrome-headless-shell-{1}.zip".format(pins.CHROME, where), pins.CHROME_SHA256[MACHINE])
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for entry in z.infolist():      # zipfile forgets which files are programs
                path = pathlib.Path(z.extract(entry, part))
                if path.is_file():
                    path.chmod(path.stat().st_mode | (entry.external_attr >> 16 & 0o777) | stat.S_IRUSR | stat.S_IWUSR)
    program = place("chrome-" + pins.CHROME, unpack) / ("chrome-headless-shell-" + where) / "chrome-headless-shell"
    # It is linked with a dozen libraries that a plain Linux does not have, and says so only when it is started.
    p = subprocess.run([str(program), "--version"], capture_output=True, text=True)
    if p.returncode:
        sys.exit("The headless browser does not start: {}\n{}".format((p.stderr.strip().splitlines() or ["it does not say why"])[-1],
                 "On Debian and Ubuntu: sudo apt-get install " + " ".join(apt_names()) if shutil.which("dpkg-query") else "It needs the libraries that tools/pins.py calls by their Debian names."))
    return program


def blood():
    home = pathlib.Path.home() / ".blood"
    if not (home / "toolchains" / ("v" + pins.BLOOD) / "std-store" / "sysroot.k2").is_file():
        with tempfile.TemporaryDirectory() as t:
            t = pathlib.Path(t)
            archive = "blood-{}-{}.tar.gz".format(pins.BLOOD, MACHINE)
            (t / "install.sh").write_bytes(download("https://raw.githubusercontent.com/anomalyco/blood/v{}/tools/install/install.sh".format(pins.BLOOD), pins.BLOOD_INSTALLER_SHA256))
            (t / archive).write_bytes(download("https://github.com/anomalyco/blood/releases/download/v{}/{}".format(pins.BLOOD, archive), pins.BLOOD_SHA256[MACHINE]))
            (t / "sums").write_text("{}  {}\n".format(pins.BLOOD_SHA256[MACHINE], archive))
            # Somebody's newer Blood stays the default: ours is chosen by workspace.blood.
            keep = ["--no-default"] if (home / "default").exists() else []
            subprocess.run(["sh", str(t / "install.sh"), "--version", pins.BLOOD, "--archive", str(t / archive), "--checksums", str(t / "sums")] + keep, check=True, stdout=sys.stderr)
    return home / "bin" / "blood"


def packages():
    """The packages of Blood's own that package.lock names, into .blood/. Blood does not fetch them by itself."""
    env = dict(os.environ, PATH="{}{}{}".format(pathlib.Path.home() / ".blood" / "bin", os.pathsep, os.environ["PATH"]), BLOOD_CALLS="off", NO_COLOR="1")
    subprocess.run([sys.executable, str(ROOT / "tools" / "slot.py"), "--alone", "blood", "pkg", "fetch"], cwd=ROOT, env=env, check=True, stdout=sys.stderr)


def bindgen():
    """The pinned wasm-bindgen, for ui/build.py."""
    host = {"macos-arm64": "aarch64-apple-darwin", "linux-x86_64": "x86_64-unknown-linux-musl", "linux-arm64": "aarch64-unknown-linux-musl"}[MACHINE]
    name = "wasm-bindgen-{}-{}".format(pins.BINDGEN, host)

    def unpack(part):
        data = download("https://github.com/wasm-bindgen/wasm-bindgen/releases/download/{}/{}.tar.gz".format(pins.BINDGEN, name), pins.BINDGEN_SHA256[MACHINE])
        with tarfile.open(fileobj=io.BytesIO(data)) as tar:
            (part / "wasm-bindgen").write_bytes(tar.extractfile(name + "/wasm-bindgen").read())
        (part / "wasm-bindgen").chmod(0o755)
    return place(name, unpack) / "wasm-bindgen"


def rust():
    rustup = shutil.which("rustup") or str(pathlib.Path.home() / ".cargo" / "bin" / "rustup")
    if not os.path.exists(rustup):
        sys.exit("Rust is missing. Install rustup from https://rustup.rs and run ./dev setup again.")
    pin = (ROOT / "ui" / "rust-toolchain.toml").read_text()
    channel = re.search(r'channel\s*=\s*"([^"]+)"', pin).group(1)
    listed = lambda key: re.findall(r'"([^"]+)"', (re.search(key + r"\s*=\s*\[(.*?)\]", pin, re.S) or [None, ""])[1])
    have = subprocess.run([rustup, "run", channel, "cargo", "--version"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    installed = subprocess.run([rustup, "target", "list", "--installed", "--toolchain", channel], capture_output=True, text=True).stdout.split() if have else []
    if not have or any(t not in installed for t in listed("targets")):
        extra = [x for c in listed("components") for x in ("-c", c)] + [x for t in listed("targets") for x in ("-t", t)]
        subprocess.run([rustup, "toolchain", "install", channel, "--profile", "minimal"] + extra, check=True, stdout=sys.stderr)
    return "rust " + channel


def apt_names(release="/etc/os-release"):
    """pins.APT as this Debian or Ubuntu calls them."""
    said = dict(re.findall(r'^(\w+)="?([^"\n]*)', pathlib.Path(release).read_text(), re.M)) if os.path.exists(release) else {}
    major = int((re.match(r"\d+", said.get("VERSION_ID", "")) or [99])[0])
    old = major < (24 if "ubuntu" in (said.get("ID", ""), said.get("ID_LIKE", "")) else 13)
    return [p[:-3] if old and p.endswith("t64") else p for p in pins.APT]


def apt():
    return " ".join(apt_names())


def apt_missing(names):
    have = subprocess.run(["dpkg-query", "-W", "-f", "${Package} ${Status}\n"] + names, capture_output=True, text=True).stdout
    return [n for n in names if n + " install ok installed" not in have.splitlines()]


def system():
    """What we cannot fetch ourselves."""
    missing = []
    if sys.version_info < (3, 11):
        missing.append("Python 3.11 or newer: " + ("brew install python3" if MACHINE == "macos-arm64" else "sudo apt-get install python3.12"))
    if not any(shutil.which(c) for c in ("clang", "clang-18", "clang-17", "clang-16")):
        missing.append("clang (16 or newer): " + ("xcode-select --install" if MACHINE == "macos-arm64" else "sudo apt-get install clang"))
    if MACHINE != "macos-arm64" and not any(os.path.exists(p) for p in ("/usr/include/curl/curl.h", "/usr/include/x86_64-linux-gnu/curl/curl.h", "/usr/include/aarch64-linux-gnu/curl/curl.h")):
        missing.append("libcurl headers: sudo apt-get install libcurl4-openssl-dev")
    if MACHINE != "macos-arm64" and shutil.which("dpkg-query"):
        # The first two may be there under another name, and were looked for above.
        lacks = apt_missing(apt_names()[2:])
        if lacks:
            missing.append("libraries for the app's tests and the headless browser: sudo apt-get install " + " ".join(lacks))
    node = shutil.which("node")
    said = subprocess.run([node, "--version"], capture_output=True, text=True).stdout if node else ""
    if int((re.match(r"v(\d+)", said) or [0, 0])[1]) < 22:
        missing.append("Node 22 or newer, which drives the browser in ./dev ui: " + ("brew install node" if MACHINE == "macos-arm64" else "https://nodejs.org/en/download"))
    if missing:
        sys.exit("Please install:\n  " + "\n  ".join(missing))


ALL = {"system": system, "blood": blood, "packages": packages, "rust": rust, "bindgen": bindgen, "chrome": chrome}
ONLY_WHEN_ASKED = {"apt": apt}


def main():
    if not MACHINE:
        sys.exit("arrtery builds on macOS arm64, Linux x86-64 and Linux arm64. This is {} {}.".format(platform.system(), platform.machine()))
    for name in sys.argv[1:] or ALL:
        where = {**ALL, **ONLY_WHEN_ASKED}[name]()
        if where:
            print(where)


if __name__ == "__main__":
    main()

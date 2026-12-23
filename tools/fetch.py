#!/usr/bin/env python3
"""Fetch pinned tools, check them, and put them in ~/.cache/arrtery/tools. Doing it again does nothing.

    tools/fetch.py              everything `./dev` needs on this machine
    tools/fetch.py chrome       one thing, and print where it is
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
    return place("chrome-" + pins.CHROME, unpack) / ("chrome-headless-shell-" + where) / "chrome-headless-shell"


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
    if not (ROOT / "ui" / "Cargo.toml").is_file():
        return say("not yet: rust, for there is no ui/")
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


def sqlite():
    """The one file SQLite is made of. Kept in the repository or fetched, whichever server/native does."""
    native = ROOT / "server" / "native"
    if not native.is_dir():
        return say("not yet: sqlite, for there is no server/native")
    if (native / "vendor" / "sqlite3.c").is_file():
        return native / "vendor" / "sqlite3.c"
    year, number = pins.SQLITE
    data = download("https://www.sqlite.org/{}/sqlite-amalgamation-{}.zip".format(year, number), pins.SQLITE_SHA3_256, "sha3_256")
    (native / "vendor").mkdir(exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in ("sqlite3.h", "sqlite3.c"):
            part = native / "vendor" / (name + ".part")
            part.write_bytes(z.read("sqlite-amalgamation-{}/{}".format(number, name)))
            part.rename(native / "vendor" / name)
    return native / "vendor" / "sqlite3.c"


def system():
    """What we cannot fetch ourselves."""
    missing = []
    if sys.version_info < (3, 11) and (ROOT / "ui").is_dir():
        missing.append("Python 3.11 or newer: " + ("brew install python3" if MACHINE == "macos-arm64" else "sudo apt-get install python3.12"))
    if not any(shutil.which(c) for c in ("clang", "clang-18", "clang-17", "clang-16")):
        missing.append("clang (16 or newer): " + ("xcode-select --install" if MACHINE == "macos-arm64" else "sudo apt-get install clang"))
    if MACHINE != "macos-arm64" and not any(os.path.exists(p) for p in ("/usr/include/curl/curl.h", "/usr/include/x86_64-linux-gnu/curl/curl.h", "/usr/include/aarch64-linux-gnu/curl/curl.h")):
        missing.append("libcurl headers: sudo apt-get install libcurl4-openssl-dev")
    if (ROOT / "ui").is_dir():
        node = shutil.which("node")
        said = subprocess.run([node, "--version"], capture_output=True, text=True).stdout if node else ""
        if int((re.match(r"v(\d+)", said) or [0, 0])[1]) < 22:
            missing.append("Node 22 or newer, which drives the browser in ./dev ui: " + ("brew install node" if MACHINE == "macos-arm64" else "https://nodejs.org/en/download"))
    if missing:
        sys.exit("Please install:\n  " + "\n  ".join(missing))


ALL = {"system": system, "blood": blood, "sqlite": sqlite, "rust": rust, "bindgen": bindgen, "chrome": chrome}


def main():
    if not MACHINE:
        sys.exit("arrtery builds on macOS arm64, Linux x86-64 and Linux arm64. This is {} {}.".format(platform.system(), platform.machine()))
    for name in sys.argv[1:] or ALL:
        if name in ("bindgen", "chrome") and not sys.argv[1:] and not (ROOT / "ui" / "Cargo.toml").is_file():
            say("not yet: {}, for there is no ui/".format(name))
            continue
        where = ALL[name]()
        if where:
            print(where)


if __name__ == "__main__":
    main()

"""Prepare the website's pinned Blood workspace and render the public files."""
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import zipfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import fetch  # noqa: E402
import pins  # noqa: E402


def benchmark_kit():
    with zipfile.ZipFile("target/benchmark-kit.zip", "w") as archive:
        for name in ("README.md", "measure.py", "images.json", "results.json"):
            archive.writestr(zipfile.ZipInfo(name), (HERE / "benchmarks" / name).read_bytes(),
                             compress_type=zipfile.ZIP_DEFLATED)


def main():
    os.chdir(HERE)
    if fetch.MACHINE not in pins.WWW_BLOOD_SHA256:
        sys.exit("The website builds on Linux x86-64 and ARM64, and on Apple silicon.")
    version = re.search(r'toolchain:\s*"([^"]+)"', Path("workspace.blood").read_text())[1]
    blood = fetch.blood(version, pins.WWW_BLOOD_SHA256, pins.WWW_BLOOD_INSTALLER_SHA256)
    os.environ["PATH"] += os.pathsep + str(fetch.TOOLS / "bin")
    domain = os.environ.get("ARRTERY_WWW_DOMAIN", "")
    if domain and not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}", domain):
        sys.exit("ARRTERY_WWW_DOMAIN should be a hostname without a scheme, path or port.")

    def run(*args):
        subprocess.run(args, check=True)

    Path("target").mkdir(exist_ok=True)
    benchmark_kit()
    # A fresh runner must download the locked packages before frozen builds.
    lock = Path("package.lock").read_bytes()
    run(blood, "pkg", "fetch")
    if Path("package.lock").read_bytes() != lock:
        sys.exit("Website dependencies changed. Review www/package.lock before building.")
    run(blood, "--frozen", "check", "--all-errors")
    run(blood, "lint", "builder")
    run(blood, "--frozen", "build", "www.main", "--opt", "1", "-o", "target/render")
    # Only ship the files from this build, including the current hashed assets.
    stage = Path("target/site")
    if stage.exists():
        shutil.rmtree(stage)
    run("target/render", stage, f"https://{domain}" if domain else "")
    if Path("dist").exists():
        shutil.rmtree("dist")
    stage.rename("dist")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)

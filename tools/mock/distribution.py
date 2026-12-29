"""Build mock release archives and an installation under a test's temporary home."""
import gzip
import hashlib
import io
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import fetch  # noqa: E402
import next_release  # noqa: E402

WEB = next_release.ROOT / "out/web"
NEW = next_release.version()
OLD = next_release.current()
KIND = fetch.MACHINE
ARCHIVE = "arrtery-{}.tar.gz".format(KIND)
# The first example of RFC 8032, section 7.1, which everybody knows: an Ed25519 key, as openssl reads one, and its public half.
SIGNING_KEY = bytes.fromhex("302e020100300506032b657004220420" "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")      # check: invented
PUBLIC_KEY = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"      # check: invented


def an_app(folder, version):
    """The app that people get, which says in its title which version it came with."""
    shutil.copytree(WEB, folder)
    index = folder / "index.html"
    index.write_text(re.sub("<title>.*?</title>", "<title>arrtery {}</title>".format(version), index.read_text()))
    # The copies that are packed already say nothing of it.
    listed = json.loads((folder / "files.json").read_text())
    for f in listed["files"]:
        if f["name"] == "index.html":
            f.update(br=None, gz=None)
    (folder / "files.json").write_text(json.dumps(listed))


def a_page(folder, version):
    """The least that arrtery serves as its app."""
    folder.mkdir(parents=True)
    (folder / "index.html").write_text("<!doctype html><title>arrtery {}</title>".format(version))
    (folder / "files.json").write_text(json.dumps({"pages": [], "scripts": [], "files": [{"name": "index.html", "forever": False, "br": None, "gz": None}]}))


def pack(version, program, folder=None, page=a_page):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w") as tar:
        def put(name, body, mode=0o644):
            info = tarfile.TarInfo("{}/{}".format(folder or "arrtery-{}-{}".format(version, KIND), name))
            info.size, info.mode = len(body), mode
            tar.addfile(info, io.BytesIO(body))
        put("arrtery", program if isinstance(program, bytes) else program.read_bytes(), 0o755)
        with tempfile.TemporaryDirectory(prefix="arrtery-page-") as there:
            page(pathlib.Path(there) / "web", version)
            for f in sorted(pathlib.Path(there).rglob("*")):
                if f.is_file():
                    put(str(f.relative_to(there)), f.read_bytes())
    return gzip.compress(raw.getvalue(), 1)


def signed(path):
    with tempfile.NamedTemporaryFile() as key:
        key.write(SIGNING_KEY)
        key.flush()
        return subprocess.run(["openssl", "pkeyutl", "-sign", "-keyform", "DER", "-inkey", key.name, "-rawin", "-in", str(path)], check=True, capture_output=True).stdout


def install(base, binary, page):
    if os.geteuid() == 0:
        sys.exit("Use an ordinary account for the mock install")
    old = base / "share/arrtery" / "arrtery-{}-{}".format(OLD, KIND)
    if not old.exists():
        page(old / "web", OLD)
        shutil.copy(binary, old / "arrtery")
    link = base / "bin/arrtery"
    link.parent.mkdir(parents=True, exist_ok=True)
    link.unlink(missing_ok=True)
    link.symlink_to(old / "arrtery")


def publish(there, how):
    programs = {
        "folder": b"#!/bin/sh\n",
        "library": b"#!/bin/sh\necho no such library >&2; exit 127\n",
        "version": b"#!/bin/sh\necho arrtery 0.0.9\n",
        "database": "#!/bin/sh\nif [ \"$1\" = version ]; then echo arrtery {}; exit 0; fi\necho the disk of my dreams; exit 1\n".format(NEW).encode(),
    }
    archive = pack(NEW, programs.get(how, next_release.PROGRAM),
                   folder="arrtery-0.0.9-" + KIND if how == "folder" else None,
                   page=an_app if how == "app" else a_page)
    if how == "truncated":
        archive = archive[:len(archive) // 2]
    there.mkdir(parents=True, exist_ok=True)
    (there / ARCHIVE).write_bytes(archive)
    checksum = "ab" * 32 if how == "checksum" else hashlib.sha256(archive).hexdigest()
    sums = there / "SHA256SUMS"
    sums.write_text("0" * 64 + "  arrtery-other.tar.gz\n" + ("" if how == "missing" else "{}  {}\n".format(checksum, ARCHIVE)))
    signature = there / "SHA256SUMS.sig"
    signature.unlink(missing_ok=True)
    if how in ("signed", "changed", "bad"):
        signature.write_bytes(bytes(64) if how == "bad" else signed(sums))
    if how == "changed":
        sums.write_text(sums.read_text() + "\n")


if __name__ == "__main__":
    command, folder, *args = sys.argv[1:]
    folder = pathlib.Path(folder)
    if command == "install":
        next_release.build()
        install(folder / "somebody/.local", args[0], an_app if args[1] == "app" else a_page)
        print(json.dumps(dict(kind=KIND, version=NEW, archive=ARCHIVE, public=PUBLIC_KEY)))
    elif command == "publish":
        publish(folder / "releases", args[0])

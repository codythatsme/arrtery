#!/usr/bin/env python3
"""Compile the static TanStack Start shell and package it for the Blood file server."""
import argparse
import base64
import concurrent.futures
import gzip
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys

UI = pathlib.Path(__file__).resolve().parent
REPO = UI.parent
sys.path.insert(0, str(REPO / "tools"))
import licences  # noqa: E402


def brotli(body: bytes) -> bytes:
    tool = shutil.which("brotli")
    if tool:
        return subprocess.run([tool, "-q", "11", "-w", "24", "-c"], input=body, stdout=subprocess.PIPE, check=True).stdout
    # Node has it built in.
    script = "const z=require('zlib'),c=[];process.stdin.on('data',d=>c.push(d)).on('end',()=>{const b=Buffer.concat(c);process.stdout.write(z.brotliCompressSync(b,{params:{[z.constants.BROTLI_PARAM_QUALITY]:11,[z.constants.BROTLI_PARAM_LGWIN]:24,[z.constants.BROTLI_PARAM_SIZE_HINT]:b.length}}))})"
    return subprocess.run(["node", "-e", script], input=body, stdout=subprocess.PIPE, check=True).stdout


def made_from():
    files = [REPO / "LICENSE", REPO / "tools" / "licences.py", REPO / "tools" / "pins.py"]
    files += [UI / n for n in ("package.json", "package-lock.json", "vite.config.ts", "tsconfig.json", "build.py", "cli/shaders.ts")]
    files.extend((REPO / "assets").glob("icon*"))
    for folder in (UI / "app", UI / "web"):
        files.extend(p for p in folder.rglob("*") if p.is_file())
    digest = hashlib.sha256()
    for p in sorted(files):
        digest.update(f"{p.relative_to(REPO)} {hashlib.sha256(p.read_bytes()).hexdigest()}\n".encode())
    return digest.hexdigest()


def hashed(out: pathlib.Path, name: str, body: bytes) -> str:
    stem, dot, end = name.rpartition(".")
    fresh = f"{stem}.{hashlib.sha256(body).hexdigest()[:12]}{dot}{end}"
    (out / fresh).parent.mkdir(parents=True, exist_ok=True)
    (out / fresh).write_bytes(body)
    return fresh


def main() -> None:
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--out", type=pathlib.Path, default=REPO / "out" / "web")
    ask.add_argument("--again", action="store_true")
    want = ask.parse_args()
    out = want.out.resolve()
    last = out / "files.json"
    client = UI / "dist" / "client"
    if not want.again and last.is_file() and (client / ".vite/licenses.json").is_file() and json.loads(last.read_text()).get("made_from") == made_from():
        print(f"= no changes to {out}")
        return
    subprocess.run([sys.executable, str(REPO / "tools/slot.py"), "node", "node_modules/vite/bin/vite.js", "build"], cwd=UI, check=True)
    made = out.with_name(out.name + ".making")
    shutil.rmtree(made, ignore_errors=True)
    shutil.copytree(client / "assets", made / "assets")
    icon = hashed(made, "icon.svg", (REPO / "assets" / "icon.svg").read_bytes())
    touch = hashed(made, "icon-180.png", (REPO / "assets" / "icon-180.png").read_bytes())
    manifest = json.loads((UI / "web" / "app.webmanifest").read_text().replace("{icon}", icon).replace("{touch}", touch))
    (made / "app.webmanifest").write_text(json.dumps(manifest))
    # What the app is made of goes wherever the app goes. The page about arrtery leads to it by this name.
    (made / "licences.txt").write_text(licences.text())
    page = (client / "index.html").read_text()
    (made / "index.html").write_text(page)
    files = sorted(p for p in made.rglob("*") if p.is_file())

    def press(path: pathlib.Path) -> dict:
        body = path.read_bytes()
        row = {"name": path.relative_to(made).as_posix(), "bytes": len(body), "forever": path.name not in ("index.html", "app.webmanifest", "licences.txt")}
        if path.suffix not in (".png", ".webp", ".webm", ".mp3", ".woff2"):
            for end, small in ((".gz", gzip.compress(body, 9, mtime=0)), (".br", brotli(body))):
                path.with_name(path.name + end).write_bytes(small)
                row[end[1:]] = len(small)
        return row

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        rows = list(pool.map(press, files))
    inline = ["sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()
              for s in re.findall(r"<script[^>]*>(.*?)</script>", page, re.S) if s]
    pages = json.loads((client / ".vite/pages.json").read_text())
    (made / "files.json").write_text(json.dumps({"made_from": made_from(), "pages": pages, "scripts": inline, "files": rows}, indent=2) + "\n")
    shutil.rmtree(out, ignore_errors=True)
    made.rename(out)
    print(f"= {len(rows)} browser files in {out}")


main()

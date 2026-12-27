#!/usr/bin/env python3
"""Build the browser app into a folder the server can serve as it is.

    ui/build.py [--out DIR] [--dev] [--no-compile] [--again]

It does nothing when nothing changed since the last time; --again builds anyway. Every file but index.html carries a fingerprint in its name, so it can be cached for good. Each has a
brotli (.br) and a gzip (.gz) copy beside it. `files.json` lists them with their sizes.
"""
import argparse
import base64
import concurrent.futures
import gzip
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

UI = pathlib.Path(__file__).resolve().parent
REPO = UI.parent
sys.path.insert(0, str(REPO / "tools"))
import fetch  # noqa: E402
import licences  # noqa: E402
import pins  # noqa: E402
from quiet import quiet  # noqa: E402

CACHE = pathlib.Path.home() / ".cache" / "arrtery"
TARGET = pathlib.Path(os.environ.get("CARGO_TARGET_DIR", CACHE / "target"))
WASM = "wasm32-unknown-unknown"


def bindgen() -> pathlib.Path:
    """The pinned wasm-bindgen, fetched once."""
    locked = re.search(r'name = "wasm-bindgen"\nversion = "([^"]+)"', (UI / "Cargo.lock").read_text()).group(1)
    if locked != pins.BINDGEN:
        sys.exit(f"Cargo.lock has wasm-bindgen {locked} but tools/pins.py pins {pins.BINDGEN}")
    return fetch.bindgen()


def cargo_env() -> dict:
    env = dict(os.environ, CARGO_TARGET_DIR=str(TARGET), ARRTERY_CHECKOUT=str(REPO))
    # rustup's cargo reads rust-toolchain.toml; another cargo first on the path would not.
    env["PATH"] = f"{pathlib.Path.home() / '.cargo' / 'bin'}:{env['PATH']}"
    return env


def compile_wasm(dev: bool) -> pathlib.Path:
    slot = [sys.executable, str(REPO / "tools" / "slot.py")]
    args = ["cargo", "build", "--locked", "--lib", "-p", "arrtery-app", "--target", WASM]
    subprocess.run([*slot, *args, *([] if dev else ["--release"])], cwd=UI, env=cargo_env(), check=True)
    return TARGET / WASM / ("debug" if dev else "release") / "arrtery_app.wasm"


def smaller(wasm: pathlib.Path) -> None:
    """wasm-opt, when it is there and only when it makes the download smaller."""
    tool = shutil.which("wasm-opt")
    if not tool:
        return
    tried = wasm.with_suffix(".opt")
    features = ["--enable-" + f for f in ("bulk-memory", "mutable-globals", "sign-ext", "nontrapping-float-to-int", "multivalue", "reference-types")]
    subprocess.run([tool, "-Oz", *features, str(wasm), "-o", str(tried)], check=True)
    before, after = len(brotli(wasm.read_bytes())), len(brotli(tried.read_bytes()))
    print(f"wasm-opt: {before} -> {after} bytes with brotli{'' if after < before else ', so left alone'}")
    if after < before:
        tried.replace(wasm)
    else:
        tried.unlink()


def brotli(body: bytes) -> bytes:
    tool = shutil.which("brotli")
    if tool:
        return subprocess.run([tool, "-q", "11", "-w", "24", "-c"], input=body, stdout=subprocess.PIPE, check=True).stdout
    # Node has it built in.
    script = "const z=require('zlib'),c=[];process.stdin.on('data',d=>c.push(d)).on('end',()=>{const b=Buffer.concat(c);process.stdout.write(z.brotliCompressSync(b,{params:{[z.constants.BROTLI_PARAM_QUALITY]:11,[z.constants.BROTLI_PARAM_LGWIN]:24,[z.constants.BROTLI_PARAM_SIZE_HINT]:b.length}}))})"
    return subprocess.run(["node", "-e", script], input=body, stdout=subprocess.PIPE, check=True).stdout


def made_from(dev: bool) -> str:
    """A fingerprint of everything the app is made from, and of the tools that would press it."""
    sum = hashlib.sha256(f"{dev} {bool(shutil.which('wasm-opt'))}".encode())
    pieces = [p for top in (UI / "app" / "src", UI / "app" / "fonts", UI / "app" / "assets", UI / "web") for p in top.rglob("*")]
    pieces += [UI / n for n in ("Cargo.toml", "Cargo.lock", "rust-toolchain.toml", "app/Cargo.toml", "build.py", "quiet.py")]
    pieces += [REPO / "LICENSE", REPO / "tools" / "licences.py"]
    pieces += [REPO / "assets" / "icon.svg", REPO / "assets" / "icon-180.png", REPO / "tools" / "pins.py"]
    for p in sorted(p for p in pieces if p.is_file()):
        sum.update(f"{p.relative_to(REPO)} {hashlib.sha256(p.read_bytes()).hexdigest()}\n".encode())
    return sum.hexdigest()


def hashed(out: pathlib.Path, name: str, body: bytes) -> str:
    stem, dot, end = name.rpartition(".")
    fresh = f"{stem}.{hashlib.sha256(body).hexdigest()[:12]}{dot}{end}"
    (out / fresh).parent.mkdir(parents=True, exist_ok=True)
    (out / fresh).write_bytes(body)
    return fresh


def main() -> None:
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--out", type=pathlib.Path, default=REPO / "out" / "web")
    ask.add_argument("--dev", action="store_true", help="quick to build, large to download")
    ask.add_argument("--no-compile", action="store_true", help="use the wasm that is already built")
    ask.add_argument("--again", action="store_true", help="even when nothing changed")
    want = ask.parse_args()

    now, last = made_from(want.dev), want.out / "files.json"
    if not (want.again or want.no_compile) and last.is_file() and json.loads(last.read_text()).get("made_from") == now:
        print(f"= nothing changed, so {want.out} is as it was")
        return
    tool = bindgen()
    wasm = TARGET / WASM / ("debug" if want.dev else "release") / "arrtery_app.wasm" if want.no_compile else compile_wasm(want.dev)
    out = want.out.resolve()
    made = out.with_name(out.name + ".making")
    shutil.rmtree(made, ignore_errors=True)
    glue = made / "glue"
    glue.mkdir(parents=True)
    keep = ["--keep-debug"] if want.dev else ["--remove-name-section", "--remove-producers-section"]
    subprocess.run([str(tool), "--target", "web", "--no-typescript", *keep, "--out-dir", str(glue), "--out-name", "app", str(wasm)], check=True)
    if not want.dev:
        smaller(glue / "app_bg.wasm")

    # Names from the inside out: a file is hashed after the files it names.
    js = (glue / "app.js").read_text()
    if "WebAssembly.Suspending" in js:
        sys.exit("The page would not start in Safari or Firefox: something turned Rune's `jspi` feature back on.")
    named = {}
    wasm_name = hashed(made, "app.wasm", (glue / "app_bg.wasm").read_bytes())
    js = js.replace("app_bg.wasm", wasm_name)
    for bit in sorted((glue / "snippets").rglob("*.js")) if (glue / "snippets").exists() else []:
        text = bit.read_text()
        if re.search(r"""(from|import)\s*\(?\s*['"]\.""", text):
            sys.exit(f"{bit} imports another file, which build.py does not rename yet")
        where = bit.relative_to(glue).as_posix()
        named[where] = hashed(made, f"js/{bit.stem}.js", (text if want.dev else quiet(text)).encode())
        # Only where it is imported. The wasm asks for its imports by the old name, which has to stay.
        js = re.sub(rf"""(from\s*['"])\./{re.escape(where)}(['"])""", rf"\g<1>./{named[where]}\g<2>", js)
    left = re.findall(r"""from\s*['"]\./snippets/[^'"]+""", js)
    if left:
        sys.exit(f"files left without a fingerprint: {left}")
    js_name = hashed(made, "app.js", (js if want.dev else quiet(js)).encode())
    icon = hashed(made, "icon.svg", (REPO / "assets" / "icon.svg").read_bytes())
    touch = hashed(made, "icon-180.png", (REPO / "assets" / "icon-180.png").read_bytes())
    manifest = json.loads((UI / "web" / "app.webmanifest").read_text().replace("{icon}", icon).replace("{touch}", touch))
    manifest_name = hashed(made, "app.webmanifest", json.dumps(manifest).encode())
    shutil.rmtree(glue)

    # What the app is made of goes wherever the app goes. The page about arrtery leads to it by this name.
    (made / "licences.txt").write_text(licences.text())
    files = sorted(p for p in made.rglob("*") if p.is_file())

    def press(path: pathlib.Path) -> dict:
        body = path.read_bytes()
        row = {"name": path.relative_to(made).as_posix(), "bytes": len(body), "forever": path.name not in ("index.html", "licences.txt")}
        if path.suffix != ".png":
            for end, small in ((".gz", gzip.compress(body, 9, mtime=0)), (".br", brotli(body))):
                path.with_name(path.name + end).write_bytes(small)
                row[end[1:]] = len(small)
        return row

    with concurrent.futures.ThreadPoolExecutor() as pool:
        rows = list(pool.map(press, files))
    sizes = {r["name"]: r for r in rows}

    # The page comes last: it names all the others, and says how large they are.
    page = (UI / "web" / "index.html").read_text()
    page = page.replace("{mark}", (UI / "app" / "assets" / "mark.svg").read_text().strip())
    for hole, name in {"{js}": js_name, "{wasm}": wasm_name, "{icon}": icon, "{touch}": touch, "{manifest}": manifest_name}.items():
        page = page.replace(hole, name)
    page = page.replace("{bytes}", str(sizes[wasm_name]["bytes"])).replace("{mb}", str(round(sum(r.get("br", r["bytes"]) for r in rows) / 1e6)))
    page = page.replace("{bits}", "\n".join(f'<link rel="modulepreload" href="./{n}">' for n in named.values()))
    # What a strict Content-Security-Policy needs to know about the scripts written in the page.
    inline = ["sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() for s in re.findall(r"<script[^>]*>(.+?)</script>", page, re.S)]
    (made / "index.html").write_text(page)
    rows.append(press(made / "index.html"))
    (made / "files.json").write_text(json.dumps({"made_from": now, "scripts": inline, "files": rows}, indent=2) + "\n")
    shutil.rmtree(out, ignore_errors=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    made.rename(out)
    print(f"{'file':44}{'bytes':>12}{'gzip':>12}{'brotli':>12}")
    for row in rows:
        print(f"{row['name']:44}{row['bytes']:>12,}{row.get('gz', row['bytes']):>12,}{row.get('br', row['bytes']):>12,}")
    print(f"{'first visit':44}{sum(r['bytes'] for r in rows):>12,}{sum(r.get('gz', r['bytes']) for r in rows):>12,}{sum(r.get('br', r['bytes']) for r in rows):>12,}")
    print(f"= {sum(r.get('br', r['bytes']) for r in rows) / 1e6:.1f} MB to a browser that takes brotli")


main()

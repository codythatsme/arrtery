#!/usr/bin/env python3
"""The rules a compiler cannot check. Each prints what is wrong and where.

    tools/rules.py                 all of them
    tools/rules.py packages links  some
    tools/rules.py --list

packages   who may use whom, read from the table in docs/architecture.md
words      core and arrtery name no protocol and no product
cuts       no text is cut at a fixed byte: a letter from outside may lie across it, and that ends arrtery
private    no addresses, keys, e-mail or home folders of real people in any file git would take.
           A line that says "check: invented" is let through
contract   every file in contract/ is valid JSON, and says each thing once
links      every link between our documents leads somewhere
pins       versions written down twice agree
routes     every address of the server has a number of its own, or one would be answered with another's answer
"""
import ipaddress
import json
import os
import pathlib
import re
import subprocess
import sys


class Skip(Exception):
    """There is nothing to check yet. The words say why."""


# packages ------------------------------------------------------------------------------------------------------

def table(root):
    """{package: what it may use} from docs/architecture.md. "extensions/*" is the row of everything in extensions/."""
    text = (root / "docs" / "architecture.md").read_text()
    part = text.split("## Packages", 1)[1].split("\n## ", 1)[0]
    out = {}
    for line in part.splitlines():
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) == 3 and cells[0].startswith("`"):
            may = cells[2]
            out[cells[0].strip("`")] = None if may == "all" else set() if may == "nothing" else {w for w in re.findall(r"`([^`]+)`", may)} | ({"C"} if re.search(r"\bC\b", may) else set()) | {"anything of Blood's"}
    return out


def uncomment(text):
    """Blood source without its comments, keeping strings and line numbers."""
    return re.sub(r'"(?:\\.|[^"\\\n])*"|//[^\n]*', lambda m: m.group() if m.group()[0] == '"' else "", text)


def listed(text, field):
    """[(name, source)] in `deps: [ Dep { … } … ]`."""
    m = re.search(r"(?<![\w])" + field + r"\s*:\s*\[", text)
    if not m:
        return []
    depth, end = 1, m.end()
    while depth and end < len(text):
        depth += {"[": 1, "]": -1}.get(text[end], 0)
        end += 1
    out = []
    for piece in re.split(r"\bDep\s*\{", text[m.end():end])[1:]:
        name = re.search(r'\bname\s*:\s*"([^"]+)"', piece)
        source = re.search(r"\bsource\s*:\s*\.(\w+)", piece)
        out.append((name.group(1) if name else "?", source.group(1) if source else "ours"))
    return out


def packages(root):
    may = table(root)
    if len(may) < 8:
        yield "docs/architecture.md: the table of packages could not be read"
        return
    server = root / "server"
    found = sorted(server.glob("*/package.blood")) + sorted(server.glob("*/*/package.blood"))
    if not found:
        raise Skip("there are no packages in server/")
    fakes = {"trial"} | {f.parent.name for f in server.glob("trial/*/package.blood")}
    for file in found:
        folder = file.parent.relative_to(server).as_posix()
        here, text = file.relative_to(root).as_posix(), uncomment(file.read_text())
        above = folder.partition("/")[0]
        row = above + "/*" if above != folder else folder
        if row not in may and above in may and above != folder:
            # A program that belongs to a package, such as native/kill, may use that package and what it may use.
            may[row] = None if may[above] is None else may[above] | {above}
        name = re.search(r'\bname\s*:\s*"([^"]+)"', text)
        if name and name.group(1).split(".")[-1] != folder.split("/")[-1]:
            yield "{}: is called {} but lives in {}".format(here, name.group(1), folder)
        if row not in may:
            yield "{}: docs/architecture.md does not say what {} may use".format(here, folder)
            continue
        allowed = may[row]
        for field in ("deps", "test_deps"):
            for dep, source in listed(text, field):
                if source not in ("ours", "Path", "Blood"):
                    yield "{}: {} comes from somewhere else. Only our own packages and Blood's".format(here, dep)
                elif allowed is None or (field == "test_deps" and (source == "Blood" or dep in fakes)):
                    continue
                elif field == "test_deps" and dep == "native" and row == "extensions/*":
                    continue        # its tests meet the pretend world the way it will meet the real one
                elif source == "Blood" and allowed:
                    continue
                elif dep not in allowed:
                    yield "{}: {} may not use {}. It may use {}".format(here, folder, dep, ", ".join(sorted(allowed)) or "nothing")
        # An empty one names no C function. A package needs it for tests that open a real database.
        if re.search(r"\bffi\s*:(?!\s*Ffi\s*\{\s*\})", text) and allowed is not None and "C" not in allowed:
            yield "{}: {} may not call C".format(here, folder)


# words -----------------------------------------------------------------------------------------------------------

# Not inside another word: "complex" is fine, "plex_token" is not.
FORBIDDEN = re.compile(r"(?i:torrent)|(?i:(?<![a-z])(?:usenet|nntp|nzb\w*|newznab|torznab|plex|jellyfin|emby|sabnzbd|sonarr|radarr|prowlarr|bazarr|opensubtitles)(?![a-rt-z]))|(?<=[a-z])(?:Nzb|Plex|Sabnzbd|Jellyfin|Newznab|Usenet)")


def words(root):
    folders = [root / "server" / n for n in ("core", "arrtery")]
    if not any(f.is_dir() for f in folders):
        raise Skip("there is no server/core or server/arrtery")
    for folder in folders:
        for file in sorted(folder.rglob("*.blood")):
            if ".blood" in [p.name for p in file.parents]:
                continue
            for n, line in enumerate(uncomment(file.read_text()).splitlines(), 1):
                m = FORBIDDEN.search(line)
                if m:
                    yield "{}:{}: says {!r}. Protocols and products belong in an extension".format(file.relative_to(root), n, m.group())


# cuts ------------------------------------------------------------------------------------------------------------

# `text[1..3]`, `text[..10]`, and `text[1..]`, whose beginning is only sure behind a `starts_with` on the same line.
FIXED = re.compile(r"(?<![\w.])([\w.]+(?:\(\))?)\[\s*(?:(?:\d[\d_]*)?\s*\.\.=?\s*\d[\d_]*|([1-9][\d_]*)\s*\.\.[^\]\n]*)\s*\]")


def cuts(root):
    folders = [root / "server" / n for n in ("extensions", "app", "core", "store", "arrtery")]
    if not any(f.is_dir() for f in folders):
        raise Skip("there is nothing in server/")
    for folder in folders:
        for file in sorted(folder.rglob("*.blood")):
            if not file.is_file() or ".blood" in [p.name for p in file.parents] or file.name.endswith("_tests.blood"):
                continue
            for n, line in enumerate(uncomment(file.read_text()).splitlines(), 1):
                for m in FIXED.finditer(line):
                    if m.group(1).endswith(".view_of()") or (m.group(2) and "starts_with(" in line):
                        continue
                    yield "{}:{}: {} may end in the middle of a letter, and that ends arrtery. arrtery.cut() gives nothing then".format(file.relative_to(root), n, m.group())


# private -------------------------------------------------------------------------------------------------------------

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b")
FINE_EMAIL = re.compile(r"@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|\w+\.example|example|test|invalid|localhost)$|^git@github\.com$|@users\.noreply\.github\.com$", re.I)
V4 = re.compile(r"(?<![\w.])(\d{1,3}(?:\.\d{1,3}){3})(?!\.?\w)(/\d+)?")
V6 = re.compile(r"(?<![\w:.])([0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{0,4}){3,7})(?![\w:.])")
FINE_NETS = [ipaddress.ip_network(n) for n in ("127.0.0.0/8", "0.0.0.0/32", "255.255.255.255/32", "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "::1/128", "::/128", "2001:db8::/32")]
# The networks themselves have to be named somewhere: the server decides by them who is near.
NETWORKS = {"10.0.0.0", "172.16.0.0", "192.168.0.0", "169.254.0.0", "100.64.0.0"}
# Longer runs than this are tables, not keys.
HEX = re.compile(r"(?<!\w)(?=[0-9a-f]*\d)(?=\d*[a-f])[0-9a-f]{32,128}(?!\w)", re.I)
FINE_HEX = re.compile(r"(?i)\b\w*(?:sha|rev|commit|checksum|digest|integrity|sums?)\w*\b|^\s*(?:- )?uses: ")
SECRET = re.compile(r"\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}|\bsk-[\w-]{20,}|\bxox[abp]-[\w-]{10,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bops_[\w-]{40,}")
HOME = re.compile(r"(?<!\w)/(?:Users|home)/(?!(?:you|me|someone|somebody|runner|user|arrtery|name|<|\$|\{|\.|\*)\b|[<${.*])[\w.-]+/")
HOSTS = re.compile(r"(?i)\b[\w-]+\.(?:ts\.net|duckdns\.org|myds\.me|synology\.me|plex\.direct)\b")
NOT_OURS = ("server/native/vendor/",)
CHECKSUMS = re.compile(r"(^|/)(?:[\w-]+\.lock|pins\.py)$")


def git_files(root):
    out = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=root, capture_output=True, check=True).stdout
    return [f for f in out.decode().split("\0") if f and (root / f).is_file()]


def private(root):
    for name in git_files(root):
        if name.startswith(NOT_OURS):
            continue
        data = (root / name).read_bytes()
        if b"\0" in data[:8192] or data[:3] == b"\xff\xd8\xff":
            continue
        for n, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
            if "check: invented" in line or len(line) > 20000:
                continue
            for what, bit in private_in(line, bool(CHECKSUMS.search(name))):
                yield "{}:{}: {} {}".format(name, n, what, bit)


def private_in(line, checksums=False):
    for m in EMAIL.finditer(line):
        if not FINE_EMAIL.search(m.group()):
            yield "an e-mail address:", m.group()
    for m in V4.finditer(line):
        try:
            ip = ipaddress.ip_address(m.group(1))
        except ValueError:
            continue
        if not any(ip in net for net in FINE_NETS if net.version == 4) and not (m.group(1) in NETWORKS):
            yield "an IP address (documentation has 192.0.2.x, 198.51.100.x and 203.0.113.x):", m.group(1)
    for m in V6.finditer(line):
        try:
            ip = ipaddress.ip_address(m.group(1))
        except ValueError:
            continue
        if not any(ip in net for net in FINE_NETS if net.version == 6):
            yield "an IP address (documentation has 2001:db8::):", m.group(1)
    if not checksums:
        for m in HEX.finditer(line):
            if not FINE_HEX.search(line[:m.start()] + " " + line[m.end():]):
                yield "something like a key:", m.group()[:8] + "…"
    for pattern, what in ((SECRET, "a secret:"), (HOME, "somebody's home folder:"), (HOSTS, "somebody's address:")):
        for m in pattern.finditer(line):
            yield what, m.group()[:14] + ("…" if len(m.group()) > 14 else "")


# contract --------------------------------------------------------------------------------------------------------------

def contract(root):
    files = sorted((root / "contract").rglob("*.json")) if (root / "contract").is_dir() else []
    if not files:
        raise Skip("there is no contract/ yet")

    def once(pairs):
        keys = [k for k, _ in pairs]
        twice = {k for k in keys if keys.count(k) > 1}
        if twice:
            raise ValueError("says {} twice".format(", ".join(sorted(twice))))
        return dict(pairs)
    for file in files:
        try:
            json.loads(file.read_text(), object_pairs_hook=once)
        except ValueError as e:
            yield "{}: {}".format(file.relative_to(root), e)


# links -------------------------------------------------------------------------------------------------------------------

def slug(heading):
    heading = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading).strip().lower()
    return re.sub(r"[^\w\- ]", "", heading).replace(" ", "-")


def prose(text):
    """Markdown without its code, keeping line numbers."""
    blank = lambda m: re.sub(r"[^\n]", " ", m.group())
    return re.sub(r"`[^`\n]*`", blank, re.sub(r"(?ms)^(```|~~~).*?^\1", blank, text))


def links(root):
    for name in git_files(root):
        if not name.endswith(".md") or name.startswith(NOT_OURS):
            continue
        text = prose((root / name).read_text())
        for n, line in enumerate(text.splitlines(), 1):
            for target in re.findall(r"\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)", line) + re.findall(r'(?:src|href)="([^"]+)"', line):
                if re.match(r"[a-z][a-z0-9+.-]*:", target):
                    continue
                path, _, anchor = target.partition("#")
                there = (root / name).parent / path if path else root / name
                if not there.exists():
                    yield "{}:{}: {} is not there".format(name, n, target)
                elif anchor and there.suffix == ".md":
                    heads = {slug(h) for h in re.findall(r"(?m)^#+\s+(.*?)\s*#*$", prose(there.read_text()))}
                    if anchor not in heads:
                        yield "{}:{}: {} has no heading #{}".format(name, n, path or name, anchor)


# pins --------------------------------------------------------------------------------------------------------------------

def pins(root):
    sys.path.insert(0, str(root / "tools"))
    here = {}
    exec((root / "tools" / "pins.py").read_text(), here)
    said = re.search(r'toolchain\s*:\s*"([^"]+)"', uncomment((root / "workspace.blood").read_text()))
    if not said or said.group(1) != here["BLOOD"]:
        yield "workspace.blood asks for Blood {}, tools/pins.py has {}".format(said and said.group(1), here["BLOOD"])
    if (root / "ui" / "Cargo.toml").is_file():
        revs = set(re.findall(r'github\.com/anomalyco/rune"?[^\n]*?rev\s*=\s*"([^"]+)"', (root / "ui" / "Cargo.toml").read_text()))
        if len(revs) != 1 or not re.fullmatch(r"[0-9a-f]{40}", next(iter(revs), "")):
            yield "ui/Cargo.toml: Rune must be pinned to one whole revision. It says {}".format(", ".join(sorted(revs)) or "none")


# routes ------------------------------------------------------------------------------------------------------------------

def routes(root):
    text = "\n".join(uncomment(p.read_text()) for p in sorted((root / "server" / "app").glob("*.blood")) if not p.name.endswith("_tests.blood"))
    numbers = {name: int(n) for name, n in re.findall(r"\bconst (\w+): u32 = (\d+)", text)}
    taken = {}
    for name in sorted(set(re.findall(r"\badd_with_plan\([^,]+, \"[^\"]*\", (\w+),", text)) & set(numbers)):
        taken.setdefault(numbers[name], []).append(name)
    for n, names in sorted(taken.items()):
        if len(names) > 1:
            yield "server/app: {} have the same number, {}. Take one that is free".format(" and ".join(names), n)


RULES = {"packages": packages, "words": words, "cuts": cuts, "private": private, "contract": contract, "links": links, "pins": pins, "routes": routes}


def main():
    root = pathlib.Path(os.environ.get("ARRTERY_ROOT", pathlib.Path(__file__).resolve().parent.parent))
    if "--list" in sys.argv:
        return print(" ".join(RULES))
    bad = 0
    for name in sys.argv[1:] or RULES:
        try:
            wrong = list(RULES[name](root))
        except Skip as e:
            print("skip {}: {}".format(name, e))
            continue
        for w in wrong:
            print(w)
        bad += len(wrong)
        if not wrong:
            print("ok   {}".format(name))
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

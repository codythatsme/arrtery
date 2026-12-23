"""A headless Chromium, driven over a pipe with nothing but Python.

    with Browser(folder) as b:
        page = b.page(390, 844, scale=2, dark=True, phone=True)
        page.go("http://127.0.0.1:4747/")
        page.until("document.readyState === 'complete'")
        page.shot("out/ui/home.png")

`python3 tools/browser.py URL OUT.png [WIDTH HEIGHT]` takes one picture.
"""
import base64
import json
import os
import select
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fetch    # noqa: E402


class Gone(Exception):
    pass


class Browser:
    def __init__(self, *flags):
        self.flags = flags

    def __enter__(self):
        self.folder = tempfile.mkdtemp(prefix="arrtery-chrome-")
        to_child, self._out = os.pipe()
        self._in, from_child = os.pipe()
        # It reads commands from descriptor 3 and answers on 4. bash puts them there; dash cannot, past number 9.
        self.process = subprocess.Popen(
            ["bash", "-c", 'r=$1 w=$2; shift 2; exec "$@" 3<&"$r" 4>&"$w"', "bash", str(to_child), str(from_child), str(fetch.chrome()), "--remote-debugging-pipe", "--user-data-dir=" + self.folder,
             "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--mute-audio", "--disable-background-networking", "--force-color-profile=srgb"]
            + (["--no-sandbox"] if os.environ.get("CI") else []) + list(self.flags) + ["about:blank"],
            pass_fds=(to_child, from_child), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        os.close(to_child)
        os.close(from_child)
        self._buffer, self._id, self.events = b"", 0, []
        return self

    def __exit__(self, *_):
        try:
            self.send("Browser.close", wait=5)
        except Exception:
            pass
        for fd in (self._out, self._in):
            os.close(fd)
        try:
            self.process.wait(5)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        shutil.rmtree(self.folder, ignore_errors=True)

    def _next(self, until):
        while b"\0" not in self._buffer:
            left = until - time.monotonic()
            if left <= 0 or not select.select([self._in], [], [], left)[0]:
                raise TimeoutError("the browser said nothing in time")
            got = os.read(self._in, 1 << 20)
            if not got:
                raise Gone("the browser is gone")
            self._buffer += got
        message, _, self._buffer = self._buffer.partition(b"\0")
        return json.loads(message)

    def send(self, method, session=None, wait=30, **params):
        self._id += 1
        mine = self._id
        message = {"id": mine, "method": method, "params": params}
        if session:
            message["sessionId"] = session
        data = json.dumps(message).encode() + b"\0"
        while data:
            data = data[os.write(self._out, data):]
        until = time.monotonic() + wait
        while True:
            m = self._next(until)
            if m.get("id") == mine:
                if "error" in m:
                    raise RuntimeError("{}: {}".format(method, m["error"].get("message")))
                return m["result"]
            if "method" in m:
                self.events.append(m)

    def page(self, width, height, scale=1, dark=False, phone=False):
        target = self.send("Target.createTarget", url="about:blank")["targetId"]
        p = Page(self, self.send("Target.attachToTarget", targetId=target, flatten=True)["sessionId"], target)
        p.send("Page.enable")
        p.send("Runtime.enable")
        p.send("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=scale, mobile=phone)
        if phone:
            p.send("Emulation.setTouchEmulationEnabled", enabled=True)
        p.send("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "dark" if dark else "light"}])
        return p


class Page:
    def __init__(self, browser, session, target):
        self.browser, self.session, self.target = browser, session, target

    def send(self, method, **params):
        return self.browser.send(method, self.session, **params)

    def go(self, url):
        out = self.send("Page.navigate", url=url)
        if out.get("errorText"):
            raise RuntimeError("{}: {}".format(url, out["errorText"]))

    def eval(self, script):
        out = self.send("Runtime.evaluate", expression=script, awaitPromise=True, returnByValue=True)
        if "exceptionDetails" in out:
            raise RuntimeError(out["exceptionDetails"].get("exception", {}).get("description") or out["exceptionDetails"]["text"])
        return out["result"].get("value")

    def until(self, script, wait=30):
        end = time.monotonic() + wait
        while time.monotonic() < end:
            if self.eval(script):
                return
            time.sleep(0.05)
        raise TimeoutError("never true: " + script)

    def shot(self, path=None, **how):
        data = base64.b64decode(self.send("Page.captureScreenshot", **dict({"format": "png"}, **how))["data"])
        if path:
            with open(path, "wb") as f:
                f.write(data)
        return data

    def tree(self):
        """What a screen reader finds, as indented lines."""
        nodes = self.send("Accessibility.getFullAXTree")["nodes"]
        by_id, out = {n["nodeId"]: n for n in nodes}, []

        def walk(n, depth):
            role, name = n.get("role", {}).get("value", ""), n.get("name", {}).get("value", "")
            shown = bool(not n.get("ignored") and role not in ("none", "generic", "InlineTextBox") and (name or role != "StaticText"))
            if shown:
                more = " ".join("{}={}".format(p["name"], p["value"].get("value")) for p in n.get("properties", []) if p["name"] in ("disabled", "checked", "expanded", "selected", "focused") and p["value"].get("value") not in (False, None))
                out.append("{}{} {!r} {}".format("  " * depth, role, name, more).rstrip())
            for c in n.get("childIds", []):
                if c in by_id:
                    walk(by_id[c], depth + shown)
        if nodes:
            walk(nodes[0], 0)
        return "\n".join(out) + "\n"

    def click(self, x, y):
        for kind in ("mousePressed", "mouseReleased"):
            self.send("Input.dispatchMouseEvent", type=kind, x=x, y=y, button="left", clickCount=1)

    def type(self, text):
        self.send("Input.insertText", text=text)

    def console(self):
        """Everything the page printed, and every uncaught error."""
        out = []
        for e in self.browser.events:
            if e.get("sessionId") != self.session:
                continue
            if e["method"] == "Runtime.consoleAPICalled":
                out.append((e["params"]["type"], " ".join(str(a.get("value", a.get("description", ""))) for a in e["params"]["args"])))
            elif e["method"] == "Runtime.exceptionThrown":
                d = e["params"]["exceptionDetails"]
                out.append(("exception", d.get("exception", {}).get("description") or d["text"]))
        return out

    def close(self):
        self.browser.send("Target.closeTarget", targetId=self.target)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    w, h = map(int, sys.argv[3:5] or (1280, 800))
    with Browser() as b:
        page = b.page(w, h)
        page.go(sys.argv[1])
        page.until("document.readyState === 'complete'")
        page.shot(sys.argv[2])

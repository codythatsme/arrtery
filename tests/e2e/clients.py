"""What fetches from Usenet in a test: SABnzbd, or arrtery itself. The same tests run with either of them.

    ./dev e2e -k fetching              with SABnzbd
    ARRTERY_USENET=own ./dev e2e …     with arrtery's own engine and the pretend news servers

A test says `self.usenet.set(seconds=600)` and `self.usenet.queue()`, and does not know who it talks to. Where it needs a
program that somebody else can use as well, it says so with `@a_program`, and with the engine it is not there at all.
"""
import os
import shutil

OWN = os.environ.get("ARRTERY_USENET") == "own"


def a_program(test):
    """Only for a program beside arrtery, which somebody can pause, fill or empty by themselves."""
    return None if OWN else test


def ourselves(test):
    """Only for arrtery's own engine."""
    return test if OWN else None


class Sabnzbd:
    """`service` is what the world calls it, `called` what people read."""
    part = service = "sabnzbd"
    called = "SABnzbd"
    room = 3                # so many it is given at once

    def __init__(self, test):
        self.test = test

    @property
    def folder(self):
        """Where what is finished lies until it is filed."""
        return os.path.join(self.test.world.home, "downloads", "complete")

    def settings(self):
        s = self.test.world.key("sabnzbd")
        return {"address": s["address"], "key": s["key"]}

    def set(self, **change):
        """`seconds` a download takes, `full` its disk, `paused`, and `forget`: it knows of nothing any more."""
        self.test.world("sab", **change)

    def queue(self):
        """What it has not finished."""
        return self.test.world("sab")["queue"]

    def history(self):
        """What it has finished and not let go."""
        return self.test.world("sab")["history"]

    def given(self):
        """What it was handed, each as often as that happened."""
        out = {}
        for r in self.test.world.asked("sabnzbd"):
            body = r.get("body") or ""
            if "addfile" in body and 'name="nzbname"' in body:
                name = body.split('name="nzbname"')[1][:300].strip().split("\r\n")[0].strip()
                out[name] = out.get(name, 0) + 1
        return out

    # The worst moments to die: when it is told of a download.
    worst = [("sabnzbd", "addfile", when) for when in ("before", "after", "sent")]


class Ourselves:
    part, service, called = "usenet", "news", "Usenet"
    room = 4

    def __init__(self, test):
        self.test = test

    @property
    def folder(self):
        return os.path.join(self.test.world.home, "downloads", "usenet")

    def settings(self, server="news", **more):
        os.makedirs(self.folder, exist_ok=True)
        s = self.test.world.key(server)
        return dict({"address": s["address"], "port": str(s["port"]), "plain": "true", "name": s["name"], "password": s["password"], "folder": self.folder}, **more)

    def set(self, **change):
        if "seconds" in change:
            self.test.world("news", seconds=change["seconds"])
        if "full" in change:
            self.test.server.pull(*(self.test.always + (["full"] if change["full"] else [])))
        if change.get("forget"):
            # All that it knew and all that was there of anything.
            self.test.server.kill()
            for lost in [os.path.join(self.test.server.home, "parts", "usenet")] + self.jobs():
                shutil.rmtree(lost, ignore_errors=True)
            self.test.server.start()

    def jobs(self):
        """A folder for each download: "Title.[k3-17]"."""
        there = os.listdir(self.folder) if os.path.isdir(self.folder) else []
        return [os.path.join(self.folder, d) for d in there if d.endswith("]")]

    def queue(self):
        return [o for o in self.test.api("GET", "/api/orders")["now"] if o["grabber"] == self.called and o["status"] in ("ordered", "fetching") and not o["question"]]

    def history(self):
        return self.jobs()

    def given(self):
        """What it fetched, by how often it did so: a few articles that were fetched again after it was killed are none."""
        return {name: 1 + round(g["again"] / g["of"]) for name, g in self.test.world("news")["given"].items()}

    worst = [("news", "BODY", when) for when in ("before", "after", "sent")]


def client(test):
    return (Ourselves if OWN else Sabnzbd)(test)

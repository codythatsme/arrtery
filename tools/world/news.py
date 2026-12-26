"""Two news servers, after RFC 3977 and, for signing in, RFC 4643.

    news    "Harbour News": twenty connections, keeps everything
    news2   "Lantern News": ten connections, and sold by the gigabyte. It has what the first one has, unless somebody says otherwise

Each answers at two ports, one of them encrypted. What they hand out is made from the posts of this world while it is sent
(upload.py). Their line is as thin as somebody says: a post takes `seconds` of the world's time, whatever it claims to come
to, and those who are fetched at the same time share it. An hour that passes at once is an hour in which it went on.

Habits of real ones that a client has to live with:

* It takes commands long before it has answered the last ones, and answers in order.
* Too many connections are noticed only when somebody has signed in: 502, and it hangs up.
* What is not there is a 430. So is what was taken down, and what has not arrived yet.
* Whoever used up what they have paid for is told so with a 502, in the middle of everything.
* It hangs up after a while without a question.
"""
import collections
import datetime
import os
import re
import selectors
import socket
import ssl
import struct
import subprocess
import threading
import time

from . import upload

GROUP = "alt.binaries.example"
IDLE = 60
CONF = """[req]
distinguished_name = name
x509_extensions = more
prompt = no
[name]
CN = the news servers of the pretend world
[more]
basicConstraints = critical, CA:TRUE
subjectAltName = DNS:localhost, IP:127.0.0.1
"""


class Pace:
    """The line of one server. Whoever is served has an equal part of it."""
    def __init__(self, world):
        self.world, self.seconds, self.lock = world, 20.0, threading.Lock()
        self.busy, self.at, self.real, self.saved, self.saved_at = [], world.now(), time.monotonic(), 0.0, -9.0

    def jumped(self, by):
        """Somebody set the clock, and no time has passed."""
        with self.lock:
            self.at += by

    def pass_time(self):
        now, real = self.world.now(), time.monotonic()
        passed, self.at = max(0.0, now - self.at), now
        # What passed without anybody waiting for it: somebody moved the clock on. One that is in a hurry goes in steps, which
        # are large on a busy machine.
        pace = max(1.0, self.world.clock.pace)
        leapt = passed - (real - self.real) * pace * 1.5 - 1 - pace / 2
        if real - self.saved_at > 1:
            self.saved = 0.0
        self.real, left, self.saved = real, passed + self.saved, 0.0
        while left > 0:
            busy = [s for s in self.busy if s.left > 0]
            if not busy:
                break
            # Until the first of them is done, and then the others have more of it.
            step = min(left, min(s.left for s in busy) * len(busy))
            for s in busy:
                s.left = 0.0 if s.left * len(busy) <= step else s.left - step / len(busy)
            left -= step
        # An hour that passed at once is good for what they ask for within a second as well. One in which nobody asked for
        # anything is not.
        if leapt > 0:
            self.saved_at = real
            left = min(left, leapt)
        if real - self.saved_at < 1:
            self.saved = left

    def tick(self):
        """Now and then, whether or not anybody is served: how fast the clock runs may be another thing a moment later."""
        with self.lock:
            self.pass_time()

    def thinner(self, seconds):
        """The line is another one from now on, also for whoever is in the middle of something."""
        with self.lock:
            self.pass_time()
            if self.seconds > 0:
                for s in self.busy:
                    s.left, s.whole = (x * seconds / self.seconds for x in (s.left, s.whole))
            self.seconds = seconds

    def begin(self, share):
        """`share`: how much of a post it is, 1 being all of it."""
        with self.lock:
            self.pass_time()
            s = Share(share * self.seconds)
            self.busy.append(s)
            return s

    def look(self, s):
        """How much of it may have been sent by now, from 0 to 1."""
        with self.lock:
            self.pass_time()
            return 1.0 if s.left <= 0 or self.seconds <= 0 else 1.0 - s.left / s.whole

    def end(self, s):
        with self.lock:
            self.busy.remove(s)


class Share:
    def __init__(self, whole):
        self.whole = self.left = whole


class News:
    """One of them, and all that is known about whoever comes."""
    def __init__(self, world, key, title, limit, allowance=None):
        self.world, self.key, self.title, self.limit, self.allowance = world, key, title, limit, allowance
        self.name, self.password = "reader", "pretend-{}-password".format(key)
        self.pace, self.lock = Pace(world), threading.Lock()
        self.signed_in, self.most, self.ever, self.sent, self.articles = set(), 0, 0, 0, 0
        self.cuts = None            # every connection breaks in the middle of an article after so many whole ones
        self.says = {}              # what it answers to BODY and to STAT, once somebody is in, whatever they ask for
        self.port = self.tls_port = 0
        self.latest = 0.0

    def answer(self, r, refuse):
        """By the address of the world itself there is nothing: it is no website."""
        return None

    def set(self, change):
        for k, of in (("limit", int), ("name", str), ("password", str)):
            if k in change:
                setattr(self, k, of(change[k]))
        if "seconds" in change:
            self.pace.thinner(float(change["seconds"]))
        if "limit" in change:
            self.most = len(self.signed_in)
        for word in ("body", "stat"):
            if word in change:
                self.says[word.upper()] = None if change[word] in (None, "none", "") else str(change[word])
        for k in ("allowance", "cuts"):
            if k in change:
                setattr(self, k, None if change[k] in (None, "none", "") else int(change[k]))

    def about(self):
        return {"title": self.title, "address": "127.0.0.1", "port": self.port, "tls_port": self.tls_port, "name": self.name, "password": self.password, "connections": self.limit,
                "seconds": self.pace.seconds, "allowance": self.allowance, "cuts": self.cuts, "open": len(self.signed_in), "most_open": self.most, "ever_open": self.ever, "sent": self.sent, "articles": self.articles}

    def lacks(self, post, article, order):
        """Whether this one does not have it. `order`: which of all its articles it is, from 0."""
        h = post.harm
        if article in h.lacks.get("all", ()) or article in h.lacks.get(self.key, ()):
            return True
        up = post.upload()
        many = len(up.articles)
        # Of a dead one the first third is still there, which is why nobody notices at once. Nothing mends it.
        if post.trouble == "dead" and order >= up.needed * 0.35:
            return True
        # Somebody who sets the clock at home sets none of theirs.
        now = self.latest = max(self.latest, self.world.now())
        if post.posted > now:
            return True
        if h.young and now < post.posted + h.young * (order + 1) / many * (2 if self.key == "news2" else 1):
            return True
        which = self.world.given.get(post.id, {}).get("which", ())
        return h.gone_after is not None and len(which) >= h.gone_after and article not in which


class Room:
    """The doors of all news servers, and the paper that says who they are."""
    def __init__(self, world, servers):
        self.world, self.servers, self.doors, self.conversations = world, servers, selectors.DefaultSelector(), set()
        self.shut, self.papers, self.paper = threading.Event(), threading.Lock(), None
        self.visit = 0              # goes up when somebody comes after everybody had left, as after a restart

    def open(self, address="127.0.0.1"):
        """The same doors as the last time, when they are still free: whoever connected once finds them again."""
        file = os.path.join(self.world.home, "news-ports")
        try:
            with open(file) as f:
                before = [int(x) for x in f.read().split()]
        except (OSError, ValueError):
            before = []
        ports = []
        for s in self.servers:
            for secret in (False, True):
                want = before[len(ports)] if len(before) > len(ports) else 0
                door = self.door(address, want)
                port = door.getsockname()[1]
                ports.append(port)
                setattr(s, "tls_port" if secret else "port", port)
                self.doors.register(door, selectors.EVENT_READ, (s, secret))
        with open(file, "w") as f:
            f.write(" ".join(map(str, ports)))
        threading.Thread(target=self.wait, daemon=True).start()

    @staticmethod
    def door(address, want):
        for port in (want, 0) if want else (0,):
            door = socket.socket()
            door.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                door.bind((address, port))
                door.listen(64)
                door.setblocking(False)
                return door
            except OSError:
                door.close()
                if not port:
                    raise

    def wait(self):
        while not self.shut.is_set():
            for key, _ in self.doors.select(0.3):
                try:
                    line, _ = key.fileobj.accept()
                except OSError:
                    continue
                server, secret = key.data
                threading.Thread(target=self.serve, args=(line, server, secret), daemon=True).start()
        for key in list(self.doors.get_map().values()):
            key.fileobj.close()

    def serve(self, line, server, secret):
        if not self.conversations:
            self.visit += 1
        c = Conversation(self.world, server, line, self.visit)
        self.conversations.add(c)
        try:
            line.setblocking(True)
            line.settimeout(IDLE)
            line.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            if secret:
                paper = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                paper.load_cert_chain(self.authority())
                c.line = paper.wrap_socket(line, server_side=True)
            c.talk()
        except (OSError, ValueError, Gone):
            pass
        finally:
            self.conversations.discard(c)
            c.end()

    def authority(self):
        """The file with the certificate, which vouches for itself. It is made when somebody wants it: that takes a tenth of a second."""
        with self.papers:
            file = os.path.join(self.world.home, "news.pem")
            if self.paper is None and not os.path.exists(file):
                conf, key = file + ".conf", file + ".key"
                with open(conf, "w") as f:
                    f.write(CONF)
                subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", file + ".new", "-days", "3650", "-config", conf],
                               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                with open(file + ".new", "a") as f, open(key) as k:
                    f.write(k.read())
                os.replace(file + ".new", file)
            self.paper = file
            return file

    def hang_up(self, server=None):
        for c in list(self.conversations):
            if server in (None, c.server):
                c.cut()

    def stop(self):
        self.shut.set()
        self.hang_up()


class Gone(Exception):
    """The conversation is over."""


class Conversation:
    def __init__(self, world, server, line, visit):
        self.world, self.server, self.line, self.visit = world, server, line, visit
        self.lines, self.rest, self.said = collections.deque(), b"", []
        self.user, self.let_in, self.served, self.last = None, False, 0, None

    def cut(self):
        """Without a word."""
        try:
            self.line.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
            self.line.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def end(self):
        with self.server.lock:
            self.server.signed_in.discard(self)
        try:
            self.line.close()
        except OSError:
            pass

    # Listening and speaking -------------------------------------------------------------------------------------

    def hear(self):
        while not self.lines:
            if self.said:
                self.flush()
            more = self.line.recv(65536)
            if not more or len(self.rest) > 1 << 16:
                raise Gone
            *whole, self.rest = (self.rest + more).split(b"\r\n")
            self.lines.extend(whole)
        return self.lines.popleft().decode("utf-8", "replace")

    def say(self, line):
        self.said.append(line.encode() + b"\r\n")
        # Answers to what was asked in one go leave in one go.
        if len(self.said) > 64:
            self.flush()

    def flush(self):
        out, self.said = b"".join(self.said), []
        self.line.sendall(out)

    def bye(self, line):
        self.say(line)
        self.flush()
        raise Gone

    def trouble(self, what):
        """What is wrong with the server just now, for whoever asks `what`."""
        t = self.world.take_trouble(self.server.key, what) if self.world.troubles else None
        if not t:
            return ""
        if t.how == "slow":
            time.sleep(t.seconds)
        elif t.how == "away":
            self.cut()
            raise Gone
        elif t.how == "hang":
            self.flush()
            while self.server.key in self.world.troubles and not self.world.closed.wait(0.1):
                pass
            raise Gone
        elif t.how == "error":
            self.bye("400 Service temporarily unavailable")
        return t.how

    def talk(self):
        self.trouble("greeting")
        self.say("200 {} ready, posting prohibited".format(self.server.title))
        while True:
            line = self.hear()
            word, _, rest = line.partition(" ")
            word, rest = word.upper(), rest.strip()
            does = getattr(self, "do_" + word.lower(), None) if word.isalpha() else None
            how = self.trouble(line)
            if not self.let_in and word not in ("AUTHINFO", "CAPABILITIES", "MODE", "QUIT", "DATE", "HELP"):
                self.note(line, 480, bool(does))
                self.say("480 Sign in first")
                continue
            if not does:
                self.note(line, 500, False)
                self.say("500 What is {}?".format(word[:20]))
                continue
            if how == "refuse" and self.let_in:
                self.bye("481 Your account is closed")
            does(rest, how)

    def note(self, line, status, known=True):
        """For whoever looks at what was asked. Of a post only the first article in each conversation: there are thousands."""
        self.world.remember({"service": self.server.key, "host": "", "method": line.split(" ")[0].upper(), "path": "" if line.upper().startswith("AUTHINFO PASS") else line.partition(" ")[2], "query": {},
                             "headers": {}, "body": "", "known": known, "status": status})

    # Commands ------------------------------------------------------------------------------------------------------

    def do_capabilities(self, rest, how):
        self.note("CAPABILITIES", 101)
        for line in ["101 What it can do", "VERSION 2", "READER", "IMPLEMENTATION the pretend world"] + ([] if self.let_in else ["AUTHINFO USER"]) + ["."]:
            self.say(line)

    def do_mode(self, rest, how):
        known = rest.upper() == "READER"
        self.note("MODE " + rest, 200 if known else 501, known)
        self.say("200 Reading it is" if known else "501 There is only MODE READER")

    def do_date(self, rest, how):
        self.note("DATE", 111)
        self.say(datetime.datetime.fromtimestamp(self.world.now(), datetime.timezone.utc).strftime("111 %Y%m%d%H%M%S"))

    def do_help(self, rest, how):
        self.note("HELP", 100)
        self.say("100 RFC 3977 says it better\r\n.")

    def do_quit(self, rest, how):
        self.note("QUIT", 205)
        self.bye("205 Goodbye")

    def do_authinfo(self, rest, how):
        s = self.server
        what, _, value = rest.partition(" ")
        what = what.upper()
        if self.let_in:
            self.note("AUTHINFO " + what, 502)
            return self.say("502 You are in already")
        if what == "USER" and value:
            self.user = value
            self.note("AUTHINFO USER", 381)
            return self.say("381 And the password?")
        if what != "PASS" or self.user is None:
            self.note("AUTHINFO " + what, 482 if what == "PASS" else 501, what == "PASS")
            return self.say("482 The name comes first" if what == "PASS" else "501 USER or PASS")
        if how == "refuse" or (self.user, value) != (s.name, s.password):
            self.note("AUTHINFO PASS", 481)
            self.user = None
            return self.say("481 That name and password do not go together")
        with s.lock:
            full = how == "busy" or len(s.signed_in) >= s.limit
            if not full:
                s.signed_in.add(self)
                s.most, s.ever = max(s.most, len(s.signed_in)), s.ever + 1
        if full:
            self.note("AUTHINFO PASS", 502)
            self.bye("502 Too many connections, {} is the most you may have".format(s.limit))
        if s.allowance is not None and s.sent >= s.allowance:
            self.note("AUTHINFO PASS", 502)
            self.bye("502 Your block is used up")
        self.let_in = True
        self.note("AUTHINFO PASS", 281)
        self.say("281 Welcome")

    def do_group(self, rest, how):
        there = rest == GROUP
        self.note("GROUP " + rest, 211 if there else 411)
        self.say("211 1000 1 1000 {}".format(rest) if there else "411 There is no such group")

    def do_stat(self, rest, how):
        self.article("STAT", rest, 223)

    def do_head(self, rest, how):
        self.article("HEAD", rest, 221)

    def do_body(self, rest, how):
        self.article("BODY", rest, 222)

    def do_article(self, rest, how):
        self.article("ARTICLE", rest, 220)

    def article(self, word, rest, code):
        world, server = self.world, self.server
        says = server.says.get(word)
        if says:
            self.note("{} {}".format(word, rest), int(says[:3]))
            return self.say(says)
        m = upload.ID.fullmatch(rest)
        if not m:
            by_number = rest == "" or rest.isdigit()
            self.note("{} {}".format(word, rest), 412 if by_number else 430)
            return self.say("412 Choose a group first" if by_number else "430 There is no such article")
        post, at = world.post(m.group(1)), (int(m.group(2)), int(m.group(3)))
        up = post and post.upload()
        order = up.order.get(at) if up else None
        fresh, self.last = (word, m.group(1)) != self.last, (word, m.group(1))
        if fresh and order is not None:
            with world.lock:
                world.given.setdefault(post.id, {"name": post.name, "of": up.needed, "articles": 0, "again": 0, "visits": {}, "which": set()})
        snare = world.caught(server.key, "{} {}".format(word, rest)) if world.snares else None
        if snare and snare["when"] == "before":
            world.spring(snare)
            raise Gone
        if order is None or server.lacks(post, at, order):
            if fresh:
                self.note("{} {}".format(word, rest), 430)
            return self.say("430 There is no such article")
        if post.harm.refused and word != "STAT":
            self.note("{} {}".format(word, rest), int(post.harm.refused[:3]))
            return self.say(post.harm.refused)
        if fresh:
            self.note("{} {}".format(word, rest), code)
        if snare and snare["when"] == "after":
            world.spring(snare)
            raise Gone
        first = "{} 0 {}\r\n".format(code, rest).encode()
        if word == "STAT":
            self.said.append(first)
            return None
        head = ("Path: news.example!not-for-mail\r\nFrom: nobody <nobody@example.com>\r\nNewsgroups: {}\r\nSubject: {}\r\nDate: {}\r\nMessage-ID: {}\r\n".format(
            GROUP, up.subject(at[0], up.files[at[0] - 1]), datetime.datetime.fromtimestamp(post.posted, datetime.timezone.utc).strftime("%d %b %Y %H:%M:%S GMT"), rest)).encode()
        if word == "HEAD":
            self.said.append(first + head + b".\r\n")
            return None
        spoilt = post.harm.spoilt.get(server.key, {}).get(at) or post.harm.spoilt.get("all", {}).get(at)
        body = up.body(at[0], at[1], spoilt or ("right" if post.trouble == "damaged" and order % 3 == 1 else ""))
        whole = first + (head + b"\r\n" if word == "ARTICLE" else b"") + body + b".\r\n"
        self.flush()
        if server.cuts is not None and self.served >= server.cuts:
            self.line.sendall(whole[:len(whole) // 2])
            self.cut()
            raise Gone
        # The end comes after it was counted. Otherwise somebody has the article and asks how many there were, and it is not among them.
        end = len(whole) - 3
        self.pour(whole[:end], up.claims[at] / max(1, post.bytes) * (30 if post.trouble == "slow" else 1))
        self.served += 1
        with world.lock:
            server.sent += len(whole)
            server.articles += 1
            given = world.given[post.id]
            if not up.files[at[0] - 1].repair:
                again = at in given["which"]
                given["again" if again else "articles"] += 1
                given["visits"][self.visit] = given["visits"].get(self.visit, 0) + again
            given["which"].add(at)
        self.line.sendall(whole[end:])
        if snare:
            world.spring(snare)
        if server.allowance is not None and server.sent >= server.allowance:
            self.bye("502 Your block is used up")
        return None

    def pour(self, whole, share):
        """As fast as the line is. One that stands still for days lets a byte through now and then, as a real one does."""
        pace = self.server.pace
        if pace.seconds <= 0:
            return self.line.sendall(whole)
        s, at, last = pace.begin(share), 0, time.monotonic()
        try:
            while True:
                part = pace.look(s)
                if part >= 1:
                    return self.line.sendall(whole[at:])
                to = max(at, int(len(whole) * part))
                if to == at and time.monotonic() - last > 2 and at < len(whole) - 200:
                    to += 1
                if to > at:
                    self.line.sendall(whole[at:to])
                    at, last = to, time.monotonic()
                time.sleep(min(0.05, max(0.003, s.left * max(1, len(pace.busy)) / max(1.0, self.world.clock.pace))))
        finally:
            pace.end(s)


SERVERS = (("news", "Harbour News", 20), ("news2", "Lantern News", 10))


def make(world):
    return {key: News(world, key, title, limit) for key, title, limit in SERVERS}

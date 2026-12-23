"""World time: real time with a shift, or standing still.

The server under test has to live in the same time. The clock is therefore also written to a small file,
one line, which a development build of the server reads instead of trusting the system clock alone:

    +3600          the system clock plus this many seconds (may be negative)
    =1798000000    exactly this moment, until told otherwise
"""
import datetime
import os
import time


class Clock:
    def __init__(self, at=None, path=None, stopped=False):
        self.shift = 0.0 if at is None else at - time.time()
        self.still = (time.time() if at is None else at) if stopped else None
        self.path = path
        self._publish()

    def now(self):
        return self.still if self.still is not None else time.time() + self.shift

    def set(self, at):
        if self.still is not None:
            self.still = float(at)
        else:
            self.shift = at - time.time()
        self._publish()

    def advance(self, seconds):
        if self.still is not None:
            self.still += seconds
        else:
            self.shift += seconds
        self._publish()

    def stop(self):
        self.still = self.now()
        self._publish()

    def run(self):
        if self.still is not None:
            self.shift, self.still = self.still - time.time(), None
        self._publish()

    def line(self):
        return "={:.3f}\n".format(self.still) if self.still is not None else "{:+.3f}\n".format(self.shift)

    def _publish(self):
        if self.path:
            with open(self.path + ".new", "w") as f:
                f.write(self.line())
            os.replace(self.path + ".new", self.path)


def left_at(path):
    """What a clock says now that was written to a file earlier. None when there is no such file."""
    try:
        with open(path) as f:
            line = f.read().strip()
        return float(line[1:]) if line.startswith("=") else time.time() + float(line)
    except (OSError, ValueError):
        return None


def moment(text):
    """Seconds from a number, "2026-12-24" or "2026-12-24T20:00:00Z"."""
    if isinstance(text, (int, float)):
        return float(text)
    try:
        return float(text)
    except ValueError:
        pass
    when = datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))
    if when.tzinfo is None:
        when = when.replace(tzinfo=datetime.timezone.utc)
    return when.timestamp()


def iso(at, fmt="%Y-%m-%dT%H:%M:%SZ"):
    return datetime.datetime.fromtimestamp(at, datetime.timezone.utc).strftime(fmt)


def rfc822(at, zone="+0000"):
    # Not strftime: %a and %b follow the machine's language.
    d = datetime.datetime.fromtimestamp(at, datetime.timezone.utc)
    return "{}, {:02d} {} {} {:%H:%M:%S} {}".format(
        "Mon Tue Wed Thu Fri Sat Sun".split()[d.weekday()], d.day,
        "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()[d.month - 1], d.year, d, zone)

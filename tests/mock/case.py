"""A mock server of its own for each test class, in this process, with small helpers to ask it things."""
import json
import os
import shutil
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
from mock import serve                 # noqa: E402
from mock.clock import moment          # noqa: E402
from mock.services import MockServer           # noqa: E402

BIRTH = "2026-12-24T18:00:00Z"          # a Thursday


class Answer:
    def __init__(self, status, headers, body):
        self.status, self.headers, self.body = status, headers, body

    @property
    def text(self):
        return self.body.decode()

    @property
    def json(self):
        return json.loads(self.body)


class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


OPENER = urllib.request.build_opener(Stay)


class MockCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.home = os.path.realpath(tempfile.mkdtemp(prefix="arrtery-test-"))
        cls.mock = MockServer(cls.home, moment(BIRTH), os.path.join(cls.home, "clock"), stopped=True)      # time passes only when a test says so
        cls.server = serve.start(cls.mock, 0)

    @classmethod
    def tearDownClass(cls):
        cls.mock.stop()
        cls.server.shutdown()
        cls.server.server_close()
        shutil.rmtree(cls.home, ignore_errors=True)

    def ask(self, path, data=None, method=None, **headers):
        """headers: X_Plex_Token="…" becomes X-Plex-Token. A dict as data is sent as JSON."""
        if isinstance(data, dict):
            data, headers = json.dumps(data).encode(), dict({"Content_Type": "application/json"}, **headers)
        r = urllib.request.Request(self.mock.base + path, data, {k.replace("_", "-"): v for k, v in headers.items()}, method=method)
        try:
            with OPENER.open(r, timeout=20) as a:
                return Answer(a.status, a.headers, a.read())
        except urllib.error.HTTPError as e:
            with e:
                return Answer(e.code, e.headers, e.read())

    def control(self, path, **ask):
        a = self.ask("/mock/" + path, ask or None)
        self.assertEqual(a.status, 200, a.text)
        return a.json

    def later(self, seconds):
        self.control("clock", advance=seconds)

    def query(self, path, **q):
        return path + "?" + urllib.parse.urlencode(q)

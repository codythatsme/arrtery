"""docs/https.md, word for word: each example in front of a real arrtery, with the proxy it is for. Signing in has to give a
cookie that needs https, and what happens has to arrive as it happens."""
import http.client
import json
import os
import re
import socket
import ssl
import time
import unittest

from case import ROOT, Machine, run, soon

from harness import E2E

NAME = "arrtery.example.com"
PAGE = (ROOT / "docs" / "https.md").read_text()


def example(kind):
    return re.search(r"```{}\n(.*?)```".format(kind), PAGE, re.S).group(1)


class Proxies(E2E, Machine):
    def ask(self, method, path, body=None, cookie=""):
        """As a browser that was sent to this name. Answers the connection too, for a line that stays open."""
        trusting = ssl.create_default_context()
        trusting.check_hostname, trusting.verify_mode = False, ssl.CERT_NONE
        c = http.client.HTTPSConnection(NAME, timeout=10)
        c.sock = trusting.wrap_socket(socket.create_connection(("127.0.0.1", 443), 10), server_hostname=NAME)
        self.addCleanup(c.close)
        c.request(method, path, json.dumps(body) if body is not None else None, {"X-Arrtery": "1", "Content-Type": "application/json", "Cookie": cookie, "Origin": "https://" + NAME})
        return c.getresponse()

    def behind(self, image, config, there, *more, quiet=65):
        config = config.replace("127.0.0.1:4747", "127.0.0.1:{}".format(self.server.port))
        file = os.path.join(self.folder, "config")
        with open(file, "w") as f:
            f.write(config)
        run("docker", "rm", "-f", "arrtery-test-proxy", ends=None)
        self.addCleanup(run, "docker", "rm", "-f", "arrtery-test-proxy", ends=None)
        run("docker", "run", "-d", "--name", "arrtery-test-proxy", "--network", "host", "--user", "0:0", "-v", "{}:{}:ro".format(file, there), *more, image)
        try:
            soon(lambda: self.ask("GET", "/api/state").status == 200, what="an answer through " + image)
        except AssertionError:
            raise AssertionError(run("docker", "logs", "arrtery-test-proxy"))
        made = self.ask("POST", "/api/setup/owner", {"name": "rowan", "password": "correct horse battery"})
        self.assertEqual(made.status, 200, made.read())
        cookie = made.headers["Set-Cookie"].split(";")[0]
        self.assertTrue(cookie.startswith("__Host-arrtery-"), cookie)
        self.assertIn("Secure", made.headers["Set-Cookie"])
        line = self.ask("GET", "/api/events", cookie=cookie)
        self.assertEqual(line.status, 200)
        time.sleep(1)
        began = time.monotonic()
        self.assertEqual(self.ask("POST", "/api/keys", {"name": "Doorbell"}, cookie).status, 200)
        while b"keys" not in line.fp.readline():
            pass
        self.assertLess(time.monotonic() - began, 3, "it was gathered up on the way")
        # A line that is silent but for a sign of life every twenty seconds has to stay, also after the minute that some give it.
        end = time.monotonic() + quiet
        while time.monotonic() < end:
            line.fp.raw._sock.settimeout(30)
            self.assertNotEqual(line.fp.readline(), b"", "the proxy ended a quiet line")

    def certificate(self):
        pem, key = (os.path.join(self.folder, n) for n in ("cert.pem", "cert.key"))
        run("openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=" + NAME, "-keyout", key, "-out", pem)
        both = os.path.join(self.folder, "both.pem")
        with open(both, "w") as f:
            f.write(open(pem).read() + open(key).read())
        return pem, key, both

    def test_caddy(self):
        # Nobody vouches for an invented name, so here it vouches for itself.
        self.behind("caddy:2", "{\n\tlocal_certs\n\tskip_install_trust\n}\n" + example("caddyfile"), "/etc/caddy/Caddyfile", quiet=25)

    def test_nginx(self):
        pem, key, _ = self.certificate()
        self.behind("nginx:stable", example("nginx"), "/etc/nginx/conf.d/default.conf", "-v", pem + ":/etc/ssl/arrtery.example.com.pem:ro", "-v", key + ":/etc/ssl/arrtery.example.com.key:ro")

    def test_haproxy(self):
        self.behind("haproxy:lts", example("haproxy"), "/usr/local/etc/haproxy/haproxy.cfg", "-v", self.certificate()[2] + ":/etc/ssl/private/arrtery.example.com.pem:ro")


del Machine, E2E


if __name__ == "__main__":
    unittest.main()

"""The archive on other systems than the one that made it. Only the release makes one that is meant to run everywhere: it
is built on Debian 12. What ./dev verify builds on a newer system asks for that system's libc, and runs nowhere older."""
import os
import unittest

from case import FOLDER, Machine, run

# How each gets its libcurl. The oldest and the newest of each family that people run servers with.
SYSTEMS = {
    "debian:12-slim": "apt-get update -q && apt-get install -qy --no-install-recommends libcurl4 ca-certificates",
    "debian:13-slim": "apt-get update -q && apt-get install -qy --no-install-recommends libcurl4t64 ca-certificates",
    "ubuntu:22.04": "apt-get update -q && apt-get install -qy --no-install-recommends libcurl4 ca-certificates",
    "ubuntu:24.04": "apt-get update -q && apt-get install -qy --no-install-recommends libcurl4t64 ca-certificates",
    "fedora:latest": "true",
    "rockylinux:9": "true",
}
# Without an owner it asks nobody anything.
TRY = """set -e
{install} >/dev/null 2>&1
/app/arrtery version
/app/arrtery --home /tmp/home 2>/tmp/log &
for i in $(seq 60); do /app/arrtery check --alive && break; sleep 0.5; done
/app/arrtery check --home /tmp/home
kill -TERM $! && wait $!
grep -q 'arrtery has stopped' /tmp/log
"""


@unittest.skipUnless(os.environ.get("ARRTERY_EVERYWHERE") == "1", "only the release is built to run on other systems")
class Distributions(Machine):
    def test_it_starts_and_stops_on_each(self):
        for image, install in SYSTEMS.items():
            with self.subTest(image):
                said = run("docker", "run", "--rm", "-v", "{}:/app:ro".format(FOLDER), image, "sh", "-c", TRY.format(install=install))
                self.assertIn("Its database is whole", said)
                self.assertRegex(said, r"arrtery \d+\.\d+\.\d+")

    def test_on_alpine_the_installer_says_why_not(self):
        script = FOLDER.parent.parent / "install.sh"
        self.assertIn("musl", run("docker", "run", "--rm", "-v", "{}:/install.sh:ro".format(script), "alpine:latest", "sh", "/install.sh", ends=1))


del Machine


if __name__ == "__main__":
    unittest.main()

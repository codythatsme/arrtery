"""The program that people run, on processors that are older than the compiler takes for granted, in an emulator."""
import os
import shutil
import subprocess
import tempfile
import unittest

from case import FOLDER, Machine, run

import harness
from harness import E2E

# The oldest there are: an Intel from 2006, and what is in a Raspberry Pi 3 and 4.
OLD = {"x86_64": ("qemu-x86_64", ["core2duo"]), "aarch64": ("qemu-aarch64", ["cortex-a53", "cortex-a72"])}.get(os.uname().machine, ("", []))
# Something each of them lacks. If the emulator let this through, the rest of this would prove nothing.
NEWER = {"x86_64": ("-mavx2", "#include <immintrin.h>\nint main(int n, char **v) { __m256i a = _mm256_set1_epi32(n); a = _mm256_add_epi32(a, a); return _mm256_extract_epi32(a, 3) - 2; }"),
         "aarch64": ("-march=armv8.2-a+lse", "int main(int n, char **v) { long x = n; __asm__(\"ldadd %1, %1, [%0]\" :: \"r\"(&x), \"r\"(1L) : \"memory\"); return 0; }")}


class Processors(E2E, Machine):
    starts = False

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if not shutil.which(OLD[0]):
            raise unittest.SkipTest("there is no {} here: apt-get install qemu-user".format(OLD[0]))

    def setUp(self):
        self.addCleanup(setattr, harness, "BIN", harness.BIN)
        harness.BIN = str(FOLDER / "arrtery")
        super().setUp()

    def test_the_emulator_is_as_strict_as_the_real_ones(self):
        flag, text = NEWER[os.uname().machine]
        with tempfile.TemporaryDirectory() as d:
            with open(d + "/x.c", "w") as f:
                f.write(text)
            run("clang", "-O1", flag, "-o", d + "/x", d + "/x.c")
            for cpu in OLD[1]:
                r = subprocess.run([OLD[0], "-cpu", cpu, d + "/x"], capture_output=True)
                self.assertLess(r.returncode, 0, "{} did something it cannot do".format(cpu))

    def test_it_starts_signs_in_and_looks_after_a_folder(self):
        for cpu in OLD[1]:
            with self.subTest(cpu):
                wrapped = os.path.join(self.folder, "on-" + cpu)
                with open(wrapped, "w") as f:
                    f.write('#!/bin/sh\nexec {} -cpu {} {} "$@"\n'.format(OLD[0], cpu, FOLDER / "arrtery"))
                os.chmod(wrapped, 0o755)
                harness.BIN = wrapped
                shutil.rmtree(self.server.home, ignore_errors=True)
                self.server.env["ARRTERY_ADDRESS"] = "127.0.0.1"
                self.server.stays_home()
                self.server.start(wait=120)
                self.api.cookies.clear()
                self.owner()            # a password's fingerprint is the most a processor is ever asked for
                self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
                self.world("shelve", folder=self.films, titles=["copperwing"])
                self.eventually(lambda: self.api("POST", "/api/backups", {})["backups"], wait=60)
                self.server.stop()


del Machine, E2E


if __name__ == "__main__":
    unittest.main()

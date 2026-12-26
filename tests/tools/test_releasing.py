"""What a maintainer runs before a release: the database that is written down, and the signature."""
import base64
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import schemas      # noqa: E402
import signature    # noqa: E402


class Repository(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-releasing-"))
        self.addCleanup(shutil.rmtree, self.root)
        self.git("init", "-q")

    def git(self, *words):
        subprocess.run(["git", "-c", "user.name=x", "-c", "user.email=x@example.com", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"] + list(words), cwd=self.root, check=True, capture_output=True)

    def write(self, path, text):
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text)

    def release(self, tag):
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", tag)
        self.git("tag", tag)


class Schemas(Repository):
    def setUp(self):
        super().setUp()
        self.steps(0)

    def steps(self, n):
        self.write("server/store/upgrade.blood", "priv const STEPS: [str; {}] = []\n".format(n))

    def wrong(self, **how):
        return list(schemas.wrong(self.root, **how))

    def test_a_release_needs_the_database_of_its_schema(self):
        self.assertEqual(self.wrong(), [])
        self.assertEqual(len(self.wrong(release=True)), 1)
        self.write("server/store/released/1.sql", "one")
        self.release("v0.1.0")
        self.assertEqual(self.wrong(release=True), [])
        # The next one changes something else.
        self.release("v0.1.1")
        self.assertEqual(self.wrong(release=True), [])
        self.assertEqual(schemas.released(self.root), {"1.sql": "v0.1.0"})
        self.steps(1)
        self.assertIn("2.sql is not there", self.wrong(release=True)[0])
        self.write("server/store/released/2.sql", "two")
        self.assertEqual(self.wrong(release=True), [])

    def test_what_was_released_is_never_changed(self):
        self.write("server/store/released/1.sql", "one")
        self.release("v0.1.0")
        self.write("server/store/released/1.sql", "another")
        self.assertIn("add a step", self.wrong()[0])
        (self.root / "server/store/released/1.sql").unlink()
        self.assertIn("is gone", self.wrong()[0])

    def test_this_repository(self):
        self.assertEqual(list(schemas.wrong(ROOT)), [])
        self.assertGreater(schemas.number(ROOT), 0)


class Signature(unittest.TestCase):
    """With the first example of RFC 8032, section 7.1: everybody knows that key."""
    PRIVATE = "302e020100300506032b657004220420" "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60"      # check: invented
    PUBLIC = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"      # check: invented

    def setUp(self):
        self.top = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-signature-"))
        self.addCleanup(shutil.rmtree, self.top)
        self.key, self.sums = self.top / "key", self.top / "SHA256SUMS"
        self.key.write_text("-----BEGIN PRIVATE KEY-----\n{}\n-----END PRIVATE KEY-----\n".format(base64.b64encode(bytes.fromhex(self.PRIVATE)).decode()))      # check: invented
        self.sums.write_text("0  arrtery-linux-x86_64.tar.gz\n")

    def test_what_was_signed_is_good_until_somebody_changes_it(self):
        self.assertEqual(signature.public(self.key), self.PUBLIC)
        with mock.patch.object(signature, "release_key", lambda: self.PUBLIC):
            with self.assertRaises(SystemExit):
                signature.main(["check", str(self.sums)])
            signature.main(["sign", str(self.key), str(self.sums)])
            signature.main(["check", str(self.sums)])
            self.sums.write_text("1  arrtery-linux-x86_64.tar.gz\n")
            with self.assertRaises(SystemExit):
                signature.main(["check", str(self.sums)])

    def test_another_key_than_the_program_knows_is_noticed_while_signing(self):
        with mock.patch.object(signature, "release_key", lambda: "00" * 32), self.assertRaises(SystemExit):
            signature.main(["sign", str(self.key), str(self.sums)])

    def test_the_key_in_the_program_is_none_or_a_whole_one(self):
        self.assertIn(len(signature.release_key()), (0, 64))


if __name__ == "__main__":
    unittest.main()

"""Taking the comments out of JavaScript must never change what it does."""
import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "ui"))
from quiet import quiet     # noqa: E402

TRICKY = r"""
// A comment with a ` and a ' in it.
const link = 'http://example.org/a'; // behind code
/* one */ const two = "/* no comment */" /* between */ + `// nor this
    ${[1, 2].map((n) => { /* here one */ return `<${n / 1}>`; }).join('//')} and this stays indented`;
const slash = /[/"'`]\/\/+/g, half = 4 / 2 / 1; // two divisions and a pattern
const odd = (() => {
    return /* over
    two lines */ 5
})();
    const last = [link, two, slash.source, slash.test('`//'), half, odd]
console.log(JSON.stringify(last))
"""


class Quiet(unittest.TestCase):
    def run_js(self, js):
        return subprocess.run(["node", "--input-type=module"], input=js, capture_output=True, text=True, check=True).stdout

    def test_it_says_the_same_with_fewer_words(self):
        small = quiet(TRICKY)
        self.assertEqual(self.run_js(small), self.run_js(TRICKY))
        for gone in ("A comment with", "behind code", "between", "here one is", "two divisions", "over\n"):
            self.assertNotIn(gone, small)
        self.assertIn("\n    ${", small, "what is inside `…` is no indentation")

    def test_a_pattern_that_never_ends_is_an_error_and_not_a_guess(self):
        with self.assertRaises(ValueError):
            quiet("const a = /oops\nconst b = 1")


if __name__ == "__main__":
    unittest.main()

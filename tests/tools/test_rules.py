"""Each rule has to catch what it is for, and leave alone what it is not for."""
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import rules    # noqa: E402

TABLE = """# x
## Packages (`server/`)

| Package | Knows | May use |
|---|---|---|
| `arrtery` | The interface. | nothing |
| `parse` | Names. | nothing |
| `core` | Things. | `arrtery`, `parse` |
| `native` | SQLite. | `arrtery`, C |
| `store` | SQL. | `core`, `native` |
| `trial` | Laws. | `arrtery` |
| `trial/*` | Fakes. | `arrtery` |
| `extensions/*` | One. | `arrtery` |
| `app` | Wiring. | all |

## Next
"""


class Rules(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-rules-"))
        self.addCleanup(shutil.rmtree, self.root)
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True)
        self.write("docs/architecture.md", TABLE)

    def write(self, path, text):
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text)

    def package(self, folder, fields=""):
        self.write("server/{}/package.blood".format(folder), 'Package {{\n    name: "{}"\n{}\n}}\n'.format(folder.split("/")[-1], fields))

    def wrong(self, rule):
        return list(rules.RULES[rule](self.root))

    def test_no_text_is_cut_at_a_fixed_byte(self):
        self.write("server/extensions/newznab/a.blood", """
            let a = zone[1..3]
            let b = "${day[..10]}"
            let c = whole[2..]
            let d = s.day()[0..4].clone()
        """)
        self.assertEqual([w.split(": ")[1].split(" may")[0] for w in self.wrong("cuts")], ["zone[1..3]", "day[..10]", "whole[2..]", "s.day()[0..4]"])
        self.write("server/extensions/newznab/a.blood", """
            // zone[1..3] in a comment
            let a = body.view_of()[0..4]
            let b = if t.starts_with("tt") { t[2..].clone() } else { t }
            let c = t[at + 1..]
            for i in 0..9 { all[i] = [1, 2] }
        """)
        self.write("server/extensions/newznab/a_tests.blood", "let a = zone[1..3]")
        self.write("server/parse/a.blood", "let a = words[1..3]")
        self.assertEqual(self.wrong("cuts"), [])

    def test_two_addresses_never_share_a_number(self):
        self.write("server/app/a.blood", """
            const ORDERS: u32 = 5
            const LONGEST: u32 = 5
            b.add_with_plan(.Get, "/api/orders", ORDERS, SHORT)?
        """)
        self.write("server/app/b.blood", """
            const NEWS: u32 = 6
            b.add_with_plan(.Get, "/api/news", NEWS, SHORT)?
        """)
        self.assertEqual(self.wrong("routes"), [])
        self.write("server/app/b.blood", """
            const NEWS: u32 = 5
            b.add_with_plan(.Get, "/api/news", NEWS, SHORT)?
        """)
        self.assertEqual(self.wrong("routes"), ["server/app: NEWS and ORDERS have the same number, 5. Take one that is free"])

    def test_packages_keep_to_the_table(self):
        self.package("arrtery", "caps: []")
        self.package("core", 'deps: [Dep { name: "arrtery" }, Dep { name: "parse" }]\n    test_deps: [Dep { name: "trial" }, Dep { name: "swarm" }, Dep { name: "verify", source: .Blood }]')
        self.package("store", 'ffi: Ffi {}\n    deps: [Dep { name: "native" }]')
        self.package("app", 'deps: [Dep { name: "core" } Dep { name: "sabnzbd" } Dep { name: "http", source: .Blood, caps: [.Net] }]')
        self.package("extensions/sabnzbd", 'deps: [ // Dep { name: "core" }\n Dep { name: "arrtery" } Dep { name: "json", source: .Blood }]\n    ffi: Ffi {}\n    test_deps: [Dep { name: "native", allow_ffi: true }, Dep { name: "swarm" }]')
        self.package("trial/swarm", 'deps: [Dep { name: "arrtery" }]\n    test_deps: [Dep { name: "trial" }]')
        self.package("native/kill", 'ffi: Ffi {}\n    deps: [Dep { name: "native" }, Dep { name: "sql", source: .Blood }]')
        self.package("native", 'ffi: Ffi { common: Link { c_sources: ["a.c"] } }\n deps: [Dep { name: "arrtery" }]')
        self.assertEqual(self.wrong("packages"), [])

    def test_packages_that_reach_too_far(self):
        self.package("core", 'deps: [Dep { name: "native" }]')
        self.package("extensions/plex", 'deps: [Dep { name: "arrtery" }, Dep { name: "sabnzbd", source: .Path { path: "../sabnzbd" } }]\n ffi: Ffi { symbols: ["x_*"] }')
        self.package("store", 'deps: [Dep { name: "x", source: .Git { url: "https://example.com/x", tag: "v1" } }]')
        self.package("extensions/jellyfin", 'deps: [Dep { name: "native" }]')
        self.package("parse", 'test_deps: [Dep { name: "native" }]\n deps: [Dep { name: "regex", source: .Blood }]')
        self.package("secret", "")
        self.package("trial/swarm", 'deps: [Dep { name: "core" }]')
        self.package("native/kill", 'deps: [Dep { name: "store" }]')
        said = "\n".join(self.wrong("packages"))
        for part in ("core may not use native. It may use anything of Blood's, arrtery, parse", "parse may not use regex. It may use nothing", "parse may not use native", "extensions/plex may not use sabnzbd", "extensions/jellyfin may not use native", "extensions/plex may not call C", "x comes from somewhere else", "does not say what secret may use", "trial/swarm may not use core", "native/kill may not use store"):
            self.assertIn(part, said)

    def test_protocols_and_products_stay_out_of_the_core(self):
        self.write("server/core/a.blood", '// a plex comment is fine\nlet complex = "duplex"\nlet a = "application/x-nzb"\nfn plex_token() {}\nlet myPlex = 1\nlet b = "x-bittorrent"\n')
        self.write("server/extensions/plex/a.blood", "let plex = 1\n")
        self.assertEqual([w.split(":")[1] for w in self.wrong("words")], ["3", "4", "5", "6"])

    def test_private_things_are_found(self):
        bad = {
            "somebody@" + "gmail.com": "an e-mail address:",
            "http://192.168." + "1.20:8989/": "an IP address",
            "peer 2a01:4f8:c17:" + "b0f::2": "an IP address",
            "key = " + "0123456789abcdef" * 2: "something like a key:",
            "token ghp" + "_" + "a1B2" * 9: "a secret:",
            '"/Users/' + 'realname/Movies"': "somebody's home folder:",
            "https://box.tail1234" + ".ts.net/": "somebody's address:",
        }
        for line, what in bad.items():
            with self.subTest(line):
                self.write("notes.txt", "fine\n" + line + "\n")
                found = self.wrong("private")
                self.assertEqual(len(found), 1, found)
                self.assertIn("notes.txt:2: " + what, found[0])
                self.write("notes.txt", line + "   // check: invented\n")
                self.assertEqual(self.wrong("private"), [])

    def test_harmless_things_are_not(self):
        self.write("fine.txt", "\n".join([
            "nobody@example.com part.01@world.example git@github.com actions/checkout@v4", "127.0.0.1 0.0.0.0 192.0.2.7 198.51.100.20 203.0.113.9 ::1 2001:db8::7", "10.0.0.0/8 and 192.168.0.0/16 and 172.16.0.0/12",
            "Version 1.40.2.8395 and 159.0.8154.112 and 1.2.3.4.5", 'rev = "' + "0123456789abcdef" * 2 + '01234567"', "      - uses: actions/checkout@" + "0123456789abcdef" * 2 + "01234567 # v7.0.1", "at 12:34:56 std::text::from", "/Users/you/x /home/runner/x /jellyfin/Users/Me/x $HOME/.x", "00000000000000000000000000000000", "a" * 40, 'const TABLE = "' + "00c00041" * 40 + '"']))
        self.write("Cargo.lock", 'checksum = "x"\n"' + "0123456789abcdef" * 4 + '"\n')
        self.write(".gitignore", "secret.txt\n")
        self.write("secret.txt", "somebody@" + "gmail.com")
        self.assertEqual(self.wrong("private"), [])

    def test_contract_files(self):
        with self.assertRaises(rules.Skip):
            self.wrong("contract")
        self.write("contract/a.json", '{"a": 1}')
        self.write("contract/deep/b.json", '{"a": 1, "a": 2}')
        self.write("contract/c.json", '{"a": 1,}')
        found = self.wrong("contract")
        self.assertEqual(len(found), 2)
        self.assertIn("says a twice", "".join(found))

    def test_links(self):
        self.write("a.md", "# Hello, *World*!\n[ok](docs/b.md) [ok](docs/b.md#the-second-part) [ok](#hello-world) [out](https://example.com/none)\n`[not](a-link.md)`\n```\n[nor](this.md)\n```\n[bad](nowhere.md)\n[bad](docs/b.md#third)\n<img src=\"none.svg\">\n")
        self.write("docs/b.md", "## The second part\n[up](../a.md)\n")
        self.assertEqual(self.wrong("links"), ["a.md:7: nowhere.md is not there", "a.md:8: docs/b.md has no heading #third", "a.md:9: none.svg is not there"])

    def test_pins(self):
        self.write("tools/pins.py", 'BLOOD = "1.2.3"\n')
        self.write("workspace.blood", 'Workspace { toolchain: "1.2.3" }')
        self.assertEqual(self.wrong("pins"), [])
        self.write("workspace.blood", 'Workspace { toolchain: "1.2.4" }')
        self.write("ui/Cargo.toml", 'rune = { git = "https://github.com/anomalyco/rune", rev = "abc" }\n')
        self.assertEqual(len(self.wrong("pins")), 2)

    def test_the_program_fails_when_a_rule_does(self):
        self.write("contract/c.json", "{")
        p = subprocess.run([sys.executable, str(ROOT / "tools" / "rules.py"), "contract"], env=dict(os.environ, ARRTERY_ROOT=str(self.root)), capture_output=True, text=True)
        self.assertEqual((p.returncode, p.stdout[:16]), (1, "contract/c.json:"))


if __name__ == "__main__":
    unittest.main()

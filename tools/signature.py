#!/usr/bin/env python3
"""The signature of a release: who made its checksums. docs/releasing.md says when.

    tools/signature.py public KEY              what to put into RELEASE_KEY, in server/app/updates.blood
    tools/signature.py sign KEY SHA256SUMS     writes SHA256SUMS.sig, and checks it
    tools/signature.py check SHA256SUMS        whether the SHA256SUMS.sig beside it fits RELEASE_KEY

KEY is a file with an Ed25519 key that openssl made. openssl asks for its password by itself, and nothing of the key is shown.
Without a RELEASE_KEY nobody signs, and `check` has nothing to say.
"""
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
# What stands in front of the 32 bytes in the usual form of a public key: RFC 8410.
HEAD = bytes.fromhex("302a300506032b6570032100")


def release_key(root=ROOT):
    return re.search(r'(?m)^const RELEASE_KEY: str = "([0-9a-f]*)"$', (root / "server/app/updates.blood").read_text()).group(1)


def openssl(*words):
    try:
        return subprocess.run(["openssl"] + [str(w) for w in words], check=True, stdout=subprocess.PIPE).stdout
    except FileNotFoundError:
        sys.exit("it needs openssl, version 3")
    except subprocess.CalledProcessError:
        sys.exit("openssl did not do it. It has to be version 3: the one that comes with macOS is something else")


def public(key):
    whole = openssl("pkey", "-in", key, "-pubout", "-outform", "DER")
    if len(whole) != 44 or not whole.startswith(HEAD):
        sys.exit("{} is no Ed25519 key".format(key))
    return whole[len(HEAD):].hex()


def is_good(sums, key):
    signature = sums.with_name(sums.name + ".sig")
    if not signature.exists() or signature.stat().st_size != 64:
        return False
    with tempfile.NamedTemporaryFile() as f:
        f.write(HEAD + bytes.fromhex(key))
        f.flush()
        return subprocess.run(["openssl", "pkeyutl", "-verify", "-pubin", "-keyform", "DER", "-inkey", f.name, "-rawin", "-in", str(sums), "-sigfile", str(signature)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def main(words):
    if len(words) == 2 and words[0] == "public":
        print(public(words[1]))
    elif len(words) == 3 and words[0] == "sign":
        sums = pathlib.Path(words[2])
        openssl("pkeyutl", "-sign", "-inkey", words[1], "-rawin", "-in", sums, "-out", str(sums) + ".sig")
        return main(["check", words[2]])
    elif len(words) == 2 and words[0] == "check":
        key, sums = release_key(), pathlib.Path(words[1])
        if not key:
            print("RELEASE_KEY is empty: releases are not signed")
        elif not is_good(sums, key):
            sys.exit("{0}.sig is not there, or not made with the key that RELEASE_KEY names. Every update to this release would be refused".format(sums))
        else:
            print("{}.sig is good".format(sums))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])

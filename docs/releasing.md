# Releasing

For maintainers. A release is made by a tag and published by a person.

1. `main` is green on Linux, and `./dev verify` is on a Mac. Start `ci` by hand for the Mac, or run it on your own.
2. Set the version, in one place: `VERSION` in [`server/arrtery/web.blood`](../server/arrtery/web.blood). Everything else reads it there. `contract/state.json` and the like name it too, and the tests say where.
3. In [CHANGELOG.md](../CHANGELOG.md) give "Not released yet" its number and day.
4. When the database got new steps since the last release: they are never changed any more from here on. `tests/e2e/test_updating.py` takes an old one through all of them.
5. Commit, and tag it: `git tag v0.2.0 && git push origin main v0.2.0`.

[`release.yml`](../.github/workflows/release.yml) then builds the archives for macOS on Apple silicon, Linux on x86-64 and Linux on ARM, installs each on a machine of its kind, runs the image, the service, an emulated old processor and other distributions, and writes a **draft** of the release with checksums and notes. To see all of that without a tag, start it by hand.

6. Read the draft. Put what matters to people at its top, from the changelog.
7. Publish it. From that moment `install.sh` finds it, and [`publish.yml`](../.github/workflows/publish.yml) makes the image from the same archives and puts it where Docker finds it.

## What the archives are

| | Built on | Runs on |
|---|---|---|
| `arrtery-linux-x86_64` | Debian 12 | any 64-bit Intel or AMD, glibc 2.34 or newer |
| `arrtery-linux-arm64` | Debian 12 | any 64-bit ARM, a Raspberry Pi 3 included, glibc 2.34 or newer |
| `arrtery-macos-arm64` | macOS 15 | Apple silicon, macOS 15 or newer |

**Processors.** Told nothing, Blood builds for x86-64-v3, which means AVX2 (Intel since 2013, not every Celeron since), and on ARM for v8.2, which is newer than a Raspberry Pi 4. `BLOOD_CPU=generic` makes it emit plain x86-64 and ARMv8.0; `./dev build` sets it on Linux. What is left of newer instructions are five functions for hashing and encryption that look first whether the processor has them. `tests/machine/test_processors.py` runs the result on an emulated Core 2 and Cortex-A53.

**libcurl** is the system's own, so that its holes are mended by whoever mends the rest of the system. SQLite is compiled in.

**Checksums** beside the archives tell a broken download from a whole one. They come from the same place, so they do not tell a false one from a true one.

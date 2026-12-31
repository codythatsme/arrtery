# Releasing

For maintainers. A release is made by a tag and published by a person.

1. Set the version, in one place: `VERSION` in [`server/arrtery/web.blood`](../server/arrtery/web.blood). Everything else reads it there. `contract/state.json` and the like name it too, and the tests say where.
2. In [CHANGELOG.md](../CHANGELOG.md) give "Not released yet" its number and day.
3. When the [database schema](#the-database) changed since the last release, or this is the first one: `./dev freeze`, which writes `server/store/released/<number>.sql`.
4. Merge the release changes into `main`. Check that [CD](../.github/workflows/cd.yml) passed on Linux and macOS for that commit, including the end-to-end tests.
5. Tag the tested commit with `git tag v0.2.0 <commit>` and push the tag with `git push origin v0.2.0`.

[`release.yml`](../.github/workflows/release.yml) then builds the archives for macOS on Apple silicon, Linux on x86-64 and Linux on ARM, installs each on a machine of its kind, runs the image, the service, an emulated old processor and other distributions, and writes a **draft** of the release with checksums and notes. To see all of that without a tag, start it by hand.

6. Read the draft. Put what matters to people at its top, from the changelog.
7. When releases are [signed](#signing), sign it.
8. Publish it. From that moment `install.sh` and Settings find it, and [`publish.yml`](../.github/workflows/publish.yml) makes the image from the same archives and puts it where Docker finds it.

A published release stays as it is: somebody may be downloading it. What is wrong with it is mended in the next one.

## The first one

- The repository has to be public, or the install command and Settings cannot reach its releases.
- After `publish.yml` ran for the first time, make the package public too: on GitHub, in the settings of the package `arrtery`. New packages are private, and `docker compose pull` cannot reach those.
- Decide about [signing](#signing) before it. A version only looks for signatures when it was built with the key.
- Remove the first-release notices from the [README](../README.md), [install guide](install.md) and [website](../www/builder/content.blood).

## The database

Its schema has a number: 1, and one more for each step in `STEPS` in [`upgrade.blood`](../server/store/upgrade.blood). When a newer version starts, it does the steps that the database lacks.

**After a release, whoever changes the schema** changes it in [`schema.blood`](../server/store/schema.blood) and adds a step to `STEPS` that makes the same of a database from before. One step per release is enough: until the release that has it, it can be changed. A step that a release has never changes any more.

`./dev freeze` fills a database with a small household and writes it down as SQL. The tests upgrade each of those files to the schema of today, compare the result with a new database, and look whether anything was lost. `./dev check` refuses a file that is not as it was at the tag it came with, and `release.yml` refuses a tag without the file of its version.

Updating itself is tested with an invented next release, which [`tools/next_release.ts`](../tools/next_release.ts) builds: `./dev e2e -k updates_installed`.

## What the archives are

| | Built on | Runs on |
|---|---|---|
| `arrtery-linux-x86_64` | Debian 12 | any 64-bit Intel or AMD, glibc 2.34 or newer |
| `arrtery-linux-arm64` | Debian 12 | any 64-bit ARM, a Raspberry Pi 3 included, glibc 2.34 or newer |
| `arrtery-macos-arm64` | macOS 15 | Apple silicon, macOS 15 or newer |

**Processors.** Told nothing, Blood builds for x86-64-v3, which means AVX2 (Intel since 2013, not every Celeron since), and on ARM for v8.2, which is newer than a Raspberry Pi 4. `BLOOD_CPU=generic` makes it emit plain x86-64 and ARMv8.0; `./dev build` sets it on Linux. What is left of newer instructions are five functions for hashing and encryption that look first whether the processor has them. `tests/machine/processors_tests.blood` runs the result on an emulated Core 2 and Cortex-A53.

**libcurl** is the system's own, so that its holes are mended by whoever mends the rest of the system. SQLite is compiled in.

**Checksums** beside the archives tell a broken download from a whole one. They come from the same place, so they do not tell a false one from a true one.

## Signing

With *Update* in Settings, whoever can publish a release can put a program on every machine that updates. A signature by a key that is not at GitHub takes that from somebody who only has the account. It is prepared and not switched on: `RELEASE_KEY` in [`updates.blood`](../server/app/updates.blood) is empty.

To switch it on, once, on your own machine and with openssl 3 (the one that macOS brings is another):

```sh
openssl genpkey -algorithm ed25519 -aes-256-cbc -out arrtery-release.key     # asks for a new password
node tools/signature.ts public arrtery-release.key                                # goes into RELEASE_KEY
```

Keep the file and its password in two places, and neither here nor in the secrets of GitHub. Then for each draft, before it is published:

```sh
gh release download v0.2.0 --pattern SHA256SUMS
node tools/signature.ts sign arrtery-release.key SHA256SUMS
gh release upload v0.2.0 SHA256SUMS.sig
```

Before you sign, look whether the checksums are those that `release.yml` printed in the step "Write the draft". `publish.yml` checks the signature too, and makes no image without it.

From then on every installed version refuses an update that is not signed with this key. **When the key is lost, nobody can update from Settings any more**, only with the install command, which looks at checksums and not at the signature.

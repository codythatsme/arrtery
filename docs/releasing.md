# Releasing

A push to `main` runs [CD](../.github/workflows/cd.yml). The queue covers version selection through Docker publication. No tag push, release button, personal token or version commit is needed.

1. [The planner](../tools/release.ts) starts at `VERSION` in [web.blood](../server/arrtery/web.blood). Each new commit gets the next patch after the highest stable release tag, or the source version if higher. To start a new minor or major series, raise the source version and its contract examples in the PR.
2. CI stamps the release binaries in disposable build checkouts. CD tests the landed commit, including browser and update tests, and installs each archive on its target platform. Linux also tests the image, service, emulated processors, proxies and other distributions.
3. Once every check passes, CD verifies each archive's version, commit, platform and checksum. It tags that commit, stages a draft and downloads the assets again before publishing it as latest. A matching `## X.Y.Z` section in [CHANGELOG.md](../CHANGELOG.md) supplies curated notes. Otherwise GitHub generates notes from merged pull requests.
4. A fresh Linux runner compares the live installer with the repository copy, installs from the public latest release, starts the login service and checks the local setup page.
5. [The image jobs](../.github/workflows/publish.yml) verify the published archives and run each image natively. The combined manifest is available as `ghcr.io/codythatsme/arrtery:X.Y.Z`, `:X.Y` and `:latest`. The package must be public for anonymous pulls. Its visibility is set once in GitHub Packages.

## Recovery

Re-run failed jobs on the same commit for a transient error. If artifacts have expired, re-run all jobs. A tag reserved for this commit keeps its version. A draft can resume missing uploads. A published release is read back without editing it. Rerunning a superseded commit cannot move latest backwards. If a published build needs a fix, merge the fix to issue the next patch.

## The database

A new install creates schema 1 directly. [The snapshot](../server/store/released/1.sql) contains a fictional household and establishes the baseline for update tests.

For a schema change, update [schema.blood](../server/store/schema.blood), add the SQL step in [upgrade.blood](../server/store/upgrade.blood), run `./dev freeze` and commit the new numbered snapshot with the change. CI requires the current snapshot and compares released ones with their original tags. Tests open each snapshot, apply the steps and compare the result with a fresh database. [The update fixture](../tools/next_release.ts) exercises a future schema change and interrupted updates.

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

Keep the key and password offline. With a public key configured, CD stops at the draft until the checksums have a valid signature. Compare them with the values printed by the release job before signing. For example, for v0.2.0 use the following commands.

```sh
gh release download v0.2.0 --pattern SHA256SUMS
node tools/signature.ts sign arrtery-release.key SHA256SUMS
gh release upload v0.2.0 SHA256SUMS.sig
```

Re-run the failed release job after uploading the signature. Both the release and Docker jobs verify it. Installed versions built with this public key refuse unsigned updates. Losing the private key prevents updates from Settings. The shell installer verifies checksums only.

#!/bin/sh
# Builds the program for a release inside Debian 12, so that it runs on every Linux with a glibc of 2.34 or newer:
#
#   docker run --rm -v "$PWD:/src" node:26.13.1-bookworm-slim sh /src/tools/on_debian_12.sh
#
# A program asks for the libc it was built with, so it is built on an old one. Nothing else is different: it is what
# `./dev program` makes anywhere. It lands in out/arrtery-release.
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get -o Acquire::Retries=3 update -q
apt-get -o Acquire::Retries=3 install -qy --no-install-recommends ca-certificates curl clang-22 git libc6-dev libcurl4-openssl-dev
# Debian 12 calls it only by its number.
ln -sf "$(command -v clang-22)" /usr/local/bin/clang
cd /src
# The folder belongs to whoever is outside.
git config --global --add safe.directory /src
node tools/fetch.ts blood packages
./dev program
dynamic=$(readelf -d out/arrtery-release)
if echo "$dynamic" | grep -q '(RELR)'; then
  echo "The release requires a loader newer than glibc 2.34" >&2
  exit 1
fi
chmod 755 out/arrtery-release
# What was made in here belongs to root, and whoever is outside has to be able to go on with it.
chown -R "$(stat -c %u:%g /src/dev)" out .dev .blood 2>/dev/null || true

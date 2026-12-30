#!/bin/sh
# Installs arrtery, or a newer one in the place of the one that is there.
#
#   curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
#
# It fetches the archive for this machine, compares its checksum, and puts it into a folder of its own:
#
#   ~/.local/share/arrtery/arrtery-0.1.0-linux-x86_64    and ~/.local/bin/arrtery leads there
#   /opt/arrtery/arrtery-0.1.0-linux-x86_64              and /usr/local/bin/arrtery, when root runs it
#
# The version that was there before stays until the next one, because it may be running. Nothing is started, nothing else is
# changed, and what arrtery knows (~/.arrtery) is not touched. With `--help` it says what else it can do.
#
# The checksum comes from the same place as the archive. It shows a download that broke off on the way, and not who made it.
#
# Settings, About updates an arrtery that is here already. server/app/installation.blood has to know these places.
set -eu

repo=codythatsme/arrtery
usage() {
  cat <<'TEXT'
install.sh [--version 0.2.0] [--from FOLDER-OR-URL] [--remove]

--version  this one, and not the newest
--from     take the archive and its .sha256 from there, such as the out/ of ./dev build
--remove   take away the program, every version of it. What arrtery knows stays, and so does your library.
           When it starts by itself, `arrtery service remove` comes first
TEXT
}

say() { printf '%s\n' "$*"; }
fail() { say "arrtery was not installed: $*" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }

# What the archives are called: see tools/pack.ts.
target() {
  case $(uname -s) in
    Darwin)
      # A terminal that runs in Rosetta says x86_64 on a Mac that is not.
      [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ] || fail "it is made for Macs with Apple silicon, and this one has an Intel processor."
      [ "$(sw_vers -productVersion 2>/dev/null | cut -d. -f1)" -ge 15 ] || fail "it needs macOS 15 or newer."
      echo macos-arm64 ;;
    Linux)
      # A Raspberry Pi can have a 64-bit kernel and everything else in 32.
      [ "$(getconf LONG_BIT 2>/dev/null || echo 64)" = 64 ] || fail "it needs a 64-bit system, and this one has 32."
      if ldd --version 2>&1 | grep -qi musl; then fail "this Linux is built on musl, as Alpine is, and arrtery needs glibc. The Docker image works here: https://github.com/$repo/blob/main/docs/install.md"; fi
      case $(uname -m) in
        x86_64 | amd64) echo linux-x86_64 ;;
        aarch64 | arm64) echo linux-arm64 ;;
        *) fail "there is none for a processor of the kind $(uname -m)." ;;
      esac ;;
    *) fail "there is none for $(uname -s). It runs on Linux and macOS." ;;
  esac
}

# get WHAT INTO: from a folder or from an address.
get() {
  case $from in
    http://* | https://*)
      if has curl; then curl -fsSL --retry 2 -o "$2" "$from/$1"
      elif has wget; then wget -q -O "$2" "$from/$1"
      else fail "it needs curl or wget."
      fi ;;
    *) cp "$from/$1" "$2" ;;
  esac
}
sum_of() {
  if has sha256sum; then sha256sum "$1"; elif has shasum; then shasum -a 256 "$1"; else fail "it needs sha256sum or shasum, to see whether the archive is whole."; fi | cut -d' ' -f1
}

# What starts arrtery by itself, if that leads to this one.
service() {
  for unit in /etc/systemd/system/arrtery.service "${HOME:-/nowhere}/Library/LaunchAgents/arrtery.plist"; do
    if [ -e "$unit" ] && { grep -qF "$link" "$unit" || grep -qF "$base" "$unit"; }; then echo "$unit"; return; fi
  done
}
sudo_for() { case $1 in /etc/*) echo "sudo " ;; esac; }

remove() {
  unit=$(service)
  if [ -n "$unit" ]; then
    say "Nothing was taken away, because $unit would go on trying to start it. First:" >&2
    say "  $(sudo_for "$unit")$link service remove" >&2
    exit 1
  fi
  if [ -L "$link" ]; then rm -f "$link"; fi
  if [ ! -d "$base" ]; then say "There is no arrtery in $base."; return; fi
  rm -rf "$base"
  say "The program is gone. If it is still running somewhere, stop it there. What it knew is still in ~/.arrtery, or wherever you told it to be. Your library is as it was."
}

main() {
  from='' version='' doing=''
  while [ $# -gt 0 ]; do
    case $1 in
      --version) version=${2:-}; [ -n "$version" ] || fail "--version wants a number."; shift 2 ;;
      --from) from=${2:-}; [ -n "$from" ] || fail "--from wants a folder or an address."; shift 2 ;;
      --remove) doing=remove; shift ;;
      -h | --help) usage; exit 0 ;;
      *) usage >&2; exit 2 ;;
    esac
  done
  if [ "$(id -u)" = 0 ]; then
    base=/opt/arrtery link=/usr/local/bin/arrtery
  else
    [ -n "${HOME:-}" ] || fail "it does not know your home folder."
    base=${XDG_DATA_HOME:-$HOME/.local/share}/arrtery link=$HOME/.local/bin/arrtery
  fi
  if [ -n "$doing" ]; then "$doing"; exit 0; fi

  kind=$(target) || exit 1
  if [ -z "$from" ]; then
    if [ -n "$version" ]; then from=https://github.com/$repo/releases/download/v${version#v}; else from=https://github.com/$repo/releases/latest/download; fi
  fi
  archive=arrtery-$kind.tar.gz

  mkdir -p "$base" "$(dirname "$link")"
  # On the same disk as where it goes, so that the last step is one rename.
  work=$(mktemp -d "$base/.new.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  trap 'exit 1' INT TERM HUP
  say "Fetching $archive from $from"
  get "$archive.sha256" "$work/sum" || fail "$from has no $archive.sha256."
  get "$archive" "$work/archive" || fail "$archive could not be fetched."
  want=$(cut -d' ' -f1 <"$work/sum")
  got=$(sum_of "$work/archive")
  [ -n "$want" ] && [ "$want" = "$got" ] || fail "the archive is not the one it should be. Its checksum is $got, and $want was expected. Try again; nothing was changed."

  mkdir "$work/files"
  tar -xzf "$work/archive" -C "$work/files"
  name=$(ls "$work/files")
  case $name in arrtery-*-"$kind") ;; *) fail "there is something else in the archive: $name" ;; esac
  if ! "$work/files/$name/arrtery" version >"$work/said" 2>&1; then
    if grep -q 'libcurl' "$work/said"; then
      fail "it needs libcurl, which nearly every system has. On Debian and Ubuntu: apt install libcurl4 (or libcurl4t64). On Fedora: dnf install libcurl. On Arch: pacman -S curl."
    fi
    fail "it does not run here: $(tail -n 1 "$work/said")"
  fi

  # Which one was there before. It goes on running until it is started again, and has its pages in its folder.
  before=''
  if [ -L "$link" ] && [ -e "$link" ]; then before=$(basename "$(dirname "$(readlink "$link")")"); fi
  if [ -e "$link" ] && [ ! -L "$link" ]; then fail "$link is there already, and is not something this script made."; fi
  # Again the same version: what is there may be in use, so it is moved aside and not emptied.
  if [ -d "$base/$name" ]; then mv "$base/$name" "$work/old"; fi
  mv "$work/files/$name" "$base/$name"
  # Beside the link, so that at any moment there is the one or the other.
  rm -f "$(dirname "$link")/.arrtery.new"
  ln -s "$base/$name/arrtery" "$(dirname "$link")/.arrtery.new"
  mv -f "$(dirname "$link")/.arrtery.new" "$link"
  if [ "$before" != "$name" ]; then
    for old in "$base"/arrtery-*; do
      case ${old##*/} in "$name" | "$before") ;; *) rm -rf "$old" ;; esac
    done
  fi

  say ""
  head -n 1 "$work/said"
  say "is in $base/$name, and $link leads there."
  if [ -n "$before" ] && [ "$before" != "$name" ]; then
    say ""
    unit=$(service)
    case $unit in
      '') say "If arrtery is running, stop it and start it again. Until then it goes on as the old one." ;;
      *.plist) say "arrtery goes on as the old one until it is started again:"; say "  launchctl kickstart -k gui/$(id -u)/arrtery" ;;
      *) say "arrtery goes on as the old one until it is started again:"; say "  sudo systemctl restart arrtery" ;;
    esac
    return
  fi
  say ""
  case :$PATH: in
    *:"$(dirname "$link")":*) run=arrtery ;;
    *) run=$link
       say "Make arrtery available in every directory. Add this to your shell profile."
       say "  export PATH=\"$(dirname "$link"):\$PATH\""
       ;;
  esac
  say "Explore commands     $run --help"
  say "Start the server     $run serve"
  say "Then open       http://localhost:4747"
  say "And for good:   $run service install"
}

# In one piece, so that half of a script that broke off on the way does nothing.
main "$@"

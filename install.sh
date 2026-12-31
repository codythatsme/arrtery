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
# The installer can set up PATH for future terminals. Only --start registers a login service.
#
# The checksum comes from the same place as the archive. It shows a download that broke off on the way, and not who made it.
#
# Settings, About updates an arrtery that is here already. server/app/installation.blood has to know these places.
set -eu

repo=codythatsme/arrtery
usage() {
  cat <<'TEXT'
install.sh [--version 0.2.0] [--from FOLDER-OR-URL] [--no-modify-path] [--start | --remove]

--version  this one, and not the newest
--from     take the archive and its .sha256 from there, such as the out/ of ./dev build
--no-modify-path  leave shell startup files alone
--start    run arrtery start after installation, even when the current shell cannot find arrtery yet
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
  for unit in "${XDG_CONFIG_HOME:-${HOME:-/nowhere}/.config}/systemd/user/arrtery.service" /etc/systemd/system/arrtery.service "${HOME:-/nowhere}/Library/LaunchAgents/arrtery.plist"; do
    if [ -e "$unit" ] && { grep -qF "$link" "$unit" || grep -qF "$base" "$unit"; }; then echo "$unit"; return; fi
  done
}
sudo_for() { case $1 in /etc/*) echo "sudo " ;; esac; }

# A shell started by a pipe can only change PATH for future terminals.
setup_path() {
  [ "$modify_path" = yes ] && [ "$link" = "${HOME:-}/.local/bin/arrtery" ] || return 0
  case :$PATH: in *:"$HOME/.local/bin":*) return 0 ;; esac
  line='case ":$PATH:" in *:"$HOME/.local/bin":*) ;; *) export PATH="$HOME/.local/bin:$PATH" ;; esac'
  [ -n "${SHELL:-}" ] || return 0
  case ${SHELL##*/} in
    zsh) profile=${ZDOTDIR:-$HOME}/.zshrc ;;
    bash) profile=$HOME/.bashrc
          if [ "$(uname -s)" = Darwin ]; then
            profile=$HOME/.bash_profile
            for file in "$HOME/.bash_profile" "$HOME/.bash_login" "$HOME/.profile"; do
              if [ -f "$file" ]; then profile=$file; break; fi
            done
          fi ;;
    fish) profile=${XDG_CONFIG_HOME:-$HOME/.config}/fish/config.fish
          line='fish_add_path --path "$HOME/.local/bin"' ;;
    *) return 0 ;;
  esac
  if ! grep -Fqx "$line" "$profile" 2>/dev/null; then
    mkdir -p "$(dirname "$profile")" && printf '\n%s\n' "$line" >>"$profile" || {
      say "Could not update $profile. Add ~/.local/bin to PATH to use arrtery by name."
      return 0
    }
    say "Added ~/.local/bin to PATH in $profile."
  fi
}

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
  from='' version='' doing='' modify_path=yes start=no
  while [ $# -gt 0 ]; do
    case $1 in
      --version) version=${2:-}; [ -n "$version" ] || fail "--version wants a number."; shift 2 ;;
      --from) from=${2:-}; [ -n "$from" ] || fail "--from wants a folder or an address."; shift 2 ;;
      --no-modify-path) modify_path=no; shift ;;
      --start) start=yes; shift ;;
      --remove) doing=remove; shift ;;
      -h | --help) usage; exit 0 ;;
      *) usage >&2; exit 2 ;;
    esac
  done
  if [ "$start" = yes ] && [ -n "$doing" ]; then fail "choose either --start or --remove."; fi
  if [ "$(id -u)" = 0 ]; then
    [ "$start" = no ] || fail "use --start as your regular user, without sudo."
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
  setup_path
  if [ "$start" = yes ]; then "$link" start; return; fi
  if [ -n "$before" ] && [ "$before" != "$name" ]; then
    say ""
    unit=$(service)
    case $unit in
      '') say "If arrtery is running, stop it and start it again. Until then it goes on as the old one." ;;
      *.plist) say "arrtery goes on as the old one until it is started again:"; say "  launchctl kickstart -k gui/$(id -u)/arrtery" ;;
      */systemd/user/*) say "Restart arrtery with systemctl --user restart arrtery" ;;
      *) say "arrtery goes on as the old one until it is started again:"; say "  sudo systemctl restart arrtery" ;;
    esac
    return
  fi
  say ""
  if [ "$(command -v arrtery || true)" = "$link" ]; then
    run=arrtery
  elif [ "$link" = "${HOME:-}/.local/bin/arrtery" ]; then
    run='~/.local/bin/arrtery'
  else
    run=$link
  fi
  say "To start now and at login, run this as your regular user:"
  say "  $run start"
  say "Then open http://localhost:4747"
}

# In one piece, so that half of a script that broke off on the way does nothing.
main "$@"

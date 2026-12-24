# Installing arrtery

arrtery is one program that you open in a browser. It runs on the machine your films and shows are on, or on one that sees them as a folder. Pick one of three ways. All of them end at the same page, where it asks you what it needs to know.

| | Take this when |
|---|---|
| [Docker](#docker) | your media server or downloader already runs in Docker, or your machine is a NAS |
| [Linux, without Docker](#linux-without-docker) | you have a Linux machine and like things plain |
| [A Mac](#a-mac) | your films hang on a Mac with Apple silicon |

You need: little memory (about 100 MB, most of it for a moment while you sign in), a folder with room for films, and something that can search and download, which arrtery asks for when it starts. It brings nothing to watch.

> arrtery is not released yet, so the addresses below lead nowhere until it is. [Building it yourself](../CONTRIBUTING.md#one-command) works today: `./dev build` leaves the same archive in `out/`, and `./install.sh --from out` installs it.

## Docker

Take [docker/compose.yaml](../docker/compose.yaml). It has arrtery, a media server and a downloader, and marks the lines to change. Or arrtery alone:

```yaml
services:
  arrtery:
    image: ghcr.io/codythatsme/arrtery:latest
    restart: unless-stopped
    ports: ["4747:4747"]
    environment:
      PUID: "1000"              # `id` says your numbers
      PGID: "1000"
      TZ: Europe/Amsterdam
    volumes:
      - ./arrtery:/config       # everything arrtery knows
      - /srv/media:/media       # films, shows and downloads, all below one folder
```

```sh
docker compose up -d
```

**Give all of them the same `/media`.** It is the one thing that goes wrong most often: [one shared folder](folders.md).

- `PUID` and `PGID` are whom the files belong to. arrtery is never root unless you say 0. With `user: "1000:1000"` instead, nothing in the container is ever root, and `./arrtery` has to belong to that user already.
- `UMASK` is 022 unless you say otherwise. Files in your library get the rights of the folder they are in anyway.
- `read_only: true` works: arrtery writes to `/config` and `/media` and nowhere else.
- To type a command, put it behind `docker exec arrtery`, for example `docker exec arrtery arrtery check`.

**A newer version:** `docker compose pull`, then `docker compose up -d`.

## Linux, without Docker

Any Linux with glibc 2.34 or newer: Debian 12, Ubuntu 22.04, Fedora, Arch and what is built on them. Any 64-bit processor, a Raspberry Pi 3 included.

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
arrtery
```

It puts the program into `~/.local/share/arrtery` and a link to it into `~/.local/bin`, and says so. [Read it first](../install.sh) if you like. Everything arrtery knows goes into `~/.arrtery`.

When you like it, have it start by itself:

```sh
sudo ~/.local/bin/arrtery service install
```

That shows the unit for systemd that it would write, asks, and starts it. It runs as you and not as root, because it has to read and write your films. `--user NAME` takes somebody else.

**A newer version:** the first command again, then `sudo systemctl restart arrtery`.

## A Mac

macOS 15 or newer, on Apple silicon.

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
~/.local/bin/arrtery service install
```

- It runs while you are signed in. A Mac that nobody sits at should sign in by itself: System Settings, Users & Groups.
- macOS asks once whether arrtery may look at a disk, a network folder or your Downloads. Say yes. Without it the folder looks empty, and arrtery takes the disk to be away.
- When you download the archive with a browser instead, macOS keeps it from starting, because nobody has paid Apple to vouch for it. The command above does not have that trouble.

**A newer version:** the first command again, then `launchctl kickstart -k gui/$(id -u)/arrtery`.

## The first time

Open <http://localhost:4747>, or the address of the machine with `:4747` behind it, **within an hour** after it starts, and choose a name and a password. After that hour nobody can make it theirs, and it has to be started again. Then it asks one thing at a time: folders, media server, where to search, what downloads, how good it should look, subtitles.

From outside your home, or on a phone, it needs [https in front](https.md).

## Commands

| | |
|---|---|
| `arrtery` | runs it |
| `arrtery check` | looks at its folder, its database, your folders and everything connected, and says what is wrong |
| `arrtery backup` | copies everything it knows into one file: [backups](backup.md) |
| `arrtery restore FILE` | puts one back |
| `arrtery owner reset` | a new password, for when yours is forgotten |
| `arrtery service install` | starts it with the machine. `status` and `remove` do what they say |
| `arrtery version` | which one it is |

`arrtery --help` has the rest. What can be said when it starts:

| | | |
|---|---|---|
| `--home` | `ARRTERY_HOME` | the folder for its database and keys: `~/.arrtery`, or `/config` in Docker |
| `--port` | `ARRTERY_PORT` | 4747 |
| `--address` | `ARRTERY_ADDRESS` | on which of the machine's addresses it listens. All, unless you say so: `127.0.0.1` is only this machine |
| `--media` | `ARRTERY_MEDIA` | where choosing a folder begins |

## When something is wrong

1. `arrtery check`.
2. Its log: `docker logs arrtery`, `journalctl -u arrtery`, or `~/Library/Logs/arrtery.log`. Whatever went wrong has `problem:` in its line.
3. When the app does not load, <http://localhost:4747/plain> signs in without it and says how everything is.
4. Settings, About has a line that says which arrtery you have. Put it into [an issue](https://github.com/codythatsme/arrtery/issues), along with what happened. There is nothing about you in it.

On some systems the very first line is `… no version information available (required by arrtery)`. That is about how your system built its libcurl, and harmless.

## Going back

A newer arrtery brings its database along and first puts a copy of it aside. An older one does not touch a database it does not understand: it says so, and what to type. The installer keeps the version from before, so on Linux and a Mac it is:

```sh
~/.local/share/arrtery/arrtery-0.1.0-*/arrtery        # says the command that puts the copy back
```

In Docker, name the version in place of `latest`: `ghcr.io/codythatsme/arrtery:0.1.0`.

## Taking it away

```sh
arrtery service remove          # with sudo on Linux
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh -s -- --remove
rm -r ~/.arrtery                # everything it knew, and your keys. Your films stay
```

In each of your folders it leaves a small file, `.arrtery-folder`, by which it knew them. Delete those too if they bother you.

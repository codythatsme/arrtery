# Installing arrtery

arrtery is one program that you open in a browser. It runs on the machine your films and shows are on, or on one that sees them as a folder. Pick one of three ways. All of them end at the same page, where it asks you what it needs to know.

| | Take this when |
|---|---|
| [Docker](#docker) | your media server already runs in Docker, or your machine is a NAS |
| [Linux, without Docker](#linux-without-docker) | you have a Linux machine and like things plain |
| [A Mac](#a-mac) | your films hang on a Mac with Apple silicon |

You need: some memory (about 200 MB with a large library, and up to 500 MB while it mends or unpacks something that it fetched itself), a folder with room for films, a site to search, and an account at a news server. With torrents, or when you have SABnzbd already, it is a program that downloads in place of that account. arrtery asks for all of it when it starts. For the names of films it also wants a key from TMDB, which is free and takes [an account there](https://www.themoviedb.org/settings/api). It brings nothing to watch.

> arrtery is not released yet, so the addresses below lead nowhere until it is. [Building it yourself](../CONTRIBUTING.md#one-command) works today: `./dev build` leaves the same archive in `out/`, and `./install.sh --from out` installs it.

## Docker

Take [docker/compose.yaml](../docker/compose.yaml). It has arrtery and a media server, and marks the lines to change. SABnzbd is in there as well, for whoever wants it, and does not start by itself. Or arrtery alone:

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
      - /srv/media:/media       # films and shows, both below one folder
```

Make the folders first. Docker makes one that is missing as root, and then nobody else can write there:

```sh
sudo mkdir -p /srv/media/films /srv/media/tv
sudo chown 1000:1000 /srv/media /srv/media/films /srv/media/tv     # PUID and PGID
docker compose up -d
```

**Give all of them the same `/media`.** It is the one thing that goes wrong most often: [one shared folder](folders.md).

- `PUID` and `PGID` are whom the files belong to. arrtery is never root unless you say 0. With `user: "1000:1000"` instead, nothing in the container is ever root, and `./arrtery` has to belong to that user already.
- `UMASK` is 022 unless you say otherwise. Files in your library get the rights of the folder they are in anyway.
- `read_only: true` works: arrtery writes to `/config` and `/media` and nowhere else.
- To type a command, put it behind `docker exec arrtery`, for example `docker exec arrtery arrtery check`.

**A newer version:** `docker compose pull`, then `docker compose up -d`. [More about it](#a-newer-version).

## Linux, without Docker

It is built for any Linux with glibc 2.34 or newer: Debian 12, Ubuntu 22.04, Fedora, Arch and what is built on them. (Until the first release that is what it is made for, and not what somebody has seen.) Any 64-bit processor, a Raspberry Pi 3 included.

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
~/.local/bin/arrtery serve
```

It puts the program into `~/.local/share/arrtery` and a link to it into `~/.local/bin`, and says so. [Read it first](../install.sh) if you like. Everything arrtery knows goes into `~/.arrtery`.

When you like it, have it start by itself:

```sh
sudo ~/.local/bin/arrtery service install
```

That shows the unit for systemd that it would write, asks, and starts it. It runs as you and not as root, because it has to read and write your films. `--user NAME` takes somebody else. With [a proxy](https.md) in front, add `--address 127.0.0.1`, and only that machine can reach it.

**A newer version:** *Update* in Settings, About. Or the first command again, then `sudo systemctl restart arrtery`. [More about it](#a-newer-version).

## A Mac

macOS 15 or newer, on Apple silicon.

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
~/.local/bin/arrtery service install
```

- It runs while you are signed in. A Mac that nobody sits at should sign in by itself: System Settings, Users & Groups.
- macOS asks once whether arrtery may look at a disk, a network folder or your Downloads. Say yes. Without it the folder looks empty, and arrtery takes the disk to be away.
- When you download the archive with a browser instead, macOS keeps it from starting, because nobody has paid Apple to vouch for it. The command above does not have that trouble.

**A newer version:** *Update* in Settings, About. Or the first command again, then `launchctl kickstart -k gui/$(id -u)/arrtery`. [More about it](#a-newer-version).

## The first time

Open <http://localhost:4747>, or the address of the machine with `:4747` behind it, **within an hour** after it starts, and choose a name and a password. After that hour nobody can make it theirs, and it has to be started again.

At **Library folders**, choose a folder for films, TV shows or both. If you already use Sonarr, Radarr or Prowlarr, you can [import from them](import.md). Continue to your media server, search sites, downloaders, video quality and subtitles. You can skip connections and add them later in Settings.

Choose an earlier step on the right, or open **All steps** on a phone, to revisit an answer. **Review setup** lets you check and edit your choices. Apply any imports before you choose **Finish setup**.

From outside your home, or on a phone, it needs [https in front](https.md).

## A newer version

Settings, About says when there is one, once *Check for updates* is on there. Until then arrtery never asks GitHub.

**With the button.** *Update* downloads the newer version, compares its checksum, and tries it on a copy of your database. Then arrtery waits until no file is being moved, and restarts as the new version. Downloads go on where they were. When the new version does not start, or stops three times within its first minute, the one before comes back with the database it had, and Settings says why.

Only the owner can do it, signed in, and not a program with a key. The button is there when `install.sh` put arrtery where it is and arrtery may write there. Where it is missing, the same page names the commands. That is so in Docker, and for a service when root installed arrtery.

**With a command or in Docker.** The new version is used from the next start.

**The database** is upgraded when the newer version starts. Before that it is copied, into `arrtery-<day>-before-<version>.db` beside the [backups](backup.md). An upgrade that breaks off, for want of room or of power, changes nothing: the version before still works with it.

## Beside other programs

If other programs already manage your library, start with a dry run. After creating your account, choose *Dry run* at the top of any setup step. arrtery then reads what you have, searches for what you ask for, and shows what it would do. It changes no file, downloads nothing, and tells nobody anything. What it does ask is what any program asks: sites are searched, which some count, and signing in to Plex adds arrtery to the devices in your account.

When you like what you see, turn it off in Settings, under *Dry run*. That page says before what begins then: how much is fetched, and how many of the videos you have get subtitles. You can keep those as they are with one more switch there.

To lock Dry run on, run `arrtery serve --only-look`. In Docker, set `ARRTERY_ONLY_LOOK: "true"` and mount the library as `:ro`. Settings cannot turn it off while that option is set.

### Comparing a dry run

On a Mac, `~/.local/bin/arrtery service install --address 127.0.0.1 --only-look` keeps the trial local and locks Dry run on at every start. Keep your other apps running. During setup, choose which titles to track and connect a search site and a downloader. [Imports](import.md) are snapshots. New requests made in another app after setup won’t automatically reach arrtery.

Arrtery appends one JSON object per line to `dry-run.jsonl` in its data folder. To follow the default file, run `tail -f ~/.arrtery/dry-run.jsonl`. It contains private viewing and release choices. Restarts keep previous entries. A locked run stops at startup if it cannot append to the log. Later write errors appear in the server log.

- `started`, `setup_complete` and `stopped` mark the trial. Each `at` timestamp is in UTC. Use the time after setup for comparison.
- `feed_checked` records the site and number of offers returned. A null count means the check failed. `no_selection` records searches without a match and whether any site failed to answer.
- `would_download` and `would_upgrade` record each chosen release, including the title, episode numbers, quality, bytes, site and downloader. One pack can cover several episodes. A change of quality can produce a new choice.
- `would_search_subtitles` records the file and language that would be searched. Dry run skips the automatic subtitle search itself. `would_notify` and `would_refresh` record pending messages and media server updates. `blocked` marks a rejected manual action.

Compare the same time window with grab history in Sonarr and Radarr, matching title identifiers and episode numbers before comparing release names. Check missed and extra grabs separately. A file can arrive from another app before arrtery gets to search. Dry run uses the real selection rules with simulated download capacity. It cannot predict whether a download, unpack, import or subtitle match would succeed. Searches use site quota. Arrtery still saves its settings, catalogue, activity and backups in its own data folder.

## Blocked releases

Open **Choose release** on a film or episode, then choose **Block release**. Add a short reason and confirm. This skips the upload for that title on every downloader, including all episodes in a pack. Other uploads and requests stay available. Blocking a listing leaves existing files and running downloads alone.

Arrtery recognizes a listing on its original site. When sites share a torrent fingerprint or arrtery opens a release and recognizes the same payload, the block follows it across sites. A name and size alone cannot establish that match. [Names selected during setup](import.md#blocked-releases) have a wider scope.

Stopped, removed, damaged, locked or misrepresented releases stay blocked. Stalls, missing articles and temporary server trouble keep their own retry periods. Search **Settings → Blocked releases** or open the release again to see the reason and unblock it. Existing requests may then download it. Unblocking keeps past outcomes and retry limits intact. Removing a title from the library clears its blocks when the title is deleted.

## Downloading

**From Usenet arrtery needs no other program.** Choose *arrtery, from Usenet*, and fill in what the news server's mail to you says: its address, your name there, and the password. arrtery tries it before it keeps it. Everything else is behind *More choices*, and can stay as it is:

- **Several news servers.** What one lacks comes from the next, so a second account at another company, mostly a small one that is paid by the gigabyte, makes up for uploads with holes in them. Switch on *Only for what the others lack* for that one, and say how many gigabytes you have bought.
- **Connections at the same time.** Your account says how many it allows.
- **Where files are while they come.** A hidden folder, `.arrtery-downloads`, on the disk with your films, so that a finished one is in its place at once. When that is a turning disk and you have a faster one with room for two large films, name a folder on that. A finished film is copied over then.

**You have SABnzbd and want to be rid of it.** Nothing has to stop for that:

1. In Settings, under *Download*, choose *Add a downloader* and then *arrtery, from Usenet*. The account is the one that SABnzbd uses: its settings have the address and the name.
2. Move *Usenet* above SABnzbd, on the same page. What is on its way ends where it is, and whatever comes next, arrtery fetches.
3. When *Activity* shows nothing at SABnzbd any more, remove it in arrtery, and then SABnzbd itself.

Until step 3 both have connections open to the same account. If it allows only a few, share them between the two.

## Commands

In Docker, put `docker exec arrtery` in front of each. Without Docker, `arrtery` is in `~/.local/bin`, or in `/usr/local/bin` when root installed it. A Mac does not look in the first of them, and Debian and Ubuntu do only after you sign in anew. So write `~/.local/bin/arrtery`, or have it found from now on, and open a new window:

```sh
echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc        # Linux, mostly: ~/.bashrc
```

`sudo` never looks there. Behind it, always write `~/.local/bin/arrtery`.

| | |
|---|---|
| `arrtery` | show help, even if no server is running |
| `arrtery serve` | start the server in the foreground |
| `arrtery status --json` | check the target, sign-in, setup and dry run |
| `arrtery login NAME` | sign in with a private terminal prompt |
| `arrtery settings` | discover settings and their commands |
| `arrtery check` | looks at its folder, its database, your folders and everything connected, and says what is wrong |
| `arrtery backup` | copies everything it knows into one file: [backups](backup.md) |
| `arrtery restore FILE --home DIR` | [restore a backup](backup.md#putting-one-back) |
| `arrtery owner reset --out FILE` | [save a new password](backup.md#forgotten-passwords) in a private file |
| `arrtery service install` | starts it with the machine. `status` and `remove` do what they say. On Linux: `sudo ~/.local/bin/arrtery service install` |
| `arrtery version` | which one it is |

Use the [CLI guide](cli.md) for authentication, remote servers, shell completion, and reviews. To drive a server from another machine, install the same executable there and use `arrtery status --server https://media.example`. No local service is required. In a container, `docker exec arrtery arrtery status --json` uses the same wrapper as the server. Its client files are in `/config/cli` and stay out of database backups.

The following flags belong to `arrtery serve`. Run `arrtery serve --help` for all startup options.

| | | |
|---|---|---|
| `--home` | `ARRTERY_HOME` | the folder for its database and keys: `~/.arrtery`, or `/config` in Docker |
| `--port` | `ARRTERY_PORT` | 4747 |
| `--address` | `ARRTERY_ADDRESS` | on which of the machine's addresses it listens. All, unless you say so: `127.0.0.1` is only this machine |
| `--media` | `ARRTERY_MEDIA` | where choosing a folder begins |
| `--only-look` | `ARRTERY_ONLY_LOOK` | `true` locks [Dry run](#beside-other-programs) on |

`arrtery service install` takes the same, and starts it with them every time. To change one, install the service again.

## When something is wrong

1. `arrtery check`.
2. Its log: `docker logs arrtery`, `journalctl -u arrtery`, or `~/Library/Logs/arrtery.log`. Whatever went wrong has `error:` in its line.
3. When the app does not load, <http://localhost:4747/plain> signs in without it and says how everything is.
4. When its database is damaged, it says so and does not start, and names the command that puts the newest [backup](backup.md#putting-one-back) back. Your films are not in there, and nothing happens to them.
5. Settings, About has a line that says which arrtery you have. Put it into [an issue](https://github.com/codythatsme/arrtery/issues), along with what happened. There is nothing about you in it.

On some systems the very first line is `… no version information available (required by arrtery)`. That is about how your system built its libcurl, and harmless.

## Taking it away

```sh
~/.local/bin/arrtery service remove     # Linux: sudo ~/.local/bin/arrtery service remove
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh -s -- --remove
rm -r ~/.arrtery                        # everything it knew, and your keys. Your films stay
```

The service goes first. Without the program it could not be taken away any more, so the script refuses while it is there.

In each of your folders it leaves a small file, `.arrtery-folder`, by which it knew them. When arrtery fetches from Usenet itself, there is a folder `.arrtery-downloads` beside your films as well. Take both away by taking away the downloader in Settings first, and delete the small files by hand.

What stays with others, for you to take away or to keep:

- your films, shows and the subtitles arrtery put beside them
- in SABnzbd, qBittorrent or Transmission, a category or label `arrtery`, and in SABnzbd the folder of that name
- in your Plex account, under Settings, Authorized Devices, a device called arrtery
- the keys you made for it, in Jellyfin, at sites, and at TMDB
- on a Mac its log, `~/Library/Logs/arrtery.log`

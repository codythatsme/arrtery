# Installing arrtery

> **Unreleased.** The installer and Docker image need the first published release. To install from source, run `./dev setup`, `./dev build` and `./install.sh --from out`.

## Linux and macOS

Run the [installer](../install.sh) on a machine that can access your media folders. It downloads the archive for your machine, verifies its checksum and installs the CLI, server and web app together.

- Linux on x86-64 or ARM64 with glibc 2.34+, libcurl and a systemd user session
- macOS 15+ on Apple silicon, signed in to a desktop session

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
arrtery start
```

Open <http://localhost:4747> to [create your account](#the-first-time). You can close the terminal. The server listens only on this computer. To reach it from other devices, [set up HTTPS](https.md).

The installer puts the executable in `~/.local/bin` and data lives in `~/.arrtery`. If needed, it adds `~/.local/bin` to PATH for new Bash, Zsh and Fish terminals. To use the current terminal immediately, run `~/.local/bin/arrtery start`. To leave shell files unchanged, pass `--no-modify-path` to the installer.

You can also install and start in one command, even if the directory is missing from PATH.

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh -s -- --start
```

### Startup and shutdown

`arrtery start` registers a systemd user service on Linux or a LaunchAgent on macOS. Run it without sudo. Running the same command again leaves a running server alone. On macOS, grant access to the folders and drives you want arrtery to manage when prompted.

- Check the service with `arrtery service status`.
- Stop it and disable login startup with `arrtery service remove`. Your data and media stay in place.
- To change startup options, remove the service and run `arrtery start` again with the new options. For example, `arrtery start --port 4848 --only-look` keeps [dry run](#beside-other-programs) on.
- Without a login session, run `arrtery serve --address 127.0.0.1` in the foreground.

### Headless Linux

For a Linux server that should run at boot before anyone signs in, use a system service. If you already ran `arrtery start`, remove the login service first with `arrtery service remove`.

```sh
sudo ~/.local/bin/arrtery service install --address 127.0.0.1
```

Review the unit and confirm. It runs as the user who invoked sudo. Use `--user NAME` to choose another account with access to the media. To finish setup from another machine, use an SSH tunnel or [HTTPS proxy](https.md).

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

## The first time

Open <http://localhost:4747> and choose a name and password within an hour of starting the server. If that window expires, restart the login service with `systemctl --user restart arrtery` on Linux or `launchctl kickstart -k gui/$(id -u)/arrtery` on macOS.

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

For a local trial, run `arrtery start --only-look`. Keep your other apps running. Choose which titles to track and connect a search site and a downloader. [Imports](import.md) are snapshots. New requests made in another app after setup won’t automatically reach arrtery.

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

In Docker, prefix commands with `docker exec arrtery`. If your terminal cannot find `arrtery`, use `~/.local/bin/arrtery`. A system-wide installation uses `/usr/local/bin/arrtery`.

| | |
|---|---|
| `arrtery` | show help, even if no server is running |
| `arrtery start` | start on localhost now and at login |
| `arrtery serve` | start the server in the foreground |
| `arrtery status --json` | check the target, sign-in, setup and dry run |
| `arrtery login NAME` | sign in with a private terminal prompt |
| `arrtery settings` | discover settings and their commands |
| `arrtery check` | looks at its folder, its database, your folders and everything connected, and says what is wrong |
| `arrtery backup` | copies everything it knows into one file: [backups](backup.md) |
| `arrtery restore FILE --home DIR` | [restore a backup](backup.md#putting-one-back) |
| `arrtery owner reset --out FILE` | [save a new password](backup.md#forgotten-passwords) in a private file |
| `arrtery service install` | configure a custom service, including startup at boot on Linux |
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
2. Its log: `docker logs arrtery`, `journalctl --user -u arrtery` (system service: `journalctl -u arrtery`), or `~/Library/Logs/arrtery.log`. Whatever went wrong has `error:` in its line.
3. When the app does not load, <http://localhost:4747/plain> signs in without it and says how everything is.
4. When its database is damaged, it says so and does not start, and names the command that puts the newest [backup](backup.md#putting-one-back) back. Your films are not in there, and nothing happens to them.
5. Settings, About has a line that says which arrtery you have. Put it into [an issue](https://github.com/codythatsme/arrtery/issues), along with what happened. There is nothing about you in it.

On some systems the very first line is `… no version information available (required by arrtery)`. That is about how your system built its libcurl, and harmless.

## Taking it away

```sh
arrtery service remove     # for a system service use sudo ~/.local/bin/arrtery service remove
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

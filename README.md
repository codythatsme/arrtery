<img src="assets/icon.svg" width="64" height="64" alt="">

# arrtery

**Ask for a film or a show, and it is there when you sit down to watch.**

[Take the tour](https://arrtery.app/) · [Compare idle memory and CPU](https://arrtery.app/#benchmarks)

arrtery runs on a computer at home, next to the folder with your films. You open it in a browser, on a phone or a desk. Ask for something, and arrtery finds it, downloads it, looks whether it is any good, gives it its proper name, finds subtitles in your languages and tells your media server. When the next episode comes out, that arrives too. Friends can ask as well, from their Plex watchlists, and you say yes or no.

![Overview with recently added titles and two people watching](assets/screens/home.png)

> **Not released yet.** Asking, downloading, filing, subtitles, watching and requests work, and are tested against a mock server with everything that can go wrong in it. No real news server, SABnzbd, qBittorrent, Transmission, Prowlarr, Jackett, Plex or Jellyfin has been tried yet. The real OpenSubtitles accepts arrtery's key, but no subtitles were fetched from it yet. Do not let it look after the only copy of anything yet.

## What it is good at

<img align="right" width="240" src="assets/screens/ask.png" alt="Choosing which episodes to monitor on a phone">

**It understands what you have.** Folders that grew over ten years, with names of every kind: arrtery works out what each video is, and asks you about the few that nobody could know. Nothing is moved or renamed for that.

**One program for all of it.** People often run five or six that each know a part and disagree about the rest. arrtery even does the downloading from Usenet, and keeps one account of what was asked for, what is on its way, what is on the disk and what was watched.

**Dry run.** Try arrtery beside the programs you already use. It searches without downloading or changing your library and [logs its decisions](docs/install.md#comparing-a-dry-run) for later comparison.

**Two questions about quality.** How sharp, and how big. It says what each costs in gigabytes an hour.

**It does not panic.** A disk that is unplugged is not a deleted library. A film that turns out to be fake is thrown out, and the next one is tried. A power cut in the middle of anything loses nothing.

**It keeps to itself.** No account, no statistics. It speaks to what you connect, and to the two sites that know names and posters.

## What you need

- A computer that stays on: Linux on nearly anything, a Raspberry Pi 3 included, a Mac with Apple silicon, or whatever runs Docker.
- A media server, **Plex** or **Jellyfin**. It works without one, but then nobody knows what was watched.
- A site to search, and a way to fetch what it finds. From Usenet that is an account at a news server and any **Newznab** site: arrtery downloads, repairs and unpacks by itself. If you have **SABnzbd** already, it can go on doing that. For torrents it is **qBittorrent** or **Transmission** with any **Torznab** site. Or both, in the order you like. Each of them is an [extension](docs/extensions.md), and more can be written.
- For the names and posters of films, a key from [TMDB](https://www.themoviedb.org/settings/api). It is free, takes an account there, and arrtery asks for it at the start. Shows need none.
- For friends to ask, Plex: what they put on their watchlist there arrives here as a request. Jellyfin has no such list, so with it only you ask.

arrtery brings nothing to watch, and does not know where you get it. What you may download is between you and the law where you live.

## Install it

When it is released, this is all of it, on Linux and macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
```

or with Docker, from [an example](docker/compose.yaml) that has a media server in it. Then open <http://localhost:4747>. [Installing arrtery](docs/install.md) has every step, and what to do when something is wrong.

- [One shared folder](docs/folders.md): the one thing to get right with Docker
- [https](docs/https.md): for phones, and from outside
- [Backups](docs/backup.md): made by themselves, every day

## Use the command line

The installer includes the server and client in one executable. Run `arrtery serve` to start the server, or point the client at a running installation with `--server URL`. In Docker use `docker exec arrtery arrtery status --json`.

```sh
arrtery status --json
arrtery help --search subtitles
arrtery settings quality set --help --json
arrtery settings quality set --films-resolution 4k --preview --json
```

A signed-in owner or a full-access key can inspect and edit settings. [Start here](docs/cli.md) for login, reviews, and scripting. The [command reference](docs/cli-reference.md) lists every action.

## Try it without connecting anything

You need Node 22.18 or newer, curl, OpenSSL, unzip and xz. `./dev setup` says what else is missing.

```sh
./dev setup     # installs the build tools and UI dependencies
./dev look      # the app with example data, on http://localhost:4749
./dev run       # the real thing on http://localhost:4747, in a mock server
```

`./dev run` has an old and untidy collection of films that do not exist, and a mock site, downloader and media server around it. Set it up as you would at home; it says what to type. Ask for something, and it comes. Nothing real is ever contacted.

## More

| For everybody | For whoever builds things |
|---|---|
| [What is new](CHANGELOG.md) | Build from source with `./dev setup` and `./dev build` |
| [Security](SECURITY.md) | [HTTP API](docs/api.md), for a screen on the wall or a home that dims the lights |
| | [Writing an extension](docs/extensions.md) |

Subtitles provided by [OpenSubtitles.com](https://opensubtitles.com). This product uses the TMDB API but is not endorsed or certified by TMDB. The server is written in [Blood](https://github.com/anomalyco/blood) and the app in TypeScript with [TanStack Start](https://tanstack.com/start) and React. arrtery is free, under the [MIT licence](LICENSE); [everything inside it](tools/licences.ts) has its own, which comes along.

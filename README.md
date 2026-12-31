# <img src="assets/icon.svg" width="32" height="32" alt=""> arrtery

arrtery manages a film and TV library on your own machine. It searches Usenet and torrent indexers, downloads releases, organises files and fetches subtitles.

[Website](https://arrtery.app/) · [Benchmarks](https://arrtery.app/#benchmarks) · [Desktop screenshot](assets/screens/home.png) · [Mobile screenshot](assets/screens/ask.png)

## Install

> **Unreleased.** The installer needs the first published release. For now, [build from source](CONTRIBUTING.md#one-command). Most integrations have only been tested with [mock services](docs/mock-server.md). Keep a backup of your media.

The [installer](install.sh) downloads the server and web app for Linux (x86-64 or ARM64 with systemd) or macOS 15+ (Apple silicon).

```sh
curl -fsSL https://raw.githubusercontent.com/codythatsme/arrtery/main/install.sh | sh
```

Start arrtery as your regular user. If the installer updated your PATH, open a new terminal first.

```sh
arrtery start
```

Open <http://localhost:4747> within an hour and create your account. arrtery runs in the background and starts automatically when you sign in.

[Install and start in one command](docs/install.md#linux-and-macos) · [Headless Linux](docs/install.md#headless-linux) · [Docker](docs/install.md#docker)

## Set up your library

1. Choose your film and TV folders or [import from Sonarr, Radarr or Prowlarr](docs/import.md). Films require a [TMDB API key](https://www.themoviedb.org/settings/api).
2. Connect Plex or Jellyfin if you want to track watch history.
3. Add an indexer and a downloader, or configure them later in Settings.

| Source | Indexer | Downloader |
| --- | --- | --- |
| Usenet | Newznab | arrtery with a news server account, or SABnzbd |
| Torrents | Torznab | qBittorrent or Transmission |

To try arrtery alongside another library manager, turn on [Dry run](docs/install.md#beside-other-programs) during setup. arrtery searches your indexers and logs what it would download without changing your media.

## Documentation

- [Installation and troubleshooting](docs/install.md) · [Shared folders](docs/folders.md) · [HTTPS](docs/https.md) · [Backups](docs/backup.md)
- [CLI guide](docs/cli.md) · [Command reference](docs/cli-reference.md) · [HTTP API](docs/api.md) · [Extensions](docs/extensions.md)
- [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

Subtitles provided by [OpenSubtitles.com](https://opensubtitles.com). This product uses the TMDB API but is not endorsed or certified by TMDB.

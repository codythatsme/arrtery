# <img src="assets/icon.svg" width="32" height="32" alt=""> arrtery

arrtery manages a film and TV library on your own machine. It searches Usenet and torrent indexers, downloads releases, organises files and fetches subtitles.

[Website](https://arrtery.app/) · [Benchmarks](https://arrtery.app/#benchmarks) · [Desktop screenshot](assets/screens/home.png) · [Mobile screenshot](assets/screens/ask.png)

## Install

> **Beta.** Most integrations have only been tested with simulated services. Keep a backup of your media.

The [installer](install.sh) downloads the [latest release](https://github.com/codythatsme/arrtery/releases/latest) for Linux (x86-64 or ARM64 with systemd) or macOS 15+ (Apple silicon).

```sh
curl -fsSL https://arrtery.app/install.sh | sh
```

Start arrtery as your regular user. If the installer updated your PATH, open a new terminal first.

```sh
arrtery start
```

Open <http://localhost:4747> within an hour and create your account. arrtery runs in the background and starts automatically when you sign in.

For a headless server, see `arrtery service install --help` or use the [Docker Compose example](docker/compose.yaml).

## Set up your library

1. Choose your film and TV folders or import from Sonarr, Radarr or Prowlarr. For films, add a [TMDB API key](https://www.themoviedb.org/settings/api). Shows use TheTVDB through `tvdb.arrtery.app` and need no setup.
2. Connect Plex or Jellyfin if you want to track watch history.
3. Add an indexer and a downloader, or configure them later in Settings.

| Source | Indexer | Downloader |
| --- | --- | --- |
| Usenet | Newznab | arrtery with a news server account, or SABnzbd |
| Torrents | Torznab | qBittorrent or Transmission |

To try arrtery alongside another library manager, turn on **Dry run** during setup. arrtery searches your indexers and logs what it would download without changing your media.

### Moving from Sonarr, Radarr or Prowlarr

- To keep previously rejected downloads out, choose **More to preview → Preview blocked releases** for each library. In **Blocked releases**, clear the filter and select all to include the whole folder. A filtered selection includes matches on every page.
- **Monitor upcoming releases** follows the imported monitoring choices. Older gaps are opt-in. Choose all monitored gaps in the folder or use **Review titles** to pick individual titles.
- Review any paused titles under **Quality**. Supported profiles keep their quality groups, upgrade target and standalone release exclusions. Automatic upgrades remain a separate setting.
- New indexers default to **Feed and requests**. arrtery checks new releases for imported gaps and searches immediately for approved personal requests. Choose **Feed and searches** to search the backlog too.
- **Health** shows recent requests and any pause requested by an indexer. arrtery spaces calls to each host at least two seconds apart and respects account quotas reported by the site. Dry run still uses the same account as other apps.

## CLI

Run `arrtery` to browse commands or `arrtery help --search subtitles` to find one. Add `--help` for examples or `--help --json` for the command schema.

[Command reference](docs/cli-reference.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

TV series data provided by [TheTVDB](https://www.thetvdb.com). Subtitles provided by [OpenSubtitles.com](https://opensubtitles.com). This product uses the TMDB API but is not endorsed or certified by TMDB.

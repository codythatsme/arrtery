# <img src="assets/icon.svg" width="32" height="32" alt=""> arrtery

arrtery manages a film and TV library on your own machine, with optional music tracking. It searches Usenet and torrent indexers, downloads releases, organises files and fetches subtitles.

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

1. Choose your film and TV folders or import from Sonarr, Radarr or Prowlarr. Films require a [TMDB API key](https://www.themoviedb.org/settings/api).
2. Connect Plex or Jellyfin if you want to track watch history.
3. Add an indexer and a downloader, or configure them later in Settings.

For TV, arrtery gets TheTVDB’s official aired order through Sonarr’s Skyhook service. You don’t need to install Sonarr or supply a TV API key. Specials appear in season 0.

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

## Music

Turn on **Enable music tracking** when choosing folders in setup, or later under **Settings → Music tracking**. Music gets its own sidebar entry. You can track releases without choosing a folder.

- **Follow an artist** to request new studio albums and EPs from today. Older releases stay unrequested until you choose them. **Request album** works without following the artist. Catalogue searches and followed artist updates use [MusicBrainz](https://musicbrainz.org/).
- **Request a song** from **Add music → Song**, or choose **Tracks** on an album and select one or more songs. This leaves artist follows and full-album requests unchanged. Use **Songs** to see your selections. Stopping tracking keeps your files.
- **Choose a separate music folder** to scan existing audio and file downloads. Songs go in `Artist/Album (Year)/` when the album is known, otherwise in `Artist/Singles/`. You can put disc folders under an album. A song filed on its own still lets you request the full album.
- **Import from Lidarr** to preview artists, monitoring and albums. Select older gaps explicitly. Setup can also bring over supported downloaders. After setup, start the import from an empty Music page or from Music tracking in Settings. Imports leave Lidarr unchanged and keep **Dry run** on until you turn it off. Only a folder scan confirms which tracks are present locally.

arrtery looks for a single first using your existing indexers and downloaders. If only the album is available, it files every requested song it can match and skips the rest. A torrent client can keep the full download for seeding. MusicBrainz recording IDs in file tags identify the same performance on different albums. For untagged files, arrtery checks the artist and full version name. If several recordings share both, it needs a recording ID. Live recordings, remixes and covers are separate choices.

For existing album folders, **On disk** means arrtery found at least one track there. Check the track count or use **Tracks** to request missing songs. Songs that arrtery filed individually don’t count as a full album.

Song and album downloads appear in **Music** and **Activity**. **Try next release** rejects that copy and keeps the request active. **Stop download** withdraws the request. You can request it again later.

From the terminal, use `arrtery music find "Song title" --kind song` and `arrtery music song add RECORDING_ID`. To pick several tracks at once, use `arrtery music album tracks ALBUM_ID` followed by `arrtery music song add RECORDING_ID ANOTHER_ID --album ALBUM_ID`. Both commands use the album’s MusicBrainz release group ID.

Turning music tracking off hides Music and pauses searches. Your collection and files stay in place.

### Connect Murmur

With music tracking on, open **Settings → API keys → Connect client**. In Murmur, sign in with Plex and scan the code. The code works once for two minutes. Keep it private. **New code** replaces it and **Cancel** invalidates it.

Use an address the phone can reach. If you opened arrtery on localhost, reopen it at its network address or set **Settings → Public address**. For a reverse proxy, include the HTTPS port and path prefix, for example `https://music.example.test:8443/arrtery`. Use HTTP only on a trusted local network.

Each scan adds a **Music only** key. It lets the client browse and search music and request songs and albums. Use **Revoke key** next to that client to disconnect it. Turning off music tracking pauses access for all music clients.

## CLI

Run `arrtery` to browse commands or `arrtery help --search subtitles` to find one. Add `--help` for examples or `--help --json` for the command schema.

[Command reference](docs/cli-reference.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

Subtitles provided by [OpenSubtitles.com](https://opensubtitles.com). This product uses the TMDB API but is not endorsed or certified by TMDB.

# Changes

What is new for whoever uses arrtery, the newest first. Notes for every commit are in the [releases](https://github.com/codythatsme/arrtery/releases).

Before 1.0 a new middle number may change how something works, and says so here.

## Unreleased

- Shows use TheTVDB’s official aired order through `tvdb.arrtery.app`. Sonarr imports keep files and monitoring choices with their episode IDs when dates or numbers change.
- New indexers watch for releases and search approved requests. Searching old gaps after an import is opt-in. Health shows recent requests and when a rate-limited site will be tried again.
- Optional music tracking has its own sidebar entry. Follow artists, request albums, scan a music folder and use the indexers and downloaders you already have.
- Request songs by title or pick several tracks from an album. arrtery checks for the same recording across albums and prefers singles. When it needs an album download, it files only the requested songs.
- Preview and import a Lidarr library in setup or from Music tracking in Settings. Older gaps are opt-in.
- Connect Murmur with a one-time code in Settings → API keys. Scan the QR code, or copy the code and paste it in Murmur. Each client gets its own music-only key that you can revoke there.

## 0.1.0

The first version. It

- recognises the films and shows you have, whatever they are called, by what their episodes are called and what your media server knows, and asks about the few it cannot name
- lets you say on the page of a film or show that it is something else, and asks what
- finds what you ask for, downloads it, looks inside before it believes it, files it under its proper name, and tells your media server
- fetches from Usenet by itself, from as many news servers as you have, or leaves it to SABnzbd
- does so with torrents as well, and goes on sharing a torrent for as long as its site wants
- knows that shows are counted in more than one way, and asks once when it cannot tell which one is meant
- looks at a whole season at once to see how whoever named it counted, and keeps what no list of episodes has, such as a reunion, without asking
- finds subtitles in your languages, looks whether they fit, and keeps them beside their video
- finds out by itself what Plex and Jellyfin call your folders, when they run in a container or on another machine
- knows from Plex and Jellyfin who watches what, and from watchlists what people would like
- waits for a disk that is away, and deletes nothing because of it
- has a dry run: it changes nothing, and shows what it would do
- makes a backup every day, and brings a forgotten password back at the machine
- updates itself from Settings, where `install.sh` installed it, and goes back to the version before when the new one does not start
- runs on Linux (x86-64 and ARM), macOS and in Docker

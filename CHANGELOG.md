# Changes

What is new for whoever uses arrtery, the newest first. Notes for every commit are in the [releases](https://github.com/codythatsme/arrtery/releases).

Before 1.0 a new middle number may change how something works, and says so here. Your data always comes along: arrtery brings its database forward by itself, and [puts a copy aside first](docs/install.md#going-back).

## Not released yet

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
- can be told to only look: then it changes nothing, and says what it would do
- makes a backup every day, and brings a forgotten password back at the machine
- runs on Linux (x86-64 and ARM), macOS and in Docker

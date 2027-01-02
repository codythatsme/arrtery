# Security

## Telling us

Please do not open an issue. Use **[Report a vulnerability](https://github.com/codythatsme/arrtery/security/advisories/new)** on GitHub, which only the maintainers see. Say what somebody could do with it and how, and which arrtery it is (Settings, About). When it is mended we say so in the release and thank you by name, unless you would rather not.

Only the newest release is mended. arrtery is young, and there is one line of it.

## What arrtery promises

- Every page and address asks who you are, except whether arrtery is there, making the first owner, signing in and redeeming a one-time pairing code.
- Only an owner session can start pairing. The QR is generated locally. It contains the server address and a random code that works once within two minutes. **Copy code** puts the same text on your clipboard. The server keeps only the code’s fingerprint in memory. The client receives its own revocable music key when it redeems the code.
- A key or password that you gave it is never said again: not by the app, not by the API, not in the log.
- arrtery contacts your configured services, TMDB for films and alternate numbering, and GitHub for daily update checks. TV searches and series IDs go to `tvdb.arrtery.app`, which caches TheTVDB metadata. Artwork comes directly from TheTVDB. You can turn off checks under **Settings → About and updates**. arrtery sends no usage statistics.
- What comes from outside is not trusted: names, subtitles, archives, answers of sites, videos.
- Only the owner, signed in, can have it update itself. A key for other programs cannot. It takes the newest release of this repository from GitHub, over https, and nothing that anybody names. What does not fit its checksum is thrown away, and never started.

## What it does not

- **Whoever is root, or runs programs as the same user**, can read its database, and with it every key. The same goes for a backup.
- **Plain http** is readable by whoever is on the way. At home that may be fine. For remote access, use an [HTTPS reverse proxy](tests/machine/proxies/).
- **The download.** The installer and *Update* in Settings compare a checksum, but it comes from the same place as the archive. That finds one that broke on the way, and not one that somebody put there: whoever can publish a release here can put a program on every machine that installs or updates. Nobody signs the archives yet. To build from source, run `./dev setup` and then `./dev build`.
- **The first hour.** While there is no owner, whoever opens arrtery first can become it. It closes that door an hour after it starts.

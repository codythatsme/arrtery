# Security

## Telling us

Please do not open an issue. Use **[Report a vulnerability](https://github.com/codythatsme/arrtery/security/advisories/new)** on GitHub, which only the maintainers see. Say what somebody could do with it and how, and which arrtery it is (Settings, About). When it is mended we say so in the release and thank you by name, unless you would rather not.

Only the newest release is mended. arrtery is young, and there is one line of it.

## What arrtery promises

- Every page and address asks who you are, except whether arrtery is there, making the first owner, and signing in.
- A key or password that you gave it is never said again: not by the app, not by the API, not in the log.
- It talks to what you connected, to the sites that know names and posters (TVmaze and TMDB), and to nobody else. No statistics, no look for updates unless you switch that on.
- What comes from outside is not trusted: names, subtitles, archives, answers of sites, videos.

## What it does not

- **Whoever is root, or runs programs as the same user**, can read its database, and with it every key. The same goes for a [backup](docs/backup.md).
- **Plain http** is readable by whoever is on the way. At home that may be fine. From outside, [put https in front](docs/https.md).
- **The download.** The installer compares a checksum, but it comes from the same place as the archive. That finds one that broke on the way, and not one that somebody put there. Nobody signs the archives yet. Whoever wants to be sure [builds it](CONTRIBUTING.md#one-command).
- **The first hour.** While there is no owner, whoever opens arrtery first can become it. It closes that door an hour after it starts.

How it is done, and why: [architecture, Security](docs/architecture.md#security).

<img src="assets/icon.svg" width="64" height="64" alt="">

# arrtery

Ask for a film or a show. arrtery finds it, downloads it, files it, adds subtitles, tells your media server, and shows you what is being watched. One app, one database, one sign-in.

> **Early development.** Nothing here is ready to look after a real library yet.

## What makes it different

- **One truth per title.** "Asked for", "downloading", "on disk", "has subtitles" and "watched" are read from one set of facts, so two parts of the app cannot disagree.
- **Everything at the edges is an extension.** Sources, grabbers, media servers, requests and subtitles all use one public interface. The bundled ones get no special access.
- **A missing disk is not a deleted file.** arrtery waits for it to come back.
- **Quality is two choices.** How sharp, and how big. TV and films have their own.

## Try it

You need macOS 15+ on Apple silicon, or Linux with glibc 2.27+, Python 3.11 or later, [rustup](https://rustup.rs) and Node 22 or later. `./dev setup` says what else is missing.

```sh
./dev setup     # fetch the pinned toolchains
./dev look      # the app with example data, on http://localhost:4749
./dev run       # the real server on http://localhost:4747, against pretend services
./dev verify    # everything CI runs
```

`./dev run` begins with setup and says what to type into it. It has an old and untidy collection of films and shows that do not exist, and arrtery finds out what they are. The indexer, the downloader and the media server around it are pretend ones that it brings along; it never contacts a real service. Ask for something, and it is found, downloaded, filed and shown to the media server. Subtitles are [next](docs/plan.md).

`./dev look` shows every screen without a server, also those that are still to come.

## Documentation

- [Architecture](docs/architecture.md)
- [Words we use](GLOSSARY.md)
- [Plan and progress](docs/plan.md)
- [Decisions](docs/adr/)
- [HTTP API](docs/api.md)

Subtitles provided by [OpenSubtitles.com](https://opensubtitles.com). The server is written in [Blood](https://github.com/anomalyco/blood) and the app in [Rune](https://github.com/anomalyco/rune).

[MIT licensed](LICENSE).

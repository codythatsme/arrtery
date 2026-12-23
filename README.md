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

`./dev look` shows every screen, and `./dev look --fresh` begins with setup. In `./dev run` the server is the real one, and it stops at the first step of setup: signing in is [being built](docs/plan.md). It never contacts a real service. It brings its own pretend indexer, downloader and media server.

## Documentation

- [Architecture](docs/architecture.md)
- [Words we use](GLOSSARY.md)
- [Plan and progress](docs/plan.md)
- [Decisions](docs/adr/)
- [HTTP API](docs/api.md)

Subtitles provided by [OpenSubtitles.com](https://opensubtitles.com). The server is written in [Blood](https://github.com/anomalyco/blood) and the app in [Rune](https://github.com/anomalyco/rune).

[MIT licensed](LICENSE).

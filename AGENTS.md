# Working on arrtery

arrtery finds, downloads and files films and shows for a home media server. `server/` is the server, in Blood; `ui/app/` is the app, in Rust with Rune; `contract/` has an example of every API answer.

## One command

```sh
./dev setup                # pinned toolchains and tools
./dev check                # format, types, lints, and the rules in tools/rules.py
./dev test [name]          # unit tests: blood, rust, our own tools, the mock server; and arrtery killed while it writes
./dev e2e [-k name]        # the real server against the mock server
./dev ui                   # the app, headless: screenshots and element trees in out/ui/
./dev run                  # everything on http://localhost:4747, with an untidy collection to set it up with
./dev look                 # only the app, with example data, on http://localhost:4749
./dev build                # what people download, for this kind of machine: a folder and an archive in out/
./dev machine              # the image, the service, old processors, proxies. Only on a Linux machine of its own, as in CI
./dev freeze               # before a release: writes down its database schema for the tests of later ones. Not part of verify
./dev week                 # a simulated week in half an hour: does anything grow, or get stuck? Not part of verify
./dev verify               # all of the above. CI runs exactly this.
```

What was not run says `skip` and why, and `./dev verify` fails when anything is skipped. Whole logs are in `out/logs/`. On a shared machine, put `./dev slot` in front of any big compile you start yourself.

Finish by running `./dev verify` and reading what it says.

## Hard rules

- **Never touch real services while developing.** No real media server, downloader, indexer or library, on this machine or any other. Use the [mock server](docs/mock-server.md). The release build does not know it: never start that one with an owner except behind `Server.stays_home()`. arrtery's ports are 4747 (server), 4748 (mock) and 4749 (`./dev look`); tests pick free ones.
- **Do not open the source of Sonarr, Radarr, Prowlarr, Bazarr, Scryer, Unarr or guessit.** Most are GPL, and arrtery is MIT. MIT projects are fine; credit them.
- **No real release names, titles from anyone's library, addresses or keys in the repository.** Invent them. `./dev check` looks for some; `check: invented` on a line lets one through.
- `core` and `arrtery` never name a protocol or product. An extension imports `arrtery`, and at most the small packages in `server/shared`, which import `arrtery` and nothing else of ours.
- A change to an API answer changes its file in `contract/`, the server and the app together.

## Writing Python

For tools and the mock server only. Tests are Blood. A program with threads in the background ends with `os._exit` after flushing, and its server has a `handle_error` that does not print through `sys.stderr`: otherwise Python aborts once in a while, and a Mac tells its owner that "Python quit unexpectedly". After a run, `~/Library/Logs/DiagnosticReports` should hold nothing new.

## Writing Blood

Blood is pinned to 0.0.19 and changes daily, so trust `blood guide`, `blood show` and `blood map --sig 'std.x.*'` over memory. `~/.blood` holds the toolchain; `./dev` puts it on the path.

- Rules are pure functions over plain structs with tests beside them (`foo_tests.blood`). Effects go through a `service` in `needs { … }`.
- There are no trait objects. Runtime choice is a `match` in `app` around `provide { Layer(..) }`. A trait method cannot do I/O; a service can.
- `blood check` does not reach code nothing calls. Build the server before believing wiring.
- The server has two entries: `app.main` is what people run, `app.dev.main` is for `./dev` and the tests. Only the second knows of the mock server.
- A blocking C call ignores cancellation and holds a worker. Always pass a timeout. As many such calls as there are processors keep every new task from starting, so what waits often or for long asks C only for what is there, and waits with `std.sys.Poll`, which lets others work (`web.blood` and `tcp.blood` in `server/native`). Blood's own file calls do too. Never call `Web` or anything slow from an HTTP handler; hand it to a task.
- A trap in a handler ends the process. No `v[i]`, unchecked arithmetic or `unwrap` on anything that came from outside: use `get_view`, `?`, `??`. Text is cut with `arrtery.cut`: `text[1..3]` traps when a letter lies across the cut, and `./dev check` refuses it.
- `std.Map` has a predictable hash. Use `std.SecureMap` for keys that strangers choose.
- HTTP defaults cut off slow downloads (30 s) and big answers (16 MiB). `server/app/start.blood` raises both, and `tests/e2e/serving_tests.blood` downloads slowly to prove it.
- An `assert` that fails ends the test's process at once, with no `defer`. In `tests/` say what is wrong with `wrong("a sentence")`, and wait with `eventually`, never with a fixed sleep: [docs/mock-server.md](docs/mock-server.md#writing-an-end-to-end-test).
- One statement a line. Say *why* in comments, in plain words, and only where the code cannot.

## Writing the app

Rune is pinned by revision in `ui/Cargo.toml`. Look at every change in `out/ui/` at phone and desktop size, light and dark, before calling it done.

## Names

Use the standard term for a thing, in code, tests, docs and on screen: "download", "request", "error", "mock server". Never coin a word for something that already has a name. Test names say what is tested; comments say why, in ordinary technical English.

## Words on screen

A screen shows facts and controls. It does not explain itself.

- Use short, specific headings such as "Folders" or "Upcoming releases".
- Facts are labelled values. Each stands in one place.
- A button is a verb, plus only what tells it from the button beside it.
- Keep routine screens concise. An empty state can explain what will appear and how to get started.
- Errors and warnings should say what happened, what is affected and how to recover. Say when arrtery will retry if it knows.
- Keep what cannot be guessed: a format, a limit, where to find a key, a consequence that cannot be undone.

## What people run

The version is in `server/arrtery/web.blood` and nowhere else. [docs/releasing.md](docs/releasing.md) says how a release is made.

## Git

Small commits, imperative subject, the reason in the body when it is not obvious. `main` stays green.

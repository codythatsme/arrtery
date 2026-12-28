# Working on arrtery

## Running the app

- **Start** the installed app and check it responds. Skip builds and tests.
- **[Install](docs/install.md)** from a package or build from source with `./dev build`. Use real connections when the user requests them. For a dry run, start with `--only-look` and confirm the lock.
- **Develop** with `./dev run` and the [mock server](docs/mock-server.md), or `./dev look` for the UI alone. Never use real services or libraries in development or tests. Tests running a release build with an owner must use `Server.stays_home()`.

## Verification

- Check what changed. Use `./dev test "name"` or `./dev e2e -k "name"` for focused tests. Review documentation edits in the diff.
- CI runs `./dev verify`. Run it locally only on request, for [release preparation](docs/releasing.md), or to reproduce a suite failure.
- On shared machines, run heavy jobs one at a time. Use `./dev slot` for manual compiles and `ARRTERY_PARTS=1 BLOOD_JOBS=1` for test runs.

## Code

- Keep real titles, releases, addresses and secrets out of the repo. Use invented examples.
- Never read the source of Sonarr, Radarr, Prowlarr, Bazarr, Scryer, Unarr or guessit.
- Keep products and protocols out of `core` and `arrtery`. Extensions may import only `arrtery` and packages in `server/shared` from this repo.
- Change API responses in `server/`, `ui/app/` and `contract/` together.
- In Blood, keep rules pure and effects in services. Build the server after changing service wiring. Handle untrusted input without traps. Set timeouts on blocking calls and keep slow work out of HTTP handlers.
- Use Python only for tools and mocks. In `tests/`, write Blood tests with `wrong` and `eventually`.
- Make small commits with imperative subjects.

## Words on screen

Use standard terms, short labels and verb-led buttons. Explain how to recover from errors and flag irreversible actions. Review changed screens on phone and desktop in light and dark mode.

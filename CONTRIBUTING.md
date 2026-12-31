# Helping

Good that you are here. A bug that is described well is as welcome as code.

## Something is wrong

[Open an issue](https://github.com/codythatsme/arrtery/issues). Say what you did, what happened, and what you expected. Add the line from **Settings, About** that says which arrtery you have, and whatever has `problem:` in it in the log around that time. arrtery keeps keys and passwords out of its log, but look at it once before you post it: names of your films are in there.

Something that lets somebody in who should not be is not for an issue: see [SECURITY.md](SECURITY.md).

## Something is missing

Open an issue and say what you would like to *do*, before how it should look. Two things decide most of it:

- **Simple first.** Somebody who has never run a server has to get along. What only some people need goes behind *More*, and nothing is asked that a good default could answer.
- **At the edges, extensions.** A new site, client or service is an [extension](docs/extensions.md) and changes nothing else.

When proposing a feature, describe how an agent would discover it, use it and check the result. Expose the same actions through the [CLI](docs/cli.md) and the web app. Add the command, its effect and an example to the [catalogue](ui/cli/catalogue.ts), then run `node ui/cli/generate.ts`. CI checks the generated help and exercises the compiled commands against the [HTTP contract](contract/README.md).

## One command

To build from source on Linux or macOS 15+ (Apple silicon), install Node.js 22.18+, curl, OpenSSL, unzip, xz and Clang. The Linux release build uses Clang 22. Linux also needs the libcurl development headers.

```sh
git clone https://github.com/codythatsme/arrtery.git
cd arrtery
./dev setup
./dev build
./install.sh --from out --start
```

This installs the local build and starts it at <http://localhost:4747>. Omit `--start` to install just the CLI and server.

For development, run `./dev setup` and choose one of the following commands instead of installing.

```sh
./dev run        # server with mock services and a sample library at http://localhost:4747
./dev look       # UI with example data at http://localhost:4749
./dev verify     # run the checks and end-to-end tests together
```

`./dev run` prints the sample folders and credentials. Press Ctrl+C to stop it. `./dev help` lists all commands.

Every pull request runs the checks, builds, unit tests and crash tests on Linux x86-64 and ARM64. To reproduce one Linux job after setup, run `./dev verify` with its name (`checks`, `build`, `program`, `core`, `extensions` or `other`). The website has its own `./dev www ci` check.

CI also requires Apple silicon for native code, filesystem and service changes, installation, updates, dependencies, build tools and release workflows. [The path rules](tools/macos.ts) check both sides of a rename and require a Mac for unknown inputs. Add the `ci:macos` label to request a Mac on the current revision and subsequent pushes. Both required Linux checks include the result of any required Mac run.

One Mac runs all six suites. It can reuse compiled code and test timings from `main` and runs every test again. To reproduce the job, use OpenSSL 3 from Homebrew for the signing tests and run

```sh
BLOOD_NO_VERDICT_CACHE=1 BLOOD_JOBSERVER_SLOTS=12 ./dev verify extensions core other checks program build
```

Before running the tools tests on their own, run `./dev setup ui` and `node ui/build.ts` to generate the bundle licence report.

After a merge, [CD](.github/workflows/cd.yml) always verifies all three platforms and tests those exact builds end to end before publication. It divides the files into four shards using the last successful run’s timings and estimates new files by size. Each shard checks the full file list before it starts.

Each Linux architecture runs the four shards, browser, update and release suites on seven runners. Two Macs run two shards each. A third runs the release, update and browser suites in separate steps. Linux also exercises Docker, systemd, older processors and reverse proxies.

## Working on the project

- **Never against real services.** The [mock server](docs/mock-server.md) plays every indexer, client, media server and site, and can be made to fail in every way they do.
- **Nobody's real names, addresses or keys**, also not in a test. Invent them. `./dev check` looks for some.
- **Do not read the source of Sonarr, Radarr, Prowlarr, Bazarr, Scryer, Unarr or guessit** for this, and say so if you know it well. Most of them are GPL, and arrtery is MIT.

## Working on the frontend

Run `./dev setup ui` to install the pinned npm version and the dependencies in `ui/package-lock.json`. Run `./dev look` for example data or `./dev look --fresh` to start at setup.

TanStack Start builds a static React app. Blood serves the files and owns the API. TanStack Router uses browser history. The build includes the page paths in `files.json` so Blood and the mock server can serve the app at bookmarks and notification links. Put routes in `ui/app/routes` and shared workflows in `ui/app/features`. The build generates the route tree.

- Compose screens from `ui/app/design`. Add primitives, variants, responsive layouts and accessible interactions there. Define visual values in `design/tokens.css` for both themes.
- Open `/design-system` after setup to try the components in either theme. The page is unlisted. Add examples to `ui/app/design/catalogue.tsx` when you change a component. After building the UI, run `node ui/browser.mjs design` for full-page phone and desktop screenshots and open dialogs in `out/ui/`.
- Define request and response schemas under `ui/app/api`. Use the shared TanStack Query hooks for reads, pagination and mutations. The event stream updates the query cache.
- Run `./dev test ui` for API examples and design rules, and `./dev ui` for browser tests and screenshots. Use `./dev check` to check types and formatting.

## Working on the website

The beta site lives in [www](www/README.md). Run `./dev www` to build it with Blood, `./dev www serve` for the local Cloudflare runtime or `./dev www check` to exercise it at phone and desktop sizes. The website and the app share screenshots and the icon.

## Sending it

- One thing at a time, with a test that fails without it.
- Small commits. The first line says what it does, as an order: "Ask for the season pack first". Why is below it, when it is not plain.
- A change to an answer of the API changes its example in [`contract/`](contract/README.md), the server and the app together.
- A screen is looked at on a phone and a desk, light and dark: `./dev ui` leaves pictures of all of them in `out/ui/`.

What you send is under the [MIT licence](LICENSE), like the rest.

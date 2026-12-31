# Helping

Good that you are here. A bug that is described well is as welcome as code.

## Something is wrong

[Open an issue](https://github.com/codythatsme/arrtery/issues). Say what you did, what happened, and what you expected. Add the line from **Settings, About** that says which arrtery you have, and whatever has `problem:` in it in the log around that time. arrtery keeps keys and passwords out of its log, but look at it once before you post it: names of your films are in there.

Something that lets somebody in who should not be is not for an issue: see [SECURITY.md](SECURITY.md).

## Something is missing

Open an issue and say what you would like to *do*, before how it should look. Two things decide most of it:

- **Simple first.** Somebody who has never run a server has to get along. What only some people need goes behind *More*, and nothing is asked that a good default could answer.
- **At the edges, extensions.** A new site, client or service is an [extension](server/extensions/) registered in [the server](server/app/extensions.blood).

When proposing a feature, describe how an agent would discover it, use it and check the result. Expose the same actions through the CLI and the web app. Add the command, its effect and an example to the [catalogue](ui/cli/catalogue.ts), then run `node ui/cli/generate.ts`. CI checks the generated help and exercises the compiled commands against the [HTTP contract](ui/app/api/contract.ts).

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

For development, start with `./dev setup` and `./dev`. Use `./dev COMMAND --help` to explore options. For example, `./dev run` starts the app with sample data and `./dev mock --help` lists the available controls.

## Working on the project

- **Never against real services.** The [mock server](tools/mock/) plays every indexer, client, media server and site, and can be made to fail in every way they do.
- **Nobody's real names, addresses or keys**, also not in a test. Invent them. `./dev check` looks for some.
- **Do not read the source of Sonarr, Radarr, Prowlarr, Bazarr, Scryer, Unarr or guessit** for this, and say so if you know it well. Most of them are GPL, and arrtery is MIT.

The [web app](ui/app/) and [website](www/) build separately. Run `./dev look` to preview the app and `./dev www --help` for website tasks.

## Sending it

- One thing at a time, with a test that fails without it.
- Small commits. The first line says what it does, as an order: "Ask for the season pack first". Why is below it, when it is not plain.
- A change to an answer of the API changes its example in [`contract/`](contract/README.md), the server and the app together.
- A screen is looked at on a phone and a desk, light and dark: `./dev ui` leaves pictures of all of them in `out/ui/`.

What you send is under the [MIT licence](LICENSE), like the rest.

# Helping

Good that you are here. A bug that is described well is as welcome as code.

## Something is wrong

[Open an issue](https://github.com/codythatsme/arrtery/issues). Say what you did, what happened, and what you expected. Add the line from **Settings, About** that says which arrtery you have, and whatever has `problem:` in it in the log around that time. arrtery keeps keys and passwords out of its log, but look at it once before you post it: names of your films are in there.

Something that lets somebody in who should not be is not for an issue: see [SECURITY.md](SECURITY.md).

## Something is missing

Look at the [plan](docs/plan.md) first, and at its known gaps. Then open an issue and say what you would like to *do*, before how it should look. Two things decide most of it:

- **Simple first.** Somebody who has never run a server has to get along. What only some people need goes behind *More choices*, and nothing is asked that a good default could answer.
- **At the edges, extensions.** A new site, client or service is an [extension](docs/extensions.md) and changes nothing else.

## One command

You need macOS 15 or newer on Apple silicon, or Linux, with Python 3.11 or newer, [rustup](https://rustup.rs), Node 22 or newer, and clang 16 or newer.

```sh
./dev setup      # fetches the compilers, by version and checksum, and says what else is missing
./dev run        # everything on http://localhost:4747, with a pretend world around it. Nothing real is ever contacted
./dev verify     # all tests. CI runs exactly this
./dev build      # what people download, in out/
```

`./dev help` has the rest. [AGENTS.md](AGENTS.md) has the rules we work by, for people and for programs that write code. The ones that surprise most:

- **Never against real services.** The [pretend world](docs/world.md) plays every indexer, client, media server and site, and can be made to fail in every way they do.
- **Nobody's real names, addresses or keys**, also not in a test. Invent them. `./dev check` looks for some.
- **Do not read the source of Sonarr, Radarr, Prowlarr, Bazarr, Scryer, Unarr or guessit** for this, and say so if you know it well: [why](docs/adr/0002-mit-and-a-parser-of-our-own.md).

Where to read first: the [glossary](GLOSSARY.md), because the code uses its words exactly, then the [architecture](docs/architecture.md).

## Sending it

- One thing at a time, with a test that fails without it.
- Small commits. The first line says what it does, as an order: "Ask for the season pack first". Why is below it, when it is not plain.
- A change to an answer of the API changes its example in [`contract/`](contract/README.md), the server and the app together.
- A screen is looked at on a phone and a desk, light and dark: `./dev ui` leaves pictures of all of them in `out/ui/`.

What you send is under the [MIT licence](LICENSE), like the rest.

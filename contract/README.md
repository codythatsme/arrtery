# The examples

One example of every answer in [docs/api.md](../docs/api.md). `index.json` says which request gets which file, with the body sent where there is one. A second example of the same request has a `when`.

- The app's tests read every file here into the types it draws from, and write every `body` back out of the types it sends (`ui/app/tests/contract.test.ts`).
- The server's tests prove it writes these shapes.
- The [command catalogue](../ui/cli/catalogue.ts) ties the terminal to these operations. Examples describe request bodies. For conditional and reviewed writes, use fresh [revision and review headers](../docs/api.md#editing-and-reviewing) from the same caller.
- The browser tests and `ui/serve.ts` draw from these files, so an example is also a screen.

Change an example, the server and the app together. Times are around Thursday 24 December 2026, 19:40 UTC.

Every title, person and address here is invented. The posters were drawn for arrtery and are under its licence.

## Reading the shapes

- A missing thing is `null`, never left out. An empty list is `[]`.
- `said` is a sentence for a person. The app shows it as it is, and never decides anything by it.
- `problem` is `null` or `{cause, said, until}`. `cause` is one of `turn`, `supply`, `paused`, `storage`, `login`, `offline`, `setup`, `unclear`, `stopping`, `skipped`.
- A title in a list is always the same five fields: `id`, `kind` (`film` or `show`), `title`, `year`, `poster`. Where people watch something that arrtery does not have, its `id` is 0 and there is no page behind it.
- A title's `status` is that of its most pressing unit: `filing`, `fetching`, `ordered`, `suspect`, `wanted`, `here`, `not_out`, `unwanted`, in that order.

# The examples

[index.json](index.json) pairs requests from the [HTTP contract](../ui/app/api/contract.ts) with responses. A second example of the same request has a `when`.

- The app's tests read every file here into the types it draws from, and write every `body` back out of the types it sends (`ui/app/tests/contract.test.ts`).
- The server's tests prove it writes these shapes.
- The [command catalogue](../ui/cli/catalogue.ts) ties the terminal to these operations. Examples describe request bodies. For conditional and reviewed writes, use fresh [revision and review headers](../tests/support/edits.blood) from the same caller.
- The browser tests and `ui/serve.ts` draw from these files, so an example is also a screen.

Change an example, the server and the app together. Times are around Thursday 24 December 2026, 19:40 UTC.

Every title, person and address here is invented. The posters were drawn for arrtery and are under its licence.

## Pairing a music client

Only the signed-in owner can call `POST /api/clients/code`. Settings keeps the ticket for `POST /api/clients/check` and renders the following plain UTF-8 JSON locally as a QR code. **Copy code** copies exactly the same text, for clients that accept it pasted. The example code is for tests only.

```json
{"type":"arrtery.connect","url":"https://music.example.test:8443/arrtery","code":"0101010101010101010101010101010101010101010101010101010101010101"}
```

Append `/api/clients/pair` to the base URL, keeping any path prefix. POST the code and client name as JSON with `Content-Type: application/json` and `X-Arrtery: 1`. Omit cookies, authorization and Plex credentials. A code works once within two minutes. An inactive code returns 410 `pairing_expired`. With music off, pairing returns 409 `disabled`.

Use the returned key as a bearer token for `GET /api/state?observe=true`. The `music` scope also permits GET on `/api/music`, `/api/music/find` and `/api/music/tracks`, and POST on `/api/music/songs` and `/api/music/albums`. Keep codes and keys out of logs and URLs.

## Reading the shapes

- A missing thing is `null`, never left out. An empty list is `[]`.
- `said` is a sentence for a person. The app shows it as it is, and never decides anything by it.
- `problem` is `null` or `{cause, said, until}`. `cause` is one of `turn`, `supply`, `paused`, `storage`, `login`, `offline`, `setup`, `unclear`, `stopping`, `skipped`.
- A title in a list is always the same five fields: `id`, `kind` (`film` or `show`), `title`, `year`, `poster`. Where people watch something that arrtery does not have, its `id` is 0 and there is no page behind it.
- A title's `status` is that of its most pressing unit: `filing`, `fetching`, `ordered`, `suspect`, `wanted`, `here`, `not_out`, `unwanted`, in that order.

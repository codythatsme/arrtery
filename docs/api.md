# HTTP API

The app uses this and nothing else, so anything the app can do, a script can do. It is not stable before 1.0.

- Everything is under `/api`. Bodies are JSON. Times are seconds since 1970 (UTC); days are `"2026-12-24"`.
- Sign in with a cookie (`POST /api/session`) or a key (`Authorization: Bearer …`).
- Every request that changes something needs the header `X-Arrtery: 1`.
- A failure is `{"error": {"code": "snake_case", "said": "words for a person", "field": "optional"}}` with a fitting status: 400 bad input, 401 not signed in, 403 not allowed, 404, 409 in the way, 422 refused by a rule, 503 a connection is in trouble.
- `contract/` holds one example of every answer. The server's tests prove it writes them; the app's tests prove it reads them. Change them together.

## Starting out

| | | |
|---|---|---|
| `GET` | `/api/state` | `{version, setup: "owner" \| "folders" \| … \| "done", signed_in}`. Open to anyone. |
| `POST` | `/api/setup/owner` | `{name, password}`. Only before there is an owner, and only from a private address. Signs in. |
| `POST` | `/api/setup/step` | `{at}`. Remembers how far setup got. `"done"` ends it. |
| `POST` | `/api/session` | `{name, password}`. Slows down after wrong tries. |
| `DELETE` | `/api/session` | Signs out. |
| `GET POST DELETE` | `/api/keys` | API keys. The key itself is shown once. |

## Settings

| | | |
|---|---|---|
| `GET PUT` | `/api/folders` | `{tv, films}`: a path each, or null. `PUT` answers with what was found: writable, free space, how many videos. |
| `GET` | `/api/browse?path=` | Folders on the server, for picking one. |
| `GET` | `/api/parts` | Everything that can be connected, with its settings form. |
| `GET POST` | `/api/connections` | What is connected. Secrets read back as `{"set": true}`. |
| `PUT DELETE` | `/api/connections/{id}` | A secret left out stays as it was. |
| `POST` | `/api/connections/try` | The same body as `POST`, saved nowhere: `{ok, said, hints}`. |
| `POST` | `/api/connections/door` | `{part}` → `{url, ticket}` to sign in elsewhere; `POST …/door/{ticket}` → `{passed, settings?}`. |
| `GET PUT` | `/api/quality` | `{tv: {look, size}, films: {look, size}, choices}`. `choices` gives GB an hour for each. |
| `GET PUT` | `/api/languages` | `{subtitles: ["en"], sound: null}` |
| `GET PUT` | `/api/advanced` | `{avoid, prefer, most_gb_per_hour, replace_by_itself}` |

## The library

| | | |
|---|---|---|
| `GET` | `/api/find?words=&kind=` | Films and shows that exist, and whether we have them. |
| `GET` | `/api/titles?kind=&words=&status=&sort=&after=` | Cards for the grid. |
| `POST` | `/api/titles` | `{kind, ids, want: "all" \| "new" \| "none"}`. Asks for it. |
| `GET PATCH DELETE` | `/api/titles/{id}` | Everything about one, with seasons and units. `DELETE ?files=keep\|delete`. |
| `POST` | `/api/titles/{id}/want` | `{want: "all" \| "new" \| "none" \| "season" \| "unit", season?, unit?}` |
| `GET` | `/api/posters/{id}` | An image. |
| `GET` | `/api/units/{id}/offers` | Look now, and show everything found with why each was or was not chosen. |
| `POST` | `/api/orders` | `{unit, offer}`: fetch this one. |
| `POST` | `/api/titles/{id}/match` | Settles an unsure match: `{name, units}` or `{name, never: true}`. |

A unit's `status` is one of `unwanted`, `not_out`, `wanted`, `ordered`, `fetching`, `filing`, `here`, `suspect`. With it come `said` (why, in words) and `next_try`.

## What is going on

| | | |
|---|---|---|
| `GET` | `/api/orders` | What is being fetched and what is next, with progress and reasons. |
| `DELETE` | `/api/orders/{id}` | `?then=next\|stop` |
| `GET` | `/api/strays` | Finished things nobody ordered. `POST /api/strays/{id}` `{do: "file" \| "forget"}` |
| `GET` | `/api/wants?state=asked` | Waiting for a yes. |
| `POST` | `/api/wants/{id}` | `{do: "approve" \| "decline", look?, size?}` |
| `GET` | `/api/requesters` `PUT …/{id}` | People who ask: `{approve: "always" \| "ask"}` |
| `GET` | `/api/now` | Who is watching what. |
| `GET` | `/api/plays?who=&title=&after=` | What was watched. |
| `GET` | `/api/overview` | Totals and a daily series for the front page. |
| `GET` | `/api/questions` | What only the owner can say: downloads or files that vanished all at once, or a missing password. |
| `POST` | `/api/questions/{id}` | `{removed: true \| false}` or `{password}` |
| `GET` | `/api/suggestions` | Things to delete or replace. `POST …/{id}` `{do: "yes" \| "no"}` |
| `GET` | `/api/news?after=` | What happened, newest first. |
| `GET` | `/api/health` | Every connection and root, and its snag if it has one. |
| `GET` | `/api/events` | Server-sent events. `changed` with `{what: ["orders", "title:12"]}`: fetch those again. `playing` carries `/api/now`. |

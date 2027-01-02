# TheTVDB for arrtery

A Cloudflare Worker at `https://tvdb.arrtery.app/v4` handles the [TheTVDB extension](../server/extensions/tvdb/tvdb.blood)’s four requests. It exchanges a Worker secret for a session with TheTVDB. Callers send no key or PIN.

## Requests

Only `GET` is accepted, with these parameters in this order.

| Path | Values |
| --- | --- |
| `/v4/search?type=series&query=WORDS` | 1 to 256 characters, percent-encoded |
| `/v4/search/remoteid/ID` | An IMDb ID such as `tt0903747` or a numeric TMDB ID |
| `/v4/series/ID/extended?meta=translations&short=true` | A TheTVDB series ID |
| `/v4/series/ID/episodes/official/eng?page=N` | 0 to 999 |

A `200` answer has TheTVDB's own structure, reduced to the fields arrtery reads. A remote ID answers `{"status":"success","data":[{"series":{"id":81189}}]}`, without its films, episodes and people. A number can also be another site's ID, so compare the series' own `remoteIds` before trusting a match. To use another field, add it to [worker.ts](worker.ts) and publish that before the app needs it. `links.next` in a listing points to this Worker. An empty one marks the last page.

Every other answer is `{"status":"failure","message":"…","data":null}`.

| Status | Meaning |
| --- | --- |
| `400`, `405` | Not one of the requests above |
| `404` | TheTVDB has no such series |
| `429` | Too many requests here or at TheTVDB. Wait for `Retry-After` seconds |
| `502` | TheTVDB is unavailable, refused the key or sent something unexpected |

## Limits

- Cloudflare keeps answers for an hour and a `404` for five minutes. Cached answers don't run the Worker. Each release starts with an empty cache.
- Listings of more than one page are never cached. Pages from different times could disagree on the number of episodes.
- One address, or one IPv6 `/64`, can make 240 uncached requests a minute. All callers together can make 600 in each Cloudflare location. Cloudflare counts approximately, so these protect the key from abuse and are not an exact quota.
- One login is shared within a Worker instance and renewed when TheTVDB rejects it.

Searches can reveal what somebody watches. The Worker logs nothing. Keep invocation logs off on the parent Worker, because they include the address of each request.

## Develop

Use the Node version in the [workflow](../.github/workflows/tvdb.yml).

```sh
npm ci --ignore-scripts
npm test
```

The tests run the Worker in Cloudflare's runtime against a local stand-in for TheTVDB, then rehearse a release against a simulated Cloudflare API. They need no account, key or network.

## Publish

The workflow publishes each change on `main` as a new version of the `arrtery-tvdb` Worker, then asks the live Worker for each kind of answer. Pull requests only run the tests.

The [TVDB infrastructure stack](../infra/tvdb.ts) manages the Worker, its custom domain and the `tvdb-production` GitHub environment. [Provision the stack](../infra/README.md#plan-and-apply) before the first deployment so GitHub uses the protected environment. Only `main` can deploy to it. It holds three values.

| Name | Kind | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Account that owns the Worker |
| `CLOUDFLARE_API_TOKEN` | Secret | Individual Workers Editor scoped to `arrtery-tvdb` |
| `TVDB_API_KEY` | Secret | TheTVDB v4 key that needs no subscriber PIN |

To rotate the API key, update it in Bloodpact, [send it to GitHub](../infra/README.md#secrets) and run the workflow on `main`.

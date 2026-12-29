# One arrtery command for the whole app

**Proposal for implementation · 29 December 2026.** The commands below describe the proposed interface. For commands that work today, see [Installation](install.md#commands).

Ship the client in the same `arrtery` executable as the server. Every action available in the app gets a named command, a way to discover its inputs and a result a script can check. A feature is ready when a person in a browser and an agent at a terminal can complete the same task with the same authority.

[See the help screens](#discovery) · [Find a command](cli-commands.md) · [Findings from 20 reviews](cli-research.md) · [Implementation plan](#implementation-contract)

## What works today

An agent can already change settings through the [HTTP API](api.md#settings). For example, it can read `GET /api/quality`, change the film resolution and send `PUT /api/quality` with both film and TV choices. It needs a signed-in owner session or a full-access key and the `X-Arrtery: 1` header on writes. A read-only key cannot read those settings. Nobody needs to edit SQLite or a configuration file.

The [installed command](../server/app/commands.blood) starts the server and handles checks, local copies, recovery, services and version information. A script currently has to know the HTTP details, including which missing fields a save would erase. The CLI should take care of that.

## One ordinary change

“Make films 4K. Keep the film size preset and all the TV settings.”

```console
$ arrtery settings quality show
Films  1080p  best
TV     1080p  standard
No exclusions. No titles on hold.

$ arrtery settings quality set --films-resolution 4k --preview
Server  http://127.0.0.1:4747
Films   1080p → 4k, still best. Estimate 14 → 28 GB per hour.
No other settings change. Revision q17.

$ arrtery settings quality set --films-resolution 4k --if-revision q17
Server  http://127.0.0.1:4747
Saved. Films 4k, best. TV 1080p, standard.
```

That last command also works on its own without `--if-revision`. The client reads the current settings, changes one field and saves conditionally. Passing a revision pins the change to the version the caller inspected. After a conflict, point to the command that reads the new state and let the caller decide again.

## Discovery

Bare `arrtery` and `arrtery --help` print this screen offline and exit successfully. Starting a server is always explicit.

```text
arrtery   Find, organise and manage films and shows

Usage     arrtery <command> [options]

Start     status                 Check sign-in, setup and dry run
          serve                  Start the server
          login, logout, setup   Connect or finish setup

Browse    overview, search, titles, tags, watching
Manage    downloads, subtitles, suggestions, requests, questions, recognition
Settings  settings, connections, people, owner, keys
Inspect   health, news, events, licences
Local     check, backup, restore, service, version

Try       arrtery titles list --status missing
          arrtery help --search subtitles
More      arrtery <command> --help     arrtery --help-all
Agents    Add --json to a command or its help
```

1. **Find a task.** Keep the first screen under 20 lines at 80 columns. `arrtery help --search "replace disk"` searches command names, descriptions and UI labels. Results give canonical paths. `--help-all` lists every path and synopsis, grouped by task.
2. **Narrow it down.** A group with no verb shows its children. `arrtery settings` also points to related commands for all the sections in [Settings](../ui/app/features/settings.tsx), including API keys and people. `arrtery help settings quality` and `arrtery settings quality --help` agree. A typo can suggest a command but can never run it.
3. **Inspect one action.** Leaf help gives the exact syntax, accepted values, defaults, effects, access, conflicts, examples and how to check the outcome. `--help --json` returns the same information as data. No help invocation contacts a server, opens the database, reads credentials or consumes stdin.
4. **Ask for live choices.** `arrtery connections types --role downloader` lists what this server offers. `arrtery connections fields sabnzbd --json` returns that form alone. Likewise `settings quality show --json` includes choices, estimates and holds. Label commands which contact external sites or spend quota.

For example, `arrtery settings` gives a small index. Each related task has a single command path even when it is also linked from Settings.

```text
arrtery settings <section> <action>

Library    folders, quality, languages, advanced
Server     address, dry-run, backups, updates
Appearance theme

Also in Settings
  Connections   arrtery connections      API keys   arrtery keys
  Tags          arrtery tags             Password   arrtery owner password
  People        arrtery people           About      arrtery status

Try        arrtery settings quality --help
```

One more step, `arrtery settings quality set --help`, gives the exact choices.

```text
arrtery settings quality set [options]

Change only the fields you name. Requires an owner session or full key.

  --films-resolution RES    sd, 720p, 1080p, 4k
  --films-size SIZE         small, standard, best
  --tv-resolution RES       Same choices as films
  --tv-size SIZE            Same choices as films
  --exclude-full-disc BOOL  true or false
  --exclude-remux BOOL      true or false
  --exclude-3d BOOL         true or false
  --resume-scores N         Resume exactly N score holds. Requires review.
  --preview                 Show effects without saving
  --if-revision REV         Save only against the inspected version
  --confirm REVIEW          Accept the reviewed effects

Example   arrtery settings quality set --films-resolution 4k
Check     arrtery settings quality show
More      --input FILE, --server URL, --timeout SECONDS, --json, --no-input
Access    --key-fd N or --key-file FILE, otherwise the saved session
```

### Machine help

Each step is available through `--json` in the same [result format](#output-and-recovery). A caller can stop as soon as it has the information it needs.

| Command after `arrtery` | Contents of `data` |
|---|---|
| `--help --json` | `groups` with short descriptions and top-level command paths. |
| `settings --help --json` | `path`, `summary`, immediate `children` and `related` paths. |
| `help --search "replace disk" --json` | `matches` with `path` and `summary`. For example, `["settings","folders","set"]`. No matches returns an empty list. |
| `settings quality set --help --json` | `path`, `summary`, `access`, `effects`, `review`, `arguments`, `options`, `input_schema`, `output_schema`, `examples`, `errors` and `related`. |
| `--help-all --json` | `commands` with each path, synopsis and summary. Fetch schemas only for the actions of interest. |

Use arrays of words for paths and complete argv arrays for examples. Use JSON Schema for inputs and for the complete machine result. Declare repeatable fields, mutually exclusive choices, secret inputs, conditional rules and any command that supplies live options. The help for `connections test` points to `connections fields PART --json`, so a new extension can describe itself without a CLI release.

## Rules an agent can rely on

- Use plural nouns for collections, `list` to browse and `show ID` for one item. A singleton uses `show` and `set`. A specific verb such as `approve` or `match` explains a decision better than `update`. The [command map](cli-commands.md) is the complete vocabulary.
- Search by words, act by ID. Use `film tmdb:9000041` for a catalogue identity and a local ID for a library record. Always include the kind and usable IDs in search results. Keep string IDs, including download and question IDs, intact. Reject missing, ambiguous or wrong-kind targets. Never select the first match.
- Long options use kebab case. Common options work before or after the command path. A toggle that can go either way takes `true` or `false`. Reject unknown options, repeated scalar options and mutually exclusive choices before any write. Repeat a list flag for each value. Use `--` before a positional value starting with a dash.
- `--input FILE` or `--input -` supplies one JSON object matching that leaf’s `input_schema`, including its positionals. It replaces public operands and data flags. Transport, output, review and secret descriptor flags stay separate. Reject duplicate keys, extra fields and conflicting sources. Limit bytes and nesting before parsing. Respect the endpoint’s encoded body limit and never split an atomic operation.
- Omitted means unchanged on edits. Use the documented clear, reset or inherit option to remove a value. Lists replace the named list in order. An explicit empty list can differ from inheritance. Reject an empty edit. Validate first, then perform one write per operation.

For example, `arrtery settings quality set --input -` accepts `{"films":{"resolution":"4k"}}`. It has exactly the effect of `--films-resolution 4k`. The client constructs the complete update from the current form. It keeps `tv`, `films.size` and `exclude`, sends `resume_scores: 0` unless requested, and leaves the read-only `choices` and `holds` out. See the [quality example](../contract/quality.json).

### Three more examples

```sh
arrtery search "Grandmother Versus the Moon" --kind film --wait --json
arrtery titles lookup film tmdb:9000041
arrtery titles add film tmdb:9000041 --monitor all --json
arrtery titles show 31

arrtery requests list --state asked --json
arrtery requests approve 69 --only latest
arrtery requests list --state approved --json

arrtery connections fields sabnzbd --json
arrtery connections test --id 3 category=evenings --json
arrtery connections set 3 --tested cx7
arrtery connections show 3 --json
```

Use the actual ID returned by each step. The examples use [invented data](../contract/README.md). A successful add records the request. The download can still be waiting. The last example uses `data.test.id` from a successful test. As in the [web form](../ui/app/features/connections.tsx#L196-L214), changing connection fields requires another test. Saving uses the tested form without sending another test message.

## Target and access

`--server URL` wins over `ARRTERY_SERVER`. Otherwise use HTTP on `127.0.0.1` and `ARRTERY_PORT` (default 4747). Outside loopback, require HTTPS and verify the certificate. Reject credentials, query strings and fragments in server URLs. Keep an explicit proxy path prefix. Never follow a redirect or try another server on failure. The listen address and the notification address are separate settings.

`arrtery status --json` reports the resolved target, server version, setup step, signed-in state, access and dry run. A signed-out public status is a successful result. A supplied credential that the server rejects is a sign-in error. If the server is down, name the target and suggest checking the service. Client commands never start a server or open its data directory.

| Caller | What it can do |
|---|---|
| Signed out | Inspect public state, claim an unowned server during its first hour, sign in. |
| Read-only key | Read the [server’s allowlist](../server/app/serve.blood#L151-L159), including viewing history, library, health and events, with the same redactions. Most settings and catalogue searches are closed. |
| Full key | Manage settings and keys, make requests and perform library operations, including deleting files. It cannot import during setup, change the owner password or install an update. |
| Owner session | All web operations. Password changes also require the current password. Provider sign-in may still need the person’s consent. |
| Local operating-system user | Run host commands under the existing file ownership, locking and service rules. Local file access never becomes a web credential. |

### Secrets and sign-in

- `arrtery login Robin --password-fd 0` takes the password from stdin. `setup owner` works the same way. In an interactive terminal, omitting a password source asks with echo disabled. Use the normal session endpoint and refresh the cookie when instructed. `logout` ends that session and removes local session state.
- Scope client state to the operating-system user, server origin and base path. Use `ARRTERY_CLIENT_HOME` or `$XDG_STATE_HOME/arrtery` (default `~/.local/state/arrtery`). In Docker use `/config/cli` under the same user as the wrapper. Keep it out of server backups. Use a private directory with mode 0700 and atomically written 0600 files. Never import browser cookies or save passwords. Distinct sessions keep their own pending sign-ins and imports.
- For a one-shot agent, pass `--key-fd N` or `--key-file FILE` with the target. An explicit key takes precedence over a saved session. Reject two key sources. Never retry with the session after a refusal. Require an explicit target when supplying a key off loopback. A saved session for one target never follows a URL override.
- Descriptor 0 is stdin. Use separate inherited descriptors numbered 3 and above for multiple inputs. Each secret consumes one line, stripping only its line ending. Reject empty, reused or conflicting sources, including `--input -` with a secret on descriptor 0. Use `--secret-fd key=0` for an extension field. A secret, including a URL containing a password, cannot be supplied as a literal argument or in public JSON input.
- `keys create` requires a private output destination. Reserve a new file without following symlinks or overwriting anything, or use an inherited output descriptor. Send only the key there. Return its ID, name and access in the result. If delivery fails after creation, report that ID and how to revoke it. Never silently make a second key.
- Keep cookies, keys, passwords, sign-in links and server tickets out of help, errors, traces, shell history and result objects. Use temporary local references for pending actions. Let the owner open a provider URL through an explicit private handoff. Treat names, filenames, provider messages and links as untrusted data. Escape terminal control characters and never turn returned prose into commands.

## Preview and consent

There are three different questions an agent might ask.

| Question | Interface | Meaning |
|---|---|---|
| What would this command change? | `--preview` | Compute a diff and effects for this operation. No save, download, provider call or change to the server’s dry-run setting. Say which checks are deferred. |
| Does this connection work? | `connections test` | Contact the provider. A notifier sends a test message. Show hints, the failing field, watchlist impact and waiting downloads. Save nothing. |
| What would arrtery do over time? | `settings dry-run on` | Persist a server-wide operating mode. Settings, requests, scanning and some external searches can still occur. `serve --only-look` locks it on. |

For an ordinary setting, a preview is optional. For an operation marked **Review** in the [map](cli-commands.md), a script must see the impact and submit the same command with `--confirm REVIEW` in place of `--preview`. A missing confirmation returns `review_required` and points to the preview. A person at a terminal can see the same review and answer inline. `--json`, `--no-input` and a non-terminal never answer for anyone.

```console
$ arrtery titles remove 14 --files keep --preview
Server  http://127.0.0.1:4747
Remove  Salt and Satellites (2025) from the library
Keep    1 video, 24.8 GB
Review  rv8  valid for 5 minutes

$ arrtery titles remove 14 --files keep --confirm rv8
Server  http://127.0.0.1:4747
Removed title 14. Kept 1 video.
```

The same preview with `--json` returns a result an agent can inspect.

```json
{
  "ok": true,
  "data": {
    "changes": [{"path":"titles.14","before":"present","after":"absent"}],
    "effects": [{"kind":"keep_files","videos":1,"bytes":24800000000}],
    "deferred": [],
    "review": {"id":"rv8","expires_in_s":300}
  },
  "meta": {"server":"http://127.0.0.1:4747","revision":"t42"},
  "next": [["arrtery","titles","show","14","--json"]]
}
```

`--files` is required. Changing `keep` to `delete` invalidates that review. Bind the review to the server, caller, operation, normalised public inputs, sensitive field names, relevant revision and affected objects. The CLI returns a temporary local ID for the review. It carries no authority. Check permissions, dry run, current effects and the reference again at commit. A changed set of files, a different target or an expired review needs a new preview. Report partial file operations honestly if a disk fails.

An ordinary preview has `review: null`. A preview can authenticate but consumes no new passwords or connection secrets and creates no output files. Only name the fields being supplied. Recheck their values and destinations on submission. Refuse a material effect the caller has not seen. There is no blanket force switch.

## Output and recovery

**Text** favours short rows with IDs, units and the next useful command. Show the resolved target on previews and changes. Standard output holds results. Errors, prompts and progress go to standard error. Disable colour and progress when redirected. `--no-input` disables every prompt. Missing required input in this mode is an error. A group or help command is always read-only.

**`--json`** implies `--no-input` and writes exactly one UTF-8 JSON object plus a newline on stdout, even on a usage or server error. No banners, colour or progress. Preserve API field names, empty arrays, explicit nulls, IDs and units in `data`, except for the private handoffs described above. `meta` identifies the target and carries a revision when applicable. Offline help uses `meta: {}`.

`next` holds read-only argv arrays generated from the command table. Include `--server` for a non-default target. The caller must keep the same target and supply its own credentials again. Never execute these suggestions automatically. Here are complete results for adding a title and encountering a conflicting settings change.

```json
{"ok":true,"data":{"id":31},"meta":{"server":"http://127.0.0.1:4747"},"next":[["arrtery","titles","show","31","--json"]]}
```

```json
{"ok":false,"error":{"code":"changed","said":"Quality changed. Review it again.","field":null,"status":409,"retry_after_s":null},"meta":{"server":"http://127.0.0.1:4747"},"next":[["arrtery","settings","quality","show","--json"]]}
```

Use `ok` to discriminate `data` from `error`. Keep the server’s `code`, `said` and `field`. Set `status` to null for a local error and convert `Retry-After` to seconds when supplied. Keep structured details such as connection hints under `error.details`. Branch on codes, never on sentences. A failed connection test is a failure even when HTTP returned 200. Listing health succeeds when it reports a problem. `health --check` fails when there is a problem.

| Exit | Meaning | Next step |
|---|---|---|
| 0 | Command succeeded | Check the result for work still pending. |
| 1 | Operation failed, check failed or unexpected response | Inspect the error and details. |
| 2 | Invalid invocation or input format | Read leaf help. |
| 3 | Signed out or incorrect credentials | Request the appropriate login. |
| 4 | Forbidden, wrong access or locked mode | Respect the refusal. Inspect access or dry run. |
| 5 | Missing or expired item | List or search again. |
| 6 | Conflict, stale revision or review required | Read current state or preview the action. |
| 7 | Domain validation failed | Correct the named field or choice. |
| 8 | Rate limit, unavailable server or wait deadline | Honour the retry delay. Resume observation. |
| 9 | Write outcome unknown or partially applied | Reconcile with a read before deciding what to do. |
| 130 | Interrupted locally | Check the server if a write was sent. |

Specific codes take precedence over HTTP status. For example `fixed` and a blocked `dry_run` are refusals, `gone` asks for fresh results, and `say_again` asks for fresh input. Use `test_failed` for an unsuccessful connection test. Never turn off dry run or switch to stronger credentials to recover automatically.

Distinguish a failure to connect (`unavailable`, 8), a timeout after acceptance (`wait_timeout`, 8) and a lost answer to a write (`outcome_unknown`, 9). Include the last observation and any accepted ID in `error.details`. After losing the answer to `keys create`, list key metadata and identify any orphaned key before trying again. Report `partial` and exit 9 if only some effects completed.

### Lists, long-running work and files

- Return one server page by default. For `titles list`, `watching list` and `news`, keep `data.next` as the opaque cursor and pass it back with `--after` and the same filters. Keep counts, `more` and `looking` visible. A text summary that omits rows says how many. JSON returns the full requested page. Offer `--section` where the map describes a large detail view.
- A command returns the observed state or acknowledgement promptly. On leaves offering `--wait`, wait for the predicate named in help. Use a 30-second default deadline for finite calls and waits. `--timeout SECONDS` sets a positive total budget. Wait through relevant [events](api.md#what-is-going-on) and bounded re-reads. Poll only the documented status operation where necessary. On timeout return the last state, any accepted ID and a safe resume command. Never resubmit the action.
- `events --jsonl` emits one object per event, with `type` and `data`. Pass through `changed` and `playing`, ignore heartbeats and emit `gap` after a disconnect. A change names things to fetch again. A gap requires a fresh snapshot. Reconnect with bounded backoff and stop on revoked access. `--count N` or `--timeout SECONDS` bounds the stream. `--json` is for finite one-shot commands. No watch starts implicitly.
- Interrupting observation stops the client. Only an explicit cancellation command changes the server job. A restart during an update is expected. Reconnect to the same target and verify the requested version or report the failure. A lost write response is never a reason to repeat a POST.
- Use `--out FILE` for poster bytes. Verify the response and publish a complete file without overwriting an existing one. In JSON mode return metadata. Reserve stdout for results. `--out -` is available only for non-secret file content without JSON.

## Implementation contract

### Keep the server in charge

Use the existing [Blood entry point](../server/app/start.blood) and [command types](../server/app/commands.blood). Dispatch help before opening state. Keep local administration explicit, reject client targeting options on it, and never accept server startup flags on client commands. The client encodes paths and queries once, sends JSON and `X-Arrtery: 1` on mutations, handles session renewal and enforces response size and time bounds. The [buffered HTTP interface](../server/arrtery/web.blood) can handle finite calls with redirects disabled. Events need a streaming reader with a bounded frame size and idle timeout.

Keep selection, permissions, checks, storage and effects in the existing server services. Do not create a CLI database writer for web operations. Implement these **proposed additions** with the server, [web types](../ui/app/api/contract.ts) and [contract examples](../contract/README.md) together.

1. **Status.** Return explicit access (`anonymous`, `read_only`, `full`, `owner`) on `GET /api/state`. Use `GET /api/state?observe=true` for CLI reads so a session’s status check cannot change the inferred notification address through [`note_address`](../server/app/serve.blood#L114-L119). No guessing privileges from missing build fields.
2. **Safe edits.** Supply an opaque revision with each editable form, relevant item and ordered collection. On replacement writes, both clients submit the inspected revision in `X-Arrtery-Revision`. Check it atomically with the write. Return `409 changed` on mismatch and the new revision on success. Cover actual editable state including secret changes, excluding volatile observations such as free space. Missing required revisions fail closed. Use typed projections to construct complete PUT bodies. Never copy an entire GET response back.
3. **Reviews.** Add `POST /api/reviews` for a closed set of previewable operations. Check the underlying operation’s permissions before disclosing anything. Take a typed operation ID and its public arguments. Compute the diff, affected objects, deferred checks and revision with the same rules used on save. Return a reference where required. Bound the number per caller, expire them after five minutes and accept each once. Send the server reference as `X-Arrtery-Review` on the ordinary mutation. The web confirmation and CLI use the same review. Keep secrets out of review storage. A review never dispatches an arbitrary request.
4. **Tested connections.** Extend `POST /api/connections/try` to return a private reference on success. Keep the exact tested form only in bounded server memory for five minutes, scoped to the caller, part, target ID and revision. On add or edit both clients submit `{test, name?, begin?}`. Reject expired, changed or mismatched results. Clear the form after save, expiry or loss of access. Never persist test credentials to client state. This makes the [web form’s save rule](../ui/app/features/connections.tsx#L245-L252) enforceable without repeating a live test.
5. **Appearance.** Move the [browser’s theme choice](../ui/app/design/layout.tsx#L8-L26) into an authenticated preference. Preserve per-browser control with a non-secret browser ID, a shared default and an explicit override. A change event refreshes open clients. See [web-only actions](cli-commands.md#beyond-the-json-client).

### Ship and keep parity

The [installer](../install.sh) already links the executable in `~/.local/bin` or `/usr/local/bin`. Keep one binary, available from any directory. Report the exact PATH fix when needed. The [image](../docker/Dockerfile) should keep its entry point and set `CMD ["serve"]`. `docker exec arrtery arrtery status --json` must reach the same client. A container cannot install a command on its host, so offer the same packaged executable to remote users without requiring a local service.

Change startup everywhere together, including [systemd and launchd](../server/app/service.blood), Docker examples with command overrides, installer messages, development launchers, restart arguments, tests and documentation. Keep the local health probe `arrtery check --alive`. Test that help never binds a port and that `serve --only-look` reports a fixed dry run.

1. **Prove one complete path.** Ship the parser, help projections, authentication, targeting and results in the development build. Implement quality from inspection through a conditional write. Test a simultaneous edit from the browser.
2. **Cover the map.** Complete setup, private handoffs, connections and preferences, then library, activity, people, history and maintenance. Each addition gets success, refusal and recovery examples. Treat this as implementation order. The release criterion is the entire map.
3. **Make gaps fail CI.** Define one typed command catalogue with path, syntax, access, effect, review rule, redaction, request mapping, response type and examples. Generate help, machine descriptions, completions and the command reference from it. Compare operation IDs against the registered server routes and UI reads, writes, query choices and action variants. Fail on an unmapped settings section, an unclaimed variant such as one of the five import actions, or a flag missing from help. Include event, image and static-file tests. A raw HTTP call or a manually maintained count cannot satisfy this check.
4. **Exercise both directions.** Run the installed command against the mock server from an unrelated directory with no TTY. Verify CLI changes in the UI and UI changes through the CLI, including an unknown extension, conflicting edits, a dropped connection, denied access, locked dry run and expired reviews. Parse every advertised example and result. Assert that private test values never appear on either output stream. Use Blood tests and the existing browser harness, with [mock services](mock-server.md) only.

The release test is practical. Given just the executable and appropriate access, an agent must be able to discover a task, see exactly what it will affect, do it, verify it and recover from an error without reading this document.

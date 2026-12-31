# The arrtery CLI

The [installer](install.md#commands) puts one `arrtery` executable on your machine. Use it to run the server, manage an existing installation, or give an agent the same actions as the web app. Ordinary commands use the [HTTP API](api.md) and leave the database to the server.

[Command reference](cli-reference.md) · [Map from the web API](cli-commands.md) · [Design research](cli-research.md)

## Start here

```sh
arrtery                               # offline help
arrtery start                         # start now and at login
arrtery status --json                 # inspect the local server
arrtery status --server https://media.example --json
```

`arrtery start` registers a login service for your account and prints the local URL when the server responds. Run `arrtery service status` to inspect it or `arrtery service remove` to stop it and disable login startup.

Use `arrtery serve` to run in the foreground. Both commands accept `--only-look` to lock [dry run](install.md#beside-other-programs) on. In Docker the default command starts the server. Use `docker exec arrtery arrtery status --json` for a second command.

On an unclaimed installation run `arrtery setup owner Robin` within the first hour. On an existing one use `arrtery login Robin`. Both prompt privately in a terminal. They save a session for the selected server. `arrtery logout` ends that session.

## One ordinary change

To make films 4K while keeping the size preset, TV choices and exclusions, inspect just the relevant settings.

```sh
arrtery settings quality show --json
arrtery settings quality set --films-resolution 4k --preview --json
```

Check `data.changes`, `data.effects` and `data.deferred` in the preview. Copy `meta.revision` into the next command to require that exact starting point. Here and below, uppercase words stand for values from your own results.

```sh
arrtery settings quality set --films-resolution 4k --if-revision REVISION --json
arrtery settings quality show --json
```

Without `--if-revision` the client reads the current form immediately before editing. It always sends the inspected revision on replacement writes. If somebody saves in between, the command exits 6 with `changed`. Read the new state and decide again. A browser draft uses the same check.

For an agent that already has a JSON object, the following has the same effect as `--films-resolution 4k`.

```sh
printf '%s\n' '{"films":{"resolution":"4k"}}' | arrtery settings quality set --input - --json
```

## Discovery

```text
arrtery   Find, organise and manage films and shows

Usage     arrtery <command> [options]

Start     start                  Run in the background and at login
          serve                  Run in the foreground
          status                 Check sign-in, setup and dry run
          login, logout, setup   Connect or finish setup

Browse    overview, search, titles, tags, watching
Manage    downloads, subtitles, suggestions, requests, questions, recognition
Settings  settings, connections, people, owner, keys
Inspect   health, news, events, licences
Local     check, backup, restore, service, version, completion

Try       arrtery titles list --status missing
          arrtery help --search subtitles
More      arrtery <command> --help     arrtery --help-all
Agents    Add --json to a command or its help
```

| To find | Run |
|---|---|
| A task by keyword | `arrtery help --search "replace disk"` |
| Every path and synopsis | `arrtery --help-all --json` |
| Where a web setting lives | `arrtery settings` |
| Actions in one section | `arrtery settings quality` |
| A command’s flags and example | `arrtery settings quality set --help` |
| Its arguments, constraints, input and output schemas | `arrtery settings quality set --help --json` |
| Available extensions on this server | `arrtery connections types --role downloader --json` |
| One extension’s fields and choices | `arrtery connections fields sabnzbd --json` |

Help works offline, including before sign-in. It never reads stdin or opens a credential file. Live choices require access to the selected server. A new extension describes itself through `connections fields`.

### Shell completion

Load the matching script in your shell. Zsh needs its completion system initialized first.

```sh
# Bash
source <(arrtery completion bash)
# Zsh, after compinit
source <(arrtery completion zsh)
# Fish
arrtery completion fish | source
```

The scripts only request offline candidates. For example, `arrtery completion suggest -- titles remove 14 --files` lists `keep`, `bin` and `delete`.

### Arguments and input

- Use `list` to browse a collection and `show ID` for one item. A single form has `show` and `set`. Run a group without an action for its children.
- Repeat a list option once per item. Lists replace the named list in order. Use `true` or `false` for a two-way setting. A switch such as `--wait` takes no value.
- Omit an edit field to leave it alone. Use explicit clear or inherit options. For example, `titles languages 31 --no-subtitles` selects none and `titles languages 31 --inherit` restores the library preference.
- Use `--` before a positional value beginning with a dash. Preserve IDs and cursors exactly as returned.
- Where offered, `--input FILE` or `--input -` replaces public arguments and data flags with one object matching `data.input_schema` from help. Keep connection, secret, output and confirmation options separate. Duplicate keys, unknown fields and conflicting sources are errors. Input is limited to 1 MiB and 20 levels of nesting. A single HTTP mutation has a 65,536-byte body limit.
- `--json`, `--no-input` and non-interactive input disable prompts. Use `--jsonl` on `events`.

## Target and access

`--server URL` wins over `ARRTERY_SERVER`. The default is `http://127.0.0.1:4747` with the port taken from `ARRTERY_PORT` when set. An explicit reverse proxy path is preserved. Use HTTPS outside loopback. Certificates are checked. Credentials, query strings, fragments, redirects and fallback targets are refused. The address for notifications is a separate preference.

| Access from `status` | Authority |
|---|---|
| `anonymous` | Inspect public state, sign in, or claim a new server during its first hour. |
| `read_only` | Read the [allowlist](api.md#looking-from-outside), including library, viewing history, health and events, with the same redactions as HTTP. |
| `full` | Change settings, manage keys and perform library operations, including deleting files. |
| `owner` | All web operations, including setup imports, changing the owner password and installing updates. |

Signed-out public status succeeds. A supplied credential that the server rejects is an error. Local commands such as `backup`, `restore`, `owner reset` and `service install` use operating-system permissions on this machine. They reject remote targeting flags. For local maintenance with a remote `ARRTERY_SERVER`, specify `--home DIR`. See [recovery](backup.md).

### Secrets and sign-in

- For unattended login use `arrtery login Robin --password-fd 0 --json` with a private input stream. `setup owner` accepts the same option. To change a password use `owner password` with separate `--password-fd` and `--new-password-fd` descriptors.
- For a single call use `--key-file FILE` or `--key-fd N`. A supplied key takes precedence over the session. An explicit `--server` is required to send a key outside loopback. A refusal never falls back to another credential.
- Use descriptor 0 for stdin, or inherited descriptors numbered 3 and above. Each input consumes one line. Use a different descriptor for each secret, and keep stdin free when using `--input -`. Keep credentials out of arguments, URLs, public input and logs.
- `arrtery keys create Monitor --access read-only --out FILE` creates a new private file. `--out-fd N` accepts a writable inherited descriptor. For descriptor output use a separate pipe, socket or private regular file. Standard streams and terminal devices are refused. The result gives the ID, name and access. The key only goes to the private destination. Grant `full` only after reviewing the effects.
- Client state lives in `ARRTERY_CLIENT_HOME`, otherwise `$XDG_STATE_HOME/arrtery` or `~/.local/state/arrtery`. Docker uses `/config/cli`. Use a private directory owned by this user (0700) with private files (0600). Session files are scoped to the server and base path. Pending references are also scoped to the login. Database backups exclude client state.

## Preview and consent

| Command | What happens |
|---|---|
| `--preview` | Show the proposed changes, affected objects and deferred checks. No provider calls, file deletions or settings writes. |
| `connections test` | Contact the provider. A notifier can send a test message. Keep the tested form briefly for saving. |
| `settings dry-run on` | Change the running server’s mode. It can still save settings, scan and search. |

A preview has `data.review: null` when the change needs no confirmation. Otherwise the server returns a five-minute, single-use review. A person in a terminal can inspect the impact and answer inline. An agent needs the specific ID from `data.review.id`.

```sh
arrtery titles remove 14 --files keep --preview --json
arrtery titles remove 14 --files keep --confirm REVIEW --json
arrtery titles list --json
```

Check the title, files and any irreversible effects before accepting. Switching `keep` to `delete` requires a new preview. So does a changed set of files, another target or an expired review. The client keeps the private server receipt locally. The server rechecks permission, inputs, revision and effects at submission. A missing approval returns `review_required`. There is no blanket approval flag.

## Workflows

### Connect a service

```sh
arrtery connections list --json
arrtery connections fields sabnzbd --json
arrtery connections test --id 3 category=evenings --json
arrtery connections set 3 --tested TEST --preview --json
```

Use `data.test.id` for `TEST`. If the preview needs approval, run `arrtery connections set 3 --tested TEST --confirm REVIEW --json`. Otherwise omit `--preview`. Check with `arrtery connections show 3 --json`. Only the tested form can be saved. A changed field requires another test. A successful save consumes the test without sending another test message.

For a new connection use `connections test --part PART`, then `connections add PART --tested TEST`. Secret fields use `--secret-fd FIELD=N`. Provider consent uses `connections sign-in PART --url-out FILE` or an explicit `--open` in a terminal. Poll with `connections poll REF --wait`. If several servers are offered, pass the chosen ID with `--choice ID` and `--sign-in REF` to the test.

### Import during setup

```sh
arrtery setup import find sonarr --wait --json
arrtery setup import read sonarr --address URL --secret-fd key=0 --wait --json
arrtery setup import show REF --section titles --page 1 --json
arrtery setup import show REF --section quality --json
arrtery setup import draft REF --out choices.json
arrtery settings dry-run on --json
arrtery setup import apply --input choices.json --preview --json
```

Use the reference from `read`. Edit the [choices document](cli-commands.md#import-from-another-app) before previewing. Select the local library folders first. Confirm with the exact choices and supply any required link credentials separately. Applying consumes all previews for this session and leaves dry run on. Use `setup import list` to find pending references.

### Find a title and follow it

```sh
arrtery search "Grandmother Versus the Moon" --kind film --wait --json
arrtery titles lookup film tmdb:9000041 --json
arrtery titles add film tmdb:9000041 --monitor all --json
arrtery titles show 31 --json
arrtery downloads list --json
```

The example IDs are [invented](../contract/README.md). Use the actual catalogue identity and returned title ID. An accepted request can still be waiting for a release. Pass a returned cursor as `--after` with the same filters for the next page.

## Output and recovery

A finite `--json` invocation emits a single object on stdout. On success it includes `ok: true` and `data`. On failure it includes `ok: false` and `error`. In both cases `meta` contains the target and revision when applicable. `next` contains suggested inspection commands as argv arrays. Check their arguments and supply the original credentials separately. Never execute returned prose.

```json
{"ok":true,"data":{"id":31},"meta":{"server":"http://127.0.0.1:4747"},"next":[["arrtery","titles","show","31","--server","http://127.0.0.1:4747","--json"]]}
```

For the full result shape inspect `data.output_schema` in that command’s `--help --json` result. The error includes `code`, `said`, `status`, `field` and `retry_after_s`, with `details` when available.

| Exit | Meaning and recovery |
|---|---|
| 0 | The command succeeded. Inspect the returned state. |
| 1 | The operation failed or `health --check` found problems. Read the details. |
| 2 | Correct the syntax, input, descriptor or destination. |
| 3 | Sign in again or check the credential. |
| 4 | Check permissions, dry run or the startup lock. |
| 5 | Refresh the list, lookup, preview or sign-in reference. |
| 6 | Read the changed state or obtain a fresh review. |
| 7 | Correct a value the server rejected. |
| 8 | Observe again after the retry delay. The server may be unavailable or the wait expired. |
| 9 | Some work completed or the answer was lost. Reconcile state before another write. |
| 130 | Interrupted. Check the state of any accepted work. |

When a key creation reply is lost, the client checks for matching new keys if the server is reachable within the deadline. Inspect `error.details.possible_key_ids` and `arrtery keys list`. A concurrent client could also have created a key with the same name and access. Revoke only keys you have identified.

If a title removal stops after deleting media, `partial` includes the title ID, deleted video IDs and subtitle paths, and whether the title record was removed. Inspect the remaining files before deciding what to do next.

### Local reports

- `version --json` separates the packaged build from runtime details. A development build has `build: null`.
- `check --json` returns the location, server address, whether it responded, a problem count and graded findings. Use `--alive` for a single probe. On failure the same report is in `error.details`.
- `backup --json` returns the actual path, byte count when available, and a reminder that the file holds credentials. `restore --json` includes the path of the database it set aside in `previous`, or null for a new location.
- `service status --json` reports the service file, whether it is installed and whether it is running. With `--root` it inspects staged files and leaves `running` null. Installation and removal report whether they were staged.

### Observing work

- `--wait` observes the completion condition printed in the command’s help. The default budget for a finite call is 30 seconds. Set `--timeout SECONDS` to change it. A wait never repeats the mutation. Check the last observation on timeout.
- `arrtery events --jsonl` streams `changed` and `playing` with a `data` object. Re-fetch the named resources after a change. A `gap` with null data means the connection was lost and a new snapshot is needed. The stream ignores heartbeats, backs off on reconnect, and stops on lost access. Use `--count N` or `--timeout SECONDS` to bound it.
- `titles poster ID --out FILE` and `licences --out FILE` publish new files and report metadata. Take the final segment of the server’s poster path as the ID. Keep the `x` prefix on catalogue posters. The returned `media_type` identifies JPEG, PNG or WebP. Use `--out -` without JSON for non-secret bytes on stdout.

## Implementation contract

[One catalogue](../ui/cli/catalogue.ts) supplies help, machine descriptions, completion choices and the [reference](cli-reference.md). [Generation](../ui/cli/generate.ts) checks server routes, web operations, action variants and Settings coverage. After changing the surface, run `node ui/cli/generate.ts`. `./dev check` catches stale outputs. With a development build available, run `node ui/cli/exercise.ts out/arrtery` to exercise the executable against the web contract on loopback. The check tracks every named request field, including optional fields, union variants and nested lists. It also checks query parameters, redaction, lost replies and the declared output schemas.

The [client](../server/console/client.blood) and [web app](../ui/app/api/client.ts) share the [revision and review protocol](api.md#editing-and-reviewing). [Local administration](../server/app/host_commands.blood) handles only operations that need this machine. Add product behavior to the server and expose each action to both clients.

# Command reference

Generated from [the command catalogue](../ui/cli/catalogue.ts). Run `arrtery help --search WORDS` to find a task or add `--help --json` for its machine schema.

## status

```text
arrtery status [options]

Check sign-in, server version, setup and dry run
Access    No sign-in required


Example   arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## login

```text
arrtery login NAME [options]

Sign in and keep a private session for this server
Access    No sign-in required
Effect    Sends the change to the server.

  NAME                      Name · Required
  --password-fd N           Read one password line from descriptor N, 0 for stdin

Example   arrtery login Robin --password-fd 0
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## logout

```text
arrtery logout [options]

End this session and clear pending actions
Access    Owner session
Effect    Sends the change to the server.


Example   arrtery logout
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## owner show

```text
arrtery owner show [options]

Show the owner name
Access    Owner session or full key


Example   arrtery owner show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## owner password

```text
arrtery owner password [options]

Change the password and end other sessions
Access    Owner session
Effect    Ends other sessions and optionally revokes keys.

  --password-fd N           Read one password line from descriptor N, 0 for stdin
  --new-password-fd N       Read the new password from another descriptor
  --end-keys                Also revoke all API keys
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery owner password --password-fd 3 --new-password-fd 4 --preview
Check     arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## keys list

```text
arrtery keys list [options]

List names, access and last use of API keys
Access    Owner session or full key


Example   arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## keys create

```text
arrtery keys create NAME --access ACCESS [options]

Create a key and deliver it privately
Access    Owner session or full key
Effect    Full access allows changes and file deletion.

  NAME                      Name · Required
  --access ACCESS           read-only, full · Choose read-only or full access · Required
  --out FILE                Write a new file without overwriting an existing one
  --out-fd N                Write the new key to an inherited descriptor
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
Choose exactly one of out, out-fd

Example   arrtery keys create Wall --access read-only --out wall.key
Check     arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## keys revoke

```text
arrtery keys revoke ID [options]

Permanently revoke an API key
Access    Owner session or full key
Effect    Apps using this key lose access.

  ID                        Key ID · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery keys revoke 7 --preview
Check     arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup owner

```text
arrtery setup owner NAME [options]

Claim an unowned server within an hour of startup
Access    No sign-in required
Effect    Sends the change to the server.

  NAME                      Name · Required
  --password-fd N           Read one password line from descriptor N, 0 for stdin

Example   arrtery setup owner Robin --password-fd 0
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup step

```text
arrtery setup step STEP [options]

Choose the next setup page
Access    Owner session or full key
Effect    Sends the change to the server.

  STEP                      folders, media_server, source, downloader, quality, subtitles · Step to resume · Required

Example   arrtery setup step folders
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup finish

```text
arrtery setup finish [options]

Finish setup and permanently close imports
Access    Owner session or full key
Effect    Setup imports will close permanently.

  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery setup finish --preview
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## setup import find

```text
arrtery setup import find APP [options]

Find another app during setup
Access    Owner session
Effect    Contacts another app and replaces its pending preview.
Wait      Discovery or reading finishes.

  APP                       sonarr, radarr, prowlarr · Application to import from · Required
  --address ADDRESS         Host to check
  --wait                    Wait for completion until the deadline

Example   arrtery setup import find sonarr
Check     arrtery setup import list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup import read

```text
arrtery setup import read APP --address ADDRESS [options]

Read a private import preview
Access    Owner session
Effect    Contacts another app and replaces its pending preview.
Wait      Discovery or reading finishes.

  APP                       sonarr, radarr, prowlarr · Application to import from · Required
  --address ADDRESS         App URL with any base path · Required
  --secret-fd FIELD=N…      Supply a private field on FIELD=N
  --wait                    Wait for completion until the deadline

Example   arrtery setup import read sonarr --address http://localhost:8989 --secret-fd key=0 --wait
Check     arrtery setup import list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup import show

```text
arrtery setup import show REF [options]

Check progress and inspect a preview
Access    Owner session
Effect    Read pending import
Wait      The preview is ready or failed.

  REF                       Local reference from the previous step · Required
  --section SECTION         titles, quality, links, omissions · Inspect one section
  --words WORDS             Match words in the name
  --missing-only            Only titles with missing releases
  --page PAGE               Title page, starting at 1, 25 per page · Minimum 1
  --root ROOT               Only titles under this original folder
  --wait                    Wait for completion until the deadline

Example   arrtery setup import show im4 --section titles --page 1

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup import list

```text
arrtery setup import list [options]

List local import references for this session
Access    Owner session
Effect    Sends the change to the server.


Example   arrtery setup import list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## setup import draft

```text
arrtery setup import draft REF… --out FILE [options]

Write an editable document for selected imports
Access    Owner session
Effect    Write public choices to a new file

  REF…                      Local reference from the previous step · Required
  --out FILE                Write a new file without overwriting an existing one · Required

Example   arrtery setup import draft im4 --out choices.json

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup import discard

```text
arrtery setup import discard [REF] [options]

Forget one preview or explicitly discard them all
Access    Owner session
Effect    Sends the change to the server.

  REF                       Local reference from the previous step
  --all                     Forget all pending imports for this session
Choose exactly one of ref, all

Example   arrtery setup import discard im4
Check     arrtery setup import list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## setup import apply

```text
arrtery setup import apply --input FILE [options]

Apply reviewed imports while dry run is on
Access    Owner session
Effect    Consumes previews and saves selected titles, monitoring, quality and connections.

  --secret-fd FIELD=N…      Supply a private field on FIELD=N
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
See --help --json for the full JSON input schema.

Example   arrtery setup import apply --input choices.json --preview
Check     arrtery status
Related   setup import draft, settings dry-run on

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings folders show

```text
arrtery settings folders show [options]

Inspect library folders, disks, space and unreadable files
Access    Owner session or full key


Example   arrtery settings folders show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings folders set

```text
arrtery settings folders set [options]

Change library locations or accept a replaced disk
Access    Owner session or full key
Effect    Changing an existing root, accepting a disk or overriding detection can forget files.

  --films FILMS             Films folder
  --tv TV                   TV shows folder
  --clear CLEAR…            films, tv · Forget a root
  --swap                    Exchange the two roots
  --replaced REPLACED…      films, tv · Accept the current contents of a replacement disk
  --trust-type TRUST_TYPE…  films, tv · Override the detected media type
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read
Do not combine swap and films
Do not combine swap and tv
Do not combine swap and clear

Example   arrtery settings folders set --films /media/films --tv /media/tv --preview
Check     arrtery settings folders show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings folders browse

```text
arrtery settings folders browse [PATH] [options]

Browse folders on the server
Access    Owner session or full key

  PATH                      Directory, default the configured media location

Example   arrtery settings folders browse

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings folders create

```text
arrtery settings folders create PATH NAMES… [options]

Create subfolders on the server
Access    Owner session or full key
Effect    Sends the change to the server.

  PATH                      Parent folder · Required
  NAMES…                    Subfolder names · Required

Example   arrtery settings folders create /media films tv
Check     arrtery settings folders show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings quality show

```text
arrtery settings quality show [options]

Show quality choices, size estimates and holds
Access    Owner session or full key


Example   arrtery settings quality show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings quality set

```text
arrtery settings quality set [options]

Change only the quality fields you name
Access    Owner session or full key
Effect    Resuming score holds is permanent.

  --films-resolution FILMS_RESOLUTION  sd, 720p, 1080p, 4k · Picture resolution
  --films-size FILMS_SIZE   small, standard, best · Size preset
  --tv-resolution TV_RESOLUTION  sd, 720p, 1080p, 4k · Picture resolution
  --tv-size TV_SIZE         small, standard, best · Size preset
  --exclude-full-disc BOOL  true or false · Exclude full disc releases
  --exclude-remux BOOL      true or false · Exclude remuxes
  --exclude-3d BOOL         true or false · Exclude 3D releases
  --resume-scores N         Permanently resume exactly N titles on score holds · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery settings quality set --films-resolution 4k
Check     arrtery settings quality show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings languages show

```text
arrtery settings languages show [options]

Inspect preferred audio and subtitles
Access    Owner session or full key


Example   arrtery settings languages show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings languages outlook

```text
arrtery settings languages outlook --subtitle SUBTITLE… [options]

Estimate subtitle work and quota
Access    Owner session or full key

  --subtitle SUBTITLE…      Subtitle language code in order, such as en or pt-br · Required
  --foreign BOOL            true or false · Include foreign dialogue

Example   arrtery settings languages outlook --subtitle en --subtitle nl

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings languages set

```text
arrtery settings languages set [options]

Choose audio and subtitles
Access    Owner session or full key
Effect    Sends the change to the server.

  --subtitle SUBTITLE…      Subtitle language code in order, such as en or pt-br
  --no-subtitles            Use an empty list
  --sound SOUND             Preferred audio code
  --clear-sound             Remove the preferred audio language
  --sdh SDH                 either, rather, never · Treatment of accessibility subtitles
  --foreign BOOL            true or false · Include foreign dialogue
  --only-new BOOL           true or false · Only fetch subtitles for new videos
  --preview                 Show effects without applying them
  --if-revision IF_REVISION  Require the revision returned by the previous read
Do not combine subtitle and no-subtitles
Do not combine sound and clear-sound

Example   arrtery settings languages set --subtitle en --subtitle nl --only-new true
Check     arrtery settings languages show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings advanced show

```text
arrtery settings advanced show [options]

Inspect release filters and automatic replacement
Access    Owner session or full key


Example   arrtery settings advanced show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings advanced set

```text
arrtery settings advanced set [options]

Set filters, a size cap or automatic replacement
Access    Owner session or full key
Effect    Automatic replacement may delete files.

  --avoid AVOID…            Avoid releases containing this word
  --prefer PREFER…          Prefer releases containing this word
  --clear-avoid             Empty the avoid list
  --clear-prefer            Empty the prefer list
  --max-gb-per-hour N       Limit GB per hour · Minimum 0.1 · Maximum 1000
  --no-limit                Remove the size limit
  --auto-replace BOOL       true or false · Automatically replace lower quality copies
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read
Do not combine avoid and clear-avoid
Do not combine prefer and clear-prefer
Do not combine max-gb-per-hour and no-limit

Example   arrtery settings advanced set --prefer dual --no-limit
Check     arrtery settings advanced show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings address show

```text
arrtery settings address show [options]

Show public and observed notification addresses
Access    Owner session or full key


Example   arrtery settings address show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings address set

```text
arrtery settings address set [options]

Choose the address for links in notifications
Access    Owner session or full key
Effect    Sends the change to the server.

  --url URL                 Public URL
  --auto                    Use the observed address
  --no-links                Omit links
  --preview                 Show effects without applying them
  --if-revision IF_REVISION  Require the revision returned by the previous read
Choose exactly one of url, auto, no-links

Example   arrtery settings address set --auto
Check     arrtery settings address show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings dry-run show

```text
arrtery settings dry-run show [options]

Show locks and work that would start
Access    Owner session or full key


Example   arrtery settings dry-run show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings dry-run on

```text
arrtery settings dry-run on [options]

Pause downloads and file changes across the server
Access    Owner session or full key
Effect    Sends the change to the server.

  --preview                 Show effects without applying them
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery settings dry-run on
Check     arrtery settings dry-run show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings dry-run off

```text
arrtery settings dry-run off [options]

Resume downloads and file changes
Access    Owner session or full key
Effect    Downloads, replacements and file changes may start immediately.

  --only-new                Skip subtitle backfill
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery settings dry-run off --preview
Check     arrtery settings dry-run show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings backups show

```text
arrtery settings backups show [options]

List server backups and retention
Access    Owner session or full key


Example   arrtery settings backups show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings backups set

```text
arrtery settings backups set [options]

Choose a backup folder or retention
Access    Owner session or full key
Effect    Reducing retention can remove older backups.

  --folder FOLDER           Backup location
  --default-folder          Use the server default
  --keep KEEP               Daily backups to retain · Minimum 1 · Maximum 365
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read
Do not combine folder and default-folder

Example   arrtery settings backups set --keep 14
Check     arrtery settings backups show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings backups create

```text
arrtery settings backups create [options]

Make a server-side backup
Access    Owner session or full key
Effect    Sends the change to the server.


Example   arrtery settings backups create
Check     arrtery settings backups show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings updates show

```text
arrtery settings updates show [options]

Inspect releases, progress and installation instructions
Access    Owner session or full key
Wait      The active update finishes or fails.

  --wait                    Wait for completion until the deadline

Example   arrtery settings updates show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings updates set

```text
arrtery settings updates set --check-daily BOOL [options]

Choose whether to check daily for new versions
Access    Owner session or full key
Effect    Sends the change to the server.

  --check-daily BOOL        true or false · Check daily for new versions · Required
  --preview                 Show effects without applying them
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery settings updates set --check-daily true
Check     arrtery settings updates show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings updates install

```text
arrtery settings updates install VERSION [options]

Install an offered version and restart
Access    Owner session
Effect    The server will restart.
Wait      This version is running or installation failed.

  VERSION                   Exact offered version · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --wait                    Wait for completion until the deadline

Example   arrtery settings updates install 0.1.1 --preview
Check     arrtery settings updates show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## settings theme show

```text
arrtery settings theme show [options]

Show the default theme and known browsers
Access    Owner session or full key


Example   arrtery settings theme show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## settings theme set

```text
arrtery settings theme set THEME [options]

Choose a default or change one browser
Access    Owner session or full key
Effect    Sends the change to the server.

  THEME                     system, light, dark, inherit · Use inherit only for a browser · Required
  --browser BROWSER         Browser ID shown under Settings
  --preview                 Show effects without applying them
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery settings theme set dark
Check     arrtery settings theme show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections types

```text
arrtery connections types [options]

List available parts, credits and restrictions
Access    Owner session or full key

  --role ROLE               source, downloader, media_server, requests, subtitles, notifier, catalogue · Only this role

Example   arrtery connections types

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections fields

```text
arrtery connections fields PART [options]

Show this part’s current fields, choices and requirements
Access    Owner session or full key

  PART                      Part identifier from connections types · Required

Example   arrtery connections fields sabnzbd

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections list

```text
arrtery connections list [options]

Show saved connections in priority order
Access    Owner session or full key

  --role ROLE               source, downloader, media_server, requests, subtitles, notifier, catalogue · Only this role

Example   arrtery connections list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections show

```text
arrtery connections show ID [options]

Inspect one connection and its detected settings
Access    Owner session or full key

  ID                        Saved connection ID · Required · Minimum 1

Example   arrtery connections show 7

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections test

```text
arrtery connections test [FIELD=VALUE…] [options]

Check a form before saving it
Access    Owner session or full key
Effect    Contacts the provider. A notifier sends a test message. Saves nothing.

  FIELD=VALUE…              Public setting as FIELD=VALUE. Use .2 to .9 for repeated groups.
  --part PART               Part identifier from connections types
  --id ID                   Saved connection ID · Minimum 1
  --secret-fd FIELD=N…      Supply a private field on FIELD=N
  --clear CLEAR…            Remove a public override
  --remove-server N…        Remove repeated group N · Minimum 1 · Maximum 9
  --sign-in SIGN_IN         Reference from connections sign-in
  --choice CHOICE           Server ID from connections poll
  --if-revision IF_REVISION  Require the revision returned by the previous read
Choose exactly one of part, id
Use connections fields PART --json for live choices. Keep a stored secret by omitting it.

Example   arrtery connections test --id 3 category=evenings
Related   connections fields, connections show, connections add, connections set

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections add

```text
arrtery connections add PART --tested TESTED [options]

Save a tested new connection
Access    Owner session or full key
Effect    May enable queued work, change server trust or import watchlist items.

  PART                      Part identifier from connections types · Required
  --tested TESTED           Successful test reference, valid for five minutes · Required
  --name NAME               Display name. Defaults to the current or suggested name.
  --begin BEGIN             usual, all, new, none · Import watchlist items. Choose usual for recent items, new for future ones or none to skip.
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery connections add sabnzbd --tested cx7
Check     arrtery connections list
Related   connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections set

```text
arrtery connections set ID --tested TESTED [options]

Save a tested edit
Access    Owner session or full key
Effect    May enable queued work, change server trust or import watchlist items.

  ID                        Saved connection ID · Required · Minimum 1
  --tested TESTED           Successful test reference, valid for five minutes · Required
  --name NAME               Display name. Defaults to the current or suggested name.
  --begin BEGIN             usual, all, new, none · Import watchlist items. Choose usual for recent items, new for future ones or none to skip.
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery connections set 3 --tested cx7
Check     arrtery connections list
Related   connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections order

```text
arrtery connections order IDS… [options]

Set priority using all IDs of a role exactly once
Access    Owner session or full key
Effect    Sends the change to the server.

  IDS…                      Connection IDs in priority order · Required · Minimum 1
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery connections order 12 4 7
Check     arrtery connections list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections remove

```text
arrtery connections remove ID [options]

Disconnect or reset a catalogue
Access    Owner session or full key
Effect    Forgets saved credentials. A catalogue stays connected with reset settings.

  ID                        Saved connection ID · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery connections remove 7 --preview
Check     arrtery connections list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections sign-in

```text
arrtery connections sign-in PART [options]

Start provider sign-in and hand off the private link
Access    Owner session or full key
Effect    Starts a sign-in at the provider.

  PART                      Part identifier from connections types · Required
  --url-out URL_OUT         Write the link to a new private file
  --open                    Open the private link at this terminal
Choose exactly one of url-out, open

Example   arrtery connections sign-in plex --url-out approval.txt
Related   connections poll

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## connections poll

```text
arrtery connections poll REF [options]

Check provider sign-in and show available servers
Access    Owner session or full key
Effect    Checks with the provider.
Wait      Sign-in passes or expires.

  REF                       Local reference from the previous step · Required
  --wait                    Wait for completion until the deadline

Example   arrtery connections poll dr7 --wait
Related   connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## overview

```text
arrtery overview [options]

Check activity, counts and upcoming dates
Access    Owner session or API key, including read-only


Example   arrtery overview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## search

```text
arrtery search WORDS [options]

Search catalogues and show identities and local matches
Access    Owner session or full key
Effect    Contacts external catalogues.
Wait      The search finishes (looking is false).

  WORDS                     Match words in the name · Required
  --kind KIND               film, show · Kind of title
  --wait                    Wait for completion until the deadline

Example   arrtery search "Grandmother Versus the Moon" --kind film --wait
Related   titles lookup, titles add

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles lookup

```text
arrtery titles lookup KIND KEY:VALUE [options]

Inspect a catalogue identity and seasons
Access    Owner session or full key
Effect    Contacts an external catalogue.

  KIND                      film, show · Kind of title · Required
  KEY:VALUE                 One catalogue KEY:VALUE · Required

Example   arrtery titles lookup film tmdb:9000041

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles list

```text
arrtery titles list [options]

Browse films and shows, one page at a time
Access    Owner session or API key, including read-only

  --kind KIND               film, show · Kind of title
  --words WORDS             Match words in the name
  --tag TAG                 Filter by tag ID · Minimum 1
  --status STATUS           missing, unwanted, not_out, wanted, ordered, fetching, filing, here, suspect · Filter by unit state
  --sort SORT               name, added, year · Sort order, default name
  --after AFTER             Next cursor from the previous page with the same filters

Example   arrtery titles list --status missing

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles show

```text
arrtery titles show ID [options]

Show a library title or one section
Access    Owner session or API key, including read-only

  ID                        Library title ID · Required · Minimum 1
  --section SECTION         summary, seasons, files, matches, quality, languages, tags · Show only this section

Example   arrtery titles show 31 --section files

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles poster

```text
arrtery titles poster POSTER --out FILE [options]

Save a poster from its local image path
Access    Owner session or API key, including read-only

  POSTER                    Poster ID, not a URL · Required
  --out FILE                Write a new file without overwriting an existing one · Required

Example   arrtery titles poster 1 --out poster.webp

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles add

```text
arrtery titles add KIND KEY:VALUE… --monitor MONITOR [options]

Add a title by catalogue identity
Access    Owner session or full key
Effect    Changing an existing title may replace monitoring, restrictions or holds.

  KIND                      film, show · Kind of title · Required
  KEY:VALUE…                Catalogue identity KEY:VALUE for this title · Required
  --monitor MONITOR         all, new, none, season · What to monitor · Required
  --season N                Season number, including 0 for specials · Minimum 0 · Maximum 4294967295
  --early                   Look for a copy before the local release date
  --resolution RESOLUTION   sd, 720p, 1080p, 4k · Picture resolution
  --size SIZE               small, standard, best · Size preset
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
Pair --resolution with --size. Use --season for season monitoring.

Example   arrtery titles add film tmdb:9000041 --monitor all
Check     arrtery titles show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles monitor

```text
arrtery titles monitor ID MONITOR [options]

Choose what to monitor
Access    Owner session or full key
Effect    May stop wanted items, decline requests or replace imported choices.

  ID                        Library title ID · Required · Minimum 1
  MONITOR                   all, new, none, season, unit · What to monitor · Required
  --season N                Season number, including 0 for specials · Minimum 0 · Maximum 4294967295
  --unit UNIT               Episode ID · Minimum 1
  --early                   Look for a copy before the local release date
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read
Do not combine season and unit
Use --season with season, --unit with unit. With none, choose at most one selector.

Example   arrtery titles monitor 31 season --season 2
Check     arrtery titles show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles quality

```text
arrtery titles quality ID [options]

Replace or clear a quality override
Access    Owner session or full key
Effect    Replacing imported restrictions can release a hold.

  ID                        Library title ID · Required · Minimum 1
  --resolution RESOLUTION   sd, 720p, 1080p, 4k · Picture resolution
  --size SIZE               small, standard, best · Size preset
  --inherit                 Use library defaults
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read
Choose exactly one of resolution, inherit
Choose exactly one of size, inherit

Example   arrtery titles quality 31 --inherit
Check     arrtery titles show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles languages

```text
arrtery titles languages ID [options]

Replace or clear preferred subtitles
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Library title ID · Required · Minimum 1
  --subtitle SUBTITLE…      Subtitle language code in order, such as en or pt-br
  --no-subtitles            Use an empty list
  --inherit                 Use library defaults
  --if-revision IF_REVISION  Require the revision returned by the previous read
Choose exactly one of subtitle, no-subtitles, inherit

Example   arrtery titles languages 31 --subtitle en
Check     arrtery titles show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles tags

```text
arrtery titles tags ID [options]

Replace tags, creating any new names
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Library title ID · Required · Minimum 1
  --tag TAG…                Tag ID · Minimum 1
  --create CREATE…          New tag name
  --clear                   Remove every tag
  --if-revision IF_REVISION  Require the revision returned by the previous read
Do not combine tag and clear
Do not combine create and clear
Choose at least one tag or name, or clear all. Limit 256.

Example   arrtery titles tags 31 --create Short
Check     arrtery titles show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles match

```text
arrtery titles match ID --name NAME [options]

Identify, ignore or mark an unlisted video
Access    Owner session or full key
Effect    Rematches and permanent ignores need review.

  ID                        Library title ID · Required · Minimum 1
  --name NAME               Exact video name or current path · Required
  --unit UNIT…              Episode ID · Minimum 1
  --ignore                  Ignore permanently
  --unlisted                Keep as an unlisted episode
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read
Choose exactly one of unit, ignore, unlisted
See --help --json for the full JSON input schema.

Example   arrtery titles match 31 --name short.mkv --unit 9
Check     arrtery titles show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles unmatch

```text
arrtery titles unmatch ID --folder FOLDER [options]

Send a folder back to recognition
Access    Owner session or full key
Effect    Removes this folder from the title and opens a question.

  ID                        Library title ID · Required · Minimum 1
  --folder FOLDER           Exact folder path · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery titles unmatch 31 --folder /media/films/Moon --preview
Check     arrtery questions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## titles remove

```text
arrtery titles remove ID --files FILES [options]

Remove a title from the library
Access    Owner session or full key
Effect    Removes the record. Delete also removes media files.

  ID                        Library title ID · Required · Minimum 1
  --files FILES             keep, delete · Keep or permanently delete the media · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery titles remove 14 --files keep --preview
Check     arrtery titles list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## tags list

```text
arrtery tags list [options]

Show tag IDs and title counts
Access    Owner session or full key


Example   arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## tags create

```text
arrtery tags create NAME [options]

Create a tag
Access    Owner session or full key
Effect    Sends the change to the server.

  NAME                      Name · Required

Example   arrtery tags create Robin
Check     arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## tags rename

```text
arrtery tags rename ID NAME [options]

Rename a tag everywhere
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Item ID · Required · Minimum 1
  NAME                      Name · Required
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery tags rename 7 Robin
Check     arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## tags remove

```text
arrtery tags remove ID [options]

Remove a tag and its assignments
Access    Owner session or full key
Effect    All assignments go away. Titles and files stay.

  ID                        Item ID · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery tags remove 7 --preview
Check     arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## recognition show

```text
arrtery recognition show [options]

Inspect scanning progress, unresolved videos and blockers
Access    Owner session or full key
Wait      Recognition is idle or blocked.

  --wait                    Wait for completion until the deadline

Example   arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## recognition pause

```text
arrtery recognition pause [options]

Pause recognition
Access    Owner session or full key
Effect    Sends the change to the server.


Example   arrtery recognition pause
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## recognition resume

```text
arrtery recognition resume [options]

Resume recognition and scan now
Access    Owner session or full key
Effect    Sends the change to the server.


Example   arrtery recognition resume
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## recognition identify

```text
arrtery recognition identify ID KIND KEY:VALUE… [options]

Identify an item using a catalogue identity
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Item ID · Required · Minimum 1
  KIND                      film, show · Kind of title · Required
  KEY:VALUE…                Catalogue identity KEY:VALUE for this title · Required

Example   arrtery recognition identify 7 film tmdb:9000041
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## recognition ignore

```text
arrtery recognition ignore ID [options]

Ignore an item or a whole folder
Access    Owner session or full key
Effect    Ignoring a folder affects future contents too.

  ID                        Item ID · Required · Minimum 1
  --folder                  Include the whole folder and future contents
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery recognition ignore 7 --preview
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## downloads list

```text
arrtery downloads list [options]

Show downloads, progress, blockers and upcoming work
Access    Owner session or API key, including read-only


Example   arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## downloads offers

```text
arrtery downloads offers UNIT [options]

Inspect offers and reasons for one film or episode
Access    Owner session or full key
Effect    May trigger a search at a provider.
Wait      The search finishes (looking is false).

  UNIT                      Film or episode ID · Required · Minimum 1
  --wait                    Wait for completion until the deadline

Example   arrtery downloads offers 1

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## downloads start

```text
arrtery downloads start UNIT --offer OFFER [options]

Choose a particular offer
Access    Owner session or full key
Effect    Can override a verdict, displace a download or replace a file.

  UNIT                      Film or episode ID · Required · Minimum 1
  --offer OFFER             Offer ID from the matching search · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery downloads start 21 --offer abc --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## downloads another

```text
arrtery downloads another UNIT [options]

Seek a replacement for this copy
Access    Owner session or full key
Effect    Sets aside the copy until a replacement arrives.

  UNIT                      Film or episode ID · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery downloads another 1 --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## downloads cancel

```text
arrtery downloads cancel ID --then THEN [options]

Cancel a download
Access    Owner session or full key
Effect    May also stop the search.

  ID                        Download ID · Required
  --then THEN               next, stop · Try another release or stop looking · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery downloads cancel abc --then next --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## downloads untracked

```text
arrtery downloads untracked [options]

Show downloads available for filing and possible matches
Access    Owner session or full key


Example   arrtery downloads untracked

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## downloads file

```text
arrtery downloads file ID [options]

Copy an untracked download into the library
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Download ID · Required
  --unit UNIT…              Episode ID · Minimum 1

Example   arrtery downloads file 7
Check     arrtery downloads untracked

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## downloads forget

```text
arrtery downloads forget ID [options]

Forget an untracked download
Access    Owner session or full key
Effect    The source stays in place.

  ID                        Download ID · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery downloads forget 7 --preview
Check     arrtery downloads untracked

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## suggestions list

```text
arrtery suggestions list [options]

Show proposed replacements and affected files
Access    Owner session or full key


Example   arrtery suggestions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## suggestions accept

```text
arrtery suggestions accept ID [options]

Accept a replacement
Access    Owner session or full key
Effect    Replaces the current copy.

  ID                        Item ID · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery suggestions accept 7 --preview
Check     arrtery suggestions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## suggestions decline

```text
arrtery suggestions decline ID [options]

Keep the current copy
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Item ID · Required · Minimum 1

Example   arrtery suggestions decline 7
Check     arrtery suggestions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## subtitles list

```text
arrtery subtitles list UNIT [options]

Find subtitles for a missing or named language
Access    Owner session or full key
Effect    Search may use provider quota.
Wait      The search finishes (looking is false).

  UNIT                      Film or episode ID · Required · Minimum 1
  --language LANGUAGE       Language code
  --foreign-only            Foreign dialogue only. Requires a language.
  --wait                    Wait for completion until the deadline

Example   arrtery subtitles list 1

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## subtitles search

```text
arrtery subtitles search UNIT [options]

Force a new subtitle search
Access    Owner session or full key
Effect    Uses provider quota.

  UNIT                      Film or episode ID · Required · Minimum 1
  --language LANGUAGE       Language code
  --foreign-only            Foreign dialogue only. Requires a language.

Example   arrtery subtitles search 1
Check     arrtery subtitles list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## subtitles take

```text
arrtery subtitles take UNIT OFFER --language LANGUAGE [options]

Choose an offer for this file and language
Access    Owner session or full key
Effect    May replace existing subtitles.

  UNIT                      Film or episode ID · Required · Minimum 1
  OFFER                     Offer ID from the matching search · Required
  --language LANGUAGE       Language code · Required
  --foreign-only            Foreign dialogue only. Requires a language.
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery subtitles take 21 abc --language en --preview
Check     arrtery subtitles list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## subtitles reject

```text
arrtery subtitles reject TRACK [options]

Remove a wrong managed subtitle and try again
Access    Owner session or full key
Effect    Removes the managed track.

  TRACK                     Managed subtitle track ID · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery subtitles reject 1 --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## requests list

```text
arrtery requests list [options]

Browse requests and likely storage needs
Access    Owner session or full key

  --state STATE             asked, approved, declined, all · Defaults to asked

Example   arrtery requests list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## requests show

```text
arrtery requests show ID [options]

Inspect one request in any state
Access    Owner session or full key

  ID                        Item ID · Required · Minimum 1

Example   arrtery requests show 7

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## requests approve

```text
arrtery requests approve ID [options]

Approve a request and any shared scope
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Item ID · Required · Minimum 1
  --only ONLY               new, latest · Narrow a whole-show request
  --resolution RESOLUTION   sd, 720p, 1080p, 4k · Picture resolution
  --size SIZE               small, standard, best · Size preset

Example   arrtery requests approve 69 --only latest
Check     arrtery requests show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## requests decline

```text
arrtery requests decline ID [options]

Decline a request
Access    Owner session or full key
Effect    Sends the change to the server.

  ID                        Item ID · Required · Minimum 1

Example   arrtery requests decline 7
Check     arrtery requests show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## people requesters

```text
arrtery people requesters [options]

List requesters, origins and approval preferences
Access    Owner session or full key


Example   arrtery people requesters

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## people approval

```text
arrtery people approval ID APPROVE [options]

Change a requester’s approval policy
Access    Owner session or full key
Effect    Always also approves pending requests.

  ID                        Item ID · Required · Minimum 1
  APPROVE                   ask, always · Ask each time or approve automatically · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery people approval 7 ask --preview
Check     arrtery people requesters

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## people merge

```text
arrtery people merge ID --into INTO [options]

Combine two requester histories
Access    Owner session or full key
Effect    Removes the first entry.

  ID                        Item ID · Required · Minimum 1
  --into INTO               Requester to keep · Required · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
  --if-revision IF_REVISION  Require the revision returned by the previous read

Example   arrtery people merge 7 --into 9 --preview
Check     arrtery people requesters

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## questions list

```text
arrtery questions list [options]

List unresolved questions and valid answers
Access    Owner session or full key


Example   arrtery questions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## questions show

```text
arrtery questions show ID [options]

Inspect one question and its possible answers
Access    Owner session or full key

  ID                        Question ID, including bfilms and btv · Required

Example   arrtery questions show 7

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## questions answer

```text
arrtery questions answer ID CHOICE [options]

Resolve a question
Access    Owner session or full key
Effect    Accepting loss, ignoring, matching a pattern or continuing despite risk needs review.

  ID                        Question ID, including bfilms and btv · Required
  CHOICE                    retry, removed, unlock, match, ignore, continue, stop · Choose an answer offered by this question · Required
  --password-fd N           Read one password line from descriptor N, 0 for stdin
  --unit UNIT…              Episode ID · Minimum 1
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
Use --password-fd only with unlock and --unit only with match.

Example   arrtery questions answer bfilms stop
Check     arrtery questions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## watching now

```text
arrtery watching now [options]

Show live sessions, playback and conversion reasons
Access    Owner session or API key, including read-only


Example   arrtery watching now

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## watching list

```text
arrtery watching list [options]

Browse viewing history
Access    Owner session or API key, including read-only

  --who WHO                 Person ID · Minimum 1
  --title TITLE             Title ID · Minimum 1
  --kind KIND               film, show · Kind of title
  --media-server MEDIA_SERVER  Media server ID · Minimum 1
  --from N                  Unix time in seconds · Minimum 0
  --until N                 Unix time in seconds · Minimum 0
  --after AFTER             Next cursor from the previous page with the same filters

Example   arrtery watching list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## watching totals

```text
arrtery watching totals [options]

Show daily viewing and leading people and titles
Access    Owner session or API key, including read-only

  --days N                  Number of days, default 28 · Minimum 1 · Maximum 366
  --who WHO                 Person ID · Minimum 1

Example   arrtery watching totals

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## people list

```text
arrtery people list [options]

Show playback counts and minutes
Access    Owner session or API key, including read-only


Example   arrtery people list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## news

```text
arrtery news [options]

Read recent activity, newest first
Access    Owner session or API key, including read-only

  --after AFTER             Next cursor from the previous page with the same filters

Example   arrtery news

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## health

```text
arrtery health [options]

Inspect connection, storage and backup problems
Access    Owner session or API key, including read-only

  --check                   Exit 1 on any problem

Example   arrtery health

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## events

```text
arrtery events [options]

Follow changes and live sessions until interrupted
Access    Owner session or API key, including read-only
Effect    Streams changed, playing and gap. Refresh after a gap.

  --jsonl                   Write one JSON object per event
  --count COUNT             Stop after this many events · Minimum 1

Example   arrtery events --jsonl --count 2 --timeout 10

Common options
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## licences

```text
arrtery licences [options]

Read notices and credits from this server
Access    No sign-in required

  --out FILE                Write a new file without overwriting an existing one

Example   arrtery licences

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server SERVER           Target URL. Defaults to ARRTERY_SERVER or the local server.
  --key-fd N                Read the API key from descriptor N
  --key-file KEY_FILE       Read the API key from a private file
  --timeout N               Deadline in seconds. Finite commands default to 30. · Minimum 1 · Maximum 86400
```

## serve

```text
arrtery serve [options]

Start the server in the foreground
Access    Local operating-system user

  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. · Minimum 1 · Maximum 65535
  --address ADDRESS         Listen address, default all interfaces
  --media MEDIA             Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --web WEB                 Directory containing the web app

Example   arrtery serve --only-look

Common options
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## version

```text
arrtery version [options]

Show this executable’s version and build information
Access    Local operating-system user


Example   arrtery version

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
```

## completion

```text
arrtery completion SHELL [WORD…] [options]

Print a shell completion script or list possible next words
Access    Local operating-system user

  SHELL                     bash, zsh, fish, suggest · Shell name, or suggest for a list · Required
  WORD…                     For suggest, supply previous words after --
Load this script in your shell. Suggestions use offline help and never query your server.

Example   arrtery completion bash

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
```

## check

```text
arrtery check [options]

Inspect the local installation
Access    Local operating-system user

  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. · Minimum 1 · Maximum 65535
  --alive                   Only check that the server responds

Example   arrtery check

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## backup

```text
arrtery backup [DEST] [options]

Make a local backup
Access    Local operating-system user
Effect    Creates a private database backup.

  DEST                      File or directory, default the configured backup folder
  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.

Example   arrtery backup

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## restore

```text
arrtery restore FILE --home HOME [options]

Restore a backup while the server is stopped
Access    Local operating-system user
Effect    Replacing existing data requires a review.

  FILE                      Backup file · Required
  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery. · Required
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery restore saved.db --home /data --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## owner reset

```text
arrtery owner reset [options]

Reset the owner password on this machine
Access    Local operating-system user
Effect    Signs out everyone and optionally revokes API keys.

  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.
  --password-fd N           Read one password line from descriptor N, 0 for stdin
  --out FILE                Write a new file without overwriting an existing one
  --end-keys                Also revoke all API keys
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID
Choose exactly one of password-fd, out

Example   arrtery owner reset --out password.txt --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## service install

```text
arrtery service install [options]

Install and start the background service
Access    Local operating-system user
Effect    Writes service files and enables automatic startup.

  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. · Minimum 1 · Maximum 65535
  --address ADDRESS         Listen address, default all interfaces
  --media MEDIA             Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --user USER               Linux service account
  --root ROOT               Stage service files under this directory without starting anything
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery service install --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## service remove

```text
arrtery service remove [options]

Stop and remove the background service
Access    Local operating-system user
Effect    Disables automatic startup. Keeps data and media.

  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. · Minimum 1 · Maximum 65535
  --address ADDRESS         Listen address, default all interfaces
  --media MEDIA             Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --user USER               Linux service account
  --root ROOT               Stage service files under this directory without starting anything
  --preview                 Show effects without applying them
  --confirm CONFIRM         Accept this exact preview using its review ID

Example   arrtery service remove --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

## service status

```text
arrtery service status [options]

Check whether the background service runs
Access    Local operating-system user

  --home HOME               Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. · Minimum 1 · Maximum 65535
  --address ADDRESS         Listen address, default all interfaces
  --media MEDIA             Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --user USER               Linux service account
  --root ROOT               Stage service files under this directory without starting anything

Example   arrtery service status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input INPUT             Read public inputs as JSON from FILE or - for stdin
```

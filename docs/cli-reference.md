# Command reference

Generated from [the command catalogue](../ui/cli/catalogue.ts). Run `arrtery help --search WORDS` to find a task or add `--help --json` for its machine schema.

## setup

```text
arrtery setup <command>

Choose a command
  import            Inspect and transfer another library
  owner             Claim an unowned server within an hour of startup
  step              Choose the next setup page
  finish            Finish setup and close video and connection imports

1. Run arrtery status --json. Use setup owner on an unclaimed server or login
   for an existing owner. Pipe the password to --password-fd 0.

2. Set library paths with settings folders set. On macOS, ask the user at the
   server Mac to watch for a network volume permission prompt before opening a
   share.

3. Review setup import and connections before changing quality or languages.

4. Check recognition show, questions list and health. Review pending imports
   before setup finish closes video and connection imports.

Try  arrtery setup import --help
```

## setup import

```text
arrtery setup import <command>

Choose a command
  find              Find an app to import from. After setup only Lidarr is
                    available
  read              Read a private import preview
  show              Check progress and inspect a preview
  list              List import references for this session
  draft             Write an editable document for selected imports
  discard           Forget one preview or explicitly discard them all
  apply             Apply reviewed imports while dry run is on

1. Direct imports support Sonarr, Radarr, Prowlarr and Lidarr. For Lidarr, run
   settings music set --enabled true first. Only music libraries can be imported
   after setup. For other apps, try arrtery help --search APP to find the
   corresponding settings.

2. Use read APP --address URL --secret-fd key=0 with the app’s API key on stdin.
   For Sonarr or Radarr, include --history and --blocklist on that read if
   needed.

3. Use show REF --section summary --wait to check counts and block_notice. Use
   list --verify to find ready read references, then draft them together.

4. Imported sites default to feeds and approved requests. Set search_mode,
   hourly_limit and daily_limit on each site link before applying. Arrtery
   shares account quota with Prowlarr even in dry run.

5. Edit the choices file, run apply --input FILE --preview, then supply the
   listed --secret-fd bindings with --confirm. Applying consumes all pending
   previews.

Try  arrtery setup import find --help
```

## status

```text
arrtery status [options]

Check sign-in, server version, setup and dry run
Access    No sign-in required


Example   arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## login

```text
arrtery login NAME [options]

Sign in and keep a private session for this server
Access    No sign-in required

  NAME                      Name · Required
  --password-fd N           Read one password line from descriptor N, 0 for
                            stdin

Example   arrtery login Robin --password-fd 0
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## logout

```text
arrtery logout [options]

End this session and clear pending actions
Access    Owner session


Example   arrtery logout
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## owner password

```text
arrtery owner password [options]

Change the password and end other sessions
Access    Owner session
Review    Ends other sessions and optionally revokes keys.

  --password-fd N           Read one password line from descriptor N, 0 for
                            stdin
  --new-password-fd N       Read the new password from another descriptor
  --end-keys                Also revoke all API keys
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery owner password --password-fd 3 --new-password-fd 4 --preview
Check     arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## keys create

```text
arrtery keys create NAME --access ACCESS [options]

Create a key and deliver it privately
Access    Owner session or full key
Review    Full access allows changes and file deletion.

  NAME                      Name · Required
  --access ACCESS           read-only, full · Choose read-only or full access ·
                            Required
  --out FILE                Write a new file without overwriting an existing one
  --out-fd N                Write the new key to an inherited descriptor
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
Choose exactly one of --out, --out-fd

Example   arrtery keys create Wall --access read-only --out wall.key
Check     arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## keys revoke

```text
arrtery keys revoke ID [options]

Permanently revoke an API key
Access    Owner session or full key
Review    Apps using this key lose access.

  ID                        Key ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery keys revoke 7 --preview
Check     arrtery keys list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup owner

```text
arrtery setup owner NAME [options]

Claim an unowned server within an hour of startup
Access    No sign-in required

  NAME                      Name · Required
  --password-fd N           Read one password line from descriptor N, 0 for
                            stdin

Example   arrtery setup owner Robin --password-fd 0
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup step

```text
arrtery setup step STEP [options]

Choose the next setup page
Access    Owner session or full key

  STEP                      folders, media_server, source, downloader, quality,
                            subtitles · Step to resume · Required

Example   arrtery setup step folders
Check     arrtery status

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup finish

```text
arrtery setup finish [options]

Finish setup and close video and connection imports
Access    Owner session or full key
Review    Only music libraries can be imported after setup.

  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery setup finish --preview
Check     arrtery status
Related   setup import list, recognition show, questions list, health

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## setup import find

```text
arrtery setup import find APP [options]

Find an app to import from. After setup only Lidarr is available
Access    Owner session
Effect    Contacts another app and replaces its pending preview.
Wait      Discovery or reading finishes.

  APP                       sonarr, radarr, prowlarr, lidarr · Application to
                            import from · Required
  --address ADDRESS         Host to check
  --wait                    Wait for completion until the deadline
Discovery finds addresses only. Use setup import read with the app API key
  before drafting.

Example   arrtery setup import find sonarr
Check     arrtery setup import list
Related   setup import read

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup import read

```text
arrtery setup import read APP --address ADDRESS --secret-fd FIELD=N… [options]

Read a private import preview
Access    Owner session
Effect    Contacts another app and replaces its pending preview.
Wait      Discovery or reading finishes.

  APP                       sonarr, radarr, prowlarr, lidarr · Application to
                            import from · Required
  --address ADDRESS         App URL with any base path · Required
  --history                 Preview activity history
  --blocklist               Preview blocked releases
  --secret-fd FIELD=N…      Read the app key from key=N. Use key=0 for stdin. ·
                            Required
  --wait                    Wait for completion until the deadline
Use the API key from the app’s general settings. For Sonarr and Radarr, ask for
  history and blocks on this read. For Lidarr, enable music first. For a large
  library, omit --wait and run setup import show REF --section summary --wait.
  Each read or discovery replaces this app’s previous preview.

Example   arrtery setup import read sonarr --address http://localhost:8989 \
            --secret-fd key=0
Check     arrtery setup import list
Related   setup import show, setup import draft

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup import show

```text
arrtery setup import show REF [options]

Check progress and inspect a preview
Access    Owner session
Effect    Read pending import
Wait      The preview is ready or failed.

  REF                       Local reference from the previous step · Required
  --section SECTION         summary, titles, blocks, quality, links, omissions ·
                            Inspect one section
  --words WORDS             Match words in the name
  --missing-only            Only titles with missing releases
  --page PAGE               Titles or blocks, starting at 1, 25 per page
  --root DIR                Filter titles, quality or blocks by original folder
  --wait                    Wait for completion until the deadline
Summary shows counts, roots, history and block_notice. Check the notice even
  when the block count is zero. For blocks, copy each one-based position into
  choices[].blocks. Filtering and paging keep the original positions.

Example   arrtery setup import show im4 --section summary --wait

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup import list

```text
arrtery setup import list [options]

List import references for this session
Access    Owner session
Effect    Inspect local references. Verification reads cached previews from
          arrtery and forgets expired references.

  --verify                  Check each reference against this server without
                            contacting the source apps
Use --verify before drafting. Only ready references with action read can be
  drafted. A find result contains addresses only. Gone means read the app again.
  Closed means the app is unavailable after setup. Local expiry times are Unix
  seconds.

Example   arrtery setup import list --verify
Related   setup import show, setup import read

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
```

## setup import draft

```text
arrtery setup import draft REF… --out FILE [options]

Write an editable document for selected imports
Access    Owner session
Effect    Write public choices to a new file

  REF…                      Local reference from the previous step · Required
  --out FILE                Write a new file without overwriting an existing one
                            · Required
Edit the file to select links, notifications, missing titles, naming, history or
  blocks. Link and notification indices start at 0. Block positions start at 1.
  A source with no root needs an explicit selection.

Example   arrtery setup import draft im4 --out choices.json
Related   setup import show, setup import apply

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup import discard

```text
arrtery setup import discard [REF] [options]

Forget one preview or explicitly discard them all
Access    Owner session

  REF                       Local reference from the previous step
  --all                     Forget all pending imports for this session
Choose exactly one of REF, --all

Example   arrtery setup import discard im4
Check     arrtery setup import list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## setup import apply

```text
arrtery setup import apply --input FILE [options]

Apply reviewed imports while dry run is on
Access    Owner session
Review    Consumes all pending previews for this session, including unselected
          apps. Saves the selected settings and titles.

  --secret-fd FIELD=N…      Supply a private field on FIELD=N
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
Preview without credentials. For each non-null
  data.effects[].links[].secret_field, pass --secret-fd links.CHOICE.INDEX.key=N
  on confirmation. Both indices start at 0. On Prowlarr links, set search_mode
  to requests (default), feed, all or paused. Set hourly_limit and daily_limit
  to leave room for other apps. Inspect data.conflict_details after applying.
See --help --json for the full JSON input schema.

Example   arrtery setup import apply --input choices.json --preview
Check     arrtery status
Related   setup import draft, connections test, activity list, blocklist list,
          recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings music show

```text
arrtery settings music show [options]

Show whether music tracking is on and where music is filed
Access    Owner session or full key


Example   arrtery settings music show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings music set

```text
arrtery settings music set [options]

Enable or pause music tracking and choose a folder
Access    Owner session or full key

  --enabled BOOL            true or false · Enable the Music section
  --folder FOLDER           Absolute path to the music library
  --clear-folder            Track music without downloading
  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --folder and --clear-folder

Example   arrtery settings music set --enabled true --folder /media/music
Check     arrtery settings music show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings folders set

```text
arrtery settings folders set [options]

Change library locations or accept a replaced disk
Access    Owner session or full key
Review    Changing an existing root, accepting a disk or overriding detection
          can forget files.

  --films FILMS             Films folder
  --tv TV                   TV shows folder
  --clear CLEAR…            films, tv · Forget a root
  --swap                    Exchange the two roots
  --replaced REPLACED…      films, tv · Accept the current contents of a
                            replacement disk
  --trust-type TRUST_TYPE…  films, tv · Override the detected media type
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --swap and --films
Do not combine --swap and --tv
Do not combine --swap and --clear
When arrtery first opens a network share, macOS may ask for access to network
  volumes even if Terminal can read the folder. Ask the user at the Mac running
  arrtery to watch for the prompt and allow access to the intended share. After
  a timeout, run arrtery settings folders show --json before retrying.

Example   arrtery settings folders set --films /media/films --tv /media/tv \
            --preview
Check     arrtery settings folders show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings folders browse

```text
arrtery settings folders browse [PATH] [options]

Browse folders on the server
Access    Owner session or full key

  PATH                      Directory, default the configured media location
When arrtery first opens a network share, macOS may ask for access to network
  volumes even if Terminal can read the folder. Ask the user at the Mac running
  arrtery to watch for the prompt and allow access to the intended share.

Example   arrtery settings folders browse

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings folders create

```text
arrtery settings folders create PATH NAMES… [options]

Create subfolders on the server
Access    Owner session or full key

  PATH                      Parent folder · Required
  NAMES…                    Subfolder names · Required
When arrtery first opens a network share, macOS may ask for access to network
  volumes even if Terminal can read the folder. Ask the user at the Mac running
  arrtery to watch for the prompt and allow access to the intended share.

Example   arrtery settings folders create /media films tv
Check     arrtery settings folders show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings naming show

```text
arrtery settings naming show [options]

Show naming rules for new downloads
Access    Owner session or full key


Example   arrtery settings naming show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings naming set

```text
arrtery settings naming set [options]

Change file and folder names for future downloads
Access    Owner session or full key

  --film-folder FILM_FOLDER  title, year, imdb, tmdb · Film folder format
  --film-year BOOL          true or false · Include the film year
  --film-resolution BOOL    true or false · Include film resolution
  --film-separator FILM_SEPARATOR  dash, dot, space · Film name separator
  --series-folder SERIES_FOLDER  title, year, imdb, tvdb · Show folder format
  --season SEASON           padded, plain, short, number, none · Season folder
                            format
  --specials BOOL           true or false · Give specials their own folder
  --prefix PREFIX           year, title, none · Episode name prefix
  --episode-title BOOL      true or false · Include episode titles
  --episode-resolution BOOL  true or false · Include episode resolution
  --episode-separator EPISODE_SEPARATOR  dash, dot, space · Episode name
                                         separator
  --multi MULTI             range, repeat · Episode numbers in a multi-episode
                            file
  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings naming set --season short
Check     arrtery settings naming show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings cleanup show

```text
arrtery settings cleanup show [options]

Show the bin and retention policy for each library
Access    Owner session or full key


Example   arrtery settings cleanup show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings cleanup set

```text
arrtery settings cleanup set DIR [options]

Change how replaced videos are kept in one library
Access    Owner session or full key
Review    Moving replaced videos and permanently deleting future bin entries
          require review.

  DIR                       films, tv · Library · Required
  --recycle BOOL            true or false · Move replaced videos to the bin
  --purge BOOL              true or false · Delete new bin entries permanently
                            when due
  --days N                  Days to keep new bin entries · 1–3650
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings cleanup set tv --days 30 --recycle true --preview
Check     arrtery settings cleanup show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings quality set

```text
arrtery settings quality set [options]

Change only the quality fields you name
Access    Owner session or full key
Review    Resuming score holds is permanent.

  --films-resolution RES    sd, 720p, 1080p, 4k · Picture resolution
  --films-size SIZE         small, standard, best · Size preset
  --tv-resolution RES       sd, 720p, 1080p, 4k · Picture resolution
  --tv-size SIZE            small, standard, best · Size preset
  --exclude-full-disc BOOL  true or false · Exclude full disc releases
  --exclude-remux BOOL      true or false · Exclude all remuxes
  --exclude-tv-1080p-remux BOOL  true or false · Exclude 1080p TV remuxes
                                 without an imported profile
  --exclude-3d BOOL         true or false · Exclude 3D releases
  --resume-scores N         Resume exactly N titles on score holds · Minimum 1
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings quality set --films-resolution 4k
Check     arrtery settings quality show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings languages outlook

```text
arrtery settings languages outlook [options]

Estimate subtitle work and quota
Access    Owner session or full key

  --subtitle SUBTITLE…      Subtitle language code in order, such as en or pt-br
  --foreign BOOL            true or false · Include foreign dialogue
Uses saved languages unless you supply --subtitle. linked_files counts matched
  videos. unseen counts those still awaiting inspection. Check recognition show
  before interpreting a zero estimate.

Example   arrtery settings languages outlook --subtitle en --subtitle nl
Related   recognition show, settings languages show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings languages set

```text
arrtery settings languages set [options]

Choose audio and subtitles
Access    Owner session or full key

  --subtitle SUBTITLE…      Subtitle language code in order, such as en or pt-br
  --no-subtitles            Use an empty list
  --sound SOUND             Preferred audio code
  --clear-sound             Remove the preferred audio language
  --sdh SDH                 either, rather, never · Treatment of accessibility
                            subtitles
  --foreign BOOL            true or false · Include foreign dialogue
  --only-new BOOL           true or false · Only fetch subtitles for new videos
  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --subtitle and --no-subtitles
Do not combine --sound and --clear-sound
For Bazarr, compare profiles and set the languages and subtitle preferences
  here. Configure subtitle providers separately in connections. There is no
  direct Bazarr import.

Example   arrtery settings languages set --subtitle en --subtitle nl \
            --only-new true
Check     arrtery settings languages show
Related   settings languages show, settings languages outlook, connections types

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings advanced set

```text
arrtery settings advanced set [options]

Set filters, a size cap or automatic replacement
Access    Owner session or full key
Review    Automatic replacement may delete files.

  --avoid AVOID…            Avoid releases containing this word
  --prefer PREFER…          Prefer releases containing this word
  --clear-avoid             Empty the avoid list
  --clear-prefer            Empty the prefer list
  --max-gb-per-hour N       Limit GB per hour · 0.1–1000
  --no-limit                Remove the size limit
  --auto-replace BOOL       true or false · Automatically replace lower quality
                            copies
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --avoid and --clear-avoid
Do not combine --prefer and --clear-prefer
Do not combine --max-gb-per-hour and --no-limit

Example   arrtery settings advanced set --prefer dual --no-limit
Check     arrtery settings advanced show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings address set

```text
arrtery settings address set [options]

Choose the address for links in notifications
Access    Owner session or full key

  --url URL                 Public URL
  --auto                    Use the observed address
  --no-links                Omit links
  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read
Choose exactly one of --url, --auto, --no-links

Example   arrtery settings address set --auto
Check     arrtery settings address show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings dry-run on

```text
arrtery settings dry-run on [options]

Pause downloads and file changes across the server
Access    Owner session or full key

  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings dry-run on
Check     arrtery settings dry-run show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings dry-run off

```text
arrtery settings dry-run off [options]

Resume downloads and file changes
Access    Owner session or full key
Review    Downloads, replacements and file changes may start immediately.

  --only-new                Skip subtitle backfill
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings dry-run off --preview
Check     arrtery settings dry-run show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings backups set

```text
arrtery settings backups set [options]

Choose a backup folder or retention
Access    Owner session or full key
Review    Reducing retention can remove older backups.

  --folder FOLDER           Backup location
  --default-folder          Use the server default
  --keep KEEP               Daily backups to retain · 1–365
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --folder and --default-folder

Example   arrtery settings backups set --keep 14
Check     arrtery settings backups show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings backups create

```text
arrtery settings backups create [options]

Make a server-side backup
Access    Owner session or full key


Example   arrtery settings backups create
Check     arrtery settings backups show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings updates set

```text
arrtery settings updates set --check-daily BOOL [options]

Choose whether to check daily for new versions
Access    Owner session or full key

  --check-daily BOOL        true or false · Check daily for new versions ·
                            Required
  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings updates set --check-daily true
Check     arrtery settings updates show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## settings updates install

```text
arrtery settings updates install VERSION [options]

Install an offered version and restart
Access    Owner session
Review    The server will restart.
Wait      This version is running or installation failed.

  VERSION                   Exact offered version · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --wait                    Wait for completion until the deadline

Example   arrtery settings updates install 0.1.1 --preview
Check     arrtery settings updates show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## settings theme set

```text
arrtery settings theme set THEME [options]

Choose a default or change one browser
Access    Owner session or full key

  THEME                     system, light, dark, inherit · Use inherit only for
                            a browser · Required
  --browser BROWSER         Browser ID shown under Settings
  --preview                 Show effects without applying them
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery settings theme set dark
Check     arrtery settings theme show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections types

```text
arrtery connections types [options]

List available parts, credits and restrictions
Access    Owner session or full key

  --role ROLE               source, downloader, media_server, requests,
                            subtitles, notifier, catalogue · Only this role

Example   arrtery connections types

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections fields

```text
arrtery connections fields PART [options]

Show this part’s current fields, choices and requirements
Access    Owner session or full key

  PART                      Part identifier from connections types · Required
Use sabnzbd for the downloader or plex.watchlist for Plex requests. A Sonarr or
  Radarr import can also offer a downloader. Check the selected link and any
  required credential before applying.

Example   arrtery connections fields sabnzbd
Related   connections types, connections test, setup import show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections list

```text
arrtery connections list [options]

Show saved connections in priority order
Access    Owner session or full key

  --role ROLE               source, downloader, media_server, requests,
                            subtitles, notifier, catalogue · Only this role

Example   arrtery connections list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections show

```text
arrtery connections show ID [options]

Inspect one connection and its detected settings
Access    Owner session or full key

  ID                        Saved connection ID · Required

Example   arrtery connections show 7

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections test

```text
arrtery connections test [FIELD=VALUE…] [options]

Check a form before saving it
Access    Owner session or full key
Effect    Contacts the provider unless pausing a search site or changing only
          its search controls. A notifier sends a test message. Saves nothing.

  FIELD=VALUE…              Public setting as FIELD=VALUE. Use .2 to .9 for
                            repeated groups.
  --part PART               Part identifier from connections types
  --id ID                   Saved connection ID
  --secret-fd FIELD=N…      Supply a private field on FIELD=N
  --clear CLEAR…            Remove a public override
  --remove-server N…        Remove repeated group N · 1–9
  --sign-in REF             Reference from connections sign-in
  --choice CHOICE           Server ID from connections poll
  --if-revision REVISION    Require the revision returned by the previous read
Choose exactly one of --part, --id
Use connections fields PART --json for live choices. Keep a stored secret by
  omitting it. For a shared indexer, check available quota first. Use
  search_mode=paused to stop requests, feed for new releases only, requests to
  also search approved requests and manual picks, or all to search imported gaps
  too. Set hourly_limit and daily_limit to leave room for other apps.

Example   arrtery connections test --id 3 category=evenings
Related   connections fields, connections show, connections add, connections set

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections add

```text
arrtery connections add PART --tested REF [options]

Save a tested new connection
Access    Owner session or full key
Review    May enable queued work, change server trust or import watchlist items.

  PART                      Part identifier from connections types · Required
  --tested REF              Successful test reference, valid for five minutes ·
                            Required
  --name NAME               Display name. Defaults to the current or suggested
                            name.
  --begin BEGIN             usual, all, new, none · Watchlists only. Choose
                            usual for automatic limits, all for existing items,
                            new for future items or none to ignore your own.
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery connections add sabnzbd --tested cx7
Check     arrtery connections list
Related   connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections set

```text
arrtery connections set ID --tested REF [options]

Save a tested edit
Access    Owner session or full key
Review    May enable queued work, change server trust or import watchlist items.

  ID                        Saved connection ID · Required
  --tested REF              Successful test reference, valid for five minutes ·
                            Required
  --name NAME               Display name. Defaults to the current or suggested
                            name.
  --begin BEGIN             usual, all, new, none · Watchlists only. Choose
                            usual for automatic limits, all for existing items,
                            new for future items or none to ignore your own.
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery connections set 3 --tested cx7
Check     arrtery connections list
Related   connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections order

```text
arrtery connections order IDS… [options]

Set priority using all IDs of a role exactly once
Access    Owner session or full key

  IDS…                      Connection IDs in priority order · Required
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery connections order 12 4 7
Check     arrtery connections list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections remove

```text
arrtery connections remove ID [options]

Disconnect or reset a catalogue
Access    Owner session or full key
Review    Forgets saved credentials. A catalogue stays connected with reset
          settings.

  ID                        Saved connection ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery connections remove 7 --preview
Check     arrtery connections list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## connections sign-in

```text
arrtery connections sign-in PART [options]

Start provider sign-in and hand off the private link
Access    Owner session or full key
Effect    Starts a sign-in at the provider.

  PART                      Part identifier from connections types · Required
  --url-out FILE            Write the link to a new private file
  --open                    Open the private link at this terminal
Choose exactly one of --url-out, --open

Example   arrtery connections sign-in plex --url-out approval.txt
Related   connections poll

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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

Example   arrtery connections poll si7 --wait
Related   connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music list

```text
arrtery music list [options]

List artists, songs, albums and active downloads
Access    Owner session or full key

  --q Q                     Filter by artist, album or song name
  --show SHOW               all, songs, wanted, upcoming, here · Which music to
                            show
  --artist ARTIST           Show just this artist
  --page N                  Page number, starting at zero · 0–1000000

Example   arrtery music list --show wanted

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music find

```text
arrtery music find Q [options]

Find an artist, album or song on MusicBrainz
Access    Owner session or full key
Effect    Contacts MusicBrainz.

  Q                         Name to look up · Required
  --kind KIND               artist, album, song · What to find, default artist

Example   arrtery music find "Summer Parade"

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music artist add

```text
arrtery music artist add MBID [options]

Add an artist by MusicBrainz ID
Access    Owner session or full key

  MBID                      Artist ID from music find · Required
  --follow                  Request new studio albums and EPs from today

Example   arrtery music artist add 59a82d01-4d8a-4d79-90c8-ac4bd5712ed8 \
            --follow
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music artist follow

```text
arrtery music artist follow ID BOOL [options]

Choose whether to request new studio albums and EPs
Access    Owner session or full key

  ID                        Artist number in Music · Required
  BOOL                      true or false · Follow new releases · Required

Example   arrtery music artist follow 7 true
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music artist forget

```text
arrtery music artist forget ID [options]

Forget an artist and their requests, keeping the files
Access    Owner session or full key
Review    Forgets tracking, album and song choices for this artist.

  ID                        Artist number in Music · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery music artist forget 7 --preview
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music album add

```text
arrtery music album add MBID [options]

Request one album by MusicBrainz release group ID
Access    Owner session or full key

  MBID                      Album ID from music find --kind album · Required

Example   arrtery music album add fc81d1ab-bb1e-4e22-be09-58d5c1290668
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music album request

```text
arrtery music album request ID BOOL [options]

Request an album or skip it, including when following the artist
Access    Owner session or full key

  ID                        Album number in Music · Required
  BOOL                      true or false · Request this album · Required

Example   arrtery music album request 9 true
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music album tracks

```text
arrtery music album tracks MBID [options]

Show the songs on an official edition of an album
Access    Owner session or full key
Effect    Contacts MusicBrainz.

  MBID                      Release group ID from music list or music find
                            --kind album · Required

Example   arrtery music album tracks fc81d1ab-bb1e-4e22-be09-58d5c1290668

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music song add

```text
arrtery music song add RECORDINGS… [options]

Request songs without following the artist or requesting a whole album
Access    Owner session or full key
Effect    Looks for a single first. An album download files only requested
          songs.

  RECORDINGS…               Recording ID from music find --kind song or music
                            album tracks · Required
  --album ALBUM             Release group ID from music album tracks, required
                            for multiple songs

Example   arrtery music song add 7c560b48-464c-4043-bba4-f614ed804b4f
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music song request

```text
arrtery music song request ID BOOL [options]

Request a song or stop tracking it, keeping any files
Access    Owner session or full key

  ID                        Song number in Music · Required
  BOOL                      true or false · Track this song · Required

Example   arrtery music song request 11 false
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## music scan

```text
arrtery music scan [options]

Check the music folder for local albums and songs
Access    Owner session or full key


Example   arrtery music scan
Check     arrtery music list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## titles list

```text
arrtery titles list [options]

Browse films and shows, one page at a time
Access    Owner session or API key, including read-only

  --kind KIND               film, show · Kind of title
  --words WORDS             Match words in the name
  --tag TAG                 Filter by tag ID
  --status STATUS           missing, unwanted, not_out, wanted, ordered,
                            fetching, filing, here, suspect · Filter by unit
                            state
  --sort SORT               name, added, year · Sort order, default name
  --after CURSOR            Use data.next from the last page with the same
                            filters. Stop at null.

Example   arrtery titles list --status missing

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles show

```text
arrtery titles show ID [options]

Show a library title or one section
Access    Owner session or API key, including read-only

  ID                        Library title ID · Required
  --section SECTION         summary, seasons, files, matches, quality,
                            languages, tags · Show only this section

Example   arrtery titles show 31 --section files

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles poster

```text
arrtery titles poster POSTER --out FILE [options]

Save a poster from its local image path
Access    Owner session or API key, including read-only

  POSTER                    Last part of a poster path, including x for
                            catalogue images · Required
  --out FILE                Write a new file without overwriting an existing one
                            · Required

Example   arrtery titles poster 1 --out poster.webp

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles add

```text
arrtery titles add KIND KEY:VALUE… --monitor MONITOR [options]

Add a title by catalogue identity
Access    Owner session or full key
Review    Changing an existing title may replace monitoring, restrictions or
          holds.

  KIND                      film, show · Kind of title · Required
  KEY:VALUE…                Catalogue identity KEY:VALUE for this title ·
                            Required
  --monitor MONITOR         all, new, none, season · What to monitor · Required
  --season N                Season number, including 0 for specials ·
                            0–4294967295
  --early                   Look for a copy before the local release date
  --resolution RESOLUTION   sd, 720p, 1080p, 4k · Picture resolution
  --size SIZE               small, standard, best · Size preset
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
Pair --resolution with --size. Use --season for season monitoring.

Example   arrtery titles add film tmdb:9000041 --monitor all
Check     arrtery titles show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles monitor

```text
arrtery titles monitor ID MONITOR [options]

Choose what to monitor
Access    Owner session or full key
Review    May stop wanted items, decline requests or replace imported choices.

  ID                        Library title ID · Required
  MONITOR                   all, new, none, season, unit · What to monitor ·
                            Required
  --season N                Season number, including 0 for specials ·
                            0–4294967295
  --unit UNIT               Episode ID
  --early                   Look for a copy before the local release date
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --season and --unit
Use --season with season, --unit with unit. With none, choose at most one
  selector.

Example   arrtery titles monitor 31 season --season 2 --preview
Check     arrtery titles show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles quality

```text
arrtery titles quality ID [options]

Replace or clear a quality override
Access    Owner session or full key
Review    Replacing imported restrictions can release a hold.

  ID                        Library title ID · Required
  --resolution RESOLUTION   sd, 720p, 1080p, 4k · Picture resolution
  --size SIZE               small, standard, best · Size preset
  --inherit                 Use library defaults
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Choose exactly one of --resolution, --inherit
Choose exactly one of --size, --inherit

Example   arrtery titles quality 31 --inherit --preview
Check     arrtery titles show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles languages

```text
arrtery titles languages ID [options]

Replace or clear preferred subtitles
Access    Owner session or full key

  ID                        Library title ID · Required
  --subtitle SUBTITLE…      Subtitle language code in order, such as en or pt-br
  --no-subtitles            Use an empty list
  --inherit                 Use library defaults
  --if-revision REVISION    Require the revision returned by the previous read
Choose exactly one of --subtitle, --no-subtitles, --inherit

Example   arrtery titles languages 31 --subtitle en
Check     arrtery titles show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles tags

```text
arrtery titles tags ID [options]

Replace tags, creating any new names
Access    Owner session or full key

  ID                        Library title ID · Required
  --tag TAG…                Tag ID
  --create CREATE…          New tag name
  --clear                   Remove every tag
  --if-revision REVISION    Require the revision returned by the previous read
Do not combine --tag and --clear
Do not combine --create and --clear
Choose at least one tag or name, or clear all. Limit 256.

Example   arrtery titles tags 31 --create Short
Check     arrtery titles show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles match

```text
arrtery titles match ID --name NAME [options]
    or  arrtery titles match --input FILE [options]

Identify, ignore or mark an unlisted video
Access    Owner session or full key
Review    Rematches and permanent ignores need review.

  ID                        Library title ID · Required
  --name NAME               Exact video name or current path · Required
  --unit UNIT…              Episode ID
  --ignore                  Ignore permanently
  --unlisted                Keep as an unlisted episode
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Choose exactly one of --unit, --ignore, --unlisted
See --help --json for the full JSON input schema.

Example   arrtery titles match 31 --name short.mkv --unit 9 --preview
Check     arrtery titles show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles unmatch

```text
arrtery titles unmatch ID --folder FOLDER [options]

Send a folder back to recognition
Access    Owner session or full key
Review    Removes this folder from the title and opens a question.

  ID                        Library title ID · Required
  --folder FOLDER           Exact folder path · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery titles unmatch 31 --folder /media/films/Moon --preview
Check     arrtery questions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## titles remove

```text
arrtery titles remove ID --files FILES [options]

Remove a title from the library
Access    Owner session or full key
Review    Removes the title. Bin moves videos to the library bin. Delete
          permanently removes them.

  ID                        Library title ID · Required
  --files FILES             keep, bin, delete · Keep videos, move to the bin or
                            delete permanently · Required
  --revision N              Cleanup revision from settings cleanup show,
                            required for bin · Minimum 0
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery titles remove 14 --files keep --preview
Check     arrtery titles list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## activity list

```text
arrtery activity list [options]

Search the timeline of operations and imported events
Access    Owner session

  --action ACTION           Action code
  --outcome OUTCOME         Outcome
  --source SOURCE           Event source
  --title TITLE             Title ID
  --job JOB                 Job ID
  --trace TRACE             Trace ID
  --id ID                   Event ID
  --q Q                     Search text
  --since N                 Unix time · Minimum 0
  --until N                 Unix time · Minimum 0
  --before BEFORE           Use data.next from the last page with the same
                            filters. Stop at null.
  --limit N                 Page size · 1–200

Example   arrtery activity list --source sonarr --limit 100
Related   activity trace, blocklist list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## activity trace

```text
arrtery activity trace ID [options]

Show timings of calls in a trace
Access    Owner session

  ID                        Trace ID · Required

Example   arrtery activity trace run:1

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## blocklist list

```text
arrtery blocklist list [options]

Search blocked releases by name or reason
Access    Owner session or full key

  --words WORDS             Match words in the name
  --after CURSOR            Use data.next from the last page with the same
                            filters. Stop at null.

Example   arrtery blocklist list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## blocklist add

```text
arrtery blocklist add UNIT OFFER [options]

Block a release for one title
Access    Owner session or full key

  UNIT                      Film or episode ID · Required
  OFFER                     Release offer ID · Required
  --reason REASON           Why this release should be skipped

Example   arrtery blocklist add 1 of7
Check     arrtery blocklist list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## blocklist remove

```text
arrtery blocklist remove ID [options]

Allow a blocked release again
Access    Owner session or full key

  ID                        Item ID · Required

Example   arrtery blocklist remove 7
Check     arrtery blocklist list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## tags create

```text
arrtery tags create NAME [options]

Create a tag
Access    Owner session or full key

  NAME                      Name · Required

Example   arrtery tags create Robin
Check     arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## tags rename

```text
arrtery tags rename ID NAME [options]

Rename a tag everywhere
Access    Owner session or full key

  ID                        Item ID · Required
  NAME                      Name · Required
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery tags rename 7 Robin
Check     arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## tags remove

```text
arrtery tags remove ID [options]

Remove a tag and its assignments
Access    Owner session or full key
Review    All assignments go away. Titles and files stay.

  ID                        Item ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery tags remove 7 --preview
Check     arrtery tags list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## recognition show

```text
arrtery recognition show [options]

Inspect scanning progress, unresolved videos and blockers
Access    Owner session or full key
Wait      Recognition is idle or blocked.

  --wait                    Wait for completion until the deadline
Compare known with of, pending_titles, unclear and problem. by_root splits
  linked, waiting, unresolved and ignored videos by library. --wait also returns
  when work is blocked.

Example   arrtery recognition show
Related   questions list, health

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## recognition pause

```text
arrtery recognition pause [options]

Pause recognition
Access    Owner session or full key


Example   arrtery recognition pause
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## recognition resume

```text
arrtery recognition resume [options]

Resume recognition and scan now
Access    Owner session or full key


Example   arrtery recognition resume
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## recognition identify

```text
arrtery recognition identify ID KIND KEY:VALUE… [options]

Identify an item using a catalogue identity
Access    Owner session or full key

  ID                        Item ID · Required
  KIND                      film, show · Kind of title · Required
  KEY:VALUE…                Catalogue identity KEY:VALUE for this title ·
                            Required

Example   arrtery recognition identify 7 film tmdb:9000041
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## recognition ignore

```text
arrtery recognition ignore ID [options]

Ignore an item or a whole folder
Access    Owner session or full key
Review    Ignoring a folder affects future contents too.

  ID                        Item ID · Required
  --folder                  Include the whole folder and future contents
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery recognition ignore 7 --preview
Check     arrtery recognition show

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## downloads offers

```text
arrtery downloads offers UNIT [options]

Inspect offers and reasons for one film or episode
Access    Owner session or full key
Effect    May trigger a search at a provider.
Wait      The search finishes (looking is false).

  UNIT                      Film or episode ID · Required
  --wait                    Wait for completion until the deadline

Example   arrtery downloads offers 1

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## downloads start

```text
arrtery downloads start UNIT --offer OFFER [options]

Choose a particular offer
Access    Owner session or full key
Review    Can override a verdict, displace a download or replace a file.

  UNIT                      Film or episode ID · Required
  --offer OFFER             Offer ID from the matching search · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery downloads start 21 --offer abc --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## downloads another

```text
arrtery downloads another UNIT [options]

Seek a replacement for this copy
Access    Owner session or full key
Review    Sets aside the copy until a replacement arrives.

  UNIT                      Film or episode ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery downloads another 1 --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## downloads cancel

```text
arrtery downloads cancel ID --then THEN [options]

Cancel a download
Access    Owner session or full key
Review    May also stop the search.

  ID                        Download ID · Required
  --then THEN               next, stop · Try another release or stop looking ·
                            Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery downloads cancel abc --then next --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## downloads file

```text
arrtery downloads file ID [options]

Copy an untracked download into the library
Access    Owner session or full key

  ID                        Download ID · Required
  --unit UNIT…              Episode ID

Example   arrtery downloads file 7
Check     arrtery downloads untracked

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## downloads forget

```text
arrtery downloads forget ID [options]

Forget an untracked download
Access    Owner session or full key
Review    The source stays in place.

  ID                        Download ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery downloads forget 7 --preview
Check     arrtery downloads untracked

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## suggestions accept

```text
arrtery suggestions accept ID [options]

Accept a replacement
Access    Owner session or full key
Review    Replaces the current copy.

  ID                        Item ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery suggestions accept 7 --preview
Check     arrtery suggestions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## suggestions decline

```text
arrtery suggestions decline ID [options]

Keep the current copy
Access    Owner session or full key

  ID                        Item ID · Required

Example   arrtery suggestions decline 7
Check     arrtery suggestions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## subtitles list

```text
arrtery subtitles list UNIT [options]

Find subtitles for a missing or named language
Access    Owner session or full key
Effect    Search may use provider quota.
Wait      The search finishes (looking is false).

  UNIT                      Film or episode ID · Required
  --language LANGUAGE       Language code
  --foreign-only            Foreign dialogue only. Requires a language.
  --wait                    Wait for completion until the deadline

Example   arrtery subtitles list 1

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## subtitles search

```text
arrtery subtitles search UNIT [options]

Force a new subtitle search
Access    Owner session or full key
Effect    Uses provider quota.

  UNIT                      Film or episode ID · Required
  --language LANGUAGE       Language code
  --foreign-only            Foreign dialogue only. Requires a language.

Example   arrtery subtitles search 1
Check     arrtery subtitles list UNIT

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## subtitles take

```text
arrtery subtitles take UNIT OFFER --language LANGUAGE [options]

Choose an offer for this file and language
Access    Owner session or full key
Review    May replace existing subtitles.

  UNIT                      Film or episode ID · Required
  OFFER                     Offer ID from the matching search · Required
  --language LANGUAGE       Language code · Required
  --foreign-only            Foreign dialogue only. Requires a language.
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery subtitles take 21 abc --language en --preview
Check     arrtery subtitles list UNIT

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## subtitles reject

```text
arrtery subtitles reject TRACK [options]

Remove a wrong managed subtitle and try again
Access    Owner session or full key
Review    Removes the managed track.

  TRACK                     Managed subtitle track ID · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery subtitles reject 1 --preview
Check     arrtery downloads list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## requests list

```text
arrtery requests list [options]

Browse requests and likely storage needs
Access    Owner session or full key

  --state STATE             asked, approved, declined, all · Defaults to asked
The state filter applies to requests. watchlist counts unmatched items across
  states. waiting is awaiting a first lookup, unclear is awaiting another,
  absent was missing from the latest list. next_lookup_at is the earliest
  eligible lookup in Unix seconds.

Example   arrtery requests list
Related   news, people requesters

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## requests show

```text
arrtery requests show ID [options]

Inspect one request in any state
Access    Owner session or full key

  ID                        Item ID · Required

Example   arrtery requests show 7

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## requests approve

```text
arrtery requests approve ID [options]

Approve a request and any shared scope
Access    Owner session or full key

  ID                        Item ID · Required
  --only ONLY               new, latest · Narrow a whole-show request
  --resolution RESOLUTION   sd, 720p, 1080p, 4k · Picture resolution
  --size SIZE               small, standard, best · Size preset

Example   arrtery requests approve 69 --only latest
Check     arrtery requests show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## requests decline

```text
arrtery requests decline ID [options]

Decline a request
Access    Owner session or full key

  ID                        Item ID · Required

Example   arrtery requests decline 7
Check     arrtery requests show ID

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## people requesters

```text
arrtery people requesters [options]

List requesters, origins and approval preferences
Access    Owner session or full key

For Pulsarr, connect plex.watchlist and compare each requester’s approval policy
  here. Existing Pulsarr decisions and policies are separate from arrtery.

Example   arrtery people requesters
Related   connections fields, people approval, requests list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## people approval

```text
arrtery people approval ID APPROVE [options]

Change a requester’s approval policy
Access    Owner session or full key
Review    Always also approves pending requests.

  ID                        Item ID · Required
  APPROVE                   ask, always · Ask each time or approve automatically
                            · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read

Example   arrtery people approval 7 ask --preview
Check     arrtery people requesters

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## people merge

```text
arrtery people merge ID --into INTO [options]

Combine two people’s viewing and request histories
Access    Owner session or full key
Review    Removes the first entry. Keep the owner if either entry is the owner.

  ID                        Item ID · Required
  --into INTO               Person to keep · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
  --if-revision REVISION    Require the revision returned by the previous read
Use IDs from people list, people requesters or watching now.

Example   arrtery people merge 7 --into 9 --preview
Check     arrtery people requesters
Related   people list, watching now

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## questions answer

```text
arrtery questions answer ID CHOICE [options]

Resolve a question
Access    Owner session or full key
Review    Accepting loss, ignoring, matching a pattern or continuing despite
          risk needs review.

  ID                        Question ID, including bfilms and btv · Required
  CHOICE                    retry, removed, unlock, match, ignore, continue,
                            stop · Choose an answer offered by this question ·
                            Required
  --password-fd N           Read one password line from descriptor N, 0 for
                            stdin
  --unit UNIT…              Episode ID
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
Use --password-fd only with unlock and --unit only with match.

Example   arrtery questions answer bfilms stop
Check     arrtery questions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## watching list

```text
arrtery watching list [options]

Browse viewing history
Access    Owner session or API key, including read-only

  --who WHO                 Person ID
  --title TITLE             Title ID
  --kind KIND               film, show · Kind of title
  --media-server MEDIA_SERVER  Media server ID
  --from N                  Unix time in seconds · Minimum 0
  --until N                 Unix time in seconds · Minimum 0
  --after CURSOR            Use data.next from the last page with the same
                            filters. Stop at null.

Example   arrtery watching list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## watching totals

```text
arrtery watching totals [options]

Show daily viewing and leading people and titles
Access    Owner session or API key, including read-only

  --days N                  Number of days, default 28 · 1–366
  --who WHO                 Person ID

Example   arrtery watching totals

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## news

```text
arrtery news [options]

Read recent activity, newest first
Access    Owner session or API key, including read-only

  --after CURSOR            Use data.next from the last page with the same
                            filters. Stop at null.

Example   arrtery news

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## health

```text
arrtery health [options]

Inspect connection, storage and backup problems
Access    Owner session or API key, including read-only

  --check                   Exit 1 on any problem
For each search site, traffic shows the mode, requests reserved by this server
  in the last hour and 24 hours, effective limits and any retry time. Other apps
  can use more of the account. Reading health never spends quota.

Example   arrtery health
Related   connections list, connections test

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
```

## events

```text
arrtery events [options]

Follow changes and live sessions until interrupted
Access    Owner session or API key, including read-only
Effect    Streams changed, playing and gap. Refresh after a gap.

  --jsonl                   Write one JSON object per event
  --count COUNT             Stop after this many events

Example   arrtery events --jsonl --count 2 --timeout 10

Common options
  --no-input                Never ask a question
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
  --key-fd N                Read the API key from descriptor N
  --key-file FILE           Read the API key from a private file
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
  --server URL              Override ARRTERY_SERVER or the local default
  --timeout SECONDS         Deadline, default 30 for finite calls · 1–86400
```

## start

```text
arrtery start [options]

Start arrtery in the background and at login
Access    Local operating-system user
Effect    Registers a systemd user service or macOS LaunchAgent that listens on
          localhost. Run without sudo.

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. ·
                            1–65535
  --only-look               Lock dry run on from startup
When arrtery first opens a network share, macOS may ask for access to network
  volumes even if Terminal can read the folder. Ask the user at the Mac running
  arrtery to watch for the prompt and allow access to the intended share.

Example   arrtery start
Check     arrtery service status
Related   service remove

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## serve

```text
arrtery serve [options]

Start the server in the foreground
Access    Local operating-system user

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. ·
                            1–65535
  --address ADDRESS         Listen address, default all interfaces
  --media DIR               Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --web DIR                 Directory containing the web app

Example   arrtery serve --only-look

Common options
  --input FILE              Read public inputs as JSON from FILE or - for stdin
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

  SHELL                     bash, zsh, fish, suggest · Shell name, or suggest
                            for a list · Required
  WORD…                     For suggest, supply previous words after --
Load this script in your shell. Suggestions use offline help and never query
  your server.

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

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. ·
                            1–65535
  --alive                   Only check that the server responds
A passing check does not establish library coverage. Inspect recognition show
  and questions list before declaring setup complete.

Example   arrtery check
Related   health, recognition show, questions list

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## backup

```text
arrtery backup [DEST] [options]

Make a local backup
Access    Local operating-system user
Effect    Creates a private database backup.

  DEST                      File or directory, default the configured backup
                            folder
  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.

Example   arrtery backup

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## restore

```text
arrtery restore FILE --home DIR [options]

Restore a backup while the server is stopped
Access    Local operating-system user
Review    Replacing existing data requires a review.

  FILE                      Backup file · Required
  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery. · Required
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery restore saved.db --home /data --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## owner reset

```text
arrtery owner reset [options]

Reset the owner password on this machine
Access    Local operating-system user
Review    Signs out everyone and optionally revokes API keys.

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --password-fd N           Read one password line from descriptor N, 0 for
                            stdin
  --out FILE                Write a new file without overwriting an existing one
  --end-keys                Also revoke all API keys
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
Choose exactly one of --password-fd, --out

Example   arrtery owner reset --out password.txt --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## service install

```text
arrtery service install [options]

Install and start the background service
Access    Local operating-system user
Review    Writes service files and enables automatic startup.

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. ·
                            1–65535
  --address ADDRESS         Listen address, default all interfaces
  --media DIR               Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --user USER               Linux service account
  --root DIR                Stage service files under this directory without
                            starting anything
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID
When arrtery first opens a network share, macOS may ask for access to network
  volumes even if Terminal can read the folder. Ask the user at the Mac running
  arrtery to watch for the prompt and allow access to the intended share.

Example   arrtery service install --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## service remove

```text
arrtery service remove [options]

Stop and remove the background service
Access    Local operating-system user
Review    Disables automatic startup. Keeps data and media.

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. ·
                            1–65535
  --address ADDRESS         Listen address, default all interfaces
  --media DIR               Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --user USER               Linux service account
  --root DIR                Stage service files under this directory without
                            starting anything
  --preview                 Show effects without applying them
  --confirm REVIEW          Accept this exact preview using its review ID

Example   arrtery service remove --preview

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

## service status

```text
arrtery service status [options]

Check whether the background service runs
Access    Local operating-system user

  --home DIR                Data directory. Defaults to ARRTERY_HOME or
                            ~/.arrtery.
  --port N                  Listen port. Defaults to ARRTERY_PORT or 4747. ·
                            1–65535
  --address ADDRESS         Listen address, default all interfaces
  --media DIR               Initial folder for the folder picker
  --only-look               Lock dry run on from startup
  --user USER               Linux service account
  --root DIR                Stage service files under this directory without
                            starting anything
Exit 1 with check_failed includes the service state in error.details. A server
  started with serve runs separately from the login service.

Example   arrtery service status
Related   status, check

Common options
  --json                    Emit one JSON result and never prompt
  --no-input                Never ask a question
  --input FILE              Read public inputs as JSON from FILE or - for stdin
```

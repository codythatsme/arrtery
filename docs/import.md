# Import during setup

Each step still works without connecting an app. An import takes a snapshot. Later changes in Sonarr, Radarr or Prowlarr do not sync. Arrtery uses its own connections after setup.

| Step | Choices |
| --- | --- |
| Folders | Import shows from Sonarr, films from Radarr, or both. Confirm the folder from each app. Use **Change** if the same files have another path on this server. Choose whether to include tracking. Quality is a separate choice. |
| Search sites | Import direct Newznab or Torznab connections from Prowlarr. Enter any site key that Prowlarr masked. |
| Downloader | Review a compatible downloader from Sonarr or Radarr. Confirm the account, credentials and finished folder. |
| Quality | Keep each title’s assigned resolutions or use the library defaults. Review groups with rules that cannot be transferred. |
| Ready | Review upcoming releases and older gaps. Open a title to see its seasons, episode exceptions and quality. Choose missing releases per title. Check **Import details** and open arrtery in dry run. |

Choosing **Import** checks the app’s standard port on the arrtery machine and, if available, the last connected host. An answer to `/ping` only suggests an address. Check the address before entering the app’s API key from Settings → General. If discovery finds nothing, enter the address including the port and any reverse proxy path. The app’s browser login cannot replace its API key here.

A preview uses read-only API calls. It cannot test a downloader, search a site, run a sync, edit a source or enqueue a download. The browser session owns the preview for one hour. Restarting the server loses the preview. Removing an import discards the corresponding plan. Confirming a folder saves that local folder setting and turns on dry run straight away. Discarding a plan leaves the folder and dry run in place.

## Reviewing the import

**Importing** lists what will come over. **Not importing** groups skipped items by reason. For example, two unsupported sites share one explanation, while disabled sites have their own group. Each skipped item appears under its first blocking reason. If the display name is unsafe, look for the source ID. Longer groups show six names first. Choose **View all** to page through the rest.

Choose **Edit selection** to see the direct site addresses, change sites or adjust a downloader. Choose **Done** to review the changes. Sites you switch off appear under **Not selected**. A missing key has its own field and blocks confirmation while that site is selected.

Open **Other settings not imported** to see which settings stay behind if configured. The list describes the limits of the import. It does not mean you use every setting listed.

On **Ready**, **Import details** brings the confirmed choices together. It includes folder mappings, tracking and quality decisions, selected sites and downloader settings. Arrtery checks for conflicts with existing choices when you apply.

## What carries over

- **Library** uses TVDB or IMDb identifiers for shows and TMDB or IMDb identifiers for films. Titles without usable identifiers and titles outside the selected folder are skipped. Existing local requests and quality choices take precedence. The ordinary library scan recognizes local files. An existing folder choice on this server takes precedence. If arrtery cannot use a path, enter the path as mounted here. The import leaves names and paths alone.
- **Search sites** connect to each site’s own API in Prowlarr priority order. The Prowlarr key reads the preview only. For each selected site, arrtery keeps the site’s own address and key. If the key is hidden, copy it from your account at the site or turn that site off. The connections work independently of Prowlarr. Disabled, tagged, search-restricted and duplicate sites are skipped. Sites that rely on a specific adapter, custom search parameters, downloader routing or an unsupported API path are also skipped. Proxy, cookie and quota settings do not transfer. Check the selected sites in dry run before retiring Prowlarr, especially if other apps still use it.
- **Downloaders** support SABnzbd, qBittorrent and Transmission. Matching endpoints and accounts appear once. Masked credentials must be entered again. When the downloader address changes, enter its credential again for that address. SABnzbd and qBittorrent use a separate `arrtery` category. Check the finished folder and permissions when the two machines use different paths. No queue or download history is transferred.
- **Quality** keeps the allowed resolutions from each assigned profile. The last recognized enabled resolution is preferred. File size comes from the library default. Source rankings, cutoffs, editions, custom scores and per-source size ranges do not transfer.

## When new downloads are paused

If arrtery cannot apply a quality rule, it still imports the affected titles. It waits before downloading new copies for them. Existing files, playback and the other app’s queue are unaffected.

On **Quality**, open **Sonarr preferences** or **Radarr preferences**. Each group shows its title count and the resolutions arrtery can keep. **Show skipped rules** lists the restrictions and scores that would be lost.

Leave **Allow downloads** off to review a title later. Turn it on to keep the displayed resolutions and ignore the listed rules for that group. For example, a 1080p WEB-only profile could then accept a 1080p Blu-ray release. Dry run and your choices about missing releases still apply. If no resolution matches, choose a quality for the title after setup.

## Other settings not imported

These settings stay in Sonarr and Radarr when you import a folder.

| Setting | What it does | In arrtery |
| --- | --- | --- |
| File naming | Sets file and folder names when media is filed. | Existing paths stay as they are. New files use arrtery’s naming rules. |
| Deletion rules | Control where removed or replaced files go and how long they are kept. | Check file handling before enabling automation. |
| Import lists | Add titles from watchlists or feeds on a schedule. | Set up Plex separately for watchlist requests. |
| Blocklists | Prevent another attempt at a particular failed or rejected release. | A previously rejected release may appear again. |
| Search sites | Find available releases. | Import compatible sites from Prowlarr or add them in **Search sites**. |
| Notifications | Send alerts when events occur. | Set up **Messages** and check its destination. |
| Scripts | Run a local program when an event occurs. | No script is copied or run. |
| Accounts | Control sign-in and access to connected services. | Create an arrtery username and reconnect services. |
| History | Records downloads, failures, imports and removals. | arrtery starts its own activity record. |
| Subtitles | Control which subtitle files are handled alongside a video. | Choose languages and a subtitle source separately. |
| Media server settings | Tell a server when the library changes. | Connect Plex or Jellyfin in **Media server**. |

## Tracking

A tracked title is not permission to fill its backlog. Older gaps start off. Selecting a show’s missing episodes opts into all of its dated, monitored gaps, including episode exceptions in an otherwise untracked season. Untracked titles, skipped episodes and files the source reports present do not create requests. The space estimate for a show uses the average size of its files where available.

Known episodes need a matching aired season, episode number and date. Unknown, ambiguous and mismatched entries wait. A season flag controls new episodes in that season. Following new seasons is a separate source setting and can be turned off per show. A correction to an old episode cannot trigger an order as a new episode. The catalogue reader applies these rules again on refresh. Imported selections exclude packs, so one missing episode cannot order an entire season.

A film needs a known release date. Films with an incompatible availability rule wait for review. A source file that arrtery has not recognized is never treated as an instruction to download another copy. Check recognition and the path mapping before enabling downloads.

The final step rechecks the session, folders, identities, local choices and connection settings, then saves the approved titles and connections together. Dry run can use search quota. Before turning it off, review the results and remaining disk space, let old queues drain and turn off overlapping automation yourself. arrtery never stops the other apps.

See the [design decisions](import-decisions.md) and [API](api.md).

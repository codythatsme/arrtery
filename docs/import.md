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

A preview uses read-only API calls. It cannot test a downloader, search a site, run a sync, edit a source or enqueue a download. The browser session owns the preview for one hour. Reloading the same tab restores confirmed selections while the preview is available. Re-enter any custom connection details. Restarting the server loses the preview. Removing an import discards the corresponding plan. Confirming a folder saves that local folder setting and turns on dry run straight away. Discarding a plan leaves the folder and dry run in place.

## Reviewing the import

**Importing** separates titles, tracking choices and files reported by the source. The folder scan counts video files on disk. A tracked film can have no file, and one show can have hundreds of episodes. **Not importing** groups skipped items by reason. For example, two unsupported sites share one explanation, while disabled sites have their own group. Each skipped item appears under its first blocking reason. If the display name is unsafe, look for the source ID. Longer groups show six names first. Choose **View all** to page through the rest.

Choose **Edit selection** to see the direct site addresses, change sites or adjust a downloader. Choose **Done** to review the changes. Sites you switch off appear under **Not selected**. A missing key has its own field and blocks confirmation while that site is selected.

Open **Other settings** for a short list of settings that stay behind if configured. A preview can identify title tags and assigned quality rules. It cannot establish which settings you changed from the original defaults.

On **Ready**, **Import details** brings the confirmed choices together. It includes folder mappings, tracking and quality decisions, selected sites and downloader settings. Arrtery checks for conflicts with existing choices when you apply.

## What carries over

- **Library** uses TVDB or IMDb identifiers for shows and TMDB or IMDb identifiers for films. Titles without usable identifiers and titles outside the selected folder are skipped. Existing local requests and quality choices take precedence. The ordinary library scan recognizes local files. An existing folder choice on this server takes precedence. If arrtery cannot use a path, enter the path as mounted here. The import leaves names and paths alone.
- **Tags** come with the films and shows you import, even when you skip tracking or quality. Arrtery combines names that differ only in case and keeps the local spelling. The preview counts titles with tags and flags unavailable labels. Open a film or show to edit its tags, filter by **Tags** in the library, or rename and delete tags in **Settings → Tags**. Rules for choosing search sites, downloaders or notifications stay in the source app. Connections restricted by tags are skipped.
- **Search sites** connect to each site’s own API in Prowlarr priority order. The Prowlarr key reads the preview only. For each selected site, arrtery keeps the site’s own address and key. If the key is hidden, copy it from your account at the site or turn that site off. The connections work independently of Prowlarr. Disabled, tagged, search-restricted and duplicate sites are skipped. Sites that rely on a specific adapter, custom search parameters, downloader routing or an unsupported API path are also skipped. Proxy, cookie and quota settings do not transfer. Check the selected sites in dry run before retiring Prowlarr, especially if other apps still use it.
- **Downloaders** support SABnzbd, qBittorrent and Transmission. Matching endpoints and accounts appear once. Masked credentials must be entered again. When the downloader address changes, enter its credential again for that address. SABnzbd and qBittorrent use a separate `arrtery` category. Check the finished folder and permissions when the two machines use different paths. No queue or download history is transferred.
- **Quality** uses the allowed items of each assigned profile. The last recognized enabled resolution is preferred, and candidates outside the allowed set are rejected. SD, 720p, 1080p and 4K work the same way. Existing files stay in place. Size comes from the library default at import. A detected unsupported rule, such as a WEB-only profile, custom format scores, language restrictions or an upgrade cutoff, pauses downloads for affected titles. Quality names the affected profiles. Open the app’s preferences to check the affected counts, restrictions, cutoff and nonzero custom format scores when available. Review the group during setup or replace an individual title’s rules from Quality later. Source rankings, cutoffs, editions, custom scores and per-source size ranges are not reproduced.
- **Other settings** such as notifications, accounts, playback history, subscriptions, blocklists, renaming, deletion, subtitle and media server settings do not transfer. Review existing restrictions before switching on automation.

## Custom format scores

Arrtery can’t use scores to block or rank releases. On **Quality**, choose **Review rules** to see the affected profiles and scores. Keep the titles paused to skip download decisions, even in dry run. Choose **Use resolution only** to ignore all unmatched rules for that group and keep its allowed resolutions.

Under **Exclude releases**, choose **Full discs**, **Remuxes** or **3D releases**. These filters check release names for every show and film. For example, **Full discs** skips names marked ISO or BDMV. Unlabelled copies can slip through.

After setup, open **Settings → Release exclusions**. Saving exclusions alone keeps all pauses. To resume titles paused only for scores, turn on **Resume** and save. This permanently lifts those pauses and preserves imported resolutions. Review titles with other restrictions individually.

## Tracking

**Requests off** lists missing episodes and films that have already been released. The titles are included. To avoid a large backlog of searches, arrtery only requests the missing releases you select. Selecting a show’s missing episodes opts into all of its dated, monitored gaps, including episode exceptions in an otherwise untracked season. Untracked titles, skipped episodes and files the source reports present do not create requests. The space estimate for a show uses the average size of its files where available.

Known episodes need a matching aired season, episode number and date. Unknown, ambiguous and mismatched entries wait. A season flag controls new episodes in that season. Following new seasons is a separate source setting and can be turned off per show. A correction to an old episode cannot trigger an order as a new episode. The catalogue reader applies these rules again on refresh. Imported selections exclude packs, so one missing episode cannot order an entire season.

A film needs a known release date. Films with an incompatible availability rule wait for review. A source file that arrtery has not recognized is never treated as an instruction to download another copy. Check recognition and the path mapping before enabling downloads.

The final step rechecks the session, folders, identities, local choices and connection settings, then saves the approved titles and connections together. Dry run can use search quota. Before turning it off, review the results and remaining disk space, let old queues drain and turn off overlapping automation yourself. arrtery never stops the other apps.

See the [design decisions](import-decisions.md) and [API](api.md).

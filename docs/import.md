# Import during setup

Each step still works without connecting an app. An import takes a snapshot. Later changes in Sonarr, Radarr or Prowlarr do not sync. Arrtery uses its own connections after setup.

At **Library folders**, open **Import from Sonarr, Radarr or Prowlarr**. Choose a source and enter its server address with the port and any reverse proxy path. **Find server** can suggest addresses. Check the address before entering the source API key from Settings → General. Choose **Read preview**. Repeat for each app you want to include.

The server uses read-only calls for previews. Each preview belongs to the browser session for one hour. Reloading the tab restores selections while the preview is available. Re-enter custom connection details. Restarting the server loses the preview. **Discard** removes a preview.

## Reviewing the import

1. Select the original folder and enter its path on this machine under **Local folder**. Choose whether to import monitoring, upcoming releases and assigned resolutions. Choose **Skip library** to import only connections.
2. Open a title to review its seasons, exceptions, missing releases and quality restrictions. Partial shows come first. For a long list, use **Filter titles** or show only titles with missing releases. Review the skipped items grouped by reason.
3. Select each site or downloader you want. Check the account, credentials and finished folder. Enter a replacement credential for a masked key or a changed address.
4. Choose **Apply import** and confirm. This turns on dry run and saves the approved choices together. Check the folders before continuing setup.

## What carries over

- **Library** uses TVDB or IMDb identifiers for shows and TMDB or IMDb identifiers for films. Titles without usable identifiers and titles outside the selected folder are skipped. Existing local requests and quality choices take precedence. The ordinary library scan recognizes local files. An existing folder choice on this server takes precedence. If arrtery cannot use a path, enter the path as mounted here. The import leaves names and paths alone.
- **Tags** come with the films and shows you import, even when you skip tracking or quality. Arrtery combines names that differ only in case and keeps the local spelling. The preview counts titles with tags and flags unavailable labels. Open a film or show to edit its tags, filter by **Tags** in the library, or rename and delete tags in **Settings → Tags**. Rules for choosing search sites, downloaders or notifications stay in the source app. Connections restricted by tags are skipped.
- **Search sites** connect to each site’s own API in Prowlarr priority order. The Prowlarr key reads the preview only. For each selected site, arrtery keeps the site’s own address and key. If the key is hidden, copy it from your account at the site or turn that site off. The connections work independently of Prowlarr. Disabled, tagged, search-restricted and duplicate sites are skipped. Sites that rely on a specific adapter, custom search parameters, downloader routing or an unsupported API path are also skipped. Proxy, cookie and quota settings do not transfer. Check the selected sites in dry run before retiring Prowlarr, especially if other apps still use it.
- **Downloaders** support SABnzbd, qBittorrent and Transmission. Matching endpoints and accounts appear once. Masked credentials must be entered again. When the downloader address changes, enter its credential again for that address. SABnzbd and qBittorrent use a separate `arrtery` category. Check the finished folder and permissions when the two machines use different paths. No queue or download history is transferred.
- **Quality** uses the allowed items of each assigned profile. The last recognized enabled resolution is preferred, and candidates outside the allowed set are rejected. SD, 720p, 1080p and 4K work the same way. Existing files stay in place. Size comes from the library default at import. A detected unsupported rule, such as a WEB-only profile, custom format scores, language restrictions or an upgrade cutoff, pauses downloads for affected titles. Check the profile details and warnings in the preview. You can also change an individual title’s quality later. Source rankings, cutoffs, editions, custom scores and per-source size ranges are not reproduced.
- **Other settings** such as notifications, accounts, playback history, subscriptions, renaming, deletion, subtitle and media server settings do not transfer. Review existing restrictions before switching on automation.

## Blocked releases

Turn on **Preview blocked releases** before reading Sonarr or Radarr. Under **Blocked releases**, filter the selected folder by title, release, site or reason. Choose individual entries or **Select this page** for up to 25 at a time. All start unchecked. Changing folders clears the selection. Applying the import skips blocks for conflicting or skipped titles. No block creates a request, a failure or a retry.

These apps supply a release name without a verified fingerprint. A selected name blocks **every upload with that exact name and download method for this title**, including other sites. Torrent files and magnets count together. Leave a name unchecked if another upload might reuse it. A season pack affects only that release.

Arrtery checks the library IDs, the title in the release name, the film year when available and the episodes referenced by Sonarr. Alternate titles and episodes with different numbering may be skipped. It skips missing, conflicting or unsafe entries and unsupported methods. For duplicate names on the same title and method it keeps the most recent dated record. The preview shows the source site when safe, a category for recognized reasons and the original time when valid. Download links, raw diagnostics and source block IDs stay out of the preview.

The read is limited to 5,000 entries per app, 100 pages of up to 100 entries, 8 MiB per page and two minutes between the start and the last page request. Each request times out after 15 seconds. A failed, repeated or incomplete page or a changing total leaves the entire blocklist out. Other choices stay available. Read the preview again to retry.

## Custom format scores

arrtery cannot use custom scores to block or rank releases. Under **Review quality rules**, open **Profile details** to see the scores. **Use resolution only** drops unmatched rules for that group while retaining its allowed resolutions. You can also change one title at a time. Confirm the number of titles to keep paused before applying. Dry run skips download decisions for paused titles.

During setup or in **Settings → Quality**, you can exclude full discs, remuxes or 3D releases by name. Unlabelled copies can slip through. Saving exclusions alone keeps all pauses. The option to permanently resume titles paused for scores preserves imported resolutions. Review titles with other restrictions individually.

## Tracking

**Request missing releases** includes episodes and films that have already been released. To avoid a large backlog of searches, arrtery only requests the missing releases you select. Selecting a show’s missing episodes opts into all of its dated, monitored gaps, including episode exceptions in an otherwise untracked season. Untracked titles, skipped episodes and files the source reports present do not create requests.

Known episodes need a matching aired season, episode number and date. Unknown, ambiguous and mismatched entries wait. A season flag controls new episodes in that season. Following new seasons is a separate source setting and can be turned off per show. A correction to an old episode cannot trigger an order as a new episode. The catalogue reader applies these rules again on refresh. Imported selections exclude packs, so one missing episode cannot order an entire season.

A film needs a known release date. Films with an incompatible availability rule wait for review. A source file that arrtery has not recognized is never treated as an instruction to download another copy. Check recognition and the path mapping before enabling downloads.

Applying the import rechecks the session, folders, identities, local choices and connection settings, then saves the approved titles and connections together. Dry run can use search quota. Before turning it off, review the results and remaining disk space, let old queues drain and turn off overlapping automation yourself. arrtery never stops the other apps.

See the [design decisions](import-decisions.md) and [API](api.md).

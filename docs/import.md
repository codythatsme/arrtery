# Import during setup

Each step still works without connecting an app. An import takes a snapshot. Later changes in Sonarr, Radarr or Prowlarr do not sync. Arrtery uses its own connections after setup.

At **Library folders**, select **Import** and choose Sonarr, Radarr or Prowlarr. Arrtery looks for the app when you select it. Check the server address, including the port and any reverse proxy path. Enter the source API key from Settings → General. For activity or blocked releases, open **More to preview** before choosing **Read preview**.

Previews are read-only and belong to your signed-in session for one hour. Reloading the tab restores your selections while the previews are available. Re-enter custom connection details. Restarting the server loses the previews. **Discard** removes a preview.

## Reviewing the import

1. For Sonarr or Radarr, check **Importing** and **Not importing**. Choose **Edit selection** to check the original folder and its path on the arrtery server under **Local folder**. Choose **Skip library** to bring over settings alone.
2. Select the downloaders, notifications and other settings you want. In Prowlarr, choose each search site to include. Enter a replacement credential for a masked key or a changed address. Choose **Keep selection**. Repeat for any other apps.
3. Continue from **Library folders** to save the local paths. **Continue in dry run** also turns on dry run. You can check the selected sites and downloaders in their own steps. **Search sites** also lets you start a Prowlarr import.
4. At **Video quality**, review any rules that cannot transfer. If you’re importing monitored titles, **Tracking** follows **Subtitles**. Open **Review titles** to check seasons, exceptions and older gaps. Partial shows come first. Use **Filter titles** on a long list or show only titles with missing releases.
5. At **Review setup**, open **Import details** to check or change selections. With dry run on, choose **Apply import** and confirm to save all selected apps together. Check the result before choosing **Finish setup**. Finishing permanently closes imports.

## What carries over

- **Library** uses TVDB or IMDb identifiers for shows and TMDB or IMDb identifiers for films. Titles without usable identifiers and titles outside the selected folder are skipped. Existing local requests and quality choices take precedence. The ordinary library scan recognizes local files. An existing folder choice on this server takes precedence. If arrtery cannot use a path, enter the path as mounted here. The import leaves names and paths alone.
- **Tags** come with the films and shows you import, even when you skip tracking or quality. Arrtery combines names that differ only in case and keeps the local spelling. The preview counts titles with tags and flags unavailable labels. Open a film or show to edit its tags, filter by **Tags** in the library, or rename and delete tags in **Settings → Tags**. Rules for choosing search sites, downloaders or notifications stay in the source app. Connections restricted by tags are skipped.
- **Search sites** connect to each site’s own API in Prowlarr priority order. The Prowlarr key reads the preview only. For each selected site, arrtery keeps the site’s own address and key. If the key is hidden, copy it from your account at the site or turn that site off. The connections work independently of Prowlarr. Disabled, tagged, search-restricted and duplicate sites are skipped. Sites that rely on a specific adapter, custom search parameters, downloader routing or an unsupported API path are also skipped. Proxy, cookie and quota settings do not transfer. Check the selected sites in dry run before retiring Prowlarr, especially if other apps still use it.
- **Downloaders** support SABnzbd, qBittorrent and Transmission. Matching endpoints and accounts appear once. Masked credentials must be entered again. When the downloader address changes, enter its credential again for that address. SABnzbd and qBittorrent use a separate `arrtery` category. Check the finished folder and permissions when the two machines use different paths. No active queue is transferred.
- **Quality** uses the allowed items of each assigned profile. The last recognized enabled resolution is preferred, and candidates outside the allowed set are rejected. SD, 720p, 1080p and 4K work the same way. Existing files stay in place. Size comes from the library default at import. A detected unsupported rule, such as a WEB-only profile, custom format scores, language restrictions or an upgrade cutoff, pauses downloads for affected titles. Check the profile details and warnings in the preview. You can also change an individual title’s quality later. Source rankings, cutoffs, editions, custom scores and per-source size ranges are not reproduced.
- **Removed videos** can carry over a [retention period](#removed-videos) for the selected library. Automatic moves and permanent deletion start off.
- **Notifications** from Sonarr and Radarr can become paused Discord, Slack, Gotify or custom HTTP destinations. Review up to 64 per app (1 MiB response limit). The preview shows matching events for grabs, imports, upgrades, renames, title additions and removals and file removals. Import and import-complete flags share one selection. Choices apply to the whole arrtery library. Health and application events, manual intervention and deletion during an upgrade have no direct match.
- Arrtery skips scripts, disabled or tag-restricted destinations, unsupported methods or accounts, and destinations with no matching events. Existing names and addresses take precedence. Only a bare HTTP origin explicitly marked public can transfer. Webhook paths, headers, templates and credentials stay behind. Open [Notifications](notifications.md) in Settings, enter missing addresses and tokens, turn off **Pause notifications**, test and save. Reading and applying a preview never contacts a destination.
- **Other settings** such as accounts, playback history, empty-folder cleanup, subtitle and media server settings do not transfer. Review existing restrictions before switching on automation.

## Activity history

Select **Preview activity history** under **More to preview** before reading Sonarr or Radarr. In **Edit selection → Activity history**, expand the event count to review dates and skipped records, then choose **Import activity from all folders** to include those events. To bring across only history, choose **Skip library** and leave connections unchecked. If a page fails or the source changes during the preview, retry the preview or continue without history.

Arrtery reads up to the latest 5,000 records per app. Supported events include grabs, imports, download failures, ignored downloads, file deletions and renames. Unknown events, missing or invalid dates, future dates and unusable event IDs are skipped. History is labelled by source in **Activity**. It never starts a download, changes monitoring, adds an incident or sends an alert. Playback stays in **Watch history**.

Events link to matching library titles by catalogue ID. Missing, removed or conflicting titles leave an unlinked event. Reusing the same app address skips saved event IDs. Changing the address can import the same events twice. Release names, file paths, error text and downloader identifiers from history are discarded.

## File names

Open **Edit selection → File names → Preview file names and differences**. Check each proposed path and the list of supported choices. Select **Import TV naming** or **Import film naming** to use those choices for new downloads across the corresponding library, even if you skip the titles. Both options start off. Each library keeps any saved naming settings. You can edit [file names](file-names.md) after setup.

The preview still reads the library before you choose what to apply. The limits are 20,000 titles and 250,000 episodes per app. Naming adds one read of `GET /api/v3/config/naming` per app, limited to 64 KiB and 1,024 bytes per format. A missing or unusable format leaves that part at the arrtery default. A failed read leaves the rest of the import available. The preview never displays the source format text.

- [Sonarr naming](https://wiki.servarr.com/sonarr/settings#episode-naming) can supply series title, year, TVDB or IMDb folder ID, common season and specials folders, and standard files with `S{season:00}E{episode:00}`, optional series and episode titles and quality. Daily, anime, per-show folder choices and numeric multi-episode styles do not transfer.
- [Radarr naming](https://wiki.servarr.com/radarr/settings#movie-naming) can supply film title, release year, TMDB or IMDb folder ID and optional quality.
- Standard file names can use dashes, spaces or dots. Quality maps to measured resolution alone. Clean titles use arrtery’s punctuation rules. When renaming is off, the inactive file format is skipped. Arrtery still names new downloads.
- Unsupported formats are skipped as a whole for that component. These include custom formats, release groups, editions, media details, arbitrary text and original file names. Rules for punctuation, automatic renaming and folder maintenance stay in the source app.

## Removed videos

In **Edit selection**, select **Save … days for removed videos** to copy the period to TV shows from Sonarr or films from Radarr. This choice starts unchecked. Check **Local folder** first. Changing the folder clears the selection. A saved local policy takes precedence. Review the two separate actions later in **Settings → Removed videos**. [Recovery and limits](folders.md#removed-videos).

The [Sonarr API](https://raw.githubusercontent.com/Sonarr/Sonarr/develop/src/Sonarr.Api.V3/openapi.json) and [Radarr API](https://raw.githubusercontent.com/Radarr/Radarr/develop/src/Radarr.Api.V3/openapi.json) each expose `GET /api/v3/config/mediamanagement`. One optional read per preview (up to 64 KiB) checks that `recycleBin` is configured and `recycleBinCleanupDays` is a whole number from 1 to 3650. The [Sonarr settings](https://wiki.servarr.com/sonarr/settings) and [Radarr settings](https://wiki.servarr.com/radarr/settings) describe their own bins. Arrtery treats zero as unspecified. Missing, duplicate, invalid or unavailable values leave the choice unavailable. Other imports can still proceed.

Arrtery never uses the source bin path to access files, returns it to the browser or imports its contents. No source deletion flags, empty-folder rules, scripts or accounts come across. Applying a period in dry run saves only the number. It creates no bin, deadlines or permission to delete.

## Blocked releases

Turn on **Preview blocked releases** under **More to preview** before reading Sonarr or Radarr. In **Edit selection → Blocked releases**, filter the selected folder by title, release, site or reason. Choose individual entries or **Select this page** for up to 25 at a time. All start unchecked. Changing folders clears the selection. Applying the import skips blocks for conflicting or skipped titles. No block creates a request, a failure or a retry.

These apps supply a release name without a verified fingerprint. A selected name blocks **every upload with that exact name and download method for this title**, including other sites. Torrent files and magnets count together. Leave a name unchecked if another upload might reuse it. A season pack affects only that release.

Arrtery checks the library IDs, the title in the release name, the film year when available and the episodes referenced by Sonarr. Alternate titles and episodes with different numbering may be skipped. It skips missing, conflicting or unsafe entries and unsupported methods. For duplicate names on the same title and method it keeps the most recent dated record. The preview shows the source site when safe, a category for recognized reasons and the original time when valid. Download links, raw diagnostics and source block IDs stay out of the preview.

The read is limited to 5,000 entries per app, 100 pages of up to 100 entries, 8 MiB per page and two minutes between the start and the last page request. Each request times out after 15 seconds. A failed, repeated or incomplete page or a changing total leaves the entire blocklist out. Other choices stay available. Read the preview again to retry.

## Custom format scores

arrtery cannot use custom scores to block or rank releases. In **Video quality**, open the imported profile to see the scores under **Rules that won’t transfer**. **Allow downloads without these rules** drops unmatched rules for that group while retaining its allowed resolutions. You can also change one title at a time. Confirm the number of titles to keep paused before applying. Dry run skips download decisions for paused titles.

During setup or in **Settings → Quality**, you can exclude full discs, remuxes or 3D releases by name. Unlabelled copies can slip through. Saving exclusions alone keeps all pauses. The option to permanently resume titles paused for scores preserves imported resolutions. Review titles with other restrictions individually.

## Tracking

**Request missing releases** includes episodes and films that have already been released. To avoid a large backlog of searches, arrtery only requests the missing releases you select. Selecting a show’s missing episodes opts into all of its dated, monitored gaps, including episode exceptions in an otherwise untracked season. Untracked titles, skipped episodes and files the source reports present do not create requests.

Known episodes need a matching aired season, episode number and date. Unknown, ambiguous and mismatched entries wait. A season flag controls new episodes in that season. Following new seasons is a separate source setting and can be turned off per show. A correction to an old episode cannot trigger an order as a new episode. The catalogue reader applies these rules again on refresh. Imported selections exclude packs, so one missing episode cannot order an entire season.

A film needs a known release date. Films with an incompatible availability rule wait for review. A source file that arrtery has not recognized is never treated as an instruction to download another copy. Check recognition and the path mapping before enabling downloads.

Applying the import rechecks the session, folders, identities, local choices and connection settings, then saves the approved titles and connections together. Dry run can use search quota. Before turning it off, review the results and remaining disk space, let old queues drain and turn off overlapping automation yourself. arrtery never stops the other apps.

See the [design decisions](import-decisions.md) and [API](api.md).

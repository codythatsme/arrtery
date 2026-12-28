# Setup design decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Keep the seven setup steps and open details within them | Add a migration wizard or a single import page | People can mix imported and manual settings, or skip a service. |
| Start discovery when Import is pressed | Separate Find button, scan a subnet or always require manual entry | Checking the local machine and last connected host keeps discovery quick. The owner sees the destination before entering a key. |
| Ask for the source app’s API key even on the same machine | Collect a username and password or reuse a browser session | [Sonarr](https://wiki.servarr.com/sonarr/settings#security), [Radarr](https://wiki.servarr.com/radarr/settings#security) and [Prowlarr](https://wiki.servarr.com/prowlarr/settings#security) document API keys for external apps. Local sign-in settings do not guarantee equivalent access. |
| Keep the preview in the signed-in session | Upload database files or save source credentials in settings | A one-time import needs no enduring access to library managers. |
| Offer titles alone and tracking separately | Import all monitored gaps or only files on disk | A missing file says nothing about whether someone wants it downloaded. |
| Preserve each assigned resolution set | Toggle individual resolutions or infer intent from the file | A strict limit must survive a change to the library default. |
| Pause unmatched rules on affected titles | Relax them silently or block the whole import | An owner can review a group while other titles stay independent. |
| Use read-only API previews with a one-hour lifetime | Direct database import, a saved export, or continuous sync | A snapshot can be discarded, keeps source credentials temporary and leaves the running apps alone. |
| Turn on dry run when confirming the first import | Wait until the end or rely on a warning | A library scan can begin as soon as a folder is chosen. Dry run also remains on when the owner discards the plan. |
| Confirm one folder per media kind | Combine roots, move files, or guess a path mapping | arrtery has one active root per kind. The review counts titles that would be left out. |
| Import direct site addresses and site keys in priority order | Use [Prowlarr’s search endpoint](https://wiki.servarr.com/prowlarr/search) or open its database | Searches and downloads must still work with Prowlarr offline. [Prowlarr masks site credentials in its API](https://github.com/Prowlarr/Prowlarr/pull/1963). Ask only for unavailable keys. Sites needing adapters stay out of the import. |
| Skip restricted connections | Enable all tagged or manual-only sites or invent equivalent routing | A broader connection could search a service the owner had restricted. |
| Show matching downloaders once and use a separate category where supported | Reuse another app’s queue or create a client per library | Matching endpoint and account identify a shared client. Uncategorized fallback can mix jobs. |
| Group quality exceptions by rule, with an explicit override for that group | Ask once for all profiles or prompt for every title | Review effort follows the number of distinct rules. One group cannot relax another group’s limits. |
| Take file size from the chosen library default at import | Infer size from existing files or translate source-specific cutoffs | Neither the file nor a source cutoff establishes a single preferred size. |
| Show partial shows first and page through 25 titles | Sort only by title or present one long list | People can check their most consequential exceptions quickly on a phone. |
| Separate upcoming releases, new seasons and older gaps | Translate a tracked series into a whole-show request | Older gaps are opt-in per title and new seasons follow the original rule. |
| Require a matching episode number and date and skip packs | Trust numbering alone or accept a pack and discard extras later | An ambiguous or oversized download consumes disk space before filing can correct it. |
| Keep explicit selections on catalogue refresh | Save a one-time list or poll the source indefinitely | New episodes can arrive in eligible seasons without reactivating skipped episodes. |
| Preserve local edits and skip conflicts | Replace existing settings or merge requests automatically | An existing request or different login can have consequences outside setup. |
| Allow a different downloader address and ask for the credential again | Guess a container hostname, forward the original secret automatically, or require manual setup from scratch | A loopback or container address can resolve to another service from arrtery’s machine. |
| Add title search on long lists and a missing-only view | Rely on paging through every title | A specific long-running show should be easy to check even in a large library. |

## Import review

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Show what transfers and the important omissions at each choice, with more detail on demand | A full settings checklist, a separate wizard or only a final warning | The consequence is visible while the choice can still be changed. |
| Separate observed differences from a short list of settings to check | Guess which settings the owner changed or read every settings endpoint | The preview can establish what is present without knowing the original defaults. |
| Group skipped items by their first blocking reason and list names beneath it | Counts alone, an explanation under each row, or a warning panel above the choices | People can identify each missing item without reading the same explanation repeatedly. |
| Fall back to the source ID for unsafe names | Omit the item entirely or show the original name | The count remains accurate without displaying credentials or malformed text. |
| Show six names in long groups, then pages of 25 | Render every title, or show only a count | A short preview leaves room for exclusions. Paging keeps the rest available even for very large libraries. |
| Keep a missing site key visible in the review and put optional changes under Edit selection | Always show the switches and every field, or hide all fields in a separate editor | People can resolve a required field without opening the editor. |
| Separate sites switched off during setup from disabled sites in Prowlarr | Merge both into a disabled group | Only the first group can be turned back on here. |
| Offer manual setup when every connection is excluded | Leave a disabled confirmation button with a zero count | The reasons stay visible and the next action works. |
| Show every detected restriction on a profile together | Show one warning at a time or repeat warnings per title | An owner can see all the rules that would be relaxed before accepting a simpler choice. |
| Make Import details optional on Ready | Require a separate confirmation step or show every detail on Ready | A combined review is available without lengthening the normal setup flow. |
| Use Skip tracking and Include tracking | Call the first choice Titles only or turn off all quality preferences with tracking | Quality remains an independent choice for each library. |
| Count upcoming releases, new seasons and older gaps separately | Use one tracked total or one switch for every missing release | A person can follow new episodes without requesting years of earlier ones. |
| Keep a different local folder when the original folder changes | Always copy the new source path or clear the local field | The server can have a different mount point. Both paths appear together in the review. |
| Name the downloader settings and say whether a fresh login is needed | Show the credential or label every connection as ready | The owner can check what will be saved without exposing a secret or implying the login was tested. |
| Discard a hidden replacement login when confirming the original address | Keep the last typed value even after hiding its field | The submitted settings must agree with the review. A masked source login still requires a replacement. |
| Show resolutions under the profile name and identify unsupported rules separately | Label the whole profile as skipped or group only by resolution | The same profile can supply a usable resolution while its source or scoring rules need review. |

## Walkthrough revisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Show the address and key prompt in Folders after discovery | A separate connection page, or a success tick after a ping | Discovery cannot establish permission to read the library. Show a tick once the preview is accepted. |
| Use the imported folder by default and offer Change | Always ask for the path or assume identical mounts | Common setups need no typing. A different mount and a rejected path remain recoverable. |
| Show how many titles have new downloads paused on Quality | List profile names or every rule on the first screen | The owner can see what is paused and why. Preferences show the resolutions each group keeps and the rules it would lose. |
| Keep the subtitle form visible after connection | Replace it with a separate success page or advance automatically | An owner can check the account and edit it. A change requires a fresh connection check. |

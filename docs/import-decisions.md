# Setup design decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Start imports from Library folders or Search sites | Add a separate migration wizard | One preview per source brings folder, tracking, quality and connection choices together. The remaining setup steps still work independently. |
| Look for an app when the owner selects it | Scan every app on arrival or require a separate search | Only the chosen source is checked. The owner can correct the address before entering a key. |
| Keep the preview in the signed-in session | Upload database files or save source credentials in settings | A one-time import needs no enduring access to library managers. |
| Review exact release names per title and method | Match by similar names or apply all blocks automatically | Public blocklists lack payload fingerprints. Even an exact name can identify more than one upload across sites. |
| Offer titles alone and tracking separately | Import all monitored gaps or only files on disk | A missing file says nothing about whether someone wants it downloaded. |
| Preserve each assigned resolution set | Toggle individual resolutions or infer intent from the file | A strict limit must survive a change to the library default. |
| Pause unmatched rules on affected titles | Relax them silently or block the whole import | An owner can review a group while other titles stay independent. |
| Use read-only API previews with a one-hour lifetime | Direct database import, a saved export, or continuous sync | A snapshot can be discarded, keeps source credentials temporary and leaves the running apps alone. |
| Turn on dry run before applying an import | Rely on a warning | The imported settings take effect with downloads paused. A failed attempt leaves dry run enabled. |
| Confirm one folder per media kind | Combine roots, move files, or guess a path mapping | arrtery has one active root per kind. The review counts titles that would be left out. |
| Import direct site addresses and site keys in priority order | Use manager feeds or require manual recreation | Searches and downloads must still work with the source app offline. Ask only for unavailable keys. Sites needing adapters stay out of the import. |
| Skip restricted connections | Enable all tagged or manual-only sites or invent equivalent routing | A broader connection could search a service the owner had restricted. |
| Show matching downloaders once and use a separate category where supported | Reuse another app’s queue or create a client per library | Matching endpoint and account identify a shared client. Uncategorized fallback can mix jobs. |
| Group quality exceptions by rule, with an explicit override for that group | Ask once for all profiles or prompt for every title | Review effort follows the number of distinct rules. One group cannot relax another group’s limits. |
| Take file size from the chosen library default at import | Infer size from existing files or translate source-specific cutoffs | Neither the file nor a source cutoff establishes a single preferred size. |
| Show partial shows first and page through 25 titles | Sort only by title or present one long list | People can check their most consequential exceptions quickly on a phone. |
| Separate upcoming releases, new seasons and older gaps | Translate a tracked series into a whole-show request | Older gaps are opt-in per title and new seasons follow the original rule. |
| Require a matching episode number and date and skip packs | Trust numbering alone or accept a pack and discard extras later | An ambiguous or oversized download consumes disk space before filing can correct it. |
| Keep explicit selections on catalogue refresh | Save a one-time list or poll the source indefinitely | New episodes can arrive in eligible seasons without reactivating skipped episodes. |
| Offer one inactive retention period per selected library | Adopt the source bin and deletion policy | A remote path can name unrelated local files. Zero days is ambiguous. Moving replacements and expiring new entries each need a local review. |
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
| Show credentials and folder settings for selected connections | Move editing to a separate screen | People see which values are missing and where the credential will go. |
| Separate sites switched off during setup from disabled sites in Prowlarr | Merge both into a disabled group | Only the first group can be turned back on here. |
| Allow an empty preview to be discarded | Apply an empty selection | People can continue with manual setup after reviewing why connections were excluded. |
| Show every detected restriction on a profile together | Show one warning at a time or repeat warnings per title | An owner can see all the rules that would be relaxed before accepting a simpler choice. |
| Confirm the combined import at Review | Apply one source at a time | The owner can check folders, quality and tracking together and edit each preview before committing. |
| Use separate switches for monitoring and quality | Bundle both choices | Quality remains an independent choice for each library. |
| Count upcoming releases and older gaps per title | Use one tracked total | Following new episodes does not require ordering older gaps. |
| Keep a different local folder when the original folder changes | Always copy the new source path or clear the local field | The server can have a different mount point. Both paths appear together in the review. |
| Name the downloader settings and say whether a fresh login is needed | Show the credential or label every connection as ready | The owner can check what will be saved without exposing a secret or implying the login was tested. |
| Clear a replacement credential when the address changes | Keep the last typed value | A credential must only be sent to its intended destination. |
| Show resolutions under the profile name and identify unsupported rules separately | Label the whole profile as skipped or group only by resolution | The same profile can supply a usable resolution while its source or scoring rules need review. |

## Walkthrough revisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Show the address and key prompt together | Hide the key prompt until discovery succeeds | People can connect directly when discovery is unavailable. |
| Fill in the local path from the source and keep it editable | Always require a new path | A different mount can be selected without changing the source. |
| Group affected titles by profile and rule in Video quality | Summarize all unmatched preferences in one count | People can review each restriction and explicitly keep affected titles paused. |
| Choose languages before connecting a subtitle provider | Show the entire provider form with the language choices | People who leave subtitles off can continue immediately. A single available service opens directly. |

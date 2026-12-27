# Changes since the previous review

Compared with the version in the annotated screenshots. [All wording changes](WORDING.md).

This list groups adjacent changes to text in the app, server and example responses. Each line points to the revised source, or the original source for a deletion. The symbol ⏎ separates neighbouring strings. The galleries show the complete rendered text, including names, dates and counts.

```text
contract/health.trouble.json:51  Recovery  "Disk for shows not found. Reconnect it." -> "Disk for shows not found. Reconnect it to resume. arrtery won’t remove titles while the disk is offline."
contract/health.trouble.json:67  Recovery  "Folder /mnt/backups not found." -> "Folder /mnt/backups not found. Check the path and make sure the backup disk is connected."
contract/questions.json:6  Recovery  added -> "Check the download page or file name for the password to unpack this archive."
contract/questions.json:24  Context  "No episode in the name" -> "The file name has no episode number. Choose the episode that matches this video."
contract/questions.json:55  Consequence  added -> "The downloader no longer lists these downloads. Did you remove them?"
contract/questions.json:71  Recovery  "14 videos missing" -> "14 videos missing. If the disk is offline, reconnect it and wait for the files to return."
contract/questions.json:112  Recovery  "3 bad copies" -> "3 copies failed. Try another copy now or wait for the next search."
contract/questions.json:134  Context  "May hold Nine Quiet Miles and Copper Weather" -> "These folders may contain Nine Quiet Miles and Copper Weather. Downloads are paused to avoid duplicates."
server/app/activity.blood:310  Plain language  "No downloader" -> "No downloader connected. Add one in Settings."
server/app/activity.blood:449  Consequence  added -> "The downloader no longer lists this download. Did you remove it? ⏎ The downloader no longer lists these downloads. Did you remove them?"
server/app/activity.blood:455  Recovery  added -> "Check the download page or file name for the password to unpack this archive."
server/app/activity.blood:461  Plain language  added -> "The file name has no episode number. Choose the episode that matches this video."
server/app/activity.blood:459  Remove repetition  "No episode in the name" -> deleted
server/app/activity.blood:470  Plain language  added -> "} else {"
server/app/activity.blood:467  Remove repetition  "} else {" -> deleted
server/app/activity.blood:497  Recovery  "${x.copies} bad copies" -> "${x.copies} copies failed. Try another copy now or wait for the next search."
server/app/activity.blood:512  Plain language  added -> "This folder ⏎ These folders ⏎ $folders may contain $which. Downloads are paused to avoid duplicates."
server/app/activity.blood:508  Remove repetition  "May hold $which" -> deleted
server/app/backups.blood:56  Recovery  "Folder $folder not found." -> "Folder $folder not found. Check the path and make sure the backup disk is connected."
server/app/backups.blood:57  Recovery  "No permission to write in $folder" -> "No permission to write in $folder. Choose a writable backup folder."
server/app/desks.blood:97  Recovery  "No search site ⏎ No downloader ⏎ No folder for ${what_is_in(root)} ⏎ Disk for ${what_is_in(root)} not found" -> "No search site connected. Add one in Settings. ⏎ No downloader connected. Add one in Settings. ⏎ Disk for ${what_is_in(root)} not found. $WAITS"
server/app/disk.blood:95  Plain language  "No folder for ${what_is_in(id)}" -> "No folder for ${what_is_in(id)}. Choose one in Settings."
server/app/disk.blood:340  Plain language  "Disk for $whose is full" -> "Disk for $whose is full. Free up space to resume."
server/app/disk.blood:343  Recovery  "Disk for $whose is FAT32 and holds no file over 4 GB. Reformat it." -> "Disk for $whose is FAT32 and cannot store files over 4 GB. Choose another disk."
server/app/ground.blood:28  Recovery  "Reconnect it." -> "Reconnect it to resume. arrtery won’t remove titles while the disk is offline."
server/app/ground.blood:33  Recovery  "No permission to read $path" -> "No permission to read $path. Grant read access to the account running arrtery."
server/app/seek.blood:796  Plain language  "No search site" -> "No search site connected. Add one in Settings."
server/core/book.blood:383  Recovery  "{it}: password needed" -> "{it}: enter the password to unpack this download"
server/core/status.blood:171  Recovery  "Password needed" -> "A password is required to unpack this download."
server/extensions/newznab/newznab.blood:42  Recovery  "Password needed, not named by the site" -> "Required to unpack this download. The site did not provide it."
server/extensions/newznab/newznab.blood:43  Recovery  "May need a password" -> "May be required to unpack this download"
server/extensions/sabnzbd/failure.blood:63  Recovery  "Password needed" -> "A password is required to unpack this download."
server/extensions/usenet/mending.blood:378  Recovery  "Password needed" -> "A password is required to unpack this download."
server/shared/unpack/ring.blood:54  Recovery  "Password needed" -> "A password is required to unpack this download."
ui/app/src/api/mod.rs:33  Recovery  "arrtery is not responding" -> "arrtery is not responding. Check that the server is running and that you can reach it from this network."
ui/app/src/look/icons.rs:43  Remove repetition  "<svg viewBox= ⏎ ><path fill= ⏎ fill-rule= ⏎ d= ⏎ /></svg>" -> deleted
ui/app/src/model.rs:481  Label or action  "Questions" -> "Needs review"
ui/app/src/model.rs:547  Recovery  "Not connected" -> "Lost connection to arrtery at {}. Retrying…"
ui/app/src/model.rs:549  Recovery  "Some of this could not be loaded" -> "Some information could not be updated. Retrying…"
ui/app/src/screens/activity.rs:80  Empty state  "Nothing on its way" -> "No active downloads"
ui/app/src/screens/activity.rs:125  Label or action  added -> "Search for a film or show to start a download."
ui/app/src/screens/asking.rs:131  Empty state  "No matches" -> "No other matches ⏎ No matches. Check the spelling or try fewer words."
ui/app/src/screens/choices.rs:59  Context  "“{n}” ⏎ {} holds {looks}, not {what} ⏎ A folder ⏎ Swap folders ⏎ Use for {looks} ⏎ Wrong folder ⏎ Keep" -> "The films and shows folders appear to be reversed. ⏎ The films folder appears to contain shows. ⏎ The shows folder appears to contain films. ⏎ {why} Check your folders in Settings to resume scanning. ⏎ Scan paused ⏎ Scan paused"
ui/app/src/screens/choices.rs:329  Remove repetition  "Swap folders" -> deleted
ui/app/src/screens/choices.rs:318  Recovery  "Folder missing" -> "Folder missing. Reconnect the disk or choose another folder."
ui/app/src/screens/choices.rs:320  Recovery  "No permission to write here" -> "No permission to write here. Grant write access to the account running arrtery. ⏎ This folder appears to contain {other}. Choose another folder or confirm it’s for {expected}. ⏎ Keep for {expected} ⏎ Scan paused"
ui/app/src/screens/home.rs:24  Remove repetition  "Ready to watch" -> deleted
ui/app/src/screens/home.rs:35  Empty state  "Library empty" -> "Nothing here yet."
ui/app/src/screens/home.rs:82  Context  added -> "Films and shows appear here as arrtery recognises them in your folders."
ui/app/src/screens/home.rs:206  Label or action  "On its way" -> "Downloads"
ui/app/src/screens/home.rs:269  Label or action  "Coming up" -> "Upcoming releases"
ui/app/src/screens/home.rs:371  Empty state  "Nothing else lately" -> "Nothing else in two weeks"
ui/app/src/screens/home.rs:371  Empty state  "Nothing watched lately" -> "Nothing watched in two weeks"
ui/app/src/screens/keeping.rs:117  Consequence  "Delete for good?" -> "Delete files? ⏎ {gone} will be permanently deleted."
ui/app/src/screens/keeping.rs:242  Label or action  "· next search {}" -> "The next search is {}."
ui/app/src/screens/keeping.rs:243  Empty state  "None available{}" -> "No copies found.{}"
ui/app/src/screens/library.rs:52  Empty state  "Library empty" -> "No films yet ⏎ No shows yet ⏎ Your library is empty."
ui/app/src/screens/library.rs:131  Context  added -> "Search for a film or show to add, or choose your media folders in Settings."
ui/app/src/screens/mod.rs:58  Recovery  "Connecting" -> "Retrying…"
ui/app/src/screens/naming.rs:143  Empty state  "No matches" -> "No matches. Check the spelling or try fewer words."
ui/app/src/screens/questions.rs:42  Recovery  "Password needed" -> "Encrypted download"
ui/app/src/screens/questions.rs:45  Recovery  "Download gone" -> "Missing download"
ui/app/src/screens/questions.rs:46  Recovery  "Downloads gone" -> "Missing downloads"
ui/app/src/screens/questions.rs:47  Recovery  "File gone" -> "Missing file"
ui/app/src/screens/questions.rs:48  Recovery  "Files gone" -> "Missing files"
ui/app/src/screens/questions.rs:49  Recovery  "Keeps failing" -> "Failed downloads"
ui/app/src/screens/questions.rs:82  Recovery  added -> "Enter the password to unpack “{what}”."
ui/app/src/screens/questions.rs:88  Label or action  "Not recognised" -> "Unidentified title"
ui/app/src/screens/questions.rs:211  Context  added -> "{} shows with unidentified episodes ⏎ unidentified title"
ui/app/src/screens/questions.rs:219  Label or action  added -> "{} to review"
ui/app/src/screens/questions.rs:250  Label or action  "All answered" -> "Review complete"
ui/app/src/screens/questions.rs:250  Label or action  "Rest postponed" -> "Saved for later"
ui/app/src/screens/questions.rs:377  Recovery  added -> "Retry the same downloads"
ui/app/src/screens/questions.rs:382  Label or action  "Gets other copies" -> "Look for other copies instead"
ui/app/src/screens/questions.rs:396  Label or action  added -> "Wait for it"
ui/app/src/screens/questions.rs:400  Consequence  added -> "I removed it"
ui/app/src/screens/questions.rs:401  Context  "Not fetched again" -> "Remove from the library without downloading again"
ui/app/src/screens/requests.rs:51  Empty state  "No requests" -> "No requests pending"
ui/app/src/screens/requests.rs:61  Context  added -> "People can request films and shows by adding them to a connected watchlist."
ui/app/src/screens/settings/connection.rs:111  Consequence  "Not connected" -> "This connection has been removed. You can add it again in Settings. ⏎ Connection removed"
ui/app/src/screens/settings/people.rs:72  Empty state  "No requests yet" -> "Nobody has requested a film or show from a watchlist yet."
ui/app/src/screens/settings/upkeep.rs:137  Empty state  added -> "No backups yet"
ui/app/src/screens/shell.rs:69  Remove repetition  "· as of {} ⏎ {what}{from}" -> deleted
ui/app/src/screens/subtitles.rs:312  Context  "None available" -> "No {language} subtitles found. Try another language."
ui/app/src/screens/unclear.rs:162  Empty state  "No matches" -> "No matches. Check the spelling or try fewer words."
ui/app/src/screens/unclear.rs:193  Label or action  "Not recognised" -> "Unidentified title"
ui/app/src/screens/watching.rs:206  Empty state  "Nothing watched yet" -> "Nothing watched yet. History starts when someone plays a film or episode on your media server."
ui/web/index.html:71  First paint  "Ready to watch" -> deleted
```

## Kept on purpose

- Recovery steps and retry information help distinguish a failed request from a connection that will recover by itself.
- A download can be encrypted. The prompt says what needs unlocking and where the password might be available.
- Counts distinguish unidentified titles from a mixed list of problems. A season with many unknown episodes is one show.
- The folder warning still prevents a scan from treating films as shows or vice versa. Only the owner can confirm the assignment or change a path.
- An empty library explains how titles appear. Search opens with the input focused.
- Form labels, keyboard names, service credits, format requirements and irreversible consequences remain visible where needed.

## Needs a decision

Dry run stays available through the initial migration. Remove it in a separate change once the owner confirms that the migration is complete.

# One shared folder

arrtery, your media server and a downloader, if you have one, work on the same files. They have to see them in the same place. When they run in containers, that is yours to arrange, and everything else depends on it.

**Give all of them one folder, under one name:**

```
/srv/media                  on your machine         /media    in every container
├── films                                           /media/films
├── tv                                              /media/tv
└── downloads                                       /media/downloads        only with a downloader of your own
    ├── incomplete
    └── complete
```

When arrtery itself fetches from Usenet there is no `downloads`: it works in a hidden folder at the top of your films, `.arrtery-downloads`, unless you name another.

Make them before the first start, for the user who will write there. Docker makes what is missing as root:

```sh
sudo mkdir -p /srv/media/films /srv/media/tv /srv/media/downloads        # the last one only for a downloader
sudo chown 1000:1000 /srv/media /srv/media/*        # PUID and PGID: `id` says your numbers
```

```yaml
services:
  arrtery:
    volumes: ["/srv/media:/media"]
  sabnzbd:
    volumes: ["/srv/media:/media"]
  jellyfin:
    volumes: ["/srv/media:/media:ro"]
```

[docker/compose.yaml](../docker/compose.yaml) is the whole of it. Without containers there is nothing to do: everybody sees the same disk.

## Why

**So that filing is instant.** On one disk a finished film is not moved, it only gets another name. That takes no time however large it is. When it has to stay with the downloader as well, because it is still shared with others, it gets a *second* name and takes no more room. Both work only inside one mount. Two volumes are two disks to every program, also when they lead to the same one:

```yaml
    volumes:
      - /srv/media/films:/films             # do not
      - /srv/media/downloads:/downloads     # three disks, as far as anybody inside can tell
```

Everything works that way too. But each film is copied, byte by byte. It takes minutes, twice the room for that long, and it wears the disk.

**So that a name means one thing.** Your downloader says "it is in `/media/downloads/complete/Copperwing`", and that is where arrtery looks. When the downloader calls it `/downloads/complete/Copperwing` and arrtery has no such folder, arrtery cannot find it. It says so when you connect it: *SABnzbd puts what is finished into …, and there is no such folder on the machine arrtery runs on.* Where it cannot be helped, as with a downloader on another machine, its settings have a line for what that folder is called here.

A media server has to be told which folder to look at when something new is there. What it calls that folder arrtery finds out by itself, from the files that both of them see. It takes a handful of films and shows for that. When it cannot tell, it says so, and the settings of the connection have a line for each folder.

## Who may do what

All of them should run as the same user, or be in the same group, and that user has to own the files. In Docker those are `PUID` and `PGID`; `id` says your numbers. New folders and files get the rights of the folder they go into. So when you want a group to have them, say so once, at the top:

```sh
sudo chown -R rowan:media /srv/media
sudo chmod -R u+rwX,g+rwX /srv/media
sudo find /srv/media -type d -exec chmod g+s {} +
```

arrtery needs to write to films and shows, and to downloads where there is such a folder. A media server only needs to read.

## Disks that come and go

arrtery leaves a small file, `.arrtery-folder`, at the top of your films and your shows, and in the folder for downloads if you named one for it. When a disk or a network share is not there, the file is not either, and arrtery takes the folder to be away: nothing is deleted, nothing is fetched again, and it goes on by itself when the disk is back. So leave the file where it is.

In Docker the disk has to be there *before* the container starts, or the container sees the empty folder below it until it is started again.

**Films on one disk and shows on another** is fine: mount them as `/media/films` and `/media/tv` below one folder, and put downloads on the one that gets more. What crosses from one disk to the other is copied.

**A library on several disks.** arrtery takes one folder for films and one for shows, and whatever is new goes straight into it. There are two ways to have more disks behind that:

- Something that makes one folder of several disks, such as mergerfs, a pool of the NAS, or LVM. arrtery sees one large disk, and nothing else has to be said. This is the better way.
- Links: the folder with shows holds links to folders that are on other disks. arrtery follows them. What comes for a title whose folder is such a link goes to the disk behind it, and arrtery looks how much room there is before it fetches anything. A title that has no folder yet gets one in the folder itself, never behind a link. When that disk is full arrtery fetches nothing new for it and says so. Move a few titles to another disk, leave links to them, and it goes on.

arrtery cannot be given several folders with films, one for each disk.

**On a NAS**, run arrtery on the NAS itself if you can. Over the network everything works as well, but every new film travels twice.

## Removed videos

By default arrtery keeps both copies when it files a replacement, even for a repair with the same name. It finds a free name for the new copy. Allow space for both. **Release rules** controls fetching upgrades. Approving one does not grant permission to delete a file.

Under **Settings → Removed videos**, review each library separately. Both switches start off.

- **Move replaced videos to bin** applies to future upgrades and replacements, including ones you choose. The old video must have been filed by arrtery. A new copy must be in place, cover all the same episodes and still belong to the same title. Scanned videos stay in the library.
- **Permanently delete new bin entries** sets a deadline at the time of each successful move, including manual moves. Choose 1 to 3650 days. With this off, binned videos stay indefinitely. The suggested 30 days does nothing on its own. Changing a setting cancels pending moves and existing deadlines for that library. Changing library paths turns both switches off. No setting starts a sweep of old files.

Removing a title lets you keep its files, move its videos to the bin, or permanently delete its videos immediately. This includes scanned copies. Permanent deletion skips recovery and cannot be undone. Subtitles, other files and folders stay in place. Other hard links, such as a torrent still being shared, keep their data until the last link goes. Download limits, waste controls and downloader cleanup are separate.

**Recover a video** before its deadline. Turn off automatic deletion to cancel existing deadlines. Open the hidden `.arrtery-removed` folder at the top of the library, move the video back to a free name and remove the numeric prefix through `--`. Find the original relative path in Activity → History. Add the title again if removed and rescan. Backups contain the database only. Counts reflect recorded moves, so manual recovery outside arrtery can leave an old entry in the count.

Dry run pauses moves and deletions. Elapsed time still counts. Review due deletions before leaving dry run. Arrtery only expires individual recorded files with a matching identity. It never empties a folder by age. A changed or missing disk marker, a symlink, a different file at the same path or an unsafe bin stops the operation. The bin must be private to arrtery’s user and on the same disk. Check permissions and reconnect the original disk. Automatic work retries after an hour. A manual operation can stop partway through. Check the bin and remaining files, then retry the removal or keep the remaining files.

# Backups

Everything arrtery knows is in one database: what you asked for, who watched what, your settings, and the keys of everything you connected. A backup is a copy of that, in one file.

**It has your keys and passwords in it.** Keep it where only you can read it. It does not have your films, and it does not have posters, which come back by themselves.

## By itself

arrtery makes one a day and keeps the last seven, in `backups` in its own folder (`~/.arrtery/backups`, or `/config/backups` in Docker). Each is read through once it is made, so it is known to be whole.

That helps when something went wrong, and not when the disk breaks, because it is the same disk. So better: under **Settings, Backups** name a folder on another disk or machine. In Docker that folder has to be mounted into the container:

```yaml
    volumes:
      - ./arrtery:/config
      - /srv/media:/media
      - /mnt/nas/backups:/backups       # then say /backups in Settings
```

Before a [newer version](install.md#a-newer-version) upgrades the database, it makes one more, `arrtery-<day>-before-<version>.db`, always in arrtery's own folder. The last three of those stay.

When a backup cannot be made, Settings and Home say why, and it is tried again every hour.

## By hand

```sh
arrtery backup                          # into the usual folder
arrtery backup /mnt/usb/arrtery.db      # or a file or folder of your own
docker exec arrtery arrtery backup      # the same in Docker
```

When your shell does not know `arrtery`, [write the whole of it](install.md#commands). It can run meanwhile. What you make by hand, here or with *Make one now* in Settings, stays until you delete it.

Do not copy `arrtery.db` itself while arrtery runs: the newest of it is in a second file beside it.

## Putting one back

Stop the server and choose the destination explicitly. When the destination already has a database, check the impact and confirm at the prompt. For unattended use, first add `--preview --json`, then repeat with `--confirm REVIEW` using the returned `data.review.id`. If `data.review` is null, run the command without either flag.

For the default login service, use the commands below. If you installed a system service on Linux, use `sudo systemctl stop arrtery` and `sudo systemctl start arrtery` around the restore.

```sh
systemctl --user stop arrtery           # macOS: launchctl bootout gui/$(id -u)/arrtery
arrtery restore ~/.arrtery/backups/arrtery-2026-12-25.db --home ~/.arrtery
arrtery start
```

```sh
docker compose stop arrtery
docker compose run --rm arrtery restore /config/backups/arrtery-2026-12-25.db --home /config
docker compose start arrtery
```

On another machine it is the same, into an empty folder. `arrtery restore FILE --home DIR` makes the folder if needed. If your films are in another place there, choose the folders anew in Settings. arrtery finds out by itself that they are the same films.

- A backup of an earlier version is upgraded. The file itself stays as it is.
- A file that is damaged, is no backup, or comes from a newer version than this one, is refused, and nothing is changed.
- Restoring turns off automatic removal of replaced videos and cancels pending moves and deletion dates. Review **Settings → Removed videos** before enabling either action. Media files and bin contents stay on their disks.
- What was there before is not deleted. It stays beside the new one as `arrtery-replaced-….db`, and can be put back the same way.
- You sign in with the password you had when the backup was made. Every browser is signed out, so that a lost phone which you shut out since then does not get back in.
- Keys of other programs work again that you had when the backup was made, also those you ended since. It names them, and Settings ends them.
- If dry run is on, it stays on, whatever it was when the backup was made.
- What came into your folders since then, arrtery finds and recognises. What you asked for since then you have to ask for again.

**When the database is damaged**, arrtery does not start, and says this command with the name of the newest backup in its own folder. If you named another folder in Settings, look there too. That one may be newer.

## Trying it

A backup that nobody ever put back is a hope. Put it into a folder beside yours and look:

```sh
arrtery restore ~/.arrtery/backups/arrtery-2026-12-25.db --home /tmp/try
arrtery check --home /tmp/try
rm -r /tmp/try
```

(Do not start it there while your own arrtery runs: both would look after the same downloads.)

## Forgotten passwords

```sh
arrtery owner reset --out new-password
# In Docker
docker exec -it arrtery arrtery owner reset --out /config/new-password
```

Review the account and session impact before confirming. The command generates a password into a new private file. Transfer it to your password manager and delete the file. To supply your own password use `--password-fd N` with a private input descriptor instead of `--out`. Everybody is signed out. Add `--end-keys` to revoke the other programs’ keys as well.

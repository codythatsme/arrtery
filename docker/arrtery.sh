#!/bin/sh
# Every arrtery in this image begins here: the server, the health check, and `docker exec arrtery arrtery backup`. So each
# of them runs as the same user, and none leaves a file behind that the others cannot read.
#
#   PUID, PGID   whom the files in the library should belong to. 1000 and 1000 unless told otherwise
#   UMASK        022 unless told otherwise
#
# With `docker run --user` none of that is needed, and nothing in here is ever root.
set -eu
umask "${UMASK:-022}"

if [ "$(id -u)" != 0 ]; then exec /app/arrtery "$@"; fi

uid=${PUID:-1000} gid=${PGID:-1000}
for n in "$uid" "$gid"; do
  case $n in '' | *[!0-9]*) echo "PUID and PGID are numbers, and not “$n”. On the machine itself, \`id\` says which are yours." >&2; exit 1 ;; esac
done
if [ "$uid" = 0 ]; then exec /app/arrtery "$@"; fi

# Its own folder, and never the library. Usually it is theirs already, and then this is one question.
if [ "$(stat -c %u:%g "$ARRTERY_HOME")" != "$uid:$gid" ]; then chown -R "$uid:$gid" "$ARRTERY_HOME"; fi

# Groups that were added to the container stay, such as the one that owns the films. root's own does not.
groups=''
for g in $(id -G); do [ "$g" = 0 ] || groups=${groups:+$groups,}$g; done
if [ -n "$groups" ]; then set -- --groups "$groups" -- /app/arrtery "$@"; else set -- --clear-groups -- /app/arrtery "$@"; fi
exec setpriv --reuid "$uid" --regid "$gid" --no-new-privs "$@"

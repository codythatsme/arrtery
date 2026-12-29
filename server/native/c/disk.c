/* What Blood's own file calls leave out. Every function answers 0 or more when it worked and bad(errno) when not.
   The last step of a path is never followed when it is a symbolic link: what arrives in a download is not to be
   trusted, and a link in it could point anywhere. */
#ifdef __linux__
#define _GNU_SOURCE
#endif
#define _FILE_OFFSET_BITS 64
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>
#ifdef __APPLE__
#include <sys/clonefile.h>
#include <sys/mount.h>
#include <sys/param.h>
#else
#include <linux/fs.h>
#include <sys/ioctl.h>
#include <sys/statvfs.h>
#include <sys/syscall.h>
#ifndef RENAME_NOREPLACE
#define RENAME_NOREPLACE 1
#endif
#endif

enum { CHANGED = 999 }; /* no errno: the file was not the same all along */

/* -(what it means * 1000 + errno). disk.blood has the same list in the same order. */
static int32_t bad(int e) {
    int why;
    switch (e) {
    case ENOENT: case ENOTDIR: why = 1; break;
    case EEXIST: case ENOTEMPTY: why = 2; break;
    case ENOSPC: case EDQUOT: why = 3; break;
    case EXDEV: case EMLINK: case ENOTSUP: why = 4; break;
#if EOPNOTSUPP != ENOTSUP
    case EOPNOTSUPP: why = 4; break;
#endif
    case EACCES: case EPERM: case EROFS: why = 5; break;
    case EINVAL: case ELOOP: case EISDIR: why = 6; break;
    case EIO: case ENODEV: case ENXIO: case ESTALE: case ETIMEDOUT: case EHOSTDOWN: case EHOSTUNREACH: case ENOTCONN:
        why = 7; break;
    case CHANGED: why = 8; break;
    case EBUSY: case ETXTBSY: why = 10; break; /* some shares do not let go of a file that somebody has open */
    case EFBIG: why = 11; break;
    default: why = 9;
    }
    return -(why * 1000 + e);
}

int32_t ndk_room(const char *path, uint64_t *free_bytes, uint64_t *all_bytes) {
#ifdef __APPLE__ /* statvfs counts blocks in 32 bits there and wraps around on a big disk */
    struct statfs s;
    if (statfs(path, &s)) return bad(errno);
    uint64_t block = s.f_bsize;
#else
    struct statvfs s;
    if (statvfs(path, &s)) return bad(errno);
    uint64_t block = s.f_frsize;
#endif
    *free_bytes = (uint64_t)s.f_bavail * block;
    *all_bytes = (uint64_t)s.f_blocks * block;
    return 0;
}

/* Whether we could put something in this folder. It asks and does not try, so a sleeping disk stays asleep. */
int32_t ndk_may_write(const char *path) {
    if (!faccessat(AT_FDCWD, path, W_OK | X_OK, AT_EACCESS)) return 1;
    return errno == EACCES || errno == EPERM || errno == EROFS ? 0 : bad(errno);
}

/* Two folders of one disk mounted separately, as Docker does with two volumes, share a device number and still
   refuse a link or a rename between them. The number of the mount tells them apart. */
static uint64_t mount_of(const char *path) {
#if defined(__linux__) && defined(STATX_MNT_ID)
    struct statx x;
    if (!statx(AT_FDCWD, path, 0, STATX_MNT_ID, &x) && x.stx_mask & STATX_MNT_ID) return x.stx_mnt_id;
#endif
    (void)path;
    return 0;
}

int32_t ndk_together(const char *a, const char *b) {
    struct stat x, y;
    if (stat(a, &x) || stat(b, &y)) return bad(errno);
    return x.st_dev == y.st_dev && mount_of(a) == mount_of(b);
}

/* 0 or an errno. */
static int second_name(const char *from, const char *to) {
    struct stat s;
    if (lstat(from, &s)) return errno;
    if (!S_ISREG(s.st_mode)) return EINVAL;
    if (!linkat(AT_FDCWD, from, AT_FDCWD, to, 0)) return 0;
    return errno == EPERM ? ENOTSUP : errno; /* what Linux says when a disk has no links at all */
}

int32_t ndk_link(const char *from, const char *to) {
    int e = second_name(from, to);
    return e ? bad(e) : 0;
}

static int unsupported(int e) { return e == EINVAL || e == ENOTSUP || e == EOPNOTSUPP || e == ENOSYS || e == ENOTTY; }

int32_t ndk_rename(const char *from, const char *to, int32_t over) {
    if (over) return rename(from, to) ? bad(errno) : 0;
#ifdef __APPLE__
    if (!renamex_np(from, to, RENAME_EXCL)) return 0;
#else
    if (!syscall(SYS_renameat2, AT_FDCWD, from, AT_FDCWD, to, RENAME_NOREPLACE)) return 0;
#endif
    if (!unsupported(errno)) return bad(errno);
    /* A second name also claims the destination exclusively. A plain rename could overwrite a racing file. */
    int e = second_name(from, to);
    if (!e) return unlink(from) ? bad(errno) : 0;
    return bad(e);
}

/* 0 or an errno. */
static int flush(int fd) {
#ifdef __APPLE__ /* fsync leaves it in the drive's cache */
    if (fcntl(fd, F_FULLFSYNC) != -1) return 0;
#endif
    return fsync(fd) ? errno : 0;
}

/* On a share only those may settle a file who opened it to write to it (MS-SMB2, "Receiving an SMB2 FLUSH Request"). So it
   is, though nothing is written. */
static int open_to_settle(const char *path, int flags) {
    int fd = open(path, O_RDWR | flags);
    return fd < 0 ? open(path, O_RDONLY | flags) : fd;
}
/* 0 or an errno. Nobody can open a folder to write to it, and some files are not ours to write to. When a share refuses to
   settle those, no more can be done for them. */
static int settle(int fd) {
    int e = flush(fd);
    struct stat s;
    if (!e || (fcntl(fd, F_GETFL) & O_ACCMODE) != O_RDONLY) return e;
    if (e == EACCES || e == EPERM) return 0;
    return !fstat(fd, &s) && S_ISDIR(s.st_mode) && unsupported(e) ? 0 : e;
}

/* This one does follow a link: a root may well be one, and nothing is read or changed. */
int32_t ndk_settle(const char *path) {
    int fd = open_to_settle(path, O_NONBLOCK | O_CLOEXEC);
    if (fd < 0) return bad(errno);
    int e = settle(fd);
    close(fd);
    return e ? bad(e) : 0;
}

/* Media removal is narrower than ordinary filing. Pin every parent, refuse links
   and check the identity again relative to the very directory we will change. */
static int descend(int fd, const char *path) {
    char *copy = strdup(path), *rest = copy, *part;
    if (!copy) { close(fd); errno = ENOMEM; return -1; }
    while ((part = strsep(&rest, "/"))) {
        int next = !*part || !strcmp(part, ".") || !strcmp(part, "..") ? (errno = EINVAL, -1) :
            openat(fd, part, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
        int e = errno;
        close(fd);
        fd = next;
        if (fd < 0) { errno = e; break; }
    }
    free(copy);
    return fd;
}

static int same_media(const struct stat *s, const char *stamp) {
#ifdef __APPLE__
    struct timespec m = s->st_mtimespec, c = s->st_ctimespec;
#else
    struct timespec m = s->st_mtim, c = s->st_ctim;
#endif
    char actual[160];
    if (!S_ISREG(s->st_mode) || !s->st_ino || m.tv_sec < 0 || c.tv_sec < 0) return 0;
    snprintf(actual, sizeof actual, "%llu/%llu/%llu/%llu/%llu", (unsigned long long)s->st_dev,
        (unsigned long long)s->st_ino, (unsigned long long)s->st_size,
        m.tv_sec * 1000000000ULL + m.tv_nsec, c.tv_sec * 1000000000ULL + c.tv_nsec);
    return !strcmp(actual, stamp);
}

/* A nonempty target means move to the private bin. Removal inside the bin is
   possible only for a single recorded name. Never emulate an exclusive rename. */
int32_t ndk_media(const char *top, uint64_t dev, uint64_t ino, const char *path, const char *stamp, const char *target, int32_t purge) {
    if (*top != '/' || !*path || *path == '/' || strchr(target, '/') || (purge && (*target || strchr(path, '/')))) return bad(EINVAL);
    int root = open("/", O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (root < 0) return bad(errno);
    root = descend(root, top + 1);
    if (root < 0) return bad(errno);
    int e = 0, dir = -1, bin = -1;
    char *copy = NULL;
    struct stat s;
    if (fstat(root, &s) || (uint64_t)s.st_dev != dev || (uint64_t)s.st_ino != ino) { e = CHANGED; goto done; }
    if (*target || purge) {
        if (*target && !mkdirat(root, ".arrtery-removed", 0700)) {
            if ((e = settle(root))) goto done;
        } else if (*target && errno != EEXIST) { e = errno; goto done; }
        bin = openat(root, ".arrtery-removed", O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
        if (bin < 0 || fstat(bin, &s)) { e = errno; goto done; }
        if (s.st_uid != geteuid() || (s.st_mode & 0077) || (uint64_t)s.st_dev != dev) { e = EPERM; goto done; }
    }
    copy = strdup(path);
    if (!copy) { e = ENOMEM; goto done; }
    char *name = strrchr(copy, '/');
    dir = dup(purge ? bin : root);
    if (dir < 0) { e = errno; goto done; }
    if (name) {
        *name++ = 0;
        dir = descend(dir, copy);
        if (dir < 0) { e = errno; goto done; }
    } else name = copy;
    if (fstatat(dir, name, &s, AT_SYMLINK_NOFOLLOW)) { e = errno; goto done; }
    if ((uint64_t)s.st_dev != dev || !same_media(&s, stamp)) { e = CHANGED; goto done; }
    if (*target) {
#ifdef __APPLE__
        if (renameatx_np(dir, name, bin, target, RENAME_EXCL)) { e = errno; goto done; }
#else
        if (syscall(SYS_renameat2, dir, name, bin, target, RENAME_NOREPLACE)) { e = errno; goto done; }
#endif
        if ((e = settle(bin))) goto done;
    } else if (unlinkat(dir, name, 0)) { e = errno; goto done; }
    e = settle(dir);
done:
    free(copy);
    if (dir >= 0) close(dir);
    if (bin >= 0) close(bin);
    close(root);
    return e ? bad(e) : 0;
}

/* ---- reading a piece of a file */

/* Answers the file's number and one, or why not. `follow`: whoever put a link there may mean it. `here_and_there`: only
   a few pieces are wanted, so the disk need not fetch what comes behind each. */
int64_t ndk_read_begin(const char *path, int32_t follow, int32_t here_and_there, uint64_t *all) {
    int fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC | (follow ? 0 : O_NOFOLLOW));
    if (fd < 0) return bad(errno);
    struct stat s;
    int e = fstat(fd, &s) ? errno : S_ISREG(s.st_mode) ? 0 : EINVAL;
    if (e) { close(fd); return bad(e); }
    if (here_and_there) {
#ifdef __APPLE__
        (void)fcntl(fd, F_RDAHEAD, 0);
#else
        (void)posix_fadvise(fd, 0, 0, POSIX_FADV_RANDOM);
#endif
    }
    *all = (uint64_t)s.st_size;
    return fd + 1;
}

/* How many bytes were there: fewer than asked for only where the file ends. */
int64_t ndk_read_some(int64_t h, uint64_t at, uint8_t *into, uint64_t n) {
    uint64_t done = 0;
    while (done < n) {
        ssize_t got = pread((int)h - 1, into + done, n - done, (off_t)(at + done));
        if (got < 0 && errno == EINTR) continue;
        if (got < 0) return bad(errno);
        if (got == 0) break;
        done += (uint64_t)got;
    }
    return (int64_t)done;
}

void ndk_read_end(int64_t h) { close((int)h - 1); }

/* ---- folders, rights, and taking away */

/* Whoever looks after the folder above can look after this too: the media server, and somebody at another machine.
   Shares that know no rights refuse, and nothing is lost by it. `more`: a file keeps what it has. */
static void as_above(const char *path, mode_t mask, int more) {
    char *above = strdup(path);
    if (!above) return;
    char *cut = strrchr(above, '/');
    if (cut) {
        cut[cut == above] = 0;
        struct stat up, own;
        if (!stat(above, &up) && !lstat(path, &own) && !S_ISLNK(own.st_mode)) {
            if (own.st_gid != up.st_gid) (void)!chown(path, (uid_t)-1, up.st_gid);
            mode_t want = (up.st_mode & mask) | (more ? own.st_mode & 07777 : up.st_mode & S_ISGID);
            if (want != (own.st_mode & 07777)) (void)chmod(path, want);
        }
    }
    free(above);
}

/* One folder. The one it goes in must be there. Answers 1 when it was made now, and 0 when it was there. */
int32_t ndk_folder(const char *path) {
    if (!mkdir(path, 0777)) { as_above(path, 0777, 0); return 1; }
    if (errno != EEXIST) return bad(errno);
    struct stat s;
    if (stat(path, &s)) return bad(errno);
    return S_ISDIR(s.st_mode) ? 0 : bad(EEXIST);
}

/* A file may be read, and written, by all who may do that with the folder it is in. */
int32_t ndk_fit(const char *path) { as_above(path, 0666, 1); return 0; }

/* A file, a link (and not what it leads to), or a folder with nothing in it. 1: it was there. */
int32_t ndk_remove(const char *path) {
    struct stat s;
    if (lstat(path, &s)) return errno == ENOENT || errno == ENOTDIR ? 0 : bad(errno);
    if (S_ISDIR(s.st_mode) ? rmdir(path) : unlink(path)) return errno == ENOENT ? 0 : bad(errno);
    return 1;
}

/* ---- copying, a piece at a time */

enum { PIECE = 1 << 20 };

typedef struct {
    int in, out;
    int slow; /* the system will not copy for us: read and write */
    struct stat was;
    uint64_t done;
    char *buffer;
    char *to;
} copying;

static copying *K(uint64_t h) { return (copying *)(uintptr_t)h; }

static void end(copying *k) {
    if (k->in >= 0) close(k->in);
    if (k->out >= 0) close(k->out);
    free(k->buffer);
    free(k->to);
    free(k);
}

/* `to` must not be there yet. Answers 0 when it cannot start, and why in `rc`. */
uint64_t ndk_copy_begin(const char *from, const char *to, uint64_t *all, int32_t *rc) {
    copying *k = calloc(1, sizeof *k);
    if (!k) { *rc = bad(ENOMEM); return 0; }
    k->in = k->out = -1;
    k->in = open(from, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC); /* never waits on a pipe in disguise */
    if (k->in < 0 || fstat(k->in, &k->was)) goto failed;
    if (!S_ISREG(k->was.st_mode)) { errno = EINVAL; goto failed; }
    if (!(k->to = strdup(to))) goto failed;
#ifdef __APPLE__
    if (!fclonefileat(k->in, AT_FDCWD, to, 0)) {
        k->done = (uint64_t)k->was.st_size;
        k->out = open_to_settle(to, O_NOFOLLOW | O_CLOEXEC);
        if (k->out < 0) { int e = errno; unlink(to); errno = e; goto failed; }
        *all = k->done;
        *rc = 0;
        return (uint64_t)(uintptr_t)k;
    }
    if (errno == EEXIST) goto failed;
#endif
    k->out = open(to, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
    if (k->out < 0) goto failed;
#ifdef __APPLE__
    k->slow = 1;
#else
    if (k->was.st_size && !ioctl(k->out, FICLONE, k->in)) k->done = (uint64_t)k->was.st_size;
#endif
    *all = (uint64_t)k->was.st_size;
    *rc = 0;
    return (uint64_t)(uintptr_t)k;
failed:
    *rc = bad(errno);
    end(k);
    return 0;
}

/* The next piece, at most `most` bytes. Answers what is done in all. */
int64_t ndk_copy_some(uint64_t h, uint64_t most) {
    copying *k = K(h);
    uint64_t all = (uint64_t)k->was.st_size;
    uint64_t stop = most > all - k->done ? all : k->done + most;
    while (k->done < stop) {
        uint64_t want = stop - k->done;
#ifdef __linux__
        if (!k->slow) {
            ssize_t n = copy_file_range(k->in, 0, k->out, 0, want, 0);
            if (n > 0) { k->done += (uint64_t)n; continue; }
            if (n < 0 && errno == EINTR) continue;
            if (n < 0 && errno != EXDEV && errno != EPERM && errno != EIO && !unsupported(errno)) return bad(errno);
            k->slow = 1; /* some kernels also answer 0 for files they cannot copy. Both files stand where it stopped */
        }
#endif
        if (!k->buffer && !(k->buffer = malloc(PIECE))) return bad(ENOMEM);
        ssize_t n = read(k->in, k->buffer, want < PIECE ? want : PIECE);
        if (n < 0 && errno == EINTR) continue;
        if (n < 0) return bad(errno);
        if (n == 0) return bad(CHANGED);
        for (ssize_t at = 0; at < n;) {
            ssize_t w = write(k->out, k->buffer + at, (size_t)(n - at));
            if (w < 0 && errno == EINTR) continue;
            if (w < 0) return bad(errno);
            at += w;
        }
        k->done += (uint64_t)n;
    }
    return (int64_t)k->done;
}

/* Keeps the copy, once it is whole and on the disk, or removes it. With 2 it is kept without waiting for the disk, for
   tests: nobody pulls the plug on them, and a flush holds up everybody else on the machine. */
int32_t ndk_copy_end(uint64_t h, int32_t keep) {
    copying *k = K(h);
    int e = 0;
    if (keep) {
        struct stat in, out;
        if (fstat(k->in, &in) || fstat(k->out, &out)) e = errno;
#ifdef __APPLE__
#define MTIME st_mtimespec
#else
#define MTIME st_mtim
#endif
        else if (in.st_size != k->was.st_size || out.st_size != k->was.st_size || k->done != (uint64_t)k->was.st_size ||
                 in.MTIME.tv_sec != k->was.MTIME.tv_sec || in.MTIME.tv_nsec != k->was.MTIME.tv_nsec)
            e = CHANGED;
        else {
            struct timespec times[2] = { { 0, UTIME_OMIT }, k->was.MTIME };
            /* Shares that know no permissions or times refuse these, and nothing is lost by it. */
            (void)fchmod(k->out, k->was.st_mode & 0777);
            (void)futimens(k->out, times);
            if (keep == 1) e = settle(k->out);
        }
    }
    if (!keep || e) {
        /* A share does not delete what is still open. */
        close(k->out);
        k->out = -1;
        unlink(k->to);
    }
    end(k);
    return e ? bad(e) : 0;
}

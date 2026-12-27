/* A folder on a network share, put between a server that is being tested and its libc: see `Server.on_a_share` in harness.py.
   SHARE is the folder. Who may only read a file may not settle it there either, as on every such share (MS-SMB2, "Receiving an
   SMB2 FLUSH Request").
   A file that somebody has open cannot be deleted there, whoever it is, and neither can one that was closed only a moment ago,
   because a client keeps it open a little longer than it is told (as EBUSY from a Mac's says).
   SHARE_LINE is a file with a number in it. While that is odd the other machine has hung up and nothing is answered. When it is
   even again it is back, and knows nothing any more of what was open before. What stands in SHARE_LINE.held, a line for each, is
   a part of the names of files that somebody else has open. Each file that could not be deleted is a line in SHARE_LINE.busy:
   "ours" when this program had it open, "just" when it closed it a moment ago, "theirs" when it was somebody else, and its path. */
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <pthread.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/uio.h>
#include <time.h>
#include <unistd.h>
#ifdef __APPLE__
#define THEIRS(name) name
#define MINE(name) my_##name
#define DO(name) static __typeof__(name) my_##name; \
    __attribute__((used, section("__DATA,__interpose"))) static struct { const void *mine, *theirs; } swap_##name = { (const void *)my_##name, (const void *)name };
DO(open) DO(openat) DO(close) DO(read) DO(pread) DO(write) DO(pwrite) DO(readv) DO(writev) DO(fsync) DO(ftruncate) DO(fcntl) DO(unlink) DO(unlinkat)
#else
#include <dlfcn.h>
#define THEIRS(name) ((__typeof__(&name))dlsym(RTLD_NEXT, #name))
#define MINE(name) name
#endif

/* The number there was when it was opened, and one. 0: it is not on the share. */
enum { MOST = 65536 };
static atomic_int opened[MOST];

static int line(void) {
    const char *path = getenv("SHARE_LINE");
    char text[16] = "";
    int before = errno, fd = path ? THEIRS(open)(path, O_RDONLY | O_CLOEXEC) : -1;
    if (fd >= 0) { (void)!THEIRS(read)(fd, text, sizeof text - 1); THEIRS(close)(fd); }
    errno = before;
    return atoi(text);
}
/* A Mac says /private/var for /var. */
static const char *plain(const char *p) { return strncmp(p, "/private/", 9) ? p : p + 8; }
static int is_on_it(int at, const char *path) {
    const char *top = getenv("SHARE");
    if (!top || !path) return 0;
    if (path[0] != '/') return at >= 0 && at < MOST && opened[at];
    top = plain(top); path = plain(path);
    size_t n = strlen(top);
    return !strncmp(path, top, n) && (path[n] == 0 || path[n] == '/');
}
static int begin(int at, const char *path, int *now) {
    if (!is_on_it(at, path)) { *now = -1; return 0; }
    *now = line();
    if (*now % 2 == 0) return 0;
    errno = ENOTCONN;
    return -1;
}

/* Which file it is, for each that is open, and those that were closed last. */
struct file { dev_t disk; ino_t n; };
enum { LATELY = 1024, MOMENT_MS = 400 };
static struct file files[MOST];
static struct { struct file file; long long at; } lately[LATELY];
static unsigned closed;
static pthread_mutex_t hold = PTHREAD_MUTEX_INITIALIZER;
static long long ms(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1000LL + t.tv_nsec / 1000000; }
static int same(struct file a, struct file b) { return a.disk == b.disk && a.n == b.n; }

static int done(int fd, int now) {
    if (fd < 0 || fd >= MOST) return fd;
    struct stat s;
    int before = errno;
    pthread_mutex_lock(&hold);
    files[fd] = now >= 0 && !fstat(fd, &s) ? (struct file){ s.st_dev, s.st_ino } : (struct file){ 0, 0 };
    opened[fd] = now + 1;
    pthread_mutex_unlock(&hold);
    errno = before;
    return fd;
}
static void over(int fd) {
    if (fd < 0 || fd >= MOST || !opened[fd]) return;
    pthread_mutex_lock(&hold);
    lately[closed % LATELY].file = files[fd];
    lately[closed++ % LATELY].at = ms();
    opened[fd] = 0;
    pthread_mutex_unlock(&hold);
}
/* A file beside SHARE_LINE. */
static int beside(const char *end, int flags) {
    char path[PATH_MAX];
    const char *line = getenv("SHARE_LINE");
    if (!line) return -1;
    snprintf(path, sizeof path, "%s%s", line, end);
    return THEIRS(open)(path, flags | O_CLOEXEC, 0600);
}
static int is_theirs(const char *path) {
    char text[4096];
    int fd = beside(".held", O_RDONLY);
    if (fd < 0) return 0;
    ssize_t n = THEIRS(read)(fd, text, sizeof text - 1);
    THEIRS(close)(fd);
    text[n > 0 ? n : 0] = 0;
    char *rest = 0;
    for (char *w = strtok_r(text, "\n", &rest); w; w = strtok_r(0, "\n", &rest)) if (strstr(path, w)) return 1;
    return 0;
}
/* Whether somebody has a file open that is to be deleted. A folder is none. */
static int is_busy(int at, const char *path) {
    struct stat s;
    int before = errno;
    if (fstatat(at, path, &s, AT_SYMLINK_NOFOLLOW) || S_ISDIR(s.st_mode)) { errno = before; return 0; }
    struct file f = { s.st_dev, s.st_ino };
    const char *why = 0;
    long long now = ms();
    pthread_mutex_lock(&hold);
    for (int fd = 0; fd < MOST && !why; fd++) if (opened[fd] && same(files[fd], f)) why = "ours";
    for (int i = 0; i < LATELY && !why; i++) if (lately[i].at && now < lately[i].at + MOMENT_MS && same(lately[i].file, f)) why = "just";
    pthread_mutex_unlock(&hold);
    if (!why && is_theirs(path)) why = "theirs";
    errno = before;
    if (!why) return 0;
    int fd = beside(".busy", O_WRONLY | O_CREAT | O_APPEND);
    if (fd >= 0) {
        char line[PATH_MAX + 16];
        int n = snprintf(line, sizeof line, "%s %s\n", why, path);
        (void)!THEIRS(write)(fd, line, (size_t)n);
        THEIRS(close)(fd);
    }
    errno = EBUSY;
    return 1;
}
/* Whether it is of no use any more. */
static int is_lost(int fd) {
    int was = fd >= 0 && fd < MOST ? opened[fd] : 0;
    if (!was || was == line() + 1) return 0;
    errno = EIO;
    return 1;
}
static int may_not_settle(int fd) {
    if (is_lost(fd)) return 1;
    if (fd < 0 || fd >= MOST || !opened[fd] || (THEIRS(fcntl)(fd, F_GETFL) & O_ACCMODE) != O_RDONLY) return 0;
    errno = EACCES;
    return 1;
}
#define MODE(flags) mode_t mode = 0; if (flags & O_CREAT) { va_list a; va_start(a, flags); mode = (mode_t)va_arg(a, int); va_end(a); }

int MINE(open)(const char *path, int flags, ...) { MODE(flags) int now; return begin(AT_FDCWD, path, &now) ? -1 : done(THEIRS(open)(path, flags, mode), now); }
int MINE(openat)(int at, const char *path, int flags, ...) { MODE(flags) int now; return begin(at, path, &now) ? -1 : done(THEIRS(openat)(at, path, flags, mode), now); }
int MINE(close)(int fd) { over(fd); return THEIRS(close)(fd); }
int MINE(unlink)(const char *path) { int now; return begin(AT_FDCWD, path, &now) || (now >= 0 && is_busy(AT_FDCWD, path)) ? -1 : THEIRS(unlink)(path); }
int MINE(unlinkat)(int at, const char *path, int flags) { int now; return begin(at, path, &now) || (now >= 0 && !(flags & AT_REMOVEDIR) && is_busy(at, path)) ? -1 : THEIRS(unlinkat)(at, path, flags); }
ssize_t MINE(read)(int fd, void *p, size_t n) { return is_lost(fd) ? -1 : THEIRS(read)(fd, p, n); }
ssize_t MINE(pread)(int fd, void *p, size_t n, off_t at) { return is_lost(fd) ? -1 : THEIRS(pread)(fd, p, n, at); }
ssize_t MINE(write)(int fd, const void *p, size_t n) { return is_lost(fd) ? -1 : THEIRS(write)(fd, p, n); }
ssize_t MINE(pwrite)(int fd, const void *p, size_t n, off_t at) { return is_lost(fd) ? -1 : THEIRS(pwrite)(fd, p, n, at); }
ssize_t MINE(readv)(int fd, const struct iovec *v, int n) { return is_lost(fd) ? -1 : THEIRS(readv)(fd, v, n); }
ssize_t MINE(writev)(int fd, const struct iovec *v, int n) { return is_lost(fd) ? -1 : THEIRS(writev)(fd, v, n); }
int MINE(ftruncate)(int fd, off_t n) { return is_lost(fd) ? -1 : THEIRS(ftruncate)(fd, n); }
int MINE(fsync)(int fd) { return may_not_settle(fd) ? -1 : THEIRS(fsync)(fd); }
#ifdef __APPLE__
static int my_fcntl(int fd, int what, ...) {
    va_list a;
    va_start(a, what);
    void *with = va_arg(a, void *);
    va_end(a);
    return what == F_FULLFSYNC && may_not_settle(fd) ? -1 : fcntl(fd, what, with);
}
#else
int fdatasync(int fd) { return may_not_settle(fd) ? -1 : THEIRS(fdatasync)(fd); }
#endif

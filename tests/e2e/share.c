/* A folder on a network share, put between a server that is being tested and its libc: see `Server.on_a_share` in harness.py.
   SHARE is the folder. Who may only read a file may not settle it there either, as on every such share (MS-SMB2, "Receiving an
   SMB2 FLUSH Request").
   SHARE_LINE is a file with a number in it. While that is odd the other machine has hung up and nothing is answered. When it is
   even again it is back, and knows nothing any more of what was open before. */
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/uio.h>
#include <unistd.h>
#ifdef __APPLE__
#define THEIRS(name) name
#define MINE(name) my_##name
#define DO(name) static __typeof__(name) my_##name; \
    __attribute__((used, section("__DATA,__interpose"))) static struct { const void *mine, *theirs; } swap_##name = { (const void *)my_##name, (const void *)name };
DO(open) DO(openat) DO(close) DO(read) DO(pread) DO(write) DO(pwrite) DO(readv) DO(writev) DO(fsync) DO(ftruncate) DO(fcntl)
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
static int done(int fd, int now) { if (fd >= 0 && fd < MOST) opened[fd] = now + 1; return fd; }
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
int MINE(close)(int fd) { if (fd >= 0 && fd < MOST) opened[fd] = 0; return THEIRS(close)(fd); }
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

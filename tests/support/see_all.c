/* Put between a server that is being tested and its libc: whatever it changes on a disk outside its own folder, or tries to, is
   a line in SEE_LOG. SEE_HOME is its own folder. See `Server.is_watched` in server.blood. */
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <unistd.h>
#ifdef __APPLE__
#include <copyfile.h>
#include <sys/attr.h>
#include <sys/clonefile.h>
#include <sys/xattr.h>
#define THEIRS(name) name
#else
#include <dlfcn.h>
#define THEIRS(name) ((__typeof__(&name))dlsym(RTLD_NEXT, #name))
#endif

static void folder_of(int fd, char *out) {
    out[0] = 0;
    if (fd == AT_FDCWD) { if (!getcwd(out, PATH_MAX)) out[0] = 0; return; }
#ifdef __APPLE__
    if (fcntl(fd, F_GETPATH, out) != 0) out[0] = 0;
#else
    char link[64];
    snprintf(link, sizeof link, "/proc/self/fd/%d", fd);
    ssize_t n = readlink(link, out, PATH_MAX - 1);
    out[n > 0 ? n : 0] = 0;
#endif
}
static void note(const char *what, int at, const char *path) {
    const char *home = getenv("SEE_HOME"), *log = getenv("SEE_LOG");
    int before = errno;
    char full[2 * PATH_MAX + 2];
    if (!home || !log) return;
    if (path && path[0] == '/') snprintf(full, sizeof full, "%s", path);
    else {
        char dir[PATH_MAX];
        folder_of(at, dir);
        snprintf(full, sizeof full, "%s%s%s", dir, path ? "/" : "", path ? path : "");
    }
    /* A Mac says /private/var for /var. */
    const char *p = strncmp(full, "/private/", 9) ? full : full + 8;
    if (!strncmp(home, "/private/", 9)) home += 8;
    size_t n = strlen(home);
    if (strncmp(p, "/dev/", 5) && !(!strncmp(p, home, n) && (p[n] == 0 || p[n] == '/' || !strcmp(p + n, ".log")))) {
        char line[2 * PATH_MAX + 64];
        int m = snprintf(line, sizeof line, "%s %s\n", what, p);
        int fd = THEIRS(open)(log, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, 0600);
        if (fd >= 0) { (void)!write(fd, line, (size_t)m); close(fd); }
    }
    errno = before;
}
static int writes(int flags) { return (flags & O_ACCMODE) != O_RDONLY || (flags & (O_CREAT | O_TRUNC)); }
#define MODE(flags) mode_t mode = 0; if (flags & O_CREAT) { va_list a; va_start(a, flags); mode = (mode_t)va_arg(a, int); va_end(a); }

#ifdef __APPLE__
#define DO(name) static __typeof__(name) my_##name; \
    __attribute__((used, section("__DATA,__interpose"))) static struct { const void *mine, *theirs; } swap_##name = { (const void *)my_##name, (const void *)name };
#define MINE(name) my_##name
DO(open) DO(openat) DO(rename) DO(renameat) DO(link) DO(linkat) DO(symlink) DO(symlinkat) DO(unlink) DO(unlinkat) DO(mkdir) DO(mkdirat) DO(rmdir)
DO(truncate) DO(chmod) DO(fchmod) DO(fchmodat) DO(chown) DO(fchown) DO(utimes) DO(utimensat) DO(futimens)
DO(renamex_np) DO(renameatx_np) DO(clonefile) DO(clonefileat) DO(fclonefileat) DO(copyfile) DO(setattrlist) DO(setxattr) DO(removexattr)
static int my_renamex_np(const char *a, const char *b, unsigned f) { note("rename", AT_FDCWD, a); note("rename", AT_FDCWD, b); return renamex_np(a, b, f); }
static int my_renameatx_np(int c, const char *a, int d, const char *b, unsigned f) { note("rename", c, a); note("rename", d, b); return renameatx_np(c, a, d, b, f); }
static int my_clonefile(const char *a, const char *b, uint32_t f) { note("clone", AT_FDCWD, b); return clonefile(a, b, f); }
static int my_clonefileat(int c, const char *a, int d, const char *b, uint32_t f) { note("clone", d, b); return clonefileat(c, a, d, b, f); }
static int my_fclonefileat(int c, int d, const char *b, uint32_t f) { note("clone", d, b); return fclonefileat(c, d, b, f); }
static int my_copyfile(const char *a, const char *b, copyfile_state_t s, copyfile_flags_t f) { if (b) note("copy", AT_FDCWD, b); return copyfile(a, b, s, f); }
static int my_setattrlist(const char *a, void *l, void *b, size_t n, uint32_t o) { note("attributes", AT_FDCWD, a); return setattrlist(a, l, b, n, o); }
static int my_setxattr(const char *a, const char *k, const void *v, size_t n, uint32_t p, int o) { note("attributes", AT_FDCWD, a); return setxattr(a, k, v, n, p, o); }
static int my_removexattr(const char *a, const char *k, int o) { note("attributes", AT_FDCWD, a); return removexattr(a, k, o); }
#else
#define MINE(name) name
int renameat2(int c, const char *a, int d, const char *b, unsigned f) { note("rename", c, a); note("rename", d, b); return THEIRS(renameat2)(c, a, d, b, f); }
#endif

int MINE(open)(const char *path, int flags, ...) { MODE(flags) if (writes(flags)) note("open", AT_FDCWD, path); return THEIRS(open)(path, flags, mode); }
int MINE(openat)(int at, const char *path, int flags, ...) { MODE(flags) if (writes(flags)) note("open", at, path); return THEIRS(openat)(at, path, flags, mode); }
int MINE(rename)(const char *a, const char *b) { note("rename", AT_FDCWD, a); note("rename", AT_FDCWD, b); return THEIRS(rename)(a, b); }
int MINE(renameat)(int c, const char *a, int d, const char *b) { note("rename", c, a); note("rename", d, b); return THEIRS(renameat)(c, a, d, b); }
int MINE(link)(const char *a, const char *b) { note("link", AT_FDCWD, b); return THEIRS(link)(a, b); }
int MINE(linkat)(int c, const char *a, int d, const char *b, int f) { note("link", d, b); return THEIRS(linkat)(c, a, d, b, f); }
int MINE(symlink)(const char *a, const char *b) { note("link", AT_FDCWD, b); return THEIRS(symlink)(a, b); }
int MINE(symlinkat)(const char *a, int d, const char *b) { note("link", d, b); return THEIRS(symlinkat)(a, d, b); }
int MINE(unlink)(const char *a) { note("remove", AT_FDCWD, a); return THEIRS(unlink)(a); }
int MINE(unlinkat)(int c, const char *a, int f) { note("remove", c, a); return THEIRS(unlinkat)(c, a, f); }
int MINE(rmdir)(const char *a) { note("remove", AT_FDCWD, a); return THEIRS(rmdir)(a); }
/* Somebody who wants a folder deep down asks for each of those above it as well, and nothing comes of that. */
static int is_there(int at, const char *path) { struct stat s; int before = errno, r = fstatat(at, path, &s, AT_SYMLINK_NOFOLLOW) == 0; errno = before; return r; }
int MINE(mkdir)(const char *a, mode_t m) { if (!is_there(AT_FDCWD, a)) note("folder", AT_FDCWD, a); return THEIRS(mkdir)(a, m); }
int MINE(mkdirat)(int c, const char *a, mode_t m) { if (!is_there(c, a)) note("folder", c, a); return THEIRS(mkdirat)(c, a, m); }
int MINE(truncate)(const char *a, off_t n) { note("cut", AT_FDCWD, a); return THEIRS(truncate)(a, n); }
int MINE(chmod)(const char *a, mode_t m) { note("rights", AT_FDCWD, a); return THEIRS(chmod)(a, m); }
int MINE(fchmod)(int fd, mode_t m) { note("rights", fd, 0); return THEIRS(fchmod)(fd, m); }
int MINE(fchmodat)(int c, const char *a, mode_t m, int f) { note("rights", c, a); return THEIRS(fchmodat)(c, a, m, f); }
int MINE(chown)(const char *a, uid_t u, gid_t g) { note("rights", AT_FDCWD, a); return THEIRS(chown)(a, u, g); }
int MINE(fchown)(int fd, uid_t u, gid_t g) { note("rights", fd, 0); return THEIRS(fchown)(fd, u, g); }
int MINE(utimes)(const char *a, const struct timeval t[2]) { note("times", AT_FDCWD, a); return THEIRS(utimes)(a, t); }
int MINE(utimensat)(int c, const char *a, const struct timespec t[2], int f) { note("times", c, a); return THEIRS(utimensat)(c, a, t, f); }
int MINE(futimens)(int fd, const struct timespec t[2]) { note("times", fd, 0); return THEIRS(futimens)(fd, t); }

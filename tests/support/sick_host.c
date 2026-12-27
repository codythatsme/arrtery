/* A machine in trouble, put between a server that is being tested and its libc: see `Server.on_a_sick_host` in server.blood.
   Looking up any name that begins with "slow-name." takes 40 seconds, and every fourth time something
   large is sent, the kernel has no memory for it just then. Two settings make disks sick: opening the folder
   SICK_HANGING_FOLDER, or anything in it, takes a minute, and any "Season 01" SICK_SLOW_FOLDERS milliseconds. */
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <stdarg.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static void look_up(const char *name) { if (name && !strncmp(name, "slow-name.", 10)) sleep(40); }

static void open_up(const char *path) {
    const char *hangs = getenv("SICK_HANGING_FOLDER"), *slow = getenv("SICK_SLOW_FOLDERS");
    if (!path) return;
    if (hangs && !strncmp(path, hangs, strlen(hangs))) sleep(60);
    if (slow && strstr(path, "/Season 01")) usleep((useconds_t)atoi(slow) * 1000);
}
#define MODE(flags) mode_t mode = 0; if (flags & O_CREAT) { va_list a; va_start(a, flags); mode = (mode_t)va_arg(a, int); va_end(a); }

/* Every fourth time something large is sent. A Mac cuts it into pieces of 64 kB, and when there is no memory for the
   second it does not say that the first is on its way. Linux says so, and fails only when it took nothing. */
static int fails(size_t n) {
    static atomic_uint sent;
    return n > 20000 && atomic_fetch_add(&sent, 1) % 4 == 1;
}
#ifdef __APPLE__
#define SEND(fd, p, n, flags, really) do { \
    if (!fails(n)) return really(fd, p, n, flags); \
    if (n > 65536) really(fd, p, 65536, flags); \
    errno = ENOBUFS; \
    return -1; \
} while (0)
#else
#define SEND(fd, p, n, flags, really) do { \
    if (!fails(n)) return really(fd, p, n, flags); \
    errno = ENOBUFS; \
    return -1; \
} while (0)
#endif

#ifdef __APPLE__
static int my_getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    look_up(name);
    return getaddrinfo(name, service, hints, out);
}
static ssize_t my_send(int fd, const void *p, size_t n, int flags) { SEND(fd, p, n, flags, send); }
static int my_open(const char *path, int flags, ...) { MODE(flags) open_up(path); return open(path, flags, mode); }
static int my_openat(int at, const char *path, int flags, ...) { MODE(flags) open_up(path); return openat(at, path, flags, mode); }
#define SWAP(name) __attribute__((used, section("__DATA,__interpose"))) \
    static struct { const void *mine, *theirs; } swap_##name = { (const void *)my_##name, (const void *)name };
SWAP(getaddrinfo)
SWAP(send)
SWAP(open)
SWAP(openat)
#else
#include <dlfcn.h>
int getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    int (*theirs)(const char *, const char *, const struct addrinfo *, struct addrinfo **) = dlsym(RTLD_NEXT, "getaddrinfo");
    look_up(name);
    return theirs(name, service, hints, out);
}
ssize_t send(int fd, const void *p, size_t n, int flags) {
    ssize_t (*theirs)(int, const void *, size_t, int) = dlsym(RTLD_NEXT, "send");
    SEND(fd, p, n, flags, theirs);
}
int open(const char *path, int flags, ...) {
    int (*theirs)(const char *, int, ...) = dlsym(RTLD_NEXT, "open");
    MODE(flags) open_up(path); return theirs(path, flags, mode);
}
int openat(int at, const char *path, int flags, ...) {
    int (*theirs)(int, const char *, int, ...) = dlsym(RTLD_NEXT, "openat");
    MODE(flags) open_up(path); return theirs(at, path, flags, mode);
}
#endif

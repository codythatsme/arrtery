/* A machine in trouble, put between a server that is being tested and its libc: see `SickHost` in harness.py.
   Looking up any name that begins with "slow-name." takes 40 seconds, and every fourth time something very
   large is sent, the kernel runs out of memory half way. */
#include <errno.h>
#include <netdb.h>
#include <stdatomic.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static void look_up(const char *name) { if (name && !strncmp(name, "slow-name.", 10)) sleep(40); }

/* As a Mac does it: some of what was to be sent is on its way already, and nobody says how much. */
static size_t before_it_failed(size_t n) {
    static atomic_uint sent;
    return n < 1000000 || atomic_fetch_add(&sent, 1) % 4 != 1 ? 0 : 65536;
}
#define SEND(fd, p, n, flags, really) do { \
    size_t some = before_it_failed(n); \
    if (!some) return really(fd, p, n, flags); \
    really(fd, p, some, flags); \
    errno = ENOBUFS; \
    return -1; \
} while (0)

#ifdef __APPLE__
static int my_getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    look_up(name);
    return getaddrinfo(name, service, hints, out);
}
static ssize_t my_send(int fd, const void *p, size_t n, int flags) { SEND(fd, p, n, flags, send); }
#define SWAP(name) __attribute__((used, section("__DATA,__interpose"))) \
    static struct { const void *mine, *theirs; } swap_##name = { (const void *)my_##name, (const void *)name };
SWAP(getaddrinfo)
SWAP(send)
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
#endif

/* Put between the build that people run and its libc while it is tested: see `Server.stays_home` in harness.py. That build
   knows nothing of the pretend world, on purpose, so without this it would ask real services as soon as it has an owner.
   No name but this machine's own is looked up, and no connection leaves it. Whom it wanted is a line in STAY_HOME_LOG. */
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static void note(const char *whom) {
    const char *log = getenv("STAY_HOME_LOG");
    int fd = log ? open(log, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC, 0600) : -1;
    if (fd < 0) return;
    char line[300];
    int n = snprintf(line, sizeof line, "%s\n", whom);
    (void)!write(fd, line, (size_t)n < sizeof line ? (size_t)n : sizeof line - 1);
    close(fd);
}
/* Its own name is asked for by a library that Ubuntu's libcurl brings along, as soon as somebody wants to know its version. */
static int is_ours(const char *name) {
    char own[256] = "";
    if (name && !gethostname(own, sizeof own - 1) && !strcmp(name, own)) return 1;
    return !name || !strcmp(name, "localhost") || !strncmp(name, "127.", 4) || !strcmp(name, "::1") || !strcmp(name, "0.0.0.0");
}
static int stays(const struct sockaddr *to) {
    char text[INET6_ADDRSTRLEN] = "?";
    if (to && to->sa_family == AF_INET) {
        const struct sockaddr_in *a = (const void *)to;
        if (ntohl(a->sin_addr.s_addr) >> 24 == 127) return 1;
        inet_ntop(AF_INET, &a->sin_addr, text, sizeof text);
    } else if (to && to->sa_family == AF_INET6) {
        const struct sockaddr_in6 *a = (const void *)to;
        if (IN6_IS_ADDR_LOOPBACK(&a->sin6_addr)) return 1;
        inet_ntop(AF_INET6, &a->sin6_addr, text, sizeof text);
    } else return 1; /* no network at all */
    note(text);
    return 0;
}

#ifdef __APPLE__
static int my_getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    if (is_ours(name)) return getaddrinfo(name, service, hints, out);
    note(name);
    return EAI_NONAME;
}
static int my_connect(int fd, const struct sockaddr *to, socklen_t n) {
    if (stays(to)) return connect(fd, to, n);
    errno = ECONNREFUSED;
    return -1;
}
/* The newer way, which libcurl takes for a first packet with data in it. */
static int my_connectx(int fd, const sa_endpoints_t *to, sae_associd_t id, unsigned flags, const struct iovec *v, unsigned n, size_t *len, sae_connid_t *c) {
    if (to && stays(to->sae_dstaddr)) return connectx(fd, to, id, flags, v, n, len, c);
    errno = ECONNREFUSED;
    return -1;
}
#define SWAP(name) __attribute__((used, section("__DATA,__interpose"))) \
    static struct { const void *mine, *theirs; } swap_##name = { (const void *)my_##name, (const void *)name };
SWAP(getaddrinfo)
SWAP(connect)
SWAP(connectx)
#else
#include <dlfcn.h>
int getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    int (*theirs)(const char *, const char *, const struct addrinfo *, struct addrinfo **) = dlsym(RTLD_NEXT, "getaddrinfo");
    if (is_ours(name)) return theirs(name, service, hints, out);
    note(name);
    return EAI_NONAME;
}
int connect(int fd, const struct sockaddr *to, socklen_t n) {
    int (*theirs)(int, const struct sockaddr *, socklen_t) = dlsym(RTLD_NEXT, "connect");
    if (stays(to)) return theirs(fd, to, n);
    errno = ECONNREFUSED;
    return -1;
}
#endif

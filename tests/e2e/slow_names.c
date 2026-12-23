/* A name server that does not answer, for one name: put into a server that is being tested, see test_outside.py. */
#include <netdb.h>
#include <string.h>
#include <unistd.h>

static int slow(const char *name) { return name && !strncmp(name, "slow-name.", 10); }

#ifdef __APPLE__
static int asked(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    if (slow(name)) sleep(40);
    return getaddrinfo(name, service, hints, out);
}
__attribute__((used, section("__DATA,__interpose"))) static struct { const void *mine, *theirs; } swap = { asked, getaddrinfo };
#else
#include <dlfcn.h>
int getaddrinfo(const char *name, const char *service, const struct addrinfo *hints, struct addrinfo **out) {
    int (*theirs)(const char *, const char *, const struct addrinfo *, struct addrinfo **) = dlsym(RTLD_NEXT, "getaddrinfo");
    if (slow(name)) sleep(40);
    return theirs(name, service, hints, out);
}
#endif

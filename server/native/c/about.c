/* What this machine is, who is asking, and which libraries are at work: for `arrtery version`, `check` and `service`. */
#ifdef __linux__
#define _GNU_SOURCE
#endif
#include <curl/curl.h>
#include <errno.h>
#include <pwd.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/utsname.h>
#include <unistd.h>

#include "../vendor/sqlite3.h"

static int64_t say(uint8_t *out, size_t cap, const char *text) {
    size_t n = strlen(text);
    memcpy(out, text, n < cap ? n : cap);
    return (int64_t)n;
}

/* Lines: the system, its version, its processor, SQLite's version, and curl's with whatever it is made of. */
int64_t ndk_about(uint8_t *out, size_t cap) {
    struct utsname u;
    if (uname(&u)) return 0;
    char text[1024];
    snprintf(text, sizeof text, "%s\n%s\n%s\n%s\n%s", u.sysname, u.release, u.machine, sqlite3_libversion(), curl_version());
    return say(out, cap, text);
}

/* Lines: name, number and home of somebody with an account here. No name: whoever runs this. */
int64_t ndk_person(const char *name, uint8_t *out, size_t cap) {
    struct passwd *p = *name ? getpwnam(name) : getpwuid(geteuid());
    if (!p) return 0;
    char text[1024];
    snprintf(text, sizeof text, "%s\n%lu\n%s", p->pw_name, (unsigned long)p->pw_uid, p->pw_dir);
    return say(out, cap, text);
}

/* Whom a file or folder belongs to, or minus the system's number for why nobody can say. */
int64_t ndk_owner(const char *path) {
    struct stat s;
    return stat(path, &s) ? -(int64_t)errno : (int64_t)s.st_uid;
}

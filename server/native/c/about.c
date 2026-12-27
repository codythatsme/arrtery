/* What this machine is, who is asking, and which libraries are at work: for `arrtery version`, `check` and `service`. And
   becoming another program, for an update. */
#ifdef __linux__
#define _GNU_SOURCE
#endif
#include <curl/curl.h>
#include <errno.h>
#include <fcntl.h>
#include <pwd.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>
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

/* This process goes on as the program at `path`, with the same number, environment and output, so that whoever started it
   and waits for it notices nothing. `words` are what it is started with, each ending in a zero byte. Nothing that is open here
   stays open there, and it gets every signal as if somebody had just started it. Answers only when that failed. */
int32_t ndk_become(const char *path, const char *words, size_t size) {
    size_t n = 0;
    for (size_t i = 0; i < size; i++) n += !words[i];
    char **argv = calloc(n + 2, sizeof *argv);
    if (!argv) return ENOMEM;
    argv[0] = (char *)path;
    size_t at = 1;
    for (const char *w = words; w < words + size; w += strlen(w) + 1) argv[at++] = (char *)w;
    struct rlimit most = { 0, 0 };
    getrlimit(RLIMIT_NOFILE, &most);
    long last = most.rlim_cur == RLIM_INFINITY || most.rlim_cur > 65536 ? 65536 : (long)most.rlim_cur;
    for (int fd = 3; fd < last; fd++) fcntl(fd, F_SETFD, FD_CLOEXEC);
    signal(SIGPIPE, SIG_DFL);
    sigset_t none;
    sigemptyset(&none);
    sigprocmask(SIG_SETMASK, &none, 0);
    execv(path, argv);
    int why = errno;
    free(argv);
    return why;
}

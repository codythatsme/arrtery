/* Descriptor and file semantics the command client needs on both Linux and macOS.
   No argv, environment or command language here. Files holding credentials must
   be regular, private to this uid and opened without following the final link. */
#ifdef __linux__
#define _GNU_SOURCE
#endif
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <termios.h>
#include <time.h>
#include <unistd.h>

static int owned(int fd, int dir) {
    struct stat st;
    if (fstat(fd, &st) || st.st_uid != geteuid() || (st.st_mode & 077)) return 0;
    return dir ? S_ISDIR(st.st_mode) : S_ISREG(st.st_mode) && st.st_nlink == 1;
}

/* 1 present, 0 absent, -1 unsafe or unreadable. */
int32_t ndk_private_dir(const char *path, int32_t create) {
    if (create && mkdir(path, 0700) && errno != EEXIST) return -1;
    int fd = open(path, O_NOFOLLOW | O_DIRECTORY | O_RDONLY | O_CLOEXEC);
    if (fd < 0) return errno == ENOENT ? 0 : -1;
    int valid = owned(fd, 1);
    close(fd);
    return valid ? 1 : -1;
}

int32_t ndk_terminal(void) { return isatty(STDIN_FILENO) && isatty(STDERR_FILENO); }
int32_t ndk_output(int32_t fd) {
    if (fd < 3) return 0;
    int flags = fcntl(fd, F_GETFL);
    struct stat out, standard;
    if (flags < 0 || (flags & O_ACCMODE) == O_RDONLY || fstat(fd, &out)) return 0;
    if (!S_ISFIFO(out.st_mode) && !S_ISSOCK(out.st_mode) && !owned(fd, 0)) return 0;
    /* A shell redirection such as 3>&1 must not mix a key into a JSON answer. */
    for (int i = 0; i < 3; i++) {
        if (out.st_ino && !fstat(i, &standard) &&
            out.st_dev == standard.st_dev && out.st_ino == standard.st_ino) return 0;
    }
    return 1;
}

static int64_t now_ms(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t)) return 0;
    return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

/* Line reads consume exactly one line even on a shared open file description.
   A caller supplies one extra byte to detect a limit without truncation. */
static int64_t bounded(int fd, int line, int wait_ms, uint8_t *out, size_t cap) {
    int64_t until = now_ms() + wait_ms;
    size_t used = 0;
    while (used < cap) {
        int64_t remaining = until - now_ms();
        struct pollfd p = {.fd=fd, .events=POLLIN};
        if (remaining <= 0 || poll(&p, 1, (int)remaining) <= 0) return -1;
        ssize_t n = read(fd, out + used, line ? 1 : cap - used);
        if (n < 0) return -1;
        if (!n) break;
        used += (size_t)n;
        if (line && out[used - 1] == '\n') {
            used--;
            if (used && out[used - 1] == '\r') used--;
            break;
        }
    }
    return used == cap ? -1 : (int64_t)used;
}

int64_t ndk_take(const char *path, int32_t fd, int32_t how, int32_t wait_ms, uint8_t *out, size_t cap) {
    int file = *path != 0;
    int secret = how == 1 || how == 2;
    if (file) {
        fd = open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC);
        if (fd < 0) return errno == ENOENT ? -2 : -1;
        struct stat st;
        if (fstat(fd, &st) || !S_ISREG(st.st_mode) || (secret && !owned(fd, 0))) {
            close(fd);
            return -1;
        }
    }
    int hide = !file && secret && isatty(fd);
    struct termios old;
    sigset_t saved;
    if (hide) {
        if (tcgetattr(fd, &old)) return -1;
        struct termios quiet = old;
        quiet.c_lflag &= ~(ECHO | ECHONL);
        sigset_t block;
        sigemptyset(&block);
        sigaddset(&block, SIGINT);
        sigaddset(&block, SIGTERM);
        sigaddset(&block, SIGQUIT);
        sigaddset(&block, SIGHUP);
        sigaddset(&block, SIGTSTP);
        if (sigprocmask(SIG_BLOCK, &block, &saved)) return -1;
        if (tcsetattr(fd, TCSANOW, &quiet)) {
            sigprocmask(SIG_SETMASK, &saved, NULL);
            return -1;
        }
    }
    int64_t n = bounded(fd, how == 1 || how == 3, wait_ms, out, cap);
    if (hide) {
        if (tcsetattr(fd, TCSANOW, &old)) n = -1;
        sigprocmask(SIG_SETMASK, &saved, NULL);
    }
    if (file) close(fd);
    return n;
}

/* Reserve before a one-time credential is created. Never truncate, follow a
   link or accidentally use one of the three standard streams. */
int32_t ndk_reserve(const char *path) {
    int fd = open(path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW | O_CLOEXEC, 0600);
    if (fd >= 0 && fd < 3) {
        int other = fcntl(fd, F_DUPFD_CLOEXEC, 3);
        close(fd);
        if (other < 0) unlink(path);
        fd = other;
    }
    return fd;
}

static int send_all(int fd, const uint8_t *data, size_t n) {
    int64_t until = now_ms() + 30000;
    while (n) {
        int64_t remaining = until - now_ms();
        struct pollfd p = {.fd=fd, .events=POLLOUT};
        if (remaining <= 0 || poll(&p, 1, (int)remaining) <= 0) return -1;
        ssize_t sent = write(fd, data, n > 4096 ? 4096 : n);
        if (sent <= 0) return -1;
        data += sent;
        n -= (size_t)sent;
    }
    return 0;
}

static int reserved(int fd, const char *path) {
    struct stat held, named;
    return !fstat(fd, &held) && !lstat(path, &named) &&
        held.st_dev == named.st_dev && held.st_ino == named.st_ino;
}

int32_t ndk_deliver(int32_t fd, const char *path, const uint8_t *data, size_t n) {
    if (fd < 3) return -1;
    if (!*path) return n && ndk_output(fd) ? send_all(fd, data, n) : -1;
    int rc = n && owned(fd, 0) && reserved(fd, path) ? send_all(fd, data, n) : -1;
    if (!rc && (fsync(fd) || !reserved(fd, path))) rc = -1;
    if (rc && reserved(fd, path)) unlink(path);
    if (close(fd)) rc = -1;
    return rc;
}

/* Publish complete files only. Exclusive destinations use a same-filesystem
   link. A rename is for replacing our own saved state in the private folder. */
int32_t ndk_publish(const char *path, int32_t replace, const uint8_t *data, size_t n) {
    char tmp[PATH_MAX];
    int len = snprintf(tmp, sizeof tmp, "%s.XXXXXX", path);
    if (len < 0 || len >= (int)sizeof tmp) return -1;
    int fd = mkstemp(tmp);
    if (fd < 0) return -1;
    int rc = send_all(fd, data, n);
    if (fsync(fd)) rc = -1;
    if (close(fd)) rc = -1;
    if (!rc) rc = replace ? rename(tmp, path) : link(tmp, path);
    if (!replace || rc) unlink(tmp);
    return rc;
}

/* A private reference can be consumed by only one process. */
int32_t ndk_forget(const char *path) {
    if (!unlink(path)) return 1;
    return errno == ENOENT ? 0 : -1;
}

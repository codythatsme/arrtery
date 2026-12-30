/* A small layer over SQLite, so that Blood sees numbers and byte ranges and never a C struct.
   Everything here belongs to one connection, and db.blood lends a connection to one task at a time. */
#include "../vendor/sqlite3.h"
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

enum { KEPT = 64 }; /* statements kept ready per connection */

typedef struct {
    sqlite3_stmt *st;
    size_t len;
    uint64_t used;
} kept;

typedef struct {
    sqlite3 *db;
    uint64_t clock;
    int64_t before; /* changes in all, when the statement at hand began */
    kept keep[KEPT];
} conn;

static conn *C(uint64_t h) { return (conn *)(uintptr_t)h; }
static sqlite3_stmt *S(uint64_t h) { return (sqlite3_stmt *)(uintptr_t)h; }

/* An empty Blood slice may come as a null pointer, and SQLite takes a null pointer to mean NULL. */
static const char *some(const uint8_t *p, size_t n) { return n ? (const char *)p : ""; }

static int64_t give(const void *from, size_t n, uint8_t *out, size_t cap) {
    if (from && n && cap) memcpy(out, from, n < cap ? n : cap);
    return (int64_t)n;
}

int32_t ndb_library(void) { return sqlite3_libversion_number(); }

/* how: 0 reads only, 1 reads and writes and creates, 2 lets SQLite recover an existing file.
   The file holds keys, so nobody else may read it. SQLite gives its -wal and -shm files the same permissions. */
uint64_t ndb_open(const char *path, int32_t how, int32_t busy_ms, int32_t *rc) {
    int memory = !strcmp(path, ":memory:");
    if (how == 1 && !memory) {
        struct stat s;
        int fd = open(path, O_RDWR | O_CREAT | O_EXCL | O_CLOEXEC, 0600);
        if (fd >= 0) close(fd);
        else if (errno == EEXIST) {
            /* By name, not through the file: closing it would drop the locks of a connection already open. */
            if (!stat(path, &s) && S_ISREG(s.st_mode) && s.st_mode & 077) (void)chmod(path, 0600);
        } else if (errno == ENOSPC || errno == EDQUOT) { *rc = SQLITE_FULL; return 0; }
    }
    conn *c = calloc(1, sizeof *c);
    if (!c) { *rc = SQLITE_NOMEM; return 0; }
    int flags = how ? SQLITE_OPEN_READWRITE : SQLITE_OPEN_READONLY;
    if (how == 1) flags |= SQLITE_OPEN_CREATE;
    *rc = sqlite3_open_v2(path, &c->db, flags, 0);
    if (*rc) {
        if (c->db) *rc = sqlite3_extended_errcode(c->db);
        sqlite3_close(c->db);
        free(c);
        return 0;
    }
    sqlite3_extended_result_codes(c->db, 1);
    sqlite3_busy_timeout(c->db, busy_ms);
    sqlite3_db_config(c->db, SQLITE_DBCONFIG_DEFENSIVE, 1, (int *)0);
    return (uint64_t)(uintptr_t)c;
}

void ndb_close(uint64_t h) {
    conn *c = C(h);
    if (!c) return;
    for (int i = 0; i < KEPT; i++) sqlite3_finalize(c->keep[i].st);
    sqlite3_close_v2(c->db);
    free(c);
}

/* Several statements, no parameters, no rows. */
int32_t ndb_script(uint64_t h, const uint8_t *sql, size_t n) {
    char *z = malloc(n + 1);
    if (!z) return SQLITE_NOMEM;
    memcpy(z, some(sql, n), n);
    z[n] = 0;
    int rc = strlen(z) == n ? sqlite3_exec(C(h)->db, z, 0, 0, 0) : SQLITE_MISUSE;
    free(z);
    return rc;
}

static int blank(const char *p, const char *end) {
    while (p < end && (*p == ' ' || *p == '\n' || *p == '\t' || *p == '\r' || *p == ';')) p++;
    return p == end;
}

/* One statement, from those kept if it was asked before. SQLITE_MISUSE for none at all or more than one. */
uint64_t ndb_prepare(uint64_t h, const uint8_t *sql, size_t n, int32_t *rc) {
    conn *c = C(h);
    *rc = SQLITE_OK;
    c->before = sqlite3_total_changes64(c->db);
    sqlite3_set_last_insert_rowid(c->db, 0); /* or a statement that adds nothing would answer with an older row's */
    for (int i = 0; i < KEPT; i++) {
        kept *k = &c->keep[i];
        if (k->st && k->len == n && !sqlite3_stmt_busy(k->st) && !memcmp(sqlite3_sql(k->st), some(sql, n), n)) {
            sqlite3_stmt *st = k->st; /* taken out while in use, so nothing can throw it away */
            k->st = 0;
            return (uint64_t)(uintptr_t)st;
        }
    }
    if (n > INT32_MAX) { *rc = SQLITE_TOOBIG; return 0; }
    const char *z = some(sql, n), *tail = 0;
    sqlite3_stmt *st = 0;
    *rc = sqlite3_prepare_v3(c->db, z, (int)n, SQLITE_PREPARE_PERSISTENT, &st, &tail);
    if (*rc) return 0;
    if (!st || !blank(tail, z + n)) {
        sqlite3_finalize(st);
        *rc = SQLITE_MISUSE;
        return 0;
    }
    return (uint64_t)(uintptr_t)st;
}

/* Ends a statement and keeps it in place of the one unused for longest. */
void ndb_done(uint64_t h, uint64_t s) {
    conn *c = C(h);
    sqlite3_stmt *st = S(s);
    if (!st) return;
    sqlite3_reset(st);
    sqlite3_clear_bindings(st);
    size_t len = strlen(sqlite3_sql(st));
    kept *old = &c->keep[0];
    for (int i = 0; i < KEPT; i++) {
        kept *k = &c->keep[i];
        if (!k->st) { old = k; break; }
        if (k->used < old->used) old = k;
    }
    sqlite3_finalize(old->st);
    *old = (kept){ st, len, ++c->clock };
}

int32_t ndb_params(uint64_t s) { return sqlite3_bind_parameter_count(S(s)); }
int32_t ndb_bind_null(uint64_t s, int32_t i) { return sqlite3_bind_null(S(s), i); }
int32_t ndb_bind_int(uint64_t s, int32_t i, int64_t v) { return sqlite3_bind_int64(S(s), i, v); }
int32_t ndb_bind_real(uint64_t s, int32_t i, double v) { return sqlite3_bind_double(S(s), i, v); }
int32_t ndb_bind_text(uint64_t s, int32_t i, const uint8_t *p, size_t n) {
    return sqlite3_bind_text64(S(s), i, some(p, n), n, SQLITE_TRANSIENT, SQLITE_UTF8);
}
int32_t ndb_bind_blob(uint64_t s, int32_t i, const uint8_t *p, size_t n) {
    return sqlite3_bind_blob64(S(s), i, some(p, n), n, SQLITE_TRANSIENT);
}

int32_t ndb_step(uint64_t s) { return sqlite3_step(S(s)); }
int32_t ndb_columns(uint64_t s) { return sqlite3_column_count(S(s)); }
int64_t ndb_name(uint64_t s, int32_t c, uint8_t *out, size_t cap) {
    const char *z = sqlite3_column_name(S(s), c);
    return z ? give(z, strlen(z), out, cap) : 0;
}
/* SQLite's own numbers: 1 int, 2 real, 3 text, 4 blob, 5 null. */
int32_t ndb_type(uint64_t s, int32_t c) { return sqlite3_column_type(S(s), c); }
int64_t ndb_int(uint64_t s, int32_t c) { return sqlite3_column_int64(S(s), c); }
double ndb_real(uint64_t s, int32_t c) { return sqlite3_column_double(S(s), c); }
/* Copies what fits and answers the whole length. Out of memory looks like an empty value here, so ndb_code is asked
   after. */
int64_t ndb_bytes(uint64_t s, int32_t c, uint8_t *out, size_t cap) {
    const void *p = sqlite3_column_type(S(s), c) == SQLITE_TEXT ? (const void *)sqlite3_column_text(S(s), c)
                                                                : sqlite3_column_blob(S(s), c);
    return give(p, (size_t)sqlite3_column_bytes(S(s), c), out, cap);
}

int32_t ndb_code(uint64_t h) { return sqlite3_extended_errcode(C(h)->db); }
/* SQLite's words. They name tables and columns and may quote the statement, never the values bound to it. */
int64_t ndb_words(uint64_t h, uint8_t *out, size_t cap) {
    const char *z = sqlite3_errmsg(C(h)->db);
    return give(z, strlen(z), out, cap);
}
int64_t ndb_code_words(int32_t rc, uint8_t *out, size_t cap) {
    const char *z = sqlite3_errstr(rc);
    return give(z, strlen(z), out, cap);
}
/* Both of the statement at hand alone: 0 when it changed nothing, or added nothing. */
int64_t ndb_changes(uint64_t h) {
    conn *c = C(h);
    return sqlite3_total_changes64(c->db) == c->before ? 0 : sqlite3_changes64(c->db);
}
int64_t ndb_last_id(uint64_t h) { return sqlite3_last_insert_rowid(C(h)->db); }
int32_t ndb_in_transaction(uint64_t h) { return !sqlite3_get_autocommit(C(h)->db); }

/* A copy of the whole database as it is now, while others go on writing. `to` is a scratch name: what a crash left
   there goes. */
int32_t ndb_copy(uint64_t h, const char *to) {
    unlink(to);
    int fd = open(to, O_RDWR | O_CREAT | O_EXCL | O_CLOEXEC, 0600);
    if (fd < 0) return errno == ENOSPC || errno == EDQUOT ? SQLITE_FULL : SQLITE_CANTOPEN;
    close(fd);
    sqlite3 *out = 0;
    int rc = sqlite3_open_v2(to, &out, SQLITE_OPEN_READWRITE, 0);
    if (!rc) {
        sqlite3_extended_result_codes(out, 1);
        sqlite3_backup *b = sqlite3_backup_init(out, "main", C(h)->db, "main");
        if (b) {
            sqlite3_backup_step(b, -1);
            sqlite3_backup_finish(b);
        }
        rc = sqlite3_extended_errcode(out);
        /* The original keeps a log beside it and says so inside. A copy is one file, and stays one when it is opened. */
        if (!rc) rc = sqlite3_exec(out, "PRAGMA journal_mode = DELETE", 0, 0, 0);
    }
    int end = sqlite3_close(out);
    return rc ? rc : end;
}

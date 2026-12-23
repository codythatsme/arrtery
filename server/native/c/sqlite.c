/* The vendored SQLite, built the way arrtery wants it. The reasons are at https://sqlite.org/compile.html;
   the list follows its "recommended" set except where a comment says otherwise. */

#define SQLITE_THREADSAFE 1                  /* A connection is only ever used by one thread at a time (db.blood
                                                sees to it), but the lock costs next to nothing. */
#define SQLITE_OMIT_LOAD_EXTENSION 1
#define SQLITE_DEFAULT_FOREIGN_KEYS 1
#define SQLITE_DEFAULT_WAL_SYNCHRONOUS 1     /* NORMAL */
#define SQLITE_DEFAULT_CKPTFULLFSYNC 1       /* On a Mac plain fsync stops at the drive's cache. */
#define SQLITE_DQS 0                         /* "x" is a name, never text, so a misspelt column is an error. */
#define SQLITE_TRUSTED_SCHEMA 0
#define SQLITE_DEFAULT_MEMSTATUS 0
#define SQLITE_LIKE_DOESNT_MATCH_BLOBS 1
#define SQLITE_STRICT_SUBTYPE 1
#define SQLITE_MAX_MMAP_SIZE 0               /* A mapped file turns a disk error into a crash. */
#define SQLITE_TEMP_STORE 2                  /* In memory: /tmp may be tiny or read-only in a container. */
#define SQLITE_OMIT_DECLTYPE 1
#define SQLITE_OMIT_DEPRECATED 1
#define SQLITE_OMIT_PROGRESS_CALLBACK 1
#define SQLITE_OMIT_SHARED_CACHE 1

/* What ./configure would have found on both systems. */
#define HAVE_USLEEP 1
#define HAVE_LOCALTIME_R 1
#define HAVE_GMTIME_R 1
#ifdef __linux__
#define HAVE_FDATASYNC 1
#endif

#include "../vendor/sqlite3.c"

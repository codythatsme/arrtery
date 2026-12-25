/* A connection that stays open, protected by TLS or not, with bytes in both directions, over libcurl. It checks
   certificates and says what went wrong as web.c does. Nothing in here waits, except nln_ask_who: line.blood does, in a way
   that lets others work meanwhile. */
#include "web.h"
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/resource.h>

enum { MOST = 1024, NOT_YET = -1000 };

typedef struct {
    CURL *easy;
    CURLM *multi; /* its own, because it is this one that keeps the connection */
    call of;
    curl_socket_t fd;
    uint64_t id;
    int open;
    char url[512];
} line;

static line *lines[MOST];
static uint64_t made;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_once_t once = PTHREAD_ONCE_INIT;

/* A Mac lets a program have 256 files open unless it asks for more, and each connection needs up to four. No more than
   1024, because some of what we link to still counts them with select. */
static void ask_for_more_files(void) {
    struct rlimit r;
    if (getrlimit(RLIMIT_NOFILE, &r) || r.rlim_cur >= 1024) return;
    r.rlim_cur = r.rlim_max == RLIM_INFINITY || r.rlim_max > 1024 ? 1024 : r.rlim_max;
    (void)setrlimit(RLIMIT_NOFILE, &r);
}

/* A number that was closed finds nobody, also when its place was taken by another. */
static line *L(uint64_t id) {
    pthread_mutex_lock(&lock);
    line *l = lines[id % MOST];
    if (l && l->id != id) l = 0;
    pthread_mutex_unlock(&lock);
    return l;
}

static void throw_away(line *l) {
    if (l->multi && l->easy) curl_multi_remove_handle(l->multi, l->easy);
    if (l->easy) curl_easy_cleanup(l->easy);
    if (l->multi) curl_multi_cleanup(l->multi);
    free(l->of.cert.p);
    free(l);
}

/* Begins to connect. `host` is a name or a number, and one with colons has its brackets. 0: there is no memory, or there
   are too many. */
uint64_t nln_open(const char *host, int32_t port, int32_t guarded, int32_t here_only, const char *trust, const char *pin, int64_t wait_ms) {
    nwb_start_once();
    pthread_once(&once, ask_for_more_files);
    line *l = calloc(1, sizeof *l);
    if (!l) return 0;
    l->fd = CURL_SOCKET_BAD;
    l->of.here_only = here_only;
    l->of.cert.most = 65536;
    snprintf(l->url, sizeof l->url, "%s://%s:%d/", guarded ? "https" : "http", host, port);
    snprintf(l->of.where, sizeof l->of.where, "%s:%d", host, port);
    l->easy = curl_easy_init();
    l->multi = curl_multi_init();
    if (!l->easy || !l->multi) { throw_away(l); return 0; }
    CURLcode rc = CURLE_OK;
#define SET(what, to_what) curl_easy_setopt(l->easy, what, to_what)
    SET(CURLOPT_URL, l->url);
    SET(CURLOPT_CONNECT_ONLY, 1L);
    SET(CURLOPT_NOSIGNAL, 1L);
    SET(CURLOPT_PROXY, "");
    SET(CURLOPT_SSL_ENABLE_ALPN, 0L); /* what is spoken here has no name there */
    SET(CURLOPT_SSL_VERIFYPEER, *pin ? 0L : 1L);
    SET(CURLOPT_SSL_VERIFYHOST, *pin ? 0L : 2L);
    if (*pin) rc = curl_easy_setopt(l->easy, CURLOPT_PINNEDPUBLICKEY, pin); /* a libcurl that cannot compare keys must not go on without */
    SET(CURLOPT_SSLVERSION, (long)CURL_SSLVERSION_TLSv1_2);
    if (*trust) SET(CURLOPT_CAINFO, trust);
    SET(CURLOPT_CONNECTTIMEOUT_MS, (long)wait_ms);
#if LIBCURL_VERSION_NUM >= 0x075700
    SET(CURLOPT_QUICK_EXIT, 1L);
#endif
    SET(CURLOPT_TCP_KEEPALIVE, 1L);
    SET(CURLOPT_OPENSOCKETFUNCTION, nwb_on_socket);
    SET(CURLOPT_OPENSOCKETDATA, &l->of);
#undef SET
    if (rc) { l->of.why = OTHER; l->of.code = rc; }
    else if (curl_multi_add_handle(l->multi, l->easy)) { throw_away(l); return 0; }
    pthread_mutex_lock(&lock);
    for (int i = 0; i < MOST && !l->id; i++) {
        uint64_t id = ++made;
        if (!lines[id % MOST]) { l->id = id; lines[id % MOST] = l; }
    }
    pthread_mutex_unlock(&lock);
    if (!l->id) { throw_away(l); return 0; }
    return l->id;
}

/* Goes on connecting as far as it goes without waiting. 0: it is open. NOT_YET, or what went wrong. */
int32_t nln_step(uint64_t id) {
    line *l = L(id);
    if (!l) return HUNG_UP;
    if (l->of.why) return l->of.why;
    if (l->open) return 0;
    if (nwb_is_stopping()) return l->of.why = STOPPING;
    int running = 0, left = 0;
    CURLMcode m = curl_multi_perform(l->multi, &running);
    if (m) { l->of.code = CURLE_OUT_OF_MEMORY; return l->of.why = OTHER; }
    for (CURLMsg *msg; (msg = curl_multi_info_read(l->multi, &left));) {
        if (msg->msg != CURLMSG_DONE) continue;
        l->of.code = msg->data.result;
        l->of.why = nwb_why_not(l->easy, msg->data.result, &l->of);
        if (l->of.why) return l->of.why;
        curl_easy_getinfo(l->easy, CURLINFO_ACTIVESOCKET, &l->fd);
        if (l->fd == CURL_SOCKET_BAD) return l->of.why = HUNG_UP;
        l->open = 1;
        return 0;
    }
    return NOT_YET;
}

/* What the server that was not believed shows, for whoever may believe it for its key. This one takes up to ten seconds. */
void nln_ask_who(uint64_t id) {
    line *l = L(id);
    if (l) nwb_who_is_it(&l->of, l->url, CONNECT_MS);
}

/* The number of its socket, to wait for. */
int32_t nln_fd(uint64_t id) {
    line *l = L(id);
    return l && l->open ? (int32_t)l->fd : -1;
}

static int64_t failed(line *l, CURLcode rc) {
    l->of.code = rc;
    l->of.why = nwb_why_not(l->easy, rc, &l->of);
    /* It was open, so whatever libcurl calls this now, the other side is gone. */
    if (l->of.why != STOPPING && l->of.code != CURLE_OUT_OF_MEMORY) l->of.why = HUNG_UP;
    return -l->of.why;
}

/* How much of it was taken, NOT_YET when nothing can be just now, or minus what went wrong. */
int64_t nln_send(uint64_t id, const uint8_t *p, size_t n) {
    line *l = L(id);
    if (!l || !l->open) return -HUNG_UP;
    if (nwb_is_stopping()) return -STOPPING;
    size_t sent = 0;
    CURLcode rc = curl_easy_send(l->easy, p, n, &sent);
    if (rc == CURLE_AGAIN) return NOT_YET;
    return rc ? failed(l, rc) : (int64_t)sent;
}

/* All there is, as far as there is room for it. */
int64_t nln_receive(uint64_t id, uint8_t *p, size_t n) {
    line *l = L(id);
    if (!l || !l->open) return -HUNG_UP;
    if (nwb_is_stopping()) return -STOPPING;
    size_t got = 0;
    while (got < n) {
        size_t some = 0;
        CURLcode rc = curl_easy_recv(l->easy, p + got, n - got, &some);
        if (rc == CURLE_AGAIN) return got ? (int64_t)got : NOT_YET;
        /* What came before the end is handed over first, and the end is there the next time as well. */
        if (rc || !some) return got ? (int64_t)got : failed(l, rc ? rc : CURLE_RECV_ERROR);
        got += some;
    }
    return (int64_t)got;
}

/* part: 2 host and port, 3 a certificate that was not believed. As in web.c. */
int64_t nln_part(uint64_t id, int32_t part, uint8_t *out, size_t cap) {
    line *l = L(id);
    if (!l) return 0;
    const void *p = part == 3 ? l->of.cert.p : (const void *)l->of.where;
    size_t n = part == 3 ? l->of.cert.len : strlen(l->of.where);
    if (n && cap) memcpy(out, p, n < cap ? n : cap);
    return (int64_t)n;
}
int32_t nln_code(uint64_t id) {
    line *l = L(id);
    return l ? l->of.code : 0;
}

void nln_close(uint64_t id) {
    pthread_mutex_lock(&lock);
    line *l = lines[id % MOST];
    if (l && l->id == id) lines[id % MOST] = 0; else l = 0;
    pthread_mutex_unlock(&lock);
    if (l) throw_away(l);
}

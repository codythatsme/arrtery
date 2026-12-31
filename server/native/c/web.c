/* One HTTP request over libcurl, in steps that do not wait: web.blood does, in a way that lets others work meanwhile. What
   went wrong is a number from the list in web.h, which web.blood turns into words. No word of an address beyond its host
   and port ever leaves this file. */
#include "web.h"
#include <arpa/inet.h>
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <netinet/in.h>
#include <pthread.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/select.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

enum { HOPS = 5, HEAD_MOST = 262144, SPARE = 8, NOT_YET = -1000 };

static call *A(uint64_t h) { return (call *)(uintptr_t)h; }

/* 0 when it would be more than `most`, or memory ran out. */
static int add(pile *x, const void *from, size_t n) {
    if (n > x->most - x->len) return 0;
    if (x->len + n > x->cap) {
        size_t cap = x->cap ? x->cap : 4096;
        while (cap < x->len + n) cap *= 2;
        uint8_t *p = realloc(x->p, cap);
        if (!p) return 0;
        x->p = p;
        x->cap = cap;
    }
    if (n) memcpy(x->p + x->len, from, n);
    x->len += n;
    return 1;
}

/* ---- what libcurl calls back */

/* Bytes after unpacking, so a small answer that unpacks to a huge one is stopped as well. */
static size_t on_body(char *p, size_t size, size_t n, void *to) {
    call *c = to;
    if (add(&c->body, p, size * n)) return size * n;
    c->big = 1;
    return size * n + 1; /* any other number stops it, and 0 would not when 0 came in */
}
static size_t on_head(char *p, size_t size, size_t n, void *to) {
    call *c = to;
    if (size * n > 5 && !memcmp(p, "HTTP/", 5)) c->head.len = 0; /* the lines before were of a "100 Continue" */
    if (add(&c->head, p, size * n)) return size * n;
    c->big = 1;
    return size * n + 1;
}

static int loopback(const struct sockaddr *a) {
    if (a->sa_family == AF_INET) return ntohl(((const struct sockaddr_in *)(const void *)a)->sin_addr.s_addr) >> 24 == 127;
    if (a->sa_family != AF_INET6) return 0;
    const struct in6_addr *six = &((const struct sockaddr_in6 *)(const void *)a)->sin6_addr;
    return IN6_IS_ADDR_LOOPBACK(six) || (IN6_IS_ADDR_V4MAPPED(six) && six->s6_addr[12] == 127);
}
static int near4(uint32_t a) { /* RFC 6890: this machine, networks at home, behind a provider's own router, link-local, many at once */
    return a >> 24 == 0 || a >> 24 == 10 || a >> 24 == 127 || a >> 22 == (100u << 2 | 1) || a >> 16 == (169u << 8 | 254) ||
           a >> 20 == (172u << 4 | 1) || a >> 16 == (192u << 8 | 168) || a >> 28 >= 14;
}
/* Whether an address is on this machine or in a network that is somebody's own, where a router or a camera does as it is
   told by whoever asks from inside. */
static int near_us(const struct sockaddr *a) {
    if (a->sa_family == AF_INET) return near4(ntohl(((const struct sockaddr_in *)(const void *)a)->sin_addr.s_addr));
    if (a->sa_family != AF_INET6) return 1;
    const uint8_t *six = ((const struct sockaddr_in6 *)(const void *)a)->sin6_addr.s6_addr;
    static const uint8_t mapped[12] = { [10] = 255, [11] = 255 }, translated[12] = { 0, 0x64, 0xff, 0x9b };
    if (!memcmp(six, mapped, 12) || !memcmp(six, translated, 12)) return near4((uint32_t)six[12] << 24 | (uint32_t)six[13] << 16 | (uint32_t)six[14] << 8 | six[15]);
    return !six[0] || (six[0] & 0xfe) == 0xfc || (six[0] == 0xfe && six[1] >= 0x80) || six[0] == 0xff;
}
static int near_text(const char *ip) {
    struct sockaddr_in four = { .sin_family = AF_INET };
    struct sockaddr_in6 six = { .sin6_family = AF_INET6 };
    if (inet_pton(AF_INET, ip, &four.sin_addr) == 1) return near_us((struct sockaddr *)&four);
    if (inet_pton(AF_INET6, ip, &six.sin6_addr) == 1) return near_us((struct sockaddr *)&six);
    return 1;
}
int32_t nwb_is_near(const char *ip) { return near_text(ip); }
/* For tests, which reach nobody but this machine: what listens on this port counts as somebody far away. */
static atomic_int far_port;
void nwb_far_port(int32_t port) { atomic_store(&far_port, port); }

/* The one place every connection goes through, with the address it will really be made to. */
curl_socket_t nwb_on_socket(void *of, curlsocktype purpose, struct curl_sockaddr *a) {
    call *c = of;
    (void)purpose;
    if (c->here_only && !loopback(&a->addr)) {
        c->refused = NOT_HERE;
        return CURL_SOCKET_BAD;
    }
    if (c->outsider && near_us(&a->addr)) {
        c->refused = INSIDE;
        return CURL_SOCKET_BAD;
    }
    int s = socket(a->family, a->socktype, a->protocol);
    if (s < 0) return CURL_SOCKET_BAD;
    fcntl(s, F_SETFD, FD_CLOEXEC);
    return s;
}

static atomic_int stopping;
int nwb_on_progress(void *u, curl_off_t a, curl_off_t b, curl_off_t c, curl_off_t d) {
    (void)u, (void)a, (void)b, (void)c, (void)d;
    return atomic_load(&stopping);
}
/* ---- the other direction: answers of our own web server, on a connection that somebody made to us */

/* The address of ours that a packet to somewhere far away would leave from, as text. Connecting a UDP socket only picks
   the way and sends nothing. 192.0.2.1 is an address that belongs to nobody. */
int64_t nwb_my_address(uint8_t *out, size_t cap) {
    struct sockaddr_in far = { .sin_family = AF_INET, .sin_port = htons(9) }, mine;
    socklen_t size = sizeof mine;
    int fd = socket(AF_INET, SOCK_DGRAM, 0), known = 0;
    if (fd < 0) return 0;
    if (inet_pton(AF_INET, "192.0.2.1", &far.sin_addr) == 1 && !connect(fd, (struct sockaddr *)&far, sizeof far))
        known = !getsockname(fd, (struct sockaddr *)&mine, &size);
    close(fd);
    char text[INET_ADDRSTRLEN];
    if (!known || !inet_ntop(AF_INET, &mine.sin_addr, text, sizeof text)) return 0;
    size_t n = strlen(text);
    if (n <= cap) memcpy(out, text, n);
    return (int64_t)n;
}

/* Limits what the system keeps for sending. Nothing is lost when it is refused. */
void nwb_send_buffer(int32_t fd, int32_t most) { (void)setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &most, sizeof most); }

#ifndef MSG_NOSIGNAL
#define MSG_NOSIGNAL 0 /* a Mac is told once for each connection, which Blood does */
#endif

/* One write that does not wait. Answers how much was taken, or minus the system's number for why not; minus 1000 when
   the kernel had no memory just then and took nothing, so that the same can be sent again a moment later.

   That it took nothing is the difficult part. A Mac cuts a write into pieces of 64 kB. When it finds no memory for the
   second it says ENOBUFS, and not that the first is on its way (sosend in xnu's uipc_socket.c, sendit in
   uipc_syscalls.c). Whoever sends all of it again sends that piece twice. So here a write is never more than one
   piece, and never more than there is room for. The memory a Mac needs further down it waits for by itself
   (tcp_output). Linux says how much it took before it ran out. */
int64_t nwb_send_some(int32_t fd, const uint8_t *p, size_t n) {
#ifdef __APPLE__
    int room = 0, before = 0, after = 0;
    socklen_t size = sizeof room;
    if (getsockopt(fd, SOL_SOCKET, SO_SNDBUF, &room, &size) || getsockopt(fd, SOL_SOCKET, SO_NWRITE, &before, &size)) return -errno;
    if (before >= room) return -EAGAIN;
    if (n > 65536) n = 65536;
    if (n > (size_t)(room - before)) n = (size_t)(room - before);
#endif
    ssize_t sent = send(fd, p, n, MSG_DONTWAIT | MSG_NOSIGNAL);
    if (sent >= 0) return sent;
    int e = errno;
    if (e != ENOBUFS && e != ENOMEM) return -e;
#ifdef __APPLE__
    /* If more is waiting than before, something was taken after all, and nobody knows how much. */
    if (getsockopt(fd, SOL_SOCKET, SO_NWRITE, &after, &size) || after > before) return -e;
#endif
    return -1000;
}

void nwb_stop(int32_t yes) { atomic_store(&stopping, yes); }
int nwb_is_stopping(void) { return atomic_load(&stopping); }

/* ---- handles that keep their connections for next time. Only ever in one call at once. A connection was checked when
   it was opened, so one opened without the check must not come back to a call that wants it. */

typedef struct { CURL *easy; CURLM *multi; } handles; /* the second keeps the connections */
typedef struct spare { handles of; char where[400]; int here_only; struct spare *next; } spare;
static spare *spares;
static int spare_count;
static pthread_mutex_t spare_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_once_t once = PTHREAD_ONCE_INIT;

static void start(void) {
    struct sigaction old;
    /* libcurl leaves this to us once it may not touch signals: writing to a closed connection must not end arrtery. */
    if (!sigaction(SIGPIPE, 0, &old) && old.sa_handler == SIG_DFL) signal(SIGPIPE, SIG_IGN);
    curl_global_init(CURL_GLOBAL_DEFAULT);
}
void nwb_start_once(void) { pthread_once(&once, start); }

static void throw_away(handles h) {
    if (h.easy) curl_easy_cleanup(h.easy);
    if (h.multi) curl_multi_cleanup(h.multi);
}

/* Both are 0 when memory ran out. */
static handles take(const char *where, int here_only) {
    pthread_mutex_lock(&spare_lock);
    spare *s = 0;
    for (spare **at = &spares; *at; at = &(*at)->next)
        if ((*at)->here_only == here_only && !strcmp((*at)->where, where)) {
            s = *at;
            *at = s->next;
            spare_count--;
            break;
        }
    pthread_mutex_unlock(&spare_lock);
    handles h = { 0 };
    if (s) {
        h = s->of;
        free(s);
        return h;
    }
    h.easy = curl_easy_init();
    h.multi = curl_multi_init();
    if (h.easy && h.multi) return h;
    throw_away(h);
    return (handles){ 0 };
}

static void put_back(handles h, const char *where, int here_only) {
    curl_easy_reset(h.easy);
    spare *s = malloc(sizeof *s), *old = 0;
    if (!s) { throw_away(h); return; }
    s->of = h;
    s->here_only = here_only;
    strcpy(s->where, where);
    pthread_mutex_lock(&spare_lock);
    s->next = spares;
    spares = s;
    if (++spare_count > SPARE) {
        spare **last = &spares;
        while ((*last)->next) last = &(*last)->next;
        old = *last;
        *last = 0;
        spare_count--;
    }
    pthread_mutex_unlock(&spare_lock);
    if (old) { throw_away(old->of); free(old); }
}

/* ---- one request */

int64_t nwb_now_ms(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return (int64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}

/* Whose address this is. 0 when it is not a plain web address. */
int nwb_read_origin(const char *url, origin *o) {
    CURLU *u = curl_url();
    char *scheme = 0, *host = 0, *port = 0;
    int ok = u && !curl_url_set(u, CURLUPART_URL, url, 0) && !curl_url_get(u, CURLUPART_SCHEME, &scheme, 0) &&
             !curl_url_get(u, CURLUPART_HOST, &host, 0) && !curl_url_get(u, CURLUPART_PORT, &port, CURLU_DEFAULT_PORT) &&
             (!strcmp(scheme, "https") || !strcmp(scheme, "http")) && *host && strlen(host) < 256;
    if (ok) {
        o->https = !strcmp(scheme, "https");
        strcpy(o->where, host);
        for (char *p = o->where; *p; p++) if (*p >= 'A' && *p <= 'Z') *p += 32;
        if (strcmp(port, o->https ? "443" : "80")) { strcat(o->where, ":"); strcat(o->where, port); }
    }
    curl_free(scheme), curl_free(host), curl_free(port);
    curl_url_cleanup(u);
    return ok;
}

static int named(const char *line, size_t n, const char *const *names) {
    for (; *names; names++) {
        size_t k = strlen(*names);
        if (n > k && line[k] == ':' && !strncasecmp(line, *names, k)) return 1;
    }
    return 0;
}
/* Ours to say, because they must agree with what is really sent. */
static const char *const OURS[] = { "host", "content-length", "transfer-encoding", "connection", "accept-encoding", "expect", 0 };
/* Fit for a stranger. Any other header may hold a key. */
static const char *const HARMLESS[] = { "accept", "accept-language", "user-agent", "range", 0 };
static const char *const TYPE[] = { "content-type", 0 };

/* `lines` is "Name: value\n" again and again. */
static struct curl_slist *headers_for(const char *lines, size_t n, int stranger, int with_body) {
    struct curl_slist *out = curl_slist_append(0, "Expect:");
    int typed = 0;
    for (size_t at = 0; at < n;) {
        const char *line = lines + at, *stop = memchr(line, '\n', n - at);
        size_t len = stop ? (size_t)(stop - line) : n - at;
        at += len + 1;
        const char *colon = memchr(line, ':', len);
        if (!colon || named(line, len, OURS) || (stranger && !named(line, len, HARMLESS))) continue;
        int type = named(line, len, TYPE);
        if (type && !with_body) continue;
        typed |= type;
        char *z = strndup(line, len);
        if (!z) continue;
        const char *v = z + (colon - line) + 1;
        if (!v[strspn(v, " \t")]) z[colon - line] = ';', z[colon - line + 1] = 0; /* how libcurl is told of an empty one */
        struct curl_slist *more = curl_slist_append(out, z);
        if (more) out = more;
        free(z);
    }
    if (with_body && !typed) out = curl_slist_append(out, "Content-Type:"); /* or libcurl makes one up */
    return out;
}

int nwb_why_not(CURL *curl, CURLcode rc, call *c) {
    long verdict = 0;
    if (c->big) return TOO_BIG;
    switch (rc) {
    case CURLE_OK: return FINE;
    case CURLE_URL_MALFORMAT: return BAD_ADDRESS;
    case CURLE_COULDNT_RESOLVE_HOST: return NO_SUCH_NAME;
    case CURLE_COULDNT_CONNECT: return c->refused ? c->refused : NOBODY;
    case CURLE_OPERATION_TIMEDOUT: return SLOW;
    case CURLE_SSL_CONNECT_ERROR: return NO_TLS;
    case CURLE_PEER_FAILED_VERIFICATION:
        curl_easy_getinfo(curl, CURLINFO_SSL_VERIFYRESULT, &verdict);
        /* OpenSSL's X509_V_ERR numbers. Below 2 it had nothing to say of the certificate, which leaves the name. */
        return verdict < 2 ? CERT_OTHER_NAME : verdict == 9 || verdict == 10 ? CERT_OLD : CERT_UNKNOWN;
    case CURLE_GOT_NOTHING: case CURLE_SEND_ERROR: case CURLE_RECV_ERROR: case CURLE_PARTIAL_FILE:
    case CURLE_HTTP2: case CURLE_HTTP2_STREAM: return HUNG_UP;
    case CURLE_UNSUPPORTED_PROTOCOL: /* what it calls an answer without a status line */
    case CURLE_WEIRD_SERVER_REPLY: case CURLE_BAD_CONTENT_ENCODING: return NONSENSE;
    case CURLE_ABORTED_BY_CALLBACK: return STOPPING;
    case CURLE_SSL_CACERT_BADFILE: return NO_TRUST;
    case CURLE_SSL_PINNEDPUBKEYNOTMATCH: return CERT_CHANGED;
    default: return OTHER;
    }
}

/* For shaking hands with a server that was not believed, saying nothing to it. */
static CURL *asks_who(call *c, const char *url, int64_t left_ms) {
    CURL *curl = curl_easy_init();
    if (!curl) return 0;
    curl_easy_setopt(curl, CURLOPT_URL, url);
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);
    curl_easy_setopt(curl, CURLOPT_PROXY, "");
    curl_easy_setopt(curl, CURLOPT_CONNECT_ONLY, 1L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
    curl_easy_setopt(curl, CURLOPT_CERTINFO, 1L);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, (long)(left_ms < 1 ? 1 : left_ms < CONNECT_MS ? left_ms : CONNECT_MS));
    curl_easy_setopt(curl, CURLOPT_OPENSOCKETFUNCTION, nwb_on_socket);
    curl_easy_setopt(curl, CURLOPT_OPENSOCKETDATA, c);
    curl_easy_setopt(curl, CURLOPT_XFERINFOFUNCTION, nwb_on_progress);
    curl_easy_setopt(curl, CURLOPT_NOPROGRESS, 0L);
    return curl;
}
static void keep_certificate(call *c, CURL *curl) {
    struct curl_certinfo *all = 0;
    if (!curl_easy_getinfo(curl, CURLINFO_CERTINFO, &all) && all && all->num_of_certs > 0)
        for (struct curl_slist *s = all->certinfo[0]; s; s = s->next)
            if (!strncmp(s->data, "Cert:", 5)) add(&c->cert, s->data + 5, strlen(s->data + 5));
}
void nwb_who_is_it(call *c, const char *url, int64_t left_ms) {
    CURL *curl = asks_who(c, url, left_ms);
    if (!curl) return;
    if (!curl_easy_perform(curl)) keep_certificate(c, curl);
    curl_easy_cleanup(curl);
}

/* Whether the last answer leads to something that is no web page, as "magnet:" does. It says so in its own words, because
   some versions of libcurl take that for a page of the same site. */
static int leads_off_the_web(const call *c) {
    static const char *const name[] = { "location", 0 };
    const char *p = (const char *)c->head.p, *end = p + c->head.len;
    while (p < end) {
        const char *line = p, *stop = memchr(p, '\n', (size_t)(end - p));
        p = stop ? stop + 1 : end;
        if (!named(line, (size_t)(p - line), name)) continue;
        line += sizeof "location:" - 1;
        while (line < p && (*line == ' ' || *line == '\t')) line++;
        size_t n = 0;
        while (line + n < p && (isalnum((unsigned char)line[n]) || (n && strchr("+.-", line[n]) && line[n]))) n++;
        return n && line + n < p && line[n] == ':' && !(n == 4 && !strncasecmp(line, "http", 4)) && !(n == 5 && !strncasecmp(line, "https", 5));
    }
    return 0;
}

/* A request on its way, with its own copy of what it was asked to send. */
typedef struct {
    call of; /* first, so that whoever asks how it went needs no more than that */
    char method[17], *going, *lines, *trust, *pin;
    uint8_t *body;
    size_t lines_len, size;
    int64_t until;
    int with_body, stranger, ask_who, hop, redirects, fresh;
    origin at;
    /* What runs now, or 0. */
    handles on;
    char spot[400];
    struct curl_slist *headers;
    int asking; /* it is all over but for the certificate of a server that was not believed */
} request;

static request *R(uint64_t h) { return (request *)(uintptr_t)h; }

static void run(request *r) {
    if (!curl_multi_add_handle(r->on.multi, r->on.easy)) return;
    r->of.why = OTHER;
    r->of.code = CURLE_OUT_OF_MEMORY;
    throw_away(r->on);
    r->on = (handles){ 0 };
}

/* There is no further hop. */
static void finish(request *r) {
    call *c = &r->of;
    if (c->why) c->status = 0;
    if (!r->ask_who || r->stranger || !(c->why == CERT_OLD || c->why == CERT_UNKNOWN || c->why == CERT_OTHER_NAME || c->why == CERT_CHANGED)) return;
    r->on = (handles){ asks_who(c, r->going, r->until - nwb_now_ms()), curl_multi_init() };
    r->asking = 1;
    if (r->on.easy && r->on.multi && !curl_multi_add_handle(r->on.multi, r->on.easy)) return;
    throw_away(r->on);
    r->on = (handles){ 0 };
}

/* A peer can close immediately after receiving a change. Record the first
   outgoing HTTP bytes while the transfer is live, including bodyless writes.
   Never log or keep the contents (which can include credentials). */
static int track_write(CURL *curl, curl_infotype type, char *bytes, size_t n, void *user) {
    (void)curl, (void)bytes;
    if (n && (type == CURLINFO_HEADER_OUT || type == CURLINFO_DATA_OUT)) ((call *)user)->sent = 1;
    return 0;
}

/* Begins to send to `going`. */
static void begin_hop(request *r) {
    call *c = &r->of;
    const char *pin = r->stranger ? "" : r->pin;
    int64_t left_ms = r->until - nwb_now_ms();
    strcpy(c->where, r->at.where);
    if (left_ms < 1) { c->why = SLOW; finish(r); return; }
    /* A connection to somebody who was believed for his key is nobody else's. */
    snprintf(r->spot, sizeof r->spot, "%s %s", c->where, pin);
    r->on = take(r->spot, c->here_only);
    CURL *curl = r->on.easy;
    if (!curl) { c->why = OTHER; c->code = CURLE_OUT_OF_MEMORY; finish(r); return; }
    curl_slist_free_all(r->headers);
    r->headers = headers_for(r->lines, r->lines_len, r->stranger, r->with_body);
    c->head.len = c->body.len = 0;
    c->refused = 0;
    CURLcode rc = CURLE_OK;
#define SET(what, to_what) curl_easy_setopt(curl, what, to_what)
    SET(CURLOPT_URL, r->going);
    SET(CURLOPT_NOSIGNAL, 1L);
#if LIBCURL_VERSION_NUM >= 0x075500
    SET(CURLOPT_PROTOCOLS_STR, "https,http");
#else
    SET(CURLOPT_PROTOCOLS, (long)(CURLPROTO_HTTPS | CURLPROTO_HTTP));
#endif
    SET(CURLOPT_FOLLOWLOCATION, 0L);
#if LIBCURL_VERSION_NUM >= 0x075700
    /* A name that is still being looked up is left behind when time is up, or when arrtery stops. Without this libcurl
       waits for the lookup, which may be a minute, whatever the limits below say. */
    SET(CURLOPT_QUICK_EXIT, 1L);
#endif
    SET(CURLOPT_PROXY, ""); /* whatever the environment says: a proxy would hide who is really connected to */
    /* With a key to know it by, who vouches for the certificate and what name is in it do not matter: the key is
       compared before a byte is said, and whoever does not hold it is hung up on. */
    SET(CURLOPT_SSL_VERIFYPEER, *pin ? 0L : 1L);
    SET(CURLOPT_SSL_VERIFYHOST, *pin ? 0L : 2L);
    if (*pin) rc = curl_easy_setopt(curl, CURLOPT_PINNEDPUBLICKEY, pin);
    SET(CURLOPT_SSLVERSION, (long)CURL_SSLVERSION_TLSv1_2);
    if (*r->trust) SET(CURLOPT_CAINFO, r->trust);
    SET(CURLOPT_CONNECTTIMEOUT_MS, (long)(left_ms < CONNECT_MS ? left_ms : CONNECT_MS));
    SET(CURLOPT_TIMEOUT_MS, (long)left_ms);
    SET(CURLOPT_ACCEPT_ENCODING, "");
    SET(CURLOPT_USERAGENT, "arrtery");
    SET(CURLOPT_HTTPHEADER, r->headers);
    /* A previous socket may have been allowed a different destination.
       A caller can also require a fresh connection to avoid libcurl replaying
       a write when the previous socket closes before the answer arrives. */
    if (c->outsider || r->fresh) SET(CURLOPT_FRESH_CONNECT, 1L);
    if (r->fresh && !rc) {
        rc = SET(CURLOPT_DEBUGFUNCTION, track_write);
        if (!rc) rc = SET(CURLOPT_DEBUGDATA, c);
        if (!rc) rc = SET(CURLOPT_VERBOSE, 1L);
    }
    SET(CURLOPT_OPENSOCKETFUNCTION, nwb_on_socket);
    SET(CURLOPT_OPENSOCKETDATA, c);
    SET(CURLOPT_HEADERFUNCTION, on_head);
    SET(CURLOPT_HEADERDATA, c);
    SET(CURLOPT_WRITEFUNCTION, on_body);
    SET(CURLOPT_WRITEDATA, c);
    SET(CURLOPT_XFERINFOFUNCTION, nwb_on_progress);
    SET(CURLOPT_NOPROGRESS, 0L);
    if (r->with_body) {
        SET(CURLOPT_POSTFIELDSIZE_LARGE, (curl_off_t)r->size);
        SET(CURLOPT_POSTFIELDS, r->size ? (const char *)r->body : "");
    }
    if (!strcmp(r->method, "HEAD")) SET(CURLOPT_NOBODY, 1L);
    else SET(CURLOPT_CUSTOMREQUEST, r->method);
#undef SET
    if (!rc) { run(r); return; }
    /* A libcurl that cannot compare keys must not go on without. */
    c->why = nwb_why_not(curl, rc, c);
    c->code = rc;
    put_back(r->on, r->spot, c->here_only);
    r->on = (handles){ 0 };
    finish(r);
}

/* The hop has come to its end. Begins the next one when it leads on. */
static void end_hop(request *r, CURLcode rc) {
    call *c = &r->of;
    CURL *curl = r->on.easy;
    char *to = 0;
    if (!c->sent) curl_easy_getinfo(curl, CURLINFO_REQUEST_SIZE, &c->sent);
    c->code = rc;
    c->why = nwb_why_not(curl, rc, c);
    c->status = 0;
    if (!c->why) {
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &c->status);
        long s = c->status;
        if (r->redirects && (s == 301 || s == 302 || s == 303 || s == 307 || s == 308)) curl_easy_getinfo(curl, CURLINFO_REDIRECT_URL, &to);
        if (to) to = strdup(to);
        const char *ip = 0;
        long port = 0;
        curl_easy_getinfo(curl, CURLINFO_PRIMARY_IP, &ip);
        curl_easy_getinfo(curl, CURLINFO_PRIMARY_PORT, &port);
        c->near = !ip || (near_text(ip) && port != atomic_load(&far_port));
    }
    curl_multi_remove_handle(r->on.multi, curl);
    put_back(r->on, r->spot, c->here_only);
    r->on = (handles){ 0 };
    if (!to) { finish(r); return; }
    if (leads_off_the_web(c)) { free(to); finish(r); return; } /* whoever asked may know what to do with it */
    /* An address that the owner typed may be at home, and may send us on to another there. Nobody outside may: a GET is
       enough to restart many a router. */
    if (!r->hop && !c->near) c->outsider = 1;
    free(r->going);
    r->going = to;
    origin next;
    if (r->hop++ == HOPS) c->why = IN_CIRCLES;
    else if (!nwb_read_origin(to, &next)) c->why = BAD_ADDRESS;
    else if (r->at.https && !next.https) c->why = UNPROTECTED;
    if (c->why) { finish(r); return; }
    /* The same name moving up to https is still who we came to see. */
    if (strcmp(r->at.where, next.where)) r->stranger = 1;
    if (c->status == 303 || (c->status < 303 && !strcmp(r->method, "POST"))) {
        if (strcmp(r->method, "HEAD")) strcpy(r->method, "GET");
        r->with_body = 0;
        r->size = 0;
    }
    if (r->stranger && (r->with_body || (strcmp(r->method, "GET") && strcmp(r->method, "HEAD")))) { finish(r); return; } /* never handed on */
    r->at = next;
    begin_hop(r);
}

void nwb_free(uint64_t h) {
    request *r = R(h);
    if (r->on.easy) { /* nobody wants to know any more */
        curl_multi_remove_handle(r->on.multi, r->on.easy);
        throw_away(r->on);
    }
    curl_slist_free_all(r->headers);
    free(r->of.head.p), free(r->of.body.p), free(r->of.cert.p);
    free(r->going), free(r->lines), free(r->trust), free(r->pin), free(r->body);
    free(r);
}

/* Begins a request, to go on with until it is over, then to ask about and to free. 0 when memory ran out. */
uint64_t nwb_begin(const char *method, const char *url, const uint8_t *lines, size_t lines_len, const uint8_t *body,
                   size_t size, int64_t wait_ms, uint64_t most, int32_t here_only, const char *trust, const char *pin,
                   int32_t ask_who, int32_t redirects, int32_t fresh) {
    nwb_start_once();
    request *r = calloc(1, sizeof *r);
    if (!r) return 0;
    call *c = &r->of;
    r->redirects = redirects;
    r->fresh = fresh;
    c->here_only = here_only;
    c->head.most = HEAD_MOST;
    c->body.most = most;
    c->cert.most = 65536;
    r->until = nwb_now_ms() + wait_ms;
    r->ask_who = ask_who;
    r->with_body = size || !strcmp(method, "POST") || !strcmp(method, "PUT") || !strcmp(method, "PATCH");
    snprintf(r->method, sizeof r->method, "%s", method); /* no longer than 16: web.blood sees to that */
    r->lines_len = lines_len;
    r->size = size;
    r->going = strdup(url);
    r->trust = strdup(trust);
    r->pin = strdup(pin);
    r->lines = malloc(lines_len + 1);
    r->body = malloc(size + 1);
    if (!r->going || !r->trust || !r->pin || !r->lines || !r->body) { nwb_free((uint64_t)(uintptr_t)r); return 0; }
    if (lines_len) memcpy(r->lines, lines, lines_len);
    if (size) memcpy(r->body, body, size);
    if (nwb_read_origin(url, &r->at)) begin_hop(r);
    else c->why = BAD_ADDRESS;
    return (uint64_t)(uintptr_t)r;
}

/* Goes on as far as it goes without waiting. 0: it is over. Or NOT_YET. */
int32_t nwb_step(uint64_t h) {
    request *r = R(h);
    while (r->on.easy) {
        int running = 0, left = 0;
        CURLcode rc = CURLE_ABORTED_BY_CALLBACK;
        if (!nwb_is_stopping()) {
            rc = CURLE_OUT_OF_MEMORY;
            if (!curl_multi_perform(r->on.multi, &running)) {
                if (running) return NOT_YET;
                CURLMsg *msg = curl_multi_info_read(r->on.multi, &left);
                if (msg && msg->msg == CURLMSG_DONE) rc = msg->data.result;
            }
        }
        if (!r->asking) { end_hop(r, rc); continue; }
        if (!rc) keep_certificate(&r->of, r->on.easy);
        curl_multi_remove_handle(r->on.multi, r->on.easy);
        throw_away(r->on);
        r->on = (handles){ 0 };
    }
    return 0;
}

/* What it waits for: the number of its socket times four, and 1 to read, 2 to write or 3 for either. -1 when that is not
   one socket, as while a name is looked up or two addresses are tried at once. */
int64_t nwb_waits_for(uint64_t h) {
    fd_set in, out, odd;
    int top = -1, found = -1;
    FD_ZERO(&in);
    FD_ZERO(&out);
    FD_ZERO(&odd);
    if (!R(h)->on.multi || curl_multi_fdset(R(h)->on.multi, &in, &out, &odd, &top)) return -1;
    for (int fd = 0; fd <= top; fd++) {
        int want = (FD_ISSET(fd, &in) ? 1 : 0) | (FD_ISSET(fd, &out) ? 2 : 0);
        if (!want) continue;
        if (found >= 0) return -1;
        found = fd * 4 + want;
    }
    return found;
}
/* After how many milliseconds it wants to go on whatever happens. -1 when it does not. */
int64_t nwb_rest_ms(uint64_t h) {
    long ms = -1;
    if (R(h)->on.multi) curl_multi_timeout(R(h)->on.multi, &ms);
    return ms;
}

/* A stream can be inspected between steps. Expose only complete response
   headers and let the caller recycle the bounded body buffer after a copy. */
int32_t nwb_live_status(uint64_t h) {
    request *r = R(h);
    if (!r->on.easy) return (int32_t)r->of.status;
    pile *p = &r->of.head;
    if (p->len < 4 || memcmp(p->p + p->len - 4, "\r\n\r\n", 4)) return 0;
    long code = 0;
    curl_easy_getinfo(r->on.easy, CURLINFO_RESPONSE_CODE, &code);
    return code < 200 ? 0 : (int32_t)code;
}
void nwb_drain(uint64_t h) { A(h)->body.len = 0; }

int32_t nwb_sent(uint64_t h) { return A(h)->sent > 0; }
int32_t nwb_why(uint64_t h) { return A(h)->why; }
int32_t nwb_code(uint64_t h) { return A(h)->code; }
int32_t nwb_status(uint64_t h) { return (int32_t)A(h)->status; }
/* part: 0 the lines of the head, 1 the body, 2 host and port, 3 a certificate that was not believed. Copies what fits and answers the whole length. */
int64_t nwb_part(uint64_t h, int32_t part, uint8_t *out, size_t cap) {
    call *c = A(h);
    const void *p = part == 0 ? c->head.p : part == 1 ? c->body.p : part == 3 ? c->cert.p : (const void *)c->where;
    size_t n = part == 0 ? c->head.len : part == 1 ? c->body.len : part == 3 ? c->cert.len : strlen(c->where);
    if (n && cap) memcpy(out, p, n < cap ? n : cap);
    return (int64_t)n;
}
/* libcurl's own words for a number: fixed text, with nothing of the request in it. */
int64_t nwb_words(int32_t code, uint8_t *out, size_t cap) {
    const char *z = curl_easy_strerror((CURLcode)code);
    size_t n = strlen(z);
    if (n && cap) memcpy(out, z, n < cap ? n : cap);
    return (int64_t)n;
}

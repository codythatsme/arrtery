/* What web.c and line.c share: who may be reached, what went wrong, and when to stop. */
#ifndef ARRTERY_WEB_H
#define ARRTERY_WEB_H
#include <curl/curl.h>
#include <stddef.h>
#include <stdint.h>

/* web.blood has words for these, in the same order. */
enum {
    FINE, BAD_ADDRESS, NOT_HERE, NO_SUCH_NAME, NOBODY, SLOW, TOO_BIG, IN_CIRCLES, UNPROTECTED, CERT_OLD, CERT_UNKNOWN,
    CERT_OTHER_NAME, NO_TLS, HUNG_UP, NONSENSE, STOPPING, NO_TRUST, CERT_CHANGED, INSIDE, OTHER
};
enum { CONNECT_MS = 10000 };

typedef struct { uint8_t *p; size_t len, cap, most; } pile;

typedef struct {
    int why, code; /* from the list, and libcurl's own */
    long status;
    int sent;
    pile head, body, cert; /* cert: what was shown by a server that was not believed, as PEM */
    char where[320];
    int here_only, refused, big;
    int near, outsider; /* the first one asked is in a network of our own; or it is not, and wants to send us on */
} call;

/* Whose address something is. */
typedef struct { int https; char where[320]; } origin;

/* Before the first use of libcurl. Any number of times. */
void nwb_start_once(void);
int nwb_read_origin(const char *url, origin *o);
curl_socket_t nwb_on_socket(void *of, curlsocktype purpose, struct curl_sockaddr *a);
int nwb_on_progress(void *u, curl_off_t a, curl_off_t b, curl_off_t c, curl_off_t d);
int nwb_is_stopping(void);
int nwb_why_not(CURL *curl, CURLcode rc, call *c);
/* Shakes hands with a server that was not believed, says nothing to it, and keeps the certificate it shows. */
void nwb_who_is_it(call *c, const char *url, int64_t left_ms);
int64_t nwb_now_ms(void);
#endif

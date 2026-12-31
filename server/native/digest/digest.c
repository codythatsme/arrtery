#include <openssl/sha.h>
#include <openssl/mem.h>
#include <stdint.h>
#ifndef OPENSSL_IS_AWSLC
#error "Expected the pinned AWS-LC headers"
#endif

void arr_digest_sha256(const uint8_t *in, size_t len, uint8_t *out, size_t size) {
    if (size == SHA256_DIGEST_LENGTH) SHA256(in, len, out);
}

void arr_digest_sha1(const uint8_t *in, size_t len, uint8_t *out, size_t size) {
    if (size == SHA_DIGEST_LENGTH) SHA1(in, len, out);
}

int32_t arr_digest_equal(const uint8_t *a, size_t n, const uint8_t *b, size_t m) {
    return n == m && (!n || !CRYPTO_memcmp(a, b, n));
}

#include <openssl/aes.h>
#include <openssl/evp.h>
#include <openssl/hmac.h>
#include <openssl/md5.h>
#include <string.h>
#include "vendor/blake2.h"

// The low-level digest contexts contain no pointers and cannot fail. Copy via
// aligned locals. A final read leaves the original stream usable (RAR and PAR2).
#define STREAM(name, type, init, update, final, size, bytes)                       \
    _Static_assert(sizeof(type) <= size, "stream storage too small");             \
    void arr_digest_##name(uint8_t *buf, size_t cap, int32_t start,              \
                           const uint8_t *in, size_t n, uint8_t *out, size_t m) { \
        type ctx = {0};                                                           \
        if (cap != size) return;                                                  \
        if (start) init(&ctx); else memcpy(&ctx, buf, sizeof(ctx));               \
        if (n) update(&ctx, in, n);                                               \
        memcpy(buf, &ctx, sizeof(ctx));                                           \
        if (m == bytes) final(out, &ctx);                                         \
        OPENSSL_cleanse(&ctx, sizeof(ctx));                                       \
    }

STREAM(md5_stream, MD5_CTX, MD5_Init, MD5_Update, MD5_Final, 128, 16)
STREAM(sha1_stream, SHA_CTX, SHA1_Init, SHA1_Update, SHA1_Final, 128, 20)
STREAM(sha256_stream, SHA256_CTX, SHA256_Init, SHA256_Update, SHA256_Final, 128, 32)

static void blake_init(blake2sp_state *s) { blake2sp_init(s, 32); }
static void blake_final(uint8_t *out, blake2sp_state *s) { blake2sp_final(s, out, 32); }
STREAM(blake_stream, blake2sp_state, blake_init, blake2sp_update, blake_final, 2048, 32)

int32_t arr_digest_cbc(const uint8_t *key, size_t len, uint8_t *iv, size_t iv_len,
                       uint8_t *buf, size_t n, int32_t encrypt) {
    if ((len != 16 && len != 24 && len != 32) || iv_len != 16 || n % 16) return 0;
    AES_KEY aes;
    int rc = encrypt ? AES_set_encrypt_key(key, len * 8, &aes)
                     : AES_set_decrypt_key(key, len * 8, &aes);
    if (!rc && n) AES_cbc_encrypt(buf, buf, n, &aes, iv, encrypt ? AES_ENCRYPT : AES_DECRYPT);
    OPENSSL_cleanse(&aes, sizeof(aes));
    return rc == 0;
}

// WinZip numbers blocks from one, least significant byte first.
int32_t arr_digest_zip_xor(const uint8_t *key, size_t len, uint64_t offset,
                           uint8_t *buf, size_t n) {
    if (len != 16 && len != 24 && len != 32) return 0;
    AES_KEY aes;
    if (AES_set_encrypt_key(key, len * 8, &aes) != 0) return 0;
    uint8_t counter[16] = {0}, stream[16];
    while (n) {
        uint64_t block = offset / 16 + 1;
        for (int i = 0; i < 8; i++) counter[i] = (uint8_t)(block >> (8 * i));
        AES_encrypt(counter, stream, &aes);
        for (size_t i = offset % 16; i < 16 && n; i++, n--, offset++) *buf++ ^= stream[i];
    }
    OPENSSL_cleanse(&aes, sizeof(aes));
    OPENSSL_cleanse(stream, sizeof(stream));
    return 1;
}

int32_t arr_digest_zip_keys(const uint8_t *pass, size_t len, const uint8_t *salt,
                            size_t n, uint8_t *out, size_t size) {
    return PKCS5_PBKDF2_HMAC(len ? (const char *)pass : "", len, salt, n, 1000, EVP_sha1(), size, out);
}

// AWS-LC's stack HMAC context owns no heap storage. Its method pointers never
// leave this process. Only the private state of a live ZipMac can reach here.
int32_t arr_digest_zip_mac(uint8_t *state, size_t size, const uint8_t *key, size_t len,
                           const uint8_t *in, size_t n, uint8_t *out, size_t m) {
    _Static_assert(sizeof(HMAC_CTX) < 1536, "HMAC storage too small");
    if (size != 1536 || (m && m != SHA_DIGEST_LENGTH)) return 0;
    // A failed update wipes the context. Reject any subsequent use.
    if (!len && !state[size - 1]) return 0;
    HMAC_CTX ctx;
    HMAC_CTX_init(&ctx);
    int ok = 1;
    if (len) ok = HMAC_Init_ex(&ctx, key, len, EVP_sha1(), NULL);
    else memcpy(&ctx, state, sizeof(ctx));
    if (ok && n) ok = HMAC_Update(&ctx, in, n);
    if (ok && m) {
        unsigned written = 0;
        ok = HMAC_Final(&ctx, out, &written) && written == m;
    }
    if (ok && !m) {
        memcpy(state, &ctx, sizeof(ctx));
        state[size - 1] = 1;
    } else {
        OPENSSL_cleanse(state, size);
    }
    HMAC_CTX_cleanup(&ctx);
    return ok;
}

int32_t arr_digest_mac(const uint8_t *key, size_t len, const uint8_t *data, size_t n,
                       uint8_t *out, size_t m) {
    unsigned written = 0;
    return m == 32 && HMAC(EVP_sha256(), key, len, data, n, out, &written) && written == m;
}

// MiniZip accepts a NUL-terminated password. Feed the bytes separately so an
// embedded zero is part of the password. Keep the state aligned on the stack.
typedef uint32_t z_crc_t;
#include "vendor/crypt.h"

int32_t arr_digest_traditional_zip(uint8_t *state, size_t size, int32_t start,
                                   const uint8_t *password, size_t length,
                                   const uint32_t *crc, size_t entries,
                                   uint8_t *data, size_t n) {
    unsigned long keys[3];
    _Static_assert(sizeof(keys) == 24, "ZIP state needs 64-bit longs");
    if (size != sizeof(keys) || entries != 256) return 0;
    if (start) {
        init_keys("", keys, crc);
        for (size_t i = 0; i < length; ++i) update_keys(keys, crc, password[i]);
    } else {
        memcpy(keys, state, size);
    }
    for (size_t i = 0; i < n; ++i) zdecode(keys, crc, data[i]);
    memcpy(state, keys, size);
    OPENSSL_cleanse(keys, size);
    return 1;
}

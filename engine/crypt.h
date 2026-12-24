// What node:crypto and WebCrypto ask of the runtime's own libcrypto (aws-lc, there for TLS): crypto.js says what, with
// $.crypt(op, id, ...). A call is a `js_crypt`: its arguments (numbers, bytes, things), what is to be done, and what
// came of it. It runs at once, on the engine's own bytes, or on another thread, on copies of them.
//
// A thing (js_box) is what stays between calls: a hash or cipher halfway, a key, a certificate. The engine's collector
// lets go of those no script can reach (js/crypt.tn). What was secret is wiped when it is freed, here and by libcrypto.
#ifndef JS_CRYPT_H
#define JS_CRYPT_H
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <openssl/aes.h>
#include <openssl/bio.h>
#include <openssl/bn.h>
#include <openssl/bytestring.h>
#include <openssl/cipher.h>
#include <openssl/curve25519.h>
#include <openssl/dh.h>
#include <openssl/digest.h>
#include <openssl/ec.h>
#include <openssl/ec_key.h>
#include <openssl/ecdh.h>
#include <openssl/ecdsa.h>
#include <openssl/err.h>
#include <openssl/evp.h>
#include <openssl/hkdf.h>
#include <openssl/hmac.h>
#include <openssl/mem.h>
#include <openssl/nid.h>
#include <openssl/obj.h>
#include <openssl/pem.h>
#include <openssl/pkcs8.h>
#include <openssl/rand.h>
#include <openssl/rsa.h>
#include <openssl/sha.h>
#include <openssl/x509.h>

enum { JB_HASH = 1, JB_HMAC, JB_CIPHER, JB_SECRET, JB_KEY, JB_ECDH, JB_DH, JB_CERT };

typedef struct {
    int kind;
    int refs;                        // the engine's, and those of calls on their way
    size_t weight;                   // about how many bytes it takes
    union {
        struct { EVP_MD_CTX *ctx; int md; int64_t xof; } hash;
        struct { HMAC_CTX *ctx; EVP_MD_CTX *in, *out; } hmac;                   // (the last two for hashes HMAC_CTX has not)
        struct { EVP_CIPHER_CTX *ctx; int enc, mode, aead, taglen, tagged, bad, most; AES_KEY *wrap; uint8_t tag[16];  int sized; } cipher;
        struct { uint8_t *p; size_t n; } secret;
        struct { EVP_PKEY *k; int priv; uint8_t *pss; size_t npss; } key;      // pss: the parameters of an RSA-PSS key, which libcrypto reads but does not write
        EC_KEY *ec;
        struct { DH *dh; int check; } dh;
        X509 *cert;
    } u;
} js_box;

enum { JA_NONE, JA_NUM, JA_BYTES, JA_BOX, JA_TEXT };
typedef struct { int kind; int64_t at, n, x; const uint8_t *p; js_box *box; } js_arg;
typedef struct { int kind; int64_t n; uint8_t *p; js_box *box; } js_out;
#define JS_ARGS 14
typedef struct {
    int op, nargs, kept, nout, room;
    js_arg arg[JS_ARGS];
    js_out *out, few[4];
    char why[200];                   // empty: it went well
} js_crypt;

// ---------------------------------------------------------------- things

static void js_box_drop(int64_t at) {
    js_box *b = (js_box *)(intptr_t)at;
    if (!b || __atomic_sub_fetch(&b->refs, 1, __ATOMIC_ACQ_REL) > 0) return;
    switch (b->kind) {
        case JB_HASH: EVP_MD_CTX_free(b->u.hash.ctx); break;
        case JB_HMAC: HMAC_CTX_free(b->u.hmac.ctx); EVP_MD_CTX_free(b->u.hmac.in); EVP_MD_CTX_free(b->u.hmac.out); break;
        case JB_CIPHER: EVP_CIPHER_CTX_free(b->u.cipher.ctx); if (b->u.cipher.wrap) { OPENSSL_cleanse(b->u.cipher.wrap, sizeof(AES_KEY)); free(b->u.cipher.wrap); } break;
        case JB_SECRET: OPENSSL_cleanse(b->u.secret.p, b->u.secret.n); free(b->u.secret.p); break;
        case JB_KEY: EVP_PKEY_free(b->u.key.k); free(b->u.key.pss); break;
        case JB_ECDH: EC_KEY_free(b->u.ec); break;
        case JB_DH: DH_free(b->u.dh.dh); break;
        case JB_CERT: X509_free(b->u.cert); break;
    }
    OPENSSL_cleanse(b, sizeof *b);
    free(b);
}
static void js_uuid(uint8_t *base, int64_t to, const uint8_t *random) {
    static const char hex[] = "0123456789abcdef"; uint8_t b[16], *o = base + to; memcpy(b, random, 16); b[6] = (uint8_t)((b[6] & 15) | 64); b[8] = (uint8_t)((b[8] & 63) | 128);
    for (int i = 0; i < 16; i++) { if (i == 4 || i == 6 || i == 8 || i == 10) *o++ = '-'; *o++ = (uint8_t)hex[b[i] >> 4]; *o++ = (uint8_t)hex[b[i] & 15]; }
}
static int64_t js_same(const uint8_t *base, int64_t a, int64_t b, int64_t n) { return CRYPTO_memcmp(base + a, base + b, (size_t)n) == 0; }     // in the same time whatever they are
static int64_t js_box_weight(int64_t at) { return (int64_t)((js_box *)(intptr_t)at)->weight; }
static void *jc_new(size_t n) { void *p = calloc(1, n ? n : 1); if (!p) { fputs("out of memory\n", stderr); exit(134); } return p; }
static js_box *jc_box(int kind, size_t weight) { js_box *b = jc_new(sizeof *b); b->kind = kind; b->refs = 1; b->weight = weight; return b; }

// ---------------------------------------------------------------- a call, as crypt.tn makes it

static int64_t js_crypt_new(int64_t op) { js_crypt *j = jc_new(sizeof *j); j->op = (int)op; j->out = j->few; j->room = 4; return (int64_t)(intptr_t)j; }
static js_arg *jc_next(int64_t at) { js_crypt *j = (js_crypt *)(intptr_t)at; return &j->arg[j->nargs < JS_ARGS - 1 ? j->nargs++ : JS_ARGS - 1]; }
static void js_crypt_none(int64_t at) { jc_next(at); }
static void js_crypt_num(int64_t at, int64_t x) { js_arg *a = jc_next(at); a->kind = JA_NUM; a->x = x; }
static void js_crypt_bytes(int64_t at, int64_t off, int64_t n) { js_arg *a = jc_next(at); a->kind = JA_BYTES; a->at = off; a->n = n; }
static void js_crypt_text(int64_t at, const char *s, int64_t n) {        // text that isn't ASCII: its UTF-8, a copy
    js_arg *a = jc_next(at); uint8_t *p = jc_new((size_t)n); memcpy(p, s, (size_t)n); a->kind = JA_TEXT; a->n = n; a->p = p;
}
static void js_crypt_box(int64_t at, int64_t b) { js_arg *a = jc_next(at); a->kind = JA_BOX; a->box = (js_box *)(intptr_t)b; __atomic_add_fetch(&a->box->refs, 1, __ATOMIC_RELAXED); }
// Where the bytes are: `keep` copies them, for another thread.
static void js_crypt_base(int64_t at, const uint8_t *base, int64_t keep) {
    js_crypt *j = (js_crypt *)(intptr_t)at;
    for (int i = 0; i < j->nargs; i++) {
        js_arg *a = &j->arg[i];
        if (a->kind != JA_BYTES) continue;
        if (keep) { uint8_t *p = jc_new((size_t)a->n); memcpy(p, base + a->at, (size_t)a->n); a->p = p; a->kind = JA_TEXT; }
        else a->p = base + a->at;
    }
}
static void js_crypt_free(int64_t at) {
    js_crypt *j = (js_crypt *)(intptr_t)at;
    for (int i = 0; i < j->nargs; i++) {
        js_arg *a = &j->arg[i];
        if (a->kind == JA_TEXT) { OPENSSL_cleanse((void *)a->p, (size_t)a->n); free((void *)a->p); }
        if (a->kind == JA_BOX) js_box_drop((int64_t)(intptr_t)a->box);
    }
    for (int i = 0; i < j->nout; i++) {
        js_out *o = &j->out[i];
        if (o->p) { OPENSSL_cleanse(o->p, (size_t)o->n); free(o->p); }
        if (o->box) js_box_drop((int64_t)(intptr_t)o->box);
    }
    if (j->out != j->few) free(j->out);
    free(j);
}
static int64_t js_crypt_count(int64_t at) { js_crypt *j = (js_crypt *)(intptr_t)at; return j->why[0] ? -1 : j->nout; }
static int64_t js_crypt_kind(int64_t at, int64_t i) { return ((js_crypt *)(intptr_t)at)->out[i].kind; }
static int64_t js_crypt_size(int64_t at, int64_t i) { return ((js_crypt *)(intptr_t)at)->out[i].n; }
static void js_crypt_take(int64_t at, int64_t i, uint8_t *to, int64_t off) { js_out *o = &((js_crypt *)(intptr_t)at)->out[i]; if (o->n) memcpy(to + off, o->p, (size_t)o->n); }
static void *js_crypt_where(int64_t at, int64_t i) { return ((js_crypt *)(intptr_t)at)->out[i].p; }
static int64_t js_crypt_give(int64_t at, int64_t i) { js_out *o = &((js_crypt *)(intptr_t)at)->out[i]; js_box *b = o->box; o->box = NULL; return (int64_t)(intptr_t)b; }
static void *js_crypt_why(int64_t at) { return ((js_crypt *)(intptr_t)at)->why; }
static int64_t js_crypt_why_size(int64_t at) { return (int64_t)strlen(((js_crypt *)(intptr_t)at)->why); }

static js_out *jc_out(js_crypt *j, int kind) {
    if (j->nout == j->room) {
        js_out *o = jc_new(sizeof *o * (size_t)j->room * 4); memcpy(o, j->out, sizeof *o * (size_t)j->nout);
        if (j->out != j->few) free(j->out);
        j->out = o; j->room *= 4;
    }
    js_out *o = &j->out[j->nout++]; memset(o, 0, sizeof *o); o->kind = kind; return o;
}
static void out_none(js_crypt *j) { jc_out(j, JA_NONE); }
static void out_num(js_crypt *j, int64_t x) { jc_out(j, JA_NUM)->n = x; }
static uint8_t *out_room(js_crypt *j, size_t n) { js_out *o = jc_out(j, JA_BYTES); o->p = jc_new(n); o->n = (int64_t)n; return o->p; }     // to be filled; out_cut makes it shorter
static void out_cut(js_crypt *j, size_t n) { j->out[j->nout - 1].n = (int64_t)n; }
static void out_bytes(js_crypt *j, const void *p, size_t n) { uint8_t *to = out_room(j, n); if (n) memcpy(to, p, n); }
static void out_text(js_crypt *j, const char *s, size_t n) { out_bytes(j, s, n); j->out[j->nout - 1].kind = JA_TEXT; }
static void out_box(js_crypt *j, js_box *b) { jc_out(j, JA_BOX)->box = b; }
static void out_bn(js_crypt *j, const BIGNUM *n, size_t size) { size_t k = BN_num_bytes(n); if (size < k) size = k; BN_bn2bin_padded(out_room(j, size), size, n); }
static void out_bio(js_crypt *j, BIO *b, int text) { const uint8_t *p; size_t n; if (BIO_mem_contents(b, &p, &n)) { if (text) out_text(j, (const char *)p, n); else out_bytes(j, p, n); } else out_none(j); }

// Why it failed: a word crypto.js knows, or "number|library|reason" as OpenSSL would say it, or what libcrypto says.
static void fail(js_crypt *j, const char *why) { if (!j->why[0]) snprintf(j->why, sizeof j->why, "%s", why); }
static void fail_lib(js_crypt *j) {
    uint32_t e = ERR_peek_last_error();
    const char *r = e ? ERR_reason_error_string(e) : NULL, *l = e ? ERR_lib_error_string(e) : NULL;
    if (!j->why[0]) snprintf(j->why, sizeof j->why, "%08X|%s|%s", (unsigned)e, l ? l : "", r ? r : "operation failed");
}

#define N(i) (j->arg[i].x)
#define P(i) (j->arg[i].p)
#define L(i) ((size_t)j->arg[i].n)
#define HAS(i) (j->arg[i].kind != JA_NONE)
// The bytes of an argument that may be a secret key.
static const uint8_t *jc_bytes(js_crypt *j, int i, size_t *n) { js_arg *a = &j->arg[i]; if (a->kind == JA_BOX && a->box->kind == JB_SECRET) { *n = a->box->u.secret.n; return a->box->u.secret.p; } *n = (size_t)a->n; return a->p ? a->p : (const uint8_t *)""; }
static js_box *jc_thing(js_crypt *j, int i, int kind) { js_arg *a = &j->arg[i]; if (a->kind == JA_BOX && a->box->kind == kind) return a->box; fail(j, "state"); return NULL; }

// ---------------------------------------------------------------- hashes

typedef const EVP_MD *(*js_md_fn)(void);
static const struct { const char *name; js_md_fn md; int xof; } js_mds[] = {
    { "md5", EVP_md5, 0 }, { "sha1", EVP_sha1, 0 }, { "sha256", EVP_sha256, 0 }, { "sha512", EVP_sha512, 0 }, { "sha384", EVP_sha384, 0 }, { "sha224", EVP_sha224, 0 },
    { "sha512-256", EVP_sha512_256, 0 }, { "sha512-224", EVP_sha512_224, 0 }, { "sha3-224", EVP_sha3_224, 0 }, { "sha3-256", EVP_sha3_256, 0 }, { "sha3-384", EVP_sha3_384, 0 },
    { "sha3-512", EVP_sha3_512, 0 }, { "ripemd160", EVP_ripemd160, 0 }, { "md5-sha1", EVP_md5_sha1, 0 }, { "shake128", EVP_shake128, 16 }, { "shake256", EVP_shake256, 32 },
};
#define JS_MDS ((int64_t)(sizeof js_mds / sizeof js_mds[0]))
static const EVP_MD *jc_md(int64_t i) { return i >= 0 && i < JS_MDS ? js_mds[i].md() : NULL; }
static int jc_md_of(const EVP_MD *md) { for (int i = 0; i < JS_MDS; i++) if (md && EVP_MD_type(js_mds[i].md()) == EVP_MD_type(md)) return i; return -1; }

// libcrypto's HMAC knows only the hashes it was given a short way for; RIPEMD-160's and MD5 with SHA-1's are made here.
static int jm_plain(int64_t md) { return md == 12 || md == 13; }
static int jm_start(EVP_MD_CTX *in, EVP_MD_CTX *out, int64_t md, const uint8_t *key, size_t n) {
    uint8_t k[EVP_MAX_MD_BLOCK_SIZE] = { 0 }, p[EVP_MAX_MD_BLOCK_SIZE]; size_t size = EVP_MD_block_size(jc_md(md)); unsigned l; int ok = 1;
    if (n > size) ok = EVP_Digest(key, n, k, &l, jc_md(md), NULL); else if (n) memcpy(k, key, n);
    for (size_t i = 0; i < size; i++) p[i] = k[i] ^ 0x36;
    ok = ok && EVP_DigestInit_ex(in, jc_md(md), NULL) && EVP_DigestUpdate(in, p, size);
    for (size_t i = 0; i < size; i++) p[i] = k[i] ^ 0x5c;
    ok = ok && EVP_DigestInit_ex(out, jc_md(md), NULL) && EVP_DigestUpdate(out, p, size);
    OPENSSL_cleanse(k, sizeof k); OPENSSL_cleanse(p, sizeof p); return ok;
}
static int jm_end(EVP_MD_CTX *in, EVP_MD_CTX *out, uint8_t *to, unsigned *l) { return EVP_DigestFinal_ex(in, to, l) && EVP_DigestUpdate(out, to, *l) && EVP_DigestFinal_ex(out, to, l); }
static int jm_hmac(int64_t md, const uint8_t *key, size_t nkey, const uint8_t *p, size_t n, uint8_t *to, unsigned *l) {
    if (!jm_plain(md)) return HMAC(jc_md(md), key, nkey, p, n, to, l) != NULL;
    EVP_MD_CTX *in = EVP_MD_CTX_new(), *out = EVP_MD_CTX_new();
    int ok = jm_start(in, out, md, key, nkey) && EVP_DigestUpdate(in, p, n) && jm_end(in, out, to, l);
    EVP_MD_CTX_free(in); EVP_MD_CTX_free(out); return ok;
}

// A whole message at once, or its HMAC. How many bytes; `to` has room for 64.
static int64_t js_digest(int64_t md, const uint8_t *base, int64_t at, int64_t n, int64_t key, int64_t nkey, uint8_t *to) {
    unsigned k = 0;
    const uint8_t *p = base + at;
    if (key >= 0) return jm_hmac(md, base + key, (size_t)nkey, p, (size_t)n, to, &k) ? k : -1;
    if (md == 2) { SHA256(p, (size_t)n, to); return 32; }
    if (md == 1) { SHA1(p, (size_t)n, to); return 20; }
    return EVP_Digest(p, (size_t)n, to, &k, jc_md(md), NULL) ? k : -1;
}
static int64_t js_digest_boxed(int64_t md, const uint8_t *base, int64_t at, int64_t n, int64_t box, uint8_t *to) {
    unsigned k = 0; js_box *b = (js_box *)(intptr_t)box;
    return b->kind == JB_SECRET && jm_hmac(md, b->u.secret.p, b->u.secret.n, base + at, (size_t)n, to, &k) ? k : -1;
}

// The same, written where the engine wants it: as bytes (0), hexadecimal (1), base64 (2) or base64url (3). How long it is.
static int64_t js_digest_to(int64_t md, uint8_t *base, int64_t at, int64_t n, int64_t key, int64_t nkey, int64_t box, int64_t way, int64_t to) {
    static const char hex[] = "0123456789abcdef", b64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/-_"; uint8_t h[EVP_MAX_MD_SIZE + 2], *o = base + to;
    int64_t k = box ? js_digest_boxed(md, base, at, n, box, h) : js_digest(md, base, at, n, key, nkey, h), i;
    if (k < 0) return -1;
    if (way == 0) { memcpy(o, h, (size_t)k); return k; }
    if (way == 1) { for (i = 0; i < k; i++) { o[2 * i] = (uint8_t)hex[h[i] >> 4]; o[2 * i + 1] = (uint8_t)hex[h[i] & 15]; } return 2 * k; }
    h[k] = h[k + 1] = 0; uint8_t *q = o;
#define C64(x) (uint8_t)((x) == 62 && way == 3 ? '-' : (x) == 63 && way == 3 ? '_' : b64[x])
    for (i = 0; i < k; i += 3) { *q++ = C64(h[i] >> 2); *q++ = C64((h[i] & 3) << 4 | h[i + 1] >> 4); if (i + 1 < k) *q++ = C64((h[i + 1] & 15) << 2 | h[i + 2] >> 6); if (i + 2 < k) *q++ = C64(h[i + 2] & 63); }
    if (way == 2) while ((q - o) % 4) *q++ = '=';
    return q - o;
}

static void jc_hash_new(js_crypt *j) {            // md, output length
    js_box *b = jc_box(JB_HASH, 600);
    int64_t md = N(0), size = HAS(1) ? N(1) : js_mds[md].xof ? js_mds[md].xof : (int64_t)EVP_MD_size(jc_md(md));
    out_box(j, b);
    b->u.hash.ctx = EVP_MD_CTX_new(); b->u.hash.md = (int)md; b->u.hash.xof = size;
    if (!js_mds[md].xof && size != (int64_t)EVP_MD_size(jc_md(md))) { fail(j, "030000B2|digital envelope routines|not XOF or invalid length"); return; }
    if (!EVP_DigestInit_ex(b->u.hash.ctx, jc_md(md), NULL)) fail_lib(j);
}
static void jc_hash_add(js_crypt *j) {            // thing, bytes
    js_arg *a = &j->arg[0];
    if (a->kind != JA_BOX) { fail(j, "state"); return; }
    if (a->box->kind == JB_HASH ? !EVP_DigestUpdate(a->box->u.hash.ctx, P(1), L(1)) : a->box->kind != JB_HMAC || !(a->box->u.hmac.in ? EVP_DigestUpdate(a->box->u.hmac.in, P(1), L(1)) : HMAC_Update(a->box->u.hmac.ctx, P(1), L(1)))) fail_lib(j);
    else out_none(j);
}
static void jc_hash_end(js_crypt *j) {
    js_arg *a = &j->arg[0]; unsigned k = 0;
    if (a->kind != JA_BOX) { fail(j, "state"); return; }
    if (a->box->kind == JB_HMAC) { uint8_t *to = out_room(j, EVP_MAX_MD_SIZE); if (!(a->box->u.hmac.in ? jm_end(a->box->u.hmac.in, a->box->u.hmac.out, to, &k) : HMAC_Final(a->box->u.hmac.ctx, to, &k))) fail_lib(j); out_cut(j, k); return; }
    if (a->box->kind != JB_HASH) { fail(j, "state"); return; }
    int64_t size = a->box->u.hash.xof;
    if (js_mds[a->box->u.hash.md].xof) { uint8_t *to = out_room(j, (size_t)size); if (size && !EVP_DigestFinalXOF(a->box->u.hash.ctx, to, (size_t)size)) fail_lib(j); return; }
    uint8_t *to = out_room(j, EVP_MAX_MD_SIZE);
    if (!EVP_DigestFinal_ex(a->box->u.hash.ctx, to, &k)) fail_lib(j);
    out_cut(j, k);
}
static void jc_hash_copy(js_crypt *j) {           // thing, output length
    js_box *a = jc_thing(j, 0, JB_HASH); if (!a) return;
    j->arg[0].x = a->u.hash.md;
    js_arg kept = j->arg[0]; j->arg[0].kind = JA_NUM; jc_hash_new(j); j->arg[0] = kept;
    if (!j->why[0] && !EVP_MD_CTX_copy_ex(j->out[0].box->u.hash.ctx, a->u.hash.ctx)) fail_lib(j);
}
static void jc_hmac_new(js_crypt *j) {            // md, key
    size_t n; const uint8_t *k = jc_bytes(j, 1, &n);
    js_box *b = jc_box(JB_HMAC, 1200); out_box(j, b);
    if (jm_plain(N(0))) { b->u.hmac.in = EVP_MD_CTX_new(); b->u.hmac.out = EVP_MD_CTX_new(); if (!jm_start(b->u.hmac.in, b->u.hmac.out, N(0), k, n)) fail_lib(j); return; }
    b->u.hmac.ctx = HMAC_CTX_new();
    if (!HMAC_Init_ex(b->u.hmac.ctx, k, n, jc_md(N(0)), NULL)) fail_lib(j);
}
static void jc_xof(js_crypt *j) {                 // md, bytes, output length: all at once
    js_arg data = j->arg[1]; j->arg[1] = j->arg[2];
    jc_hash_new(j); j->arg[1] = data; if (j->why[0]) return;
    js_box *b = j->out[0].box; EVP_DigestUpdate(b->u.hash.ctx, P(1), L(1));
    j->arg[3].kind = JA_BOX; j->arg[3].box = b; j->nout = 0;
    js_arg first = j->arg[0]; j->arg[0] = j->arg[3]; jc_hash_end(j); j->arg[0] = first; j->arg[3].kind = JA_NONE;
    js_box_drop((int64_t)(intptr_t)b);
}

// ---------------------------------------------------------------- keys from passwords and from other keys

static void jc_pbkdf2(js_crypt *j) {              // md, password, salt, rounds, length
    if (!N(4)) { fail(j, "no bits"); return; }
    size_t n; const uint8_t *k = jc_bytes(j, 1, &n);
    uint8_t *to = out_room(j, (size_t)N(4));
    if (jm_plain(N(0))) {
        EVP_MD_CTX *in = EVP_MD_CTX_new(), *out = EVP_MD_CTX_new(), *a = EVP_MD_CTX_new(), *b = EVP_MD_CTX_new(); uint8_t u[EVP_MAX_MD_SIZE], t[EVP_MAX_MD_SIZE]; unsigned l = 0;
        int ok = jm_start(in, out, N(0), k, n);
        for (size_t at = 0, i = 1; ok && at < (size_t)N(4); at += l, i++) {
            uint8_t c[4] = { (uint8_t)(i >> 24), (uint8_t)(i >> 16), (uint8_t)(i >> 8), (uint8_t)i };
            ok = EVP_MD_CTX_copy_ex(a, in) && EVP_MD_CTX_copy_ex(b, out) && EVP_DigestUpdate(a, P(2), L(2)) && EVP_DigestUpdate(a, c, 4) && jm_end(a, b, u, &l); memcpy(t, u, l);
            for (int64_t r = 1; ok && r < N(3); r++) { ok = EVP_MD_CTX_copy_ex(a, in) && EVP_MD_CTX_copy_ex(b, out) && EVP_DigestUpdate(a, u, l) && jm_end(a, b, u, &l); for (unsigned x = 0; x < l; x++) t[x] ^= u[x]; }
            memcpy(to + at, t, (size_t)N(4) - at < l ? (size_t)N(4) - at : l);
        }
        OPENSSL_cleanse(t, sizeof t); OPENSSL_cleanse(u, sizeof u); EVP_MD_CTX_free(in); EVP_MD_CTX_free(out); EVP_MD_CTX_free(a); EVP_MD_CTX_free(b);
        if (!ok) fail_lib(j);
        return;
    }
    if (N(4) && !PKCS5_PBKDF2_HMAC((const char *)k, n, P(2), L(2), (unsigned)N(3), jc_md(N(0)), (size_t)N(4), to)) fail_lib(j);
}
static void jc_scrypt(js_crypt *j) {              // password, salt, N, r, p, most memory, length
    uint64_t n = (uint64_t)N(2), r = (uint64_t)N(3), p = (uint64_t)N(4), most = (uint64_t)N(5);
    size_t np; const uint8_t *pass = jc_bytes(j, 0, &np);
    // What OpenSSL refuses, and in its order. (libcrypto counts the memory a little otherwise: it gets what is always enough.)
    if (n < 2 || (n & (n - 1)) || r == 0 || p == 0 || p > ((1u << 30) - 1) / r || (16 * r <= 62 && n >= (uint64_t)1 << (16 * r))) { fail(j, "scrypt"); return; }
    uint64_t b = p * 128 * r, v = 32 * r * (n + 2) * 4;
    if (n > (UINT64_MAX >> 8) / r || b + v > most) { fail(j, "scrypt memory"); return; }
    if (N(6) && !EVP_PBE_scrypt((const char *)pass, np, P(1), L(1), n, r, p, (size_t)(b + v) + ((size_t)256 << 10), out_room(j, (size_t)N(6)), (size_t)N(6))) fail_lib(j);
    if (!N(6)) out_bytes(j, "", 0);
}
static void jc_hkdf(js_crypt *j) {                // md, key, salt, info, length
    if (!N(4)) { fail(j, "no bits"); return; }
    size_t n; const uint8_t *k = jc_bytes(j, 1, &n);
    uint8_t *to = out_room(j, (size_t)N(4));
    if (jm_plain(N(0))) {
        uint8_t prk[EVP_MAX_MD_SIZE], t[EVP_MAX_MD_SIZE], zero[EVP_MAX_MD_SIZE] = { 0 }; unsigned l = 0, m = 0; EVP_MD_CTX *in = EVP_MD_CTX_new(), *out = EVP_MD_CTX_new();
        int ok = jm_hmac(N(0), L(2) ? P(2) : zero, L(2) ? L(2) : EVP_MD_size(jc_md(N(0))), k, n, prk, &l);
        for (size_t at = 0, i = 1; ok && at < (size_t)N(4); at += m, i++) {
            uint8_t c = (uint8_t)i; ok = jm_start(in, out, N(0), prk, l) && EVP_DigestUpdate(in, t, m) && EVP_DigestUpdate(in, P(3), L(3)) && EVP_DigestUpdate(in, &c, 1) && jm_end(in, out, t, &m);
            memcpy(to + at, t, (size_t)N(4) - at < m ? (size_t)N(4) - at : m);
        }
        OPENSSL_cleanse(prk, sizeof prk); OPENSSL_cleanse(t, sizeof t); EVP_MD_CTX_free(in); EVP_MD_CTX_free(out);
        if (!ok) fail_lib(j);
        return;
    }
    if (N(4) && !HKDF(to, (size_t)N(4), jc_md(N(0)), k, n, P(2), L(2), P(3), L(3))) fail_lib(j);
}

// ---------------------------------------------------------------- ciphers

enum { M_ECB = 1, M_CBC, M_CFB, M_OFB, M_CTR, M_GCM, M_CCM, M_CHACHA, M_WRAP };
typedef const EVP_CIPHER *(*js_cipher_fn)(void);
static const struct { const char *name; js_cipher_fn fn; int mode; int nid; } js_ciphers[] = {
    { "aes128-wrap", EVP_aes_128_ecb, M_WRAP, 788 }, { "aes192-wrap", EVP_aes_192_ecb, M_WRAP, 789 }, { "aes256-wrap", EVP_aes_256_ecb, M_WRAP, 790 },           // (AES-KW: see js_cipher_add)
    { "aes-128-ecb", EVP_aes_128_ecb, M_ECB, 418 }, { "aes-192-ecb", EVP_aes_192_ecb, M_ECB, 422 }, { "aes-256-ecb", EVP_aes_256_ecb, M_ECB, 426 },
    { "aes-128-cbc", EVP_aes_128_cbc, M_CBC, 419 }, { "aes-192-cbc", EVP_aes_192_cbc, M_CBC, 423 }, { "aes-256-cbc", EVP_aes_256_cbc, M_CBC, 427 },
    { "aes-128-ctr", EVP_aes_128_ctr, M_CTR, 904 }, { "aes-192-ctr", EVP_aes_192_ctr, M_CTR, 905 }, { "aes-256-ctr", EVP_aes_256_ctr, M_CTR, 906 },
    { "aes-128-gcm", EVP_aes_128_gcm, M_GCM, 895 }, { "aes-192-gcm", EVP_aes_192_gcm, M_GCM, 898 }, { "aes-256-gcm", EVP_aes_256_gcm, M_GCM, 901 },
    { "aes-128-ccm", EVP_aes_128_ccm, M_CCM, 896 }, { "aes-192-ccm", EVP_aes_192_ccm, M_CCM, 899 }, { "aes-256-ccm", EVP_aes_256_ccm, M_CCM, 902 },
    { "aes-128-cfb", EVP_aes_128_cfb128, M_CFB, 421 }, { "aes-192-cfb", EVP_aes_192_cfb128, M_CFB, 425 }, { "aes-256-cfb", EVP_aes_256_cfb128, M_CFB, 429 },
    { "aes-128-cfb8", EVP_aes_128_cfb8, M_CFB, 653 }, { "aes-192-cfb8", EVP_aes_192_cfb8, M_CFB, 654 }, { "aes-256-cfb8", EVP_aes_256_cfb8, M_CFB, 655 },
    { "aes-128-ofb", EVP_aes_128_ofb, M_OFB, 420 }, { "aes-192-ofb", EVP_aes_192_ofb, M_OFB, 424 }, { "aes-256-ofb", EVP_aes_256_ofb, M_OFB, 428 },
    { "chacha20-poly1305", EVP_chacha20_poly1305, M_CHACHA, 1018 }, { "des-ede3-cbc", EVP_des_ede3_cbc, M_CBC, 44 },
};
#define JS_CIPHERS ((int64_t)(sizeof js_ciphers / sizeof js_ciphers[0]))

static void jc_names(js_crypt *j) {               // what there is: 0 hashes, 1 ciphers; four or six for each
    if (N(0) == 0) for (int i = 0; i < JS_MDS; i++) { const EVP_MD *m = js_mds[i].md(); out_text(j, js_mds[i].name, strlen(js_mds[i].name)); out_num(j, (int64_t)EVP_MD_size(m)); out_num(j, (int64_t)EVP_MD_block_size(m)); out_num(j, js_mds[i].xof); }
    else for (int i = 0; i < JS_CIPHERS; i++) {
        const EVP_CIPHER *c = js_ciphers[i].fn(); int mode = js_ciphers[i].mode;
        out_text(j, js_ciphers[i].name, strlen(js_ciphers[i].name)); out_num(j, mode); out_num(j, js_ciphers[i].nid); out_num(j, EVP_CIPHER_key_length(c));
        out_num(j, mode == M_ECB ? 0 : mode == M_WRAP ? 8 : mode == M_CHACHA || mode == M_CCM ? 12 : EVP_CIPHER_iv_length(c)); out_num(j, mode == M_WRAP ? 8 : mode == M_ECB || mode == M_CBC ? EVP_CIPHER_block_size(c) : 1);
    }
}
static int jc_gcm_tag(int64_t n) { return n == 4 || n == 8 || (n >= 12 && n <= 16); }
static void jc_cipher_new(js_crypt *j) {          // cipher, encrypt?, key, iv, tag's length or -1
    int mode = js_ciphers[N(0)].mode, tag = (int)N(4);
    const EVP_CIPHER *c = js_ciphers[N(0)].fn();
    size_t nk; const uint8_t *k = jc_bytes(j, 2, &nk);
    js_box *b = jc_box(JB_CIPHER, 900); out_box(j, b);
    EVP_CIPHER_CTX *x = b->u.cipher.ctx = EVP_CIPHER_CTX_new();
    b->u.cipher.enc = (int)N(1); b->u.cipher.mode = mode; b->u.cipher.aead = mode == M_GCM || mode == M_CCM || mode == M_CHACHA; b->u.cipher.most = INT_MAX;
    int want = mode == M_ECB ? 0 : mode == M_WRAP ? 8 : (int)EVP_CIPHER_iv_length(c);
    if (nk != EVP_CIPHER_key_length(c)) { fail(j, "keylen"); return; }
    if (!HAS(3) ? want != 0 : b->u.cipher.aead ? L(3) == 0 || (mode == M_GCM && L(3) > 128) || (mode == M_CHACHA && L(3) > 12) || (mode == M_CCM && (L(3) < 7 || L(3) > 13)) : (int)L(3) != want) { fail(j, "iv"); return; }
    if (mode == M_GCM && tag != -1 && !jc_gcm_tag(tag)) { snprintf(j->why, sizeof j->why, "tag %d", tag); return; }
    if (mode == M_CHACHA) { if (tag == -1) tag = 16; if (tag < 1 || tag > 16) { snprintf(j->why, sizeof j->why, "tag %d", tag); return; } }
    if (mode == M_CCM) { if (tag == -1) { fail(j, "tag needed"); return; } if (tag < 4 || tag > 16 || tag % 2) { snprintf(j->why, sizeof j->why, "tag %d", tag); return; } if (L(3) > 12) b->u.cipher.most = 65535; else if (L(3) == 12) b->u.cipher.most = 16777215; }
    b->u.cipher.taglen = tag;
    if (mode == M_WRAP) { AES_KEY *w = b->u.cipher.wrap = calloc(1, sizeof *w); memcpy(b->u.cipher.tag, P(3), 8); if (N(1)) AES_set_encrypt_key(k, (unsigned)nk * 8, w); else AES_set_decrypt_key(k, (unsigned)nk * 8, w); return; }
    if (!EVP_CipherInit_ex(x, c, NULL, NULL, NULL, b->u.cipher.enc)) { fail_lib(j); return; }
    if (b->u.cipher.aead && !EVP_CIPHER_CTX_ctrl(x, EVP_CTRL_AEAD_SET_IVLEN, (int)L(3), NULL)) { fail_lib(j); return; }
    if (mode == M_CCM && !EVP_CIPHER_CTX_ctrl(x, EVP_CTRL_AEAD_SET_TAG, tag, NULL)) { fail_lib(j); return; }
    if (!EVP_CipherInit_ex(x, NULL, NULL, k, HAS(3) ? P(3) : NULL, b->u.cipher.enc)) fail_lib(j);
}
static int jc_pass_tag(js_box *b) {
    if (b->u.cipher.enc || b->u.cipher.tagged != 1) return 1;
    b->u.cipher.tagged = 2;
    return EVP_CIPHER_CTX_ctrl(b->u.cipher.ctx, EVP_CTRL_AEAD_SET_TAG, b->u.cipher.taglen, b->u.cipher.tag);
}
// thing, bytes. Straight to where it is to go: at `to`, which has room for a block more. How many; or minus why.
static int64_t js_cipher_add(int64_t at, uint8_t *base, int64_t from, int64_t n, int64_t to) {
    js_box *b = (js_box *)(intptr_t)at; int k = 0;
    if (b->kind != JB_CIPHER || !b->u.cipher.ctx || n > INT_MAX - 32) return -1;
    ERR_clear_error();
    if (b->u.cipher.wrap) {                       // each piece is a key of its own
        if (n == 0) return 0;
        if (n % 8 || n < (b->u.cipher.enc ? 16 : 24)) return -1;
        return b->u.cipher.enc ? AES_wrap_key(b->u.cipher.wrap, b->u.cipher.tag, base + to, base + from, (size_t)n) : AES_unwrap_key(b->u.cipher.wrap, b->u.cipher.tag, base + to, base + from, (size_t)n);
    }
    if (b->u.cipher.mode == M_CCM && n > b->u.cipher.most) return -2;
    if (b->u.cipher.aead && !jc_pass_tag(b)) return -1;
    if (b->u.cipher.mode == M_CCM) { if (b->u.cipher.sized == 2) return -1; if (b->u.cipher.sized == 0 && !EVP_CipherUpdate(b->u.cipher.ctx, NULL, &k, NULL, (int)n)) return -1; b->u.cipher.sized = 2; k = 0; }      // (all of it at once, as its length comes first)
    if (EVP_CipherUpdate(b->u.cipher.ctx, base + to, &k, base + from, (int)n)) return k;
    if (b->u.cipher.mode == M_CCM && !b->u.cipher.enc) { b->u.cipher.bad = 1; return 0; }      // (said by final())
    return -1;
}
static void jc_cipher_end(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_CIPHER); if (!b) return;
    EVP_CIPHER_CTX *x = b->u.cipher.ctx; int k = 0, ok;
    if (!x) { fail(j, "ended"); return; }
    uint8_t *to = out_room(j, EVP_MAX_BLOCK_LENGTH);
    if (b->u.cipher.aead && !b->u.cipher.enc && b->u.cipher.tagged == 0) ok = 0;
    else if (b->u.cipher.wrap) ok = 1;
    else if (b->u.cipher.mode == M_CCM) ok = b->u.cipher.enc || !b->u.cipher.bad;
    else ok = (!b->u.cipher.aead || jc_pass_tag(b)) && EVP_CipherFinal_ex(x, to, &k);
    if (ok && b->u.cipher.enc && b->u.cipher.aead) { if (b->u.cipher.taglen == -1) b->u.cipher.taglen = 16; ok = EVP_CIPHER_CTX_ctrl(x, EVP_CTRL_AEAD_GET_TAG, b->u.cipher.taglen, b->u.cipher.tag); b->u.cipher.tagged = ok ? 3 : 0; }
    out_cut(j, (size_t)k);
    if (!ok) {
        uint32_t e = ERR_peek_last_error(); int r = ERR_GET_LIB(e) == ERR_LIB_CIPHER ? ERR_GET_REASON(e) : 0;
        fail(j, b->u.cipher.aead ? "unauthentic" : r == CIPHER_R_BAD_DECRYPT ? "1C800064|Provider routines|bad decrypt" : r == CIPHER_R_WRONG_FINAL_BLOCK_LENGTH || r == CIPHER_R_DATA_NOT_MULTIPLE_OF_BLOCK_LENGTH ? "1C80006B|Provider routines|wrong final block length" : "ended");
    }
    EVP_CIPHER_CTX_free(x); b->u.cipher.ctx = NULL;
}
static void jc_cipher_set(js_crypt *j) {          // thing, 0 padding, on? / 1 more data, message's length / 2 the tag / 3: what is the tag? ; whether it could be done
    js_box *b = jc_thing(j, 0, JB_CIPHER); if (!b) return;
    EVP_CIPHER_CTX *x = b->u.cipher.ctx; int k;
    if (N(1) == 3) { if (!x && b->u.cipher.enc && b->u.cipher.tagged == 3) out_bytes(j, b->u.cipher.tag, (size_t)b->u.cipher.taglen); else out_none(j); return; }
    if (!x || (N(1) != 0 && !b->u.cipher.aead)) { out_num(j, 0); return; }
    if (N(1) == 0) { EVP_CIPHER_CTX_set_padding(x, (int)N(2)); out_num(j, 1); return; }
    if (N(1) == 1) {
        if (b->u.cipher.mode == M_CCM) {
            if (N(3) < 0) { fail(j, "plaintext length"); return; }
            if (N(3) > b->u.cipher.most) { fail(j, "message length"); return; }
            if (!b->u.cipher.enc && b->u.cipher.tagged == 0) { out_num(j, 0); return; }
            if (!jc_pass_tag(b) || !EVP_CipherUpdate(x, NULL, &k, NULL, (int)N(3))) { out_num(j, 0); return; }
            b->u.cipher.sized = 1;
        } else if (!jc_pass_tag(b)) { out_num(j, 0); return; }
        out_num(j, L(2) == 0 || EVP_CipherUpdate(x, NULL, &k, P(2), (int)L(2))); return;
    }
    if (b->u.cipher.enc || b->u.cipher.tagged) { out_num(j, 0); return; }
    if (b->u.cipher.mode == M_GCM ? !(b->u.cipher.taglen == -1 || b->u.cipher.taglen == (int)L(2)) || !jc_gcm_tag((int64_t)L(2)) : (int)L(2) != b->u.cipher.taglen) { snprintf(j->why, sizeof j->why, "tag %d", (int)L(2)); return; }
    int unsaid = b->u.cipher.mode == M_GCM && b->u.cipher.taglen == -1 && L(2) != 16;
    b->u.cipher.taglen = (int)L(2); memcpy(b->u.cipher.tag, P(2), L(2)); b->u.cipher.tagged = 1;
    out_num(j, unsaid ? 2 : 1);                   // (2: a short one nobody announced, which Node warns of)
}
// A whole message, for WebCrypto. cipher, encrypt?, key, iv, more data, tag's length (it is at the end), bytes, bits of a CTR counter
static void jc_whole(js_crypt *j) {
    int mode = js_ciphers[N(0)].mode, enc = (int)N(1), k = 0, z = 0; size_t nk, n = L(6), tag = mode == M_GCM || mode == M_CHACHA ? (size_t)N(5) : 0;
    const uint8_t *key = jc_bytes(j, 2, &nk), *in = P(6);
    const EVP_CIPHER *c = js_ciphers[N(0)].fn();
    if (nk != EVP_CIPHER_key_length(c)) { fail(j, "keylen"); return; }
    if (mode == M_GCM && (L(3) == 0 || L(3) > 128)) { fail(j, "iv"); return; }
    if (n > INT_MAX - 64) { fail(j, "too long"); return; }
    if (!enc && n < tag) { fail(j, "short"); return; }
    if (!enc) n -= tag;
    uint8_t *to = out_room(j, n + 32);
    if (mode == M_CTR) {                          // (its counter may be shorter than the block, and then goes round by itself)
        AES_KEY s; uint8_t iv[16], pad[16] = { 0 }; unsigned num = 0; int bits = (int)N(7);
        memcpy(iv, P(3), 16);
        BIGNUM *left = BN_bin2bn(iv, 16, NULL), *most = BN_new(); BN_one(most); BN_lshift(most, most, bits);
        BN_mask_bits(left, bits); BN_sub(left, most, left);                                  // blocks until it does
        size_t blocks = (n + 15) / 16, first = blocks;
        BIGNUM *all = BN_new(); BN_set_word(all, blocks);
        if (BN_cmp(all, most) > 0) fail(j, "round");
        else if (BN_cmp(all, left) > 0) first = (size_t)BN_get_word(left);
        BN_free(left); BN_free(most); BN_free(all);
        if (j->why[0]) return;
        size_t a = first * 16 < n ? first * 16 : n;
        AES_set_encrypt_key(key, (unsigned)nk * 8, &s);
        AES_ctr128_encrypt(in, to, a, &s, iv, pad, &num);
        if (a < n) {
            memcpy(iv, P(3), 16); num = 0; memset(pad, 0, 16);
            for (int i = 0; i < bits; i++) iv[15 - i / 8] &= (uint8_t)~(1 << (i % 8));
            AES_ctr128_encrypt(in + a, to + a, n - a, &s, iv, pad, &num);
        }
        OPENSSL_cleanse(&s, sizeof s); OPENSSL_cleanse(pad, 16); out_cut(j, n); return;
    }
    EVP_CIPHER_CTX *x = EVP_CIPHER_CTX_new();
    int ok = EVP_CipherInit_ex(x, c, NULL, NULL, NULL, enc) && (!tag || EVP_CIPHER_CTX_ctrl(x, EVP_CTRL_AEAD_SET_IVLEN, (int)L(3), NULL)) && EVP_CipherInit_ex(x, NULL, NULL, key, P(3), enc)
        && (!L(4) || EVP_CipherUpdate(x, NULL, &k, P(4), (int)L(4))) && (enc || !tag || EVP_CIPHER_CTX_ctrl(x, EVP_CTRL_AEAD_SET_TAG, (int)tag, (void *)(in + n)));
    k = 0;
    ok = ok && (n == 0 || EVP_CipherUpdate(x, to, &k, in, (int)n)) && EVP_CipherFinal_ex(x, to + k, &z) && (!enc || !tag || EVP_CIPHER_CTX_ctrl(x, EVP_CTRL_AEAD_GET_TAG, (int)tag, to + k + z));
    EVP_CIPHER_CTX_free(x);
    if (!ok) fail(j, "cipher job"); else out_cut(j, (size_t)(k + z) + (enc ? tag : 0));
}
static void jc_wrap(js_crypt *j) {                // wrap?, key, bytes: AES-KW
    size_t nk; const uint8_t *k = jc_bytes(j, 1, &nk); AES_KEY s; int r;
    if (L(2) % 8 || L(2) < (N(0) ? 16 : 24) || L(2) > INT_MAX - 8) { fail(j, "cipher job"); return; }
    uint8_t *to = out_room(j, L(2) + 8);
    if (N(0)) { AES_set_encrypt_key(k, (unsigned)nk * 8, &s); r = AES_wrap_key(&s, NULL, to, P(2), L(2)); } else { AES_set_decrypt_key(k, (unsigned)nk * 8, &s); r = AES_unwrap_key(&s, NULL, to, P(2), L(2)); }
    OPENSSL_cleanse(&s, sizeof s);
    if (r < 0) fail(j, "cipher job"); else out_cut(j, (size_t)r);
}

// ---------------------------------------------------------------- keys

enum { K_NONE = -1, K_PKCS1, K_PKCS8, K_SPKI, K_SEC1 };
static const uint8_t JS_OID_PSS[] = { 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0a };
static js_box *jc_key(js_crypt *j, EVP_PKEY *k, int priv) { js_box *b = jc_box(JB_KEY, EVP_PKEY_id(k) == EVP_PKEY_RSA || EVP_PKEY_id(k) == EVP_PKEY_RSA_PSS ? 6000 : 1000); b->u.key.k = k; b->u.key.priv = priv; out_box(j, b); return b; }
static RSA *jc_rsa(EVP_PKEY *k) { return EVP_PKEY_id(k) == EVP_PKEY_RSA || EVP_PKEY_id(k) == EVP_PKEY_RSA_PSS ? EVP_PKEY_get0_RSA(k) : NULL; }

static void jc_secret(js_crypt *j) { js_box *b = jc_box(JB_SECRET, L(0)); b->u.secret.p = jc_new(L(0)); b->u.secret.n = L(0); if (L(0)) memcpy(b->u.secret.p, P(0), L(0)); out_box(j, b); }
static void jc_secret_get(js_crypt *j) { js_box *b = jc_thing(j, 0, JB_SECRET); if (b) out_bytes(j, b->u.secret.p, b->u.secret.n); }

// A key's DER, either kind; the parameters of RSA-PSS are taken from (and kept with) it.
static EVP_PKEY *jc_der(js_crypt *j, const uint8_t *p, size_t n, int priv, uint8_t **pss, size_t *npss) {
    CBS all, in, algo, oid; uint64_t version;
    CBS_init(&all, p, n);
    EVP_PKEY *k = priv ? EVP_parse_private_key(&all) : EVP_parse_public_key(&all);
    if (!k || EVP_PKEY_id(k) != EVP_PKEY_RSA_PSS) return k;
    CBS_init(&all, p, n);
    if (CBS_get_asn1(&all, &in, CBS_ASN1_SEQUENCE) && (!priv || CBS_get_asn1_uint64(&in, &version)) && CBS_get_asn1(&in, &algo, CBS_ASN1_SEQUENCE) && CBS_get_asn1(&algo, &oid, CBS_ASN1_OBJECT) && CBS_len(&algo)) {
        *npss = CBS_len(&algo); *pss = jc_new(*npss); memcpy(*pss, CBS_data(&algo), *npss);
    }
    return k;
}
static int jc_marshal(CBB *to, const js_box *b, int priv) {      // PKCS #8 or SubjectPublicKeyInfo
    EVP_PKEY *k = b->u.key.k; CBB all, algo, oid, bits;
    if (EVP_PKEY_id(k) != EVP_PKEY_RSA_PSS) return priv ? EVP_marshal_private_key(to, k) : EVP_marshal_public_key(to, k);
    return CBB_add_asn1(to, &all, CBS_ASN1_SEQUENCE) && (!priv || CBB_add_asn1_uint64(&all, 0)) && CBB_add_asn1(&all, &algo, CBS_ASN1_SEQUENCE) && CBB_add_asn1(&algo, &oid, CBS_ASN1_OBJECT)
        && CBB_add_bytes(&oid, JS_OID_PSS, sizeof JS_OID_PSS) && (!b->u.key.npss || CBB_add_bytes(&algo, b->u.key.pss, b->u.key.npss)) && CBB_add_asn1(&all, &bits, priv ? CBS_ASN1_OCTETSTRING : CBS_ASN1_BITSTRING)
        && (priv ? RSA_marshal_private_key(&bits, EVP_PKEY_get0_RSA(k)) : CBB_add_u8(&bits, 0) && RSA_marshal_public_key(&bits, EVP_PKEY_get0_RSA(k))) && CBB_flush(to);
}
static void jc_public_of(js_crypt *j, const js_box *b) {         // only the public half, as a thing of its own
    CBB c; uint8_t *d = NULL, *pss = NULL; size_t n = 0, npss = 0; EVP_PKEY *k = NULL;
    if (CBB_init(&c, 512) && jc_marshal(&c, b, 0) && CBB_finish(&c, &d, &n)) k = jc_der(j, d, n, 0, &pss, &npss); else CBB_cleanup(&c);
    OPENSSL_free(d);
    if (!k) { fail_lib(j); return; }
    js_box *x = jc_key(j, k, 0); x->u.key.pss = pss; x->u.key.npss = npss;
}

typedef struct { const uint8_t *p; size_t n; int has, asked; } js_pass;
static int jc_password(char *to, int size, int w, void *u) { (void)w; js_pass *p = u; p->asked = 1; if (!p->has || p->n > (size_t)size) return -1; memcpy(to, p->p, p->n); return (int)p->n; }
static int jc_blob(const char *name, const char *want) { return strcmp(name, want) == 0; }
// One of a PEM file's parts, decrypted if need be. 0: there is none.
static int jc_pem(BIO *in, char **name, uint8_t **d, long *n, js_pass *pass) {
    char *head = NULL; EVP_CIPHER_INFO info;
    ERR_clear_error();
    if (!PEM_read_bio(in, name, &head, d, n)) return 0;
    int ok = 1;
    if (strstr(head, "ENCRYPTED")) ok = PEM_get_EVP_CIPHER_INFO(head, &info) && PEM_do_header(&info, *d, n, jc_password, pass) ? 1 : -1;
    OPENSSL_free(head);
    if (ok < 0) { OPENSSL_cleanse(*d, (size_t)*n); OPENSSL_free(*d); OPENSSL_free(*name); }
    return ok;
}
static EVP_PKEY *jc_rsa_key(RSA *r) { EVP_PKEY *k = r ? EVP_PKEY_new() : NULL; if (k) EVP_PKEY_assign_RSA(k, r); return k; }
static EVP_PKEY *jc_ec_key(EC_KEY *e) { EVP_PKEY *k = e ? EVP_PKEY_new() : NULL; if (k) EVP_PKEY_assign_EC_KEY(k, e); return k; }
static EVP_PKEY *jc_decrypted(js_crypt *j, const uint8_t *p, size_t n, js_pass *pass, uint8_t **pss, size_t *npss) {
    CBS in; CBS_init(&in, p, n); (void)j;
    pass->asked = 1;
    if (!pass->has) return NULL;
    EVP_PKEY *k = PKCS8_parse_encrypted_private_key(&in, (const char *)pass->p, pass->n);
    (void)pss; (void)npss;
    if (!k) pass->asked = 2;
    return k;
}
static int jc_is_encrypted(const uint8_t *p, size_t n) {         // SEQUENCE { SEQUENCE ... : EncryptedPrivateKeyInfo (the others begin with a version)
    CBS in, all; CBS_init(&in, p, n); return CBS_get_asn1(&in, &all, CBS_ASN1_SEQUENCE) && CBS_peek_asn1_tag(&all, CBS_ASN1_SEQUENCE);
}
static EVP_PKEY *jc_private(js_crypt *j, const uint8_t *p, size_t n, int type, js_pass *pass, uint8_t **pss, size_t *npss) {
    CBS in; CBS_init(&in, p, n);
    if (type == K_PKCS1) return jc_rsa_key(RSA_parse_private_key(&in));
    if (type == K_SEC1) return jc_ec_key(EC_KEY_parse_private_key(&in, NULL));
    if (jc_is_encrypted(p, n)) return jc_decrypted(j, p, n, pass, pss, npss);
    return jc_der(j, p, n, 1, pss, npss);
}
static const char JS_UNSUPPORTED[] = "1E08010C|DECODER routines|unsupported";
// private?, bytes, format (0 PEM, 1 DER), type, passphrase. What is public may be asked of a private key or a certificate.
static void jc_key_read(js_crypt *j) {
    int priv = (int)N(0), type = (int)N(3), got = priv; EVP_PKEY *k = NULL; uint8_t *pss = NULL; size_t npss = 0;
    js_pass pass = { P(4), L(4), HAS(4), 0 };
    if (N(2) == 0) {
        BIO *in = BIO_new_mem_buf(P(1), (int)L(1)); char *name; uint8_t *d; long n; int r;
        while (!k && (r = jc_pem(in, &name, &d, &n, &pass)) != 0) {
            if (r < 0) { if (pass.has) pass.asked = 3; break; }
            CBS c; CBS_init(&c, d, (size_t)n); int known = 1;
            if (jc_blob(name, "PRIVATE KEY")) { k = jc_der(j, d, (size_t)n, 1, &pss, &npss); got = 1; }
            else if (jc_blob(name, "ENCRYPTED PRIVATE KEY")) { k = jc_decrypted(j, d, (size_t)n, &pass, &pss, &npss); got = 1; }
            else if (jc_blob(name, "RSA PRIVATE KEY")) { k = jc_rsa_key(RSA_parse_private_key(&c)); got = 1; }
            else if (jc_blob(name, "EC PRIVATE KEY")) { k = jc_ec_key(EC_KEY_parse_private_key(&c, NULL)); got = 1; }
            else if (!priv && jc_blob(name, "PUBLIC KEY")) k = jc_der(j, d, (size_t)n, 0, &pss, &npss);
            else if (!priv && jc_blob(name, "RSA PUBLIC KEY")) k = jc_rsa_key(RSA_parse_public_key(&c));
            else if (!priv && (jc_blob(name, "CERTIFICATE") || jc_blob(name, "X509 CERTIFICATE") || jc_blob(name, "TRUSTED CERTIFICATE"))) { const uint8_t *q = d; X509 *x = d2i_X509(NULL, &q, n); if (x) k = X509_get_pubkey(x); X509_free(x); }
            else known = 0;
            OPENSSL_cleanse(d, (size_t)n); OPENSSL_free(d); OPENSSL_free(name);
            if (known && !k) break;
        }
        BIO_free(in);
    } else if (priv) k = jc_private(j, P(1), L(1), type, &pass, &pss, &npss);
    else if (type == K_PKCS1) { CBS c; CBS_init(&c, P(1), L(1)); k = jc_rsa_key(RSA_parse_public_key(&c)); if (!k) { k = jc_private(j, P(1), L(1), type, &pass, &pss, &npss); got = 1; } }
    else if (type == K_SPKI) k = jc_der(j, P(1), L(1), 0, &pss, &npss);
    else { k = jc_private(j, P(1), L(1), type, &pass, &pss, &npss); got = 1; }
    if (!k) { free(pss); { CBS c, e; CBS_init(&c, P(1), L(1)); fail(j, pass.asked == 1 ? "07880109|common libcrypto routines|interrupted or cancelled" : pass.asked ? "1C800064|Provider routines|bad decrypt" : N(2) == 0 ? JS_UNSUPPORTED : CBS_get_any_asn1_element(&c, &e, NULL, NULL) ? "068000A8|asn1 encoding routines|wrong tag" : "0680008E|asn1 encoding routines|not enough data"); } return; }
    js_box *b = jc_key(j, k, got); b->u.key.pss = pss; b->u.key.npss = npss;
    if (got && !priv) { js_box *whole = b; j->nout = 0; jc_public_of(j, whole); js_box_drop((int64_t)(intptr_t)whole); }
}
static void jc_key_public(js_crypt *j) { js_box *b = jc_thing(j, 0, JB_KEY); if (b) jc_public_of(j, b); }

static const struct { const char *name, *jwk; int nid; } js_curves[] = { { "prime256v1", "P-256", NID_X9_62_prime256v1 }, { "secp384r1", "P-384", NID_secp384r1 }, { "secp521r1", "P-521", NID_secp521r1 }, { "secp256k1", "secp256k1", NID_secp256k1 }, { "secp224r1", "", NID_secp224r1 } };
static int jc_curve(const uint8_t *p, size_t n) { for (int i = 0; i < 5; i++) if ((strlen(js_curves[i].name) == n && !memcmp(js_curves[i].name, p, n)) || (n && strlen(js_curves[i].jwk) == n && !memcmp(js_curves[i].jwk, p, n))) return js_curves[i].nid; return 0; }
static void out_curve(js_crypt *j, int nid, int jwk) { for (int i = 0; i < 5; i++) if (js_curves[i].nid == nid) { const char *s = jwk ? js_curves[i].jwk : js_curves[i].name; if (*s) { out_text(j, s, strlen(s)); return; } } out_none(j); }

static void jc_key_info(js_crypt *j) {            // its type; bits and exponent, or the curve; an RSA-PSS key's hash, the mask's, salt
    js_box *b = jc_thing(j, 0, JB_KEY); if (!b) return;
    EVP_PKEY *k = b->u.key.k; int id = EVP_PKEY_id(k); RSA *r = jc_rsa(k);
    const char *t = id == EVP_PKEY_RSA ? "rsa" : id == EVP_PKEY_RSA_PSS ? "rsa-pss" : id == EVP_PKEY_EC ? "ec" : id == EVP_PKEY_ED25519 ? "ed25519" : id == EVP_PKEY_X25519 ? "x25519" : id == EVP_PKEY_DSA ? "dsa" : id == EVP_PKEY_DH ? "dh" : "";
    if (*t) out_text(j, t, strlen(t)); else out_none(j);
    if (!r && id != EVP_PKEY_EC) out_num(j, EVP_PKEY_bits(k));                // (words alone would be an error)
    if (r) { out_num(j, (int64_t)RSA_bits(r)); out_bn(j, RSA_get0_e(r), 0); }
    if (id == EVP_PKEY_EC) out_curve(j, EC_GROUP_get_curve_name(EC_KEY_get0_group(EVP_PKEY_get0_EC_KEY(k))), 0);
    if (id == EVP_PKEY_RSA_PSS && b->u.key.npss) {
        const uint8_t *p = b->u.key.pss; RSA_PSS_PARAMS *s = d2i_RSA_PSS_PARAMS(NULL, &p, (long)b->u.key.npss);
        if (!s) return;
        int md = s->hashAlgorithm ? jc_md_of(EVP_get_digestbyobj(s->hashAlgorithm->algorithm)) : 1, mgf = 1;
        if (s->maskGenAlgorithm && s->maskGenAlgorithm->parameter && s->maskGenAlgorithm->parameter->type == V_ASN1_SEQUENCE) {
            const uint8_t *q = ASN1_STRING_get0_data(s->maskGenAlgorithm->parameter->value.sequence); X509_ALGOR *a = d2i_X509_ALGOR(NULL, &q, ASN1_STRING_length(s->maskGenAlgorithm->parameter->value.sequence));
            if (a) mgf = jc_md_of(EVP_get_digestbyobj(a->algorithm));
            X509_ALGOR_free(a);
        }
        out_text(j, md < 0 ? "" : js_mds[md].name, md < 0 ? 0 : strlen(js_mds[md].name)); out_text(j, mgf < 0 ? "" : js_mds[mgf].name, mgf < 0 ? 0 : strlen(js_mds[mgf].name)); out_num(j, s->saltLength ? (int64_t)ASN1_INTEGER_get(s->saltLength) : 20);
        RSA_PSS_PARAMS_free(s);
    }
}
static void jc_key_equal(js_crypt *j) {
    if (j->arg[0].kind != JA_BOX || j->arg[1].kind != JA_BOX) { fail(j, "state"); return; }
    js_box *a = j->arg[0].box, *b = j->arg[1].box;
    if (a->kind != b->kind) out_num(j, 0);
    else if (a->kind == JB_SECRET) out_num(j, a->u.secret.n == b->u.secret.n && CRYPTO_memcmp(a->u.secret.p, b->u.secret.p, a->u.secret.n) == 0);
    else out_num(j, EVP_PKEY_id(a->u.key.k) == EVP_PKEY_id(b->u.key.k) && EVP_PKEY_cmp(a->u.key.k, b->u.key.k) == 1);
}
// thing, format (0 PEM, 1 DER), type, cipher or nothing, passphrase
static void jc_key_write(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_KEY); if (!b) return;
    EVP_PKEY *k = b->u.key.k; int type = (int)N(2), pem = N(1) == 0; const EVP_CIPHER *c = HAS(3) ? js_ciphers[N(3)].fn() : NULL;
    RSA *r = jc_rsa(k); EC_KEY *e = EVP_PKEY_id(k) == EVP_PKEY_EC ? EVP_PKEY_get0_EC_KEY(k) : NULL;
    BIO *to = BIO_new(BIO_s_mem()); int ok = 0;
    if (pem && c && type != K_PKCS8) {            // the old way, with the cipher named in the file
        ok = type == K_PKCS1 ? r && PEM_write_bio_RSAPrivateKey(to, r, c, (uint8_t *)P(4), (int)L(4), NULL, NULL) : e && PEM_write_bio_ECPrivateKey(to, e, c, (uint8_t *)P(4), (int)L(4), NULL, NULL);
    } else {
        CBB all; uint8_t *d = NULL; size_t n = 0; const char *name = "PUBLIC KEY"; int priv = b->u.key.priv;
        CBB_init(&all, 2048);
        if (type == K_PKCS1) { ok = r && (priv ? RSA_marshal_private_key(&all, r) : RSA_marshal_public_key(&all, r)); name = priv ? "RSA PRIVATE KEY" : "RSA PUBLIC KEY"; }
        else if (type == K_SEC1) { ok = e && EC_KEY_marshal_private_key(&all, e, EC_KEY_get_enc_flags(e)); name = "EC PRIVATE KEY"; }
        else if (type == K_PKCS8 && c) { ok = PKCS8_marshal_encrypted_private_key(&all, -1, c, (const char *)P(4), L(4), NULL, 0, 2048, k); name = "ENCRYPTED PRIVATE KEY"; }
        else { ok = jc_marshal(&all, b, type == K_PKCS8); if (type == K_PKCS8) name = "PRIVATE KEY"; }
        ok = ok && CBB_finish(&all, &d, &n) && (pem ? PEM_write_bio(to, name, "", d, (long)n) : BIO_write(to, d, (int)n) == (int)n);
        if (!d) CBB_cleanup(&all);
        if (d) { OPENSSL_cleanse(d, n); OPENSSL_free(d); }
    }
    if (ok) out_bio(j, to, 0); else fail_lib(j);
    if (ok) { const uint8_t *p; size_t n; if (BIO_mem_contents(to, &p, &n)) OPENSSL_cleanse((void *)p, n); }
    BIO_free(to);
}
// The numbers a JWK has. RSA: n e d p q dp dq qi; EC: its curve, x y d; the others: x d
static void jc_key_parts(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_KEY); if (!b) return;
    EVP_PKEY *k = b->u.key.k; int id = EVP_PKEY_id(k), priv = b->u.key.priv;
    if (id == EVP_PKEY_RSA) {
        RSA *r = EVP_PKEY_get0_RSA(k); const BIGNUM *x[8] = { RSA_get0_n(r), RSA_get0_e(r), RSA_get0_d(r), RSA_get0_p(r), RSA_get0_q(r), RSA_get0_dmp1(r), RSA_get0_dmq1(r), RSA_get0_iqmp(r) };
        for (int i = 0; i < (priv ? 8 : 2); i++) if (x[i]) out_bn(j, x[i], 0); else out_none(j);
    } else if (id == EVP_PKEY_EC) {
        EC_KEY *e = EVP_PKEY_get0_EC_KEY(k); const EC_GROUP *g = EC_KEY_get0_group(e); BIGNUM *x = BN_new(), *y = BN_new(); size_t n = (EC_GROUP_get_degree(g) + 7) / 8;
        out_curve(j, EC_GROUP_get_curve_name(g), 1);
        if (EC_POINT_get_affine_coordinates_GFp(g, EC_KEY_get0_public_key(e), x, y, NULL)) { out_bn(j, x, n); out_bn(j, y, n); if (priv) out_bn(j, EC_KEY_get0_private_key(e), (BN_num_bits(EC_GROUP_get0_order(g)) + 7) / 8); } else fail_lib(j);
        BN_free(x); BN_free(y);
    } else if (id == EVP_PKEY_ED25519 || id == EVP_PKEY_X25519) {
        uint8_t raw[32]; size_t n = 32;
        if (!EVP_PKEY_get_raw_public_key(k, raw, &n)) { fail_lib(j); return; }
        out_bytes(j, raw, 32); n = 32;
        if (priv && EVP_PKEY_get_raw_private_key(k, raw, &n)) out_bytes(j, raw, 32);
        OPENSSL_cleanse(raw, 32);
    } else fail(j, "jwk");
}
static BIGNUM *jc_bn(js_crypt *j, int i) { return HAS(i) ? BN_bin2bn(P(i), L(i), NULL) : NULL; }
// private?, "RSA" and its numbers / "EC", curve, x, y, d / "Ed25519" or "X25519", its bytes / "point", curve, a point
static void jc_key_make(js_crypt *j) {
    int priv = (int)N(0), ok = 0; char kind[12] = ""; memcpy(kind, P(1), L(1) < 11 ? L(1) : 11);
    if (!strcmp(kind, "RSA")) {
        BIGNUM *x[8]; for (int i = 0; i < 8; i++) x[i] = jc_bn(j, i + 2);
        RSA *r = priv ? RSA_new_private_key(x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7]) : RSA_new_public_key(x[0], x[1]);
        for (int i = 0; i < 8; i++) BN_clear_free(x[i]);
        if (r) { jc_key(j, jc_rsa_key(r), priv); return; }
    } else if (!strcmp(kind, "EC") || !strcmp(kind, "point")) {
        int nid = jc_curve(P(2), L(2)); EC_KEY *e = nid ? EC_KEY_new_by_curve_name(nid) : NULL;
        if (e && kind[0] == 'p') { const EC_GROUP *g = EC_KEY_get0_group(e); EC_POINT *p = EC_POINT_new(g); ok = EC_POINT_oct2point(g, p, P(3), L(3), NULL) && !EC_POINT_is_at_infinity(g, p) && EC_KEY_set_public_key(e, p); EC_POINT_free(p); }
        else if (e) { BIGNUM *x = jc_bn(j, 3), *y = jc_bn(j, 4), *d = priv ? jc_bn(j, 5) : NULL; ok = EC_KEY_set_public_key_affine_coordinates(e, x, y) && (!priv || (d && EC_KEY_set_private_key(e, d))); BN_free(x); BN_free(y); BN_clear_free(d); }
        if (ok) { jc_key(j, jc_ec_key(e), priv); return; }
        EC_KEY_free(e);
    } else {
        int id = kind[0] == 'E' ? EVP_PKEY_ED25519 : EVP_PKEY_X25519;
        EVP_PKEY *k = priv ? EVP_PKEY_new_raw_private_key(id, NULL, P(2), L(2)) : EVP_PKEY_new_raw_public_key(id, NULL, P(2), L(2));
        if (k) { jc_key(j, k, priv); return; }
    }
    fail(j, "jwk");
}
static void jc_key_point(js_crypt *j) {           // thing, form: an EC key's point
    js_box *b = jc_thing(j, 0, JB_KEY); EC_KEY *e = b && EVP_PKEY_id(b->u.key.k) == EVP_PKEY_EC ? EVP_PKEY_get0_EC_KEY(b->u.key.k) : NULL; if (!e) { fail(j, "state"); return; }
    uint8_t p[256]; size_t n = EC_POINT_point2oct(EC_KEY_get0_group(e), EC_KEY_get0_public_key(e), (point_conversion_form_t)N(1), p, sizeof p, NULL);
    if (n) out_bytes(j, p, n); else fail_lib(j);
}
static int jc_pss_params(CBB *to, int64_t md, int64_t mgf, int64_t salt) {         // RSASSA-PSS-params; SHA-1 and 20, being what is meant when nothing is said, aren't
    CBB all, a, algo, b, in; const uint8_t mgf1[] = { 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x08 }; CBB oid;
    if (!CBB_add_asn1(to, &all, CBS_ASN1_SEQUENCE)) return 0;
    if (md != 1 && (!CBB_add_asn1(&all, &a, CBS_ASN1_CONTEXT_SPECIFIC | CBS_ASN1_CONSTRUCTED | 0) || !EVP_marshal_digest_algorithm(&a, jc_md(md)))) return 0;
    if (mgf != 1 && (!CBB_add_asn1(&all, &b, CBS_ASN1_CONTEXT_SPECIFIC | CBS_ASN1_CONSTRUCTED | 1) || !CBB_add_asn1(&b, &algo, CBS_ASN1_SEQUENCE) || !CBB_add_asn1(&algo, &oid, CBS_ASN1_OBJECT) || !CBB_add_bytes(&oid, mgf1, sizeof mgf1) || !EVP_marshal_digest_algorithm(&algo, jc_md(mgf)))) return 0;
    if (salt != 20 && (!CBB_add_asn1(&all, &in, CBS_ASN1_CONTEXT_SPECIFIC | CBS_ASN1_CONSTRUCTED | 2) || !CBB_add_asn1_uint64(&in, (uint64_t)salt))) return 0;
    return CBB_flush(to);
}
// "rsa", bits, exponent / "rsa-pss", bits, exponent, hash, mask's hash, salt (each -1: unsaid) / "ec", curve / "ed25519" / "x25519"
static void jc_key_new(js_crypt *j) {
    char kind[12] = ""; memcpy(kind, P(0), L(0) < 11 ? L(0) : 11);
    if (kind[0] == 'r') {
        RSA *r = RSA_new(); BIGNUM *e = BN_new(); BN_set_u64(e, (uint64_t)N(2));
        int ok = N(1) >= 512 && N(1) <= 16384 && RSA_generate_key_ex(r, (int)N(1), e, NULL); BN_free(e);
        if (!ok) { RSA_free(r); if (N(1) < 512) fail(j, "rsa small"); else fail_lib(j); return; }
        if (!strcmp(kind, "rsa")) { jc_key(j, jc_rsa_key(r), 1); return; }
        js_box plain = { .kind = JB_KEY }; uint8_t *pss = NULL, *d = NULL; size_t npss = 0, n = 0; CBB c, a;
        if (N(3) >= 0 || N(4) >= 0 || N(5) >= 0) {
            int64_t md = N(3) < 0 ? 1 : N(3), mgf = N(4) < 0 ? md : N(4), salt = N(5) >= 0 ? N(5) : N(3) < 0 ? 20 : (int64_t)EVP_MD_size(jc_md(md));
            CBB_init(&c, 64); if (jc_pss_params(&c, md, mgf, salt)) CBB_finish(&c, &pss, &npss); else CBB_cleanup(&c);
        }
        EVP_PKEY *k = EVP_PKEY_new(); EVP_PKEY_assign(k, EVP_PKEY_RSA_PSS, r); plain.u.key.k = k; plain.u.key.pss = pss; plain.u.key.npss = npss;
        CBB_init(&a, 2048); uint8_t *kept = NULL; size_t nkept = 0; EVP_PKEY *made = NULL;
        if (jc_marshal(&a, &plain, 1) && CBB_finish(&a, &d, &n)) { made = jc_der(j, d, n, 1, &kept, &nkept); OPENSSL_cleanse(d, n); OPENSSL_free(d); } else CBB_cleanup(&a);
        EVP_PKEY_free(k); OPENSSL_free(pss);
        if (!made) { free(kept); fail_lib(j); return; }
        js_box *b = jc_key(j, made, 1); b->u.key.pss = kept; b->u.key.npss = nkept;
    } else if (!strcmp(kind, "ec")) {
        int nid = jc_curve(P(1), L(1)); EC_KEY *e = nid ? EC_KEY_new_by_curve_name(nid) : NULL;
        if (!e) { fail(j, "curve"); return; }
        if (EC_KEY_generate_key(e)) jc_key(j, jc_ec_key(e), 1); else { EC_KEY_free(e); fail_lib(j); }
    } else {
        uint8_t raw[32]; RAND_bytes(raw, 32); EVP_PKEY *k = EVP_PKEY_new_raw_private_key(kind[0] == 'e' ? EVP_PKEY_ED25519 : EVP_PKEY_X25519, NULL, raw, 32); OPENSSL_cleanse(raw, 32);
        if (k) jc_key(j, k, 1); else fail_lib(j);
    }
}

// ---------------------------------------------------------------- signatures, and RSA as a cipher

static int jc_ec_size(EVP_PKEY *k) { return (int)((BN_num_bits(EC_GROUP_get0_order(EC_KEY_get0_group(EVP_PKEY_get0_EC_KEY(k)))) + 7) / 8); }
// key, hash or -1, whether the bytes are a hash already, bytes, padding or -1, salt or -3, both numbers of ECDSA as they are?, the signature to check
// What an RSA-PSS key may be used with: its hash (NULL: any) and the shortest salt.
static const EVP_MD *jc_pss_limits(js_crypt *j, int64_t *salt) {
    const EVP_MD *md = NULL; js_crypt i = { .out = i.few, .room = 4 }; i.arg[0] = j->arg[0]; jc_key_info(&i); *salt = -1;
    if (i.nout > 5) { *salt = i.out[5].n; for (int m = 0; m < JS_MDS; m++) if (!strcmp(js_mds[m].name, (char *)i.out[3].p)) md = js_mds[m].md(); }
    for (int m = 0; m < i.nout; m++) free(i.out[m].p);
    if (i.out != i.few) free(i.out);
    return md;
}
static void jc_sign(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_KEY); if (!b) return;
    EVP_PKEY *k = b->u.key.k; int id = EVP_PKEY_id(k), check = HAS(7), rsa = jc_rsa(k) != NULL; const EVP_MD *md = jc_md(N(1)); uint8_t h[EVP_MAX_MD_SIZE]; unsigned nh = 0; const uint8_t *d = P(3); size_t nd = L(3), n;
    if (id == EVP_PKEY_ED25519) {
        if (md || N(2)) { fail(j, N(2) ? "operation" : "1C80007A|Provider routines|invalid digest"); return; }
        EVP_MD_CTX *x = EVP_MD_CTX_new(); int ok;
        if (check) { ok = EVP_DigestVerifyInit(x, NULL, NULL, NULL, k) && EVP_DigestVerify(x, P(7), L(7), d, nd) == 1; out_num(j, ok); }
        else { n = 64; uint8_t *to = out_room(j, 64); if (!EVP_DigestSignInit(x, NULL, NULL, NULL, k) || !EVP_DigestSign(x, to, &n, d, nd)) fail_lib(j); }
        EVP_MD_CTX_free(x); return;
    }
    if (!rsa && id != EVP_PKEY_EC) { fail(j, "03000096|digital envelope routines|operation not supported for this keytype"); return; }
    if (id == EVP_PKEY_RSA_PSS) {
        int64_t least, salt = N(5); const EVP_MD *its = jc_pss_limits(j, &least); if (!md) md = its;
        if (its && md != its) { fail(j, "1C8000AE|Provider routines|digest not allowed"); return; }
        if (least >= 0 && salt == -2 && !check) { fail(j, "1C800070|Provider routines|invalid salt length"); return; }
        if (least >= 0 && salt >= -1 && (salt < 0 ? (int64_t)EVP_MD_size(md) : salt) < least) { fail(j, "1C8000AC|Provider routines|pss saltlen too small"); return; }
    }
    if (!md) md = EVP_sha256();
    if (!N(2)) { EVP_Digest(d, nd, h, &nh, md, NULL); d = h; nd = nh; }
    if (id == EVP_PKEY_EC) {
        EC_KEY *e = EVP_PKEY_get0_EC_KEY(k); size_t half = (size_t)jc_ec_size(k);
        if (check) {
            uint8_t *der = NULL; size_t nder = 0; const uint8_t *s = P(7); size_t ns = L(7);
            if (N(6)) {
                if (ns != half * 2) { out_num(j, 0); return; }
                ECDSA_SIG *g = ECDSA_SIG_new(); BIGNUM *r = BN_bin2bn(s, half, NULL), *t = BN_bin2bn(s + half, half, NULL);
                ECDSA_SIG_set0(g, r, t); ECDSA_SIG_to_bytes(&der, &nder, g); ECDSA_SIG_free(g); s = der; ns = nder;
            }
            out_num(j, s && ECDSA_verify(0, d, nd, s, ns, e) == 1); OPENSSL_free(der); return;
        }
        if (N(6)) {
            ECDSA_SIG *g = ECDSA_do_sign(d, nd, e); if (!g) { fail_lib(j); return; }
            const BIGNUM *r, *t; ECDSA_SIG_get0(g, &r, &t); uint8_t *to = out_room(j, half * 2); BN_bn2bin_padded(to, half, r); BN_bn2bin_padded(to + half, half, t); ECDSA_SIG_free(g); return;
        }
        unsigned ns = (unsigned)ECDSA_size(e); uint8_t *to = out_room(j, ns); if (!ECDSA_sign(0, d, nd, to, &ns, e)) fail_lib(j); out_cut(j, ns); return;
    }
    int pad = N(4) >= 0 ? (int)N(4) : id == EVP_PKEY_RSA_PSS ? RSA_PKCS1_PSS_PADDING : RSA_PKCS1_PADDING;
    if (id == EVP_PKEY_RSA_PSS && pad != RSA_PKCS1_PSS_PADDING) { fail(j, "1C8000A5|Provider routines|illegal or unsupported padding mode"); return; }
    if (pad != RSA_PKCS1_PADDING && pad != RSA_PKCS1_PSS_PADDING) { fail(j, "1C8000A5|Provider routines|illegal or unsupported padding mode"); return; }
    EVP_PKEY_CTX *x = EVP_PKEY_CTX_new(k, NULL); n = (size_t)EVP_PKEY_size(k);
    int ok = (check ? EVP_PKEY_verify_init(x) : EVP_PKEY_sign_init(x)) && EVP_PKEY_CTX_set_rsa_padding(x, pad) && EVP_PKEY_CTX_set_signature_md(x, md) && (pad != RSA_PKCS1_PSS_PADDING || N(5) == -3 || EVP_PKEY_CTX_set_rsa_pss_saltlen(x, (int)N(5)));
    if (!ok) { if (pad == RSA_PKCS1_PSS_PADDING) fail(j, "0200006E|rsa routines|data too large for key size"); fail_lib(j); }
    else if (check) out_num(j, EVP_PKEY_verify(x, P(7), L(7), d, nd) == 1);
    else { uint8_t *to = out_room(j, n); if (EVP_PKEY_sign(x, to, &n, d, nd)) out_cut(j, n); else fail(j, "0200006E|rsa routines|data too large for key size"); }
    EVP_PKEY_CTX_free(x);
}

// What OpenSSL answers when a PKCS #1 v1.5 message was not well formed: not an error, which would tell an attacker
// something (Bleichenbacher), but a message made up from the key and what was sent, always the same one.
static uint32_t jc_eq(uint32_t a, uint32_t b) { uint32_t x = a ^ b; return (uint32_t)(((int64_t)(uint64_t)x - 1) >> 63); }      // all ones if equal
static uint32_t jc_lt(uint32_t a, uint32_t b) { return (uint32_t)(((int64_t)a - (int64_t)b) >> 63); }
static uint32_t jc_pick(uint32_t m, uint32_t a, uint32_t b) { return (m & a) | (~m & b); }
static void jc_prf(uint8_t *to, size_t n, const char *label, const uint8_t kdk[32], uint16_t bits) {
    uint8_t h[32], msg[16]; unsigned k; size_t nl = strlen(label);
    for (size_t at = 0, i = 0; at < n; at += 32, i++) {
        msg[0] = (uint8_t)(i >> 8); msg[1] = (uint8_t)i; memcpy(msg + 2, label, nl); msg[2 + nl] = (uint8_t)(bits >> 8); msg[3 + nl] = (uint8_t)bits;
        HMAC(EVP_sha256(), kdk, 32, msg, nl + 4, h, &k); memcpy(to + at, h, n - at < 32 ? n - at : 32);
    }
}
static void jc_pkcs1_open(js_crypt *j, RSA *r, const uint8_t *in, size_t n) {
    size_t size = RSA_size(r), got = 0;
    if (n > size) { fail(j, "0200006C|rsa routines|data greater than mod len"); return; }
    uint8_t *whole = jc_new(size), *em = jc_new(size), *made = jc_new(size), *d = jc_new(size), lens[256], key[32], kdk[32]; unsigned k;
    memcpy(whole + size - n, in, n); in = whole; n = size;       // (what is short has zeros before it)
    if (!RSA_decrypt(r, &got, em, size, in, n, RSA_NO_PADDING)) fail_lib(j);
    else {
        BN_bn2bin_padded(d, size, RSA_get0_d(r)); SHA256(d, size, key); HMAC(EVP_sha256(), key, 32, in, n, kdk, &k);
        jc_prf(lens, 256, "length", kdk, 256 * 8); jc_prf(made, size, "message", kdk, (uint16_t)(size * 8));
        uint32_t most = (uint32_t)size - 10, mask = most, len = 0, good, zero = 0, at = 0;
        mask |= mask >> 1; mask |= mask >> 2; mask |= mask >> 4; mask |= mask >> 8;
        for (int i = 0; i < 256; i += 2) { uint32_t c = (((uint32_t)lens[i] << 8) | lens[i + 1]) & mask; len = jc_pick(jc_lt(c, most), c, len); }
        good = jc_eq(em[0], 0) & jc_eq(em[1], 2);
        for (uint32_t i = 2; i < size; i++) { uint32_t z = jc_eq(em[i], 0); at = jc_pick(~zero & z, i, at); zero |= z; }
        good &= ~jc_lt(at, 10);                                            // eight bytes of padding at least, and an end to it
        uint32_t from = jc_pick(good, at + 1, (uint32_t)size - len);
        uint8_t *to = out_room(j, size); size_t left = size - from;
        for (uint32_t i = 0; i < size; i++) em[i] = (uint8_t)jc_pick(good, em[i], made[i]);
        memcpy(to, em + from, left); out_cut(j, left);
    }
    OPENSSL_cleanse(em, size); OPENSSL_cleanse(d, size); OPENSSL_cleanse(made, size); OPENSSL_cleanse(kdk, 32); OPENSSL_cleanse(key, 32); free(em); free(d); free(made); free(whole);
}
// 0 encrypt (public), 1 decrypt (private), 2 encrypt (private), 3 decrypt (public); key, padding, hash, label, bytes
static void jc_rsa_do(js_crypt *j) {
    js_box *b = jc_thing(j, 1, JB_KEY); if (!b) return;
    RSA *r = EVP_PKEY_id(b->u.key.k) == EVP_PKEY_RSA ? EVP_PKEY_get0_RSA(b->u.key.k) : NULL; int what = (int)N(0), pad = (int)N(2); size_t n; const uint8_t *in = P(5); size_t nin = L(5);
    if (!r) { if (EVP_PKEY_id(b->u.key.k) == EVP_PKEY_RSA_PSS) fail(j, "1C8000B2|Provider routines|operation not supported for this keytype"); fail(j, "03000096|digital envelope routines|operation not supported for this keytype"); return; }
    size_t size = RSA_size(r); n = size;
    if (what >= 2) {
        if (pad != RSA_PKCS1_PADDING && pad != RSA_NO_PADDING) { fail(j, "1C8000A5|Provider routines|illegal or unsupported padding mode"); return; }
        if (what == 2 && (pad == RSA_PKCS1_PADDING ? nin > size - 11 : nin != size)) { fail(j, nin > size || pad == RSA_PKCS1_PADDING ? "0200006E|rsa routines|data too large for key size" : "0200007A|rsa routines|data too small for key size"); return; }
        uint8_t *to = out_room(j, size); int k = what == 2 ? RSA_private_encrypt(nin, in, to, r, pad) : RSA_public_decrypt(nin, in, to, r, pad);
        if (k < 0) { if (what == 3) fail(j, "0200008A|rsa routines|invalid padding"); fail_lib(j); } else out_cut(j, (size_t)k);
        return;
    }
    if (what == 1 && pad == RSA_PKCS1_PADDING) { jc_pkcs1_open(j, r, in, nin); return; }
    EVP_PKEY_CTX *x = EVP_PKEY_CTX_new(b->u.key.k, NULL); const EVP_MD *md = N(3) >= 0 ? jc_md(N(3)) : EVP_sha1();
    int ok = (what ? EVP_PKEY_decrypt_init(x) : EVP_PKEY_encrypt_init(x)) && EVP_PKEY_CTX_set_rsa_padding(x, pad);
    if (ok && pad == RSA_PKCS1_OAEP_PADDING) {
        ok = EVP_PKEY_CTX_set_rsa_oaep_md(x, md) && EVP_PKEY_CTX_set_rsa_mgf1_md(x, md);
        if (ok && HAS(4) && L(4)) { uint8_t *l = OPENSSL_malloc(L(4)); memcpy(l, P(4), L(4)); if (!EVP_PKEY_CTX_set0_rsa_oaep_label(x, l, L(4))) { OPENSSL_free(l); ok = 0; } }
    }
    if (!ok) fail(j, "1C8000A5|Provider routines|illegal or unsupported padding mode");
    else {
        uint8_t *to = out_room(j, size);
        if (what ? EVP_PKEY_decrypt(x, to, &n, in, nin) : EVP_PKEY_encrypt(x, to, &n, in, nin)) out_cut(j, n);
        else if (what) fail(j, pad == RSA_PKCS1_OAEP_PADDING && nin <= size ? "02000079|rsa routines|oaep decoding error" : "0200006C|rsa routines|data greater than mod len");
        else fail(j, pad == RSA_NO_PADDING && nin < size ? "0200007A|rsa routines|data too small for key size" : "0200006E|rsa routines|data too large for key size");
    }
    EVP_PKEY_CTX_free(x);
}

// ---------------------------------------------------------------- secrets two sides share

static void jc_derive(js_crypt *j) {              // private key, the other's public one
    js_box *a = jc_thing(j, 0, JB_KEY), *b = a ? jc_thing(j, 1, JB_KEY) : NULL; if (!b) return;
    EVP_PKEY_CTX *x = EVP_PKEY_CTX_new(a->u.key.k, NULL); size_t n = 0;
    if (!EVP_PKEY_derive_init(x) || !EVP_PKEY_derive_set_peer(x, b->u.key.k)) fail(j, EVP_PKEY_id(a->u.key.k) == EVP_PKEY_EC ? "1C8000CB|Provider routines|mismatching domain parameters" : "derive");
    else if (!EVP_PKEY_derive(x, NULL, &n)) fail(j, "derive");
    else { uint8_t *to = out_room(j, n); if (EVP_PKEY_derive(x, to, &n)) out_cut(j, n); else fail(j, "derive"); }
    EVP_PKEY_CTX_free(x);
}
static void jc_ecdh_new(js_crypt *j) {            // curve
    int nid = jc_curve(P(0), L(0)); if (!nid || L(0) < 6) { fail(j, "curve"); return; }
    js_box *b = jc_box(JB_ECDH, 600); b->u.ec = EC_KEY_new_by_curve_name(nid); out_box(j, b);
}
static EC_POINT *jc_point(const EC_GROUP *g, const uint8_t *p, size_t n) { EC_POINT *q = EC_POINT_new(g); if (EC_POINT_oct2point(g, q, p, n, NULL)) return q; EC_POINT_free(q); return NULL; }
static void out_point(js_crypt *j, const EC_GROUP *g, const EC_POINT *p, int form) { uint8_t d[256]; size_t n = EC_POINT_point2oct(g, p, (point_conversion_form_t)form, d, sizeof d, NULL); if (n) out_bytes(j, d, n); else fail_lib(j); }
// thing, 0 make keys / 1 its private key / 2 its public key, form / 3 take a private key / 4 take a public key / 5 the secret shared with one
static void jc_ecdh(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_ECDH); if (!b) return;
    EC_KEY *e = b->u.ec; const EC_GROUP *g = EC_KEY_get0_group(e); const BIGNUM *d = EC_KEY_get0_private_key(e); EC_POINT *p;
    switch (N(1)) {
        case 0: if (EC_KEY_generate_key(e)) out_none(j); else fail(j, "generate"); break;
        case 1: if (d) out_bn(j, d, 0); else fail(j, "no private"); break;      // (without zeros before it, as Node has it)
        case 2: if (EC_KEY_get0_public_key(e)) out_point(j, g, EC_KEY_get0_public_key(e), (int)N(2)); else fail(j, "no public"); break;
        case 3: {
            BIGNUM *x = BN_bin2bn(P(2), L(2), NULL);
            if (BN_is_zero(x) || BN_cmp(x, EC_GROUP_get0_order(g)) >= 0) fail(j, "bad private");
            else { p = EC_POINT_new(g); if (EC_KEY_set_private_key(e, x) && EC_POINT_mul(g, p, x, NULL, NULL, NULL) && EC_KEY_set_public_key(e, p)) out_none(j); else fail(j, "bad private"); EC_POINT_free(p); }
            BN_clear_free(x); break;
        }
        case 4: p = jc_point(g, P(2), L(2)); if (p && EC_KEY_set_public_key(e, p)) out_none(j); else fail(j, "bad public"); EC_POINT_free(p); break;
        default: {
            if (!d) { fail(j, "ecdh"); break; }
            p = jc_point(g, P(2), L(2)); if (!p || EC_POINT_is_at_infinity(g, p)) { EC_POINT_free(p); fail(j, "bad peer"); break; }
            size_t n = (EC_GROUP_get_degree(g) + 7) / 8; uint8_t *to = out_room(j, n);
            if (ECDH_compute_key(to, n, p, e, NULL) != (int)n) fail(j, "ecdh"); EC_POINT_free(p);
        }
    }
}
static void jc_ecdh_convert(js_crypt *j) {        // curve, a point, form
    int nid = jc_curve(P(0), L(0)); if (!nid || L(0) < 6) { fail(j, "curve"); return; }
    EC_GROUP *g = EC_GROUP_new_by_curve_name(nid); EC_POINT *p = jc_point(g, P(1), L(1));
    if (p) out_point(j, g, p, (int)N(2)); else fail(j, "point"); EC_POINT_free(p); EC_GROUP_free(g);
}
static void jc_dh_new(js_crypt *j) {              // the prime, how many bits, or minus how many bits of a well-known one; generator
    js_box *b = jc_box(JB_DH, 3000); DH *d = b->u.dh.dh = DH_new(); out_box(j, b); BIGNUM *p = NULL, *g = BN_bin2bn(P(1), L(1), NULL);
    if (j->arg[0].kind == JA_NUM && N(0) > 0) {
        if (N(0) < 512 || !DH_generate_parameters_ex(d, (int)N(0), (int)BN_get_word(g), NULL)) fail(j, "dh parameters");
        BN_free(g); return;
    }
    if (j->arg[0].kind == JA_NUM) switch (-N(0)) { case 1536: p = BN_get_rfc3526_prime_1536(NULL); break; case 2048: p = BN_get_rfc3526_prime_2048(NULL); break; case 3072: p = BN_get_rfc3526_prime_3072(NULL); break; case 4096: p = BN_get_rfc3526_prime_4096(NULL); break; case 6144: p = BN_get_rfc3526_prime_6144(NULL); break; case 8192: p = BN_get_rfc3526_prime_8192(NULL); break; }
    else p = BN_bin2bn(P(0), L(0), NULL);
    if (BN_is_zero(g) || BN_is_one(g)) { BN_free(p); BN_free(g); fail(j, "02800065|Diffie-Hellman routines|bad generator"); return; }
    if (!p || !DH_set0_pqg(d, p, NULL, g)) { BN_free(p); BN_free(g); fail(j, "dh parameters"); return; }
    if (j->arg[0].kind != JA_NUM) { if (!DH_check(d, &b->u.dh.check)) b->u.dh.check = DH_CHECK_P_NOT_PRIME; ERR_clear_error(); if (BN_num_bits(p) < 512) b->u.dh.check |= 128; }     // (as OpenSSL says that it is short)
}
// thing, 0 make keys / 1 private / 2 public / 3 take private / 4 take public / 5 the secret shared with one / 6 prime / 7 generator / 8 what is wrong with it
static void jc_dh(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_DH); if (!b) return;
    DH *d = b->u.dh.dh; const BIGNUM *pub, *priv; DH_get0_key(d, &pub, &priv);
    switch (N(1)) {
        case 0: if (BN_num_bits(DH_get0_p(d)) >= 512 && DH_generate_key(d)) { DH_get0_key(d, &pub, &priv); out_bn(j, pub, BN_num_bytes(DH_get0_p(d))); } else fail(j, "dh keys"); break;
        case 1: if (priv) out_bn(j, priv, 0); else fail(j, "no private"); break;
        case 2: if (pub) out_bn(j, pub, BN_num_bytes(DH_get0_p(d))); else fail(j, "no public"); break;
        case 3: if (DH_set0_key(d, NULL, BN_bin2bn(P(2), L(2), NULL))) out_none(j); else fail_lib(j); break;
        case 4: if (DH_set0_key(d, BN_bin2bn(P(2), L(2), NULL), NULL)) out_none(j); else fail_lib(j); break;
        case 5: {
            BIGNUM *y = BN_bin2bn(P(2), L(2), NULL), *most = BN_dup(DH_get0_p(d)); BN_sub_word(most, 1);
            if (!priv) out_bytes(j, "", 0); else if (BN_cmp_word(y, 1) <= 0) fail(j, "small"); else if (BN_cmp(y, most) >= 0) fail(j, "large");
            else { int n = DH_size(d); if (DH_compute_key_padded(out_room(j, (size_t)n), y, d) != n) fail(j, "derive"); }
            BN_free(y); BN_free(most); break;
        }
        case 6: out_bn(j, DH_get0_p(d), 0); break;
        case 7: out_bn(j, DH_get0_g(d), 0); break;
        default: out_num(j, b->u.dh.check);
    }
}
static void jc_prime(js_crypt *j) {               // 0, bits, safe?, add, rem: a prime / 1, bytes, rounds: is it one
    BIGNUM *p = BN_new();
    if (N(0) == 1) { int yes = 0; BIGNUM *c = BN_bin2bn(P(1), L(1), NULL); BN_CTX *x = BN_CTX_new(); int n = (int)N(2); if (BN_primality_test(&yes, c, n > 0 ? n : 64, x, 1, NULL)) out_num(j, yes); else fail_lib(j); BN_CTX_free(x); BN_free(c); }
    else {
        BIGNUM *add = jc_bn(j, 3), *rem = jc_bn(j, 4);
        if (add && BN_num_bits(add) > N(1)) fail(j, "add"); else if (add && rem && BN_cmp(add, rem) <= 0) fail(j, "rem");
        else if (BN_generate_prime_ex(p, (int)N(1), (int)N(2), add, rem, NULL)) out_bn(j, p, (size_t)(N(1) + 7) / 8); else fail_lib(j);
        BN_free(add); BN_free(rem);
    }
    BN_clear_free(p);
}

// ---------------------------------------------------------------- certificates

static void jc_quoted(BIO *to, const uint8_t *p, size_t n, int utf8, const char *prefix) {       // a name in a list of names: in quotes, as JSON, if it could be taken for more than one
    int safe = 1;
    for (size_t i = 0; i < n; i++) { uint8_t c = p[i]; if (c == '"' || c == '\\' || c == ',' || c == '\'' || c < ' ' || (utf8 ? c == 0x7f : c >= 0x7f)) safe = 0; }
    if (safe) { if (prefix) BIO_printf(to, "%s:", prefix); BIO_write(to, p, (int)n); return; }
    BIO_puts(to, "\""); if (prefix) BIO_printf(to, "%s:", prefix);
    for (size_t i = 0; i < n; i++) { uint8_t c = p[i]; if (c == '"') BIO_puts(to, "\\\""); else if (c == '\\') BIO_puts(to, "\\\\"); else if ((c >= ' ' && c != ',' && c != '\'' && c < 0x7f) || (utf8 && c >= 0x80)) BIO_write(to, &c, 1); else BIO_printf(to, "\\u00%02x", c); }
    BIO_puts(to, "\"");
}
static void jc_general(BIO *to, const GENERAL_NAME *g) {
    const ASN1_STRING *s = g->d.ia5; char oid[256];
    switch (g->type) {
        case GEN_DNS: BIO_puts(to, "DNS:"); jc_quoted(to, ASN1_STRING_get0_data(s), (size_t)ASN1_STRING_length(s), 0, NULL); break;
        case GEN_EMAIL: BIO_puts(to, "email:"); jc_quoted(to, ASN1_STRING_get0_data(s), (size_t)ASN1_STRING_length(s), 0, NULL); break;
        case GEN_URI: BIO_puts(to, "URI:"); jc_quoted(to, ASN1_STRING_get0_data(s), (size_t)ASN1_STRING_length(s), 0, NULL); break;
        case GEN_DIRNAME: {
            BIO *b = BIO_new(BIO_s_mem()); const uint8_t *p; size_t n;
            BIO_puts(to, "DirName:"); X509_NAME_print_ex(b, g->d.dirn, 0, XN_FLAG_RFC2253 & ~(unsigned long)ASN1_STRFLGS_ESC_MSB & ~(unsigned long)ASN1_STRFLGS_ESC_CTRL);
            if (BIO_mem_contents(b, &p, &n)) jc_quoted(to, p, n, 1, NULL);
            BIO_free(b); break;
        }
        case GEN_IPADD: {
            const uint8_t *p = ASN1_STRING_get0_data(g->d.ip); int n = ASN1_STRING_length(g->d.ip);
            BIO_puts(to, "IP Address:");
            if (n == 4) BIO_printf(to, "%d.%d.%d.%d", p[0], p[1], p[2], p[3]); else if (n == 16) for (int i = 0; i < 8; i++) BIO_printf(to, i ? ":%X" : "%X", p[2 * i] << 8 | p[2 * i + 1]); else BIO_printf(to, "<invalid length=%d>", n);
            break;
        }
        case GEN_RID: OBJ_obj2txt(oid, sizeof oid, g->d.rid, 1); BIO_printf(to, "Registered ID:%s", oid); break;
        case GEN_OTHERNAME: BIO_puts(to, "othername:<unsupported>"); break;
        case GEN_X400: BIO_puts(to, "X400Name:<unsupported>"); break;
        default: BIO_puts(to, "EdiPartyName:<unsupported>");
    }
}
static void out_name(js_crypt *j, const X509_NAME *n) { BIO *b = BIO_new(BIO_s_mem()); if (X509_NAME_print_ex(b, n, 0, ASN1_STRFLGS_ESC_2253 | ASN1_STRFLGS_ESC_CTRL | ASN1_STRFLGS_UTF8_CONVERT | XN_FLAG_SEP_MULTILINE | XN_FLAG_FN_SN) >= 0) out_bio(j, b, 1); else out_none(j); BIO_free(b); }
static void out_time(js_crypt *j, const ASN1_TIME *t) { BIO *b = BIO_new(BIO_s_mem()); ASN1_TIME_print(b, t); out_bio(j, b, 1); BIO_free(b); }
// The thing; raw, subject, issuer, alternative names, information access, from, to, serial number, CA?, uses' OIDs in a line, signature's algorithm, its OID
static void jc_cert_new(js_crypt *j) {
    ERR_clear_error();
    BIO *in = BIO_new_mem_buf(P(0), (int)L(0)); X509 *x = PEM_read_bio_X509_AUX(in, NULL, NULL, NULL); BIO_free(in);
    if (!x) { const uint8_t *p = P(0); ERR_clear_error(); x = d2i_X509(NULL, &p, (long)L(0)); }
    if (!x) { fail(j, L(0) > 10 && !memcmp(P(0), "-----BEGIN", 10) ? "068000A8|asn1 encoding routines|wrong tag" : "0480006C|PEM routines|no start line"); return; }
    js_box *b = jc_box(JB_CERT, 4000); b->u.cert = x; out_box(j, b);
    uint8_t *d = NULL; int n = i2d_X509(x, &d); out_bytes(j, d, n > 0 ? (size_t)n : 0); OPENSSL_free(d);
    out_name(j, X509_get_subject_name(x)); out_name(j, X509_get_issuer_name(x));
    BIO *o = BIO_new(BIO_s_mem()); GENERAL_NAMES *names = X509_get_ext_d2i(x, NID_subject_alt_name, NULL, NULL);
    if (names) { for (size_t i = 0; i < sk_GENERAL_NAME_num(names); i++) { if (i) BIO_puts(o, ", "); jc_general(o, sk_GENERAL_NAME_value(names, i)); } out_bio(j, o, 1); } else out_none(j);
    GENERAL_NAMES_free(names); BIO_free(o);
    o = BIO_new(BIO_s_mem()); AUTHORITY_INFO_ACCESS *info = X509_get_ext_d2i(x, NID_info_access, NULL, NULL); char oid[256];
    if (info) { for (size_t i = 0; i < sk_ACCESS_DESCRIPTION_num(info); i++) { ACCESS_DESCRIPTION *a = sk_ACCESS_DESCRIPTION_value(info, i); i2t_ASN1_OBJECT(oid, sizeof oid, a->method); BIO_printf(o, i ? "\n%s - " : "%s - ", oid); jc_general(o, a->location); } out_bio(j, o, 1); } else out_none(j);
    AUTHORITY_INFO_ACCESS_free(info); BIO_free(o);
    out_time(j, X509_get0_notBefore(x)); out_time(j, X509_get0_notAfter(x));
    BIGNUM *s = ASN1_INTEGER_to_BN(X509_get0_serialNumber(x), NULL); char *hex = s ? BN_bn2hex(s) : NULL;
    if (hex) { for (char *q = hex; *q; q++) if (*q >= 'a') *q -= 32; out_text(j, hex, strlen(hex)); } else out_none(j);
    OPENSSL_free(hex); BN_free(s);
    out_num(j, X509_check_ca(x) == 1);
    EXTENDED_KEY_USAGE *uses = X509_get_ext_d2i(x, NID_ext_key_usage, NULL, NULL); o = BIO_new(BIO_s_mem());
    if (uses) { for (size_t i = 0; i < sk_ASN1_OBJECT_num(uses); i++) { OBJ_obj2txt(oid, sizeof oid, sk_ASN1_OBJECT_value(uses, i), 1); BIO_printf(o, i ? " %s" : "%s", oid); } out_bio(j, o, 1); } else out_none(j);
    sk_ASN1_OBJECT_pop_free(uses, ASN1_OBJECT_free); BIO_free(o);
    int nid = X509_get_signature_nid(x); const X509_ALGOR *algo; X509_get0_signature(NULL, &algo, x); OBJ_obj2txt(oid, sizeof oid, algo->algorithm, 1);
    if (nid != NID_undef) out_text(j, OBJ_nid2ln(nid), strlen(OBJ_nid2ln(nid))); else out_none(j);
    out_text(j, oid, strlen(oid)); ERR_clear_error();
}
// thing, 0 its public key / 1 issued by (another)? / 2 signed by (a key)? / 3 is it a private key's? / 4 good for a host, flags / 5 an e-mail address / 6 an IP address
static void jc_cert(js_crypt *j) {
    js_box *b = jc_thing(j, 0, JB_CERT); if (!b) return;
    X509 *x = b->u.cert; js_box *o; int r; char *peer = NULL, s[256];
    switch (N(1)) {
        case 0: {
            uint8_t *d = NULL, *pss = NULL; size_t npss = 0; int n = i2d_X509_PUBKEY(X509_get_X509_PUBKEY(x), &d); EVP_PKEY *k = n > 0 ? jc_der(j, d, (size_t)n, 0, &pss, &npss) : NULL; OPENSSL_free(d);
            if (k) { js_box *y = jc_key(j, k, 0); y->u.key.pss = pss; y->u.key.npss = npss; } else fail(j, JS_UNSUPPORTED);
            break;
        }
        case 1: o = jc_thing(j, 2, JB_CERT); if (o) out_num(j, X509_check_issued(o->u.cert, x) == X509_V_OK); break;
        case 2: o = jc_thing(j, 2, JB_KEY); if (o) out_num(j, X509_verify(x, o->u.key.k) == 1); break;
        case 3: o = jc_thing(j, 2, JB_KEY); if (o) out_num(j, X509_check_private_key(x, o->u.key.k) == 1); break;
        case 4: r = X509_check_host(x, (const char *)P(2), L(2), (unsigned)N(3), &peer); if (r == 1) out_num(j, 1), out_text(j, peer ? peer : (const char *)P(2), peer ? strlen(peer) : L(2)); else if (r == 0) out_none(j); else fail(j, "invalid name"); OPENSSL_free(peer); break;
        case 5: r = X509_check_email(x, (const char *)P(2), L(2), (unsigned)N(3)); if (r == -2) fail(j, "invalid name"); else out_num(j, r == 1); break;
        default: if (L(2) >= sizeof s) { fail(j, "invalid ip"); break; } memcpy(s, P(2), L(2)); s[L(2)] = 0; r = X509_check_ip_asc(x, s, (unsigned)N(3)); if (r == -2) fail(j, "invalid ip"); else out_num(j, r == 1);
    }
}

// ---------------------------------------------------------------- in the order of crypto.js's list
static void (*const js_crypt_ops[])(js_crypt *) = {
    jc_names, jc_hash_new, jc_hash_add, jc_hash_end, jc_hash_copy, jc_hmac_new, jc_xof, jc_pbkdf2, jc_scrypt, jc_hkdf, jc_cipher_new, jc_cipher_end, jc_cipher_set, jc_whole, jc_wrap,
    jc_secret, jc_secret_get, jc_key_read, jc_key_public, jc_key_info, jc_key_equal, jc_key_write, jc_key_parts, jc_key_make, jc_key_point, jc_key_new, jc_sign, jc_rsa_do,
    jc_derive, jc_ecdh_new, jc_ecdh, jc_ecdh_convert, jc_dh_new, jc_dh, jc_prime, jc_cert_new, jc_cert,
};
static int64_t js_crypt_run(int64_t at) { js_crypt *j = (js_crypt *)(intptr_t)at; ERR_clear_error(); if (j->op >= 0 && j->op < (int)(sizeof js_crypt_ops / sizeof js_crypt_ops[0])) js_crypt_ops[j->op](j); else fail(j, "state"); ERR_clear_error(); return at; }
#endif

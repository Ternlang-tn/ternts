// TLS for node:tls: contexts and connections with all that Node lets a program say about them. The runtime's own
// client (tls.h) has one set of certificates for everything and resumes sessions by host alone; of it only the
// way an SSL reads and writes a socket is used here.
//
// A handshake is done by a task; what JavaScript has to decide (SNICallback, ALPNCallback, a server's OCSP answer)
// it decides between two of them: the first stops at the client's hello. A certificate that isn't good never ends the
// handshake here: what is wrong is kept, and JavaScript asks for it before anything is read or written (as in Node).
// (this is read into each part of the engine that uses it: what is kept there is only once, for all)
#ifndef JS_KEPT
#define JS_KEPT __attribute__((weak)) _Thread_local
#endif
#define JS_ONE __attribute__((weak))
#include <openssl/pem.h>
#include <openssl/pkcs8.h>
#include <openssl/x509.h>

// ---- what goes back to the engine: bytes, or a list of them with each one's length in front; a thread's own
JS_KEPT uint8_t *js_to; JS_KEPT size_t js_to_n, js_to_room;
static void js_to_add(const void *p, size_t n) {
    if (js_to_n + n > js_to_room) { js_to_room = (js_to_n + n) * 2 + 64; if (!(js_to = (uint8_t *)realloc(js_to, js_to_room))) tern_oom(); }
    if (n) memcpy(js_to + js_to_n, p, n);
    js_to_n += n;
}
static void js_to_item(const void *p, size_t n) { uint8_t h[4] = {(uint8_t)(n >> 24), (uint8_t)(n >> 16), (uint8_t)(n >> 8), (uint8_t)n}; js_to_add(h, 4); js_to_add(p, n); }
static void js_to_text(const char *s) { js_to_item(s ? s : "", s ? strlen(s) : 0); }
static void js_to_num(int64_t x) { char b[24]; snprintf(b, sizeof b, "%lld", (long long)x); js_to_text(b); }
static void js_to_cert(X509 *x) { uint8_t *p = NULL; int n = i2d_X509(x, &p); js_to_item(p, n > 0 ? (size_t)n : 0); OPENSSL_free(p); }
static void *js_tls_got(void) { return js_to; }

// ---- why something failed: "library|reason", as the library names them; and "" when it doesn't say
JS_KEPT char js_tls_said[300];
static void *js_tls_why(void) { return js_tls_said; }
static int js_tls_blame(void) {
    uint32_t e = ERR_get_error(); const char *l = e ? ERR_lib_error_string(e) : NULL, *r = e ? ERR_reason_error_string(e) : NULL;
    snprintf(js_tls_said, sizeof js_tls_said, "%s|%s", l ? l : "", r ? r : "");
    ERR_clear_error();
    return 0;
}
static int js_tls_says(const char *l, const char *r) { snprintf(js_tls_said, sizeof js_tls_said, "%s|%s", l, r); ERR_clear_error(); return 0; }

// ---- which certificates are believed: the system's, with NODE_EXTRA_CA_CERTS, unless a program sets its own
JS_ONE pthread_mutex_t js_roots_lock = PTHREAD_MUTEX_INITIALIZER;
JS_ONE X509_STORE *js_roots; JS_ONE STACK_OF(X509) *js_root_list; JS_ONE STACK_OF(X509) *js_extra_list;
JS_ONE bool js_roots_set; JS_ONE char js_extra_bad[200];
static void js_store_fill(X509_STORE *s) {
    for (size_t i = 0; i < sk_X509_num(js_root_list); i++) X509_STORE_add_cert(s, sk_X509_value(js_root_list, i));
    if (!js_roots_set) for (size_t i = 0; i < sk_X509_num(js_extra_list); i++) X509_STORE_add_cert(s, sk_X509_value(js_extra_list, i));
    ERR_clear_error();
}
static void js_roots_load(void) {                    // (with the lock held)
    if (js_roots) return;
    if (!js_root_list) {
        js_root_list = sk_X509_new_null(); js_extra_list = sk_X509_new_null(); SSL_CTX *c = SSL_CTX_new(TLS_method());
        if (!js_root_list || !js_extra_list || !c) tern_oom();
        tern_tls_load_roots(c);
        STACK_OF(X509_OBJECT) *l = X509_STORE_get0_objects(SSL_CTX_get_cert_store(c));
        for (size_t i = 0; i < sk_X509_OBJECT_num(l); i++) { X509 *x = X509_OBJECT_get0_X509(sk_X509_OBJECT_value(l, i)); if (x) { X509_up_ref(x); sk_X509_push(js_root_list, x); } }
        SSL_CTX_free(c);
        const char *f = getenv("NODE_EXTRA_CA_CERTS");
        if (f && *f) {
            BIO *in = BIO_new_file(f, "r"); int n = 0;
            if (in) { for (X509 *x; (x = PEM_read_bio_X509(in, NULL, NULL, NULL)); n++) sk_X509_push(js_extra_list, x); BIO_free(in); }
            if (!in) snprintf(js_extra_bad, sizeof js_extra_bad, "error:80000002:system library::No such file or directory"); else if (!n) snprintf(js_extra_bad, sizeof js_extra_bad, "error:0480006C:PEM routines::no start line");
            ERR_clear_error();
        }
    }
    if (!(js_roots = X509_STORE_new())) tern_oom();
    js_store_fill(js_roots);
}
// Those certificates as text: 0 the usual ones, 1 the system's, 2 the extra ones, 3 what went wrong with the last.
static int64_t js_tls_roots(int64_t which) {
    js_to_n = 0; pthread_mutex_lock(&js_roots_lock); js_roots_load();
    if (which == 3) js_to_text(js_extra_bad);
    else for (int k = 0; k < 2; k++) {
        if (which == 1 ? k : which == 2 ? !k : k && js_roots_set) continue;
        STACK_OF(X509) *l = k ? js_extra_list : js_root_list;
        for (size_t i = 0; i < sk_X509_num(l); i++) { BIO *b = BIO_new(BIO_s_mem()); if (!b) tern_oom(); PEM_write_bio_X509(b, sk_X509_value(l, i)); const uint8_t *p; size_t n; BIO_mem_contents(b, &p, &n); js_to_item(p, n); BIO_free(b); }
    }
    pthread_mutex_unlock(&js_roots_lock);
    return (int64_t)js_to_n;
}
static int64_t js_tls_set_roots(const char *pem, int64_t n) {
    STACK_OF(X509) *l = sk_X509_new_null(); BIO *in = BIO_new_mem_buf(pem, (int)n); if (!l || !in) tern_oom();
    ERR_clear_error();
    for (X509 *x; (x = PEM_read_bio_X509(in, NULL, NULL, NULL)); ) sk_X509_push(l, x);
    BIO_free(in);
    uint32_t e = ERR_peek_last_error();
    if (e && ERR_GET_REASON(e) != PEM_R_NO_START_LINE) { sk_X509_pop_free(l, X509_free); return js_tls_blame(); }
    pthread_mutex_lock(&js_roots_lock);
    js_roots_load(); sk_X509_pop_free(js_root_list, X509_free); js_root_list = l; js_roots_set = true;
    X509_STORE_free(js_roots); js_roots = NULL; js_roots_load();
    pthread_mutex_unlock(&js_roots_lock); ERR_clear_error();
    return 1;
}

// ---- contexts, by number (from 1), so that a wrong one is only an error
typedef struct { SSL_CTX *c; bool own; } js_ctx;      // own: the store isn't the one all share
JS_ONE js_ctx *js_ctxs; JS_ONE int js_ctx_n; JS_ONE pthread_mutex_t js_ctx_lock = PTHREAD_MUTEX_INITIALIZER;
JS_ONE int js_tls_idx = -1; JS_ONE int js_level_idx = -1; JS_ONE int js_leaves_idx = -1; JS_ONE pthread_once_t js_tls_once = PTHREAD_ONCE_INIT;
typedef struct { int flags; char *sni; uint8_t *alpn; unsigned alpn_n; int pick, pick_n; bool told, fresh, answered, ocsp; uint8_t *mine; unsigned mine_n; SSL_SESSION *session; char *keys; size_t keys_n; uint8_t *news; size_t news_n; } js_tls_more_;      // news: sessions the server gave, not told of yet
enum { JT_SERVER = 1, JT_ASK = 2, JT_MUST = 4, JT_PAUSE = 8, JT_OCSP = 16, JT_KEYS = 32 };
static void js_more_free(void *p, void *q, CRYPTO_EX_DATA *d, int i, long l, void *a) {
    js_tls_more_ *m = (js_tls_more_ *)q; (void)p; (void)d; (void)i; (void)l; (void)a;
    if (!m) return;
    free(m->sni); free(m->alpn); free(m->mine); SSL_SESSION_free(m->session); if (m->news) OPENSSL_cleanse(m->news, m->news_n); free(m->news); if (m->keys) OPENSSL_cleanse(m->keys, m->keys_n); free(m->keys); free(m);
}
static void js_leaves_free(void *p, void *q, CRYPTO_EX_DATA *d, int i, long l, void *a) { (void)p; (void)d; (void)i; (void)l; (void)a; if (q) sk_X509_pop_free((STACK_OF(X509) *)q, X509_free); }
static void js_tls_init(void) { js_leaves_idx = SSL_CTX_get_ex_new_index(0, NULL, NULL, NULL, js_leaves_free); js_tls_idx = SSL_get_ex_new_index(0, NULL, NULL, NULL, js_more_free); js_level_idx = SSL_CTX_get_ex_new_index(0, NULL, NULL, NULL, NULL); }
static js_tls_more_ *js_more_of(const SSL *s) { return s ? (js_tls_more_ *)SSL_get_ex_data(s, js_tls_idx) : NULL; }
static SSL_CTX *js_ctx_get(int64_t k, js_ctx *copy) {     // with a reference of its own
    js_ctx x = {0}; pthread_mutex_lock(&js_ctx_lock); if (k > 0 && k <= js_ctx_n) x = js_ctxs[k - 1]; if (x.c) SSL_CTX_up_ref(x.c); pthread_mutex_unlock(&js_ctx_lock);
    if (copy) *copy = x; return x.c;
}

// How strong a key or a sum is, in bits, as the levels count (a certificate that is too weak isn't believed, whoever signed it).
static int js_key_bits(X509 *x) {
    EVP_PKEY *k = X509_get0_pubkey(x); if (!k) return 0; int n = EVP_PKEY_bits(k), id = EVP_PKEY_id(k);
    return id == EVP_PKEY_RSA || id == EVP_PKEY_RSA_PSS || id == EVP_PKEY_DSA ? n >= 7680 ? 192 : n >= 3072 ? 128 : n >= 2048 ? 112 : n >= 1024 ? 80 : 0 : id == EVP_PKEY_EC ? n / 2 : 128;
}
static int js_sum_bits(X509 *x) { int md = 0; if (!OBJ_find_sigid_algs(X509_get_signature_nid(x), &md, NULL) || md == NID_undef) return 256; return md == NID_md5 || md == NID_md4 ? 39 : md == NID_sha1 ? 63 : md == NID_sha224 ? 112 : 128; }
static int js_level_bits(int64_t level) { return level <= 0 ? 0 : level == 1 ? 80 : level == 2 ? 112 : level == 3 ? 128 : level == 4 ? 192 : 256; }
static int js_tls_seen(int ok, X509_STORE_CTX *c) {
    if (ok && X509_STORE_CTX_get_error(c) == X509_V_OK) {
        SSL *s = (SSL *)X509_STORE_CTX_get_ex_data(c, SSL_get_ex_data_X509_STORE_CTX_idx()); X509 *x = X509_STORE_CTX_get_current_cert(c); int depth = X509_STORE_CTX_get_error_depth(c);
        int least = s ? js_level_bits((int64_t)(intptr_t)SSL_CTX_get_ex_data(SSL_get_SSL_CTX(s), js_level_idx)) : 112, why = 0;
        if (x && js_key_bits(x) < least) why = depth ? X509_V_ERR_CA_KEY_TOO_SMALL : X509_V_ERR_EE_KEY_TOO_SMALL;
        else if (x && !(X509_get_extension_flags(x) & EXFLAG_SS) && js_sum_bits(x) < least) why = X509_V_ERR_CA_MD_TOO_WEAK;
        if (why) X509_STORE_CTX_set_error(c, why);
    } else if (!ok && X509_STORE_CTX_get_error(c) == X509_V_ERR_UNABLE_TO_VERIFY_LEAF_SIGNATURE) {   // (the library looks no further here; OpenSSL still looks at the dates, and says what it found last)
        X509 *x = X509_STORE_CTX_get_current_cert(c); int why = !x ? 0 : X509_cmp_current_time(X509_get0_notAfter(x)) < 0 ? X509_V_ERR_CERT_HAS_EXPIRED : X509_cmp_current_time(X509_get0_notBefore(x)) > 0 ? X509_V_ERR_CERT_NOT_YET_VALID : 0;
        if (why) X509_STORE_CTX_set_error(c, why);
    }
    return 1;                                        // (what is wrong stays in c, and goes on into the connection)
}
static int js_tls_got_session(SSL *s, SSL_SESSION *x) {
    js_tls_more_ *m = js_more_of(s); if (!m || SSL_is_server(s)) return 0;
    if (m->session) SSL_SESSION_free(m->session);
    m->session = x; m->fresh = true; uint8_t *q = NULL; size_t n = 0;
    if (SSL_SESSION_to_bytes(x, &q, &n)) { uint8_t h[4] = {(uint8_t)(n >> 24), (uint8_t)(n >> 16), (uint8_t)(n >> 8), (uint8_t)n}; if (!(m->news = (uint8_t *)realloc(m->news, m->news_n + n + 4))) tern_oom(); memcpy(m->news + m->news_n, h, 4); memcpy(m->news + m->news_n + 4, q, n); m->news_n += n + 4; }
    OPENSSL_free(q); return 1;
}
static void js_tls_got_keys(const SSL *s, const char *line) {
    js_tls_more_ *m = js_more_of(s); if (!m || !(m->flags & JT_KEYS)) return; size_t n = strlen(line);
    if (!(m->keys = (char *)realloc(m->keys, m->keys_n + n + 1))) tern_oom(); memcpy(m->keys + m->keys_n, line, n); m->keys[m->keys_n + n] = 10; m->keys_n += n + 1; m->fresh = true;
}
static enum ssl_select_cert_result_t js_tls_hello(const SSL_CLIENT_HELLO *h) {
    js_tls_more_ *m = js_more_of(h->ssl); if (!m) return ssl_select_cert_success; const uint8_t *p; size_t n;
    if (!m->told) {
        const char *name = SSL_get_servername(h->ssl, TLSEXT_NAMETYPE_host_name); m->told = true; if (name) m->sni = strdup(name);
        if (SSL_early_callback_ctx_extension_get(h, TLSEXT_TYPE_application_layer_protocol_negotiation, &p, &n) && n > 2 && (size_t)(p[0] << 8 | p[1]) == n - 2) { if (!(m->alpn = (uint8_t *)malloc(n - 2))) tern_oom(); memcpy(m->alpn, p + 2, n - 2); m->alpn_n = (unsigned)(n - 2); }
        m->ocsp = SSL_early_callback_ctx_extension_get(h, TLSEXT_TYPE_status_request, &p, &n);
    }
    return m->flags & JT_PAUSE && !m->answered ? ssl_select_cert_retry : ssl_select_cert_success;
}
static int js_tls_choose(SSL *s, const unsigned char **out, unsigned char *n, const unsigned char *in, unsigned in_n, void *a) {
    js_tls_more_ *m = js_more_of(s); (void)a; if (!m) return SSL_TLSEXT_ERR_NOACK;
    if (m->pick) { if (m->pick < 0) return SSL_TLSEXT_ERR_ALERT_FATAL; for (unsigned i = 0; i < in_n; i += 1u + in[i]) if (i + 1 == (unsigned)m->pick) { *out = in + i + 1; *n = in[i]; return SSL_TLSEXT_ERR_OK; } return SSL_TLSEXT_ERR_ALERT_FATAL; }
    if (!m->mine_n) return SSL_TLSEXT_ERR_NOACK;
    for (unsigned i = 0; i < m->mine_n; i += 1u + m->mine[i]) for (unsigned j = 0; j < in_n; j += 1u + in[j])
        if (in[j] == m->mine[i] && i + 1 + in[j] <= m->mine_n && j + 1 + in[j] <= in_n && !memcmp(in + j + 1, m->mine + i + 1, in[j])) { *out = in + j + 1; *n = in[j]; return SSL_TLSEXT_ERR_OK; }
    return SSL_TLSEXT_ERR_ALERT_FATAL;
}
static int64_t js_ctx_new(int64_t least, int64_t most) {
    pthread_once(&js_tls_once, js_tls_init); ERR_clear_error();
    SSL_CTX *c = SSL_CTX_new(TLS_method()); if (!c) tern_oom();
    tern_tls_ctx_common(c); if (SSL_CTX_set_min_proto_version(c, (uint16_t)least) != 1 || SSL_CTX_set_max_proto_version(c, (uint16_t)most) != 1) { SSL_CTX_free(c); return js_tls_blame(); }
    SSL_CTX_set_session_cache_mode(c, SSL_SESS_CACHE_BOTH | SSL_SESS_CACHE_NO_INTERNAL); SSL_CTX_sess_set_new_cb(c, js_tls_got_session); SSL_CTX_set_select_certificate_cb(c, js_tls_hello); SSL_CTX_set_alpn_select_cb(c, js_tls_choose, NULL); SSL_CTX_set_keylog_callback(c, js_tls_got_keys);
    SSL_CTX_set_ex_data(c, js_level_idx, (void *)(intptr_t)2);     // (OpenSSL's, since 3.2)
    X509_STORE *none = X509_STORE_new(); if (!none) tern_oom(); SSL_CTX_set_cert_store(c, none);
    pthread_mutex_lock(&js_ctx_lock); int k = 0; while (k < js_ctx_n && js_ctxs[k].c) k++;
    if (k == js_ctx_n) { int n = js_ctx_n ? js_ctx_n * 2 : 8; if (!(js_ctxs = (js_ctx *)realloc(js_ctxs, (size_t)n * sizeof *js_ctxs))) tern_oom(); memset(js_ctxs + js_ctx_n, 0, (size_t)(n - js_ctx_n) * sizeof *js_ctxs); js_ctx_n = n; }
    js_ctxs[k] = (js_ctx){c, true}; pthread_mutex_unlock(&js_ctx_lock); return k + 1;
}
static void js_ctx_free(int64_t k) { SSL_CTX *c = NULL; pthread_mutex_lock(&js_ctx_lock); if (k > 0 && k <= js_ctx_n) { c = js_ctxs[k - 1].c; js_ctxs[k - 1].c = NULL; } pthread_mutex_unlock(&js_ctx_lock); if (c) SSL_CTX_free(c); }
static int js_ctx_pass(char *to, int size, int w, void *a) {
    const char *s = *(const char **)a; int64_t n = ((int64_t *)a)[1]; (void)w; if (n < 0 || n > size) return -1; memcpy(to, s, (size_t)n); return (int)n;
}
static int js_no_pass(char *to, int size, int w, void *a) { (void)to; (void)size; (void)w; (void)a; return -1; }
static X509_STORE *js_ctx_own(int64_t k, SSL_CTX *c, bool own) {     // its store, to be changed: not the shared one
    if (own) return SSL_CTX_get_cert_store(c);
    X509_STORE *s = X509_STORE_new(); if (!s) tern_oom(); pthread_mutex_lock(&js_roots_lock); js_roots_load(); js_store_fill(s); pthread_mutex_unlock(&js_roots_lock);
    SSL_CTX_set_cert_store(c, s); pthread_mutex_lock(&js_ctx_lock); js_ctxs[k - 1].own = true; pthread_mutex_unlock(&js_ctx_lock); return s;
}
static int js_ctx_leaf(SSL_CTX *c, X509 *x) {
    int least = js_level_bits((int64_t)(intptr_t)SSL_CTX_get_ex_data(c, js_level_idx));
    if (js_key_bits(x) < least) return js_tls_says("SSL routines", "ee key too small");
    if (!(X509_get_extension_flags(x) & EXFLAG_SS) && js_sum_bits(x) < least) return js_tls_says("SSL routines", "ca md too weak");
    if (SSL_CTX_use_certificate(c, x) != 1) return js_tls_blame();
    STACK_OF(X509) *l = (STACK_OF(X509) *)SSL_CTX_get_ex_data(c, js_leaves_idx); if (!l) { if (!(l = sk_X509_new_null())) tern_oom(); SSL_CTX_set_ex_data(c, js_leaves_idx, l); }
    X509_up_ref(x); sk_X509_push(l, x); return 1;
}
// There may be a certificate for each kind of key; the library compares a key with the last one set. A key without any is of no use, and no error (as in Node).
static int js_ctx_key(SSL_CTX *c, EVP_PKEY *k) {
    STACK_OF(X509) *l = (STACK_OF(X509) *)SSL_CTX_get_ex_data(c, js_leaves_idx); X509 *mine = NULL;
    for (size_t i = 0; l && i < sk_X509_num(l); i++) { EVP_PKEY *p = X509_get0_pubkey(sk_X509_value(l, i)); if (p && EVP_PKEY_id(p) == EVP_PKEY_id(k)) mine = sk_X509_value(l, i); }
    if (l && !mine) return 1;
    return ((!mine || SSL_CTX_use_certificate(c, mine) == 1) && SSL_CTX_use_PrivateKey(c, k) == 1) || js_tls_blame();
}
enum { JC_CA, JC_CERT, JC_KEY, JC_PFX, JC_CRL, JC_CIPHERS, JC_SUITES, JC_SIGALGS, JC_CURVES, JC_SID, JC_TICKETS, JC_TIMEOUT, JC_OPTIONS, JC_PARTIAL, JC_ROOTS, JC_LEVEL, JC_LEAST, JC_GET_TICKETS, JC_NAMES, JC_OWN, JC_ISSUER };
// 1: done; 0: js_tls_why says why not. b's length is -1 when there is none.
static int64_t js_ctx_set(int64_t k, int64_t what, const char *a, int64_t n, const char *b, int64_t nb) {
    js_ctx me; SSL_CTX *c = js_ctx_get(k, &me); int r = 1; if (!c) return js_tls_says("", "no such context"); ERR_clear_error(); js_to_n = 0;
    BIO *in = what <= JC_CRL ? BIO_new_mem_buf(a, (int)n) : NULL; X509 *x = NULL;
    switch (what) {
    case JC_CA: {
        X509_STORE *s = js_ctx_own(k, c, me.own); int had = 0;
        while ((x = PEM_read_bio_X509_AUX(in, NULL, js_no_pass, NULL))) { X509_STORE_add_cert(s, x); SSL_CTX_add_client_CA(c, x); X509_free(x); had++; ERR_clear_error(); }
        (void)had; ERR_clear_error(); break;                // (text without a certificate is nothing to believe: as in Node)
    }
    case JC_CERT: {
        if (!(x = PEM_read_bio_X509_AUX(in, NULL, js_no_pass, NULL))) { r = js_tls_blame(); break; }
        r = js_ctx_leaf(c, x); X509_free(x); if (!r) break; SSL_CTX_clear_chain_certs(c);
        while (r && (x = PEM_read_bio_X509(in, NULL, js_no_pass, NULL))) if (SSL_CTX_add0_chain_cert(c, x) != 1) { X509_free(x); r = js_tls_blame(); }
        if (r) { uint32_t e = ERR_peek_last_error(); if (e && !(ERR_GET_LIB(e) == ERR_LIB_PEM && ERR_GET_REASON(e) == PEM_R_NO_START_LINE)) r = js_tls_blame(); ERR_clear_error(); }
        break;
    }
    case JC_KEY: {
        int64_t pass[2] = {(int64_t)(intptr_t)b, nb}; EVP_PKEY *p = PEM_read_bio_PrivateKey(in, NULL, js_ctx_pass, pass);
        if (!p) { r = strstr(a, "-----BEGIN ENCRYPTED") || strstr(a, "Proc-Type: 4,ENCRYPTED") ? js_tls_says("Provider routines", "bad decrypt") : js_tls_says("DECODER routines", "unsupported"); break; } r = js_ctx_key(c, p); EVP_PKEY_free(p); break;
    }
    case JC_PFX: {
        PKCS12 *p = d2i_PKCS12_bio(in, NULL); if (!p) { r = js_tls_says("", "not enough data"); break; }
        char *pw = NULL; if (nb >= 0) { if (!(pw = (char *)malloc((size_t)nb + 1))) tern_oom(); memcpy(pw, b, (size_t)nb); pw[nb] = 0; }
        EVP_PKEY *key = NULL; STACK_OF(X509) *l = NULL;
        if (PKCS12_parse(p, pw, &key, &x, &l) != 1) { uint32_t e = ERR_peek_last_error(); r = ERR_GET_REASON(e) == PKCS8_R_INCORRECT_PASSWORD ? js_tls_says("", "mac verify failure") : js_tls_says("", "not enough data"); }
        else if (!key) r = js_tls_says("", "Unable to load private key from PFX data"); else if (!x) r = js_tls_says("", "Unable to load certificate from PFX data");
        else if ((r = js_ctx_leaf(c, x))) {
            SSL_CTX_clear_chain_certs(c); r = js_ctx_key(c, key);
            for (size_t i = 0; r && l && i < sk_X509_num(l); i++) { X509 *y = sk_X509_value(l, i); js_ctx now; SSL_CTX *d = js_ctx_get(k, &now); X509_STORE_add_cert(js_ctx_own(k, c, now.own), y); SSL_CTX_free(d); SSL_CTX_add_client_CA(c, y); SSL_CTX_add1_chain_cert(c, y); }
        }
        if (pw) { OPENSSL_cleanse(pw, (size_t)nb); free(pw); } EVP_PKEY_free(key); X509_free(x); if (l) sk_X509_pop_free(l, X509_free); PKCS12_free(p); break;
    }
    case JC_CRL: {
        X509_CRL *crl = PEM_read_bio_X509_CRL(in, NULL, js_no_pass, NULL); if (!crl) { r = js_tls_says("", "Failed to parse CRL"); break; }
        X509_STORE *s = js_ctx_own(k, c, me.own); X509_STORE_add_crl(s, crl); X509_STORE_set_flags(s, X509_V_FLAG_CRL_CHECK | X509_V_FLAG_CRL_CHECK_ALL); X509_CRL_free(crl); break;
    }
    case JC_CIPHERS: if (SSL_CTX_set_cipher_list(c, a) != 1) r = js_tls_blame(); break;
    case JC_SUITES: if (SSL_CTX_set_ciphersuites(c, a) != 1) r = js_tls_blame(); break;
    case JC_SIGALGS: if (SSL_CTX_set1_sigalgs_list(c, a) != 1) r = js_tls_blame(); break;
    case JC_CURVES: if (SSL_CTX_set1_groups_list(c, a) != 1) r = js_tls_blame(); break;
    case JC_SID: if (SSL_CTX_set_session_id_context(c, (const uint8_t *)a, (size_t)n) != 1) r = js_tls_blame(); break;
    case JC_TICKETS: if (SSL_CTX_set_tlsext_ticket_keys(c, a, (size_t)n) != 1) r = js_tls_blame(); break;
    case JC_GET_TICKETS: { uint8_t t[48]; if (SSL_CTX_get_tlsext_ticket_keys(c, t, 48) != 1) r = js_tls_blame(); else js_to_item(t, 48); break; }
    case JC_TIMEOUT: SSL_CTX_set_timeout(c, (uint32_t)atoll(a)); SSL_CTX_set_session_psk_dhe_timeout(c, (uint32_t)atoll(a)); break;
    case JC_OPTIONS: SSL_CTX_set_options(c, (uint32_t)atoll(a)); break;
    case JC_PARTIAL: { X509_STORE *s = js_ctx_own(k, c, me.own); X509_STORE_set_flags(s, X509_V_FLAG_PARTIAL_CHAIN); break; }
    case JC_ROOTS: { pthread_mutex_lock(&js_roots_lock); js_roots_load(); X509_STORE_up_ref(js_roots); SSL_CTX_set_cert_store(c, js_roots); pthread_mutex_unlock(&js_roots_lock); pthread_mutex_lock(&js_ctx_lock); js_ctxs[k - 1].own = false; pthread_mutex_unlock(&js_ctx_lock); break; }
    case JC_LEVEL: SSL_CTX_set_ex_data(c, js_level_idx, (void *)(intptr_t)atoll(a)); break;
    case JC_LEAST: if (SSL_CTX_set_min_proto_version(c, (uint16_t)atoll(a)) != 1) r = js_tls_blame(); break;
    case JC_NAMES: { STACK_OF(SSL_CIPHER) *l = SSL_CTX_get_ciphers(c); for (size_t i = 0; i < sk_SSL_CIPHER_num(l); i++) js_to_text(SSL_CIPHER_get_name(sk_SSL_CIPHER_value(l, i))); break; }
    case JC_OWN: { X509 *y = SSL_CTX_get0_certificate(c); if (y) js_to_cert(y); break; }
    case JC_ISSUER: { X509 *y = SSL_CTX_get0_certificate(c), *up = NULL; STACK_OF(X509) *l = NULL; SSL_CTX_get0_chain_certs(c, &l); for (size_t i = 0; y && l && i < sk_X509_num(l); i++) if (X509_check_issued(sk_X509_value(l, i), y) == X509_V_OK) { js_to_cert(sk_X509_value(l, i)); y = NULL; } X509_STORE_CTX *z = X509_STORE_CTX_new(); if (!z) tern_oom(); if (y && X509_STORE_CTX_init(z, SSL_CTX_get_cert_store(c), NULL, NULL) == 1 && X509_STORE_CTX_get1_issuer(&up, z, y) == 1) { js_to_cert(up); X509_free(up); } X509_STORE_CTX_free(z); ERR_clear_error(); break; }
    default: r = js_tls_says("", "?");
    }
    BIO_free(in); SSL_CTX_free(c); return r;
}

// ---- a connection. It is in the runtime's table from the start, so closing the socket frees it.
static int64_t js_tls_begin(int64_t fd, int64_t ctx, int64_t flags, const char *host, int64_t nh, const char *alpn, int64_t na, const char *old, int64_t no, const char *early, int64_t ne) {
    SSL_CTX *c = js_ctx_get(ctx, NULL); if (!c) return js_tls_says("", "no such context"); ERR_clear_error(); if (tern_tls_has((int)fd)) { SSL_CTX_free(c); return js_tls_says("", "TLS is there already"); }
    SSL *s = SSL_new(c); SSL_CTX_free(c); js_tls_more_ *m = (js_tls_more_ *)calloc(1, sizeof *m); if (!s || !m) tern_oom(); m->flags = (int)flags; SSL_set_ex_data(s, js_tls_idx, m);
    bool server = (flags & JT_SERVER) != 0;
    SSL_set_verify(s, !server || flags & JT_ASK ? SSL_VERIFY_PEER | (server && flags & JT_MUST ? SSL_VERIFY_FAIL_IF_NO_PEER_CERT : 0) : SSL_VERIFY_NONE, js_tls_seen);
    if (server) SSL_set_accept_state(s); else SSL_set_connect_state(s);
    if (!server && nh && SSL_set_tlsext_host_name(s, host) != 1) { SSL_free(s); return js_tls_blame(); }
    if (na && server) { if (!(m->mine = (uint8_t *)malloc((size_t)na))) tern_oom(); memcpy(m->mine, alpn, (size_t)na); m->mine_n = (unsigned)na; }
    else if (na && SSL_set_alpn_protos(s, (const uint8_t *)alpn, (unsigned)na) != 0) { SSL_free(s); return js_tls_blame(); }
    if (!server && flags & JT_OCSP) SSL_enable_ocsp_stapling(s);
    if (no) { SSL_SESSION *x = SSL_SESSION_from_bytes((const uint8_t *)old, (size_t)no, SSL_get_SSL_CTX(s)); if (x) { SSL_set_session(s, x); SSL_SESSION_free(x); } ERR_clear_error(); }     // (one that is no good is not used)
    tern_tls_conn *t = tern_tls_attach((int)fd, s);
    if (ne) { if (!(t->rb = (char *)malloc((size_t)ne))) tern_oom(); memcpy(t->rb, early, (size_t)ne); t->rpos = 0; t->rlen = (uint32_t)ne; }     // (what was read before anybody knew it was TLS)
    tern_tls_set((int)fd, t); return 1;
}
// 1: done, 2: the hello is there and JavaScript is asked, 0: failed.
static int64_t js_tls_step(int64_t fd) {
    tern_tls_conn *t = tern_tls_get((int)fd); if (!t) return js_tls_says("system", "ECONNRESET");
    for (;;) {
        ERR_clear_error(); errno = 0; int r = SSL_do_handshake(t->ssl); if (r == 1) return 1;
        int e = SSL_get_error(t->ssl, r), en = errno;
        if (e == SSL_ERROR_PENDING_CERTIFICATE) return 2;
        if (e == SSL_ERROR_WANT_READ || e == SSL_ERROR_WANT_WRITE) { while (!tern_fd_wait((int)fd, e == SSL_ERROR_WANT_WRITE, 3600000)) if (tern_fd_closing(tern_fdst((int)fd))) return js_tls_says("system", "ECONNRESET"); if (tern_fd_closing(tern_fdst((int)fd))) return js_tls_says("system", "ECONNRESET"); continue; }
        t->broken = true;
        if (e == SSL_ERROR_SYSCALL && !ERR_peek_error()) return en ? js_tls_says("system", en == EPIPE ? "EPIPE" : "ECONNRESET") : js_tls_says("end", "");
        return js_tls_blame();
    }
}
// JavaScript's answer: another context (0: the same), where in the client's list the protocol is (from 1; -1: none of them
// will do), and what is known of the certificate's revocation.
static int64_t js_tls_answer(int64_t fd, int64_t ctx, int64_t pick, const char *ocsp, int64_t n) {
    tern_tls_conn *t = tern_tls_get((int)fd); js_tls_more_ *m = t ? js_more_of(t->ssl) : NULL; if (!m) return 0; m->answered = true; m->pick = (int)pick;
    if (ctx) { SSL_CTX *c = js_ctx_get(ctx, NULL); if (!c) return 0; SSL_set_SSL_CTX(t->ssl, c); if (m->flags & JT_ASK) { SSL_set1_verify_cert_store(t->ssl, SSL_CTX_get_cert_store(c)); SSL_set_client_CA_list(t->ssl, SSL_dup_CA_list(SSL_CTX_get_client_CA_list(c))); } SSL_CTX_free(c); }
    if (n) SSL_set_ocsp_response(t->ssl, (const uint8_t *)ocsp, (size_t)n);
    return 1;
}

static bool js_has(STACK_OF(X509) *l, X509 *x) { for (size_t i = 0; i < sk_X509_num(l); i++) if (!X509_cmp(sk_X509_value(l, i), x)) return true; return false; }
static void js_tls_chain(SSL *s, bool whole) {       // the other side's certificate, and with `whole` who signed whom, up to one that is known
    STACK_OF(X509) *sent = SSL_get_peer_full_cert_chain(s), *l = sk_X509_new_null(); if (!l) tern_oom(); if (!sent || !sk_X509_num(sent)) { sk_X509_free(l); return; }
    X509 *at = sk_X509_value(sent, 0); X509_up_ref(at); sk_X509_push(l, at); js_to_cert(at);
    while (whole && X509_check_issued(at, at) != X509_V_OK) {
        X509 *up = NULL; for (size_t i = 1; i < sk_X509_num(sent) && !up; i++) { X509 *x = sk_X509_value(sent, i); if (X509_check_issued(x, at) == X509_V_OK && !js_has(l, x)) { up = x; X509_up_ref(x); } }
        if (!up) { X509_STORE_CTX *c = X509_STORE_CTX_new(); if (!c) tern_oom(); if (X509_STORE_CTX_init(c, SSL_CTX_get_cert_store(SSL_get_SSL_CTX(s)), NULL, NULL) != 1 || X509_STORE_CTX_get1_issuer(&up, c, at) != 1) up = NULL; X509_STORE_CTX_free(c); if (up && js_has(l, up)) { X509_free(up); up = NULL; } }
        if (!up) break; sk_X509_push(l, up); js_to_cert(up); at = up;
    }
    sk_X509_pop_free(l, X509_free); ERR_clear_error();
}
static int64_t js_tls_verdict(SSL *s) {
    X509 *x = SSL_get_peer_certificate(s); if (x) { X509_free(x); return SSL_get_verify_result(s); }
    return SSL_session_reused(s) && SSL_version(s) == TLS1_3_VERSION ? X509_V_OK : X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT;     // (as Node says it)
}
enum { JG_INFO, JG_PEER, JG_CHAIN, JG_OWN, JG_SESSION, JG_TICKET, JG_FINISHED, JG_PEER_FINISHED, JG_OCSP, JG_KEYS, JG_HELLO, JG_EXPORT, JG_FRAGMENT, JG_NEWS, JG_NAME, JG_OLD, JG_NAMES };
// What is asked of a connection, as a list; -1: there is none.
static int64_t js_tls_get(int64_t fd, int64_t what, int64_t n, const char *a, int64_t na, const char *b, int64_t nb) {
    tern_tls_conn *t = tern_tls_get((int)fd); js_to_n = 0; if (!t) return -1; tern_alock(&t->lock); SSL *s = t->ssl; js_tls_more_ *m = js_more_of(s); const uint8_t *p = NULL; unsigned k = 0; size_t z = 0; uint8_t few[256]; int64_t r = 0; ERR_clear_error();
    if (!m) r = -1;
    else switch (what) {
    case JG_INFO: {
        const SSL_CIPHER *c = SSL_get_current_cipher(s); uint16_t g = SSL_get_group_id(s); SSL_get0_alpn_selected(s, &p, &k); const char *name = SSL_is_server(s) ? m->sni : SSL_get_servername(s, TLSEXT_NAMETYPE_host_name); int v = SSL_version(s);
        js_to_text(v == TLS1_VERSION ? "TLSv1" : SSL_get_version(s)); js_to_item(p, k); js_to_text(name); js_to_text(c ? SSL_CIPHER_get_name(c) : ""); js_to_text(c ? SSL_CIPHER_standard_name(c) : ""); js_to_text(c ? SSL_CIPHER_get_version(c) : "");
        js_to_num(SSL_session_reused(s)); js_to_num(js_tls_verdict(s)); js_to_text(g ? SSL_get_group_name(g) : ""); js_to_num(c && SSL_CIPHER_get_kx_nid(c) == NID_kx_rsa ? 0 : g); break;
    }
    case JG_PEER: case JG_CHAIN: js_tls_chain(s, what == JG_CHAIN); break;
    case JG_NAMES: {                                 // the host names in its certificate, plain ones only (the rest is for JavaScript to read)
        X509 *x = SSL_get_peer_certificate(s); GENERAL_NAMES *l = x ? (GENERAL_NAMES *)X509_get_ext_d2i(x, NID_subject_alt_name, NULL, NULL) : NULL;
        for (size_t i = 0; l && i < sk_GENERAL_NAME_num(l); i++) { GENERAL_NAME *g = sk_GENERAL_NAME_value(l, i); if (g->type != GEN_DNS) continue; const uint8_t *q = ASN1_STRING_get0_data(g->d.dNSName); int len = ASN1_STRING_length(g->d.dNSName), j = 0; while (j < len && (q[j] == '.' || q[j] == '-' || q[j] == '*' || q[j] == '_' || (q[j] >= '0' && q[j] <= '9') || (q[j] >= 'a' && q[j] <= 'z') || (q[j] >= 'A' && q[j] <= 'Z'))) j++; if (len && j == len) js_to_item(q, (size_t)len); }
        GENERAL_NAMES_free(l); X509_free(x); break;
    }
    case JG_OWN: { X509 *x = SSL_get_certificate(s); if (x) js_to_cert(x); break; }
    case JG_SESSION: { SSL_SESSION *x = m->session ? m->session : SSL_get_session(s); uint8_t *q = NULL; if (x && SSL_SESSION_to_bytes(x, &q, &z)) js_to_item(q, z); OPENSSL_free(q); break; }
    case JG_NEWS: js_to_add(m->news, m->news_n); m->news_n = 0; m->fresh = m->keys_n != 0; break;
    case JG_TICKET: { SSL_SESSION *x = m->session ? m->session : SSL_get_session(s); if (x && SSL_SESSION_has_ticket(x)) { SSL_SESSION_get0_ticket(x, &p, &z); js_to_item(p, z); } break; }
    case JG_FINISHED: case JG_PEER_FINISHED: z = what == JG_FINISHED ? SSL_get_finished(s, few, sizeof few) : SSL_get_peer_finished(s, few, sizeof few); if (z) js_to_item(few, z < sizeof few ? z : sizeof few); break;
    case JG_OCSP: SSL_get0_ocsp_response(s, &p, &z); if (z) js_to_item(p, z); break;
    case JG_KEYS: js_to_item(m->keys, m->keys_n); m->keys_n = 0; m->fresh = m->news_n != 0; break;
    case JG_HELLO: js_to_text(m->sni); js_to_item(m->alpn, m->alpn_n); js_to_num(m->ocsp); break;
    case JG_EXPORT: { uint8_t *q = (uint8_t *)malloc((size_t)n + 1); if (!q) tern_oom(); if (SSL_export_keying_material(s, q, (size_t)n, a, (size_t)na, (const uint8_t *)b, nb < 0 ? 0 : (size_t)nb, nb >= 0) == 1) js_to_item(q, (size_t)n); else { js_tls_blame(); r = -1; } OPENSSL_cleanse(q, (size_t)n); free(q); break; }
    case JG_FRAGMENT: js_to_num(SSL_set_max_send_fragment(s, (size_t)n)); break;
    case JG_NAME: if (SSL_set_tlsext_host_name(s, a) != 1) r = -1; break;
    case JG_OLD: { SSL_SESSION *x = SSL_SESSION_from_bytes((const uint8_t *)a, (size_t)na, SSL_get_SSL_CTX(s)); if (x) { SSL_set_session(s, x); SSL_SESSION_free(x); } break; }
    default: r = -1;
    }
    ERR_clear_error(); tern_aunlock(&t->lock);
    return r < 0 ? -1 : (int64_t)js_to_n;
}
static int64_t js_to_len(void) { return (int64_t)js_to_n; }
static int64_t js_tls_fresh(int64_t fd) { tern_tls_conn *t = tern_tls_get((int)fd); js_tls_more_ *m = t ? js_more_of(t->ssl) : NULL; return m && m->fresh; }

// ---- reading and writing for the loop, which never waits here: what the system's own calls would give, or minus the
// reason; -4096: the reason is the library's (js_tls_why). (Whether the socket is empty has to be found out by this very
// call: that an earlier one left it empty says nothing once the poller has told of more, and it tells only once.)
static int64_t js_tls_recv(int64_t fd, void *p, int64_t n) {
    tern_tls_conn *t = tern_tls_get((int)fd);
    if (!t) return -EBADF;
    t->short_read = false; t->drained = false; if (t->eof) return 0;
    int64_t got = 0;
    while (got < n) {
        tern_alock(&t->lock); ERR_clear_error(); errno = 0;
        int r = SSL_read(t->ssl, (char *)p + got, (int)(n - got)), e = r > 0 ? 0 : SSL_get_error(t->ssl, r), en = errno;
        if (r > 0) { got += r; bool dry = got < n && t->short_read && t->rpos == t->rlen && !SSL_has_pending(t->ssl); tern_aunlock(&t->lock); if (dry) break; continue; }
        bool told = e == SSL_ERROR_SSL; if (told && !got) js_tls_blame(); ERR_clear_error(); tern_aunlock(&t->lock);
        if (e == SSL_ERROR_WANT_READ || e == SSL_ERROR_WANT_WRITE) return got ? got : -EAGAIN;     // (what is still to be written goes with the next)
        if (told && got) return got;                 // (the next read finds it again)
        t->eof = true; if (e != SSL_ERROR_ZERO_RETURN) t->broken = true;
        return got ? got : told ? -4096 : en && e == SSL_ERROR_SYSCALL ? -en : 0;
    }
    return got;
}
static int64_t js_tls_send(int64_t fd, const char *s, int64_t n) {
    int64_t at = 0;
    while (at < n && tern_tls_has((int)fd)) { ssize_t r = tern_tls_write((int)fd, s + at, (size_t)(n - at)); if (r <= 0) break; at += r; }
    return at;
}
static int64_t js_tls_more(int64_t fd) { tern_tls_conn *t = tern_tls_get((int)fd); return t && (t->eof || tern_tls_pending((int)fd)); }   // another read has an answer already
static void js_tls_bye(int64_t fd) { tern_tls_conn *t = tern_tls_get((int)fd); if (!t || t->broken) return; tern_alock(&t->lock); if (!SSL_in_init(t->ssl)) SSL_shutdown(t->ssl); ERR_clear_error(); tern_aunlock(&t->lock); }     // nothing more will be written

// ---- two ends of a socket, for TLS over what isn't one
#ifdef _WIN32
static int64_t js_pair(int64_t which) { (void)which; return -1; }
#else
JS_KEPT int js_two[2];
static int64_t js_pair(int64_t which) { if (which) return js_two[1]; if (socketpair(AF_UNIX, SOCK_STREAM, 0, js_two)) return -1; for (int i = 0; i < 2; i++) { fcntl(js_two[i], F_SETFD, FD_CLOEXEC); fcntl(js_two[i], F_SETFL, O_NONBLOCK); } return js_two[0]; }
#endif

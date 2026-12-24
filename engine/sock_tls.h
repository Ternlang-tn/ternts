// A TLS connection that believes only the certificates given for it (the option `ca`), not the system's: the runtime
// has one set for all connections (tls.trust adds to that), and resumes sessions by host alone, so neither serves here.
#include <openssl/pem.h>

// Reading and writing for the loop, which never waits here: what the system's own calls would give, or minus the reason.
// (Whether the socket is empty has to be found out by this very call: that an earlier one left it empty says nothing
// once the poller has told of more, and it tells only once.)
static int64_t js_tls_recv(int64_t fd, void *p, int64_t n) {
    tern_tls_conn *t = tern_tls_get((int)fd);
    if (!t) return -EBADF;
    t->short_read = false; errno = 0;
    ssize_t r = tern_tls_read((int)fd, p, (size_t)n);
    return r < 0 ? -(errno ? errno : EIO) : r;
}
static int64_t js_tls_send(int64_t fd, const char *s, int64_t n) {
    int64_t at = 0;
    while (at < n && tern_tls_has((int)fd)) { ssize_t r = tern_tls_write((int)fd, s + at, (size_t)(n - at)); if (r <= 0) break; at += r; }
    return at;
}
static int64_t js_tls_more(int64_t fd) { tern_tls_conn *t = tern_tls_get((int)fd); return t && (t->eof || tern_tls_pending((int)fd)); }   // another read has an answer already

static int64_t js_tls(int64_t fd, const char *host, const char *ca, int64_t n) {
    pthread_once(&tern_tls_client_once, tern_tls_client_init);
    ERR_clear_error();
    X509_STORE *store = X509_STORE_new();
    BIO *in = BIO_new_mem_buf(ca, (int)n);
    SSL *s = SSL_new(tern_tls_client_ctx[0]);
    if (!store || !in || !s) tern_oom();
    for (X509 *x; (x = PEM_read_bio_X509(in, NULL, NULL, NULL)); X509_free(x)) X509_STORE_add_cert(store, x);
    ERR_clear_error();                       // (reading ends with an error; without certificates nothing is believed)
    BIO_free(in);
    SSL_set1_verify_cert_store(s, store);
    X509_STORE_free(store);
    if (strchr(host, ':') || strspn(host, "0123456789.") == strlen(host)) X509_VERIFY_PARAM_set1_ip_asc(SSL_get0_param(s), host);
    else { SSL_set_tlsext_host_name(s, host); SSL_set1_host(s, host); }
    tern_tls_conn *t = tern_tls_attach((int)fd, s);
    if (!tern_tls_handshake((int)fd, s, true, 30000)) { SSL_free(s); tern_tls_free_conn(t); return 0; }
    tern_tls_set((int)fd, t);
    return 1;
}

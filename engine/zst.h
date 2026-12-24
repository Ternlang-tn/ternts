// zstd's streams (runtime/vendor/zstd, which std's compress uses for whole strings), for js/zstd.tn.
#include <stdint.h>
#include <string.h>
#include <zstd.h>
#include <zstd_errors.h>

static int64_t js_zstd_new(int64_t pack) { return (int64_t)(pack ? (void *)ZSTD_createCCtx() : (void *)ZSTD_createDCtx()); }
static void js_zstd_free(int64_t h, int64_t pack) { if (pack) ZSTD_freeCCtx((ZSTD_CCtx *)h); else ZSTD_freeDCtx((ZSTD_DCtx *)h); }
static int64_t js_zstd_set(int64_t h, int64_t pack, int64_t key, int64_t value) {
    size_t r = pack ? ZSTD_CCtx_setParameter((ZSTD_CCtx *)h, (ZSTD_cParameter)key, (int)value) : ZSTD_DCtx_setParameter((ZSTD_DCtx *)h, (ZSTD_dParameter)key, (int)value);
    return ZSTD_isError(r) ? ZSTD_getErrorCode(r) : 0;
}
static int64_t js_zstd_size(int64_t h, int64_t n) { size_t r = ZSTD_CCtx_setPledgedSrcSize((ZSTD_CCtx *)h, (unsigned long long)n); return ZSTD_isError(r) ? ZSTD_getErrorCode(r) : 0; }
static int64_t js_zstd_dict(int64_t h, int64_t pack, const char *d, int64_t n) {
    size_t r = pack ? ZSTD_CCtx_loadDictionary((ZSTD_CCtx *)h, d, (size_t)n) : ZSTD_DCtx_loadDictionary((ZSTD_DCtx *)h, d, (size_t)n);
    return ZSTD_isError(r) ? ZSTD_getErrorCode(r) : 0;
}
// A step: from in[at..n] to out[0..cap]. now[0] is how far it has read, now[1] what it wrote, now[2] zstd's answer: 0 when a
// frame (or what a flush asked for) is all there. Gives the reason it failed, or 0.
static int64_t js_zstd_run(int64_t h, int64_t pack, const char *in, int64_t at, int64_t n, uint8_t *out, int64_t cap, int64_t op, int64_t *now) {
    ZSTD_inBuffer i = { in, (size_t)n, (size_t)at };
    ZSTD_outBuffer o = { out, (size_t)cap, 0 };
    size_t r = pack ? ZSTD_compressStream2((ZSTD_CCtx *)h, &o, &i, (ZSTD_EndDirective)op) : ZSTD_decompressStream((ZSTD_DCtx *)h, &o, &i);
    now[0] = (int64_t)i.pos; now[1] = (int64_t)o.pos;
    if (ZSTD_isError(r)) return ZSTD_getErrorCode(r);
    now[2] = (int64_t)r;
    return 0;
}
static int64_t js_zstd_why_len(int64_t code) { return (int64_t)strlen(ZSTD_getErrorString((ZSTD_ErrorCode)code)); }
static void *js_zstd_why(int64_t code) { return (void *)ZSTD_getErrorString((ZSTD_ErrorCode)code); }

// WebAssembly: what wasm.tn and wasm_run.tn need of the machine. An address is a number there. Nothing here checks one:
// the validator has made sure of registers and indices, and wasm_run.tn compares every address in a memory with its size.
#ifndef JS_WASM_H
#define JS_WASM_H
#include "unix.h"
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#define WF static inline __attribute__((always_inline))
#define WP(t, p) (*(t *)(intptr_t)(p))
WF int64_t w_get(int64_t p) { return WP(int64_t, p); }
WF void w_put(int64_t p, int64_t v) { WP(int64_t, p) = v; }
WF double w_dbl(int64_t p) { return WP(double, p); }
WF void w_dput(int64_t p, double v) { WP(double, p) = v; }
WF int64_t w_s32(int64_t x) { return (int32_t)x; }
#define LOAD(name, t) WF int64_t name(int64_t p) { t v; memcpy(&v, (void *)(intptr_t)p, sizeof v); return (int64_t)v; }
LOAD(w_l8u, uint8_t) LOAD(w_l8s, int8_t) LOAD(w_l16u, uint16_t) LOAD(w_l16s, int16_t) LOAD(w_l32u, uint32_t) LOAD(w_l32s, int32_t) LOAD(w_l64, int64_t)
#define STORE(name, t) WF void name(int64_t p, int64_t x) { t v = (t)x; memcpy((void *)(intptr_t)p, &v, sizeof v); }
STORE(w_s8, uint8_t) STORE(w_s16, uint16_t) STORE(w_st32, uint32_t) STORE(w_s64, uint64_t)

WF int64_t w_clz32(int64_t x) { return (uint32_t)x ? __builtin_clz((uint32_t)x) : 32; }
WF int64_t w_ctz32(int64_t x) { return (uint32_t)x ? __builtin_ctz((uint32_t)x) : 32; }
WF int64_t w_clz64(int64_t x) { return x ? __builtin_clzll((uint64_t)x) : 64; }
WF int64_t w_ctz64(int64_t x) { return x ? __builtin_ctzll((uint64_t)x) : 64; }
WF int64_t w_pop(int64_t x) { return __builtin_popcountll((uint64_t)x); }
WF int64_t w_rotl32(int64_t x, int64_t n) { uint32_t v = (uint32_t)x; n &= 31; return (uint32_t)(v << n | v >> (-n & 31)); }
WF int64_t w_rotl64(int64_t x, int64_t n) { uint64_t v = (uint64_t)x; n &= 63; return (int64_t)(v << n | v >> (-n & 63)); }
WF int64_t w_divu64(int64_t a, int64_t b) { return (int64_t)((uint64_t)a / (uint64_t)b); }
WF int64_t w_remu64(int64_t a, int64_t b) { return (int64_t)((uint64_t)a % (uint64_t)b); }
WF bool w_ltu(int64_t a, int64_t b) { return (uint64_t)a < (uint64_t)b; }

// Floats. A register has an f32's bits in its low half, and zeros above.
WF float wf_(int64_t x) { union { uint32_t i; float f; } u = { .i = (uint32_t)x }; return u.f; }
WF int64_t wb_(float f) { union { float f; uint32_t i; } u = { .f = f }; return u.i; }
WF double wd_(int64_t x) { union { int64_t i; double f; } u = { .i = x }; return u.f; }
WF int64_t we_(double f) { union { double f; int64_t i; } u = { .f = f }; return u.i; }
#define F2(name, x) WF int64_t name(int64_t p, int64_t q) { float a = wf_(p), b = wf_(q); return x; }
F2(w_fadd, wb_(a + b)) F2(w_fsub, wb_(a - b)) F2(w_fmul, wb_(a * b)) F2(w_fdiv, wb_(a / b)) F2(w_feq, a == b) F2(w_flt, a < b) F2(w_fle, a <= b)
F2(w_fmin, wb_(a != a || b != b ? a + b : a < b ? a : b < a ? b : signbit(a) ? a : b)) F2(w_fmax, wb_(a != a || b != b ? a + b : a > b ? a : b > a ? b : signbit(a) ? b : a))
#define D2(name, x) WF int64_t name(int64_t p, int64_t q) { double a = wd_(p), b = wd_(q); return x; }
D2(w_dmin, we_(a != a || b != b ? a + b : a < b ? a : b < a ? b : signbit(a) ? a : b)) D2(w_dmax, we_(a != a || b != b ? a + b : a > b ? a : b > a ? b : signbit(a) ? b : a))
// ceil, floor, trunc, nearest, sqrt: a NaN comes out quiet
WF int64_t w_fun32(int64_t op, int64_t x) { float a = wf_(x); if (a != a) return wb_(a + a); return wb_(op == 0 ? ceilf(a) : op == 1 ? floorf(a) : op == 2 ? truncf(a) : op == 3 ? rintf(a) : sqrtf(a)); }
WF int64_t w_fun64(int64_t op, int64_t x) { double a = wd_(x); if (a != a) return we_(a + a); return we_(op == 0 ? ceil(a) : op == 1 ? floor(a) : op == 2 ? trunc(a) : op == 3 ? rint(a) : sqrt(a)); }

WF double w_ddiv(double a, double b) { return a / b; }
WF int64_t w_demote(int64_t x) { return wb_((float)wd_(x)); }
WF int64_t w_promote(int64_t x) { return we_((double)wf_(x)); }
WF double w_f32(int64_t x) { return (double)wf_(x); }
WF int64_t w_to_f32(double x) { return wb_((float)x); }
WF int64_t w_f32_of(int64_t x) { return wb_((float)x); }
WF int64_t w_f32_ofu(int64_t x) { return wb_((float)(uint64_t)x); }
WF int64_t w_f64_ofu(int64_t x) { return we_((double)(uint64_t)x); }
// To whole numbers. Every f32 is a double, exactly. 0: it is one of that kind; else the trap: 1 it is no number, 2 it's too large.
WF int64_t w_fits(int64_t kind, double x) {        // i32 s, u, i64 s, u
    if (x != x) return 1;
    return (kind == 0 ? x > -2147483649.0 && x < 2147483648.0 : kind == 1 ? x > -1.0 && x < 4294967296.0 : kind == 2 ? x >= -9223372036854775808.0 && x < 9223372036854775808.0 : x > -1.0 && x < 18446744073709551616.0) ? 0 : 2;
}
WF int64_t w_whole(int64_t kind, double x) { return kind == 0 ? (int64_t)(uint32_t)(int32_t)x : kind == 1 ? (int64_t)(uint32_t)x : kind == 2 ? (int64_t)x : (int64_t)(uint64_t)x; }
WF int64_t w_sat(int64_t kind, double x) {
    int64_t f = w_fits(kind, x);
    if (f == 0) return w_whole(kind, x);
    if (f == 1) return 0;
    return kind == 0 ? (x < 0 ? 0x80000000LL : 0x7fffffffLL) : kind == 1 ? (x < 0 ? 0 : 0xffffffffLL) : kind == 2 ? (x < 0 ? INT64_MIN : INT64_MAX) : (x < 0 ? 0 : -1);
}

// Memory for instances, code and the registers of calls.
static inline int64_t w_new(int64_t n) { return (int64_t)(intptr_t)calloc((size_t)(n > 0 ? n : 8), 1); }
static inline int64_t w_more(int64_t p, int64_t n, int64_t to) { char *q = realloc((void *)(intptr_t)p, (size_t)to); if (q && to > n) memset(q + n, 0, (size_t)(to - n)); return (int64_t)(intptr_t)q; }
static inline void w_free(int64_t p) { free((void *)(intptr_t)p); }
WF void w_zero(int64_t p, int64_t n) { memset((void *)(intptr_t)p, 0, (size_t)n); }
static inline void w_fill(int64_t p, int64_t v, int64_t n) { memset((void *)(intptr_t)p, (int)v, (size_t)n); }
static inline void w_move(int64_t to, int64_t from, int64_t n) { memmove((void *)(intptr_t)to, (void *)(intptr_t)from, (size_t)n); }
static inline void w_words(int64_t to, const int64_t *xs, int64_t n) { memcpy((void *)(intptr_t)to, xs, (size_t)n * 8); }
static inline void w_text(int64_t to, const char *s, int64_t from, int64_t n) { memcpy((void *)(intptr_t)to, s + from, (size_t)n); }
static inline int64_t w_address(uint8_t *chars, int64_t at) { return (int64_t)(intptr_t)(chars + at); }
// Pages of a memory that nobody has any more, as new ones: zeros that take no room.
#if !defined(_WIN32) && !defined(__wasm__)
#include <sys/mman.h>
#endif
static inline void w_release(uint8_t *chars, int64_t at, int64_t n) {
#if !defined(_WIN32) && !defined(__wasm__)
    if (n > 0 && ((uintptr_t)(chars + at) & 16383) == 0 && (n & 16383) == 0 && mmap(chars + at, (size_t)n, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_FIXED | MAP_NORESERVE, -1, 0) != MAP_FAILED) return;
#endif
    memset(chars + at, 0, (size_t)n);
}
// A copy that takes only what isn't 0, and putting it back where something changed; how many bytes there are up to the last that isn't 0.
WF int64_t w_copy(int64_t from, int64_t n) {
    static const char none[16384];
    char *to = calloc((size_t)(n > 0 ? n : 8), 1), *f = (char *)(intptr_t)from;
    for (int64_t i = 0; to && i < n; i += 16384) if (memcmp(f + i, none, 16384)) memcpy(to + i, f + i, 16384);
    return (int64_t)(intptr_t)to;
}
WF void w_back(int64_t to, int64_t from, int64_t n) {
    char *t = (char *)(intptr_t)to, *f = (char *)(intptr_t)from;
    for (int64_t i = 0; i < n; i += 16384) if (memcmp(t + i, f + i, 16384)) memcpy(t + i, f + i, 16384);
}
WF int64_t w_last(int64_t p, int64_t n) {
    const char *c = (const char *)(intptr_t)p;
    while (n > 0 && c[n - 1] == 0) n--;
    return n;
}
static inline void *w_ptr(int64_t p) { return (void *)(intptr_t)p; }
#endif

// WebAssembly's vector operations, 16 bytes at a time, for wasm_run.tn. Plain loops over lanes, which the compiler makes
// into the machine's own vector instructions. The validator has made sure of registers and lanes.
#ifndef JS_WASM_VEC_H
#define JS_WASM_VEC_H
#include "wasm.h"
typedef union { int8_t b[16]; uint8_t B[16]; int16_t h[8]; uint16_t H[8]; int32_t w[4]; uint32_t W[4]; int64_t d[2]; uint64_t D[2]; float f[4]; double g[2]; } wv;
static inline wv wv_get(int64_t p) { wv v; memcpy(&v, (void *)(intptr_t)p, 16); return v; }
static inline void wv_put(int64_t p, wv v) { memcpy((void *)(intptr_t)p, &v, 16); }
WF void w_get2(int64_t a, int64_t b) { wv v = wv_get(b); wv_put(a, v); }
#define EACH(n, x) for (int i = 0; i < n; i++) { x; } break;
#define SIGNED(v, lo, hi) ((v) < (lo) ? (lo) : (v) > (hi) ? (hi) : (v))
#define COMPARE(at, S, U, n) \
    case at: EACH(n, r.S[i] = -(x.S[i] == y.S[i])) case at + 1: EACH(n, r.S[i] = -(x.S[i] != y.S[i])) \
    case at + 2: EACH(n, r.S[i] = -(x.S[i] < y.S[i])) case at + 3: EACH(n, r.S[i] = -(x.U[i] < y.U[i])) \
    case at + 4: EACH(n, r.S[i] = -(x.S[i] > y.S[i])) case at + 5: EACH(n, r.S[i] = -(x.U[i] > y.U[i])) \
    case at + 6: EACH(n, r.S[i] = -(x.S[i] <= y.S[i])) case at + 7: EACH(n, r.S[i] = -(x.U[i] <= y.U[i])) \
    case at + 8: EACH(n, r.S[i] = -(x.S[i] >= y.S[i])) case at + 9: EACH(n, r.S[i] = -(x.U[i] >= y.U[i]))
#define FCOMPARE(at, F, S, n) \
    case at: EACH(n, r.S[i] = -(x.F[i] == y.F[i])) case at + 1: EACH(n, r.S[i] = -(x.F[i] != y.F[i])) case at + 2: EACH(n, r.S[i] = -(x.F[i] < y.F[i])) \
    case at + 3: EACH(n, r.S[i] = -(x.F[i] > y.F[i])) case at + 4: EACH(n, r.S[i] = -(x.F[i] <= y.F[i])) case at + 5: EACH(n, r.S[i] = -(x.F[i] >= y.F[i]))
#define MINMAX(at, S, U, n) \
    case at: EACH(n, r.S[i] = x.S[i] < y.S[i] ? x.S[i] : y.S[i]) case at + 1: EACH(n, r.U[i] = x.U[i] < y.U[i] ? x.U[i] : y.U[i]) \
    case at + 2: EACH(n, r.S[i] = x.S[i] > y.S[i] ? x.S[i] : y.S[i]) case at + 3: EACH(n, r.U[i] = x.U[i] > y.U[i] ? x.U[i] : y.U[i])
#define SHIFT(at, S, U, n, bits) \
    case at: k = w_get(rc) & (bits - 1); EACH(n, r.U[i] = x.U[i] << k) case at + 1: k = w_get(rc) & (bits - 1); EACH(n, r.S[i] = x.S[i] >> k) case at + 2: k = w_get(rc) & (bits - 1); EACH(n, r.U[i] = x.U[i] >> k)
#define EXTEND(at, S, U, s, u, n) \
    case at: EACH(n, r.S[i] = x.s[i]) case at + 1: EACH(n, r.S[i] = x.s[i + n]) case at + 2: EACH(n, r.U[i] = x.u[i]) case at + 3: EACH(n, r.U[i] = x.u[i + n])
#define EXTMUL(at, S, U, s, u, t, n) \
    case at: EACH(n, r.U[i] = (t)x.s[i] * (t)y.s[i]) case at + 1: EACH(n, r.U[i] = (t)x.s[i + n] * (t)y.s[i + n]) case at + 2: EACH(n, r.U[i] = (t)x.u[i] * (t)y.u[i]) case at + 3: EACH(n, r.U[i] = (t)x.u[i + n] * (t)y.u[i + n])

// The operation in `ins` with the frame at fp; what it takes from the words behind it (at pc). How many bytes of those.
static __attribute__((noinline)) int64_t w_vec(int64_t ins, int64_t fp, int64_t pc) {
    int64_t a = fp + ((ins >> 16) & 0xffff) * 8, k = (int64_t)((uint64_t)ins >> 48), rc = fp + k * 8, used = 0;
    wv x = wv_get(fp + ((ins >> 32) & 0xffff) * 8), y = wv_get(rc), r;
    switch ((ins & 1023) - 512) {
    case 12: r = wv_get(pc); used = 16; break;
    case 13: { wv l = wv_get(pc); uint8_t z[32]; memcpy(z, &x, 16); memcpy(z + 16, &y, 16); used = 16; EACH(16, r.B[i] = z[l.B[i] & 31]) }
    case 14: EACH(16, r.B[i] = y.B[i] < 16 ? x.B[y.B[i]] : 0)
    case 15: EACH(16, r.B[i] = x.B[0]) case 16: EACH(8, r.H[i] = x.H[0]) case 17: case 19: EACH(4, r.W[i] = x.W[0]) case 18: case 20: EACH(2, r.D[i] = x.D[0])
    case 21: w_put(a, (uint32_t)(int32_t)x.b[k & 15]); return 0; case 22: w_put(a, x.B[k & 15]); return 0;
    case 24: w_put(a, (uint32_t)(int32_t)x.h[k & 7]); return 0; case 25: w_put(a, x.H[k & 7]); return 0;
    case 27: case 31: w_put(a, x.W[k & 3]); return 0; case 29: case 33: w_put(a, x.d[k & 1]); return 0;
    case 23: r = x; r.B[w_get(pc) & 15] = y.B[0]; used = 8; break; case 26: r = x; r.H[w_get(pc) & 7] = y.H[0]; used = 8; break;
    case 28: case 32: r = x; r.W[w_get(pc) & 3] = y.W[0]; used = 8; break; case 30: case 34: r = x; r.D[w_get(pc) & 1] = y.D[0]; used = 8; break;
    COMPARE(35, b, B, 16) COMPARE(45, h, H, 8) COMPARE(55, w, W, 4) FCOMPARE(65, f, w, 4) FCOMPARE(71, g, d, 2)
    case 77: EACH(2, r.D[i] = ~x.D[i]) case 78: EACH(2, r.D[i] = x.D[i] & y.D[i]) case 79: EACH(2, r.D[i] = x.D[i] & ~y.D[i]) case 80: EACH(2, r.D[i] = x.D[i] | y.D[i]) case 81: EACH(2, r.D[i] = x.D[i] ^ y.D[i])
    case 82: { wv m = wv_get(fp + w_get(pc) * 8); used = 8; EACH(2, r.D[i] = (x.D[i] & m.D[i]) | (y.D[i] & ~m.D[i])) }
    case 83: w_put(a, (x.D[0] | x.D[1]) != 0); return 0;
    case 94: r.D[1] = 0; EACH(2, r.f[i] = (float)x.g[i]) case 95: EACH(2, r.g[i] = (double)x.f[i])
    case 96: EACH(16, r.B[i] = x.b[i] < 0 ? -x.B[i] : x.B[i]) case 97: EACH(16, r.B[i] = -x.B[i]) case 98: EACH(16, r.B[i] = (uint8_t)__builtin_popcount(x.B[i]))
    case 99: k = 1; for (int i = 0; i < 16; i++) k &= x.B[i] != 0; w_put(a, k); return 0;
    case 100: k = 0; for (int i = 0; i < 16; i++) k |= (int64_t)(x.B[i] >> 7) << i; w_put(a, k); return 0;
    case 101: EACH(16, int v = i < 8 ? x.h[i] : y.h[i - 8]; r.b[i] = (int8_t)SIGNED(v, -128, 127)) case 102: EACH(16, int v = i < 8 ? x.h[i] : y.h[i - 8]; r.B[i] = (uint8_t)SIGNED(v, 0, 255))
    case 103: EACH(4, r.W[i] = (uint32_t)w_fun32(0, x.W[i])) case 104: EACH(4, r.W[i] = (uint32_t)w_fun32(1, x.W[i])) case 105: EACH(4, r.W[i] = (uint32_t)w_fun32(2, x.W[i])) case 106: EACH(4, r.W[i] = (uint32_t)w_fun32(3, x.W[i]))
    case 116: EACH(2, r.d[i] = w_fun64(0, x.d[i])) case 117: EACH(2, r.d[i] = w_fun64(1, x.d[i])) case 122: EACH(2, r.d[i] = w_fun64(2, x.d[i])) case 148: EACH(2, r.d[i] = w_fun64(3, x.d[i]))
    SHIFT(107, b, B, 16, 8) SHIFT(139, h, H, 8, 16) SHIFT(171, w, W, 4, 32) SHIFT(203, d, D, 2, 64)
    case 110: EACH(16, r.B[i] = x.B[i] + y.B[i]) case 111: EACH(16, int v = x.b[i] + y.b[i]; r.b[i] = (int8_t)SIGNED(v, -128, 127)) case 112: EACH(16, int v = x.B[i] + y.B[i]; r.B[i] = (uint8_t)(v > 255 ? 255 : v))
    case 113: EACH(16, r.B[i] = x.B[i] - y.B[i]) case 114: EACH(16, int v = x.b[i] - y.b[i]; r.b[i] = (int8_t)SIGNED(v, -128, 127)) case 115: EACH(16, int v = x.B[i] - y.B[i]; r.B[i] = (uint8_t)(v < 0 ? 0 : v))
    MINMAX(118, b, B, 16) MINMAX(150, h, H, 8) MINMAX(182, w, W, 4)
    case 123: EACH(16, r.B[i] = (uint8_t)((x.B[i] + y.B[i] + 1) >> 1)) case 155: EACH(8, r.H[i] = (uint16_t)((x.H[i] + y.H[i] + 1) >> 1))
    case 124: EACH(8, r.h[i] = (int16_t)(x.b[i * 2] + x.b[i * 2 + 1])) case 125: EACH(8, r.H[i] = (uint16_t)(x.B[i * 2] + x.B[i * 2 + 1])) case 126: EACH(4, r.w[i] = x.h[i * 2] + x.h[i * 2 + 1]) case 127: EACH(4, r.W[i] = (uint32_t)x.H[i * 2] + x.H[i * 2 + 1])
    case 128: EACH(8, r.H[i] = x.h[i] < 0 ? -x.H[i] : x.H[i]) case 129: EACH(8, r.H[i] = -x.H[i]) case 130: EACH(8, int v = (x.h[i] * y.h[i] + 0x4000) >> 15; r.h[i] = (int16_t)SIGNED(v, -32768, 32767))
    case 131: k = 1; for (int i = 0; i < 8; i++) k &= x.H[i] != 0; w_put(a, k); return 0;
    case 132: k = 0; for (int i = 0; i < 8; i++) k |= (int64_t)(x.H[i] >> 15) << i; w_put(a, k); return 0;
    case 133: EACH(8, int32_t v = i < 4 ? x.w[i] : y.w[i - 4]; r.h[i] = (int16_t)SIGNED(v, -32768, 32767)) case 134: EACH(8, int32_t v = i < 4 ? x.w[i] : y.w[i - 4]; r.H[i] = (uint16_t)SIGNED(v, 0, 65535))
    EXTEND(135, h, H, b, B, 8) EXTEND(167, w, W, h, H, 4) EXTEND(199, d, D, w, W, 2)
    case 142: EACH(8, r.H[i] = x.H[i] + y.H[i]) case 143: EACH(8, int v = x.h[i] + y.h[i]; r.h[i] = (int16_t)SIGNED(v, -32768, 32767)) case 144: EACH(8, int v = x.H[i] + y.H[i]; r.H[i] = (uint16_t)(v > 65535 ? 65535 : v))
    case 145: EACH(8, r.H[i] = x.H[i] - y.H[i]) case 146: EACH(8, int v = x.h[i] - y.h[i]; r.h[i] = (int16_t)SIGNED(v, -32768, 32767)) case 147: EACH(8, int v = x.H[i] - y.H[i]; r.H[i] = (uint16_t)(v < 0 ? 0 : v))
    case 149: EACH(8, r.H[i] = (uint16_t)((uint32_t)x.H[i] * y.H[i]))
    EXTMUL(156, h, H, b, B, int, 8) EXTMUL(188, w, W, h, H, int64_t, 4) EXTMUL(220, d, D, w, W, int64_t, 2)
    case 160: EACH(4, r.W[i] = x.w[i] < 0 ? -x.W[i] : x.W[i]) case 161: EACH(4, r.W[i] = -x.W[i])
    case 163: k = 1; for (int i = 0; i < 4; i++) k &= x.W[i] != 0; w_put(a, k); return 0;
    case 164: k = 0; for (int i = 0; i < 4; i++) k |= (int64_t)(x.W[i] >> 31) << i; w_put(a, k); return 0;
    case 174: EACH(4, r.W[i] = x.W[i] + y.W[i]) case 177: EACH(4, r.W[i] = x.W[i] - y.W[i]) case 181: EACH(4, r.W[i] = x.W[i] * y.W[i])
    case 186: EACH(4, r.W[i] = (uint32_t)(x.h[i * 2] * y.h[i * 2]) + (uint32_t)(x.h[i * 2 + 1] * y.h[i * 2 + 1]))
    case 192: EACH(2, r.D[i] = x.d[i] < 0 ? -x.D[i] : x.D[i]) case 193: EACH(2, r.D[i] = -x.D[i]) case 195: w_put(a, x.D[0] != 0 && x.D[1] != 0); return 0; case 196: w_put(a, (int64_t)(x.D[0] >> 63 | x.D[1] >> 63 << 1)); return 0;
    case 206: EACH(2, r.D[i] = x.D[i] + y.D[i]) case 209: EACH(2, r.D[i] = x.D[i] - y.D[i]) case 213: EACH(2, r.D[i] = x.D[i] * y.D[i])
    case 214: EACH(2, r.d[i] = -(int64_t)(x.d[i] == y.d[i])) case 215: EACH(2, r.d[i] = -(int64_t)(x.d[i] != y.d[i])) case 216: EACH(2, r.d[i] = -(int64_t)(x.d[i] < y.d[i])) case 217: EACH(2, r.d[i] = -(int64_t)(x.d[i] > y.d[i])) case 218: EACH(2, r.d[i] = -(int64_t)(x.d[i] <= y.d[i])) case 219: EACH(2, r.d[i] = -(int64_t)(x.d[i] >= y.d[i]))
    case 224: EACH(4, r.W[i] = x.W[i] & 0x7fffffff) case 225: EACH(4, r.W[i] = x.W[i] ^ 0x80000000u) case 227: EACH(4, r.f[i] = sqrtf(x.f[i]))
    case 228: EACH(4, r.f[i] = x.f[i] + y.f[i]) case 229: EACH(4, r.f[i] = x.f[i] - y.f[i]) case 230: EACH(4, r.f[i] = x.f[i] * y.f[i]) case 231: EACH(4, r.f[i] = x.f[i] / y.f[i])
    case 232: EACH(4, r.W[i] = (uint32_t)w_fmin(x.W[i], y.W[i])) case 233: EACH(4, r.W[i] = (uint32_t)w_fmax(x.W[i], y.W[i])) case 234: EACH(4, r.W[i] = y.f[i] < x.f[i] ? y.W[i] : x.W[i]) case 235: EACH(4, r.W[i] = x.f[i] < y.f[i] ? y.W[i] : x.W[i])
    case 236: EACH(2, r.D[i] = x.D[i] & 0x7fffffffffffffffULL) case 237: EACH(2, r.D[i] = x.D[i] ^ 0x8000000000000000ULL) case 239: EACH(2, r.g[i] = sqrt(x.g[i]))
    case 240: EACH(2, r.g[i] = x.g[i] + y.g[i]) case 241: EACH(2, r.g[i] = x.g[i] - y.g[i]) case 242: EACH(2, r.g[i] = x.g[i] * y.g[i]) case 243: EACH(2, r.g[i] = x.g[i] / y.g[i])
    case 244: EACH(2, r.d[i] = w_dmin(x.d[i], y.d[i])) case 245: EACH(2, r.d[i] = w_dmax(x.d[i], y.d[i])) case 246: EACH(2, r.D[i] = y.g[i] < x.g[i] ? y.D[i] : x.D[i]) case 247: EACH(2, r.D[i] = x.g[i] < y.g[i] ? y.D[i] : x.D[i])
    case 248: EACH(4, r.W[i] = (uint32_t)w_sat(0, x.f[i])) case 249: EACH(4, r.W[i] = (uint32_t)w_sat(1, x.f[i])) case 250: EACH(4, r.f[i] = (float)x.w[i]) case 251: EACH(4, r.f[i] = (float)x.W[i])
    case 252: r.D[1] = 0; EACH(2, r.W[i] = (uint32_t)w_sat(0, x.g[i])) case 253: r.D[1] = 0; EACH(2, r.W[i] = (uint32_t)w_sat(1, x.g[i])) case 254: EACH(2, r.g[i] = x.w[i]) case 255: EACH(2, r.g[i] = x.W[i])
    default: r.D[0] = r.D[1] = 0; break;
    }
    wv_put(a, r); return used;
}
// Those that load or store, at the address p, where there is enough: the same.
static __attribute__((noinline)) int64_t w_vmem(int64_t ins, int64_t fp, int64_t pc, int64_t p) {
    int64_t a = fp + ((ins >> 16) & 0xffff) * 8, op = (ins & 1023) - 512, l, n; wv r, x; r.D[0] = r.D[1] = 0; x.D[1] = 0;
    switch (op) {
    case 0: r = wv_get(p); break; case 11: r = wv_get(a); wv_put(p, r); return 0;
    case 1: x.d[0] = w_l64(p); EACH(8, r.h[i] = x.b[i]) case 2: x.d[0] = w_l64(p); EACH(8, r.H[i] = x.B[i]) case 3: x.d[0] = w_l64(p); EACH(4, r.w[i] = x.h[i]) case 4: x.d[0] = w_l64(p); EACH(4, r.W[i] = x.H[i])
    case 5: x.d[0] = w_l64(p); EACH(2, r.d[i] = x.w[i]) case 6: x.d[0] = w_l64(p); EACH(2, r.D[i] = x.W[i])
    case 7: memset(&r, (int)w_l8u(p), 16); break; case 8: l = w_l16u(p); EACH(8, r.H[i] = (uint16_t)l) case 9: l = w_l32u(p); EACH(4, r.W[i] = (uint32_t)l) case 10: l = w_l64(p); EACH(2, r.d[i] = l)
    case 92: r.W[0] = (uint32_t)w_l32u(p); break; case 93: r.d[0] = w_l64(p); break;
    default:                                   // a lane: which, and (loading) the register the others are from
        l = w_get(pc); n = 1 << ((op - 84) & 3);
        if (op >= 88) { memcpy((void *)(intptr_t)p, (char *)(intptr_t)a + (l & 15) * n, (size_t)n); return 8; }
        r = wv_get(fp + (l >> 8) * 8); memcpy(r.B + (l & 15) * n, (void *)(intptr_t)p, (size_t)n); wv_put(a, r); return 8;
    }
    wv_put(a, r); return 0;
}
#endif

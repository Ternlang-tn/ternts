// Memory that can be run (jit.tn). Without it (other processors, or a system that refuses) the engine interprets.
#ifndef JS_JIT_H
#define JS_JIT_H
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__aarch64__) && (defined(__APPLE__) || defined(__linux__))
#include <sys/mman.h>
#include <unistd.h>
#ifdef __APPLE__
#include <TargetConditionals.h>
#include <pthread.h>
#include <libkern/OSCacheControl.h>
#endif
#if !defined(__APPLE__) || TARGET_OS_OSX
#define JS_JIT 1
#endif
#endif

#ifdef JS_JIT
static inline int64_t js_jit_map(int64_t size) {     // 0: not allowed
#ifdef __APPLE__
    void *p = mmap(0, (size_t)size, PROT_READ | PROT_WRITE | PROT_EXEC, MAP_PRIVATE | MAP_ANON | MAP_JIT, -1, 0);
#else
    void *p = mmap(0, (size_t)size, PROT_READ | PROT_EXEC, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
#endif
    return p == MAP_FAILED ? 0 : (int64_t)(intptr_t)p;
}
static inline void js_jit_unmap(int64_t mem, int64_t size) { munmap((void *)(intptr_t)mem, (size_t)size); }

// Copies n instructions to the at-th place. False: the system doesn't let us write.
static inline bool js_jit_put(int64_t mem, int64_t at, const int64_t *words, int64_t n) {
    uint32_t *p = (uint32_t *)(intptr_t)mem + at;
#ifdef __APPLE__
    pthread_jit_write_protect_np(0);
    for (int64_t i = 0; i < n; i++) p[i] = (uint32_t)words[i];
    pthread_jit_write_protect_np(1);
    sys_icache_invalidate(p, (size_t)n * 4);
#else
    uintptr_t page = (uintptr_t)getpagesize(), a = (uintptr_t)p & ~(page - 1);
    size_t len = (((uintptr_t)(p + n) + page - 1) & ~(page - 1)) - a;
    if (mprotect((void *)a, len, PROT_READ | PROT_WRITE)) return 0;
    for (int64_t i = 0; i < n; i++) p[i] = (uint32_t)words[i];
    if (mprotect((void *)a, len, PROT_READ | PROT_EXEC)) return 0;
    __builtin___clear_cache((char *)p, (char *)(p + n));
#endif
    return 1;
}
#else
static inline int64_t js_jit_map(int64_t size) { (void)size; return 0; }
static inline void js_jit_unmap(int64_t mem, int64_t size) { (void)mem; (void)size; }
static inline bool js_jit_put(int64_t mem, int64_t at, const int64_t *words, int64_t n) { (void)mem; (void)at; (void)words; (void)n; return 0; }
#endif

// Tests only: the engine's own program (main.tn) says that JS_JIT may be looked at, which others that contain it never do.
// How often machine code was gone into is told at the end when JS_JIT has an n in it.
__attribute__((weak)) bool js_jit_tested;
__attribute__((weak)) int64_t js_jit_stays;
static void js_jit_tell(void) { fprintf(stderr, "machine code: %lld stays\n", (long long)js_jit_stays); }
static inline void js_jit_tests(void) { js_jit_tested = 1; char *e = getenv("JS_JIT"); if (e && strchr(e, 'n')) atexit(js_jit_tell); }
static inline bool js_jit_in_tests(void) { return js_jit_tested; }

// What machine code knows of the engine, in the order of jit.tn's C_ numbers, and whether it is to stop. A worker's engine has
// it in its thread's memory: at any time another thread may put 0 where the limit is, and machine code leaves its loop
// (threads.h); so has one whose script has a clock (alarm.h).
typedef struct js_stoppable { int64_t c[32]; int stop; } js_stoppable;
static inline int64_t js_jit_room(void) { return (int64_t)(intptr_t)calloc(1, sizeof(js_stoppable)); }
static inline void js_jit_unroom(int64_t at) { free((void *)(intptr_t)at); }

// All of it anew: arrays may have moved, there may be more or less room.
static inline void js_jit_fill(int64_t at, bool shared, int64_t mem, const int64_t *stack, int64_t nstack, const int64_t *heap, int64_t nheap, const int64_t *frames, const int64_t *ic,
                               const int64_t *finfo, const int64_t *code, const int64_t *consts, const int64_t *wide, const uint8_t *chars, const int64_t *one, const int64_t *bits,
                               int64_t mark, bool notes, int64_t limit, int64_t epoch, int64_t global, const int64_t *shapes, int64_t cmark, const int64_t *types,
                               int64_t fp, int64_t sp, int64_t top, int64_t deep, int64_t pc) {
#define A(x) ((int64_t)(intptr_t)(x))
    js_stoppable *w = (js_stoppable *)(intptr_t)at;
    int64_t *c = w->c;
    c[0] = A(stack); c[1] = A(heap); c[2] = A(frames); c[3] = A(ic); c[4] = A(finfo); c[5] = A(code); c[6] = A(consts); c[7] = A(wide); c[8] = A(chars); c[9] = A(one);
    c[10] = A(bits); c[11] = mem; c[12] = mark; c[13] = notes; c[15] = nheap - 8192; c[16] = epoch; c[17] = global; c[18] = shapes[0]; c[19] = shapes[1]; c[20] = shapes[2];
    c[21] = cmark; c[22] = A(stack + fp); c[23] = A(frames + (sp - 1) * 6); c[24] = top; c[25] = deep; c[26] = pc; c[27] = A(stack + nstack - 70000); c[28] = A(frames + 8999 * 6);
    c[29] = (int64_t)0x9E3779B97F4A7C15; c[30] = A(types);
#undef A
    if (!shared) { c[14] = limit; return; }              // (nobody else knows of it)
    __atomic_store_n(&c[14], limit, __ATOMIC_SEQ_CST);
    if (__builtin_expect(__atomic_load_n(&w->stop, __ATOMIC_SEQ_CST), 0)) __atomic_store_n(&c[14], 0, __ATOMIC_SEQ_CST);
}
// Whether what js_jit_fill() put there is still so, but for where things stand: that's js_jit_now()'s, after an operation. (Only for an
// engine that nobody else stops: `shared` ones are filled anew.)
static inline bool js_jit_same(int64_t at, const int64_t *stack, const int64_t *heap, const int64_t *frames, const int64_t *ic, const int64_t *finfo, const int64_t *code, const int64_t *consts,
                               const int64_t *wide, const uint8_t *chars, const int64_t *one, const int64_t *bits, int64_t nstack, int64_t nheap, int64_t mark, bool notes, int64_t cmark, int64_t global, const int64_t *shapes) {
    const int64_t *c = ((js_stoppable *)(intptr_t)at)->c;
    return (((intptr_t)stack ^ c[0]) | ((intptr_t)heap ^ c[1]) | ((intptr_t)frames ^ c[2]) | ((intptr_t)ic ^ c[3]) | ((intptr_t)finfo ^ c[4]) | ((intptr_t)code ^ c[5]) | ((intptr_t)consts ^ c[6]) |
            ((intptr_t)wide ^ c[7]) | ((intptr_t)chars ^ c[8]) | ((intptr_t)one ^ c[9]) | ((intptr_t)bits ^ c[10]) | (mark ^ c[12]) | (notes ^ c[13]) | ((nheap - 8192) ^ c[15]) |
            (global ^ c[17]) | (shapes[0] ^ c[18]) | (shapes[1] ^ c[19]) | (shapes[2] ^ c[20]) | (cmark ^ c[21]) | ((intptr_t)(stack + nstack - 70000) ^ c[27])) == 0;
}
static inline void js_jit_now(int64_t at, int64_t fp, int64_t sp, int64_t top, int64_t deep, int64_t limit, int64_t epoch) {
    int64_t *c = ((js_stoppable *)(intptr_t)at)->c;
    c[14] = limit; c[16] = epoch; c[22] = c[0] + fp * 8; c[23] = c[2] + (sp - 1) * 48; c[24] = top; c[25] = deep;
}
// And back: where machine code is with it.
static inline void js_jit_back(int64_t at, int64_t *fp, int64_t *sp, int64_t *top, int64_t *deep, int64_t *pc) {
    const int64_t *c = ((js_stoppable *)(intptr_t)at)->c;
    *fp = (c[22] - c[0]) / 8;
    *sp = (c[23] - c[2]) / 48 + 1;
    *top = c[24];
    *deep = c[25];
    *pc = c[26];
}
static inline int64_t js_jit_fp(int64_t at) { const int64_t *c = ((js_stoppable *)(intptr_t)at)->c; return (c[22] - c[0]) / 8; }
// Goes to the at-th instruction. `step` is a function of the program's (jit.tn) for what machine code can't do itself.
// Gives the bytecode position where the interpreter goes on, or -1: something was thrown.
typedef int64_t (*js_jit_step)(void *ud, void *vm, int64_t at, int64_t place);
static inline int64_t js_jit_go(void *vm, js_jit_step step, void *ud, int64_t mem, int64_t at, int64_t to) {
#ifdef JS_JIT
    js_jit_stays++;
    return ((int64_t (*)(int64_t, int64_t, js_jit_step, void *, void *))(intptr_t)mem)(at, mem + to * 4, step, ud, vm);
#else
    return 0;
#endif
}
#endif

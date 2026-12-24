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

// A worker's engine has this in its thread's memory instead: at any time another thread may put 0 where the limit is, and
// machine code leaves its loop (threads.h).
typedef struct js_stoppable { int64_t c[32]; int stop; } js_stoppable;

// Goes to the at-th instruction. All that machine code knows of the engine is in c, in this order (jit.tn: the C_ numbers).
// Gives the bytecode position where the interpreter goes on.
static inline int64_t js_jit_run(int64_t mem, int64_t at, const int64_t *stack, int64_t nstack, const int64_t *heap, int64_t nheap, const int64_t *frames, const int64_t *ic,
                                 const int64_t *finfo, const int64_t *code, const int64_t *consts, const int64_t *wide, const uint8_t *chars, const int64_t *one, const int64_t *bits,
                                 int64_t mark, bool notes, int64_t limit, int64_t worker, int64_t epoch, int64_t global, const int64_t *shapes, int64_t cmark,
                                 int64_t *fp, int64_t *sp, int64_t *top, int64_t *deep, int64_t *pc) {
#ifdef JS_JIT
    js_jit_stays++;
#define A(x) ((int64_t)(intptr_t)(x))
    int64_t c[] = {A(stack), A(heap), A(frames), A(ic), A(finfo), A(code), A(consts), A(wide), A(chars), A(one), A(bits), mem, mark, notes, limit, nheap - 8192, epoch, global,
                   shapes[0], shapes[1], shapes[2], cmark, A(stack + *fp), A(frames + (*sp - 1) * 6), *top, *deep, *pc, A(stack + nstack - 70000), A(frames + 8999 * 6), (int64_t)0x9E3779B97F4A7C15};
#undef A
    if (__builtin_expect(worker != 0, 0)) {
        js_stoppable *w = (js_stoppable *)(intptr_t)worker;
        for (int i = 0; i < 30; i++) if (i != 14) w->c[i] = c[i];
        __atomic_store_n(&w->c[14], limit, __ATOMIC_SEQ_CST);
        if (__atomic_load_n(&w->stop, __ATOMIC_SEQ_CST)) __atomic_store_n(&w->c[14], 0, __ATOMIC_SEQ_CST);
        int64_t r = ((int64_t (*)(int64_t *, int64_t))(intptr_t)mem)(w->c, mem + at * 4);
        *fp = (w->c[22] - c[0]) / 8;
        *sp = (w->c[23] - c[2]) / 48 + 1;
        *top = w->c[24];
        *deep = w->c[25];
        *pc = w->c[26];
        return r;
    }
    int64_t r = ((int64_t (*)(int64_t *, int64_t))(intptr_t)mem)(c, mem + at * 4);
    *fp = (c[22] - c[0]) / 8;
    *sp = (c[23] - c[2]) / 48 + 1;
    *top = c[24];
    *deep = c[25];
    *pc = c[26];
    return r;
#else
    return 0;
#endif
}
#endif

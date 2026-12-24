// The threads of workers (threads.tn): each a Tern thread of its own, with a stack slot of the runtime's, that runs one
// engine. Slots are used again by later workers, with the free memory they keep; their stacks' pages are given back.
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#if !defined(_WIN32) && !defined(__wasm__)
#include <sys/mman.h>
#endif
typedef int64_t (*js_thread_fn)(void *ud, int64_t id, int64_t me, int64_t failed);
#include "jit.h"
typedef struct js_thread {
    js_stoppable at;                         // (first: vm.engine is its address, too)
    pthread_t th; char *slot;
    js_thread_fn run; void *ud; int64_t id;
    int over;
    char *why;                               // it failed
    int64_t *limit;                          // the engine's vm.limit: at 0 it looks here soon
    pthread_mutex_t mu;                      // for `limit`
} js_thread;
#define JS_T ((js_thread *)(intptr_t)t)
__attribute__((weak)) pthread_mutex_t js_slots_mu = PTHREAD_MUTEX_INITIALIZER;
__attribute__((weak)) char *js_slots[64];
__attribute__((weak)) int js_slots_n;
__attribute__((weak)) int64_t js_threads_on;

static void *js_thread_body(void *p) {
    js_thread *me = (js_thread *)p;
    tern_jmp_buf jb;
    tern_catch = &jb;
    if (!tern_setjmp(jb)) me->run(me->ud, me->id, (int64_t)(intptr_t)me, 0);
    else me->why = strdup(tern_panic_msg[0] ? tern_panic_msg : "runtime error");
    if (me->why) {                            // an error of the engine's own: what it had is lost, but others hear of its end
        pthread_mutex_lock(&me->mu); me->limit = NULL; pthread_mutex_unlock(&me->mu);
        tern_catch = &jb;
        if (!tern_setjmp(jb)) me->run(me->ud, me->id, (int64_t)(intptr_t)me, 1);
    }
    tern_catch = NULL;
    tern_heap_flush(tern_me());
    __atomic_store_n(&me->over, 1, __ATOMIC_SEQ_CST);
    __atomic_fetch_sub(&js_threads_on, 1, __ATOMIC_SEQ_CST);
    return NULL;
}
// `f` is a function of the program's, never freed. -> the thread, or 0
static int64_t js_thread_start(int64_t id, js_thread_fn f, void *ud) {
#if defined(_WIN32) || defined(__wasm__)
    (void)id; (void)f; (void)ud; return 0;
#else
    js_thread *t = (js_thread *)calloc(1, sizeof *t);
    if (!t) return 0;
    t->run = f; t->ud = ud; t->id = id;
    pthread_mutex_init(&t->mu, NULL);
    pthread_mutex_lock(&js_slots_mu);
    if (js_slots_n > 0) t->slot = js_slots[--js_slots_n];
    pthread_mutex_unlock(&js_slots_mu);
    if (!t->slot) t->slot = tern_slot_new();
    pthread_attr_t attr;
    pthread_attr_init(&attr);
    pthread_attr_setstack(&attr, t->slot + TERN_STACK_GUARD, TERN_STACK - TERN_STACK_GUARD);
    __atomic_fetch_add(&js_threads_on, 1, __ATOMIC_SEQ_CST);
    int rc = tern_thread_create(&t->th, &attr, js_thread_body, t);
    pthread_attr_destroy(&attr);
    if (rc == 0) return (int64_t)(intptr_t)t;
    __atomic_fetch_sub(&js_threads_on, 1, __ATOMIC_SEQ_CST);
    pthread_mutex_lock(&js_slots_mu);
    if (js_slots_n < 64) js_slots[js_slots_n++] = t->slot;
    pthread_mutex_unlock(&js_slots_mu);
    free(t);
    return 0;
#endif
}
// Waits for its end, and takes back what it had.
static void js_thread_join(int64_t t) {
#if !defined(_WIN32) && !defined(__wasm__)
    pthread_join(JS_T->th, NULL);
    mmap(JS_T->slot + TERN_STACK_GUARD, TERN_STACK - TERN_STACK_GUARD, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_FIXED | MAP_NORESERVE, -1, 0);
    pthread_mutex_lock(&js_slots_mu);
    if (js_slots_n < 64) { js_slots[js_slots_n++] = JS_T->slot; JS_T->slot = NULL; }
    pthread_mutex_unlock(&js_slots_mu);     // (more than that at once: a slot's small remains are left)
    if (JS_T->slot) munmap(JS_T->slot + TERN_STACK_GUARD, TERN_STACK - TERN_STACK_GUARD);
    pthread_mutex_destroy(&JS_T->mu);
    free(JS_T->why); free(JS_T);
#else
    (void)t;
#endif
}
static void js_thread_limit(int64_t t, int64_t *limit) { pthread_mutex_lock(&JS_T->mu); JS_T->limit = limit; pthread_mutex_unlock(&JS_T->mu); }
static void js_thread_free_limit(int64_t t) { pthread_mutex_lock(&JS_T->mu); JS_T->limit = NULL; pthread_mutex_unlock(&JS_T->mu); }
static void js_thread_stop(int64_t t) {
    __atomic_store_n(&JS_T->at.stop, 1, __ATOMIC_SEQ_CST);
    __atomic_store_n(&JS_T->at.c[14], 0, __ATOMIC_SEQ_CST);
    pthread_mutex_lock(&JS_T->mu);
    if (JS_T->limit) __atomic_store_n(JS_T->limit, 0, __ATOMIC_SEQ_CST);
    pthread_mutex_unlock(&JS_T->mu);
}
static int64_t js_thread_stopped(int64_t t) { return __atomic_load_n(&JS_T->at.stop, __ATOMIC_SEQ_CST); }
static const char *js_thread_why(int64_t t) { return JS_T->why ? JS_T->why : ""; }
static int64_t js_thread_count(void) { return __atomic_load_n(&js_threads_on, __ATOMIC_SEQ_CST); }
static void js_thread_nap(void) { usleep(500); }
// Gives an array's pages back to the system: it reads as zeros from now on.
static void js_thread_fresh(uint8_t *p, int64_t n) {
#if !defined(_WIN32) && !defined(__wasm__)
    char *lo = (char *)(((uintptr_t)p + 16383) & ~(uintptr_t)16383), *hi = (char *)(((uintptr_t)p + (size_t)n) & ~(uintptr_t)16383);
    if (hi > lo) {
        mmap(lo, (size_t)(hi - lo), PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_FIXED | MAP_NORESERVE, -1, 0);
        memset(p, 0, (size_t)(lo - (char *)p)); memset(hi, 0, (size_t)((char *)p + n - hi));
        return;
    }
    memset(p, 0, (size_t)n);
#else
    memset(p, 0, (size_t)n);
#endif
}
static void js_thread_fresh_ints(int64_t *p, int64_t n) { js_thread_fresh((uint8_t *)p, n * 8); }
static void js_leave_now(int64_t code) { _exit((int)code); }

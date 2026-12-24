// A clock for one script (context.tn): when its time is over, the engine that runs it is told as when a worker is to stop.
#include <errno.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <time.h>
#include "jit.h"
typedef struct js_alarm_t {
    js_stoppable at;                         // (first: machine code looks here when the engine has no thread of its own)
    js_stoppable *of; int64_t *limit; int64_t ms;
    int off, rang;
    pthread_t th; pthread_mutex_t mu; pthread_cond_t cv;
} js_alarm_t;
static void *js_alarm_body(void *p) {
    js_alarm_t *a = (js_alarm_t *)p;
    struct timespec t;
    clock_gettime(CLOCK_REALTIME, &t);
    t.tv_sec += a->ms / 1000; t.tv_nsec += a->ms % 1000 * 1000000;
    if (t.tv_nsec >= 1000000000) { t.tv_sec++; t.tv_nsec -= 1000000000; }
    pthread_mutex_lock(&a->mu);
    while (!a->off && pthread_cond_timedwait(&a->cv, &a->mu, &t) != ETIMEDOUT) {}
    if (!a->off) {
        __atomic_store_n(&a->rang, 1, __ATOMIC_SEQ_CST);
        if (a->of == &a->at) __atomic_store_n(&a->at.stop, 1, __ATOMIC_SEQ_CST);
        // The engine may put its own limit back as it is told: until it has seen this, it's told again.
        while (!a->off) {
            __atomic_store_n(&a->of->c[14], 0, __ATOMIC_SEQ_CST);
            __atomic_store_n(a->limit, 0, __ATOMIC_SEQ_CST);
            clock_gettime(CLOCK_REALTIME, &t);
            t.tv_nsec += 5000000; if (t.tv_nsec >= 1000000000) { t.tv_sec++; t.tv_nsec -= 1000000000; }
            pthread_cond_timedwait(&a->cv, &a->mu, &t);
        }
    }
    pthread_mutex_unlock(&a->mu);
    return NULL;
}
static int64_t js_alarm(int64_t *limit, int64_t engine, int64_t ms) {
    js_alarm_t *a = (js_alarm_t *)calloc(1, sizeof *a);
    a->of = engine ? (js_stoppable *)(intptr_t)engine : &a->at; a->limit = limit; a->ms = ms;
    pthread_mutex_init(&a->mu, NULL); pthread_cond_init(&a->cv, NULL);
    if (pthread_create(&a->th, NULL, js_alarm_body, a)) { a->off = 2; }
    return (int64_t)(intptr_t)a;
}
static int64_t js_alarm_rang(int64_t p) { return __atomic_load_n(&((js_alarm_t *)(intptr_t)p)->rang, __ATOMIC_SEQ_CST); }
// Whether it rang. It is gone after this.
static int64_t js_alarm_off(int64_t p) {
    js_alarm_t *a = (js_alarm_t *)(intptr_t)p;
    pthread_mutex_lock(&a->mu); int had = a->off; a->off = 1; pthread_cond_signal(&a->cv); pthread_mutex_unlock(&a->mu);
    if (!had) pthread_join(a->th, NULL);
    int64_t r = a->rang;
    pthread_mutex_destroy(&a->mu); pthread_cond_destroy(&a->cv); free(a);
    return r;
}

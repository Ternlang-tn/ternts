// SharedArrayBuffers: memory of the system's that is part of no engine. Each engine that has one maps its pages over a
// piece of its own bytes (share.tn), so that all of them read and write the same memory. A block goes when the last
// engine and the last message on its way with it have let go.
#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#include "share.h"
#ifdef _WIN32                    // (none there yet: a program asks for some in vain, and gets the error of no memory left)
#include <string.h>
#define PAGE ((uintptr_t)16384)
int64_t js_share_first(uint8_t *chars, int64_t text) { return (int64_t)((((uintptr_t)(chars + text) + PAGE - 1) & ~(PAGE - 1)) + PAGE - (uintptr_t)chars); }
int64_t js_share_new(int64_t size) { (void)size; return 0; }
void js_share_hold(int64_t id) { (void)id; }
void js_share_drop(int64_t id) { (void)id; }
int64_t js_share_size(int64_t id) { (void)id; return -1; }
int64_t js_share_count(void) { return 0; }
bool js_share_map(int64_t id, uint8_t *chars, int64_t at) { (void)id; (void)chars; (void)at; return false; }
void js_share_unmap(uint8_t *chars, int64_t at, int64_t n) { memset(chars + at, 0, (size_t)n); }
#else
#include <pthread.h>
#include <stdatomic.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>
#ifdef __APPLE__
#include <mach/mach.h>
#include <mach/mach_vm.h>
typedef mach_port_t source;
static bool made(source *s, size_t n) {
    memory_object_size_t size = n;
    *s = MACH_PORT_NULL;
    return mach_make_memory_entry_64(mach_task_self(), &size, 0, MAP_MEM_NAMED_CREATE | VM_PROT_READ | VM_PROT_WRITE, s, MACH_PORT_NULL) == KERN_SUCCESS && size >= n;
}
static bool put(source s, void *at, size_t n) {
    mach_vm_address_t a = (mach_vm_address_t)(uintptr_t)at;
    return mach_vm_map(mach_task_self(), &a, n, 0, VM_FLAGS_FIXED | VM_FLAGS_OVERWRITE, s, 0, FALSE, VM_PROT_READ | VM_PROT_WRITE, VM_PROT_READ | VM_PROT_WRITE, VM_INHERIT_NONE) == KERN_SUCCESS;
}
static void unmade(source s) { mach_port_deallocate(mach_task_self(), s); }
#else
#include <sys/syscall.h>
typedef int source;
static bool made(source *s, size_t n) {
    *s = (int)syscall(SYS_memfd_create, "js-shared", 1u);        // (1: closed in programs this one starts)
    if (*s < 0) return false;
    if (ftruncate(*s, (off_t)n) == 0) return true;
    close(*s);
    return false;
}
static bool put(source s, void *at, size_t n) { return mmap(at, n, PROT_READ | PROT_WRITE, MAP_SHARED | MAP_FIXED, s, 0) == at; }
static void unmade(source s) { close(s); }
#endif

#define PAGE ((uintptr_t)16384)                                  // (the largest pages there are)
struct block { struct block *next; int64_t id, size, held; source from; };
static struct block *blocks;
static int64_t ids;
static pthread_mutex_t mu = PTHREAD_MUTEX_INITIALIZER;
static struct block *find(int64_t id) { struct block *b = blocks; while (b && b->id != id) b = b->next; return b; }
static size_t whole(int64_t n) { return ((size_t)n + PAGE - 1) & ~(PAGE - 1); }

// The first page for shared memory, after a page nobody may touch: text ends before that one.
int64_t js_share_first(uint8_t *chars, int64_t text) {
    uintptr_t p = ((uintptr_t)(chars + text) + PAGE - 1) & ~(PAGE - 1);
    mprotect((void *)p, PAGE, PROT_NONE);
    return (int64_t)(p + PAGE - (uintptr_t)chars);
}

int64_t js_share_new(int64_t size) {                             // held once; 0: there is no room
    struct block *b = calloc(1, sizeof *b);
    if (!b) return 0;
    if (!made(&b->from, whole(size))) { free(b); return 0; }
    b->size = size; b->held = 1;
    pthread_mutex_lock(&mu);
    b->id = ++ids; b->next = blocks; blocks = b;
    pthread_mutex_unlock(&mu);
    return b->id;
}

void js_share_hold(int64_t id) {
    pthread_mutex_lock(&mu);
    struct block *b = find(id);
    if (b) b->held++;
    pthread_mutex_unlock(&mu);
}

void js_share_drop(int64_t id) {
    pthread_mutex_lock(&mu);
    struct block **p = &blocks;
    while (*p && (*p)->id != id) p = &(*p)->next;
    struct block *b = *p;
    if (b && --b->held == 0) *p = b->next; else b = NULL;
    pthread_mutex_unlock(&mu);
    if (b) { unmade(b->from); free(b); }
}

int64_t js_share_size(int64_t id) {
    pthread_mutex_lock(&mu);
    struct block *b = find(id);
    int64_t n = b ? b->size : -1;
    pthread_mutex_unlock(&mu);
    return n;
}

int64_t js_share_count(void) {
    pthread_mutex_lock(&mu);
    int64_t n = 0;
    for (struct block *b = blocks; b; b = b->next) n++;
    pthread_mutex_unlock(&mu);
    return n;
}

bool js_share_map(int64_t id, uint8_t *chars, int64_t at) {      // (whoever asks holds the block)
    pthread_mutex_lock(&mu);
    struct block *b = find(id);
    pthread_mutex_unlock(&mu);
    return b && put(b->from, chars + at, whole(b->size));
}

void js_share_unmap(uint8_t *chars, int64_t at, int64_t n) {     // memory of the engine's own again, as new
    mmap(chars + at, whole(n), PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_FIXED | MAP_NORESERVE, -1, 0);
}
#endif

// Atomics. Memory that isn't shared may start anywhere: nobody else sees it, so there it needs no more than being done.
#define DO(T)                                                                                         \
    {                                                                                                 \
        T *p = (T *)at_, x = (T)a, was;                                                               \
        if ((uintptr_t)p % sizeof(T)) {                                                               \
            memcpy(&was, p, sizeof was);                                                              \
            T to = op == 0 ? was : op == 1 || op == 7 ? x : op == 2 ? (T)(was + x) : op == 3 ? (T)(was - x) : op == 4 ? (T)(was & x) \
                 : op == 5 ? (T)(was | x) : op == 6 ? (T)(was ^ x) : was == x ? (T)b : was;           \
            memcpy(p, &to, sizeof to);                                                                \
            return (int64_t)was;                                                                      \
        }                                                                                             \
        switch (op) {                                                                                 \
        case 0: return (int64_t)__atomic_load_n(p, __ATOMIC_SEQ_CST);                                 \
        case 1: __atomic_store_n(p, x, __ATOMIC_SEQ_CST); return a;                                   \
        case 2: return (int64_t)__atomic_fetch_add(p, x, __ATOMIC_SEQ_CST);                           \
        case 3: return (int64_t)__atomic_fetch_sub(p, x, __ATOMIC_SEQ_CST);                           \
        case 4: return (int64_t)__atomic_fetch_and(p, x, __ATOMIC_SEQ_CST);                           \
        case 5: return (int64_t)__atomic_fetch_or(p, x, __ATOMIC_SEQ_CST);                            \
        case 6: return (int64_t)__atomic_fetch_xor(p, x, __ATOMIC_SEQ_CST);                           \
        case 7: return (int64_t)__atomic_exchange_n(p, x, __ATOMIC_SEQ_CST);                          \
        default: __atomic_compare_exchange_n(p, &x, (T)b, false, __ATOMIC_SEQ_CST, __ATOMIC_SEQ_CST); return (int64_t)x; \
        }                                                                                             \
    }
int64_t js_atomic(int64_t op, int64_t kind, uint8_t *chars, int64_t at, int64_t a, int64_t b) {
    uint8_t *at_ = chars + at;
    switch (kind) {                                              // (numbered as in bigint.tn)
    case 0: DO(uint8_t)
    case 1: DO(int8_t)
    case 3: DO(uint16_t)
    case 4: DO(int16_t)
    case 5: DO(uint32_t)
    case 6: DO(int32_t)
    default: DO(int64_t)
    }
}

int64_t js_address(uint8_t *chars, int64_t at) { return (int64_t)(intptr_t)(chars + at); }
int64_t js_atomic_at(int64_t kind, int64_t address) {
    return kind == 6 ? __atomic_load_n((int32_t *)(intptr_t)address, __ATOMIC_SEQ_CST) : __atomic_load_n((int64_t *)(intptr_t)address, __ATOMIC_SEQ_CST);
}

// Ordinary reads and writes of an element: another thread sees all of it or nothing.
void js_store(uint8_t *chars, int64_t at, int64_t n, int64_t v) {
    uint8_t *p = chars + at;
    if ((uintptr_t)p % (uintptr_t)n) { memcpy(p, &v, (size_t)n); return; }
    if (n == 2) __atomic_store_n((uint16_t *)p, (uint16_t)v, __ATOMIC_RELAXED);
    else if (n == 4) __atomic_store_n((uint32_t *)p, (uint32_t)v, __ATOMIC_RELAXED);
    else if (n == 8) __atomic_store_n((uint64_t *)p, (uint64_t)v, __ATOMIC_RELAXED);
    else __atomic_store_n(p, (uint8_t)v, __ATOMIC_RELAXED);
}
int64_t js_load(const uint8_t *chars, int64_t at, int64_t n) {
    const uint8_t *p = chars + at;
    if ((uintptr_t)p % (uintptr_t)n) { uint64_t v = 0; memcpy(&v, p, (size_t)n); return (int64_t)v; }
    if (n == 2) return __atomic_load_n((const uint16_t *)p, __ATOMIC_RELAXED);
    if (n == 4) return __atomic_load_n((const uint32_t *)p, __ATOMIC_RELAXED);
    if (n == 8) return (int64_t)__atomic_load_n((const uint64_t *)p, __ATOMIC_RELAXED);
    return __atomic_load_n(p, __ATOMIC_RELAXED);
}
void js_copy_from(uint8_t *chars, int64_t at, const char *s, int64_t from, int64_t n) { if (n > 0) memcpy(chars + at, s + from, (size_t)n); }

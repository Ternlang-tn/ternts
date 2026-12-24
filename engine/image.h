// Arrays of an engine written to a file as they are, and mapped back from it: pages nobody writes to are the
// file's own, shared by every process that has it open, and cost nothing to give back.
#include <fcntl.h>
#include <stdbool.h>
#include <stdint.h>
#include <sys/stat.h>
#include <unistd.h>
#if !defined(_WIN32) && !defined(__wasm__)
#include <sys/mman.h>
#endif
static int64_t js_image_page(void) { return 16384; }
static int64_t js_image_mod(const int64_t *xs) { return (int64_t)((uintptr_t)xs & 16383); }
static int64_t js_image_modb(const uint8_t *xs) { return (int64_t)((uintptr_t)xs & 16383); }
static bool js_image_write(int64_t fd, const char *p, int64_t n, int64_t at) {
    while (n > 0) {
        ssize_t k = pwrite((int)fd, p, n > (1 << 30) ? (1 << 30) : (size_t)n, (off_t)at);
        if (k <= 0) return false;
        p += k; n -= k; at += k;
    }
    return true;
}
static bool js_image_read(int64_t fd, char *p, int64_t n, int64_t at) {
    while (n > 0) {
        ssize_t k = pread((int)fd, p, n > (1 << 30) ? (1 << 30) : (size_t)n, (off_t)at);
        if (k <= 0) return false;
        p += k; n -= k; at += k;
    }
    return true;
}
static bool js_image_fill(int64_t fd, char *p, int64_t n, int64_t at) {
#if !defined(_WIN32) && !defined(__wasm__)
    char *lo = (char *)(((uintptr_t)p + 16383) & ~(uintptr_t)16383), *hi = (char *)(((uintptr_t)p + n) & ~(uintptr_t)16383);
    if (hi > lo && (((uintptr_t)p - (uintptr_t)at) & 16383) == 0) {
        if (mmap(lo, (size_t)(hi - lo), PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_FIXED, (int)fd, (off_t)(at + (lo - p))) != (void *)lo) return false;
        return js_image_read(fd, p, lo - p, at) && js_image_read(fd, hi, p + n - hi, at + (hi - p));
    }
#endif
    return js_image_read(fd, p, n, at);
}
// Whole pages of [p, p + n) become new ones, which take no memory until they are written to.
static void js_give_pages(char *p, int64_t n) {
#if !defined(_WIN32) && !defined(__wasm__)
    char *lo = (char *)(((uintptr_t)p + 16383) & ~(uintptr_t)16383), *hi = (char *)(((uintptr_t)p + n) & ~(uintptr_t)16383);
    if (hi - lo >= 1 << 20) mmap(lo, (size_t)(hi - lo), PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON | MAP_FIXED, -1, 0);
#endif
}
static void js_give(int64_t *xs, int64_t from, int64_t to) { js_give_pages((char *)(xs + from), (to - from) * 8); }
static void js_giveb(uint8_t *xs, int64_t from, int64_t to) { js_give_pages((char *)(xs + from), to - from); }
// The next big array starts on a page, as the runtime sees to itself except in the arenas that later engines get.
static void js_image_align(void) {
#if !defined(TERN_COMPACT_REFS) && !defined(_WIN32) && !defined(__wasm__)
    tern_lock(&tern_arena_lock);
    char *to = (char *)(((uintptr_t)tern_arena_cur + 16383) & ~(uintptr_t)16383);
    if (to <= tern_arena_end) tern_arena_cur = to;
    tern_unlock(&tern_arena_lock);
#endif
}
static int64_t js_image_open(const char *path, bool make) { return open(path, make ? O_RDWR | O_CREAT | O_TRUNC : O_RDONLY, 0600); }
static void js_image_close(int64_t fd) { close((int)fd); }
static bool js_image_put(int64_t fd, const int64_t *xs, int64_t n, int64_t at) { return js_image_write(fd, (const char *)xs, n * 8, at); }
static bool js_image_putb(int64_t fd, const uint8_t *xs, int64_t n, int64_t at) { return js_image_write(fd, (const char *)xs, n, at); }
static bool js_image_puts(int64_t fd, const char *s, int64_t n, int64_t at) { return js_image_write(fd, s, n, at); }
static bool js_image_get(int64_t fd, int64_t *xs, int64_t n, int64_t at) { return js_image_fill(fd, (char *)xs, n * 8, at); }
static bool js_image_getb(int64_t fd, uint8_t *xs, int64_t n, int64_t at) { return js_image_fill(fd, (char *)xs, n, at); }
static bool js_image_putf(int64_t fd, const double *xs, int64_t n, int64_t at) { return js_image_write(fd, (const char *)xs, n * 8, at); }
static bool js_image_getf(int64_t fd, double *xs, int64_t n, int64_t at) { return js_image_fill(fd, (char *)xs, n * 8, at); }

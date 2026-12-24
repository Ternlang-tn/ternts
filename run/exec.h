// This process becomes another program: ARGS are separated (and ended) by zeros. Comes back only when it can't.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#if !defined(_WIN32) && !defined(__wasm__)
#include <unistd.h>
static int64_t tn_exec(const char *file, const char *args, int64_t n) {
    char **v = calloc((size_t)n + 1, sizeof *v);
    for (int64_t i = 0; i < n; i++) { v[i] = (char *)args; args += strlen(args) + 1; }
    execvp(file, v);
    free(v);
    return -1;
}
static int64_t tn_symlink(const char *to, const char *at) { return symlink(to, at); }
#else
static int64_t tn_exec(const char *file, const char *args, int64_t n) { (void)file; (void)args; (void)n; return -1; }
static int64_t tn_symlink(const char *to, const char *at) { (void)to; (void)at; return -1; }
#endif

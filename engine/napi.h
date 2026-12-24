// What addon.tn calls in napi.c. `vm` and `op` are only good while the call they came with runs.
#include <stdbool.h>
#include <stdint.h>
typedef int64_t (*addon_op)(void *ud, void *vm, int64_t what, int64_t a, int64_t b, int64_t c, int64_t d);
int64_t addon_memory(uint8_t *chars, int64_t guard);
const char *addon_open(const char *path);
int64_t addon_run(void *vm, addon_op op, void *ud, int64_t what, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e);
int64_t addon_waiting(void);
int64_t addon_wake_fd(void);
void addon_wait(int64_t ms);
void addon_pages(int64_t at, int64_t n, bool used);

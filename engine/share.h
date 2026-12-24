// Memory several engines have at once, and what they do to it (share.tn, atomics.tn).
#include <stdbool.h>
#include <stdint.h>
int64_t js_share_first(uint8_t *chars, int64_t text);
int64_t js_share_new(int64_t size);
void js_share_hold(int64_t id);
void js_share_drop(int64_t id);
int64_t js_share_size(int64_t id);
bool js_share_map(int64_t id, uint8_t *chars, int64_t at);
void js_share_unmap(uint8_t *chars, int64_t at, int64_t n);
int64_t js_share_count(void);
int64_t js_atomic(int64_t op, int64_t kind, uint8_t *chars, int64_t at, int64_t a, int64_t b);
int64_t js_address(uint8_t *chars, int64_t at);
int64_t js_atomic_at(int64_t kind, int64_t address);
void js_store(uint8_t *chars, int64_t at, int64_t n, int64_t v);
void js_copy_from(uint8_t *chars, int64_t at, const char *s, int64_t from, int64_t n);
int64_t js_load(const uint8_t *chars, int64_t at, int64_t n);

// Node-API (napi_*) for compiled add-ons: the C half. An add-on is a shared library that finds these functions in
// the program that loads it. Each checks what it was given, and asks the engine (addon_op in addon.tn) for the rest.
//
// The engine is only reachable while it is calling us: `now` says through what, on that one thread. So a call from
// any other thread, or at a wrong moment, finds nothing there and gets an error code. The exceptions are the
// functions made for other threads, which only touch the queue at the end of this file.
//
// A napi_value is a number: a place in the engine's list of handles, whose contents follow what the collector
// moves. Numbers that aren't in the list are refused, so a stale handle is an error and not a crash.
#include "napi.h"
#include "napi_ops.h"
#ifdef _WIN32                    // (not there yet)
int64_t addon_memory(uint8_t *chars, int64_t guard) { (void)chars; return guard; }
const char *addon_open(const char *path) { (void)path; return "native add-ons can't be loaded on Windows yet"; }
int64_t addon_run(void *vm, addon_op op, void *ud, int64_t what, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e) { (void)vm; (void)op; (void)ud; (void)what; (void)a; (void)b; (void)c; (void)d; (void)e; return 0; }
int64_t addon_waiting(void) { return 0; }
int64_t addon_wake_fd(void) { return -1; }
void addon_wait(int64_t ms) { (void)ms; }
void addon_pages(int64_t at, int64_t n, bool used) { (void)at; (void)n; (void)used; }
#else
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <poll.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <unistd.h>

#ifndef SRC_NODE_API_H_          // (tests/addon/check.sh compiles this against Node's own headers)
#define API __attribute__((visibility("default"), used))
typedef struct napi_env__ *napi_env;
typedef struct napi_value__ *napi_value;
typedef struct napi_ref__ *napi_ref;
typedef struct napi_handle_scope__ *napi_handle_scope;
typedef struct napi_escapable_handle_scope__ *napi_escapable_handle_scope;
typedef struct napi_callback_info__ *napi_callback_info;
typedef struct napi_deferred__ *napi_deferred;
typedef struct napi_callback_scope__ *napi_callback_scope;
typedef struct napi_async_context__ *napi_async_context;
typedef struct napi_async_work__ *napi_async_work;
typedef struct napi_threadsafe_function__ *napi_threadsafe_function;
typedef struct napi_async_cleanup_hook_handle__ *napi_async_cleanup_hook_handle;
typedef uint16_t char16_t;
typedef int napi_property_attributes, napi_valuetype, napi_typedarray_type, napi_key_collection_mode, napi_key_filter,
    napi_key_conversion, napi_threadsafe_function_release_mode, napi_threadsafe_function_call_mode;
enum { napi_static = 1 << 10 };
enum { napi_key_own_only = 1, napi_key_enumerable = 2, napi_key_skip_symbols = 16, napi_key_numbers_to_strings = 1 };
enum { napi_tsfn_release, napi_tsfn_abort };
enum { napi_tsfn_nonblocking, napi_tsfn_blocking };
typedef enum {
    napi_ok, napi_invalid_arg, napi_object_expected, napi_string_expected, napi_name_expected, napi_function_expected,
    napi_number_expected, napi_boolean_expected, napi_array_expected, napi_generic_failure, napi_pending_exception,
    napi_cancelled, napi_escape_called_twice, napi_handle_scope_mismatch, napi_callback_scope_mismatch, napi_queue_full,
    napi_closing, napi_bigint_expected, napi_date_expected, napi_arraybuffer_expected,
    napi_detachable_arraybuffer_expected, napi_would_deadlock, napi_no_external_buffers_allowed, napi_cannot_run_js
} napi_status;
typedef napi_value (*napi_callback)(napi_env, napi_callback_info);
typedef void (*napi_finalize)(napi_env, void *, void *);
typedef napi_env node_api_basic_env;
typedef napi_finalize node_api_basic_finalize;
typedef void (*napi_cleanup_hook)(void *);
typedef void (*napi_async_cleanup_hook)(napi_async_cleanup_hook_handle, void *);
typedef void (*napi_async_execute_callback)(napi_env, void *);
typedef void (*napi_async_complete_callback)(napi_env, napi_status, void *);
typedef void (*napi_threadsafe_function_call_js)(napi_env, napi_value, void *, void *);
typedef struct {
    const char *utf8name; napi_value name;
    napi_callback method, getter, setter; napi_value value;
    napi_property_attributes attributes; void *data;
} napi_property_descriptor;
typedef struct { const char *error_message; void *engine_reserved; uint32_t engine_error_code; napi_status error_code; } napi_extended_error_info;
typedef struct { uint64_t lower, upper; } napi_type_tag;
typedef struct { uint32_t major, minor, patch; const char *release; } napi_node_version;
typedef struct {
    int nm_version; unsigned nm_flags; const char *nm_filename; napi_value (*nm_register_func)(napi_env, napi_value);
    const char *nm_modname; void *nm_priv; void *reserved[4];
} napi_module;
struct uv_loop_s;
#define NAPI_AUTO_LENGTH SIZE_MAX
#else
#define API
#endif

typedef struct now { void *vm; addon_op op; void *ud; struct now *up; } now_t;
static _Thread_local now_t *now;
static uint8_t *mem;                     // the engine's bytes: they stay where they are (addon.tn)

struct hook { void (*fn)(void *); void *arg; struct hook *next; };
struct napi_async_cleanup_hook_handle__ { napi_env env; napi_async_cleanup_hook fn; void *arg; };

struct napi_env__ {                      // one per loaded add-on
    napi_extended_error_info last;
    int64_t id;                          // where the engine keeps its pending exception
    bool throwing;
    int64_t scopes;                      // handle scopes open in the running callback
    int64_t version;
    char *file;
    void *instance; napi_finalize instance_end; void *instance_hint;
    struct hook *hooks;                  // the newest first: that's the order they run in
    struct napi_env__ *next;
};
static napi_env envs;
static int64_t nenvs;

struct napi_ref__ {                      // of the add-on's references, wraps and values with a finalizer
    napi_env env;
    int64_t at;                          // its place in the engine
    uint32_t count;
    bool held;                           // the add-on has it and will delete it; else it goes with its value
    bool wraps;
    bool dead;                           // its value is gone, and `end` ran or is about to
    void *data; napi_finalize end; void *hint;
};
static napi_ref *refs;                   // by place
static int64_t nrefs;

struct napi_callback_info__ { napi_env env; int64_t first, argc; void *data; };
struct napi_escapable_handle_scope__ { int64_t from, slot; bool used; };
struct napi_deferred__ { int64_t at; };
struct napi_async_context__ { int unused; };
struct napi_callback_scope__ { int unused; };

static int64_t ask(int64_t what, int64_t a, int64_t b, int64_t c, int64_t d) { return now->op(now->ud, now->vm, what, a, b, c, d); }
static int64_t out(int64_t i) { return ask(AO_OUT, i, 0, 0, 0); }
#define V(h) ((int64_t)(intptr_t)(h))
#define H(n) ((napi_value)(intptr_t)(n))

static napi_status done(napi_env env, napi_status s) { env->last.error_code = s; env->last.engine_error_code = 0; env->last.engine_reserved = NULL; return s; }

// What an answer of the engine means: 0 and up are answers, THREW an exception that is now this add-on's to handle,
// what is below a status.
#define THREW (-1)
static napi_status status_of(napi_env env, int64_t r) {
    if (r >= 0) return done(env, napi_ok);
    if (r != THREW && r > -1000) return done(env, (napi_status)(-r - 100));
    ask(AO_KEEP_ERROR, env->id, 0, 0, 0);
    env->throwing = true;
    return done(env, r == THREW ? napi_pending_exception : (napi_status)(-r - 1100));
}

#define NEED(env) do { if (!(env)) return napi_invalid_arg; if (!now) return napi_generic_failure; } while (0)
#define ARG(x) do { if (!(x)) return done(env, napi_invalid_arg); } while (0)
// Functions that may run JavaScript don't while an exception is pending.
#define MAY_RUN(env) do { NEED(env); if ((env)->throwing) return done(env, napi_pending_exception); } while (0)
#define TRY(e) do { int64_t r_ = (e); if (r_ < 0) return status_of(env, r_); } while (0)
#define GIVE(e) do { int64_t h_ = (e); if (h_ < 0) return status_of(env, h_); *result = H(h_); return done(env, napi_ok); } while (0)
#define OK return done(env, napi_ok)

static const char *const messages[] = {
    NULL, "Invalid argument", "An object was expected", "A string was expected", "A string or symbol was expected",
    "A function was expected", "A number was expected", "A boolean was expected", "An array was expected",
    "Unknown failure", "An exception is pending", "The async work item was cancelled",
    "napi_escape_handle already called on scope", "Invalid handle scope usage", "Invalid callback scope usage",
    "Thread-safe function queue is full", "Thread-safe function handle is closing", "A bigint was expected",
    "A date was expected", "An arraybuffer was expected", "A detachable arraybuffer was expected",
    "Main thread would deadlock", "External buffers are not allowed", "Cannot run JavaScript",
};

API napi_status napi_get_last_error_info(node_api_basic_env env, const napi_extended_error_info **result) {
    if (!env) return napi_invalid_arg;
    ARG(result);
    env->last.error_message = messages[env->last.error_code];
    *result = &env->last;
    return napi_ok;
}

// ---------------------------------------------------------------- making values

API napi_status napi_get_undefined(napi_env env, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_VALUE, 0, 0, 0, 0)); }
API napi_status napi_get_null(napi_env env, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_VALUE, 1, 0, 0, 0)); }
API napi_status napi_get_boolean(napi_env env, bool value, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_VALUE, value ? 3 : 2, 0, 0, 0)); }
API napi_status napi_get_global(napi_env env, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_VALUE, 4, 0, 0, 0)); }
API napi_status napi_create_object(napi_env env, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_OBJECT, 0, 0, 0, 0)); }
API napi_status napi_create_array(napi_env env, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_ARRAY, 0, 0, 0, 0)); }
API napi_status napi_create_array_with_length(napi_env env, size_t length, napi_value *result) {
    NEED(env); ARG(result);
    ARG(length <= UINT32_MAX);
    GIVE(ask(AO_ARRAY, (int64_t)length, 0, 0, 0));
}

static int64_t number(double x) { int64_t b; memcpy(&b, &x, 8); return ask(AO_NUMBER, b, 0, 0, 0); }
API napi_status napi_create_double(napi_env env, double value, napi_value *result) { NEED(env); ARG(result); GIVE(number(value)); }
API napi_status napi_create_int32(napi_env env, int32_t value, napi_value *result) { NEED(env); ARG(result); GIVE(number(value)); }
API napi_status napi_create_uint32(napi_env env, uint32_t value, napi_value *result) { NEED(env); ARG(result); GIVE(number(value)); }
API napi_status napi_create_int64(napi_env env, int64_t value, napi_value *result) { NEED(env); ARG(result); GIVE(number((double)value)); }

// One code point of UTF-8; what isn't UTF-8 is U+FFFD, a piece at a time as browsers and Node do it.
static uint32_t rune(const uint8_t *s, size_t n, size_t *i) {
    uint32_t c = s[*i], lo = 0x80, hi = 0xBF;
    (*i)++;
    if (c < 0x80) return c;
    int more = c >= 0xC2 && c <= 0xDF ? 1 : c >= 0xE0 && c <= 0xEF ? 2 : c >= 0xF0 && c <= 0xF4 ? 3 : 0;
    if (!more) return 0xFFFD;
    if (c == 0xE0) lo = 0xA0;
    if (c == 0xED) hi = 0x9F;
    if (c == 0xF0) lo = 0x90;
    if (c == 0xF4) hi = 0x8F;
    c &= 0x3F >> more;
    while (more--) {
        if (*i >= n || s[*i] < lo || s[*i] > hi) return 0xFFFD;
        c = c << 6 | (s[(*i)++] & 63);
        lo = 0x80; hi = 0xBF;
    }
    return c;
}

static int64_t text_room(int64_t wide, size_t units, uint8_t **to) {
    int64_t h = ask(AO_TEXT, wide, (int64_t)units, 0, 0);
    if (h >= 0) *to = mem + out(0);
    return h;
}

static int64_t text8(const char *str, size_t n) {
    const uint8_t *s = (const uint8_t *)str;
    size_t units = 0, i = 0;
    bool wide = false, plain = true;
    while (i < n && s[i] < 0x80) i++;
    units = i;
    while (i < n) {
        uint32_t c = rune(s, n, &i);
        if (c > 0xFF) wide = true;
        if (c > 0x7F) plain = false;
        units += c > 0xFFFF ? 2 : 1;
    }
    uint8_t *to;
    int64_t h = text_room(wide, units, &to);
    if (h < 0) return h;
    if (plain) { if (n) memcpy(to, s, n); return h; }
    for (i = 0; i < n;) {
        uint32_t c = rune(s, n, &i);
        if (!wide) { *to++ = (uint8_t)c; continue; }
        if (c > 0xFFFF) {
            uint32_t d = 0xD800 + ((c - 0x10000) >> 10);
            *to++ = (uint8_t)d; *to++ = (uint8_t)(d >> 8);
            c = 0xDC00 + (c & 0x3FF);
        }
        *to++ = (uint8_t)c; *to++ = (uint8_t)(c >> 8);
    }
    return h;
}

static int64_t text1(const char *s, size_t n) {
    uint8_t *to;
    int64_t h = text_room(0, n, &to);
    if (h >= 0 && n) memcpy(to, s, n);
    return h;
}

static int64_t text2(const char16_t *s, size_t n) {
    uint8_t *to;
    bool wide = false;
    for (size_t i = 0; i < n; i++) if (s[i] > 0xFF) wide = true;     // (narrow text has one form only)
    int64_t h = text_room(wide, n, &to);
    if (h < 0 || !n) return h;
    if (wide) memcpy(to, s, n * 2);
    else for (size_t i = 0; i < n; i++) to[i] = (uint8_t)s[i];
    return h;
}

#define TEXT_LENGTH(str, length, len) do { \
    ARG(str || (length) == 0); ARG(result); ARG((length) == NAPI_AUTO_LENGTH || (length) <= INT_MAX); \
    if ((length) == NAPI_AUTO_LENGTH) (length) = (len); \
    ARG((length) <= INT_MAX); } while (0)
static size_t len16(const char16_t *s) { size_t n = 0; while (s[n]) n++; return n; }

API napi_status napi_create_string_utf8(napi_env env, const char *str, size_t length, napi_value *result) { NEED(env); TEXT_LENGTH(str, length, strlen(str)); GIVE(text8(str, length)); }
API napi_status napi_create_string_latin1(napi_env env, const char *str, size_t length, napi_value *result) { NEED(env); TEXT_LENGTH(str, length, strlen(str)); GIVE(text1(str, length)); }
API napi_status napi_create_string_utf16(napi_env env, const char16_t *str, size_t length, napi_value *result) { NEED(env); TEXT_LENGTH(str, length, len16(str)); GIVE(text2(str, length)); }
API napi_status node_api_create_property_key_utf8(napi_env env, const char *str, size_t length, napi_value *result) { return napi_create_string_utf8(env, str, length, result); }
API napi_status node_api_create_property_key_latin1(napi_env env, const char *str, size_t length, napi_value *result) { return napi_create_string_latin1(env, str, length, result); }
API napi_status node_api_create_property_key_utf16(napi_env env, const char16_t *str, size_t length, napi_value *result) { return napi_create_string_utf16(env, str, length, result); }

// The engine's text is all its own, so these copy; the interface has `copied` for engines that do.
API napi_status node_api_create_external_string_latin1(napi_env env, char *str, size_t length, node_api_basic_finalize end, void *hint, napi_value *result, bool *copied) {
    napi_status s = napi_create_string_latin1(env, str, length, result);
    if (s != napi_ok) return s;
    if (copied) *copied = true;
    if (end) end(env, str, hint);
    return napi_ok;
}
API napi_status node_api_create_external_string_utf16(napi_env env, char16_t *str, size_t length, node_api_basic_finalize end, void *hint, napi_value *result, bool *copied) {
    napi_status s = napi_create_string_utf16(env, str, length, result);
    if (s != napi_ok) return s;
    if (copied) *copied = true;
    if (end) end(env, str, hint);
    return napi_ok;
}

API napi_status napi_create_symbol(napi_env env, napi_value description, napi_value *result) { NEED(env); ARG(result); GIVE(ask(AO_SYMBOL, V(description), 0, 0, 0)); }

enum { E_ERROR, E_TYPE, E_RANGE, E_SYNTAX };
static napi_status throw_text(napi_env env, int kind, const char *code, const char *msg);

// The functions in napi.js: `which`, with up to four values.
static int64_t js(int64_t which, int n, const int64_t *v) {
    for (int i = 0; i < n; i++) { int64_t r = ask(AO_ARG, v[i], 0, 0, 0); if (r < 0) return r; }
    return ask(AO_JS, which, 0, 0, 0);
}
#define JS(which, ...) js(which, sizeof((int64_t[]){ __VA_ARGS__ }) / 8, (int64_t[]){ __VA_ARGS__ })
static int64_t yes(int64_t h) { return h < 0 ? h : ask(AO_TRUTHY, h, 0, 0, 0); }

API napi_status node_api_symbol_for(napi_env env, const char *str, size_t length, napi_value *result) {
    NEED(env); TEXT_LENGTH(str, length, strlen(str));
    int64_t s = text8(str, length); TRY(s);
    GIVE(JS(AJ_SYMBOL_FOR, s));
}

API napi_status napi_create_bigint_int64(napi_env env, int64_t value, napi_value *result) { NEED(env); ARG(result); ask(AO_WORD, value < 0 ? (int64_t)(0 - (uint64_t)value) : value, 0, 0, 0); GIVE(ask(AO_BIG, value < 0, 0, 0, 0)); }
API napi_status napi_create_bigint_uint64(napi_env env, uint64_t value, napi_value *result) { NEED(env); ARG(result); ask(AO_WORD, (int64_t)value, 0, 0, 0); GIVE(ask(AO_BIG, 0, 0, 0, 0)); }
API napi_status napi_create_bigint_words(napi_env env, int sign, size_t count, const uint64_t *words, napi_value *result) {
    MAY_RUN(env); ARG(words); ARG(result); ARG(count <= INT_MAX);
    if (count > 1 << 24) return throw_text(env, E_RANGE, NULL, "Maximum BigInt size exceeded"), done(env, napi_pending_exception);
    for (size_t i = 0; i < count; i++) ask(AO_WORD, (int64_t)words[i], 0, 0, 0);
    GIVE(ask(AO_BIG, sign != 0, 0, 0, 0));
}

API napi_status napi_create_date(napi_env env, double time, napi_value *result) {
    MAY_RUN(env); ARG(result);
    int64_t t = number(time); TRY(t);
    GIVE(JS(AJ_DATE, t));
}

// ---------------------------------------------------------------- reading values

API napi_status napi_typeof(napi_env env, napi_value value, napi_valuetype *result) {
    NEED(env); ARG(value); ARG(result);
    int64_t t = ask(AO_TYPEOF, V(value), 0, 0, 0); TRY(t);
    *result = (napi_valuetype)t;
    OK;
}

static int64_t double_of(napi_value v, double *x) {
    int64_t r = ask(AO_AS_NUMBER, V(v), 0, 0, 0);
    if (r < 0) return r;
    int64_t b = out(0);
    memcpy(x, &b, 8);
    return 0;
}
static int32_t wrap32(double x) {         // ToInt32
    if (!(x - x == 0)) return 0;
    if (x >= -2147483648.0 && x <= 2147483647.0) return (int32_t)x;
    double m = __builtin_trunc(x);
    m = __builtin_fmod(m, 4294967296.0);
    if (m < 0) m += 4294967296.0;
    return (int32_t)(uint32_t)m;
}
API napi_status napi_get_value_double(napi_env env, napi_value value, double *result) { NEED(env); ARG(value); ARG(result); TRY(double_of(value, result)); OK; }
API napi_status napi_get_value_int32(napi_env env, napi_value value, int32_t *result) { NEED(env); ARG(value); ARG(result); double x; TRY(double_of(value, &x)); *result = wrap32(x); OK; }
API napi_status napi_get_value_uint32(napi_env env, napi_value value, uint32_t *result) { NEED(env); ARG(value); ARG(result); double x; TRY(double_of(value, &x)); *result = (uint32_t)wrap32(x); OK; }
API napi_status napi_get_value_int64(napi_env env, napi_value value, int64_t *result) {
    NEED(env); ARG(value); ARG(result);
    double x; TRY(double_of(value, &x));
    *result = !(x - x == 0) ? 0 : x >= 9223372036854775808.0 ? INT64_MAX : x <= -9223372036854775808.0 ? INT64_MIN : (int64_t)x;
    OK;
}
API napi_status napi_get_value_bool(napi_env env, napi_value value, bool *result) {
    NEED(env); ARG(value); ARG(result);
    int64_t r = ask(AO_AS_BOOL, V(value), 0, 0, 0); TRY(r);
    *result = r;
    OK;
}

// A string's units: where they are, how many, whether each takes two bytes.
typedef struct { const uint8_t *at; size_t n; bool wide; } units_t;
static int64_t units_of(napi_value v, units_t *u) {
    int64_t r = ask(AO_AS_TEXT, V(v), 0, 0, 0);
    if (r < 0) return r;
    *u = (units_t){ mem + out(0), (size_t)out(1), r == 1 };
    return 0;
}
static uint32_t unit(const units_t *u, size_t i) { return u->wide ? u->at[i * 2] | (uint32_t)u->at[i * 2 + 1] << 8 : u->at[i]; }

API napi_status napi_get_value_string_utf8(napi_env env, napi_value value, char *buf, size_t bufsize, size_t *result) {
    NEED(env); ARG(value);
    units_t u; TRY(units_of(value, &u));
    if (!buf) ARG(result);
    size_t most = buf ? (bufsize ? bufsize - 1 : 0) : SIZE_MAX, n = 0;
    for (size_t i = 0; i < u.n;) {
        uint32_t c = unit(&u, i++);
        if (c >= 0xD800 && c < 0xE000) {
            uint32_t d = c < 0xDC00 && i < u.n ? unit(&u, i) : 0;
            if (d >= 0xDC00 && d < 0xE000) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; }
            else c = 0xFFFD;
        }
        size_t w = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
        if (n + w > most) break;                 // (never part of a character)
        if (buf) {
            uint8_t *p = (uint8_t *)buf + n;
            if (w == 1) p[0] = (uint8_t)c;
            else {
                for (size_t k = w - 1; k > 0; k--) { p[k] = 0x80 | (c & 63); c >>= 6; }
                p[0] = (uint8_t)((0xF00 >> w) | c);
            }
        }
        n += w;
    }
    if (buf && bufsize) buf[n] = 0;
    if (result) *result = n;
    OK;
}
API napi_status napi_get_value_string_latin1(napi_env env, napi_value value, char *buf, size_t bufsize, size_t *result) {
    NEED(env); ARG(value);
    units_t u; TRY(units_of(value, &u));
    if (!buf) { ARG(result); *result = u.n; OK; }
    size_t n = bufsize ? (u.n < bufsize - 1 ? u.n : bufsize - 1) : 0;
    for (size_t i = 0; i < n; i++) buf[i] = (char)unit(&u, i);
    if (bufsize) buf[n] = 0;
    if (result) *result = n;
    OK;
}
API napi_status napi_get_value_string_utf16(napi_env env, napi_value value, char16_t *buf, size_t bufsize, size_t *result) {
    NEED(env); ARG(value);
    units_t u; TRY(units_of(value, &u));
    if (!buf) { ARG(result); *result = u.n; OK; }
    size_t n = bufsize ? (u.n < bufsize - 1 ? u.n : bufsize - 1) : 0;
    for (size_t i = 0; i < n; i++) buf[i] = (char16_t)unit(&u, i);
    if (bufsize) buf[n] = 0;
    if (result) *result = n;
    OK;
}

API napi_status napi_get_value_bigint_words(napi_env env, napi_value value, int *sign, size_t *count, uint64_t *words) {
    NEED(env); ARG(value); ARG(count);
    int64_t n = ask(AO_AS_BIG, V(value), 0, 0, 0); TRY(n);
    if (sign || words) {
        ARG(sign); ARG(words);
        *sign = (int)out(0);
        for (int64_t i = 0; i < n && (size_t)i < *count; i++) words[i] = (uint64_t)out(1 + i);
    }
    *count = (size_t)n;
    OK;
}
API napi_status napi_get_value_bigint_uint64(napi_env env, napi_value value, uint64_t *result, bool *lossless) {
    NEED(env); ARG(value); ARG(result); ARG(lossless);
    int64_t n = ask(AO_AS_BIG, V(value), 0, 0, 0); TRY(n);
    uint64_t x = n ? (uint64_t)out(1) : 0;
    bool neg = out(0);
    *result = neg ? 0 - x : x;
    *lossless = n <= 1 && !neg;
    OK;
}
API napi_status napi_get_value_bigint_int64(napi_env env, napi_value value, int64_t *result, bool *lossless) {
    NEED(env); ARG(value); ARG(result); ARG(lossless);
    int64_t n = ask(AO_AS_BIG, V(value), 0, 0, 0); TRY(n);
    uint64_t x = n ? (uint64_t)out(1) : 0;
    bool neg = out(0);
    *result = (int64_t)(neg ? 0 - x : x);
    *lossless = n <= 1 && (neg ? x <= (uint64_t)1 << 63 : x <= INT64_MAX);
    OK;
}

API napi_status napi_get_date_value(napi_env env, napi_value value, double *result) {
    MAY_RUN(env); ARG(value); ARG(result);
    int64_t t = JS(AJ_TIME, V(value)); TRY(t);
    if (ask(AO_TYPEOF, t, 0, 0, 0) == AT_UNDEFINED) return done(env, napi_date_expected);
    TRY(double_of(H(t), result));
    OK;
}

#define IS(name, kind) API napi_status name(napi_env env, napi_value value, bool *result) { \
    NEED(env); ARG(value); ARG(result); int64_t r = ask(AO_IS, V(value), kind, 0, 0); TRY(r); *result = r; OK; }
IS(napi_is_array, AK_ARRAY)
IS(napi_is_arraybuffer, AK_BUFFER)
IS(napi_is_typedarray, AK_TYPED)
IS(napi_is_error, AK_ERROR)
API napi_status napi_is_date(napi_env env, napi_value value, bool *result) {
    NEED(env); ARG(value); ARG(result);
    int64_t t = JS(AJ_TIME, V(value)); TRY(t);
    *result = ask(AO_TYPEOF, t, 0, 0, 0) != AT_UNDEFINED;
    OK;
}
IS(napi_is_promise, AK_PROMISE)
#define IS_JS(name, which) API napi_status name(napi_env env, napi_value value, bool *result) { \
    NEED(env); ARG(value); ARG(result); int64_t r = yes(JS(which, V(value))); TRY(r); *result = r; OK; }
IS_JS(napi_is_dataview, AJ_IS_VIEW)
IS_JS(napi_is_detached_arraybuffer, AJ_IS_DETACHED)
API napi_status node_api_is_sharedarraybuffer(napi_env env, napi_value value, bool *result) { NEED(env); ARG(value); ARG(result); int64_t r = yes(JS(AJ_IS_SHARED, V(value))); TRY(r); *result = r; OK; }
API napi_status napi_is_buffer(napi_env env, napi_value value, bool *result) {       // any view will do, as in Node
    napi_status s = napi_is_typedarray(env, value, result);
    return s != napi_ok || *result ? s : napi_is_dataview(env, value, result);
}

API napi_status napi_strict_equals(napi_env env, napi_value lhs, napi_value rhs, bool *result) { MAY_RUN(env); ARG(lhs); ARG(rhs); ARG(result); int64_t r = ask(AO_SAME, V(lhs), V(rhs), 0, 0); TRY(r); *result = r; OK; }
API napi_status napi_coerce_to_bool(napi_env env, napi_value value, napi_value *result) { MAY_RUN(env); ARG(value); ARG(result); int64_t r = ask(AO_TRUTHY, V(value), 0, 0, 0); TRY(r); GIVE(ask(AO_VALUE, r ? 3 : 2, 0, 0, 0)); }
API napi_status napi_coerce_to_number(napi_env env, napi_value value, napi_value *result) { MAY_RUN(env); ARG(value); ARG(result); GIVE(ask(AO_COERCE, V(value), 0, 0, 0)); }
API napi_status napi_coerce_to_string(napi_env env, napi_value value, napi_value *result) { MAY_RUN(env); ARG(value); ARG(result); GIVE(ask(AO_COERCE, V(value), 1, 0, 0)); }
API napi_status napi_coerce_to_object(napi_env env, napi_value value, napi_value *result) { MAY_RUN(env); ARG(value); ARG(result); GIVE(ask(AO_COERCE, V(value), 2, 0, 0)); }

// ---------------------------------------------------------------- objects

// How a key is given: a value, a number, or a text made just now (whose handle isn't needed after).
enum { K_VALUE, K_INDEX, K_TEXT };
#define NAME_KEY(name) ARG(name); int64_t k = text8(name, strlen(name)); TRY(k)

API napi_status napi_get_property(napi_env env, napi_value object, napi_value key, napi_value *result) { MAY_RUN(env); ARG(key); ARG(result); ARG(object); GIVE(ask(AO_GET, V(object), V(key), K_VALUE, 0)); }
API napi_status napi_get_named_property(napi_env env, napi_value object, const char *name, napi_value *result) { MAY_RUN(env); ARG(result); ARG(object); NAME_KEY(name); GIVE(ask(AO_GET, V(object), k, K_TEXT, 0)); }
API napi_status napi_get_element(napi_env env, napi_value object, uint32_t index, napi_value *result) { MAY_RUN(env); ARG(result); ARG(object); GIVE(ask(AO_GET, V(object), index, K_INDEX, 0)); }
API napi_status napi_set_property(napi_env env, napi_value object, napi_value key, napi_value value) { MAY_RUN(env); ARG(key); ARG(value); ARG(object); return status_of(env, ask(AO_SET, V(object), V(key), K_VALUE, V(value))); }
API napi_status napi_set_named_property(napi_env env, napi_value object, const char *name, napi_value value) { MAY_RUN(env); ARG(value); ARG(object); NAME_KEY(name); return status_of(env, ask(AO_SET, V(object), k, K_TEXT, V(value))); }
API napi_status napi_set_element(napi_env env, napi_value object, uint32_t index, napi_value value) { MAY_RUN(env); ARG(value); ARG(object); return status_of(env, ask(AO_SET, V(object), index, K_INDEX, V(value))); }
static napi_status has(napi_env env, napi_value object, int64_t key, int kind, bool own, bool *result) {
    int64_t r = ask(AO_HAS, V(object), key, kind, own); TRY(r);
    *result = r;
    OK;
}
API napi_status napi_has_property(napi_env env, napi_value object, napi_value key, bool *result) { MAY_RUN(env); ARG(result); ARG(key); ARG(object); return has(env, object, V(key), K_VALUE, false, result); }
API napi_status napi_has_own_property(napi_env env, napi_value object, napi_value key, bool *result) { MAY_RUN(env); ARG(key); ARG(result); ARG(object); return has(env, object, V(key), K_VALUE, true, result); }
API napi_status napi_has_named_property(napi_env env, napi_value object, const char *name, bool *result) { MAY_RUN(env); ARG(result); ARG(object); NAME_KEY(name); return has(env, object, k, K_TEXT, false, result); }
API napi_status napi_has_element(napi_env env, napi_value object, uint32_t index, bool *result) { MAY_RUN(env); ARG(result); ARG(object); return has(env, object, index, K_INDEX, false, result); }
API napi_status napi_delete_property(napi_env env, napi_value object, napi_value key, bool *result) { MAY_RUN(env); ARG(key); ARG(object); int64_t r = ask(AO_DELETE, V(object), V(key), K_VALUE, 0); TRY(r); if (result) *result = r; OK; }
API napi_status napi_delete_element(napi_env env, napi_value object, uint32_t index, bool *result) { MAY_RUN(env); ARG(object); int64_t r = ask(AO_DELETE, V(object), index, K_INDEX, 0); TRY(r); if (result) *result = r; OK; }
API napi_status napi_get_array_length(napi_env env, napi_value value, uint32_t *result) { NEED(env); ARG(value); ARG(result); int64_t n = ask(AO_LENGTH, V(value), 0, 0, 0); TRY(n); *result = (uint32_t)n; OK; }
API napi_status napi_get_prototype(napi_env env, napi_value object, napi_value *result) { NEED(env); ARG(object); ARG(result); GIVE(ask(AO_PROTO, V(object), 0, 0, 0)); }

API napi_status napi_get_all_property_names(napi_env env, napi_value object, napi_key_collection_mode mode, napi_key_filter filter, napi_key_conversion conversion, napi_value *result) {
    MAY_RUN(env); ARG(result); ARG(object);
    ARG(mode == 0 || mode == napi_key_own_only); ARG(conversion == 0 || conversion == napi_key_numbers_to_strings);
    TRY(ask(AO_IS, V(object), AK_OBJECT, 0, 0));
    int64_t f = number((filter & 31) | (mode == napi_key_own_only ? 32 : 0) | (conversion == napi_key_numbers_to_strings ? 64 : 0)); TRY(f);
    GIVE(JS(AJ_KEYS, V(object), f));
}
API napi_status napi_get_property_names(napi_env env, napi_value object, napi_value *result) {
    return napi_get_all_property_names(env, object, (napi_key_collection_mode)0, (napi_key_filter)(napi_key_enumerable | napi_key_skip_symbols), (napi_key_conversion)napi_key_numbers_to_strings, result);
}
static napi_status on_object(napi_env env, napi_value object, int which) {
    MAY_RUN(env); ARG(object);
    TRY(ask(AO_IS, V(object), AK_OBJECT, 0, 0));
    return status_of(env, JS(which, V(object)));
}
API napi_status napi_object_freeze(napi_env env, napi_value object) { return on_object(env, object, AJ_FREEZE); }
API napi_status napi_object_seal(napi_env env, napi_value object) { return on_object(env, object, AJ_SEAL); }

API napi_status napi_instanceof(napi_env env, napi_value object, napi_value constructor, bool *result) {
    MAY_RUN(env); ARG(object); ARG(result);
    *result = false;
    ARG(constructor);
    int64_t t = ask(AO_TYPEOF, V(constructor), 0, 0, 0); TRY(t);
    if (t != AT_FUNCTION) { throw_text(env, E_TYPE, "ERR_NAPI_CONS_FUNCTION", "Constructor must be a function"); return done(env, napi_function_expected); }
    int64_t r = ask(AO_INSTANCE, V(object), V(constructor), 0, 0); TRY(r);
    *result = r;
    OK;
}

// napi_type_tag_object marks an object as the add-on's own kind, so that it isn't handed another's.
static int64_t tag_text(const napi_type_tag *t) { char s[40]; int n = snprintf(s, sizeof s, "%llx.%llx", (unsigned long long)t->lower, (unsigned long long)t->upper); return text1(s, (size_t)n); }
API napi_status napi_type_tag_object(napi_env env, napi_value object, const napi_type_tag *tag) {
    MAY_RUN(env); ARG(object); ARG(tag);
    TRY(ask(AO_IS, V(object), AK_OBJECT, 0, 0));
    int64_t t = tag_text(tag); TRY(t);
    int64_t r = yes(JS(AJ_TAG, V(object), t)); TRY(r);
    return done(env, r ? napi_ok : napi_invalid_arg);
}
API napi_status napi_check_object_type_tag(napi_env env, napi_value object, const napi_type_tag *tag, bool *result) {
    MAY_RUN(env); ARG(object); ARG(tag); ARG(result);
    TRY(ask(AO_IS, V(object), AK_OBJECT, 0, 0));
    int64_t t = tag_text(tag); TRY(t);
    int64_t r = yes(JS(AJ_HAS_TAG, V(object), t)); TRY(r);
    *result = r;
    OK;
}

// ---------------------------------------------------------------- functions and classes

static int64_t function(napi_env env, napi_callback cb, void *data, int64_t name) {
    return ask(AO_FUNCTION, (int64_t)(intptr_t)cb, (int64_t)(intptr_t)data, (int64_t)(intptr_t)env, name);
}
API napi_status napi_create_function(napi_env env, const char *utf8name, size_t length, napi_callback cb, void *data, napi_value *result) {
    MAY_RUN(env); ARG(result); ARG(cb);
    ARG(length == NAPI_AUTO_LENGTH || length <= INT_MAX);
    int64_t name = utf8name ? text8(utf8name, length == NAPI_AUTO_LENGTH ? strlen(utf8name) : length) : 0; TRY(name);
    GIVE(function(env, cb, data, name));
}

API napi_status napi_get_cb_info(napi_env env, napi_callback_info info, size_t *argc, napi_value *argv, napi_value *this_arg, void **data) {
    NEED(env); ARG(info);
    if (argv) {
        ARG(argc);
        size_t i = 0, most = *argc;
        for (; i < most && i < (size_t)info->argc; i++) argv[i] = H(info->first + 2 + (int64_t)i);
        if (i < most) {
            int64_t u = ask(AO_VALUE, 0, 0, 0, 0); TRY(u);
            for (; i < most; i++) argv[i] = H(u);
        }
    }
    if (argc) *argc = (size_t)info->argc;
    if (this_arg) *this_arg = H(info->first);
    if (data) *data = info->data;
    OK;
}
API napi_status napi_get_new_target(napi_env env, napi_callback_info info, napi_value *result) {
    NEED(env); ARG(info); ARG(result);
    *result = ask(AO_TYPEOF, info->first + 1, 0, 0, 0) == AT_UNDEFINED ? NULL : H(info->first + 1);
    OK;
}

static int64_t with_args(size_t argc, const napi_value *argv) {
    for (size_t i = 0; i < argc; i++) { int64_t r = ask(AO_ARG, V(argv[i]), 0, 0, 0); if (r < 0) return r; }
    return 0;
}
API napi_status napi_call_function(napi_env env, napi_value recv, napi_value func, size_t argc, const napi_value *argv, napi_value *result) {
    MAY_RUN(env); ARG(recv); ARG(func);
    if (argc) ARG(argv);
    TRY(with_args(argc, argv));
    int64_t r = ask(AO_CALL, V(func), V(recv), 0, 0); TRY(r);
    if (result) *result = H(r);
    OK;
}
API napi_status napi_new_instance(napi_env env, napi_value constructor, size_t argc, const napi_value *argv, napi_value *result) {
    MAY_RUN(env); ARG(constructor);
    if (argc) ARG(argv);
    ARG(result);
    TRY(with_args(argc, argv));
    GIVE(ask(AO_CALL, V(constructor), 0, 1, 0));
}

static napi_status property(napi_env env, int64_t object, bool method, const napi_property_descriptor *p) {
    int64_t name = 0, attrs = p->attributes & 7;
    int64_t from = ask(AO_MARK, 0, 0, 0, 0);
    if (p->utf8name) name = text8(p->utf8name, strlen(p->utf8name));
    else {
        ARG(p->name);
        name = V(p->name);
        int64_t t = ask(AO_TYPEOF, name, 0, 0, 0); TRY(t);
        if (t != AT_STRING && t != AT_SYMBOL) return done(env, napi_name_expected);
    }
    TRY(name);
    int64_t r;
    if (p->getter || p->setter) {
        int64_t get = p->getter ? function(env, p->getter, p->data, 0) : 0; TRY(get);       // (nameless, as in Node)
        int64_t set = p->setter ? function(env, p->setter, p->data, 0) : 0; TRY(set);
        r = ask(AO_ACCESSOR, object, name, get << 32 | set, attrs);
    } else {
        int64_t v = p->method ? function(env, p->method, p->data, method ? name : 0) : V(p->value); TRY(v);
        if (!v) return done(env, napi_invalid_arg);
        if (p->method && method) TRY(ask(AO_METHOD, v, object, 0, 0));
        r = ask(AO_DEFINE, object, name, v, attrs);
    }
    TRY(r);
    if (r == 1) return done(env, p->method ? napi_generic_failure : napi_invalid_arg);
    ask(AO_CUT, from, 0, 0, 0);
    OK;
}
API napi_status napi_define_properties(napi_env env, napi_value object, size_t count, const napi_property_descriptor *properties) {
    MAY_RUN(env);
    if (count) ARG(properties);
    ARG(object);
    int64_t o = ask(AO_COERCE, V(object), 2, 0, 0); TRY(o);
    for (size_t i = 0; i < count; i++) { napi_status s = property(env, o, false, &properties[i]); if (s != napi_ok) return s; }
    OK;
}
API napi_status napi_define_class(napi_env env, const char *utf8name, size_t length, napi_callback constructor, void *data, size_t count, const napi_property_descriptor *properties, napi_value *result) {
    MAY_RUN(env); ARG(result); ARG(constructor);
    if (count) ARG(properties);
    ARG(utf8name); ARG(length == NAPI_AUTO_LENGTH || length <= INT_MAX);
    int64_t name = text8(utf8name, length == NAPI_AUTO_LENGTH ? strlen(utf8name) : length); TRY(name);
    int64_t f = function(env, constructor, data, name); TRY(f);
    int64_t proto = ask(AO_CLASS, f, 0, 0, 0); TRY(proto);
    for (size_t i = 0; i < count; i++) {
        bool fixed = properties[i].attributes & napi_static;
        napi_status s = property(env, fixed ? f : proto, !fixed, &properties[i]);
        if (s != napi_ok) return s;
    }
    GIVE(f);
}
API napi_status napi_create_object_with_properties(napi_env env, napi_value prototype, napi_value *names, napi_value *values, size_t count, napi_value *result) {
    MAY_RUN(env); ARG(result);
    if (count) { ARG(names); ARG(values); }
    int64_t o = ask(AO_OBJECT, V(prototype), 0, 0, 0); TRY(o);
    for (size_t i = 0; i < count; i++) {
        int64_t t = ask(AO_TYPEOF, V(names[i]), 0, 0, 0); TRY(t);
        if (t != AT_STRING && t != AT_SYMBOL) return done(env, napi_name_expected);
        TRY(ask(AO_DEFINE, o, V(names[i]), V(values[i]), 7));
    }
    GIVE(o);
}

API napi_status napi_run_script(napi_env env, napi_value script, napi_value *result) {
    MAY_RUN(env); ARG(script); ARG(result);
    int64_t t = ask(AO_TYPEOF, V(script), 0, 0, 0); TRY(t);
    if (t != AT_STRING) return done(env, napi_string_expected);
    int64_t r = JS(AJ_EVAL, V(script));
    if (r == THREW) { status_of(env, r); return done(env, napi_generic_failure); }
    GIVE(r);
}

// ---------------------------------------------------------------- errors

static int64_t make_error(int kind, int64_t code, int64_t msg) {
    int64_t k = number(kind);
    return code ? JS(AJ_ERROR, k, msg, code) : JS(AJ_ERROR, k, msg);
}
static napi_status error_value(napi_env env, int kind, napi_value code, napi_value msg, napi_value *result) {
    NEED(env); ARG(msg); ARG(result);
    int64_t t = ask(AO_TYPEOF, V(msg), 0, 0, 0); TRY(t);
    if (t != AT_STRING) return done(env, napi_string_expected);
    if (code) { t = ask(AO_TYPEOF, V(code), 0, 0, 0); TRY(t); if (t != AT_STRING) return done(env, napi_string_expected); }
    GIVE(make_error(kind, V(code), V(msg)));
}
API napi_status napi_create_error(napi_env env, napi_value code, napi_value msg, napi_value *result) { return error_value(env, E_ERROR, code, msg, result); }
API napi_status napi_create_type_error(napi_env env, napi_value code, napi_value msg, napi_value *result) { return error_value(env, E_TYPE, code, msg, result); }
API napi_status napi_create_range_error(napi_env env, napi_value code, napi_value msg, napi_value *result) { return error_value(env, E_RANGE, code, msg, result); }
API napi_status node_api_create_syntax_error(napi_env env, napi_value code, napi_value msg, napi_value *result) { return error_value(env, E_SYNTAX, code, msg, result); }

API napi_status napi_throw(napi_env env, napi_value error) {
    MAY_RUN(env); ARG(error);
    TRY(ask(AO_THROW, V(error), env->id, 0, 0));
    env->throwing = true;
    OK;
}
static napi_status throw_text(napi_env env, int kind, const char *code, const char *msg) {
    MAY_RUN(env);
    int64_t m = text8(msg ? msg : "", msg ? strlen(msg) : 0); TRY(m);
    int64_t c = code ? text8(code, strlen(code)) : 0; TRY(c);
    int64_t e = make_error(kind, c, m); TRY(e);
    return napi_throw(env, H(e));
}
API napi_status napi_throw_error(napi_env env, const char *code, const char *msg) { return throw_text(env, E_ERROR, code, msg); }
API napi_status napi_throw_type_error(napi_env env, const char *code, const char *msg) { return throw_text(env, E_TYPE, code, msg); }
API napi_status napi_throw_range_error(napi_env env, const char *code, const char *msg) { return throw_text(env, E_RANGE, code, msg); }
API napi_status node_api_throw_syntax_error(napi_env env, const char *code, const char *msg) { return throw_text(env, E_SYNTAX, code, msg); }
API napi_status napi_is_exception_pending(napi_env env, bool *result) { NEED(env); ARG(result); *result = env->throwing; OK; }
API napi_status napi_get_and_clear_last_exception(napi_env env, napi_value *result) {
    NEED(env); ARG(result);
    if (!env->throwing) return napi_get_undefined(env, result);
    env->throwing = false;
    GIVE(ask(AO_CAUGHT, env->id, 0, 0, 0));
}
API __attribute__((noreturn)) void napi_fatal_error(const char *location, size_t location_len, const char *message, size_t message_len) {
    if (location_len == NAPI_AUTO_LENGTH) location_len = location ? strlen(location) : 0;
    if (message_len == NAPI_AUTO_LENGTH) message_len = message ? strlen(message) : 0;
    fprintf(stderr, "FATAL ERROR: %.*s %.*s\n", (int)location_len, location ? location : "", (int)message_len, message ? message : "");
    abort();
}

// ---------------------------------------------------------------- scopes

API napi_status napi_open_handle_scope(napi_env env, napi_handle_scope *result) {
    NEED(env); ARG(result);
    *result = (napi_handle_scope)(intptr_t)(ask(AO_MARK, 0, 0, 0, 0) + 1);
    env->scopes++;
    OK;
}
API napi_status napi_close_handle_scope(napi_env env, napi_handle_scope scope) {
    NEED(env); ARG(scope);
    if (!env->scopes) return napi_handle_scope_mismatch;
    env->scopes--;
    ask(AO_CUT, V(scope) - 1, 0, 0, 0);
    OK;
}
API napi_status napi_open_escapable_handle_scope(napi_env env, napi_escapable_handle_scope *result) {
    NEED(env); ARG(result);
    struct napi_escapable_handle_scope__ *s = malloc(sizeof *s);
    if (!s) return done(env, napi_generic_failure);
    s->slot = ask(AO_VALUE, 0, 0, 0, 0);         // (outside the scope: what escapes goes here)
    s->from = ask(AO_MARK, 0, 0, 0, 0);
    s->used = false;
    env->scopes++;
    *result = s;
    OK;
}
API napi_status napi_close_escapable_handle_scope(napi_env env, napi_escapable_handle_scope scope) {
    NEED(env); ARG(scope);
    if (!env->scopes) return napi_handle_scope_mismatch;
    env->scopes--;
    ask(AO_CUT, scope->from, 0, 0, 0);
    free(scope);
    OK;
}
API napi_status napi_escape_handle(napi_env env, napi_escapable_handle_scope scope, napi_value escapee, napi_value *result) {
    NEED(env); ARG(scope); ARG(escapee); ARG(result);
    if (scope->used) return done(env, napi_escape_called_twice);
    TRY(ask(AO_PUT, scope->slot, V(escapee), 0, 0));
    scope->used = true;
    *result = H(scope->slot);
    OK;
}

// ---------------------------------------------------------------- references, wraps, values with a finalizer

static napi_ref new_ref(napi_env env, napi_value value, uint32_t count, bool held, bool wraps, void *data, napi_finalize end, void *hint, int64_t *bad) {
    napi_ref r = calloc(1, sizeof *r);
    if (!r) { *bad = -100 - napi_generic_failure; return NULL; }
    *r = (struct napi_ref__){ env, 0, count, held, wraps, false, data, end, hint };
    r->at = ask(AO_REF, V(value), count > 0, !held || end || wraps, 0);
    if (r->at < 0) { *bad = r->at; free(r); return NULL; }
    if (r->at >= nrefs) {
        int64_t n = r->at < 128 ? 256 : r->at * 2;
        napi_ref *more = realloc(refs, (size_t)n * sizeof *refs);
        if (!more) { ask(AO_UNREF, r->at, 0, 0, 0); *bad = -100 - napi_generic_failure; free(r); return NULL; }
        memset(more + nrefs, 0, (size_t)(n - nrefs) * sizeof *refs);
        refs = more; nrefs = n;
    }
    refs[r->at] = r;
    return r;
}
static void drop_ref(napi_ref r) {
    ask(AO_UNREF, r->at, 0, 0, 0);
    refs[r->at] = NULL;
    free(r);
}

static void end_scope(napi_env env, int64_t from, int64_t scopes) { ask(AO_CUT, from, 0, 0, 0); env->scopes = scopes; }

// Calls a finalizer in a scope of its own. An exception it leaves is thrown where nothing can catch it.
static void run_finalizer(napi_env env, napi_finalize end, void *data, void *hint) {
    int64_t from = ask(AO_MARK, 0, 0, 0, 0), scopes = env->scopes;
    env->scopes = 0;
    if (end) end(env, data, hint);
    end_scope(env, from, scopes);
}

// The value a reference was for is gone, or all of it ends.
static void finalize(napi_ref r) {
    napi_env env = r->env; napi_finalize end = r->end; void *data = r->data, *hint = r->hint;
    r->dead = true; r->end = NULL;
    if (!r->held) drop_ref(r);
    run_finalizer(env, end, data, hint);
}

API napi_status napi_create_reference(napi_env env, napi_value value, uint32_t count, napi_ref *result) {
    NEED(env); ARG(value); ARG(result);
    if (env->version < 10) {
        int64_t t = ask(AO_TYPEOF, V(value), 0, 0, 0); TRY(t);
        if (t != AT_OBJECT && t != AT_FUNCTION && t != AT_SYMBOL && t != AT_EXTERNAL) return done(env, napi_object_expected);
    }
    int64_t bad = 0;
    napi_ref r = new_ref(env, value, count, true, false, NULL, NULL, NULL, &bad); TRY(bad);
    *result = r;
    OK;
}
// Rust's binding lets go of an error's reference on whatever thread drops the error. Here that is left to the engine's.
static napi_status let_go_later(napi_env env, napi_ref ref, bool whole);
API napi_status napi_delete_reference(node_api_basic_env env, napi_ref ref) {
    if (env && ref && !now) return let_go_later(env, ref, true);
    NEED(env); ARG(ref);
    if (!ref->dead && (ref->wraps || ref->end)) { ref->held = false; ref->count = 0; ask(AO_STRONG, ref->at, 0, 0, 0); OK; }     // (its value still needs it)
    drop_ref(ref);
    OK;
}
API napi_status napi_reference_ref(napi_env env, napi_ref ref, uint32_t *result) {
    NEED(env); ARG(ref);
    if (ask(AO_STRONG, ref->at, 1, 0, 0) != 1) { if (result) *result = 0; OK; }
    ref->count++;
    if (result) *result = ref->count;
    OK;
}
API napi_status napi_reference_unref(napi_env env, napi_ref ref, uint32_t *result) {
    if (env && ref && !now) { if (result) *result = ref->count ? ref->count - 1 : 0; return let_go_later(env, ref, false); }
    NEED(env); ARG(ref);
    if (!ref->count) return done(env, napi_generic_failure);
    if (!--ref->count) ask(AO_STRONG, ref->at, 0, 0, 0);
    if (result) *result = ref->count;
    OK;
}
API napi_status napi_get_reference_value(napi_env env, napi_ref ref, napi_value *result) {
    NEED(env); ARG(ref); ARG(result);
    GIVE(ask(AO_DEREF, ref->at, 0, 0, 0));       // (0, which is NULL, when it's gone)
}

API napi_status napi_wrap(napi_env env, napi_value object, void *native, node_api_basic_finalize end, void *hint, napi_ref *result) {
    MAY_RUN(env); ARG(object);
    if (ask(AO_IS, V(object), AK_OBJECT, 0, 0) < 0) return done(env, napi_invalid_arg);
    int64_t is = ask(AO_WRAPPED, V(object), 0, 0, 0); TRY(is);
    if (is) return done(env, napi_invalid_arg);
    int64_t bad = 0;
    napi_ref r = new_ref(env, object, 0, result != NULL, true, native, end, hint, &bad); TRY(bad);
    ask(AO_WRAP, V(object), r->at + 1, 0, 0);
    if (result) *result = r;
    OK;
}
static napi_status unwrap(napi_env env, napi_value object, void **result, bool remove) {
    MAY_RUN(env); ARG(object);
    if (!remove) ARG(result);
    if (ask(AO_IS, V(object), AK_OBJECT, 0, 0) < 0) return done(env, napi_invalid_arg);
    int64_t at = ask(AO_WRAPPED, V(object), 0, 0, 0); TRY(at);
    ARG(at);
    napi_ref r = refs[at - 1];
    if (result) *result = r->data;
    if (remove) {
        ask(AO_WRAP, V(object), 0, 0, 0);
        r->wraps = false; r->end = NULL;
        if (!r->held) drop_ref(r);
    }
    OK;
}
API napi_status napi_unwrap(napi_env env, napi_value object, void **result) { return unwrap(env, object, result, false); }
API napi_status napi_remove_wrap(napi_env env, napi_value object, void **result) { return unwrap(env, object, result, true); }

API napi_status napi_add_finalizer(napi_env env, napi_value object, void *data, node_api_basic_finalize end, void *hint, napi_ref *result) {
    NEED(env); ARG(object); ARG(end);
    TRY(ask(AO_IS, V(object), AK_OBJECT, 0, 0));
    int64_t bad = 0;
    napi_ref r = new_ref(env, object, 0, result != NULL, false, data, end, hint, &bad); TRY(bad);
    if (result) *result = r;
    OK;
}

API napi_status napi_create_external(napi_env env, void *data, node_api_basic_finalize end, void *hint, napi_value *result) {
    MAY_RUN(env); ARG(result);
    int64_t h = ask(AO_EXTERNAL, (int64_t)(intptr_t)data, 0, 0, 0); TRY(h);
    int64_t bad = 0;
    if (end) { new_ref(env, H(h), 0, false, false, data, end, hint, &bad); TRY(bad); }
    GIVE(h);
}
API napi_status napi_get_value_external(napi_env env, napi_value value, void **result) {
    NEED(env); ARG(value); ARG(result);
    TRY(ask(AO_AS_EXTERNAL, V(value), 0, 0, 0));
    *result = (void *)(intptr_t)out(0);
    OK;
}

// ---------------------------------------------------------------- bytes

// The engine's kinds of typed arrays (bigint.tn) as the interface's, whose sizes and names these are.
static const int8_t types[] = { 1, 0, 2, 4, 3, 6, 5, 7, 8, 9, 10 };
static const int8_t sizes[] = { 1, 1, 1, 2, 2, 4, 4, 4, 8, 8, 8 };
static const char *const type_names[] = { "Int8Array", "Uint8Array", "Uint8ClampedArray", "Int16Array", "Uint16Array", "Int32Array", "Uint32Array", "Float32Array", "Float64Array", "BigInt64Array", "BigUint64Array" };

// Where the bytes of an ArrayBuffer (or a typed array) are. C may keep the address while the object lives.
static int64_t bytes_of(int64_t h, void **data, size_t *count) {
    int64_t kind = ask(AO_BYTES, h, 0, 0, 0);
    if (kind < 0) return kind;
    if (data) *data = mem + out(0);
    if (count) *count = (size_t)out(1);
    return kind;
}

static napi_status new_buffer(napi_env env, int which, size_t length, void **data, napi_value *result) {
    MAY_RUN(env); ARG(result);
    ARG(length <= INT_MAX);
    int64_t n = number((double)length); TRY(n);
    int64_t h = JS(which, n); TRY(h);
    if (data) TRY(bytes_of(h, data, NULL));
    GIVE(h);
}
API napi_status napi_create_arraybuffer(napi_env env, size_t length, void **data, napi_value *result) { return new_buffer(env, AJ_ARRAYBUFFER, length, data, result); }
API napi_status node_api_create_sharedarraybuffer(napi_env env, size_t length, void **data, napi_value *result) { return new_buffer(env, AJ_SHARED, length, data, result); }
API napi_status napi_create_buffer(napi_env env, size_t length, void **data, napi_value *result) { return new_buffer(env, AJ_NODE_BUFFER, length, data, result); }
API napi_status napi_create_buffer_copy(napi_env env, size_t length, const void *data, void **result_data, napi_value *result) {
    void *to = NULL;
    napi_status s = new_buffer(env, AJ_NODE_BUFFER, length, &to, result);
    if (s != napi_ok) return s;
    if (length && data) memcpy(to, data, length);
    if (result_data) *result_data = to;
    OK;
}

// All bytes a script can see are in the engine's own memory, so somebody else's can't become an ArrayBuffer. The
// interface has a status for that (Electron's answer too), on which add-ons make a copy instead.
API napi_status napi_create_external_arraybuffer(napi_env env, void *data, size_t length, node_api_basic_finalize end, void *hint, napi_value *result) {
    (void)data; (void)length; (void)end; (void)hint;
    MAY_RUN(env); ARG(result);
    return done(env, napi_no_external_buffers_allowed);
}
API napi_status napi_create_external_buffer(napi_env env, size_t length, void *data, node_api_basic_finalize end, void *hint, napi_value *result) {
    return napi_create_external_arraybuffer(env, data, length, end, hint, result);
}
API napi_status napi_detach_arraybuffer(napi_env env, napi_value buffer) {
    NEED(env); ARG(buffer);
    int64_t is = ask(AO_IS, V(buffer), AK_BUFFER, 0, 0); TRY(is);
    if (!is) return done(env, napi_arraybuffer_expected);
    int64_t s = yes(JS(AJ_IS_SHARED, V(buffer))); TRY(s);
    if (s) return done(env, napi_detachable_arraybuffer_expected);
    TRY(JS(AJ_DETACH, V(buffer)));
    return status_of(env, ask(AO_DETACH, V(buffer), 0, 0, 0));
}

API napi_status napi_get_arraybuffer_info(napi_env env, napi_value buffer, void **data, size_t *length) {
    NEED(env); ARG(buffer);
    int64_t is = ask(AO_IS, V(buffer), AK_BUFFER, 0, 0); TRY(is);
    ARG(is);
    TRY(bytes_of(V(buffer), data, length));
    OK;
}

// A view's own part of its buffer. A DataView keeps the buffer, the offset and the length as properties.
static int64_t view(napi_value v, void **data, size_t *count, int64_t *kind) {
    int64_t k = bytes_of(V(v), data, count);
    if (k >= 0) { *kind = k; return 0; }
    int64_t is = yes(JS(AJ_IS_VIEW, V(v)));
    if (is <= 0) return is < 0 ? is : -100 - napi_invalid_arg;
    int64_t b = JS(AJ_VIEW, V(v));               // as a Uint8Array
    *kind = -1;
    return b < 0 ? b : bytes_of(b, data, count);
}
API napi_status napi_get_buffer_info(napi_env env, napi_value value, void **data, size_t *length) {
    NEED(env); ARG(value);
    int64_t kind; size_t n;
    TRY(view(value, data, &n, &kind));
    ARG(kind <= 10);
    if (length) *length = kind < 0 ? n : n * (size_t)sizes[types[kind]];
    OK;
}

API napi_status napi_create_typedarray(napi_env env, napi_typedarray_type type, size_t length, napi_value buffer, size_t offset, napi_value *result) {
    MAY_RUN(env); ARG(buffer); ARG(result);
    int64_t is = ask(AO_IS, V(buffer), AK_BUFFER, 0, 0); TRY(is);
    ARG(is); ARG((unsigned)type <= 10);
    size_t size = (size_t)sizes[type], room;
    char msg[96];
    if (offset % size) {
        snprintf(msg, sizeof msg, "start offset of %s should be a multiple of %zu", type_names[type], size);
        throw_text(env, E_RANGE, "ERR_NAPI_INVALID_TYPEDARRAY_ALIGNMENT", msg);
        return done(env, napi_generic_failure);
    }
    TRY(bytes_of(V(buffer), NULL, &room));
    if (length > room || offset > room || length * size + offset > room) {
        throw_text(env, E_RANGE, "ERR_NAPI_INVALID_TYPEDARRAY_LENGTH", "Invalid typed array length");
        return done(env, napi_generic_failure);
    }
    int64_t name = text1(type_names[type], strlen(type_names[type])), o = number((double)offset), n = number((double)length);
    TRY(name); TRY(o); TRY(n);
    GIVE(JS(AJ_TYPED, name, V(buffer), o, n));
}
API napi_status node_api_create_buffer_from_arraybuffer(napi_env env, napi_value buffer, size_t offset, size_t length, napi_value *result) {
    MAY_RUN(env); ARG(buffer); ARG(result);
    int64_t is = ask(AO_IS, V(buffer), AK_BUFFER, 0, 0); TRY(is);
    if (!is) return done(env, napi_arraybuffer_expected);
    size_t room;
    TRY(bytes_of(V(buffer), NULL, &room));
    if (offset > room || length > room - offset) return throw_text(env, E_RANGE, "ERR_OUT_OF_RANGE", "The byte offset + length is out of range"), done(env, napi_pending_exception);
    int64_t o = number((double)offset), n = number((double)length); TRY(o); TRY(n);
    GIVE(JS(AJ_BUFFER_OVER, V(buffer), o, n));
}
API napi_status napi_create_dataview(napi_env env, size_t length, napi_value buffer, size_t offset, napi_value *result) {
    MAY_RUN(env); ARG(buffer); ARG(result);
    int64_t is = ask(AO_IS, V(buffer), AK_BUFFER, 0, 0); TRY(is);
    ARG(is);
    size_t room;
    TRY(bytes_of(V(buffer), NULL, &room));
    if (offset > room || length > room - offset) {
        throw_text(env, E_RANGE, "ERR_NAPI_INVALID_DATAVIEW_ARGS", "byte_offset + byte_length should be less than or equal to the size in bytes of the array passed in");
        return done(env, napi_pending_exception);
    }
    int64_t o = number((double)offset), n = number((double)length); TRY(o); TRY(n);
    GIVE(JS(AJ_DATAVIEW, V(buffer), o, n));
}
static napi_status buffer_of(napi_env env, napi_value v, napi_value *buffer, size_t *offset) {
    if (buffer) { int64_t b = JS(AJ_BUFFER_OF, V(v)); TRY(b); *buffer = H(b); }
    if (offset) { int64_t o = JS(AJ_OFFSET_OF, V(v)); TRY(o); double x; TRY(double_of(H(o), &x)); *offset = (size_t)x; }
    OK;
}
API napi_status napi_get_typedarray_info(napi_env env, napi_value array, napi_typedarray_type *type, size_t *length, void **data, napi_value *buffer, size_t *offset) {
    NEED(env); ARG(array);
    int64_t is = ask(AO_IS, V(array), AK_TYPED, 0, 0); TRY(is);
    ARG(is);
    int64_t kind = bytes_of(V(array), data, length); TRY(kind);
    if (type) *type = (napi_typedarray_type)types[kind];
    return buffer_of(env, array, buffer, offset);
}
API napi_status napi_get_dataview_info(napi_env env, napi_value v, size_t *length, void **data, napi_value *buffer, size_t *offset) {
    NEED(env); ARG(v);
    int64_t is = yes(JS(AJ_IS_VIEW, V(v))); TRY(is);
    ARG(is);
    int64_t kind;
    TRY(view(v, data, length, &kind));
    return buffer_of(env, v, buffer, offset);
}

// ---------------------------------------------------------------- promises

API napi_status napi_create_promise(napi_env env, napi_deferred *deferred, napi_value *promise) {
    MAY_RUN(env); ARG(deferred); ARG(promise);
    int64_t d = JS(AJ_DEFERRED, ask(AO_VALUE, 0, 0, 0, 0)); TRY(d);
    int64_t p = ask(AO_GET, d, 0, K_INDEX, 0); TRY(p);
    napi_deferred r = malloc(sizeof *r);
    if (!r) return done(env, napi_generic_failure);
    r->at = ask(AO_REF, d, 1, 0, 0);
    *deferred = r;
    *promise = H(p);
    OK;
}
static napi_status settle(napi_env env, napi_deferred deferred, napi_value value, int which) {
    MAY_RUN(env); ARG(value); ARG(deferred);
    int64_t d = ask(AO_DEREF, deferred->at, 0, 0, 0); TRY(d);
    int64_t r = JS(which, d, V(value)); TRY(r);
    ask(AO_UNREF, deferred->at, 0, 0, 0);
    free(deferred);
    OK;
}
API napi_status napi_resolve_deferred(napi_env env, napi_deferred deferred, napi_value resolution) { return settle(env, deferred, resolution, AJ_RESOLVE); }
API napi_status napi_reject_deferred(napi_env env, napi_deferred deferred, napi_value rejection) { return settle(env, deferred, rejection, AJ_REJECT); }

// ---------------------------------------------------------------- what belongs to the add-on as a whole

API napi_status napi_set_instance_data(node_api_basic_env env, void *data, napi_finalize end, void *hint) {
    if (!env) return napi_invalid_arg;
    env->instance = data; env->instance_end = end; env->instance_hint = hint;      // (as in Node: the old one's isn't called)
    OK;
}
API napi_status napi_get_instance_data(node_api_basic_env env, void **data) { if (!env) return napi_invalid_arg; ARG(data); *data = env->instance; OK; }
API napi_status napi_get_version(node_api_basic_env env, uint32_t *result) { if (!env) return napi_invalid_arg; ARG(result); *result = 10; OK; }
API napi_status napi_get_node_version(node_api_basic_env env, const napi_node_version **result) {
    static napi_node_version v = { 0, 0, 0, "node" };
    NEED(env); ARG(result);
    if (!v.major) {                              // what process.version says
        int64_t h = JS(AJ_NODE_VERSION, ask(AO_VALUE, 0, 0, 0, 0)); TRY(h);
        char s[32] = "";
        napi_status r = napi_get_value_string_latin1(env, H(h), s, sizeof s, NULL);
        if (r != napi_ok) return r;
        sscanf(s, "%u.%u.%u", &v.major, &v.minor, &v.patch);
    }
    *result = &v;
    OK;
}
API napi_status node_api_get_module_file_name(node_api_basic_env env, const char **result) { if (!env) return napi_invalid_arg; ARG(result); *result = env->file; OK; }
API napi_status napi_adjust_external_memory(node_api_basic_env env, int64_t change, int64_t *result) {
    static int64_t total;
    NEED(env); ARG(result);
    total += change;
    if (change > 0) ask(AO_HEAVIER, change, 0, 0, 0);
    *result = total;
    OK;
}
// There is no libuv here: an add-on that wants its loop is told so.
API napi_status napi_get_uv_event_loop(node_api_basic_env env, struct uv_loop_s **loop) { if (!env) return napi_invalid_arg; ARG(loop); *loop = NULL; return done(env, napi_generic_failure); }

API napi_status napi_add_env_cleanup_hook(node_api_basic_env env, napi_cleanup_hook fn, void *arg) {
    if (!env) return napi_invalid_arg;
    ARG(fn);
    struct hook *h = malloc(sizeof *h);
    if (!h) return done(env, napi_generic_failure);
    *h = (struct hook){ fn, arg, env->hooks };
    env->hooks = h;
    return napi_ok;
}
API napi_status napi_remove_env_cleanup_hook(node_api_basic_env env, napi_cleanup_hook fn, void *arg) {
    if (!env) return napi_invalid_arg;
    ARG(fn);
    for (struct hook **p = &env->hooks; *p; p = &(*p)->next)
        if ((*p)->fn == fn && (*p)->arg == arg) { struct hook *h = *p; *p = h->next; free(h); break; }
    return napi_ok;
}
static void run_async_hook(void *arg) { napi_async_cleanup_hook_handle h = arg; h->fn(h, h->arg); }
API napi_status napi_add_async_cleanup_hook(node_api_basic_env env, napi_async_cleanup_hook fn, void *arg, napi_async_cleanup_hook_handle *result) {
    if (!env) return napi_invalid_arg;
    ARG(fn);
    napi_async_cleanup_hook_handle h = malloc(sizeof *h);
    if (!h) return done(env, napi_generic_failure);
    *h = (struct napi_async_cleanup_hook_handle__){ env, fn, arg };
    napi_status s = napi_add_env_cleanup_hook(env, run_async_hook, h);
    if (s != napi_ok) { free(h); return s; }
    if (result) *result = h;
    OK;
}
API napi_status napi_remove_async_cleanup_hook(napi_async_cleanup_hook_handle handle) {
    if (!handle) return napi_invalid_arg;
    napi_remove_env_cleanup_hook(handle->env, run_async_hook, handle);
    free(handle);
    return napi_ok;
}

API napi_status napi_async_init(napi_env env, napi_value resource, napi_value name, napi_async_context *result) {
    (void)resource;
    NEED(env); ARG(name); ARG(result);
    *result = calloc(1, sizeof **result);
    return done(env, *result ? napi_ok : napi_generic_failure);
}
API napi_status napi_async_destroy(napi_env env, napi_async_context context) { NEED(env); ARG(context); free(context); OK; }
API napi_status napi_make_callback(napi_env env, napi_async_context context, napi_value recv, napi_value func, size_t argc, const napi_value *argv, napi_value *result) {
    (void)context;
    MAY_RUN(env); ARG(recv);
    return napi_call_function(env, recv, func, argc, argv, result);
}
API napi_status napi_open_callback_scope(napi_env env, napi_value resource, napi_async_context context, napi_callback_scope *result) {
    (void)resource; (void)context;
    NEED(env); ARG(result);
    *result = calloc(1, sizeof **result);
    return done(env, *result ? napi_ok : napi_generic_failure);
}
API napi_status napi_close_callback_scope(napi_env env, napi_callback_scope scope) { NEED(env); ARG(scope); free(scope); OK; }

// ---------------------------------------------------------------- the queue: what other threads leave for the engine's

// Anything here is run by the engine's thread, in order, between two turns of its loop (addon_drain). The pipe
// becomes readable when the queue stops being empty, so a loop that waits for sockets can wait for this too.
typedef struct item { void (*run)(struct item *); struct item *next; bool queued; } item;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static item *first, **last = &first;
static int wake[2] = { -1, -1 };
static int64_t alive;                            // works not yet complete, functions other threads may still call

static void push(item *i) {                      // (an item that waits already isn't put there twice)
    pthread_mutex_lock(&lock);
    if (!i->queued) {
        i->queued = true; i->next = NULL;
        if (!first && write(wake[1], "", 1) < 0) {}      // (full means there is a wake-up in it)
        *last = i; last = &i->next;
    }
    pthread_mutex_unlock(&lock);
}
static item *pop(void) {
    pthread_mutex_lock(&lock);
    item *i = first;
    if (i) {
        first = i->next; i->queued = false;
        if (!first) {
            char b[64];
            last = &first;
            while (read(wake[0], b, sizeof b) == sizeof b) {}
        }
    }
    pthread_mutex_unlock(&lock);
    return i;
}
static void unqueue(item *i) {                   // before it's freed
    pthread_mutex_lock(&lock);
    if (i->queued) {
        item **p = &first;
        while (*p != i) p = &(*p)->next;
        *p = i->next;
        if (last == &i->next) last = p;
    }
    pthread_mutex_unlock(&lock);
}

typedef struct { item i; napi_env env; napi_ref ref; bool whole; } let_go_t;
static void run_let_go(item *i) {
    let_go_t *l = (let_go_t *)i;
    if (l->whole) napi_delete_reference(l->env, l->ref); else napi_reference_unref(l->env, l->ref, NULL);
    free(l);
}
static napi_status let_go_later(napi_env env, napi_ref ref, bool whole) {
    let_go_t *l = calloc(1, sizeof *l);
    if (!l) return napi_generic_failure;
    l->i.run = run_let_go; l->env = env; l->ref = ref; l->whole = whole;
    push(&l->i);
    return napi_ok;
}

// Ends a callback that no script called: the exception it left, if any, goes to the engine as uncaught.
static int64_t uncaught;
static void end_turn(napi_env env, int64_t from) {
    end_scope(env, from, 0);
    if (env->throwing) { env->throwing = false; ask(AO_RAISE, env->id, 0, 0, 0); uncaught = 1; }
}

typedef struct { item i; napi_env env; int64_t ref; } fatal_t;
static void run_fatal(item *i) {
    fatal_t *f = (fatal_t *)i;
    int64_t from = ask(AO_MARK, 0, 0, 0, 0), h = ask(AO_DEREF, f->ref, 0, 0, 0);
    ask(AO_UNREF, f->ref, 0, 0, 0);
    ask(AO_THROW, h, f->env->id, 0, 0);
    f->env->throwing = true;
    end_turn(f->env, from);
    free(f);
}
API napi_status napi_fatal_exception(napi_env env, napi_value err) {
    MAY_RUN(env); ARG(err);
    int64_t r = ask(AO_REF, V(err), 1, 0, 0); TRY(r);
    fatal_t *f = calloc(1, sizeof *f);
    if (!f) return done(env, napi_generic_failure);
    f->i.run = run_fatal; f->env = env; f->ref = r;
    push(&f->i);
    OK;
}

typedef struct { item i; napi_env env; napi_finalize end; void *data, *hint; } later_t;
static void run_later(item *i) {
    later_t *l = (later_t *)i;
    int64_t from = ask(AO_MARK, 0, 0, 0, 0);
    l->end(l->env, l->data, l->hint);
    end_turn(l->env, from);
    free(l);
}
API napi_status node_api_post_finalizer(node_api_basic_env env, napi_finalize end, void *data, void *hint) {
    NEED(env); ARG(end);
    later_t *l = calloc(1, sizeof *l);
    if (!l) return done(env, napi_generic_failure);
    l->i.run = run_later; l->env = env; l->end = end; l->data = data; l->hint = hint;
    push(&l->i);
    OK;
}

// ---------------------------------------------------------------- work for other threads

struct napi_async_work__ {
    item i;
    napi_env env;
    napi_async_execute_callback execute;
    napi_async_complete_callback complete;
    void *data;
    enum { W_IDLE, W_WAITING, W_RUNNING, W_DONE } state;
    napi_status status;
    struct napi_async_work__ *next;
};
static pthread_mutex_t work_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t work_there = PTHREAD_COND_INITIALIZER;
static napi_async_work work_first, *work_last = &work_first;
static int threads, idle;

static void *worker(void *unused) {
    (void)unused;
    pthread_mutex_lock(&work_lock);
    for (;;) {
        while (!work_first) { idle++; pthread_cond_wait(&work_there, &work_lock); idle--; }
        napi_async_work w = work_first;
        work_first = w->next;
        if (!work_first) work_last = &work_first;
        w->state = W_RUNNING;
        pthread_mutex_unlock(&work_lock);
        w->execute(w->env, w->data);
        w->state = W_DONE;
        push(&w->i);
        pthread_mutex_lock(&work_lock);
    }
    return NULL;
}
static int most_threads(void) {                  // libuv's setting, and its default
    const char *s = getenv("UV_THREADPOOL_SIZE");
    int n = s ? atoi(s) : 4;
    return n < 1 ? 1 : n > 1024 ? 1024 : n;
}

static void run_work(item *i) {
    napi_async_work w = (napi_async_work)i;
    napi_env env = w->env;
    alive--;
    w->state = W_IDLE;
    if (!w->complete) return;
    int64_t from = ask(AO_MARK, 0, 0, 0, 0);
    w->complete(env, w->status, w->data);        // (which may delete w)
    end_turn(env, from);
}

API napi_status napi_create_async_work(napi_env env, napi_value resource, napi_value name, napi_async_execute_callback execute, napi_async_complete_callback complete, void *data, napi_async_work *result) {
    (void)resource; (void)name;
    NEED(env); ARG(execute); ARG(result);
    napi_async_work w = calloc(1, sizeof *w);
    if (!w) return done(env, napi_generic_failure);
    w->i.run = run_work; w->env = env; w->execute = execute; w->complete = complete; w->data = data;
    *result = w;
    OK;
}
API napi_status napi_delete_async_work(napi_env env, napi_async_work work) {
    NEED(env); ARG(work);
    if (work->state != W_IDLE) return done(env, napi_generic_failure);       // (a thread has it: freeing it would be a crash later)
    free(work);
    OK;
}
API napi_status napi_queue_async_work(node_api_basic_env env, napi_async_work work) {
    NEED(env); ARG(work);
    if (work->state != W_IDLE) return done(env, napi_generic_failure);
    work->status = napi_ok; work->next = NULL;
    pthread_mutex_lock(&work_lock);
    if (!idle && threads < most_threads()) {
        pthread_attr_t a;
        pthread_t t;
        pthread_attr_init(&a);
        pthread_attr_setstacksize(&a, 8 << 20);
        pthread_attr_setdetachstate(&a, PTHREAD_CREATE_DETACHED);
        if (pthread_create(&t, &a, worker, NULL) == 0) threads++;
        pthread_attr_destroy(&a);
        if (!threads) { pthread_mutex_unlock(&work_lock); return done(env, napi_generic_failure); }
    }
    work->state = W_WAITING;
    *work_last = work; work_last = &work->next;
    alive++;
    pthread_cond_signal(&work_there);
    pthread_mutex_unlock(&work_lock);
    OK;
}
API napi_status napi_cancel_async_work(node_api_basic_env env, napi_async_work work) {
    NEED(env); ARG(work);
    pthread_mutex_lock(&work_lock);
    bool can = work->state == W_WAITING;
    if (can) {
        napi_async_work *p = &work_first;
        while (*p != work) p = &(*p)->next;
        *p = work->next;
        if (work_last == &work->next) work_last = p;
        work->state = W_DONE; work->status = napi_cancelled;
    }
    pthread_mutex_unlock(&work_lock);
    if (!can) return done(env, napi_generic_failure);
    push(&work->i);
    OK;
}

// ---------------------------------------------------------------- functions other threads can call

struct napi_threadsafe_function__ {
    item i;
    napi_env env;
    pthread_mutex_t lock;
    pthread_cond_t room;
    void **q; size_t head, n, cap, most;         // calls waiting, as a ring; `most` 0: any number
    size_t threads;                              // that said they use it
    bool closing;
    bool closed;                                 // its end runs, or has
    bool over;                                   // ... has: the last thread to let go frees it
    bool counted;                                // it keeps the program running
    int64_t ref;                                 // the function, or -1
    void *context;
    napi_threadsafe_function_call_js call;
    void *end_data; napi_finalize end;
};

static void free_tsfn(napi_threadsafe_function f) {
    unqueue(&f->i);
    pthread_mutex_destroy(&f->lock);
    pthread_cond_destroy(&f->room);
    free(f->q);
    free(f);
}

static void run_tsfn(item *i) {
    napi_threadsafe_function f = (napi_threadsafe_function)i;
    napi_env env = f->env;
    void *data = NULL;
    bool have = false, end = false, more = false;
    pthread_mutex_lock(&f->lock);
    if (f->closed) { pthread_mutex_unlock(&f->lock); return; }
    if (f->closing) end = true;
    else if (f->n) {
        data = f->q[f->head];
        f->head = (f->head + 1) % f->cap;
        if (f->n-- == f->most && f->most) pthread_cond_signal(&f->room);
        have = true;
        more = f->n > 0 || !f->threads;
    } else if (!f->threads) end = f->closing = true;
    if (end) { f->closed = true; pthread_cond_broadcast(&f->room); }
    pthread_mutex_unlock(&f->lock);
    int64_t from = ask(AO_MARK, 0, 0, 0, 0);
    if (have) {
        if (more) push(&f->i);                   // (one call a turn, so that its promises come before the next)
        int64_t fn = f->ref < 0 ? 0 : ask(AO_DEREF, f->ref, 0, 0, 0);
        if (f->call) f->call(env, H(fn), f->context, data);
        else if (fn) napi_call_function(env, H(ask(AO_VALUE, 0, 0, 0, 0)), H(fn), 0, NULL, NULL);
    }
    if (end) {
        if (f->counted) alive--;
        f->counted = false;
        if (f->end) f->end(env, f->end_data, f->context);
        // what still waits is handed back without an env, as Node does, so that it can be freed
        for (; f->n; f->n--, f->head = (f->head + 1) % f->cap) if (f->call) f->call(NULL, NULL, f->context, f->q[f->head]);
        if (f->ref >= 0) ask(AO_UNREF, f->ref, 0, 0, 0);
        pthread_mutex_lock(&f->lock);
        bool last_one = !f->threads;
        f->over = true;
        pthread_mutex_unlock(&f->lock);
        if (last_one) free_tsfn(f);
    }
    end_turn(env, from);
}

API napi_status napi_create_threadsafe_function(napi_env env, napi_value func, napi_value resource, napi_value name, size_t most, size_t count, void *end_data, napi_finalize end, void *context, napi_threadsafe_function_call_js call, napi_threadsafe_function *result) {
    (void)resource;
    NEED(env); ARG(name); ARG(count > 0); ARG(result);
    if (!func) ARG(call);
    else { int64_t t = ask(AO_TYPEOF, V(func), 0, 0, 0); TRY(t); ARG(t == AT_FUNCTION); }
    napi_threadsafe_function f = calloc(1, sizeof *f);
    if (!f) return done(env, napi_generic_failure);
    f->i.run = run_tsfn; f->env = env; f->most = most; f->threads = count; f->counted = true;
    f->context = context; f->call = call; f->end_data = end_data; f->end = end;
    f->ref = func ? ask(AO_REF, V(func), 1, 0, 0) : -1;
    pthread_mutex_init(&f->lock, NULL);
    pthread_cond_init(&f->room, NULL);
    alive++;
    *result = f;
    OK;
}
API napi_status napi_get_threadsafe_function_context(napi_threadsafe_function func, void **result) { if (!func || !result) return napi_invalid_arg; *result = func->context; return napi_ok; }

static napi_status let_go(napi_threadsafe_function f) {  // (locked) by a thread that finds it closing
    if (!f->threads) { pthread_mutex_unlock(&f->lock); return napi_invalid_arg; }
    bool last_one = !--f->threads && f->over;
    pthread_mutex_unlock(&f->lock);
    if (last_one) free_tsfn(f);
    return napi_closing;
}
API napi_status napi_call_threadsafe_function(napi_threadsafe_function func, void *data, napi_threadsafe_function_call_mode mode) {
    if (!func) return napi_invalid_arg;
    napi_threadsafe_function f = func;
    pthread_mutex_lock(&f->lock);
    while (f->most && f->n >= f->most && !f->closing) {
        if (mode == napi_tsfn_nonblocking) { pthread_mutex_unlock(&f->lock); return napi_queue_full; }
        pthread_cond_wait(&f->room, &f->lock);
    }
    if (f->closing) return let_go(f);
    if (f->n == f->cap) {
        size_t cap = f->cap ? f->cap * 2 : 16;
        void **q = malloc(cap * sizeof *q);
        if (!q) { pthread_mutex_unlock(&f->lock); return napi_generic_failure; }
        for (size_t i = 0; i < f->n; i++) q[i] = f->q[(f->head + i) % f->cap];
        free(f->q);
        f->q = q; f->head = 0; f->cap = cap;
    }
    f->q[(f->head + f->n++) % f->cap] = data;
    push(&f->i);
    pthread_mutex_unlock(&f->lock);
    return napi_ok;
}
API napi_status napi_acquire_threadsafe_function(napi_threadsafe_function func) {
    if (!func) return napi_invalid_arg;
    pthread_mutex_lock(&func->lock);
    napi_status s = func->closing ? napi_closing : napi_ok;
    if (s == napi_ok) func->threads++;
    pthread_mutex_unlock(&func->lock);
    return s;
}
API napi_status napi_release_threadsafe_function(napi_threadsafe_function func, napi_threadsafe_function_release_mode mode) {
    if (!func) return napi_invalid_arg;
    napi_threadsafe_function f = func;
    pthread_mutex_lock(&f->lock);
    if (!f->threads) { pthread_mutex_unlock(&f->lock); return napi_invalid_arg; }
    f->threads--;
    if (f->closed) {
        bool last_one = !f->threads && f->over;
        pthread_mutex_unlock(&f->lock);
        if (last_one) free_tsfn(f);
        return napi_ok;
    }
    if (mode == napi_tsfn_abort && !f->closing) { f->closing = true; pthread_cond_broadcast(&f->room); }
    if (!f->threads || mode == napi_tsfn_abort) push(&f->i);
    pthread_mutex_unlock(&f->lock);
    return napi_ok;
}
API napi_status napi_unref_threadsafe_function(node_api_basic_env env, napi_threadsafe_function func) { (void)env; if (!func) return napi_invalid_arg; if (func->counted) { func->counted = false; alive--; } return napi_ok; }
API napi_status napi_ref_threadsafe_function(node_api_basic_env env, napi_threadsafe_function func) { (void)env; if (!func) return napi_invalid_arg; if (!func->counted && !func->closed) { func->counted = true; alive++; } return napi_ok; }

// ---------------------------------------------------------------- loading, and what addon.tn calls

typedef napi_value (*init_fn)(napi_env, napi_value);
static struct loaded { char *path; init_fn init; int32_t version; } *libs, *opened;
static int64_t nlibs;
static napi_module *registering;

API void napi_module_register(napi_module *mod) { registering = mod; }     // the old way: a library's constructor calls it

// The bytes of buffers begin at the first whole page after `guard`; the page before can't be touched, so text that
// grew that far ends the program instead of writing over them. Returns where they begin.
int64_t addon_memory(uint8_t *chars, int64_t guard) {
    int64_t page = getpagesize();
    mem = chars;
    intptr_t p = ((intptr_t)(chars + guard) + page - 1) / page * page;
    mprotect((void *)p, (size_t)page, PROT_NONE);
    if (pipe(wake) == 0) for (int i = 0; i < 2; i++) { fcntl(wake[i], F_SETFL, O_NONBLOCK); fcntl(wake[i], F_SETFD, FD_CLOEXEC); }
    return p + page - (intptr_t)chars;
}

void addon_pages(int64_t at, int64_t n, bool used) {     // the system may have these pages back, or they're used again
    intptr_t page = getpagesize(), a = ((intptr_t)(mem + at) + page - 1) / page * page, b = (intptr_t)(mem + at + n) / page * page;
#ifdef __APPLE__
    if (b > a) madvise((void *)a, (size_t)(b - a), used ? MADV_FREE_REUSE : MADV_FREE_REUSABLE);
#else
    if (b > a && !used) madvise((void *)a, (size_t)(b - a), MADV_DONTNEED);
#endif
}

// Opens a library; what went wrong, or "". Everything it needs is looked up now: a function that isn't here is an
// error a script can catch, and not the end of the program at the first call.
const char *addon_open(const char *path) {
    static char bad[2048];
    for (int64_t i = 0; i < nlibs; i++) if (!strcmp(libs[i].path, path)) { opened = &libs[i]; return ""; }
    registering = NULL;
    void *lib = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!lib) { const char *e = dlerror(); snprintf(bad, sizeof bad, "%s", e ? e : "it can't be opened"); return bad; }
    init_fn init = (init_fn)dlsym(lib, "napi_register_module_v1");
    if (!init && registering) init = registering->nm_register_func;
    if (!init) { snprintf(bad, sizeof bad, "Module did not self-register: '%s'.", path); return bad; }
    int32_t (*version)(void) = (int32_t (*)(void))dlsym(lib, "node_api_module_get_api_version_v1");
    struct loaded *more = realloc(libs, (size_t)(nlibs + 1) * sizeof *libs);
    if (!more) return "out of memory";
    libs = more;
    opened = &libs[nlibs];
    *opened = (struct loaded){ strdup(path), init, version ? version() : 8 };
    nlibs++;
    return "";
}

static char *file_url(const char *path) {
    char *s = malloc(strlen(path) * 3 + 8), *p = s + sprintf(s, "file://");
    for (; *path; path++) {
        unsigned char c = (unsigned char)*path;
        if (c > 0x20 && c < 0x7F && !strchr("\"#%<>?[\\]^`{|}", c)) *p++ = (char)c;
        else p += sprintf(p, "%%%02X", c);
    }
    *p = 0;
    return s;
}

// Runs an add-on's function with the handles from `first` on: `this`, new.target and `argc` arguments. The result's
// handle, 0 for none, or THREW with the exception where the engine finds it.
static int64_t call(napi_env env, napi_callback cb, void *data, int64_t first_handle, int64_t argc) {
    struct napi_callback_info__ info = { env, first_handle, argc, data };
    int64_t scopes = env->scopes;
    env->scopes = 0;
    done(env, napi_ok);
    napi_value r = cb(env, &info);
    env->scopes = scopes;
    if (!env->throwing) return V(r);
    env->throwing = false;
    ask(AO_RAISE, env->id, 0, 0, 0);
    return THREW;
}

static int64_t load(int64_t exports) {
    napi_env env = calloc(1, sizeof *env);
    if (!env) return 0;
    env->id = nenvs++; env->version = opened->version; env->file = file_url(opened->path);
    env->next = envs; envs = env;
    napi_value r = opened->init(env, H(exports));
    env->scopes = 0;
    if (!env->throwing) return V(r);
    env->throwing = false;
    ask(AO_RAISE, env->id, 0, 0, 0);
    return THREW;
}

static int64_t turn(void) {                      // one thing that waits: 1, 0 when nothing did, THREW
    uncaught = 0;
    int64_t dead = ask(AO_DEAD, 0, 0, 0, 0);
    if (dead >= 0) {
        for (int n = 0; dead >= 0 && !uncaught; dead = ++n < 1000 ? ask(AO_DEAD, 0, 0, 0, 0) : -1) {
            napi_ref r = refs[dead];
            napi_env env = r->env;
            int64_t from = ask(AO_MARK, 0, 0, 0, 0);
            finalize(r);
            end_turn(env, from);
        }
        return uncaught ? THREW : 1;
    }
    item *i = pop();
    if (!i) return 0;
    i->run(i);
    return uncaught ? THREW : 1;
}

static void end_all(void) {                      // the program is done: hooks, then all that waits for its value to go
    for (napi_env env = envs; env; env = env->next) {        // (the newest first)
        while (env->hooks) { struct hook *h = env->hooks; env->hooks = h->next; h->fn(h->arg); free(h); }
        for (int64_t i = nrefs - 1; i >= 0; i--) if (refs[i] && refs[i]->env == env && refs[i]->end) { finalize(refs[i]); env->throwing = false; }
        if (env->instance_end) run_finalizer(env, env->instance_end, env->instance, env->instance_hint);
    }
}

int64_t addon_run(void *vm, addon_op op, void *ud, int64_t what, int64_t a, int64_t b, int64_t c, int64_t d, int64_t e) {
    now_t n = { vm, op, ud, now };
    now = &n;
    int64_t r = 0;
    switch (what) {
        case AR_CALL: r = call((napi_env)(intptr_t)c, (napi_callback)(intptr_t)a, (void *)(intptr_t)b, d, e); break;
        case AR_LOAD: r = load(a); break;
        case AR_TURN: r = turn(); break;
        case AR_END: end_all(); break;
    }
    now = n.up;
    return r;
}

int64_t addon_waiting(void) {                    // must the program stay for something?
    pthread_mutex_lock(&lock);
    int64_t n = alive + (first != NULL);
    pthread_mutex_unlock(&lock);
    return n;
}
int64_t addon_wake_fd(void) { return wake[0]; }
void addon_wait(int64_t ms) {                    // until the queue has something, for at most so long (-1: any time)
    struct pollfd p = { wake[0], POLLIN, 0 };
    poll(&p, 1, ms > INT_MAX ? INT_MAX : (int)ms);
}
#endif

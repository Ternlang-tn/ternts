// Calls every function of Node-API. Each call's status is part of what the script prints, and run.sh compares that
// with what Node prints.
#define NAPI_EXPERIMENTAL
#define NODE_API_EXPERIMENTAL_NOGC_ENV_OPT_OUT
#include <node_api.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define F(name) static napi_value name(napi_env env, napi_callback_info info)
#define ARGS(n) napi_value a[n] = { 0 }, self; size_t argc = n; void *data; napi_get_cb_info(env, info, &argc, a, &self, &data); (void)data; (void)self

static napi_value num(napi_env env, double x) { napi_value v; napi_create_double(env, x, &v); return v; }
static napi_value text(napi_env env, const char *s) { napi_value v; napi_create_string_utf8(env, s, NAPI_AUTO_LENGTH, &v); return v; }
static napi_value yes(napi_env env, bool b) { napi_value v; napi_get_boolean(env, b, &v); return v; }

// [status, values...], the values only if the call went well
static napi_value list(napi_env env, napi_status s, int n, napi_value *v) {
    napi_value r; bool pending;
    if (napi_is_exception_pending(env, &pending) == napi_ok && pending) { napi_value e; napi_get_and_clear_last_exception(env, &e); napi_create_array(env, &r); napi_set_element(env, r, 0, num(env, s)); napi_set_element(env, r, 1, e); return r; }
    napi_create_array(env, &r); napi_set_element(env, r, 0, num(env, s));
    if (s == napi_ok) for (int i = 0; i < n; i++) if (v[i]) napi_set_element(env, r, (uint32_t)i + 1, v[i]);
    return r;
}
#define LIST(s, ...) list(env, s, (int)(sizeof((napi_value[]){ __VA_ARGS__ }) / sizeof(napi_value)), (napi_value[]){ __VA_ARGS__ })

// ---------------------------------------------------------------- values

F(make) {                                        // one of everything that needs nothing
    napi_value r, v; int i = 0; (void)info; napi_create_array_with_length(env, 3, &r);
#define PUT(call) do { v = NULL; napi_status s = call; napi_set_element(env, r, i++, v && !s ? v : num(env, -s)); } while (0)
    PUT(napi_get_undefined(env, &v)); PUT(napi_get_null(env, &v)); PUT(napi_get_boolean(env, true, &v)); PUT(napi_get_boolean(env, false, &v));
    PUT(napi_create_object(env, &v)); PUT(napi_create_array(env, &v)); PUT(napi_create_array_with_length(env, 4, &v));
    PUT(napi_create_double(env, 0.1, &v)); PUT(napi_create_double(env, 0.0 / 0.0, &v)); PUT(napi_create_double(env, -0.0, &v)); PUT(napi_create_double(env, 1e300, &v));
    PUT(napi_create_int32(env, -5, &v)); PUT(napi_create_uint32(env, 4294967295u, &v)); PUT(napi_create_int64(env, -(1LL << 53), &v)); PUT(napi_create_int64(env, INT64_MAX, &v));
    PUT(napi_create_string_utf8(env, "na\xc3\xafve \xf0\x9f\x98\x80 \xff!", NAPI_AUTO_LENGTH, &v)); PUT(napi_create_string_utf8(env, "abcdef", 3, &v)); PUT(napi_create_string_utf8(env, NULL, 0, &v)); PUT(napi_create_string_utf8(env, "a\0b", 3, &v));
    PUT(napi_create_string_latin1(env, "caf\xe9", NAPI_AUTO_LENGTH, &v)); PUT(napi_create_string_utf16(env, u"wide \u20ac", NAPI_AUTO_LENGTH, &v)); PUT(napi_create_string_utf16(env, u"\xd83d", 1, &v));
    PUT(node_api_create_property_key_utf8(env, "key8", 4, &v)); PUT(node_api_create_property_key_latin1(env, "key1", 4, &v)); PUT(node_api_create_property_key_utf16(env, u"key16", 5, &v));
    PUT(napi_create_symbol(env, NULL, &v)); PUT(napi_create_symbol(env, text(env, "sym"), &v)); PUT(napi_create_symbol(env, num(env, 1), &v)); PUT(node_api_symbol_for(env, "shared", NAPI_AUTO_LENGTH, &v));
    PUT(napi_create_bigint_int64(env, INT64_MIN, &v)); PUT(napi_create_bigint_uint64(env, UINT64_MAX, &v)); PUT(napi_create_bigint_int64(env, 0, &v));
    uint64_t w[3] = { 1, 0xdeadbeefcafebabeull, 7 }; PUT(napi_create_bigint_words(env, 1, 3, w, &v)); PUT(napi_create_bigint_words(env, 0, 0, w, &v));
    PUT(napi_create_date(env, 1e12, &v)); PUT(napi_create_date(env, 0.0 / 0.0, &v));
    PUT(napi_create_error(env, NULL, text(env, "plain"), &v)); PUT(napi_create_type_error(env, text(env, "ERR_T"), text(env, "type"), &v)); PUT(napi_create_range_error(env, NULL, text(env, "range"), &v)); PUT(node_api_create_syntax_error(env, text(env, "ERR_S"), text(env, "syntax"), &v)); PUT(napi_create_error(env, NULL, num(env, 1), &v)); PUT(napi_create_error(env, num(env, 1), text(env, "x"), &v));
    return r;
}

static void freed(node_api_basic_env env, void *data, void *hint) { (void)env; (void)hint; free(data); }
F(external_strings) {
    napi_value v = NULL, w = NULL; bool c1 = false, c2 = false; (void)info;
    char *s = strdup("latin text"); char16_t *t = malloc(8); memcpy(t, u"\u4f60\u597d", 4);
    napi_status x = node_api_create_external_string_latin1(env, s, NAPI_AUTO_LENGTH, freed, NULL, &v, &c1), y = node_api_create_external_string_utf16(env, t, 2, freed, NULL, &w, &c2);
    return LIST(x + y, v, w);
}

F(kind) { ARGS(1); napi_valuetype t; napi_status s = napi_typeof(env, a[0], &t); return num(env, s ? -s : (int)t); }

F(numbers) {
    ARGS(1); double d = 0; int32_t i = 0; uint32_t u = 0; int64_t l = 0; bool b = false;
    napi_status s1 = napi_get_value_double(env, a[0], &d), s2 = napi_get_value_int32(env, a[0], &i), s3 = napi_get_value_uint32(env, a[0], &u), s4 = napi_get_value_int64(env, a[0], &l), s5 = napi_get_value_bool(env, a[0], &b);
    napi_value v[] = { num(env, s1), num(env, d), num(env, s2), num(env, i), num(env, s3), num(env, u), num(env, s4), num(env, (double)l), num(env, s5), yes(env, b) };
    return list(env, 0, 10, v);
}

F(strings) {                                     // its length and what fits in 6 units, in the three encodings
    ARGS(1); size_t n = 0, k = 0; char b[8]; char16_t w[8]; napi_value v = NULL, x = NULL, y = NULL;
    napi_status s = napi_get_value_string_utf8(env, a[0], NULL, 0, &n);
    if (s) return LIST(s, NULL);
    size_t m = 0, q = 0; napi_get_value_string_latin1(env, a[0], NULL, 0, &m); napi_get_value_string_utf16(env, a[0], NULL, 0, &q);
    memset(b, 'x', 8); napi_get_value_string_utf8(env, a[0], b, 7, &k); napi_create_string_utf8(env, b, k, &v); size_t k1 = k; bool ended = b[k] == 0;
    napi_get_value_string_latin1(env, a[0], b, 7, &k); napi_create_string_latin1(env, b, k, &x); ended = ended && b[k] == 0;
    napi_get_value_string_utf16(env, a[0], w, 7, &k); napi_create_string_utf16(env, w, k, &y); ended = ended && w[k] == 0;
    char *all = malloc(n + 1); napi_get_value_string_utf8(env, a[0], all, n + 1, NULL); napi_value z; napi_create_string_utf8(env, all, NAPI_AUTO_LENGTH, &z); free(all);
    return LIST(s, num(env, n), num(env, m), num(env, q), v, x, y, z, num(env, k1), yes(env, ended));
}

F(bigs) {
    ARGS(1); int64_t i = 0; uint64_t u = 0, w[4] = { 0 }; bool b = false, c = false; int neg = 9; size_t n = 4, all = 0; char t[128];
    napi_status s = napi_get_value_bigint_int64(env, a[0], &i, &b); if (s) return LIST(s, NULL);
    napi_get_value_bigint_uint64(env, a[0], &u, &c); napi_get_value_bigint_words(env, a[0], NULL, &all, NULL); napi_get_value_bigint_words(env, a[0], &neg, &n, w);
    snprintf(t, sizeof t, "%lld %d %llu %d | %zu %zu %d %llx %llx %llx", (long long)i, b, (unsigned long long)u, c, all, n, neg, (unsigned long long)w[0], (unsigned long long)w[1], (unsigned long long)w[2]);
    return text(env, t);
}

F(date) { ARGS(1); double t = 0; bool is = false; napi_is_date(env, a[0], &is); napi_status s = napi_get_date_value(env, a[0], &t); return LIST(0, yes(env, is), num(env, s), num(env, t)); }

F(is) {
    ARGS(1); bool b[9] = { 0 }; int s = 0;
    s |= napi_is_array(env, a[0], &b[0]); s |= napi_is_arraybuffer(env, a[0], &b[1]); s |= napi_is_typedarray(env, a[0], &b[2]); s |= napi_is_dataview(env, a[0], &b[3]);
    s |= napi_is_buffer(env, a[0], &b[4]); s |= napi_is_error(env, a[0], &b[5]); s |= napi_is_promise(env, a[0], &b[6]); s |= napi_is_date(env, a[0], &b[7]);
    char t[12]; for (int i = 0; i < 8; i++) t[i] = b[i] ? '1' : '.'; t[8] = s ? '!' : 0; t[9] = 0; return text(env, t);
}
F(detached) { ARGS(1); bool b = false; napi_status s = napi_is_detached_arraybuffer(env, a[0], &b); return LIST(s, yes(env, b)); }

F(coerce) {
    ARGS(1); napi_value r[8] = { 0 }; napi_status s;
#define TO(i, f) s = f(env, a[0], &r[i]); r[i] = LIST(s, r[i]);
    TO(0, napi_coerce_to_bool) TO(1, napi_coerce_to_number) TO(2, napi_coerce_to_string) TO(3, napi_coerce_to_object) return list(env, 0, 4, r);
}
F(strict_equals) { ARGS(2); bool b = false; napi_status s = napi_strict_equals(env, a[0], a[1], &b); return LIST(s, yes(env, b)); }

// ---------------------------------------------------------------- objects

F(get) { ARGS(2); napi_value v = NULL; napi_status s = napi_get_property(env, a[0], a[1], &v); return LIST(s, v); }
F(set) { ARGS(3); napi_status s = napi_set_property(env, a[0], a[1], a[2]); return LIST(s, NULL); }
F(has) { ARGS(2); bool b = false, c = false; napi_status s = napi_has_property(env, a[0], a[1], &b); napi_value x = LIST(s, yes(env, b)); s = napi_has_own_property(env, a[0], a[1], &c); return LIST(0, x, LIST(s, yes(env, c))); }
F(del) { ARGS(2); bool b = false; napi_status s = napi_delete_property(env, a[0], a[1], &b); return LIST(s, yes(env, b)); }
F(named) { ARGS(2); napi_value v = NULL; bool b = false; napi_status s = napi_set_named_property(env, a[0], "n\xc3\xa4me", a[1]), t = napi_get_named_property(env, a[0], "n\xc3\xa4me", &v); napi_has_named_property(env, a[0], "nope", &b); return LIST(s + t, v, yes(env, b)); }
F(element) {
    ARGS(2); napi_value v = NULL; bool b = false, c = false, d = false; uint32_t n = 0;
    napi_status s = napi_set_element(env, a[0], 5, a[1]), t = napi_get_element(env, a[0], 5, &v); napi_has_element(env, a[0], 4, &b); napi_has_element(env, a[0], 5, &c); napi_delete_element(env, a[0], 0, &d);
    napi_status u = napi_get_array_length(env, a[0], &n); return LIST(s + t, v, yes(env, b), yes(env, c), yes(env, d), num(env, u), num(env, n));
}
F(proto) { ARGS(1); napi_value v = NULL; napi_status s = napi_get_prototype(env, a[0], &v); return LIST(s, v); }
F(names) {
    ARGS(4); int32_t m = 0, f = 0, c = 0; napi_value v = NULL, w = NULL; napi_get_value_int32(env, a[1], &m); napi_get_value_int32(env, a[2], &f); napi_get_value_int32(env, a[3], &c);
    napi_status s = napi_get_all_property_names(env, a[0], m, f, c, &v), t = napi_get_property_names(env, a[0], &w); return LIST(s + t, v, w);
}
F(freeze) { ARGS(1); return LIST(napi_object_freeze(env, a[0]), a[0]); }
F(seal) { ARGS(1); return LIST(napi_object_seal(env, a[0]), a[0]); }
F(instance_of) { ARGS(2); bool b = false; napi_status s = napi_instanceof(env, a[0], a[1], &b); return LIST(s, yes(env, b)); }
F(tag) {
    ARGS(1); napi_type_tag t = { 1, 2 }, u = { 1, 3 }; bool b = false, c = true, d = true; napi_check_object_type_tag(env, a[0], &t, &d);
    napi_status s = napi_type_tag_object(env, a[0], &t), r = napi_type_tag_object(env, a[0], &u); napi_check_object_type_tag(env, a[0], &t, &b); napi_check_object_type_tag(env, a[0], &u, &c);
    return LIST(0, num(env, s), num(env, r), yes(env, d), yes(env, b), yes(env, c));
}
F(with_properties) { ARGS(1); napi_value n[] = { text(env, "x"), text(env, "y") }, v[] = { num(env, 1), num(env, 2) }, r = NULL; napi_status s = napi_create_object_with_properties(env, a[0], n, v, 2, &r); return LIST(s, r); }
F(script) { ARGS(1); napi_value v = NULL; napi_status s = napi_run_script(env, a[0], &v); return LIST(s, v); }

// ---------------------------------------------------------------- functions and classes

F(echo) {                                        // this, new.target, how many arguments, the first two, the data
    napi_value a[2], self, t = NULL; size_t n = 2; void *data; napi_get_cb_info(env, info, &n, a, &self, &data); napi_get_new_target(env, info, &t);
    return LIST(0, self, yes(env, t != NULL), num(env, n), a[0], a[1], text(env, data ? data : "none"));
}
F(function) { napi_value f = NULL; (void)info; napi_status s = napi_create_function(env, "echo", NAPI_AUTO_LENGTH, echo, "some data", &f); napi_value g = NULL; napi_create_function(env, NULL, 0, echo, NULL, &g); return LIST(s, f, g); }
F(call) { ARGS(4); napi_value v = NULL; napi_status s = napi_call_function(env, a[0], a[1], argc > 2 ? argc - 2 : 0, a + 2, &v); return LIST(s, v); }
F(make_new) { ARGS(3); napi_value v = NULL; napi_status s = napi_new_instance(env, a[0], argc - 1, a + 1, &v); return LIST(s, v); }

typedef struct { double x; } Point;
static atomic_int alive, ended;
static void point_end(node_api_basic_env env, void *data, void *hint) { (void)env; (void)hint; alive--; ended++; free(data); }
F(point_new) {
    ARGS(1); napi_value t; napi_get_new_target(env, info, &t); if (!t) { napi_throw_type_error(env, "ERR_NEW", "Point needs new"); return NULL; }
    Point *p = malloc(sizeof *p); p->x = 0; napi_get_value_double(env, a[0], &p->x); alive++;
    if (napi_wrap(env, self, p, point_end, NULL, NULL)) { alive--; free(p); }
    return self;
}
static Point *point_of(napi_env env, napi_value v) { void *p = NULL; if (napi_unwrap(env, v, &p)) { napi_throw_error(env, NULL, "not a Point"); return NULL; } return p; }
F(point_get) { ARGS(1); Point *p = point_of(env, self); return p ? num(env, p->x) : NULL; }
F(point_set) { ARGS(1); Point *p = point_of(env, self); if (p) napi_get_value_double(env, a[0], &p->x); return NULL; }
F(point_add) { ARGS(1); Point *p = point_of(env, self); double d = 0; if (!p) return NULL; if (napi_get_value_double(env, a[0], &d)) { napi_throw_range_error(env, "ERR_NUM", "a number, please"); return NULL; } p->x += d; return self; }
F(point_zero) { ARGS(1); napi_value v = NULL, z = num(env, 0); napi_new_instance(env, self, 1, &z, &v); return v; }
static napi_value point_class(napi_env env) {
    napi_value c = NULL; napi_property_descriptor p[] = {
        { "x", 0, 0, point_get, point_set, 0, napi_enumerable, 0 }, { "ro", 0, 0, point_get, 0, 0, napi_default, 0 }, { "add", 0, point_add, 0, 0, 0, napi_default_method, 0 },
        { "zero", 0, point_zero, 0, 0, 0, napi_static, 0 }, { "ORIGIN", 0, 0, 0, 0, num(env, 7), napi_static | napi_enumerable, 0 }, { "version", 0, 0, 0, 0, text(env, "v1"), napi_default, 0 } };
    napi_define_class(env, "Point", NAPI_AUTO_LENGTH, point_new, NULL, 6, p, &c); return c;
}
F(counts) { (void)info; return LIST(0, num(env, alive), num(env, ended)); }
F(define) {
    ARGS(1); napi_property_descriptor p[] = { { "ro", 0, 0, 0, 0, num(env, 1), napi_default, 0 }, { "rw", 0, 0, 0, 0, num(env, 2), napi_default_jsproperty, 0 }, { "hidden", 0, 0, 0, 0, num(env, 3), napi_writable, 0 }, { "f", 0, echo, 0, 0, 0, napi_enumerable, "f data" }, { NULL, text(env, "acc"), 0, echo, 0, 0, napi_configurable, "acc data" } };
    return LIST(napi_define_properties(env, a[0], 5, p), a[0]);
}
F(remove_wrap) { ARGS(1); void *p = NULL; napi_status s = napi_remove_wrap(env, a[0], &p); if (!s) { alive--; free(p); } return num(env, s); }
F(wrap_twice) { ARGS(1); static int x; napi_status s = napi_wrap(env, a[0], &x, NULL, NULL, NULL), t = napi_wrap(env, a[0], &x, NULL, NULL, NULL); void *p = NULL, *q = NULL; napi_unwrap(env, a[0], &p); napi_status u = napi_remove_wrap(env, a[0], &q), v = napi_unwrap(env, a[0], &q); return LIST(0, num(env, s), num(env, t), yes(env, p == &x), num(env, u), num(env, v)); }

// ---------------------------------------------------------------- lifetimes

static atomic_int ends;
static void count_end(node_api_basic_env env, void *data, void *hint) { (void)env; (void)data; ends += hint ? 100 : 1; }
F(external) { (void)info; napi_value v = NULL; napi_status s = napi_create_external(env, &ends, count_end, NULL, &v); void *p = NULL; napi_get_value_external(env, v, &p); return LIST(s, v, yes(env, p == &ends)); }
F(finalizer) { ARGS(1); return num(env, napi_add_finalizer(env, a[0], NULL, count_end, NULL, NULL)); }
F(end_count) { (void)info; return num(env, ends); }

static napi_ref kept[4];
F(keep) { ARGS(3); int32_t i = 0, n = 0; napi_get_value_int32(env, a[0], &i); napi_get_value_int32(env, a[2], &n); return num(env, napi_create_reference(env, a[1], (uint32_t)n, &kept[i])); }
F(kept_value) { ARGS(1); int32_t i = 0; napi_get_value_int32(env, a[0], &i); napi_value v = NULL; napi_status s = napi_get_reference_value(env, kept[i], &v); return LIST(s, v ? v : text(env, "gone")); }
F(kept_count) { ARGS(2); int32_t i = 0, d = 0; uint32_t n = 99; napi_get_value_int32(env, a[0], &i); napi_get_value_int32(env, a[1], &d); napi_status s = d > 0 ? napi_reference_ref(env, kept[i], &n) : napi_reference_unref(env, kept[i], &n); return LIST(s, num(env, n)); }
F(kept_drop) { ARGS(1); int32_t i = 0; napi_get_value_int32(env, a[0], &i); return num(env, napi_delete_reference(env, kept[i])); }

F(scopes) {
    ARGS(1); napi_handle_scope s; napi_escapable_handle_scope e; napi_value v = NULL, out = NULL, again = NULL; int bad = 0;
    for (int i = 0; i < 200000; i++) { bad |= napi_open_handle_scope(env, &s); bad |= napi_create_object(env, &v); bad |= napi_create_double(env, i, &v); bad |= napi_close_handle_scope(env, s); }
    bad |= napi_open_escapable_handle_scope(env, &e); napi_create_object(env, &v); napi_set_named_property(env, v, "in", a[0]);
    bad |= napi_escape_handle(env, e, v, &out); napi_status twice = napi_escape_handle(env, e, v, &again); bad |= napi_close_escapable_handle_scope(env, e);
    return LIST(0, num(env, bad), out, num(env, twice));
}

typedef struct { napi_env env; napi_ref ref; int s; } Drop;
static void *drop_there(void *x) { Drop *d = x; d->s = napi_reference_unref(d->env, d->ref, NULL); d->s |= napi_delete_reference(d->env, d->ref); return NULL; }
F(drop_elsewhere) { ARGS(1); Drop d = { env, NULL, 9 }; pthread_t t; napi_create_reference(env, a[0], 2, &d.ref); pthread_create(&t, NULL, drop_there, &d); pthread_join(t, NULL); return num(env, d.s); }

static void on_post(napi_env env, void *data, void *hint) { (void)env; (void)hint; ends += *(int *)data; }
F(post) { (void)info; static int ten = 10; return num(env, node_api_post_finalizer(env, on_post, &ten, NULL)); }

// ---------------------------------------------------------------- exceptions

F(throws) {
    ARGS(2); int32_t k = 0; napi_get_value_int32(env, a[0], &k);
    switch (k) {
    case 0: napi_throw(env, a[1]); break;
    case 1: napi_throw_error(env, "E_CODE", "an error"); break;
    case 2: napi_throw_type_error(env, NULL, "a type error"); break;
    case 3: napi_throw_range_error(env, "E_R", "a range error"); break;
    case 4: node_api_throw_syntax_error(env, NULL, "a syntax error"); break;
    }
    napi_value v = NULL, o = NULL; bool p = false; napi_is_exception_pending(env, &p);
    napi_status s = napi_get_named_property(env, self, "x", &v), t = napi_create_object(env, &o);       // the first is refused, the second isn't
    printf("%d %d %d\n", p, s, t); fflush(stdout); return num(env, 5);
}
F(catches) {                                     // calls a function that throws, and takes the exception
    ARGS(1); napi_value v = NULL, e = NULL, u; bool p = false, q = true; napi_get_undefined(env, &u);
    napi_status s = napi_call_function(env, u, a[0], 0, NULL, &v); napi_is_exception_pending(env, &p); const napi_extended_error_info *x; napi_status t = napi_get_last_error_info(env, &x);
    napi_get_and_clear_last_exception(env, &e); napi_is_exception_pending(env, &q); return LIST(0, num(env, s), num(env, t), yes(env, p), e, yes(env, q));
}
F(passes) { ARGS(1); napi_value v = NULL, u; napi_get_undefined(env, &u); napi_call_function(env, u, a[0], 0, NULL, &v); return v; }
F(last_error) {
    ARGS(1); double d; napi_value r; napi_create_array(env, &r); const napi_extended_error_info *x; uint32_t i = 0;
    napi_get_value_double(env, a[0], &d); napi_get_last_error_info(env, &x); napi_value m = text(env, x->error_message ? x->error_message : "-"); napi_set_element(env, r, i++, m);
    napi_get_value_double(env, NULL, &d); napi_get_last_error_info(env, &x); m = text(env, x->error_message); napi_set_element(env, r, i++, m); return r;
}

// ---------------------------------------------------------------- bytes

F(bytes) {
    (void)info; void *p = NULL, *q = NULL, *r = NULL; napi_value x = NULL, y = NULL, z = NULL; napi_status s = napi_create_arraybuffer(env, 16, &p, &x); s |= napi_create_buffer(env, 8, &q, &y); s |= napi_create_buffer_copy(env, 5, "hello", &r, &z);
    for (int i = 0; i < 16; i++) ((uint8_t *)p)[i] = (uint8_t)i; memset(q, 65, 8); ((char *)r)[0] = 'J'; return LIST(s, x, y, z);
}
F(about_buffer) { ARGS(1); void *p = NULL, *q = NULL; size_t n = 0, m = 0; napi_status s = napi_get_arraybuffer_info(env, a[0], &p, &n), t = napi_get_buffer_info(env, a[0], &q, &m); return LIST(0, num(env, s), num(env, n), num(env, t), num(env, m), num(env, n && p ? ((uint8_t *)p)[0] : -1), num(env, m && q ? ((uint8_t *)q)[0] : -1)); }
F(about_view) {
    ARGS(1); napi_typedarray_type t = 99; size_t n = 0, o = 0; void *p = NULL, *q = NULL; napi_value b = NULL; bool same = false;
    napi_status s = napi_get_typedarray_info(env, a[0], &t, &n, &p, &b, &o); if (s) { s = napi_get_dataview_info(env, a[0], &n, &p, &b, &o); t = 100; } if (s) return LIST(s, NULL);
    size_t m; napi_get_arraybuffer_info(env, b, &q, &m); same = (char *)q + o == (char *)p; return LIST(s, num(env, t), num(env, n), num(env, o), b, yes(env, same));
}
F(typed) { ARGS(4); int32_t t = 0, n = 0, o = 0; napi_get_value_int32(env, a[1], &t); napi_get_value_int32(env, a[2], &n); napi_get_value_int32(env, a[3], &o); napi_value v = NULL; napi_status s = napi_create_typedarray(env, (napi_typedarray_type)t, (size_t)n, a[0], (size_t)o, &v); return LIST(s, v); }
F(view) { ARGS(3); int32_t n = 0, o = 0; napi_get_value_int32(env, a[1], &n); napi_get_value_int32(env, a[2], &o); napi_value v = NULL, w = NULL; napi_status s = napi_create_dataview(env, (size_t)n, a[0], (size_t)o, &v); napi_value x = LIST(s, v); s = node_api_create_buffer_from_arraybuffer(env, a[0], (size_t)o, (size_t)n, &w); return LIST(0, x, LIST(0, w)); }      // (Node says ok there even when it throws)
F(detach) { ARGS(1); return num(env, napi_detach_arraybuffer(env, a[0])); }
F(external_bytes) {                              // may be refused, as in Electron; then the add-on copies
    (void)info; char *p = strdup("outside"), *q = strdup("arrays"); napi_value v = NULL, w = NULL;
    napi_status s = napi_create_external_buffer(env, 7, p, freed, NULL, &v); if (s == napi_no_external_buffers_allowed) { s = napi_create_buffer_copy(env, 7, p, NULL, &v); free(p); }
    napi_status t = napi_create_external_arraybuffer(env, q, 6, freed, NULL, &w); if (t == napi_no_external_buffers_allowed) { void *d; t = napi_create_arraybuffer(env, 6, &d, &w); memcpy(d, q, 6); free(q); }
    return LIST(s + t, v, w);
}
F(shared) { ARGS(1); void *p = NULL; napi_value v = NULL; bool b = false, c = true; napi_status s = node_api_create_sharedarraybuffer(env, 4, &p, &v); if (!s) memcpy(p, "\1\2\3\4", 4); node_api_is_sharedarraybuffer(env, v, &b); node_api_is_sharedarraybuffer(env, a[0], &c); return LIST(s, v, yes(env, b), yes(env, c)); }

// A buffer that a thread goes on writing to after the call has returned
typedef struct { uint8_t *p; size_t n; napi_ref ref; pthread_t thread; atomic_bool stop; atomic_int turns; } Writer;
static Writer writer;
static void *write_on(void *x) { Writer *w = x; while (!w->stop) { for (size_t i = 0; i < w->n; i++) w->p[i]++; w->turns++; usleep(200); } return NULL; }
F(start_writing) { ARGS(1); void *p; napi_get_buffer_info(env, a[0], &p, &writer.n); writer.p = p; writer.stop = false; writer.turns = 0; napi_create_reference(env, a[0], 1, &writer.ref); pthread_create(&writer.thread, NULL, write_on, &writer); return NULL; }
F(stop_writing) { (void)info; while (writer.turns < 20) usleep(1000); writer.stop = true; pthread_join(writer.thread, NULL); napi_value v; napi_get_reference_value(env, writer.ref, &v); napi_delete_reference(env, writer.ref); void *q; size_t n; napi_get_buffer_info(env, v, &q, &n); return LIST(0, v, yes(env, q == writer.p), num(env, (uint8_t)writer.turns)); }

// ---------------------------------------------------------------- promises, work, threads

static napi_deferred waiting;
F(promise) { (void)info; napi_value p = NULL; napi_status s = napi_create_promise(env, &waiting, &p); return LIST(s, p); }
F(settle) { ARGS(2); bool ok = false; napi_get_value_bool(env, a[0], &ok); return num(env, ok ? napi_resolve_deferred(env, waiting, a[1]) : napi_reject_deferred(env, waiting, a[1])); }

typedef struct { napi_async_work work; napi_deferred d; napi_ref cb; double x; bool fail; } Job;
static void job_run(napi_env env, void *p) { (void)env; Job *j = p; usleep(2000); j->x *= j->x; }
static void job_done(napi_env env, napi_status status, void *p) {
    Job *j = p; napi_value v = num(env, status == napi_ok ? j->x : -(int)status);
    if (j->cb) { napi_value f, u, g; napi_get_undefined(env, &u); napi_get_reference_value(env, j->cb, &f); napi_delete_reference(env, j->cb); napi_get_global(env, &g); napi_call_function(env, g, f, 1, &v, NULL); }
    else if (j->fail) { napi_value e; napi_create_error(env, NULL, text(env, "work failed"), &e); napi_reject_deferred(env, j->d, e); }
    else napi_resolve_deferred(env, j->d, v);
    napi_delete_async_work(env, j->work); free(j);
}
F(square) { ARGS(2); Job *j = calloc(1, sizeof *j); napi_value p = NULL; napi_get_value_double(env, a[0], &j->x); napi_valuetype t; napi_typeof(env, a[1], &t); if (t == napi_function) napi_create_reference(env, a[1], 1, &j->cb); else { napi_get_value_bool(env, a[1], &j->fail); napi_create_promise(env, &j->d, &p); } napi_create_async_work(env, NULL, text(env, "square"), job_run, job_done, j, &j->work); napi_queue_async_work(env, j->work); return p; }
static void slow_run(napi_env env, void *p) { (void)env; (void)p; usleep(60000); }
static void slow_done(napi_env env, napi_status s, void *p) { (void)s; napi_delete_async_work(env, *(napi_async_work *)p); }
F(cancel) {                                      // with every thread busy, the last one is still waiting and can be taken back
    ARGS(1); static napi_async_work slow[64]; for (int i = 0; i < 64; i++) { napi_create_async_work(env, NULL, text(env, "slow"), slow_run, slow_done, &slow[i], &slow[i]); if (i < 4) napi_queue_async_work(env, slow[i]); }
    for (int i = 4; i < 64; i++) napi_delete_async_work(env, slow[i]);
    Job *j = calloc(1, sizeof *j); napi_create_reference(env, a[0], 1, &j->cb); napi_create_async_work(env, NULL, text(env, "last"), job_run, job_done, j, &j->work); napi_queue_async_work(env, j->work); return num(env, napi_cancel_async_work(env, j->work));
}

typedef struct { napi_threadsafe_function f; pthread_t thread; int id, n; } Caller;
static atomic_int tsfn_ends; static Caller callers[4]; static int ncallers;
static void *call_on(void *x) { Caller *c = x; for (int i = 0; i < c->n; i++) if (napi_call_threadsafe_function(c->f, (void *)(intptr_t)(c->id * 1000 + i), napi_tsfn_blocking)) break; napi_release_threadsafe_function(c->f, napi_tsfn_release); return NULL; }
static void on_call(napi_env env, napi_value f, void *context, void *data) { if (!env) return; napi_value u, v = num(env, (double)(intptr_t)data); (void)context; napi_get_undefined(env, &u); napi_call_function(env, u, f, 1, &v, NULL); }
static void tsfn_end(napi_env env, void *data, void *hint) { (void)hint; napi_ref r = data; napi_value f, u; for (int i = 0; i < ncallers; i++) pthread_join(callers[i].thread, NULL); tsfn_ends++; napi_get_reference_value(env, r, &f); napi_get_undefined(env, &u); napi_call_function(env, u, f, 0, NULL, NULL); napi_delete_reference(env, r); }
F(threads) {                                     // four threads calling n times each, or one that has to wait when 8 calls are waiting
    ARGS(4); int32_t n = 0; bool one = false; napi_get_value_int32(env, a[0], &n); napi_get_value_bool(env, a[3], &one); ncallers = one ? 1 : 4; napi_threadsafe_function f; napi_ref r; napi_create_reference(env, a[2], 1, &r);
    napi_status s = napi_create_threadsafe_function(env, a[1], NULL, text(env, "threads"), one ? 8 : 0, (size_t)ncallers, r, tsfn_end, &tsfn_ends, on_call, &f); void *c = NULL; napi_get_threadsafe_function_context(f, &c);
    for (int i = 0; i < ncallers; i++) { callers[i] = (Caller){ f, 0, i, n }; pthread_create(&callers[i].thread, NULL, call_on, &callers[i]); } return LIST(s, yes(env, c == &tsfn_ends));
}
static void *call_plain(void *x) { napi_threadsafe_function f = x; usleep(3000); napi_call_threadsafe_function(f, NULL, napi_tsfn_nonblocking); napi_release_threadsafe_function(f, napi_tsfn_release); return NULL; }
F(thread_plain) { ARGS(1); napi_threadsafe_function f; pthread_t t; napi_status s = napi_create_threadsafe_function(env, a[0], NULL, text(env, "plain"), 0, 1, NULL, NULL, NULL, NULL, &f); pthread_create(&t, NULL, call_plain, f); pthread_detach(t); return num(env, s); }
F(tsfn_states) {                                 // full, closing, and one that doesn't keep the program going
    ARGS(1); napi_threadsafe_function f, g; napi_create_threadsafe_function(env, a[0], NULL, text(env, "s"), 1, 1, NULL, NULL, NULL, on_call, &f); int x = napi_call_threadsafe_function(f, (void *)1, napi_tsfn_nonblocking), y = napi_call_threadsafe_function(f, (void *)2, napi_tsfn_nonblocking), q = napi_acquire_threadsafe_function(f);
    int z = napi_release_threadsafe_function(f, napi_tsfn_abort), w = napi_call_threadsafe_function(f, (void *)3, napi_tsfn_nonblocking);
    napi_create_threadsafe_function(env, a[0], NULL, text(env, "u"), 0, 1, NULL, NULL, NULL, on_call, &g); int u = napi_unref_threadsafe_function(env, g), v = napi_ref_threadsafe_function(env, g); napi_unref_threadsafe_function(env, g);
    return LIST(0, num(env, x), num(env, y), num(env, q), num(env, z), num(env, w), num(env, u), num(env, v));
}
F(callback) {                                    // promise callbacks run when the outermost scope closes
    ARGS(2); napi_async_context c; napi_value v = NULL, w = NULL, o; napi_create_object(env, &o); napi_status s = napi_async_init(env, o, text(env, "cb"), &c); s |= napi_make_callback(env, c, a[0], a[1], 0, NULL, &v);
    napi_callback_scope sc; s |= napi_open_callback_scope(env, o, c, &sc); s |= napi_call_function(env, a[0], a[1], 0, NULL, &w); s |= napi_close_callback_scope(env, sc); s |= napi_async_destroy(env, c); return LIST(s, v, w);
}

// ---------------------------------------------------------------- the environment

static int instance = 42;
F(about_env) {
    (void)info; void *p = NULL; napi_get_instance_data(env, &p); uint32_t n = 0; napi_get_version(env, &n); const napi_node_version *v = NULL; napi_status s = napi_get_node_version(env, &v); const char *file = NULL; napi_status t = node_api_get_module_file_name(env, &file); int64_t h = 0, g = 0; napi_adjust_external_memory(env, 1000, &h); napi_status u = napi_adjust_external_memory(env, -1000, &g);
    napi_value x = NULL; napi_get_global(env, &x); return LIST(s + t + u, num(env, p ? *(int *)p : -1), yes(env, n >= 9), text(env, v->release), text(env, file), num(env, (double)(h - g)), x);
}
static void hook(void *arg) { printf("hook %s\n", (const char *)arg); fflush(stdout); }
static void async_hook(napi_async_cleanup_hook_handle h, void *arg) { printf("async hook %s\n", (const char *)arg); fflush(stdout); napi_remove_async_cleanup_hook(h); }
static void instance_end(napi_env env, void *data, void *hint) { (void)env; (void)hint; printf("instance %d ends\n", *(int *)data); fflush(stdout); }

#define B(call) do { napi_set_element(env, r, i++, num(env, call)); } while (0)
F(bad) {                                         // what is missing or of the wrong kind is refused, everywhere
    ARGS(1); napi_value r, n = num(env, 1), o, f, v; uint32_t i = 0; napi_create_array(env, &r); napi_create_object(env, &o); napi_create_function(env, "f", 1, echo, NULL, &f); bool b; double d; int32_t k; uint32_t u; int64_t l; size_t z; void *p; uint64_t w; int sg;
    B(napi_create_object(env, NULL)); B(napi_create_object(NULL, &v)); B(napi_create_array(env, NULL)); B(napi_create_double(env, 1, NULL)); B(napi_create_string_utf8(env, NULL, 3, &v)); B(napi_create_string_utf8(env, "x", (size_t)INT32_MAX + 1, &v)); B(napi_create_string_utf8(env, "x", 1, NULL));
    B(napi_typeof(env, NULL, NULL)); B(napi_get_value_double(env, o, &d)); B(napi_get_value_double(env, n, NULL)); B(napi_get_value_int32(env, o, &k)); B(napi_get_value_uint32(env, f, &u)); B(napi_get_value_int64(env, o, &l)); B(napi_get_value_bool(env, n, &b)); B(napi_get_value_string_utf8(env, n, NULL, 0, &z)); B(napi_get_value_string_utf8(env, text(env, "x"), NULL, 0, NULL));
    B(napi_get_value_bigint_int64(env, n, &l, &b)); B(napi_get_value_bigint_uint64(env, n, &w, &b)); B(napi_get_value_bigint_words(env, n, &sg, &z, &w)); B(napi_create_bigint_words(env, 0, (size_t)INT32_MAX + 1, &w, &v)); B(napi_get_date_value(env, o, &d));
    B(napi_get_property(env, NULL, n, &v)); B(napi_get_property(env, o, NULL, &v)); B(napi_get_named_property(env, o, NULL, &v)); B(napi_set_property(env, o, n, NULL)); B(napi_has_own_property(env, o, n, &b)); B(napi_get_array_length(env, o, &u)); B(napi_get_prototype(env, NULL, &v)); B(napi_get_all_property_names(env, n, 0, 0, 0, NULL));
    B(napi_create_function(env, "f", 1, NULL, NULL, &v)); B(napi_call_function(env, o, o, 0, NULL, &v)); B(napi_call_function(env, NULL, f, 0, NULL, &v)); B(napi_call_function(env, o, f, 1, NULL, &v)); B(napi_new_instance(env, o, 0, NULL, &v)); B(napi_instanceof(env, o, n, &b)); { napi_value e; napi_get_and_clear_last_exception(env, &e); }
    B(napi_define_class(env, NULL, 1, echo, NULL, 0, NULL, &v)); B(napi_define_class(env, "C", 1, NULL, NULL, 0, NULL, &v)); B(napi_define_class(env, "C", 1, echo, NULL, 1, NULL, &v)); B(napi_define_properties(env, n, 0, NULL));
    B(napi_wrap(env, n, &d, NULL, NULL, NULL)); B(napi_wrap(env, o, NULL, NULL, NULL, NULL)); B(napi_unwrap(env, a[0], &p)); B(napi_unwrap(env, n, &p)); B(napi_remove_wrap(env, a[0], &p)); B(napi_add_finalizer(env, o, NULL, NULL, NULL, NULL)); B(napi_get_value_external(env, o, &p)); B(napi_create_reference(env, NULL, 1, &kept[3])); B(napi_delete_reference(env, NULL)); B(napi_reference_ref(env, NULL, &u)); B(napi_get_reference_value(env, NULL, &v));
    B(napi_throw(env, NULL)); B(napi_create_error(env, NULL, NULL, &v)); B(napi_is_error(env, NULL, &b)); B(napi_close_handle_scope(env, NULL)); B(napi_get_and_clear_last_exception(env, NULL)); B(napi_run_script(env, n, &v));
    B(napi_get_arraybuffer_info(env, o, &p, &z)); B(napi_get_buffer_info(env, o, &p, &z)); B(napi_get_typedarray_info(env, o, NULL, NULL, NULL, NULL, NULL)); B(napi_get_dataview_info(env, o, NULL, NULL, NULL, NULL)); B(napi_create_typedarray(env, napi_uint8_array, 1, o, 0, &v)); B(napi_create_dataview(env, 1, o, 0, &v)); B(napi_detach_arraybuffer(env, o)); B(napi_is_detached_arraybuffer(env, NULL, &b)); B(napi_create_arraybuffer(env, 4, NULL, NULL));
    B(napi_create_promise(env, NULL, &v)); B(napi_create_async_work(env, NULL, n, NULL, NULL, NULL, NULL)); B(napi_queue_async_work(env, NULL)); B(napi_delete_async_work(env, NULL)); B(napi_cancel_async_work(env, NULL)); { napi_threadsafe_function t; B(napi_create_threadsafe_function(env, NULL, NULL, n, 0, 1, NULL, NULL, NULL, NULL, &t)); B(napi_create_threadsafe_function(env, f, NULL, n, 0, 0, NULL, NULL, NULL, NULL, &t)); }
    B(napi_add_env_cleanup_hook(env, NULL, NULL)); B(napi_remove_env_cleanup_hook(env, NULL, NULL)); B(napi_get_version(env, NULL)); B(napi_get_node_version(env, NULL)); B(napi_get_instance_data(env, NULL)); B(napi_adjust_external_memory(env, 0, NULL)); B(napi_type_tag_object(env, n, NULL)); B(napi_get_last_error_info(env, NULL)); B(napi_get_cb_info(env, NULL, NULL, NULL, NULL, NULL)); B(napi_get_new_target(env, info, NULL)); B(napi_object_freeze(env, NULL)); B(napi_coerce_to_object(env, NULL, &v)); B(napi_strict_equals(env, n, NULL, &b));
    return r;
}

F(fail) { ARGS(1); napi_status s = napi_fatal_exception(env, a[0]); return num(env, s); }
F(die) { (void)env; (void)info; napi_fatal_error("here", NAPI_AUTO_LENGTH, "on purpose", NAPI_AUTO_LENGTH); }
F(wrap_many) {                                   // makes n wrapped objects without going back to the script
    ARGS(1); int32_t n = 0; napi_get_value_int32(env, a[0], &n); napi_value c = point_class(env); napi_handle_scope s;
    for (int i = 0; i < n; i++) { napi_open_handle_scope(env, &s); napi_value v, x = num(env, i); napi_new_instance(env, c, 1, &x, &v); napi_close_handle_scope(env, s); } return NULL;
}

NAPI_MODULE_INIT() {
    static const struct { const char *name; napi_callback f; } all[] = {
#define E(f) { #f, f },
        E(make) E(external_strings) E(kind) E(numbers) E(strings) E(bigs) E(date) E(is) E(detached) E(coerce) E(strict_equals) E(get) E(set) E(has) E(del) E(named) E(element) E(proto) E(names) E(freeze) E(seal) E(instance_of) E(tag) E(with_properties) E(script)
        E(echo) E(function) E(call) E(make_new) E(counts) E(define) E(remove_wrap) E(wrap_twice) E(external) E(finalizer) E(end_count) E(keep) E(kept_value) E(kept_count) E(kept_drop) E(scopes) E(post) E(drop_elsewhere) E(throws) E(catches) E(passes) E(last_error)
        E(bytes) E(about_buffer) E(about_view) E(typed) E(view) E(detach) E(external_bytes) E(shared) E(start_writing) E(stop_writing) E(promise) E(settle) E(square) E(cancel) E(threads) E(thread_plain) E(tsfn_states) E(callback) E(about_env) E(bad) E(fail) E(die) E(wrap_many)
    };
    for (size_t i = 0; i < sizeof all / sizeof *all; i++) { napi_value f; napi_create_function(env, all[i].name, NAPI_AUTO_LENGTH, all[i].f, NULL, &f); napi_set_named_property(env, exports, all[i].name, f); }
    napi_set_named_property(env, exports, "Point", point_class(env));
    napi_set_instance_data(env, &instance, instance_end, NULL); napi_add_env_cleanup_hook(env, hook, "one"); napi_add_env_cleanup_hook(env, hook, "two"); napi_add_env_cleanup_hook(env, hook, "never"); napi_remove_env_cleanup_hook(env, hook, "never");
    napi_async_cleanup_hook_handle h; napi_add_async_cleanup_hook(env, async_hook, "three", &h);
    return exports;
}

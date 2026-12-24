// The older way for an add-on to say what it is: a constructor hands over its registration. What it returns replaces exports.
#include <node_api.h>
static napi_value init(napi_env env, napi_value exports) { (void)exports; napi_value v; napi_create_string_utf8(env, "registered the old way", NAPI_AUTO_LENGTH, &v); return v; }
static napi_module me = { 1, 0, __FILE__, init, "old", NULL, { 0 } };
__attribute__((constructor)) static void hello(void) { napi_module_register(&me); }

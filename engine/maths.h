// The functions of Math that Tern's math module hasn't got. V8's own come from fdlibm; these agree but for a last digit.
#include <math.h>
#include <stdint.h>
static double js_maths(int64_t op, double x) {
#ifndef __wasm__
    switch (op) {
    case 0: return tan(x);
    case 1: return sinh(x);
    case 2: return cosh(x);
    case 3: return tanh(x);
    case 4: return asinh(x);
    case 5: return acosh(x);
    case 6: return atanh(x);
    case 7: return expm1(x);
    case 8: return log1p(x);
    case 9: return cbrt(x);
    case 10: return log2(x);
    case 11: return log10(x);
    }
#endif
    (void)op; (void)x;
    return NAN;
}

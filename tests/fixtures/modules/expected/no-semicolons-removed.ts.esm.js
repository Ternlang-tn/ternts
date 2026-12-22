import { f, g } from "m";
const a = f({});
f(a);
const b = f({});
g(b);
let c = a;
f(c);
const d = b;
function over(x) { }
g(d);
const e = d;
function inner() {
    const z = a;
    f(z);
}
g(inner);
f(1);

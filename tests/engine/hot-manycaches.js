// So many places that read properties that the caches of the last ones lie more than 16 MB into their table: those
// functions become machine code too, and find the right cache.
const places = "o.a+o.b+o.c+o.d+".repeat(500); let sum = 0;
for (let i = 0; i < 270; i++) sum += new Function("o", "return " + places + i)({ a: 1, b: 2, c: 3, d: 4 });
const get = (o) => o.a + o.b, set = (o, v) => { o.b = v; return o.b; }, call = (o, v) => o.twice(v), len = (o) => o.length;
class P { constructor() { this.b = 5; this.a = 1; } twice(v) { return v * 2 + this.a; } }
let out = 0; for (let i = 0; i < 2000; i++) out += get({ a: i, b: 1 }) + set({ b: 0 }, i) + call(new P(), i) + len([i]);
console.log(sum, out, get({ b: "x", a: "y" }), get(new P()), set(new P(), null), len("four"), len({}));

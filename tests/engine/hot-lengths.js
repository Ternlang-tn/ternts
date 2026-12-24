// Writing past the end of an array that may not grow, from functions that got hot with others.
const put = (xs, i, v) => { "use strict"; xs[i] = v; return xs.length; };
const add = (xs, v) => { xs.push(v); return xs.length; };
for (let k = 0; k < 400; k++) { put([1, 2], 2, 3); add([], 1); }
for (const how of ["freeze", "seal", "preventExtensions"]) for (const xs of [[], [1], [1, 2, 3], (() => { const a = []; a.push(1); return a; })()]) {
  Object[how](xs);
  for (const f of [() => put(xs, xs.length, 9), () => put(xs, 0, 9), () => add(xs, 9)]) try { console.log(how, f(), JSON.stringify(xs)); } catch (e) { console.log(how, e.message, JSON.stringify(xs)); }
}
// Lengths of what isn't an array.
const len = (o) => o.length; for (let k = 0; k < 1000; k++) len([1, 2]);
for (let k = 0; k < 3; k++) console.log([new ArrayBuffer(7), new Uint8Array(7), new Float64Array(3), new DataView(new ArrayBuffer(4)), new Map(), "text", new String("box"), Buffer.from("abc"), () => 1, new Proxy([1, 2], {})].map(len).join());

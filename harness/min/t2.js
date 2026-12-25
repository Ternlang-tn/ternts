"use strict";
function f(a) { if (a) { return 1 } else { return 2 } }
function g(a, b) { if (!a) return; const x = b(); if (x === undefined) { return } console.log("g", x); }
function h(v) { const t = typeof v; if (t === "undefined") return "u"; let r; if (v > 1) { r = "big" } else { r = "small" } return r }
const DEBUG = false; if (DEBUG) { var leak = 1; console.log("never") } console.log(typeof leak, leak);
function unusedOne() { return unusedTwo() } function unusedTwo() { }
if (process.env.NODE_ENV !== "production") { console.log("dev") } else console.log("prod");
const o = { m() { return this === o } }; const mm = (0, o.m); console.log(o.m(), (0, o.m)(), mm());
let n = 0; const inc = () => ++n; const a1 = inc(); const b1 = n; console.log(b1, a1);
function order() { const p = inc(); const q = inc(); return [q, p] } console.log(order());
function sw(x) { switch (x) { case 1: { return "one" } case 2: x = 5; break; default: x = 6; break } return x } console.log([1, 2, 3].map(sw));
for (let i = 0; i < 2; i++) { if (i == 1) continue; console.log(i) } while (true) { n++; if (n > 9) break }
var z = 60 * 60 * 1000, s = "a" + 'b"' + "c" + z + "d" + "e"; console.log(z, s, n, o["m"].name, "\x01" + "2", "\0" + "1");
console.log(f(1), f(0), g(0), g(1, () => 5), g(1, () => { }), h(), h(1), h(3), !!n, !(n == 3), n ? true : false, (() => { let q = 5; q = q + 1; return q })());
try { throw new Error("e") } catch (err) { console.log(err.message) } finally { console.log("fin") }
function tail(a) { if (a) { console.log("t"); return } if (a === 0) return; console.log("end"); console.log("end2") } tail(1); tail(0); tail(null);
function lab(a) { out: for (const x of a) { for (const y of x) { if (y) continue out; console.log(y) } } } lab([[0, 1], [0]]);
class K { static x = inc(); y = 1; #z = 2; get z() { return this.#z } } console.log(K.x, new K().z);
function dead() { return u; var u = 1; function inner() { } } console.log(dead());
var fnn = function () { return function () { return arguments.length } }; console.log(fnn()(1, 2), new Date(0).getTime());
function sh(a) { var b = a, a = 5; return [b, a] } console.log(sh(1)); 

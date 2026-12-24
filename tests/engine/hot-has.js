// `in`, hasOwnProperty, instanceof, getPrototypeOf and v[key] answer from a cache: does it notice every change?
const sy = Symbol("sy"), has = (o, k) => k in o, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), own2 = (o, k) => Object.hasOwn(o, k), at = (o, k) => o[k], is = (o, f) => { try { return o instanceof f; } catch (e) { return e.message; } }, up = (o) => Object.getPrototypeOf(o);
const all = (o, k) => [has(o, k), own(o, k), own2(o, k), typeof at(o, k), at(o, k) === undefined].map((x) => x === true ? 1 : x === false ? 0 : x).join("");
const log = (name, o, ...ks) => { let r = ""; for (let i = 0; i < 260; i++) r = ks.map((k) => all(o, k)).join(" "); console.log(name, r); };
class A { static [sy] = "A"; static kind = 1; get g() { return this.v; } m() {} } class B extends A { static [sy] = "B"; constructor() { super(); this.v = 1; } } class C extends B {}
const b = new B(), c = new C(), plain = { a: 1, u: undefined, [sy]: 2, get got() { return 5; } }, none = Object.create(null), dict = {}; for (let i = 0; i < 100; i++) dict["k" + i] = i;
const see = (when) => { console.log("--", when); log("A", A, sy, "kind", "name", "zz", "call"); log("B", B, sy, "kind", "zz"); log("C", C, sy, "kind"); log("b", b, "v", "g", "m", "zz", "toString", sy); log("c", c, "v", "g", "m"); log("plain", plain, "a", "u", "got", sy, "zz", "toString"); log("none", none, "a", "toString"); log("dict", dict, "k1", "k99", "zz", "toString");
  let r; for (let i = 0; i < 260; i++) r = [is(b, A), is(b, B), is(b, C), is(c, A), is(plain, Object), is(none, Object), is(5, A), is(A, Function), is(null, B), up(b) === B.prototype, up(C) === B, up(none) === null]; console.log(r.join()); };
see("first"); see("again");
delete plain.a; delete dict.k1; delete A.kind; delete B[sy]; see("deleted");
plain.a = undefined; dict.k1 = undefined; A.kind = 3; C[sy] = 1; B.prototype.zz = 1; A.zz = 0; none.a = 1; see("added");
Object.defineProperty(plain, "a", { get() { return "now"; }, configurable: true }); Object.defineProperty(dict, "k99", { get: () => "late", configurable: true }); Object.defineProperty(A, "kind", { get: () => "k", configurable: true }); see("getters");
delete plain.a; delete dict.k99; delete B.prototype.zz; delete A.kind; delete Object.prototype.toString; see("gone");
Object.prototype.zz = "all"; see("everyone"); delete Object.prototype.zz;
Object.setPrototypeOf(b, C.prototype); Object.setPrototypeOf(C, null); Object.setPrototypeOf(none, plain); see("moved");
Object.defineProperty(A, Symbol.hasInstance, { value: (x) => x === 5, configurable: true }); see("own hasInstance"); delete A[Symbol.hasInstance];
function F() {} const f = new F(); let r = []; for (let i = 0; i < 600; i++) { if (i === 300) F.prototype = {}; r.push(is(f, F)); } console.log(r[0], r[299], r[300], r[599]); F.prototype = 3; console.log(is(f, F), is(1, F), is(f, {}), is(f, F.bind()), is(f, () => 1));
const seen = []; const p = new Proxy({ a: 1 }, { has: (t, k) => (seen.push(String(k)), k === "x"), get: (t, k) => k === "x" ? 1 : t[k], getPrototypeOf: () => B.prototype, getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k) }); log("proxy", p, "x", "a"); console.log(seen.length, is(p, A), up(p) === B.prototype);
class Priv { #x = 1; static has(o) { return #x in o; } static read(o) { try { return o.#x; } catch (e) { return e.message; } } } for (let i = 0; i < 300; i++) { r = [Priv.has(new Priv()), Priv.has({}), Priv.read(new Priv()), Priv.read({})]; } console.log(r.join());
const arr = [1, , 3]; log("array", arr, 0, 1, "0", "1", "length", 7, "x"); log("bytes", new Uint8Array(2), 0, 5, "1"); log("text", new String("ab"), 0, 5, "length"); log("fn", function (a, b) {}, "length", "name", "prototype", "zz"); log("arrow", () => 1, "length", "prototype");
const same = (x, y) => x === y ? 1 : 0; const j = (s, t) => s + t; r = 0; for (let i = 0; i < 600; i++) r += same(j("ab", "c" + (i & 1)), "abc0") + same("x" + i, "x" + i) + same(1n, BigInt(1)) + same(NaN, NaN) + same(0, -0) + same("é" + (i & 1), "é0") + same("日" + 1, "日1") + same(1, "1") + same(null, undefined); console.log(r);

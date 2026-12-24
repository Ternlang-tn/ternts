// Functions that got hot, and then meet what they never met before.
const show = (v) => (Object.is(v, -0) ? "-0" : typeof v === "object" && v ? JSON.stringify(v) : String(v));
const heat = (f, ...a) => { let r; for (let i = 0; i < 1000; i++) r = f(...a); return r; };
const after = (name, f, warm, ...others) => {
  heat(f, ...warm);
  console.log(name, show(f(...warm)), ...others.map((a) => { try { return show(f(...a)); } catch (e) { return e.name; } }));
};
const big = 2147483647, strange = [[1, "2"], ["a", 1], [null, 1], [undefined, 2], [true, 3], [{}, 1], [[4], 2], [1.5, 2], [big, big], [-big - 1, -1], [0, -5], [-0, 0], [NaN, 1], [1e300, 1e300], [{ valueOf: () => 7 }, 2]];
for (const op of ["+", "-", "*", "/", "%", "&", "|", "^", "<<", ">>", ">>>", "<", "<=", ">", ">=", "==", "!=", "===", "!=="]) {
  after(op, new Function("a", "b", `return a ${op} b`), [6, 3], ...strange);
  after(op + " doubles", new Function("a", "b", `return a ${op} b`), [6.5, 3.25], ...strange);
  after(op + " if", new Function("a", "b", `if (a ${op} b) return "yes"; return "no"`), [6, 3], ...strange);
  after(op + " 5", new Function("a", `return a ${op} 5`), [6], ...strange);
}
for (const op of ["-", "~", "!", "+", "typeof "]) after(op, new Function("a", `return ${op}a`), [6], ...strange);
after("++", (a) => { const b = a++; return [a, b, --a]; }, [1], ...strange);

// properties
class P { constructor(x) { this.x = x; } get twice() { return this.x * 2; } add(k) { return this.x + k; } }
class Q extends P { y = 1; add(k) { return super.add(k) + this.y; } }
const getX = (o) => o.x, setX = (o, v) => { o.x = v; return o.x; }, add = (o) => o.add(1), twice = (o) => o.twice;
const watched = []; const proxy = new Proxy({ x: 5 }, { get(t, k) { watched.push(String(k)); return t[k]; }, set(t, k, v) { watched.push("set " + String(k)); t[k] = v; return true; } });
const getter = { get x() { return 42; }, set x(v) { this.seen = v; } }, many = Array.from({ length: 20 }, (_, i) => ({ ["k" + i]: i, x: i }));
after("get", getX, [new P(1)], [new Q(2)], [getter], [proxy], [null], [undefined], [5], ["text"], [Object.create({ x: "inherited" })], [Object.create(null)], ...many.map((o) => [o]));
after("set", setX, [new P(1), 2], [getter, 3], [proxy, 4], [null, 1], [5, 5], [Object.freeze({ x: 1 }), 2], [{}, { a: 1 }], ...many.map((o) => [o, 0.5]));
after("method", add, [new P(1)], [new Q(2)], [{ add: (k) => k }], [{}], [{ add: 5 }], [null]);
after("getter", twice, [new P(3)], [new Q(4)], [{}]);
P.prototype.add = function (k) { return "changed" + k; };
console.log(add(new P(1)), add(new Q(1)), show(getter), watched.join());
after("length", (o) => o.length, [[1, 2]], ["text"], [new Uint8Array(3)], [{ length: "x" }], [{}], [(a, b) => a], [null]);
const make = (x) => new P(x); heat(make, 1); P.prototype.late = 1; console.log(make(2).late, make(3) instanceof P);
function Old(x) { this.x = x; if (x === 7) return { other: 1 }; if (x === 8) return 5; } const makeOld = (x) => new Old(x); after("new", makeOld, [1], [7], [8]);
Old.prototype = { swapped: true }; console.log(makeOld(1).swapped);

// elements
const at = (xs, i) => xs[i], put = (xs, i, v) => { xs[i] = v; return [xs.length, xs[i]]; };
const typed = [Uint8Array, Int8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, BigInt64Array];
after("at", at, [[1, 2, 3], 1], [[1, , 3], 1], [[1, 2], 2], [[1, 2], -1], [[1, 2], 1.5], [[1, 2], "0"], [[1, 2], "length"], ["héllo", 1], ["hello", 9], [{ 1: "one" }, 1], [new P(1), "x"], [null, 0], ...typed.slice(0, 9).map((T) => [T.from([1, 200, 300, -5]), 3]));
after("put", put, [[1, 2, 3], 1, 5], [[1, 2], 2, 3], [[1, 2], 9, 3], [[], -1, 3], [[], "a", 3], [Object.freeze([1]), 0, 2], [{}, 1, 1], ["text", 0, "x"], ...typed.slice(0, 9).flatMap((T) => [[new T(3), 1, 300.7], [new T(3), 1, -5], [new T(3), 1, 4294967295], [new T(3), 5, 1], [new T(3), 1, "12"], [new T(3), 1, NaN]]));
after("push", (xs, v) => { xs.push(v); return xs.length; }, [[], 1], [Object.freeze([]), 1], [{ push: () => 1 }, 1], [Array(5), 1]);
after("charCodeAt", (s, i) => s.charCodeAt(i), ["abc", 1], ["abc", 5], ["abc", -1], ["aéü☃", 3], ["ab" + String(1.5), 3], [{ charCodeAt: (i) => i }, 9], ["abc", 1.5], ["abc", undefined]);
after("Math", (x) => [Math.floor(x), Math.ceil(x), Math.sqrt(x), Math.abs(x)].map(show).join(), [2.5], [-0.5], [-0], [NaN], [Infinity], [1e20], ["9"], [null], [{}], [-2147483648]);
after("in", (k, o) => k in o, [1, [1, 2]], [5, [1]], ["a", { a: 1 }], [1, "x"], [0, [,]]);
after("of", (xs) => { let r = []; for (const x of xs) { if (x === "stop") break; r.push(x); } return r; }, [[1, 2]], ["añb"], [new Set([1, 2])], [[1, , "stop", 4]], [new Uint8Array(2)], [5], [null], [(function* () { yield 1; yield 2; })()]);
after("scopes", (n) => { const fs = []; for (let i = 0; i < n; i++) fs.push(() => i++ + n); return fs.map((f) => f() + f()); }, [3], [0], ["2"]);
after("arguments", function () { return [arguments.length, arguments[1], this === undefined || this === globalThis]; }, [1, 2], [], [1, 2, 3]);
after("defaults", (a, b = a + 1, ...rest) => [a, b, rest], [1], [1, 2, 3, 4], []);
after("switch", (x) => { switch (x) { case 1: return "one"; case "1": return "text"; case 2: case 3: return "few"; default: return "?"; } }, [1], ["1"], [2], [3], [4], [null], [1.5]);
after("try", (f) => { let r = 0; try { r = f(); } catch (e) { r = "caught " + e.message; } finally { r += "!"; } return r; }, [() => 1], [() => { throw new Error("x"); }], [5]);
after("texts", (a, b) => (a + b) + (a === b) + (a < b) + (a ? 1 : 2), ["a", "b"], ["a", "a"], ["", ""], ["ab", "a" + "b"], [10n, 5n], [Symbol.iterator, 1]);

// going deep, and out of deep
function down(n) { return n === 0 ? 0 : 1 + down(n - 1); } heat(down, 10);
function forever(n) { return forever(n + 1) + 1; }
console.log(down(5000)); for (let i = 0; i < 3; i++) try { forever(0); } catch (e) { console.log(e instanceof RangeError, e.message); }
const thrower = (n) => { if (n === 3) throw new Error("three"); return n; };
function between(n) {
  const x = thrower(n);
  return x + [n].map((k) => thrower(k + 1))[0];
}
heat(between, 5); for (const n of [2, 3]) try { between(n); } catch (e) { console.log(e.stack.split("\n").slice(0, 3).map((l) => l.replace(/^ *at (\w*).*:(\d+):\d+\)?$/, "$1 $2")).slice(0, 2).join(" | ")); }

// generators, async functions and collecting in between
function* gen(n) { let s = 0; for (let i = 0; i < n; i++) s += (yield i * s) ?? 1; return s; }
console.log([...gen(500)].slice(-1)[0], heat((n) => [...gen(n)].join(), 5));
let list = null, sum = 0; for (let i = 0; i < 300000; i++) { list = { i, next: i % 1000 ? list : null, d: i / 3 }; if (i % 1000 === 999) for (let p = list; p; p = p.next) sum += p.i + p.d; } console.log(sum);
const hold = { a: null }; for (let i = 0; i < 200000; i++) { hold.a = { v: [i], old: i & 1 ? hold.a?.v : 0 }; } console.log(show(hold));
(async () => { let t = 0; const one = async (x) => { await null; return x; }; for (let i = 0; i < 2000; i++) t += await one(i); console.log("async", t); })();

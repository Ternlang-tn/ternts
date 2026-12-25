"use strict";
function add(first, second = first) { var total = first + second; return { total, x: total, first } }
const o = { "a-b": 1, 'ok': 2, 10: 3, async *gen() { yield* [1, 2] }, get z() { return 0x10 } };
for (var i = ("a" in o) ? 1 : 0; i < 3; i++) if (i) { if (i > 1) o.k = i } else o.j = - -i;
label: for (const { a: b, ...rest } of [{ a: 1, c: 2 }]) { for (;;) { continue label } }
class A extends (0, Object) { static #p = 1; static q = A.#p; 'str' = 3; static { this.w = 1 } get [`x${1}`]() { return new (add().foo)() } }
console.log(add(1), o.ok, o["a-b"], (function () { return typeof this })(), (() => ({}))(), A.q, new A().str, (o?.k).toString(), 1..toString(), 1000000, 0.5, .0001, (a => b => a + b)(1)(2), 'it\'s', "say \"x\"");
(async () => { try { await null; throw 1 } catch ({ message = "m" }) { console.log(message, a ?? (1 || 2)) } finally { } var a })();
console.log((2) ** -1, (-2) ** 2, (1, 2), !(1 + 1), - (-1), +(+1), 1 - (2 - 3), (1 - 2) - 3, a => { }, /[/]\/x/g.test("//x"), `a${`b${1}`}c`);

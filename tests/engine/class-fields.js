// Fields of classes and constructors nobody wrote, called often enough to become machine code
class A { x = 1; y = this.x + 1; ['z' + 1] = [this.x]; #p = 5; p() { return this.#p; } f = () => this.y; }
class B extends A { w = super.p(); x = 10; }
class C { constructor(a) { this.a = a; } }
class D extends C {}
class E2 extends C { b = this.a * 2; constructor(...r) { super(r.length); this.c = this.b + 1; } }
class F { get g() { return 7; } v = this.g; n = new C(3); }
let s = 0;
for (let i = 0; i < 6000; i++) {
  const b = new B(1, 2, 3), e = new E2(i, i);
  s += b.x + b.y + b.z1[0] + b.w + b.f() + new D(i).a + e.c + new F().n.a + new F(1).v;
}
console.log(s, JSON.stringify(new B()), Object.keys(new F()).join(), new D().a, A.length, D.length);
// a field that throws: where it is caught, and the object isn't there
let hits = 0;
class T { a = 1; b = boom(this); c = 3; }
function boom(o) { if (hits++ % 3 === 0) throw new Error('no ' + o.a + o.c); return o.a; }
let bad = 0, good = 0;
for (let i = 0; i < 6000; i++) { try { good += new T().c; } catch (e) { bad += e.message === 'no 1undefined'; } finally { good++; } }
console.log(good, bad);
// fields that make a lot of garbage, and ones that go deep
class G { a = new Array(20).fill({ q: 1 }); b = 'x'.repeat(10) + this.a.length; c = { d: [1, 2, 3] }; }
let last, len = 0;
for (let i = 0; i < 40000; i++) { last = new G(); len += last.b.length + last.c.d[2]; }
console.log(len, last.a[19].q);
class R { static n = 0; r = R.n++ < 200 ? new R() : null; }
let depth = 0; for (let r = new R(); r; r = r.r) depth++;
class Inf { i = new Inf(); }
let range = 0; for (let i = 0; i < 3; i++) { R.n = 0; try { new Inf(); } catch (e) { range += e instanceof RangeError; } }
console.log(depth, range);
// what a field's value is called, new.target, and an object from the base class that isn't `this`
class N { fn = function () {}; ar = () => new.target; t = new.target; }
const n = new N(); console.log(n.fn.name, n.ar.name, n.ar(), n.t);
class Base { constructor(o) { return o; } }
class Stamp extends Base { #m = 1; static has(o) { return #m in o; } tag = 't'; }
const o = {}; let same = 0; for (let i = 0; i < 3000; i++) { const q = {}; same += new Stamp(q) === q && Stamp.has(q) && q.tag === 't'; } console.log(same, Stamp.has(o));
console.log(new (class { constructor() { this.k = arguments.length; } })(1, 2).k, new (class extends Array {})(3).length);
try { class Q { x = 1; } Q(); } catch (e) { console.log(e.message); }
const it = { *[Symbol.iterator]() { yield 1; } }; class Aw { v = [...it]; async m() { await 0; return new Aw().v[0]; } } new Aw().m().then(console.log);

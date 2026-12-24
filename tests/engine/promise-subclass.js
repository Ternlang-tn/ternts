class Q extends Promise { constructor(s, a) { let y, n; super((a, b) => { y = a; n = b; }); this.y = y; this.strings = s; }
  static get [Symbol.species]() { return Promise; }
  async handle() { if (!this.done && (this.done = true)) { console.log('handled'); setTimeout(() => this.y([{ a: 1 }]), 1); } }
  then() { this.handle(); return super.then.apply(this, arguments); } catch() { this.handle(); return super.catch.apply(this, arguments); } }
(async () => { console.log(1); const t = await new Q(['x']); console.log(2, t); t.forEach(({ a }) => console.log(a)); })();
let n = 0; class A extends Promise { then(...a) { if (++n > 5) { console.log('again and again'); process.exit(); } console.log('then', a.length); return super.then(...a); } }
(async () => { console.log('a', await new A((y) => y(5)), n); })();

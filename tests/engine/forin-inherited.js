// for…in: a key that something inherited has too comes once, and those after it still come.
const keys = (o) => { const r = []; for (const k in o) r.push(k); return r.join(); };
class A { constructor() { this.x = 1; } } A.prototype.x = 0; A.prototype.y = 2; A.prototype.z = 3;
const deep = Object.create(Object.create({ a: 1, b: 2, c: 3 }, { b: { value: 1, enumerable: true }, d: { value: 1, enumerable: true } }), { a: { value: 1, enumerable: true } });
Array.prototype.extra = 1;
for (let i = 0; i < 300; i++) { keys(new A()); keys(deep); }
console.log(keys(new A()), "|", keys(deep), "|", keys([5, 6]), "|", keys(Object("ab")), "|", keys(null), "|", keys(Object.assign(Object.create({ q: 1, r: 2 }), { r: 1, q: 2 })));

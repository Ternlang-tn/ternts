const fs = require('fs');
const M = new WebAssembly.Module(fs.readFileSync(__dirname + '/../../viteapp/cases/wasm/state.wasm'));
let said = 0;
const A = new WebAssembly.Instance(M, { h: { say: (x) => (said += x) } }).exports;
const B = new WebAssembly.Instance(M, { h: { say: (x) => x + A.one() } }).exports;
const G = new WebAssembly.Global({ value: 'f64', mutable: true }, 1.5), T = new WebAssembly.Table({ element: 'anyfunc', initial: 2 }), mem = new WebAssembly.Memory({ initial: 1, maximum: 4000 });
const TX = new WebAssembly.Table({ element: 'externref', initial: 1 }), keep = { a: 1 };
const view = new Uint8Array(A.mem.buffer), v2 = new DataView(mem.buffer, 8, 16), big = Buffer.from(A.mem.buffer, 90, 30);
T.set(1, A.two); view[5] = 55; A.gr.value = keep;
const t = (f) => { try { return f(); } catch (e) { return e.constructor.name + ': ' + e.message; } };
const state = () => JSON.stringify([said, String(A.vec()), String(B.vec()), A.mem.buffer.byteLength, view.length, view[0], view[1], view[5], big.toString('latin1'), big.length, t(() => v2.getInt32(0)), A.load(65536), A.load(131000), t(() => A.load(131072)), t(() => A.load(6400000)),
  A.g.value, String(A.own()), A.gr.value === keep, A.gr.value, A.gf.value === null, A.gf.value && A.gf.value(), A.getf() === null, A.getf() && A.getf()(), A.t.length, [0, 1, 2, 3].map((i) => A.t.get(i) && A.t.get(i)()), t(() => A.call(1)), t(() => A.call(9)), A.x.length, A.x.get(0) ?? null,
  G.value, T.length, T.get(0) === null, T.get(1) === A.two, t(() => T.get(1)()), TX.length, TX.get(0) ?? null, mem.buffer.byteLength, new Uint8Array(mem.buffer).findLastIndex((x) => x), A.say(1), B.say(1), A.one === A.t.get(0)]);
let n = 0;
exports.run = (code, file) => {
  const s = state(), k = file.length + code.length + (n++);
  t(() => A.init()); t(() => A.tinit());
  if (file.includes('early')) return s;
  A.setvec(BigInt(k)); B.setvec(3n); view[1] = k; view.fill(k, 200, 60000); v2.setInt32(0, k); big.write('XX' + k); A.store(65536, k); A.store(131000, k); A.g.value = k; A.gr.value = { k }; A.gf.value = A.one; A.setf(); A.drop();
  A.t.grow(5, A.two); A.t.set(0, A.two); A.t.set(3, B.one); A.x.grow(2, 'z'); A.x.set(0, { k }); G.value = k; T.grow(3); T.set(0, A.one); T.set(1, null); TX.set(0, [k]); TX.grow(1, k);
  A.grow(code.length % 7 ? 1 : 1500); A.store(131072, k); mem.grow(code.length % 5 ? 1 : 1200); new Uint8Array(mem.buffer).fill(k & 127 | 1, 70000, 80000);
  const C = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(__dirname + '/../../viteapp/cases/wasm/state.wasm')), { h: { say: () => { throw new Error('no'); } } }).exports;
  A.t.set(2, C.one); C.store(8, 9); t(() => C.say(1)); for (let i = 0; i < 3; i++) new WebAssembly.Memory({ initial: 1 + i * 700, maximum: 65536 });
  return s;
};

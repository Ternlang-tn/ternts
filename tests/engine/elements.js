// Typed arrays' searching, filling and copying, for every kind, against the plain way; and what inspect shows of large ones.
const util = require('util'), show = (x) => util.inspect(x, { depth: 4 }), t = (f) => { try { return show(f()); } catch (e) { return e.name + ': ' + e.message; } };
const kinds = [Uint8Array, Int8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array];
const odd = [0, -0, 1, -1, 1.5, 0.1, 127, 128, 200, 255, 256, 300, -128, 32768, 65535, 65536, 2147483648, 4294967295, 4294967296, 1e20, -1e20, NaN, Infinity, -Infinity, undefined, null, '1', true, 1n, -1n, 2n ** 63n, 2n ** 64n - 1n, 2n ** 64n, {}];
for (const K of kinds) {
  const big = K === BigInt64Array || K === BigUint64Array, make = () => { const a = new K(23); for (let i = 0; i < 23; i++) a[i] = big ? BigInt([0, 1, -1, 5, 7][i % 5]) : [0, 1, -1, 127, 200, 40000, 3e9, 0.1, NaN, -0][i % 10]; return a; };
  const a = make(), l = [...a]; let h = '';
  for (const v of odd) for (const from of [undefined, 0, 3, -4, 22, 23, 99, -99, NaN]) {
    const w = from === undefined ? [v] : [v, from], one = [a.indexOf(...w), a.includes(...w), a.lastIndexOf(...w)], two = [l.indexOf(...w), l.includes(...w), l.lastIndexOf(...w)];
    if (String(one) !== String(two)) console.log(K.name, v, from, one, two); h += one;
  }
  console.log(K.name, h.length);
  for (const v of odd) console.log(t(() => { const b = make(); b.fill(v, 2, -3); return [b[1], b[2], b[19], b[20]]; }));
  for (const w of [[0, 3], [3, 0], [1, 5, 9], [-4, -10, -2], [5, 5], [20, 1], [0, 99], [99, 0], [2, 9, 3], [NaN, '4', null], [undefined, 2, undefined]]) { const b = make(), m = [...b]; b.copyWithin(...w); m.copyWithin(...w); if (show([...b]) !== show(m)) console.log('copyWithin', K.name, w, b, m); }
}
console.log(t(() => Uint8Array.prototype.copyWithin.call({}, 0, 1)), Uint8Array.prototype.copyWithin.length, t(() => new Uint8Array(4).fill({ valueOf() { throw new Error('mine'); } })));
{ const b = new ArrayBuffer(64), u = new Uint8Array(b, 8, 16), all = new Uint8Array(b); u.fill(7); u.copyWithin(1, 0); new Uint16Array(b, 10, 2).fill(0x1234); console.log(all.join()); }
const S = Symbol('s'), H = Symbol('h');
for (const x of [new Uint8Array(3), [1, 2, , 4], 'abc', Object('abc'), Buffer.from('xyz'), new Float64Array(200).fill(1.5), new Array(200).fill('q')]) { if (typeof x === 'object') { x.more = 1; x[S] = 2; x['01'] = 3; Object.defineProperty(x, 'hid', { value: 5 }); Object.defineProperty(x, H, { value: 6 }); } console.log(util.inspect(x), util.inspect(x, { showHidden: true })); }
const huge = new Uint8Array(1 << 24); let t0 = performance.now(); const text = util.inspect(huge) + util.inspect(Buffer.from(huge.buffer)) + huge.indexOf(1) + huge.includes(0) + huge.copyWithin(5, 9, 12).length; console.log(text.length, performance.now() - t0 < 1000);

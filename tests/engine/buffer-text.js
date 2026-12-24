// Text out of and into a Buffer, by range: the plain calls go straight to a built-in, the others don't.
const log = (...a) => console.log(...a), t = (f) => { try { return f(); } catch (e) { return e.name + ' ' + e.code + ' ' + e.message; } };
const b = Buffer.from('héllo wörld € \u{1F600} end\xff', 'utf8'), odd = [undefined, null, 0, 1, 2, 5, 14, 15, 16, -3, 1e9, NaN, 1.7, '3', '', {}, 2 ** 40, -(2 ** 40)];
for (const e of [undefined, 'utf8', 'utf-8', 'UTF8', 'hex', 'latin1', 'base64', null, '', 'nope', 5]) log(String(e), t(() => b.toString(e)), '|', t(() => b.toString(e, 1, 9)));
for (const a of odd) for (const z of odd) log(String(a), String(z), JSON.stringify(t(() => b.toString('utf8', a, z))));
for (const s of ['', 'a', 'abc', 'é', '€uro', '\u{1F600}x', '\ud800', 'x\udc00y', 'a'.repeat(12)]) { log(JSON.stringify(s), Buffer.byteLength(s), Buffer.byteLength(s, 'utf8'), Buffer.byteLength(s, 'latin1'));
  for (const at of odd) { const c = Buffer.alloc(8, 46), d = Buffer.alloc(8, 46), f = Buffer.alloc(8, 46); log(' ', String(at), t(() => c.write(s, at)), c.toString('hex'), t(() => d.write(s, at, 3)), d.toString('hex'), t(() => f.write(s, at, 'utf8')), f.toString('hex')); } }
for (const x of [1, null, undefined, {}, Buffer.from('ab'), new ArrayBuffer(3), new String('é')]) log(t(() => Buffer.byteLength(x)), t(() => Buffer.alloc(4).write(x)));
log(Buffer.from([0xef, 0xbb, 0xbf, 65]).toString().length, Buffer.from([0xf0, 0x9f, 0x98]).toString('utf8', 0, 3).length);
for (const x of [2 ** 40, -(2 ** 40), -5000000000, 100000000000, -100000000000]) log(t(() => Buffer.alloc(8).readInt8(x)), t(() => Buffer.alloc(8).writeInt32LE(x)));
for (const x of [2n ** 64n, -(2n ** 63n) - 1n, -(10n ** 20n)]) log(t(() => Buffer.alloc(8).writeBigInt64LE(x)));
for (const a of [[1], [1, 0], [1, 0, 2, 'utf8'], [1, 'hex'], [1, 99], [1, 'nope'], [1, 'latin1']]) log(t(() => Buffer.alloc(8).write(...a)));

// Buffer's whole numbers and Math.min / max from code that has run often: every width, sign and order; in, at and past the ends.
const log = (...a) => console.log(...a); let h = 0; const mix = (x) => { const s = String(x); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; };
const names = ['UInt8', 'Int8', 'UInt16LE', 'UInt16BE', 'Int16LE', 'Int16BE', 'UInt32LE', 'UInt32BE', 'Int32LE', 'Int32BE'];
const vals = [0, 1, -1, 127, 128, 255, 256, -128, -129, 32767, 32768, 65535, 65536, -32768, -32769, 2147483647, 2147483648, 4294967295, 4294967296, -2147483648, -2147483649, 1.5, -0, NaN, '7'];
const at = [0, 1, 3, 4, 7, 8, 12, 15, 16, -1, 1.5, undefined, 2 ** 32, '2'];
const odd = [Buffer.alloc(16), Buffer.from(new ArrayBuffer(40), 9, 16), Buffer.allocUnsafeSlow(16), Buffer.alloc(32).subarray(5, 21)];
for (const n of names) { const read = Buffer.prototype['read' + n], write = Buffer.prototype['write' + n]; h = 0; let bad = 0;
  const one = (b, v, p) => { try { mix(write.call(b, v, p)); } catch (e) { bad++; mix(e.code + e.message); } try { mix(read.call(b, p)); } catch (e) { bad++; mix(e.code + e.message); } };
  for (let r = 0; r < 4; r++) for (const b of odd) for (const v of vals) for (const p of at) one(b, v, p);
  const b = odd[0]; let s = 0; for (let i = 0; i < 5000; i++) { b.fill(0); const v = n[0] === 'U' ? i % 250 : i % 250 - 125; const end = b['write' + n](v, i % 12); s += b['read' + n](i % 12) + end; if (i % 500 === 0) mix(b.toString('hex')); }
  log(n, h, bad, s); }
for (const x of [new Uint16Array(8), new Float64Array(2), new Uint8ClampedArray(16), null]) { const f = (k) => { let v; for (let i = 0; i < 400; i++) try { v = Buffer.prototype[k].call(x, 0); } catch (e) { v = e.name; } return v; }; log(f('readUInt8'), typeof f('readInt32LE')); }
{ const near = (a, b) => [Math.min(a, b), Math.max(a, b)]; let s = 0; for (let i = -3000; i < 3000; i++) { const [a, b] = near(i, 7 - i); s += a * 3 + b; } log(s); for (const [a, b] of [[0, -0], [-0, 0], [NaN, 1], [1, NaN], [1.5, 1], ['3', 2], [2147483647, -2147483648], [null, -1], [undefined, 1], [{ valueOf: () => 4 }, 3]]) log(near(a, b)); log(Math.max(), Math.min(5), Math.max(1, 2, 3)); }

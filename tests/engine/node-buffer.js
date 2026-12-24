const b = Buffer.alloc(16);
console.log(b.writeUInt32BE(0xdeadbeef, 0), b.writeInt16LE(-2, 4), b.writeDoubleBE(1.5, 8), b);
console.log(b.readUInt32BE(0), b.readUint32LE(0), b.readInt16LE(4), b.readDoubleBE(8), b.readIntBE(0, 3), b.readUIntLE(0, 6), b.readInt32BE());
console.log(b.writeBigInt64LE(-5n, 8), b.readBigInt64LE(8), b.readBigUInt64LE(8));
b.writeFloatLE(3.25, 0); console.log(b.readFloatLE(0), b.writeUIntBE(0x123456, 1, 3), b.toString('hex'));
for (const f of [() => b.readUInt32BE(14), () => b.writeUInt8(256, 0), () => b.readUInt8(1.5), () => Buffer.from(5), () => b.toString('nope')]) { try { f(); } catch (e) { console.log(e.name, e.code, e.message); } }
const s = 'héllo €😀';
for (const e of ['utf8', 'utf16le', 'latin1', 'ascii', 'hex', 'base64', 'base64url']) { const x = Buffer.from(e === 'hex' ? 'deadBEEF0g' : e.startsWith('base64') ? 'aGVsbG8' : s, e); console.log(e, x.length, x.toString('hex'), Buffer.byteLength(s, e), Buffer.from(s).toString(e)); }
console.log(Buffer.from('abcabc').indexOf('b'), Buffer.from('abcabc').lastIndexOf('b'), Buffer.from('abcabc').indexOf('c', -2), Buffer.from('abc').includes('bc'), Buffer.from('abc').indexOf(98));
console.log(Buffer.alloc(7, 'ab'), Buffer.alloc(4).fill(257), Buffer.alloc(6).fill('é'), Buffer.concat([Buffer.from('ab'), Buffer.from('cd')], 3));
console.log(Buffer.from('ab').compare(Buffer.from('ac')), Buffer.compare(Buffer.from('b'), Buffer.from('a')), Buffer.from('aa').equals(Buffer.from('aa')));
const c = Buffer.from('abcdef'); c.copy(c, 2, 0, 3); console.log(c.toString(), c.subarray(1, 3), c.slice(-2).toString(), c.toString('utf8', 1, 4), c.toJSON());
const d = Buffer.from('12345678'); console.log(d.swap16().toString(), d.swap32().toString());
const ab = new ArrayBuffer(8); const v = Buffer.from(ab, 2, 3); v[0] = 7; console.log(new Uint8Array(ab).join(), v.byteOffset, v.length);
const w = Buffer.alloc(5); console.log(w.write('ab€'), w.write('€€'), w, w.write('6162', 1, 'hex'), w);
const td = new TextDecoder(); const u = new TextEncoder().encode('a€b'); console.log(td.decode(u.subarray(0, 2), { stream: true }) + '|' + td.decode(u.subarray(2), { stream: true }) + '|' + td.decode());
console.log(new TextDecoder().decode(new Uint8Array([0xef, 0xbb, 0xbf, 0xff, 0x41, 0xc3, 0x28, 0xe2, 0x82, 0xed, 0xa0, 0x80])));
try { new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([0xff])); } catch (e) { console.log(e.name, e.code, e.message); }
console.log(new TextDecoder('utf-16le').decode(new Uint8Array([97, 0, 98, 0])), new TextDecoder('latin1').decode(new Uint8Array([0x80, 0xe9])));
const { StringDecoder } = require('string_decoder'); const sd = new StringDecoder('utf8'); const e = Buffer.from('€'); console.log([sd.write(e.subarray(0, 1)), sd.write(e.subarray(1)), sd.end()]);
console.log(Buffer.from({ type: 'Buffer', data: [1, 2] }), Buffer.from(new Uint16Array([1, 300])), Buffer.isBuffer(c), Buffer.isEncoding('UTF8'), new Uint8Array([1]));

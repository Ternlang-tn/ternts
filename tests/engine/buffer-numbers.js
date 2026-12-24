// Numbers in a Buffer, and bytes from base64 and hex: plain cases go another way than odd ones, so both are here.
const log = (...a) => console.log(...a), t = (f) => { try { return f(); } catch (e) { return e.code + ' ' + e.message; } };
const b = Buffer.from([0, 1, 127, 128, 255, 254, 3, 200, 9]), big = [0, 1, 5, 7, 8, 9, -1, 1.5, NaN, Infinity, '1', undefined, null, 2 ** 40];
for (const k of ['UInt8', 'Int8', 'UInt16LE', 'UInt16BE', 'Int16LE', 'Int16BE', 'UInt32LE', 'UInt32BE', 'Int32LE', 'Int32BE']) {
  log(k, big.map((at) => t(() => b['read' + k](at))).join(' | '));
  for (const v of [0, 1, -1, 127, 128, 255, 256, -128, -129, 32767, 32768, 65535, 65536, -32768, -32769, 2147483647, 2147483648, 4294967295, 4294967296, -2147483648, -2147483649, 1.7, -0.5, NaN, '12', null, undefined]) { const c = Buffer.alloc(6, 7); log(k, v, t(() => c['write' + k](v, 1)), c.toString('hex')); }
  log(big.map((at) => t(() => Buffer.alloc(8)['write' + k](3, at))).join(' | '));
}
for (let n = 1; n <= 6; n++) for (const e of ['LE', 'BE']) for (const u of ['UInt', 'Int']) { const c = Buffer.alloc(8); log(n, e, u, t(() => c['write' + u + e](u === 'Int' ? -5 : 5, 1, n)), c.toString('hex'), t(() => b['read' + u + e](1, n)), t(() => b['read' + u + e](4, n))); }
log(t(() => Buffer.prototype.readUInt32BE.call(new Uint8Array([1, 2, 3, 4]), 0)), t(() => Buffer.prototype.readInt16LE.call(new Uint8Array([255, 255]), 0)), t(() => Buffer.prototype.readUInt8.call([7], 0)));
for (const s of ['', 'a', 'aGk', 'aGk=', 'aGk==', 'aG k\n=', 'a-_/+b', 'éaGké', '====', 'aGkh€aGkh', '\u0000aGk', 'QUJD\u{1F600}QUJD', 'aGVsbG8gd29ybGQ']) log(JSON.stringify(s), Buffer.from(s, 'base64').toString('hex'), Buffer.from(s, 'base64url').length);
for (const s of ['aGk=aGk', 'aGkh=aGkh', 'aGkh==aGkh', '=aGkh', 'QUJD\u{1F600}QUJD', 'QUJD\u013dQUJD', 'QUJD\u0141QUJD', 'QUJD\u20acQUJD', 'QU\u013dJD', 'QUJD=\nQUJD', 'QUJDRA==QUJD', 'QUJDRA=QUJD', '\xe9=QUJD', 'QUJD-=_QUJD', 'QUJDR===RQUJD']) console.log(JSON.stringify(s), Buffer.from(s, 'base64').toString('hex'), Buffer.from(s, 'base64url').toString('hex'), Buffer.alloc(12).write(s, 'base64'));
for (const s of ['', 'a', 'ab', 'abc', 'ABcd', 'abxx12', '0g', 'é1', '1é', '12 34', 'ff00FF']) log(JSON.stringify(s), Buffer.from(s, 'hex').join());
{ let h = 0, x = 9; const r = (n) => (x = (x * 1103515245 + 12345) % 2147483648) % n; for (let i = 0; i < 3000; i++) { const c = Buffer.alloc(r(40)); for (let k = 0; k < c.length; k++) c[k] = r(256); if (!Buffer.from(c.toString('base64'), 'base64').equals(c) || !Buffer.from(c.toString('base64url'), 'base64').equals(c) || !Buffer.from(c.toString('hex'), 'hex').equals(c)) log('differs', i); h = (h * 31 + c.length) >>> 0; } log(h); }

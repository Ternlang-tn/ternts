// node:v8's serialize and deserialize: the same bytes as Node, and the values back.
const v8 = require('v8'), util = require('util'), { MessageChannel } = require('worker_threads');
const shown = (b) => b.toString('latin1').replace(/[^ -~]/g, (c) => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'));
const show = (name, f) => { try { console.log(name, f()); } catch (e) { console.log(name, e.name, e.code, e.message.split('\n')[0]); } };
const failed = (E, message, options) => { const e = new E(message, options); e.stack = 'its stack'; return e; };
const ring = { name: 'ring' }; ring.me = ring; ring.list = [ring, ring]; const shared = { a: 1 };
class Point { constructor() { this.x = 1; this.y = 2; } get sum() { return 3; } }
const values = {
  small: 1, minus: -1, big: 2 ** 31, least: -(2 ** 31), zero: -0, half: 1.5, nan: NaN, infinite: -Infinity, yes: true, no: false, none: null, undef: undefined,
  one: 'a', latin: 'é', wide: 'ж', wides: 'жж', long: 'x'.repeat(200), longWide: 'ж'.repeat(100), empty: '',
  ints: [1, 2], doubles: [1, 1.5], mixed: [1, 'a', 1.5], holes: [1, , 2], sparse: new Array(3), noItems: [], named: Object.assign([1, 2], { x: 1 }),
  keys: { b: 1, a: 2, 5: 3, 1: 4, 4294967295: 6 }, getter: { get a() { return 7; } }, bare: Object.assign(Object.create(null), { q: 1 }), point: new Point(), hidden: Object.defineProperty({ [Symbol('s')]: 1 }, 'h', { value: 1 }),
  ring, twice: [shared, shared], error: failed(TypeError, 'wrong', { cause: { a: 1 } }), plainError: failed(Error), ownError: failed(class Mine extends Error {}, 'mine'),
  regexp: /a\/b/dgimsuy, sets: /a/v, date: new Date(5), map: new Map([[1, { a: 1 }], ['k', [2]]]), set: new Set([1, 'b', shared]),
  bigint: 10n, minusBig: -(2n ** 70n), noBig: 0n, word: 2n ** 64n - 1n, boxes: [Object(1), Object('s'), Object(true), Object(false), Object(5n)],
  buffer: new Uint8Array([1, 2, 3]).buffer, node: Buffer.from('ab'), bytes: new Uint8Array(2), signed: new Int8Array([-1]), clamped: new Uint8ClampedArray([300]), i16: new Int16Array([-2]), u16: new Uint16Array([1, 2]), i32: new Int32Array([-3]), u32: new Uint32Array([4]), f32: new Float32Array([1.5]), f64: new Float64Array([2.5]), i64: new BigInt64Array([-5n]), u64: new BigUint64Array([6n]), view: new DataView(new ArrayBuffer(4), 1, 2), part: new Uint8Array([1, 2, 3, 4]).subarray(1, 3),
  nested: { a: [{ b: new Map([[new Set([1]), new Date(1)]]) }], c: Buffer.from('жук') }, url: new URL('http://a/b'), event: new Event('x'),
  mixedWidths: ['a', 'ж', 'bc', 'жук', { ж: 'a' }],
};
for (const [name, x] of Object.entries(values)) show(name, () => { const b = v8.serialize(x), y = v8.deserialize(b); return `${shown(b)} ${util.inspect(y, { depth: 6 })} ${util.isDeepStrictEqual(x, y)}`; });
for (const [name, x] of Object.entries({ arrow: () => 1, symbol: Symbol('x'), weak: new WeakMap(), promise: Promise.resolve(), proxy: new Proxy({}, {}), boxed: Object(Symbol('e')), shared: new SharedArrayBuffer(2), generator: (function* () {})(), iterator: new Map().entries(), ref: new WeakRef({}), within: { a: [() => 2] }, throws: { get a() { throw new RangeError('no'); } } })) show(name, () => shown(v8.serialize(x)));

// The pieces.
show('new', () => { try { v8.Serializer(); } catch (e) { return e.message; } }); show('source', () => new v8.Deserializer(3)); show('raw', () => new v8.Serializer().writeRawBytes(3)); show('port', () => new v8.Serializer().writeValue(new MessageChannel().port1));
show('moved', () => new v8.Serializer().transferArrayBuffer(1, 3));
for (const bytes of [[], [1], [255], [255, 16, 0x49, 2], [255, 15, 1, 2], [255, 15], [255, 15, 0x5e, 4], [255, 15, 0x6f, 0x49], [255, 15, 0x6f, 0x7b, 3], [255, 15, 0x22, 9, 65], [255, 15, 0x41, 200, 1], [255, 15, 0x3b, 0x49, 2, 0x3a, 2]]) show(bytes.join(), () => util.inspect(v8.deserialize(Buffer.from(bytes))));
for (const k of ['readUint32', 'readUint64', 'readDouble', 'readRawBytes', 'readValue', 'readHeader']) show(k, () => new v8.Deserializer(Buffer.from([255]).subarray(1))[k](4));
show('writes', () => { const s = new v8.Serializer(); s.writeUint32(300); s.writeUint32(-1); s.writeUint64(1, 2); s.writeUint64(4294967295, 4294967295); s.writeDouble(1.5); s.writeRawBytes(Buffer.from('raw')); return s.releaseBuffer().toString('hex'); });
show('reads', () => { const s = new v8.Serializer(); s.writeUint32(300); s.writeUint32(-1); s.writeUint64(1, 2); s.writeUint64(4294967295, 4294967294); s.writeDouble(1.5); s.writeRawBytes(Buffer.from('raw')); const d = new v8.Deserializer(s.releaseBuffer()); return util.inspect([d.readUint32(), d.readUint32(), d.readUint64(), d.readUint64(), d.readDouble(), d.readRawBytes(3), d.getWireFormatVersion()]); });
show('views', () => { const s = new v8.Serializer(), b = new ArrayBuffer(8); s.writeHeader(); s.writeValue([new Uint8Array([1, 2]), new DataView(b, 1, 2), new Uint16Array(b, 2, 1), b]); s.writeValue(b); const out = s.releaseBuffer(), d = new v8.Deserializer(out); d.readHeader(); const x = d.readValue(); return shown(out) + util.inspect([x, d.readValue() === x[3], x[1].buffer === x[3]]); });
show('buffers', () => { const s = new v8.Serializer(), b = new ArrayBuffer(8); s.transferArrayBuffer(7, b); s.writeHeader(); s.writeValue({ b, c: new Uint8Array(b) }); const out = s.releaseBuffer(), d = new v8.Deserializer(out), c = new ArrayBuffer(3); d.transferArrayBuffer(7, c); d.readHeader(); return shown(out) + (d.readValue().b === c); });
class Host extends v8.DefaultSerializer { _writeHostObject(x) { if (ArrayBuffer.isView(x)) { this.writeUint32(0); return super._writeHostObject(x); } this.writeUint32(1); this.writeValue({ ...x, was: 'a port' }); } }
class Guest extends v8.DefaultDeserializer { _readHostObject() { return this.readUint32() ? this.readValue() : super._readHostObject(); } }
show('hosts', () => { const s = new Host(); s.writeHeader(); const same = { q: 1 }; s.writeValue(['ж', same, Buffer.from('b'), 'жж', same, new Float64Array([1]), 'жжж']); const out = s.releaseBuffer(), d = new Guest(out); d.readHeader(); const x = d.readValue(); return shown(out) + util.inspect(x) + (x[1] === x[4]); });
show('own error', () => { const s = new v8.Serializer(); s._getDataCloneError = (m) => new RangeError('my ' + m); s.writeValue(() => 1); });
const deep = () => { let x = {}; for (let i = 0; i < 1000; i++) x = [x]; return x; }; show('deep', () => { let x = v8.deserialize(v8.serialize(deep())), n = 0; while (Array.isArray(x)) { x = x[0]; n++; } return n; });
const many = Array.from({ length: 20000 }, (_, i) => ({ id: i, name: 'n' + i, at: i / 7 + 0.01, tags: ['a', 'ж' + i], more: { x: null } })); show('many', () => { const b = v8.serialize(many); return b.length + ' ' + util.isDeepStrictEqual(v8.deserialize(b), many) + ' ' + require('crypto').createHash('md5').update(b).digest('hex'); });

console.log(Object.keys(v8.getHeapStatistics()).join(), Object.values(v8.getHeapStatistics()).every(Number.isFinite), Object.keys(v8.getHeapSpaceStatistics()[0]).join(), Object.keys(v8.getHeapCodeStatistics()).join());
console.log(v8.isStringOneByteRepresentation('é'), v8.isStringOneByteRepresentation('ж'), typeof v8.cachedDataVersionTag()); show('snapshot', () => v8.startupSnapshot.addSerializeCallback(() => {})); show('flags', () => v8.setFlagsFromString(3)); show('one byte', () => v8.isStringOneByteRepresentation(3));
const m = process.memoryUsage(); console.log(Object.keys(m).join(), m.rss > 1e6 && m.rss < 1e9, m.heapUsed <= m.heapTotal);

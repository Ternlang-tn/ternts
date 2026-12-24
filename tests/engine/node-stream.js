const { Readable, Writable, Transform, PassThrough, Duplex, pipeline, finished } = require('stream');
const Stream = require('stream'), util = require('util'), { EventEmitter } = require('events');
const log = [];
function Old() { if (!(this instanceof Old)) return new Old(); Stream.call(this); }
util.inherits(Old, Stream);
console.log(Old() instanceof Stream, Old() instanceof EventEmitter, typeof Old().pipe);
function Up(o) { Transform.call(this, o); }
util.inherits(Up, Transform);
Up.prototype._transform = function (c, e, cb) { cb(null, c.toString().toUpperCase()); };
Up.prototype._flush = function (cb) { this.push('!'); cb(); };
const out = [];
pipeline(Readable.from(['a', 'b', 'c']), new Up(), new Writable({ write(c, e, cb) { out.push(c.toString()); cb(); } }), (e) => console.log('pipeline', e, out.join('')));
const r = new Readable({ read() {} });
r.on('data', (d) => log.push('data ' + d)); r.on('end', () => log.push('end')); r.on('close', () => { log.push('close'); console.log('flowing', log.join()); });
r.push('x'); r.push('y'); r.push(null); log.push('after push');
const slow = new Writable({ highWaterMark: 4, write(c, e, cb) { setTimeout(cb, 1); } });
console.log(slow.write('ab'), slow.write('cdef'), slow.writableLength, slow.writableNeedDrain);
slow.on('drain', () => { console.log('drain', slow.writableLength); slow.end('z', () => console.log('ended', slow.writableFinished)); });
slow.on('finish', () => console.log('finish')).on('close', () => console.log('slow close', slow.destroyed));
const bad = new Writable({ write(c, e, cb) { cb(new Error('boom')); } });
bad.on('error', (e) => console.log('error', e.message)).on('close', () => console.log('bad close', bad.errored.message));
bad.write('q', (e) => console.log('write cb', e.message));
const w = new PassThrough(); w.end(); try { w.write('more', (e) => console.log('after end', e.code)); w.on('error', (e) => console.log('on error', e.code)); } catch (e) { console.log(e.code); }
(async () => {
  const got = []; for await (const x of Readable.from([1, 2, 3])) got.push(x); console.log('iterate', got);
  const chunks = []; const p = new PassThrough(); setTimeout(() => { p.write('he'); p.end('llo'); }, 1); for await (const c of p) chunks.push(c); console.log(Buffer.concat(chunks).toString());
  const { pipeline: pl, finished: fin } = require('stream/promises');
  await pl(Readable.from(['1', '2']), new Transform({ transform(c, e, cb) { cb(null, c + ';'); } }), async function* (src) { for await (const x of src) { console.log('gen', String(x)); yield x; } }, new Writable({ write(c, e, cb) { cb(); } }));
  console.log('piped');
  try { await pl(new Readable({ read() { this.destroy(new Error('read failed')); } }), new PassThrough()); } catch (e) { console.log('caught', e.message); }
  const q = new PassThrough(); q.destroy(); try { await fin(q); } catch (e) { console.log(e.code, e.message); }
  console.log(await Readable.from([1, 2, 3, 4]).filter((x) => x % 2).map((x) => x * 10).toArray());
  const om = new Readable({ objectMode: true, read() {} }); om.push({ a: 1 }); om.push(null); om.on('readable', () => { let v; while ((v = om.read()) !== null) console.log('read', v); }); await fin(om);
  const d = new Duplex({ read() {}, write(c, e, cb) { this.push('<' + c + '>'); cb(); }, final(cb) { this.push(null); cb(); } }); console.log(d instanceof Writable, d instanceof Readable); d.setEncoding('utf8'); d.end('k'); let s = ''; for await (const c of d) s += c; console.log(s);
  const enc = new PassThrough({ encoding: 'hex' }); enc.end('AB'); enc.on('data', (x) => console.log(x));
  process.stdout.write('out'); process.stdout.write('put\n');
})();

const { ReadableStream: RS } = require('stream/web'); const { Readable, Writable } = require('stream');
(async () => {
  console.log(RS === ReadableStream);
  let n = 0; const r = new ReadableStream({ pull(c) { c.enqueue(++n); if (n === 4) c.close(); } });
  for await (const x of r) console.log('got', x);
  const src = new ReadableStream({ start(c) { c.enqueue('a'); c.enqueue('b'); c.close(); } });
  const up = new TransformStream({ transform(x, c) { c.enqueue(x.toUpperCase()); }, flush(c) { c.enqueue('!'); } });
  const got = []; await src.pipeThrough(up).pipeTo(new WritableStream({ write(x) { got.push(x); }, close() { got.push('closed'); } })); console.log(got);
  const [a, b] = ReadableStream.from([1, 2, 3]).tee(); const read = async (s) => { const o = []; for await (const x of s) o.push(x); return o; }; console.log(await Promise.all([read(a), read(b)]));
  const reader = new ReadableStream({ start(c) { c.enqueue(1); c.enqueue(2); }, cancel(why) { console.log('cancel', why); } }).getReader(); console.log(await reader.read()); await reader.cancel('enough'); console.log(await reader.read(), await reader.closed);
  const bad = new ReadableStream({ pull() { throw new Error('pull failed'); } }); try { await bad.getReader().read(); } catch (e) { console.log(e.message); }
  const w = new WritableStream({ write(x) { return new Promise((y) => setTimeout(y, 1)); } }, new CountQueuingStrategy({ highWaterMark: 2 })).getWriter(); console.log(w.desiredSize); const p = w.write(1); w.write(2); console.log(w.desiredSize); await w.ready; console.log('ready', w.desiredSize); await w.close(); console.log('closed');
  const enc = new TextDecoderStream(); const wr = enc.writable.getWriter(); wr.write(new Uint8Array([0xe2, 0x82])); wr.write(new Uint8Array([0xac])); wr.close(); console.log(await read(enc.readable));
  console.log(await read(Readable.toWeb(Readable.from(['x', 'y']))));
  const o = []; for await (const x of Readable.fromWeb(ReadableStream.from(['p', 'q']), { objectMode: true })) o.push(x); console.log(o);
  class Mine extends ReadableStream { extra() { return 'extra'; } } const m = new Mine({ start(c) { c.enqueue(1); c.close(); } }); console.log(m.extra(), m instanceof ReadableStream, await read(m), Object.prototype.toString.call(m));
  const gz = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('zip me')); c.close(); } }).pipeThrough(new CompressionStream('gzip')).pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()); console.log(await read(gz));
})();

// The web's streams against Node's: random programs, every promise noted in the order it settles, then what random ones miss.
let seed = +(process.argv[2] || 1), out = [];
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
const say = (...a) => out.push(a.join(' '));
const text = (x) => x === undefined || x === null || typeof x !== 'object' ? String(x) : x instanceof Error || x instanceof DOMException ? `${x.name}/${x.code}/${x.message}` : ArrayBuffer.isView(x) ? `${x.constructor.name}[${x instanceof DataView ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength) : x}]@${x.byteOffset}/${x.buffer.byteLength}` : 'value' in x ? `{${text(x.value)} ${x.done}}` : 'thing';
const watch = (n, f) => { let p; try { p = f(); } catch (e) { say(n, 'threw', text(e)); return; } if (p && typeof p.then === 'function') p.then((v) => say(n, 'ok', text(v)), (e) => say(n, 'no', text(e))); else say(n, 'gave', text(p)); };
const pause = (n) => new Promise((y) => { let k = n; const f = () => k-- ? queueMicrotask(f) : y(); f(); }), idle = () => new Promise((y) => setTimeout(y, 2));
const later = (n, v, bad) => { const k = rnd(4); if (k === 0) { if (bad) throw new Error('at once ' + n); return v; } return pause(k).then(() => { if (bad) throw new Error('later ' + n); return v; }); };
const bytes = (n, from) => Uint8Array.from({ length: n }, (_, i) => from + i & 255);

const reading = async (id) => {
  const kind = rnd(3), byte = kind === 2; let c, made = 0, limit = 2 + rnd(6), odd = rnd(5);
  const src = { start(x) { c = x; say('start', x.desiredSize); return later('start', undefined, odd === 4 && rnd(2)); }, cancel(r) { say('cancel', r); return later('cancel', 7, rnd(4) === 0); } };
  if (byte) { src.type = 'bytes'; if (rnd(2)) src.autoAllocateChunkSize = 4; }
  if (rnd(4)) src.pull = (x) => { say('pull', x.desiredSize, byte ? x.byobRequest && x.byobRequest.view.byteLength : ''); if (made++ < limit) put(x); else if (odd === 1) { x.error(new Error('source')); } else { try { x.close(); if (byte && x.byobRequest) x.byobRequest.respond(0); } catch (e) { say('close', text(e)); } } return later('pull', undefined, odd === 0 && rnd(3) === 0); };
  const put = (x) => { try { const r = byte && rnd(2) ? x.byobRequest : null; if (r) { const v = r.view, n = 1 + rnd(v.byteLength); for (let i = 0; i < n; i++) v[i] = made + i; if (rnd(3)) r.respond(n); else r.respondWithNewView(new Uint8Array(v.buffer, v.byteOffset, n)); } else x.enqueue(byte ? bytes(1 + rnd(9), made * 10) : 'c' + made); } catch (e) { say('put', text(e)); } };
  const strategy = kind === 1 ? { highWaterMark: rnd(8), size: (x) => x.length } : rnd(2) ? { highWaterMark: rnd(4) } : {};
  let s = new ReadableStream(src, strategy), list = [s], readers = [];
  for (let i = 0; i < 12; i++) {
    const one = list[rnd(list.length)], r = readers[rnd(readers.length || 1)], n = id + '.' + i;
    switch (rnd(11)) {
      case 0: watch(n + ' reader', () => { const r = one.getReader(byte && rnd(2) ? { mode: 'byob' } : undefined); readers.push(r); watch(n + ' closed', () => r.closed); return 1; }); break;
      case 1: case 2: case 3: if (r) watch(n + ' read', () => r instanceof ReadableStreamBYOBReader ? r.read([new Uint8Array(1 + rnd(6)), new Uint16Array(1 + rnd(3)), new DataView(new ArrayBuffer(5), 1, 3)][rnd(3)], rnd(3) ? undefined : { min: 1 + rnd(2) }) : r.read()); break;
      case 4: if (r) watch(n + ' release', () => r.releaseLock()); break;
      case 5: if (rnd(3) === 0) watch(n + ' cancel', () => (r && rnd(2) ? r : one).cancel('why' + i)); break;
      case 6: if (rnd(2)) watch(n + ' tee', () => { list = one.tee(); return 2; }); break;
      case 7: put(c); break;
      case 8: if (rnd(4) === 0) watch(n + ' close', () => c.close()); else if (rnd(4) === 0) watch(n + ' error', () => c.error(new Error('told'))); break;
      case 9: say(n, one.locked, c.desiredSize); break;
      default: await (rnd(3) ? pause(rnd(6)) : idle());
    }
  }
  await idle();
};
const writing = async (id) => {
  let c; const odd = rnd(6), sink = { start(x) { c = x; x.signal.addEventListener('abort', () => say('signal', text(x.signal.reason))); return later('start', undefined, odd === 5 && rnd(2)); }, write(x) { say('write', x); return later('write', undefined, odd === 0 && rnd(4) === 0); }, close() { say('close'); return later('close', undefined, odd === 1); }, abort(r) { say('abort', text(r)); return later('abort', undefined, odd === 2); } };
  const s = new WritableStream(sink, rnd(3) ? { highWaterMark: rnd(4) } : { highWaterMark: 5, size: (x) => { if (x === 'w9') throw new Error('size'); return x.length; } }); let w = s.getWriter(), shut = false; watch(id + ' closed', () => w.closed);
  for (let i = 0; i < 12; i++) {
    const n = id + '.' + i;
    switch (rnd(9)) {
      case 0: case 1: case 2: if (!shut) watch(n + ' write', () => w.write('w' + i)); break;
      case 3: watch(n + ' ready', () => w.ready); break;
      case 4: if (rnd(3) === 0) shut = true, watch(n + ' close', () => (rnd(2) ? w : s).close()); break;
      case 5: if (rnd(3) === 0) watch(n + ' abort', () => (rnd(4) ? w : s).abort('stop' + i)); break;
      case 6: if (rnd(3) === 0) { watch(n + ' release', () => w.releaseLock()); watch(n + ' writer', () => { w = s.getWriter(); watch(n + ' closed', () => w.closed); return 1; }); } else if (rnd(5) === 0) c.error(new Error('told')); break;
      case 7: watch(n + ' size', () => w.desiredSize); break;
      default: await (rnd(3) ? pause(rnd(6)) : idle());
    }
  }
  await idle();
};
const piping = async (id) => {
  let made = 0; const odd = rnd(8), ac = new AbortController(), max = rnd(6);
  const from = new ReadableStream({ async pull(c) { if (made++ < max) c.enqueue('p' + made); else if (odd === 0) c.error(new Error('source')); else c.close(); await later('pull'); }, cancel(r) { say('cancelled', text(r)); } }, { highWaterMark: rnd(3) });
  const through = rnd(2) ? new TransformStream({ start(c) { if (rnd(2)) c.enqueue('first'); }, async transform(x, c) { await later('t'); if (odd === 1 && made > 2) throw new Error('transform'); if (odd === 2 && made > 3) { c.terminate(); return; } c.enqueue(x + '+'); if (rnd(3) === 0) c.enqueue(x + '*'); }, flush(c) { say('flush'); c.enqueue('last'); return later('flush', undefined, odd === 3); }, cancel(r) { say('t cancel', text(r)); } }, { highWaterMark: 1 + rnd(2) }, { highWaterMark: rnd(3) }) : null;
  let k = 0; const to = new WritableStream({ write(x) { say('got', x); if (odd === 4 && ++k > 2) throw new Error('sink'); return later('w'); }, close() { say('sink closed'); return later('c', undefined, odd === 5); }, abort(r) { say('sink aborted', text(r)); } }, { highWaterMark: rnd(3) });
  const o = { preventClose: !rnd(5), preventAbort: !rnd(5), preventCancel: !rnd(5), signal: ac.signal };
  watch(id + ' pipe', () => (through ? from.pipeThrough(through, rnd(3) ? {} : o) : from).pipeTo(to, o));
  if (odd === 6) { await pause(rnd(30)); ac.abort(rnd(2) ? 'enough' : undefined); }
  await idle(); await idle(); say(id, from.locked, to.locked);
};
const iterating = async (id) => {
  const max = rnd(5); let n = 0; const s = rnd(2) ? ReadableStream.from([[1, Promise.resolve(2), 3], (async function* () { try { yield 'a'; yield 'b'; throw new Error('gen'); } finally { say('finally'); } })(), 'xyz', new Set([4])][rnd(4)]) : new ReadableStream({ pull(c) { if (n < max) c.enqueue(n++); else c.close(); }, cancel(r) { say('c', r); } });
  const it = s.values({ preventCancel: !!rnd(2) }), l = 1 + rnd(5), all = []; let stuck = 0;
  for (let i = 0; i < l; i++) {
    if (!rnd(6)) { await Promise.race([Promise.allSettled(all), idle()]); if (stuck) break; watch(`${id}.${i}`, () => it.return('r' + i)); await idle(); watch(`${id}.${i}`, () => it.next()); break; }
    if (stuck) await idle(); if (stuck) break;                             // (Node fails when several wait at the end)
    watch(`${id}.${i}`, () => { const p = it.next(); all.push(p); stuck++; const f = () => { stuck--; }; p.then(f, f); return p; }); if (rnd(2)) await pause(rnd(5));
  }
  await idle(); say(id, s.locked);
};
process.on('unhandledRejection', (e) => say('unhandled', text(e)));
process.on('exit', () => { if (out.length) console.log(out.join('\n')); });
(async () => {
  const rounds = +(process.argv[3] || 60);
  for (let i = 0; i < rounds; i++) for (const [n, f] of [['r', reading], ['w', writing], ['p', piping], ['i', iterating]]) { say(`-- ${n}${i}`); try { await f(n + i); } catch (e) { say('made', text(e)); } }
  console.log(out.join('\n')); out = [];
  if (process.argv[2]) return;
  const wrong = (f) => { try { say('fine', text(f())); } catch (e) { say(text(e)); } }, rs = () => new ReadableStream(), ws = () => new WritableStream(), ts = () => new TransformStream();
  for (const f of [() => new ReadableStream(null), () => new ReadableStream(5), () => new ReadableStream({}, 5), () => new ReadableStream({}, null), () => new ReadableStream({ type: 'x' }), () => new ReadableStream({ type: 'bytes' }, { size() {} }), () => new ReadableStream({ type: 'bytes', autoAllocateChunkSize: 0 }), () => new ReadableStream({}, { highWaterMark: -1 }), () => new ReadableStream({}, { highWaterMark: 'x' }), () => new ReadableStream({}, { size: 5 }), () => new ReadableStream({ pull: 5 }), () => new ReadableStream({ cancel: 'x' }), () => new ReadableStream({ start() { throw new Error('start'); } }), () => rs().getReader({ mode: 'x' }), () => rs().getReader({ mode: 'byob' }), () => rs().getReader(5), () => rs().pipeThrough({}), () => rs().pipeThrough({ readable: rs() }), () => rs().pipeThrough(ts(), { signal: 5 }), () => { const s = rs(); s.getReader(); s.getReader(); }, () => { const s = rs(); s.getReader(); s.tee(); }, () => ReadableStream.from(5), () => ReadableStream.from({ [Symbol.iterator]() { return 5; } }), () => new ReadableStreamDefaultReader({}), () => new ReadableStreamBYOBReader(5), () => new ReadableStreamDefaultController(), () => new ReadableByteStreamController(), () => new ReadableStreamBYOBRequest(), () => new WritableStreamDefaultController(), () => new TransformStreamDefaultController(),
    () => new WritableStream({ type: 'x' }), () => new WritableStream({ write: 5 }), () => new WritableStream(null), () => new WritableStreamDefaultWriter({}), () => { const s = ws(); s.getWriter(); s.getWriter(); }, () => { const w = ws().getWriter(); w.releaseLock(); return w.desiredSize; }, () => new TransformStream({ readableType: 'x' }), () => new TransformStream({ writableType: 1 }), () => new TransformStream({ transform: 5 }), () => new TransformStream({}, 5), () => new CountQueuingStrategy(), () => new CountQueuingStrategy({}), () => new ByteLengthQueuingStrategy({ highWaterMark: '7' }).highWaterMark, () => new ByteLengthQueuingStrategy({ highWaterMark: 1 }).size({ byteLength: 9 }), () => ReadableStream.prototype.locked, () => WritableStream.prototype.locked, () => TransformStream.prototype.readable, () => ReadableStream.prototype.getReader.call({}), () => ReadableStream.prototype.tee.call(5), () => new CompressionStream('x')]) wrong(f);
  for (const [n, f] of Object.entries({ a: () => ReadableStream.prototype.cancel.call(5), b: () => rs().pipeTo(5), c: () => { const s = rs(); s.getReader(); return s.pipeTo(ws()); }, d: () => WritableStream.prototype.abort.call({}), e: () => ReadableStreamDefaultReader.prototype.read.call({}), f: () => new ReadableStream({ type: 'bytes' }).getReader({ mode: 'byob' }).read(5), g: () => new ReadableStream({ type: 'bytes' }).getReader({ mode: 'byob' }).read(new Uint8Array(0)), h: () => new ReadableStream({ type: 'bytes' }).getReader({ mode: 'byob' }).read(new Uint8Array(2), { min: 3 }), i: () => new ReadableStream({ type: 'bytes' }).getReader({ mode: 'byob' }).read(new Uint8Array(2), { min: 0 }), j: () => new ReadableStream({ type: 'bytes' }).getReader({ mode: 'byob' }).read(new Uint8Array(2), { min: 'x' }) })) watch(n, f);
  for (const f of [(c) => c.enqueue('x'), (c) => c.enqueue(new Uint8Array(0)), (c) => { c.close(); c.close(); }, (c) => { c.close(); c.enqueue(new Uint8Array(1)); }, (c) => c.byobRequest]) new ReadableStream({ type: 'bytes', start(c) { wrong(() => f(c)); } });
  // memory moves with the chunk
  { let c; const s = new ReadableStream({ type: 'bytes', start(x) { c = x; } }), r = s.getReader({ mode: 'byob' }), mine = new Uint8Array([9, 9, 9, 9]); const p = r.read(mine); say(mine.byteLength, mine.buffer.detached); const given = new Uint8Array([1, 2]); c.enqueue(given); say(given.byteLength, given.buffer.detached); say(text(await p)); }
  { const b = new ArrayBuffer(4), v = new Uint8Array(b); v[1] = 7; const n = b.transfer(6); say(b.detached, b.byteLength, v.length, n.byteLength, new Uint8Array(n)); wrong(() => b.transfer()); wrong(() => b.slice(0)); wrong(() => ArrayBuffer.prototype.transfer.call({})); say(new Uint8Array(n.transferToFixedLength(2)), ArrayBuffer.prototype.transfer.length); }
  { const e = new TextEncoderStream(), w = e.writable.getWriter(); (async () => { for (const x of ['a\ud83d', '\ude00b', '', 5, '\ud83d']) await w.write(x); await w.close(); })(); const l = []; for await (const x of e.readable) l.push(...x); say(l); say(e.encoding, e instanceof TransformStream, Object.prototype.toString.call(e)); }
  { const d = new TextDecoderStream('utf-8', { fatal: true }), w = d.writable.getWriter(); watch('w', () => w.write(new Uint8Array([0xe2, 0x82]))); watch('w', () => w.write(new Uint8Array([0xff]))); const r = d.readable.getReader(); watch('r', () => r.read()); await idle(); }
  const { finished, addAbortSignal, isDisturbed, isErrored, isReadable, isWritable, Readable } = require('stream');
  { const s = ReadableStream.from([1]); finished(s, (e) => say('finished', text(e))); say(isDisturbed(s), isErrored(s), isReadable(s), isWritable(ws())); for await (const x of s) say(x); await idle(); say(isDisturbed(s), isReadable(s)); const bad = new ReadableStream({ start(c) { c.error(new Error('bad')); } }); finished(bad, (e) => say('finished', text(e))); say(isErrored(bad)); await idle(); }
  { const ac = new AbortController(), s = addAbortSignal(ac.signal, new ReadableStream()), r = s.getReader(); watch('aborted', () => r.read()); ac.abort(); await idle(); }
  console.log(out.join('\n')); out = [];
  const C = { ReadableStream, ReadableStreamDefaultReader, ReadableStreamBYOBReader, ReadableStreamBYOBRequest, ReadableByteStreamController, ReadableStreamDefaultController, TransformStream, TransformStreamDefaultController, WritableStream, WritableStreamDefaultController, WritableStreamDefaultWriter, ByteLengthQueuingStrategy, CountQueuingStrategy, TextEncoderStream, TextDecoderStream, CompressionStream, DecompressionStream };
  for (const [n, c] of Object.entries(C)) console.log(n, c.length, Object.entries(Object.getOwnPropertyDescriptors(c.prototype)).map(([k, d]) => `${k}:${d.enumerable}:${d.value ? d.value.length : 'get'}`).join(), Object.keys(c).join(), String(c.prototype[Symbol.toStringTag]));
  console.log(rs(), rs().getReader(), new ReadableStream({ type: 'bytes' }).getReader({ mode: 'byob' }), ws().getWriter(), ts(), new CountQueuingStrategy({ highWaterMark: 1 }), new TextDecoderStream(), { a: { b: { c: { d: rs() } } } });
})();

// CompressionStream gives what it can as its input comes, in every format.
const z = require('zlib');
(async () => {
  for (const [format, un] of [['gzip', 'gunzipSync'], ['deflate', 'inflateSync'], ['deflate-raw', 'inflateRawSync'], ['brotli', 'brotliDecompressSync']]) {
    const c = new CompressionStream(format), w = c.writable.getWriter(), out = []; let early = false; const read = (async () => { for await (const x of c.readable) { out.push(x); early ||= !done; } })(); let done = false;
    for (let i = 0; i < 30; i++) await w.write(new TextEncoder().encode(Array.from({ length: 1000 }, (_, k) => `${i * k * 7919 % 10007}`).join())); await new Promise((yes) => setTimeout(yes, 1)); done = true; await w.close(); await read;
    const all = Buffer.concat(out); console.log(format, early, out[0].constructor.name, z[un](all).length, await new Response(new Blob([all]).stream().pipeThrough(new DecompressionStream(format))).text().then((s) => s.length));
  }
  for (const f of ['zstd', 5, undefined]) try { new CompressionStream(f); } catch (e) { console.log(e.name, e.code, e.message); }
})();

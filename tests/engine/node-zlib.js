const zlib = require('zlib'), util = require('util');
const text = 'hello zlib '.repeat(20);
for (const [a, b] of [['gzip', 'gunzip'], ['deflate', 'inflate'], ['deflateRaw', 'inflateRaw'], ['gzip', 'unzip'], ['deflate', 'unzip']]) console.log(a, zlib[b + 'Sync'](zlib[a + 'Sync'](text)).toString() === text);
try { zlib.gunzipSync(Buffer.from('nonsense that is not gzip')); } catch (e) { console.log(e.code, e.message); }
console.log(zlib.crc32('hello'), typeof zlib.Inflate, zlib.createGzip() instanceof require('stream').Transform);
(async () => {
  const z = await util.promisify(zlib.gzip)(text, { level: 9 }); console.log((await util.promisify(zlib.gunzip)(z)).length);
  const { Readable } = require('stream'); const got = []; for await (const c of Readable.from([z.subarray(0, 5), z.subarray(5)], { objectMode: false }).pipe(zlib.createGunzip())) got.push(c); console.log(Buffer.concat(got).toString().slice(0, 22));
})();

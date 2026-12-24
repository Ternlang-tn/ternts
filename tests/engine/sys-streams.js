// fs streams, FileHandle streams, and watching.
const fs = require('fs'), path = require('path'), os = require('os');
const { pipeline } = require('stream'), { pipeline: piped } = require('stream/promises');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sys-st-'));
process.chdir(root);
const out = (...a) => console.log(...a);
const closed = (s) => new Promise((y) => s.on('close', y));
const read = async (s) => { const l = []; for await (const c of s) l.push(c); return l; };
const wait = (ms) => new Promise((y) => setTimeout(y, ms));

async function main() {
  const w = fs.createWriteStream('a');
  out(w.pending, w.path, w.bytesWritten);
  for (const e of ['open', 'ready', 'finish', 'close']) w.on(e, () => out('write', e));
  w.write('0123456789'); w.write(Buffer.from('abcdefghij')); w.end('end');
  await closed(w); out(w.bytesWritten, w.pending, fs.readFileSync('a', 'utf8'));

  const r = fs.createReadStream('a', { highWaterMark: 8 });
  for (const e of ['open', 'ready', 'end', 'close']) r.on(e, () => out('read', e));
  const got = []; r.on('data', (d) => got.push(String(d)));
  await closed(r); out(got, r.bytesRead);
  out((await read(fs.createReadStream('a', { start: 5, end: 12, encoding: 'utf8' }))).join('|'));
  out(String(Buffer.concat(await read(fs.createReadStream('a', { start: 20 })))));
  try { fs.createReadStream('a', { start: 5, end: 2 }); } catch (e) { out(e.code); }
  const bad = fs.createReadStream('nope');
  await new Promise((y) => bad.on('error', (e) => { out(e.message); y(); }));
  const badw = fs.createWriteStream('no/dir');
  await new Promise((y) => badw.on('error', (e) => { out(e.code, e.syscall); y(); }));

  const at = fs.createWriteStream('a', { flags: 'r+', start: 2 });
  at.end('XX'); await closed(at); out(fs.readFileSync('a', 'utf8'));
  const app = fs.createWriteStream('a', { flags: 'a' });
  app.end('+'); await closed(app); out(fs.statSync('a').size);
  const fd = fs.openSync('a', 'r');
  out(String(Buffer.concat(await read(fs.createReadStream(null, { fd, autoClose: false })))).length, fs.fstatSync(fd).size);
  fs.closeSync(fd);

  // a large copy with back-pressure
  const big = Buffer.alloc(3 << 20); for (let i = 0; i < big.length; i += 4096) big.writeUInt32LE(i, i);
  fs.writeFileSync('big', big);
  await piped(fs.createReadStream('big'), fs.createWriteStream('big2'));
  out(fs.readFileSync('big2').equals(big));
  await new Promise((y) => pipeline(fs.createReadStream('big'), fs.createWriteStream('big3'), (e) => { out('pipeline', e); y(); }));
  const h = await fs.promises.open('big', 'r');
  let n = 0; for await (const c of h.createReadStream()) n += c.length;
  out(n, h.fd);
  const h2 = await fs.promises.open('h', 'w');
  const hw = h2.createWriteStream(); hw.end('by handle'); await closed(hw); out(h2.fd, fs.readFileSync('h', 'utf8'));
  const half = fs.createReadStream('big', { highWaterMark: 1000 });
  half.once('data', (d) => { out(d.length); half.destroy(); });
  await closed(half); out(half.destroyed);

  // watch: what changes is named
  fs.mkdirSync('watched');
  const seen = new Set();
  const watcher = fs.watch('watched', (kind, name) => { seen.add(name); });
  await wait(100);
  fs.writeFileSync('watched/new', '1'); await wait(200);
  fs.appendFileSync('watched/new', '2'); await wait(200);
  fs.renameSync('watched/new', 'watched/other'); await wait(200);
  fs.unlinkSync('watched/other'); await wait(200);
  watcher.close();
  out([...seen].filter((n) => n !== 'watched').sort());
  fs.writeFileSync('one', 'a');
  const kinds = [];
  const single = fs.watch('one', (kind, name) => kinds.push(`${kind} ${name}`));
  await wait(100);
  fs.appendFileSync('one', 'b'); await wait(300);
  single.close(); await closed(single);
  out(kinds[0]);
  try { fs.watch('nope'); } catch (e) { out(e.code, e.syscall, e.filename); }

  // watchFile: asked again and again
  const changes = [];
  fs.watchFile('one', { interval: 30 }, (now, was) => changes.push([was.size, now.size]));
  await wait(100);
  fs.appendFileSync('one', 'cc'); await wait(200);
  fs.unwatchFile('one');
  out(changes);
  process.chdir(os.tmpdir());
  fs.rmSync(root, { recursive: true, force: true });
}
main();

// fs: synchronous, callback and promise forms, descriptors, directories and errors.
const fs = require('fs'), path = require('path'), os = require('os');
const fsp = require('fs/promises');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sys-fs-'));
process.chdir(root);
const out = (...a) => console.log(...a);
const real = fs.realpathSync('.');
const fails = (f) => { try { const r = f(); out('no error', r); } catch (e) { out(e.name, e.code, String(e.message).replace(real, 'ROOT'), e.syscall, e.errno, e.path && e.path.replace(real, 'ROOT'), e.dest); } };
const rejects = async (p) => { try { await p; out('no error'); } catch (e) { out('rejected', e.code, e.message, e.syscall); } };

async function main() {
  fs.writeFileSync('a', 'hello world');
  fs.appendFileSync('a', '!');
  out(fs.readFileSync('a', 'utf8'), fs.readFileSync('a').length, fs.readFileSync('a', 'base64'));
  const s = fs.statSync('a');
  out(s.size, s.isFile(), s.isDirectory(), s.mode & 0o777, s.mtime instanceof Date, typeof s.mtimeMs, s.nlink, s.ino > 0);
  const big = fs.statSync('a', { bigint: true });
  out(typeof big.size, big.size, typeof big.mtimeNs, big.isFile());
  out(fs.statSync('nope', { throwIfNoEntry: false }), fs.existsSync('a'), fs.existsSync('nope'));
  fails(() => fs.statSync('nope'));
  fails(() => fs.lstatSync('nope'));
  fails(() => fs.readFileSync('nope'));
  fails(() => fs.openSync('nope', 'r+'));
  fails(() => fs.openSync('a', 'wx'));
  fails(() => fs.readdirSync('a'));
  fails(() => fs.readFileSync('.'));
  fails(() => fs.writeFileSync('.', 'x'));
  fails(() => fs.rmdirSync('a'));
  fails(() => fs.unlinkSync('nope'));
  fails(() => fs.renameSync('nope', 'x'));
  fails(() => fs.copyFileSync('a', 'a2', 99));
  fails(() => fs.fstatSync(999));
  fails(() => fs.closeSync(999));
  fails(() => fs.accessSync('nope'));
  fails(() => fs.readlinkSync('a'));
  fails(() => fs.realpathSync('nope'));
  fails(() => fs.statSync(12));
  fails(() => fs.readFile('a'));

  const fd = fs.openSync('b', 'w+');
  out(fs.writeSync(fd, 'abcdef'), fs.writeSync(fd, Buffer.from('XYZ'), 1, 2, 0), fs.writeSync(fd, '__', 6));
  const b = Buffer.alloc(10, '.');
  out(fs.readSync(fd, b, 1, 8, 0), b.toString(), fs.readSync(fd, b, 0, 4, null), fs.fstatSync(fd).size);
  fs.ftruncateSync(fd, 3); fs.fsyncSync(fd); fs.fdatasyncSync(fd);
  out(fs.readFileSync('b', 'utf8'), fs.writevSync(fd, [Buffer.from('12'), Buffer.from('34')], 0), fs.readFileSync(fd).toString().length);
  const two = [Buffer.alloc(2), Buffer.alloc(3)];
  out(fs.readvSync(fd, two, 0), two.map((x) => x.toString('hex')));
  fs.closeSync(fd);

  out(fs.mkdirSync('d/e/f', { recursive: true }) === path.join(fs.realpathSync('.'), 'd') || 'other', fs.mkdirSync('d/e', { recursive: true }));
  fails(() => fs.mkdirSync('d'));
  fails(() => fs.mkdirSync('a/b', { recursive: true }));
  fails(() => fs.mkdirSync('x/y'));
  fs.writeFileSync('d/e/f/g.txt', 'g'); fs.writeFileSync('d/one', '1');
  out(fs.readdirSync('d'), fs.readdirSync('d', { recursive: true }));
  out(fs.readdirSync('d', { withFileTypes: true }).map((d) => [d.name, d.isFile(), d.isDirectory(), d.parentPath]));
  out(fs.readdirSync('d', { withFileTypes: true, recursive: true }).map((d) => path.join(d.parentPath, d.name)));
  fails(() => fs.rmdirSync('d'));
  fails(() => fs.rmSync('d'));
  fails(() => fs.rmSync('nope'));
  fs.rmSync('nope', { force: true });

  fs.symlinkSync('a', 'ln');
  out(fs.readlinkSync('ln'), fs.lstatSync('ln').isSymbolicLink(), fs.statSync('ln').isFile(), path.basename(fs.realpathSync('ln')));
  fs.linkSync('a', 'hard'); out(fs.statSync('hard').nlink);
  fs.chmodSync('a', 0o600); out(fs.statSync('a').mode & 0o777);
  fs.chmodSync('a', '644'); out(fs.statSync('a').mode & 0o777);
  fs.utimesSync('a', 1000, new Date(2000000)); out(fs.statSync('a').atimeMs, fs.statSync('a').mtimeMs);
  fs.truncateSync('a', 5); out(fs.readFileSync('a', 'utf8'));
  fs.copyFileSync('a', 'copy'); out(fs.readFileSync('copy', 'utf8'));
  fails(() => fs.copyFileSync('a', 'copy', fs.constants.COPYFILE_EXCL));
  fs.accessSync('a', fs.constants.R_OK | fs.constants.W_OK);
  fs.cpSync('d', 'd2', { recursive: true });
  out(fs.readdirSync('d2', { recursive: true }));
  fs.cpSync('d', 'd3', { recursive: true, filter: (src) => !src.endsWith('one') });
  out(fs.readdirSync('d3'));
  fails(() => fs.cpSync('d', 'd4'));
  fs.rmSync('d2', { recursive: true });
  out(fs.existsSync('d2'));

  // callbacks: they come later, not at once
  let order = [];
  fs.readFile('a', (e, d) => { order.push('read'); out('cb', e, d, order.join()); callbacks(); });
  order.push('after');
  await new Promise((y) => { done = y; });

  await fsp.writeFile('p', 'promised');
  out(await fsp.readFile('p', 'utf8'), (await fsp.stat('p')).size);
  await fsp.appendFile('p', '.');
  const h = await fsp.open('p', 'r+');
  out(typeof h.fd, (await h.readFile('utf8')), (await h.stat()).size);
  const r = await h.read(Buffer.alloc(4), 0, 4, 1);
  out(r.bytesRead, r.buffer.toString());
  const w = await h.write('PRO', 0); out(w.bytesWritten);
  await h.truncate(6); await h.sync(); await h.chmod(0o640);
  out(await fsp.readFile(h.fd === -1 ? 'p' : 'p', { encoding: 'latin1' }));
  await h.close(); out(h.fd); await h.close();
  await rejects(h.stat());
  await rejects(fsp.readFile('nope'));
  await rejects(fsp.open('nope'));
  await rejects(fsp.mkdir('d'));
  await rejects(fsp.rm('d'));
  await fsp.mkdir('q/r', { recursive: true });
  await fsp.writeFile('q/r/s', ['a', 'b', Buffer.from('c')]);
  out(await fsp.readdir('q', { recursive: true }), await fsp.readFile('q/r/s', 'utf8'));
  await fsp.rename('q/r/s', 'q/t'); await fsp.unlink('q/t'); await fsp.rmdir('q/r');
  await fsp.cp('d', 'd5', { recursive: true }); out((await fsp.readdir('d5')).sort());
  await fsp.access('a'); await fsp.utimes('a', 5, 6); out((await fsp.lstat('a')).mtimeMs, await fsp.realpath('.') === fs.realpathSync('.'));
  const dir = await fsp.opendir('d');
  const entries = [];
  for await (const e of dir) if (!e.name.startsWith('n')) entries.push(`${e.name} ${e.isDirectory()}`);
  out(entries.sort());
  const ac = new AbortController(); ac.abort();
  await rejects(fsp.readFile('a', { signal: ac.signal }));

  // many at once, and a file of a few megabytes
  await Promise.all(Array.from({ length: 2000 }, (_, i) => fsp.writeFile(`d/n${i}`, String(i))));
  const all = await Promise.all(Array.from({ length: 2000 }, (_, i) => fsp.readFile(`d/n${i}`, 'utf8')));
  out(all.reduce((x, y) => x + +y, 0), fs.readdirSync('d').length);
  const large = Buffer.alloc(5 << 20, 7); large[large.length - 1] = 9;
  await fsp.writeFile('large', large);
  const back = await fsp.readFile('large');
  out(back.length, back.equals(large), back[back.length - 1]);
  process.chdir(os.tmpdir());
  fs.rmSync(root, { recursive: true, force: true });
}
let done;
function callbacks() {
  fs.stat('nope', (e, s) => {
    out(e.code, e.message, s);
    fs.open('c', 'w', (e, fd) => {
      fs.write(fd, 'written', (e, n, str) => {
        out(e, n, str);
        fs.write(fd, Buffer.from('!!'), 0, 2, null, (e, n, buf) => {
          out(e, n, buf);
          fs.close(fd, (e) => {
            out('closed', e);
            fs.open('c', (e, fd) => {
              fs.read(fd, Buffer.alloc(20), 0, 20, 0, (e, n, buf) => {
                out(e, n, buf.toString('utf8', 0, n));
                fs.closeSync(fd);
                fs.mkdir('m', (...args) => { out(args); fs.exists('m', (yes) => { out(yes); done(); }); });
              });
            });
          });
        });
      });
    });
  });
}
main();

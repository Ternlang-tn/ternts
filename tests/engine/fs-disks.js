// fs.statfs, directories that remove themselves, and Dir's own closing.
const fs = require('fs'), os = require('os'), path = require('path');
const no = (name, f) => { try { console.log(name, f()); } catch (e) { console.log(name, e.name, e.code, e.message); } };
(async () => {
  const s = fs.statfsSync('/'), big = fs.statfsSync('/', { bigint: true });
  console.log(s.constructor.name, Object.keys(s), s.type, s.bsize, s.blocks, typeof s.bfree, s.files > 0, typeof big.bfree, big.blocks);
  no('missing', () => fs.statfsSync('/no/such')); no('wrong', () => fs.statfsSync(5)); await fs.promises.statfs('/no/such').catch((e) => console.log(e.message, e.errno, e.syscall)); console.log((await fs.promises.statfs('/')).blocks === s.blocks);
  await new Promise((y) => fs.statfs('/', (e, x) => { console.log(e, x.blocks === s.blocks); y(); })); await new Promise((y) => fs.statfs('/', { bigint: true }, (e, x) => { console.log(e, x.blocks === big.blocks); y(); }));
  const base = path.join(os.tmpdir(), 'gone-');
  const d = fs.mkdtempDisposableSync(base); fs.writeFileSync(path.join(d.path, 'a'), 'x'); console.log(Object.keys(d), d.path.startsWith(base), fs.existsSync(d.path)); d[Symbol.dispose](); console.log(fs.existsSync(d.path));
  const e = await fs.promises.mkdtempDisposable(base); console.log(Object.keys(e), fs.existsSync(e.path)); await e[Symbol.asyncDispose](); console.log(fs.existsSync(e.path));
  const f = fs.mkdtempSync(base); { const l = fs.opendirSync(f); console.log(l.readSync()); l[Symbol.dispose](); no('closed', () => l.readSync()); const m = await fs.promises.opendir(f); await m[Symbol.asyncDispose](); no('closed', () => m.readSync()); } fs.rmdirSync(f);
})();

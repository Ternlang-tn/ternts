// How soon `ternts serve` notices a save, where that's harder: files of packages linked from elsewhere on the
// disk (one of them imported only later), and saves while the first start is still reading.
//   node tests/serve/saves.mjs TERNTS     (no browser)
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const bin = path.resolve(process.argv[2]), here = import.meta.dirname, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-saves-')));
const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true }); fs.writeFileSync(path.join(T, f), t); };
const MANY = 4000, LAZY = 400;                    // files: enough that looking at all of them takes a while
let bad = 0; const ok = (n, yes, more = '') => { console.log(yes ? 'PASS' : 'FAIL', n, more); if (!yes) bad++; };

// T is the home directory: the app and what it links have nothing nearer in common.
for (const app of ['app', 'slow']) {
  put(`${app}/package.json`, '{"name":"app"}'); put(`${app}/index.html`, '<script type="module" src="/src/main.ts"></script>');
}
put('libs/one/package.json', '{"name":"one","main":"src/index.ts"}'); put('libs/one/src/index.ts', 'export const one = 1;\n');
put('other/two/package.json', '{"name":"two","main":"src/index.ts"}'); put('other/two/src/index.ts', 'export const two = 1;\n');
let all = ''; for (let i = 0; i < MANY; i++) { put(`app/src/m/${i % 50}/f${i}.ts`, `export const x${i} = ${i};\n`); all += `import "./m/${i % 50}/f${i}";\n`; }
put('app/src/main.ts', all + 'import { one } from "one"; import "./a"; console.log(one);\n'); put('app/src/a.ts', 'export const a = 1;\n');
fs.mkdirSync(path.join(T, 'app/node_modules')); fs.symlinkSync(path.join(T, 'libs/one'), path.join(T, 'app/node_modules/one'), 'junction'); fs.symlinkSync(path.join(T, 'other/two'), path.join(T, 'app/node_modules/two'), 'junction');
// Pages that are read after the start, each with a plugin that takes its time.
let lazy = ''; for (let i = 0; i < LAZY; i++) { put(`slow/src/p/f${i}.ts`, `export const page = ${i};\n`); lazy += `import("./p/f${i}");\n`; }
put('slow/src/main.ts', 'import "./a";\n' + lazy); put('slow/src/a.ts', 'export const a = 1;\n');
put('slow/vite.config.js', 'export default { plugins: [{ name: "slow", transform(code, id) { if (!id.includes("/p/")) return; let x = 0; for (let i = 0; i < 500000; i++) x += i % 7; return code + "// " + x; } }] };\n');

const free = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
async function start(app) {
  const port = await free(), s = { log: '', port };
  const p = spawn(bin, ['serve', path.join(T, app), '--port', String(port)], { env: { ...process.env, HOME: T, XDG_CACHE_HOME: path.join(T, 'cache'), TERNTS_SERVE_JS: path.join(here, '../../js/serve') }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => s.log += d); p.stderr.on('data', (d) => s.log += d); s.stop = () => new Promise((r) => { p.on('exit', r); p.kill(); });
  for (let i = 0; i < 6000 && !s.log.includes('http://') && p.exitCode === null; i++) await sleep(5);
  if (!s.log.includes('http://')) throw Error('no start: ' + s.log);
  return s;
}
// ms from saving `f` until the server says it has taken the save
async function save(s, f, text, most = 15000) {
  const from = s.log.length, t = performance.now(); fs.writeFileSync(path.join(T, f), text);
  while (performance.now() - t < most) { if (/^ {2}update /m.test(s.log.slice(from))) return performance.now() - t; await sleep(1); }
  return Infinity;
}
const median = (a) => a.toSorted((x, y) => x - y)[a.length >> 1], show = (a) => a.map((x) => Math.round(x)).join(' ') + ' ms';
try {
  let s = await start('app'); await sleep(1500);
  const times = async (f, name) => { const out = []; for (let i = 0; i < 7; i++) { out.push(await save(s, f, `export const ${name} = ${i + 10};\n`)); await sleep(150 + 97 * i); } return out; };
  let t = await times('app/src/a.ts', 'a'); ok('the app\'s own file', median(t) < 60, show(t));
  t = await times('libs/one/src/index.ts', 'one'); ok('a linked package\'s file', median(t) < 60, show(t));
  t = []; for (let i = 0; i < 3; i++) {             // a folder removed and made again, as git does (on Linux its watch goes with it)
    fs.rmSync(path.join(T, 'app/src/m/7'), { recursive: true }); for (let k = 7; k < MANY; k += 50) put(`app/src/m/7/f${k}.ts`, `export const x${k} = "${i}";\n`);
    await sleep(700); t.push(await save(s, 'app/src/m/7/f7.ts', `export const x7 = "again ${i}";\n`)); await sleep(300); }
  ok('a file in a folder that was made anew', median(t) < 60, show(t));
  await save(s, 'app/src/a.ts', 'export { two as a } from "two";\n'); await sleep(300);
  t = await times('other/two/src/index.ts', 'two'); ok('a file of a package first imported later', median(t) < 60, show(t));
  await s.stop();

  s = await start('slow'); const main = s.log; await sleep(300);
  const during = !/behind import/.test(s.log), took = await save(s, 'slow/src/a.ts', 'export const a = "saved early";\n', 60000);
  const still = !/behind import/.test(s.log); ok('a save while the start still reads', during && still && took < 1500, `${Math.round(took)} ms, ${during ? '' : 'NOT '}reading before, ${still ? 'still' : 'no longer'} reading after`);
  // one that imports all those pages must not wait for them either
  const took2 = await save(s, 'slow/src/main.ts', 'import "./a"; console.log("main 2");\n' + lazy, 60000);
  ok('... of the file that imports the rest', !/behind import/.test(s.log) && took2 < 1500, `${Math.round(took2)} ms`);
  for (let i = 0; i < 12000 && !/behind import/.test(s.log); i++) await sleep(5);
  const got = await (await fetch(`http://localhost:${s.port}/`)).text(); let code = ''; for (const m of got.matchAll(/"(\/@b\/\d+)"/g)) code += await (await fetch(`http://localhost:${s.port}${m[1]}`)).text();
  ok('and both are served', code.includes('saved early') && code.includes('main 2'));
  const ids = [...code.matchAll(/"import [^"]*":(\d+)/g)].map((m) => m[1]); let whole = 0; for (const id of ids) if (/page/.test(await (await fetch(`http://localhost:${s.port}/@c/${id}`)).text())) whole++;
  ok('every page was read', whole === LAZY, `${whole} of ${LAZY}`);
  t = await save(s, 'slow/src/p/f7.ts', 'export const page = "seven";\n'); ok('a save after the start', t < 1000, show([t]));
  await s.stop();
} finally { fs.rmSync(T, { recursive: true, force: true }); }
process.exitCode = bad ? 1 : 0;

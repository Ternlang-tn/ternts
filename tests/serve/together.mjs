// Several checkouts of an app started together with nothing cached: one runs the slow plugin, the others take
// what it made (engine/turns.tn). Each still gets its own edits, and the work goes on when that one is killed.
//   node tests/serve/together.mjs TERNTS     (no browser)
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
const bin = path.resolve(process.argv[2]), here = import.meta.dirname, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-together-'))), FILES = 60, N = 4;
let bad = 0; const ok = (n, yes, more = '') => { console.log(yes ? 'PASS' : 'FAIL', n, more); if (!yes) bad++; };
const free = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

function checkout(d, log) {
  const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
  put('.git/HEAD', 'ref: refs/heads/main\n'); put('package.json', '{"name":"app","type":"module"}'); put('index.html', '<script type="module" src="/src/main.ts"></script>');
  let main = ''; for (let i = 0; i < FILES; i++) { put(`src/f${i}.ts`, `export const x${i} = "f${i} as committed";\n`); main += i % 2 ? `import("./f${i}");\n` : `import "./f${i}";\n`; }
  put('src/main.ts', main);
  put('vite.config.js', `import fs from 'node:fs'; import path from 'node:path';
export default { plugins: [{ name: 'slow', transform(code, id) { const m = /\\/(f\\d+)\\.ts$/.exec(id); if (!m) return; let x = 0; for (let i = 0; i < 1500000; i++) x += i % 7;
  fs.appendFileSync(${JSON.stringify(log)} + '/' + m[1], 'x'); return code.replace('as ', 'made ' + x + ' as '); } }] };\n`);
}
async function start(d, cache) {
  const port = await free(), s = { log: '', port };
  s.p = spawn(bin, ['serve', d, '--port', String(port)], { env: { ...process.env, XDG_CACHE_HOME: cache, TERNTS_SERVE_JS: path.join(here, '../../js/serve') }, stdio: ['ignore', 'pipe', 'pipe'] });
  s.gone = new Promise((r) => s.p.on('exit', r)); s.p.stdout.on('data', (x) => s.log += x); s.p.stderr.on('data', (x) => s.log += x); return s;
}
const read = async (s) => { for (let i = 0; i < 1200 && !s.log.includes('behind import') && s.p.exitCode === null; i++) await sleep(25); return s.log.includes('behind import'); };
const code = async (s) => { const at = `http://localhost:${s.port}`, page = await (await fetch(at + '/')).text(); let t = ''; for (const m of page.matchAll(/"(\/@b\/\d+)"/g)) t += await (await fetch(at + m[1])).text(); return t; };

async function together(name, kill) {
  const D = path.join(T, name), log = path.join(D, 'log'), cache = path.join(D, 'cache'); fs.mkdirSync(log, { recursive: true });
  for (let i = 0; i < N; i++) checkout(path.join(D, 'w' + i, 'app'), log);
  fs.writeFileSync(path.join(D, 'w2/app/src/f0.ts'), 'export const x0 = "f0 as edited here";\n');
  const all = await Promise.all([...Array(N).keys()].map((i) => start(path.join(D, 'w' + i, 'app'), cache))); let left = all, turns = path.join(cache, 'ternts/turns');
  if (kill) {
    let owner; for (let i = 0; i < 400 && !owner; i++) { await sleep(10); if (fs.readdirSync(log).length < 8) continue;
      for (const f of fs.readdirSync(turns)) if (!f.includes('.')) owner = all.find((s) => s.p.pid === parseInt(fs.readFileSync(path.join(turns, f, 'by'), 'utf8'))); }
    ok(`${name}: one of them has the turn`, !!owner); if (owner) { owner.p.kill('SIGKILL'); await owner.gone; left = all.filter((s) => s !== owner); }
  }
  ok(`${name}: all are read`, (await Promise.all(left.map(read))).every(Boolean), left.map((s) => s.log.match(/note:.*/)?.[0] ?? '').join(''));
  const done = fs.readdirSync(log), runs = done.reduce((n, f) => n + fs.statSync(path.join(log, f)).size, 0);
  ok(`${name}: the plugin's work is done about once`, done.length === FILES && runs <= FILES + (kill ? 24 : 6), `(${runs} runs for ${FILES} files in ${N} checkouts)`);
  for (const s of left) { const t = await code(s), own = all.indexOf(s) === 2; if (!/f0 made \d+ as (committed|edited here)/.test(t) || t.includes('as edited here') !== own || !/f58 made \d+ as committed/.test(t)) ok(`${name}: checkout ${all.indexOf(s)} has its own files`, false, t.match(/f0 .{0,30}/)?.[0]); }
  ok(`${name}: each has its own files`, true); ok(`${name}: no turn is left`, fs.readdirSync(turns).length === 0, fs.readdirSync(turns).join(' '));
  for (const s of left) s.p.kill(); await Promise.all(left.map((s) => s.gone));
}
await together('together'); await together('killed', true);
fs.rmSync(T, { recursive: true, force: true }); process.exit(bad ? 1 : 0);

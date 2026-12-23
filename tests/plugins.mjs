// plugins.mjs: `ternts serve` runs a config's own Vite plugins (engine/): hooks, routes, index.html, settings,
// and the answers kept on disk, which must be what a fresh run gives after a file changes.
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { ROOT, tmpdir, Results } from './lib.mjs';

const FILES = {
  'package.json': '{"name":"p","type":"module"}',
  'index.html': '<!doctype html><html><head><title>t</title></head><body><script type="module" src="/src/main.ts"></script></body></html>',
  'words.txt': 'alpha\nbeta\n', 'src/lib/a.ts': 'export const a: string = "from lib";\n', 'src/note.memo': 'first memo',
  'src/main.ts': 'import { a } from "#lib/a";\nimport words from "virtual:words";\nimport memo from "./note.memo";\ndeclare const __ADDED__: string;\nconsole.log(a, words, memo, __ADDED__, "MARKER" as string);\n',
  'tools/shout.ts': 'export const shout = (s: string): string => s.toUpperCase() + "!";\n',
  'vite.config.ts': `import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { shout } from './tools/shout';
const here = path.dirname(fileURLToPath(import.meta.url)); let hits = 0;
export default { plugins: [{ name: 'mine', config: () => ({ define: { __ADDED__: JSON.stringify('added define') }, resolve: { alias: { '#lib': path.resolve(here, 'src/lib') } } }),
  resolveId(id: string) { if (id === 'virtual:words') return '\\0' + id; },
  load(this: any, id: string) { if (id !== '\\0virtual:words') return; const f = path.join(here, 'words.txt'); this.addWatchFile(f); return 'export default ' + JSON.stringify(shout(fs.readFileSync(f, 'utf8').trim().split('\\n').join('+'))); },
  transform(code: string, id: string) { if (id.endsWith('.memo')) return 'export default ' + JSON.stringify('memo:' + code); if (id.endsWith('main.ts')) return code.replace('MARKER', 'changed by the plugin'); },
  transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'made', content: 'yes' }, injectTo: 'head' }],
  configureServer(server: any) { server.middlewares.use('/api', (req: any, res: any) => { res.statusCode = 201; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ hits: ++hits, url: req.url, method: req.method })); }); } }] };
`,
};

const free = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

export async function runPlugins({ bin }) {
  const res = new Results('plugins'), tmp = fs.realpathSync(tmpdir('plugins')), dir = path.join(tmp, 'app'), cache = path.join(tmp, 'cache');
  for (const [f, text] of Object.entries(FILES)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  const session = async (use) => {
    const port = await free(), at = `http://localhost:${port}`; let log = '';
    const srv = spawn(bin, ['serve', dir, '--port', String(port)], { env: { ...process.env, XDG_CACHE_HOME: cache, LOCALAPPDATA: cache, TERNTS_SERVE_JS: path.join(ROOT, 'js/serve') }, stdio: ['ignore', 'pipe', 'pipe'] });
    const gone = new Promise((r) => srv.on('exit', r)); srv.stdout.on('data', (d) => log += d); srv.stderr.on('data', (d) => log += d);
    try {
      for (let i = 0; i < 200 && !log.includes('http://') && srv.exitCode === null; i++) await new Promise((r) => setTimeout(r, 50));
      const get = async (p, o) => { const r = await fetch(at + p, { ...o, signal: AbortSignal.timeout(5000) }); return { status: r.status, type: r.headers.get('content-type'), text: await r.text() }; };
      await use(get, () => log);
    } catch (e) { res.check(`session: ${e.message} ${log.trim()}`, false); } finally { srv.kill(); await gone; }
  };
  const has = (name, text, parts) => { const lost = parts.filter((p) => !text.includes(p)); res.check(lost.length ? `${name}: without ${JSON.stringify(lost)}` : name, !lost.length); };
  const code = async (get) => { const page = (await get('/')).text; return (await Promise.all([...page.matchAll(/"(\/@b\/\d+)"/g)].map((m) => get(m[1])))).map((r) => r.text).join('\n'); }, all = ['from lib', 'ALPHA+BETA!', 'memo:first memo', 'changed by the plugin'];
  if (process.platform === 'win32') {              // not there yet: the app is served without them, and it says so
    await session(async (get, log) => has('Windows: the plugin is named', log() + (await get('/')).text, ['plugin "mine"', '<script']));
    return res;
  }
  await session(async (get, log) => {
    has('hooks change modules and make new ones', await code(get), all);
    const page = await get('/'); has('index.html as a plugin leaves it', page.text, ['<meta name="made" content="yes">']);
    has('a define from a plugin', page.text + (await get('/@ternts/client.js')).text, ['added define']);
    const one = await get('/api/x?y=1'), two = await get('/api', { method: 'POST', body: 'b' });
    has('routes keep their state', JSON.stringify([one, two]), ['"status":201', '\\"hits\\":1,\\"url\\":\\"/x?y=1\\"', '\\"hits\\":2', '\\"method\\":\\"POST\\"']);
    has('nothing was left out', log().includes('note:') ? log() : 'fine', ['fine']);
  });
  await session(async (get) => { has('the same from the answers kept on disk', await code(get), all); });
  fs.writeFileSync(path.join(dir, 'words.txt'), 'gamma\n'); fs.writeFileSync(path.join(dir, 'src/note.memo'), 'second memo');
  await session(async (get) => {
    has('kept answers go when a file they came from changes', await code(get), ['GAMMA!', 'memo:second memo', 'changed by the plugin']);
    fs.writeFileSync(path.join(dir, 'src/note.memo'), 'third memo'); let text = '';
    for (let i = 0; i < 100 && !text.includes('third memo'); i++) { await new Promise((r) => setTimeout(r, 50)); text = await code(get); }
    has('a save while it runs', text, ['memo:third memo']);
  });
  // A repeat start is answered from the disk: the plugins aren't even loaded, whatever they did in the background and in whatever order files were read.
  const woken = path.join(tmp, 'woken'), times = () => fs.readFileSync(woken, 'utf8').length, names = [...'abcdefghijkl'];
  for (const n of names) fs.writeFileSync(path.join(dir, `src/${n}.ts`), `import v from "virtual:${n}";\nexport const ${n}: string = "file ${n} " + v;\n${'export const pad = 1;\n'.repeat(n.charCodeAt(0) % 5 * 200)}`.replace(/(export const pad = 1;\n)+/, (m) => m.split('\n').filter(Boolean).map((_, i) => `export const pad${i} = ${i};`).join('\n')));
  fs.writeFileSync(path.join(dir, 'src/main.ts'), names.map((n) => `import { ${n} } from "./${n}";\n`).join('') + `console.log(${names.join(', ')});\n`);
  fs.writeFileSync(path.join(dir, 'vite.config.ts'), `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(woken)}, 'x'); let ids = [], seen = 0;
export default { plugins: [{ name: 'many', configureServer(s: any) { setTimeout(() => ids.push(Math.random()), 0); setTimeout(() => ids.push(Math.random()), 30); s.middlewares.use((req: any, res: any, next: any) => { if (req.headers['x-mine']) return res.end('mine'); next(); }); },
  resolveId: (id: string) => id.startsWith('virtual:') ? '\\0' + id : undefined, load: (id: string) => id.startsWith('\\0virtual:') ? 'export default "made ' + id.slice(9) + '"' : undefined,
  transform(code: string, id: string) { if (id.endsWith('.ts')) { seen++; return code.replace('file ', 'read '); } } }] };\n`);
  const every = names.flatMap((n) => [`read ${n} `, `made ${n}`]);
  await session(async (get) => { has('many made-up modules', await code(get), every); });
  const first = times(); let same = true;
  for (let i = 0; i < 4; i++) await session(async (get) => { const text = await code(get); same &&= every.every((x) => text.includes(x)); });
  res.check(`repeat starts leave the plugins asleep (loaded ${times() - first} more times in 4 starts)`, times() === first && first > 0 && same);
  await session(async (get) => { has('a request they do answer wakes them', (await get('/zz', { headers: { 'x-mine': '1' } })).text, ['mine']); });
  // (a log for each file: what one is changed to goes when a file it came from does, and one log for all would.)
  // Slow plugins that only change files: copies of the engine share the work, and it is kept even when stopped halfway.
  const did = path.join(tmp, 'did-'), more = [...'mnopqrst'], how = () => fs.readdirSync(tmp).filter((f) => f.startsWith('did-')).flatMap((f) => fs.readFileSync(path.join(tmp, f), 'utf8').split('\n').filter(Boolean));
  for (const n of [...names, ...more]) fs.writeFileSync(path.join(dir, `src/${n}.ts`), `export const ${n}: string = "file ${n} ";\n`);
  fs.writeFileSync(path.join(dir, 'src/main.ts'), names.map((n) => `import { ${n} } from "./${n}";\n`).join('') + `console.log(${names.join(', ')}, () => [${more.map((n) => `import("./${n}")`)}]);\n`);
  fs.writeFileSync(path.join(dir, 'vite.config.ts'), `import fs from 'node:fs'; let count = 0;
function* tree(n: number): any { if (n > 0) { const x = { n, s: 'x' + n, kids: [...tree(n - 1), ...tree(n - 1)] }; yield x; for (const k of x.kids) yield k.n || 1; } }
const slow = { name: 'slow', transform(code: string, id: string) { const n = /\\/(\\w)\\.ts$/.exec(id); if (!n) return; let sum = 0; for (let i = 0; i < 6; i++) for (const x of tree(12)) sum += typeof x === 'number' ? x : x.kids.length;
  fs.appendFileSync(${JSON.stringify(did)} + n[1], n[1] + ' ' + ++count + '\\n'); return code.replace('file ', 'slowly read ' + sum + ' '); } };
export default { plugins: [{ name: 'gives', applyToEnvironment: (e: any) => e.name === 'client' && slow }, { name: 'not here', applyToEnvironment: () => false, transform: () => 'wrong' }] };\n`);
  // (one may be done again: that is how it checks that the kept answers hold)
  const read = (text, n) => new RegExp(`slowly read \\d{3,} ${n} `).test(text); let whole = '';
  await session(async (get) => { whole = await code(get); res.check('files changed by copies of the engine', names.every((n) => read(whole, n)) && !whole.includes('wrong')); });
  const lines = how(), counts = lines.map((l) => l.split(' ')[1]);
  if (os.cpus().length >= 4) res.check(`more than one of them worked (${lines.length} files)`, new Set(counts).size < counts.length);
  await session(async (get) => { const text = await code(get); const twice = names.filter((n) => how().filter((l) => l.startsWith(n + ' ')).length > 1);
    res.check(`stopped before all was read, what was done is kept (done again: ${twice.join(" ") || "none"})`, text === whole && twice.length <= 1); });
  return res;
}

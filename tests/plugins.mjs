// plugins.mjs: `ternts serve` runs a config's own Vite plugins (engine/): hooks, routes, index.html, settings,
// and the answers kept on disk, which must be what a fresh run gives after a file changes.
import fs from 'node:fs'; import net from 'node:net'; import path from 'node:path'; import { spawn } from 'node:child_process';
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
  return res;
}

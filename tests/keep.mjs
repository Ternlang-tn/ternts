// keep.mjs: what `ternts serve` remembers between starts (serve/keep.tn) must never show: after any change to an
// app or its node_modules, a start that remembers serves, byte for byte, what one with nothing to go by does.
//   node tests/keep.mjs TERNTS [SEED] [STEPS]     (more of them than tests/run.mjs does)
import fs from 'node:fs'; import net from 'node:net'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { ROOT, tmpdir, Results } from './lib.mjs';

const FILES = {
  'package.json': '{"name":"app","type":"module"}', 'index.html': '<!doctype html><div id="root"></div><script type="module" src="/src/main.ts"></script>',
  'tsconfig.json': '{"compilerOptions":{"baseUrl":".","paths":{"@/*":["./src/*"],"theme":["./src/theme/dark.ts"]}}}',
  'src/main.ts': 'import "./p/a"; import "./p/dir"; import "./p/theme"; import "./p/icons"; import "./p/plain"; import "./p/scoped"; import "./p/work"; import "./p/deep"; import "./p/data"; import "./p/maybe"; import "./p/lazy"; import "./p/many"; import "./p/env";\n',
  'src/p/a.ts': 'import { a } from "../a"; console.log(a);\n', 'src/p/dir.ts': 'import b from "../dir"; console.log(b);\n', 'src/p/theme.ts': 'import t from "theme"; console.log(t);\n', 'src/p/icons.ts': 'import { One, Two } from "icons"; console.log(One, Two);\n', 'src/p/plain.ts': 'import plain from "plain"; console.log(plain);\n', 'src/p/scoped.ts': 'import { s } from "@org/scoped"; console.log(s);\n', 'src/p/work.ts': 'import w from "work"; console.log(w);\n', 'src/p/deep.ts': 'import deep from "@/deep/er/file"; console.log(deep);\n', 'src/p/data.ts': 'import data from "../data.json"; console.log(data);\n', 'src/p/maybe.ts': 'import maybe from "opt/sub"; console.log(maybe);\n', 'src/p/lazy.ts': 'import("../lazy").then((m) => console.log(m));\n', '.env': 'VITE_WORD=one\n', 'src/p/env.ts': 'console.log(import.meta.env.VITE_WORD, import.meta.env.MODE, typeof __ADDED__ === "undefined" ? 0 : __ADDED__);\n', 'src/p/many.ts': 'const all = import.meta.glob("../many/*.ts"); console.log(all);\n',
  'src/a.ts': 'import { c } from "./dir/c.js"; export const a: number = c;\n', 'src/dir/index.ts': 'export { c as default } from "./c";\n', 'src/dir/c.ts': 'export const c = 1;\n', 'src/theme/dark.ts': 'export default "dark";\n', 'src/deep/er/file.tsx': 'export default "deep";\n', 'src/data.json': '{"n":1}', 'src/lazy.ts': 'import plain from "plain/other"; export default plain;\n', 'src/many/x.ts': 'export default 1;\n',
  'node_modules/icons/package.json': '{"name":"icons","sideEffects":false,"module":"index.js"}', 'node_modules/icons/index.js': 'export { default as One } from "./i/one.js";\nexport * from "./i/more.js";\n', 'node_modules/icons/i/one.js': 'export default "one";\n', 'node_modules/icons/i/more.js': 'export { Two } from "./two.js"; export const Three = 3;\n', 'node_modules/icons/i/two.js': 'export const Two = "two";\n',
  'node_modules/plain/package.json': '{"name":"plain","main":"lib/main.js"}', 'node_modules/plain/lib/main.js': 'module.exports = [require("./util"), require("dep"), require("node:fs")];\n', 'node_modules/plain/lib/util.js': 'module.exports = "util";\n', 'node_modules/plain/other.js': 'module.exports = require("dep/x");\n', 'node_modules/plain/another.js': 'module.exports = "another main";\n',
  'node_modules/dep/package.json': '{"name":"dep","exports":{".":"./index.js","./x":"./x.js"}}', 'node_modules/dep/index.js': 'module.exports = "dep 1";\n', 'node_modules/dep/x.js': 'module.exports = "dep x";\n', 'node_modules/dep/y.js': 'module.exports = "dep y";\n',
  'node_modules/.store/scoped@1/package.json': '{"name":"@org/scoped","main":"m.js"}', 'node_modules/.store/scoped@1/m.js': 'exports.s = "scoped 1";\n', 'node_modules/.store/scoped@2/package.json': '{"name":"@org/scoped","main":"m.js"}', 'node_modules/.store/scoped@2/m.js': 'exports.s = "scoped 2";\n',
  'packages/work/package.json': '{"name":"work","main":"src/main.ts"}', 'packages/work/src/main.ts': 'import u from "./use"; export default u;\n', 'packages/work/src/use.ts': 'export default "work";\n', 'packages/work/src/more.ts': 'export default "more work";\n',
};
const LINKS = { 'node_modules/@org/scoped': '../.store/scoped@1', 'node_modules/work': '../packages/work' };

export function changes(dir) {
  const at = (f) => path.join(dir, f), put = (f, t) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), t); }, del = (f) => fs.rmSync(at(f), { recursive: true, force: true });
  const link = (f, to) => { del(f); fs.symlinkSync(to, at(f), 'junction'); }, sub = (f, a, b) => { const t = fs.readFileSync(at(f), 'utf8'); put(f, t.includes(a) ? t.replace(a, b) : t.replace(b, a)); };
  const swap = (f, t) => () => fs.existsSync(at(f)) ? del(f) : put(f, t);          // there, or gone
  return {
    'nothing': () => {}, 'an edit': () => sub('src/a.ts', ': number = c;', ' = c + 1;'), 'an edit of the same length': () => sub('src/dir/c.ts', 'c = 1', 'c = 2'), 'an import more': () => sub('src/a.ts', 'export', 'import "./extra"; export'),
    'the file it imports': swap('src/extra.ts', 'export {};\n'), 'a file before another': swap('src/a.mjs', 'export const a = "a.mjs";\n'), 'a file before a directory': swap('src/dir.ts', 'export default "dir.ts";\n'), 'another index': swap('src/dir/index.mjs', 'export default "index.mjs";\n'), 'a .js beside its .ts': swap('src/dir/c.js', 'export const c = "c.js";\n'),
    'a file nobody imports': swap('src/new.ts', 'export {};\n'), 'a file deep down': swap('src/deep/er/file.js', 'export default "file.js";\n'), 'one more for a pattern': swap('src/many/y.ts', 'export default 2;\n'), 'the theme': swap('src/theme/dark.ts', 'export default "dark";\n'), 'the paths': () => sub('tsconfig.json', 'dark.ts', 'light.ts'), 'the other theme': swap('src/theme/light.ts', 'export default "light";\n'),
    'a library edited by hand': () => sub('node_modules/plain/lib/util.js', '"util"', '"UTIL"'), 'an index edited by hand': () => sub('node_modules/icons/index.js', './i/one.js', './i/two.js'), 'a file an index leads to': () => sub('node_modules/icons/i/more.js', 'Two } from "./two.js"', 'default as Two } from "./one.js"'), 'has it effects?': () => sub('node_modules/icons/package.json', '"sideEffects":false,', ''),
    'a package\'s main': () => sub('node_modules/plain/package.json', 'lib/main.js', 'another.js'), 'a package\'s exports': () => sub('node_modules/dep/package.json', './x.js', './y.js'), 'a package in a package': () => fs.existsSync(at('node_modules/plain/node_modules')) ? del('node_modules/plain/node_modules') : (put('node_modules/plain/node_modules/dep/package.json', '{"name":"dep"}'), put('node_modules/plain/node_modules/dep/index.js', 'module.exports = "dep 2";\n')),
    'a package for the app\'s directory': () => fs.existsSync(at('src/node_modules')) ? del('src/node_modules') : (put('src/node_modules/plain/package.json', '{"name":"plain"}'), put('src/node_modules/plain/index.js', 'module.exports = "nearer";\n')), 'a file before a library\'s': swap('node_modules/plain/lib/util.mjs', 'export default "util.mjs";\n'),
    'a link moved': () => link('node_modules/@org/scoped', fs.readlinkSync(at('node_modules/@org/scoped')).includes('@1') ? '../.store/scoped@2' : '../.store/scoped@1'), 'a package that wasn\'t there': () => fs.existsSync(at('node_modules/opt')) ? del('node_modules/opt') : (put('node_modules/opt/package.json', '{"name":"opt"}'), put('node_modules/opt/sub.js', 'module.exports = "optional";\n')),
    'a package replaced': () => { const t = fs.readFileSync(at('node_modules/dep/index.js'), 'utf8'); del('node_modules/dep/index.js'); put('node_modules/dep/index.js', t.replace(/\d/, (n) => 9 - n)); }, 'a package of the workspace edited': () => sub('packages/work/src/use.ts', '"work"', '"WORK"'), 'its main': () => sub('packages/work/package.json', 'src/main.ts', 'src/more.ts'),
    'the environment': () => sub('.env', 'one', 'two'), 'an environment file more': swap('.env.local', 'VITE_WORD=local\n'), 'a define': swap('vite.config.mts', 'export default { define: { __ADDED__: "1" } };\n'),
    'a plugin': swap('vite.config.js', `import path from 'node:path';\nfor (const t = Date.now(); Date.now() - t < 60;);   // (time for the others to read ahead)\nexport default { plugins: [{ name: 'mine', config: () => ({ resolve: { alias: { theme: path.resolve('src/a.ts') } } }), resolveId: (id) => id === 'virtual:it' ? id : undefined, load: (id) => id === 'virtual:it' ? 'export default 5' : undefined, transform: (code, id) => id.endsWith('src/a.ts') ? 'import "virtual:it"; import "opt/sub";' + code : undefined }] };\n`),
    'all of it touched': () => { for (const f of Object.keys(FILES)) if (fs.existsSync(at(f))) fs.utimesSync(at(f), new Date(), new Date()); }, 'the config\'s alias': swap('vite.config.ts', 'export default { resolve: { alias: { theme: "/src/a.ts" } } };\n'), 'data': () => sub('src/data.json', '1', '2'), 'a directory renamed and back': () => { fs.renameSync(at('src/deep'), at('src/deep2')); fs.renameSync(at('src/deep2'), at('src/deep')); },
  };
}

const free = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// All an app is served as: its page, and its scripts and what they load later.
async function served(bin, dir, cache) {
  const port = await free(), at = `http://localhost:${port}`; let log = '';
  const srv = spawn(bin, ['serve', dir, '--port', String(port)], { env: { ...process.env, XDG_CACHE_HOME: cache, LOCALAPPDATA: cache, TERNTS_SERVE_JS: path.join(ROOT, 'js/serve') }, stdio: ['ignore', 'pipe', 'pipe'] });
  const gone = new Promise((r) => srv.on('exit', r)); srv.stdout.on('data', (d) => log += d); srv.stderr.on('data', (d) => log += d);
  try {
    for (let i = 0; i < 1000 && !log.includes('http://') && srv.exitCode === null; i++) await new Promise((r) => setTimeout(r, 5));
    const get = async (p) => (await fetch(at + p, { signal: AbortSignal.timeout(8000) })).text(), out = {};
    out['/'] = await get('/'); out.client = await get('/@ternts/client.js'); await Promise.all([...out['/'].matchAll(/"(\/@b\/\d+)"/g)].map(async (m) => { out[m[1]] = await get(m[1]); }));
    const later = new Set(Object.values(out).flatMap((t) => [...t.matchAll(/"import [^"]*":(\d+)/g)].map((m) => '/@c/' + m[1]))); for (const p of later) out[p] = await get(p);
    for (let i = 0; i < 100 && !/behind import/.test(log) && later.size; i++) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => setTimeout(r, 40)); out.log = log.split('\n').filter((l) => /warning|error/.test(l)).sort().join('\n'); return out;
  } catch (e) { return { failed: e.message + log }; } finally { srv.kill(); await gone; }
}

export async function runKeep({ bin }, seed = 1, steps = 0) {
  const res = new Results('keep'), tmp = fs.realpathSync(tmpdir('keep' + seed)), dir = path.join(tmp, 'app'), cache = path.join(tmp, 'cache'); let x = seed;
  const random = (n) => { x = (x * 48271) % 2147483647; return x % n; };
  for (const [f, t] of Object.entries(FILES)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
  for (const [f, to] of Object.entries(LINKS)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.symlinkSync(process.platform === 'win32' ? path.resolve(dir, path.dirname(f), to) : to, path.join(dir, f), 'junction'); }
  const all = Object.entries(changes(dir)), done = []; await served(bin, dir, cache); let used = 0, plugged = false;
  for (let k = 0; k < (steps || all.length); k++) {
    const now = steps ? Array.from({ length: 1 + random(3) }, () => all[random(all.length)]) : [all[k]]; for (const [, f] of now) f(); done.push(now.map(([n]) => n).join(' + '));
    const kept = fs.readdirSync(path.join(cache, 'ternts/libs')).length > 0, fresh = path.join(tmp, 'none' + k), [got, want] = await Promise.all([served(bin, dir, cache), served(bin, dir, fresh)]); used += kept; plugged ||= Object.values(want).some((t) => t.includes('virtual:it')); fs.rmSync(fresh, { recursive: true, force: true });
    const off = [...new Set([...Object.keys(got), ...Object.keys(want)])].filter((p) => got[p] !== want[p]);
    const bad = off.length > 0 || want.failed || !want['/@b/0']; res.check(`after ${done.at(-1)}${bad ? `: ${off.join(' ')} ${JSON.stringify(want).slice(0, 300)} got ${JSON.stringify(got[off[0]])?.slice(0, 600)}` : ''}`, !bad); if (bad) { if (steps) { console.log(done.slice(-6).join('\n')); break; } }
  }
  if (!steps && process.platform !== 'win32') {     // a start that was stopped in the middle left its turn (engine/turns.tn): the next needn't wait for it
    fs.writeFileSync(path.join(dir, 'vite.config.js'), "export default { plugins: [{ name: 'mine', transform: (t, id) => id.endsWith('a.ts') ? t + 'console.log(1234567);' : null }] };\n"); fs.rmSync(cache, { recursive: true });
    await served(bin, dir, cache); const at = path.join(cache, 'ternts/turns'), gone = spawn('true'); await new Promise((r) => gone.on('exit', r));
    const app = fs.readdirSync(path.join(cache, 'ternts/open'))[0], began = async (pid) => { fs.rmSync(cache, { recursive: true }); fs.mkdirSync(path.join(at, app), { recursive: true }); fs.writeFileSync(path.join(at, app, 'by'), pid + '.abc'); const t = Date.now(); const out = await served(bin, dir, cache); return out.failed ?? Date.now() - t; };
    const held = await began(process.pid), left = await began(gone.pid); res.check(`a turn left behind isn't waited for (${left} ms; one that is held: ${held} ms)`, left < 1200 && held > 1500);
    // another checkout is at work (it has the turn), and one file is like in no other: that one is done here at once
    const first = fs.readdirSync(path.join(cache, 'ternts/open'))[0], turn = path.join(at, `${first}-${fs.readdirSync(path.join(cache, 'ternts/open', first))[0]}`); fs.appendFileSync(path.join(dir, 'src/p/a.ts'), 'console.log("mine alone");\n'); fs.rmSync(at, { recursive: true, force: true }); fs.mkdirSync(turn, { recursive: true }); fs.writeFileSync(path.join(turn, 'by'), process.pid + '.abc');
    const t = Date.now(), out = await served(bin, dir, cache), ms = Date.now() - t, want = await served(bin, dir, path.join(tmp, 'own')); res.check(`an edit of one's own doesn't wait for another checkout (${ms} ms)`, ms < 1200 && Object.values(want).join('').includes('mine alone') && JSON.stringify(out) === JSON.stringify(want));
  }
  res.check('it had something to go by', used > 0); if (!steps) res.check(process.platform === 'win32' ? 'no plugin ran (Windows is served without them)' : 'the plugin was seen at work', plugged === (process.platform !== 'win32')); return res;
}
if (process.argv[1] === import.meta.filename) { const r = await runKeep({ bin: path.resolve(process.argv[2]) }, Number(process.argv[3] || 1), Number(process.argv[4] || 0)); console.log(`seed ${process.argv[3] || 1}: ${r.passed} passed, ${r.failed.length} failed`); process.exit(r.failed.length ? 1 : 0); }

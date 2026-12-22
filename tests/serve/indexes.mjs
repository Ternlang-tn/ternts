// Importing names from a package's index: only the files that define them load when the package has
// no side effects, the whole index otherwise; each name is what the index would give.
//   PLAYWRIGHT=dir/of/playwright-core node tests/serve/indexes.mjs TERNTS
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-indexes-')));
const put = (f, t) => { const at = path.join(P, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, t); };
const ran = (n, code) => `(globalThis.ran ??= []).push(${JSON.stringify(n)});\n${code}\n`;
const pkg = (name, sideEffects) => {
  put(`node_modules/${name}/package.json`, JSON.stringify({ name, type: 'module', main: './index.js', ...(sideEffects === undefined ? {} : { sideEffects }) }));
  put(`node_modules/${name}/index.js`, ran(`${name}/index`, `import { z } from "./z.js";
export { default as A, default as AIcon } from "./a.js";
export * from "./never.js";
export * from "./more/index.js";
export { z as zed };
export * as ns from "./ns.js";
export { "odd name" as odd } from "./odd.js";
export { default as Cjs, named as cjsNamed } from "./c.cjs";
export const own = "own", second = [1, 2].map((x) => x);
export function f() { return A2; }
const A2 = "a2";`));
  put(`node_modules/${name}/a.js`, ran(`${name}/a`, 'export default "a";'));
  put(`node_modules/${name}/never.js`, ran(`${name}/never`, 'export const never = 1; export default "wrong";'));
  put(`node_modules/${name}/more/index.js`, ran(`${name}/more`, 'export * from "./deep.js"; export { b as bee } from "./b.js";'));
  put(`node_modules/${name}/more/deep.js`, ran(`${name}/deep`, 'export let count = 0; export const add = () => { count++; }; export class Deep {}'));
  put(`node_modules/${name}/more/b.js`, ran(`${name}/b`, 'const b = "b"; export { b };'));
  put(`node_modules/${name}/z.js`, ran(`${name}/z`, 'export const z = "z";'));
  put(`node_modules/${name}/ns.js`, ran(`${name}/ns`, 'export const inNs = 1;'));
  put(`node_modules/${name}/odd.js`, ran(`${name}/odd`, 'const o = "odd"; export { o as "odd name" };'));
  put(`node_modules/${name}/c.cjs`, ran(`${name}/c`, 'module.exports = { named: "n", default: "d" };'));
};
for (const n of ['pure', 'own', 'cjs', 'space', 'forced']) pkg(n, false);
pkg('loud'); pkg('listed', ['./index.js']); pkg('named', ['index.js', '*.css']); pkg('css', ['**/*.css', './other/{x,y}.js']);
put('index.html', '<script type="module" src="/src/main.ts"></script>'); put('package.json', '{}');
put('src/main.ts', `import { A, AIcon, bee, count, add, zed, odd, Deep, type T } from "pure";
import { own, bee as ownBee } from "own";
import { Cjs, cjsNamed } from "cjs";
import * as space from "space";
import "forced"; import { A as forcedA } from "forced";
import { A as loud } from "loud"; import { A as listed } from "listed"; import { A as named } from "named"; import { A as css } from "css";
export { bee as again } from "pure";
import { late } from "./late";
const before = count; add();
(window as any).out = { pure: [A, AIcon, bee, before, count, zed, odd, new Deep() instanceof Deep], own: [own, ownBee], cjs: [Cjs, cjsNamed], space: Object.keys(space).length, forcedA, loud, listed, named, css };
(window as any).late = late;
if (import.meta.hot) import.meta.hot.accept();
`);
put('src/late.ts', 'export const late = () => 1;');
const srv = spawn(path.resolve(process.argv[2]), ['serve', P, '--port', '5297'], { env: { ...process.env, TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => { let log = ''; srv.stdout.on('data', (d) => { log += d; if (log.includes('http://')) r(); }); });
const br = await chromium.launch({ channel: 'chrome', headless: true }); let bad = 0;
const eq = (n, a, b) => { try { assert.deepStrictEqual(a, b); console.log('PASS', n); } catch { bad++; console.log('FAIL', n, JSON.stringify(a), 'want', JSON.stringify(b)); } };
try {
  const p = await br.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto('http://localhost:5297/'); await p.waitForFunction(() => window.out || document.getElementById('ternts-error'), null, { timeout: 8000 });
  const o = await p.evaluate(() => window.out), all = await p.evaluate(() => window.ran); const of = (n) => all.filter((x) => x.startsWith(n + '/')).map((x) => x.slice(n.length + 1)).sort();
  eq('each name is the right value, a changing one too', o.pure, ['a', 'a', 'b', 0, 1, 'z', 'odd', true]);
  eq('only the files that define them ran', of('pure'), ['a', 'b', 'deep', 'odd', 'z']);
  const every = ['a', 'b', 'c', 'deep', 'index', 'more', 'never', 'ns', 'odd', 'z'];
  eq('a name the index defines loads the index', [o.own, of('own')], [['own', 'b'], every]);
  eq('a CommonJS default goes through the index', [o.cjs[1], of('cjs')], ['n', every]);
  eq('import * loads the index', [o.space > 10, of('space')], [true, every]);
  eq('import "x" loads the index', [o.forcedA, of('forced')], ['a', every]);
  eq('no sideEffects field: the index', [o.loud, of('loud')], ['a', every]);
  eq('an index listed in sideEffects', [o.listed, of('listed')], ['a', every]);
  eq('... by name only', [o.named, of('named')], ['a', every]);
  eq('sideEffects that list other files', [o.css, of('css')], ['a', ['a']]);
  put('src/late.ts', 'import { bee, never } from "css";\nexport const late = () => bee + never;');
  await p.waitForFunction(() => { try { return window.late() === 'b1'; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
  eq('a save that imports more names', await p.evaluate(() => [window.late(), window.ran.filter((x) => x === 'css/b' || x === 'css/never').sort()]), ['b1', ['css/b', 'css/never']]);
} finally { await br.close(); srv.kill(); fs.rmSync(P, { recursive: true, force: true }); }
process.exitCode = bad ? 1 : 0;

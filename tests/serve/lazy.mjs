// What's behind import() is read after the server starts: pages opened before that, their Tailwind
// classes, workers, and saves.
//   PLAYWRIGHT=dir/of/playwright-core node tests/serve/lazy.mjs TERNTS NODE_MODULES(with tailwindcss 4)
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-lazy-')));
const put = (f, t) => { const at = path.join(P, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, t); };
put('package.json', '{"type":"module"}'); put('index.html', '<div id="root"></div><script type="module" src="/src/main.ts"></script>');
fs.mkdirSync(P + '/node_modules'); fs.symlinkSync(fs.realpathSync(path.join(process.argv[3], 'tailwindcss')), P + '/node_modules/tailwindcss');
const N = 3000, filler = 'export const x = [' + '{ a: 1, b: "two", c: () => null },'.repeat(150) + '];';
for (let i = 0; i < N; i++) put(`src/fill/f${i}.ts`, filler);
put('src/many.ts', Array.from({ length: N }, (_, i) => `export const l${i} = () => import("./fill/f${i}");`).join('\n'));
put('src/main.css', '@import "tailwindcss";');
put('src/main.ts', `import "./main.css"; import "./many"; const root = document.getElementById("root")!; root.innerHTML = '<p id="a" class="w-[111px]">a</p>';
(window as any).go = async () => { const m = await import("./page"); await m.show(root); }; (window as any).out = 1;`);
put('src/page.ts', `import { deep } from "./deep"; export const show = async (root: HTMLElement) => { root.innerHTML = '<p id="b" class="w-[222px]">b</p>' + deep; (await import("./inner")).inner(root); };`);
put('src/deep.ts', `export const deep = '<p id="c" class="w-[333px]">c</p>';`);
put('src/inner.ts', `export const inner = (root: HTMLElement) => { root.insertAdjacentHTML("beforeend", '<p id="d" class="w-[444px]">d</p>');
  const w = new Worker(new URL("./w.ts", import.meta.url), { type: "module" }); w.onmessage = (e) => { (window as any).worker = e.data; }; };`);
put('src/w.ts', 'import { word } from "./word"; postMessage(word);'); put('src/word.ts', 'export const word = "from the worker";');
const br = await chromium.launch({ channel: 'chrome', headless: true }); let bad = 0;
const eq = (n, a, b) => { try { assert.deepStrictEqual(a, b); console.log('PASS', n); } catch { bad++; console.log('FAIL', n, JSON.stringify(a), 'want', JSON.stringify(b)); } };
const start = async () => { let log = ''; const srv = spawn(path.resolve(process.argv[2]), ['serve', P, '--port', '5299'], { env: { ...process.env, TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.on('data', (d) => { log += d; if (log.includes('http://')) r(); })); return { srv, log: () => log }; };
const stop = (s) => new Promise((r) => { s.srv.on('exit', r); s.srv.kill(); });
const width = (p, id) => p.waitForFunction((i) => { const e = document.getElementById(i); return e && getComputedStyle(e).width; }, id, { timeout: 8000 }).then((h) => h.jsonValue());
const settled = async (p, id, w) => { for (let i = 0; i < 60; i++) { if (await width(p, id) === w) return w; await p.waitForTimeout(50); } return width(p, id); };
let s = await start();
try {
  const p = await br.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto('http://localhost:5299/'); await p.waitForFunction(() => window.out); eq('the opened page is styled', await settled(p, 'a', '111px'), '111px');
  const early = !s.log().includes('behind import()'); await p.evaluate(() => window.go());
  eq('a page opened while the rest is being read', [early, await settled(p, 'b', '222px'), await settled(p, 'c', '333px'), await settled(p, 'd', '444px')], [true, '222px', '333px', '444px']);
  await p.waitForFunction(() => window.worker, null, { timeout: 8000 }); eq('and its worker', await p.evaluate(() => window.worker), 'from the worker');
  for (let i = 0; i < 200 && !s.log().includes('behind import()'); i++) await p.waitForTimeout(50); eq('all of it is read', +/and (\d+) more/.exec(s.log())[1] >= N, true);
  put('src/deep.ts', `export const deep = '<p id="c" class="w-[555px]">c</p>'; export const other = 1;`); await p.waitForTimeout(600);
  await p.reload(); await p.waitForFunction(() => window.out); await p.evaluate(() => window.go()); eq('saving a file of a page behind import()', await settled(p, 'c', '555px'), '555px');
  await stop(s); s = await start(); const q = await br.newPage(); await q.goto('http://localhost:5299/'); await q.waitForFunction(() => window.out);   // (the socket may open after the CSS has changed)
  for (let i = 0; i < 200 && !s.log().includes('behind import()'); i++) await q.waitForTimeout(50); await q.evaluate(() => window.go()); eq('CSS that changed before the page was connected', [await settled(q, 'b', '222px'), await settled(q, 'd', '444px')], ['222px', '444px']);
} catch (e) { bad++; console.log('FAIL', e.message); } finally { await br.close(); s.srv.kill(); fs.rmSync(P, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);

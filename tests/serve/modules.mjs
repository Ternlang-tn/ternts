// CommonJS packages in a "type": "module" app, and top-level await: what runs, in which order.
//   PLAYWRIGHT=dir/of/playwright-core node tests/serve/modules.mjs TERNTS
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-modules-')));
const put = (f, t) => { const at = path.join(P, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, t); };
const ran = (n) => `((globalThis as any).ran ??= []).push(${JSON.stringify(n)});\n`;
put('package.json', '{"type":"module"}'); put('index.html', '<script type="module" src="/src/first.ts"></script><script type="module" src="/src/main.ts"></script><script type="module" src="/src/last.ts"></script>');
put('node_modules/old/package.json', '{"name":"old","main":"i.js"}');
put('node_modules/old/i.js', 'Object.defineProperty(exports, "__esModule", { value: true }); exports.default = "chart"; exports.other = 1;');
put('node_modules/plain/package.json', '{"name":"plain","main":"i.js"}'); put('node_modules/plain/i.js', 'module.exports = { a: 1 };');
put('node_modules/newer/package.json', '{"name":"newer","type":"module","main":"i.js"}'); put('node_modules/newer/i.js', 'import old from "old"; export const seen = typeof old + ":" + old.default;');
put('src/first.ts', ran('first') + 'export {};');
put('src/last.ts', ran('last') + '(window as any).last = true; export {};');
put('src/slow.ts', `import "./before";\n${ran('slow starts')}export const v = await new Promise<number>((r) => setTimeout(() => r(42), 60));\nexport let tried = "";\ntry { await Promise.reject(new Error("no")); } catch (e) { tried = (e as Error).message; }\nfor await (const x of [Promise.resolve("x")]) tried += x;\nconst inner = async () => { await null; return 1; };\nconst short = async (x: any) => await x, two = [async () => (await null, 1), await 2];\nif (two[1] !== 2) throw 1; else { await short(1); }\nclass C { static async m() { for (const x of [1]) { if (x) { await x; } } } } await C.m();\n${ran('slow ends')}export default inner;`);
put('src/before.ts', ran('before') + 'export {};'); put('src/after.ts', ran('after') + 'import { up } from "./up"; export const back = () => up;');
put('src/up.ts', `import { v } from "./slow";\nimport "./after";\n${ran('up')}export const up = v + 1;`);
put('src/lazy.ts', 'import { v } from "./slow2"; export default "lazy " + v;'); put('src/slow2.ts', 'export const v = await Promise.resolve("two");');
put('src/main.ts', `import old, { other } from "old"; import * as star from "old"; import plain from "plain"; import { seen } from "newer";
import { up } from "./up"; import { tried } from "./slow"; import { back } from "./after";
const own = (k: string) => { const got: string[] = []; const require = (x: string) => { got.push(x); }; require("not a module"); return got.length + k; };
${ran('main')}const im = await import("old"), pl = await import("plain"), lazy = await import("./lazy");
(window as any).out = { old, other, star: star.default, plain: plain.a, seen, im: im.default, pl: [pl.default.a, pl.a], up, back: back(), tried, lazy: lazy.default, own: own("!") };`);
const srv = spawn(path.resolve(process.argv[2]), ['serve', P, '--port', '5298'], { env: { ...process.env, TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') }, stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; srv.stderr.on('data', (d) => log += d);
await new Promise((r) => { srv.stdout.on('data', (d) => { log += d; if (log.includes('http://')) r(); }); });
const br = await chromium.launch({ channel: 'chrome', headless: true }); let bad = 0;
const eq = (n, a, b) => { try { assert.deepStrictEqual(a, b); console.log('PASS', n); } catch { bad++; console.log('FAIL', n, JSON.stringify(a), 'want', JSON.stringify(b)); } };
try {
  const p = await br.newPage(); p.on('pageerror', (e) => console.log('pageerror', e.message));
  const open = async () => { await p.goto('http://localhost:5298/'); await p.waitForFunction(() => (window.out && window.last) || document.getElementById('ternts-error'), null, { timeout: 8000 }); };
  await open(); const o = await p.evaluate(() => window.out);
  eq('an app that is "type": "module" imports CommonJS as Vite does', [o.old, o.other, o.star, o.im, o.plain, o.pl], ['chart', 1, 'chart', 'chart', 1, [1, 1]]);
  eq("a package that is follows Node's rules", o.seen, 'object:chart');
  eq('top-level await: what imports it waits', [o.up, o.back, o.tried], [43, 43, 'nox']);
  eq('top-level await behind import()', o.lazy, 'lazy two');
  eq('a function of its own called require', [o.own, /not a module/.test(log)], ['1!', false]);
  eq('in order', await p.evaluate(() => window.ran), ['first', 'before', 'slow starts', 'slow ends', 'after', 'up', 'main', 'last']);
  await p.evaluate(() => { window.out = undefined; }); put('src/slow2.ts', 'export const v = await Promise.resolve("three");');
  await p.waitForFunction(() => window.out?.lazy === 'lazy three', null, { timeout: 5000 }).then(() => eq('saving one that waits', 1, 1), () => eq('saving one that waits', 0, 1));
  put('src/slow.ts', 'throw new Error("boom " + await 1); export const v = 1, tried = "";'); await p.waitForFunction(() => /boom 1/.test(document.getElementById('ternts-error')?.textContent), null, { timeout: 5000 }).then(() => eq('an error after an await is shown', 1, 1), () => eq('an error after an await is shown', 0, 1));
} catch (e) { bad++; console.log('FAIL', e.message); } finally { await br.close(); srv.kill(); fs.rmSync(P, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);

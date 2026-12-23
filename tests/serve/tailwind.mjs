// Tailwind in the dev server: styles, and edits that bring new classes, in Chrome.
//   PLAYWRIGHT=.../playwright-core node tests/serve/tailwind.mjs path/to/ternts NODE_MODULES
// (NODE_MODULES has react, react-dom and tailwindcss 4)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(path.resolve(process.env.PLAYWRIGHT || 'playwright-core'));
const [bin, nm] = process.argv.slice(2).map((p) => path.resolve(p));
const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'twserve-')));
const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); };
fs.symlinkSync(nm, path.join(d, 'node_modules'));
put('index.html', '<!doctype html><body class="p-2"><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>');
put('vite.config.ts', "import { defineConfig } from 'vite'; import tailwindcss from '@tailwindcss/vite'; export default defineConfig({ plugins: [tailwindcss()] });");
put('src/main.tsx', "import { createRoot } from 'react-dom/client'; import './styles/index.css'; import App from './App'; createRoot(document.getElementById('root')!).render(<App />);");
const app = (cls) => `import { useState } from 'react'; export default function App() { const [n, set] = useState(0); return <button id="b" className="${cls}" onClick={() => set(n + 1)}>{n}</button>; }`;
put('src/App.tsx', app('w-40 bg-brand hover:opacity-50 md:h-12'));
put('src/styles/index.css', "@import 'tailwindcss'; @import './theme.css'; @import '@look/more.css'; @source '../../content'; .card { @apply p-3 font-bold; }");
put('src/styles/theme.css', '@theme { --color-brand: rgb(1 2 3); }');
put('tsconfig.json', '{"compilerOptions":{"paths":{"@look/*":["./look/*"]}}}'); put('look/more.css', '.more { width: 77px; }');
put('content/post.md', 'has `mt-[13px]` in it');
let out = ''; const srv = spawn(bin, ['serve', d, '--port', '5341'], { env: { ...process.env, TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') } }); srv.stdout.on('data', (x) => out += x); srv.stderr.on('data', (x) => out += x);
const b = await chromium.launch({ channel: 'chrome', headless: true }); const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
let bad = 0; const is = (n, a, w) => { const ok = JSON.stringify(a) === JSON.stringify(w); if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : `: ${JSON.stringify(a)}, wanted ${JSON.stringify(w)}`}`); };
const css = (k, sel = '#b') => p.evaluate(([s, k]) => getComputedStyle(document.querySelector(s))[k], [sel, k]);
const until = async (f, w) => { for (let i = 0; i < 60; i++) { const v = await f().catch(() => null); if (JSON.stringify(v) === JSON.stringify(w)) return v; await p.waitForTimeout(50); } return f().catch((e) => String(e)); };
try {
  for (let i = 0; i < 60 && !out.includes('http://'); i++) await new Promise((r) => setTimeout(r, 50));
  await p.goto('http://localhost:5341/'); await p.waitForSelector('#b');
  is('a theme colour from an imported file', await css('backgroundColor'), 'rgb(1, 2, 3)');
  is('spacing, and a breakpoint', [await css('width'), await css('height')], ['160px', '48px']);
  is('a class in index.html', await css('paddingLeft', 'body'), '8px');
  is('@source and @apply', await p.evaluate(() => { const e = document.createElement('i'); e.className = 'card mt-[13px]'; document.body.append(e); const s = getComputedStyle(e); return [s.marginTop, s.paddingTop, s.fontWeight]; }), ['13px', '12px', '700']);
  is('a stylesheet by tsconfig paths', await p.evaluate(() => { const e = document.createElement('p'); e.className = 'more'; document.body.append(e); return getComputedStyle(e).width; }), '77px');
  await p.click('#b'); await p.click('#b');
  put('src/App.tsx', app('w-52 bg-brand/50 rotate-3'));
  is('an edit brings new classes', await until(() => css('width'), '208px'), '208px');
  is('and one that needs @property', await until(() => css('rotate'), '3deg'), '3deg');
  is('state is kept', await p.textContent('#b'), '2');
  put('src/styles/theme.css', '@theme { --color-brand: rgb(9 9 9); --spacing: 5px; }');
  is('an edit of the imported theme', await until(() => css('width'), '260px'), '260px');
  put('src/styles/theme.css', '@theme { --color-brand: rgb(9 9 9); --color-late: rgb(7 7 7); }'); put('src/App.tsx', app('bg-late'));
  is('a new theme colour and its class', await until(() => css('backgroundColor'), 'rgb(7, 7, 7)'), 'rgb(7, 7, 7)');
  put('content/new.md', 'and `pt-[17px]`'); put('content/post.md', 'now `mt-[19px]`');
  is('new classes under @source', await until(() => p.evaluate(() => { const e = document.createElement('i'); e.className = 'mt-[19px] pt-[17px]'; document.body.append(e); const s = getComputedStyle(e), r = [s.marginTop, s.paddingTop]; e.remove(); return r; }), ['19px', '17px']), ['19px', '17px']);
  is('state is still kept', await p.textContent('#b'), '2');
  put('src/styles/index.css', "@import 'tailwindcss'; .card { @apply nope-3; }");
  is('a wrong @apply is shown', (await until(() => p.evaluate(() => /nope-3/.test(document.querySelector('#ternts-error')?.textContent || document.querySelector('ternts-error')?.shadowRoot?.textContent || '')), true)), true);
} finally { await b.close(); srv.kill(); fs.rmSync(d, { recursive: true, force: true }); }
if (bad) console.log(out); process.exit(bad ? 1 : 0);

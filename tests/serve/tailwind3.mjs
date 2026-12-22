// Tailwind v3 in the dev server: its config, a plugin from npm, and edits, in Chrome.
//   PLAYWRIGHT=.../playwright-core node tests/serve/tailwind3.mjs path/to/ternts NODE_MODULES
// (NODE_MODULES has react, react-dom, tailwindcss 3 and tailwindcss-animate)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(path.resolve(process.env.PLAYWRIGHT || 'playwright-core'));
const [bin, nm] = process.argv.slice(2).map((p) => path.resolve(p));
const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tw3serve-')));
const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); };
fs.symlinkSync(nm, path.join(d, 'node_modules'));
put('package.json', '{"type":"module"}');
put('index.html', '<!doctype html><html class="dark"><body class="p-2"><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>');
put('postcss.config.js', 'export default { plugins: { tailwindcss: {}, autoprefixer: {} } }');
put('src/main.tsx', "import { createRoot } from 'react-dom/client'; import './styles/index.css'; import App from './App'; createRoot(document.getElementById('root')!).render(<App />);");
const app = (cls) => `import { useState } from 'react'; export default function App() { const [n, set] = useState(0); return <button id="b" className="${cls}" onClick={() => set(n + 1)}>{n}</button>; }`;
const config = (brand, wide) => `import defaults from 'tailwindcss/defaultTheme'; import { side } from './src/theme';
export default { darkMode: ['class'], content: ['./index.html', './src/**/*.tsx'], theme: { extend: { colors: { brand: '${brand}', own: 'hsl(var(--own))' }, width: { side, wide: '${wide}' }, screens: { ...defaults.screens, tiny: '10px' } } }, plugins: [require('tailwindcss-animate')] }`;
put('src/theme.ts', "export const side: string = '123px';");
put('tailwind.config.ts', config('#010203', '300px'));
put('src/App.tsx', app('w-side bg-brand dark:text-own md:h-12 tiny:mt-[13px] animate-in fade-in duration-700'));
put('src/styles/index.css', '@tailwind base; @tailwind components; @tailwind utilities; @layer base { :root { --own: 0 100% 50%; } } @layer components { .card { @apply p-3 font-bold hover:p-1; } }');
let out = ''; const srv = spawn(bin, ['serve', d, '--port', '5342'], { env: { ...process.env, TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') } }); srv.stdout.on('data', (x) => out += x); srv.stderr.on('data', (x) => out += x);
const b = await chromium.launch({ channel: 'chrome', headless: true }); const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
let bad = 0; const is = (n, a, w) => { const ok = JSON.stringify(a) === JSON.stringify(w); if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : `: ${JSON.stringify(a)}, wanted ${JSON.stringify(w)}`}`); };
const css = (k, sel = '#b') => p.evaluate(([s, k]) => getComputedStyle(document.querySelector(s))[k], [sel, k]);
const until = async (f, w) => { for (let i = 0; i < 60; i++) { const v = await f().catch(() => null); if (JSON.stringify(v) === JSON.stringify(w)) return v; await p.waitForTimeout(50); } return f().catch((e) => String(e)); };
try {
  for (let i = 0; i < 60 && !out.includes('http://'); i++) await new Promise((r) => setTimeout(r, 50));
  await p.goto('http://localhost:5342/'); await p.waitForSelector('#b');
  is('a colour of the config', await css('backgroundColor'), 'rgb(1, 2, 3)');
  is('a value the config imports, and breakpoints', [await css('width'), await css('height'), await css('marginTop')], ['123px', '48px', '13px']);
  is('dark: with a variable from @layer base', await css('color'), 'rgb(255, 0, 0)');
  is('tailwindcss-animate', [await css('animationName'), await css('animationDuration')], ['enter', '0.7s']);
  is('preflight, and a class in index.html', [await css('borderTopWidth'), await css('paddingLeft', 'body')], ['0px', '8px']);
  await p.click('#b'); await p.click('#b');
  put('src/App.tsx', app('w-52 bg-brand/50 card'));
  is('an edit brings new classes', await until(() => css('width'), '208px'), '208px');
  is('@layer and @apply', [await css('fontWeight'), await css('backgroundColor')], ['700', 'rgba(1, 2, 3, 0.5)']);
  put('src/App.tsx', app('w-wide bg-brand')); await until(() => css('width'), '300px');
  put('tailwind.config.ts', config('#040506', '310px'));
  is('an edit of the config', await until(() => css('width'), '310px'), '310px');
  is('state is kept', await p.textContent('#b'), '2');
  put('src/App.tsx', app('w-side')); await until(() => css('width'), '123px'); put('src/theme.ts', "export const side: string = '124px';");
  is('an edit of what the config imports', await until(() => css('width'), '124px'), '124px');
  put('src/styles/index.css', '@tailwind base; @tailwind utilities; .card { @apply nope-3; }');
  is('a wrong @apply is shown', (await until(() => p.evaluate(() => /nope-3/.test(document.querySelector('#ternts-error')?.textContent || document.querySelector('ternts-error')?.shadowRoot?.textContent || '')), true)), true);
} finally { await b.close(); srv.kill(); fs.rmSync(d, { recursive: true, force: true }); }
if (bad) console.log(out); process.exit(bad ? 1 : 0);

// hot.mjs BIN NODE_MODULES [PLAYWRIGHT_PACKAGE_JSON]: hot updates of `ternts serve` in real Chrome. For every way to write a component:
// a changed text keeps its state, changed hooks start again, the page never reloads and React never complains.
// NODE_MODULES has react and react-dom; playwright-core comes from there too, or from beside the package.json given.
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
import os from 'node:os'; import net from 'node:net';
const [,, BIN, MODULES, FROM] = process.argv, dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hot-'))), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => r(String(n))); }); });
fs.mkdirSync(dir + '/src'); fs.symlinkSync(path.resolve(MODULES), dir + '/node_modules'); fs.writeFileSync(dir + '/package.json', '{"name":"hot","type":"module"}');
fs.writeFileSync(dir + '/index.html', '<!doctype html><html><body><div id="r"></div><script type="module" src="/src/main.tsx"></script></body></html>');
fs.writeFileSync(dir + '/src/main.tsx', "import { createRoot } from 'react-dom/client';\nimport App from './App';\ncreateRoot(document.getElementById('r')!).render(<App />);\n");
const { chromium } = createRequire(FROM ? path.resolve(FROM) : path.resolve(MODULES, 'x.js'))('playwright-core');
const I = "import { useState, useRef, memo, forwardRef } from 'react';\n", R = ' const r = useRef(1); if (!r) return null;';
const body = (t, x = '') => `{ const [n, set] = useState(0);${x} return <b onClick={() => set(n + 1)}>${t}{n}</b> }`;
const forms = { 'function': (b) => `export default function App() ${b}`, 'const': (b) => `const App = () => ${b}; export default App;`, 'default arrow': (b) => `export default () => ${b}`, 'default function': (b) => `export default function () ${b}`,
  'default memo': (b) => `export default memo(() => ${b});`, 'default memo(forwardRef)': (b) => `export default memo(forwardRef((p, ref) => ${b}));`, 'named memo': (b) => `export const View = memo(() => ${b}); export default View;`, 'memo of a function': (b) => `function Inner() ${b}\nexport default memo(Inner);`,
  'inner': (b) => `const In = () => ${b}; export default function App() { return <i><In/></i> }`, 'own hook': (b) => `function useIt() { const [n, set] = useState(0);${b.includes('useRef') ? ' useRef(2);' : ''} return [n, set] as const }\nexport default memo(() => { const [n, set] = useIt(); return <b onClick={() => set(n + 1)}>${b.includes('>z') ? 'z' : 'a'}{n}</b> });` };
const f = dir + '/src/App.tsx'; fs.writeFileSync(f, I + forms.function(body('a')));
const p = spawn(BIN, ['serve', dir, '--port', port], { env: { ...process.env, HOME: dir + '/home' }, stdio: 'ignore' }); let bad = 0, browser; setTimeout(() => { console.log('TOO LONG'); p.kill(); process.exit(1); }, 55000).unref();
try { for (;;) { try { await fetch(`http://localhost:${port}/`); break; } catch { await sleep(10); } }
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const [name, form] of Object.entries(forms)) for (const [what, x, want] of [['text', '', 'z1'], ['hooks', R, 'z0']]) {
    fs.writeFileSync(f, I + form(body('a'))); await sleep(60);
    const page = await browser.newPage(), errs = []; page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text().slice(0, 90)); }); page.on('pageerror', (e) => errs.push(e.message.slice(0, 90)));
    await page.goto(`http://localhost:${port}/`); await page.waitForSelector('b'); await sleep(60); await page.click('b'); let loads = 0; page.on('load', () => loads++);
    fs.writeFileSync(f, I + form(body('z', x))); await page.waitForFunction(() => document.querySelector('b')?.textContent.startsWith('z'), null, { timeout: 3000 }).catch(() => errs.push('no update')); await sleep(30);
    const got = await page.textContent('b'), ok = got === want && !errs.length && !loads; if (!ok) bad++; console.log(ok ? 'ok  ' : 'BAD ', name.padEnd(26), what.padEnd(6), got, loads ? 'RELOADED' : '', errs[0] || ''); await page.close(); }
} finally { await browser?.close(); p.kill(); } console.log(bad ? bad + ' bad' : 'all right'); process.exit(bad ? 1 : 0);

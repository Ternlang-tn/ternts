// Fast Refresh of default exports without a name, in Chrome: state stays when the markup changes, and starts afresh when
// the hooks do (React complains otherwise). A bare function without a name could be anything, so that page is loaded again,
// as with Vite.
//   PLAYWRIGHT=dir/of/playwright node tests/serve/hooks.mjs TERNTS NODE_MODULES
// NODE_MODULES has react and react-dom.
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const [bin, modules] = process.argv.slice(2), P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-hooks-')));
const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(P, f)), { recursive: true }); fs.writeFileSync(path.join(P, f), t); };
const body = (id, hooks, text) => `{ ${hooks} return <button id="${id}" onClick={() => set(n + 1)}>${text} {n}</button>; }`;
const ONE = 'const [n, set] = useState(0);', MORE = "const [m] = useState('x'); const [n, set] = useState(0); useEffect(() => { void m; }, [m]);", OWN = 'const [n, set] = useOwn();';
const HEAD = "import { forwardRef, memo, useEffect, useState } from 'react';\nimport { useOwn } from '../own';\nvoid useEffect; void useOwn; void memo; void forwardRef; void useState;\n";
const FORMS = {
  arrow: (b) => `export default () => ${b};\n`, memo: (b) => `export default memo(() => ${b});\n`, func: (b) => `export default function () ${b}\n`,
  both: (b) => `export default memo(forwardRef((_p: object, _ref) => ${b}));\n`, named: (b) => `export default function Named() ${b}\n`, apart: (b) => `const Apart = () => ${b};\nexport default memo(Apart);\n`,
};
const file = (k, hooks, text) => put(`src/c/${k}.tsx`, HEAD + FORMS[k](body(k, hooks, text)));
const own = (more) => put('src/own.ts', `import { useState } from 'react';\nexport function useOwn(): [number, (n: number) => void] { ${more} return useState(0); }\n`);
put('package.json', '{"name":"hooks"}'); put('tsconfig.json', '{"compilerOptions":{"jsx":"react-jsx","target":"esnext","module":"esnext"}}'); put('index.html', '<div id="root"></div><script type="module" src="/src/main.tsx"></script>');
own(''); for (const k in FORMS) file(k, ONE, 'a');
put('src/main.tsx', `import { createRoot } from 'react-dom/client';\n${Object.keys(FORMS).map((k, i) => `import C${i} from './c/${k}';`).join('\n')}\ncreateRoot(document.getElementById('root')!).render(<>${Object.keys(FORMS).map((_, i) => `<C${i} />`).join('')}</>);\n`);
fs.symlinkSync(path.resolve(modules), path.join(P, 'node_modules'));
const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const srv = spawn(path.resolve(bin), ['serve', P, '--port', String(port)], { env: { ...process.env, XDG_CACHE_HOME: path.join(P, '.cache'), TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => { let log = ''; srv.stdout.on('data', (d) => { log += d; if (log.includes('http://')) r(); }); });
let bad = 0; const said = [];
const br = await chromium.launch(process.env.CHROME ? { channel: process.env.CHROME } : {}), p = await br.newPage();
p.on('pageerror', (e) => said.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && said.push(m.text()));
const shows = async (id, want) => p.waitForFunction(([i, w]) => document.getElementById(i)?.textContent === w, [id, want], { timeout: 4000 }).then(() => '', async () => `${await p.textContent('#' + id, { timeout: 500 }).catch(() => 'nothing')}, not ${want}`);
const check = async (name, id, want) => { const wrong = await shows(id, want) || said.splice(0).join(' | ').slice(0, 300); console.log(wrong ? 'FAIL' : 'PASS', name, wrong); if (wrong) bad++; };
try {
  await p.goto(`http://localhost:${port}/`);
  for (const k in FORMS) {
    await shows(k, 'a 0'); await p.click('#' + k); await check(`${k}: starts`, k, 'a 1');
    const bare = k === 'arrow' || k === 'func';
    file(k, ONE, 'b'); await check(`${k}: other markup, ${bare ? 'loaded again' : 'state stays'}`, k, bare ? 'b 0' : 'b 1');
    file(k, MORE, 'c'); await check(`${k}: another hook, starts afresh`, k, 'c 0');
    file(k, OWN, 'd'); await check(`${k}: a hook of the app's own`, k, 'd 0');
    await p.click('#' + k); await check(`${k}: is alive`, k, 'd 1');
  }
  own('useState(1);'); for (const k in FORMS) await check(`${k}: that hook calls another`, k, 'd 0');
} finally { await br.close(); srv.kill(); fs.rmSync(P, { recursive: true, force: true }); }
process.exitCode = bad ? 1 : 0;

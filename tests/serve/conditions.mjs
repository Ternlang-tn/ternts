// resolve.conditions: which file of a package's "exports" is served, as Vite 5 and Vite 6+ choose it.
//   node tests/serve/conditions.mjs TERNTS          (no browser needed)
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-conditions-')));
const put = (f, t) => { const at = path.join(P, f); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, t); };
put('package.json', '{"type":"module"}'); put('index.html', '<script type="module" src="/main.ts"></script>');
put('main.ts', 'import "own"; import "web"; import "own/deep/x"; import "#inner";');
const js = (name) => `console.log("GOT ${name}");`;
put('node_modules/own/package.json', '{"name":"own","exports":{".":{"my-source":"./source.ts","default":"./built.js"},"./deep/*":{"my-source":"./deep/*.ts","default":"./deep/*.js"}}}');
put('node_modules/own/source.ts', js('own source')); put('node_modules/own/built.js', js('own built'));
put('node_modules/own/deep/x.ts', js('deep source')); put('node_modules/own/deep/x.js', js('deep built'));
put('node_modules/web/package.json', '{"name":"web","exports":{"browser":"./browser.js","development":"./dev.js","default":"./other.js"}}');
for (const n of ['browser', 'dev', 'other']) put(`node_modules/web/${n}.js`, js('web ' + n));
put('package.json', '{"type":"module","imports":{"#inner":{"my-source":"./inner-source.ts","default":"./inner.ts"}}}');
put('inner.ts', js('inner built')); put('inner-source.ts', js('inner source'));
let bad = 0, port = 5287;
async function served(vite, config) {
  if (vite) put('node_modules/vite/package.json', `{"name":"vite","version":"${vite}"}`); else fs.rmSync(path.join(P, 'node_modules/vite'), { recursive: true, force: true });
  put('vite.config.ts', config);
  const url = `http://localhost:${++port}`;
  const srv = spawn(path.resolve(process.argv[2]), ['serve', P, '--port', String(port)], { env: { ...process.env, HOME: path.join(P, 'home'), TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    let log = '';
    await new Promise((ok, no) => { srv.stderr.on('data', (d) => log += d); srv.stdout.on('data', (d) => { log += d; if (log.includes('http://')) ok(); }); srv.on('exit', () => no(new Error(log))); });
    const html = await (await fetch(url)).text();
    let all = '';
    for (const [, src] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) all += await (await fetch(url + src)).text();
    return [...new Set([...all.matchAll(/GOT ([a-z ]+)/g)].map((m) => m[1]))].sort().join(', ');
  } finally { srv.kill(); }
}
const is = (name, got, want) => { if (got === want) console.log('PASS', name); else { bad++; console.log('FAIL', name, '\n  got ', got, '\n  want', want); } };
const none = 'export default {}', mine = 'export default { resolve: { conditions: ["my-source"] } }';
const spread = 'import { defineConfig, defaultClientConditions } from "vite"; export default defineConfig({ resolve: { conditions: ["my-source", ...defaultClientConditions] } })';
try {
  is('without any', await served('7.1.0', none), 'deep built, inner built, own built, web browser');
  is("Vite 5: on top of the usual ones", await served('5.4.21', mine), 'deep source, inner source, own source, web browser');
  is("Vite 6+: instead of the usual ones", await served('7.1.0', mine), 'deep source, inner source, own source, web other');
  is('Vite 6+: with defaultClientConditions', await served('7.1.0', spread), 'deep source, inner source, own source, web browser');
  is('taken away again (nothing remembered)', await served('7.1.0', none), 'deep built, inner built, own built, web browser');
} finally { fs.rmSync(P, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);

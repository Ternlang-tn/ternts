// The dev server on tests/serve/app, in Chrome: every Vite setting and built-in plugin it uses.
//   PLAYWRIGHT=dir/of/playwright-core node tests/serve/run.mjs TERNTS NODE_MODULES
// NODE_MODULES has react and react-dom. Ports 5298 and 5299 must be free.
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const here = import.meta.dirname, [bin, modules] = process.argv.slice(2);
const P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-serve-')));
fs.cpSync(path.join(here, 'app'), P, { recursive: true });
fs.symlinkSync(path.resolve(modules), path.join(P, 'node_modules'));
const pkg = path.join(P, 'src/node_modules/swapped'); fs.mkdirSync(pkg, { recursive: true }); // a package with files for browsers
for (const [f, t] of Object.entries({ 'package.json': '{"main":"./node.js","browser":{"./node.js":"./web.js","other":"./other.js"}}', 'node.js': 'throw Error("the Node file")', 'web.js': 'module.exports=[require("./node.js")===module.exports,require("other")]', 'other.js': 'module.exports="other"' })) fs.writeFileSync(path.join(pkg, f), t);
const srv = spawn(path.resolve(bin), ['serve', P], { env: { ...process.env, TERNTS_SERVE_JS: path.join(here, '../../js/serve') }, stdio: ['ignore', 'pipe', 'inherit'] });
let log = ''; await new Promise((r) => srv.stdout.on('data', (d) => { log += d; if (log.includes('http://')) r(); }));
const api=http.createServer((q,r)=>{let b='';q.on('data',d=>b+=d).on('end',()=>{r.setHeader('content-type','application/json');r.end(JSON.stringify({u:q.url,m:q.method,b,h:q.headers.host}))})}).listen(5298,'127.0.0.1');
const br=await chromium.launch({channel:'chrome',headless:true}); const p=await br.newPage(); p.on('pageerror',e=>console.log('pageerror',e.message)); p.on('console',m=>m.type()==='error'&&console.log('console',m.text()));
let bad=0; const eq=(n,a,b)=>{try{assert.deepStrictEqual(a,b);console.log('PASS',n)}catch{bad++;console.log('FAIL',n,JSON.stringify(a),'want',JSON.stringify(b))}};
try{
await p.goto('http://localhost:5299/'); await p.waitForFunction(()=>window.out?.done||window.out?.fail||document.getElementById('ternts-error'),null,{timeout:8000}).catch(()=>{});
const o=await p.evaluate(()=>({...window.out,err:document.getElementById('ternts-error')?.textContent})); if(o.err||o.fail)console.log('ERR',o.err,o.fail);
eq('base redirect',new URL(p.url()).pathname,'/sub/'); eq('title',await p.title(),'Hi there'); eq('ejs',await p.textContent('#ejs'),'dev ejs');
eq('alias',o.alias,'hihi'); eq('a package\'s "browser" files',o.swapped,[true,"other"]); eq('raw',o.text,'# note\n'); eq('inline css',o.css,'.q{color:red}\n'); eq('svg url',/^\/@a\/\d+\/icon\.svg$/.test(o.url),true);
eq('glob lazy',o.lazy,['./pages/a.tsx','./pages/b.tsx','./pages/deep/c.tsx']); eq('glob eager',o.eager,{'./pages/a.tsx':'a','./pages/b.tsx':'b'}); eq('glob raw',o.raws,{'/src/note.md':'# note\n'}); eq('glob page',o.page,'deep/c');
eq('define',o.define,['1.2.3',7,'plug','react/index.js']); eq('env',o.env,{DEV:true,PROD:false,SSR:false,MODE:'development',BASE_URL:'/sub/',VITE_TITLE:'Hi there',APP_KEY:'k1'});
eq('worker',o.worker,10); eq('proxy',o.api,{u:'/api/x?y=1',m:'POST',b:'abc',h:o.api?.h}); eq('proxy rewrite',o.re,{u:'/new/z',m:'GET',b:'',h:'127.0.0.1:5298'});
eq('svg component',await p.evaluate(()=>{const s=document.getElementById('ic');return [s.getAttribute('width'),s.getAttribute('class'),s.getAttribute('stroke-width'),s.style.fill,s.querySelector('path').getBBox().width,s.namespaceURI,!!document.getElementById('ic2')]}),['40','x','2','red',8,'http://www.w3.org/2000/svg',true]);
eq('scss additionalData',await p.evaluate(()=>getComputedStyle(document.getElementById('b')).color),'rgb(1, 2, 3)'); eq('pwa hook',await p.textContent('#b'),'false');
fs.writeFileSync(P+'/src/pages/new.tsx','export const title="new";'); const ok=await p.waitForFunction(()=>window.out?.lazy?.includes('./pages/new.tsx'),null,{timeout:4000}).then(()=>true,()=>false); eq('new glob file appears',ok,true);
eq('stylesheets linked in index.html',await p.evaluate(()=>{const s=getComputedStyle(document.getElementById('ejs'));return [s.color,s.fontSize]}),['rgb(4, 5, 6)','21px']);
const at=async(u)=>{const r=await fetch('http://localhost:5299/sub/'+u);return r.status===200&&!/html/.test(r.headers.get('content-type'))?(await r.text()).trim():r.status};
fs.writeFileSync(P+'/.env.local','SECRET=1');fs.writeFileSync(P+'/a.pem','key'); eq('files beside index.html, but no hidden ones or keys',[await at('beside.txt'),await at('.env.local'),await at('a.pem'),await at('..%2f..%2fetc/passwd.txt'),await at('vite.config.ts')],['beside',404,404,404,404]);
eq('unknown plugin named',/vite-plugin-odd/.test(log),true);
}finally{await br.close();api.close();srv.kill();fs.rmSync(P,{recursive:true,force:true})} process.exitCode=bad?1:0;

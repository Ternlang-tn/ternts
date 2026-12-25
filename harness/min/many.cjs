// many.cjs FLAGS DIR MAX: every .js/.mjs/.cjs below DIR minified; does it still parse?
const fs=require('fs'),path=require('path'),vm=require('vm'),cp=require('child_process');
const [,,flags,dir,max]=process.argv; const out=path.join(__dirname,'out'); fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out);
const files=[],seen=new Set(); (function go(d){ if(files.length>=max) return; for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name); if(e.isDirectory()) go(p); else if(e.isFile()&&/\.[cm]?js$/.test(e.name)&&files.length<max){ let s=fs.statSync(p); const k=s.size+e.name; if(!seen.has(k)&&s.size<3e6){seen.add(k);files.push(p)} } } })(dir);
const parse=(s,m)=>{ try{ if(m) new vm.SourceTextModule(s,{context:undefined}); else new vm.Script('(function(exports,require,module){'+s.replace(/^#!.*/,'')+'\n})'); return null }catch(e){return e} };
const jobs=[]; let i=0; for(const f of files){ const s=fs.readFileSync(f,'utf8'); let m=false; if(parse(s,false)){ if(parse(s,true)) continue; m=true } jobs.push([f,path.join(out,(i++)+'.js'),m,s.length]) }
fs.writeFileSync(path.join(__dirname,'list'),jobs.map(j=>j[0]+'\t'+j[1]+(j[2]?'\tm':'')).join('\n'));
const t=Date.now(); const r=cp.spawnSync(path.join(__dirname,'mc'),[flags,path.join(__dirname,'list')],{encoding:'utf8',maxBuffer:1e9}); const ms=Date.now()-t;
console.log((r.stdout+r.stderr).split('\n').slice(0,15).join('\n'),'status',r.status,'errors',(r.stdout.match(/^ERR/gm)||[]).length);
let a=0,b=0,bad=0; for(const j of jobs){ if(!fs.existsSync(j[1])) continue; const s=fs.readFileSync(j[1],'utf8'); a+=j[3]; b+=s.length; const e=parse(s,j[2]); if(e&&bad++<12) console.log('BAD',j[0],j[1],String(e.message)) }
console.log(jobs.length,'files',a,'->',b,(100*b/a).toFixed(1)+'%',ms+' ms','bad',bad);

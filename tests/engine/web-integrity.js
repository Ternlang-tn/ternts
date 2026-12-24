// fetch's integrity: a body whose sum isn't the one that was named is refused.
const http=require('http'),crypto=require('crypto'); const h=(a,b)=>crypto.createHash(a).update(b).digest('base64');
const s=http.createServer((q,r)=>{ if(q.url==='/gz'){r.setHeader('content-encoding','gzip');r.end(require('zlib').gzipSync('hello'));} else if(q.url==='/none'){r.statusCode=204;r.end()} else r.end('hello');}).listen(0,'127.0.0.1',async()=>{ const u='http://127.0.0.1:'+s.address().port;
 const ok=h('sha256','hello'),no=h('sha256','other'),ok5=h('sha512','hello'),no5=h('sha512','x');
 for(const [p,i] of [['/','sha256-'+ok],['/','sha256-'+no],['/','sha256-'+ok+' sha512-'+no5],['/','sha256-'+no+' sha512-'+ok5],['/','sha256-'+no+' sha256-'+ok],['/','md5-abc'],['/','sha256-'],['/','sha256-'+ok.replace('=','')],['/','sha256-'+ok.replace(/\+/g,'-').replace(/\//g,'_')],['/','sha256-'+ok+'?opt'],['/gz','sha256-'+ok],['/gz','sha256-'+no],['/none','sha256-'+ok],['/none','bad'],['/','SHA256-'+no],['/','sha256-'+no+'\n']])
  try{const r=await fetch(u+p,{integrity:i});console.log(p,i.slice(0,12),r.status,await r.text(),r.url.replace(/:\d+/, ''))}catch(e){console.log(p,i.slice(0,12),e.name,e.message,String(e.cause))}
 for (const [d,i] of [['data:,hello','sha256-'+ok],['data:,hello','sha256-'+no]]) try{console.log(await (await fetch(d,{integrity:i})).text())}catch(e){console.log(e.message,String(e.cause))}
 const c=new Request(u,{integrity:'sha256-'+no}); await fetch(c).then(()=>console.log('taken'),e=>console.log(e.message,String(e.cause))); s.close(); });

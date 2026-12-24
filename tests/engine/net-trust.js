// Whom TLS clients believe: a certificate given to one connection counts for that one only.
const https=require('https'),tls=require('tls'),fs=require('fs');const d=require('path').join(__dirname, 'data/'),at=(n)=>fs.readFileSync(d+n);
const t=https.createServer({key:at('key.pem'),cert:at('cert.pem')},(q,r)=>r.end('x'));t.listen(0,'127.0.0.1',async()=>{const port=t.address().port;
const get=(o)=>new Promise(y=>https.get({port,host:'127.0.0.1',servername:'localhost',...o},r=>{r.resume();r.on('end',()=>y(r.statusCode))}).on('error',e=>y(e.code)));
const raw=(o)=>new Promise(y=>{const c=tls.connect({port,host:'127.0.0.1',servername:'localhost',...o},()=>{y(['ok',c.authorized]);c.destroy()});c.on('error',e=>y(e.code))});
const ca=at('cert.pem');for(const [n,f] of [['raw',raw],['get',get]])for(const o of [{},{ca},{},{rejectUnauthorized:undefined},{ca,servername:'other'},{agent:false},{rejectUnauthorized:false},{}])console.log(n,Object.keys(o).join(),await f(o));
https.globalAgent.destroy();t.close();t.closeAllConnections()});

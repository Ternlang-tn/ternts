// server.proxy: answers of every length kind, streams, WebSockets, https: node tests/serve/proxy.mjs TERNTS
import { spawn, execFileSync } from 'node:child_process'; import http from 'node:http'; import https from 'node:https'; import crypto from 'node:crypto';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
const P = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-proxy-'))); const put = (f, t) => fs.writeFileSync(path.join(P, f), t);
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', P + '/k.pem', '-out', P + '/c.pem', '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' });
let gone = 0;
const answer = (q, r) => { let b = ''; q.on('data', (d) => b += d).on('end', async () => { const u = q.url;
  if (u.endsWith('/chunks')) { for (let i = 0; i < 5; i++) r.write('part' + i + ';'.repeat(9000 * i)); return r.end(); }
  if (u.endsWith('/events')) { r.writeHead(200, { 'content-type': 'text/event-stream', 'x-more': 'yes' }); r.on('close', () => gone++); r.write(': hi\n\nevent: named\ndata: one\ndata: two\n\n'); await new Promise((w) => setTimeout(w, 700)); r.write('data: {"n":1}\r\n\r\ndata: ' + b + '\n\n'); if (u.startsWith('/api/end')) r.end(); return; }
  if (u.endsWith('/none')) { r.writeHead(204); return r.end(); }
  if (u.endsWith('/bad')) { r.writeHead(418, { 'content-type': 'text/plain', 'set-cookie': ['a=1', 'b=2'] }); return r.end('no'); }
  r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ m: q.method, u, b: b.length, host: q.headers.host, x: q.headers['x-key'] })); }); };
const api = http.createServer(answer).listen(5296, '127.0.0.1'); const sec = https.createServer({ key: fs.readFileSync(P + '/k.pem'), cert: fs.readFileSync(P + '/c.pem') }, answer).listen(5297, '127.0.0.1');
api.on('upgrade', (q, sock) => { const key = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');   // echoes text and binary, whole frames under 126 bytes
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n${q.headers['sec-websocket-protocol'] ? `Sec-WebSocket-Protocol: ${q.headers['sec-websocket-protocol']}\r\n` : ''}\r\n`);
  const say = (op, data) => sock.write(Buffer.concat([Buffer.from([0x80 | op, data.length]), data])); say(1, Buffer.from(q.url + ' ' + q.headers.cookie));
  let buf = Buffer.alloc(0); sock.on('error', () => 0); sock.on('close', () => gone += 100); sock.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 6) { const n = buf[1] & 127; if (buf.length < 6 + n) break; const m = buf.subarray(2, 6), t = Buffer.from(buf.subarray(6, 6 + n).map((c, i) => c ^ m[i % 4])), op = buf[0] & 15; buf = buf.subarray(6 + n); if (op === 8) return sock.end(); say(op, t); } }); });
put('index.html', '<script type="module" src="/a.ts"></script>'); put('a.ts', 'console.log(1)');
put('vite.config.ts', `export default { server: { proxy: { '/api': 'http://127.0.0.1:5296', '/keep': { target: 'http://127.0.0.1:5296', changeOrigin: true, headers: { 'X-Key': 'k' } }, '/live': { target: 'ws://127.0.0.1:5296', ws: true, rewrite: (p) => p.replace(/^\\/live/, '') },
  '/sec': { target: 'https://localhost:5297', changeOrigin: true, secure: false }, '/strict': 'https://localhost:5297', '/off': 'http://127.0.0.1:5295' } } }`);
const srv = spawn(path.resolve(process.argv[2]), ['serve', P, '--port', '5294'], { env: { ...process.env, TERNTS_SERVE_JS: path.join(import.meta.dirname, '../../js/serve') }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.on('data', (d) => String(d).includes('http://') && r()));
let bad = 0; const eq = (n, a, b) => { try { assert.deepStrictEqual(a, b); console.log('PASS', n); } catch { bad++; console.log('FAIL', n, JSON.stringify(a)?.slice(0, 300), 'want', JSON.stringify(b)?.slice(0, 300)); } };
const O = 'http://localhost:5294', wait = (ms) => new Promise((r) => setTimeout(r, ms)); const limit = setTimeout(() => { console.log('FAIL took over 40 s'); srv.kill(); process.exit(1); }, 40000);
try {
  eq('a request, with its Host', await (await fetch(O + '/api/x?q=1', { method: 'PUT', body: 'z'.repeat(100000) })).json(), { m: 'PUT', u: '/api/x?q=1', b: 100000, host: 'localhost:5294' });
  eq('changeOrigin and headers', await (await fetch(O + '/keep/x')).json(), { m: 'GET', u: '/keep/x', b: 0, host: '127.0.0.1:5296', x: 'k' });
  eq('a chunked answer', (await (await fetch(O + '/api/chunks')).text()).length, 25 + 9000 * 10);
  const no = await fetch(O + '/api/bad'); eq('a status and two cookies', [no.status, no.headers.getSetCookie(), await no.text(), (await fetch(O + '/api/none')).status, (await fetch(O + '/api/x', { method: 'HEAD' })).status], [418, ['a=1', 'b=2'], 'no', 204, 200]);
  eq('https', await (await fetch(O + '/sec/x')).json(), { m: 'GET', u: '/sec/x', b: 0, host: 'localhost:5297' });
  eq("a certificate that isn't trusted, and nobody there", [(await fetch(O + '/strict/x')).status, (await fetch(O + '/off/x')).status], [502, 502]);
  const t = performance.now(), r = await fetch(O + '/api/end/events', { method: 'POST', body: 'body' }), rd = r.body.getReader(); let text = '', first = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; text += new TextDecoder().decode(value); if (!first && text.includes('two')) first = performance.now() - t; }
  eq('events come as they are sent', [first < 500, r.headers.get('x-more'), text.replace(/^:.*\n\n?/gm, '')], [true, 'yes', 'event: named\ndata: one\ndata: two\n\ndata: {"n":1}\n\ndata: body\n\n']);
  gone = 0; const stop = new AbortController(); const open = await fetch(O + '/api/events', { signal: stop.signal }); await open.body.getReader().read(); eq('the page still loads beside a stream', (await fetch(O + '/')).status, 200); stop.abort(); for (let i = 0; i < 180 && !gone; i++) await wait(100); eq('a stream the page leaves is closed', gone, 1);
  gone = 0; const ws = new WebSocket('ws://localhost:5294/live/room?a=1', ['chat']); ws.binaryType = 'arraybuffer'; const got = []; ws.onmessage = (m) => got.push(typeof m.data === 'string' ? m.data : [...new Uint8Array(m.data)]); await new Promise((ok, no2) => { ws.onopen = ok; ws.onerror = () => no2(Error('no WebSocket')); });
  ws.send('hello'); ws.send(new Uint8Array([0, 255, 7])); for (let i = 0; i < 40 && got.length < 3; i++) await wait(50); eq('a WebSocket: path, protocol, text, binary', [ws.protocol, ...got], ['chat', '/room?a=1 undefined', 'hello', [0, 255, 7]]); ws.close(); for (let i = 0; i < 60 && !gone; i++) await wait(50); eq('and closing it', gone >= 100, true);
} catch (e) { bad++; console.log('FAIL', e.message); } finally { clearTimeout(limit); srv.kill(); api.closeAllConnections(); api.close(); sec.closeAllConnections(); sec.close(); fs.rmSync(P, { recursive: true, force: true }); }
process.exit(bad ? 1 : 0);

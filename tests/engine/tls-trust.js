// Who is believed over TLS: certificates that are wrong in every way there is, seen by clients and by servers.
const tls = require('tls'), https = require('https'), fs = require('fs'), path = require('path');
const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/tls.json'))), crt = (...l) => l.map((n) => all[n + '.crt']).join(''), key = (n) => all[n + '.key'];
const log = (...a) => console.log(...a), seen = (e) => e && `${e.code}: ${e.message.replace(/^\w*:?error:\w+:/, 'error:').replace(/:[^:]*\.c(?:c)?:\d+:.*/s, '').replace(' or the system clock is incorrect', '').replace(/; if the root CA is.*/, '').replace(/routines:\w*:/, 'routines::')}`;
const serve = (o, f) => new Promise((y) => { const s = tls.createServer(o, (c) => { c.on('error', () => {}); if (f) f(c); else c.end('hello'); }); s.said = []; s.on('tlsClientError', (e) => s.said.push(e.code)); s.listen(0, '127.0.0.1', () => y(s)); });
const ask = (port, o) => new Promise((y) => {
  let c; try { c = tls.connect({ port, host: '127.0.0.1', ...o }); } catch (e) { return y('thrown ' + seen(e)); } let r = '', got = '';
  c.on('secureConnect', () => { r = `secure authorized=${c.authorized} ${c.authorizationError}`; }); c.on('data', (d) => { got += d; }); c.on('error', (e) => { r += (r && ' then ') + seen(e) + (e.reason ? ` [${e.reason}]` : ''); }); c.on('close', (bad) => y(`${r} ${got} ${bad} ${c.authorized} ${c.authorizationError}`));
});
(async () => {
  const cases = [
    ['good', crt('good', 'mid')], ['no middle', crt('good')], ['order', crt('good', 'ca', 'mid')], ['with root', crt('good', 'mid', 'ca')], ['expired', crt('expired')], ['early', crt('early')], ['self', crt('self')], ['stranger', crt('stranger')], ['stranger, root sent', crt('stranger', 'ca2')], ['revoked', crt('revoked')],
    ['weak', crt('weak')], ['sha1', crt('sha1')], ['by no CA', crt('bynoca', 'rsa')], ['purpose', crt('purpose')], ['outside', crt('outside', 'narrow')],
  ];
  for (const [name, cert] of cases) {
    const s = await serve({ cert, key: key(/^(\S+?),?(\s|$)/.exec(name)[1] === 'stranger' ? 'stranger' : { 'no middle': 'good', order: 'good', 'with root': 'good', 'by no CA': 'bynoca' }[name] || name), ciphers: 'DEFAULT:@SECLEVEL=0' }), port = s.address().port, servername = 'good.test';
    log(name, '|', await ask(port, { ca: crt('ca'), servername })); log(' lax |', await ask(port, { ca: crt('ca'), servername, rejectUnauthorized: false }));
    if (name === 'good') {
      log(' no ca |', await ask(port, { servername })); log(' other ca |', await ask(port, { servername, ca: crt('ca2') })); log(' both |', await ask(port, { servername, ca: [crt('ca2'), Buffer.from(crt('ca'))] })); log(' middle only |', await ask(port, { servername, ca: crt('mid') })); log(' middle partial |', await ask(port, { servername, ca: crt('mid'), allowPartialTrustChain: true }));
      for (const n of ['bad.test', 'a.wild.test', 'a.b.wild.test', 'wild.test', 'web.part.test', 'eb.part.test', 'GOOD.test', 'good.test.', '127.0.0.1', '::1', '127.0.0.2', 'xn--a.wild.test']) log(' name', n, '|', await ask(port, { ca: crt('ca'), host: '127.0.0.1', servername: /^[\d:.]+$/.test(n) ? undefined : n, checkServerIdentity: (h, c) => tls.checkServerIdentity(n, c) }));
      log(' by host |', await ask(port, { ca: crt('ca') })); log(' own check |', await ask(port, { ca: crt('ca'), servername, checkServerIdentity: (h, c) => { log('  asked', h, c.subject.CN, c.issuerCertificate.subject.CN, c.issuerCertificate.issuerCertificate.subject.CN, c.issuerCertificate.issuerCertificate.issuerCertificate === c.issuerCertificate.issuerCertificate); return Object.assign(new Error('pinned'), { code: 'PIN' }); } }));
      log(' own check, not asked |', await ask(port, { ca: crt('ca2'), servername, checkServerIdentity: () => log('ASKED') })); log(' check ok |', await ask(port, { ca: crt('ca'), servername: 'bad.test', checkServerIdentity: () => undefined }));
      log(' crl |', await ask(port, { ca: crt('ca'), servername, crl: all['ca.crl'] })); log(' crls |', await ask(port, { ca: crt('ca'), servername, crl: [all['ca.crl'], all['mid.crl']] })); log(' bad crl |', await ask(port, { ca: crt('ca'), servername, crl: 'nonsense' }));
    }
    if (name === 'expired' || name === 'early') for (const [n, ca] of [['unknown too', crt('ca2')], ['by a middle one', crt('mid')]]) log('', n, '|', await ask(port, { ca, servername }));
    if (name === 'revoked') { log(' crl |', await ask(port, { ca: crt('ca'), servername, crl: all['ca.crl'] })); log(' wrong crl |', await ask(port, { ca: crt('ca'), servername, crl: all['mid.crl'] })); }
    if (name === 'self') { log(' trusted |', await ask(port, { ca: crt('self'), servername })); log(' trusted, other name |', await ask(port, { ca: crt('self'), servername: 'x.test' })); }
    if (name === 'weak' || name === 'sha1') for (const l of [0, 1, 2, 3]) log(' level', l, '|', await ask(port, { ca: crt('ca'), servername, ciphers: 'DEFAULT:@SECLEVEL=' + l }));
    s.close();
  }
  { const s = await serve({ cert: crt('name'), key: key('name') }), port = s.address().port; log('cn |', await ask(port, { ca: crt('ca'), servername: 'cn.test' })); log('cn |', await ask(port, { ca: crt('ca'), servername: 'other.test' })); log('cn, ip |', await ask(port, { ca: crt('ca') })); s.close(); }

  // the other way: servers that ask for a certificate
  const cert = crt('good', 'mid'), base = { cert, key: key('good') }, mine = (n) => ({ cert: crt(n), key: key(n) });
  for (const maxVersion of ['TLSv1.2', 'TLSv1.3']) for (const [name, o] of [['must', { requestCert: true, ca: crt('ca') }], ['may', { requestCert: true, rejectUnauthorized: false, ca: crt('ca') }], ['crl', { requestCert: true, ca: crt('ca'), crl: all['ca.crl'] }]]) {
    const s = await serve({ ...base, ...o, maxVersion }, (c) => { const p = c.getPeerCertificate(); c.end(`${c.authorized} ${c.authorizationError} ${p && p.subject && p.subject.CN}`); }), port = s.address().port;
    for (const [who, x] of [['alice', mine('client')], ['mallory', mine('client2')], ['a server', mine('rsa')], ['revoked', mine('revoked')], ['expired', mine('expired')], ['nobody', {}]]) {
      const r = await ask(port, { ca: crt('ca'), servername: 'good.test', ...x }); log(maxVersion, name, who, '|', /ECONNRESET|EPIPE|null  \w+ true null$/.test(r) ? 'cut off' : r); }
    await new Promise((y) => s.close(y)); log(' server', s.said.join(' '));
  }

  // through https, and an agent that keeps connections: one made without a check must not serve who asks for one
  const s = https.createServer(base, (q, r) => r.end('ok')); await new Promise((y) => s.listen(0, '127.0.0.1', y)); const port = s.address().port, agent = new https.Agent({ keepAlive: true });
  const get = (o) => new Promise((y) => https.get({ port, host: '127.0.0.1', agent, ...o }, (r) => { const c = r.socket; r.resume(); r.on('end', () => setTimeout(y, 20, [r.statusCode, c.authorized, c.isSessionReused()])); }).on('error', (e) => y(seen(e))));
  log(await get({ rejectUnauthorized: false })); log(await get({})); log(await get({ ca: crt('ca') })); log(await get({ ca: crt('ca'), servername: 'bad.test' })); log(await get({ ca: crt('ca'), servername: 'good.test' })); log(await get({ ca: crt('ca2'), servername: 'good.test' }));
  log(await get({ ca: crt('ca'), agent: undefined, checkServerIdentity: () => new Error('no') })); log(await get({ ca: crt('ca'), headers: { host: 'bad.test' } }));
  const { fetch } = globalThis; log(await fetch(`https://127.0.0.1:${port}/`).then((r) => r.status, (e) => `${e.message}: ${e.cause.code}`)); agent.destroy(); s.close();
})();

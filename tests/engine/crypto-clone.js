// Keys that are cloned, here and to another thread; and crypto in a worker.
const { Worker, isMainThread, parentPort, MessageChannel } = require('worker_threads'), c = require('crypto');
const tell = (k) => [k instanceof c.KeyObject, k.type, k.asymmetricKeyType, k.asymmetricKeyDetails, k.symmetricKeySize];
if (isMainThread) (async () => {
  const s = c.createSecretKey(Buffer.from('a secret')), e = c.generateKeyPairSync('ed25519'), p = c.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const r = c.createPrivateKey(require('fs').readFileSync(__dirname + '/data/crypto/pss.pem'));
  for (const k of [s, e.publicKey, e.privateKey, p.privateKey, p.publicKey, r]) { const x = structuredClone({ k }).k; console.log(tell(x), x !== k, x.equals(k), k.equals(x)); }
  const two = structuredClone([s, s]); console.log(two[0] === two[1]);
  const { subtle } = c.webcrypto, h = await subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']), h2 = structuredClone(h);
  console.log(h2, await subtle.verify('HMAC', h2, await subtle.sign('HMAC', h, Buffer.from('x')), Buffer.from('x'))); await subtle.exportKey('raw', h2).catch((e) => console.log(e.name, e.message));
  const ec = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, true, ['sign', 'verify']); console.log(structuredClone(ec));
  const w = new Worker(__filename); w.postMessage({ s, key: p.privateKey, h }); let n = 0;
  w.on('message', (m) => { console.log(m.s ? [m.s.equals(s), c.verify('sha256', Buffer.from('x'), p.publicKey, m.signed), m.type] : m); }); w.on('exit', (x) => console.log('exit', x));
})();
else parentPort.once('message', async ({ s, key, h }) => {
  parentPort.postMessage({ s, signed: c.sign('sha256', Buffer.from('x'), key), type: Object.prototype.toString.call(h) });
  parentPort.postMessage(tell(s)); parentPort.postMessage((await c.webcrypto.subtle.sign('HMAC', h, Buffer.from('x'))).byteLength);
  c.scrypt('a', 'b', 8, (e, r) => parentPort.postMessage(Buffer.from(r).toString('hex')));
});

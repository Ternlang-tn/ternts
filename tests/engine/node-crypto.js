const c = require('node:crypto');
for (const a of ['md5', 'sha1', 'sha256', 'SHA-512']) console.log(a, c.createHash(a).update('hé').update(Buffer.from([1, 2])).digest('base64').slice(0, 30), c.createHmac(a, 'key').update('msg').digest('hex').slice(0, 30));
console.log(c.createHmac('sha256', 'k'.repeat(200)).update('').digest('base64url'), c.hash('sha1', 'x'));
console.log(c.pbkdf2Sync('pw', 'salt', 3, 40, 'sha256').toString('hex'), c.pbkdf2Sync('pw', 'salt', 2, 20, 'sha1').toString('hex'));
console.log(c.randomBytes(5).length, c.randomUUID().length, c.randomFillSync(new Uint32Array(3)).length, c.getRandomValues(new Uint8Array(4)).length, crypto.randomUUID()[14], c.randomInt(5) < 5, c.randomInt(3, 4));
const k = c.createSecretKey(Buffer.from('secret')); console.log(k instanceof c.KeyObject, k.type, k.symmetricKeySize, c.createHmac('sha256', k).update('a').digest('hex').slice(0, 16), k.export().toString());
try { c.createPrivateKey('nope'); } catch (e) { console.log('no key', e.code); }
try { c.timingSafeEqual(Buffer.alloc(1), Buffer.alloc(2)); } catch (e) { console.log(e.code); }
c.randomBytes(2, (e, b) => console.log('cb', e, b.length));
(async () => { const key = await crypto.subtle.importKey('raw', Buffer.from('k'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); const sig = await crypto.subtle.sign('HMAC', key, Buffer.from('d')); console.log(Buffer.from(sig).toString('hex').slice(0, 20), await crypto.subtle.verify('HMAC', key, sig, Buffer.from('d')), Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from('d'))).length); })();

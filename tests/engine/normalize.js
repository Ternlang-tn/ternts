// String.prototype.normalize against Node's own (but U+A7F1, new in Unicode 17: Nodes of one version differ), by hashes over all characters, pairs with marks, and random texts.
const { createHash } = require('crypto'), forms = ['NFC', 'NFD', 'NFKC', 'NFKD'];
console.log('Größe 1'.normalize('NFKD').replace(/[^\x00-\x7f]/g, '') , 'ﬁ①Å'.normalize('NFKC'), '한글'.normalize('NFD').length, 'e\u0301'.normalize() === 'é', 'a'.normalize(undefined));
for (const bad of ['nfc', '', null, 1]) try { 'x'.normalize(bad); } catch (e) { console.log(e.name, e.message); }
const same = 'plain text'; console.log(same.normalize('NFD') === same, '\ud800é'.normalize('NFD').length);
for (const f of forms) { const h = createHash('sha1'); let s = ''; for (let c = 0; c < 0x32000; c++) if ((c < 0xd800 || c > 0xdfff) && c !== 0xa7f1) { s += String.fromCodePoint(c).normalize(f) + '|'; if (s.length > 5000) { h.update(s); s = ''; } } h.update(s); console.log(f, h.digest('hex')); }
let x = 7; const r = (n) => (x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8 % 7 && (x >> 8) % n, from = [[0x41, 58], [0xc0, 200], [0x300, 112], [0x300, 112], [0x1100, 600], [0xac00, 11172], [0x1e00, 256], [0x900, 400], [0x3040, 192], [0x1d165, 60], [0xfb00, 80]];
for (const f of forms) { const h = createHash('sha1'); for (let i = 0; i < 6000; i++) { let s = ''; for (let k = r(9) + 1; k; k--) { const [a, n] = from[r(from.length)]; s += String.fromCodePoint(a + r(n)); } h.update(s.normalize(f) + '|'); } console.log(f, h.digest('hex')); }

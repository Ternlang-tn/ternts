// Capitals and small letters by Unicode's tables, and text parted into characters, words and sentences.
const show = (...a) => console.log(...a), codes = (s) => [...s].map((c) => c.codePointAt(0).toString(16)).join(' ');
for (const s of ['Straße ŉ ǰ ΐ', 'ὈΔΥΣΣΕΎΣ ΌΔΟΣ. Σ ΑΣ1 ΑΣΑ', 'ﬁ ﬄ և ᾳ ᾼ ᾷ', 'ǅ ǆ Ǆ ĳ Ÿ ÿ µ', 'ПРИВЕТ ёЁ ћЋ ӏ', 'გამარჯობა ᲒᲐ', 'İI ıi', '𐐀𐐨 𞤀𞤢', 'ⅷ Ⅷ ⓐ Ⓐ', '\u0345\u0301 \ud800x']) show(s, '|', s.toUpperCase(), '|', s.toLowerCase(), '|', codes(s.toUpperCase()), '|', codes(s.toLowerCase()));
for (const l of ['tr', 'az-AZ', 'lt', 'el', 'en', ['de', 'tr'], 'und']) show(l, 'Iİıi Ìį̇ Άΐ όσο Ή ή μαΐου'.toLocaleUpperCase(l), 'Iİıi Ì Į J̀ I\u0307 ΌΣΟΣ'.toLocaleLowerCase(l), codes('IÌ'.toLocaleLowerCase(l)));
let h = 0, k = 0; for (let c = 128; c < 0x10000; c++) { if (c >= 0xA7CB && c <= 0xA7DC || c >= 0x1C89 && c <= 0x1C8A) continue; const s = String.fromCharCode(c); for (const t of [s.toUpperCase(), s.toLowerCase()]) if (t !== s && !/[\uA7CB-\uA7DC]/.test(t) && !/[\u0264\u019B]/.test(s)) { k++; for (let i = 0; i < t.length; i++) h = Math.imul(h, 31) + t.charCodeAt(i) + c | 0; } } show(k, h);
show(/^[а-я]+$/i.test('ПРИВЕТ'), /σ/i.test('ς'), /ß/i.test('ẞ'), /ß/iu.test('ẞ'), /ⓐ/i.test('Ⓐ'), /\u212a/i.test('k'), /\u212a/iu.test('k'), 'ÀÉÎ'.replace(/[à-ï]/gi, '-'));
const cut = (l, granularity, s) => [...new Intl.Segmenter(l, { granularity }).segment(s)].map((x) => x.segment + (x.isWordLike ? '*' : '')).join('¦');
for (const s of ['e\u0301👨‍👩‍👧‍👦🇩🇪🇫🇷👍🏽\r\nक्षि각ก็', 'a\u200d🐈 ❤️‍🔥 1️⃣']) show(JSON.stringify(cut('en', 'grapheme', s)));
for (const s of ["Can't stop, won't stop: 3.14 and 1,000.5 e.g. foo_bar @user 50%", 'Größe — Привет, мир! שלום עולם "quoted"', 'naïve café\u0301 x\u200dy 👩‍🚀 ok']) show(cut('en', 'word', s));
for (const s of ['Hello there. How are you? Fine!  "Yes." He left. 3.5 is e.g. this. ok', 'One.\nTwo… three.Four ¿Qué? ¡Sí!']) show(JSON.stringify(cut('en', 'sentence', s)));
const s = new Intl.Segmenter('de', { granularity: 'word' }), t = s.segment('Guten Tag, Welt'), long = s.segment('ab cd '.repeat(3000));
show(s.resolvedOptions(), t.containing(7), t.containing(-1), t.containing(99), t.containing().segment, long.containing(9001), long.containing(17999).index, [...long].length);
const it = t[Symbol.iterator](); show(it.next(), it[Symbol.toStringTag], Object.prototype.toString.call(it), [...it].length, [...new Intl.Segmenter().segment('')].length);
const wrong = (f) => { try { show('no error', f()); } catch (e) { show(e.name + ': ' + e.message); } };
wrong(() => Intl.Segmenter()); wrong(() => new Intl.Segmenter('en', { granularity: 'x' })); wrong(() => s.segment(Symbol())); wrong(() => t.containing.call({})); wrong(() => 'a'.toLocaleUpperCase('x')); wrong(() => 'a'.toLocaleUpperCase(null)); wrong(() => String.prototype.toLocaleLowerCase.call(null));

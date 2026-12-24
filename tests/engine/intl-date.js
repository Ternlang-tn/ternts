// Intl.DateTimeFormat and Date's toLocale methods. (Only what ICU 77 and 78 say alike.)
const t = Date.UTC(2024, 1, 3, 16, 5, 9, 87), d = new Date(t), DAY = 864e5, UTC = { timeZone: 'UTC' };
const show = (...a) => console.log(...a.map((x) => typeof x === 'string' ? x.replace(/[^\x20-\x7e\u00a1-\u02ff\u0370-\uffff]|[\u200e\u200f\u061c\u2000-\u200a\u202f\u00a0]/g, (c) => '<' + c.charCodeAt(0).toString(16) + '>') : x));
const attempt = (name, f) => { try { show(name, f()); } catch (e) { show(name, e.name + ': ' + e.message); } };
const say = (l, o, at = t) => new Intl.DateTimeFormat(l, { timeZone: 'UTC', ...o }).format(at);

console.log('— the usual three');
for (const l of ['en-US', 'en-GB', 'de', 'fr', 'es', 'it', 'pt-BR', 'nl', 'sv', 'pl', 'cs', 'ja', 'ko', 'zh-CN', 'zh-TW', 'he', 'fa', 'th', 'hi', 'tr']) show(l, l === 'zh-TW' ? '' : d.toLocaleString(l, UTC), '|', d.toLocaleDateString(l, UTC), '|', d.toLocaleTimeString(l, UTC));
console.log(new Date(2024, 1, 3, 0, 5, 9).toLocaleString(), new Date(2024, 11, 31, 12, 0, 0).toLocaleTimeString(), new Date(-5, 0, 1).toLocaleDateString(), new Date(NaN).toLocaleString(), new Date(NaN).toLocaleDateString('de', { month: 'long' }));

console.log('— styles');
for (const l of ['en', 'de', 'fr', 'ja', 'ru', 'ar-EG']) for (const s of ['full', 'long', 'medium', 'short']) show(l, s, say(l, { dateStyle: s }), '|', say(l, { timeStyle: s === 'full' ? 'long' : s }));
show(say('en', { dateStyle: 'full', timeStyle: 'short' }), '|', say('en', { dateStyle: 'medium', timeStyle: 'medium' }), '|', say('fr', { dateStyle: 'long', timeStyle: 'short' }));

console.log('— parts of a date');
const O = [{ year: 'numeric', month: 'long' }, { month: 'short', day: 'numeric' }, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }, { month: '2-digit', day: '2-digit', year: '2-digit' }, { weekday: 'short' }, { month: 'narrow' }, { hour: 'numeric', minute: '2-digit' }, { minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 }, { hour: 'numeric' }];
for (const l of ['en', 'en-GB', 'de', 'fr', 'es', 'ja', 'pl', 'fi']) for (const o of O) show(l, Object.keys(o).join('+'), say(l, o));
show(say('en', { era: 'short' }), say('en', { era: 'long', year: 'numeric' }, Date.UTC(-43, 2, 15)), say('en', { hour: 'numeric', dayPeriod: 'long' }), say('en', { hour: 'numeric', dayPeriod: 'short' }, Date.UTC(2024, 0, 1, 12)));

console.log('— twelve and twenty-four hours');
for (const h of [0, 11, 12, 23]) for (const o of [{}, { hour12: true }, { hour12: false }, { hourCycle: 'h11' }, { hourCycle: 'h24' }]) show(h, o, say('en', { hour: 'numeric', minute: 'numeric', ...o }, Date.UTC(2024, 0, 1, h, 7)), say('ja', { hour: 'numeric', minute: 'numeric', ...o }, Date.UTC(2024, 0, 1, h, 7)));

console.log('— time zones');
for (const z of ['America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney', '+05:30', 'Etc/GMT+5', 'utc']) for (const n of ['short', 'long', 'shortOffset', 'longOffset', 'shortGeneric']) if (n < 'longZ' && n !== 'longOffset' || !/London|utc/.test(z)) show(z, n, say('en', { timeZone: z, hour: 'numeric', timeZoneName: n }), '|', say('en', { timeZone: z, timeZoneName: n }, Date.UTC(2024, 6, 1)));
for (const at of [Date.UTC(2024, 2, 10, 6, 59, 59), Date.UTC(2024, 2, 10, 7)]) show(say('en', { timeZone: 'America/New_York', timeStyle: 'long' }, at));
show(say('de', { timeZone: 'Europe/Berlin', timeStyle: 'full' }), say('fr', { timeZone: 'Europe/Paris', timeStyle: 'full' }));

console.log('— calendars and digits');
for (const l of ['ja-u-ca-japanese', 'th', 'zh-TW-u-ca-roc', 'en-u-ca-buddhist', 'fa', 'ar-SA-u-ca-islamic-umalqura', 'en-u-ca-islamic-civil', 'en-u-ca-persian', 'en-u-nu-deva', 'ar-EG']) show(l, say(l, { dateStyle: 'long' }), say(l, {}));
show(say('en-u-ca-buddhist', {}, Date.UTC(1500, 0, 1)), say('en-u-ca-gregory', {}, Date.UTC(1500, 0, 1)));

console.log('— ranges');
const f = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }), g = new Intl.DateTimeFormat('de', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
for (const n of [0, 1000, DAY, 40 * DAY, 400 * DAY]) show(f.formatRange(t, t + n), '|', g.formatRange(t, t + n));
console.log(f.formatRangeToParts(t, t + 3 * DAY)); console.log(new Intl.DateTimeFormat('en', { timeStyle: 'short', timeZone: 'UTC' }).formatToParts(t));

console.log('— what was settled');
for (const [l, o] of [['en', undefined], ['de-AT', { dateStyle: 'full', timeStyle: 'short' }], ['ja-u-ca-japanese-hc-h11', { hour: 'numeric', month: 'long' }], ['en-u-nu-arab-ca-roc', { timeZone: 'us/pacific', weekday: 'short', hour12: false, second: 'numeric' }], ['xx', { timeZone: '-0330', fractionalSecondDigits: 2 }]]) { const r = new Intl.DateTimeFormat(l, { timeZone: 'UTC', ...o }).resolvedOptions(); console.log(JSON.stringify(r)); }

console.log('— errors');
const F = Intl.DateTimeFormat;
attempt('zone', () => new F('en', { timeZone: 'x' })); attempt('month', () => new F('en', { month: 'x' })); attempt('mixed', () => new F('en', { dateStyle: 'short', year: 'numeric' })); attempt('digits', () => new F('en', { fractionalSecondDigits: 4 }));
attempt('value', () => new F('en').format(NaN)); attempt('range', () => new F('en').formatRange(1)); attempt('receiver', () => F.prototype.formatToParts.call({})); attempt('null', () => new F('en', null)); attempt('time only', () => d.toLocaleTimeString('en', { dateStyle: 'short' }));
attempt('called', () => F('en') instanceof F); attempt('symbol', () => new F('en').format(Symbol())); attempt('far', () => new F('en', UTC).format(8.64e15)); attempt('too far', () => new F('en').format(8.64e15 + 1));

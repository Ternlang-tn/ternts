// Dates as programs and databases write them, right and slightly wrong: read as Node reads them, and written again.
const log = (...a) => console.log(...a);
let x = 5; const r = (n) => (x = (x * 1103515245 + 12345) % 2147483648) % n, p = (v, n = 2) => String(v).padStart(n, '0'), of = (...l) => l[r(l.length)];
const wrong = (s) => { const i = r(s.length + 1); switch (r(4)) { case 0: return s.slice(0, i) + s.slice(i + 1); case 1: return s.slice(0, i) + of(' ', ':', '-', '+', 'T', 'Z', '0', '9', '.', 'z', 't') + s.slice(i); case 2: return s.slice(0, i) + of('0', '9', ' ', 'x') + s.slice(i + 1); default: return s.slice(0, i); } };
const make = () => { let s = of(p(1900 + r(200), 4), p(r(10000), 4), '0024', '0100', '2024') + '-' + p(r(14)) + '-' + p(r(33)); if (!r(8)) return s;
  s += of('T', ' ', ' ') + p(r(10) ? r(24) : r(30)) + ':' + p(r(12) ? r(60) : r(70)); if (r(6)) { s += ':' + p(r(12) ? r(60) : r(70)); if (r(3)) s += '.' + '1234567891'.slice(0, r(11)); }
  return s + of('', 'Z', 'Z', '+00', '+00:00', '-07:00', '+0530', '-03', '+05:45', '+24', '+1:00', ' +00', ' UTC', 'z'); };
const seen = [];
for (const tz of ['UTC', 'America/Denver', 'Europe/London', 'Asia/Kolkata', 'Pacific/Apia', 'Australia/Lord_Howe']) { process.env.TZ = tz; new Date(0).getHours(); let h = 0, bad = 0;
  for (let i = 0; i < 10000; i++) { let s = make(); if (!r(4)) s = wrong(s); const t = new Date(s).getTime(); if (t !== t) bad++; else if (i % 7 === 0) for (const c of new Date(t).toISOString()) h = (h * 31 + c.charCodeAt(0)) >>> 0; h = (h * 31 + (t === t ? Math.abs(t) % 1000003 : 7)) >>> 0; if (i < 25) seen.push(s + ' = ' + t); }
  log(tz, h, bad); }
log(seen.join('\n'));
process.env.TZ = 'America/New_York'; for (const s of ['2024-03-10T02:30:00', '2024-03-10 02:30:00', '2024-11-03T01:30:00', '2024-11-03 01:30:00', '2024-02-30', '2024-02-31T10:00Z', '2023-02-29 10:00:00+00']) log(s, new Date(s).getTime());
for (const t of [0, -1, 1e12, -62198755200000, -62167219200000, -62167219200001, 253402300799999, 253402300800000, 8.64e15, -8.64e15, 951782400000, 1e12 + 0.7]) log(t, new Date(t).toISOString(), JSON.stringify(new Date(t)));
{ const t = 1e12, z = () => new Date(t).getHours() + ' ' + new Date(t).getTimezoneOffset(); Object.assign(process.env, { TZ: 'Asia/Tokyo' }); log(z()); Object.defineProperty(process.env, 'TZ', { value: 'UTC', writable: true, enumerable: true, configurable: true }); log(z(), new Date(2024, 5, 1).toISOString()); process.env.TZ = 'America/St_Johns'; log(z(), String(new Date(t)).slice(0, 33)); }

// Text made longer in its place: what it was made of stays as it is
let a = 'start of a text that is long enough ' + 1, all = []; for (let i = 0; i < 300; i++) { const b = a + 'x' + i, c = a + 'y' + i; all.push(a, b, c); a = i % 3 ? b : c; if (i % 50 === 49) a = 'é' + i; if (i % 70 === 69) a += '日' + i; }
let h = 0; for (const s of all) for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; console.log(h, all[10], all[11], all[200].length);
let n = 0, keep = {}; for (let i = -9000; i < 9000; i++) { const t = `a${i}b`, u = `${i}${i}`, w = i * 100003 + ''; n += t.length + u.length + w.length; if (i % 3000 === 0) keep[t] = [u, w, t + u + w]; } console.log(n, JSON.stringify(keep));
let s = ''; for (let i = 0; i < 200000; i++) s += 'ab'; const p = s; s += 'c'; const q = p + 'd'; console.log(s.length, s.slice(-3), q.slice(-3), p.slice(-3), p.length);
console.log(`${-2147483648}|${2147483647}|${-1}|${4095}|${4096}|${-0}|${1e21}|${true}${null}`, 'x' + -5 + 6, 1 + '' + 2);
const t = 'select * from users where id = $1 é'; for (const x of ['where', 'e', 'é', '日', '', '$1 é', 'zz', 'select', t, t + '!', 'sel日']) console.log(t.indexOf(x), t.includes(x), t.indexOf(x, 9), t.lastIndexOf(x), ('日' + t).indexOf(x), t.indexOf(x, -5), t.indexOf(x, 1e9));
console.log(t.slice(7, 8), t.slice(-4), t.slice(5, 2), t.substring(5, 2), t.substr(-4, 2), t.slice(NaN, Infinity) === t, 'abc'.slice(undefined, undefined));
for (const f of ['indexOf', 'slice', 'includes', 'substring']) try { String.prototype[f].call(null); } catch (e) { console.log(e.message); } try { 'a'.includes(/a/); } catch (e) { console.log(e.message); }

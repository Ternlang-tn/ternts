// Makes js/serve/tailwind.txt: Tailwind CSS v4's utilities as CSS templates, found by asking the real
// engine (MIT, Tailwind Labs) for classes with marker values and looking where the markers land.
//   node tools/tailwind-table.mjs path/to/node_modules/tailwindcss [--out FILE]
//
// One line per template:  root TAB kind TAB properties-group TAB sort TAB css
//   kinds:  s:VALUE  that value ("" is the bare root)        n / q  a number (whole / in quarters), {n}
//           f  a fraction, {n}/{d}      p  a percentage, {n}%      t:--ns  a theme key, {k}
//           a:TYPE  [value] of an inferred type, {v}     h:TYPE  [type:value]     v  (--name)
//   then /m (a number), /a ([x] or (--x)), /l (a --leading- key) or /w (a word) after the kind:
//   with that modifier, {m}
//   sort: "a b c|N", the properties it sorts by and how many declarations it counts as, when they
//   aren't the css's own.  @s(--x|A%) in css: the value as shadows, their colours var(--x, colour at A%)
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const T = path.resolve(process.argv[2]);
const tw = await import(pathToFileURL(T + '/dist/lib.mjs'));
const src = fs.readFileSync(T + '/dist/lib.mjs', 'utf8');
const css = fs.readFileSync(T + '/index.css', 'utf8');

// every theme namespace the engine mentions, each given one key of its own
const ns = [...new Set([...src.matchAll(/"(--(?!tw-|default|_)[a-z][a-z-]*[a-z])"/g)].map((m) => m[1]))].filter((n) => n !== '--spacing' && n !== '--breakpoint' || true);
const mark = (n) => 'zq' + n.replace(/-/g, '');
const ds0 = await tw.__unstable__loadDesignSystem(css, { base: '/' });
const theme = '@theme{' + ns.map((n) => `${n}-${mark(n)}:1px 2px 3px #abcdef;`).join('') + '}';
const ds = await tw.__unstable__loadDesignSystem(css + theme, { base: '/' });
const ask = (d, c) => { try { return d.candidatesToAst([c])[0]; } catch { return []; } };

const esc = (c) => c.replace(/[^\w-]/g, (x) => '\\' + x);
const groups = new Map(), props = new Map();
function print(nodes, sel) {          // -> { css, props, sort }
  const found = []; let sort = '', out = '';
  const go = (ns) => {
    for (const n of ns) {
      if (n.kind === 'declaration') {
        if (n.property === '--tw-sort') sort ||= n.value;
        else if (n.value !== undefined && n.value !== null) out += `${n.property}:${n.value}${n.important ? '!important' : ''};`;
      } else if (n.kind === 'at-root' || n.kind === 'context') go(n.nodes);
      else if (n.kind === 'at-rule' && n.name === '@property') {
        const o = {}; for (const d of n.nodes) o[d.property] = d.value;
        props.set(n.params, `${o.syntax}|${o.inherits}|${o['initial-value'] ?? ''}`); found.push(n.params);
      } else if (n.kind === 'rule') { out += n.selector + '{'; go(n.nodes); out += '}'; }
      else if (n.kind === 'at-rule') { out += `${n.name} ${n.params}{`; go(n.nodes); out += '}'; }
    }
  };
  go(nodes);
  const key = [...new Set(found)].join(' ');
  if (key && !groups.has(key)) groups.set(key, groups.size + 1);
  if (out.startsWith(sel + '{') && out.endsWith('}')) out = out.slice(sel.length + 1, -1);
  return { css: out, props: key ? groups.get(key) : 0, sort };
}
const shade = (r) => { r.css = r.css.replace(/1px 2px 3px var\((--tw-[\w-]+), (?:#abcdef|oklab\(from #abcdef l a b \/ ([^()]+)\))\)/g, (_, x, a) => `@s(${x}${a ? '|' + a : ''})`); return r; };   // a shadow, its colours replaceable
const order = JSON.parse(src.match(/\["container-type",[^\]]*\]/)[0]);
function sorted(d, c, css) {
  const p = d.compileAstNodes(d.parseCandidate(c)[0], 0)[0]?.propertySort; if (!p) return '';
  const own = [...css.matchAll(/(?<=^|[;{}])([\w-]+):(?=[^{}]*;)/g)].map((m) => m[1]);
  const mine = [...new Set(own.map((x) => order.indexOf(x)).filter((x) => x >= 0))].sort((a, b) => a - b);
  return mine.join() === p.order.join() && own.length === p.count ? '' : p.order.map((i) => order[i]).join(' ') + '|' + p.count;
}
const get = (d, c) => { const a = ask(d, c); if (!a || !a.length) return null; const r = print(a, '.' + CSS_escape(c)); r.sort = sorted(d, c, r.css); shade(r); r.css = r.css.split('.' + CSS_escape(c)).join('&'); return r; };
function CSS_escape(v) {
  let r = ''; for (let i = 0; i < v.length; i++) { const c = v.charCodeAt(i);
    if (c >= 128 || c === 45 || c === 95 || (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) r += (c >= 48 && c <= 57 && (i === 0 || (i === 1 && v[0] === '-'))) ? `\\${c.toString(16)} ` : v[i];
    else r += '\\' + v[i]; }
  return r;
}
const table = new Map();                // root -> [[kind, r]]
const put = (root, kind, r) => { if (!table.has(root)) table.set(root, []); table.get(root).push([kind, r]); };
const swap = (r, ...pairs) => r && { ...r, css: pairs.reduce((s, [a, b]) => s.split(a).join(b), r.css) };

const roots = [...ds.utilities.keys('functional')];
const TYPES = { len: '73.91px', pct: '73.91%', col: '#fedcba', num: '73.91', int: '73', url: 'url(zq)', img: 'linear-gradient(zq)', ang: '73deg', math: 'calc(73px+1px)', pos: 'center', vec: '1_2_3', shd: '1px_2px_3px_#abcdef', var: 'var(--zqt)', word: 'zqword' };
const HINTS = ['length', 'percentage', 'color', 'number', 'integer', 'url', 'image', 'position', 'bg-size', 'size', 'line-width', 'family-name', 'generic-name', 'absolute-size', 'relative-size', 'angle', 'vector', 'ratio', 'shadow'];
function family(root, kind, cls, pairs) {
  const base = get(ds, cls); if (base) put(root, kind, swap(base, ...pairs));
  for (const [k, m, w] of [['/m', '37', null], ['/a', '[73vw]', '73vw'], ['/l', mark('--leading'), null], ['/w', 'zqw', null]]) {
    const r = get(ds, `${cls}/${m}`); if (!r || (base && r.css === base.css)) continue;
    if (k === '/w' && !r.css.includes('zqw')) continue;
    if (k === '/l' && !r.css.includes('--leading-')) continue;
    put(root, kind + k, swap(r, ...pairs, k === '/m' ? ['37%', '{m}%'] : ['', ''].fill('\0'), k === '/m' ? ['37', '{m}'] : ['\0', '\0'], ...(k === '/w' ? [['zqw', '{m}']] : []), ...(k === '/a' ? [['73vw', '{m}']] : []), ...(k === '/l' ? [[`--leading-${mark('--leading')}`, '--leading-{m}']] : [])));
  }
}
for (const root of roots) {
  const bare = get(ds0, root); if (bare) family(root, 's:', root, []);
  const whole = get(ds, `${root}-73`);
  if (whole) family(root, get(ds, `${root}-73.25`) ? 'q' : 'n', `${root}-73`, [['73', '{n}']]);
  if (get(ds, `${root}-73%`)) family(root, 'p', `${root}-73%`, [['73%', '{n}%']]);
  const fr = get(ds, `${root}-73/91`); if (fr && fr.css.includes('91')) put(root, 'f', swap(fr, ['73', '{n}'], ['91', '{d}']));
  for (const n of ns) { const k = mark(n); const r = get(ds, `${root}-${k}`); if (r) family(root, 't:' + n, `${root}-${k}`, [[k, '{k}']]); }
  for (const [t, v] of Object.entries(TYPES)) { const sv = v.replaceAll('_', ' ').replace('+', ' + '); if (get(ds, `${root}-[${v}]`)) family(root, 'a:' + t, `${root}-[${v}]`, [[sv, '{v}']]); }
  for (const h of HINTS) if (get(ds, `${root}-[${h}:zqh]`)) family(root, 'h:' + h, `${root}-[${h}:zqh]`, [['zqh', '{v}']]);
  if (get(ds, `${root}-(--zqv)`)) family(root, 'v', `${root}-(--zqv)`, [['var(--zqv)', '{v}']]);
}
for (const n of ds.utilities.keys('static')) { const r = get(ds0, n); if (r) put(n, 's:', r); }

// ---- the same lookups as tw.tn, to find which listed classes the templates don't explain
const one = (root, kind) => table.get(root)?.find(([k]) => k === kind)?.[1];
const themeAt = new Map([...css.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2].replace(/\s+/g, ' ')]));
const themeKeys = { has: (k) => themeAt.has(k) };
const COLOR = { current: 'currentcolor', inherit: 'inherit', transparent: 'transparent' };
function themed(r, n, v) {
  let c = r.css.replace(/(drop-shadow\()?@s\((--[\w-]+)\)(\))?/g, (_, d, x) => { const l = themeAt.get(n + '-' + v).split(/,\s+(?![^(]*\))/).map((l) => l.replace(/(rgb\([^)]*\))/, (q) => `var(${x}, ${q})`)); return d ? l.map((x) => `drop-shadow(${x})`).join(' ') : l.join(', '); }).split('{k}').join(v);
  if (n === '--text') for (const [k, p, t] of [['line-height', 'line-height', '--tw-leading'], ['letter-spacing', 'letter-spacing', '--tw-tracking'], ['font-weight', 'font-weight', '--tw-font-weight']]) if (themeAt.has(`${n}-${v}--${k}`)) c += `${p}:var(${t}, var(${n}-${v}--${k}));`;
  return { ...r, css: c };
}
export function guess(c) {
  const st = one(c, 's:'); if (st) return st;
  for (let i = c.lastIndexOf('-'); i > 0; i = c.lastIndexOf('-', i - 1)) {
    const root = c.slice(0, i), v = c.slice(i + 1); if (!table.has(root)) continue;
    const s = one(root, 's:' + v); if (s) return s;
    for (const [k, r] of table.get(root)) if (k.startsWith('t:') && !k.includes('/') && themeKeys.has(k.slice(2) + '-' + v)) return themed(r, k.slice(2), v);
    if (COLOR[v]) { const [, r] = table.get(root).find(([k]) => /^t:--(\w+-)*color$/.test(k)) || []; if (r) return swap(r, [`var(${table.get(root).find(([k]) => /^t:--(\w+-)*color$/.test(k))[0].slice(2)}-{k})`, COLOR[v]]); }
    let m; if ((m = /^(\d+)\/(\d+)$/.exec(v)) && one(root, 'f')) return swap(one(root, 'f'), ['{n}', m[1]], ['{d}', m[2]]);
    if (/^\d+$/.test(v) && one(root, 'n')) return swap(one(root, 'n'), ['{n}', v]);
    if (/^\d+(\.(25|5|75))?$/.test(v) && one(root, 'q')) return swap(one(root, 'q'), ['{n}', v]);
    if ((m = /^(\d+)%$/.exec(v)) && one(root, 'p')) return swap(one(root, 'p'), ['{n}', m[1]]);
  }
  return null;
}
let extra = 0; const list = ds0.getClassList().map(([n]) => n); const why = {};
for (const c of list) {
  const want = get(ds0, c), got = guess(c); if (!want || (got && got.css === want.css)) continue;
  let root = null, v = null;
  for (let i = c.lastIndexOf('-'); i > 0 && !root; i = c.lastIndexOf('-', i - 1)) if (table.has(c.slice(0, i)) && roots.includes(c.slice(0, i))) { root = c.slice(0, i); v = c.slice(i + 1); }
  if (!root) { root = c; v = ''; }
  put(root, 's:' + v, want); extra++;
  const w = get(ds0, c + '/zqw'); if (w && w.css.includes('zqw')) put(root, `s:${v}/w`, swap(w, ['zqw', '{m}'])); (why[root] ||= []).push(v);
}
// the same css for most inferred types: keep the first as a:, and only those that differ
let lines = [];
for (const [root, list] of table) {
  const w = list.find(([k]) => k === 'a:word');
  for (const [k, r] of list) {
    if (k.endsWith('/a')) { const b = one(root, k.slice(0, -1) + 'm'); if (b && b.css.split('{m}%').join('{m}') === r.css) continue; }
    const m = /^(a|h):([\w-]+)(\/.*)?$/.exec(k);
    if (m && w && !k.startsWith(w[0])) { const b = one(root, w[0] + (m[3] || '')); if (b && b.css === r.css && b.props === r.props) continue; }
    lines.push([root, w && k.startsWith(w[0]) ? 'a:' + k.slice(w[0].length) : k, r.props || '', r.sort, r.css].join('\t'));
  }
}
const vs = [];
const names = new Set(ds0.theme.namespace('--breakpoint').keys());
for (const [name, v] of ds0.variants.entries()) {
  if (names.has(name)) { if (name === 'sm') vs.push(['min', v.order, 'b', '', '', '', v.compounds].join('\t')); continue; }
  if (name === 'min') continue;
  let steps = [], extra = '', group = '';
  if (v.kind === 'static') {
    const me = '.' + CSS_escape(name + ':flex'), nodes = ask(ds0, name + ':flex');
    const go = (n, ats, sel) => { if (n.kind === 'at-rule' && n.name !== '@property') for (const x of n.nodes) go(x, [...ats, `${n.name} ${n.params}`.trim()], sel);
      else if (n.kind === 'rule') { steps.push([...ats, n.selector.split(me).join('&')].join(' >> ')); extra ||= n.nodes.filter((d) => d.property !== 'display').map((d) => `${d.property}:${d.value};`).join(''); } };
    for (const n of nodes) go(n, [], '&'); group = print(nodes, '').props || '';
  }
  vs.push([name, v.order, v.kind[0], steps.join(' ;; '), extra, group, v.compounds].join('\t'));
}
const bodies = new Map(); for (const l of lines) { const b = l.split('\t')[4]; if (!bodies.has(b)) bodies.set(b, bodies.size); }
const text = ['# Tailwind CSS ' + JSON.parse(fs.readFileSync(T + '/package.json')).version + "'s utilities as templates (MIT, Copyright (c) Tailwind Labs, Inc.), made by tools/tailwind-table.mjs",
  '#order', order.join(' '), '#props', ...[...props].map(([k, v]) => k + '|' + v), '#groups', ...groups.keys(), '#variants', ...vs, '#bodies', ...bodies.keys(), '#roots', [...table.keys()].filter((r) => roots.includes(r)).join(' '),
  '#lines', ...lines.map((l) => { const x = l.split('\t'); x[4] = bodies.get(x[4]); return x.join('\t'); })].join('\n') + '\n';
console.error(`listed classes ${list.length}, explicit ${extra}, lines ${lines.length}, bodies ${bodies.size}, bytes ${text.length}, groups ${groups.size}, variants ${vs.length}`);
for (const [r, v] of Object.entries(why).sort((a, b) => b[1].length - a[1].length).slice(0, 14)) console.error('  ', r, v.length, v.slice(0, 12).join(' '));
if (/\n(?=\s*\n)/.test(text)) console.error('blank line');
const out = process.argv.indexOf('--out');
if (out > 0) fs.writeFileSync(process.argv[out + 1], text);

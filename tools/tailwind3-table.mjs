// Makes js/serve/tailwind3.txt: Tailwind CSS v3's own utilities as CSS templates, by calling the real
// ones (MIT, Tailwind Labs) with marker values.
//   node tools/tailwind3-table.mjs path/to/node_modules/tailwindcss [--out FILE]
//
// In the order they're registered, one a line, tab-separated:
//   d  group  css                                         what "@defaults group" stands for
//   s  plugin  class  css                                 a fixed class ("&" in css: the class)
//   c  name r g b|...                                    the named colours
//   m  plugin  call  root  section  flags  types  mods  css  css2    a root that takes a value
//      call: roots with the same number were registered together, so they sort as one
//      section: the theme's; flags: n takes a minus, d leaves DEFAULT out; mods: the section of its modifiers
//      css: {v} the value; for colours {c} the colour, {a:--x} with its opacity from --x, {0} at opacity 0,
//      and css2 for values whose colour can't be read; {T:path|or} is the theme's
//      css2 of others: "0=css" or "none=css", when that value makes something else
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const T = path.resolve(process.argv[2]), at = process.argv.indexOf('--out');
const out = at > 0 ? process.argv[at + 1] : new URL('../js/serve/tailwind3.txt', import.meta.url).pathname;
const { corePlugins } = createRequire(import.meta.url)(T + '/lib/corePlugins.js');
const SPECIAL = ['preflight', 'container'];             // (in serve/tailwind3.tn)

const kebab = (k) => k.startsWith('--') ? k : k.replace(/([A-Z])/g, '-$1').replace(/^ms-/, '-ms-').toLowerCase();
function css(o) {
  let s = '';
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined) continue;
    if (k.startsWith('@defaults')) s += k + ';';
    else if (typeof v === 'object' && !Array.isArray(v)) s += `${k}{${css(v)}}`;
    else for (const x of [].concat(v)) s += `${kebab(k)}:${x === ' ' || x === '' ? '/**/' : x};`;
  }
  return s;
}
const one = (r) => css(Object.assign({}, ...[].concat(r).filter(Boolean)));
const lines = [];
for (const [name, plugin] of Object.entries(corePlugins)) {
  if (SPECIAL.includes(name)) continue;
  let call = 0;
  const theme = (p, d) => p.includes('.') ? `{T:${p}|${d ?? ''}}` : p === 'keyframes' ? {} : { ['\u00a7' + p]: 'x', DEFAULT: 'x' };
  const section = (v) => { const k = Object.keys(v ?? {}).find((k) => k[0] === '\u00a7'); return k ? k.slice(1) : ''; };
  plugin({
    theme, config: (k, d) => d ?? {}, corePlugins: () => true, prefix: (x) => x, e: (x) => x, variants: () => [],
    addDefaults: (g, o) => lines.push(['d', g, css(o).replace(/--tw-ring-color:[^;]*;/, '--tw-ring-color:{ring};')]),
    addUtilities: (u) => {
      for (const o of [].concat(u)) for (const [sel, d] of Object.entries(o)) {
        const c = /^\.([\w-]+)/.exec(sel)[1], rest = sel.slice(c.length + 1);
        lines.push(['s', name, c, rest ? `&${rest}{${css(d)}}` : css(d)]);
      }
    },
    matchUtilities: (us, o = {}) => {
      call++;
      const types = [].concat(o.type ?? 'any').map((t) => Array.isArray(t) ? t[0] + (t[1]?.preferOnConflict ? '!' : '') : t);
      const color = types.includes('color');
      const flags = (o.supportsNegativeValues ? 'n' : '') + (o.values && !('DEFAULT' in o.values) ? 'd' : '');
      for (const [root, f] of Object.entries(us)) {
        let a, b = '';
        if (color) {
          a = one(f('rgb(1 2 3)', {})).replace(/rgb\(1 2 3 \/ var\((--[\w-]+), 1\)\)/g, '{a:$1}').replaceAll('rgb(1 2 3 / 0)', '{0}').replaceAll('rgb(1 2 3)', '{c}');
          b = one(f('zqv', {})).replaceAll('zqv', '{v}');
        } else {
          a = one(f('zqv', {})).replaceAll('zqv', '{v}');
          for (const v of ['0', 'none']) { const r = one(f(v, {})); if (r !== a.replaceAll('{v}', v) && root !== 'shadow') b += (b && '\u0001') + v + '=' + r; }
        }
        lines.push(['m', name, call, root, section(o.values), flags, types.join(' '), o.modifiers ? section(o.modifiers) : '', a, b]);
      }
    },
  });
}
const names = createRequire(import.meta.url)(T + '/lib/util/colorNames.js').default;
lines.push(['c', Object.entries(names).map(([k, v]) => `${k} ${v.join(' ')}`).join('|')]);
const v = JSON.parse(fs.readFileSync(T + '/package.json', 'utf8')).version;
fs.writeFileSync(out, `# tailwindcss ${v} (MIT, Tailwind Labs), by tools/tailwind3-table.mjs\n` + lines.map((l) => l.join('\t')).join('\n') + '\n');
console.log(`${lines.length} lines, ${fs.statSync(out).size} bytes`);

// Makes js/serve/tw4/: the theme Tailwind CSS v4 gives JavaScript plugins and configs (MIT, Tailwind
// Labs), laid out as v3 has it, for the reader both share (serve/tailwind3_config.tn).
//   node tools/tailwind4-theme.mjs path/to/node_modules/tailwindcss
// A section that also takes bare numbers says how in __BARE_VALUE__: "{n}px". Colours come from the
// stylesheet's own --color-*, so `colors` is empty here.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const T = path.resolve(process.argv[2]), OUT = path.join(import.meta.dirname, '../js/serve/tw4');
const theme = (await import(pathToFileURL(T + '/dist/default-theme.mjs'))).default;
const colors = (await import(pathToFileURL(T + '/dist/colors.mjs'))).default;
const bare = (f) => { const v = f({ value: '7', fraction: null, kind: 'named' }); return v === undefined ? undefined : v.replace('7', '{n}'); };
const plain = (o) => { const { __BARE_VALUE__: b, ...rest } = o; const n = b && bare(b); return n ? { ...rest, __BARE_VALUE__: n } : rest; };
let out = `// ${JSON.parse(fs.readFileSync(T + '/package.json')).version}: made by tools/tailwind4-theme.mjs\nmodule.exports = { theme: {\n`;
for (const [k, v] of Object.entries(theme)) {
  if (k === 'colors') { out += '  colors: {},\n'; continue; }
  if (typeof v !== 'function') { out += `  ${k}: ${JSON.stringify(plain(v))},\n`; continue; }
  const made = v({ theme: () => ({}) });
  out += `  ${k}: ${String(v).replace(/\.\.\.[a-zA-Z_$]+(?=[,}])/g, () => `__BARE_VALUE__:${JSON.stringify(bare(made.__BARE_VALUE__))}`)},\n`;
}
fs.mkdirSync(OUT + '/stubs', { recursive: true }); fs.mkdirSync(OUT + '/lib/public', { recursive: true });
fs.writeFileSync(OUT + '/stubs/config.full.js', out + '} };\n');
fs.writeFileSync(OUT + '/lib/public/colors.js', `const _default = ${JSON.stringify(colors)};\nmodule.exports = _default;\n`);

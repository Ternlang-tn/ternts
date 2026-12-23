// Our Tailwind v3 (serve/tailwind3*.tn) against the real one: the same rules in the same order, for
// every class it lists, variants, arbitrary values, a shadcn-style config with a plugin, and @apply.
//   node tests/tailwind3.mjs path/to/node_modules/tailwindcss TW3TOOL [CONFIG SHEET CLASSES]
//   ONLY=name runs one of them; KEEP=path keeps both outputs.
//   (TW3TOOL: tern build tw3tool.tn; the last three compare an app's own)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process';
const T = fs.realpathSync(process.argv[2]), TOOL = path.resolve(process.argv[3]);
const req = createRequire(T + '/package.json');
const tailwind = req(T), postcss = req('postcss'), resolveConfig = req(T + '/resolveConfig.js');
const { createContext } = req(T + '/lib/lib/setupContextUtils.js');
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tw3-')));
fs.mkdirSync(dir + '/node_modules'); fs.symlinkSync(T, dir + '/node_modules/tailwindcss');

const tidy = (s) => s.replace(/\s+/g, ' ').replace(/ ?([,>~+]) ?/g, '$1').replace(/ \)/g, ')').replace(/\\2c ?/g, '\\,').replace(/(\\3\d) /g, '$1').trim();
function flat(root) {                    // [at-rules, selector, declarations] in order; neighbours joined
  const out = [], frames = new Set();
  const go = (n, ats) => {
    if (n.type === 'atrule' && /keyframes$/.test(n.name)) { frames.add(tidy(n.toString()).replace(/content:var\(--tw-content\);/g, '').replace(/content: var\(--tw-content\); ?/g, '').replace(/;? ?}/g, '}').replace(/\{ /g, '{')); return; }
    if (n.type === 'atrule' && n.nodes) { for (const k of n.nodes) go(k, [...ats, tidy(`@${n.name} ${n.params}`)]); return; }
    if (n.type === 'atrule') { out.push([ats.join(' '), '@', new Map([[tidy(n.toString()), '']])]); return; }
    if (n.type !== 'rule') return;
    const d = new Map();
    for (const k of n.nodes) if (k.type === 'decl') { d.delete(k.prop); d.set(k.prop, tidy(k.value) + (k.important ? '!' : '')); } else if (k.type !== 'comment') go(k, [...ats, tidy(n.selector)]);
    const last = out.at(-1), at = ats.join(' '), sel = tidy(n.selector);
    if (last && last[0] === at && last[1] === sel) for (const [p, v] of d) { last[2].delete(p); last[2].set(p, v); }
    else if (d.size) out.push([at, sel, d]);
  };
  for (const n of root.nodes) go(n, []);
  // (the real one repeats container's rules under a variant)
  const seen = new Set(), key = ([a, s, d]) => a + s + [...d].join();
  return [out.filter((r) => !/container/.test(r[1]) || !seen.has(key(r)) && seen.add(key(r))).map(([a, s, d]) => `${a} | ${s} | ${[...d].map(([p, v]) => p + ':' + v).join(';')}`), [...frames].sort()];
}
async function compare(name, configFile, sheet, classes) {
  if (process.env.ONLY && process.env.ONLY !== name) return;
  if (path.dirname(configFile) === dir) for (const f of fs.readdirSync(dir)) if (f.startsWith('tailwind.config') && f !== path.basename(configFile)) fs.rmSync(path.join(dir, f));
  const f = path.join(path.dirname(configFile), 'in.css'), g = path.join(dir, 'classes');
  const own = fs.existsSync(sheet), file = own ? sheet : f; if (!own) fs.writeFileSync(f, sheet);
  fs.writeFileSync(g, classes.join('\n'));
  const at = Date.now();
  const mine = execFileSync(TOOL, [file, g, 'js/serve'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const took = Date.now() - at;
  for (const f of Object.keys(req.cache)) if (f.startsWith(dir)) delete req.cache[f]; // (every case writes the same file)
  let conf = req('./lib/lib/load-config.js').loadConfig(configFile); conf = conf.default ?? conf;
  const log = console.warn; console.warn = () => {}; const err = console.error; console.error = () => {};
  const real = (await postcss([tailwind({ ...conf, content: { files: [{ raw: classes.join('\n') }], extract: (s) => s.split(/\s+/) } })]).process(fs.readFileSync(file, 'utf8'), { from: file })).css;
  console.warn = log; console.error = err;
  if (process.env.KEEP) { fs.writeFileSync(process.env.KEEP + '.real.css', real); fs.writeFileSync(process.env.KEEP + '.ours.css', mine); }
  const [a, fa] = flat(postcss.parse(real)), [b, fb] = flat(postcss.parse(mine)), A = new Set(a), B = new Set(b);
  const missing = a.filter((x) => !B.has(x)), extra = b.filter((x) => !A.has(x));
  const x = a.filter((r) => B.has(r)), y = b.filter((r) => A.has(r));
  let moved = 0, first = '';
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) { moved++; first ||= `\n     real ${x[i]}\n     ours ${y[i]}`; }
  const frames = fa.join() === fb.join();
  const ok = !missing.length && !extra.length && !moved && frames;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${classes.length} classes, ${a.length} rules in ${took} ms; ${missing.length} missing, ${extra.length} extra, ${moved} out of order${frames ? '' : `; keyframes differ (${fa.length}, ${fb.length})`}`);
  const n = +(process.env.SHOW || 6), pick = (l) => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / n)) === 0).slice(0, n);
  if (!ok) { for (const m of pick(missing)) console.log('  -  ' + m.slice(0, 300)); for (const m of pick(extra)) console.log('  +  ' + m.slice(0, 300)); if (first) console.log('  order:' + first.slice(0, 500)); process.exitCode = 1; }
}
if (process.argv[4]) { await compare('the app', path.resolve(process.argv[4]), path.resolve(process.argv[5]), fs.readFileSync(process.argv[6], 'utf8').split('\n').filter(Boolean)); process.exit(); }

const write = (name, text) => { const f = path.join(dir, name); fs.writeFileSync(f, text); return f; };
const ALL = '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n';
const listed = (conf) => { const err = console.error; console.error = () => {}; const l = createContext(resolveConfig(conf)).getClassList().filter((c) => typeof c === 'string' && c !== '*'); console.error = err; return l; };
const plain = () => write('tailwind.config.js', 'module.exports = { content: [] }');
const every = listed({ content: [] });
const some = (n, l = every) => l.filter((_, i) => i % n === 0);
await compare('every class', plain(), ALL, every);
await compare('opacity', plain(), ALL, some(3).filter((c) => /-(\d00|black|transparent|current)$/.test(c)).flatMap((c) => [c + '/50', c + '/[0.37]', c + '/[var(--o)]', c + '/33']));
const VARIANTS = ['hover', 'focus', 'first', 'odd', 'visited', 'before', 'after', 'marker', 'selection', 'file', 'placeholder', 'open', 'disabled', '*', 'dark', 'sm', 'md', '2xl', 'max-md', 'max-lg', 'min-[500px]', 'max-[700px]', 'print', 'portrait', 'ltr', 'rtl', 'motion-safe', 'contrast-more', 'group-hover', 'group-focus/menu', 'peer-checked', 'peer-disabled/x', 'group-[.on]', 'group-[&:nth-child(3)]/y', 'peer-[:nth-child(2)_&]', 'has-[:checked]', 'group-has-[a]', 'peer-has-[b]/q', 'aria-expanded', 'aria-[sort=ascending]', 'group-aria-selected', 'data-[state=open]', 'data-[size]', 'group-data-[side=left]/z', 'peer-data-[x=y]', 'supports-[display:grid]', 'supports-[backdrop-filter]', 'supports-[(a:b)or(c:d)]', '[&>svg]', '[&_p]', '[&:not(:first-child)]', '[@media(min-width:900px)]', '[@supports(display:grid)]', 'forced-colors'];
const ON = ['p-4', 'text-red-500', 'bg-blue-500/50', 'space-x-2', 'divide-x', 'container', 'placeholder-red-500', 'animate-spin', 'content-["x"]', '!mt-2', '-mt-2', '[mask:none]', 'border', 'truncate'];
await compare('variants', plain(), ALL, VARIANTS.flatMap((v) => ON.map((c) => v + ':' + c)));
await compare('two variants', plain(), ALL, VARIANTS.flatMap((v) => VARIANTS.flatMap((w) => v === w ? [] : [`${v}:${w}:p-4`, `${v}:${w}:text-red-500`])));
await compare('three variants', plain(), ALL, VARIANTS.flatMap((v, i) => VARIANTS.map((w, k) => [v, w, VARIANTS[(i * 7 + k * 3) % VARIANTS.length], ON[(i + k) % ON.length]])).filter((l) => new Set(l).size === 4).map((l) => l.join(':')));
const VALUES = ['13px', '1.5rem', '-3px', '50%', '3', '0', '1.5', '#fff', '#abcd', '#12345678', 'red', 'rgb(1,2,3)', 'rgb(1_2_3_/_0.5)', 'rgba(1,2,3,0.4)', 'hsl(var(--x))', 'hsl(10_20%_30%)', 'var(--x)', '--x', 'length:var(--x)', 'color:var(--x)', 'url(/a_b.png)', "url('/x.png')", 'calc(100%-1rem)', 'calc(1px+2px*3)', 'min(10px,50%)', 'clamp(1rem,2vw,3rem)', 'linear-gradient(to_right,red,blue)', 'center_top_1rem', 'position:200px', '1fr_auto', 'repeat(2,minmax(0,1fr))', '0_0_10px_red', '0_1px_2px_rgba(0,0,0,0.5),inset_0_0_1px_#000', 'inset_0_1px_0,rgb(1_2_3)', 'theme(spacing.4)', 'theme(colors.red.500/50%)', 'calc(theme(spacing.4)+1px)', 'thin', 'smaller', 'x-large', 'serif', "'Open_Sans'", 'span_2', '2/3', 'a\\_b', 'foo', 'auto', 'opacity,transform', '200ms', 'cubic-bezier(0.1,0.2,0.3,1)', 'spin_1s_linear_infinite', '45deg', 'size:10px_20px', 'image:var(--x)', 'number:var(--n)', 'family-name:var(--f)', 'percentage:var(--p)', 'shadow:var(--s)', 'bad:1', 'a:b'];
const roots = [...new Set(every.filter((c) => /-/.test(c)).flatMap((c) => c.replace(/^-/, '').split('-').map((_, i, p) => p.slice(0, i + 1).join('-'))))];
await compare('bare roots', plain(), ALL, roots.flatMap((r) => [r, '-' + r, r + '-', r + '-foo']));
for (const half of [0, 1]) await compare('arbitrary values ' + half, plain(), ALL, roots.filter((_, i) => i % 2 === half).flatMap((r) => VALUES.flatMap((v) => [`${r}-[${v}]`, ...(/^[-\d.]+(px|rem|%|deg)?$|var|calc/.test(v) ? [`-${r}-[${v}]`] : [])])));
await compare('arbitrary properties', plain(), ALL, ['[mask-type:luminance]', 'hover:[mask-type:alpha]', '[--x:1px]', '[color:theme(colors.red.500)]', '[z-index:3]', '![display:none]', '[background:url(/a_b.png)]', '[Foo:bar]', '[a:b:c]', 'text-lg/7', 'text-sm/[17px]', 'text-xl/none', 'text-[13px]/6', 'text-[13px]/[20px]', 'text-lg/nope', 'md:text-lg/7']);

const CONFIG = `
const { fontFamily } = require('tailwindcss/defaultTheme');
const colors = require('tailwindcss/colors');
const plugin = require('tailwindcss/plugin');
/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  safelist: ['bg-brand', { pattern: /^text-(sm|lg)$/, variants: ['md'] }],
  theme: {
    container: { center: true, padding: { DEFAULT: '1rem', lg: '2rem' }, screens: { lg: '900px', '2xl': '1400px' } },
    extend: {
      screens: { xs: '400px', '3xl': '2000px' },
      fontFamily: { sans: ['Inter', ...fontFamily.sans], fancy: [['A', 'B'], { fontFeatureSettings: '"ss01"' }] },
      fontSize: { xxs: '.6rem', big: ['3rem', { lineHeight: '1.1', letterSpacing: '-0.02em', fontWeight: '700' }] },
      colors: {
        border: 'hsl(var(--border))', background: 'hsl(var(--background) / <alpha-value>)', link: colors.sky[500],
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'var(--pf)', deep: { 1: '#123', DEFAULT: 'rgb(1 2 3)' } }, brand: '#0af',
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)' },
      spacing: { 13: '3.25rem', 'a.b': '7px' },
      width: ({ theme }) => ({ side: theme('spacing.13'), half: \`calc(\${theme('spacing.4')} / 2)\` }),
      minHeight: (theme) => ({ ...theme('spacing'), hero: '80vh' }),
      keyframes: { 'accordion-down': { from: { height: '0' }, to: { height: 'var(--h)' } } },
      animation: { 'accordion-down': 'accordion-down 0.2s ease-out' },
      boxShadow: { glow: '0 0 10px 2px rgb(1 2 3 / 0.5), inset 0 0 1px red', none2: 'none' },
      dropShadow: { two: ['0 1px 1px red', '0 2px 2px blue'] },
      data: { active: 'state="active"' }, aria: { current: 'current="page"' }, supports: { grid: 'display: grid' },
    },
  },
  presets: [require('./preset'), require('shared-preset')],
  plugins: [require('./local-plugin'), require('./options-plugin')({ size: '3px' }),
    plugin(function ({ addUtilities, addComponents, addBase, addVariant, matchUtilities, theme }) {
      addBase({ h1: { fontSize: theme('fontSize.2xl[0]'), color: theme('colors.primary.foreground') } });
      addComponents({ '.card': { padding: theme('spacing.4'), '&:hover': { color: 'red' }, '.dark &': { color: 'blue' }, '@media (min-width: 5px)': { margin: 0 } } });
      addUtilities({ '.scrollbar-none': { scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' } } });
      addVariant('hocus', ['&:hover', '&:focus']);
      addVariant('inside', '.outer &');
      matchUtilities({ 'text-glow': (value) => ({ textShadow: \`0 0 \${value} red\` }) }, { values: theme('spacing'), supportsNegativeValues: true });
    }),
  ],
};`;
const SHEET = `@tailwind base;
@tailwind components;
@tailwind utilities;
@layer base { :root { --border: 1 2% 3%; } .dark { --border: 3 2% 1%; } * { @apply border-border; } body { @apply bg-background text-primary-foreground; font-feature-settings: "x"; } }
@layer components { .btn { @apply inline-flex px-4 py-2 rounded-md hover:bg-primary/90 md:px-13 dark:text-link; color: red; } .btn-big { @apply btn text-big !important; } .never { color: red } .btn:hover > .icon { color: theme('colors.brand') } }
@layer utilities { .no-bar::-webkit-scrollbar { display: none } .tap { width: theme(spacing.13); margin: theme('spacing[2.5]') } @media (min-width: 9px) { .tap { width: 1px } } }
.plain { @apply flex group-hover:p-2 space-y-4; color: theme('colors.red.500 / 40%'); }
.other { @apply plain2; } .plain2 { color: green } .plain2:focus { color: blue }
@screen md { .m { color: red } } @media screen(lg) { .n { color: red } }`;
fs.writeFileSync(dir + '/x', '');
write('preset.js', "module.exports = { theme: { extend: { colors: ({ colors }) => ({ warm: colors.amber[300] }), spacing: { huge: '99rem' } } }, plugins: [({ addUtilities }) => addUtilities({ '.from-preset': { color: 'red' } })] }");
fs.mkdirSync(dir + '/more'); fs.mkdirSync(dir + '/more/shared-preset'); write('more/shared-preset/index.js', "const lib = require('./lib'); module.exports = { presets: [], theme: { extend: { zIndex: lib.z, maxWidth: ({ theme }) => ({ odd: theme('spacing.4') }) } } }"); write('more/shared-preset/lib.js', "exports.z = { top: '999' }"); write('more/shared-preset/package.json', '{"main":"index.js"}');
fs.symlinkSync(dir + '/more/shared-preset', dir + '/node_modules/shared-preset');
write('local-plugin.js', "const plugin = require('tailwindcss/plugin'); module.exports = plugin(({ addUtilities }) => addUtilities({ '.local': { color: 'blue' } }), { theme: { extend: { spacing: { plugged: '77px' } } } })");
write('options-plugin.js', "const plugin = require('tailwindcss/plugin'); module.exports = plugin.withOptions((o = {}) => ({ addComponents }) => addComponents({ '.opt': { width: o.size ?? '1px' } }), () => ({ theme: { extend: { zIndex: { opt: '5' } } } }))");
const conf = write('tailwind.config.cjs', CONFIG);
const own = listed(req(conf)); const ownOnly = own.filter((c) => !every.includes(c));
const USED = ['from-preset', 'local', 'opt', 'z-opt', 'z-top', 'max-w-odd', 'text-warm', 'p-huge', 'p-plugged', 'btn', 'btn-big', 'icon', 'no-bar', 'tap', 'md:btn', 'hover:tap', 'dark:no-bar', 'card', 'md:card', 'hocus:p-2', 'inside:p-2', 'group-hover:hocus:p-2', 'scrollbar-none', 'lg:scrollbar-none', 'text-glow-4', '-text-glow-4', 'text-glow-[3px]', 'md:text-glow-px', 'container', 'md:container', 'xs:p-1', '3xl:p-1', 'max-xs:p-1', 'data-active:p-1', 'group-data-active:p-1', 'aria-current:p-1', 'supports-grid:p-1', 'animate-accordion-down', 'md:animate-accordion-down', 'bg-background/40', 'bg-border/40', 'text-primary-foreground/50', 'from-background', 'via-border', 'to-primary-deep', 'ring-background', 'shadow-background', 'fill-background', 'drop-shadow-two', 'shadow-glow', 'dark:hover:bg-primary-deep/20', 'dark:sm:p-2', 'sm:dark:p-2'];
await compare('own config', conf, SHEET, [...ownOnly, ...USED, ...some(9)]);
await compare('important', write('tailwind.config.js', "module.exports = { content: [], important: true, darkMode: 'selector' }"), ALL, [...some(40), 'dark:p-2', 'md:hover:p-2', '!p-3', 'container']);
await compare('important selector', write('tailwind.config.js', "module.exports = { content: [], important: '#app', darkMode: ['class', '[data-mode=\"dark\"]'] }"), ALL, [...some(40), 'dark:p-2', 'md:hover:p-2', 'group-hover:p-2', 'before:p-2', 'space-x-2', 'container']);
await compare('prefix', write('tailwind.config.js', "module.exports = { content: [], prefix: 'tw-', corePlugins: { preflight: false, float: false }, theme: { screens: { a: '10px', b: { min: '20px', max: '30px' }, c: { raw: 'print' } }, colors: { x: '#123' } } }"), ALL, ['tw-p-4', 'tw--mt-2', '-tw-mt-2', 'p-4', 'hover:tw-p-4', 'tw-group', 'group-hover:tw-p-4', 'tw-bg-x', 'tw-bg-red-500', 'tw-float-left', 'a:tw-p-1', 'b:tw-p-1', 'c:tw-p-1', 'max-a:tw-p-1', 'tw-animate-spin', 'tw-container', 'tw-space-x-2']);

// Tailwind's own plugins, when they're installed beside it.
const own3 = path.join(path.dirname(T), '@tailwindcss');
if (fs.existsSync(own3 + '/typography')) {
  fs.symlinkSync(own3, dir + '/node_modules/@tailwindcss');
  const with3 = (name, text, words) => compare(name, write('tailwind.config.js', `module.exports = { content: [], ${text} }`), ALL, words.split(' '));
  const PROSE = 'prose prose-sm prose-base prose-lg prose-2xl prose-invert prose-slate prose-red max-w-prose prose-a:text-red-500 prose-headings:mt-2 prose-lead:p-1 dark:prose-invert not-prose md:prose-xl hover:prose-li:p-2';
  await with3('typography', "plugins: [require('@tailwindcss/typography')]", PROSE);
  await with3('typography, changed', "prefix: 'x-', theme: { extend: { typography: ({ theme }) => ({ DEFAULT: { css: { color: theme('colors.red.500'), a: { '&:hover': { color: 'blue' } }, 'h1, h2': { margin: 0 } } }, tiny: { css: [{ fontSize: '9px', '> *': { padding: '1px' } }, { p: { margin: 0 } }] } }) } }, plugins: [require('@tailwindcss/typography')({ className: 'rich' })]", 'x-rich x-rich-tiny x-rich-lg rich-a:x-p-2 md:x-rich x-not-rich x-p-2');
  const FORMS = 'form-input form-textarea form-select form-multiselect form-checkbox form-radio md:form-input lg:hover:form-checkbox focus:form-radio p-2';
  await with3('forms', "plugins: [require('@tailwindcss/forms')]", FORMS);
  await with3('forms, classes only', "theme: { extend: { colors: { gray: { 500: '#ffffff' } } } }, plugins: [require('@tailwindcss/forms')({ strategy: 'class' })]", FORMS);
  await with3('aspect ratio', "plugins: [require('@tailwindcss/aspect-ratio')]", 'aspect-w-16 aspect-h-9 md:aspect-w-4 aspect-none');
  await with3('container queries', "theme: { extend: { containers: { huge: '100rem' } } }, plugins: [require('@tailwindcss/container-queries')]", '@container @container/main @container-normal/x @lg:p-4 @lg/main:p-4 @[300px]:p-4 @[300px]/b:p-4 @[300px]/a:p-4 @[9rem]:p-4 @[foo]:p-4 @xs:p-4 @7xl:p-4 @huge:p-4 @sm:@lg:p-1 md:@lg:p-1 hover:@lg/main:p-1');
  await with3('matchVariant', "plugins: [({ matchVariant }) => { matchVariant('nth', (v) => `&:nth-child(${v})`, { values: { 1: '1', 3: '3', 2: '2' }, sort: (a, b) => parseInt(b.value) - parseInt(a.value) }); matchVariant('in', (v) => [`.${v} &`, `#${v} &`], { values: { a: 'aa', DEFAULT: 'dd' } }) }]", 'nth-1:p-1 nth-2:p-1 nth-3:p-1 nth-[5]:p-1 nth-[4]:p-1 in:p-1 in-a:p-1 in-[zz]:p-1');
}
fs.rmSync(dir, { recursive: true, force: true });

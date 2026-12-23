// Tailwind v4 with JavaScript plugins and configs (serve/tailwind4.tn) against the real engine.
//   node tests/tailwind4.mjs path/to/node_modules/tailwindcss(v4) PLUGINS TW3TOOL     (ONLY=name for one)
// PLUGINS: a node_modules with @tailwindcss/{typography,forms,aspect-ratio} and tailwindcss-animate.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url'; import { execFileSync } from 'node:child_process'; import { diff } from './tw-compare.mjs';
const [T, PLUGINS, TOOL] = process.argv.slice(2).map((x) => path.resolve(x));
const tw = await import(pathToFileURL(T + '/dist/lib.mjs'));
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tw4-')));
fs.mkdirSync(dir + '/node_modules');
for (const f of fs.readdirSync(PLUGINS)) if (f !== 'tailwindcss' && !f.startsWith('.')) fs.cpSync(path.join(PLUGINS, f), path.join(dir, 'node_modules', f), { recursive: true }); // (copied: they load the tailwindcss beside them)
fs.symlinkSync(T, dir + '/node_modules/tailwindcss');
const all = (await tw.__unstable__loadDesignSystem(fs.readFileSync(T + '/index.css', 'utf8'), { base: '/' })).getClassList().map(([c]) => c);
let n = 0;
async function compare(name, sheet, classes, files = {}) {
  if (process.env.ONLY && process.env.ONLY !== name) return;
  const at = path.join(dir, String(n++)); fs.mkdirSync(at); fs.writeFileSync(at + '/package.json', '{}');
  for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(at, f), t);
  fs.writeFileSync(at + '/in.css', sheet); fs.writeFileSync(at + '/classes', classes.join('\n'));
  const t0 = Date.now(); const mine = execFileSync(TOOL, [at + '/in.css', at + '/classes', 'js/serve', '4'], { encoding: 'utf8', maxBuffer: 1 << 28 }); const took = Date.now() - t0;
  const req = createRequire(at + '/x.js');
  const c = await tw.compile(sheet, { base: at, polyfills: 0,
    loadStylesheet: async (id) => ({ path: id, base: at, content: fs.readFileSync(T + '/' + (id === 'tailwindcss' ? 'index.css' : id.slice(12) + (id.endsWith('.css') ? '' : '.css')), 'utf8') }),
    loadModule: async (id, base) => { const p = req.resolve(id); const m = p.endsWith('.mjs') ? await import(pathToFileURL(p)) : req(p); return { path: p, base: path.dirname(p), module: m.default ?? m }; } });
  diff(name, c.build(classes), mine, classes, took);
}
const some = all.filter((_, i) => i % 40 === 0);
const prose = ['prose', 'prose-sm', 'prose-lg', 'prose-invert', 'prose-slate', 'md:prose', 'dark:prose-invert', 'prose-headings:underline', 'prose-a:text-blue-600', 'hover:prose-a:font-bold', 'prose-code:before:content-none', 'max-w-none', 'not-prose', 'prose-2xl!'];
await compare('typography', '@import "tailwindcss"; @plugin "@tailwindcss/typography";', [...prose, 'p-4']);
await compare('typography with a class name', '@import "tailwindcss"; @plugin "@tailwindcss/typography" { className: wysiwyg; }', prose.map((c) => c.replaceAll('prose', 'wysiwyg')));
await compare('forms', '@import "tailwindcss"; @plugin "@tailwindcss/forms";', ['form-input', 'form-select', 'form-checkbox', 'form-radio', 'form-multiselect', 'md:form-textarea', 'focus:ring-2']);
await compare('forms by class', '@import "tailwindcss"; @plugin "@tailwindcss/forms" { strategy: "class"; }', ['form-input', 'form-select', 'form-checkbox', 'hover:form-radio']);
await compare('forms and typography on an own theme', '@import "tailwindcss"; @theme { --color-gray-500: #123; --color-blue-600: red; --radius-none: 1px; --text-base: 17px; --spacing: 5px; } @plugin "@tailwindcss/forms"; @plugin "@tailwindcss/typography";', ['form-input', 'prose', 'text-base', 'rounded-none']);
const anim = ['animate-in', 'animate-out', 'fade-in', 'fade-in-50', 'fade-out-0', 'zoom-in-95', 'zoom-out-[0.4]', 'spin-in-45', 'spin-in', '-spin-in-90', 'slide-in-from-top', 'slide-in-from-top-2', 'slide-in-from-left-1/2', 'slide-out-to-right-full', 'slide-out-to-left-[48%]', 'duration-200', 'duration-700', 'delay-150', 'ease-in-out', 'fill-mode-forwards', 'repeat-infinite', 'repeat-2', 'running', 'paused', 'direction-reverse', 'data-[state=open]:animate-in', 'md:fade-in-25', 'animate-in!', 'sm:data-[side=top]:slide-in-from-bottom-2'];
await compare('tailwindcss-animate', '@import "tailwindcss"; @plugin "tailwindcss-animate";', anim);
await compare('aspect-ratio', '@import "tailwindcss"; @plugin "@tailwindcss/aspect-ratio";', ['aspect-w-16', 'aspect-h-9', 'aspect-none', 'md:aspect-w-4', 'aspect-w-[7]', 'aspect-video', 'aspect-16/9']);
await compare('own plugin', '@import "tailwindcss"; @plugin "./p.js"; @plugin "./q.mjs" { size: 3; kinds: one, two; deep: true; } .x { @apply btn tab-4 hocus:underline content-visible; } @custom-variant late (&:last-child);',
  ['btn', 'btn-lg', 'md:btn', 'hover:btn', 'btn!', 'content-visible', 'tab', 'tab-2', 'tab-github', 'tab-[7]', 'tab-13', 'glow-red-500', 'glow-red-500/50', 'glow-[#123]', 'glow-[#123]/20', 'glow-current', 'glow-[3px]', 'glow-(--x)', 'glow-(color:--x)', 'pull-2', '-pull-2', 'pull-[3px]', 'pull-1/2', 'pull-7', 'mix-a/b', 'mix-a/[x]', 'mix-a', 'hocus:p-1', 'print2:p-1', 'nested:p-1', 'obj:p-1', 'both:p-1', 'nth-3:p-1', 'nthx-1:p-1', 'nthx-2:p-1', 'nthx-[7]:p-1', 'nthx-[2n+1]:p-1', 'nthx-9:p-1', 'nthx:p-1', 'group-hocus:p-1', 'peer-hocus:p-1', 'not-hocus:p-1', 'has-hocus:p-1', 'group-nthx-2:p-1', 'nthx-1:hocus:p-1', 'hocus:nthx-1:p-1', 'late:p-1', 'hover:p-1', 'md:p-1', 'above-lg:p-1', 'above-sm:p-1', 'above-[900px]:p-1', 'above-md:p-1', 'q-one', 'q-two', 'card', 'card-title', 'flex', 'opsz-50', 'opsz-33', 'opsz-7.5', 'spc-4', 'spc-px', 'spc-7', 'spc-13'],
  { 'p.js': `const plugin = require('tailwindcss/plugin'); const f = require('tailwindcss/lib/util/flattenColorPalette'), flatten = f.default || f;
module.exports = plugin(function ({ addBase, addUtilities, addComponents, addVariant, matchUtilities, matchVariant, theme, e }) {
  addBase({ h1: { fontSize: theme('fontSize.2xl'), color: theme('colors.red.500'), marginTop: 3 }, 'a, b': { '&:hover': { top: theme('spacing.4') } }, '@font-face': { fontFamily: 'X', src: 'url(x)' } });
  addComponents({ '.btn': { padding: theme('spacing.2') + ' ' + theme('spacing.4', '9px'), borderRadius: theme('borderRadius.lg'), '&:hover': { color: 'red' }, '.icon &': { width: 10 }, '@media (min-width: 9px)': { top: 1 } }, '.btn-lg': { fontWeight: theme('fontWeight.bold', '1'), lineHeight: theme('nope.x', '7') } });
  addComponents([{ '.card': { zIndex: 5, WebkitBoxShadow: 'none' } }, { '.card > .card-title:hover, .card::before': { color: 'blue' } }]);
  addUtilities({ '.content-visible': { 'content-visibility': ['auto', 'visible'] }, '.flex': { order: 3 }, '@keyframes wob': { from: { top: 0 }, '50%': { top: '1px' } } });
  matchUtilities({ tab: (v) => ({ tabSize: v }) }, { values: { ...theme('tabSize'), DEFAULT: '9' } });
  matchUtilities({ glow: (v) => ({ boxShadow: '0 0 4px ' + v }) }, { values: flatten(theme('colors')), type: 'color' });
  matchUtilities({ pull: (v) => ({ marginTop: v, '& > *': { left: v } }) }, { values: { 2: '2px', '1/2': '50%' }, supportsNegativeValues: true, type: ['length', 'percentage'] });
  matchUtilities({ mix: (v, { modifier }) => ({ content: v + (modifier || '-') }) }, { values: { a: 'A' }, modifiers: { b: 'B' } });
  matchUtilities({ opsz: (v) => ({ opacity: v }) }, { values: theme('opacity') });
  matchUtilities({ spc: (v) => ({ bottom: v }) }, { values: theme('spacing') });
  addVariant('hocus', ['&:hover', '&:focus']); addVariant('print2', '@media print'); addVariant('nested', '@media (hover: hover) { &:hover }'); addVariant('obj', { '&:active': { '@supports (top: 1px)': '@slot' } }); addVariant('both', ['@media print', '&.p']);
  matchVariant('nthx', (v) => '&:nth-child(' + v + ')', { values: { 2: '2', 1: '1', DEFAULT: '5' } });
  matchVariant('above', (v) => '@media (min-width: ' + v + ')', { values: { lg: '64rem', sm: '40rem', md: '48rem' }, sort: (a, b) => parseInt(a.value) - parseInt(b.value) });
}, { theme: { tabSize: { 2: '2', 4: '4', github: '8' }, extend: { spacing: { 13: '13em' } } } });`,
    'q.mjs': `import plugin from 'tailwindcss/plugin'; export default plugin.withOptions((o = {}) => ({ addUtilities }) => { for (const k of o.kinds) addUtilities({ ['.q-' + k]: { width: o.size + 'px', height: o.deep ? 'auto' : 0 } }); });` });
await compare('a plugin with loops', '@import "tailwindcss"; @plugin "./l.js";', ['v-a', 'v-b', 'v-c', 'v-d', 'n-0', 'n-1', 'n-2', 'n-3', 'w-0', 'w-3', 'w-6', 'w-9', 'k-x', 'k-y', 'deep', 'flat-red-500', 'flat-black'], { 'l.js': `
const { default: named } = require('tailwindcss/lib/util/flattenColorPalette'); const flat = named || require('tailwindcss/lib/util/flattenColorPalette');
module.exports = function ({ addUtilities, theme }) {
  const out = {}; const list = ['a', 'b', 'c', 'd'];
  for (const [i, x] of list.map((x, i) => [i, x])) { if (x === 'b') continue; if (x === 'd') break; out['.v-' + x] = { order: i }; }
  for (let i = 0; i < 3; i++) out['.n-' + i] = { zIndex: i * 2 };
  let k = 0; while (k < 9) { out[\`.w-\${k}\`] = { top: k + 'px' }; k += 3; }
  const o = { x: '1px', y: '2px' }; for (const key in o) { out['.k-' + key] = { left: o[key] }; }
  out['.deep'] = {}; out['.deep'].right = '3px'; out['.deep']['&:hover'] = { bottom: '4px' };
  const c = flat(theme('colors')); for (const key of Object.keys(c)) if (key === 'red-500' || key === 'black') out['.flat-' + key] = { color: c[key] };
  addUtilities(out);
};` });
const config = (body) => ({ 'tailwind.config.js': `/** @type {import('tailwindcss').Config} */\nmodule.exports = ${body}` });
const sheet = '@import "tailwindcss"; @config "./tailwind.config.js";';
await compare('empty config', sheet, some, config('{ content: ["./src/**/*.tsx"] }'));
await compare('extended theme', sheet + ' .y { margin: theme(spacing.18); color: theme(colors.brand.DEFAULT); width: theme(\'spacing.4\'); border-color: theme(colors.brand.dark / 50%); }', ['bg-brand', 'bg-brand-dark/50', 'text-brand', 'text-red-500', 'p-18', 'p-4', 'font-display', 'font-sans', 'rounded-card', 'shadow-glow', 'text-huge', 'text-huge/8', 'text-sm', 'text-plain', 'leading-tightish', 'tracking-far', 'max-w-page', 'max-w-lg', 'animate-pop', 'ease-snap', 'z-modal', '3xl:p-1', 'md:p-1', 'w-half', 'grid-cols-side', 'bg-stripes', 'opacity-15', 'aspect-photo', 'bg-hsl/50', 'bg-hsl', 'border-line', 'dark:p-1', 'blur-xs', 'font-heavy', 'content-tick', 'delay-3', 'min-h-hero', 'rounded', 'shadow', 'transition', 'border', 'size-18', 'gap-18', '-mt-18', 'data-loud:p-1'],
  config(`{ darkMode: 'class', theme: { extend: { colors: { brand: { DEFAULT: '#123456', dark: '#000011' }, hsl: 'hsl(var(--h) / <alpha-value>)', line: ({ colors }) => 'red' }, spacing: { 18: '4.5rem' }, fontFamily: { display: ['Inter', 'sans-serif'] }, borderRadius: { card: '12px' }, boxShadow: { glow: '0 0 5px red' }, fontSize: { huge: ['9rem', { lineHeight: '1', letterSpacing: '-1px', fontWeight: '900' }], plain: '3px' }, lineHeight: { tightish: '1.1' }, letterSpacing: { far: '1em' }, maxWidth: { page: '70rem' }, keyframes: { pop: { '0%': { opacity: 0 }, to: { opacity: 1 } } }, animation: { pop: 'pop 1s ease' }, transitionTimingFunction: { snap: 'steps(2)' }, zIndex: { modal: 99 }, screens: { '3xl': '1900px' }, width: { half: '50%' }, gridTemplateColumns: { side: '1fr 2fr' }, backgroundImage: { stripes: 'linear-gradient(red, blue)' }, opacity: { 15: '0.15' }, aspectRatio: { photo: '3 / 2' }, blur: { xs: '1px' }, fontWeight: { heavy: '950' }, content: { tick: '"x"' }, transitionDelay: { 3: '3s' }, minHeight: { hero: '60vh' } } } }`));
await compare('replaced theme', sheet, ['bg-red-500', 'bg-ink', 'bg-white', 'p-4', 'p-s', 'font-sans', 'font-mono', 'font-medium', 'rounded-md', 'rounded-big', 'text-sm', 'text-base', 'md:p-1', 'tablet:p-1', 'max-tablet:p-1', 'min-tablet:p-1', 'shadow-md', 'leading-6'], config(`{ theme: { colors: { ink: '#111', white: '#fff' }, spacing: { s: '3px' }, fontFamily: { sans: ['Lato', 'sans-serif'] }, borderRadius: { big: '40px' }, fontSize: { base: ['1rem', '1.7'] }, screens: { tablet: '700px' } } }`));
await compare('screens', sheet, ['3xl:p-1', '2xl:p-1', 'xl:p-1', 'lg:p-1', 'md:p-1', 'sm:p-1', 'hover:p-1', 'print:p-1', 'max-md:p-1', 'md:hover:p-1', 'group-hover:p-1', 'min-[900px]:p-1'], config(`{ theme: { screens: { '3xl': { max: '2047px' }, '2xl': { max: '1535px' }, xl: { min: '1024px' }, lg: { max: '1023px' }, md: { max: '820px' }, sm: { max: '639px' } }, extend: {} }, plugins: [] }`));
await compare('more screens', sheet, ['tall:p-1', 'mid:p-1', 'two:p-1', 'sm:p-1', 'lg:p-1', 'dark:p-1', 'hover:tall:p-1'], config(`{ darkMode: ['class', '[data-theme="dark"]'], theme: { extend: { screens: { tall: { raw: '(min-height: 800px)' }, mid: { min: '600px', max: '900px' }, two: [{ min: '1px', max: '2px' }, { min: '3px' }] } } } }`));
for (const [k, v] of Object.entries({ selector: "'selector'", 'selector, own': "['selector', '.night']", media: "'media'", variant: "['variant', '&:not(.light *)']", variants: "['variant', ['@media (prefers-color-scheme: dark) { &:not(.light *) }', '&:is(.dark *)']]" })) await compare('darkMode ' + k, sheet, ['dark:p-1', 'dark:hover:p-1', 'not-dark:p-1', 'group-dark:p-1'], config(`{ darkMode: ${v} }`));
await compare('container', sheet, ['container', 'md:container', 'p-1'], config(`{ theme: { container: { center: true, padding: '2rem', screens: { '2xl': '1400px' } } } }`));
await compare('container padding', sheet, ['container', 'max-w-3xl'], config(`{ theme: { container: { padding: { DEFAULT: '1rem', lg: '4rem', sm: '2rem' } } } }`));
await compare('shadcn config', '@import "tailwindcss"; @config "./tailwind.config.js"; :root { --background: 0 0% 100%; } @layer base { * { @apply border-border; } body { @apply bg-background text-foreground; } }',
  ['bg-background', 'bg-primary/90', 'text-primary-foreground', 'rounded-lg', 'rounded-md', 'rounded-sm', 'animate-accordion-down', 'animate-in', 'fade-in-0', 'container', 'border-input', 'ring-ring', 'shadow-sm', 'dark:bg-card', 'data-[state=closed]:animate-out', 'bg-sidebar', 'text-chart-1'],
  config(`{ darkMode: ["class"], content: ["./src/**/*.{ts,tsx}"], prefix: "", theme: { container: { center: true, padding: "2rem", screens: { "2xl": "1400px" } }, extend: { colors: { border: "hsl(var(--border))", input: "hsl(var(--input))", ring: "hsl(var(--ring))", background: "hsl(var(--background))", foreground: "hsl(var(--foreground))", primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" }, card: { DEFAULT: "hsl(var(--card))" }, sidebar: { DEFAULT: "hsl(var(--sidebar))" }, chart: { 1: "hsl(var(--chart-1))" } }, borderRadius: { lg: "var(--radius)", md: "calc(var(--radius) - 2px)", sm: "calc(var(--radius) - 4px)" }, keyframes: { "accordion-down": { from: { height: 0 }, to: { height: "var(--radix-accordion-content-height)" } } }, animation: { "accordion-down": "accordion-down 0.2s ease-out" } } }, plugins: [require("tailwindcss-animate")] }`));
await compare('presets, plugins with themes, important', sheet + ' @theme { --color-brand: green; --radius-md: 9px; }', ['bg-brand', 'bg-second', 'rounded-md', 'rounded-lg', 'z9', 'p-4', 'tint-second'], { 'pre.js': `module.exports = { theme: { extend: { colors: { brand: 'red', second: 'blue' }, borderRadius: { md: '1px', lg: '2px' } } }, plugins: [({ addUtilities, theme }) => addUtilities({ '.z9': { color: theme('colors.brand'), top: theme('borderRadius.md') } })] };`, ...config(`{ important: true, presets: [require('./pre.js')], theme: { extend: { colors: { second: 'navy' } } }, plugins: [function ({ matchUtilities, theme }) { matchUtilities({ tint: (v) => ({ color: v }) }, { values: theme('colors'), type: ['color', 'any'] }); }] }`) });
await compare('theme() without a config', '@import "tailwindcss"; .a { width: theme(spacing.4); height: theme(\'spacing[2.5]\'); color: theme(colors.red.500); border-color: theme(colors.red.500 / 30%); font-size: theme(fontSize.lg); line-height: theme(fontSize.lg[1].lineHeight, 2); @media (min-width: theme(screens.md)) { border-radius: theme(borderRadius.lg); font-family: theme(fontFamily.mono); margin: calc(theme(spacing.1) * -1); } }', ['w-[theme(spacing.4)]', 'max-w-[calc(100%-theme(spacing.8))]', 'bg-[theme(colors.red.500/20%)]', 'h-[calc(theme(spacing.4)+1px)]']);
fs.rmSync(dir, { recursive: true, force: true });

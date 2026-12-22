// Our Tailwind (tw/) against the real engine: the same rules in the same order, for every class it
// lists, for variants, for arbitrary values and for stylesheets with their own theme and utilities.
//   node tests/tailwind.mjs path/to/node_modules/tailwindcss TWTOOL     (TWTOOL: tern build twtool.tn)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { pathToFileURL } from 'node:url'; import { execFileSync } from 'node:child_process';
const T = path.resolve(process.argv[2]), TOOL = path.resolve(process.argv[3]);
const tw = await import(pathToFileURL(T + '/dist/lib.mjs'));
const css = fs.readFileSync(T + '/index.css', 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-'));

function parse(s) {
  let i = 0;
  const block = () => {
    const out = []; let t = '', depth = 0;
    const flush = () => { t = t.trim(); if (t) { const k = t.indexOf(':'); out.push(t[0] === '@' ? { at: t } : { p: t.slice(0, k).trim(), v: t.slice(k + 1).trim() }); } t = ''; };
    while (i < s.length) {
      const c = s[i];
      if (c === '\\') { t += s.slice(i, i + 2); i += 2; continue; }
      if (c === '"' || c === "'") { let k = i + 1; while (s[k] !== c && k < s.length) k += s[k] === '\\' ? 2 : 1; t += s.slice(i, k + 1); i = k + 1; continue; }
      if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i) + 2; continue; }
      i++;
      if (c === '(') depth++; if (c === ')') depth--;
      if (depth === 0 && c === ';') flush();
      else if (depth === 0 && c === '{') { const n = t.trim(); t = ''; out.push({ n, kids: block() }); }
      else if (depth === 0 && c === '}') { flush(); return out; }
      else t += c;
    }
    flush(); return out;
  };
  return block();
}
const top = (s) => { const o = []; let d = 0, l = 0; for (let i = 0; i < s.length; i++) { if (s[i] === '\\') i++; else if ('(['.includes(s[i])) d++; else if (')]'.includes(s[i])) d--; else if (s[i] === ',' && !d) { o.push(s.slice(l, i)); l = i + 1; } } return [...o, s.slice(l)]; };
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/ ?([,>~+]) ?/g, '$1').trim();
function flat(nodes) {                   // [context, selector, declarations] in order
  const out = [];
  const go = (ns, ats, sel) => {
    let d = [];
    const put = () => {                  // (declarations after a nested rule stay after it)
      if (ats.at(-1)?.startsWith('@property')) d.sort();
      if (sel === ':root,:host') for (const x of d) out.push([ats.join(' '), sel, x]);
      else if (d.length) out.push([ats.join(' '), sel, d.join(';')]);
      d = [];
    };
    for (const n of ns) {
      if (n.p) { d.push(`${n.p}:${tidy(n.v)}`); continue; }
      put();
      if (n.at) { if (n.at !== '@layer theme, base, components, utilities') out.push([ats.join(' '), sel, n.at]); }
      else if (n.kids) {
        if (n.n.startsWith('@')) go(n.kids, [...ats, tidy(n.n)], sel);
        else if (!sel || ats.some((a) => a.startsWith('@keyframes'))) go(n.kids, ats, tidy(n.n));
        else { const outer = top(sel).length > 1 ? `:is(${sel})` : sel; go(n.kids, ats, tidy(n.n.includes('&') ? n.n.split('&').join(outer) : outer + ' ' + n.n)); }
      }
    }
    put();
  };
  go(nodes, [], '');
  return out;
}
async function compare(name, sheet, classes) {
  const f = path.join(dir, 'in.css'), g = path.join(dir, 'classes'); fs.writeFileSync(f, sheet); fs.writeFileSync(g, classes.join('\n'));
  const at = Date.now();
  const mine = flat(parse(execFileSync(TOOL, ['js/serve/tailwind.txt', f, g, path.dirname(T)], { encoding: 'utf8', maxBuffer: 1 << 28 })));
  const took = Date.now() - at;
  const c = await tw.compile(sheet, { base: '/', polyfills: 0, loadStylesheet: async (id) => ({ path: id, base: '/', content: fs.readFileSync(T + '/' + (id === 'tailwindcss' ? 'index.css' : id.slice(12) + (id.endsWith('.css') ? '' : '.css')), 'utf8') }) });
  const real = flat(parse(c.build(classes)));
  const key = (r) => r.join(' | ');
  const sort = (l) => l.map(key);
  const a = sort(real), b = sort(mine), A = new Set(a), B = new Set(b);
  const missing = a.filter((x) => !B.has(x)), extra = b.filter((x) => !A.has(x));
  const both = [a.filter((x) => B.has(x) && !x.startsWith('@property')), b.filter((x) => A.has(x) && !x.startsWith('@property'))];
  let moved = 0, first = '';
  for (let i = 0; i < both[0].length; i++) if (both[0][i] !== both[1][i]) { moved++; first ||= `\n     real ${both[0][i]}\n     ours ${both[1][i]}`; }
  const ok = !missing.length && !extra.length && !moved;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${classes.length} classes, ${a.length} rules in ${took} ms; ${missing.length} missing, ${extra.length} extra, ${moved} out of order`);
  const n = +(process.env.SHOW || 6);
  const pick = (l) => l.filter((_, i) => i % Math.max(1, Math.floor(l.length / n)) === 0).slice(0, n);
  for (const x of pick(missing)) console.log('   - ' + x.slice(0, 260)); for (const x of pick(extra)) console.log('   + ' + x.slice(0, 260));
  if (moved) console.log('   order:' + first);
  if (!ok) process.exitCode = 1;
}

const ds = await tw.__unstable__loadDesignSystem(css, { base: '/' });
const listed = ds.getClassList(), all = listed.map(([c]) => c);
const mods = listed.flatMap(([c, m]) => m.modifiers.filter((_, i) => i % 9 === 1).slice(0, 2).map((x) => `${c}/${x}`)).filter((_, i) => i % 5 === 0);
const base = "@import 'tailwindcss';";
const vs = ds.getVariants();
const variants = vs.flatMap((v) => v.values?.length ? v.values.map((x) => v.name === '@' ? `@${x}` : v.hasDash ? `${v.name}-${x}` : v.name + x) : [v.name]);
const values = ['3px', '12.5%', '1.5', '7', '#abc', 'rgb(1_2_3)', 'red', 'var(--x)', 'calc(1px+2rem*3)', 'url(/a_b.png)', 'linear-gradient(red,blue)', '45deg', '0_1px_2px_#000', '0_0_1px_var(--c),inset_0_1px_red', 'length:var(--x)', 'color:var(--x)', 'minmax(0,1fr)_2fr', "'a_b'", 'top_left', '1fr', 'inherit', 'min(10px,2vw)', '-4px', '16/9', 'a\\_b'];
// where we knowingly differ, on values that mean nothing: a ratio or 1fr as a shadow or a weight, a
// mask stop of 12.5% (it wants whole ones), and its "inset inset" when an inset shadow says so itself
const known = /^(-.*\[16\/9\]|(.*shadow|font)-\[(16\/9|1fr|-4px)\]|mask-.*\[12\.5%\]|inset-shadow-\[.*inset.*|stroke-3\/7)$/;
const froots = [...ds.utilities.keys('functional')];
const arb = froots.flatMap((r) => values.map((v) => `${r}-[${v}]`)).concat(froots.flatMap((r) => [`${r}-(--x)`, `${r}-(color:--x)`, `${r}-[3px]/50`, `${r}-[red]/50`, `${r}-red-500/[12%]`, `${r}-red-500/(--o)`, `${r}-red-500/33`, `${r}-13`, `${r}-13.5`, `${r}-3/7`, `${r}-nope`, `${r}-07`])).filter((c) => !known.test(c));
const mixed = ['@container', '@container/main', '@container-normal/side', 'bg-red-500/[0.07]', 'bg-red-500/[.5]', 'text-sm/6', 'text-sm/[1.4]', 'text-sm/tight', 'bg-linear-to-r/oklch', 'bg-linear-45/longer', 'from-10%', 'w-1/2', 'aspect-16/9', 'aspect-video', 'grid-cols-[1fr_auto]', 'size-px', '-mt-px', 'translate-x-1/2', '-translate-y-1/2', 'inset-x-0', '[&_[data-slot=x]]:p-1', 'w-[calc(100%-2rem)]', 'h-[calc(100vh-var(--h)*2)]', 'w-(--w)', 'transition-[width,height]', 'ease-in-out', 'duration-200', 'delay-75', 'line-clamp-3', 'z-10', 'order-first', 'col-span-2', 'truncate', 'sr-only', 'outline-hidden', 'ring', 'ring-2', 'ring-ring/50', 'border', 'border-2', 'border-t', 'rounded-t-lg', 'divide-x', 'space-y-2', 'underline-offset-4', 'blur-sm', 'backdrop-blur', 'bg-[url(/a_b.png)]', 'bg-[length:200px_100px]', 'font-[600]', 'font-[Inter]', 'content-none', 'fill-current', 'stroke-2', 'scale-95', 'rotate-45', 'skew-x-3', 'snap-x', 'will-change-transform', 'mask-t-from-50%', 'text-shadow-sm', 'field-sizing-content', 'wrap-anywhere', 'hover:flex', 'md:hover:flex', 'hover:md:flex', 'group-hover:flex', 'group-hover/menu:flex', 'peer-checked:flex', 'peer-focus/x:flex', 'has-checked:flex', 'has-[:checked]:flex', 'not-hover:flex', 'not-md:flex', 'not-supports-[display:grid]:flex', 'not-[.a]:flex', 'not-focus:flex', 'in-focus:flex', 'in-[.dark]:flex', 'data-open:flex', 'data-[state=open]:flex', "data-[a='b']:flex", 'aria-expanded:flex', 'aria-[sort=ascending]:flex', 'nth-3:flex', 'nth-[2n+1]:flex', 'nth-last-2:flex', 'supports-[display:grid]:flex', 'supports-grid:flex', 'min-[500px]:flex', 'max-[500px]:flex', 'max-md:flex', 'min-md:flex', 'md:max-lg:flex', '@md:flex', '@max-md:flex', '@[400px]:flex', '@md/side:flex', '@min-[10rem]/x:flex', '[&>svg]:size-4', '[&_p]:mt-4', '[@media_print]:flex', '[.dark_&]:flex', '*:p-4', '**:p-4', 'before:block', "before:content-['x']", 'after:absolute', 'file:mr-4', 'placeholder:text-red-500', 'dark:hover:bg-red-500/50', 'group-data-[open]:flex', 'group-data-open/x:rotate-180', 'group-has-[a]:flex', 'group-aria-expanded:flex', 'group-[.is-on]:flex', 'group-not-hover:flex', 'peer-[&:hover]:flex', '[&:hover]:flex', '[p]:flex', 'hover:[&>a]:flex', '[&>a]:hover:flex', '*:hover:flex', 'hover:*:flex', 'marker:text-red-500', 'selection:bg-red-500', 'first-letter:text-lg', '!flex', 'flex!', 'hover:!flex', 'md:p-4!', '[mask-type:luminance]', 'hover:[--x:1px]', '[color:red]/50', '[--a:b_c]', 'sm:grid', 'lg:grid', 'xl:grid', '2xl:grid', 'min-[40rem]:grid', 'min-[640px]:grid', 'motion-safe:animate-spin', 'motion-reduce:hidden', 'print:hidden', 'rtl:flex', 'ltr:flex', 'open:flex', 'starting:opacity-0', 'pointer-coarse:p-4', 'noscript:flex', 'forced-colors:flex', 'supports-backdrop-filter:bg-white/50', 'supports-[backdrop-filter]:bg-white/50', 'nope:flex', 'hover:nope', 'hover:', ':flex', 'md:', 'group:flex', 'data:flex', 'group-md:flex', 'hover/x:flex'];

await compare('every listed class', base, all);
await compare('modifiers', base, mods);
await compare('variants', base, variants.flatMap((v) => [`${v}:flex`, `${v}:text-red-500/50`, `md:${v}:p-4`, `${v}:shadow-lg`]));
await compare('mixed variants', base, mixed);
await compare('compound variants', base, variants.flatMap((v) => ['group', 'peer', 'has', 'not', 'in'].map((c) => `${c}-${v}:flex`)));
await compare('arbitrary values', base, arb);
await compare('own stylesheet', `@import url("https://x.test/a.css"); @import 'tailwindcss' important; @import 'tailwindcss/preflight' layer(more);
@custom-variant dark (&:is(.dark *)); @custom-variant tall { @media (min-height: 900px) { @slot; } } @custom-variant any-hover { &:hover, &:focus { @slot; } }
@theme { --color-*: initial; --color-brand: #123456; --color-ink: oklch(20% 0.1 20); --font-display: "Inter", sans-serif; --breakpoint-3xl: 120rem; --spacing: 5px; --animate-pop: pop 1s; --text-tiny: 9px; --text-tiny--line-height: 11px; --shadow-glow: 0 0 4px red, 0 1px var(--color-brand); @keyframes pop { from { opacity: 0 } to { opacity: 1 } } }
@theme inline { --color-surface: var(--surface); --radius-card: calc(var(--r) - 2px); --font-body: var(--body); } @theme static { --color-kept: green; }
@utility tab-* { tab-size: --value(integer, [integer]); tab-size: --value(--tab-size-*); } @utility scroll-hidden { scrollbar-width: none; &::-webkit-scrollbar { display: none; } } @utility box-* { width: --spacing(--value(number)); height: --value([length]); opacity: calc(--modifier(integer) * 1%); }
:root { --surface: white; --half: --alpha(var(--color-brand) / 50%); --gap: --spacing(4); }
@layer base { h1 { @apply text-tiny font-display; } a { @apply hover:underline dark:text-brand/50; } * { @apply border-ink; } }
@layer components { .btn { @apply rounded-card bg-surface px-4 py-2 md:px-6 hover:bg-brand; color: theme(--color-ink); &:focus { @apply shadow-glow; } } .on { @variant dark { color: red; } @variant hover { color: blue; } @media (width >= theme(--breakpoint-md)) { color: green; } } }`,
  ['bg-brand', 'bg-red-500', 'bg-surface/50', 'text-tiny', 'font-display', 'font-body', '3xl:flex', 'dark:bg-ink', 'tall:p-3', 'any-hover:p-3', 'p-2.5', 'animate-pop', 'rounded-card', 'shadow-glow', 'shadow-glow/50', 'shadow-brand', 'tab-4', 'tab-[8]', 'scroll-hidden', 'hover:scroll-hidden', 'box-4', 'box-[3px]', 'box-4/50', 'group-dark:flex', 'not-dark:flex', 'dark:hover:p-1', 'hover:dark:p-1']);

await compare('utilities over Tailwind\'s own', `@import "tailwindcss"; @utility container { margin-inline: auto; padding-inline: 2rem; @media (width >= 1400px) { max-width: 1400px; } }
@utility flex { color: red; } @utility flex { top: 1px; } @utility p-* { left: --value(integer); } @utility text-* { bottom: --value(integer); } .x { @apply container flex p-4; }`, ['container', 'md:container', 'flex', 'flex!', 'hover:flex', 'p-4', 'p-px', 'z-10', 'm-1', 'text-sm', 'text-4', 'container!']);
await compare('cleared namespaces', `@import "tailwindcss"; @theme { --font-*: initial; --font-body: Inter; --text-*: initial; --text-xs: 7px; --inset-*: initial; --radius-*: initial; }
.a { @apply font-medium! text-xs! font-body; }`, ['font-medium', 'font-sans', 'font-body', 'font-bold!', 'text-sm', 'text-xs', 'text-shadow-sm', 'inset-shadow-sm', 'rounded-lg', 'rounded-full', 'text-red-500!']);

await compare('shadcn stylesheet', `@import "tailwindcss"; @custom-variant dark (&:is(.dark *));
@utility no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; &::-webkit-scrollbar { display: none; } }
@utility animate-in { animation: enter var(--tw-duration, 150ms) var(--tw-ease, ease); } @utility fade-in-* { --tw-enter-opacity: calc(--value(number) / 100); --tw-enter-opacity: --value(percentage, [*]); }
@utility slide-in-from-top-* { --tw-enter-y: calc(--spacing(--value(number)) * -1); --tw-enter-y: calc(--value(--spacing-*, [percentage], [length]) * -1); }
:root { --radius: 0.625rem; --background: oklch(1 0 0); --border: oklch(0.92 0 0); --ring: oklch(0.7 0 0); } .dark { --background: oklch(0.14 0 0); }
@theme inline { --radius-sm: calc(var(--radius) - 4px); --radius-lg: var(--radius); --color-background: var(--background); --color-border: var(--border); --color-ring: var(--ring); --color-sidebar: var(--sidebar); --animate-accordion-down: accordion-down 0.2s ease-out; @keyframes accordion-down { from { height: 0; } to { height: var(--h); } } }
@layer base { * { @apply border-border outline-ring/50; } body { @apply bg-background; } button:not(:disabled) { cursor: pointer; } }`,
  ['rounded-lg', 'rounded-sm', 'bg-background/80', 'border-border', 'focus-visible:ring-ring/50', 'focus-visible:ring-[3px]', 'aria-invalid:ring-ring/20', 'dark:aria-invalid:ring-ring/40', 'data-[state=open]:animate-in', 'data-[state=open]:fade-in-0', 'data-[side=bottom]:slide-in-from-top-2', 'slide-in-from-top-[48%]', 'has-[>svg]:px-3', "[&_svg:not([class*='size-'])]:size-4", '[&_svg]:pointer-events-none', 'group-data-[collapsible=icon]:hidden', 'peer-data-[variant=inset]:shadow-sm', 'data-[state=open]:animate-accordion-down', 'no-scrollbar', '*:data-[slot=card]:shadow-xs', '@container/card-header', '@[250px]/card:text-3xl', 'has-data-[slot=card-action]:grid-cols-[1fr_auto]', '**:data-[slot=x]:h-12', 'w-(--sidebar-width)', 'h-[calc(--spacing(4)+1px)]', 'max-w-[calc(100%-2rem)]', 'in-data-[side=left]:cursor-w-resize', 'origin-(--radix-tooltip)', 'group-has-data-[x=y]/menu:pr-8', 'not-has-[[role=x]]:gap-3', 'supports-[grid]:p-3', '[--card-spacing:--spacing(6)]', 'bg-sidebar', 'p-[--spacing(3)]']);

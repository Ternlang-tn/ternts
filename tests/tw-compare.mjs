// Reads two stylesheets into rules and says how they differ: used by tailwind.mjs and tailwind4.mjs.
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
  const one = [];                        // (one rule after another of the same selector is one rule)
  for (const r of out) { const l = one.at(-1); if (l && l[0] === r[0] && l[1] === r[1] && r[1] !== ':root,:host' && l[2][0] !== '@' && r[2][0] !== '@') l[2] += ';' + r[2]; else one.push([...r]); }
  return one;
}
export function diff(name, realCss, mineCss, classes, took) {
  const real = flat(parse(realCss)), mine = flat(parse(mineCss));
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

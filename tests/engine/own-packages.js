// A program gets its own packages, never the stand-ins that plugins are given; and its clocks begin with it.
for (const n of ['vite', 'rollup/parseAst', 'esbuild', 'oxc-parser', 'jiti', 'ternts:host']) { try { require(n); console.log('built in:', n); } catch (e) { console.log(n, e.code); } }
console.log(require('module').builtinModules.includes('esbuild'), performance === require('perf_hooks').performance);
setTimeout(() => {
  const near = (a, b) => Math.abs(a - b) < 400;
  console.log(process.uptime() > .09 && process.uptime() < 5, performance.now() > 90 && performance.now() < 5000, near(performance.timeOrigin + performance.now(), Date.now()), near(process.uptime() * 1000, performance.now()));
}, 100);

// Makes n wrapped objects, or n buffers of 100 KB; run.sh looks at the process's peak memory from outside.
const x = require(require('path').resolve(process.argv[2]) + '/addon.node'), n = +process.argv[4];
(async () => {
  for (let i = 0; i < n; i++) { if (process.argv[3] === 'wraps') new x.Point(i); else { x.bytes(); Buffer.alloc(100000)[5] = 1; } if (i % 10000 === 9999) await new Promise((r) => setTimeout(r, 0)); }
})();

// What perf_hooks and node:v8 tell of each look for garbage.
const { PerformanceObserver } = require('perf_hooks'), v8 = require('v8'), turn = (ms) => new Promise((yes) => setTimeout(yes, ms));
(async () => {
  let gcs = 0; const gc = new PerformanceObserver((l) => { for (const e of l.getEntries()) { gcs++; if (gcs === 1) console.log(e.name, e.entryType, e.duration >= 0, [1, 4, 8].includes(e.detail.kind), Object.keys(e.detail)); } }); gc.observe({ entryTypes: ['gc'] }); for (let i = 0; i < 30 && !gcs; i++) { let l = []; for (let k = 0; k < 200000; k++) l.push({ k }); await turn(1); } console.log(gcs > 0); gc.disconnect();
  const p = new v8.GCProfiler(); p.start(); let l = []; for (let i = 0; i < 1e6; i++) l.push({ i }); l = null; const r = p.stop(), one = r.statistics[0]; console.log(Object.keys(r), r.statistics.length > 0, Object.keys(one), Object.keys(one.beforeGC.heapStatistics), Object.keys(one.afterGC.heapSpaceStatistics[0]), one.cost > 0, r.endTime >= r.startTime, p.stop());
})();

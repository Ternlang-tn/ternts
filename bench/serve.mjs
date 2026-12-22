// Dev servers on the same app: time from starting the process to the first element matching
// READY in a fresh browser, and the memory of all the tool's processes 2 s later.
//   node bench/serve.mjs tools.json [rounds]
// tools.json: { "ready": "canvas", "tools": [{ "name", "cwd", "cmd": [...], "env", "port", "caches": [dirs] }] }
// Needs playwright-core (PLAYWRIGHT=dir) and Chrome. Each round runs every tool cold, then warm.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright-core');
const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const rounds = Number(process.argv[3] || 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG = path.join(os.tmpdir(), `serve-bench-${process.pid}.log`);
const browser = await chromium.launch({ channel: 'chrome', headless: true });

function tree(root) {
  const rows = execFileSync('ps', ['-Ao', 'pid=,ppid=,rss=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const ids = new Set([root]);
  for (let grew = true; grew;) { grew = false; for (const [p, pp] of rows) if (ids.has(pp) && !ids.has(p)) { ids.add(p); grew = true; } }
  return rows.filter(([p]) => ids.has(p));
}
function footprint(pids) {      // what macOS charges the processes (dirty + swapped)
  let kb = 0;
  for (const p of pids) {
    try {
      const m = /Footprint: ([\d.]+) (KB|MB|GB)/i.exec(execFileSync('footprint', ['-p', String(p)], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
      if (m) kb += Number(m[1]) * { KB: 1, MB: 1024, GB: 1048576 }[m[2].toUpperCase()];
    } catch {}
  }
  return kb;
}
async function run(t, cold) {
  if (cold) for (const c of t.caches || []) fs.rmSync(c, { recursive: true, force: true });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  let requests = 0;
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('request', () => { requests++; });
  const log = fs.openSync(LOG, 'w');
  const t0 = performance.now();
  const p = spawn(t.cmd[0], t.cmd.slice(1), { cwd: t.cwd, env: { ...process.env, ...t.env }, stdio: ['ignore', log, log], detached: true });
  let ms = null;
  try {
    for (;;) {
      try { await fetch(`http://localhost:${t.port}/`); break; } catch { if (performance.now() - t0 > 60000) throw new Error('never listened'); await sleep(5); }
    }
    await page.goto(`http://localhost:${t.port}/`, { waitUntil: 'commit' });
    await page.waitForSelector(spec.ready, { timeout: 60000 });
    ms = performance.now() - t0;
  } catch (e) { errors.push(e.message.split('\n')[0]); }
  await sleep(2000);
  const procs = tree(p.pid);
  const r = { ms, rss: procs.reduce((a, x) => a + x[2], 0) / 1024, foot: footprint(procs.map((x) => x[0])) / 1024, procs: procs.length, requests, errors };
  await ctx.close();
  fs.closeSync(log);
  try { process.kill(-p.pid, 'SIGTERM'); } catch {}
  await sleep(300);
  try { process.kill(-p.pid, 'SIGKILL'); } catch {}
  return r;
}
const all = {};
for (let i = 0; i < rounds; i++) for (const t of spec.tools) for (const cold of [true, false]) {
  const r = await run(t, cold);
  (all[`${t.name} ${cold ? 'cold' : 'warm'}`] ||= []).push(r);
  console.log(`${t.name} ${cold ? 'cold' : 'warm'}: ${r.ms === null ? 'FAILED' : Math.round(r.ms) + ' ms'}, RSS ${Math.round(r.rss)} MB, footprint ${Math.round(r.foot)} MB, ${r.procs} processes, ${r.requests} requests${r.errors.length ? ' ' + r.errors[0] : ''}`);
}
await browser.close();
fs.rmSync(LOG, { force: true });
const med = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
console.log('\n| | ready | RSS | footprint | requests |\n|---|---:|---:|---:|---:|');
for (const [k, rs] of Object.entries(all)) {
  const ok = rs.filter((r) => r.ms !== null);
  console.log(ok.length ? `| ${k} | ${Math.round(med(ok.map((r) => r.ms)))} ms | ${Math.round(med(ok.map((r) => r.rss)))} MB | ${Math.round(med(ok.map((r) => r.foot)))} MB | ${med(ok.map((r) => r.requests))} |` : `| ${k} | failed | | | |`);
}

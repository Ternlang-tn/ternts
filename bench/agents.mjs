// Several AI agents on one laptop: each has its own checkout of the same app and its own dev server,
// and they all edit at once. Runs that with Vite, then with ternts, and prints what each needed.
//
//   node bench/agents.mjs                    five agents, Excalidraw, Vite then ternts
//   node bench/agents.mjs --agents 3 --saves 10 --tools ternts --show
//
// On its own, without the rest of this repo:
//   curl -fsSLO https://raw.githubusercontent.com/Ternlang-tn/ternts/main/bench/agents.mjs && node agents.mjs
//
// Needs Node 22.13+, git, corepack (Node 25+: npm i -g corepack) and Chrome, on macOS or Linux, and about
// 1.5 GB of disk (much less where files can be cloned: APFS, Btrfs, XFS). The first run downloads
// Excalidraw and its packages into ./ternts-agents-demo; delete that folder to undo everything.
//
// What is measured, the same way for each tool:
//   start    from starting all the servers together to the drawing canvas in each agent's page
//   save     from writing a component's file to the change in that agent's page, all agents saving
//   memory   all of a tool's processes after the saves: what macOS charges them ("footprint"), or on
//            Linux their share (PSS). Chrome isn't counted.
//   CPU      what those processes used, from start to the last save
// Each tool runs twice: "new" with no caches, as for fresh checkouts, then "again" with its caches.
// Excalidraw's own Vite version and config are used, except that its type checker and ESLint plugin is
// off (ternts doesn't check types, and with it Vite needs far more). TERNTS_BIN=path runs a local build.
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : d; };
const AGENTS = Number(opt('agents', 5)), SAVES = Number(opt('saves', 8)), SHOW = args.includes('--show');
const TOOLS = opt('tools', 'vite,ternts').split(',');
const DIR = path.resolve(opt('dir', 'ternts-agents-demo'));
const COMMIT = 'c2afe49b0c37eef1983e65fc6a4a15d873a1fd0c';       // Excalidraw, 2026-12-22
const PACKAGES = ['playwright-core@1.57.0', '@ternlang/ternts@' + opt('version', 'latest')];
const EDITED = 'excalidraw-app/components/AppFooter.tsx';
const MAC = process.platform === 'darwin';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = (cmd, argv, cwd) => execFileSync(cmd, argv, { cwd, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' } });
if (process.platform === 'win32') { console.error('This runs on macOS and Linux.'); process.exit(1); }

// ---- the checkouts
const base = path.join(DIR, 'excalidraw'), checkout = (i) => path.join(DIR, `agent-${i + 1}`);
fs.mkdirSync(DIR, { recursive: true });
if (!fs.existsSync(path.join(base, '.ready'))) {
  console.log('Getting Excalidraw and its packages (once)...');
  fs.rmSync(base, { recursive: true, force: true });
  fs.mkdirSync(base);
  quiet('git', ['init', '-q'], base);
  quiet('git', ['fetch', '-q', '--depth', '1', 'https://github.com/excalidraw/excalidraw.git', COMMIT], base);
  quiet('git', ['-c', 'advice.detachedHead=false', 'checkout', '-q', 'FETCH_HEAD'], base);
  quiet('corepack', ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts', '--silent'], base);
  const file = path.join(base, EDITED), src = fs.readFileSync(file, 'utf8');
  const marked = src.replace('<div\n', '<div\n          data-save="0"\n');     // what the saves change
  if (marked === src) throw new Error(EDITED + ' is not as expected');
  fs.writeFileSync(file, marked);
  fs.writeFileSync(path.join(base, 'excalidraw-app/vite.demo.config.mts'), `import base from './vite.config.mts';
export default async (env: any) => {
  const config: any = await (base as any)(env);
  config.plugins = config.plugins.flat(9).filter((p: any) => p && p.name !== 'vite-plugin-checker');
  return config;
};
`);
  fs.writeFileSync(path.join(base, '.ready'), '');
}
const tools = path.join(DIR, 'tools'), stamp = path.join(tools, '.ready');
if (!fs.existsSync(stamp) || fs.readFileSync(stamp, 'utf8') !== PACKAGES.join(' ')) {
  console.log('Getting ternts and the browser driver...');
  fs.mkdirSync(tools, { recursive: true });
  fs.writeFileSync(path.join(tools, 'package.json'), '{ "private": true }');
  quiet('npm', ['install', '--silent', '--no-fund', '--no-audit', ...PACKAGES], tools);
  fs.writeFileSync(stamp, PACKAGES.join(' '));
}
for (let i = 0; i < AGENTS; i++) {
  if (fs.existsSync(path.join(checkout(i), '.ready'))) continue;
  console.log(`Copying a checkout for agent ${i + 1}...`);
  fs.rmSync(checkout(i), { recursive: true, force: true });
  quiet('cp', MAC ? ['-Rc', base, checkout(i)] : ['-R', '--reflink=auto', base, checkout(i)]);
}

// ---- the tools
const { chromium } = createRequire(path.join(tools, 'package.json'))('playwright-core');
const home = path.join(DIR, 'ternts-home');      // ternts keeps its cache under HOME: one of its own here
const TOOL = {
  vite: {
    name: () => 'Vite ' + JSON.parse(fs.readFileSync(path.join(base, 'node_modules/vite/package.json'), 'utf8')).version,
    cmd: (dir, port) => [process.execPath, path.join(dir, 'node_modules/vite/bin/vite.js'), '--port', port, '--strictPort', '-c', 'vite.demo.config.mts'],
    caches: () => each((d) => [path.join(d, 'node_modules/.vite'), path.join(d, 'excalidraw-app/node_modules/.vite')]),
  },
  ternts: {
    name: () => 'ternts ' + (process.env.TERNTS_BIN ? '(local build)' : JSON.parse(fs.readFileSync(path.join(tools, 'node_modules/@ternlang/ternts/package.json'), 'utf8')).version),
    cmd: (dir, port) => [process.env.TERNTS_BIN || path.join(tools, 'node_modules/.bin/ternts'), 'serve', '.', '--port', port],
    env: { HOME: home },
    caches: () => [home],
  },
};
const each = (f) => Array.from({ length: AGENTS }, (_, i) => f(checkout(i))).flat();

// ---- measuring
function processes(roots) {      // the servers and everything they started: [pid, CPU seconds]
  const seconds = (t) => { const [d, r] = t.includes('-') ? t.split('-') : [0, t]; return r.split(':').reduce((a, x) => a * 60 + Number(x), 0) + d * 86400; };
  const rows = execFileSync('ps', ['-Ao', 'pid=,ppid=,time=']).toString().trim().split('\n').map((l) => l.trim().split(/\s+/)).map(([p, pp, t]) => [Number(p), Number(pp), seconds(t)]);
  const ids = new Set(roots);
  for (let grew = true; grew;) { grew = false; for (const [p, pp] of rows) if (ids.has(pp) && !ids.has(p)) { ids.add(p); grew = true; } }
  return rows.filter(([p]) => ids.has(p)).map(([p, , t]) => [p, t]);
}
function megabytes(pids) {
  let mb = 0;
  for (const p of pids) {
    if (MAC) {
      const m = /Footprint: ([\d.]+) (KB|MB|GB)/i.exec(execFileSync('footprint', ['-p', String(p)], { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
      if (!m) throw new Error('footprint said nothing about process ' + p);
      mb += Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2].toUpperCase()];
    } else mb += Number(/^Pss:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${p}/smaps_rollup`, 'utf8'))[1]) / 1024;
  }
  return mb;
}
const sorted = (xs) => [...xs].sort((a, b) => a - b);
const median = (xs) => { const s = sorted(xs), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

const browser = await chromium.launch({ channel: 'chrome', headless: !SHOW });
let running = [];
const stop = async () => {
  for (const s of running) try { process.kill(-s.pid, 'SIGTERM'); } catch {}
  await sleep(400);
  for (const s of running) try { process.kill(-s.pid, 'SIGKILL'); } catch {}
  running = [];
};
process.on('SIGINT', async () => { await stop(); process.exit(130); });

let port = Number(opt('port', 5410)), mark = 0;
async function round(tool, fresh) {
  const t = TOOL[tool];
  if (fresh) for (const c of t.caches()) fs.rmSync(c, { recursive: true, force: true });
  fs.mkdirSync(home, { recursive: true });
  const agents = [];
  for (let i = 0; i < AGENTS; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 750 } });
    // only the app itself: no analytics or fonts from elsewhere to wait for
    await ctx.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    agents.push({ i, ctx, page: await ctx.newPage(), port: port++, log: path.join(DIR, `${tool}-${i + 1}.log`), loads: 0, said: [] });
    const a = agents.at(-1);
    a.page.on('pageerror', (e) => a.said.push(e.message)); a.page.on('requestfailed', (q) => { if (q.url().includes('localhost')) a.said.push('failed: ' + q.url()); });
  }
  let refreshed = 0;
  const t0 = performance.now();
  for (const a of agents) {
    const out = fs.openSync(a.log, 'w'), [cmd, ...argv] = t.cmd(checkout(a.i), String(a.port));
    a.p = spawn(cmd, argv, { cwd: path.join(checkout(a.i), 'excalidraw-app'), env: { ...process.env, ...t.env }, stdio: ['ignore', out, out], detached: true });
    fs.closeSync(out);
    running.push(a.p);
  }
  const starts = await Promise.all(agents.map(async (a) => {
    const url = `http://localhost:${a.port}/`;
    for (;;) {
      try { await fetch(url); break; } catch {
        if (a.p.exitCode !== null || performance.now() - t0 > 120000) throw new Error(`${tool} didn't start: see ${a.log}`);
        await sleep(10);
      }
    }
    for (let tries = 1; ; tries++) {      // a server that reloads the page while it first opens cuts this short
      try { await a.page.goto(url, { waitUntil: 'commit' }); break; } catch (e) { if (tries === 5) throw e; await sleep(50); }
    }
    for (let tries = 1; ; tries++) {      // a page that stays empty is refreshed after 15 s, as a person would
      try {
        await a.page.waitForSelector('canvas', { timeout: 15000 });
        await a.page.waitForSelector('[data-save]', { state: 'attached', timeout: 15000 });
        break;
      } catch (e) { if (tries === 5) throw new Error(`the page of agent ${a.i + 1} stays empty (${a.said.slice(0, 5).join('; ') || 'it reports no error'}): see ${a.log}`, { cause: e }); refreshed++; await a.page.reload({ waitUntil: 'commit' }).catch(() => {}); }
    }
    return performance.now() - t0;
  }));
  await sleep(2000);
  for (const a of agents) a.page.on('load', () => { a.loads++; });
  const saves = [];
  await Promise.all(agents.map(async (a) => {
    const file = path.join(checkout(a.i), EDITED);
    await sleep(a.i * 120);
    for (let n = 0; n < SAVES; n++) {
      const v = String(++mark), src = fs.readFileSync(file, 'utf8').replace(/data-save="\d+"/, `data-save="${v}"`);
      const seen = a.page.waitForSelector(`[data-save="${v}"]`, { state: 'attached', timeout: 30000 });
      const w = performance.now();
      fs.writeFileSync(file, src);
      await seen;
      saves.push(performance.now() - w);
      await sleep(700);
    }
  }));
  await sleep(1000);
  const procs = processes(agents.map((a) => a.p.pid));
  const r = { start: Math.max(...starts), saves, mb: megabytes(procs.map(([p]) => p)), cpu: procs.reduce((s, [, c]) => s + c, 0), procs: procs.length, refreshed, reloads: agents.reduce((s, a) => s + a.loads, 0) };
  await stop();
  for (const a of agents) await a.ctx.close();
  return r;
}

const rows = [];
try {
  for (const tool of TOOLS) for (const fresh of [true, false]) {
    const r = await round(tool, fresh), name = `${TOOL[tool].name()}, ${fresh ? 'new' : 'again'}`;
    rows.push([name, r]);
    console.log(`${name}: ${AGENTS} apps up in ${(r.start / 1000).toFixed(2)} s, ${Math.round(r.mb)} MB, ${r.procs} processes, ${r.cpu.toFixed(1)} s of CPU${r.reloads ? `, ${r.reloads} full reloads` : ''}${r.refreshed ? `, ${r.refreshed} pages stayed empty until refreshed` : ''}`);
  }
} finally { await stop(); await browser.close(); }

const mem = (mb) => mb >= 1000 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb) + ' MB';
console.log(`\n${AGENTS} agents, each with its own checkout of Excalidraw and its own dev server, ${SAVES} saves each.`);
console.log(`${os.cpus()[0].model}, ${Math.round(os.totalmem() / 2 ** 30)} GB, ${os.type()} ${os.release()}, Node ${process.version}\n`);
console.log('| | all apps up | save to screen (median) | slowest save | memory | CPU time |\n|---|---:|---:|---:|---:|---:|');
for (const [name, r] of rows) console.log(`| ${name} | ${(r.start / 1000).toFixed(2)} s | ${Math.round(median(r.saves))} ms | ${Math.round(Math.max(...r.saves))} ms | ${mem(r.mb)} | ${r.cpu.toFixed(1)} s |`);

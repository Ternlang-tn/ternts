// ternts run: package.json's scripts, installed tools and files on ternts' own engine; and the engine's tests
// (tests/engine/*.js), whose output has to be what the node that runs this prints.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT } from './lib.mjs';

export async function runRun({ bin }) {
const result = { suite: 'run', passed: 0, failed: [], skipped: [], xfailed: [], ms: 0 };
if (process.platform === 'win32') { result.skipped.push('run (not on Windows yet)'); return result; }
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-run-')));
const env = { ...process.env, XDG_CACHE_HOME: dir + '/cache', HOME: dir }; delete env.INIT_CWD;
const write = (p, s) => { p = dir + '/' + p; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof s === 'string' ? s : JSON.stringify(s, null, 2)); return p; };
const run = (args, o = {}) => { const r = spawnSync(bin, ['run', ...args], { cwd: dir, env, encoding: 'utf8', timeout: 30000, ...o }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const test = async (name, f) => { try { await f(); result.passed++; } catch (e) { result.failed.push(name); console.log(`FAIL run ${name}: ${e.message}`); } };

write('package.json', { name: 'app', version: '1.2.3', scripts: { hi: 'echo hi $npm_lifecycle_event $npm_package_version', prehi: 'echo before', posthi: 'echo after', args: 'node show.js one', fail: "node -e 'process.exit(7)'", tool: 'mytool x', where: 'pwd; echo $INIT_CWD' } });
write('show.js', 'console.log(JSON.stringify(process.argv.slice(2)))');
write('t.ts', 'enum E { A = 4 }\nconst n: number = E.A; console.log(n)');
write('starts.js', 'const c = require("child_process"); console.log([c.execSync("node -p process.execPath") + "", c.spawnSync(process.execPath, ["-p", "process.execPath"]) .stdout + ""].map((s) => s.trim() === process.execPath).join(), !!process.versions.node)');
fs.chmodSync(write('node_modules/.bin/mytool', '#!/usr/bin/env node\nconsole.log("tool", process.argv.slice(2).join(), process.execPath.includes("/ternts/node/"))\n'), 0o755);
fs.mkdirSync(dir + '/sub');
await test('a script, with what goes before and after it', () => assert.deepEqual(run(['hi']), { code: 0, out: 'before\nhi hi 1.2.3\nafter\n', err: '' }));
await test('arguments', () => assert.equal(run(['args', 'a', 'b c', "it's", '$HOME', '']).out, '["one","a","b c","it\'s","$HOME",""]\n'));
await test('exit code', () => assert.equal(run(['fail']).code, 7));
await test('installed tools', () => { assert.equal(run(['tool']).out, 'tool x true\n'); assert.equal(run(['mytool', 'y'], { cwd: dir + '/sub' }).out, 'tool y true\n'); });
await test('from a directory below', () => assert.equal(run(['where'], { cwd: dir + '/sub' }).out, `${dir}\n${dir}/sub\n`));
await test('files', () => { assert.equal(run(['t.ts']).out, '4\n'); assert.equal(run(['./show.js', 'q']).out, '["q"]\n'); assert.equal(run(['-p', '1 + 1']).out, '2\n'); assert.equal(run(['-'], { input: 'console.log("in")' }).out, 'in\n'); });
await test('what it starts stays on the engine', () => assert.equal(run(['starts.js']).out, 'true,true true\n'));
await test('a name that is nothing', () => { const r = run(['nothing']); assert.equal(r.code, 1); assert.match(r.err, /named nothing/); });
await test('the scripts there are', () => assert.match(run([]).out, /Scripts of app[^]*  hi\n    echo hi/));
await test('signals reach the program', async () => {
  write('waits.js', 'process.on("SIGTERM", () => { console.log("bye"); process.exit(3); }); console.log("up"); setInterval(() => {}, 1000)');
  const c = spawn(bin, ['run', 'waits.js'], { cwd: dir, env }); let out = ''; const code = new Promise((r) => c.on('close', r));
  c.stdout.on('data', (x) => { out += x; if (out === 'up\n') c.kill('SIGTERM'); }); assert.equal(await code, 3); assert.equal(out, 'up\nbye\n');
});

// Three at a time: some of them measure time.
const at = path.join(ROOT, 'tests/engine'), like24 = process.versions.node.startsWith('24.13.'), names = like24 ? fs.readdirSync(at).filter((n) => n.endsWith('.js')).sort() : [];
if (!like24) result.skipped.push('engine tests (they are compared with Node 24.13)');
const output = (cmd, args) => new Promise((done) => { const c = spawn(cmd, args, { cwd: at, env, stdio: ['ignore', 'pipe', 'ignore'] }); let s = ''; c.stdout.setEncoding('utf8'); const t = setTimeout(() => c.kill('SIGKILL'), 60000); c.stdout.on('data', (x) => { s += x; }); c.on('close', (n) => { clearTimeout(t); done(s + '\nexit ' + n); }); });
await Promise.all([0, 1, 2].map(async () => {
  for (let n; (n = names.shift());) await test('engine/' + n, async () => {
    const [ours, theirs] = [await output(bin, ['run', './' + n]), await output(process.execPath, [n])];
    if (ours !== theirs) { const a = ours.split('\n'), b = theirs.split('\n'), i = b.findIndex((x, i) => x !== a[i]); throw new Error(`line ${i + 1}\n  node: ${b[i]}\n  ours: ${a[i]}`); }
  });
}));
fs.rmSync(dir, { recursive: true, force: true });
return result;
}

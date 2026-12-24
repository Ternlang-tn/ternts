// ternts install: a checkout gets a clone of what the package manager made in another one.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function runInstall({ bin }) {
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ternts-install-')));
const env = { ...process.env, XDG_CACHE_HOME: dir + '/cache', npm_config_cache: dir + '/npm', npm_config_offline: 'true', npm_config_audit: 'false', npm_config_fund: 'false' };
const write = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof s === 'string' ? s : JSON.stringify(s, null, 2)); };
const run = (cwd, ...args) => { const r = spawnSync(bin, ['install', ...args], { cwd, env, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
const cloned = /made in another checkout/, asked = /ternts: npm ci/;
const result = { suite: 'install', passed: 0, failed: [], skipped: [], xfailed: [], ms: 0 };
const test = async (name, f) => { try { await f(); result.passed++; } catch (e) { result.failed.push(name); console.log(`FAIL install ${name}: ${e.message}`); } };

// two packages, packed, so that nothing comes from the network
const pack = (name, version) => {
  const p = `${dir}/src/${name}-${version}`;
  write(p + '/package.json', { name, version, bin: { [name]: 'cli.js' }, scripts: { postinstall: 'node -e "require(\'fs\').writeFileSync(\'built.txt\', \'yes\')"' } });
  write(p + '/cli.js', `#!/usr/bin/env node\nconsole.log('${name} ${version}');\n`); write(p + '/index.js', `module.exports = '${name} ${version}';\n`);
  const r = spawnSync('npm', ['pack', '--pack-destination', dir + '/packed'], { cwd: p, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
};
fs.mkdirSync(dir + '/packed'); pack('one', '1.0.0'); pack('one', '2.0.0'); pack('two', '1.0.0');
const checkout = (name, version, scripts = {}) => {
  const p = `${dir}/${name}`;
  write(p + '/package.json', { name: 'app', private: true, workspaces: ['lib'], scripts, dependencies: { one: `file:../packed/one-${version}.tgz` } });
  write(p + '/lib/package.json', { name: 'lib', version: '1.0.0', dependencies: { two: 'file:../../packed/two-1.0.0.tgz' } });
  const lock = `${dir}/lock-${version}`;
  if (!fs.existsSync(lock)) { const r = spawnSync('npm', ['install', '--package-lock-only'], { cwd: p, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); fs.copyFileSync(p + '/package-lock.json', lock); }
  fs.copyFileSync(lock, p + '/package-lock.json'); return p;
};
const says = (p) => spawnSync(p + '/node_modules/.bin/one', { encoding: 'utf8' }).stdout.trim();

try {
  await test('the first checkout is installed by npm', () => { const r = run(checkout('a', '1.0.0')); assert.equal(r.code, 0, r.out); assert.match(r.out, asked); assert.equal(says(dir + '/a'), 'one 1.0.0'); });
  await test('the second gets a clone, with what install scripts built and the links', () => {
    const b = checkout('b', '1.0.0'), r = run(b); assert.equal(r.code, 0, r.out); assert.match(r.out, cloned); assert.doesNotMatch(r.out, asked);
    assert.equal(says(b), 'one 1.0.0'); assert.equal(fs.readFileSync(b + '/node_modules/one/built.txt', 'utf8'), 'yes'); assert.equal(fs.realpathSync(b + '/node_modules/lib'), b + '/lib');
    assert.equal(fs.statSync(b + '/node_modules/one/index.js').mtimeMs, fs.statSync(dir + '/a/node_modules/one/index.js').mtimeMs);
  });
  await test('again: nothing to do', () => { const r = run(dir + '/b/lib'); assert.equal(r.code, 0); assert.match(r.out, /already installed/); });
  await test('a change in one checkout stays there', () => {
    fs.writeFileSync(dir + '/b/node_modules/one/index.js', 'changed'); const c = checkout('c', '1.0.0'); assert.match(run(c).out, cloned);
    for (const p of [c, dir + '/a']) assert.equal(fs.readFileSync(p + '/node_modules/one/index.js', 'utf8'), "module.exports = 'one 1.0.0';\n");
  });
  await test('another lockfile is another install, and going back is a clone', () => {
    const c = checkout('c', '2.0.0'); let r = run(c); assert.equal(r.code, 0, r.out); assert.match(r.out, asked); assert.equal(says(c), 'one 2.0.0');
    checkout('c', '1.0.0'); r = run(c); assert.match(r.out, cloned); assert.equal(says(c), 'one 1.0.0');
  });
  await test("a version or a test script changes nothing; the project's own install scripts run in each checkout", () => {
    const scripts = { postinstall: 'node -e "require(\'fs\').writeFileSync(\'here.txt\', process.cwd())"' };
    let r = run(checkout('d', '1.0.0', scripts)); assert.equal(r.code, 0, r.out);
    r = run(checkout('e', '1.0.0', { ...scripts, test: 'x' })); assert.match(r.out, cloned); assert.equal(fs.readFileSync(dir + '/e/here.txt', 'utf8'), dir + '/e');
  });
  await test('five at once: one installs, the others wait for it', async () => {
    fs.rmSync(dir + '/cache', { recursive: true }); const all = ['f', 'g', 'h', 'i', 'j'].map((n) => checkout(n, '1.0.0'));
    const outs = await Promise.all(all.map((cwd) => new Promise((done) => { const c = spawn(bin, ['install'], { cwd, env }); let s = ''; c.stdout.on('data', (x) => s += x); c.stderr.on('data', (x) => s += x); c.on('close', (code) => done(code + s)); })));
    assert.equal(outs.filter((o) => asked.test(o)).length, 1, outs.join('\n')); assert.equal(outs.filter((o) => o.startsWith('0') && cloned.test(o)).length, 4, outs.join('\n')); for (const p of all) assert.equal(says(p), 'one 1.0.0');
  });
  await test('a failed install is reported and not kept', () => {
    const k = checkout('k', '1.0.0'); write(k + '/package.json', { name: 'app', private: true, dependencies: { none: 'file:../packed/none.tgz' } });
    for (let i = 0; i < 2; i++) { const r = run(k); assert.notEqual(r.code, 0); assert.match(r.out, asked); }
  });
  await test('no lockfile', () => { write(dir + '/l/package.json', {}); const r = run(dir + '/l'); assert.equal(r.code, 1); assert.match(r.out, /no lockfile/); });
  return result;
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// child_process: spawn, exec, execFile, the synchronous ones, stdio, signals, events and errors.
const cp = require('child_process'), fs = require('fs');
const out = (...a) => console.log(...a);
const brief = (e) => e && { m: e.message, code: e.code, errno: e.errno, syscall: e.syscall, path: e.path, args: e.spawnargs, killed: e.killed, signal: e.signal, cmd: e.cmd, status: e.status };
const all = (s) => new Promise((y) => { let t = ''; s.setEncoding('utf8'); s.on('data', (d) => t += d); s.on('end', () => y(t)); });
const ended = (c) => new Promise((y) => { const seen = []; c.on('spawn', () => seen.push('spawn')); c.on('error', (e) => seen.push('error ' + e.message)); c.on('exit', (a, b) => seen.push(`exit ${a} ${b}`)); c.on('close', (a, b) => { seen.push(`close ${a} ${b}`); y(seen); }); });

async function main() {
  let c = cp.spawn('sh', ['-c', 'echo out; echo err >&2; exit 3']);
  out(typeof c.pid, c.exitCode, c.signalCode, c.killed, c.stdin !== null, c.stdio.length, c.spawnargs);
  const [o, e, seen] = await Promise.all([all(c.stdout), all(c.stderr), ended(c)]);
  out(o, e, seen, c.exitCode, c.kill());

  c = cp.spawn('cat');
  let done = ended(c);
  c.stdin.write('one\n'); c.stdin.end('two\n');
  out(await all(c.stdout), await done);

  c = cp.spawn('sleep', ['5']);
  out(c.kill('SIGINT'), c.killed);
  out(await ended(c), c.signalCode);

  c = cp.spawn('sh', ['-c', 'echo $X-$(pwd)'], { env: { X: 'y' }, cwd: '/usr' });
  out(await all(c.stdout));
  c = cp.spawn('echo "a  b" $HOME', { shell: true, env: { HOME: '/h', PATH: process.env.PATH } });
  out(await all(c.stdout));
  process.env.SYS_CHILD = 'inherited';
  out(cp.execSync('echo $SYS_CHILD').toString(), cp.execFileSync('printenv', ['SYS_CHILD'], { encoding: 'utf8' }));

  c = cp.spawn('nope-x', ['a'], { stdio: 'ignore' });
  done = ended(c);
  out(c.pid, c.stdout, await done, c.exitCode);
  try { cp.spawn(''); } catch (x) { out(x.code, x.message); }
  try { cp.spawn('a', 'b'); } catch (x) { out(x.code); }
  try { cp.spawn('ls', [], { stdio: 'what' }); } catch (x) { out(x.code); }

  // more than the pipes hold, in both directions at once
  c = cp.spawn('cat');
  done = ended(c);
  const big = Buffer.alloc(8 << 20, 'abcdefg\n');
  let n = 0; c.stdout.on('data', (d) => n += d.length);
  let drains = 0, i = 0;
  const feed = () => { while (i < 64) { const piece = big.subarray(i * (big.length / 64), (i + 1) * (big.length / 64)); i++; if (!c.stdin.write(piece)) { drains++; c.stdin.once('drain', feed); return; } } c.stdin.end(); };
  feed();
  await done; out(n, drains > 0);

  // a child that stops reading
  c = cp.spawn('head', ['-c', '3']);
  c.stdin.on('error', (x) => { if (!['EPIPE', 'ECONNRESET', 'ENOTCONN'].includes(x.code)) out('stdin', x.code); });   // (not always given on macOS, in Node as well: sys-stdin.js)
  done = ended(c);
  c.stdin.write(big);
  out(await all(c.stdout), (await done).includes('close 0 null'));

  // back-pressure: output nobody reads waits
  c = cp.spawn('sh', ['-c', 'head -c 3000000 /dev/zero']);
  await new Promise((y) => setTimeout(y, 200));
  out('held', c.exitCode);
  let got = 0; done = ended(c); c.stdout.on('data', (d) => got += d.length);
  await done; out(got);

  // unread output is let go once the child has ended
  c = cp.spawn('echo', ['nobody']);
  out(await ended(c));

  c = cp.spawn('sh', ['-c', 'echo to-three >&3'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
  done = ended(c); out(c.stdin, c.stdout, await all(c.stdio[3])); await done;
  const fd = fs.openSync('/dev/null', 'r');
  c = cp.spawn('cat', [], { stdio: [fd, 'pipe', 'inherit'] });
  done = ended(c); out(JSON.stringify(await all(c.stdout))); fs.closeSync(fd); await done;
  await ended(cp.spawn('sh', ['-c', 'echo inherited-output'], { stdio: 'inherit' }));

  await new Promise((done) => cp.exec('echo a; echo b >&2', (x, so, se) => { out(x, so, se); done(); }));
  await new Promise((done) => cp.exec('echo part; exit 2', (x, so) => { out(brief(x), so); done(); }));
  await new Promise((done) => cp.execFile('nope-x', ['q'], (x, so, se) => { out(brief(x), [so, se]); done(); }));
  await new Promise((done) => cp.execFile('echo', ['buf'], { encoding: 'buffer' }, (x, so) => { out(so); done(); }));
  await new Promise((done) => cp.exec('yes', { maxBuffer: 1000 }, (x, so) => { out(x.name, x.code, x.message, x.cmd, so.length); done(); }));
  await new Promise((done) => cp.exec('sleep 5', { timeout: 100 }, (x) => { out(brief(x)); done(); }));
  const { promisify } = require('util');
  const run = promisify(cp.exec);
  out(await run('echo promised'));
  try { await run('echo no >&2; exit 1'); } catch (x) { out(x.code, x.stdout, x.stderr); }
  const p = promisify(cp.execFile)('echo', ['with child']); out(typeof p.child.pid, await p);

  const ac = new AbortController();
  c = cp.spawn('sleep', ['5'], { signal: ac.signal });
  const s = ended(c); setTimeout(() => ac.abort(), 50);
  out(await s);
  c = cp.spawn('sleep', ['5'], { timeout: 50, killSignal: 'SIGKILL' });
  out(await ended(c));

  let r = cp.spawnSync('sh', ['-c', 'cat; echo e >&2; exit 4'], { input: 'fed', encoding: 'utf8' });
  out(r.status, r.signal, r.stdout, r.stderr, r.output, typeof r.pid, r.error);
  r = cp.spawnSync('cat', { input: Buffer.alloc(3 << 20, 'z'), maxBuffer: 4 << 20 });
  out(r.status, r.stdout.length);
  r = cp.spawnSync('echo', ['x'], { stdio: 'ignore' }); out(r.status, r.stdout, r.output);
  r = cp.spawnSync('nope-x', ['a']); out(brief(r.error), r.status, r.signal, r.output, r.pid);
  r = cp.spawnSync('sleep', ['2'], { timeout: 100 }); out(brief(r.error), r.status, r.signal);
  r = cp.spawnSync('yes', { maxBuffer: 100 }); out(r.error.code, r.signal, r.stdout.length >= 100);
  r = cp.spawnSync('sh', ['-c', 'kill -TERM $$']); out(r.status, r.signal);
  try { cp.execSync('echo out; echo err >&2; exit 3', { stdio: 'pipe' }); } catch (x) { out(x.message, x.status, x.signal, String(x.stdout), String(x.stderr)); }
  try { cp.execFileSync('false', { stdio: 'pipe' }); } catch (x) { out(x.message, x.status); }
  try { cp.execFileSync('nope-x'); } catch (x) { out(x.message, x.code); }
  process.stdout.write('before ');
  cp.execSync('echo between', { stdio: 'inherit' });
  out('after');

  // our own engine as a child
  r = cp.spawnSync(process.execPath, ['-e', 'console.log(process.argv.slice(1), 1 + 1); process.exit(5)', 'arg'], { encoding: 'utf8' });
  out(r.stdout, r.status);
  out(cp.execFileSync(process.execPath, ['-p', '6 * 7'], { encoding: 'utf8' }));

  // many at once
  const many = await Promise.all(Array.from({ length: 100 }, (_, i) => run(`echo ${i}`)));
  out(many.reduce((x, y) => x + +y.stdout, 0));

  c = cp.spawn('sleep', ['30'], { stdio: 'ignore', detached: true });
  c.unref();
  process.on('exit', () => { out('exit'); c.kill(); });
}
main();

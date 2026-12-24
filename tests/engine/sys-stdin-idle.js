// process.stdin that is looked at but not read keeps no program alive; reading does, until it's paused or ends.
const { spawn } = require('child_process');
if (process.argv[2]) {
  const how = process.argv[2], s = process.stdin; setTimeout(() => { console.log(how, 'still here'); process.exit(); }, 700).unref();
  if (how === 'tty') s.isTTY; if (how === 'once') s.once('data', (x) => { console.log('once', String(x)); s.pause(); }); if (how === 'on') s.on('data', (x) => console.log('on', String(x))); if (how === 'listen') s.on('end', () => {});
  if (how === 'unref') { s.on('data', () => {}); s.unref(); } if (how === 'readable') s.on('readable', () => { let x; while ((x = s.read()) !== null) console.log('readable', String(x)); }); if (how === 'later') { s.resume(); s.pause(); }
} else (async () => {
  for (const how of ['look', 'tty', 'once', 'on', 'listen', 'unref', 'readable', 'later']) await new Promise((done) => { const c = spawn(process.execPath, process.execPath.endsWith('js') ? [__filename, how] : [__filename, how], { stdio: ['pipe', 'pipe', 'inherit'] }); c.stdin.write('hey'); let o = ''; c.stdout.on('data', (x) => { o += x; }); c.on('close', (n) => { console.log(how + ':', n, JSON.stringify(o)); done(); }); c.stdin.on('error', () => {}); });
})();

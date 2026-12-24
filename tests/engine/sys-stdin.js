// A child that ends without reading its input: each write fails, and an error on stdin comes before the child's end.
// (macOS now and then says too late that nobody reads any more, more often on a busy machine; then there is no error
// event, in Node as well: so not every child has to give one.)
const { spawn } = require('child_process'); const N = 12; let errors = 0, failed = 0, late = 0, left = N;
for (let k = 0; k < N; k++) { const c = spawn('head', ['-c', '3']); let ended = false;
  c.stdin.on('error', () => { errors++; if (ended) late++; }); c.on('exit', () => { ended = true; }); c.stdout.resume();
  c.on('close', () => setTimeout(() => { if (!--left) console.log(failed, 'writes failed;', late, 'late; most gave an error:', errors > N / 2); }, 50));
  c.stdin.write(Buffer.alloc(8 << 20), (e) => { if (e) failed++; }); }
// But when a grandchild still has the pipe nothing fails, and the child's end is told at once.
process.on('exit', () => {}); { const t = Date.now(), c = spawn('sh', ['-c', 'exec 3<&0; sleep 2 & exit 3'], { stdio: ['pipe', 'ignore', 'ignore'] });
  c.stdin.on('error', (e) => console.log('error', e.code)); c.on('exit', (n) => setTimeout(() => console.log('grandchild', n, Date.now() - t < 1900), 400)); c.stdin.write(Buffer.alloc(8 << 20)); }

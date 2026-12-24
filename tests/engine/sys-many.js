// Thousands of operations at once, and a large file through streams and a child's pipes.
const fs = require('fs'), cp = require('child_process'), path = require('path'), os = require('os');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sys-many-'));
process.chdir(root);
(async () => {
  const n = 3000, each = (f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
  await each((i) => fs.promises.writeFile(`${i}`, String(i)));
  console.log((await each((i) => fs.promises.readFile(`${i}`, 'utf8'))).reduce((a, b) => a + +b, 0));
  console.log((await each((i) => fs.promises.stat(`${i}`))).length);
  const chunk = Buffer.alloc(1 << 20, 3), w = fs.createWriteStream('huge');
  let i = 0;
  const go = () => { while (i < 32) { i++; if (!w.write(chunk)) return w.once('drain', go); } w.end(); };
  go();
  await new Promise((y) => w.on('close', y));
  const c = cp.spawn('cat');
  let got = 0; c.stdout.on('data', (d) => got += d.length);
  fs.createReadStream('huge').pipe(c.stdin);
  c.on('close', (code) => { console.log(got, code); process.chdir(os.tmpdir()); fs.rmSync(root, { recursive: true }); });
})();

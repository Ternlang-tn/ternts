// Large buffers and texts made in callbacks are given back.
let i = 0, s = ''; const go = () => { if (i++ === 500) return console.log(s.length, process.memoryUsage.rss() < 600 << 20); const b = Buffer.alloc(4 << 20); b[5] = i; s = b.toString('latin1', 0, 1 << 20); setImmediate(go); };
go();

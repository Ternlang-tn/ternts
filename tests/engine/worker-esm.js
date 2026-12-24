// ES modules, data: URLs, and a worker in a worker
const { Worker } = require('worker_threads');
new Worker(`${__dirname}/worker-esm.mjs`, { env: { START: '1' } }).on('error', console.log);

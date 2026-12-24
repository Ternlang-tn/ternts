// [b'hello', b'\x1b[D\x1b[DX', b'\r', b'\x1b[A', b'!\r', (10, 30), b'a line that is longer than thirty columns', (10, 20), b'\r', b'\x04']
const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout, prompt: 'you> ' });
rl.on('line', (l) => { console.log('got', JSON.stringify(l)); rl.prompt(); }).on('close', () => { console.log('closed', process.stdin.isRaw); });
console.log('ready'); rl.prompt();

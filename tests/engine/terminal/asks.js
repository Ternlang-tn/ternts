// [b'me\r', b'typed\r', b'\x03']
(async () => { const rl = require('readline/promises').createInterface(process.stdin, process.stdout); console.log('ready'); const a = await rl.question('who? '); console.log(a); console.log(await rl.question('what? ')); try { await rl.question('last? '); } catch (e) { console.log(e.name, e.message); } })();

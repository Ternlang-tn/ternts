// The rest of node:buffer, and net's BlockList and SocketAddress.
const b = require('buffer'), { Buffer } = b, net = require('net'), util = require('util');
const no = (name, f) => { try { console.log(name, f()); } catch (e) { console.log(name, e.name, e.code, e.message); } };
console.log(b.kMaxLength, b.kStringMaxLength, b.constants, b.atob === atob, b.btoa === btoa);
for (const s of ['a', 'ab=', 'ab==', 'a b\n==', 'abc!', 'abcde', '=', '', null, 'ab===', 'abcd=', 'ab=c', 'YR==', 'aGVsbG8', 'aGVsbG8=', '////', '__--', 'é']) no(`atob ${s}`, () => JSON.stringify(atob(s)));
for (const s of ['', 'a', 'ÿ', 'Ā', 'hello', null, 12.5]) no(`btoa ${s}`, () => btoa(s)); no('atob()', () => atob()); no('btoa()', () => btoa());
const u16 = new Uint16Array([1, 2, 0xffff, 4]);
for (const a of [[u16], [u16, 1], [u16, 1, 2], [u16, 9], [u16, 0, 0], [new Uint8Array(0)], ['x'], [u16, -1], [u16, 1.5], [u16, 'a'], [u16, 0, -1], [new DataView(new ArrayBuffer(3))]]) no('copyBytesFrom', () => Buffer.copyBytesFrom(...a));
no('of', () => [Buffer.of(1, 257, -1, 'a', 3.7), Buffer.of()]);
{ const x = Buffer.from(new ArrayBuffer(16), 4, 8); console.log(x.parent === x.buffer, x.offset, Buffer.prototype.parent, Buffer.prototype.offset, x.inspect(), x.toLocaleString('hex')); }
for (const x of [Buffer.from('aé'), Buffer.from('abc'), Buffer.from([0xc3]), Buffer.from([0xed, 0xa0, 0x80]), new Uint8Array(0), new Uint16Array([0x4141]), new ArrayBuffer(3), 'abc', null, Buffer.from('\ufeffa')]) { no('isUtf8', () => b.isUtf8(x)); no('isAscii', () => b.isAscii(x)); }
for (const s of ['€uro ü a', 'plain', '😀 x']) for (const [f, t] of [['utf8', 'latin1'], ['utf8', 'ascii'], ['utf8', 'ucs2'], ['utf-8', 'utf16le'], ['UTF8', 'binary'], ['utf8', 'utf8']]) no(`transcode ${f} ${t}`, () => b.transcode(Buffer.from(s), f, t));
for (const [f, t] of [['latin1', 'utf8'], ['ucs2', 'utf8'], ['latin1', 'ucs2'], ['ucs2', 'latin1'], ['utf8', 'hex'], ['base64', 'utf8'], ['utf8', undefined]]) no(`transcode ${f} ${t}`, () => b.transcode(Buffer.from('aü€'), f, t));
no('transcode', () => b.transcode('a', 'utf8', 'latin1')); no('transcode', () => b.transcode(Buffer.alloc(0), 'x', 'y'));

const l = new net.BlockList();
l.addAddress('1.1.1.1'); l.addRange('10.0.0.1', '10.0.0.10'); l.addSubnet('192.168.1.0', 24); l.addSubnet('2001:db8:1234::', 48, 'ipv6'); l.addAddress('::ffff:9.9.9.9', 'ipv6'); l.addRange('fe80::1', 'fe80::ff', 'ipv6'); l.addSubnet('8592:757c:efae:4e45::', 64, 'ipv6');
for (const [a, f] of [['1.1.1.1'], ['1.1.1.2'], ['10.0.0.0'], ['10.0.0.5'], ['10.0.0.10'], ['10.0.0.11'], ['192.168.1.255'], ['192.168.2.0'], ['::ffff:1.1.1.1', 'ipv6'], ['::ffff:c0a8:0101', 'ipv6'], ['2001:db8:1234:1::9', 'ipv6'], ['2001:db8:1235::', 'ipv6'], ['9.9.9.9'], ['fe80::a', 'ipv6'], ['fe80::100', 'ipv6'], ['nonsense'], ['1.1.1.1', 'IPv4']]) no(`check ${a}`, () => l.check(a, f));
console.log(l, JSON.stringify(l), l.rules, net.BlockList.isBlockList(l), net.BlockList.isBlockList({}), net.BlockList.isBlockList(null), l.check(new net.SocketAddress({ address: '1.1.1.1' })));
no('range', () => l.addRange('2.0.0.0', '1.0.0.0')); no('subnet', () => l.addSubnet('1.1.1.1', 33)); no('subnet', () => l.addSubnet('::1', 129, 'ipv6')); no('subnet', () => l.addSubnet('1.1.1.1', '8')); no('address', () => l.addAddress('x')); no('address', () => l.addAddress(1)); no('family', () => l.addAddress('1.1.1.1', 'ipv5')); no('family', () => l.addAddress('1.1.1.1', 4)); no('check', () => l.check(5));
const m = new net.BlockList(); m.fromJSON(l.toJSON().filter((s) => !s.includes('ffff'))); console.log(m.rules); m.fromJSON('["Address: IPv4 7.7.7.7", "nonsense"]'); console.log(m.rules[0], m.check('7.7.7.7')); no('fromJSON', () => m.fromJSON(5)); no('fromJSON', () => m.fromJSON([5])); no('fromJSON', () => m.fromJSON('{}'));
for (const o of [undefined, {}, { family: 'ipv6' }, { address: '1.2.3.4', port: 80 }, { address: '2001:DB8:0:0:1:0:0:1', family: 'ipv6', port: 1, flowlabel: 7 }, { address: '::ffff:1.2.3.4', family: 'ipv6' }, { address: '::1.2.3.4', family: 'IPv6' }, { address: '1:0:0:2:0:0:0:3', family: 'ipv6' }, { address: '0:1:1:1:1:1:1:1', family: 'ipv6' }, { address: '::1', family: 'ipv4' }, { address: 'zz' }, { port: 70000 }, { port: 'a' }, { flowlabel: -1 }, { family: 'x' }, { address: 4 }, 5, null])
  no('SocketAddress', () => { const a = new net.SocketAddress(o); return [a, a.address, a.port, a.family, a.flowlabel, JSON.stringify(a), Object.keys(a)]; });
for (const s of ['1.2.3.4:80', '1.2.3.4', '[::1]:443', '[::1', 'example.com:80', '123.1.2.3:99999', '', '1.2.3:5']) no(`parse ${s}`, () => net.SocketAddress.parse(s)); no('parse', () => net.SocketAddress.parse(1)); console.log(net.SocketAddress.isSocketAddress(new net.SocketAddress()), net.SocketAddress.isSocketAddress({}));

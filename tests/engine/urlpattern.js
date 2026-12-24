// URLPattern as Node's: what it takes, what it shows of itself, what it finds.
const keys = ['protocol', 'username', 'password', 'hostname', 'port', 'pathname', 'search', 'hash'];
const inputs = ['https://example.com/books/12', 'https://example.com/', 'http://example.com:8080/a/b/c?q=1#top', 'https://shop.example.com/products/shoes?color=red', 'https://user:pw@example.com/x.png', 'data:text/plain,hi', 'https://example.com/foo/', 'https://example.com/FOO', 'https://example.com/a%20b/caf%C3%A9'];
const patterns = [
  [{ pathname: '/books/:id' }], [{ pathname: '/books/:id(\\d+)' }], [{ pathname: '/:a/:b?' }], [{ pathname: '/*' }], [{ pathname: '/a/:rest*' }], [{ pathname: '/a/:rest+' }], [{ pathname: '/foo{/}?' }], [{ pathname: '/:name.png' }], [{ pathname: '/:name.:ext(png|jpg)' }],
  [{ pathname: '/{a}b' }], [{ pathname: '/x{-:n}?' }], [{ pathname: '/a b/café' }], [{ pathname: '/foo' }, { ignoreCase: true }], [{ hostname: '*.example.com' }], [{ hostname: ':sub.example.com' }], [{ hostname: '{:sub.}?example.com' }], [{ protocol: 'http{s}?' }], [{ protocol: ':p' }],
  [{ search: 'q=*' }], [{ search: '?color=:c' }], [{ hash: '#top' }], [{ port: '8080' }], [{ port: '443', protocol: 'https' }], [{ pathname: 'b/:x', baseURL: 'https://example.com/a/' }], [{}], [],
  ['https://example.com/books/:id'], ['https://*.example.com/products/*?*'], ['http{s}?://example.com/:x'], ['/books/:id', 'https://example.com'], ['?q=1', 'http://example.com:8080/a/b/c'], ['#top', 'http://example.com:8080/a/b/c?q=1'], ['https://example.com:8080/x'], ['data\\:text/*'], ['https://example.com/a?b=:c#:d'], ['https://:u:pw@example.com'],
  ['https://example.com'], ['/a'], [{ pathname: '/(' }], [{ pathname: '/:a/:a' }], [{ pathname: '/{a' }], [{ pathname: '/(?:a)' }], [{ port: 'x' }], [{ pathname: '/a' }, 'https://x.com'], [{ pathname: '/((?:a|b)c)' }], [{ pathname: '/:a:b' }], [{ pathname: '/\\:a' }], [{ pathname: '/(.*)' }], [{ pathname: '/a(.*)' }], [{ pathname: '/:a(.*)' }], [{ pathname: '/([^\\/]+?)' }],
];
for (const p of patterns) {
  let u; try { u = new URLPattern(...p); } catch (e) { console.log(JSON.stringify(p), e.name, e.code); continue; }
  console.log(JSON.stringify(p), keys.map((k) => u[k]).join(' | '), u.hasRegExpGroups);
  console.log('  ', inputs.map((x) => { const m = u.exec(x); return u.test(x) === !!m && m ? keys.filter((k) => Object.keys(m[k].groups).some((g) => g !== '0' || m[k].groups[g] !== m[k].input)).map((k) => k + JSON.stringify(Object.entries(m[k].groups).sort())).join() || 'yes' : '-'; }).join('  '));
}
const u = new URLPattern({ pathname: '/:id' }); const { inputs: given, ...found } = u.exec({ pathname: '/5' }); console.log(found, u.test('/5', 'http://a.b'), u);
console.log(require('url').URLPattern === URLPattern, Object.keys(URLPattern.prototype), Object.prototype.toString.call(u));

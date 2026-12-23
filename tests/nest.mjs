// nest.mjs: in a NestJS project (nest-cli.json beside the tsconfig) `ternts build` does what
// `nest build` does beyond tsc: aliases made relative, assets copied, tsconfig.build.json used.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { tmpdir, run, Results } from './lib.mjs';

const ts = (o = {}) => JSON.stringify({ compilerOptions: { outDir: './dist', module: 'commonjs', target: 'es2021', baseUrl: './', sourceMap: true, experimentalDecorators: true, emitDecoratorMetadata: true, paths: { '@lib/*': ['src/lib/*'], '@one': ['src/lib/index'] }, ...o } });
const FILES = {
  'nest-cli.json': JSON.stringify({ sourceRoot: 'src', entryFile: 'app', compilerOptions: { assets: ['mail/*.hbs', { include: 'i18n/**/*', exclude: 'i18n/skip.json' }] } }),
  'tsconfig.json': ts(),
  'tsconfig.build.json': JSON.stringify({ extends: './tsconfig.json', exclude: ['node_modules', 'dist', '**/*spec.ts'] }),
  'node_modules/src-like/index.js': 'exports.pkg = "pkg";\n',
  'src/lib/index.ts': 'export const one = "one";\n',
  'src/lib/deep/two.ts': 'import { one } from "@one";\nexport const two = one + "two";\nexport interface Shape { a: 1 }\nexport class Real {}\n',
  'src/app.ts': `import { one } from '@one';
import { two, Shape, Real } from "@lib/deep/two";
import { one as viaBase } from "src/lib";
import { pkg } from "src-like";
export * from "@lib/deep/two";
declare const D: any;
const text = 'import { x } from "@one"; require("@one")';
const re = /require\\("@one"\\)/;
export class T { constructor(private r: Real) {} m(s: Shape) { return s; } }
export const later = async () => (await import("@lib/deep/two")).two;
later().then((l) => console.log(JSON.stringify([one, two, viaBase, pkg, l, text, String(re)])));
`,
  'src/app.spec.ts': 'export const spec = 1;\n',
  'src/mail/hi.hbs': 'hi {{name}}\n',
  'src/i18n/en/a.json': '{"a":1}\n',
  'src/i18n/skip.json': '{}\n',
};
const WANT = JSON.stringify(['one', 'onetwo', 'one', 'pkg', 'onetwo', 'import { x } from "@one"; require("@one")', '/require\\("@one"\\)/']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runNest({ bin }) {
  const res = new Results('nest');
  const tmp = tmpdir('nest');
  const project = (name, files) => {
    const d = path.join(tmp, name);
    for (const [f, text] of Object.entries({ ...FILES, ...files })) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); }
    return d;
  };
  const node = (d, f) => run(process.execPath, [f], { cwd: d });
  {
    const d = project('cjs', {});
    const r = run(bin, ['build'], { cwd: d });
    const o = node(d, 'dist/app.js');
    res.check('aliases and baseUrl imports load in Node; strings and packages are left alone', o.stdout.trim() === WANT, () => r.stderr + o.stdout + o.stderr + fs.readFileSync(path.join(d, 'dist/app.js'), 'utf8'));
    res.check('tsconfig.build.json is used', !fs.existsSync(path.join(d, 'dist/app.spec.js')));
    const has = (f) => fs.existsSync(path.join(d, 'dist', f));
    res.check('assets are copied, but not the excluded one', has('mail/hi.hbs') && has('i18n/en/a.json') && !has('i18n/skip.json'));
  }
  {
    const d = project('esm', { 'package.json': '{"type":"module"}', 'tsconfig.json': ts({ module: 'nodenext', moduleResolution: 'nodenext' }), 'src/app.ts': 'import { one } from "@one";\nimport { two } from "@lib/deep/two.js";\nconsole.log(one, two, (await import("@lib/deep/two.js")).two);\n' });
    const r = run(bin, ['build'], { cwd: d });
    const o = node(d, 'dist/app.js');
    res.check('ES modules: the file is named in full', o.stdout.trim() === 'one onetwo onetwo', () => r.stderr + o.stdout + o.stderr);
  }
  {
    const d = project('plugins', { 'nest-cli.json': JSON.stringify({ compilerOptions: { plugins: ['@nestjs/swagger', { name: '@nestjs/graphql', options: {} }] } }) });
    const r = run(bin, ['build'], { cwd: d });
    res.check('compiler plugins: a warning names the one ternts doesn\'t have', r.status === 0 && /\(@nestjs\/graphql\)/.test(r.stderr), () => r.stderr);
  }
  // @nestjs/swagger's plugin: the fixture's classes are run, and what they say is what they said
  // compiled with the real plugin of each version (tests/swagger; how: swagger/README.md)
  const SW = path.join(import.meta.dirname, 'swagger');
  const installed = (v) => ({
    'visitors/model-class.visitor.js': 'decoratorsProperties' + (v > 11 ? ' getStringLiteralUnionValues exclusiveMinimum' : ''),
    'visitors/controller-class.visitor.js': 'remarks' + (v > 11 ? ' hasExplicitApiResponseDecorator createApiQueryDecorators Redirect' : ''),
    'merge-options.js': "controllerKeyOfComment: 'summary'",
  });
  const swagger = (name, v, options, files) => {
    const d = path.join(tmp, name);
    const all = { 'nest-cli.json': JSON.stringify({ compilerOptions: { plugins: [{ name: '@nestjs/swagger', options }] } }), ...files };
    for (const [f, t] of Object.entries(installed(v))) all[`node_modules/@nestjs/swagger/dist/plugin/${f}`] = t;
    for (const [f, text] of Object.entries(all)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); }
    return d;
  };
  for (const [v, want, strict] of [[12, '12.2-strict', true], [11, '11.2-strict', true], [11, '11.1-loose', false]]) {
    const d = swagger('swagger-' + want, v, { introspectComments: true }, { 'tsconfig.json': ts({ rootDir: 'src', paths: {}, strictNullChecks: strict }) });
    fs.cpSync(path.join(SW, 'src'), path.join(d, 'src'), { recursive: true });
    const r = run(bin, ['build'], { cwd: d });
    const got = run(process.execPath, [path.join(SW, 'dump.cjs'), 'dist'], { cwd: d });
    let why = r.stderr + got.stderr;
    try {
      const a = JSON.parse(fs.readFileSync(path.join(SW, `expected-${want}.json`), 'utf8')), b = JSON.parse(got.stdout);
      if (v < 12) { delete b.models.ADto.idx; delete b.models.B.f; } // (11.x leaves these two out by mistake)
      for (const m of new Set([...Object.keys(a.models), ...Object.keys(b.models)])) for (const p of new Set([...Object.keys(a.models[m] ?? {}), ...Object.keys(b.models[m] ?? {})])) if (JSON.stringify(a.models[m]?.[p]) !== JSON.stringify(b.models[m]?.[p])) why += `${m}.${p}: ${JSON.stringify(a.models[m]?.[p])} -> ${JSON.stringify(b.models[m]?.[p])}\n`;
      if (Object.keys(a.models).join() !== Object.keys(b.models).join()) why += 'classes: ' + Object.keys(b.models);
      for (const x of a.routes) if (!b.routes.includes(x)) why += `missing ${x}\n`;
      for (const x of b.routes) if (!a.routes.includes(x)) why += `extra ${x}\n`;
    } catch (e) { why += e; }
    res.check(`@nestjs/swagger's plugin, ${want}: the same metadata`, why === '', () => why.slice(0, 2000));
  }
  {
    const d = swagger('swagger-esm', 12, {}, {
      'package.json': '{"type":"module"}', 'tsconfig.json': ts({ rootDir: 'src', module: 'nodenext', moduleResolution: 'nodenext', paths: {} }),
      'node_modules/@nestjs/swagger/package.json': '{"name":"@nestjs/swagger","main":"index.js"}', 'node_modules/@nestjs/swagger/index.js': '',
      'src/kinds.ts': "export type Mode = 'on' | 'off';\nexport class Point { x: number }\n",
      'src/a.dto.ts': "import type { Mode, Point } from './kinds.js';\nexport class A { mode: Mode; at: Point[] }\n",
      'src/app.ts': "import { A } from './a.dto.js';\nconst m = (A as any)._OPENAPI_METADATA_FACTORY();\nconsole.log(JSON.stringify(m.mode.enum), m.at.type()[0].name);\n",
    });
    const go = () => run(bin, ['build'], { cwd: d }).stderr + node(d, 'dist/app.js').stdout.trim() + node(d, 'dist/app.js').stderr;
    const first = go();
    res.check('... in ES modules', first.endsWith('["on","off"] Point'), () => first);
    const at = () => fs.statSync(path.join(d, 'dist/a.dto.js')).mtimeMs;
    const t = at();
    await sleep(20);
    go();
    res.check('... a file whose metadata is the same isn\'t written again', at() === t);
    fs.writeFileSync(path.join(d, 'src/kinds.ts'), "export type Mode = 'on' | 'idle';\nexport class Point { x: number }\n");
    const second = go();
    res.check('... a type changed in another file reaches it', second.endsWith('["on","idle"] Point'), () => second);
    const p = spawn(bin, ['build', '--watch'], { cwd: d });
    await sleep(700);
    fs.writeFileSync(path.join(d, 'src/kinds.ts'), "export type Mode = 'on' | 'watched';\nexport class Point { x: number }\n");
    let ok = false;
    for (let k = 0; k < 100 && !ok; k++) { await sleep(50); ok = fs.readFileSync(path.join(d, 'dist/a.dto.js'), 'utf8').includes('watched'); }
    p.kill();
    res.check('... and while watching', ok);
  }
  {
    const d = project('plain', {});
    fs.rmSync(path.join(d, 'nest-cli.json'));
    run(bin, ['build'], { cwd: d });
    res.check('without nest-cli.json, what tsc writes', fs.readFileSync(path.join(d, 'dist/app.js'), 'utf8').includes('require("@one")') && !fs.existsSync(path.join(d, 'dist/mail')));
  }
  {
    // the swc builder compiles sourceRoot only; the worker is a second nest-cli.json (--config)
    const cli = (entryFile, builder) => JSON.stringify({ sourceRoot: 'src', entryFile, compilerOptions: { builder } });
    const d = project('swc', { 'nest-cli.json': cli('app', { type: 'swc', options: {} }), 'nest-worker.json': cli('worker', 'swc'), 'src/worker.ts': 'console.log("worker");\n', 'scripts/seed.ts': 'export {};\n', '.swcrc': '{ "sourceMaps": true }' });
    const has = (f) => fs.existsSync(path.join(d, 'dist', f));
    const r = run(bin, ['build'], { cwd: d });
    res.check('builder swc: sourceRoot is what is built', has('app.js') && has('app.js.map') && !has('src') && !has('scripts') && node(d, 'dist/app.js').stdout.trim() === WANT, () => r.stderr);
    const p = spawn(bin, ['dev', '--config', 'nest-worker.json'], { cwd: d });
    let log = ''; p.stdout.on('data', (b) => { log += b; }); p.stderr.on('data', (b) => { log += b; });
    for (let k = 0; k < 100 && !/^worker$/m.test(log); k++) await sleep(40);
    p.kill('SIGTERM');
    res.check('--config: the entryFile of another nest-cli.json runs', /^worker$/m.test(log), () => log);
    const bad = run(bin, ['build', '--config', 'nope.json'], { cwd: d });
    res.check('... a missing one is an error', bad.status === 1 && /nope\.json/.test(bad.stderr), () => bad.stderr);
  }
  {
    const d = project('dev', {});
    const p = spawn(bin, ['dev'], { cwd: d });
    let log = '';
    p.stdout.on('data', (b) => { log += b; });
    p.stderr.on('data', (b) => { log += b; });
    const until = async (f) => { for (const t = Date.now(); Date.now() - t < 4000; await sleep(20)) { try { if (f()) return true; } catch { /* being written */ } } return false; };
    res.check('dev runs entryFile', await until(() => log.includes(WANT)), () => log);
    fs.writeFileSync(path.join(d, 'src/lib/index.ts'), 'export const one = "uno";\n');
    res.check('... and restarts it on a save', await until(() => log.includes('"unotwo"')), () => log);
    fs.writeFileSync(path.join(d, 'src/mail/hi.hbs'), 'changed\n');
    res.check('... copies a changed asset', await until(() => fs.readFileSync(path.join(d, 'dist/mail/hi.hbs'), 'utf8') === 'changed\n'), () => log);
    fs.writeFileSync(path.join(d, 'src/mail/new.hbs'), 'new\n');
    res.check('... and a new one', await until(() => fs.readFileSync(path.join(d, 'dist/mail/new.hbs'), 'utf8') === 'new\n'), () => log);
    p.kill('SIGTERM');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return res;
}

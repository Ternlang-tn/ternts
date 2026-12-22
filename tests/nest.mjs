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
    res.check('compiler plugins: a warning names them', r.status === 0 && /@nestjs\/swagger, @nestjs\/graphql/.test(r.stderr), () => r.stderr);
  }
  {
    const d = project('plain', {});
    fs.rmSync(path.join(d, 'nest-cli.json'));
    run(bin, ['build'], { cwd: d });
    res.check('without nest-cli.json, what tsc writes', fs.readFileSync(path.join(d, 'dist/app.js'), 'utf8').includes('require("@one")') && !fs.existsSync(path.join(d, 'dist/mail')));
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

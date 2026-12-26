// watch.mjs: `ternts build --watch`: after each save the output must be what a build from scratch
// writes, whatever the save changed: a body, an export, a type another file sees through a
// re-export, a file added, removed or renamed over, a syntax error and its fix.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { tmpdir, walk, run, Results } from './lib.mjs';

const TSCONFIG = JSON.stringify({ compilerOptions: { rootDir: 'src', outDir: 'dist', module: 'commonjs', target: 'es2022', experimentalDecorators: true, emitDecoratorMetadata: true, baseUrl: '.', paths: { '@app/*': ['src/*'] } }, include: ['src'], exclude: ['**/*.skip.ts'] });
const FILES = {
  'tsconfig.json': TSCONFIG,
  'src/kind.ts': 'export enum Kind { A = 1 }\nexport type Id = number;\nexport interface Shape { x: number }\n',
  'src/index.ts': 'export * from "./kind";\nexport { Kind as Renamed } from "./kind";\n',
  'src/alias.ts': 'import { Id } from "./kind";\nexport type Ref = Id;\nimport { Kind } from "./kind";\nexport { Kind as Third };\n',
  'src/a.ts': 'import { Kind, Shape } from "./index";\nimport { Ref } from "@app/alias";\ndeclare const D: any;\nexport class A { @D k: Kind; @D r: Ref; @D s: Shape; }\n',
  'src/b.ts': 'import { Renamed } from "./index";\nimport { Third } from "./alias";\ndeclare const D: any;\nexport class B { @D k: Renamed; @D t: Third; }\n',
  'src/c.ts': 'import { Shape } from "./kind";\nexport { Shape };\nexport const c = (s: Shape) => s.x;\n',
  'src/deep/alone.ts': 'export const alone = 1;\n',
  'src/left.skip.ts': 'export const skipped = 1;\n',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const snapshot = (dir) => Object.fromEntries(walk(dir).filter((f) => f.endsWith('.js')).sort().map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));

export async function runWatch({ bin }) {
  const res = new Results('watch');
  const tmp = tmpdir('watch');
  const d = path.join(tmp, 'p'), clean = path.join(tmp, 'clean');
  const at = (f) => path.join(d, f);
  const put = (f, text) => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), text); };
  for (const [f, text] of Object.entries(FILES)) put(f, text);
  const p = spawn(bin, ['build', '-p', 'tsconfig.json', '--watch'], { cwd: d });
  let log = '';
  p.stdout.on('data', (b) => { log += b; });
  p.stderr.on('data', (b) => { log += b; });
  // what a build of the same sources from scratch writes
  const want = () => {
    fs.rmSync(clean, { recursive: true, force: true });
    fs.mkdirSync(clean);
    fs.cpSync(at('src'), path.join(clean, 'src'), { recursive: true });
    fs.copyFileSync(at('tsconfig.json'), path.join(clean, 'tsconfig.json'));
    run(bin, ['build', '-p', 'tsconfig.json', '--force'], { cwd: clean });
    return snapshot(path.join(clean, 'dist'));
  };
  const step = async (name, change) => {
    if (p.exitCode !== null) return;         // (it crashed: 'still running' below fails)
    await sleep(30);
    change();
    const w = want();
    let got, ok = false;
    for (const t = Date.now(); !ok && Date.now() - t < 3000; await sleep(20)) {
      try { got = snapshot(at('dist')); ok = JSON.stringify(got) === JSON.stringify(w); } catch { /* being written */ }
    }
    res.check(name, ok, () => {
      const f = [...new Set([...Object.keys(w), ...Object.keys(got)])].find((x) => w[x] !== got[x]);
      return `  ${f}\n  clean build:\n${w[f]}\n  --watch:\n${got[f]}\n  log: ${log.slice(-600)}`;
    });
  };
  try {
    for (const t = Date.now(); !log.includes('watching') && Date.now() - t < 3000;) await sleep(20);
    await step('the first build', () => {});
    await step('a body', () => put('src/deep/alone.ts', 'export const alone = 22;\n'));
    await step('an enum of strings, seen through export *, a rename and an imported re-export', () => put('src/kind.ts', FILES['src/kind.ts'].replace('A = 1', 'A = "a"')));
    await step('a type alias, seen through another alias and tsconfig paths', () => put('src/kind.ts', FILES['src/kind.ts'].replace('Id = number', 'Id = string')));
    await step('an interface that becomes a class', () => put('src/kind.ts', FILES['src/kind.ts'].replace('interface Shape { x: number }', 'class Shape { x = 1 }')));
    await step('... and back', () => put('src/kind.ts', FILES['src/kind.ts']));
    await step('a new import and a new use in one file', () => put('src/deep/alone.ts', 'import { Renamed } from "../index";\ndeclare const D: any;\nexport class Z { @D k: Renamed }\n'));
    await step('... then what it now depends on', () => put('src/kind.ts', FILES['src/kind.ts'].replace('A = 1', 'A = "a", B = 2')));
    await step('saved by renaming over the old file', () => { put('src/c.ts.tmp', 'export const c = 3;\n'); fs.renameSync(at('src/c.ts.tmp'), at('src/c.ts')); });
    await step('a file added', () => put('src/deep/new.ts', 'export const n = 1;\n'));
    await step('a directory added', () => put('src/more/deeper/x.ts', 'import { Kind } from "../../kind";\nexport const x: Kind = 1;\n'));
    await step('... and an edit in it', () => put('src/more/deeper/x.ts', 'export const x = 2;\n'));
    await step('a file renamed', () => fs.renameSync(at('src/deep/new.ts'), at('src/deep/newer.ts')));
    await step('a file removed', () => fs.rmSync(at('src/deep/newer.ts')));
    await step('a directory removed', () => fs.rmSync(at('src/more'), { recursive: true }));
    await step('... and back, with other contents', () => put('src/more/deeper/y.ts', 'export const y = 2;\n'));
    // what a name imported is depends on the file being there: an import of a type is dropped
    await step('an import of a file not there yet', () => put('src/early.ts', 'import { Late, E } from "./late";\ndeclare const D: any;\nexport class Q { @D l: Late; @D e: E }\nexport { Late };\n'));
    await step('... imported through that file', () => put('src/user.ts', 'import { Late } from "./early";\ndeclare const D: any;\nexport class U { @D l: Late }\n'));
    await step('... then the file', () => put('src/late.ts', 'export interface Late { a: 1 }\nexport enum E { A = "x" }\n'));
    await step('... which becomes a directory with an index', () => { fs.rmSync(at('src/late.ts')); put('src/late/index.ts', 'export class Late {}\nexport enum E { A = 1 }\n'); });
    await step('... shadowed by a file again', () => put('src/late.ts', 'export type Late = string;\nexport type E = boolean;\n'));
    await step('... which goes', () => fs.rmSync(at('src/late.ts')));
    await step('... and the directory too', () => fs.rmSync(at('src/late'), { recursive: true }));
    await step('a file to replace', () => put('src/twin.ts', 'export const t = 1;\n'));
    await step('... removed and written again at once', () => { fs.rmSync(at('src/twin.ts')); put('src/twin.ts', 'export const t = 2;\n'); });
    await step('add, change and remove in one go', () => { put('src/one.ts', 'export const one = 1;\n'); put('src/a.ts', FILES['src/a.ts'] + 'import { one } from "./one";\nconsole.log(one);\n'); fs.rmSync(at('src/twin.ts')); });
    await step('an excluded file changed', () => put('src/left.skip.ts', 'export const skipped = 2;\n'));
    await step('... then imported: it is built, as tsc does', () => put('src/wants.ts', 'export { skipped } from "./left.skip";\nimport "./later.skip";\n'));
    await step('... and changed again', () => put('src/left.skip.ts', 'export const skipped = 3;\n'));
    await step('... an excluded file that was imported before it was there', () => put('src/later.skip.ts', 'console.log("later");\n'));
    await step('many files at once', () => { for (const f of ['a', 'b', 'c', 'alias']) put(`src/${f}.ts`, FILES[`src/${f}.ts`] + '\nconsole.log("again");\n'); });
    // the same names come, change and go at every point of the watcher's rounds
    for (let i = 0; i < 150 && p.exitCode === null; i++) {
      const f = `src/churn/${i % 3}.ts`;
      if (i % 4 === 3) fs.rmSync(at(f), { force: true }); else put(f, `export const n = ${i};\n`);
      if (i % 50 === 49) fs.rmSync(at('src/churn'), { recursive: true, force: true });
      await sleep(i * 7 % 23);
    }
    await step('files that keep coming and going', () => put('src/churn/last.ts', 'export const last = 1;\n'));
    // (Linux: a directory's time moves on every few ms only, so one made right after a look seems to be as it was)
    for (let i = 0; i < 60; i++) { put(`src/quick/n${i}/deep/x.ts`, 'export const x = 1;\n'); await sleep(i % 12); }
    await step('directories in new directories, one after the other', () => {});
    await step('... and gone', () => fs.rmSync(at('src/quick'), { recursive: true }));
    // a file that doesn't compile keeps its old output; the message names it; the fix is picked up
    const before = fs.readFileSync(at('dist/c.js'), 'utf8');
    log = '';
    put('src/c.ts', 'export const c = ;\n');
    for (const t = Date.now(); !/c\.ts:1/.test(log) && Date.now() - t < 3000;) await sleep(20);
    res.check('a syntax error is reported and leaves the old output', /c\.ts:1/.test(log) && fs.readFileSync(at('dist/c.js'), 'utf8') === before, () => log);
    log = '';
    put('src/b.ts', FILES['src/b.ts']);
    for (const t = Date.now(); !/rebuilt/.test(log) && Date.now() - t < 3000;) await sleep(20);
    res.check('... and again after another file is saved', /c\.ts:1/.test(log), () => log);
    await step('... until it is fixed', () => put('src/c.ts', 'export const c = 5;\n'));
    await step('tsconfig.json: a file no longer excluded', () => put('tsconfig.json', TSCONFIG.replace('**/*.skip.ts', 'nothing')));
    // a directory linked from outside: macOS reports no events for it, so the watcher has to notice
    // that, and polls from then on (the steps after it run that way there)
    fs.mkdirSync(path.join(tmp, 'outside'));
    fs.writeFileSync(path.join(tmp, 'outside/o.ts'), 'export const o = 1;\n');
    await step('a linked directory', () => fs.symlinkSync(path.join(tmp, 'outside'), at('src/linked')));
    for (const n of [2, 3]) {
      await step(`... a file in it is saved (${n})`, () => fs.writeFileSync(path.join(tmp, 'outside/o.ts'), `export const o = ${n};\n`));
      await sleep(1100);
    }
    await step('... a file is added to it', () => fs.writeFileSync(path.join(tmp, 'outside/p.ts'), 'export const p = 1;\n'));
    await step('... then a save elsewhere', () => put('src/c.ts', 'export const c = 6;\n'));
    await step('... and a new file', () => put('src/after/q.ts', 'export const q = 1;\n'));
    await step('... and a config change', () => put('tsconfig.json', TSCONFIG));
    res.check('still running', p.exitCode === null, () => log);
    p.kill('SIGTERM');
    await sleep(100);
    // the state it leaves suits a plain incremental build
    put('src/kind.ts', FILES['src/kind.ts'].replace('A = 1', 'A = "a"'));
    run(bin, ['build', '-p', 'tsconfig.json'], { cwd: d });
    res.check('a plain build after it: metadata of importers follows an enum', JSON.stringify(snapshot(at('dist'))) === JSON.stringify(want()), () => fs.readFileSync(at('dist/a.js'), 'utf8'));
  } finally {
    p.kill('SIGKILL');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return res;
}

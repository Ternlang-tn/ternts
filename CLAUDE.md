# Working on ternts

ternts is TypeScript tooling written in [Tern](https://github.com/Ternlang-tn/tern) (compiled, looks like Python, isn't):
run `tern guide short` before writing any, `tern guide <topic>` for a part of it, and `tern check main.tn` often. Tern
must be built from its `dev` branch; releases are too old for this one. If `tern` is missing, run `harness/cloud-setup.sh`.
For wasm builds on Linux: `export WASI_SDK_PATH=/opt/wasi-sdk`.

## Rules

- Work goes to `dev` (from a cloud session: its own branch, brought up to date with `dev`). Commit and push as you go.
- **No GitHub Actions**: don't push to `main`, tag, or open pull requests (all of these start runs) until told to.
- No releases, version bumps or npm publishing until told to.
- No attribution lines (Co-Authored-By and the like) in commits.
- No settings or environment variables to switch features: decide in code. Nothing hard-coded for one package: fix the
  engine or the missing feature.
- Decide and act without asking; short, plain reports. Say what was measured and what wasn't.
- Low memory and speed are the point: measure both.

## Tests

`node tests/run.mjs [suite...]`: swc, fixtures, wasm, project, cli, nest, watch, keep, plugins, install, run
(tests/README.md). First `cd harness && npm ci`. The wasm files aren't in git: `node tests/run.mjs wasm --build-wasm`.

## Now: ternts as a full replacement for SWC

One product: ternts itself, no package of its own for SWC's name. `js/swc.cjs` has the API of `@swc/core`.

The minifier is `min/`: parse.tn (a tree), names.tn (scopes, short names), squeeze.tn (rewriting), print.tn, map.tn
(source maps), defs.tn (names replaced by values), min.tn (`Ask`: the options). `wasm.tn` exports it, `js/wasm.cjs` has
`minify()` and `transpiler({ minify })`.

Checked: 5,995 package files parse after it; Test262's language tests give the same results but for functions' names and
reading a `let` before its declaration; react-hook-form's 2,388 tests pass with all 10,625 files of its dependencies
minified (names kept); a minified TypeScript compiles the same. After gzip it equals SWC (react-dom 52.3 kB to 52.5,
typescript.js 973 to 974), in less than half the time.

Tools in `harness/min/` (copy `mincheck.tn` to the root and `tern build mincheck.tn -o harness/min/mc`; remove the copy):
`many.cjs` (does everything still parse), `t262.cjs`, `maps.cjs`, `cmp.cjs` (size and time against SWC, esbuild, terser),
`inplace.cjs` (minify a project's node_modules, then run its tests). Flags: w whole file, r rename, s rewrite, k keep
names, d NODE_ENV=production, m map, a ASCII.

Connected: `minify()`, `minify: true` and `jsc.minify` in `js/swc.cjs` (`asked()` turns SWC's options into an `Ask`; each was
compared with @swc/core 1.16.12), and `ternts build --minify`, `ternts IN OUT --minify` (cli.tn's `shorter()`; a file without
import or export keeps its top level, class names stay where decorators are on). terser-webpack-plugin's `swcMinify` works with
it; NestJS's own packages, built with `--minify`, serve the same answers. Not done, and refused with an error: `mangle.props`,
`mangle.ie8`, name caches, `sourceMap` as an object. After gzip lodash and react-dom's development build are 2-3% larger than
SWC's, which puts functions used once where they're called.

Next, in this order:

1. `jsc.transform.optimizer.globals` (vars, envs, typeofs) with `replaced()` of min/defs.tn, through `wasm.tn`.
2. `transform()` drops all comments, SWC keeps them (licences with `minify: true`; webpack's `/* webpackChunkName */`).
3. A `minify` suite in tests/ that runs what comes out (t1.js and t2.js are a start; the options are in swc.mjs and cli.mjs);
   the README.
4. Then React refresh outside `serve`, UMD, `parse`/`print`. SWC's compiled plugins can't run: say so.

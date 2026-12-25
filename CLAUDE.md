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

The minifier is `min/`: parse.tn (a tree), names.tn (scopes, short names), squeeze.tn (rewriting), inline.tn
(small functions written where they're called), spread.tn (functions called once, by a statement: written out there, so no
function is left), settle.tn (`var`s that nothing can see before they have their one value), recount.tn (uses, counted again between rounds), print.tn, map.tn (source maps), defs.tn (names replaced by values), min.tn (`Ask`: the options). `wasm.tn` exports it, `js/wasm.cjs` has
`minify()` and `transpiler({ minify })`.

Checked: 5,995 package files parse after it; Test262's language tests give the same results but for functions' names,
reading a `let` before its declaration and `f.caller`; react-hook-form's 2,388 tests pass with all 10,625 files of its dependencies
minified (names kept); a minified TypeScript compiles the same. Over 1,077 package files it takes 1.2 s of CPU to SWC's
3.7, and the output is still slightly larger: +0.59%, after gzip +0.26%, brotli +0.30%. On single files it goes either
way: typescript.js 959 kB to 974 after gzip, react-dom 52.7 to 52.5. Judge a rule
by all the files together, never by those two.

Tools in `harness/min/` (copy `mincheck.tn` to the root and `tern build mincheck.tn -o harness/min/mc`; remove the copy):
`many.cjs` (does everything still parse), `t262.cjs`, `maps.cjs`, `cmp.cjs` (size and time against SWC, esbuild, terser),
`inplace.cjs` (minify a project's node_modules, then run its tests). Flags: w whole file, r rename, s rewrite, k keep
names, d NODE_ENV=production, m map, a ASCII.

It is reached through `js/swc.cjs` (`minify`, `minifySync`, `minify: true`, `jsc.minify`, `optimizer.globals`) and
`ternts build --minify` (class names are kept where decorators need them). `mangle.props` (min/props.tn) needs a `regex` and renames
quoted uses too, which SWC leaves; a name cache holds the names of properties, for several files. The `minify` suite runs each case before and after minifying: add one for every new rule.

Other options were compared with @swc/core 1.16.12 one by one (`asked()`, tests/swc.mjs); an unknown one is an error, as in SWC.
terser-webpack-plugin's `swcMinify` works with it, licence files too. NestJS's own packages, built with `--minify`, serve the
same answers. `build --minify`: a file without import or export keeps the names of its top level.

A rule that changes what a global means (`Infinity`, `undefined`, `Error`) must not apply inside `with` (`m.withs`).

Next, in this order:

1. The rest of the gap to SWC. Our names compress as well as SWC's (tried by swapping them), so it's rewriting: functions called once in the middle of an expression. Not all of SWC's lead is
   right: a 'use strict' after other statements means nothing, but SWC moves it to the front and the function turns
   strict (axe-core has one). Tried
   without gain: constants on the left of `===`. A function used once is only moved to where it's used if that
   doesn't make it more often (not into a loop or another function), which SWC does.
2. SWC's compiled plugins can't run: say so. `mangle.ie8` and `bundle` throw errors.

Comments that tools read stay (`kept_comment`, ts/core.tn), only where those tools look: `/*#__PURE__*/` before a call, webpack's
and Vite's in `import(...)`, `istanbul`/`c8`/`v8 ignore` before statements, licences between statements. Every other place is
unsafe: much of `ts/` looks at the text of parameters and keys.

`parse` and `print` are JavaScript (`js/ast.cjs`, `js/scopes.cjs` for `ctxt`, `js/print.cjs`): SWC's tree and SWC's layout. Compared with SWC 1.16.12 over
12,000 files (Nest, fixtures, packages, half of Test262): 19 trees differ (scope numbers mostly), 99% print
the same text; the short form reads back as the same tree. A tree given to `transform`, or changed by the `plugin` option, is printed and then
transformed; source maps go through both steps. A JavaScript file's imports all stay, used or not (as tsc and SWC).

UMD and AMD (`ts/wrap.tn`): CommonJS output inside a function that gets the imports. Run against SWC's as Node, AMD and page
modules: the same. `module.globals` works as SWC documents it (SWC 1.16.12 itself ignores it).

SystemJS (`js/system.cjs`) is made of the ES module ternts wrote, by edits to its text. In SystemJS itself 365 of Test262's 454 module
tests pass, 344 with SWC's output; the rest is what SystemJS can't do (names used before their declaration, the module object).

`module.lazy` (`js/lazy.cjs`) is made of the CommonJS output in the same way (`js/edits.cjs`): `y_1` becomes a function that loads `y` when
it's first called. `true` is for packages, not for relative paths, as in SWC; a list names what waits. What is exported again waits too.

`emitIsolatedDts` (`js/dts.cjs`) makes a file's .d.ts from its tree. Over 3,046 files (Nest, rxjs, zod, ajv, pdf-lib, fixtures) TypeScript's
`isolatedDeclarations` accepts 2,313; 2,306 come out the same here, 1,829 with SWC. What it refuses is refused here, on the same lines but for 52 files. SWC's comments
are often lost or misplaced; here each `/** */` stays before what it was before.

`transform.constModules` and `env.mode` (`js/early.cjs`) are edits to the source before the rest. Which modules of core-js a name needs comes from the
project's own `core-js-compat` package (SWC has a list built in); it takes in a few more than SWC, never fewer in 31 cases tried.

ES5 (`js/es5.cjs`, then `js/generator.cjs` for generators) is made of the ES2015 output, a tree to a tree; it's also what comes out without a
`target` or `env`, as in SWC, and what `env.targets` with IE or old browsers gets. es3 is the same. The minifier then adds nothing newer (`Ask.old`). Of
1,751 of Test262's language tests 89 fail as ES5, 257 with SWC; most of the 89 are what ES5 can't do (names used before their `let`,
direct eval, arrays whose iterator was changed). TypeScript, acorn and Prettier turned to ES5 give the same results. It takes 2.5 times SWC's time (the other targets: the same).

Where a rule writes something else in the place of `{...a}`, `[a] ** b`, `<b/>`, use `apart` (ts/core.tn): in minified code no space may stand before it. When
`super()` is inside an expression or a block, class fields are set by `_init()` after each call; tsc sets them before, which throws.

Hot updates in `ternts serve`: `node harness/hot.mjs BIN NODE_MODULES [package.json beside playwright-core]` tries 10 ways to
write a component in Chrome. Unnamed ones keep their state too: ts/scan.tn marks them `bare`.

React refresh (`transform.react.refresh`, with `development` as in SWC) is `ts/refresh.tn`. Compared with SWC in real React
over 22 edits, as ES modules and CommonJS: the same, but unnamed default exports update here and stay old with SWC.

`node harness/cuts.mjs tests/fixtures --most 10` compiles half-typed code (files cut off anywhere): run it after changes to
the parser. A crash there used to end `ternts serve`; now only the saved file gets an error (`read_saved` in serve.tn).

A save in `ternts serve` is on screen in about 7 ms (Excalidraw, macOS): events/events_macos.tn hears of known files through
kqueue, as FSEvents takes 11 ms. On Linux it's inotify with `poll`; that is compiled but wasn't run yet.
`ternts watch` hears of saves the same way: 4 ms from a save to the JavaScript on disk (it was 14).

Several suites at once: build first (`tern build main.tn -o /tmp/ternts`), then `TERNTS_BIN=/tmp/ternts node tests/run.mjs X &`
for each; otherwise every run builds its own.

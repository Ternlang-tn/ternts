# ternTS

TypeScript to JavaScript, exactly like `tsc`, but much faster. For any TypeScript project:
Node servers, React and JSX, libraries, decorators (NestJS, TypeORM, Angular) and all.

Written in [Tern](https://ternlang.dev). Try it in your browser: [ternlang.dev/ts](https://ternlang.dev/ts/)

```sh
npm i -D @ternlang/ternts
```

or, without Node (macOS and Linux):

```sh
curl -fsSL https://raw.githubusercontent.com/Ternlang-tn/ternts/main/install.sh | sh
```

## Benchmarks

| | VS Code (13,454 files) | NestJS (1,959 files) |
|---|---|---|
| **ternTS** | **1.33 s** | **32 ms** |
| swc | 6.07 s | 202 ms |
| tsgo | 22.2 s | 624 ms |
| tsc | 40.2 s | 1.44 s |

## Usage

```sh
npx ternts build          # builds the project in tsconfig.json
npx ternts dev --warm     # build, run, and restart on save
```

- Jest: `transform: { '^.+\\.tsx?$': '@ternlang/ternts/jest' }`
- Vitest: `plugins: [ternts()]` from `@ternlang/ternts/vite`
- Node: `node --import @ternlang/ternts/register src/main.ts`
- Tools built on SWC (Jest with `@swc/jest`, `nest build -b swc`, `unplugin-swc`, `swc-loader`, `@swc-node/register`, `ts-node`): one line
  puts ternts in SWC's place, with your `.swcrc` as it is: `"@swc/core": "npm:@ternlang/swc-core"` (from the next release).
  SWC plugins, minifying, polyfills (`env.mode`) and targets below ES2015 aren't supported, and say so.

### NestJS

In a project with a `nest-cli.json`, `ternts build` and `ternts dev` stand in for `nest build` and
`nest start --watch` (`--config FILE` too): `tsconfig.build.json` and `entryFile` are used, imports through tsconfig
`paths` and `baseUrl` are made relative, and assets are copied. The `@nestjs/swagger` compiler
plugin is built in, with its options, and follows the rules of the version installed (checked
against 11.1, 11.2 and 12.2). An unwritten return type it can't follow, such as a Prisma query's,
is left out of the API docs: write it on the method, or in `@ApiOkResponse`. Types aren't checked
(run `tsc --noEmit` for that). The `@nestjs/graphql` plugin isn't run (the build warns when a
project lists it), and monorepo `projects` aren't read yet.

### Dev server (new)

```sh
ternts serve              # React + TypeScript on http://localhost:5173
ternts install            # node_modules in seconds: a clone of what your package manager made in another checkout
ternts run dev            # a package.json script, a file or an installed tool on ternts' own engine (experimental)
```

`ternts run` starts no Node: the program, and every `node` it starts, runs on the JavaScript engine in `engine/`, with
Node's modules, native add-ons, workers and TypeScript files. Short tools take a third to half of Node's CPU time, and
servers a quarter of its memory; code that computes for a long time is still slower than in Node. macOS and Linux.

The dev server is one binary, no Node process. It has Fast Refresh, CSS, CSS modules, SCSS, npm packages, workers,
`import()`, `import.meta.glob`, `.env` files and tsconfig `paths`. What's behind `import()` is read
after the server is up, first what a page asks for. Importing a few names from a big
package's index (an icon library, `date-fns`) loads the files that define them, not all of it, when
the package's `sideEffects` allows that.

It reads these from `vite.config.ts`: `base`, `define`, `resolve.alias`, `server.proxy`,
`resolve.conditions`, `server.port`, `envDir`, `envPrefix`, `publicDir` and SCSS `additionalData`.
These plugins are built in: React, tsconfig paths, svgr, EJS (`if`/`else` and values) and the PWA plugin's modules.

Other Vite plugins run as they are, still without Node: ternts has a JavaScript engine of its own,
which starts only when a config has such a plugin. Vue, Svelte, Solid, Preact, MDX, UnoCSS, Lingui
(its Babel macros) and plugins written in the config give the same pages and hot updates as Vite 7 in
our tests. Resolving, loading and transforming modules, `transformIndexHtml`, routes from
`configureServer`, and aliases and defines from `config` work. What plugins made is kept on disk, and
used again, by other checkouts of the project too, while everything they read to make it is unchanged.

A plugin gets what plugins need, not all you can reach: it reads the project (the git checkout or workspace),
`node_modules` and linked packages, and has no network. It can't write to `.git`, `package.json`, installed packages or
editors' and agents' settings, sees environment variables only if they are harmless, start with your `envPrefix` or are
named in `vite.config`, and runs only commands written out there. ternts says what it refused. This doesn't keep a
plugin from reading your source and `.env` files or from changing the code it is given, so still choose plugins with care.

This part is new, and not on Windows yet. A plugin that is itself compiled for Node (SWC plugins, say) can't run, `fetch`
isn't there for plugins, and there are no source maps. The first start with a heavy plugin can take
longer than in Node. If the plugins can't be started, ternts says why and serves the app without them.

Tailwind CSS v4 is built in too: `@theme`, `@utility`, `@custom-variant`, `@apply`, `@source` and the
rest, with the same rules in the same order as Tailwind's own compiler over its whole class list
(`tests/tailwind.mjs`). `@plugin` and `@config` work too, for the same plugins as v3 below and those
an app writes itself (`tests/tailwind4.mjs`). `prefix()` isn't supported.

So is Tailwind CSS v3, with `tailwind.config.js` (or `.ts`), presets, `@layer`, `@apply`, `theme()`
and plugins: `tailwindcss-animate`, Tailwind's own four (typography, forms, aspect-ratio,
container-queries) and those an app writes itself. It's checked against 3.4.17 the same way
(`tests/tailwind3.mjs`). A plugin it can't read is named when the server starts.

Its proxy passes on requests, event streams and WebSockets, to `http` and `https`. Still missing: source maps, Less and production builds.

### Five agents, one laptop

A script plays five coding agents: each has its own checkout of Excalidraw and its own dev server, and
all save at once. On fresh checkouts:

| | Vite 5.4 | **ternts serve** |
|---|---|---|
| memory, all five servers | 4.1 GB | **599 MB** |
| CPU time | 42.7 s | **10.6 s** |
| all five apps on screen | 7.5 s | **2.1 s** |
| a save, until it's on screen (median) | 178 ms | **77 ms** |

Started again, with their caches: on screen in 8.0 s and **0.65 s**, with 2.5 GB and **704 MB**.

M4 Pro, 24 GB, in normal use. Memory is what macOS charges the servers after 40 saves, without Chrome.
Excalidraw pins that Vite version; its type checker plugin is off, as ternts doesn't check types. The
first save after a restart takes ternts about 0.8 s, when it starts the app's own plugins. Run it yourself
(it downloads Excalidraw into `./ternts-agents-demo`):

```sh
curl -fsSLO https://raw.githubusercontent.com/Ternlang-tn/ternts/main/bench/agents.mjs && node agents.mjs
```

## Status

Experimental. Tested on VS Code, Grafana, Excalidraw, NestJS, Immich and Twenty: practically every
file matches tsc's output, and NestJS's and Immich's own test suites pass with ternTS.

No type checking (keep `tsc --noEmit` for that). Please open an issue if anything differs from tsc.

## License

MIT or Apache-2.0

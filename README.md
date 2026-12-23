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

### NestJS

In a project with a `nest-cli.json`, `ternts build` and `ternts dev` stand in for `nest build` and
`nest start --watch`: `tsconfig.build.json` and `entryFile` are used, imports through tsconfig
`paths` and `baseUrl` are made relative, and assets are copied. The `@nestjs/swagger` compiler
plugin is built in, with its options, and follows the rules of the version installed (checked
against 11.1, 11.2 and 12.2). An unwritten return type it can't follow, such as a Prisma query's,
is left out of the API docs: write it on the method, or in `@ApiOkResponse`. Types aren't checked
(run `tsc --noEmit` for that). The `@nestjs/graphql` plugin isn't run (the build warns when a
project lists it), and monorepo `projects` aren't read yet.

### Dev server (new)

```sh
ternts serve              # React + TypeScript on http://localhost:5173
```

One binary, no Node process. It has Fast Refresh, CSS, CSS modules, SCSS, npm packages, workers,
`import()`, `import.meta.glob`, `.env` files and tsconfig `paths`. What's behind `import()` is read
after the server is up, first what a page asks for. Importing a few names from a big
package's index (an icon library, `date-fns`) loads the files that define them, not all of it, when
the package's `sideEffects` allows that.

It reads these from `vite.config.ts`: `base`, `define`, `resolve.alias`, `server.proxy`,
`server.port`, `envDir`, `envPrefix`, `publicDir` and SCSS `additionalData`. These plugins are built
in: React, tsconfig paths, svgr, EJS (`if`/`else` and values) and the PWA plugin's modules.

Other Vite plugins run as they are, still without Node: ternts has a JavaScript engine of its own,
which starts only when a config has such a plugin. Vue, Svelte, Solid, Preact, MDX, UnoCSS, Lingui
(its Babel macros) and plugins written in the config give the same pages and hot updates as Vite 7 in
our tests. Resolving, loading and transforming modules, `transformIndexHtml`, routes from
`configureServer`, and aliases and defines from `config` work. What plugins made is kept on disk, and
used again, by other checkouts of the project too, while everything they read to make it is unchanged.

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

Excalidraw's app, from starting the server to its canvas in a fresh Chrome tab, and the server's
memory 2 s later (macOS footprint, all processes; median of 3, M-series Mac in normal use):

| | first start | next start | memory |
|---|---|---|---|
| **ternts serve** | **0.40 s** | **0.41 s** | **50-67 MB** |
| oj 0.5.20 | 1.98 s | 0.76 s | 303-370 MB |
| Vite 5.0.12, type checker plugin off | 2.59 s | 2.17 s | 555-1,098 MB |

Excalidraw pins that Vite version. oj and Vite support Excalidraw's Vite plugins (PWA, SVG
components, HTML templates); ternts has its own SVG components and leaves the rest out. Since 0.2.0
it also runs Excalidraw's font plugin: the very first start of a project then takes about 0.2 s and
90 MB more, until that plugin's answers are on disk. Its index.html had its template blocks
removed for all three. `bench/serve.mjs` runs the comparison.

## Status

Experimental. Tested on VS Code, Grafana, Excalidraw, NestJS, Immich and Twenty: practically every
file matches tsc's output, and NestJS's and Immich's own test suites pass with ternTS.

No type checking (keep `tsc --noEmit` for that). Please open an issue if anything differs from tsc.

## License

MIT or Apache-2.0

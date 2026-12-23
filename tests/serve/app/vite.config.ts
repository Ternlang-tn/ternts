import { defineConfig, loadEnv, type UserConfig } from "vite"
import react from "@vitejs/plugin-react"
import svgr from "vite-plugin-svgr"
import { ViteEjsPlugin } from "vite-plugin-ejs"
import path, { resolve } from "node:path"
import { fileURLToPath, URL } from "node:url"
import { readFileSync } from "node:fs"
import pkg from "./package.json"
import { createRequire } from "node:module"
import odd from "vite-plugin-odd"
const require = createRequire(import.meta.url)
const targets = ["/api", "/mcp"]
const at = (p: string) => path.resolve(__dirname, p)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "./cfg", "")
  const raw = JSON.parse(readFileSync("./package.json", "utf8"))
  if (mode === "production") {
    return {}
  }
  return {
    base: "/sub/",
    envDir: "cfg",
    envPrefix: ["VITE_", "APP_"],
    plugins: [react(), svgr(), ViteEjsPlugin({ who: "ejs" }), mode === "development" && odd({ a: 1 })],
    define: { __VERSION__: JSON.stringify(pkg.version), "process.env.THING": JSON.stringify(raw.name), __N__: 3 + 4, __AT__: JSON.stringify(require.resolve("react").split("/").slice(-2).join("/")) },
    resolve: { alias: [{ find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) }, { find: /^~lib\/(.*)$/, replacement: at("src") + "/$1" }] },
    css: { preprocessorOptions: { scss: { additionalData: "$brand: rgb(1, 2, 3);" } } },
    server: { port: Number(env.PORT_X || 5299), proxy: { ...Object.fromEntries(targets.map((p) => [p, "http://127.0.0.1:5298"])), "/re": { target: "http://127.0.0.1:5298/", changeOrigin: true, rewrite: (p) => p.replace(/^\/re/, "/new") } } },
  } satisfies UserConfig
})

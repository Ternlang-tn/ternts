import { createRoot } from "react-dom/client";
import Icon, { ReactComponent } from "./icon.svg?react";
import iconUrl from "./icon.svg";
import { hi } from "@/lib";
import { hi as hi2 } from "~lib/lib";
import text from "./note.md?raw";
import css from "./a.css?inline";
import W from "./w?worker";
import "./s.scss";
// @ts-ignore
import swapped from "swapped";
import { useRegisterSW } from "virtual:pwa-register/react";
const lazy = import.meta.glob("./pages/**/*.tsx");
const eager = import.meta.glob<string>("./pages/*.tsx", { eager: true, import: "title" });
const raws = import.meta.glob(["/src/*.md", "!**/skip.md"], { query: "?raw", import: "default", eager: true });
declare const __VERSION__: string, __N__: number, __AT__: string;
const out: Record<string, unknown> = {};
(window as any).out = out;
function App() { const { needRefresh: [need] } = useRegisterSW(); return <><Icon id="ic" width={40} className="x" /><ReactComponent id="ic2" /><i className="b" id="b">{String(need)}</i></>; }
createRoot(document.getElementById("root")!).render(<App />);
(async () => {
  out.alias = hi() + hi2(); out.url = iconUrl; out.text = text; out.css = css; out.lazy = Object.keys(lazy); out.eager = eager; out.raws = raws;
  out.page = ((await lazy["./pages/deep/c.tsx"]()) as any).title;
  out.define = [__VERSION__, __N__, process.env.THING, __AT__]; out.env = import.meta.env;
  out.worker = await new Promise((r) => { const w = new W(); w.onmessage = (e: MessageEvent) => r(e.data); w.postMessage(5); });
  out.api = await (await fetch("/api/x?y=1", { method: "POST", body: "abc" })).json();
  out.re = await (await fetch("/re/z")).json();
  out.swapped = swapped; out.done = true;
})().catch((e) => { out.fail = String(e); });

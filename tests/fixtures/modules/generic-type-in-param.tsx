declare const t: any, React: any;
export function A({ set, a = true }: { set: <K extends keyof any>(key: K, v: K[]) => void; a?: boolean }) {
  return <i>{a ? <b>(none)</b> : <b>(it's) here</b>}</i>;
}
export function B({ f }: { f: <K>(k: K) => void; g: <K, V>(k: K, v: V) => K; h: <K = 1>(k: K) => K }) {
  return f;
}
export const C = ({ f }: { f: <K>(k: K) => void }) => <p>{f(1)}</p>;
export const D = (on: () => any = () => <b>(x)</b>, g = <T,>(x: T) => x, h = <T extends object>(x: T): T => x) => on;
export function E(x: Array<<K>(k: K) => void>): void;
export function E(x: any) {
  return [<b extends="1">(a)</b>, <b extends>(a)</b>, x];
}
export class F {
  m({ f }: { f: <K>(k: K) => void }) { return f; }
  n: <K>(k: K) => void = () => {};
}

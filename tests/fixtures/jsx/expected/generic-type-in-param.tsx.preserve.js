export function A({ set, a = true }) {
    return <i>{a ? <b>(none)</b> : <b>(it's) here</b>}</i>;
}
export function B({ f }) {
    return f;
}
export const C = ({ f }) => <p>{f(1)}</p>;
export const D = (on = () => <b>(x)</b>, g = (x) => x, h = (x) => x) => on;
export function E(x) {
    return [<b extends="1">(a)</b>, <b extends>(a)</b>, x];
}
export class F {
    constructor() {
        this.n = () => { };
    }
    m({ f }) { return f; }
}

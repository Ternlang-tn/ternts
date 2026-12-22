export function A({ set, a = true }) {
    return h("i", null, a ? h("b", null, "(none)") : h("b", null, "(it's) here"));
}
export function B({ f }) {
    return f;
}
export const C = ({ f }) => h("p", null, f(1));
export const D = (on = () => h("b", null, "(x)"), g = (x) => x, h = (x) => x) => on;
export function E(x) {
    return [h("b", { extends: "1" }, "(a)"), h("b", { extends: true }, "(a)"), x];
}
export class F {
    constructor() {
        this.n = () => { };
    }
    m({ f }) { return f; }
}

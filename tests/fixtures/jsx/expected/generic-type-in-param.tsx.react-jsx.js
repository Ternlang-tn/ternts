import { jsx as _jsx } from "react/jsx-runtime";
export function A({ set, a = true }) {
    return _jsx("i", { children: a ? _jsx("b", { children: "(none)" }) : _jsx("b", { children: "(it's) here" }) });
}
export function B({ f }) {
    return f;
}
export const C = ({ f }) => _jsx("p", { children: f(1) });
export const D = (on = () => _jsx("b", { children: "(x)" }), g = (x) => x, h = (x) => x) => on;
export function E(x) {
    return [_jsx("b", { extends: "1", children: "(a)" }), _jsx("b", { extends: true, children: "(a)" }), x];
}
export class F {
    constructor() {
        this.n = () => { };
    }
    m({ f }) { return f; }
}

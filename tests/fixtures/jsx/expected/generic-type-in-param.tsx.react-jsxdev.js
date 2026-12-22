import { jsxDEV as _jsxDEV } from "react/jsx-dev-runtime";
const _jsxFileName = "generic-type-in-param.tsx";
export function A({ set, a = true }) {
    return _jsxDEV("i", { children: a ? _jsxDEV("b", { children: "(none)" }, void 0, false, { fileName: _jsxFileName, lineNumber: 3, columnNumber: 17 }, this) : _jsxDEV("b", { children: "(it's) here" }, void 0, false, { fileName: _jsxFileName, lineNumber: 3, columnNumber: 33 }, this) }, void 0, false, { fileName: _jsxFileName, lineNumber: 3, columnNumber: 9 }, this);
}
export function B({ f }) {
    return f;
}
export const C = ({ f }) => _jsxDEV("p", { children: f(1) }, void 0, false, { fileName: _jsxFileName, lineNumber: 8, columnNumber: 54 }, this);
export const D = (on = () => _jsxDEV("b", { children: "(x)" }, void 0, false, { fileName: _jsxFileName, lineNumber: 9, columnNumber: 40 }, this), g = (x) => x, h = (x) => x) => on;
export function E(x) {
    return [_jsxDEV("b", { extends: "1", children: "(a)" }, void 0, false, { fileName: _jsxFileName, lineNumber: 12, columnNumber: 11 }, this), _jsxDEV("b", { extends: true, children: "(a)" }, void 0, false, { fileName: _jsxFileName, lineNumber: 12, columnNumber: 34 }, this), x];
}
export class F {
    constructor() {
        this.n = () => { };
    }
    m({ f }) { return f; }
}

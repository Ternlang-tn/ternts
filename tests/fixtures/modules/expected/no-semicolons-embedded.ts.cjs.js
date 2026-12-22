"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.out = void 0;
const m_1 = require("m");
const out = () => { };
exports.out = out;
const f = (a) => {
    if (a)
        (0, m_1.exit)();
    for (; a;)
        (0, m_1.exit)();
    if (a) {
        a;
    }
    else
        (0, m_1.exit)();
    while (a)
        (0, exports.out)();
    do
        (0, m_1.exit)();
    while (a);
    if (a)
        (0, m_1.exit)();
    else if (!a)
        (0, exports.out)();
    lbl: (0, m_1.exit)();
};
if (f)
    (0, exports.out)();
else
    (0, m_1.exit)();

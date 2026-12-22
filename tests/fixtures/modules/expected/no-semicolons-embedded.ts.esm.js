import { exit } from "m";
export const out = () => { };
const f = (a) => {
    if (a)
        exit();
    for (; a;)
        exit();
    if (a) {
        a;
    }
    else
        exit();
    while (a)
        out();
    do
        exit();
    while (a);
    if (a)
        exit();
    else if (!a)
        out();
    lbl: exit();
};
if (f)
    out();
else
    exit();

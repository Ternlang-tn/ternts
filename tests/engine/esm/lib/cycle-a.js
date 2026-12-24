import { b } from './cycle-b.js'; export const a = 'a' + b; export function early() { return 'hoisted'; } export { fromB } from './cycle-b.js';

import { a, early } from './cycle-a.js'; export const b = early(); export const fromB = () => a;

export enum Color { Red = 'red', Blue = 'blue' }
export enum Level { Low, High }
export type Mode = 'on' | 'off';
export type Size = 1 | 2 | 3;
export type Alias = Mode;
export type Box<T> = { value: T };
export type Maybe<T> = T | null;
export interface Shape { a: string }
export type Dict = Record<string, number>;
export class Point { x: number; y: number }
export default class Main { id: number }
class Hidden { z: number }
export { Hidden as Shown };

export class B {
  /** Plain words. */
  a: string;
  /**
   * Two lines
   * of words
   * @example 'hello'
   */
  b: string;
  /**
   * With number
   * @example 12
   * @deprecated
   */
  c: number;
  /**
   * @example 'one'
   * @example 'two'
   */
  d: string;
  /**
   * List
   * @example ['a', 'b']
   */
  e: string[];
  /** Obj @see nothing
   * @example { "a": 1 } */
  f: any;
  // not a doc
  g: string;
  /** old */
  /** the last one wins */
  h: string;
  /** Uses `code` and "quotes" and {@link B} */
  i: boolean;
  /** @default 5 */
  j: number;
  noSemi: string
}

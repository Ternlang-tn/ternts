import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { IsIn, Min, Max, MinLength, MaxLength, IsPositive, IsNegative, Length, Matches, IsEmail, IsUUID, IsUrl, ArrayNotEmpty, ArrayUnique, ArrayMinSize, ArrayMaxSize, IsDivisibleBy, Contains, IsHexColor, IsHexadecimal, IsAscii, IsOptional } from 'class-validator';
import { Color, Level, Mode, Size, Alias, Box, Maybe, Shape, Dict, Point, Shown } from './lib';
import Main from './lib/kinds';
import * as K from './lib/kinds';
import type { Point as P2 } from './lib/kinds';

const LIMIT = 10;
export class Empty {}
class Own { q: string }

export class ADto extends Own {
  static count = 1;
  #secret = 1;
  readonly id: number;
  name: string = 'x';
  maybe?: string;
  nul: string | null;
  und: string | undefined;
  both: string | null | undefined;
  flag: boolean;
  optFlag?: boolean;
  nullFlag: boolean | null;
  big: bigint;
  when: Date;
  optWhen?: Date;
  any: any;
  unk: unknown;
  obj: object;
  none;
  inferred = 5;
  inferredText = 'abc';
  inferredList = [1, 2];
  inferredBool = true
  inferredNeg = -1
  arr: string[];
  arr2: Array<number>;
  arr3: string[][];
  ro: readonly string[];
  tuple: [string, number];
  color: Color;
  colorOpt?: Color;
  colorNull: Color | null;
  colors: Color[];
  colorsOpt?: Color[];
  colorDef: Color = Color.Red;
  level: Level = Level.High;
  member: Color.Red;
  mode: Mode;
  modeOpt?: Mode;
  modeNull: Mode | null;
  alias: Alias;
  modes: Mode[];
  lit: 'a' | 'b';
  one: 'only';
  size: Size;
  nums: 1 | 2;
  mixed: string | number;
  mixedLit: 'a' | 1;
  box: Box<string>;
  mb: Maybe<Point>;
  mbs: Maybe<string>;
  shape: Shape;
  shapes: Shape[];
  dict: Dict;
  rec: Record<string, string>;
  recArr: Record<string, string[]>;
  idx: { [k: string]: number };
  inline: { a: string; b?: number; c: { d: Date } };
  inlines: { a: string }[];
  point: Point;
  points: Point[];
  pointOpt?: Point;
  main: Main;
  ns: K.Point;
  nsColor: K.Color;
  p2: P2;
  shown: Shown;
  self: ADto;
  own: Own;
  fn: () => void;
  map: Map<string, number>;
  set: Set<string>;
  partial: Partial<Point>;
  pick: Pick<Point, 'x'>;
  inter: Point & Own;
  promise: Promise<string>;
  tpl: `a${string}`;
  cond: Point['x'];
  buf: Buffer;
  sym: symbol;
  @ApiHideProperty() hidden: string;
  @ApiProperty({ description: 'd' }) shownProp: string;
  @Min(1) @Max(LIMIT) range: number = 3;
  @MinLength(2) @MaxLength(5) text: string;
  @IsPositive() pos: number;
  @IsNegative() neg: number;
  @IsPositive() @Min(5) posMin: number;
  @Length(2) len1: string;
  @Length(2, 4) len2: string;
  @Matches(/^a\/b"\d+$/i) re: string;
  @IsEmail() email: string;
  @IsUUID('4') uuid: string;
  @IsUrl() url: string;
  @ArrayNotEmpty() @ArrayUnique() list: string[];
  @ArrayMinSize(1) @ArrayMaxSize(LIMIT) list2: string[];
  @IsDivisibleBy(3) div: number;
  @Contains('a.b') has: string;
  @IsHexColor() hc: string;
  @IsHexadecimal() hx: string;
  @IsAscii() ascii: string;
  @IsIn(['a', 'b']) inn: string;
  @IsIn(['a', 'b'], { each: true }) inns: string[];
  @IsOptional() opt: string;
  casted = 'x' as const;
  objDef = { a: 1 } as Shape;
  'quoted-name': string;
  ['computed']: string;
  get acc(): string { return ''; }
  method(): string { return ''; }
  constructor(public param: string) { super(); }
}
export abstract class Base<T> { data: T; items: T[]; total: number }
export class Child extends Base<Point> { extra: string }

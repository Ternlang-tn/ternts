import { Observable } from 'rxjs';
import { Point, Color, Shape, Mode } from './lib';
export abstract class Repo<T> { one(): Promise<T> { return null as any; } many(): T[] { return []; } many2(): Promise<T[]> { return null as any } }
export class PointRepo extends Repo<Point> {}
export class Svc {
  constructor(private readonly repo: PointRepo) {}
  p(): Point { return new Point(); }
  async ap() { return this.repo.one(); }
  async aps() { const all = await this.repo.many2(); return all; }
  s() { return 'x'; }
  o(): Observable<Point[]> { return null as any; }
  sh(): Shape { return { a: '' }; }
  c(): Color { return Color.Red; }
  v(): void {}
  lit() { return { a: 1, b: 'x' }; }
  m(): Mode { return 'on'; }
  mp(): Point | null { return null; }
  n = 5;
}

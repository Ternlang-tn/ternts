import { chart } from './chart-spec';
import type { Only } from './types-spec';
export { b } from '@lib/b-spec';
export * from './star-spec';
import './side-spec';
import { kit } from './kit.skip';
export const later = () => import('./lazy-spec');
export const x: Only = chart + kit;

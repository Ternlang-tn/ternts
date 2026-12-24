export let count = 0;
export function bump() { count++; }
export default function hello() { return 'hi'; }
export { count as later };
export class K { static z = count; }

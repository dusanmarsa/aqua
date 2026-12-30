// The published typings for three's shading language lag behind its runtime and make generic node
// code unreadable, so shader modules use this loosely typed view of the same exports.
import * as T from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;
export const tsl = T as unknown as Record<string, N>;

export interface TankDims { /** Inner width, height and depth in decimetres; their product is litres. */ w: number; h: number; d: number }
/** The full water level sits this far below the rim. */
export const FREEBOARD = 0.28;
export const waterline = (t: TankDims) => t.h - FREEBOARD;

export type SubstrateId = 'sand' | 'coarse' | 'gravel' | 'volcanic' | 'soil';
export type BackdropId = 'mist' | 'black' | 'daylight';

export type HardscapeId =
  | 'dragon' | 'seiryu' | 'lava' | 'slate' | 'river'
  | 'driftwood' | 'spider' | 'branch' | 'roots' | 'cave' | 'ceramic';

export interface Item {
  id: number;
  type: 'hardscape' | 'plant' | 'airstone';
  kind: string;
  seed: number;
  x: number;
  y: number;
  z: number;
  /** Rotation around the vertical axis, radians. */
  turn: number;
  scale: number;
  /** Slot in the simulation's plant table. */
  slot?: number;
}

export type QualityId = 'low' | 'medium' | 'high' | 'ultra';
export interface Quality {
  id: QualityId;
  label: string;
  pixelRatio: number;
  msaa: number;
  shadow: number;
  ao: boolean;
  shaftSteps: number;
  surfaceMirror: number;
  sideMirror: number;
  motes: number;
  grains: number;
}

export const QUALITY: Record<QualityId, Quality> = {
  low: { id: 'low', label: 'Low', pixelRatio: 1, msaa: 0, shadow: 1024, ao: false, shaftSteps: 0, surfaceMirror: 0, sideMirror: 0, motes: 120, grains: 0 },
  medium: { id: 'medium', label: 'Medium', pixelRatio: 1.25, msaa: 0, shadow: 2048, ao: false, shaftSteps: 10, surfaceMirror: 0.3, sideMirror: 0, motes: 260, grains: 0.5 },
  high: { id: 'high', label: 'High', pixelRatio: 1.5, msaa: 4, shadow: 2048, ao: true, shaftSteps: 14, surfaceMirror: 0.5, sideMirror: 0.6, motes: 420, grains: 1 },
  ultra: { id: 'ultra', label: 'Ultra', pixelRatio: 2, msaa: 4, shadow: 4096, ao: true, shaftSteps: 22, surfaceMirror: 0.75, sideMirror: 0.85, motes: 700, grains: 1 },
};

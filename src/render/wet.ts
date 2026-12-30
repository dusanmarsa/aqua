import * as THREE from 'three/webgpu';
import { tsl, type N } from './tsl';

const { vec3, vec4, mrt, specularColor, specularColorBlended, specularF90 } = tsl;

/**
 * Most things lose their shine under water: with an index of 1.33 on one side and about 1.5 on the
 * other, a surface reflects some 0.4 % of head-on light instead of 4 %. Slightly more is kept here
 * so that forms stay readable.
 */
export class WetMaterial extends THREE.MeshStandardNodeMaterial {
  gloss = 0.009;
  setupSpecular() {
    specularColor.assign(vec3(this.gloss)); specularColorBlended.assign(vec3(this.gloss)); specularF90.assign(this.gloss * 14);
  }
}

/** See-through surfaces keep the normal of whatever is behind them, so occlusion ignores them. */
export function seeThrough<M extends THREE.NodeMaterial>(m: M): M { m.transparent = true; m.depthWrite = false; (m as N).mrtNode = mrt({ normal: vec4(0) }); return m; }

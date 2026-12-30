// One mesh, two levels of detail. The index (or vertex list) holds the full mesh followed by a light one over the same vertices,
// and each pass draws the part it needs: only the camera on screen, up close, gets the full mesh.
import type * as THREE from 'three/webgpu';

/** The camera whose picture is on screen, as opposed to those of shadows and mirrors. */
export const view: { camera: THREE.Camera | null } = { camera: null };

export function passDetail(mesh: THREE.Mesh, full: number, close: () => boolean = () => true) {
  const g = mesh.geometry, light = (g.index ?? g.attributes.position).count - full;
  if (light <= 0) return;
  g.setDrawRange(0, full);
  mesh.onBeforeRender = (_r, _s, camera) => { if (camera === view.camera && close()) g.setDrawRange(0, full); else g.setDrawRange(full, light); };
}

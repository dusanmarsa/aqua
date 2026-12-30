// Fish built in Blender by scripts/fish/build.py. Species without files here use the procedural models.
import * as THREE from 'three/webgpu';

export interface FishAsset {
  body: THREE.BufferGeometry; fins: THREE.BufferGeometry;
  /** Colour of the body. */ skin: THREE.Texture;
  /** Iridescence, roughness, translucency. */ mask: THREE.Texture;
  /** Baked normal (x, y) and occlusion. */ detail: THREE.Texture;
  /** Colour of the fins, one column per fin. */ paint: THREE.Texture;
  /** Ray slope, opacity, ray thickness, in the same columns. */ rays: THREE.Texture;
}

const urls = import.meta.glob<string>('../assets/fish/*.{bin,png,webp}', { eager: true, query: '?url', import: 'default' });
const ready = new Map<string, FishAsset>();
export const fishAsset = (id: string) => ready.get(id);

type Range = [offset: number, count: number, size: number];
type Head = { full: number } & Record<string, Range>;

function geometry(buffer: ArrayBuffer, start: number, { full, ...parts }: Head): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.userData.full = full;
  for (const [name, [at, count, size]] of Object.entries(parts as Record<string, Range>)) {
    if (name === 'index') g.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer, start + at, count), 1));
    else g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(buffer, start + at, count), size));
  }
  return g;
}

/** Loads every built fish. One that fails is reported and drawn with its procedural model instead. */
export async function loadFishAssets(progress: (share: number) => void): Promise<void> {
  const loader = new THREE.TextureLoader(), ids = Object.keys(urls).filter((k) => k.endsWith('.bin')).map((k) => k.slice(k.lastIndexOf('/') + 1, -4));
  let done = 0;
  await Promise.all(ids.map(async (id) => {
    const url = (file: string) => urls[`../assets/fish/${id}.${file}`];
    const map = async (file: string, color: boolean) => {
      const t = await loader.loadAsync(url(file));
      t.flipY = false; t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t;
    };
    try {
      const mesh = fetch(url('bin')).then((r) => { if (!r.ok) throw new Error(`${r.status} for ${id}.bin`); return r.arrayBuffer(); });
      const [buffer, skin, mask, detail, paint, rays] = await Promise.all([mesh, map('skin.webp', true), map('mask.webp', false), map('detail.png', false), map('fins.webp', true), map('rays.png', false)]);
      const size = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as { body: Head; fins: Head };
      ready.set(id, { body: geometry(buffer, 4 + size, head.body), fins: geometry(buffer, 4 + size, head.fins), skin, mask, detail, paint, rays });
    } catch (e) { console.error(`Could not load the ${id} model`, e); }
    progress(++done / ids.length);
  }));
}

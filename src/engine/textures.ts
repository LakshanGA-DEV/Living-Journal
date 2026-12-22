import * as THREE from 'three'
import { asset } from '../config'
const loader = new THREE.TextureLoader()
const cache = new Map<string, Promise<THREE.Texture>>()
export function tex(path: string, o: { srgb?: boolean; repeat?: boolean; aniso?: number; flip?: boolean } = {}) {
  const k = path + JSON.stringify(o)
  if (!cache.has(k)) cache.set(k, loader.loadAsync(asset(path)).catch((e) => { console.warn('texture missing', path, e); const d = new THREE.DataTexture(new Uint8Array(o.srgb ? [200, 180, 150, 255] : [128, 128, 255, 255]), 1, 1); d.needsUpdate = true; return d as THREE.Texture }).then((t) => {
    t.flipY = !!o.flip; if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = o.aniso ?? 4; t.needsUpdate = true; return t
  }))
  return cache.get(k)!
}
/** Five greyscale light bakes packed into two textures: one light group per channel, so colour and strength stay live. */
export async function loadLightmaps(): Promise<{ a: THREE.Texture; b: THREE.Texture; scale: number[] }> {
  const names = ['sky', 'bounce', 'warm', 'night', 'lamp'], meta = (await (await fetch(asset('lightmaps.json'))).json()) as Record<string, number>
  const px = await Promise.all(names.map(async (n) => { const i = new Image(); i.src = asset(`lm_${n}.webp`); await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height) }))
  const W = px[0].width, H = px[0].height, A = new Uint8Array(W * H * 4), B = new Uint8Array(W * H * 4)
  for (let i = 0; i < W * H; i++) { const j = i * 4; A[j] = px[0].data[j]; A[j + 1] = px[1].data[j]; A[j + 2] = px[2].data[j]; A[j + 3] = px[3].data[j]; B[j] = px[4].data[j]; B[j + 3] = 255 }
  const mk = (d: Uint8Array) => { const t = new THREE.DataTexture(d as unknown as BufferSource as Uint8Array<ArrayBuffer>, W, H, THREE.RGBAFormat); t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t }
  return { a: mk(A), b: mk(B), scale: names.map((n) => meta[n]) }
}

import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { asset } from '../config'
const loader = new GLTFLoader(), isGlb = (b: ArrayBuffer) => b.byteLength > 20 && new DataView(b).getUint32(0, true) === 0x46546c67
/** Loads a binary model. Some hosts refuse to serve .glb files to visitors, so `npm run glb:json` can ship a base64 twin that is used only if the first request fails. */
export async function loadGlb(name: string) {
  let buf = await fetch(asset(name)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
  if (!buf || !isGlb(buf)) { const r = await fetch(asset(`${name}.json`)); if (!r.ok) throw new Error(`Could not load ${name}`); const s = atob(((await r.json()) as { b64: string }).b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); buf = u.buffer }
  return loader.parseAsync(buf, '')
}

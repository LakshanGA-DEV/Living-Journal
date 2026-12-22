import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Doc } from '../data/types'
import { titleOf } from '../data/library'
export interface ShelfSpec { x0: number; x1: number; z0: number; z1: number; y: number[]; top: number; cols: number }
export interface Slot { doc: Doc; pos: THREE.Vector3; w: number; h: number; d: number; row: number }
const h32 = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967296 }
/** Every saved document stands on the shelf as its own book: thickness from length, colour from its collection, title on the spine. */
export class Bookshelf {
  group = new THREE.Group(); slots: Slot[] = []; private mesh: THREE.Mesh | null = null; private labels: THREE.Mesh | null = null; private atlas = document.createElement('canvas'); private tex: THREE.CanvasTexture; private mat: THREE.MeshStandardMaterial; private lm: THREE.MeshStandardMaterial; overflow = 0; hidden: string | null = null; private last: { docs: Doc[]; col: (d: Doc) => string } | null = null
  constructor(public s: ShelfSpec, linen: THREE.Texture) { this.atlas.width = 2048; this.atlas.height = 2048; this.tex = new THREE.CanvasTexture(this.atlas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, map: linen }); this.lm = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) }
  static bookGeometry(w: number, h: number, d: number, color: string) { // spine faces -x
    const c = new THREE.Color(color), page = new THREE.Color('#e8dcc4'), part = (g: THREE.BufferGeometry, k: THREE.Color) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g }
    const t = 0.0022, sp = new THREE.CylinderGeometry(w / 2, w / 2, h, 14, 1, true, Math.PI, Math.PI).scale(0.42, 1, 1).translate(-d / 2 + 0.002, 0, 0)
    return mergeGeometries([part(new THREE.BoxGeometry(d, h, t).translate(0, 0, w / 2 - t / 2), c), part(new THREE.BoxGeometry(d, h, t).translate(0, 0, -w / 2 + t / 2), c), part(new THREE.BoxGeometry(d - 0.007, h - 0.008, w - 2 * t).translate(-0.002, -0.001, 0), page), part(sp, c)])!
  }
  build(docs: Doc[], colorOf: (d: Doc) => string) {
    this.last = { docs, col: colorOf }; const S = this.s, cw = (S.z1 - S.z0) / S.cols, sorted = [...docs].sort((a, b) => a.collection.localeCompare(b.collection) || a.createdAt - b.createdAt); this.slots = []; this.overflow = 0
    let cell = 0, z = 0, prev: string | null = null; const cells: [number, number][] = []; for (const y of [2, 1]) for (let c = S.cols - 1; c >= 0; c--) cells.push([y, c]) // top row first, left to right as seen from the room
    cells.reverse(); cells.sort((a, b) => b[0] - a[0] || a[1] - b[1])
    for (const doc of sorted) { const r = h32(doc.id), len = doc.text.length + doc.drawing.reduce((a, p) => a + (p?.length ?? 0) * 30, 0), w = 0.017 + Math.min(0.026, len / 60000) + r * 0.006, h = 0.245 + h32(doc.id + 'h') * 0.075, d = 0.17 + r * 0.03; if (prev !== null && prev !== doc.collection) z += 0.03; prev = doc.collection
      while (cell < cells.length && z + w > cw - 0.05) { cell++; z = 0 } if (cell >= cells.length) { this.overflow++; continue } const [row, c] = cells[cell]; this.slots.push({ doc, w, h, d, row, pos: new THREE.Vector3(S.x0 + 0.03 + d / 2, S.y[row] + h / 2, S.z0 + c * cw + 0.028 + z + w / 2) }); z += w + 0.0012 }
    this.rebuild(colorOf)
  }
  private rebuild(colorOf: (d: Doc) => string) {
    for (const m of [this.mesh, this.labels]) if (m) { this.group.remove(m); m.geometry.dispose() } this.mesh = this.labels = null; const vis = this.slots.filter((s) => s.doc.id !== this.hidden); if (!vis.length) return
    const x = this.atlas.getContext('2d')!; x.clearRect(0, 0, 2048, 2048); const geos: THREE.BufferGeometry[] = [], labs: THREE.BufferGeometry[] = []
    vis.forEach((s, i) => { geos.push(Bookshelf.bookGeometry(s.w, s.h, s.d, colorOf(s.doc)).translate(s.pos.x, s.pos.y, s.pos.z)); if (i >= 128) return; const col = i % 4, row = Math.floor(i / 4), X = col * 512, Y = row * 64; x.save(); x.beginPath(); x.rect(X, Y, 512, 64); x.clip(); x.fillStyle = '#efdcae'; x.textBaseline = 'middle'; x.fillRect(X + 14, Y + 8, 3, 48); x.fillRect(X + 495, Y + 8, 3, 48); x.font = '600 34px "Shippori Mincho",Georgia,serif'; let t = titleOf(s.doc); while (t.length > 2 && x.measureText(t).width > 455) t = t.slice(0, -2) + '…'; x.fillText(t, X + 30, Y + 34); x.restore()
      const L = s.h * 0.84, W = Math.min(s.w * 0.82, L / 8), g = new THREE.PlaneGeometry(L, W), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setXY(k, (X + u.getX(k) * 512) / 2048, 1 - (Y + (1 - u.getY(k)) * 64) / 2048); labs.push(g.rotateZ(-Math.PI / 2).rotateY(-Math.PI / 2).translate(s.pos.x - s.d / 2 + 0.002 - s.w * 0.21 - 0.0006, s.pos.y, s.pos.z)) })
    this.tex.needsUpdate = true; this.mesh = new THREE.Mesh(mergeGeometries(geos)!, this.mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.userData.pick = 'book'; this.group.add(this.mesh); if (labs.length) { this.labels = new THREE.Mesh(mergeGeometries(labs)!, this.lm); this.group.add(this.labels) }
  }
  hide(id: string | null) { if (this.hidden === id) return; this.hidden = id; if (this.last) this.rebuild(this.last.col) }
  at(p: THREE.Vector3) { return this.slots.find((s) => Math.abs(p.z - s.pos.z) < s.w / 2 + 0.002 && Math.abs(p.y - s.pos.y) < s.h / 2 + 0.01) ?? null }
  slot(id: string) { return this.slots.find((s) => s.doc.id === id) ?? null }
}

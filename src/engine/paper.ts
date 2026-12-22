import * as THREE from 'three'
import { PAGE, type Stroke, type WritingStyle, DEFAULT_STYLE } from '../lib/strokes'
import type { DrawStroke } from '../data/types'
import type { InkSink } from '../lib/writer'
import { inkSegment, textStroke, drawPart, paperBackground } from './ink'
import { tex } from './textures'
/** The pad on the desk. Ink goes to a canvas and only the touched rectangle is sent to the GPU each frame. */
export class Paper implements InkSink {
  group = new THREE.Group(); sheet: THREE.Mesh; page = 0; style: WritingStyle = { ...DEFAULT_STYLE }
  private S: number; private ink: HTMLCanvasElement; private x: CanvasRenderingContext2D; private draws: HTMLCanvasElement; private dx: CanvasRenderingContext2D; private tex: THREE.CanvasTexture; private bg: THREE.CanvasTexture
  private dirty: [number, number, number, number] | null = null; private full = true; private strokes: Stroke[] = []; private upto = 0; drawing: DrawStroke[][] = []
  private flip: THREE.Mesh; private flipT = 1; private flipTex: THREE.CanvasTexture; private flipC: HTMLCanvasElement; private bgKey = ''
  y: number; private low: boolean; private mip = 0; private mipDue = false
  constructor(private renderer: THREE.WebGLRenderer, public cx: number, top: number, public cz: number, lowPower: boolean) {
    this.low = lowPower; this.S = lowPower ? 8 : 11; const mk = () => { const c = document.createElement('canvas'); c.width = PAGE.w * this.S; c.height = PAGE.h * this.S; return c }
    this.ink = mk(); this.x = this.ink.getContext('2d', { willReadFrequently: true })!; this.draws = mk(); this.dx = this.draws.getContext('2d')!
    const T = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.premultiplyAlpha = true; t.anisotropy = 8; return t }
    this.tex = T(this.ink); this.bg = new THREE.CanvasTexture(paperBackground('ruled', 1, 1)); this.bg.flipY = false; this.bg.anisotropy = 8
    const w = PAGE.w / 1000, h = PAGE.h / 1000, th = 0.011; this.y = top + th + 0.0004
    const mat = (inkT: THREE.Texture) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.93, side: THREE.DoubleSide, map: this.bg }); void tex('tex/paper_n.webp', { repeat: true }).then((n) => { m.normalMap = n; m.normalScale.setScalar(0.22); m.needsUpdate = true })
      m.onBeforeCompile = (s) => { s.uniforms.uInk = { value: inkT }; s.uniforms.uBg = { get value() { return m.map } } as THREE.IUniform; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uInk,uBg;').replace('#include <map_fragment>', 'vec4 bg_=texture2D(uBg,vMapUv),ik_=texture2D(uInk,vMapUv); if(!gl_FrontFacing) ik_=vec4(0.); diffuseColor.rgb*=pow(bg_.rgb*(1.-ik_.a)+ik_.rgb,vec3(2.2));') }; return m }
    const geo = new THREE.PlaneGeometry(w, h, 1, 24); this.sheet = new THREE.Mesh(geo, mat(this.tex)); this.orient(this.sheet); this.sheet.receiveShadow = true; this.sheet.userData.pick = 'paper'
    const block = new THREE.Mesh(new THREE.BoxGeometry(w - 0.0015, th - 0.003, h - 0.0015), new THREE.MeshStandardMaterial({ color: 0xe9dfca, roughness: 0.95 })); block.position.y = -(th - 0.003) / 2 - 0.0002; const cover = new THREE.Mesh(new THREE.BoxGeometry(w + 0.007, 0.003, h + 0.007), new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.55 })); cover.position.y = -th + 0.0015
    for (const m of [block, cover]) { m.receiveShadow = m.castShadow = true; m.userData.pick = 'paper' }
    this.flipC = mk(); this.flipTex = T(this.flipC); this.flip = new THREE.Mesh(geo.clone(), mat(this.flipTex)); this.orient(this.flip); this.flip.visible = false; this.flip.castShadow = true
    this.group.add(cover, block, this.sheet, this.flip); this.group.position.set(cx, this.y, cz); for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.0055, 0.0009, 8, 16), new THREE.MeshStandardMaterial({ color: 0xb79a6a, metalness: 0.9, roughness: 0.3 })); r.position.set(-w / 2 + 0.012 + (i * (w - 0.024)) / 8, -0.004, h / 2 - 0.001); r.rotation.y = Math.PI / 2; this.group.add(r) }
  }
  /** Lay the page so that text reads upright for the writer, who faces +z. */
  private orient(m: THREE.Mesh) { const g = m.geometry as THREE.BufferGeometry, p = g.attributes.position, u = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const px = p.getX(i), py = p.getY(i); p.setXYZ(i, -px, 0, py); u.setXY(i, u.getX(i), 1 - u.getY(i)); n.setXYZ(i, 0, 1, 0) } p.needsUpdate = true; g.computeBoundingSphere() }
  toWorld(x: number, y: number, lift = 0, o = new THREE.Vector3()) { return o.set(this.cx - (x - PAGE.w / 2) / 1000, this.y + lift / 1000, this.cz - (y - PAGE.h / 2) / 1000) }
  toPage(p: THREE.Vector3) { return { x: PAGE.w / 2 - (p.x - this.cx) * 1000, y: PAGE.h / 2 - (p.z - this.cz) * 1000 } }
  setStyle(s: WritingStyle) { const k = `${s.paper}|${s.leading}|${s.size}`; if (k !== this.bgKey) { this.bgKey = k; this.bg.image = paperBackground(s.paper, s.leading, s.size); this.bg.needsUpdate = true } this.style = s }
  private mark(x0: number, y0: number, x1: number, y1: number, r: number) { const S = this.S, d = this.dirty ?? (this.dirty = [1e9, 1e9, -1e9, -1e9]); d[0] = Math.min(d[0], x0 * S - r); d[1] = Math.min(d[1], y0 * S - r); d[2] = Math.max(d[2], x1 * S + r); d[3] = Math.max(d[3], y1 * S + r) }
  segment(s: Stroke, x0: number, y0: number, x1: number, y1: number, _w0: number, w1: number) { this.upto = Math.max(this.upto, this.strokes.indexOf(s, Math.max(0, this.upto - 1)) + 1); if (s.page !== this.page) return; const w = this.style.width * w1; inkSegment(this.x, this.S, this.style.color, x0, y0, x1, y1, w); this.mark(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), w * this.S + 2) }
  stroke(s: Stroke) { this.upto = Math.max(this.upto, this.strokes.indexOf(s, Math.max(0, this.upto - 1)) + 1); if (s.page === this.page) { textStroke(this.x, this.S, s, this.style.color, this.style.width); this.full = true } }
  clearFrom(strokes: Stroke[], n: number) { this.strokes = strokes; this.upto = n; this.redraw() }
  setStrokes(strokes: Stroke[], n: number) { this.strokes = strokes; this.upto = n }
  /** Repaint the current page from data; the canvas is never the source of truth. */
  redraw() { this.dx.clearRect(0, 0, this.draws.width, this.draws.height); for (const s of this.drawing[this.page] ?? []) drawPart(this.dx, this.S, s); this.composite(); this.full = true }
  private composite() { this.x.clearRect(0, 0, this.ink.width, this.ink.height); this.x.drawImage(this.draws, 0, 0); for (let i = 0; i < this.upto; i++) { const s = this.strokes[i]; if (s && s.page === this.page) textStroke(this.x, this.S, s, this.style.color, this.style.width) } }
  /** Live drawing: paint only the newest points unless erasing under text needs a recomposite. */
  liveDraw(s: DrawStroke, from: number) { drawPart(this.dx, this.S, s, from); if (s.t === 'eraser') { this.composite(); this.full = true } else { drawPart(this.x, this.S, s, from); const p = s.p; for (let i = Math.max(0, from - 1) * 3; i < p.length; i += 3) this.mark(p[i] / 100, p[i + 1] / 100, p[i] / 100, p[i + 1] / 100, s.w * this.S * 1.6 + 3) } }
  goto(page: number, animate = true) { if (page === this.page) return; const fwd = page > this.page; if (animate) { const f = this.flipC.getContext('2d')!; if (fwd) { f.clearRect(0, 0, this.flipC.width, this.flipC.height); f.drawImage(this.ink, 0, 0) } this.flipT = 0; this.flip.userData.fwd = fwd } this.page = page; this.redraw(); if (animate && !fwd) { const f = this.flipC.getContext('2d')!; f.clearRect(0, 0, this.flipC.width, this.flipC.height); f.drawImage(this.ink, 0, 0) } this.flipTex.needsUpdate = true }
  get flipping() { return this.flipT < 1 }
  update(dt: number) {
    if (this.flipT < 1) { this.flipT = Math.min(1, this.flipT + dt / 0.75); const f = this.flip, e = this.flipT * this.flipT * (3 - 2 * this.flipT), t = f.userData.fwd ? e : 1 - e; f.visible = this.flipT < 1; const p = (f.geometry as THREE.BufferGeometry).attributes.position, h = PAGE.h / 1000, N = p.count / 25
      for (let r = 0; r < 25; r++) { const s = (r / 24) * h; let z = 0, y = 0; const n = 12; for (let q = 0; q < n; q++) { const a = t * Math.PI * 1.02 + Math.sin(t * Math.PI) * 0.9 * ((q / n) * (s / h) - 0.25); z -= Math.cos(a) * (s / n); y += Math.sin(a) * (s / n) } for (let c = 0; c < N; c++) { p.setY(r * N + c, y + 0.0008); p.setZ(r * N + c, h / 2 + z) } } p.needsUpdate = true; f.geometry.computeVertexNormals() }
    this.upload()
  }
  private upload() {
    const T = this.tex, prop = this.renderer.properties.get(T) as { __webglTexture?: WebGLTexture }
    if (this.full || !prop.__webglTexture) { if (this.full || !prop.__webglTexture) T.needsUpdate = true; this.full = false; this.dirty = null; return }
    const d = this.dirty, gl0 = this.renderer.getContext() as WebGL2RenderingContext; this.mip++; if (!d) { if (this.mipDue && this.mip > 4) { this.renderer.state.activeTexture(gl0.TEXTURE0); this.renderer.state.bindTexture(gl0.TEXTURE_2D, prop.__webglTexture); gl0.generateMipmap(gl0.TEXTURE_2D); this.mipDue = false } return } this.dirty = null
    const W = this.ink.width, H = this.ink.height, x = Math.max(0, Math.floor(d[0])), y = Math.max(0, Math.floor(d[1])), w = Math.min(W, Math.ceil(d[2])) - x, h = Math.min(H, Math.ceil(d[3])) - y; if (w <= 0 || h <= 0) return
    const gl = this.renderer.getContext() as WebGL2RenderingContext, im = this.x.getImageData(x, y, w, h)
    this.renderer.state.activeTexture(gl.TEXTURE0); this.renderer.state.bindTexture(gl.TEXTURE_2D, prop.__webglTexture)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); if (!this.low || this.mip > 6) { gl.generateMipmap(gl.TEXTURE_2D); this.mip = 0; this.mipDue = false } else this.mipDue = true
  }
  /** Test hook: fraction of the page that carries ink. */
  inkCoverage() { const d = this.x.getImageData(0, 0, this.ink.width, this.ink.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n / (d.length / 4) }
  canvas() { return this.ink }
}

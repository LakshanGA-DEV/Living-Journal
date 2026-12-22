import * as THREE from 'three'
import { PAGE } from '../lib/strokes'
export type View = 'room' | 'write' | 'side' | 'shelf' | 'window' | 'outside' | 'character'
interface Pose { p: THREE.Vector3; q: THREE.Quaternion; fov: number }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M = new THREE.Matrix4(), UP = V(0, 1, 0)
const lookQ = (p: THREE.Vector3, t: THREE.Vector3, up = UP) => new THREE.Quaternion().setFromRotationMatrix(M.lookAt(p, t, up))
/** One real camera. Each view describes where it wants to be; moves between views are eased, and user input feeds the current view. */
export class CameraRig {
  cam = new THREE.PerspectiveCamera(50, 1, 0.02, 700); view: View = 'room'; private from: Pose = { p: V(), q: new THREE.Quaternion(), fov: 50 }; private t = 1; private dur = 1.6
  theta = 0.10; phi = 1.36; dist = 3.35; private vt = 0; private vp = 0; yawOut = 0; pitchOut = 0.02; fovOut = 62; zoom = 1; panX = 0; panY = 0; follow = true; private fy = 60; private sTheta = 0.10; private sPhi = 1.36; private sDist = 3.35; private sz = 1; private offX = 0; private offY = 0
  /** Screen area covered by panels, in CSS pixels, so the page is framed in what is left. */
  inset = { l: 0, r: 0, t: 0, b: 0 }; size = { w: 1, h: 1 }; paper = V(0, 0.76, -0.52); penY = 40; penX = 60; charPos = V(); reduced = false; private bx = [-2.95, 2.62, -2.38, 3.02]
  go(v: View, dur = 1.7) { if (v === this.view && this.t >= 1) return; this.from = { p: this.cam.position.clone(), q: this.cam.quaternion.clone(), fov: this.cam.fov }; this.t = 0; this.dur = this.reduced ? 0.01 : dur; this.view = v; if (v === 'write') { this.zoom = 1; this.panX = this.panY = 0; this.follow = true } if (v === 'outside') { this.yawOut = 0; this.pitchOut = -0.06; this.fovOut = 62 } }
  get moving() { return this.t < 1 }
  drag(dx: number, dy: number) { const k = 0.0042; if (this.view === 'outside' || this.view === 'window') { this.yawOut += dx * k * (this.fovOut / 62); this.pitchOut = THREE.MathUtils.clamp(this.pitchOut + dy * k * (this.fovOut / 62), -1.35, 1.45) } else if (this.view === 'write') { const s = this.mmPerPx(); this.panX -= dx * s; this.panY -= dy * s; this.follow = false } else { this.theta -= dx * k; this.phi = THREE.MathUtils.clamp(this.phi - dy * k * 0.8, 0.55, 1.72); this.vt = -dx * k; this.vp = 0 } }
  release() { if (this.reduced) this.vt = 0 }
  scale(f: number) { if (this.view === 'outside' || this.view === 'window') this.fovOut = THREE.MathUtils.clamp(this.fovOut / f, 22, 78); else if (this.view === 'write') { this.zoom = THREE.MathUtils.clamp(this.zoom * f, 0.7, 4) } else this.dist = THREE.MathUtils.clamp(this.dist / f, 1.25, 4.6) }
  mmPerPx() { return this.fit().mm }
  private fit() { const w = Math.max(80, this.size.w - this.inset.l - this.inset.r), h = Math.max(80, this.size.h - this.inset.t - this.inset.b), narrow = w < 560, mm = (narrow ? Math.max(150 / w, 96 / h) : Math.max(168 / w, 150 / h)) / this.sz; return { w, h, mm, seeH: h * mm, seeW: w * mm } }
  /** Keep the orbit inside the walls and out of tall furniture. */
  private confine(p: THREE.Vector3) { const [x0, x1, z0, z1] = this.bx; p.x = THREE.MathUtils.clamp(p.x, x0, x1); p.z = THREE.MathUtils.clamp(p.z, z0, z1); p.y = THREE.MathUtils.clamp(p.y, 0.35, 2.36)
    const boxes: [number, number, number, number, number][] = [[2.42, 3.2, -1.7, 1.4, 1.75], [-3.2, -2.42, -0.85, 0.7, 1.5], [-3.1, -1.7, -2.6, -1.0, 1.75], [2.1, 3.1, 2.1, 3.2, 2.36], [-1.6, 1.4, 2.12, 3.2, 1.05], [2.3, 3.1, -2.6, -1.8, 1.15], [-1.0, 1.0, -0.95, 0.25, 1.05]]
    for (const [a, b, c, d, y] of boxes) if (p.x > a && p.x < b && p.z > c && p.z < d && p.y < y) { const m = [p.x - a, b - p.x, p.z - c, d - p.z, y - p.y].map((v, i) => ((i === 0 && a < x0) || (i === 1 && b > x1) || (i === 2 && c < z0) || (i === 3 && d > z1) ? 9 : v)), i = m.indexOf(Math.min(...m)); if (i === 0) p.x = a; else if (i === 1) p.x = b; else if (i === 2) p.z = c; else if (i === 3) p.z = d; else p.y = y } return p }
  private want(): Pose {
    const portrait = this.size.w < this.size.h * 0.9
    switch (this.view) {
      case 'room': { const T = V(portrait ? -0.92 : 0, 1.08, -0.35), s = Math.sin(this.sPhi), p = V(Math.sin(this.sTheta) * s, Math.cos(this.sPhi), Math.cos(this.sTheta) * s).multiplyScalar(this.sDist).add(T); const wantD = p.distanceTo(T); this.confine(p); const d = p.distanceTo(T), look = T.clone(); if (d < 1.9) look.addScaledVector(p.clone().sub(T).setY(0).normalize(), -(1.9 - d) * 1.2); return { p, q: lookQ(p, look), fov: (portrait ? 68 : 52) + THREE.MathUtils.clamp((wantD - d) * 7, 0, 16) } }
      case 'character': { const d = V(Math.sin(this.sTheta), 0, Math.cos(this.sTheta)), T = this.charPos.clone().add(V(0, 1.52, 0)), p = this.confine(T.clone().addScaledVector(d, 0.35 + this.sDist * 0.28).add(V(0, (1.5 - this.sPhi) * 0.6, 0))); return { p, q: lookQ(p, T), fov: portrait ? 44 : 36 } }
      case 'write': { const f = this.fit(), fov = 30, H = this.size.h * f.mm, d = H / 1000 / 2 / Math.tan((fov * Math.PI) / 360), tilt = 0.30, cx = PAGE.w / 2 + this.panX, half = f.seeH / 2, lo = Math.min(PAGE.h / 2, half - 8), hi = Math.max(PAGE.h / 2, PAGE.h - half + 8), cy = this.follow ? THREE.MathUtils.clamp(this.fy, lo, hi) + this.panY : this.fy + this.panY, fx = f.seeW < 140 ? THREE.MathUtils.clamp(this.penX, f.seeW / 2 - 6, PAGE.w - f.seeW / 2 + 6) + this.panX : cx
        const t = V(this.paper.x - (fx - PAGE.w / 2) / 1000, this.paper.y, this.paper.z - (cy - PAGE.h / 2) / 1000), p = t.clone().add(V(0, Math.cos(tilt), -Math.sin(tilt)).multiplyScalar(d)); return { p, q: lookQ(p, t, V(0, 0, 1)), fov } }
      case 'side': { const a = this.sTheta * 0.8 + 0.75, p = this.confine(V(this.paper.x + Math.sin(a) * 0.95, 1.22 + (1.36 - this.sPhi) * 0.5, this.paper.z + 0.05 + Math.cos(a) * 0.95)); return { p, q: lookQ(p, V(0, 0.92, -0.72)), fov: portrait ? 52 : 40 } }
      case 'shelf': { const z = -0.15 + THREE.MathUtils.clamp(-(this.sTheta - 0.1) * 1.2, -0.9, 0.9), p = V(portrait ? -0.7 : -0.05, 1.42, z + 0.30); return { p, q: lookQ(p, V(2.9, 0.86, z)), fov: portrait ? 60 : 46 } }
      case 'window': case 'outside': { const p = this.view === 'window' ? V(0, 1.62, -2.15) : V(0, 1.66, -3.45), c = Math.cos(this.pitchOut), dir = V(Math.sin(-this.yawOut) * c, Math.sin(this.pitchOut), -Math.cos(this.yawOut) * c); return { p, q: lookQ(p, p.clone().add(dir)), fov: this.fovOut } }
    }
  }
  update(dt: number) {
    const k = 1 - Math.exp(-9 * dt); if (Math.abs(this.vt) > 1e-5) { this.theta += this.vt; this.vt *= Math.exp(-5 * dt) } this.sTheta += (this.theta - this.sTheta) * k; this.sPhi += (this.phi - this.sPhi) * k; this.sDist += (this.dist - this.sDist) * k; this.sz += (this.zoom - this.sz) * k; if (this.follow) this.fy += (this.penY - this.fy) * (1 - Math.exp(-2.6 * dt)); else this.follow = false
    const w = this.want(); if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.dur); const e = this.t < 0.5 ? 4 * this.t ** 3 : 1 - (-2 * this.t + 2) ** 3 / 2; const mid = this.from.p.clone().lerp(w.p, e); mid.y += Math.sin(Math.PI * e) * 0.10 * Math.min(1, this.from.p.distanceTo(w.p)); this.cam.position.copy(mid); this.cam.quaternion.slerpQuaternions(this.from.q, w.q, e); this.cam.fov = THREE.MathUtils.lerp(this.from.fov, w.fov, e) } else { this.cam.position.copy(w.p); this.cam.quaternion.copy(w.q); this.cam.fov = w.fov }
    const on = this.view === 'write' ? 1 : this.view === 'shelf' ? 1 : 0, tx = on * (this.inset.r - this.inset.l) / 2, ty = on * (this.inset.b - this.inset.t) / 2; const g = 1 - Math.exp(-5 * dt); this.offX += (tx - this.offX) * g; this.offY += (ty - this.offY) * g
    this.cam.aspect = this.size.w / this.size.h; if (Math.abs(this.offX) + Math.abs(this.offY) > 0.5) this.cam.setViewOffset(this.size.w, this.size.h, this.offX, this.offY, this.size.w, this.size.h); else { this.cam.clearViewOffset() } this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld()
  }
}

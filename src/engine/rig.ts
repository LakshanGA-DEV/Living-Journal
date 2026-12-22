import * as THREE from 'three'
type V = THREE.Vector3; type Q = THREE.Quaternion
export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const m4 = new THREE.Matrix4(), tx = v3(), ty = v3(), tz = v3()
/** Rotation whose X axis is `a` and whose Y axis is `b` made square to it. */
export function basis(a: V, b: V, out = new THREE.Quaternion()): Q { tx.copy(a).normalize(); tz.crossVectors(tx, b).normalize(); ty.crossVectors(tz, tx); return out.setFromRotationMatrix(m4.makeBasis(tx, ty, tz)) }
export const align = (a0: V, b0: V, a1: V, b1: V) => basis(a1, b1).multiply(basis(a0, b0).invert())
export const axisQ = (a: V, r: number) => new THREE.Quaternion().setFromAxisAngle(a, r)
export type Side = 'Left' | 'Right'
/**
 * Skeleton driver. Each bone stores D, its world rotation relative to the rest pose, so poses read as
 * "turn this bone by D" and never depend on the exporter's local bone axes.
 */
export class Rig {
  bones: Record<string, THREE.Bone> = {}; D: Record<string, Q> = {}; P: Record<string, V> = {}
  restP: Record<string, V> = {}; restQ: Record<string, Q> = {}; tail: Record<string, V> = {}; parent: Record<string, string> = {}; order: string[] = []
  constructor(root: THREE.Object3D, joints: Record<string, number[][]>) {
    root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert()
    root.traverse((o) => { if ((o as THREE.Bone).isBone) { const b = o as THREE.Bone; this.bones[b.name] = b; this.order.push(b.name); const M = inv.clone().multiply(b.matrixWorld); this.restP[b.name] = v3().setFromMatrixPosition(M); this.restQ[b.name] = new THREE.Quaternion().setFromRotationMatrix(M); this.D[b.name] = new THREE.Quaternion(); this.P[b.name] = this.restP[b.name].clone(); if ((b.parent as THREE.Bone)?.isBone) this.parent[b.name] = b.parent!.name; const j = joints[b.name]; this.tail[b.name] = j ? v3(...(j[1] as [number, number, number])) : this.restP[b.name].clone() } })
  }
  dir(a: string, b: string) { return this.restP[b].clone().sub(this.restP[a]).normalize() }
  /** Position of bone b when its parent chain is already posed. */
  place(b: string) { const p = this.parent[b]; if (p) this.P[b].copy(this.restP[b]).sub(this.restP[p]).applyQuaternion(this.D[p]).add(this.P[p]); return this.P[b] }
  point(b: string, rest: V) { return rest.clone().sub(this.restP[b]).applyQuaternion(this.D[b]).add(this.P[b]) }
  /** Two-bone IK. `flex` is the rest-pose direction the lower bone folds toward; `pole` is where the joint should point. */
  limb(a: string, b: string, c: string, target: V, pole: V, flex: V, handD?: Q, twist = 0.55) {
    const S = this.place(a), la = this.restP[b].distanceTo(this.restP[a]), lb = this.restP[c].distanceTo(this.restP[b])
    const st = target.clone().sub(S); let d = st.length(); const max = (la + lb) * 0.9985; if (d > max) d = max; const dir = st.normalize()
    const ca = THREE.MathUtils.clamp((la * la + d * d - lb * lb) / (2 * la * d), -1, 1), h = Math.sqrt(1 - ca * ca)
    const po = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (po.lengthSq() < 1e-6) po.set(0, 1, 0.01).addScaledVector(dir, -dir.y); po.normalize()
    const u1 = dir.clone().multiplyScalar(ca).addScaledVector(po, h), E = S.clone().addScaledVector(u1, la), f1 = S.clone().addScaledVector(dir, d).sub(E).normalize()
    const n1 = v3().crossVectors(dir, po).negate(); const u0 = this.dir(a, b), f0 = this.dir(b, c), n0 = v3().crossVectors(u0, flex).normalize()
    // n = upper x lower in both poses
    if (v3().crossVectors(u1, f1).dot(n1) < 0) n1.negate()
    this.D[a].copy(align(u0, n0, u1, n1)); this.P[b].copy(E); this.D[b].copy(align(f0, n0, f1, n1)); this.P[c].copy(E).addScaledVector(f1, lb)
    if (handD) { const r = this.D[b].clone().invert().multiply(handD); let t = 2 * Math.atan2(r.x * f0.x + r.y * f0.y + r.z * f0.z, r.w); if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; this.D[b].multiply(axisQ(f0, THREE.MathUtils.clamp(t, -2.2, 2.2) * twist)); this.D[c].copy(handD) } else this.D[c].copy(this.D[b])
  }
  /** Write everything back to three.js local transforms. */
  commit() {
    const q = new THREE.Quaternion(), w = new THREE.Quaternion()
    for (const n of this.order) { const b = this.bones[n], p = this.parent[n]; w.copy(this.D[n]).multiply(this.restQ[n]); if (p) { q.copy(this.D[p]).multiply(this.restQ[p]).invert(); b.quaternion.copy(q.multiply(w)) } else { b.quaternion.copy(w); b.position.copy(this.P[n]) } }
  }
}
const FN = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const
export type FingerPose = number[] // per finger: spread, lift (extra base axis), curl1, curl2, curl3
/** Finger geometry in the rest pose, with a small solver that closes the fingers onto a pen of any thickness. */
export class Hand {
  wrist: V; F: V; N: V; A: V; bones: string[][] = []; ax: V[][] = []; sp: V[] = []
  static REST: FingerPose = [0, 0.1, 0.12, 0.15, 0.1, 0, 0, 0.22, 0.28, 0.18, 0, 0, 0.28, 0.34, 0.2, 0, 0, 0.33, 0.38, 0.22, 0, 0, 0.38, 0.4, 0.24]
  static FIST: FingerPose = [0, 0.35, 0.4, 0.45, 0.3, 0, 0, 1.05, 1.15, 0.6, 0, 0, 1.1, 1.2, 0.65, 0, 0, 1.1, 1.2, 0.65, 0, 0, 1.1, 1.15, 0.6]
  static HOOK: FingerPose = [0, 0.25, 0.3, 0.35, 0.2, 0, 0, 0.75, 0.8, 0.4, 0, 0, 0.78, 0.85, 0.45, 0, 0, 0.8, 0.88, 0.45, 0, 0, 0.8, 0.85, 0.4]
  static FLAT: FingerPose = [0, 0.05, 0.05, 0.05, 0.05, 0, 0, 0.1, 0.1, 0.06, 0, 0, 0.1, 0.12, 0.06, 0, 0, 0.12, 0.12, 0.08, 0, 0, 0.14, 0.12, 0.08]
  constructor(public rig: Rig, public side: Side) {
    const p = (n: string) => rig.restP[side + 'Hand' + n]; this.wrist = rig.restP[side + 'Hand'].clone()
    this.F = p('Middle1').clone().sub(this.wrist).normalize(); this.N = v3().crossVectors(p('Index1').clone().sub(this.wrist), p('Pinky1').clone().sub(this.wrist)).normalize(); if (this.N.y > 0) this.N.negate()
    this.A = p('Index1').clone().sub(p('Pinky1')); this.A.addScaledVector(this.F, -this.A.dot(this.F)).normalize(); this.N.addScaledVector(this.F, -this.N.dot(this.F)).addScaledVector(this.A, -this.N.dot(this.A)).normalize()
    FN.forEach((f, i) => { const b = [1, 2, 3].map((k) => `${side}Hand${f}${k}`); this.bones.push(b); const d = rig.dir(b[0], b[1]); const toward = i ? this.N : this.N.clone().multiplyScalar(0.75).addScaledVector(this.A, -0.66).normalize(); const c = v3().crossVectors(d, toward).normalize(); this.ax.push([c, c, c]); this.sp.push(i ? this.N.clone() : v3().crossVectors(c, d).normalize()) })
  }
  /** Fingertip in rest space for a pose, hand unrotated. */
  private chain(i: number, p: FingerPose, D: Q, commit: boolean): V {
    const o = i * 5, b = this.bones[i], c = this.ax[i][0], q = D.clone().multiply(axisQ(this.sp[i], p[o])); if (p[o + 1] && !i) q.multiply(axisQ(this.F, p[o + 1] * (this.side === 'Right' ? 1 : -1)))
    let pos = commit ? this.rig.place(b[0]).clone() : this.rig.restP[b[0]].clone().sub(this.wrist).applyQuaternion(D).add(this.wrist)
    for (let k = 0; k < 3; k++) { q.multiply(axisQ(c, p[o + 2 + k])); if (commit) { this.rig.D[b[k]].copy(q); this.rig.P[b[k]].copy(pos) } const e = k < 2 ? this.rig.restP[b[k + 1]] : this.rig.tail[b[2]]; pos = e.clone().sub(this.rig.restP[b[k]]).applyQuaternion(q).add(pos) }
    return pos
  }
  apply(p: FingerPose) { const D = this.rig.D[this.side + 'Hand']; for (let i = 0; i < 5; i++) this.chain(i, p, D, true) }
  /** Pen axis expressed in the resting hand: nib position and direction toward the cap. */
  pen() { const s = this.wrist, t = s.clone().addScaledVector(this.F, 0.128).addScaledVector(this.N, 0.062).addScaledVector(this.A, 0.030), w = s.clone().addScaledVector(this.F, 0.070).addScaledVector(this.N, 0.006).addScaledVector(this.A, 0.046); return { tip: t, up: w.sub(t).normalize() } }
  /** Bend thumb, index and middle finger until their pads rest on the barrel. */
  solveGrip(radius: number, along = 0.030): FingerPose {
    const { tip, up } = this.pen(), pose = Hand.HOOK.slice(), I = new THREE.Quaternion(), pad = 0.0068 + radius
    const across = v3().crossVectors(up, this.N).normalize(); if (across.dot(this.A) < 0) across.negate(); const back = v3().crossVectors(across, up).normalize(); if (back.dot(this.N) > 0) back.negate()
    const at = (h: number, a: number, b: number) => tip.clone().addScaledVector(up, h).addScaledVector(across, a * pad).addScaledVector(back, b * pad)
    const goal = [at(along + 0.006, 0.86, -0.5), at(along, 0.10, 1.0), at(along - 0.007, -0.92, -0.35)]
    const lim = [[-0.7, 0.7], [-0.9, 1.1], [-0.35, 1.0], [-0.1, 1.1], [-0.1, 1.0]], lf = [[-0.25, 0.25], [0, 0], [-0.1, 1.45], [0.05, 1.5], [0.02, 0.9]]
    for (let i = 0; i < 3; i++) { const L = i ? lf : lim, o = i * 5; for (let k = 0; k < 5; k++) pose[o + k] = i ? [0, 0, 0.6, 0.7, 0.35][k] : [0, 0.4, 0.2, 0.4, 0.3][k]
      const cost = () => this.chain(i, pose, I, false).distanceToSquared(goal[i]) + 4e-6 * (i ? (pose[o + 4] - pose[o + 3] * 0.55) ** 2 : pose[o + 3] ** 2 * 0.2); let best = cost()
      for (let step = 0.3; step > 0.002; step *= 0.72) for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) for (const s of [step, -step]) { const v = pose[o + k]; pose[o + k] = THREE.MathUtils.clamp(v + s, L[k][0], L[k][1]); const c = cost(); if (c < best) best = c; else pose[o + k] = v } }
    ;[0, 0, 1.0, 1.1, 0.6].forEach((x, k) => (pose[15 + k] = x)); [0, 0, 1.0, 1.05, 0.55].forEach((x, k) => (pose[20 + k] = x)); return pose
  }
}
export const mixPose = (a: FingerPose, b: FingerPose, t: number) => a.map((x, i) => x + (b[i] - x) * t)

import * as THREE from 'three'
import { loadGlb } from './glb'
import { asset } from '../config'
import { tex } from './textures'
import { Rig, Hand, mixPose, v3, axisQ, align, type FingerPose, type Side } from './rig'
import type { Outfit } from '../lib/wardrobe'
type V = THREE.Vector3
const Y = v3(0, 1, 0), lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp, ease = (t: number) => t * t * (3 - 2 * t)
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
interface Foot { pos: V; yaw: number; from: V; fromYaw: number; to: V; toYaw: number; t: number; dur: number; lift: number; pitch: number; side: number }
interface HandCtl { w: number; wTo: number; rate: number; pos: V; D: THREE.Quaternion; pose: FingerPose; to: FingerPose; pole: V | null }

/** The one character of the app: loading, clothes, and a procedural body driven by planted feet and hand targets. */
export class Character {
  root = new THREE.Group(); rig!: Rig; hands!: Record<Side, Hand>; meshes: Record<string, THREE.Mesh> = {}
  pos = v3(-1.35, 0, 0.25); yaw = 0.35; pelvisH = 0; lean = 0; twist = 0; seat = 0
  vel = v3(); look: V | null = null; lookW = 0; private lookQ = v3(0, 1.5, 3); private lastPos = v3(); private feet: Foot[] = []; private phase = 0; private stepSide = 0; private idleT = 0
  hand: Record<Side, HandCtl> = { Left: this.hc(), Right: this.hc() }
  private blinkAt = 2; private blink = 0; mood = 0; private hipY = 0.93; private bob = 0; private standH = 0.93; private legLen = 0.85; private ankleH = 0.07; headClip = { value: 0 }; private focus = 0
  gripPose!: FingerPose; pencilPose!: FingerPose; held: THREE.Object3D | null = null; heldBy: Side = 'Right'
  gait = 1
  footSpots() { return this.feet.map((f) => v3(f.pos.x, f.lift, f.pos.z)) }
  /** Standing pelvis height. */
  char0() { return this.hipY }
  private hc(): HandCtl { return { w: 0, wTo: 0, rate: 5, pos: v3(), D: new THREE.Quaternion(), pose: Hand.REST.slice(), to: Hand.REST.slice(), pole: null } }

  async load(lowPower: boolean) {
    const [g, joints] = await Promise.all([loadGlb('character.glb'), fetch(asset('joints.json')).then((r) => r.json())])
    const t = (p: string, srgb = true) => tex(p, { srgb, aniso: 8 }), rep = (p: string) => tex(p, { repeat: true, srgb: false })
    const [skin, hair, eye, lash, shoes, a1, a2, a3, twN, lnN] = await Promise.all([t('skin.webp'), t('hair.webp'), t('eye.webp'), t('lash.webp'), t('shoes.webp'), t('ao_shirt.webp', false), t('ao_tee.webp', false), t('ao_trousers.webp', false), rep('tex/twill_n.webp'), rep('tex/linen_n.webp')])
    const S = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
    const cloth = (ao: THREE.Texture, n: THREE.Texture, rp: number, r = 0.88) => { const m = S({ color: 0x888888, roughness: r, map: ao, side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { s.uniforms.uWeave = { value: n }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWeave;')
      .replace('#include <normal_fragment_maps>', `vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(vMapUv*${rp.toFixed(1)}),s1=dFdy(vMapUv*${rp.toFixed(1)}); vec3 mN=texture2D(uWeave,vMapUv*${rp.toFixed(1)}).xyz*2.-1.; vec3 T_=normalize(q0*s1.y-q1*s0.y+1e-9),B_=normalize(-q0*s1.x+q1*s0.x+1e-9); normal=normalize(normal+(T_*mN.x+B_*mN.y)*.35);`)
      // cloth catches a soft rim where fibres stand up
      .replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.)*.22*(reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.02)));\n#include <opaque_fragment>') }; m.customProgramCacheKey = () => 'cloth' + rp; return m }
    const mats: Record<string, THREE.MeshStandardMaterial> = {
      Body: S({ map: skin, roughness: 0.52 }), Eyes: S({ map: eye, roughness: 0.06, transparent: true, alphaTest: 0.02 }), Lashes: S({ map: lash, color: 0x120c0a, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }),
      HairShell: S({ map: hair, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.62 }), HairLocks: S({ map: hair, side: THREE.DoubleSide, roughness: 0.58 }),
      Overshirt: cloth(a1, twN, 9), Collar: cloth(a1, twN, 9), Tee: cloth(a2, lnN, 7, 0.95), Trousers: cloth(a3, twN, 8), Shoes: S({ map: shoes, roughness: 0.6 }),
    }
    for (const k of ['HairShell', 'HairLocks']) { const m = mats[k]; m.alphaToCoverage = true; { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor } } // coverage softens the edge; canvas alpha must stay 1 or the page shows through as a dark rim
    // skin: warm light bleeding through thin and grazing areas; head clip keeps the writing camera clear
    mats.Body.onBeforeCompile = (s) => { s.uniforms.uClip = this.headClip; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRY=position.y;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uClip; varying float vRY;').replace('#include <map_fragment>', '#include <map_fragment>\nif(uClip>.5&&vRY>1.34) discard;')
        .replace('#include <opaque_fragment>', 'float fr_=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.5); outgoingLight+=diffuseColor.rgb*vec3(.55,.16,.08)*fr_*(reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.05))*.35+.10*reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.05)));\n#include <opaque_fragment>') }
    g.scene.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isMesh) { const n = m.name.replace(/[._]?\d+$/, ''); this.meshes[n] = m; if (mats[n]) m.material = mats[n]; m.frustumCulled = false; m.castShadow = !['Eyes', 'Lashes'].includes(n); m.receiveShadow = n !== 'Lashes'; m.userData.pick = 'character' } })
    this.meshes.Lashes && (this.meshes.Lashes.renderOrder = 2)
    this.root.add(g.scene); this.rig = new Rig(g.scene, joints); this.hands = { Left: new Hand(this.rig, 'Left'), Right: new Hand(this.rig, 'Right') }
    this.gripPose = this.hands.Right.solveGrip(0.0048); this.pencilPose = this.hands.Right.solveGrip(0.0038)
    const r = this.rig.restP; this.legLen = r.LeftUpLeg.distanceTo(r.LeftLeg) + r.LeftLeg.distanceTo(r.LeftFoot); this.ankleH = r.LeftFoot.y; this.standH = r.Hips.y; this.hipY = this.standH - 0.012; this.pelvisH = this.hipY
    this.feet = [1, -1].map((s) => { const p = this.homeFoot(s); return { pos: p.clone(), yaw: this.yaw, from: p.clone(), fromYaw: this.yaw, to: p.clone(), toYaw: this.yaw, t: 1, dur: 0.4, lift: 0, pitch: 0, side: s } }); this.lastPos.copy(this.pos)
  }
  wear(o: Outfit) { const c = (n: string, h: string) => { const m = this.meshes[n]?.material as THREE.MeshStandardMaterial; m?.color.set(h) }; c('Overshirt', o.top); c('Collar', o.top); c('Tee', o.tee); c('Trousers', o.legs) }
  dirOf(yaw = this.yaw) { return v3(Math.sin(yaw), 0, Math.cos(yaw)) }
  local(x: number, y: number, z: number) { return v3(x, y, z).applyAxisAngle(Y, this.yaw).add(this.pos) }
  private homeFoot(s: number, yaw = this.yaw, p = this.pos, w = 0.092) { return v3(s * w, 0, 0.0).applyAxisAngle(Y, yaw).add(p).setY(0) }
  /** Ease a hand onto a target (w=1) or let it go back to hanging (w=0). */
  setHand(s: Side, w: number, pos?: V, D?: THREE.Quaternion, pose?: FingerPose, rate = 5) { const h = this.hand[s]; h.wTo = w; h.rate = rate; if (pos) { if (h.w < 0.02) h.pos.copy(pos); h.pos.copy(pos) } if (D) h.D.copy(D); if (pose) h.to = pose }
  /** Orientation that points the fingers along `f` with the palm facing `n`. */
  handD(s: Side, f: V, n: V) { const h = this.hands[s]; return align(h.F, h.N, f, n) }
  /** Put the nib of a held pen exactly at `tip` with the barrel along `up`. */
  penHand(tip: V, up: V, roll: V) { const h = this.hands.Right, p = h.pen(), D = align(p.up, h.A, up, roll); return { D, pos: h.wrist.clone().sub(p.tip).applyQuaternion(D).add(tip) } }
  setFeet(l: V | null, r: V | null, yaw: number, dur = 0.35) { [l, r].forEach((p, i) => { if (!p) return; const f = this.feet[i]; f.from.copy(f.pos); f.fromYaw = f.yaw; f.to.copy(p); f.toYaw = yaw; f.t = 0; f.dur = dur }) }

  update(dt: number, time: number) {
    if (!this.rig) return
    const R = this.rig, k = (r: number) => 1 - Math.exp(-r * dt)
    // ---- feet: a planted foot never moves; stepping is triggered by where the body has gone
    this.vel.copy(this.pos).sub(this.lastPos).divideScalar(Math.max(dt, 1e-3)); this.lastPos.copy(this.pos); const sp = Math.hypot(this.vel.x, this.vel.z), moving = sp > 0.05
    const swinging = this.feet.find((f) => f.t < 1)
    if (!this.seat && !swinging) {
      const err = this.feet.map((f) => { const h = this.homeFoot(f.side); return Math.hypot(f.pos.x - h.x, f.pos.z - h.z) + Math.abs(wrap(f.yaw - this.yaw)) * 0.16 })
      const i = moving ? this.stepSide : err[0] > err[1] ? 0 : 1
      if (moving || err[i] > 0.035) { const f = this.feet[i], dur = moving ? clamp(0.46 - sp * 0.06, 0.32, 0.46) : 0.34; f.from.copy(f.pos); f.fromYaw = f.yaw; const lead = v3(this.vel.x, 0, this.vel.z).multiplyScalar(dur * 1.5 + 0.02); f.to.copy(this.homeFoot(f.side, this.yaw, this.pos, moving ? 0.068 : 0.092)).add(lead); f.toYaw = this.yaw; f.dur = dur; f.t = 0; this.stepSide = 1 - i }
    }
    for (const f of this.feet) if (f.t < 1) { f.t = Math.min(1, f.t + dt / f.dur); const e = ease(f.t), stride = f.from.distanceTo(f.to); f.pos.lerpVectors(f.from, f.to, e); f.yaw = f.fromYaw + wrap(f.toYaw - f.fromYaw) * e; f.lift = Math.sin(Math.PI * f.t) * Math.min(0.095, 0.025 + stride * 0.11); f.pitch = (f.t < 0.5 ? Math.sin(f.t * Math.PI * 2) * 0.55 : -Math.sin((f.t - 0.5) * Math.PI * 2) * 0.28) * Math.min(1, stride * 1.7) } else { f.lift = 0; f.pitch *= 1 - k(18) }
    // ---- pelvis
    const spread = this.feet[0].pos.distanceTo(this.feet[1].pos), wantH = this.pelvisH - (this.seat ? 0 : Math.min(0.05, spread * spread * 0.075)); this.bob += (wantH - this.bob) * (this.bob ? k(16) : 1)
    const mid = this.feet[0].pos.clone().add(this.feet[1].pos).multiplyScalar(0.5), breath = Math.sin(time * 1.5) * 0.5 + 0.5, idle = moving || this.seat ? 0 : 1; this.idleT += (idle - this.idleT) * k(2)
    const swaySide = Math.sin(time * 0.37) * 0.014 * this.idleT + (swinging && !this.seat ? -(swinging.side) * 0.016 : 0), side = v3(1, 0, 0).applyAxisAngle(Y, this.yaw)
    this.phase += (swaySide - this.phase) * k(7)
    const hipYaw = this.seat ? this.yaw : this.yaw + clamp(wrap((this.feet[0].yaw + this.feet[1].yaw) / 2 - this.yaw), -0.3, 0.3) * 0.5 + clamp(v3().subVectors(this.feet[0].pos, this.feet[1].pos).dot(this.dirOf()), -0.4, 0.4) * -0.28
    const pel = this.pos.clone().addScaledVector(side, this.phase).setY(this.bob); if (!this.seat && !moving) { pel.x = lerp(pel.x, mid.x, 0.2); pel.z = lerp(pel.z, mid.z, 0.2) }
    R.P.Hips.copy(pel); const qy = axisQ(Y, hipYaw), fwdLean = this.lean + (moving ? clamp(this.vel.dot(this.dirOf()), -1, 1.4) * 0.045 : 0)
    R.D.Hips.copy(qy).multiply(axisQ(v3(1, 0, 0), fwdLean * 0.22 + (this.seat ? -0.10 : 0.02))).multiply(axisQ(v3(0, 0, 1), this.phase * 1.3))
    const up = axisQ(Y, this.yaw + this.twist), bend = (f: number, b: number) => up.clone().multiply(axisQ(v3(1, 0, 0), f)).multiply(axisQ(v3(0, 0, 1), b))
    const br = breath * 0.010
    R.place('Spine'); R.D.Spine.copy(R.D.Hips).slerp(bend(fwdLean * 0.45, 0), 0.4); R.place('Spine1'); R.D.Spine1.copy(R.D.Hips).slerp(bend(fwdLean * 0.75, -this.phase * 0.8), 0.75); R.place('Spine2'); R.D.Spine2.copy(bend(fwdLean + (this.seat ? 0.05 : 0.03) - br, -this.phase * 0.9))
    // ---- head and eyes: eyes lead, head follows
    R.place('Neck'); const chest = R.D.Spine2; const headAt = R.P.Neck.clone().add(v3(0, 0.12, 0).applyQuaternion(chest))
    const fwd = this.dirOf(this.yaw + this.twist), goal = this.look ?? headAt.clone().addScaledVector(fwd, 3).add(v3(Math.sin(time * 0.23) * 0.5, -0.12 + Math.sin(time * 0.31) * 0.12, Math.cos(time * 0.19) * 0.4)); this.lookQ.lerp(goal, k(this.look ? 5 : 1.6))
    const ld = this.lookQ.clone().sub(headAt), ly = clamp(wrap(Math.atan2(ld.x, ld.z) - (this.yaw + this.twist)), -1.15, 1.15), lp = clamp(-Math.atan2(ld.y, Math.hypot(ld.x, ld.z)), -0.6, 1.0)
    const hq = (f: number) => up.clone().multiply(axisQ(Y, ly * f * 0.82)).multiply(axisQ(v3(1, 0, 0), lp * f * 0.86 + 0.02)); R.D.Neck.copy(chest).slerp(hq(1), 0.45); R.place('Head'); R.D.Head.copy(hq(1))
    for (const s of ['Left', 'Right'] as Side[]) { const e = s + 'Eye'; if (!R.bones[e]) continue; R.place(e); const to = this.lookQ.clone().sub(R.P[e]).normalize().applyQuaternion(R.D.Head.clone().invert()); R.D[e].copy(R.D.Head).multiply(axisQ(Y, clamp(Math.atan2(to.x, to.z), -0.5, 0.5))).multiply(axisQ(v3(1, 0, 0), clamp(-Math.asin(clamp(to.y, -1, 1)), -0.35, 0.35))) }
    // ---- legs
    for (const [i, s] of (['Left', 'Right'] as Side[]).entries()) {
      const f = this.feet[i]; R.place(s + 'UpLeg'); const fd = axisQ(Y, f.yaw + f.side * 0.10).multiply(axisQ(v3(1, 0, 0), f.pitch)), heel = Math.max(0, f.pitch) * 0.12
      const an = v3(0, this.ankleH, 0).add(v3(0, 0, -Math.max(0, f.pitch) * 0.02).applyAxisAngle(Y, f.yaw)).add(f.pos); an.y += f.lift + heel; const hip = R.P[s + 'UpLeg'], rch = an.distanceTo(hip)
      if (rch > this.legLen * 0.998 && !this.seat) { const over = rch - this.legLen * 0.998; an.y += over * 0.9; fd.multiply(axisQ(v3(1, 0, 0), clamp(over * 6, 0, 0.6))) }
      const knee = this.dirOf(lerp(f.yaw, this.yaw, 0.4) + f.side * 0.12); knee.y = 0.12; R.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', an, knee, v3(0, 0, -1), fd, 0); R.place(s + 'ToeBase'); R.D[s + 'ToeBase'].copy(axisQ(Y, f.yaw + f.side * 0.10)).multiply(axisQ(v3(1, 0, 0), Math.min(0, f.pitch)))
    }
    // ---- arms: hang and swing against the legs, blended with explicit targets
    for (const s of ['Left', 'Right'] as Side[]) {
      const h = this.hand[s], sg = s === 'Left' ? 1 : -1, opp = this.feet[s === 'Left' ? 1 : 0]; h.w += (h.wTo - h.w) * k(h.rate); if (Math.abs(h.wTo - h.w) < 0.002) h.w = h.wTo
      const swing = moving ? clamp(v3().subVectors(opp.pos, this.pos).dot(this.dirOf()), -0.45, 0.45) * 0.62 : 0
      R.place(s + 'Shoulder'); R.D[s + 'Shoulder'].copy(chest).multiply(axisQ(v3(0, 0, 1), -sg * 0.05)); R.place(s + 'Arm'); const S = R.P[s + 'Arm']
      const hang = v3(sg * (0.085 + 0.012 * breath), -0.485 + Math.abs(swing) * 0.10, 0.045 + swing + (moving ? 0.03 : 0)).applyQuaternion(up).add(S), hf = v3(-sg * 0.10, -1, 0.18 + swing * 0.9).applyQuaternion(up), hn = v3(-sg, -0.05, -0.18).applyQuaternion(up), D = this.handD(s, hf, hn)
      const w = ease(h.w), T = hang.lerp(h.pos, w); if (w > 0.001 && w < 0.999) T.y += Math.sin(Math.PI * w) * 0.045; D.slerp(h.D, w)
      const pole = v3(sg * 0.35, -0.25, -1).applyQuaternion(up); if (h.pole) pole.lerp(h.pole, w); R.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', T, pole, v3(0, 0, 1), D, 0.6)
      h.pose = mixPose(h.pose, h.to, k(9)); this.hands[s].apply(h.pose)
    }
    // ---- face
    this.blinkAt -= dt; if (this.blinkAt < 0) { this.blink = 1; this.blinkAt = 2.2 + ((Math.sin(time * 12.9898) * 43758.5) % 1 + 1) % 1 * 3.8 } this.blink = Math.max(0, this.blink - dt * 5.5); const b = this.blink > 0 ? Math.sin(Math.PI * Math.min(1, 1 - this.blink)) : 0
    this.focus += ((this.seat && this.look ? 1 : 0) - this.focus) * k(2)
    for (const n of ['Body', 'Lashes']) { const m = this.meshes[n]; if (!m?.morphTargetDictionary) continue; const set = (t: string, v: number) => { const i = m.morphTargetDictionary![t]; if (i !== undefined) m.morphTargetInfluences![i] = v }; set('blink', Math.max(b, this.look && this.lookQ.y < 1.0 ? 0.30 : 0)); set('smile', this.mood * 0.8); set('browUp', this.mood * 0.25); set('focus', this.focus * 0.35) }
    R.commit()
    if (this.held) this.poseHeld()
  }
  /** World pose of a pen in the right hand, straight from the posed bones. */
  penPose() { const h = this.hands.Right, p = h.pen(), D = this.rig.D.RightHand; return { tip: p.tip.clone().sub(h.wrist).applyQuaternion(D).add(this.rig.P.RightHand), up: p.up.clone().applyQuaternion(D) } }
  private poseHeld() { const o = this.held!; if (o.userData.pen) { const p = this.penPose(); o.position.copy(p.tip); o.quaternion.setFromUnitVectors(Y, p.up) } else { const s = this.heldBy, D = this.rig.D[s + 'Hand'], h = this.hands[s]; const off: V = o.userData.grip ?? v3(); o.position.copy(this.rig.P[s + 'Hand']).add(h.F.clone().multiplyScalar(off.x).addScaledVector(h.N, off.y).addScaledVector(h.A, off.z).applyQuaternion(D)); o.quaternion.copy(D).multiply(o.userData.gripQ ?? new THREE.Quaternion()) } }
  headHidden(on: boolean) { this.headClip.value = on ? 1 : 0; for (const n of ['Eyes', 'Lashes', 'HairShell', 'HairLocks']) if (this.meshes[n]) this.meshes[n].visible = !on }
}

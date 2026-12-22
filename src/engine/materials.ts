import * as THREE from 'three'
import { tex } from './textures'
/** Uniforms shared by every baked surface. gi: sky, sun bounce, warm lamps, night lamps, desk lamp (linear RGB x strength). */
export const GI = { a: { value: null as THREE.Texture | null }, b: { value: null as THREE.Texture | null }, gi: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) }, occ: { value: 1 } }
export const EXT = { amb: { value: new THREE.Vector3(0.4, 0.5, 0.7) }, ground: { value: new THREE.Vector3(0.2, 0.18, 0.15) }, fog: { value: new THREE.Vector3(0.6, 0.7, 0.8) }, glow: { value: 0 }, wet: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, sunK: { value: 0 } }
const NOISE = `float h_(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n_(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h_(i),h_(i+vec2(1,0)),f.x),mix(h_(i+vec2(0,1)),h_(i+vec2(1,1)),f.x),f.y);} float wear_(vec3 w,vec3 n){vec2 p=abs(n.y)>.6?w.xz:abs(n.x)>.6?w.zy:w.xy;return n_(p*.7)*.45+n_(p*3.1)*.3+n_(p*17.)*.25;}`
const noLocalLights = THREE.ShaderChunk.lights_fragment_begin.replace(/#if \( NUM_POINT_LIGHTS > 0 \)[^\n]*/, '#if 0').replace(/#if \( NUM_SPOT_LIGHTS > 0 \)[^\n]*/, '#if 0')
export function baked(m: THREE.MeshStandardMaterial, lantern = false) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLmA: GI.a, uLmB: GI.b, uGi: GI.gi, uOcc: GI.occ })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; varying vec2 vLm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLm=uv1;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLmA,uLmB; uniform vec3 uGi[5]; uniform float uOcc; varying vec2 vLm;')
      .replace('#include <lights_fragment_begin>', noLocalLights)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec4 lA=pow(texture2D(uLmA,vLm),vec4(2.2)); float lB=pow(texture2D(uLmB,vLm).r,2.2);
        vec3 lE=lA.r*uGi[0]+lA.g*uGi[1]+lA.b*uGi[2]+lA.a*uGi[3]+lB*uGi[4];
        irradiance=lE*PI${lantern ? '*.0+uGi[0]*.42+uGi[2]*.10' : ''}; radiance*=clamp(dot(lE,vec3(.45))*uOcc+.12,0.,1.);`)
  }
  m.customProgramCacheKey = () => 'baked' + lantern; return m
}
export function outdoors(m: THREE.MeshStandardMaterial, extra?: { frag?: string; key?: string; head?: string; vert?: string; uniforms?: Record<string, THREE.IUniform> }) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uAmb: EXT.amb, uGround: EXT.ground, uFogC: EXT.fog, uGlow: EXT.glow, uWet: EXT.wet }, extra?.uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWN;' + (extra?.head ?? '')).replace('#include <project_vertex>', `#include <project_vertex>\n vec4 w_=vec4(transformed,1.); vec3 n_=objectNormal;\n#ifdef USE_INSTANCING\n w_=instanceMatrix*w_; n_=mat3(instanceMatrix)*n_;\n#endif\n vW=(modelMatrix*w_).xyz; vWN=normalize(mat3(modelMatrix)*n_);` + (extra?.vert ?? ''))
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uAmb,uGround,uFogC; uniform float uGlow,uWet; varying vec3 vW; varying vec3 vWN;' + NOISE + (extra?.head ?? ''))
      .replace('#include <lights_fragment_begin>', noLocalLights)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n irradiance=mix(uGround,uAmb,.5+.5*vWN.y)*PI; radiance=mix(uGround,uAmb,.6);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (extra?.frag ?? ''))
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n { float d_=length(vW-cameraPosition); gl_FragColor.rgb=mix(gl_FragColor.rgb,uFogC,1.-exp(-d_*d_*.0000125)); }`)
  }
  m.customProgramCacheKey = () => 'out' + (extra?.key ?? ''); m.envMapIntensity = 0; return m
}
type Spec = { t?: string; c?: number; r?: number; m?: number; n?: number; side?: boolean; vc?: boolean; em?: number }
const SPEC: Record<string, Spec> = {
  oak: { t: 'oak', r: 0.56, n: 0.5 }, cedar: { t: 'cedar', r: 0.6, n: 0.6 }, walnut: { t: 'walnut', r: 0.42, n: 0.35 }, floor: { t: 'floor', r: 0.4, n: 0.55 }, plaster: { t: 'plaster', r: 0.95, n: 0.35 }, hall: { t: 'plaster', c: 0xe8dcc8, r: 0.95, n: 0.3 },
  rug: { t: 'rug', r: 1, n: 1 }, cream: { t: 'linen', c: 0xefe4d0, r: 0.95, n: 0.6, side: true }, accent: { t: 'linen', c: 0xb4491d, r: 0.92, n: 0.7 }, leather: { t: 'leather', c: 0x2b2522, r: 0.5, n: 0.7 },
  metal: { c: 0xb79a6a, r: 0.32, m: 0.9 }, black: { c: 0x141414, r: 0.5 }, ceramic: { t: 'paper', c: 0xcfc3b0, r: 0.45, n: 0.4 }, leaf: { c: 0x2f5a27, r: 0.5, side: true }, bark: { t: 'bark', r: 0.95, n: 1 }, soil: { c: 0x2c2018, r: 1 },
  shoji: { t: 'paper', c: 0xfff6e2, r: 0.95, em: 1 }, em_globe: { c: 0xf6e3cc, r: 0.9, side: true, em: 1 }, em_andon: { c: 0xfaf0dc, r: 0.95, em: 1 }, em_candle: { c: 0xf3e6cf, r: 0.6, em: 1 }, em_lamp: { c: 0xfff4e0, r: 0.5, em: 1 },
  art: { t: 'paper', c: 0xf2ead8, r: 0.95, n: 0.3 }, books: { t: 'linen', r: 0.75, n: 0.3, vc: true }, glass: { c: 0xffffff, r: 0.04 },
}
export const emissive: Record<string, THREE.MeshStandardMaterial[]> = {}
export const tinted: Record<string, THREE.MeshStandardMaterial[]> = {}
const done = new Map<string, Promise<THREE.MeshStandardMaterial>>()
export function material(name: string, isBaked: boolean) {
  const key = name + isBaked
  if (!done.has(key)) done.set(key, (async () => {
    const s = SPEC[name] ?? { c: 0x999999, r: 0.8 }
    const m = new THREE.MeshStandardMaterial({ color: s.c ?? 0xffffff, roughness: s.r ?? 0.8, metalness: s.m ?? 0, side: s.side ? THREE.DoubleSide : THREE.FrontSide, vertexColors: !!s.vc })
    if (s.t) { m.map = await tex(`tex/${s.t}.webp`, { srgb: true, repeat: true }); m.normalMap = await tex(`tex/${s.t}_n.webp`, { repeat: true }); m.normalScale.setScalar(s.n ?? 0.5) }
    if (s.em) { m.emissive.set(0xffb066); m.emissiveIntensity = 0; (emissive[name] ??= []).push(m) }
    if (name === 'glass') { m.transparent = true; m.opacity = 0.1; m.depthWrite = false; m.envMapIntensity = 1.6 }
    m.name = name; (tinted[name] ??= []).push(m); return isBaked ? baked(m, !!s.em) : m
  })())
  return done.get(key)!
}

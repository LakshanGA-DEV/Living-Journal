import * as THREE from 'three'
import { CONFIG } from '../config'
/** Compass direction -> world. The window wall (-z) looks toward CONFIG.windowAzimuth. */
export function compass(alt: number, az: number, out = new THREE.Vector3()) { const R = Math.PI / 180, d = (az - CONFIG.windowAzimuth) * R, h = alt * R; return out.set(Math.sin(d) * Math.cos(h), Math.sin(h), -Math.cos(d) * Math.cos(h)) }
type C3 = [number, number, number]
const KEY: { a: number; zen: C3; hor: C3; glow: C3; sun: C3; e: number }[] = [
  { a: -18, zen: [0.006, 0.009, 0.022], hor: [0.018, 0.022, 0.042], glow: [0.0, 0.0, 0.0], sun: [0, 0, 0], e: 0.012 },
  { a: -9, zen: [0.016, 0.028, 0.075], hor: [0.075, 0.075, 0.13], glow: [0.10, 0.04, 0.03], sun: [0, 0, 0], e: 0.03 },
  { a: -4, zen: [0.045, 0.085, 0.21], hor: [0.40, 0.25, 0.24], glow: [0.55, 0.20, 0.08], sun: [0, 0, 0], e: 0.11 },
  { a: 0, zen: [0.10, 0.17, 0.36], hor: [0.85, 0.50, 0.32], glow: [1.10, 0.42, 0.12], sun: [1.6, 0.55, 0.16], e: 0.28 },
  { a: 5, zen: [0.15, 0.27, 0.52], hor: [0.95, 0.68, 0.46], glow: [0.95, 0.48, 0.18], sun: [3.6, 1.85, 0.75], e: 0.55 },
  { a: 14, zen: [0.16, 0.33, 0.66], hor: [0.84, 0.80, 0.74], glow: [0.5, 0.34, 0.18], sun: [4.6, 3.35, 2.1], e: 0.86 },
  { a: 32, zen: [0.13, 0.32, 0.72], hor: [0.68, 0.80, 0.92], glow: [0.26, 0.22, 0.16], sun: [5.0, 4.35, 3.5], e: 1.0 },
  { a: 90, zen: [0.11, 0.30, 0.74], hor: [0.62, 0.78, 0.94], glow: [0.2, 0.19, 0.16], sun: [5.2, 4.75, 4.1], e: 1.08 },
]
const mix = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export function skyState(alt: number) { let i = 0; while (i < KEY.length - 2 && KEY[i + 1].a < alt) i++; const a = KEY[i], b = KEY[i + 1], u = Math.min(1, Math.max(0, (alt - a.a) / (b.a - a.a))), t = u * u * (3 - 2 * u); return { zen: mix(a.zen, b.zen, t), hor: mix(a.hor, b.hor, t), glow: mix(a.glow, b.glow, t), sun: mix(a.sun, b.sun, t), e: a.e + (b.e - a.e) * t } }
export class Sky {
  mesh: THREE.Mesh; u = { zen: { value: new THREE.Vector3() }, hor: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Vector3() }, moonD: { value: new THREE.Vector3(0, -1, 0) }, moonP: { value: 0.5 }, night: { value: 0 }, cover: { value: 0.4 }, t: { value: 0 }, rain: { value: 0 }, star: { value: new THREE.Matrix3() } }
  constructor(octaves = 5) {
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.u, defines: { OCT: octaves }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 zen,hor,glow,sunD,sunC,moonD; uniform float moonP,night,cover,t,rain; uniform mat3 star;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; mat2 r=mat2(.8,.6,-.6,.8); for(int i=0;i<OCT;i++){ s+=a*n(p); p=r*p*2.03+7.1; a*=.5; } return s; }
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.); float mu=dot(v,sunD);
        vec3 c=mix(hor,zen,pow(clamp(y*1.25,0.,1.),.52)); c+=glow*pow(max(mu*.5+.5,0.),7.)*exp(-y*3.4); c+=glow*.35*exp(-y*9.)*smoothstep(-.4,.6,mu);
        c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.86,.9,.95),rain*.75);
        // sun disc and aureole
        c+=sunC*(smoothstep(.99985,.99996,mu)*7.+pow(max(mu,0.),900.)*.55+pow(max(mu,0.),60.)*.05)*(1.-rain*.9);
        if(night>.01){ vec3 q=star*v*170.; vec3 g=floor(q); float r=h3(g); vec3 o=fract(q)-.5; float s=smoothstep(.9925,1.,r)*smoothstep(.34,.0,length(o)); float tw=.75+.25*sin(t*2.6+r*900.); c+=s*tw*night*vec3(.95,.97,1.05)*1.25*smoothstep(.0,.25,v.y)*(1.-rain);
          float mm=dot(v,moonD); if(mm>.99){ vec3 ux=normalize(cross(vec3(0,1,0),moonD)),uy=cross(moonD,ux); vec2 p=vec2(dot(v,ux),dot(v,uy))/.0165; float l=length(p); if(l<1.){ vec3 nn=vec3(p,sqrt(1.-l*l)); float ph=moonP*6.28318; float li=smoothstep(-.06,.16,dot(nn,vec3(sin(ph),0.,-cos(ph)))); c=mix(c,vec3(.95,.93,.85)*(.62+.38*fbm(p*2.4+3.))*1.15*li+c*(1.-li),smoothstep(1.,.93,l)*night); } } c+=night*vec3(.10,.11,.14)*pow(max(mm,0.),240.)*(.3+.7*(1.-abs(moonP*2.-1.))); }
        if(v.y>.015){ vec2 p=v.xz/(v.y+.11)*1.15+vec2(t*.0052,t*.0021); float f=fbm(p+fbm(p*1.7)*.45); float m=smoothstep(.78-cover*.62,1.02-cover*.42,f); if(m>.001){ float f2=fbm(p+sunD.xz*.22+.02); float lit=clamp(.62+(f-f2)*2.2,.22,1.15); vec3 cl=mix(zen*.5+hor*.42,hor*.72+sunC*.085+glow*.30,lit)*mix(1.,.55,rain); cl+=sunC*.045*pow(max(mu,0.),10.)*(1.-m); c=mix(c,cl,m*smoothstep(.015,.14,v.y)*.94); } }
        if(v.y<0.) c=mix(hor,hor*.55,clamp(-v.y*4.,0.,1.));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -1
  }
}

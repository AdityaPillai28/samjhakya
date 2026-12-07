// The voice orb — SamjhaKya's one visual signature (three.js).
// A noise-displaced sphere with a fresnel rim and a fine particle halo. Each mic
// state has its own motion signature and the orb eases between them:
//   idle      slow breathing          listening  open, rippling, halo bright
//   thinking  tight fast swirl        speaking   rhythmic speech-like pulse
//   error     agitated, warmer
// Pauses off-screen / in background tabs, honours prefers-reduced-motion, and the
// caller shows a CSS fallback if WebGL is unavailable.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';
export type OrbTone = 'light' | 'dark';

interface Motion {
  amp: number; // surface displacement
  freq: number; // noise frequency
  speed: number; // noise flow speed
  pulse: number; // radial pulse depth
  rate: number; // pulse rate (rad/s)
  halo: number; // particle opacity
  spin: number; // halo rotation speed
  scale: number;
  heat: number; // 0..1 shifts colour toward the hot tint
}

const MOTION: Record<OrbState, Motion> = {
  idle: { amp: 0.055, freq: 0.9, speed: 0.18, pulse: 0.018, rate: 1.3, halo: 0.3, spin: 0.04, scale: 1.0, heat: 0.1 },
  listening: { amp: 0.1, freq: 1.3, speed: 0.7, pulse: 0.035, rate: 3.2, halo: 0.85, spin: 0.14, scale: 1.06, heat: 0.4 },
  thinking: { amp: 0.075, freq: 2.0, speed: 1.5, pulse: 0.012, rate: 2.0, halo: 0.55, spin: 0.55, scale: 0.97, heat: 0.25 },
  speaking: { amp: 0.06, freq: 1.0, speed: 0.4, pulse: 0.05, rate: 6.5, halo: 0.6, spin: 0.09, scale: 1.03, heat: 0.3 },
  error: { amp: 0.16, freq: 2.8, speed: 2.2, pulse: 0.03, rate: 9.0, halo: 0.4, spin: 0.3, scale: 1.0, heat: 1.0 },
};

const PALETTE: Record<OrbTone, { deep: string; light: string; rim: string; hot: string; dots: string }> = {
  dark: { deep: '#04203F', light: '#9CC9FF', rim: '#E3F1FF', hot: '#38BDF8', dots: '#DCE9FD' },
  light: { deep: '#0A2A55', light: '#4F91EE', rim: '#BCD5FB', hot: '#1A6FE0', dots: '#0B5CC9' },
};

// Ashima / Stefan Gustavson 3D simplex noise
const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const VERT = /* glsl */ `
uniform float uTime, uAmp, uFreq, uFlow, uPulse, uPhase;
varying float vDisp;
varying vec3 vNormal;
varying vec3 vView;
${NOISE}
float field(vec3 p){
  float n = snoise(p * uFreq + vec3(0.0, uFlow, uFlow * 0.6));
  n += 0.22 * snoise(p * uFreq * 2.3 - vec3(uFlow * 0.7));
  return n;
}
void main(){
  vec3 p = position;
  float d = field(p) * uAmp + sin(uPhase + p.y * 2.2) * uPulse;
  vec3 displaced = p + normal * d;
  // finite-difference normal so the light follows the moving surface
  float e = 0.02;
  vec3 t = normalize(cross(normal, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
  vec3 b = normalize(cross(normal, t));
  vec3 pt = p + t * e; vec3 pb = p + b * e;
  vec3 dt = pt + normalize(pt) * (field(pt) * uAmp + sin(uPhase + pt.y * 2.2) * uPulse);
  vec3 db = pb + normalize(pb) * (field(pb) * uAmp + sin(uPhase + pb.y * 2.2) * uPulse);
  vec3 n = normalize(cross(dt - displaced, db - displaced));
  vNormal = normalize(normalMatrix * n);
  vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
  vView = normalize(-mv.xyz);
  vDisp = d;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform vec3 uDeep, uLight, uRim, uHot;
uniform float uHeat;
varying float vDisp;
varying vec3 vNormal;
varying vec3 vView;
void main(){
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  vec3 lightDir = normalize(vec3(-0.5, 0.8, 0.65));
  float diff = clamp(dot(n, lightDir) * 0.5 + 0.5, 0.0, 1.0);
  float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.2);
  // soft luminous body: dark core, light falls in from upper left, surface ripples tint it
  vec3 body = mix(uDeep, uLight, pow(diff, 1.6) + vDisp * 1.6);
  body = mix(body, uHot, uHeat * 0.45 * smoothstep(0.15, 0.85, diff));
  // inner glow toward the silhouette, like light inside glass
  vec3 glow = uRim * fres * 1.15;
  // two speculars: a sharp highlight and a broad sheen
  vec3 h = normalize(lightDir + v);
  float spec = pow(max(dot(n, h), 0.0), 90.0) * 0.55 + pow(max(dot(n, h), 0.0), 12.0) * 0.08;
  vec3 col = body + glow + vec3(spec);
  gl_FragColor = vec4(col, 1.0);
}`;

function fibonacciSphere(count: number, radius: number): Float32Array {
  const out = new Float32Array(count * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const jitter = radius * (1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.08);
    out[i * 3] = Math.cos(th) * r * jitter;
    out[i * 3 + 1] = y * jitter;
    out[i * 3 + 2] = Math.sin(th) * r * jitter;
  }
  return out;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function Orb({ state = 'idle', tone = 'dark', className = '' }: { state?: OrbState; tone?: OrbTone; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef<Motion>(MOTION[state]);
  const [failed, setFailed] = useState(false);
  target.current = MOTION[state];

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setFailed(true);
      return;
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    camera.position.set(0, 0, 4.5);

    const pal = PALETTE[tone];
    const uniforms = {
      uTime: { value: 0 },
      uAmp: { value: MOTION.idle.amp },
      uFreq: { value: MOTION.idle.freq },
      uFlow: { value: 0 },
      uPulse: { value: 0 },
      uPhase: { value: 0 },
      uHeat: { value: MOTION.idle.heat },
      uDeep: { value: new THREE.Color(pal.deep) },
      uLight: { value: new THREE.Color(pal.light) },
      uRim: { value: new THREE.Color(pal.rim) },
      uHot: { value: new THREE.Color(pal.hot) },
    };
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 96),
      new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG }),
    );
    scene.add(orb);

    const haloGeo = new THREE.BufferGeometry();
    haloGeo.setAttribute('position', new THREE.BufferAttribute(fibonacciSphere(1100, 1.28), 3));
    const haloMat = new THREE.PointsMaterial({
      color: new THREE.Color(pal.dots),
      size: tone === 'dark' ? 0.014 : 0.012,
      sizeAttenuation: true,
      transparent: true,
      opacity: MOTION.idle.halo,
      depthWrite: false,
    });
    const halo = new THREE.Points(haloGeo, haloMat);
    halo.rotation.x = 0.35;
    scene.add(halo);

    const current: Motion = { ...MOTION.idle };
    const resize = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    let raf = 0;
    let last = performance.now();
    let flow = 0;
    let phase = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!visible || document.hidden) return;
      const k = 1 - Math.exp(-dt * 2.6);
      const t = target.current;
      (Object.keys(current) as (keyof Motion)[]).forEach((key) => {
        current[key] += (t[key] - current[key]) * k;
      });
      const slow = reduced ? 0.12 : 1;
      flow += dt * current.speed * slow;
      phase += dt * current.rate * slow;
      uniforms.uTime.value += dt;
      uniforms.uFlow.value = flow;
      uniforms.uPhase.value = phase;
      uniforms.uAmp.value = current.amp;
      uniforms.uFreq.value = current.freq;
      uniforms.uPulse.value = reduced ? 0 : current.pulse;
      uniforms.uHeat.value = current.heat;
      orb.scale.setScalar(current.scale);
      orb.rotation.y += dt * 0.08 * slow;
      halo.rotation.y += dt * current.spin * slow;
      halo.rotation.z += dt * current.spin * 0.3 * slow;
      halo.scale.setScalar(current.scale * (1 + Math.sin(phase * 0.5) * current.pulse * 0.6));
      haloMat.opacity = current.halo;
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      orb.geometry.dispose();
      (orb.material as THREE.Material).dispose();
      haloGeo.dispose();
      haloMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [tone]);

  if (failed) return <OrbFallback state={state} tone={tone} className={className} />;
  // the caller positions the orb (e.g. "absolute inset-0"); default to an in-flow box
  return <div ref={host} className={className || 'relative h-full w-full'} aria-hidden />;
}

/** CSS stand-in: shown while three.js loads and when WebGL is unavailable. */
export function OrbFallback({ state = 'idle', tone = 'dark', className = '' }: { state?: OrbState; tone?: OrbTone; className?: string }) {
  const bg =
    tone === 'dark'
      ? 'radial-gradient(circle at 34% 30%, #CFE4FF 0%, #1A6FE0 38%, #0A2A55 72%, #061629 100%)'
      : 'radial-gradient(circle at 34% 30%, #8DB8F6 0%, #0B5CC9 40%, #0E3166 78%)';
  return (
    <div className={`relative grid place-items-center ${className}`} aria-hidden>
      <div
        className={`w-[62%] aspect-square rounded-full ${state === 'listening' ? 'scale-105' : ''} ${state === 'error' ? 'animate-shake' : 'animate-breathe'} transition-transform duration-700`}
        style={{ background: bg, boxShadow: tone === 'dark' ? '0 0 80px -10px rgba(200,85,61,0.45)' : '0 30px 60px -30px rgba(21,21,21,0.5)' }}
      />
    </div>
  );
}

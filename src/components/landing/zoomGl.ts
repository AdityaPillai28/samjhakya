// One WebGL canvas draws the whole Powers-of-Ten dive: the layer filling the frame, the next layer
// arriving as a soft-edged window at its centre, and the film grain, in a single draw call.
// It redraws only when the scroll position changes (animation-performance: no per-frame mask
// repaints, no full-screen DOM layers scaling 5x).

const VERT = `attribute vec2 a; varying vec2 v; void main(){ v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 v;
uniform sampler2D uA;      // layer filling the frame
uniform sampler2D uB;      // next layer, arriving
uniform float uSA;         // scale of A (>= 1)
uniform float uSB;         // scale of B (< 1 while arriving)
uniform float uMix;        // how far B has arrived (0..1)
uniform float uR;          // radius of B's soft window, in B's own half-extents
uniform vec2 uFit;         // cover-fit factor (visible fraction of the picture on each axis)
uniform vec2 uRes;
uniform float uDark;       // 0 light picture, 1 dark: tunes vignette and grain
uniform vec2 uF;           // where in A the next picture lives (A's uv, y up)
uniform float uZ;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 base = 0.5 + (v - 0.5) * uFit;                 // screen -> picture (object-fit: cover)
  // zoom toward the focus while easing it to the centre, so the next picture lands centred
  vec2 s = uF + (0.5 - uF) * (uSA - 1.0) / (uZ - 1.0);
  vec2 ua = uF + (base - s) / uSA;
  vec3 col = texture2D(uA, vec2(ua.x, 1.0 - ua.y)).rgb;
  if (uMix > 0.0) {
    vec2 ub = 0.5 + (base - s) / uSB;                 // where this pixel lands inside B
    vec2 q = (ub - 0.5) * 2.0;                         // -1..1 across B
    float d = length(q * vec2(1.0, 0.82));
    float m = 1.0 - smoothstep(uR * 0.62, uR, d);      // feathered window, edges soft at any size
    float inside = (1.0 - smoothstep(0.8, 1.0, abs(q.x))) * (1.0 - smoothstep(0.8, 1.0, abs(q.y)));
    vec3 cb = texture2D(uB, vec2(ub.x, 1.0 - ub.y)).rgb;
    col = mix(col, cb, clamp(uMix * m * inside, 0.0, 1.0));
  }
  // lens: gentle vignette, darker on the dark pictures
  vec2 c = v - 0.5;
  col *= 1.0 - dot(c, c) * mix(0.42, 0.75, uDark);
  // film grain, fixed per pixel (static: costs nothing between scroll events)
  float g = hash(floor(v * uRes)) - 0.5;
  col += g * mix(0.05, 0.07, uDark);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface ZoomGl {
  /** draw for scroll position p (0 .. layers-1); `dark` tunes grain/vignette */
  draw(p: number, dark: number): void;
  resize(): void;
  destroy(): void;
}

const Z = 5;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far layer i has arrived at scroll position p (shared with the DOM fallback). */
export const arrival = (i: number, p: number) => (i === 0 ? 1 : smooth(i - 0.92, i - 0.18, p));
export const windowRadius = (i: number, p: number) => 0.5 + 2.6 * smooth(i - 0.95, i - 0.05, p);
export const ZOOM_FACTOR = Z;

export async function createZoomGl(canvas: HTMLCanvasElement, sources: string[], imageAspect: number, focus: [number, number][] = []): Promise<ZoomGl | null> {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const u = (n: string) => gl.getUniformLocation(prog, n);
  const U = { A: u('uA'), B: u('uB'), SA: u('uSA'), SB: u('uSB'), Mix: u('uMix'), R: u('uR'), Fit: u('uFit'), Res: u('uRes'), Dark: u('uDark'), F: u('uF'), Zu: u('uZ') };
  gl.uniform1i(U.A, 0);
  gl.uniform1i(U.B, 1);
  gl.uniform1f(U.Zu, Z);

  // load every layer before the first draw, so the dive never shows a blank frame
  const images = await Promise.all(
    sources.map(
      (src) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        }),
    ),
  ).catch(() => null);
  if (!images) return null;
  const textures = images.map((img) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    return t;
  });

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    const screen = w / h;
    // object-fit: cover — the visible fraction of the picture on each axis
    gl.uniform2f(U.Fit, screen > imageAspect ? 1 : screen / imageAspect, screen > imageAspect ? imageAspect / screen : 1);
    gl.uniform2f(U.Res, w, h);
  };
  resize();

  const last = textures.length - 1;
  return {
    resize,
    draw(p, dark) {
      const k = Math.max(0, Math.min(last, Math.floor(p)));
      const next = Math.min(last, k + 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures[k]);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, textures[next]);
      gl.uniform1f(U.SA, Math.pow(Z, p - k));
      gl.uniform1f(U.SB, Math.pow(Z, p - next));
      gl.uniform1f(U.Mix, next === k ? 0 : arrival(next, p));
      gl.uniform1f(U.R, windowRadius(next, p));
      gl.uniform1f(U.Dark, dark);
      const f = next === k ? [0.5, 0.5] : focus[k] ?? [0.5, 0.5]; // picture coords, y down
      gl.uniform2f(U.F, f[0], 1 - f[1]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      // free the textures but keep the context: React (StrictMode, fast refresh) may mount the hero again
      // on this same canvas, and a lost context would leave it blank
      textures.forEach((t) => gl.deleteTexture(t));
    },
  };
}

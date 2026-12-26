// ガラスを描く道具。画面に見えない1枚の WebGL の板を使い回し、描けた絵を配る。
// 部品の数だけ WebGL を持つと、iPhone では上限を超えて消えてしまうため。
import { GLASS_FRAG, PHOTON_FRAG, PHOTON_VERT, SCENE_FRAG, VERT } from "./shaders";

export type Rgb = [number, number, number];

/** 部屋の明るさ。昼と夜で替わるもの */
export type Room = {
  g1: Rgb;
  g2: Rgb;
  dark: boolean;
  screen: [number, number];
  /** 水と色ガラスの色。光の量に直した値（0〜1）。ガラスの色はすべてここから計算する */
  water: Rgb;
};

const each = (c: Rgb, f: (v: number) => number): Rgb => [f(c[0]), f(c[1]), f(c[2])];
/** その色に見えるために、ガラスや水が吸う光の量（厚いほど濃くなる） */
export const absorb = (c: Rgb, k: number): Rgb => each(c, (v) => -Math.log(Math.max(v, 0.02)) * k);
/** 色ガラスが内側から返す光。二乗すると、色の鮮やかさが増す */
export const shine = (c: Rgb, k: number): Rgb => each(c, (v) => v * v * k);

export type Piece = {
  /** 大きさと、影や光がはみ出す分（px） */
  w: number;
  h: number;
  margin: number;
  radius: number;
  /** 面取りの幅・厚み・まんなかのふくらみ */
  bevel: number;
  thick: number;
  pillow?: number;
  /** 底板の厚みと、地からの浮き。押すと浮きが減る */
  base?: number;
  gap: number;
  /** ガラスが吸う色（0 で無色） */
  tint?: Rgb;
  /** 色ガラスが内側から返す光 */
  body?: Rgb;
  /** 画面の中での中心。渡さなければ、模様のない地の上に置いたものとして描く */
  at?: [number, number];
  /** 器：空洞の縁までの距離・奥行き・水面の高さ（中心から下向き px）。full なら空洞ぜんぶが水 */
  vessel?: { inset: number; depth: number; level: number; full?: boolean; sigma: Rgb };
};

const LIGHT: Rgb = (() => {
  const v: Rgb = [0.2, 0.36, -1];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

// 光の色ごとの曲がりやすさ。足すと白
const BANDS: [number, Rgb][] = [
  [1.46, [0.6, 0, 0]],
  [1.495, [0.4, 0.3, 0]],
  [1.53, [0, 0.45, 0.1]],
  [1.575, [0, 0.25, 0.35]],
  [1.62, [0, 0, 0.55]],
];

const program = (gl: WebGL2RenderingContext, vert: string, frag: string) => {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "a");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = [
      gl.getProgramInfoLog(p),
      ...(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)),
    ];
    throw new Error(log.join("\n"));
  }
  const cache = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
  return { p, at };
};

function create() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  // 集光模様は 1 を大きく超える明るさになるので、小数で持てる板に描く
  const float = gl.getExtension("EXT_color_buffer_half_float") ?? gl.getExtension("EXT_color_buffer_float");
  if (!float) return null;

  const photon = program(gl, PHOTON_VERT, PHOTON_FRAG);
  const glass = program(gl, VERT, GLASS_FRAG);
  const scene = program(gl, VERT, SCENE_FRAG);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);

  // 光の粒の格子。大きさごとに一度だけ作る
  const grids = new Map<string, { v: WebGLBuffer; i: WebGLBuffer; n: number }>();
  const grid = (w: number, h: number, step: number) => {
    const nx = Math.ceil(w / step);
    const ny = Math.ceil(h / step);
    const key = `${nx}x${ny}`;
    const hit = grids.get(key);
    if (hit) return hit;
    const pts = new Float32Array((nx + 1) * (ny + 1) * 2);
    let k = 0;
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        pts[k++] = x / nx;
        pts[k++] = y / ny;
      }
    const idx = new Uint32Array(nx * ny * 6);
    k = 0;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const a = y * (nx + 1) + x;
        const c = a + nx + 1;
        idx.set([a, a + 1, c, a + 1, c + 1, c], k);
        k += 6;
      }
    const made = { v: gl.createBuffer(), i: gl.createBuffer(), n: idx.length };
    gl.bindBuffer(gl.ARRAY_BUFFER, made.v);
    gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, made.i);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    grids.set(key, made);
    return made;
  };

  const map = gl.createTexture();
  const target = gl.createFramebuffer();
  let mapSize = "";

  const shape = (at: (n: string) => WebGLUniformLocation, x: Piece, r: Room) => {
    gl.uniform2f(at("uSize"), x.w, x.h);
    gl.uniform2f(at("uArea"), x.w + x.margin * 2, x.h + x.margin * 2);
    gl.uniform4f(at("uForm"), x.radius, x.bevel, x.thick, x.pillow ?? 0);
    gl.uniform2f(at("uBase"), x.base ?? 4, x.gap);
    gl.uniform3fv(at("uTint"), x.tint ?? absorb(r.water, 0.12));
    gl.uniform3fv(at("uLight"), LIGHT);
    const v = x.vessel;
    gl.uniform4f(at("uCav"), v?.inset ?? 0, v?.depth ?? 0, v?.level ?? 0, 0);
    gl.uniform1f(at("uFull"), v?.full ? 1 : 0);
    gl.uniform3fv(at("uSigma"), v?.sigma ?? [0, 0, 0]);
  };
  const room = (at: (n: string) => WebGLUniformLocation, r: Room, plain: boolean) => {
    gl.uniform3fv(at("uG1"), r.g1);
    gl.uniform3fv(at("uG2"), r.g2);
    gl.uniform2f(at("uScreen"), ...r.screen);
    gl.uniform1f(at("uDark"), r.dark ? 1 : 0);
    gl.uniform3fv(at("uWater"), r.water);
    gl.uniform1f(at("uPlain"), plain ? 1 : 0);
  };
  const size = (w: number, h: number) => {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  };
  const full = () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /** 集光模様。光の当たる所が 1、影が 0、集まった所は 1 より大きい */
  const photons = (x: Piece, r: Room, detail: number, step: number) => {
    const W = Math.round((x.w + x.margin * 2) * detail);
    const H = Math.round((x.h + x.margin * 2) * detail);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, map);
    if (mapSize !== `${W}x${H}`) {
      mapSize = `${W}x${H}`;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, W, H, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    // まず、ガラスにさえぎられる所を影にする
    gl.useProgram(shadow.p);
    shape(shadow.at, x, r);
    gl.uniform1f(shadow.at("uScale"), detail);
    full();
    // そこへ、ガラスを抜けてきた光を足す
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(photon.p);
    shape(photon.at, x, r);
    gl.uniform1f(photon.at("uGain"), 1);
    const m = grid(x.w, x.h, step);
    gl.bindBuffer(gl.ARRAY_BUFFER, m.v);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
    for (const [ior, c] of BANDS) {
      gl.uniform1f(photon.at("uIor"), ior);
      gl.uniform3fv(photon.at("uBand"), c);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const shadow = program(gl, VERT, SHADOW_FRAG);

  return {
    canvas,
    lost: () => gl.isContextLost(),
    /** ガラスを1つ描く。結果は canvas の左上から scale 倍の大きさ */
    piece(x: Piece, r: Room, scale: number) {
      photons(x, r, 2, 0.8);
      const W = Math.round((x.w + x.margin * 2) * scale);
      const H = Math.round((x.h + x.margin * 2) * scale);
      size(W, H);
      gl.viewport(0, 0, W, H);
      gl.useProgram(glass.p);
      shape(glass.at, x, r);
      room(glass.at, r, !x.at);
      gl.uniform2f(glass.at("uAt"), ...(x.at ?? [r.screen[0] * 0.5, r.screen[1] * 0.5]));
      gl.uniform1f(glass.at("uScale"), scale);
      gl.uniform1f(glass.at("uOpaque"), x.vessel ? 1 : 0);
      gl.uniform1f(glass.at("uGlow"), r.dark ? 0.16 : 0.5);
      gl.uniform1f(glass.at("uSun"), r.dark ? 0.6 : 0.3);
      gl.uniform3fv(glass.at("uBody"), x.body ?? [0, 0, 0]);
      gl.uniform1i(glass.at("uMap"), 0);
      full();
      return canvas;
    },
    /** 地の景色 */
    ground(r: Room, scale: number) {
      const W = Math.round(r.screen[0] * scale);
      const H = Math.round(r.screen[1] * scale);
      size(W, H);
      gl.viewport(0, 0, W, H);
      gl.useProgram(scene.p);
      room(scene.at, r, false);
      gl.uniform1f(scene.at("uScale"), scale);
      full();
      return canvas;
    },
  };
}

const SHADOW_FRAG = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 uArea,uSize; uniform vec4 uForm; uniform vec2 uBase; uniform vec3 uLight; uniform float uScale;
float box(vec2 p, vec2 h, float r){ vec2 d=abs(p)-h+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
void main(){
  vec2 p=(vec2(gl_FragCoord.x,uArea.y*uScale-gl_FragCoord.y)/uScale)-uArea*.5;
  vec2 k=uLight.xy/-uLight.z; float d=1e5;
  for(int i=0;i<6;i++){ float z=uBase.y+(uBase.x+uForm.z*.7)*float(i)/5.; d=min(d,box(p-k*z,uSize*.5,uForm.x)); }
  float soft=3.+uBase.y*.34;
  o=vec4(vec3(smoothstep(-soft,soft,d)),1.);
}`;

let shared: ReturnType<typeof create> | undefined;
/** 使えない端末では null（その場合は CSS だけのガラスになる） */
export function glassRenderer() {
  if (shared === undefined || shared?.lost()) {
    try {
      shared = create();
    } catch (e) {
      console.warn("ガラスを描けないので、CSS だけで表示します", e);
      shared = null;
    }
  }
  return shared;
}

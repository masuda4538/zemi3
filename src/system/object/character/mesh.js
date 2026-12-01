// ═══════════════════════════════════════════════════════════════
//  スタッピーを「絵を曲げて」動かす しくみ（Live2D のような動かし方。character.js が使う）
//
//  ふつうの <img> を 回したり ずらしたり するのではなく、絵を 細かい あみ目（メッシュ）に のせて、
//  あみ目の 点を 少しずつ 動かすことで、絵そのものを ゴムのように なめらかに 曲げる。
//    ・体 … 足もとを 中心に しなる（lean）・つぶれる／のびる（squash。おなかが ふくらむように）
//    ・頭 … 首を 中心に かしげる。向きを変えると、顔の まん中が 丸みに そって 動く（立体っぽく）
//    ・羽・マント・足・ふさ … つけねは 体に くっついたまま、先へ いくほど 大きく 曲がる（切れ目が 出ない）
//  絵は 部品ごとの 画像（images.js の PARTS）を、うしろから 順に 重ねて かく。目は もとの絵のまま（変えない）
//  動かす 量（パラメーター）と しぐさの 表は motions.js。かくのは ブラウザの WebGL（ネットなしで 動く。ほかの部品は いらない）
//
//  使い方（character.js）
//    const mesh = await createMesh({ canvas, parts, cheeks, root, act, shadow, reduced });
//    mesh.play("is-jump")        … しぐさを はじめる（長さ ミリ秒を 返す。表に ないときは 0）
//    mesh.look(x, y, tilt)       … マウスのほうを見る（x・y は −1 〜 1、tilt は 度）
//    mesh.stretch(squash, lean)  … つかんで ぶらさげている・落ちているときの つぶれ と かたむき
//    mesh.blush(true／false)     … ほっぺを 赤く
//    mesh.turn(dir)              … 向きを 変えたとき（頭が 先に ふり向く）
//    mesh.destroy()              … 片づける
//  状態（歩いている・ねている・つかまれている・飛んでいる）は、root の クラス（is-walking など）を 見て 決める
// ═══════════════════════════════════════════════════════════════
import { PARAMS, SPRINGS, MOTIONS } from "./motions.js";

const W = 256, H = 273;   // 絵の大きさ（どの部品の画像も 同じ大きさ）
/** canvas が 絵より どれだけ 外まで かけるか（絵の大きさに対する 割合。character.css の .chara-canvas と同じ） */
const MARGIN = { left: 0.3, top: 0.28, width: 1.6, height: 1.33 };
const GRID = 6;           // あみ目の 細かさ（絵の px。小さいほど なめらかだが 重い）

/** 回す中心（絵の px） */
const PIVOT = {
  neck: [128, 150], face: [128, 88], feet: [128, 266],
  wingL: [68, 165], wingR: [178, 170], capeL: [62, 188], capeR: [170, 205],
  footL: [100, 242], footR: [145, 208], tassel: [81, 24],
};
/** 重ねる順（うしろから）。limb … 曲げる パラメーター、sign … 向き（＋ の向きを そろえる）、
 *  lift … 足を 上下に ずらす パラメーター、head … 頭と いっしょに 動く（ramp ＝ 首の あたりで なめらかに つなぐ／full ＝ ぜんぶ） */
const LAYERS = [
  { key: "capeL", limb: "capeL", sign: 1 },
  { key: "capeR", limb: "capeR", sign: -1 },
  { key: "wingL", limb: "wingL", sign: 1 },
  { key: "wingR", limb: "wingR", sign: -1 },
  { key: "body" },
  { key: "footL", limb: "footL", sign: 1, lift: "footLLift" },
  { key: "footR", limb: "footR", sign: 1, lift: "footRDown" },
  { key: "head", head: "ramp" },
  { key: "blush", head: "full", alpha: "blush" },
  { key: "tassel", limb: "tassel", sign: 1, head: "full" },
  { key: "collar" },
];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const RAD = Math.PI / 180;

// ───────── 画像を読む・形（アルファ）を取り出す ─────────
const loadImage = (src) => new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ng; im.src = src; });
/** 画像の 不とうめいさ（0〜255）の 並び */
function alphaOf(image) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(image, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return a;
}
/** ほっぺの 赤み（なでたとき）の 画像を その場で作る。cheeks ＝ [左, 上, 幅, 高さ]（%） */
function blushImage(cheeks) {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  for (const [l, t, w, h] of cheeks) {
    const cx = (l + w / 2) / 100 * W, cy = (t + h / 2) / 100 * H, rx = w / 200 * W, ry = h / 200 * H;
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, "rgba(251,113,133,.75)"); gr.addColorStop(1, "rgba(251,113,133,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
  }
  return c;
}
/** 形（mask）から どれだけ はなれているか（絵の px。中は 0） */
function distance(mask) {
  const d = new Float32Array(W * H), S = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : 1e9;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - W] + 1); if (x > 0) v = Math.min(v, d[i - W - 1] + S); if (x < W - 1) v = Math.min(v, d[i - W + 1] + S); }
    d[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x; let v = d[i];
    if (x < W - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < H - 1) { v = Math.min(v, d[i + W] + 1); if (x < W - 1) v = Math.min(v, d[i + W + 1] + S); if (x > 0) v = Math.min(v, d[i + W - 1] + S); }
    d[i] = v;
  }
  return d;
}
const at = (field, x, y) => field[clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)];

// ───────── しぐさの表を なめらかな曲線にする ─────────
/** [時間, 値] の ならびを、はじめ・おわりが 0 になるように ととのえる */
function prepare(keys) {
  const k = keys.map(([t, v]) => ({ t, v }));
  if (k[0].t > 0) k.unshift({ t: 0, v: 0 });
  if (k.at(-1).t < 1) k.push({ t: 1, v: 0 });
  // 点ごとの かたむき（山や谷の てっぺんでは 0 にして、行きすぎない ようにする）
  k.forEach((p, i) => {
    const a = k[i - 1], b = k[i + 1];
    p.m = !a || !b || (a.v - p.v) * (b.v - p.v) >= 0 ? 0 : (b.v - a.v) / (b.t - a.t);
  });
  return k;
}
/** 時間 u（0〜1）の 値（エルミート曲線） */
function sample(k, u) {
  if (u <= k[0].t) return k[0].v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (u <= b.t) {
      const h = b.t - a.t, s = (u - a.t) / h, s2 = s * s, s3 = s2 * s;
      return (2 * s3 - 3 * s2 + 1) * a.v + (s3 - 2 * s2 + s) * h * a.m + (-2 * s3 + 3 * s2) * b.v + (s3 - s2) * h * b.m;
    }
  }
  return k.at(-1).v;
}
const TABLE = Object.fromEntries(Object.entries(MOTIONS).map(([name, m]) => [name, {
  dur: m.dur, tracks: Object.entries(m).filter(([p]) => p !== "dur").map(([p, keys]) => [p, prepare(keys)]),
}]));

// ───────── WebGL ─────────
function program(gl) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, "attribute vec2 a_pos; attribute vec2 a_uv; varying vec2 v_uv; void main(){ v_uv = a_uv; gl_Position = vec4(a_pos, 0.0, 1.0); }"));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, "precision mediump float; uniform sampler2D u_tex; uniform float u_alpha; varying vec2 v_uv; void main(){ gl_FragColor = texture2D(u_tex, v_uv) * u_alpha; }"));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function texture(gl, source) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);   // ふちが 黒くならないように
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

// ───────── 本体 ─────────
export async function createMesh({ canvas, parts, cheeks, root, act, shadow, reduced }) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl) throw new Error("WebGL が 使えません");

  // 画像を読む
  const src = { body: parts.body, blush: null };
  for (const L of LAYERS) if (!(L.key in src)) src[L.key] = parts[L.key].src;
  const images = {};
  await Promise.all(Object.entries(src).filter(([, s]) => s).map(async ([k, s]) => { images[k] = await loadImage(s); }));
  images.blush = blushImage(cheeks);

  // 形から「どこが どれだけ 曲がるか」（重み）を 作る
  const alpha = Object.fromEntries(Object.entries(images).map(([k, im]) => [k, alphaOf(im)]));
  const solid = (...keys) => { const m = new Uint8Array(W * H); for (const k of keys) alpha[k].forEach((a, i) => { if (a > 90) m[i] = 1; }); return m; };
  const dBody = distance(solid("body"));                    // 体から どれだけ はなれているか（マント・下の足）
  const dAttach = distance(solid("body", "head", "collar")); // 体・頭・えり から（羽）
  // えりの 上のはし（列ごと）：ここより上が 頭。えりが ない列は いちばん近い列と同じ
  const top = new Float32Array(W).fill(-1);
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (alpha.collar[y * W + x] > 90) { top[x] = y; break; }
  const cols = [...top.keys()].filter((x) => top[x] >= 0);
  for (let x = 0; x < W; x++) if (top[x] < 0) top[x] = top[cols.reduce((b, c) => (Math.abs(c - x) < Math.abs(b - x) ? c : b), cols[0])];
  const fromPivot = (p) => (x, y) => Math.hypot(x - p[0], y - p[1]);
  /** 部品ごとの 曲がり方（0 ＝ 体に くっついたまま 〜 1 ＝ ぜんぶ 曲がる） */
  const WEIGHT = {
    capeL: (x, y) => smooth(1, 22, at(dBody, x, y)), capeR: (x, y) => smooth(1, 22, at(dBody, x, y)),
    wingL: (x, y) => smooth(2, 30, at(dAttach, x, y)), wingR: (x, y) => smooth(2, 30, at(dAttach, x, y)),
    footL: (x, y) => smooth(0, 9, at(dBody, x, y)),
    footR: (x, y) => smooth(3, 18, fromPivot(PIVOT.footR)(x, y)),
    tassel: (x, y) => smooth(0, 32, fromPivot(PIVOT.tassel)(x, y)),
  };
  const headRamp = (x, y) => smooth(0, 20, top[clamp(Math.round(x), 0, W - 1)] - y);   // 首から 20px 上で ぜんぶ 頭

  // 部品ごとの あみ目
  const prog = program(gl);
  const aPos = gl.getAttribLocation(prog, "a_pos"), aUv = gl.getAttribLocation(prog, "a_uv");
  const uAlpha = gl.getUniformLocation(prog, "u_alpha");
  const meshes = LAYERS.map((L) => {
    const a = alpha[L.key];
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[y * W + x] > 4) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(W, x1 + 5); y1 = Math.min(H, y1 + 5);
    const nx = Math.max(2, Math.ceil((x1 - x0) / GRID) + 1), ny = Math.max(2, Math.ceil((y1 - y0) / GRID) + 1), n = nx * ny;
    const base = new Float32Array(n * 2), uv = new Float32Array(n * 2), w = new Float32Array(n), hw = new Float32Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = x0 + (x1 - x0) * i / (nx - 1), y = y0 + (y1 - y0) * j / (ny - 1);
      base[k * 2] = x; base[k * 2 + 1] = y; uv[k * 2] = x / W; uv[k * 2 + 1] = y / H;
      w[k] = L.limb ? WEIGHT[L.limb](x, y) : 0;
      hw[k] = L.head === "full" ? 1 : L.head === "ramp" ? headRamp(x, y) : 0;
    }
    const idx = new Uint16Array((nx - 1) * (ny - 1) * 6);
    let p = 0;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i;
      idx.set([k, k + 1, k + nx, k + 1, k + nx + 1, k + nx], p); p += 6;
    }
    const pos = new Float32Array(n * 2);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    const tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { L, n, base, w, hw, pos, vb, tb, ib, count: idx.length, tex: texture(gl, images[L.key]) };
  });

  // ───────── 動かす量（パラメーター）と ばね ─────────
  const val = Object.fromEntries(PARAMS.map((p) => [p, 0]));
  const vel = Object.fromEntries(PARAMS.map((p) => [p, 0]));
  let motion = null;                       // 今の しぐさ { m, t0 }
  let lookX = 0, lookY = 0, lookTilt = 0;  // マウスのほう
  let extSquash = 0, extLean = 0;          // つかまれている・落ちているとき
  let blushOn = false, walkT0 = 0, wasWalking = false;
  let lastLeft = null, vxs = 0, lastY = 0, vys = 0;   // 画面の上での 速さ（px／秒。ふさ・マントが おくれて ゆれる）

  /** パラメーターの 目標（ふだんの ゆれ ＋ 状態 ＋ しぐさ ＋ ゆれの おくれ） */
  function targets(t) {
    const g = Object.fromEntries(PARAMS.map((p) => [p, 0]));
    const has = (c) => root.classList.contains(c);
    const sleeping = has("is-sleeping"), walking = has("is-walking"), held = has("is-grabbed") || has("is-flying");
    const wave = (period, phase = 0) => Math.sin(2 * Math.PI * (t / period + phase));
    // ふだん：呼吸・頭の ゆれ・羽・足・マント・ふさ
    g.squash += sleeping ? -0.022 * wave(4.6) : -0.014 * wave(3.2);
    g.headTilt += 1.6 * wave(6.4); g.headY += 0.6 * wave(3.2, 0.15);
    g.wingL += -3.5 + 3.5 * Math.cos(2 * Math.PI * t / 3.2); g.wingR += -3.5 + 3.5 * Math.cos(2 * Math.PI * (t / 3.2 - 0.04));
    g.footL += 3 * wave(2.8); g.footR += 2.5 * wave(2.4, 0.3);
    g.capeL += 1.5 * wave(3.6); g.capeR += 1.5 * wave(3.6, 0.15);
    g.tassel += 4 * wave(3);
    // いねむり：頭が こっくり、羽は 下がる
    if (sleeping) { g.headTilt += 6 + 1.2 * wave(4.6); g.headY += 4 + wave(4.6); g.headTurnY -= 0.4; g.wingL -= 5; g.wingR -= 5; }
    // 歩く：足を かわりばんこに、体は よちよち（2 歩で 0.84 秒）
    if (walking) {
      if (!wasWalking) walkT0 = t;
      const f = 2 * Math.PI * (t - walkT0) / 0.84, up = Math.max(0, Math.sin(f)), down = Math.max(0, -Math.sin(f));
      g.y += -1.25 * (1 - Math.cos(2 * f));
      g.lean += 3 - 2.5 * Math.cos(f);
      g.squash += 0.02 * Math.cos(2 * f);
      g.footL += -14 * up; g.footLLift += -6 * up;
      g.footRDown += 14 - 12 * down; g.footR += 8 - 14 * down;
      g.wingL += -2 + 5 * Math.cos(f); g.wingR += -2 - 5 * Math.cos(f);
      g.headTilt += 2 * Math.cos(f);
    }
    wasWalking = walking;
    // つかまれている・落ちている：はばたいて、ぶらん と かたむく
    if (held) { g.flap += 1; g.lean += extLean; g.squash += extSquash; }
    // マウスのほうを見る
    g.headTurnX += lookX * 0.9; g.headTurnY += lookY * 0.6; g.headX += lookX * 2;
    g.lean += lookTilt * 0.5; g.headTilt += lookTilt * 0.5;
    g.blush += blushOn ? 1 : 0;
    // しぐさ
    if (motion) {
      const u = (t - motion.t0) / motion.m.dur;
      if (u >= 1) motion = null;
      else for (const [p, k] of motion.m.tracks) g[p] += sample(k, u);
    }
    // ゆれの おくれ：動いた向きと 反対へ、ふさ・マントが なびく。上へ 速く動くと 頭が 少し おくれる
    const face = Number(getComputedStyle(root.querySelector(".chara-lean")).getPropertyValue("--face")) || 1;
    const lvx = vxs * face;
    g.tassel += clamp(-(val.lean + val.headTilt) * 0.5 - lvx * 0.04, -30, 30);
    g.capeL += clamp(lvx * 0.02 + vys * 0.012, -8, 14); g.capeR += clamp(-lvx * 0.02 + vys * 0.012, -8, 14);
    g.headY += clamp(-vys * 0.006, -4, 4);
    return g;
  }

  // ───────── あみ目を 動かす ─────────
  const rot = (x, y, cx, cy, a) => { const c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
  const sx = (x) => ((x / W + MARGIN.left) / MARGIN.width) * 2 - 1;
  const sy = (y) => 1 - ((y / H + MARGIN.top) / MARGIN.height) * 2;
  function deform(m) {
    const { L, n, base, w, hw, pos } = m;
    const v = val;
    const limbA = L.limb ? v[L.limb] * L.sign * RAD : 0, lift = L.lift ? v[L.lift] : 0, P = L.limb ? PIVOT[L.limb] : null;
    const [nx0, ny0] = PIVOT.neck, [fx, fy] = PIVOT.face, [bx, by] = PIVOT.feet;
    const tilt = v.headTilt * RAD, lean = v.lean * RAD, spin = Math.cos(v.spin * RAD);
    const turnX = v.headTurnX + Math.sin(v.spin * RAD), turnY = v.headTurnY;
    const sq = clamp(v.squash, -0.3, 0.4);
    for (let i = 0; i < n; i++) {
      let x = base[i * 2], y = base[i * 2 + 1];
      // 1. 部品を 曲げる（つけねから 先へ いくほど 大きく）
      if (P && w[i] > 0) { [x, y] = rot(x, y, P[0], P[1], limbA * w[i]); y += lift * w[i]; }
      // 2. 頭（顔の まん中を 丸みに そって ずらす → 首を 中心に かしげる → ずらす）
      if (hw[i] > 0) {
        const qx = (x - fx) / 86, qy = (y - fy) / 84, k = Math.max(0, 1 - qx * qx - qy * qy);
        let hx = x + turnX * 10 * k, hy = y - turnY * 7 * k;
        [hx, hy] = rot(hx, hy, nx0, ny0, tilt);
        hx += v.headX; hy += v.headY;
        x += (hx - x) * hw[i]; y += (hy - y) * hw[i];
      }
      // 3. 体ぜんたい：つぶれる（おなかが ふくらむ）→ 足もとを 中心に しなる → くるっと回る
      const h = clamp((by - y) / 250, 0, 1.3);
      const bulge = 0.55 + 0.75 * Math.sin(Math.PI * Math.min(h, 1));
      x = bx + (x - bx) * (1 + sq * bulge);
      y = by + (y - by) * (1 - sq * 0.9);
      [x, y] = rot(x, y, bx, by, lean * h);
      x = bx + (x - bx) * spin;
      pos[i * 2] = sx(x); pos[i * 2 + 1] = sy(y);
    }
  }

  // ───────── かく ─────────
  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(canvas.clientWidth * dpr)), ch = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  };
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  function draw() {
    resize();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(prog);
    for (const m of meshes) {
      const a = m.L.alpha ? clamp(val[m.L.alpha], 0, 1) : 1;
      if (a <= 0.003) continue;
      deform(m);
      gl.uniform1f(uAlpha, a);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.pos);
      gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.tb);
      gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      gl.bindTexture(gl.TEXTURE_2D, m.tex);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  // ───────── 毎コマ ─────────
  let frame = 0, last = performance.now(), alive = true;
  const start = last;
  function tick(now) {
    if (!alive) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(1 / 30, Math.max(0.001, (now - last) / 1000)); last = now;
    const t = (now - start) / 1000;
    if (reduced()) {   // 「アニメーションを減らす」：ふだんの形で 止める
      PARAMS.forEach((p) => { val[p] = 0; vel[p] = 0; });
      motion = null; act.style.transform = "none";
      if (shadow) shadow.style.transform = "";
      draw(); return;
    }
    // 画面の上での 速さ（ならして使う）
    const left = canvas.getBoundingClientRect().left;
    if (lastLeft != null) vxs += ((left - lastLeft) / dt - vxs) * Math.min(1, dt * 8);
    lastLeft = left;
    const g = targets(t);
    for (const p of PARAMS) {
      const s = SPRINGS[p];
      if (!s) { val[p] = g[p]; continue; }   // ばねを使わない（x・y・spin）
      // ばね：目標へ 引っぱられ、ブレーキで 落ち着く（少しずつ 計算すると 安定する）
      for (let k = 0; k < 2; k++) {
        const h = dt / 2;
        vel[p] += ((g[p] - val[p]) * s[0] - vel[p] * s[1]) * h;
        val[p] += vel[p] * h;
      }
    }
    vys += ((val.y - lastY) / dt - vys) * Math.min(1, dt * 8); lastY = val.y;
    // すばやい はばたき・足の ぱたぱた（ばねを 通さずに 足す）
    const flap = clamp(val.flap, 0, 1);
    const saved = { wingL: val.wingL, wingR: val.wingR, footL: val.footL, footR: val.footR };
    if (flap > 0.01) {
      const f = Math.sin(2 * Math.PI * 4.2 * t);
      val.wingL += flap * (-5 + 11 * f); val.wingR += flap * (-5 + 11 * f);
      val.footL += flap * 8 * Math.sin(2 * Math.PI * 3.6 * t); val.footR -= flap * 6 * Math.sin(2 * Math.PI * 3.6 * t);
    }
    // 体ぜんたいの 位置（上下・左右）と かげ
    act.style.transform = `translate(${val.x.toFixed(2)}px, ${val.y.toFixed(2)}px)`;
    if (shadow) {
      const up = clamp(-val.y / 90, 0, 0.55);
      shadow.style.transform = `scale(${(1 - up) * (1 + clamp(val.squash, -0.2, 0.3) * 0.6)})`;
      shadow.style.opacity = act.classList.contains("is-enter-wait") ? "0" : String(1 - up * 0.9);
    }
    draw();
    Object.assign(val, saved);
  }
  frame = requestAnimationFrame(tick);

  return {
    play(name) {
      const m = TABLE[name];
      if (!m) return 0;
      motion = { m, t0: (performance.now() - start) / 1000 };
      return m.dur * 1000;
    },
    look(x, y, tilt) { lookX = clamp(x, -1, 1); lookY = clamp(y, -1, 1); lookTilt = tilt; },
    stretch(squash, lean) { extSquash = squash; extLean = lean; },
    blush(on) { blushOn = on; },
    turn(dir) { vel.headTurnX += 7 * dir; vel.lean += 30 * dir; },
    destroy() {
      alive = false; cancelAnimationFrame(frame); ro.disconnect();
      act.style.transform = ""; if (shadow) { shadow.style.transform = ""; shadow.style.opacity = ""; }
      meshes.forEach((m) => { gl.deleteBuffer(m.vb); gl.deleteBuffer(m.tb); gl.deleteBuffer(m.ib); gl.deleteTexture(m.tex); });
    },
  };
}

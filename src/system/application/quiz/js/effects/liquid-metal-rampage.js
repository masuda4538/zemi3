/*! 液体金属暴走型 正解演出 (Liquid Metal Rampage) — 単独動作・依存なし
 *  使い方: LiquidMetalRampage.play({ onPeak(){}, onEnd(){} })  // Promise を返す
 *  方式  : メタボール場(低解像度Canvas)を法線化 → 環境反射+虹色偏光でシェーディング、
 *          金属片/光条/衝撃波は2D Canvasで重ねる。全て専用の fixed オーバーレイ内で完結。
 */
(function (g) {
  'use strict';
  if (g.LiquidMetalRampage) return;
  const TAU = Math.PI * 2, ISO = .5625;
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const eOut = t => 1 - (1 - t) ** 3, eFast = t => 1 - (1 - t) ** 4, eIn = t => t * t * t;
  const eIO = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const eBack = t => 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2;
  // タイムライン(秒)
  const TL = { split: 1.0, grow: 1.5, sweep: 2.2, collapse: 2.8, burst: 3.5, back: 4.0, peak: 5.25, flow: 6.0, end: 7.4 };

  let cv, ctx, lo, lctx, img, F, W, H, U, DG, cx, cy, gw, gh, sc, dpr, S = null;

  function setup() {
    dpr = Math.min(g.devicePixelRatio || 1, 2);
    W = g.innerWidth; H = g.innerHeight; U = Math.min(W, H); DG = Math.hypot(W, H); cx = W / 2; cy = H / 2;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    sc = Math.min(1, 440 / Math.max(W, H));            // 場の解像度(長辺440セル)
    gw = Math.ceil(W * sc) + 2; gh = Math.ceil(H * sc) + 2;
    lo.width = gw; lo.height = gh;
    img = lctx.createImageData(gw, gh); F = new Float32Array(gw * gh);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  }

  // ---- 流体場: メタボール核を加算 ----
  function blob(x, y, r, w, k) {
    x *= sc; y *= sc;
    const R = Math.max(r * sc * k, 2.2), R2 = R * R;
    const x0 = Math.max(1, Math.floor(x - R)), x1 = Math.min(gw - 2, Math.ceil(x + R));
    const y0 = Math.max(1, Math.floor(y - R)), y1 = Math.min(gh - 2, Math.ceil(y + R));
    for (let j = y0; j <= y1; j++) {
      const dy = j - y, dy2 = dy * dy; if (dy2 >= R2) continue;
      const o = j * gw;
      for (let i = x0; i <= x1; i++) { const dx = i - x, q = 1 - (dx * dx + dy2) / R2; if (q > 0) F[o + i] += w * q * q; }
    }
  }
  // 任意の曲線に沿った粘性のある管(触手・流れ・彗星状の液滴)。pf(0)=根元, pf(1)=先端
  function tube(pf, rA, rB, hr, t, bead) {
    const a = pf(0), b = pf(1), len = Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.15 + 1;
    for (let u = 0; u <= 1;) {
      const r = lerp(rA, rB, u) * (1 + bead * Math.sin(u * 22 - t * 12)), p = pf(u);  // beadで表面張力のくびれ
      blob(p[0], p[1], r, .18, 2.4);
      u += Math.max(.5 * r / len, .004);
    }
    if (hr > 0) blob(b[0], b[1], hr, 1, 2);
  }
  // うねる液塊(中心+周回する小塊)
  function core(x, y, R, wob, t, n, lr) {
    blob(x, y, R, 1, 2);
    for (let j = 0; j < n; j++) {
      const f = j < 5 ? 1 : sstep(3.0, 3.3, S.t); if (f < .02) continue;
      const an = j * TAU / n + t * (1.6 + j * .17), off = R * wob * (.55 + .45 * Math.sin(t * (4 + j * .9) + j * 2));
      blob(x + Math.cos(an) * off, y + Math.sin(an) * off, R * lr * f * (.85 + .15 * Math.sin(t * 6 + j)), 1, 2);
    }
  }
  const rect = th => Math.min((W / 2) / (Math.abs(Math.cos(th)) + 1e-6), (H / 2) / (Math.abs(Math.sin(th)) + 1e-6));

  function coreR(t) {
    let r = t < .8 ? .016 * eBack(clamp(t / .45)) : lerp(.016, .085, eBack(clamp((t - .8) / .45)));
    if (t >= 2.75) r = lerp(.085, .30, eIO(clamp((t - 2.75) / .75)));
    return U * r * (1 + .05 * Math.sin(t * (t > 2.75 ? 16 : 9)));
  }
  function peakR(t) {
    if (t < 4.55) return 0;
    let r = .2 * U * eBack(clamp((t - 4.55) / .75));
    if (t > TL.peak) r *= 1 + .035 * Math.sin((t - TL.peak) * 16);
    return r * (1 - eIn(clamp((t - TL.flow) / .9)));
  }

  // 2〜3: 触手へ分裂 → 画面端へ伸長 → 隣同士が衝突 → 中心へ引き込まれ巨大塊に融合
  function tentacles(t, R) {
    const N = 8, gap = TAU / N;
    const grow = .22 * sstep(TL.split, TL.grow, t) + .78 * eFast(clamp((t - TL.grow) / .8));
    const pull = eIO(clamp((t - TL.collapse) / .7)), ext = grow * (1 - pull);
    const sw = eIO(clamp((t - TL.sweep) / .6)), rr = 1 + 1.4 * pull;
    for (let i = 0; i < N; i++) {
      const a = S.a0 + i * gap, dl = (i & 1 ? -1 : 1) * gap / 2 * sw;       // 隣の触手へ向かって旋回
      const Lh = rect(a + dl) * .97 * ext;
      const amp = .05 * U * Math.min(1, Lh / (.5 * U)) * (1 - .5 * sw), ph = i * 1.7;
      const pf = u => {
        const th = a + dl * u * u, rho = u * Lh, lat = amp * Math.sin(u * 9 + t * 8 + ph) * Math.abs(Math.sin(u * Math.PI)) ** .6;
        return [cx + Math.cos(th) * rho - Math.sin(th) * lat, cy + Math.sin(th) * rho + Math.cos(th) * lat];
      };
      tube(pf, R * .4, .0135 * U * rr, ext > .02 ? .026 * U * rr : 0, t, .12);
      for (const [u0, sd] of [[.42, 1], [.68, -1]]) {                          // 枝分かれ
        const bg = eOut(clamp((t - 1.8 - u0 * .5) / .5)) * (1 - pull); if (bg < .03) continue;
        const p0 = pf(u0), th0 = a + dl * u0 * u0 + sd * .8, Lb = .2 * U * bg;
        tube(v => {
          const l = .02 * U * Math.sin(v * 8 + t * 9 + i) * v;
          return [p0[0] + Math.cos(th0) * Lb * v - Math.sin(th0) * l, p0[1] + Math.sin(th0) * Lb * v + Math.cos(th0) * l];
        }, .013 * U * rr, .008 * U * rr, .015 * U * rr, t, .1);
      }
    }
  }

  // 5〜6: 破裂 → 金属片+液滴が飛散 → 渦を巻いて中心へ再集合
  function spawn() {
    S.P = [];
    for (let i = 0; i < 150; i++) {
      const shard = i < 56, r = Math.random;
      const p = {
        shard, a: r() * TAU, r0: r() * .14, dm: shard ? .15 + r() * .45 : .1 + r() * .36,
        to: .3 + r() * .25, tr: TL.back + r() * .25, tg: .65 + r() * .4, w: r() - .5, sp: (r() - .3) * 3.5,
        dr: (r() - .3) * .05, tw: (r() - .5) * 5, rot: r() * TAU, spin: (r() - .5) * 14, hue: r() * 360,
        sz: shard ? .012 + r() * .03 : .007 + r() * r() * .025
      };
      if (shard) { p.poly = []; const k = 4 + (r() * 3 | 0); for (let j = 0; j < k; j++) { const an = (j + r() * .6) / k * TAU, rr = .45 + r() * .55; p.poly.push([Math.cos(an) * rr * 1.4, Math.sin(an) * rr * .7]); } }
      S.P.push(p);
    }
  }
  function ppos(p, t) {
    const te = Math.min(t, p.tr), sr = clamp((t - p.tr) / p.tg), tb = Math.max(0, te - TL.burst);
    let d = lerp(p.r0 * U, p.dm * DG, eFast(clamp(tb / p.to))) + p.dr * U * Math.max(0, tb - p.to);
    d *= 1 - sr ** 2.2;
    const an = p.a + p.w * tb * .3 + p.sp * sr * sr;
    return [cx + Math.cos(an) * d, cy + Math.sin(an) * d, sr];
  }
  function drawShard(it, t) {
    const p = it.p, s = p.sz * U * it.k;
    ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(p.rot + p.spin * t);
    ctx.scale(1, .35 + .65 * Math.abs(Math.cos(p.tw * t + p.a)));            // 回転で反射面が切り替わる
    const h = (p.hue + t * 140) % 360, gr = ctx.createLinearGradient(-s, -s, s, s);
    gr.addColorStop(0, '#171d2c'); gr.addColorStop(.3, `hsl(${h},85%,70%)`); gr.addColorStop(.48, '#fff');
    gr.addColorStop(.7, '#9db0cc'); gr.addColorStop(1, '#1f2638');
    ctx.beginPath(); p.poly.forEach((q, j) => j ? ctx.lineTo(q[0] * s, q[1] * s) : ctx.moveTo(q[0] * s, q[1] * s)); ctx.closePath();
    ctx.fillStyle = gr; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.stroke(); ctx.restore();
  }

  // 7: 液体が分かれて重力で画面外へ流れ去る
  function flowBlobs(t, fy) {
    const s = t - TL.flow, gr = H + 1.4 * U, N = 9;
    for (let k = 0; k < N; k++) {
      const an = k / N * TAU + .35, v = U * (.38 + .34 * ((k * 5) % N) / N), dly = k * .025, hr = .032 * U * (1 - .4 * sstep(.6, 1.2, s));
      const pos = tt => { const q = Math.max(0, tt - dly); return [cx + Math.cos(an) * v * q, fy + Math.sin(an) * v * q + .5 * gr * q * q]; };
      tube(u => pos(s - (1 - u) * .36), .014 * U, hr * .9, hr, t, .15);
    }
  }

  // ---- シェーディング: 場の勾配から法線 → 環境反射(クローム) + 虹色偏光 ----
  function shade(t, glow) {
    const d = img.data; d.fill(0);
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x, v = F[i]; if (v < ISO - .04) continue;
      const gx = F[i + 1] - F[i - 1], gy = F[i + gw] - F[i - gw], gl = Math.sqrt(gx * gx + gy * gy) + 1e-6;
      const s = clamp((v - ISO) / (1 - ISO)), tl = (1 - s) ** 1.25;              // 縁ほど傾く“ドーム”状の法線
      let nx = -gx / gl * tl + .15 * Math.sin(x * .05 + y * .03 + t * 2.1 + Math.sin(y * .04 + t));  // 表面張力の大きな波打ち
      let ny = -gy / gl * tl + .15 * Math.sin(y * .045 - x * .035 + t * 1.8 + Math.sin(x * .05 - t * 1.3));
      const nl = Math.sqrt(nx * nx + ny * ny); if (nl > .97) { nx *= .97 / nl; ny *= .97 / nl; }
      const nz = Math.sqrt(1 - Math.min(.9409, nx * nx + ny * ny));
      const rx = 2 * nz * nx, ry = 2 * nz * ny, rz = 2 * nz * nz - 1;              // 視線の反射ベクトル
      let c = .5 + .5 * Math.sin(ry * 4.2 + rx * 1.5 + 1.1 * Math.sin(t * .9) + 1.2 + .9 * Math.sin(rx * 3 - t * .6)); c = clamp((c - .5) * 1.8 + .5); c = c * c * (3 - 2 * c); // 周囲の光の帯(高コントラスト)
      const hz = clamp(ry + .6), lum = (.1 + .9 * c + .5 * Math.exp(-((rx + .2) ** 2 / .1 + (ry + .25) ** 2 / .06))) * (.55 + .45 * hz * hz * (3 - 2 * hz));
      const sp = Math.pow(Math.max(0, -.45 * rx - .6 * ry + .66 * rz), 40) * 2.2 + Math.pow(Math.max(0, .75 * rx + .1 * ry + .65 * rz), 28) * .5;
      const fr = 1 - nz, ph = fr * 2.4 + lum * .5 + (x + y) * .003 + t * .3, m = .05 + .75 * fr, rim = fr * fr * fr * .3;
      const cr = .5 + .5 * Math.cos(TAU * ph), cg = .5 + .5 * Math.cos(TAU * (ph + .33)), cb = .5 + .5 * Math.cos(TAU * (ph + .67));
      const o = i * 4, a = clamp((v - ISO + .035) / .065);
      d[o] = 255 * (lum * (.92 + (.55 + .9 * cr - .92) * m) + sp + rim * cr + glow);
      d[o + 1] = 255 * (lum * (.96 + (.55 + .9 * cg - .96) * m) + sp + rim * cg + glow);
      d[o + 2] = 255 * (lum * (1.03 + (.55 + .9 * cb - 1.03) * m) + sp + rim * cb + glow);
      d[o + 3] = 255 * a * a * (3 - 2 * a);
    }
  }

  const ring = (x, y, R, life, w, h) => S.rings.push({ x, y, R, life, w, h, t0: S.t });
  function flare(x, y, s, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s); ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill(); ctx.restore();
  }

  function render(t) {
    const o = S.o;
    if (!S.e1 && t >= TL.collapse) {                                              // 触手の先端が衝突
      S.e1 = 1; const gap = TAU / 8;
      for (let i = 0; i < 8; i += 2) { const th = S.a0 + i * gap + gap / 2, d = rect(th) * .97; ring(cx + Math.cos(th) * d, cy + Math.sin(th) * d, .09 * U, .55, 4, 200 + i * 20); }
    }
    if (!S.e2 && t >= TL.burst) { S.e2 = 1; spawn(); ring(cx, cy, .6 * DG, .7, 14, 200); ring(cx, cy, .35 * DG, .5, 8, 300); }
    if (!S.e3 && t >= TL.peak) { S.e3 = 1; ring(cx, cy, .5 * DG, .8, 12, 180); ring(cx, cy, .3 * DG, .6, 6, 40); o.onPeak && o.onPeak(); }

    const fl = (t > TL.burst ? .9 * Math.exp(-(t - TL.burst) * 11) : 0) + (t > TL.peak ? .6 * Math.exp(-(t - TL.peak) * 9) : 0);
    const Rp = peakR(t), fy = cy + U * .25 * eIn(clamp((t - TL.flow) / 1)), SH = [];
    F.fill(0);
    if (t < TL.burst) {
      const wob = t < .8 ? .22 : t < 2.75 ? lerp(.8, .28, sstep(.8, 1.8, t)) : lerp(.35, 1.05, sstep(2.9, 3.5, t));
      const R = coreR(t);
      core(cx, cy, R, wob, t, 9, lerp(.55, .38, sstep(3.1, 3.5, t)));
      if (t > TL.split) tentacles(t, R);
    } else {
      for (const p of S.P) {
        const c = ppos(p, t), sr = c[2]; if (sr >= 1) continue;
        const k = 1 - sstep(.8, 1, sr), q = t < p.tr ? ppos(p, t - .04) : null;
        if (p.shard) SH.push({ p, x: c[0], y: c[1], k, q });
        else {
          const r = p.sz * U * k; if (r < .5) continue;
          if (q) tube(u => [lerp(q[0], c[0], u), lerp(q[1], c[1], u)], r * .45, r * .8, r, t, 0); else blob(c[0], c[1], r, 1, 2);
        }
      }
    }
    if (Rp > 0) {                                                                  // 正解のピーク: 王冠状の液体金属
      core(cx, fy, Rp, .12, t, 6, .5);
      const len = .13 * U * eOut(clamp((t - TL.peak + .1) / .35)) * (1 - sstep(TL.flow, TL.flow + .4, t));
      if (len > 1) for (let j = 0; j < 10; j++) {
        const an = j * TAU / 10 + t * .5, L = len * (.7 + .3 * Math.sin(t * 9 + j * 1.7));
        tube(u => { const d = Rp * .8 + u * (L + Rp * .2); return [cx + Math.cos(an) * d, fy + Math.sin(an) * d]; }, .03 * U, .006 * U, .011 * U, t, 0);
      }
    }
    if (t >= TL.flow) flowBlobs(t, fy);
    shade(t, fl * .35);

    // ---- 合成 ----
    const sk = sstep(3.1, 3.5, t) * .003 + (t > TL.burst ? .014 * Math.exp(-(t - TL.burst) * 7) : 0) + (t > TL.peak ? .008 * Math.exp(-(t - TL.peak) * 9) : 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, (Math.random() - .5) * 2 * sk * U * dpr, (Math.random() - .5) * 2 * sk * U * dpr);
    ctx.globalCompositeOperation = 'source-over';
    const bd = sstep(0, .5, t) * (1 - sstep(TL.end - .7, TL.end - .1, t));
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, DG * .6);
    bg.addColorStop(0, `rgba(14,20,44,${.35 * bd})`); bg.addColorStop(1, `rgba(2,4,14,${.72 * bd})`);
    ctx.fillStyle = bg; ctx.fillRect(-30, -30, W + 60, H + 60);
    lctx.putImageData(img, 0, 0); ctx.drawImage(lo, 0, 0, gw / sc, gh / sc);
    for (const it of SH) drawShard(it, t);

    ctx.globalCompositeOperation = 'lighter';
    for (const it of SH) if (it.q) {                                               // 高速飛散の残光
      ctx.strokeStyle = 'rgba(190,215,255,.45)'; ctx.lineWidth = Math.max(1, it.p.sz * U * .35);
      ctx.beginPath(); ctx.moveTo(it.q[0], it.q[1]); ctx.lineTo(it.x, it.y); ctx.stroke();
    }
    for (const r of S.rings) {
      const a = (t - r.t0) / r.life; if (a < 0 || a > 1) continue;
      ctx.strokeStyle = `hsla(${(r.h + t * 60) % 360},90%,82%,${(1 - a) * .8})`; ctx.lineWidth = Math.max(1, r.w * (1 - a));
      ctx.beginPath(); ctx.arc(r.x, r.y, eOut(a) * r.R, 0, TAU); ctx.stroke();
    }
    const pk = sstep(TL.peak, TL.peak + .08, t) * (1 - sstep(5.9, 6.6, t));
    if (pk > .01 && Rp > 0) {
      const gl = ctx.createRadialGradient(cx, fy, Rp * .6, cx, fy, Rp * 2.6);
      gl.addColorStop(0, `rgba(200,225,255,${.45 * pk})`); gl.addColorStop(1, 'rgba(120,150,255,0)');
      ctx.fillStyle = gl; ctx.fillRect(-30, -30, W + 60, H + 60);
      const L = Rp * (2.2 + .4 * Math.sin(t * 7)) * 1.5, rg = ctx.createLinearGradient(Rp * .9, 0, L, 0);
      rg.addColorStop(0, `rgba(255,255,255,${.5 * pk})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save(); ctx.translate(cx, fy); ctx.rotate(t * .7); ctx.fillStyle = rg;       // 回転する光条
      for (let j = 0; j < 14; j++) { ctx.rotate(TAU / 14); const w = Rp * (j & 1 ? .05 : .09); ctx.beginPath(); ctx.moveTo(Rp * .9, -w); ctx.lineTo(L, 0); ctx.lineTo(Rp * .9, w); ctx.fill(); }
      ctx.restore();
      if (ctx.createConicGradient) {                                                // 虹色の偏光リング
        const cg = ctx.createConicGradient(t * 2, cx, fy);
        for (let k = 0; k <= 6; k++) cg.addColorStop(k / 6, `hsla(${k * 60},95%,68%,${.9 * pk})`);
        ctx.strokeStyle = cg; ctx.lineWidth = Rp * .07; ctx.beginPath(); ctx.arc(cx, fy, Rp * 1.32, 0, TAU); ctx.stroke();
      }
      for (let j = 0; j < 6; j++) { const an = j * 1.05 + t * .4, d = Rp * (.55 + .25 * Math.sin(j * 2)); flare(cx + Math.cos(an) * d, fy + Math.sin(an) * d, U * .05 * (.5 + .5 * Math.sin(t * 10 + j * 2.3)) * pk, an); }
    }
    if (fl > .01) {
      const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, DG * .7);
      fg.addColorStop(0, `rgba(255,255,255,${clamp(fl)})`); fg.addColorStop(1, `rgba(170,200,255,${clamp(fl * .3)})`);
      ctx.fillStyle = fg; ctx.fillRect(-30, -30, W + 60, H + 60);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- ライフサイクル ----
  function loop(now) {
    if (!S) return;
    const dt = S.last ? Math.min(.05, (now - S.last) / 1000) : .016; S.last = now;
    S.t += dt * S.speed;
    if (S.t >= TL.end) { const o = S.o; stop(); o.onEnd && o.onEnd(); return; }
    render(S.t);
    S.raf = requestAnimationFrame(loop);
  }
  function stop() {
    if (!S) return;
    const s = S; S = null; cancelAnimationFrame(s.raf); g.removeEventListener('resize', setup);
    cv && cv.remove(); cv = lo = ctx = lctx = img = F = null; s.res();
  }
  function quick(o, res) {                                                         // prefers-reduced-motion 用の静かな代替
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;z-index:2147483000;background:radial-gradient(circle,rgba(235,242,255,.85),rgba(150,170,210,.25) 60%,transparent 75%)';
    document.body.appendChild(d); requestAnimationFrame(() => d.style.opacity = 1); o.onPeak && o.onPeak();
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => { d.remove(); o.onEnd && o.onEnd(); res(); }, 260); }, 450);
  }
  function play(o = {}) {
    stop();
    return new Promise(res => {
      if (o.respectReducedMotion !== false && g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches) return quick(o, res);
      cv = document.createElement('canvas'); lo = document.createElement('canvas');
      cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' + (o.zIndex || 2147483000);
      ctx = cv.getContext('2d'); lctx = lo.getContext('2d');
      setup(); (o.parent || document.body).appendChild(cv);
      S = { o, res, t: 0, last: 0, a0: Math.random() * TAU, rings: [], P: [], raf: 0, speed: o.speed || 1 };
      g.addEventListener('resize', setup);
      S.raf = requestAnimationFrame(loop);
    });
  }
  g.LiquidMetalRampage = { play, stop, get isPlaying() { return !!S; }, duration: TL.end };
})(typeof window !== 'undefined' ? window : globalThis);

/*!
 * BlackHoleEffect - ブラックホール崩壊型 正解時演出(独立モジュール / DopaEffect とは状態・DOM・イベントを共有しない)
 * API:
 *   BlackHoleEffect.play(anchorEl?, opts?)   原点は anchorEl の中心(省略時は画面中央)
 *   BlackHoleEffect.cancel()                 即時停止。ループ・イベント・DOM・warpTargetへの変更を全解除
 *   BlackHoleEffect.isPlaying()
 * opts: { reduceMotion?, timeScale?(確認用 0.1-2), warpTarget?: Element }
 *   warpTarget を渡すと、そのElementに transform(縮小・回転・歪み)だけを一時適用して「画面そのもの」を吸い込む。
 *   レイアウトは変えない。ただし transform を持つ要素内の position:fixed の子は基準がずれるので注意。
 * 全体 2.8 秒: 暗転/出現 0-350 → 吸引 350-1000 → リング形成 1000-1400 → 歪み・高速回転 1400-1850
 *              → 爆発/衝撃波/光片 1850-2150 → 収束 2150-2650 → 完全解除 2650-2800
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2, T_END = 2800, cur = null;
  var DK = [1.3, 1.55, 1.85, 2.2, 2.7];            // 降着円盤: リング半径(Rh倍)
  var DW = [5, 7, 9, 7, 5];                        // 幅
  var DA = [1, 0.9, 0.75, 0.55, 0.4];              // 明るさ
  var DC = ['255,255,255', '205,228,255', '140,190,255', '155,120,255', '110,70,225'];
  var PAL = ['255,255,255', '255,255,255', '170,205,255', '120,170,255', '160,120,255', '130,80,240'];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function ri(a, b) { return Math.floor(rnd(a, b + 1)); }
  function cl(x, a, b) { return x < a ? a : x > b ? b : x; }
  function seg(t, a, b) { return cl((t - a) / (b - a), 0, 1); }
  function eo(p) { return 1 - Math.pow(1 - p, 3); }
  function ec(p) { return p * p * (3 - 2 * p); }

  function start(anchor, opts) {
    opts = opts || {};
    var dead = false, raf = 0, timer = 0, t0 = null, last = 0, ema = 16, quality = 1, frames = 0;
    var tsc = cl(+opts.timeScale || 1, 0.1, 4);
    var root = null, self = { destroy: destroy };
    cur = self;

    var W = global.innerWidth, H = global.innerHeight, diag = Math.hypot(W, H), mn = Math.min(W, H);
    var reduced = opts.reduceMotion != null ? !!opts.reduceMotion :
      !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var small = mn < 600, sc = cl(mn / 800, 0.55, 1.5), Rb = mn * 0.5, Rh0 = cl(mn * 0.09, 44, 120);

    var cx = W / 2, cy = H / 2;
    if (anchor && anchor.getBoundingClientRect) {
      var ar = anchor.getBoundingClientRect();
      if (ar.width > 1 && ar.height > 1) { cx = cl(ar.left + ar.width / 2, 0, W); cy = cl(ar.top + ar.height / 2, 0, H); }
    } else if (anchor && isFinite(anchor.x) && isFinite(anchor.y)) { cx = anchor.x; cy = anchor.y; }

    /* ---------- DOM(独立オーバーレイ) ---------- */
    var fill = 'position:absolute;left:0;top:0;width:100%;height:100%;';
    root = document.createElement('div');
    root.setAttribute('aria-hidden', 'true'); root.setAttribute('data-bh-overlay', '');
    root.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483000;pointer-events:none;overflow:hidden;contain:strict;isolation:isolate;';
    var veil = document.createElement('div');
    veil.style.cssText = fill + 'opacity:0;background:radial-gradient(circle at ' + cx + 'px ' + cy + 'px,#000 0,rgba(4,0,18,1) 22%,rgba(12,5,44,1) 100%);';
    var stage = document.createElement('div');
    stage.style.cssText = fill + 'will-change:transform;transform-origin:' + cx + 'px ' + cy + 'px;';
    var cs = Math.min(global.devicePixelRatio || 1, 1.5);
    while (W * H * cs * cs > 3.0e6) cs *= 0.85;
    function mkCanvas() {
      var c = document.createElement('canvas');
      c.width = Math.ceil(W * cs); c.height = Math.ceil(H * cs); c.style.cssText = fill;
      return c;
    }
    var cvA = mkCanvas(), cvB = mkCanvas(), ctx = cvA.getContext('2d'), ctb = cvB.getContext('2d');
    if (!ctx || !ctb) throw new Error('canvas unavailable');
    var flash = document.createElement('div');
    flash.style.cssText = fill + 'opacity:0;transform-origin:' + cx + 'px ' + cy + 'px;background:radial-gradient(circle at ' + cx + 'px ' + cy +
      'px,#fff 0,rgba(235,240,255,.95) 14%,rgba(140,170,255,.55) 34%,rgba(110,60,230,.25) 55%,rgba(0,0,0,0) 78%);';
    stage.appendChild(cvA); stage.appendChild(cvB);
    root.appendChild(veil); root.appendChild(stage); root.appendChild(flash);
    document.body.appendChild(root);

    /* 画面そのものを歪ませる(任意・transformのみ) */
    var tg = reduced ? null : (opts.warpTarget || null), tgSaved = null;
    if (tg) {
      var tr = tg.getBoundingClientRect();
      tgSaved = { t: tg.style.transform, o: tg.style.transformOrigin, w: tg.style.willChange, n: tg.style.transition };
      tg.style.transition = 'none'; tg.style.willChange = 'transform';
      tg.style.transformOrigin = (cx - tr.left) + 'px ' + (cy - tr.top) + 'px';
    }

    /* ---------- 開始時にランダム決定する細部 ---------- */
    var phi0 = rnd(0, TAU), psi0 = rnd(-0.5, 0.5), tilt0 = rnd(0.24, 0.32);
    var spinDir = Math.random() < 0.5 ? -1 : 1, twDir = Math.random() < 0.5 ? -1 : 1;
    var stars = [], nS = Math.round(cl(W * H / (1280 * 720) * 220, 100, 300) * (small ? 0.7 : 1));
    for (var i = 0; i < nS; i++) {
      var sr = Math.sqrt(Math.random()) * diag * 0.55 + 20;
      stars.push({ r: sr, a: rnd(0, TAU), s: rnd(0.6, 1.9) * sc, d: rnd(0.7, 1.3), c: PAL[ri(0, 5)] });
    }
    var flows = [], nF = small ? 20 : 34;
    for (i = 0; i < nF; i++) flows.push({ a0: rnd(0, TAU), curl: rnd(-1, 1) * 0.9, ph: Math.random(), sp: rnd(0.35, 0.7), w: rnd(1, 2.2), c: PAL[ri(0, 5)] });
    var bRays = [], nB = small ? 18 : 30;
    for (i = 0; i < nB; i++) bRays.push({ a: rnd(0, TAU), w: rnd(0.006, 0.03), len: rnd(0.6, 1.1) * diag, c: Math.random() < 0.7 ? '210,225,255' : '170,130,255' });
    var arcs = [];
    for (i = 0; i < 10; i++) arcs.push({ ri: ri(0, 4), b: rnd(0, TAU), sp: rnd(0.8, 1.3) });
    var waves = [[1850, 1, 1], [1930, 0.8, 1], [2020, 0.65, 0], [2130, 0.5, 0]];

    var ps = [], sparks = [], shards = [], acc = 0, burstDone = false, spin = 0, feed = 0, Rhn = 0;
    var cap = Math.round(cl(W * H / (1280 * 720) * 650, 260, 720) * (small ? 0.7 : 1));
    var hasConic = !!ctx.createConicGradient;

    /* ---------- 空間の歪み(重力レンズ): 全ての背景要素がこの写像を通る ---------- */
    var wx = 0, wy = 0, fS = 0, fTw = 0, fRA = 0, fRP = 0, fSR = 0, fSA = 0, fSW = 1;
    function warp(r0, a0) {
      var u = r0 / Rb;
      var r = r0 * (1 - fS * 0.86 * Math.exp(-u * u * 3.3));          // 中心へ引き込む / S<0 で外へ膨らむ
      if (fRA) r += fRA * Math.sin(r0 * 0.05 / sc + fRP) * Math.exp(-u * 1.2); // 吸い込まれる波打ち
      if (fSA) { var dd = (r0 - fSR) / fSW; r += fSA * Math.exp(-dd * dd); }    // 衝撃波面での空間の押し出し
      var a = a0 + fTw * Math.exp(-u * u * 1.3);                         // フレームドラッギング(ねじれ)
      wx = cx + Math.cos(a) * r; wy = cy + Math.sin(a) * r;
    }

    function hsf(t) {   // 球体の大きさ
      if (t < 350) return eo(seg(t, 0, 350));
      if (t < 1760) return 1 + 0.35 * seg(t, 350, 1760);
      if (t < 1850) return 1.35 * (1 - 0.8 * eo(seg(t, 1760, 1850)));
      return 0.27 * (1 - eo(seg(t, 1850, 2100)));
    }

    function spawnSuck(n) {
      n = Math.round(n * quality);
      for (var k = 0; k < n && ps.length < cap * quality + 40; k++) {
        var r = Rhn * 2.5 + Math.pow(Math.random(), 0.7) * (diag * 0.55 - Rhn * 2.5), a = rnd(0, TAU);
        var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        ps.push({ r: r, a: a, w: rnd(0.8, 1.6) * spinDir, v: rnd(0.35, 0.8), x: x, y: y, px: x, py: y, sz: rnd(1, 2.8) * sc, c: PAL[ri(0, 5)] });
      }
    }
    function burst() {
      var k, n = Math.round((small ? 260 : 460) * quality);
      ps.length = 0;
      for (k = 0; k < n; k++) {
        var a = rnd(0, TAU), v = rnd(0.25, 1) * 2200 * sc;
        sparks.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, ln: rnd(0.02, 0.05), sz: rnd(1, 2.6) * sc, c: PAL[ri(0, 5)] });
      }
      for (k = 0, n = small ? 14 : 24; k < n; k++) {
        var nv = ri(3, 4), an = [], vs = [], size = rnd(14, 70) * sc, da = rnd(0, TAU), v2 = rnd(500, 1600) * sc, j;
        for (j = 0; j < nv; j++) an.push(rnd(0, TAU));
        an.sort(function (p, q) { return p - q; });
        for (j = 0; j < nv; j++) { var rr = rnd(0.5, 1) * size; vs.push([Math.cos(an[j]) * rr, Math.sin(an[j]) * rr]); }
        shards.push({ v: vs, sz: size, x: cx, y: cy, vx: Math.cos(da) * v2, vy: Math.sin(da) * v2, rot: rnd(0, TAU), vr: rnd(-9, 9),
          fl: rnd(0, TAU), vf: rnd(-6, 6), c: PAL[ri(2, 5)] });
      }
    }

    /* ---------- 更新(状態・DOM) ---------- */
    function update(t, dt) {
      var i, p, sk = seg(t, 350, 1850);
      var om = 1.2 + 24 * Math.pow(eo(seg(t, 1000, 1850)), 2);
      if (t >= 1850) om *= 1 - seg(t, 1850, 1900);
      spin += (reduced ? 0.4 : om) * dt * spinDir;
      feed *= Math.exp(-1.8 * dt);
      Rhn = Rh0 * hsf(t);

      if (!reduced) {
        if (t >= 350 && t < 1850) {
          acc += (t < 1500 ? 560 : 220) * seg(t, 350, 700) * dt * (small ? 0.6 : 1);
          var n = Math.floor(acc); acc -= n; spawnSuck(n);
        }
        for (i = ps.length - 1; i >= 0; i--) {
          p = ps[i]; p.px = p.x; p.py = p.y;
          var ru = p.r / Rb;
          p.a += p.w * (0.55 + 1.6 / (ru + 0.18)) * (0.7 + 1.8 * sk) * dt;
          p.r -= (p.v * Rb * (0.35 + sk * 1.4) + 140 * sc / (ru + 0.12)) * dt;
          if (p.r <= Rhn * 1.05 + 2) { feed = Math.min(1, feed + 0.012); ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
          p.x = cx + Math.cos(p.a) * p.r; p.y = cy + Math.sin(p.a) * p.r;
        }
        if (!burstDone && t >= 1850) { burstDone = true; burst(); }
        var kd = Math.exp(-1.5 * dt), ka = seg(t, 2150, 2450) * 7, s;
        for (i = 0; i < sparks.length; i++) {
          s = sparks[i];
          s.vx = (s.vx + (cx - s.x) * ka * dt) * kd; s.vy = (s.vy + (cy - s.y) * ka * dt) * kd; s.x += s.vx * dt; s.y += s.vy * dt;
        }
        for (i = 0; i < shards.length; i++) {
          s = shards[i];
          s.vx = (s.vx + (cx - s.x) * ka * dt) * kd; s.vy = (s.vy + (cy - s.y) * ka * dt) * kd;
          s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vr * dt; s.fl += s.vf * dt;
        }
      }

      /* 暗転 */
      var va = t < 350 ? 0.76 * eo(seg(t, 0, 350)) : t < 1850 ? 0.76 + 0.08 * seg(t, 350, 1850) :
        t < 2150 ? 0.84 - 0.64 * eo(seg(t, 1850, 2150)) : 0.2 * (1 - eo(seg(t, 2150, 2650)));
      veil.style.opacity = (va * (reduced ? 0.55 : 1)).toFixed(3);

      /* 爆発の白色光(一度だけ・立ち上がり70ms・滑らかに減衰) */
      var fa = t < 1760 ? 0 : t < 1850 ? 0.25 * seg(t, 1760, 1850) : t < 1920 ? 0.25 + 0.75 * ec(seg(t, 1850, 1920)) : Math.pow(1 - seg(t, 1920, 2350), 1.8);
      flash.style.opacity = (fa * (reduced ? 0.28 : 0.95)).toFixed(3);
      flash.style.transform = 'scale(' + (0.4 + 1.4 * seg(t, 1850, 2200)).toFixed(3) + ')';

      /* 画面揺れ・ズーム */
      var dx = 0, dy = 0, z = 1, pg = 1, rt = 0, sk2 = 0;
      if (!reduced) {
        var A = (t >= 1400 && t < 1850) ? (1.5 + 4 * seg(t, 1400, 1850)) * sc * 0.5 : 0, B = 0;
        if (A) { dx = (Math.sin(t * 0.05) + Math.sin(t * 0.083)) * A; dy = (Math.sin(t * 0.061) + Math.sin(t * 0.097)) * A; }
        if (t >= 1850 && t < 2200) B = 22 * sc * Math.pow(1 - seg(t, 1850, 2200), 2);
        dx += (Math.random() * 2 - 1) * B; dy += (Math.random() * 2 - 1) * B;
        z = t < 1850 ? 1 - 0.025 * sk : t < 1950 ? 0.975 + 0.085 * eo(seg(t, 1850, 1950)) : 1.06 - 0.06 * eo(seg(t, 1950, 2400));
        if (tg) {  /* 画面そのものが中心へ潰れ、爆発で弾け戻る */
          if (t < 1850) { pg = 1 - 0.27 * Math.pow(sk, 1.6); rt = -9 * sk * sk; sk2 = 1.6 * Math.sin(t * 0.012) * seg(t, 1000, 1850); }
          else if (t < 1950) { var q = eo(seg(t, 1850, 1950)); pg = 0.73 + 0.34 * q; rt = -9 * (1 - q); }
          else pg = 1 + 0.07 * Math.exp(-(t - 1950) / 160) * Math.cos((t - 1950) / 70);
          tg.style.transform = 'translate3d(' + (dx * 0.6).toFixed(1) + 'px,' + (dy * 0.6).toFixed(1) + 'px,0) rotate(' + rt.toFixed(2) +
            'deg) skewX(' + sk2.toFixed(2) + 'deg) scale(' + pg.toFixed(4) + ')';
        }
      }
      stage.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + z.toFixed(4) + ')';
    }

    /* ---------- 描画A: 空間・円盤・衝撃波(毎フレーム全再描画) ---------- */
    function drawGrid(gA) {
      var gsp = (small ? 64 : 76) * sc, step = (quality > 0.6 ? 22 : 34) * sc, pass, k, x, y, first;
      var kx0 = Math.floor(-cx / gsp) - 2, kx1 = Math.ceil((W - cx) / gsp) + 2, ky0 = Math.floor(-cy / gsp) - 2, ky1 = Math.ceil((H - cy) / gsp) + 2;
      ctx.globalAlpha = gA;
      for (pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? 'rgba(160,205,255,.6)' : 'rgba(115,95,255,.38)'; ctx.lineWidth = (pass ? 1.3 : 1) * sc;
        ctx.beginPath();
        for (k = ky0; k <= ky1; k++) {
          if ((k % 4 === 0) !== (pass === 1)) continue;
          y = cy + k * gsp; first = true;
          for (x = -step * 2; x <= W + step * 2; x += step) {
            warp(Math.hypot(x - cx, y - cy), Math.atan2(y - cy, x - cx));
            if (first) { ctx.moveTo(wx, wy); first = false; } else ctx.lineTo(wx, wy);
          }
        }
        for (k = kx0; k <= kx1; k++) {
          if ((k % 4 === 0) !== (pass === 1)) continue;
          x = cx + k * gsp; first = true;
          for (y = -step * 2; y <= H + step * 2; y += step) {
            warp(Math.hypot(x - cx, y - cy), Math.atan2(y - cy, x - cx));
            if (first) { ctx.moveTo(wx, wy); first = false; } else ctx.lineTo(wx, wy);
          }
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function drawStars(gA) {
      var n = Math.floor(stars.length * Math.max(0.5, quality)), i, s, x1, y1, da;
      for (i = 0; i < n; i++) {
        s = stars[i];
        warp(s.r, s.a); x1 = wx; y1 = wy;
        da = (0.015 + 0.22 * Math.max(0, fS)) / (0.35 + s.r / Rb) * s.d;   // レンズで円弧状に引き伸ばされる
        warp(s.r, s.a + da);
        ctx.globalAlpha = gA * 0.9; ctx.strokeStyle = 'rgba(' + s.c + ',.9)'; ctx.lineWidth = s.s;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(wx + 0.01, wy); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function drawFlows(t, a_) {   // 周囲から球体へ流れ込む光線
      var Rfar = diag * 0.6, Rin = Math.max(Rhn * 1.2, 8), sk = seg(t, 350, 1850), i, j, f;
      ctx.lineCap = 'round';
      for (i = 0; i < flows.length; i++) {
        f = flows[i];
        var u = (f.ph + t * 0.001 * f.sp * (0.8 + sk)) % 1, px = 0, py = 0;
        for (j = 0; j <= 6; j++) {
          var v = Math.max(0, u - 0.22) + (u - Math.max(0, u - 0.22)) * j / 6;
          var rho = Rin + (Rfar - Rin) * Math.pow(1 - v, 1.7), al = f.a0 + f.curl * v * 2.2 * (0.4 + sk) * spinDir;
          var x = cx + Math.cos(al) * rho, y = cy + Math.sin(al) * rho;
          if (j) {
            ctx.strokeStyle = 'rgba(' + f.c + ',' + (a_ * (j / 6) * (0.25 + 0.75 * v)).toFixed(3) + ')';
            ctx.lineWidth = f.w * sc * (0.5 + v);
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
          }
          px = x; py = y;
        }
      }
    }
    var ex = 0, ey = 0;
    function ep(a, b, phi, cp, sp) { var X = a * Math.cos(phi), Y = b * Math.sin(phi); ex = cx + X * cp - Y * sp; ey = cy + X * sp + Y * cp; }
    function diskHalf(front, Rh, formR, ringA, tl, psi, arcA, dphi) {
      var cp = Math.cos(psi), sp = Math.sin(psi), n = quality > 0.6 ? 44 : 30, r, j, a, b, p1, p2, pm, al, x1, y1;
      ctx.lineCap = 'butt';
      for (r = 0; r < 5; r++) {
        a = Rh * DK[r] * formR; b = a * tl; ctx.lineWidth = DW[r] * sc * (0.4 + 0.6 * ringA);
        for (j = 0; j < n; j++) {
          p1 = j / n * TAU; p2 = (j + 1) / n * TAU; pm = (p1 + p2) / 2;
          if ((Math.sin(pm) >= 0) !== front) continue;
          al = ringA * (0.25 + 0.75 * (0.5 + 0.5 * Math.cos(pm - phi0))) * (0.8 + 0.2 * Math.sin(3 * pm - spin * 0.35 * (1 + r * 0.2))) * DA[r];
          ep(a, b, p1, cp, sp); x1 = ex; y1 = ey; ep(a, b, p2, cp, sp);
          ctx.strokeStyle = 'rgba(' + DC[r] + ',' + al.toFixed(3) + ')';
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
        }
      }
      if (arcA > 0.01) {   // 高速回転を示す尾を引く光(点滅ではなく移動で見せる)
        ctx.lineCap = 'round'; ctx.lineWidth = 2.4 * sc;
        for (var q = 0; q < arcs.length; q++) {
          var ar = arcs[q], rr = Rh * DK[ar.ri] * formR, ph = ar.b + spin * ar.sp;
          for (j = 0; j < 8; j++) {
            p1 = ph - spinDir * j * dphi; p2 = p1 - spinDir * dphi; pm = (p1 + p2) / 2;
            if ((Math.sin(pm) >= 0) !== front) continue;
            ep(rr, rr * tl, p1, cp, sp); x1 = ex; y1 = ey; ep(rr, rr * tl, p2, cp, sp);
            ctx.strokeStyle = 'rgba(255,255,255,' + (arcA * (1 - j / 8) * (0.35 + 0.65 * (0.5 + 0.5 * Math.cos(pm - phi0)))).toFixed(3) + ')';
            ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(ex, ey); ctx.stroke();
          }
        }
      }
    }
    function drawHalo(Rh, hr, ha, split) {
      var passes = [[Rh * 0.55, 'rgba(110,70,255,.22)', 0], [Rh * 0.2, 'rgba(120,170,255,.55)', 1], [Rh * 0.055, 'rgba(255,255,255,.95)', 1]], i, g;
      ctx.lineCap = 'round'; ctx.globalAlpha = Math.min(1, ha);
      for (i = 0; i < 3; i++) {
        if (passes[i][2] && hasConic) {   // ドップラー効果: 片側が明るく、反対側は暗く紫がかる
          g = ctx.createConicGradient(phi0, cx, cy);
          g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(170,200,255,.8)'); g.addColorStop(0.5, 'rgba(130,90,240,.45)');
          g.addColorStop(0.75, 'rgba(170,200,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,1)');
          ctx.strokeStyle = g;
        } else ctx.strokeStyle = passes[i][1];
        ctx.lineWidth = Math.max(1, passes[i][0]);
        ctx.beginPath(); ctx.arc(cx, cy, hr, 0, TAU); ctx.stroke();
      }
      if (split > 0.4) {   // RGB分離
        ctx.lineWidth = Math.max(1, Rh * 0.04);
        ctx.setTransform(cs, 0, 0, cs, -split * cs, 0); ctx.strokeStyle = 'rgba(255,60,120,.6)'; ctx.beginPath(); ctx.arc(cx, cy, hr, 0, TAU); ctx.stroke();
        ctx.setTransform(cs, 0, 0, cs, split * cs, 0); ctx.strokeStyle = 'rgba(60,120,255,.7)'; ctx.beginPath(); ctx.arc(cx, cy, hr, 0, TAU); ctx.stroke();
        ctx.setTransform(cs, 0, 0, cs, 0, 0);
      }
      ctx.globalAlpha = 1;
    }
    function drawHole(t) {
      var hs = hsf(t), Rh = Rh0 * hs; if (Rh < 1.5) return;
      var ringF = eo(seg(t, 1000, 1400)), col = 1 - eo(seg(t, 1760, 1850)) * 0.72, gone = 1 - eo(seg(t, 1850, 1900));
      var ringA = ringF * gone, formR = (1 + 1.5 * (1 - ringF)) * col, fd = Math.min(1, feed);
      var spd = seg(t, 1400, 1850), tl = tilt0 * (1 + 0.12 * Math.sin(t * 0.0023)) + (reduced ? 0 : 0.08 * Math.sin(t * 0.006) * spd);
      var psi = psi0 + (reduced ? 0 : 0.12 * Math.sin(t * 0.0018) + 0.25 * spd * Math.sin(t * 0.004));
      var arcA = reduced ? 0 : seg(t, 1100, 1500) * gone, dphi = 0.06 + 0.14 * spd;
      var haloA = (0.12 + 0.88 * ringF) * gone * Math.min(1, hs * 2), hr = Rh * 1.16 * (1 + 0.5 * (1 - ringF)) * col;
      var g = ctx.createRadialGradient(cx, cy, Rh * 0.9, cx, cy, Rh * (3.2 + 2.2 * ringF + fd * 1.5));
      g.addColorStop(0, 'rgba(150,110,255,' + ((0.35 * (0.4 + ringF) + 0.3 * fd) * gone).toFixed(3) + ')');
      g.addColorStop(0.35, 'rgba(70,110,255,' + ((0.18 * (0.4 + ringF)) * gone).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, Rh * (3.2 + 2.2 * ringF + fd * 1.5), 0, TAU); ctx.fill();
      var ap = eo(seg(t, 150, 700));   // 出現時に一度だけ広がる空間の波紋
      if (ap > 0 && ap < 1) {
        ctx.strokeStyle = 'rgba(150,120,255,' + (0.5 * (1 - ap)).toFixed(3) + ')'; ctx.lineWidth = 2 * sc;
        ctx.beginPath(); ctx.arc(cx, cy, Rh * (1 + 2.2 * ap), 0, TAU); ctx.stroke();
      }
      diskHalf(false, Rh, formR, ringA, tl, psi, arcA, dphi);
      ctx.globalCompositeOperation = 'source-over';     // 暗黒の球体(完全に不透明)
      g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Rh);
      g.addColorStop(0, '#000'); g.addColorStop(0.82, '#010006'); g.addColorStop(1, '#1a0a40');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, Rh, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      drawHalo(Rh, hr, haloA, reduced ? 0 : (0.5 + 3 * spd) * sc * gone);
      diskHalf(true, Rh, formR, ringA, tl, psi, arcA, dphi);
    }
    function drawBurst(t) {
      if (t < 1760) return;
      var i, g, r, a;
      if (t < 1850) {   // 崩壊直前: 圧縮された光が中心に集まる
        a = seg(t, 1760, 1850); r = Rh0 * (0.3 + 0.8 * a);
        g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(255,255,255,' + (0.9 * a).toFixed(3) + ')'); g.addColorStop(1, 'rgba(150,170,255,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
        return;
      }
      var dA = Math.pow(1 - seg(t, 1850, 2300), 1.5) * 0.55;
      if (dA > 0.01) {   // エネルギー球
        r = eo(seg(t, 1850, 2300)) * Rb * 1.8;
        g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        g.addColorStop(0, 'rgba(255,255,255,' + dA.toFixed(3) + ')'); g.addColorStop(0.55, 'rgba(150,180,255,' + (dA * 0.5).toFixed(3) + ')');
        g.addColorStop(0.9, 'rgba(110,70,230,' + (dA * 0.25).toFixed(3) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
      }
      if (!reduced) {
        var rayA = eo(seg(t, 1850, 1900)) * Math.pow(1 - seg(t, 1850, 2400), 1.5);
        if (rayA > 0.01) for (i = 0; i < bRays.length; i++) {
          var b = bRays[i], tx = cx + Math.cos(b.a) * b.len, ty = cy + Math.sin(b.a) * b.len;
          g = ctx.createLinearGradient(cx, cy, tx, ty);
          g.addColorStop(0, 'rgba(255,255,255,' + rayA.toFixed(3) + ')'); g.addColorStop(0.4, 'rgba(' + b.c + ',' + (rayA * 0.5).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + b.c + ',0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(b.a - b.w) * b.len, cy + Math.sin(b.a - b.w) * b.len);
          ctx.lineTo(cx + Math.cos(b.a + b.w) * b.len, cy + Math.sin(b.a + b.w) * b.len); ctx.fill();
        }
      }
      for (i = 0; i < waves.length; i++) {   // 多重の衝撃波(内側に暗い谷=空間のへこみ)
        if (reduced && i > 0) break;
        var w = waves[i], p = seg(t, w[0], w[0] + 900); if (p <= 0 || p >= 1) continue;
        r = eo(p) * diag * 0.75; var wd = (30 + 40 * (1 - p)) * sc, al = Math.pow(1 - p, 1.3) * w[1] * (reduced ? 0.5 : 1);
        ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = 'rgba(2,0,14,' + (0.4 * al).toFixed(3) + ')'; ctx.lineWidth = wd * 1.6;
        ctx.beginPath(); ctx.arc(cx, cy, r * 0.94, 0, TAU); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = wd * 2.2; ctx.strokeStyle = 'rgba(110,70,255,' + (0.18 * al).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
        ctx.lineWidth = wd; ctx.strokeStyle = 'rgba(110,170,255,' + (0.5 * al).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
        if (w[2] && !reduced) {
          ctx.lineWidth = Math.max(1, wd * 0.12);
          ctx.setTransform(cs, 0, 0, cs, -3 * sc * cs, 0); ctx.strokeStyle = 'rgba(255,60,120,' + (0.6 * al).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
          ctx.setTransform(cs, 0, 0, cs, 3 * sc * cs, 0); ctx.strokeStyle = 'rgba(60,120,255,' + (0.7 * al).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
          ctx.setTransform(cs, 0, 0, cs, 0, 0);
        }
        ctx.lineWidth = Math.max(1, wd * 0.22); ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * al).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      }
    }
    function drawA(t) {
      ctx.setTransform(cs, 0, 0, cs, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      var k = reduced ? 0.5 : 1, post = t < 1850 ? 1 : Math.max(0, 1 - seg(t, 1850, 1950));
      fS = (t < 1850 ? eo(seg(t, 150, 1850)) : t < 2000 ? 1 - 1.35 * eo(seg(t, 1850, 2000)) : -0.35 * Math.exp(-(t - 2000) / 220) * Math.cos((t - 2000) / 90)) * k;
      fTw = reduced ? 0 : twDir * (2.2 * Math.pow(seg(t, 900, 1850), 1.3) + 0.1 * spin * spinDir * twDir) * post;
      fRA = reduced ? 0 : 7 * sc * seg(t, 1000, 1850) * post;
      fRP = t * 0.006;
      fSR = eo(seg(t, 1850, 2500)) * diag * 0.75; fSA = eo(seg(t, 1850, 1920)) * (1 - seg(t, 1850, 2500)) * 38 * sc * k; fSW = 70 * sc;
      var gA = eo(seg(t, 150, 700)) * (1 - eo(seg(t, 1900, 2400))) * (reduced ? 0.6 : 1);
      if (gA > 0.01) { drawGrid(gA); drawStars(gA); }
      var rayA = reduced ? 0 : eo(seg(t, 350, 800)) * (1 - eo(seg(t, 1750, 1850)));
      if (rayA > 0.01) drawFlows(t, rayA);
      drawHole(t);
      drawBurst(t);
    }

    /* ---------- 描画B: 粒子・光片(残像あり) ---------- */
    function drawB(t) {
      ctb.setTransform(cs, 0, 0, cs, 0, 0); ctb.globalAlpha = 1; ctb.globalCompositeOperation = 'destination-out';
      ctb.fillStyle = 'rgba(0,0,0,' + (reduced ? 1 : t < 2150 ? 0.2 : 0.34) + ')'; ctb.fillRect(0, 0, W, H);
      if (reduced) return;
      ctb.globalCompositeOperation = 'lighter'; ctb.lineCap = 'round';
      var i, p, s, g = t < 2150 ? 1 : 1 - seg(t, 2300, 2650), a;
      for (i = 0; i < ps.length; i++) {   // 吸い込まれる粒子(らせん軌道)
        p = ps[i]; a = cl(0.35 + 1.2 * (1 - p.r / Rb), 0.2, 1) * g;
        ctb.lineWidth = p.sz; ctb.strokeStyle = 'rgba(' + p.c + ',' + a.toFixed(2) + ')';
        ctb.beginPath(); ctb.moveTo(p.px, p.py); ctb.lineTo(p.x + 0.01, p.y); ctb.stroke();
      }
      if (g < 0.01) return;
      for (i = 0; i < sparks.length; i++) {   // 飛散する光片(細片)
        s = sparks[i];
        ctb.lineWidth = s.sz; ctb.strokeStyle = 'rgba(' + s.c + ',' + g.toFixed(2) + ')';
        ctb.beginPath(); ctb.moveTo(s.x, s.y); ctb.lineTo(s.x - s.vx * s.ln, s.y - s.vy * s.ln); ctb.stroke();
      }
      for (i = 0; i < shards.length; i++) {   // 飛散する光片(結晶)
        s = shards[i];
        var fx = Math.max(0.18, Math.abs(Math.cos(s.fl))), cr = Math.cos(s.rot), sr = Math.sin(s.rot), P = new Path2D(), k;
        for (k = 0; k < s.v.length; k++) {
          var vx = s.v[k][0] * fx, vy = s.v[k][1], X = s.x + vx * cr - vy * sr, Y = s.y + vx * sr + vy * cr;
          if (k) P.lineTo(X, Y); else P.moveTo(X, Y);
        }
        P.closePath();
        var lg = ctb.createLinearGradient(s.x - s.sz, s.y - s.sz, s.x + s.sz, s.y + s.sz);
        lg.addColorStop(0, '#fff'); lg.addColorStop(0.5, 'rgb(' + s.c + ')'); lg.addColorStop(1, '#fff');
        ctb.globalAlpha = 0.3 * g; ctb.fillStyle = lg; ctb.fill(P);
        ctb.globalAlpha = g; ctb.lineWidth = 1.4 * sc; ctb.strokeStyle = 'rgba(' + s.c + ',.95)'; ctb.stroke(P);
      }
      ctb.globalAlpha = 1;
    }

    /* ---------- ループ / 終了管理(開始・終了はここで一元管理) ---------- */
    function frame(now) {
      if (dead) return;
      try {
        if (t0 === null) { t0 = now; last = now; }
        var real = Math.min(now - last, 50), t = (now - t0) * tsc, dts = real * tsc / 1000; last = now; frames++;
        if (t >= T_END) { destroy(); return; }
        ema = ema * 0.9 + real * 0.1;
        if (frames > 6 && t > 250 && ema > 26 && quality > 0.35) { quality *= 0.8; ema = 16; }   // 負荷自動調整
        update(t, dts); drawA(t); drawB(t);
        raf = requestAnimationFrame(frame);
      } catch (e) { destroy(); if (global.console) console.error('[BlackHoleEffect]', e); }
    }
    function onVis() { if (document.hidden) destroy(); }

    document.addEventListener('visibilitychange', onVis);
    global.addEventListener('pagehide', destroy);
    global.addEventListener('popstate', destroy);
    global.addEventListener('hashchange', destroy);
    global.addEventListener('orientationchange', destroy);
    timer = setTimeout(destroy, T_END / tsc + 250);   // rAFが止まっても必ず片付ける
    raf = requestAnimationFrame(frame);

    function destroy() {
      if (dead) return;
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
      global.removeEventListener('pagehide', destroy);
      global.removeEventListener('popstate', destroy);
      global.removeEventListener('hashchange', destroy);
      global.removeEventListener('orientationchange', destroy);
      if (tg && tgSaved) {
        tg.style.transform = tgSaved.t; tg.style.transformOrigin = tgSaved.o; tg.style.willChange = tgSaved.w; tg.style.transition = tgSaved.n;
      }
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = null; ps.length = 0; sparks.length = 0; shards.length = 0;
      if (cur === self) cur = null;
    }
    return self;
  }

  function cancel() { if (cur) { var c = cur; cur = null; c.destroy(); } }
  function play(anchor, opts) {
    cancel();
    if (!global.document || !document.body) return false;
    try { start(anchor, opts); return true; } catch (e) { cancel(); if (global.console) console.error('[BlackHoleEffect]', e); return false; }
  }

  global.BlackHoleEffect = { play: play, cancel: cancel, isPlaying: function () { return !!cur; } };
})(typeof window !== 'undefined' ? window : this);

/*!
 * DopaEffect - プリズム系ドパガキ演出(独立モジュール)
 * 公開API:
 *   DopaEffect.play(anchorEl?, opts?)  演出開始(進行中のものは即キャンセル)
 *   DopaEffect.cancel()                演出を即時停止し、DOM/ループ/イベントを全解除
 *   DopaEffect.isPlaying()
 * opts: { reduceMotion?: boolean, shakeTarget?: Element, timeScale?: number(確認用スロー 0.1-2) }
 * 回答処理には一切触れません。呼び出し側は正解時に play() を1行呼ぶだけです。
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2, NS = 'http://www.w3.org/2000/svg';
  var T_END = 2400, uid = 0, cur = null;
  var CH = ['#ff2a55', '#2dff8f', '#3d7bff'];
  var SPEC = ['#ff2a55', '#ffb020', '#f6ff5a', '#3dff9a', '#2ee6ff', '#4b6bff', '#b44bff', '#ff2a55'];
  var HUES = [350, 35, 55, 150, 185, 225, 275, 320];
  var FAN = ['255,42,85', '255,176,32', '246,255,90', '61,255,154', '46,230,255', '75,107,255', '180,75,255'];

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function ri(a, b) { return Math.floor(rnd(a, b + 1)); }
  function cl(x, a, b) { return x < a ? a : x > b ? b : x; }
  function seg(t, a, b) { return cl((t - a) / (b - a), 0, 1); }
  function eo(p) { return 1 - Math.pow(1 - p, 3); }
  function svgEl(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  /* 全体の強さ(終盤の減衰): 1550まで1 → 2100で0.15 → 2300で0 */
  function gain(t) {
    if (t < 1550) return 1;
    if (t < 2100) return 1 - 0.85 * seg(t, 1550, 2100);
    return 0.15 * (1 - seg(t, 2100, 2300));
  }
  /* 奥行きズーム */
  function zoom(t) {
    if (t < 120) return 1 - 0.03 * seg(t, 0, 120);
    if (t < 400) return 0.97 + 0.17 * eo(seg(t, 120, 400));
    if (t < 1000) return 1.14 - 0.08 * seg(t, 400, 1000);
    if (t < 1150) return 1.06 + 0.08 * eo(seg(t, 1000, 1150));
    if (t < 1550) return 1.14 - 0.04 * seg(t, 1150, 1550);
    return 1.1 - 0.1 * eo(seg(t, 1550, 2300));
  }

  function start(anchor, opts) {
    opts = opts || {};
    var id = ++uid, dead = false, raf = 0, timer = 0, t0 = null, last = 0, ema = 16, quality = 1, frames = 0, lastM = 0, tsc = cl(+opts.timeScale || 1, 0.1, 4);
    var root = null, stage = null, self = { destroy: destroy };
    cur = self;

    var W = global.innerWidth, H = global.innerHeight, diag = Math.hypot(W, H);
    var reduced = opts.reduceMotion != null ? !!opts.reduceMotion :
      !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var small = Math.min(W, H) < 600;
    var sc = cl(Math.min(W, H) / 800, 0.55, 1.5);

    /* 演出の原点(正解表示の位置) */
    var cx = W / 2, cy = H / 2, rect = null;
    if (anchor && anchor.getBoundingClientRect) {
      var r = anchor.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) { rect = r; cx = cl(r.left + r.width / 2, 0, W); cy = cl(r.top + r.height / 2, 0, H); }
    } else if (anchor && isFinite(anchor.x) && isFinite(anchor.y)) { cx = anchor.x; cy = anchor.y; }

    /* ---------- DOM(独立オーバーレイ) ---------- */
    root = document.createElement('div');
    root.setAttribute('aria-hidden', 'true');
    root.setAttribute('data-dopa-overlay', '');
    root.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483000;' +
      'pointer-events:none;overflow:hidden;contain:strict;isolation:isolate;';
    stage = document.createElement('div');
    stage.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;will-change:transform;' +
      'transform-origin:' + cx + 'px ' + cy + 'px;';
    /* 正解表示まわりは演出を薄くして視認性を確保 */
    if (rect) {
      var hw = Math.min(rect.width / 2, W * 0.4), hh = Math.min(rect.height / 2, H * 0.4);
      var m = 'radial-gradient(ellipse ' + (hw + 80) + 'px ' + (hh + 80) + 'px at ' + cx + 'px ' + cy + 'px,' +
        'rgba(0,0,0,.3) 0%,rgba(0,0,0,.3) ' + (((hw + 10) / (hw + 80)) * 100).toFixed(1) + '%,#000 100%)';
      stage.style.webkitMaskImage = m; stage.style.maskImage = m;
    }
    var fill = 'position:absolute;left:0;top:0;width:100%;height:100%;';
    var ws = 0.25, wcv = document.createElement('canvas');
    wcv.width = Math.ceil(W * ws); wcv.height = Math.ceil(H * ws); wcv.style.cssText = fill;
    var wc = wcv.getContext('2d');

    var svg = svgEl('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H }, null);
    svg.style.cssText = fill;

    var cs = Math.min(global.devicePixelRatio || 1, 1.5);
    while (W * H * cs * cs > 3.0e6) cs *= 0.85;
    var cv = document.createElement('canvas');
    cv.width = Math.ceil(W * cs); cv.height = Math.ceil(H * cs); cv.style.cssText = fill;
    var ctx = cv.getContext('2d');
    var fxcv = document.createElement('canvas');
    fxcv.width = cv.width; fxcv.height = cv.height; fxcv.style.cssText = fill;
    var fx = fxcv.getContext('2d');
    if (!wc || !ctx || !fx) throw new Error('canvas unavailable');

    stage.appendChild(wcv); stage.appendChild(svg); stage.appendChild(fxcv); stage.appendChild(cv);
    root.appendChild(stage);
    var hl = null;
    if (rect) {
      hl = document.createElement('div');
      hl.style.cssText = 'position:absolute;left:' + (rect.left - 8) + 'px;top:' + (rect.top - 8) + 'px;width:' + (rect.width + 16) +
        'px;height:' + (rect.height + 16) + 'px;box-sizing:border-box;border:2px solid #fff;border-radius:16px;opacity:0;' +
        'box-shadow:0 0 22px 4px rgba(255,255,255,.55),-3px 0 0 0 rgba(255,42,85,.85),3px 0 0 0 rgba(61,123,255,.85);';
      root.appendChild(hl);
    }
    document.body.appendChild(root);

    /* ---------- SVG: 光線(分光)・衝撃波・万華鏡 ---------- */
    var defs = svgEl('defs', {}, svg), L = diag * 1.1;
    CH.concat(['#ffffff']).forEach(function (c, i) {
      var g = svgEl('radialGradient', { id: 'dg' + id + i, gradientUnits: 'userSpaceOnUse', cx: cx, cy: cy, r: L }, defs);
      svgEl('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.95 }, g);
      svgEl('stop', { offset: 0.14, 'stop-color': c, 'stop-opacity': i === 3 ? 0.7 : 0.8 }, g);
      svgEl('stop', { offset: 1, 'stop-color': c, 'stop-opacity': 0 }, g);
    });

    var kG = null, kIn = null, kdir = Math.random() < 0.5 ? -1 : 1;
    if (!reduced) {
      var nK = small ? [6, 8][ri(0, 1)] : [6, 8, 10, 12][ri(0, 3)], sa = TAU / nK, KR = diag * 0.5, i2;
      var sector = svgEl('g', { id: 'dk' + id }, defs);
      function pol(r, a) { return (r * Math.cos(a)).toFixed(1) + ',' + (r * Math.sin(a)).toFixed(1); }
      for (i2 = 0; i2 < 9; i2++) {
        svgEl('polygon', {
          points: pol(rnd(0.08, 1) * KR, rnd(0, sa)) + ' ' + pol(rnd(0.08, 1) * KR, rnd(0, sa)) + ' ' + pol(rnd(0.08, 1) * KR, rnd(0, sa)),
          fill: SPEC[ri(0, 6)], 'fill-opacity': 0.1, stroke: SPEC[ri(0, 6)], 'stroke-width': rnd(0.8, 2.2) * sc, 'stroke-opacity': 0.9
        }, sector);
      }
      for (i2 = 0; i2 < 6; i2++) {
        var p1 = pol(rnd(0, 0.5) * KR, rnd(0, sa)).split(','), p2 = pol(rnd(0.4, 1) * KR, rnd(0, sa)).split(',');
        svgEl('line', { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], stroke: i2 % 2 ? '#fff' : SPEC[ri(0, 6)], 'stroke-width': rnd(0.6, 1.6) * sc, 'stroke-opacity': 0.8 }, sector);
      }
      for (i2 = 0; i2 < 3; i2++) {
        var pc = pol(rnd(0.15, 0.9) * KR, rnd(0, sa)).split(',');
        svgEl('circle', { cx: pc[0], cy: pc[1], r: rnd(5, 26) * sc, fill: 'none', stroke: SPEC[ri(0, 6)], 'stroke-width': 1.4 * sc }, sector);
      }
      kG = svgEl('g', { opacity: 0 }, svg);
      kIn = svgEl('g', {}, kG);
      for (i2 = 0; i2 < nK; i2++) {
        var deg = Math.floor(i2 / 2) * 2 * sa * 180 / Math.PI;
        svgEl('use', { href: '#dk' + id, transform: 'rotate(' + deg.toFixed(2) + ')' + (i2 % 2 ? ' scale(1,-1)' : '') }, kIn);
      }
    }

    var rayG = svgEl('g', { opacity: 0 }, svg), rdir = Math.random() < 0.5 ? -1 : 1;
    var nR = small ? ri(8, 11) : ri(11, 16), rbase = rnd(0, TAU);
    for (var q = 0; q < nR; q++) {
      var ra = rbase + q * TAU / nR + rnd(-0.12, 0.12), rw = rnd(0.012, 0.042) * (q % 3 === 0 ? 1.6 : 1), rd = rnd(0.014, 0.032);
      for (var ch = 0; ch < 4; ch++) {
        var aa = ch === 3 ? ra : ra + (ch - 1) * rd, w2 = (ch === 3 ? rw * 0.35 : rw) / 2;
        svgEl('polygon', {
          points: cx + ',' + cy + ' ' + (cx + L * Math.cos(aa - w2)) + ',' + (cy + L * Math.sin(aa - w2)) + ' ' +
            (cx + L * Math.cos(aa + w2)) + ',' + (cy + L * Math.sin(aa + w2)),
          fill: 'url(#dg' + id + ch + ')', style: 'mix-blend-mode:screen'
        }, rayG);
      }
    }

    var ringG = svgEl('g', {}, svg), maxR = diag * 0.62;
    var rings = [[120, 700], [175, 720], [245, 740], [450, 760], [640, 780], [830, 800], [1000, 820]].map(function (d, i) {
      var g = svgEl('g', { opacity: 0 }, ringG), cols = reduced ? ['#fff'] : [CH[0], CH[1], CH[2], '#fff'];
      var mul = reduced ? [1] : [1.035, 1, 0.965, 1];
      return {
        s: d[0], d: d[1], g: g, mul: mul, i: i,
        c: cols.map(function (c) { return svgEl('circle', { cx: cx, cy: cy, r: 0, fill: 'none', stroke: c }, g); })
      };
    });

    /* ---------- Canvas: 粒子・ガラス片・グリッチ ---------- */
    var ps = [], cap = Math.round(cl(W * H / (1280 * 720) * 520, 200, 560) * (small ? 0.7 : 1));
    var acc = 0, burstDone = false;
    function spawn(n, spd, scat) {
      n = Math.round(n * quality);
      for (var i = 0; i < n && ps.length < cap * quality + 40; i++) {
        var far = Math.random() < scat, a = rnd(0, TAU), s = rnd(0.12, 1) * spd * sc * (far ? 0.4 : 1);
        ps.push({
          x: far ? rnd(0, W) : cx + rnd(-10, 10) * sc, y: far ? rnd(0, H) : cy + rnd(-10, 10) * sc,
          vx: Math.cos(a) * s, vy: Math.sin(a) * s, w: rnd(-2.6, 2.6), life: rnd(0.6, 1.5), age: 0,
          sz: rnd(1, 3.4) * sc, h: HUES[ri(0, 7)] + rnd(-8, 8), wh: Math.random() < 0.3, st: Math.random() < 0.1
        });
      }
    }

    var shards = [];
    if (!reduced) {
      for (var sI = 0, sN = small ? ri(10, 14) : ri(14, 22); sI < sN; sI++) {
        var nv = ri(3, 5), angs = [], v = [], size = rnd(18, 90) * sc, da = rnd(0, TAU), sp = rnd(300, 1100) * sc;
        for (var k = 0; k < nv; k++) angs.push(rnd(0, TAU));
        angs.sort(function (a, b) { return a - b; });
        for (k = 0; k < nv; k++) { var rr = rnd(0.5, 1) * size; v.push([Math.cos(angs[k]) * rr, Math.sin(angs[k]) * rr]); }
        shards.push({ ts: 120 + rnd(0, 60), sz: size, c1: ri(0, 6), c2: ri(0, 6), v: v, x: cx, y: cy, vx: Math.cos(da) * sp, vy: Math.sin(da) * sp,
          rot: rnd(0, TAU), vr: rnd(-8, 8), fl: rnd(0, TAU), vf: rnd(-6, 6) });
      }
    }

    var inbound = [];
    if (!reduced) for (var iI = 0; iI < 64; iI++) inbound.push({ a: rnd(0, TAU), r0: rnd(0.25, 0.6) * diag, h: HUES[ri(0, 7)] });

    var gw = [];
    if (!reduced) {
      var gn = ri(3, 4), slot = (960 - 420) / gn;
      for (var gI = 0; gI < gn; gI++) { var gs = 420 + gI * slot + rnd(0, slot - 60); gw.push({ s: gs, e: gs + rnd(35, 60), bars: null }); }
    }
    function activeGlitch(t) { for (var i = 0; i < gw.length; i++) if (t >= gw[i].s && t < gw[i].e) return gw[i]; return null; }

    var pr = { rot: rnd(0, TAU), rv: rnd(-0.6, 0.6), beam: rnd(0, TAU), spread: rnd(0.35, 0.6), size: (small ? 90 : 120) * sc };
    pr.out = pr.beam + Math.PI + rnd(-0.5, 0.5);
    var lat = { cell: (small ? 56 : 72) * sc, ang: rnd(0, Math.PI / 3), hue: rnd(0, 360) };
    var wrot = rnd(0, TAU), wdir = Math.random() < 0.5 ? -1 : 1;
    var st = opts.shakeTarget || null, stOrig = st ? st.style.transform : '';
    var hasConic = !!wc.createConicGradient;

    /* ---------- 毎フレーム更新 ---------- */
    function update(t, dt, g) {
      var i, p;
      if (!reduced) {
        if (!burstDone && t >= 120) { burstDone = true; spawn(small ? 180 : 300, 1200, 0); }
        if (t >= 400 && t < 1500) {
          acc += (t < 1000 ? 380 : 220) * dt * (small ? 0.6 : 1);
          var n = Math.floor(acc); acc -= n;
          spawn(n, t < 1000 ? 800 : 350, t < 1000 ? 0.45 : 0.8);
        }
        var k = Math.exp(-1.7 * dt);
        for (i = ps.length - 1; i >= 0; i--) {
          p = ps[i]; p.age += dt;
          if (p.age >= p.life) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
          var cw = Math.cos(p.w * dt), sw = Math.sin(p.w * dt);
          var vx = (p.vx * cw - p.vy * sw) * k, vy = (p.vx * sw + p.vy * cw) * k;
          if (t > 1550) { vx += (p.x - cx) * 0.9 * dt; vy += (p.y - cy) * 0.9 * dt; }
          p.vx = vx; p.vy = vy; p.x += vx * dt; p.y += vy * dt;
        }
        for (i = 0; i < shards.length; i++) {
          var sh = shards[i]; if (t < sh.ts) continue;
          var kk = Math.exp(-0.9 * dt);
          sh.vx *= kk; sh.vy *= kk; sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.rot += sh.vr * dt; sh.fl += sh.vf * dt;
        }
      }

      /* 光線・衝撃波・万華鏡 */
      var rA = eo(seg(t, 120, 260)) * (0.75 + 0.25 * seg(t, 1000, 1100)) * (0.88 + 0.12 * Math.sin(t * 0.012)) * g * (reduced ? 0.5 : 1);
      rayG.setAttribute('opacity', rA.toFixed(3));
      rayG.setAttribute('transform', 'rotate(' + (reduced ? 0 : rdir * t * 0.012).toFixed(2) + ' ' + cx + ' ' + cy + ')');
      for (i = 0; i < rings.length; i++) {
        var rg = rings[i], p2 = seg(t, rg.s, rg.s + rg.d);
        if (p2 <= 0 || p2 >= 1) { rg.g.setAttribute('opacity', 0); continue; }
        var rr = eo(p2) * maxR, sw2 = (1 - p2) * (14 + rg.i * 1.5) * sc * (reduced ? 0.5 : 1) + 1.2;
        for (var j = 0; j < rg.c.length; j++) { rg.c[j].setAttribute('r', (rr * rg.mul[j]).toFixed(1)); rg.c[j].setAttribute('stroke-width', sw2.toFixed(2)); }
        rg.g.setAttribute('opacity', (Math.pow(1 - p2, 1.2) * g * (reduced ? 0.5 : 1)).toFixed(3));
      }
      if (kG) {
        kG.setAttribute('opacity', (eo(seg(t, 400, 700)) * (0.8 + 0.2 * seg(t, 1000, 1150)) * g * 0.9).toFixed(3));
        kIn.setAttribute('transform', 'translate(' + cx + ' ' + cy + ') rotate(' + (kdir * Math.max(0, t - 400) * 0.05).toFixed(2) +
          ') scale(' + (0.8 + 0.4 * seg(t, 400, 1000) + 0.15 * seg(t, 1000, 1150)).toFixed(3) + ')');
      }

      /* 画面揺れ・ズーム(overlay内のステージに適用。shakeTarget指定時はそれも揺らす) */
      var dx = 0, dy = 0, z = 1, gwA = activeGlitch(t);
      if (!reduced) {
        var A = 0;
        if (t >= 120 && t < 400) A = 18 * sc * Math.pow(1 - seg(t, 120, 400), 2);
        else if (t >= 1000 && t < 1180) A = 9 * sc * Math.pow(1 - seg(t, 1000, 1180), 2);
        dx = (Math.random() * 2 - 1) * A; dy = (Math.random() * 2 - 1) * A;
        if (gwA) dx += (Math.random() * 2 - 1) * 14 * sc;
        z = zoom(t);
        if (st) st.style.transform = 'translate3d(' + (dx * 0.5).toFixed(1) + 'px,' + (dy * 0.5).toFixed(1) + 'px,0)';
      }
      stage.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + z.toFixed(4) + ')';
      if (hl) {
        hl.style.opacity = (eo(seg(t, 1000, 1150)) * g).toFixed(3);
        if (t - lastM > 90 && anchor && anchor.getBoundingClientRect) {
          lastM = t; var r2 = anchor.getBoundingClientRect();
          if (r2.width > 1 && r2.height > 1) {
            hl.style.left = (r2.left - 8) + 'px'; hl.style.top = (r2.top - 8) + 'px';
            hl.style.width = (r2.width + 16) + 'px'; hl.style.height = (r2.height + 16) + 'px';
          }
        }
      }
      return gwA;
    }

    /* ---------- 描画 ---------- */
    function drawWash(t, g, dt) {
      wc.setTransform(1, 0, 0, 1, 0, 0);
      wc.globalCompositeOperation = 'source-over'; wc.globalAlpha = 1;
      wc.clearRect(0, 0, wcv.width, wcv.height);
      var x = cx * ws, y = cy * ws, R = Math.hypot(wcv.width, wcv.height);
      var aW = (0.18 * seg(t, 400, 1000) + 0.3 * eo(seg(t, 1000, 1120))) * g * (reduced ? 0.6 : 1), gr, i;
      if (!reduced) wrot += dt * 0.35 * wdir;
      if (aW > 0.004) {
        if (hasConic) {
          gr = wc.createConicGradient(wrot, x, y);
          for (i = 0; i < SPEC.length; i++) gr.addColorStop(i / (SPEC.length - 1), SPEC[i]);
          wc.globalAlpha = aW; wc.fillStyle = gr; wc.fillRect(0, 0, wcv.width, wcv.height);
          gr = wc.createConicGradient(-wrot * 0.7 + 1, x, y);
          for (i = 0; i < SPEC.length; i++) gr.addColorStop(i / (SPEC.length - 1), SPEC[SPEC.length - 1 - i]);
          wc.globalCompositeOperation = 'lighter'; wc.globalAlpha = aW * 0.5; wc.fillStyle = gr; wc.fillRect(0, 0, wcv.width, wcv.height);
        } else {
          gr = wc.createRadialGradient(x, y, 0, x, y, R * 0.7);
          gr.addColorStop(0, '#fff'); gr.addColorStop(0.3, SPEC[2]); gr.addColorStop(0.6, SPEC[5]); gr.addColorStop(1, SPEC[6]);
          wc.globalAlpha = aW; wc.fillStyle = gr; wc.fillRect(0, 0, wcv.width, wcv.height);
        }
      }
      /* 画面全体を包む縁の分光光(ピーク) */
      var rim = 0.42 * eo(seg(t, 1000, 1200)) * g * (reduced ? 0.4 : 1);
      if (rim > 0.01) {
        var mx = wcv.width / 2, my = wcv.height / 2;
        gr = wc.createRadialGradient(mx, my, Math.min(mx, my) * 0.6, mx, my, R * 0.55);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.6, 'rgba(90,160,255,' + (rim * 0.5).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(255,70,200,' + rim.toFixed(3) + ')');
        wc.globalCompositeOperation = 'lighter'; wc.globalAlpha = 1; wc.fillStyle = gr; wc.fillRect(0, 0, wcv.width, wcv.height);
      }
      /* 中心の白色コア(圧縮→第一爆発のフラッシュ→ピーク) */
      var fl = t < 120 ? 0.75 * eo(seg(t, 0, 120)) : 0.95 * Math.max(0, 1 - seg(t, 120, 320));
      var pk = 0.55 * eo(seg(t, 1000, 1150)) * g;
      var ga = Math.min(1, fl * (reduced ? 0.4 : 1) + pk * (reduced ? 0.5 : 1));
      if (ga > 0.01) {
        var cr = (t < 120 ? 170 - 142 * seg(t, 0, 120) : 70 + 360 * eo(seg(t, 120, 400))) * sc * (1 + 0.6 * pk) * ws;
        gr = wc.createRadialGradient(x, y, 0, x, y, cr);
        gr.addColorStop(0, 'rgba(255,255,255,' + ga.toFixed(3) + ')');
        gr.addColorStop(0.4, 'rgba(255,255,255,' + (ga * 0.35).toFixed(3) + ')');
        gr.addColorStop(0.65, 'rgba(150,200,255,' + (ga * 0.2).toFixed(3) + ')');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        wc.globalCompositeOperation = 'lighter'; wc.globalAlpha = 1; wc.fillStyle = gr; wc.fillRect(0, 0, wcv.width, wcv.height);
      }
    }

    function drawFx(t, g) {
      fx.setTransform(cs, 0, 0, cs, 0, 0); fx.globalAlpha = 1; fx.globalCompositeOperation = 'source-over';
      fx.clearRect(0, 0, W, H);
      if (reduced || t < 120) return;
      fx.globalCompositeOperation = 'lighter'; fx.lineCap = 'round';
      var i, j, k, lg, pk = eo(seg(t, 1000, 1150)), pa = eo(seg(t, 120, 300)) * g;

      /* ホログラム格子: 二重の前線に沿って虹色に広がる */
      var la = eo(seg(t, 300, 600)) * (0.7 + 0.3 * pk) * g;
      if (la > 0.02 && quality > 0.5) {
        var f1 = eo(seg(t, 300, 1100)) * diag * 0.7, f2 = eo(seg(t, 520, 1350)) * diag * 0.7, band = 120 * sc, cell = lat.cell;
        var e1x = Math.cos(lat.ang) * cell, e1y = Math.sin(lat.ang) * cell;
        var e2x = Math.cos(lat.ang + Math.PI / 3) * cell, e2y = Math.sin(lat.ang + Math.PI / 3) * cell;
        var N = Math.ceil((Math.max(f1, f2) + band) / (cell * 0.8));
        fx.lineWidth = 1.1 * sc;
        for (i = -N; i <= N; i++) for (j = -N; j <= N; j++) {
          var X = cx + i * e1x + j * e2x, Y = cy + i * e1y + j * e2y;
          if (X < -cell || X > W + cell || Y < -cell || Y > H + cell) continue;
          var d = Math.hypot(X - cx, Y - cy), a = Math.max(1 - Math.abs(d - f1) / band, 1 - Math.abs(d - f2) / band);
          if (a < 0.06) continue;
          a *= la;
          fx.strokeStyle = 'hsla(' + ((lat.hue + d * 0.25 + t * 0.12) % 360 | 0) + ',100%,68%,' + (a * 0.85).toFixed(2) + ')';
          fx.beginPath();
          fx.moveTo(X, Y); fx.lineTo(X + e1x, Y + e1y);
          fx.moveTo(X, Y); fx.lineTo(X + e2x, Y + e2y);
          fx.moveTo(X, Y); fx.lineTo(X + e2x - e1x, Y + e2y - e1y);
          fx.stroke();
          fx.fillStyle = 'rgba(255,255,255,' + (a * 0.9).toFixed(2) + ')'; fx.fillRect(X - 1.2, Y - 1.2, 2.4, 2.4);
        }
      }

      /* プリズム: 白色光が入射し、7色に分光して出ていく */
      var Lb = diag * 1.1, rot = pr.rot + pr.rv * t / 1000;
      var sz = pr.size * (0.4 + 0.6 * eo(seg(t, 120, 400))) * (1 + 0.25 * pk - 0.1 * seg(t, 1150, 1550));
      var outA = pr.out + Math.sin(t * 0.003) * 0.12, spr = pr.spread * (1 + 0.6 * pk);
      var bx = cx + Math.cos(pr.beam) * Lb, by = cy + Math.sin(pr.beam) * Lb;
      lg = fx.createLinearGradient(bx, by, cx, cy);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
      fx.strokeStyle = lg; fx.globalAlpha = 0.95 * pa;
      fx.lineWidth = 3 * sc; fx.beginPath(); fx.moveTo(bx, by); fx.lineTo(cx, cy); fx.stroke();
      for (k = 0; k < 7; k++) {
        var fa = outA + (k - 3) / 3 * spr, ex = cx + Math.cos(fa) * Lb, ey = cy + Math.sin(fa) * Lb;
        lg = fx.createLinearGradient(cx, cy, ex, ey);
        lg.addColorStop(0, 'rgba(255,255,255,1)'); lg.addColorStop(0.18, 'rgba(' + FAN[k] + ',1)'); lg.addColorStop(1, 'rgba(' + FAN[k] + ',0)');
        fx.strokeStyle = lg; fx.beginPath(); fx.moveTo(cx, cy); fx.lineTo(ex, ey);
        fx.globalAlpha = 0.12 * pa; fx.lineWidth = 9 * sc; fx.stroke();
        fx.globalAlpha = 0.85 * pa; fx.lineWidth = 2.4 * sc; fx.stroke();
      }
      var tris = [[1, 1], [0.7, -1], [0.42, 1]];
      for (k = 0; k < 3; k++) {
        var P = new Path2D(), rr = sz * tris[k][0], ra = rot * tris[k][1] + k * 0.4;
        for (j = 0; j < 3; j++) {
          var an = ra + j * TAU / 3, px = cx + Math.cos(an) * rr, py = cy + Math.sin(an) * rr;
          if (j) P.lineTo(px, py); else P.moveTo(px, py);
        }
        P.closePath();
        if (k === 0) { fx.globalAlpha = 0.14 * pa; fx.fillStyle = '#cfe6ff'; fx.fill(P); }
        fx.lineWidth = (k === 0 ? 2.2 : 1.4) * sc;
        for (j = 0; j < 3; j++) {
          fx.setTransform(cs, 0, 0, cs, (j - 1) * (2 + 3 * pk) * sc * cs, 0);
          fx.strokeStyle = CH[j]; fx.globalAlpha = 0.85 * pa; fx.stroke(P);
        }
        fx.setTransform(cs, 0, 0, cs, 0, 0);
        fx.strokeStyle = '#fff'; fx.globalAlpha = pa * (k === 0 ? 1 : 0.55); fx.stroke(P);
      }

      /* アナモルフィックフレア(初撃とピークで一度ずつ、滑らかに減衰) */
      var fa2 = (Math.max(0, 1 - seg(t, 120, 420)) * 0.9 + pk * 0.5 * (1 - seg(t, 1150, 1550))) * g;
      if (fa2 > 0.02) {
        lg = fx.createLinearGradient(cx - W * 0.5, 0, cx + W * 0.5, 0);
        lg.addColorStop(0, 'rgba(120,180,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,120,220,0)');
        fx.globalAlpha = fa2; fx.fillStyle = lg; fx.fillRect(cx - W * 0.5, cy - 1.6 * sc, W, 3.2 * sc);
      }
      fx.globalAlpha = 1;
    }

    function render(t, g, gwA, dt) {
      var i, p;
      drawWash(t, g, dt); drawFx(t, g);
      ctx.setTransform(cs, 0, 0, cs, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,' + (reduced ? 1 : (t >= 400 && t < 1550 ? 0.17 : 0.3)) + ')'; /* 残像 */
      ctx.fillRect(0, 0, W, H);
      if (reduced) return;
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      /* RGB分離量 */
      var c = (t >= 120 && t < 400 ? 7 * (1 - seg(t, 120, 400)) : 0) + (t >= 1000 && t < 1200 ? 6 * (1 - seg(t, 1000, 1200)) : 0) +
        (t >= 400 && t < 1550 ? 1.6 : 0) + (gwA ? 9 : 0);
      c *= sc;

      /* 圧縮: 光が中心へ集まる */
      if (t < 140) {
        var pp = seg(t, 0, 130), pe = pp * pp;
        ctx.lineWidth = 1.6 * sc;
        for (i = 0; i < inbound.length; i++) {
          var b = inbound[i], r1 = b.r0 * (1 - pe), r2 = r1 + 60 * sc * (1 - pp);
          ctx.strokeStyle = 'hsla(' + b.h + ',100%,70%,' + (0.9 * (1 - pp * 0.5)).toFixed(2) + ')';
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(b.a) * r1, cy + Math.sin(b.a) * r1);
          ctx.lineTo(cx + Math.cos(b.a) * r2, cy + Math.sin(b.a) * r2);
          ctx.stroke();
        }
      }

      /* ガラス片 */
      for (i = 0; i < shards.length; i++) {
        var sh = shards[i]; if (t < sh.ts) continue;
        var al = g * (1 - seg(t, sh.ts + 1100, sh.ts + 1900)); if (al < 0.02) continue;
        var fx = Math.max(0.18, Math.abs(Math.cos(sh.fl))), cr = Math.cos(sh.rot), sr = Math.sin(sh.rot), P = new Path2D();
        for (var k = 0; k < sh.v.length; k++) {
          var vx = sh.v[k][0] * fx, vy = sh.v[k][1];
          var X = sh.x + vx * cr - vy * sr, Y = sh.y + vx * sr + vy * cr;
          if (k) P.lineTo(X, Y); else P.moveTo(X, Y);
        }
        P.closePath();
        var lg = ctx.createLinearGradient(sh.x - sh.sz, sh.y - sh.sz, sh.x + sh.sz, sh.y + sh.sz);
        lg.addColorStop(0, '#fff'); lg.addColorStop(0.35, SPEC[sh.c1]); lg.addColorStop(0.6, '#fff'); lg.addColorStop(1, SPEC[sh.c2]);
        ctx.globalAlpha = 0.3 * al; ctx.fillStyle = lg; ctx.fill(P);
        ctx.lineWidth = 1.4 * sc;
        if (c > 0.8) {
          for (var h = 0; h < 3; h++) {
            ctx.setTransform(cs, 0, 0, cs, (h - 1) * c * cs, 0);
            ctx.strokeStyle = CH[h]; ctx.globalAlpha = al * 0.8; ctx.stroke(P);
          }
          ctx.setTransform(cs, 0, 0, cs, 0, 0);
        }
        ctx.strokeStyle = '#fff'; ctx.globalAlpha = al; ctx.stroke(P);
      }
      ctx.globalAlpha = 1;

      /* 粒子 */
      for (i = 0; i < ps.length; i++) {
        p = ps[i];
        var a = (1 - p.age / p.life) * g; if (a < 0.03) continue;
        ctx.lineWidth = p.sz;
        ctx.strokeStyle = p.wh ? 'rgba(255,255,255,' + a.toFixed(2) + ')' : 'hsla(' + (p.h | 0) + ',100%,62%,' + a.toFixed(2) + ')';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
        if (p.st && a > 0.2) {
          var gl = p.sz * 7; ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,' + (a * 0.8).toFixed(2) + ')';
          ctx.beginPath(); ctx.moveTo(p.x - gl, p.y); ctx.lineTo(p.x + gl, p.y); ctx.moveTo(p.x, p.y - gl * 0.6); ctx.lineTo(p.x, p.y + gl * 0.6); ctx.stroke();
        }
      }

      /* グリッチ(短時間・低アルファ) */
      if (gwA) {
        if (!gwA.bars) {
          gwA.bars = [];
          for (i = 0, k = ri(6, 10); i < k; i++) gwA.bars.push({ y: rnd(0, H), h: rnd(3, 26) * sc, x: rnd(0, W * 0.5), w: rnd(0.3, 1) * W, c: SPEC[ri(0, 6)] });
          spawn(24, 900, 0.3);
        }
        for (i = 0; i < gwA.bars.length; i++) {
          var br = gwA.bars[i];
          ctx.globalAlpha = 0.28 * g; ctx.fillStyle = br.c; ctx.fillRect(br.x, br.y, br.w, br.h);
          ctx.globalAlpha = 0.16 * g; ctx.fillStyle = '#fff'; ctx.fillRect(br.x + c, br.y, br.w, Math.max(1, br.h * 0.2));
        }
        ctx.globalAlpha = 1;
      }
    }

    /* ---------- ループ / 終了管理(すべてここで一元管理) ---------- */
    function frame(now) {
      if (dead) return;
      try {
        if (t0 === null) { t0 = now; last = now; }
        var real = Math.min(now - last, 50), t = (now - t0) * tsc, dts = real * tsc / 1000; last = now; frames++;
        if (t >= T_END) { destroy(); return; }
        ema = ema * 0.9 + real * 0.1;
        if (frames > 6 && t > 250 && ema > 26 && quality > 0.35) { quality *= 0.8; ema = 16; } /* 負荷自動調整 */
        var g = gain(t), gwA = update(t, dts, g);
        render(t, g, gwA, dts);
        raf = requestAnimationFrame(frame);
      } catch (e) { destroy(); if (global.console) console.error('[DopaEffect]', e); }
    }
    function onVis() { if (document.hidden) destroy(); }

    document.addEventListener('visibilitychange', onVis);
    global.addEventListener('pagehide', destroy);
    global.addEventListener('popstate', destroy);
    global.addEventListener('hashchange', destroy);
    global.addEventListener('orientationchange', destroy);
    timer = setTimeout(destroy, T_END / tsc + 250); /* rAFが止まっても必ず片付ける */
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
      if (st) st.style.transform = stOrig;
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = stage = null; ps.length = 0; shards.length = 0;
      if (cur === self) cur = null;
    }
    return self;
  }

  function cancel() { if (cur) { var c = cur; cur = null; c.destroy(); } }
  function play(anchor, opts) {
    cancel();
    if (!global.document || !document.body) return false;
    try { start(anchor, opts); return true; } catch (e) { cancel(); if (global.console) console.error('[DopaEffect]', e); return false; }
  }

  global.DopaEffect = { play: play, cancel: cancel, isPlaying: function () { return !!cur; } };
})(typeof window !== 'undefined' ? window : this);

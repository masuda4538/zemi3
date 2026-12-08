/*! デジタル感染・グリッチ型 正解演出 (Digital Infection Glitch) — 単独動作・依存なし
 *  使い方: DigitalInfectionGlitch.play({ onPeak(){}, onEnd(){} })   // Promise を返す(約2.65秒)
 *  方式  : 呼び出し時点の画面(document.body)を複製した「層」を複数重ね、層ごとに
 *          ずらし・引き伸ばし・RGBチャンネル分離・領域分割を行う。実DOMには一切触れず、
 *          最後に層を破棄して“最新の実画面”をピクセル単位で再構築表示する。
 *          ※ play() は“画面を更新した後”に呼ぶと、更新後の画面が破損・再構築される。
 */
(function (g) {
  'use strict';
  if (g.DigitalInfectionGlitch) return;
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const eOut = t => 1 - (1 - t) ** 3, eIn = t => t * t * t;
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const sg = (t, seed, rate = 22) => hash(Math.floor(t * rate) + seed * 17.31) * 2 - 1;   // 段階的に変わる乱数(-1..1)
  const tri = x => Math.abs(((x % 2) + 2) % 2 - 1) * 2 - 1;                                 // 三角波(-1..1)
  const hx = n => { let s = ''; while (n--) s += (Math.random() * 16 | 0).toString(16); return s.toUpperCase(); };
  // タイムライン(秒)
  const TL = { tear: .17, split: .45, debris: .7, regions: .95, gather: 1.5, boom: 2.0, end: 2.65 };
  const PS = ['#00ffff', '#ff00ff', '#b6ff00', '#ffffff'];                                  // シアン/マゼンタ/ライム/白
  const PR = [[0, 255, 255], [255, 0, 255], [182, 255, 0], [255, 255, 255], [0, 0, 0]];
  const INV = [[.2, .235], [.62, .66], [1.12, 1.16], [1.7, 1.74]];                           // 色彩反転の窓
  const NZ = [[0, .17, .6], [.5, .57, .4], [1.02, 1.09, .4], [1.38, 1.44, .35]];             // ノイズ爆発の窓
  const SVG = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>' + [
    ['R', '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0'], ['G', '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0'],
    ['B', '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0'], ['C', '0 0 0 0 0 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0'],
    ['M', '0 0 0 0 1 0 0 0 0 0 0 0 0 0 1 0 0 0 1 0']
  ].map(([n, v]) => `<filter id="lm${n}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feColorMatrix type="matrix" values="${v}"/></filter>`).join('') + '</defs></svg>';

  let root, vd, stg, cv, ctx, nc, nctx, nimg, nw, nh, W, H, U, DG, cx, cy, bgc, cs, cols, rows, TH, S = null;
  const NS = 5, div = () => document.createElement('div');

  // ---- 画面の複製(状態も反映)。実DOMは変更しない ----
  function snapshot() {
    const b = document.body, c = b.cloneNode(true), o = b.getElementsByTagName('*'), k = c.getElementsByTagName('*'), fix = [];
    for (let i = 0; i < o.length && i < k.length; i++) {
      const a = o[i], d = k[i], tn = a.tagName;
      if (tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT') { try { d.value = a.value; if (tn === 'INPUT') d.checked = a.checked; } catch (e) { } }
      if (tn === 'CANVAS' || a.scrollTop || a.scrollLeft) { d.setAttribute('data-lm-i', fix.length); fix.push([tn === 'CANVAS' ? a : null, a.scrollTop, a.scrollLeft]); }
    }
    c.querySelectorAll('script,video,audio,iframe,object,embed,noscript,[data-lm-ignore]').forEach(n => n.remove());
    c.querySelectorAll('[autofocus]').forEach(n => n.removeAttribute('autofocus'));
    return { c, fix, n: o.length };
  }
  function pageBg() {
    for (const e of [document.body, document.documentElement]) { const c = g.getComputedStyle(e).backgroundColor; if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c; }
    return '#fff';
  }
  function mk(snap, br) {                                                                  // 複製層を1枚作る
    const el = div(), inn = div(), c = snap.c.cloneNode(true);
    el.style.cssText = 'position:absolute;inset:0;overflow:hidden;visibility:hidden';
    inn.style.cssText = 'position:absolute;inset:0;will-change:transform';
    c.style.cssText += `;position:absolute;margin:0;left:${br.left}px;top:${br.top}px;width:${br.width}px;height:${br.height}px;box-sizing:border-box;pointer-events:none`;
    c.setAttribute('inert', ''); c.setAttribute('aria-hidden', 'true');
    inn.appendChild(c); el.appendChild(inn); stg.appendChild(el);
    snap.fix.forEach((f, i) => {
      const n = c.querySelector('[data-lm-i="' + i + '"]'); if (!n) return;
      if (f[0]) { try { n.getContext('2d').drawImage(f[0], 0, 0); } catch (e) { } }
      if (f[1] || f[2]) { n.scrollTop = f[1]; n.scrollLeft = f[2]; }
    });
    return { el, inn, c };
  }
  function put(L, o) {                                                                    // 層の状態を反映
    const e = L.el.style, n = L.inn.style; e.visibility = o.on ? 'visible' : 'hidden'; if (!o.on) return;
    e.clipPath = o.clip ? `inset(${o.clip[0]}px ${o.clip[1]}px ${o.clip[2]}px ${o.clip[3]}px)` : 'none';
    e.opacity = o.op == null ? 1 : o.op; e.mixBlendMode = o.blend || 'normal'; e.transform = o.wt || 'none';
    n.filter = o.f || 'none'; n.background = o.bg ? bgc : 'transparent';                 // フィルタは移動する内側に掛け、再計算を避ける
    n.transform = `translate3d(${o.dx || 0}px,${o.dy || 0}px,0) scaleX(${o.sx || 1})`;
    n.transformOrigin = (o.ox == null ? 50 : o.ox) + '% 50%';
    if (o.ghost) L.c.style.setProperty('background', 'none', 'important'); else L.c.style.removeProperty('background');
  }
  function regions(K) {                                                                    // 画面を分裂させる領域
    const x1 = W * (.25 + Math.random() * .15), x2 = W * (.6 + Math.random() * .18), y1 = H * (.3 + Math.random() * .4), y2 = H * (.3 + Math.random() * .4);
    const all = K >= 5 ? [[0, 0, x1, y1], [0, y1, x1, H], [x1, 0, x2, H], [x2, 0, W, y2], [x2, y2, W, H]] : [[0, 0, x1, H], [x1, 0, x2, H], [x2, 0, W, H]];
    return all.slice(0, K).map((r, i) => ({ l: r[0], t: r[1], r: r[2], b: r[3], A: (.08 + Math.random() * .3) * (i % 2 ? -1 : 1), f: .8 + Math.random() * 2.2, ph: Math.random() * 2, vy: (Math.random() - .5) * .12 }));
  }
  function rects() {                                                                       // 破片の発生源=実際のUI要素の矩形
    const out = [], els = document.body.getElementsByTagName('*');
    for (let i = 0; i < els.length && i < 700 && out.length < 150; i++) {
      const e = els[i]; if (e.children.length > 3) continue;
      const r = e.getBoundingClientRect(); if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
      out.push([r.left, r.top, r.width, r.height]);
    }
    return out.length ? out : [[0, 0, W, H]];
  }

  // ---- 層の更新 ----
  const amp = a => a < TL.split ? 0 : 3 + 30 * sstep(TL.split, 1.2, a) + 40 * sstep(TL.gather, TL.boom, a);
  function layers(t) {
    const { CH, GH, SL, RG } = S, A = amp(t), J = s => sg(t, s, 26), dim = 1 - .5 * sstep(TL.regions, 1.2, t);
    const ch = (L, dx, dy, f) => put(L, { on: 1, dx, dy, f, blend: 'screen', bg: 1, op: dim });
    ch(CH[0], -A * (1 + .5 * J(1)), A * .15 * J(2), 'url(#lmR)');                       // RGBチャンネル分離
    ch(CH[1], A * .25 * J(3), -A * .2, 'url(#lmG)');
    ch(CH[2], A * (1 + .5 * J(4)), -A * .15 * J(5), 'url(#lmB)');
    const gOn = t >= .5 && t < 1.55, gop = .32 * sstep(.5, .65, t) * (1 - sstep(1.3, 1.55, t));
    put(GH[0], { on: gOn, ghost: 1, f: 'url(#lmC)', blend: 'screen', op: gop, dx: -amp(t - .12) * 2.4 });   // 遅れて追従する残像
    if (GH[1]) put(GH[1], { on: gOn, ghost: 1, f: 'url(#lmM)', blend: 'screen', op: gop, dx: amp(t - .2) * 2.8, dy: amp(t - .1) * .3 });
    SL.forEach((L, i) => {
      if (t < TL.regions) {                                                              // 横方向のずれ・引き伸ばし(データ破損)
        const r = sstep(.2, .9, t), st = Math.floor(t * (10 + 14 * r)), y0 = hash(i * 7.7 + st * 1.3) * H * .9;
        const hh = Math.min(H - y0, 14 + hash(i * 3.1 + st) * (60 + 120 * r));
        put(L, { on: t >= TL.tear + i * .045, clip: [y0, 0, Math.max(0, H - y0 - hh), 0], dx: sg(t, i + 10, 14) * W * (.04 + .12 * sstep(TL.tear, .6, t)), sx: i % 2 ? 1 + 6 * hash(i + st * .7) : 1, ox: hash(i * 5 + st) * 100, bg: 1 });
      } else {                                                                           // 複数領域がそれぞれ別の速度で動く
        const R = RG[i], u = t - TL.regions, pl = sstep(TL.gather, TL.boom, t), q = v => Math.round(v / 8) * 8;
        const dx = q(R.A * W * tri(R.f * u + R.ph) * (1 + .6 * pl)), dy = q(R.vy * H * tri(R.f * .7 * u + R.ph * 2));
        put(L, { on: 1, clip: [R.t, W - R.r, H - R.b, R.l], dx, dy, wt: `translate(${dx * .3}px,${dy * .3}px)`, bg: 1 });
      }
    });
    stg.style.transform = `scale(${1 - .62 * eIn(sstep(TL.gather, TL.boom, t))})`;       // 画面が中心へ崩れ込む
  }

  // ---- キャンバス: ノイズ / 破片 / 光の爆発 / 再構築 ----
  function noise(d) {
    const dd = nimg.data, n = nw * nh;
    for (let i = 0; i < n; i++) { const o = i * 4; if (Math.random() < d) { const c = PR[(Math.random() * 5) | 0]; dd[o] = c[0]; dd[o + 1] = c[1]; dd[o + 2] = c[2]; dd[o + 3] = 235; } else dd[o + 3] = 0; }
    nctx.putImageData(nimg, 0, 0); ctx.imageSmoothingEnabled = false; ctx.drawImage(nc, 0, 0, nw * NS, nh * NS);
    ctx.font = '12px monospace';
    for (let j = 0, m = Math.ceil(d * 9); j < m; j++) {                                  // 横長のデータ破損帯
      const y = Math.random() * H, h = 3 + Math.random() * 26 * d;
      ctx.globalAlpha = .38; ctx.fillStyle = PS[(Math.random() * 4) | 0]; ctx.fillRect(0, y, W, h); ctx.globalAlpha = 1;
      if (Math.random() < .5) { ctx.fillStyle = '#b6ff00'; ctx.fillText('0x' + hx(4) + ' ' + hx(10), Math.random() * W * .7, y + h); }
    }
  }
  function spawn(x, y, s, gen) {
    if (S.D.length >= 900) return;
    S.D.push({ x, y, px: x, py: y, s, c: (Math.random() * 4) | 0, vx: (Math.random() - .5) * 420, vy: (Math.random() - .5) * 70, life: .3 + Math.random() * .6, age: 0, gen });
  }
  function debris(t, dt) {
    const gath = t >= TL.gather, gp = sstep(TL.gather, TL.boom, t), D = S.D;
    S.acc += (gath ? 900 : lerp(60, 520, sstep(TL.debris, TL.gather, t))) * dt;           // 増殖
    while (S.acc >= 1) { S.acc--; const r = S.RC[(Math.random() * S.RC.length) | 0]; spawn(r[0] + Math.random() * r[2], r[1] + Math.random() * r[3], [4, 6, 8, 12, 16, 24][(Math.random() * Math.random() * 6) | 0], 0); }
    for (let i = D.length - 1; i >= 0; i--) {
      const p = D[i]; p.px = p.x; p.py = p.y; p.age += dt;
      if (!gath) {
        p.x += p.vx * dt; p.y += p.vy * dt; if (Math.random() < .03) p.x += (Math.random() - .5) * 180;
        if (p.age > p.life) { if (p.s > 5) for (let k = 0; k < 2; k++) spawn(p.x, p.y, p.s * .5, p.gen + 1); D.splice(i, 1); continue; }   // 崩壊→さらに細かく
        if (p.gen < 3 && Math.random() < dt * 3) spawn(p.x + (Math.random() - .5) * p.s * 4, p.y + (Math.random() - .5) * p.s * 4, p.s * (.6 + Math.random() * .4), p.gen + 1);
      } else {                                                                           // 中央へ渦を巻いて吸い込まれる
        const dx = cx - p.x, dy = cy - p.y, d = Math.hypot(dx, dy) + 1, a = (1400 + 9000 * gp * gp) * dt, sw = .5 * (1 - gp);
        p.vx += (dx - dy * sw) / d * a; p.vy += (dy + dx * sw) / d * a; p.vx *= 1 - 1.5 * dt; p.vy *= 1 - 1.5 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; if (d < 16) { D.splice(i, 1); continue; }
      }
    }
    ctx.globalCompositeOperation = gath ? 'lighter' : 'source-over';
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = PS[c];
      for (const p of D) if (p.c === c) { const s = gath ? p.s : p.s * (1 - sstep(.7, 1, p.age / p.life)); ctx.fillRect(Math.round(p.x / 2) * 2, Math.round(p.y / 2) * 2, s, s); }
      if (gath) { ctx.strokeStyle = PS[c]; ctx.lineWidth = 2; ctx.beginPath(); for (const p of D) if (p.c === c) { ctx.moveTo(p.px, p.py); ctx.lineTo(p.x, p.y); } ctx.stroke(); }
    }
  }
  function core(t) {                                                                       // 集まった破片が作る光の核
    const gp = sstep(TL.gather - .1, TL.boom, t), R = U * (.02 + .2 * gp * gp), j = () => (Math.random() - .5) * R * .25;
    ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 3);
    gr.addColorStop(0, `rgba(255,255,255,${.85 * gp})`); gr.addColorStop(.4, `rgba(0,255,255,${.35 * gp})`); gr.addColorStop(1, 'rgba(255,0,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(cx - R * 3, cy - R * 3, R * 6, R * 6);
    ctx.fillStyle = '#0ff'; ctx.fillRect(cx - R * .7 + j() - 6, cy - R * .7 + j(), R * 1.4, R * 1.4);
    ctx.fillStyle = '#f0f'; ctx.fillRect(cx - R * .7 + j() + 6, cy - R * .7 + j(), R * 1.4, R * 1.4);
    ctx.fillStyle = '#fff'; ctx.fillRect(cx - R * .5 + j(), cy - R * .5 + j(), R, R);
  }
  function boom(t, soft) {                                                                 // 爆発 → ピクセル単位の再構築
    const a = t - TL.boom, pr = (a - .05) / .5, k = soft ? .45 : 1;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = k;
    let last = '';
    for (let i = 0; i < TH.length; i++) {                                                // 白いモザイクが崩れて実画面が現れる
      if (pr >= TH[i]) continue;
      const f = pr > TH[i] - .12 ? PS[(i + Math.floor(t * 40)) & 3] : '#fff';
      if (f !== last) { ctx.fillStyle = f; last = f; }
      ctx.fillRect((i % cols) * cs, ((i / cols) | 0) * cs, cs + 1, cs + 1);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter';
    const ra = clamp(a / .35), ra2 = clamp(a / .5);
    if (ra < 1) {
      ctx.save(); ctx.translate(cx, cy);                                                 // 放射する光条
      for (let i = 0; i < 24; i++) { ctx.save(); ctx.rotate(i * TAU / 24 + sg(t, i) * .02); ctx.fillStyle = PS[i & 3]; ctx.globalAlpha = (1 - ra) * k; const w = 4 + hash(i) * 14; ctx.fillRect(0, -w / 2, DG * eOut(ra) * (.5 + .5 * hash(i + 3)), w); ctx.restore(); }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    if (ra2 < 1) {                                                                       // ピクセルの衝撃波リング
      const r = eOut(ra2) * DG * .7, s = 3 + 14 * (1 - ra2);
      for (let i = 0; i < 72; i++) { ctx.fillStyle = PS[(i + Math.floor(t * 30)) & 3]; ctx.globalAlpha = (1 - ra2) * k; ctx.fillRect(Math.round((cx + Math.cos(i * TAU / 72) * r) / 2) * 2, Math.round((cy + Math.sin(i * TAU / 72) * r) / 2) * 2, s, s); }
      ctx.globalAlpha = 1;
    }
  }

  function render(t, dt) {
    const o = S.o, live = t >= TL.tear && t < TL.boom + .04, soft = o.intense === false;
    vd.style.display = stg.style.display = live ? 'block' : 'none';
    if (live) layers(t);
    root.style.filter = !soft && o.invert !== false && INV.some(w => t >= w[0] && t < w[1]) ? 'invert(1)' : 'none';   // 断続的な色彩反転
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.clearRect(0, 0, W, H);
    let nd = t < TL.gather ? .05 * sstep(.4, .7, t) : 0;
    for (const w of NZ) if (t >= w[0] && t < w[1]) nd = Math.max(nd, w[2]);
    if (nd > 0) noise(soft ? nd * .5 : nd);
    if (t >= TL.debris && t < TL.boom) { debris(t, dt); if (t >= TL.gather - .1) core(t); }
    if (!S.eb && t >= TL.boom) { S.eb = 1; S.D.length = 0; o.onPeak && o.onPeak(); }
    if (t >= TL.boom) boom(t, soft);
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- ライフサイクル ----
  function loop(now) {
    if (!S) return;
    const dt = S.last ? Math.min(.05, (now - S.last) / 1000) * S.speed : .016 * S.speed; S.last = now; S.t += dt;
    if (S.t >= TL.end) { const o = S.o; stop(); o.onEnd && o.onEnd(); return; }
    render(S.t, dt); S.raf = requestAnimationFrame(loop);
  }
  function stop() {
    if (!S) return;
    const s = S; S = null; cancelAnimationFrame(s.raf); g.removeEventListener('resize', stop);
    root && root.remove(); root = vd = stg = cv = ctx = null; s.res();
  }
  function quick(o, res) {                                                                 // prefers-reduced-motion 用: 点滅しない静かな代替
    const d = div(); d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;z-index:2147483000;box-shadow:inset 0 0 0 4px #0ff,inset 0 0 60px #f0f';
    document.documentElement.appendChild(d); requestAnimationFrame(() => d.style.opacity = 1); o.onPeak && o.onPeak();
    setTimeout(() => { d.style.opacity = 0; setTimeout(() => { d.remove(); o.onEnd && o.onEnd(); res(); }, 260); }, 450);
  }
  function play(o = {}) {
    stop();
    return new Promise(res => {
      if (o.respectReducedMotion !== false && g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches) return quick(o, res);
      try {
        W = g.innerWidth; H = g.innerHeight; U = Math.min(W, H); DG = Math.hypot(W, H); cx = W / 2; cy = H / 2; bgc = pageBg();
        const snap = snapshot(), br = document.body.getBoundingClientRect();
        const low = o.quality === 'low' || (o.quality !== 'high' && (snap.n > 2500 || (g.navigator.hardwareConcurrency || 8) < 4));
        root = div(); root.setAttribute('aria-hidden', 'true');
        root.setAttribute('data-lm-overlay', ''); root.style.cssText = 'position:fixed;inset:0;pointer-events:none;isolation:isolate;z-index:' + (o.zIndex || 2147483000);
        root.innerHTML = SVG;
        vd = div(); vd.style.cssText = 'position:absolute;inset:0;background:#000;display:none';
        stg = div(); stg.style.cssText = 'position:absolute;inset:0;isolation:isolate;display:none';
        const kb = div(); kb.style.cssText = 'position:absolute;inset:0;background:#000'; stg.appendChild(kb);
        cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated';
        root.append(vd, stg, cv); document.documentElement.appendChild(root);
        ctx = cv.getContext('2d'); nc = document.createElement('canvas'); nw = Math.ceil(W / NS); nh = Math.ceil(H / NS); nc.width = nw; nc.height = nh;
        nctx = nc.getContext('2d'); nimg = nctx.createImageData(nw, nh);
        cs = Math.ceil(Math.max(W, H) / 34); cols = Math.ceil(W / cs); rows = Math.ceil(H / cs); TH = new Float32Array(cols * rows);
        for (let i = 0; i < TH.length; i++) { const dx = ((i % cols) + .5) * cs - cx, dy = (((i / cols) | 0) + .5) * cs - cy; TH[i] = clamp(.5 * Math.random() + .48 * Math.hypot(dx, dy) / (DG / 2), 0, .98); }
        const K = low ? 3 : 5;
        S = { o, res, t: 0, last: 0, raf: 0, speed: o.speed || 1, D: [], acc: 0, eb: 0, RC: rects(), RG: regions(K),
          CH: [0, 1, 2].map(() => mk(snap, br)), GH: Array.from({ length: low ? 1 : 2 }, () => mk(snap, br)), SL: Array.from({ length: K }, () => mk(snap, br)) };
        g.addEventListener('resize', stop);
        S.raf = requestAnimationFrame(loop);
      } catch (e) { stop(); quick(o, res); }
    });
  }
  g.DigitalInfectionGlitch = { play, stop, get isPlaying() { return !!S; }, get time() { return S ? S.t : 0; }, duration: TL.end };
})(typeof window !== 'undefined' ? window : globalThis);

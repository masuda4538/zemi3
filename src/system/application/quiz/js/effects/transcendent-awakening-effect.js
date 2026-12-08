/*!
 * TranscendentAwakeningEffect - 神聖・超越覚醒型 正解演出 (独立モジュール)
 * 使い方: TranscendentAwakeningEffect.play({ onEnd(){} })
 *         TranscendentAwakeningEffect.stop()
 */
(function (g) {
  'use strict';
  if (g.TranscendentAwakeningEffect) return;

  const TOT = 15.2, TAU = 6.2832;
  const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const win = (t, a, b) => cl((t - a) / (b - a));
  const sm = v => v * v * (3 - 2 * v);
  const sw = (t, a, b) => sm(win(t, a, b));
  const PAL = [[255, 255, 255], [255, 214, 130], [170, 214, 255], [196, 160, 255]];
  const rgb = (i, a) => { const p = PAL[((i % 4) + 4) % 4]; return `rgba(${p[0]},${p[1]},${p[2]},${a})`; };
  const NS = [12, 8, 16, 12, 10, 14, 12, 16, 8];

  let cur = null;

  function stop() {
    if (!cur) return;
    const s = cur;
    cur = null;
    if (s.raf) cancelAnimationFrame(s.raf);
    clearTimeout(s.timer);
    g.removeEventListener('resize', s.rs);
    document.removeEventListener('visibilitychange', s.onVis);
    if (s.c && s.c.parentNode) s.c.parentNode.removeChild(s.c);
    s.res();
  }

  function quick(o, res) {
    const d = document.createElement('div');
    d.setAttribute('aria-hidden', 'true');
    d.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;z-index:' + (o.zIndex || 2147483000) + ';background:radial-gradient(circle,rgba(255,240,200,.85),rgba(170,200,255,.25) 60%,transparent 75%)';
    document.body.appendChild(d);
    requestAnimationFrame(() => { d.style.opacity = 1; });
    setTimeout(() => {
      d.style.opacity = 0;
      setTimeout(() => { d.remove(); o.onEnd && o.onEnd(); res(); }, 260);
    }, 450);
  }

  function play(o = {}) {
    stop();
    return new Promise(res => {
      if (o.respectReducedMotion !== false && g.matchMedia && g.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return quick(o, res);
      }
      const c = document.createElement('canvas');
      c.setAttribute('aria-hidden', 'true');
      c.setAttribute('data-ta-overlay', '');
      c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:' + (o.zIndex || 2147483000);
      const x = c.getContext('2d');
      if (!x) { o.onEnd && o.onEnd(); res(); return; }
      (o.parent || document.body).appendChild(c);

      let W = 0, H = 0, D = 1, cx = 0, cy = 0, U = 0, conv = 0, fade = 0, live = 1;
      function rs() {
        D = Math.min(g.devicePixelRatio || 1, 2);
        W = c.width = g.innerWidth * D;
        H = c.height = g.innerHeight * D;
        cx = W / 2; cy = H / 2; U = Math.min(W, H) / 2;
      }
      rs();

      const rings = Array.from({ length: 16 }, (_, i) => ({
        d: i * .12, r: .16 + i * .055 + Math.random() * .03, tilt: .25 + Math.random() * .7,
        ax: Math.random() * TAU, sp: (Math.random() - .5) * 1.6, tsp: (Math.random() - .5) * .5, w: 1 + Math.random() * 2.5,
        dash: Math.random() < .5 ? [2 + Math.random() * 30, 4 + Math.random() * 20] : [], ci: i % 4, nodes: 1 + (Math.random() * 3 | 0)
      }));
      const ps = Array.from({ length: 300 }, () => ({
        a: Math.random() * TAU, r: Math.random(), sp: .04 + Math.random() * .12,
        s: .5 + Math.random() * 1.8, c: Math.random() * 4 | 0, ph: Math.random() * TAU
      }));

      function lattice(R, rot, p, a, n, ci) {
        x.save(); x.translate(cx, cy); x.rotate(rot);
        const o1 = [], m = [];
        for (let i = 0; i < n; i++) {
          const t = i / n * TAU, u = (i + .5) / n * TAU;
          o1.push([Math.cos(t) * R, Math.sin(t) * R]);
          m.push([Math.cos(u) * R * .55, Math.sin(u) * R * .55]);
        }
        const lw = D * 1.1;
        [1, .55, .28].forEach((f, k) => {
          const q = win(p, k * .12, k * .12 + .4); if (q <= 0) return;
          x.strokeStyle = rgb(ci + k, a * .8); x.lineWidth = lw;
          x.beginPath(); x.arc(0, 0, R * f, 0, TAU * q); x.stroke();
        });
        [2, 3, 5].forEach((k, j) => {
          const q = win(p, .15 + j * .18, .65 + j * .18); if (q <= 0) return;
          x.strokeStyle = rgb(ci + j + 1, a * .55); x.lineWidth = lw * .8; x.beginPath();
          for (let i = 0; i < n; i++) {
            const A = o1[i], B = o1[(i + k) % n];
            x.moveTo(A[0], A[1]); x.lineTo(A[0] + (B[0] - A[0]) * q, A[1] + (B[1] - A[1]) * q);
          }
          x.stroke();
        });
        const q2 = win(p, .4, .95);
        if (q2 > 0) {
          x.strokeStyle = rgb(ci, a * .9); x.lineWidth = lw; x.beginPath();
          for (let i = 0; i < n; i++) {
            const A = o1[i], M = m[i], B = o1[(i + 1) % n], N = m[(i + 2) % n];
            x.moveTo(A[0], A[1]); x.lineTo(A[0] + (M[0] - A[0]) * q2, A[1] + (M[1] - A[1]) * q2);
            x.moveTo(M[0], M[1]); x.lineTo(M[0] + (B[0] - M[0]) * q2, M[1] + (B[1] - M[1]) * q2);
            x.moveTo(M[0], M[1]); x.lineTo(M[0] + (N[0] - M[0]) * q2, M[1] + (N[1] - M[1]) * q2);
          }
          x.stroke();
        }
        if (p > .6) {
          x.fillStyle = rgb(ci + 1, a); x.beginPath();
          for (let i = 0; i < n; i++) {
            x.moveTo(o1[i][0] + R * .03, o1[i][1]);
            x.arc(o1[i][0], o1[i][1], R * .03, 0, TAU);
          }
          x.fill();
        }
        x.restore();
      }

      function drawRings(t) {
        for (const r of rings) {
          const k = sw(t, 2.4 + r.d, 4 + r.d); if (k < .01) continue;
          x.save(); x.translate(cx, cy); x.rotate(r.ax + r.sp * t);
          x.scale(1, cl(r.tilt + .35 * Math.sin(t * r.tsp * 2 + r.ax), .12, 1));
          const R = U * r.r * (.3 + .7 * k) * (1 + sw(t, 6.2, 9.4) * .25);
          x.setLineDash(r.dash.map(v => v * D)); x.lineDashOffset = -t * 40 * r.sp * D;
          x.strokeStyle = rgb(r.ci, .12 * k); x.lineWidth = r.w * D * 4; x.beginPath(); x.arc(0, 0, R, 0, TAU); x.stroke();
          x.strokeStyle = rgb(r.ci, .7 * k); x.lineWidth = r.w * D * .8; x.beginPath(); x.arc(0, 0, R, 0, TAU); x.stroke();
          x.setLineDash([]);
          for (let n = 0; n < r.nodes; n++) {
            const an = t * r.sp * 2.2 + n * TAU / r.nodes;
            x.fillStyle = rgb(r.ci, .9 * k); x.beginPath();
            x.arc(Math.cos(an) * R, Math.sin(an) * R, D * (2 + r.w), 0, TAU); x.fill();
          }
          x.restore();
        }
      }

      function pillars(t) {
        for (let i = 0; i < 9; i++) {
          const k = sw(t, 4.2 + i * .14, 5.8 + i * .14); if (k < .01) continue;
          const px = cx + (i - 4) * U * .44 + Math.sin(i * 5.3) * U * .08, h = H * 1.15 * k;
          const w = U * (.035 + .025 * Math.sin(t * 1.3 + i)) * (1 + (i % 3) * .5), y0 = cy - h / 2, y1 = cy + h / 2;
          const al = .09 * k * (1 - Math.abs(i - 4) * .09), ci = i === 4 ? 1 : (i % 2 ? 2 : 3);
          const gr = x.createLinearGradient(0, y0, 0, y1);
          gr.addColorStop(0, rgb(ci, 0)); gr.addColorStop(.5, rgb(ci, al)); gr.addColorStop(1, rgb(ci, 0));
          x.fillStyle = gr;
          for (let j = 0; j < 4; j++) { const ww = w * (.3 + j * .9); x.fillRect(px - ww / 2, y0, ww, h); }
        }
      }

      function rays(t, b) {
        const a = sw(t, 4.4, 7) * .5 + b * .5; if (a < .01) return;
        const N = 40, len = U * 3.2; x.beginPath();
        for (let i = 0; i < N; i++) {
          const an = i / N * TAU + t * .06, w = .012 + .012 * Math.pow(Math.sin(i * 3.1 + t * .8), 2);
          x.moveTo(cx, cy); x.lineTo(cx + Math.cos(an - w) * len, cy + Math.sin(an - w) * len);
          x.lineTo(cx + Math.cos(an + w) * len, cy + Math.sin(an + w) * len); x.closePath();
        }
        const gr = x.createRadialGradient(cx, cy, 0, cx, cy, U * 3);
        gr.addColorStop(0, `rgba(255,245,220,${a})`); gr.addColorStop(.4, `rgba(180,200,255,${a * .4})`); gr.addColorStop(1, 'rgba(150,120,255,0)');
        x.fillStyle = gr; x.fill();
      }

      function layers(t) {
        const split = sw(t, 6.2, 9.4);
        for (let i = 0; i < 9; i++) {
          const p = i < 3 ? win(t, 1.3 + i * .55, 4.2 + i * .55) : win(t, 5.9 + (i - 3) * .3, 7.6 + (i - 3) * .3);
          if (p <= 0) continue;
          const R = U * (.22 + i * .2) * (1 + split * .35 * (i / 8)), dir = i % 2 ? -1 : 1;
          const rot = dir * t * .12 * (1 + i * .15) + i * .4 + split * i * .05;
          const a = i < 3 ? .9 - i * .05 : .8 - (i - 3) * .06;
          for (const g2 of (split > .02 ? [-1, 0, 1] : [0])) {
            lattice(R * (1 + g2 * split * .04), rot + g2 * split * .1 * (1 + i * .1), p, a * (g2 ? .45 : 1), NS[i], i);
          }
        }
      }

      function parts(t) {
        const k = sw(t, 1.4, 3); if (k < .01) return;
        for (const p of ps) {
          const r = ((p.r + (t - 1.4) * p.sp * .35) % 1) * U * 2.2 * (1 - conv * .95), an = p.a + r / U * .35 + t * .02;
          const tw = .5 + .5 * Math.sin(t * 3 + p.ph);
          x.fillStyle = rgb(p.c, k * tw * .85 * live); x.beginPath();
          x.arc(cx + Math.cos(an) * r, cy + Math.sin(an) * r, p.s * D, 0, TAU); x.fill();
        }
      }

      function burst(t, b) {
        if (b > .005) {
          const R = U * (.5 + b * 3.2), gr = x.createRadialGradient(cx, cy, 0, cx, cy, R);
          gr.addColorStop(0, `rgba(255,255,255,${b})`); gr.addColorStop(.25, `rgba(255,232,170,${b * .85})`);
          gr.addColorStop(.6, `rgba(200,190,255,${b * .25})`); gr.addColorStop(1, 'rgba(200,190,255,0)');
          x.fillStyle = gr; x.fillRect(0, 0, W, H);
          const L = W * .9, g2 = x.createLinearGradient(cx - L / 2, 0, cx + L / 2, 0);
          g2.addColorStop(0, 'rgba(255,240,200,0)'); g2.addColorStop(.5, `rgba(255,244,215,${b})`); g2.addColorStop(1, 'rgba(255,240,200,0)');
          x.fillStyle = g2; x.fillRect(cx - L / 2, cy - D * 14, L, D * 28); x.fillRect(cx - L / 2, cy - D, L, D * 2);
          x.fillStyle = `rgba(255,240,210,${b * .4})`; x.fillRect(0, 0, W, H);
        }
        for (let k = 0; k < 3; k++) {
          const q = win(t, 9.2 + k * .28, 11.8);
          if (q > 0 && q < 1) {
            x.strokeStyle = rgb(k === 1 ? 2 : 1, (1 - q) * .8 * live);
            x.lineWidth = D * (6 - k * 1.5) * (1 - q) + 1;
            x.beginPath(); x.arc(cx, cy, U * 3.2 * sm(q), 0, TAU); x.stroke();
          }
        }
      }

      function frame(t) {
        conv = sw(t, 11.3, 14.2); fade = sw(t, 13.2, 14.9); live = 1 - fade;
        const S = 1 - conv * .93, b = sw(t, 9.1, 10.1) * (1 - sw(t, 10.1, 12.6));
        x.globalCompositeOperation = 'source-over';
        x.clearRect(0, 0, W, H);
        x.fillStyle = `rgba(0,0,0,${(sw(t, 0, .6) * live).toFixed(3)})`;
        x.fillRect(0, 0, W, H);
        const bg = x.createRadialGradient(cx, cy, 0, cx, cy, U * 2.2), ba = sw(t, .8, 5) * .55 * live;
        bg.addColorStop(0, `rgba(38,26,90,${ba})`); bg.addColorStop(.6, `rgba(14,10,40,${ba * .7})`); bg.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = bg; x.fillRect(0, 0, W, H);
        x.globalCompositeOperation = 'lighter';
        x.save(); x.translate(cx, cy); x.scale(S, S); x.translate(-cx, -cy); x.globalAlpha = live;
        rays(t, b); pillars(t); drawRings(t); layers(t);
        x.restore();
        parts(t); burst(t, b);
        const pt = sw(t, .2, 1.2), en = .25 + sw(t, 1.2, 9.2) * .75;
        const rad = U * (.015 + .05 * pt) * (1 + en * .8 + .15 * Math.sin(t * 6)) * (1 - conv * .5);
        if (pt > 0) {
          const gr = x.createRadialGradient(cx, cy, 0, cx, cy, rad * 4);
          gr.addColorStop(0, `rgba(255,255,255,${live})`); gr.addColorStop(.15, `rgba(255,236,190,${.7 * live})`);
          gr.addColorStop(.5, `rgba(160,190,255,${.2 * live})`); gr.addColorStop(1, 'rgba(160,190,255,0)');
          x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, rad * 4, 0, TAU); x.fill();
        }
      }

      const speed = o.speed || 1;
      const st = performance.now();
      const onVis = () => { if (document.hidden) stop(); };
      const s = { c, res, raf: 0, timer: 0, rs, onVis };
      cur = s;
      g.addEventListener('resize', rs);
      document.addEventListener('visibilitychange', onVis);
      s.timer = setTimeout(() => { if (cur === s) { stop(); o.onEnd && o.onEnd(); } }, (TOT / speed) * 1000 + 250);

      function loop(now) {
        if (cur !== s) return;
        const t = Math.max(0, (now - st) / 1000) * speed;
        frame(t);
        if (t < TOT) {
          s.raf = requestAnimationFrame(loop);
        } else {
          stop();
          o.onEnd && o.onEnd();
        }
      }
      s.raf = requestAnimationFrame(loop);
    });
  }

  g.TranscendentAwakeningEffect = { play, stop, cancel: stop, get isPlaying() { return !!cur; }, duration: TOT };
})(typeof window !== 'undefined' ? window : globalThis);

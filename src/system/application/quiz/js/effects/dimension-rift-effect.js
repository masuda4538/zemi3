/* ===== 次元侵食ポータル演出（DimensionRift） ===== */
window.DimensionRift = (() => {
    const TAU = Math.PI * 2;
    const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
    const ease = x => x * x * (3 - 2 * x);
    const eIn = x => x * x * x;
    const eOut = x => 1 - Math.pow(1 - x, 3);
    const rnd = (a, b) => a + Math.random() * (b - a);
    const DUR = 8.8, N = 34, SP = 1, ZF = N * SP;

    const CUBE = {
        v: [...Array(8)].map((_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]),
        f: [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]],
        k: 0.7
    };
    const OCT = {
        v: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
        f: [0, 1].flatMap(a => [2, 3].flatMap(b => [4, 5].map(c => [a, b, c]))),
        k: 1.1
    };
    const TET = {
        v: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
        f: [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]],
        k: 0.9
    };
    const SH = [CUBE, OCT, TET];

    let running = false;
    let rafId = null;
    let activeCanvas = null;

    function cleanup() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (activeCanvas) {
            try { activeCanvas.remove(); } catch (e) {}
            activeCanvas = null;
        }
        running = false;
    }

    function stop() {
        cleanup();
    }

    function play(opts = {}) {
        if (running) cleanup();
        running = true;

        const speed = Math.min(Math.max(Number(opts.speed) || 1, 0.5), 4);
        const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null;
        const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
        const fx = reduce ? 0.3 : 1;

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = window.innerWidth, h = window.innerHeight;
        const cx = w / 2, cy = h / 2, diag = Math.hypot(w, h) / 2;
        const mk = () => {
            const c = document.createElement('canvas');
            c.width = w * dpr;
            c.height = h * dpr;
            return c;
        };
        const cv = mk(), W = mk(), M = mk();
        Object.assign(cv.style, {
            position: 'fixed',
            inset: 0,
            width: '100%',
            height: '100%',
            zIndex: 2147483647,
            pointerEvents: 'none'
        });
        cv.setAttribute('aria-hidden', 'true');
        document.body.appendChild(cv);
        activeCanvas = cv;

        const g = cv.getContext('2d'), wg = W.getContext('2d'), mg = M.getContext('2d');
        [g, wg, mg].forEach(c => {
            c.scale(dpr, dpr);
            c.lineCap = 'round';
            c.lineJoin = 'round';
        });

        const G = [[], [], [], [], []];
        let cnt = 0;
        const grow = (x, y, a, s, gen, n) => {
            for (let i = 0; i < n && cnt < 1400; i++) {
                const L = rnd(10, 26) * (diag / 500);
                a += rnd(-0.35, 0.35);
                const nx = x + Math.cos(a) * L, ny = y + Math.sin(a) * L;
                G[gen].push({ x1: x, y1: y, x2: nx, y2: ny, s, L });
                cnt++;
                s += L;
                x = nx;
                y = ny;
                if (gen < 4 && Math.random() < 0.16) {
                    grow(x, y, a + rnd(0.4, 1.1) * (Math.random() < 0.5 ? -1 : 1), s, gen + 1, Math.floor(n * rnd(0.4, 0.7)));
                }
            }
        };
        for (let i = 0; i < 9; i++) {
            grow(cx, cy, i / 9 * TAU + rnd(-0.2, 0.2), 0, 0, Math.floor(rnd(30, 44)));
        }

        const crk = (c, P, mul, add) => {
            for (let q = 0; q < 5; q++) {
                c.lineWidth = Math.max(0.3, (3.6 - q * 0.6) * mul + add);
                c.beginPath();
                let any = 0;
                for (const s of G[q]) {
                    const f = clamp((P - s.s) / s.L);
                    if (f <= 0) continue;
                    c.moveTo(s.x1, s.y1);
                    c.lineTo(s.x1 + (s.x2 - s.x1) * f, s.y1 + (s.y2 - s.y1) * f);
                    any = 1;
                }
                if (any) c.stroke();
            }
        };

        const blob = (c, R, t) => {
            c.beginPath();
            for (let i = 0; i <= 72; i++) {
                const a = i / 72 * TAU;
                const r = R * (1 + 0.09 * Math.sin(a * 5 + t * 3) + 0.06 * Math.sin(a * 11 - t * 5) + 0.04 * Math.sin(a * 23 + t * 9));
                if (i) c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
                else c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
            }
            c.closePath();
        };

        const verts = (x, y, r, n, rot) => [...Array(n)].map((_, j) => [x + Math.cos(rot + j * TAU / n) * r, y + Math.sin(rot + j * TAU / n) * r]);
        const path = (c, vs) => {
            c.beginPath();
            vs.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
            c.closePath();
            c.stroke();
        };

        const objs = [];
        const stars = [...Array(150)].map(() => ({ a: rnd(0, TAU), r: rnd(0.2, 1.4), z: rnd(1, 36), l: rnd(0.5, 1.6) }));
        const spawn = (z0) => {
            const a = rnd(0, TAU), r = Math.pow(Math.random(), 0.6) * 1.15;
            objs.push({
                x: Math.cos(a) * r,
                y: Math.sin(a) * r,
                z: z0 || rnd(14, 34),
                vz: rnd(16, 30),
                s: rnd(0.1, 0.38),
                rx: rnd(0, 6),
                ry: rnd(0, 6),
                rz: rnd(0, 6),
                wx: rnd(-3, 3),
                wy: rnd(-3, 3),
                wz: rnd(-2, 2),
                sh: SH[(Math.random() * 3) | 0],
                h: [185, 275, 225, 300, 200][(Math.random() * 5) | 0]
            });
        };
        const rot3 = (v, o) => {
            let [x, y, z] = v, c = Math.cos(o.ry), s = Math.sin(o.ry);
            [x, z] = [x * c + z * s, -x * s + z * c];
            c = Math.cos(o.rx); s = Math.sin(o.rx);
            [y, z] = [y * c - z * s, y * s + z * c];
            c = Math.cos(o.rz); s = Math.sin(o.rz);
            [x, y] = [x * c - y * s, x * s + y * c];
            return [x, y, z];
        };

        let t0 = performance.now(), last = t0, zc = 0, acc = 0, burst = false;
        const f = Math.min(w, h) * 0.55;

        const frame = now => {
            if (!running) return;
            const t = Math.max(0, (now - t0) / 1000) * speed;
            const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) * speed;
            last = now;

            if (t > DUR) {
                cleanup();
                if (onEnd) onEnd();
                return;
            }

            const crackP = diag * 1.2 * ease(clamp((t - 0.35) / 2.1));
            const widenP = ease(clamp((t - 1.6) / 1.7));
            const openP = clamp((t - 3) / 1.5);
            const colP = clamp((t - 6.8) / 0.5);
            const close = 1 - ease(colP);
            const wm = (1 + 14 * widenP) * close;
            const R = diag * 1.5 * (1 - Math.pow(colP, 3)) * eIn(openP);
            const sp0 = Math.min(45, 3 + 8 * widenP + 24 * ease(openP) + 22 * colP);
            zc += sp0 * dt;

            const base = SP - (zc % SP);
            const vx = cx + Math.sin(t * 0.7) * w * 0.025;
            const vy = cy + Math.cos(t * 0.9) * h * 0.02;
            const wob = 0.07 + 1.2 * colP * (1 - colP);
            const off = z => {
                const m = Math.min(1, z / 14);
                return [Math.sin(z * 0.22 + t * 0.9) * 0.7 * m, Math.cos(z * 0.19 + t * 0.7) * 0.5 * m];
            };

            wg.globalCompositeOperation = 'source-over';
            wg.fillStyle = 'rgba(3,2,22,.4)';
            wg.fillRect(0, 0, w, h);
            wg.globalCompositeOperation = 'lighter';

            const gl = wg.createRadialGradient(vx, vy, 0, vx, vy, f * 0.9);
            gl.addColorStop(0, `rgba(230,220,255,${0.28 + 0.4 * colP})`);
            gl.addColorStop(0.15, 'rgba(150,90,255,.22)');
            gl.addColorStop(1, 'rgba(20,10,80,0)');
            wg.fillStyle = gl;
            wg.fillRect(0, 0, w, h);

            for (const s of stars) {
                s.z -= sp0 * s.l * dt * 0.9;
                if (s.z < 0.4) { s.z = rnd(30, 36); s.a = rnd(0, TAU); }
                const [ox, oy] = off(s.z);
                const dz = Math.max(0.05, sp0 * s.l * 0.05);
                const k1 = f / s.z, k2 = f / (s.z + dz);
                const x = Math.cos(s.a) * s.r + ox, y = Math.sin(s.a) * s.r + oy;
                wg.strokeStyle = `hsla(${s.l > 1.1 ? 190 : 270},100%,85%,${clamp(1 - s.z / 36) * 0.9})`;
                wg.lineWidth = 0.8 + s.l;
                wg.beginPath();
                wg.moveTo(vx + x * k1, vy + y * k1);
                wg.lineTo(vx + x * k2, vy + y * k2);
                wg.stroke();
            }

            let prev = null;
            for (let i = 0; i < N; i++) {
                const z = base + i * SP;
                if (z < 0.3) continue;
                const k = f / z, d = z / ZF, [ox, oy] = off(z);
                const rcx = vx + ox * k, rcy = vy + oy * k, rot = z * 0.14 + t * 0.25;
                const rr = 1.5 * (1 + wob * Math.sin(z * 0.9 - t * 3)) * k;
                const al = Math.min(1, z / 1.2) * Math.pow(1 - d, 1.4);
                const hue = 185 + d * 90, lt = 60 + (1 - d) * 25;
                const vs = verts(rcx, rcy, rr, 6, rot);
                if (prev) {
                    wg.strokeStyle = `hsla(${hue},100%,70%,${al * 0.35})`;
                    wg.lineWidth = 1;
                    wg.beginPath();
                    for (let j = 0; j < 6; j++) {
                        wg.moveTo(prev[j][0], prev[j][1]);
                        wg.lineTo(vs[j][0], vs[j][1]);
                    }
                    wg.stroke();
                }
                prev = vs;
                wg.lineWidth = 1 + (1 - d) * 2.5;
                if (z < 10) {
                    const dx = (10 - z) * 0.5;
                    wg.strokeStyle = `hsla(300,100%,65%,${al * 0.6})`;
                    path(wg, vs.map(p => [p[0] + dx, p[1]]));
                }
                wg.strokeStyle = `hsla(${hue},100%,${lt}%,${al})`;
                path(wg, vs);
                path(wg, verts(rcx, rcy, rr * 0.62, 6, -rot + 0.5));
                path(wg, verts(rcx, rcy, rr * 0.38, 3, rot * 1.5));
            }

            if (!burst && t > 4.4) {
                burst = true;
                for (let i = 0; i < 36; i++) spawn(rnd(5, 34));
            }
            if (t > 4.1 && t < 6.8) {
                acc += (20 + 70 * clamp((t - 4.1) / 1.8)) * dt;
                while (acc >= 1) { acc--; spawn(); }
            }
            for (let i = objs.length - 1; i >= 0; i--) {
                const o = objs[i];
                if (colP > 0) {
                    o.z += 30 * dt;
                    o.x *= Math.max(0, 1 - 3 * dt);
                    o.y *= Math.max(0, 1 - 3 * dt);
                } else {
                    o.z -= o.vz * dt;
                }
                o.rx += o.wx * dt;
                o.ry += o.wy * dt;
                o.rz += o.wz * dt;
                if (o.z < 0.2 || o.z > 40) { objs.splice(i, 1); continue; }
                const [ox, oy] = off(o.z);
                const P = v => {
                    const r = rot3(v, o), z = o.z + r[2] * o.s * o.sh.k;
                    return [vx + (o.x + ox + r[0] * o.s * o.sh.k) * f / z, vy + (o.y + oy + r[1] * o.s * o.sh.k) * f / z, z];
                };
                const pv = o.sh.v.map(P);
                if (pv.some(p => p[2] < 0.12)) continue;
                const al = clamp((1 - o.z / 36) * 1.6) * clamp((o.z - 0.15) / 0.6);
                const near = clamp(1.5 / o.z);
                const c0 = P([0, 0, 0]);
                const c1 = [vx + (o.x + ox) * f / (o.z + o.vz * 0.07), vy + (o.y + oy) * f / (o.z + o.vz * 0.07)];
                wg.strokeStyle = `hsla(${o.h},100%,80%,${0.25 * al})`;
                wg.lineWidth = 1 + near * 3;
                wg.beginPath();
                wg.moveTo(c0[0], c0[1]);
                wg.lineTo(c1[0], c1[1]);
                wg.stroke();
                wg.lineWidth = 1 + near * 2.5;
                for (const fc of o.sh.f) {
                    wg.fillStyle = `hsla(${o.h},100%,60%,${0.1 * al})`;
                    wg.strokeStyle = `hsla(${o.h},100%,${75 + near * 20}%,${0.9 * al})`;
                    wg.beginPath();
                    fc.forEach((vi, j) => j ? wg.lineTo(pv[vi][0], pv[vi][1]) : wg.moveTo(pv[vi][0], pv[vi][1]));
                    wg.closePath();
                    wg.fill();
                    wg.stroke();
                }
            }

            mg.globalCompositeOperation = 'source-over';
            mg.clearRect(0, 0, w, h);
            mg.strokeStyle = mg.fillStyle = '#fff';
            crk(mg, crackP, wm, 0);
            if (R > 2) { blob(mg, R, t); mg.fill(); }
            mg.globalCompositeOperation = 'source-in';
            mg.drawImage(W, 0, 0, w, h);
            mg.globalCompositeOperation = 'source-over';

            g.globalCompositeOperation = 'source-over';
            g.clearRect(0, 0, w, h);
            g.globalCompositeOperation = 'lighter';
            const rim = R > 2 && R < diag * 1.3;
            if (close > 0.02) {
                for (const [dx, c] of [[-2.5, 'rgba(0,220,255,.2)'], [2.5, 'rgba(150,70,255,.22)']]) {
                    g.save();
                    g.translate(dx, 0);
                    g.strokeStyle = c;
                    crk(g, crackP, wm, 12);
                    if (rim) { blob(g, R, t); g.lineWidth = 16; g.stroke(); }
                    g.restore();
                }
            }
            g.globalCompositeOperation = 'source-over';
            g.drawImage(M, 0, 0, w, h);
            g.globalCompositeOperation = 'lighter';
            g.strokeStyle = `rgba(210,240,255,${(1 - 0.65 * widenP) * close})`;
            crk(g, crackP, 0.4, 0);
            if (rim) {
                blob(g, R * 0.99, t);
                g.strokeStyle = 'rgba(255,255,255,.7)';
                g.lineWidth = 2;
                g.stroke();
            }

            if (t < 0.35) {
                const a = 0.5 * (1 - t / 0.35) * fx;
                const r = g.createRadialGradient(cx, cy, 0, cx, cy, 60);
                r.addColorStop(0, `rgba(255,255,255,${a})`);
                r.addColorStop(1, 'rgba(120,200,255,0)');
                g.fillStyle = r;
                g.fillRect(cx - 60, cy - 60, 120, 120);
            }
            if (t > 7.3) {
                const a = Math.pow(1 - clamp((t - 7.3) / 0.45), 2) * fx;
                const r = g.createRadialGradient(cx, cy, 0, cx, cy, diag * 1.1);
                r.addColorStop(0, `rgba(255,255,255,${a})`);
                r.addColorStop(0.35, `rgba(190,160,255,${a * 0.6})`);
                r.addColorStop(1, 'rgba(0,0,0,0)');
                g.fillStyle = r;
                g.fillRect(0, 0, w, h);
            }
            const sp = (t - 7.25) / 1.4;
            if (sp > 0 && sp < 1) {
                for (let i = 0; i < 3; i++) {
                    const p = clamp(sp - i * 0.07);
                    if (p <= 0 || p >= 1) continue;
                    const r = diag * 1.4 * eOut(p), a = Math.pow(1 - p, 1.4), lw = (60 - i * 16) * (1 - p) + 3;
                    if (i === 0) {
                        const gr = g.createRadialGradient(cx, cy, Math.max(0, r - lw * 2.5), cx, cy, r + lw * 0.8);
                        gr.addColorStop(0, 'rgba(80,160,255,0)');
                        gr.addColorStop(0.55, `rgba(120,200,255,${0.18 * a})`);
                        gr.addColorStop(0.85, `rgba(255,255,255,${0.7 * a})`);
                        gr.addColorStop(1, 'rgba(150,100,255,0)');
                        g.fillStyle = gr;
                        g.fillRect(0, 0, w, h);
                    } else {
                        g.strokeStyle = i === 1 ? `rgba(0,230,255,${0.7 * a})` : `rgba(160,90,255,${0.7 * a})`;
                        g.lineWidth = lw;
                        g.beginPath();
                        g.arc(cx, cy, r, 0, TAU);
                        g.stroke();
                    }
                }
            }
            rafId = requestAnimationFrame(frame);
        };

        rafId = requestAnimationFrame(frame);
        return true;
    }

    return {
        play,
        stop,
        cancel: stop,
        get running() { return running; }
    };
})();

/* ===== クロノブレイク演出（ChronoBreak） ===== */
window.ChronoBreak = (() => {
    const T = 4.7, FRZ = 0.15, SPL = 0.5, REW = 1.5, CNV = 3.0, BST = 3.6;
    const WC = REW - (CNV - REW) * 0.8;
    const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
    const ramp = (t, a, b) => clamp((t - a) / (b - a));
    const R = (a, b) => a + Math.random() * (b - a);
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    let running = false;
    let rafId = null;
    let reduceTimer = null;
    let activeLayer = null;
    let activeMade = [];

    function ensureStyle() {
        if (document.getElementById('chrono-break-style')) return;
        const style = document.createElement('style');
        style.id = 'chrono-break-style';
        style.textContent = `
            #cb-layer{position:fixed;inset:0;z-index:2147483646;pointer-events:none;overflow:hidden}
            #cb-layer>*{position:absolute}
            #cb-dim{inset:0;background:radial-gradient(circle at 50% 50%,#241a78 0%,#070722 75%);opacity:0}
            #cb-cv{inset:0;width:100%;height:100%}
            .cb-cl{margin:0!important;pointer-events:none;transform-origin:50% 50%;will-change:transform,opacity}
            .cb-gh{mix-blend-mode:screen}
        `;
        document.head.appendChild(style);
    }

    function cleanup() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (reduceTimer !== null) {
            clearTimeout(reduceTimer);
            reduceTimer = null;
        }
        activeMade.forEach(c => { try { c.remove(); } catch (e) {} });
        activeMade = [];
        if (activeLayer) {
            try { activeLayer.remove(); } catch (e) {}
            activeLayer = null;
        }
        running = false;
    }

    function stop() {
        cleanup();
    }

    function play(targetOrOpts, maybeOpts) {
        if (running) cleanup();
        let target = null;
        let opts = {};
        if (targetOrOpts && targetOrOpts.nodeType === 1) {
            target = targetOrOpts;
            opts = maybeOpts || {};
        } else {
            opts = targetOrOpts || {};
            target = opts.target || null;
        }
        if (!target || target.getBoundingClientRect().width === 0) {
            target = document.getElementById('study-main-wrapper') || document.body;
        }

        const speed = Math.min(Math.max(Number(opts.speed) || 1, 0.5), 4);
        const onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null;

        ensureStyle();
        running = true;

        const layer = document.createElement('div');
        layer.id = 'cb-layer';
        layer.setAttribute('aria-hidden', 'true');
        const dim = document.createElement('div');
        dim.id = 'cb-dim';
        const cv = document.createElement('canvas');
        cv.id = 'cb-cv';
        layer.appendChild(dim);
        layer.appendChild(cv);
        document.body.appendChild(layer);
        activeLayer = layer;

        const ctx = cv.getContext('2d');
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const W = window.innerWidth, H = window.innerHeight;
        cv.width = W * dpr;
        cv.height = H * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const rc = target.getBoundingClientRect();
        const cx = rc.left + rc.width / 2;
        const cy = rc.top + rc.height / 2;
        const made = [];
        activeMade = made;

        const mk = (cls, css) => {
            const c = target.cloneNode(true);
            c.removeAttribute('id');
            c.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
            c.setAttribute('aria-hidden', 'true');
            c.querySelectorAll('button,input,select,textarea,a').forEach(b => { b.tabIndex = -1; });
            c.className += ' cb-cl ' + cls;
            Object.assign(c.style, {
                left: rc.left + 'px',
                top: rc.top + 'px',
                width: rc.width + 'px',
                height: rc.height + 'px'
            }, css || {});
            layer.insertBefore(c, cv);
            made.push(c);
            return c;
        };

        const base = mk('cb-bs');
        const N = 9, strips = [];
        for (let i = 0; i < N; i++) {
            strips.push(mk('cb-st', {
                clipPath: `inset(${i * 100 / N}% 0 ${100 - (i + 1) * 100 / N}% 0)`,
                opacity: 0
            }));
        }
        const gs = [[2.2, -1.4], [-1.4, 1.1], [0.7, -2.1], [-2.6, 0.8], [1.6, 1.9]];
        const ghosts = gs.map((s, k) => mk('cb-gh', {
            opacity: 0,
            filter: `invert(1) hue-rotate(${[0, 60, 120, 200, 260][k]}deg) drop-shadow(0 0 9px ${['#8fd8ff', '#a98bff', '#dfe6ee', '#6fb4ff', '#c7a6ff'][k]})`
        }));

        if (reduce) {
            dim.style.opacity = 0.5;
            reduceTimer = setTimeout(() => {
                cleanup();
                if (onEnd) onEnd();
            }, Math.round(500 / speed));
            return true;
        }

        const cols = ['191,230,255', '155,107,255', '223,230,238'];
        const shards = Array.from({ length: 260 }, () => {
            const a = R(0, 6.283), r = R(30, Math.max(W, H) * 0.45);
            const n = 3 + (Math.random() < 0.4 ? 1 : 0), pts = [];
            for (let i = 0; i < n; i++) {
                const aa = i / n * 6.283 + R(-0.5, 0.5), rr = R(0.5, 1);
                pts.push([Math.cos(aa) * rr, Math.sin(aa) * rr]);
            }
            return {
                x0: cx + Math.cos(a) * r * 0.8,
                y0: cy + Math.sin(a) * r * 0.6,
                vx: R(-60, 60),
                vy: R(-60, 60),
                ts: [-2.2, -1.3, -0.7, 0.5, 1, 1.8, 2.6][Math.random() * 7 | 0],
                sp: SPL + R(0, 0.9),
                size: R(8, 34),
                spin: R(-4, 4),
                w: R(-0.6, 0.6),
                pts,
                col: cols[Math.random() * 3 | 0],
                bs: R(380, Math.max(W, H) * 1.1),
                ang: a,
                cp: null
            };
        });
        const trails = Array.from({ length: 26 }, () => ({
            y: R(0, H),
            sp: R(120, 520) * (Math.random() < 0.5 ? -1 : 1),
            off: R(0, W),
            len: R(100, 300),
            c: cols[Math.random() * 3 | 0],
            a: R(0.25, 0.7)
        }));

        function pos(s, t) {
            const lt = (t - s.sp) * s.ts;
            const dx = s.x0 - cx + s.vx * lt;
            const dy = s.y0 - cy + s.vy * lt;
            const r = s.w * lt * 0.35, co = Math.cos(r), si = Math.sin(r);
            return [cx + dx * co - dy * si, cy + dx * si + dy * co];
        }

        let wv = 0;
        function clock(t) {
            const a = ramp(t, SPL, 1.0) * (1 - ramp(t, CNV, BST));
            if (a <= 0) return;
            const sc = 1 - 0.85 * ramp(t, CNV, BST) * ramp(t, CNV, BST);
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(sc, sc);
            ctx.globalAlpha = a;
            [[150, -1, 0.9], [225, 1, -0.6]].forEach(([r, d, sp], j) => {
                ctx.strokeStyle = j ? 'rgba(169,139,255,.8)' : 'rgba(143,216,255,.9)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.setLineDash([r * 0.4, r * 0.12]);
                ctx.lineDashOffset = -wv * 60 * d;
                ctx.arc(0, 0, r, 0, 6.283);
                ctx.stroke();
                ctx.setLineDash([]);
                for (let i = 0; i < 12; i++) {
                    const ag = i / 12 * 6.283 + wv * sp * 0.4;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(ag) * (r - 12), Math.sin(ag) * (r - 12));
                    ctx.lineTo(Math.cos(ag) * (r + 8), Math.sin(ag) * (r + 8));
                    ctx.stroke();
                }
                const e = wv * wv * 0.9 + wv, ag = (j ? -1 : 1) * e * (2.4 + j);
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(ag) * r * 0.9, Math.sin(ag) * r * 0.9);
                ctx.stroke();
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(ag * 0.083) * r * 0.55, Math.sin(ag * 0.083) * r * 0.55);
                ctx.stroke();
            });
            ctx.restore();
        }

        function drawShard(s, x, y, t, alpha, scale) {
            const ang = s.spin * (t - s.sp) * s.ts * 0.5, co = Math.cos(ang), si = Math.sin(ang), z = s.size * scale;
            ctx.beginPath();
            s.pts.forEach((p, i) => {
                const px = x + (p[0] * co - p[1] * si) * z;
                const py = y + (p[0] * si + p[1] * co) * z;
                if (i) ctx.lineTo(px, py);
                else ctx.moveTo(px, py);
            });
            ctx.closePath();
            ctx.fillStyle = `rgba(${s.col},${0.16 * alpha})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(${s.col},${0.9 * alpha})`;
            ctx.lineWidth = 1.3;
            ctx.stroke();
        }

        const sR = mk('cb-gh', { opacity: 0, filter: 'invert(1) sepia(1) saturate(7) hue-rotate(-40deg)' });
        const sC = mk('cb-gh', { opacity: 0, filter: 'invert(1) sepia(1) saturate(7) hue-rotate(150deg)' });
        const rays = Array.from({ length: 64 }, () => ({ a: R(0, 6.283), sp: R(0.8, 2.2), l: R(0.1, 0.35) }));

        function rewindFX(t) {
            const a = ramp(t, REW - 0.1, REW + 0.2) * (1 - ramp(t, CNV - 0.15, CNV + 0.25));
            sR.style.opacity = sC.style.opacity = 0.75 * a;
            if (a <= 0) return;
            const j = () => R(-1, 1);
            sR.style.transform = `translate(${-14 * a + j() * 10}px,${j() * 3}px)`;
            sC.style.transform = `translate(${14 * a + j() * 10}px,${j() * 3}px)`;
            const mx = Math.hypot(W, H) / 2;
            ctx.lineWidth = 2;
            rays.forEach((r, i) => {
                const f = 1 - ((t * r.sp * 1.3) % 1), d1 = mx * f, d0 = Math.min(mx, d1 * (1 + r.l * 2));
                ctx.strokeStyle = `rgba(${i % 2 ? '190,210,255' : '180,150,255'},${a * 0.75 * (1 - f * 0.7)})`;
                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(r.a) * d0, cy + Math.sin(r.a) * d0);
                ctx.lineTo(cx + Math.cos(r.a) * d1, cy + Math.sin(r.a) * d1);
                ctx.stroke();
            });
            const Rr = Math.min(W, H) * 0.46, sp = clamp((t - REW) / (CNV - REW)), e = sp * sp * (3 - 2 * sp);
            const ang = -(e * 6.283 * 8), hA = ang - 1.5708, mA = ang / 12 - 1.5708;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.globalAlpha = a * 0.95;
            ctx.shadowColor = 'rgba(140,160,255,1)';
            ctx.shadowBlur = 22;
            ctx.strokeStyle = 'rgba(200,225,255,.9)';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.arc(0, 0, Rr, 0, 6.283);
            ctx.stroke();
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, Rr * 0.92, 0, 6.283);
            ctx.stroke();
            for (let i = 0; i < 60; i++) {
                const g = i / 60 * 6.283, big = i % 5 === 0, r1 = Rr * (big ? 0.78 : 0.85);
                ctx.lineWidth = big ? 4 : 1.5;
                ctx.beginPath();
                ctx.moveTo(Math.cos(g) * r1, Math.sin(g) * r1);
                ctx.lineTo(Math.cos(g) * Rr * 0.92, Math.sin(g) * Rr * 0.92);
                ctx.stroke();
            }
            for (let k = 0; k < 10; k++) {
                ctx.fillStyle = `rgba(150,170,255,${0.2 * (1 - k / 10)})`;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.arc(0, 0, Rr * 0.9, hA + k * 0.1, hA + (k + 1) * 0.1);
                ctx.closePath();
                ctx.fill();
            }
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(230,240,255,1)';
            ctx.lineWidth = 9;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(mA) * Rr * 0.5, Math.sin(mA) * Rr * 0.5);
            ctx.stroke();
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(hA) * Rr * 0.78, Math.sin(hA) * Rr * 0.78);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(190,150,255,1)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(-Math.cos(ang * 3) * Rr * 0.15, -Math.sin(ang * 3) * Rr * 0.15);
            ctx.lineTo(Math.cos(ang * 3) * Rr * 0.88, Math.sin(ang * 3) * Rr * 0.88);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(0, 0, 9, 0, 6.283);
            ctx.fill();
            ctx.strokeStyle = 'rgba(190,215,255,.95)';
            ctx.lineWidth = 5;
            for (let k = 0; k < 3; k++) {
                const g = k * 2.0944 + ang * 0.25, R2 = Rr * 1.1;
                ctx.beginPath();
                ctx.arc(0, 0, R2, g, g + 1.3);
                ctx.stroke();
                const px = Math.cos(g) * R2, py = Math.sin(g) * R2;
                ctx.fillStyle = 'rgba(190,215,255,.95)';
                ctx.beginPath();
                ctx.moveTo(px + Math.sin(g) * 30, py - Math.cos(g) * 30);
                ctx.lineTo(px + Math.cos(g) * 16, py + Math.sin(g) * 16);
                ctx.lineTo(px - Math.cos(g) * 16, py - Math.sin(g) * 16);
                ctx.closePath();
                ctx.fill();
            }
            ctx.restore();
        }

        function burstFX(u, r) {
            const al = Math.max(0, 1 - u * 1.4);
            ctx.lineWidth = 3;
            rays.forEach((q, i) => {
                const d0 = r * 0.15 * q.sp, d1 = r * (0.6 + q.l) * q.sp * 0.9;
                ctx.strokeStyle = `rgba(${i % 2 ? '200,225,255' : '190,160,255'},${al})`;
                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(q.a) * d0, cy + Math.sin(q.a) * d0);
                ctx.lineTo(cx + Math.cos(q.a) * d1, cy + Math.sin(q.a) * d1);
                ctx.stroke();
            });
            [0.6, 0.35].forEach((k, i) => {
                ctx.strokeStyle = `rgba(${i ? '190,160,255' : '255,255,255'},${al * 0.8})`;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(cx, cy, r * k, 0, 6.283);
                ctx.stroke();
            });
        }

        const t0 = performance.now();
        function frame(now) {
            if (!running) return;
            const t = ((now - t0) / 1000) * speed;
            if (t >= T) {
                cleanup();
                if (onEnd) onEnd();
                return;
            }
            const w = t < REW ? t : t < CNV ? REW - (t - REW) * 0.8 : WC;
            wv = w;
            dim.style.opacity = 0.68 * ramp(t, 0, 0.3) * (1 - ramp(t, BST + 0.1, T - 0.3));
            base.style.opacity = t < REW ? 1 - 0.55 * ramp(t, FRZ, 0.6) : 0;
            base.style.filter = t < FRZ ? 'brightness(1.25) saturate(.3)' : 'saturate(.5)';
            const frz = t < FRZ ? 1 + 0.012 : 1;
            base.style.transform = `scale(${frz})`;

            const amp = ramp(t, FRZ, 0.65) * (1 - ramp(t, CNV, BST));
            ghosts.forEach((g, k) => {
                const s = gs[k], lt = (w - FRZ) * s[0], A = [150, 110, 190, 100, 160][k] * amp;
                g.style.opacity = 0.6 * amp * (0.7 + 0.3 * Math.sin(lt * 3));
                g.style.transform = `translate(${A * Math.sin(lt * 1.3 + k)}px,${A * 0.5 * Math.cos((w - FRZ) * s[1] * 1.1 + k * 2)}px) scale(${1 + 0.05 * (k + 1) * Math.sin(lt) * amp}) rotate(${6 * Math.sin(lt * 0.9 + k) * amp}deg)`;
            });

            const p = ramp(t, REW, CNV), fade = 1 - ramp(t, BST + 0.1, T - 0.1);
            strips.forEach((st, i) => {
                if (t < REW) { st.style.opacity = 0; return; }
                const d = i % 2 ? 1 : -1, a = (280 + i * 26) * Math.sin(p * Math.PI * (2 + i % 4)) * (1 - p * 0.5);
                st.style.opacity = fade;
                st.style.transform = `translate(${d * a}px,${-p * (1 - p) * 60 * ((i % 3) - 1)}px) scaleY(${1 + 0.18 * Math.sin(p * Math.PI) * (i % 2 ? 1 : -1)})`;
                st.style.filter = p < 1 ? `hue-rotate(${i * 40 + p * 300}deg) saturate(1.8) brightness(${1 + 0.3 * Math.sin(p * 20 + i)})` : 'saturate(.5)';
            });

            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = 'rgba(0,0,0,.28)';
            ctx.fillRect(0, 0, W, H);
            ctx.globalCompositeOperation = 'lighter';

            const ta = ramp(t, 0.3, 0.8) * (1 - ramp(t, CNV, BST));
            if (ta > 0) {
                trails.forEach(l => {
                    const x = (((l.off + w * l.sp * 2) % (W + 400)) + W + 400) % (W + 400) - 200;
                    const dir = l.sp > 0 ? -1 : 1;
                    const g = ctx.createLinearGradient(x, 0, x + dir * l.len, 0);
                    g.addColorStop(0, `rgba(${l.c},${l.a * ta})`);
                    g.addColorStop(1, `rgba(${l.c},0)`);
                    ctx.strokeStyle = g;
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(x, l.y);
                    ctx.lineTo(x + dir * l.len, l.y);
                    ctx.stroke();
                });
            }

            if (t > REW && t < CNV) {
                const y = H * (1 - p);
                const g = ctx.createLinearGradient(0, y - 60, 0, y + 10);
                g.addColorStop(0, 'rgba(143,216,255,0)');
                g.addColorStop(1, 'rgba(180,160,255,.55)');
                ctx.fillStyle = g;
                ctx.fillRect(0, y - 60, W, 70);
            }

            clock(t);
            rewindFX(t);

            shards.forEach(s => {
                if (t < s.sp) return;
                let x, y, al = Math.min(1, (t - s.sp) * 4), sc = 1;
                if (t < CNV) {
                    [x, y] = pos(s, w);
                } else if (t < BST) {
                    if (!s.cp) s.cp = pos(s, WC);
                    const e = Math.pow(ramp(t, CNV, BST), 3);
                    x = s.cp[0] + (cx - s.cp[0]) * e;
                    y = s.cp[1] + (cy - s.cp[1]) * e;
                    sc = 1 - 0.4 * e;
                } else {
                    const u = t - BST, d = s.bs * (1 - Math.exp(-4.5 * u));
                    x = cx + Math.cos(s.ang) * d;
                    y = cy + Math.sin(s.ang) * d;
                    al = 1 - ramp(t, BST + 0.25, T - 0.1);
                    sc = 1 + u * 0.8;
                }
                drawShard(s, x, y, t < CNV ? w : WC, al, sc);
            });

            if (t >= CNV && t < BST) {
                const e = ramp(t, CNV, BST), r = 40 * (1 - e) + 8;
                const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 3);
                g.addColorStop(0, `rgba(255,255,255,${0.9 * e})`);
                g.addColorStop(1, 'rgba(120,100,255,0)');
                ctx.fillStyle = g;
                ctx.fillRect(cx - r * 3, cy - r * 3, r * 6, r * 6);
            }
            if (t >= BST) {
                const u = t - BST, r = u * Math.max(W, H) * 1.1;
                burstFX(u, r);
                ctx.strokeStyle = `rgba(200,225,255,${Math.max(0, 0.9 - u * 1.6)})`;
                ctx.lineWidth = 6 * (1 - ramp(u, 0, 0.6)) + 1;
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, 6.283);
                ctx.stroke();
                ctx.fillStyle = `rgba(235,240,255,${Math.max(0, 0.75 - u * 3.2)})`;
                ctx.fillRect(0, 0, W, H);
            }

            ctx.globalCompositeOperation = 'source-over';
            rafId = requestAnimationFrame(frame);
        }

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

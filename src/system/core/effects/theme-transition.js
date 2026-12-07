// ═══════════════════════════════════════════════════════════════
//  ダーク／ホワイトを 切りかえるときの 画面全体の アニメーション ★ 見た目は theme-transition.css
//    1. 押した場所から、新しい モードの 色の 円が 画面いっぱいに 広がる（0.46 秒）
//       まん中に 太陽（ホワイト）／月（ダーク）の 線の アイコンと「ホワイトモード」「ダークモード」の 文字が くるっと 出る
//    2. 画面が おおわれたら モードを 切りかえて（apply）、全部が 切りかわりおわるまで 少し 待ってから（HOLD_MS）、
//       円は ふわっと 消える（0.38 秒）→ 新しい モードの 画面が 見える
//       おおっている あいだは、本体と アプリの 窓の 色が じわっと 変わる 動き（CSS の transition）を 止める
//       （止めないと、円が 消えはじめたときに まだ 色が 変わる とちゅうの 部分が チカッと 見える）
//  ・押した場所が わからない とき（ショートカット Ctrl+Shift+D など）は 画面の まん中から 広がる
//  ・設定の「アニメーションを減らす」が オン（または PC の 設定で 動きを 減らしている）ときは、すぐ 切りかえる
//  ・アプリの 窓（iframe）の中で 押した場所は、core/frame/bridge.js が notePoint で 教えてくれる
//  使っているところ：core/App.jsx（設定の テーマが 変わったとき）
// ═══════════════════════════════════════════════════════════════
import "./theme-transition.css";

const GROW_MS = 460;   // 円が 広がる 時間（css の transition と 同じ）
const FADE_MS = 380;   // 円が 消える 時間（css と 同じ）
const HOLD_MS = 200;   // 切りかえてから 円を 消しはじめるまで 待つ 時間（画面・アプリ・グラフが 切りかわりおわるのを 待つ）

let lastPoint = null;  // 最後に 押した 場所 { x, y, at }（画面ぜんたいの 座標）
let running = null;    // 動いている アニメーション { el, timers, apply }

/** 押した場所を 覚える（アプリの 窓の 中で 押したときは bridge.js から 呼ばれる） */
export function notePoint(x, y) { lastPoint = { x, y, at: Date.now() }; }
window.addEventListener("pointerdown", (e) => notePoint(e.clientX, e.clientY), true);

// 線の アイコン（絵文字は 使わない）
const SUN = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>`;
const MOON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z"/><path class="tw-star" d="M17 3.5v2.6M15.7 4.8h2.6"/></svg>`;

const reduced = () =>
  document.documentElement.classList.contains("reduce-motion") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// ───── 色が じわっと 変わる 動き（transition）を 止める・もどす（本体と、アプリの 窓 ぜんぶ） ─────
const FREEZE_CSS = "html, body, body > :not(.theme-wipe), body > :not(.theme-wipe) *, *::before, *::after { transition: none !important; }";
/** 本体と、開いている 窓（iframe）の 文書 */
function allDocs() {
  const docs = [document];
  for (const f of document.querySelectorAll("iframe")) {
    try { if (f.contentDocument) docs.push(f.contentDocument); } catch { /* 外の サイトの 窓は さわれない */ }
  }
  return docs;
}
function freeze() {
  for (const doc of allDocs()) {
    if (doc.getElementById("theme-freeze")) continue;
    const st = doc.createElement("style");
    st.id = "theme-freeze";
    st.textContent = FREEZE_CSS;
    (doc.head ?? doc.documentElement)?.appendChild(st);
  }
}
function unfreeze() {
  for (const doc of allDocs()) doc.getElementById("theme-freeze")?.remove();
}
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** 動いている アニメーションを すぐ 終わらせる（続けて 切りかえたとき） */
function finish() {
  if (!running) return;
  const { el, timers, apply, applied } = running;
  running.cancelled = true;
  timers.forEach(clearTimeout);
  if (!applied) apply();
  unfreeze();
  el.remove();
  running = null;
}

/** next（"light" ／ "dark"）に 切りかえる アニメーション。apply … 本当に モードを 切りかえる 関数（画面が おおわれたときに 呼ぶ） */
export function playThemeTransition(next, apply) {
  finish();
  if (reduced()) { apply(); return; }

  // 広がりはじめる 場所：1.5 秒 以内に 押した 場所。なければ まん中
  const w = window.innerWidth, h = window.innerHeight;
  const p = lastPoint && Date.now() - lastPoint.at < 1500 ? lastPoint : { x: w / 2, y: h / 2 };
  const r = Math.ceil(Math.hypot(Math.max(p.x, w - p.x), Math.max(p.y, h - p.y))) + 2;   // いちばん 遠い すみまで

  const el = document.createElement("div");
  el.className = `theme-wipe to-${next}`;
  el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--x", `${p.x}px`);
  el.style.setProperty("--y", `${p.y}px`);
  el.style.setProperty("--r", `${r}px`);
  el.innerHTML = `<div class="tw-badge"><span class="tw-icon">${next === "dark" ? MOON : SUN}</span><b>${next === "dark" ? "ダークモード" : "ホワイトモード"}</b></div>`;
  document.body.appendChild(el);

  const job = { el, timers: [], apply, applied: false };
  running = job;
  void el.offsetWidth;   // 円の 大きさ 0 を いったん かかせてから 広げる
  el.classList.add("is-grow");
  job.timers.push(setTimeout(async () => {
    freeze();                                 // 色が じわっと 変わる 動きを 止めて
    job.applied = true;
    apply();                                  // 画面が おおわれたので、ここで 切りかえる（うしろで 色が かわる）
    await nextFrame(); await nextFrame();     // 画面が かきかわるのを 待つ
    await new Promise((resolve) => { job.timers.push(setTimeout(resolve, HOLD_MS)); });
    if (job.cancelled) return;
    unfreeze();
    await nextFrame();
    if (job.cancelled) return;
    el.classList.add("is-fade");              // 全部 切りかわったので、円を ふわっと 消す
    job.timers.push(setTimeout(() => { el.remove(); if (running === job) running = null; }, FADE_MS + 40));
  }, GROW_MS + 60));
}

// ═══════════════════════════════════════════════════════════════
//  公園（広場の 景色と もの）：街なみ・木のならび・地面・街灯・ベンチ・噴水・遊具 など
//  平らな イラストの ふんいき（線なし・明るい色）。どれも SVG で かいている（画像は使わない）
//
//  使い方（ホームの js/main.js）
//    drawBackdrop(入れる場所, { fence })        … 奥の 街なみ と 木のならび（fence: true で 赤い さく）
//    drawGround(入れる場所, "fountain")          … 地面（"fountain" 噴水の公園 ／ "square" 石だたみの広場 ／ "playground" 遊具の公園）
//    const props = drawProps(入れる場所, [        … もの を置く（置いたものの 要素の ならびを 返す）
//      { kind: "lamp", x: 30, y: 40, h: 22 },    … kind … もの の 名前（下の PROPS）
//    ]);                                          　 x … まん中の 左右（広場の はばの %）、y … 足もとの 高さ（下から %）
//                                                　 h … 高さ（広場の 高さの %）、flip … 左右反対、z … 重なりの 順番、id … 要素の id
//    噴水・プールは、ふちの 楕円に .pk-rim が ついている（フレンドが よけて歩くのに使う：js/plaza.js）
//    const birds = mountPigeons(入れる場所, [{ x, y, h }, …])
//                                                … ハト（空から 飛んできて 止まる。つんつん ついばみながら、ときどき とことこ 歩く。
//                                                　 押すと みんな 飛びちって、しばらくすると 1 羽ずつ もどってくる）
//                                                　 birds.destroy() … 片づける
//    const owl = mountOwl(入れる場所, 木の要素)   … フクロウ（夜に 飛んできて 木に とまる。まばたき・首を かしげる。
//                                                　 押すと「ホー」。owl.setNight(true ／ false) で 来る ／ 帰る）
//  見た目と 動き（水が流れる・ハトが つつく・ブランコが ゆれる・夜は 街灯と ビルの まどが 光る など）は park.css
//  時間帯（外がわの data-time）で 色が 変わる。夜（data-time="night"）と ダークモード（data-theme="dark"）では
//  街灯と ビルの まど（いくつか）が 光る。設定の「アニメーションを減らす」では 動かない
// ═══════════════════════════════════════════════════════════════
import "./park.css";

// ───────── 奥の 街なみ（ビル）と 木のならび ─────────
/** ビル 1 つ [左, 上, はば] と、まどの ならび（ビルの 下は 300 まで）。lit … 夜に 光る まど（4 つに 1〜2 こ）を ここに ためる */
function building(x, top, w, cls, lit) {
  let windows = "";
  for (let y = top + 10; y < 290; y += 16) {
    for (let i = x + 6; i < x + w - 8; i += 12) {
      const win = `M${i} ${y}h6v8h-6z`;
      windows += win;
      if ((i * 7 + y * 13 + x) % 10 < 4) lit.push(win);   // ばらばらに 見えるように（毎回 同じ まど）
    }
  }
  return `<rect class="${cls}" x="${x}" y="${top}" width="${w}" height="${300 - top}"/><path class="pk-win" d="${windows}"/>`;
}
const SKYLINE_BACK = [[20, 120, 70], [150, 60, 60], [230, 140, 90], [380, 90, 70], [520, 40, 80], [690, 110, 60], [800, 70, 90], [960, 130, 70], [1080, 50, 80]];
const SKYLINE_FRONT = [[80, 150, 60], [290, 110, 80], [450, 170, 60], [600, 100, 75], [740, 160, 50], [880, 120, 70], [1020, 170, 60], [1140, 140, 50]];

/** 奥の 街なみ と 木のならび（fence … 木の前に 赤い さく） */
export function drawBackdrop(el, { fence = false } = {}) {
  const trees = [];
  for (let i = 0; i < 16; i++) {
    const x = 20 + i * 78 + (i % 3) * 9, r = 34 + ((i * 37) % 3) * 8, y = 112 - r * 0.5 - (i % 2) * 8;
    trees.push(`<g class="pk-bgtree"><rect class="pk-trunk" x="${x - 4}" y="${y}" width="8" height="${150 - y}"/><circle class="pk-leaf" cx="${x}" cy="${y}" r="${r}"/><circle class="pk-leaf-2" cx="${x + r * 0.35}" cy="${y + r * 0.3}" r="${r * 0.62}"/></g>`);
  }
  const posts = Array.from({ length: 41 }, (_, i) => `M${i * 30} 112v34`).join("");
  const lit = [];   // 夜に 光る まど
  const back = SKYLINE_BACK.map(([x, t, w]) => building(x, t, w, "pk-bld-back", lit)).join("");
  const front = SKYLINE_FRONT.map(([x, t, w]) => building(x, t, w, "pk-bld", lit)).join("");
  // 光る まどは 別の 重ね（.pk-lights）：夜・ダークモードで 景色を 暗くしても、まどの あかりは 暗くしない（park.css）
  el.innerHTML = `
    <svg class="pk-skyline" viewBox="0 0 1200 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${back}${front}</svg>
    <svg class="pk-skyline pk-lights" viewBox="0 0 1200 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path class="pk-win-lit" d="${lit.join("")}"/>
    </svg>
    <svg class="pk-treeline" viewBox="0 0 1200 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      ${trees.join("")}
      ${fence ? `<path class="pk-fence-rail" d="M0 112h1200M0 124h1200"/><path class="pk-fence-post" d="${posts}"/>` : ""}
      <path class="pk-hedge" d="M0 160V132c40-18 80-18 120 0s80-18 120 0 80-18 120 0 80-18 120 0 80-18 120 0 80-18 120 0 80-18 120 0 80-18 120 0 80-18 120 0 80-18 120 0V160z"/>
    </svg>`;
}

// ───────── 地面 ─────────
/** 石だたみの つぶつぶ（ばらばらの 小さい だ円） */
function speckles(n, area) {
  let d = "";
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let i = 0; i < n; i++) {
    const x = area.x + rnd() * area.w, y = area.y + rnd() * area.h, r = 2 + rnd() * 5;
    d += `M${x - r} ${y}a${r} ${r * 0.45} 0 1 0 ${r * 2} 0a${r} ${r * 0.45} 0 1 0 ${-r * 2} 0z`;
  }
  return d;
}
const GROUNDS = {
  // 噴水の公園：芝生 ＋ 奥の 横の 道 ＋ まん中の まるい 広場 ＋ 手前へ のびる 道
  fountain: `
    <rect class="pk-grass" width="1000" height="450"/>
    <path class="pk-grass-2" d="M0 0h1000v40H0z"/>
    <path class="pk-path" d="M-20 40C300 30 700 30 1020 40V98C700 90 300 90-20 98z"/>
    <ellipse class="pk-path-edge" cx="500" cy="300" rx="352" ry="132"/>
    <ellipse class="pk-path" cx="500" cy="300" rx="340" ry="124"/>
    <path class="pk-path" d="M430 90h140l40 120H390zM380 380h240l90 70H290z"/>
    <path class="pk-path-line" d="M-20 98C300 90 700 90 1020 98"/>`,
  // 石だたみの広場：奥に 芝生の 帯と ふち石、手前いっぱいに 石だたみ
  square: `
    <rect class="pk-grass" width="1000" height="450"/>
    <path class="pk-curb" d="M-20 36H1020V58H-20z"/>
    <path class="pk-stone" d="M-20 56H1020V450H-20z"/>
    <path class="pk-stone-dot" d="${speckles(160, { x: 0, y: 70, w: 1000, h: 380 })}"/>
    <path class="pk-stone-light" d="${speckles(60, { x: 0, y: 70, w: 1000, h: 380 })}"/>`,
  // 遊具の公園：芝生 ＋ くねくねの 砂の道 ＋ まん中の 砂場（プールの まわり）
  playground: `
    <rect class="pk-grass" width="1000" height="450"/>
    <path class="pk-grass-2" d="M0 0h1000v30H0z"/>
    <path class="pk-sand" d="M-20 70C220 40 420 110 640 80S900 40 1020 60V108C900 92 760 120 640 128S240 96-20 120z"/>
    <ellipse class="pk-sand" cx="500" cy="318" rx="250" ry="88"/>
    <path class="pk-sand" d="M460 120h80l20 120h-120z"/>
    <path class="pk-step" d="M120 300a26 10 0 1 0 52 0a26 10 0 1 0-52 0M200 340a26 10 0 1 0 52 0a26 10 0 1 0-52 0M800 310a26 10 0 1 0 52 0a26 10 0 1 0-52 0M860 360a26 10 0 1 0 52 0a26 10 0 1 0-52 0"/>`,
};
/** 地面（kind … "fountain" ／ "square" ／ "playground"） */
export function drawGround(el, kind) {
  el.innerHTML = `<svg class="pk-ground-svg is-${kind}" viewBox="0 0 1000 450" preserveAspectRatio="none" aria-hidden="true">${GROUNDS[kind]}</svg>`;
}

// ───────── もの ─────────
/** もの の 絵（viewBox と 中身）。高さは 置くときに 決める（はばは 絵の わり合いで 決まる） */
export const PROPS = {
  // 街灯（夜は 光る）
  lamp: ["0 0 40 150", `
    <ellipse class="pk-glow-floor" cx="20" cy="149" rx="34" ry="7"/>
    <circle class="pk-glow" cx="20" cy="22" r="20"/>
    <path class="pk-iron" d="M18 40h4v100h-4z"/><path class="pk-iron" d="M12 150l3-12h10l3 12z"/>
    <path class="pk-iron" d="M10 14L20 4l10 10z"/><path class="pk-lamp-glass" d="M12 14h16l-2 20H14z"/><path class="pk-iron" d="M12 34h16v6H12z"/>`],
  // ベンチ（前から見た形。木の板 ＋ 黒い 鉄の 足）
  bench: ["0 0 130 70", `
    <path class="pk-iron" d="M10 18h6v52h-6zM114 18h6v52h-6zM8 40h18v4H8zM104 40h18v4h-18z"/>
    <rect class="pk-wood" x="6" y="8" width="118" height="8" rx="2"/><rect class="pk-wood" x="6" y="19" width="118" height="8" rx="2"/>
    <rect class="pk-wood-2" x="4" y="38" width="122" height="9" rx="2"/>
    <path class="pk-iron" d="M20 47h4v22h-4zM106 47h4v22h-4z"/>`],
  // しげみ（黄色い 花つき）
  bush: ["0 0 120 70", `
    <path class="pk-leaf" d="M8 70c-10-22 6-40 26-34 4-20 30-26 42-10 16-12 40 2 34 22 14 4 14 18 6 22z"/>
    <path class="pk-leaf-2" d="M30 70c-4-14 8-24 22-20 8-12 30-10 34 4 12 0 16 10 12 16z"/>
    <path class="pk-flower" d="M28 40a3 3 0 1 0 .1 0M54 30a3 3 0 1 0 .1 0M80 38a3 3 0 1 0 .1 0M44 52a3 3 0 1 0 .1 0M70 56a3 3 0 1 0 .1 0M96 50a3 3 0 1 0 .1 0"/>`],
  // 丸い木
  tree: ["0 0 140 180", `
    <path class="pk-trunk" d="M64 180l2-70-18-22 6-4 15 16 2-30h8l1 40 16-14 5 5-21 22 2 57z"/>
    <circle class="pk-leaf" cx="70" cy="62" r="52"/><circle class="pk-leaf" cx="34" cy="84" r="30"/><circle class="pk-leaf" cx="106" cy="82" r="32"/>
    <circle class="pk-leaf-2" cx="86" cy="80" r="30"/><circle class="pk-leaf-hi" cx="52" cy="44" r="16"/>`],
  // 細い 木（すっと 高い）
  pine: ["0 0 50 150", `<path class="pk-trunk" d="M22 150V110h6v40z"/><ellipse class="pk-leaf" cx="25" cy="62" rx="22" ry="58"/><ellipse class="pk-leaf-2" cx="31" cy="72" rx="12" ry="44"/>`],
  // ごみばこ
  bin: ["0 0 30 40", `<path class="pk-bin" d="M4 8h22l-2 32H6z"/><path class="pk-iron" d="M2 4h26v6H2z"/>`],
  // 噴水（2 だん。水が 流れる）。.pk-rim … 池の ふち（フレンドが よける）
  fountain: ["0 0 240 180", `
    <ellipse class="pk-rim pk-stone-w" cx="120" cy="140" rx="112" ry="30"/>
    <path class="pk-stone-w2" d="M8 140v14c0 17 50 26 112 26s112-9 112-26v-14c0 17-50 30-112 30S8 157 8 140z"/>
    <ellipse class="pk-water" cx="120" cy="140" rx="100" ry="23"/>
    <path class="pk-ripple" d="M64 142c20 6 92 6 112 0M84 134c14 4 58 4 72 0"/>
    <path class="pk-stone-w" d="M110 72h20l6 66h-32z"/>
    <path class="pk-fall" d="M62 92c-8 14-12 30-14 46M178 92c8 14 12 30 14 46M80 96c-4 12-6 26-6 40M160 96c4 12 6 26 6 40"/>
    <ellipse class="pk-stone-w" cx="120" cy="90" rx="62" ry="13"/><path class="pk-stone-w2" d="M58 90c6 16 118 16 124 0l-10 14c-20 8-84 8-104 0z"/>
    <ellipse class="pk-water" cx="120" cy="89" rx="54" ry="9"/>
    <path class="pk-fall" d="M96 50c-6 12-10 26-10 38M144 50c6 12 10 26 10 38"/>
    <path class="pk-stone-w" d="M114 30h12l3 22h-18z"/>
    <ellipse class="pk-stone-w" cx="120" cy="50" rx="30" ry="7"/><ellipse class="pk-water" cx="120" cy="49" rx="25" ry="4.5"/>
    <path class="pk-jet" d="M120 30c0-14 0-20 0-24"/><circle class="pk-stone-w" cx="120" cy="28" r="5"/>`],
  // ハト（右向き。.pk-pg-all … 体ぜんたい（前に かたむく）、.pk-pigeon-head … 首と 頭（いっしょに 動いて 地面を つつく）、
  //       .pk-pg-fly … 飛ぶときの 広げた羽）
  pigeon: ["0 0 44 34", `
    <path class="pk-leg pk-pg-legs" d="M15 27v6M21 27v6M13 33h4M19 33h4"/>
    <g class="pk-pg-all">
    <g class="pk-pg-fly"><path class="pk-bird-2" d="M12 18C9 6 17-1 26 1c-4 6-6 12-8 18z"/></g>
    <path class="pk-bird-2" d="M1 19l10-3 2 8z"/>
    <ellipse class="pk-bird" cx="18" cy="21" rx="12" ry="7.5"/>
    <g class="pk-pigeon-head">
      <path class="pk-bird" d="M19 22c1-7 5-12 11-14l4 4c-4 2-6 6-6 10z"/>
      <path class="pk-bird-neck" d="M23 17c2-4 5-6 8-7l1.5 2.5c-3 1-5 3-6 6z"/>
      <circle class="pk-bird" cx="32" cy="8" r="5"/><circle class="pk-eye" cx="33.3" cy="7" r="1.1"/><path class="pk-beak" d="M36.4 7.4l4.2 1.3-4.2 1.3z"/>
    </g>
    <path class="pk-bird-2 pk-pg-wing" d="M7 18c6-5 16-5 21 1-6 5-15 5-21-1z"/>
    <g class="pk-pg-fly"><path class="pk-bird" d="M13 19c4-13 16-18 25-13-6 3-10 8-14 14z"/></g>
    </g>`],
  // ブランコ（2 つ。ゆれる）
  swing: ["0 0 170 130", `
    <path class="pk-blue" d="M8 130L30 10h6L18 130zM162 130L140 10h-6l18 120zM26 8h118v8H26z"/>
    <g class="pk-swing-a"><path class="pk-chain" d="M60 16v84M84 16v84"/><rect class="pk-red" x="54" y="98" width="36" height="7" rx="2"/></g>
    <g class="pk-swing-b"><path class="pk-chain" d="M96 16v84M120 16v84"/><rect class="pk-yellow" x="90" y="98" width="36" height="7" rx="2"/></g>`],
  // すべり台（はしご ＋ 台 ＋ すべるところ）
  slide: ["0 0 170 130", `
    <path class="pk-blue" d="M30 130V40h6v90zM62 130V40h6v90zM30 40h38v6H30zM34 62h30v4H34zM34 84h30v4H34zM34 106h30v4H34z"/>
    <path class="pk-red" d="M24 30h50l-25-22z"/><path class="pk-yellow" d="M68 44h10c30 0 40 70 82 70v12c-50 0-56-70-92-70z"/>
    <path class="pk-blue" d="M150 116h6v14h-6z"/>`],
  // シーソー（ゆれる）
  seesaw: ["0 0 160 60", `
    <path class="pk-blue" d="M68 60l12-26 12 26z"/>
    <g class="pk-seesaw-bar"><rect class="pk-red" x="6" y="28" width="148" height="7" rx="3"/><path class="pk-iron" d="M20 18h4v10h-4zM136 18h4v10h-4z"/><path class="pk-yellow" d="M10 22h24v6H10zM126 22h24v6h-24z"/></g>`],
  // パラソル（赤い かさ ＋ 小さな テーブル）
  parasol: ["0 0 120 130", `
    <path class="pk-iron" d="M58 30h4v100h-4z"/><path class="pk-red" d="M4 44L60 8l56 36z"/><path class="pk-red-2" d="M4 44c18-6 38-6 56 0 18-6 38-6 56 0L60 8z" opacity=".55"/>
    <path class="pk-wood" d="M36 96h48v6H36z"/><path class="pk-iron" d="M44 102h4v28h-4zM72 102h4v28h-4z"/>`],
  // まるい プール（ふちは オレンジ。水が ふき出す）。.pk-rim … ふち（フレンドが よける）
  pool: ["0 0 240 100", `
    <ellipse class="pk-rim pk-pool-top" cx="120" cy="52" rx="112" ry="30"/>
    <path class="pk-pool-side" d="M8 52v14c0 17 50 30 112 30s112-13 112-30V52c0 17-50 30-112 30S8 69 8 52z"/>
    <ellipse class="pk-water" cx="120" cy="52" rx="96" ry="22"/>
    <path class="pk-ripple" d="M70 56c18 5 82 5 100 0"/>
    <path class="pk-spray" d="M120 50c-10-30-24-40-36-36M120 50c10-30 24-40 36-36M120 50c-2-30 0-44 0-46"/>
    <path class="pk-boat" d="M144 58h18l-4 5h-10zM152 48v10l7-2z"/>`],
};

/** もの を置く（list … [{ kind, x, y, h, flip, z, id }]）。置いた 要素の ならびを 返す */
export function drawProps(el, list) {
  return list.map(({ kind, x, y, h, flip = false, z = 1, id = "" }) => {
    const [vb, body] = PROPS[kind];
    const div = document.createElement("div");
    div.className = `pk-prop pk-${kind}`;
    if (id) div.id = id;
    div.style.cssText = `--x:${x};--y:${y};--h:${h};z-index:${z}`;
    div.setAttribute("aria-hidden", "true");
    div.innerHTML = `<svg viewBox="${vb}"${flip ? ' class="is-flip"' : ""}>${body}</svg>`;
    el.append(div);
    return div;
  });
}

// ───────── ハト（飛んできて 止まる・つつく・押すと 飛びちる） ─────────
const rnd = (a, b) => a + Math.random() * (b - a);
const calm = () => document.documentElement.classList.contains("reduce-motion");
/** ハトを 置く（spots … [{ x, y, h }]。x・y・h は drawProps と同じ）。
 *  はじめは 1 羽ずつ 空から 飛んできて、羽を たたんで 止まる。どれかを 押すと みんな 飛びちって、
 *  RETURN_MIN〜RETURN_MAX ミリ秒 たつと 1 羽ずつ もどってくる。「アニメーションを減らす」では 飛ばない */
const RETURN_MIN = 15000, RETURN_MAX = 35000;
export function mountPigeons(el, spots) {
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };
  const birds = spots.map((spot, i) => {
    const [b] = drawProps(el, [{ kind: "pigeon", z: 6, ...spot }]);
    b.classList.add("is-bird");
    b.removeAttribute("aria-hidden");
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", "ハト（押すと 飛んでいく）");
    b.title = "ハト";
    b.style.setProperty("--pg-delay", `${-i * 1.4}s`);   // つつく タイミングを 1 羽ずつ ずらす
    b.addEventListener("click", scatter);
    return { el: b, svg: b.querySelector("svg"), away: true, anim: null, wx: 0, wy: 0, walkT: 0 };
  });
  /** 向き（右へ 進むなら 右向き） */
  const face = (bird, right) => bird.svg.classList.toggle("is-flip", !right);
  /** 今の 場所（置いた場所から どれだけ 歩いたか：wx・wy px）の translate */
  const at = (bird, dx = 0, dy = 0) => `calc(-50% + ${(bird.wx + dx).toFixed(1)}px) ${(bird.wy + dy).toFixed(1)}px`;
  /** ときどき 少し 歩く（置いた場所の まわり。歩くときは 首を 前後に ふる） */
  function stroll(bird) {
    clearTimeout(bird.walkT);
    bird.walkT = setTimeout(() => {
      if (bird.away || calm() || bird.el.classList.contains("is-flying")) return;
      const wx = rnd(-46, 46), wy = rnd(-12, 10), dist = Math.hypot(wx - bird.wx, wy - bird.wy);
      if (dist > 6) {
        const ms = Math.max(500, (dist / 28) * 1000);   // 1 秒に 28px くらい
        face(bird, wx > bird.wx);
        bird.wx = wx; bird.wy = wy;
        bird.el.classList.add("is-walking");
        bird.el.style.transition = `translate ${ms}ms linear`;
        bird.el.style.translate = at(bird);
        bird.walkT = setTimeout(() => { bird.el.classList.remove("is-walking"); bird.el.style.transition = ""; stroll(bird); }, ms);
        return;
      }
      stroll(bird);
    }, rnd(2500, 6500));
  }
  /** 空から 飛んできて、羽を たたんで 止まる（置いた場所に もどる） */
  function flyIn(bird) {
    if (!bird.away) return;
    bird.away = false;
    bird.wx = 0; bird.wy = 0;
    bird.el.style.translate = ""; bird.el.style.transition = "";
    bird.el.style.visibility = "";
    if (calm()) return;
    const fromRight = Math.random() < 0.5;
    const dx = (fromRight ? 1 : -1) * rnd(260, 520), dy = -rnd(220, 380);
    face(bird, !fromRight);
    bird.el.classList.add("is-flying");
    bird.anim?.cancel();
    bird.anim = bird.el.animate([
      { translate: `calc(-50% + ${dx}px) ${dy}px`, rotate: "-8deg" },
      { translate: `calc(-50% + ${dx * 0.35}px) ${dy * 0.25 - 18}px`, rotate: "-4deg", offset: 0.6 },
      { translate: `calc(-50% + ${dx * 0.06}px) -10px`, rotate: "0deg", offset: 0.88 },
      { translate: "-50% 0", rotate: "0deg" },
    ], { duration: rnd(1800, 2600), easing: "cubic-bezier(.2, .6, .35, 1)" });
    bird.anim.onfinish = () => {
      bird.el.classList.remove("is-flying");
      bird.el.classList.add("is-landing");   // 足が ついて ぽよん、羽を たたむ
      later(() => bird.el.classList.remove("is-landing"), 450);
      stroll(bird);   // ついばみながら、ときどき 歩く
    };
  }
  /** 押した：みんな ばらばらの 向きへ 飛びちる → しばらくして 1 羽ずつ もどってくる */
  function scatter() {
    if (calm()) return;
    const left = birds.filter((b) => !b.away);
    if (!left.length) return;
    left.forEach((bird, i) => {
      bird.away = true;
      clearTimeout(bird.walkT);
      bird.el.classList.remove("is-walking"); bird.el.style.transition = "";
      const right = Math.random() < 0.5;
      const dx = (right ? 1 : -1) * rnd(320, 640), dy = -rnd(300, 460);
      face(bird, right);
      bird.el.classList.remove("is-landing");
      bird.el.classList.add("is-flying");
      bird.anim?.cancel();
      bird.anim = bird.el.animate([
        { translate: at(bird), rotate: "0deg" },
        { translate: at(bird, dx * 0.08, -16), rotate: "-12deg", offset: 0.15 },
        { translate: at(bird, dx, dy), rotate: "-6deg" },
      ], { duration: rnd(1100, 1600), delay: i * rnd(40, 140), easing: "cubic-bezier(.4, 0, .8, .6)", fill: "forwards" });
      bird.anim.onfinish = () => { bird.el.style.visibility = "hidden"; bird.anim.cancel(); bird.el.classList.remove("is-flying"); };
      later(() => flyIn(bird), rnd(RETURN_MIN, RETURN_MAX) + i * 2500);
    });
  }
  // はじめ：1 羽ずつ 飛んでくる
  birds.forEach((bird, i) => {
    if (calm()) { bird.away = false; return; }
    bird.el.style.visibility = "hidden";
    later(() => flyIn(bird), 900 + i * rnd(900, 1500));
  });
  return {
    scatter,
    destroy() { timers.forEach(clearTimeout); birds.forEach((b) => { clearTimeout(b.walkT); b.anim?.cancel(); b.el.remove(); }); },
  };
}

// ───────── フクロウ（夜に 飛んできて 木に とまる） ─────────
//  スタッピーとは 別の、小さな 平らな イラストの フクロウ。木の 要素（drawProps が 返した 丸い木 ／ 細い木）に とまる
//    owl.setNight(true)  … 画面の 外から 飛んできて、枝に とまる（とまったら まばたき・ときどき 首を かしげる）
//    owl.setNight(false) … 飛んでいって 見えなくなる
//    押すと「ホー ホー」の ふきだしを 出して、羽を ばたつかせる
//  とまる 場所：木の 形ごとに、木の 箱の 中の 位置（x：左から、y：下から、h：木の 高さに 対する 大きさ。どれも 0〜1）
const OWL_SPOTS = {
  tree: { x: 0.25, y: 0.66, h: 0.2 },        // 丸い木：広場の まん中がわの 葉っぱの 上（右はしの 木なら 左がわ、左はしの 木なら 右がわ）
  pine: { x: 0.5, y: 0.9, h: 0.26 },         // 細い木：てっぺん
};
const OWL_SVG = `<svg viewBox="0 0 60 66" aria-hidden="true">
  <g class="pk-owl-wings-open">
    <path class="pk-owl-wing" d="M16 30C6 20 -2 22 1 30c2 6 9 10 17 10z"/><path class="pk-owl-wing" d="M44 30c10-10 18-8 15 0-2 6-9 10-17 10z"/>
  </g>
  <g class="pk-owl-all">
    <ellipse class="pk-owl-body" cx="30" cy="40" rx="16" ry="19"/>
    <path class="pk-owl-belly" d="M30 30c8 0 11 8 11 15s-5 13-11 13-11-6-11-13 3-15 11-15z"/>
    <path class="pk-owl-mark" d="M25 40l2.5 2 2.5-2M30 40l2.5 2 2.5-2M27.5 46l2.5 2 2.5-2"/>
    <path class="pk-owl-wing pk-owl-fold" d="M15 34c-3 8-1 17 6 21 1-9 0-16-6-21zM45 34c3 8 1 17-6 21-1-9 0-16 6-21z"/>
    <g class="pk-owl-head">
      <path class="pk-owl-body" d="M14 10l5 6h22l5-6-3 12c2 3 3 6 3 9 0 8-7 13-16 13S14 39 14 31c0-3 1-6 3-9z"/>
      <ellipse class="pk-owl-face" cx="23.5" cy="27" rx="7.5" ry="7.2"/><ellipse class="pk-owl-face" cx="36.5" cy="27" rx="7.5" ry="7.2"/>
      <circle class="pk-owl-eye" cx="23.5" cy="27" r="4.6"/><circle class="pk-owl-eye" cx="36.5" cy="27" r="4.6"/>
      <circle class="pk-owl-pupil" cx="24.2" cy="27.4" r="2.4"/><circle class="pk-owl-pupil" cx="35.8" cy="27.4" r="2.4"/>
      <circle class="pk-owl-shine" cx="25.2" cy="26" r=".9"/><circle class="pk-owl-shine" cx="36.8" cy="26" r=".9"/>
      <g class="pk-owl-lids"><ellipse class="pk-owl-lid" cx="23.5" cy="27" rx="5" ry="5"/><ellipse class="pk-owl-lid" cx="36.5" cy="27" rx="5" ry="5"/></g>
      <path class="pk-owl-beak" d="M28 31h4l-2 4.5z"/>
    </g>
    <path class="pk-owl-feet" d="M24 58v4M27 58v4M33 58v4M36 58v4"/>
  </g>
</svg>`;
export function mountOwl(el, tree) {
  const kind = tree.classList.contains("pk-pine") ? "pine" : "tree";
  const spot = OWL_SPOTS[kind];
  const owl = document.createElement("div");
  owl.className = "pk-owl";
  owl.setAttribute("role", "button");
  owl.setAttribute("aria-label", "フクロウ（押すと 鳴く）");
  owl.title = "フクロウ";
  // 木と 同じ 置き方（--x・--y・--h）から、枝の 場所を 計算する（css の calc。木の はばは 高さ × 形の 横たて比）
  const [, , vw, vh] = tree.querySelector("svg").getAttribute("viewBox").split(" ").map(Number);
  const tx = tree.style.getPropertyValue("--x"), ty = tree.style.getPropertyValue("--y"), th = tree.style.getPropertyValue("--h");
  const ox = Number(tx) > 50 ? spot.x : 1 - spot.x;   // 広場の まん中がわ（画面の 外に 出ないように）
  const place = `--tx:${tx};--ty:${ty};--th:${th};--ox:${ox - 0.5};--oy:${spot.y};--oh:${spot.h};--ar:${vw / vh}`;
  owl.style.cssText = `${place};visibility:hidden`;
  owl.innerHTML = `${OWL_SVG}<span class="pk-owl-say">ホー ホー</span>`;
  // とまる 枝（木から 広場の まん中がわへ のびる。フクロウが いないときも 木の 一部として 見える）
  const perch = document.createElement("div");
  perch.className = "pk-owl-perch";
  perch.setAttribute("aria-hidden", "true");
  perch.style.cssText = `${place};--dir:${Number(tx) > 50 ? 1 : -1}`;
  perch.innerHTML = `<svg viewBox="0 0 100 24"><path class="pk-trunk" d="M100 9C76 10 50 12 22 14 14 14.5 6 14 2 12.5 6 17 16 18.5 24 18.5 52 17 78 15 100 15z"/><path class="pk-trunk" d="M58 13.5c-6-5-12-8-19-9 4 4 8 7 12 9.5z"/><ellipse class="pk-leaf" cx="36" cy="5" rx="7" ry="4" transform="rotate(-18 36 5)"/></svg>`;
  el.append(perch, owl);

  let here = false, anim = null, timer = 0, hoot = 0;
  const flyFrom = () => ({ dx: (Math.random() < 0.5 ? -1 : 1) * (420 + Math.random() * 200), dy: -(260 + Math.random() * 120) });
  function arrive() {
    if (here) return;
    here = true;
    anim?.cancel();
    owl.style.visibility = "";
    if (calm()) return;
    const { dx, dy } = flyFrom();
    owl.classList.add("is-flying");
    owl.style.setProperty("--face", dx < 0 ? "1" : "-1");   // 飛んでくる 向きを 向く
    anim = owl.animate([
      { translate: `calc(-50% + ${dx}px) ${dy}px`, rotate: `${dx < 0 ? 8 : -8}deg` },
      { translate: `calc(-50% + ${dx * 0.35}px) ${dy * 0.25 - 30}px`, rotate: "0deg", offset: 0.6 },
      { translate: "-50% -12px", rotate: "0deg", offset: 0.9 },
      { translate: "-50% 0", rotate: "0deg" },
    ], { duration: 2400, easing: "cubic-bezier(.2, .6, .35, 1)" });
    anim.onfinish = () => {
      owl.classList.remove("is-flying");
      owl.style.removeProperty("--face");
      owl.classList.add("is-landing");
      setTimeout(() => owl.classList.remove("is-landing"), 500);
    };
  }
  function leave() {
    if (!here) return;
    here = false;
    anim?.cancel();
    if (calm()) { owl.style.visibility = "hidden"; return; }
    const { dx, dy } = flyFrom();
    owl.classList.add("is-flying");
    owl.style.setProperty("--face", dx < 0 ? "-1" : "1");
    anim = owl.animate([
      { translate: "-50% 0", rotate: "0deg" },
      { translate: `calc(-50% + ${dx * 0.1}px) -20px`, rotate: "0deg", offset: 0.15 },
      { translate: `calc(-50% + ${dx}px) ${dy}px`, rotate: `${dx < 0 ? -8 : 8}deg` },
    ], { duration: 1800, easing: "cubic-bezier(.4, 0, .8, .6)", fill: "forwards" });
    anim.onfinish = () => { owl.style.visibility = "hidden"; owl.classList.remove("is-flying"); owl.style.removeProperty("--face"); anim.cancel(); };
  }
  // 押したとき：「ホー ホー」と 鳴いて、羽を ばたつかせる
  owl.addEventListener("click", () => {
    if (!here || owl.classList.contains("is-flying")) return;
    owl.classList.remove("is-hoot");
    void owl.offsetWidth;
    owl.classList.add("is-hoot");
    clearTimeout(hoot);
    hoot = setTimeout(() => owl.classList.remove("is-hoot"), 1800);
  });
  return {
    /** 夜か（true：飛んでくる ／ false：帰る）。少し 待ってから 動く（切りかえの アニメーションが おわってから 見えるように） */
    setNight(on) { clearTimeout(timer); timer = setTimeout(() => (on ? arrive() : leave()), on ? 900 : 300); },
    destroy() { clearTimeout(timer); clearTimeout(hoot); anim?.cancel(); owl.remove(); },
  };
}

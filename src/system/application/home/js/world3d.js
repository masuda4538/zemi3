// ═══════════════════════════════════════════════════════════════
//  ホーム：3D の「お気に入りの広場」（自分の 人形で 歩ける） ★ 自由に書きかえてよい
//    3D は three.js（npm の 部品。package.json の three）で かく。ネットは 使わない
//    WebGL が 使えない PC では mountWorld3D が null を 返す → 今までの 2D の 広場の まま
//
//  広場の 中
//    ・噴水の 公園：まん中に 噴水、まるい 石だたみ、奥に 横の 道（ベンチ・街灯・ごみばこ）、赤い さく、木、しげみ、
//                   遠くに 街なみと 丘。空の 色は 時間帯（朝・昼・夕方・夜）。夜か ダークモードは 街灯と まどが 光る
//    ・奥の まん中に 掲示板（今週の 勉強時間ランキング。押すと 全員の 順位）
//    ・左右の はしに 門 … 右の 門 → フレンドの広場、左の 門 → おすすめの広場（歩いて 入ると 行ける）
//    ・自分 … 人形（丸い 頭 ＋ 体。色は 青）。頭の 上に 名前。スタッピーが あとを ついてくる（押すと よろこぶ）
//    ・お気に入りの フレンド … 広場を 歩く。近づくと 立ち止まって こちらを 向き、カード（名前・オンライン・アチーブ・☆・くわしく・チャット）が 出る
//                              まだ 見ていない チャットが ある 人は 頭の 上に 吹き出し（押すと チャット）
//  動かし方
//    W・↑ 前へ ／ S・↓ うしろへ ／ A・← 左を 向く ／ D・→ 右を 向く ／ Shift を おしながら 走る
//    広場を ドラッグしても 向きを 変えられる。人・掲示板・スタッピーは 押せる
//  カメラ … 自分の うしろから（自分が 向きを 変えると、ゆっくり うしろへ まわる）
//
//  使い方（js/main.js）
//    const w = mountWorld3D({ scene, getFriends, isFavorite, onFavorite, onDetail, onChat, onBubble, onGate, rows, format, onBoard, stappyImage, stappyBubble, onPet, me });
//    w.setActive(true／false, 前に いた 広場)   … この 広場を 見ている あいだだけ うごかす
//    w.setFriends(人の 配列) ／ w.setBubbles({ userId: { text, kind } }) ／ w.drawBoard() ／ w.openFor(userId) ／ w.closeCard() ／ w.isActive()
// ═══════════════════════════════════════════════════════════════
import * as THREE from "three";
import { lastLoginText } from "../../../pages/friends/friends-sample.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const FONT = '"Yu Gothic UI", "Meiryo UI", "Noto Sans CJK JP", system-ui, sans-serif';

// ───── 広場の 大きさ・はやさ（m・秒）─────
const WALK = 3.2, RUN = 6.2, TURN = 2.4;   // 歩く・走る はやさ、向きを 変える はやさ（1 秒に 何ラジアン）
const ME_R = 0.4;                         // 自分の 太さ（ものに ぶつかる 半径）
const LIMIT = 19;                         // 歩ける まるい 広さ（半径）
const GATE_X = 19.6, GATE_W = 1.7;        // 門の 場所（左右 ±19.6）と はば（z が ±1.7 の あいだ）
const NEAR = 2.6, FAR = 3.4;              // この 近さで カードを 出す ／ この 遠さで しまう

// 時間帯ごとの 空と 光（夜は ダークモードの ときも）
const SKIES = {
  morning: { sky: 0xffd8b0, fog: 0xffe6cc, hemi: [0xfff1dd, 0x7aa35a, 0.9], sun: [0xffe0b8, 1.1], ground: 0x9ad07a },
  day: { sky: 0x9fd4ff, fog: 0xcde9ff, hemi: [0xffffff, 0x6f9b52, 1.0], sun: [0xffffff, 1.25], ground: 0x93cf6f },
  evening: { sky: 0xf6a37a, fog: 0xf3c0a0, hemi: [0xffd6c0, 0x6d7a4c, 0.8], sun: [0xffb37a, 0.9], ground: 0x8cbf68 },
  night: { sky: 0x15214a, fog: 0x1c2a52, hemi: [0x9fb2ec, 0x3a4a36, 1.05], sun: [0xb8c6ff, 0.55], ground: 0x4f7d48 },
};

export function mountWorld3D(o) {
  // ───── WebGL が 使えるか（使えなければ null → 2D の まま）─────
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    if (!renderer.getContext()) return null;
  } catch { return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const host = o.scene;
  const root = document.createElement("div");
  root.className = "w3-root";
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "3D の お気に入りの広場（W A S D・矢印キーで 歩く）");
  const labels = document.createElement("div");
  labels.className = "w3-labels";
  const card = document.createElement("div");
  card.className = "home-friend-card w3-card";
  card.hidden = true;
  card.setAttribute("role", "dialog");
  const hint = document.createElement("div");
  hint.className = "w3-hint";
  root.append(canvas, labels, card, hint);
  host.prepend(root);
  host.classList.add("is-3d");

  // ───── 3D の 入れもの・カメラ・光 ─────
  const world = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x6f9b52, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(-12, 20, 10);
  world.add(hemi, sun);
  world.fog = new THREE.Fog(0xcde9ff, 38, 95);

  const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  /** もの（mesh）を x, y, z に 置いて かえす */
  const at = (mesh, x, y, z) => { mesh.position.set(x, y, z); return mesh; };
  const colliders = [];   // ぶつかる もの { x, z, r }
  const solid = (x, z, r) => colliders.push({ x, z, r });
  const add = (mesh, x, y, z, ry = 0) => { mesh.position.set(x, y, z); mesh.rotation.y = ry; world.add(mesh); return mesh; };
  const glowMats = [];    // 夜に 光る もの（街灯・まど）

  // ───── 地面 ─────
  const grassMat = mat(0x93cf6f);
  const grass = new THREE.Mesh(new THREE.CircleGeometry(90, 48), grassMat);
  grass.rotation.x = -Math.PI / 2;
  world.add(grass);
  const flat = (geo, color, y, x = 0, z = 0) => { const m = new THREE.Mesh(geo, mat(color)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); world.add(m); return m; };
  flat(new THREE.CircleGeometry(7.4, 40), 0xcbb894, 0.01);           // まるい 石だたみの ふち
  flat(new THREE.CircleGeometry(7, 40), 0xeadcc0, 0.02);             // まるい 石だたみ
  flat(new THREE.PlaneGeometry(40, 3.2), 0xe6d6b6, 0.015, 0, -8.6);  // 奥の 横の 道
  flat(new THREE.PlaneGeometry(42, 2.8), 0xe6d6b6, 0.012, 0, 0);     // 門へ つづく 道（左右）
  flat(new THREE.PlaneGeometry(2.8, 22), 0xe6d6b6, 0.011, 0, 10);    // 手前へ つづく 道
  // 石だたみの もよう（小さな 円）
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    flat(new THREE.CircleGeometry(0.18, 8), 0xd6c6a4, 0.025, Math.cos(a) * 5.6, Math.sin(a) * 5.6);
  }

  // ───── 噴水 ─────
  const fountain = new THREE.Group();
  const stone = mat(0xd5dbe5), water = mat(0x6cb6ff, { emissive: 0x1d4f8a, emissiveIntensity: 0.25 });
  fountain.add(at(new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.75, 0.55, 32), stone), 0, 0.27, 0));
  fountain.add(at(new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.1, 32), water), 0, 0.52, 0));
  fountain.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.5, 12), stone), 0, 1.2, 0));
  fountain.add(at(new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.7, 0.28, 24), stone), 0, 1.95, 0));
  fountain.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.06, 24), water), 0, 2.07, 0));
  const jetMat = new THREE.MeshLambertMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.7 });
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 10, 1, true), jetMat);
  jet.position.set(0, 2.7, 0);
  jet.rotation.x = Math.PI;
  fountain.add(jet);
  const drops = [];   // 落ちる 水の つぶ
  for (let i = 0; i < 14; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), jetMat);
    d.userData = { a: (i / 14) * Math.PI * 2, t: Math.random() };
    fountain.add(d);
    drops.push(d);
  }
  world.add(fountain);
  solid(0, 0, 2.8);

  // ───── 木・しげみ・ベンチ・街灯・ごみばこ・さく ─────
  const leafMats = [mat(0x4caf50), mat(0x5cbf5a), mat(0x3f9e46)];
  const tree = (x, z, s = 1) => {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.32 * s, 2.2 * s, 7), mat(0x8a5a3b)), 0, 1.1 * s, 0));
    [[0, 2.9, 0, 1.5], [0.7, 2.5, 0.3, 1.05], [-0.6, 2.6, -0.2, 1.1], [0.1, 3.6, 0.1, 1.0]].forEach(([dx, dy, dz, r], i) => {
      g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), leafMats[i % 3]), dx * s, dy * s, dz * s));
    });
    add(g, x, 0, z, Math.random() * 6);
    solid(x, z, 0.6 * s);
    return g;
  };
  const bush = (x, z, s = 1) => {
    const g = new THREE.Group();
    [[0, 0.45, 0, 0.6], [0.5, 0.35, 0.2, 0.45], [-0.45, 0.35, -0.1, 0.5]].forEach(([dx, dy, dz, r], i) => {
      g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 0), leafMats[(i + 1) % 3]), dx * s, dy * s, dz * s));
    });
    add(g, x, 0, z);
    solid(x, z, 0.75 * s);
  };
  const wood = mat(0xb7794b), iron = mat(0x475569);
  const bench = (x, z, ry) => {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.5), wood), 0, 0.48, 0));
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.08), wood), 0, 0.82, -0.24));
    [-0.75, 0.75].forEach((dx) => g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.45), iron), dx, 0.24, 0)));
    add(g, x, 0, z, ry);
    solid(x, z, 0.95);
  };
  const lamp = (x, z) => {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.2, 8), iron), 0, 1.6, 0));
    const glow = new THREE.MeshLambertMaterial({ color: 0xfff7d6, emissive: 0xffd36b, emissiveIntensity: 0 });
    glowMats.push(glow);
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), glow), 0, 3.35, 0));
    g.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.22, 8), iron), 0, 3.66, 0));
    add(g, x, 0, z);
    solid(x, z, 0.3);
  };
  const bin = (x, z) => { add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.7, 10), mat(0x16a34a)), x, 0.35, z); solid(x, z, 0.35); };
  // 奥の 道に そって（2D の 広場と 同じ ならび）
  bench(-9.5, -9.6, 0); bin(-7.6, -9.6); lamp(-5.6, -9.9); lamp(5.6, -9.9); bin(7.6, -9.6); bench(9.5, -9.6, 0);
  bench(-4.6, 6.4, Math.PI); bench(4.6, 6.4, Math.PI);   // 手前の 石だたみの ふちに
  lamp(-7.6, 2.6); lamp(7.6, 2.6);
  tree(-15.5, -11); tree(15.5, -11); tree(-17, 5, 1.1); tree(17, 5, 1.1); tree(-11, 13, 0.9); tree(11, 13, 0.9); tree(-3.5, 16, 0.85); tree(6, 17.5);
  bush(-12.5, -10.5); bush(12.5, -10.5); bush(-6, 9.5, 0.9); bush(6.5, 9.2, 0.9); bush(-15, -3); bush(15, -3); bush(-14, 9); bush(14, 9.5);
  // 赤い さく（奥）
  const red = mat(0xd9534f);
  for (let x = -17; x <= 17; x += 1.7) add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), red), x, 0.55, -14.5);
  [0.45, 0.9].forEach((y) => add(new THREE.Mesh(new THREE.BoxGeometry(34.3, 0.08, 0.08), red), 0, y, -14.5));

  // ───── 遠くの 街なみ と 丘 ─────
  const winCanvas = document.createElement("canvas");
  winCanvas.width = 64; winCanvas.height = 128;
  {
    const c = winCanvas.getContext("2d");
    c.fillStyle = "#fff"; c.fillRect(0, 0, 64, 128);
    c.fillStyle = "#9cb3d8";
    for (let y = 10; y < 120; y += 18) for (let x = 8; x < 60; x += 18) c.fillRect(x, y, 10, 10);
  }
  const winTex = new THREE.CanvasTexture(winCanvas);
  winTex.colorSpace = THREE.SRGBColorSpace;
  const palette = [0xf7d9c4, 0xc9def7, 0xf4e3b5, 0xd8ccef, 0xcfe9d6, 0xf3c9d3];
  for (let i = 0; i < 16; i++) {
    const w = 3 + Math.random() * 3, h = 5 + Math.random() * 9;
    const m = new THREE.MeshLambertMaterial({ color: palette[i % palette.length], map: winTex, emissive: 0xffe08a, emissiveMap: winTex, emissiveIntensity: 0 });
    glowMats.push(m);
    add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 3), m), -34 + i * 4.6 + Math.random(), h / 2, -32 - Math.random() * 6);
  }
  const hillMat = mat(0x7fbf62);
  [[-40, -45, 18], [5, -55, 24], [45, -42, 16], [-55, 10, 20], [55, 15, 20]].forEach(([x, z, r]) => {
    const h = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hillMat);
    h.scale.y = 0.35;
    add(h, x, 0, z);
  });
  // 雲
  const clouds = [];
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    [[0, 0, 0, 2.2], [2, -0.3, 0.3, 1.6], [-2, -0.4, 0, 1.5], [0.8, 0.8, 0, 1.4]].forEach(([dx, dy, dz, r]) => {
      g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat), dx, dy, dz));
    });
    add(g, -60 + i * 24, 20 + Math.random() * 6, -50 + Math.random() * 30);
    clouds.push(g);
  }
  // 星（夜だけ）
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.random() * 0.45 + 0.08, r = 120;
    starPos.push(Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r);
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.6, transparent: true, opacity: 0, fog: false });
  world.add(new THREE.Points(starGeo, starMat));

  // ───── 文字を かいた 板（門の 看板・掲示板）─────
  const textCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const roundRect = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

  // ───── 門（左右。歩いて 入ると となりの 広場へ）─────
  const gate = (side, label) => {
    const g = new THREE.Group();
    const post = mat(0xb45309);
    [-1.9, 1.9].forEach((dz) => g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.4, 0.35), post), 0, 1.7, dz)));
    g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 4.6), mat(0xd97706)), 0, 3.5, 0));
    const c = textCanvas(512, 128), x = c.getContext("2d");
    x.fillStyle = "#fff7ed"; roundRect(x, 4, 4, 504, 120, 22); x.fill();
    x.strokeStyle = "#b45309"; x.lineWidth = 8; roundRect(x, 4, 4, 504, 120, 22); x.stroke();
    x.fillStyle = "#7c2d12"; x.font = `900 52px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(label, 256, 68);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    sign.position.set(-0.3 * side, 4.15, 0);
    sign.rotation.y = -side * Math.PI / 2;   // 広場の まん中の ほうを 向く
    g.add(sign);
    add(g, side * GATE_X, 0, 0);
    solid(side * GATE_X, 1.9, 0.3); solid(side * GATE_X, -1.9, 0.3);
  };
  gate(1, "フレンドの広場 →");
  gate(-1, "← おすすめの広場");

  // ───── 掲示板（今週の 勉強時間ランキング。押すと 全員の 順位）─────
  const boardCanvas = textCanvas(1024, 680);
  const boardTex = new THREE.CanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  boardTex.anisotropy = 4;
  const board = new THREE.Group();
  const boardWood = mat(0x9a6233);
  [-2.35, 2.35].forEach((dx) => board.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.4, 0.28), boardWood), dx, 2.2, 0)));
  board.add(at(new THREE.Mesh(new THREE.BoxGeometry(4.9, 3.35, 0.22), boardWood), 0, 2.7, -0.04));
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.05), new THREE.MeshBasicMaterial({ map: boardTex }));
  boardFace.position.set(0, 2.7, 0.08);
  board.add(boardFace);
  const signC = textCanvas(512, 112), sx = signC.getContext("2d");
  sx.fillStyle = "#c2833f"; roundRect(sx, 0, 0, 512, 112, 40); sx.fill();
  sx.fillStyle = "#fff"; sx.font = `900 54px ${FONT}`; sx.textAlign = "center"; sx.textBaseline = "middle"; sx.fillText("今週の勉強時間", 256, 60);
  const signTex = new THREE.CanvasTexture(signC); signTex.colorSpace = THREE.SRGBColorSpace;
  const boardSign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.62), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
  boardSign.position.set(0, 4.7, 0.05);
  board.add(boardSign);
  add(board, 0, 0, -11.6);
  solid(-2.35, -11.6, 0.5); solid(2.35, -11.6, 0.5); solid(0, -11.6, 1.6);
  const clickBoard = [boardFace, boardSign];

  /** 掲示板の 中身を かく（上位 3 人の 表彰台 ＋ 自分の 順位） */
  const drawBoard = () => {
    const c = boardCanvas.getContext("2d"), W = 1024, H = 680;
    c.fillStyle = "#d6b07a"; c.fillRect(0, 0, W, H);   // コルク
    c.fillStyle = "rgba(120, 80, 30, .18)";
    for (let i = 0; i < 900; i++) c.fillRect((i * 97) % W, (i * 53 + (i % 7) * 31) % H, 3, 3);
    const rows = [...(o.rows?.() ?? [])].sort((a, b) => b.sec - a.sec);
    rows.forEach((r, i) => { r.rank = i > 0 && r.sec === rows[i - 1].sec ? rows[i - 1].rank : i + 1; });
    const top = rows.slice(0, 3);
    const slots = [{ i: 1, x: 70, y: 170, h: 300 }, { i: 0, x: 372, y: 110, h: 360 }, { i: 2, x: 674, y: 200, h: 270 }];
    const pins = ["#eab308", "#94a3b8", "#c2783f"];
    c.textAlign = "center"; c.textBaseline = "middle";
    if (!top.length) {
      c.fillStyle = "#5b3a1a"; c.font = `800 40px ${FONT}`;
      c.fillText("お気に入りの フレンドが まだ いません", W / 2, 260);
    }
    for (const s of slots) {
      const r = top[s.i];
      if (!r) continue;
      c.fillStyle = r.rank === 1 ? "#fff7c2" : "#ffffff";
      roundRect(c, s.x, s.y, 280, s.h, 18); c.fill();
      c.lineWidth = 6; c.strokeStyle = r.me ? "#2563eb" : "rgba(0,0,0,.08)"; roundRect(c, s.x, s.y, 280, s.h, 18); c.stroke();
      c.fillStyle = pins[r.rank - 1] ?? "#94a3b8"; c.beginPath(); c.arc(s.x + 140, s.y + 4, 14, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#64748b"; c.font = `900 30px ${FONT}`; c.fillText(`TOP ${r.rank}`, s.x + 140, s.y + 44);
      c.fillStyle = r.color || "#64748b"; c.beginPath(); c.arc(s.x + 140, s.y + 116, 44, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#fff"; c.font = `900 44px ${FONT}`; c.fillText([...(r.name ?? "?")][0] ?? "?", s.x + 140, s.y + 118);
      c.fillStyle = "#1e293b"; c.font = `900 36px ${FONT}`; c.fillText(r.me ? `${r.name}（あなた）` : r.name, s.x + 140, s.y + 196, 260);
      c.fillStyle = "#ea580c"; c.font = `900 38px ${FONT}`; c.fillText(o.format ? o.format(r.sec) : `${r.sec}秒`, s.x + 140, s.y + 246, 260);
      if (r.streak != null && s.h > 280) { c.fillStyle = "#64748b"; c.font = `700 26px ${FONT}`; c.fillText(`連続 ${r.streak} 日`, s.x + 140, s.y + 292); }
    }
    // 自分の 順位
    const mine = rows.find((r) => r.me);
    c.fillStyle = "#ffffff"; roundRect(c, 212, 520, 600, 120, 16); c.fill();
    c.fillStyle = "#2563eb"; roundRect(c, 212, 520, 600, 56, [16, 16, 0, 0]); c.fill();
    c.fillStyle = "#fff"; c.font = `900 32px ${FONT}`;
    c.fillText(mine ? `あなたは ${mine.rank}位（${rows.length}人中）` : "ログインすると ランキングに 入ります", 512, 549);
    c.fillStyle = "#1e293b"; c.font = `800 30px ${FONT}`;
    if (mine) {
      const up = rows.filter((r) => r.sec > mine.sec).at(-1);
      c.fillText(mine.rank === 1 ? "1位です！ このまま がんばろう" : `${up.rank}位まで あと ${o.format ? o.format(up.sec - mine.sec) : up.sec - mine.sec}`, 512, 610);
    } else c.fillText("今週の 勉強時間で ならびます", 512, 610);
    boardTex.needsUpdate = true;
  };
  drawBoard();

  // ───── 人形（自分・フレンド。丸い 頭 ＋ 体。色で ぬる）─────
  const eyeMat = mat(0x1e293b);
  const makePerson = (color, scale = 1) => {
    const g = new THREE.Group();
    const m = new THREE.MeshLambertMaterial({ color });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.46, 0.95, 16), m);
    body.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 14), m);
    head.position.y = 1.32;
    const eyes = new THREE.Group();
    [-0.13, 0.13].forEach((dx) => eyes.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), eyeMat), dx, 1.36, 0.32)));
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.03;
    const doll = new THREE.Group();   // はねる ところ（かげは はねない）
    doll.add(body, head, eyes);
    g.add(doll, blob);
    g.scale.setScalar(scale);
    g.userData.doll = doll;
    return g;
  };

  // 名前の 札（HTML。頭の 上に 出す）
  const makeTag = (text, me = false, online = false) => {
    const t = document.createElement("div");
    t.className = `w3-tag${me ? " is-me" : ""}`;
    t.innerHTML = `<span class="w3-name">${online ? "<i></i>" : ""}${esc(text)}</span>`;
    labels.append(t);
    return t;
  };

  // ───── 自分 ─────
  const meInfo = o.me?.() ?? { name: "ゲスト", color: "#2563eb" };
  const player = makePerson(meInfo.color || "#2563eb");
  const me = { obj: player, x: 0, z: 9, heading: Math.PI, moving: false, step: 0 };   // heading … 向き（0 で 手前、π で 奥を 向く）
  world.add(player);
  const meTag = makeTag(meInfo.name || "あなた", true);

  // ───── スタッピー（自分の あとを ついてくる）─────
  const stappyTex = new THREE.TextureLoader().load(o.stappyImage, (t) => { stappy.scale.set(1.25 * (t.image.width / t.image.height), 1.25, 1); });
  stappyTex.colorSpace = THREE.SRGBColorSpace;
  const stappy = new THREE.Sprite(new THREE.SpriteMaterial({ map: stappyTex, transparent: true }));
  stappy.scale.set(1.2, 1.25, 1);
  const stappyShadow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false }));
  stappyShadow.rotation.x = -Math.PI / 2;
  world.add(stappy, stappyShadow);
  const st = { x: 1.2, z: 10, hop: 0, joy: 0 };
  const stTag = document.createElement("div");
  stTag.className = "w3-tag w3-say";
  stTag.hidden = true;
  labels.append(stTag);
  let sayUntil = 0;
  const say = (text, ms = 4200) => {
    if (!text) return;
    stTag.textContent = text;
    stTag.hidden = false;
    stTag.classList.remove("is-pop"); void stTag.offsetWidth; stTag.classList.add("is-pop");
    sayUntil = performance.now() + ms;
  };
  // 2D の スタッピーの ふきだし（#records-bubble）が 変わったら、3D の スタッピーも 同じことを 言う
  if (o.stappyBubble) {
    new MutationObserver(() => { if (active) say(o.stappyBubble.textContent); })
      .observe(o.stappyBubble, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  // ───── フレンド ─────
  let people = [];   // { f, obj, tag, x, z, tx, tz, wait, dir, step }
  let bubbles = {};
  const free = (x, z, r = 0.5) => Math.hypot(x, z) < 14 && colliders.every((c) => Math.hypot(x - c.x, z - c.z) > c.r + r) && people.every((p) => Math.hypot(x - p.x, z - p.z) > 1.4);
  const spot = () => {
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, d = 3.5 + Math.random() * 10;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (free(x, z)) return [x, z];
    }
    return [0, 7];
  };
  const drawTag = (p) => {
    const b = bubbles[p.f.userId];
    p.tag.innerHTML = `${b ? `<button type="button" class="home-friend-bubble w3-bubble" data-kind="${b.kind}">${esc(b.text)}</button>` : ""}<span class="w3-name">${p.f.online ? "<i></i>" : ""}${esc(p.f.name)}</span>`;
    p.tag.querySelector(".w3-bubble")?.addEventListener("click", (e) => { e.stopPropagation(); o.onBubble?.(p.f.userId); });
  };
  const setFriends = (list) => {
    const keep = new Map(people.map((p) => [p.f.userId, p]));
    const next = [];
    for (const f of list) {
      let p = keep.get(f.userId);
      if (p) { keep.delete(f.userId); p.f = f; } else {
        const obj = makePerson(f.color || "#64748b", 0.95);
        world.add(obj);
        p = { f, obj, tag: makeTag(f.name, false, f.online), wait: Math.random() * 2, dir: 0, step: 0 };
        [p.x, p.z] = spot();
        p.tx = p.x; p.tz = p.z;
      }
      drawTag(p);
      next.push(p);
    }
    for (const p of keep.values()) { world.remove(p.obj); p.tag.remove(); if (open?.p === p) closeCard(); }
    people = next;
  };

  // ───── カード（近づいた 人・押した 人）─────
  let open = null;            // { p, pinned }（pinned … 押して 開いた：はなれても しまわない）
  let dismissed = null;       // × で 閉じた 人（はなれるまで もう出さない）
  const closeCard = () => { card.hidden = true; open = null; };
  const openCard = (p, pinned = false) => {
    if (open?.p === p) { open.pinned ||= pinned; return; }
    open = { p, pinned };
    const f = p.f, fav = o.isFavorite?.(f.userId) ?? true;
    card.style.setProperty("--c", f.color);
    card.setAttribute("aria-label", `${f.name} さん`);
    card.innerHTML = `
      <button type="button" class="home-friend-close" aria-label="閉じる">×</button>
      <div class="home-friend-top">
        <span class="home-friend-avatar">${esc([...f.name][0] ?? "?")}</span>
        <span class="home-friend-who"><b>${esc(f.name)}</b><small>ID：${esc(f.userId)}</small></span>
        <button type="button" class="home-friend-fav${fav ? " is-on" : ""}" aria-pressed="${fav}" title="${fav ? "お気に入りから外す" : "お気に入りにする"}">${fav ? "★" : "☆"}</button>
      </div>
      <div class="home-friend-row">
        ${f.online ? `<span class="home-friend-online"><i></i>オンライン</span>` : `<span class="home-friend-label">最後のログイン</span><b>${esc(lastLoginText(f.lastLogin))}</b>`}
      </div>
      <div class="home-friend-row">
        <span class="home-friend-label">アチーブ</span>
        <span class="home-friend-bar"><i style="width:${Number(f.achieve) || 0}%"></i></span>
        <b>${Number(f.achieve) || 0}%</b>
      </div>
      <div class="w3-card-btns">
        <button type="button" class="home-friend-more">くわしく見る<span aria-hidden="true">›</span></button>
        <button type="button" class="home-friend-more w3-chat">チャット</button>
      </div>`;
    card.querySelector(".home-friend-close").addEventListener("click", () => { dismissed = p; closeCard(); });
    card.querySelector(".home-friend-more:not(.w3-chat)").addEventListener("click", () => { closeCard(); o.onDetail?.(f); });
    card.querySelector(".w3-chat").addEventListener("click", () => { closeCard(); o.onChat?.(f.userId); });
    card.querySelector(".home-friend-fav").addEventListener("click", () => { closeCard(); o.onFavorite?.(f); });
    card.hidden = false;
  };

  // ───── キー・ドラッグ・押す ─────
  const keys = new Set();
  const KEYMAP = { KeyW: "f", ArrowUp: "f", KeyS: "b", ArrowDown: "b", KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r" };
  let active = false, moved = false;
  const typing = (e) => e.target.closest?.("input, textarea, select, [contenteditable]");
  const onKeyDown = (e) => {
    if (!active || typing(e) || e.ctrlKey || e.altKey || e.metaKey) return;
    const k = KEYMAP[e.code];
    if (k) { keys.add(k); e.preventDefault(); }
    if (e.key === "Shift") keys.add("run");
  };
  const onKeyUp = (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); if (e.key === "Shift") keys.delete("run"); };
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", () => keys.clear());

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.focus({ preventScroll: true });
    drag = { x: e.clientX, y: e.clientY, h: me.heading, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) + Math.abs(e.clientY - drag.y) > 5) drag.moved = true;
    if (drag.moved) { me.heading = drag.h - dx * 0.006; canvas.classList.add("is-drag"); }
  });
  canvas.addEventListener("pointerup", (e) => {
    const d = drag;
    drag = null;
    canvas.classList.remove("is-drag");
    if (!d || d.moved) return;
    // 押した ものを さがす（人 → 掲示板 → スタッピー）
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([...people.map((p) => p.obj), ...clickBoard, stappy], true)[0];
    if (!hit) return;
    const p = people.find((q) => q.obj === hit.object || q.obj.getObjectById(hit.object.id));
    if (p) { dismissed = null; openCard(p, true); return; }
    if (clickBoard.includes(hit.object)) { o.onBoard?.(); return; }
    if (hit.object === stappy) { st.joy = 1; o.onPet?.(); say(["えへへ、くすぐったい！", "いっしょに 歩こう！", "今日も がんばろうね！"][Math.floor(Math.random() * 3)], 2600); }
  });
  canvas.addEventListener("pointercancel", () => { drag = null; canvas.classList.remove("is-drag"); });

  // ───── 1 コマごとに 動かす ─────
  const v = new THREE.Vector3();
  const camPos = new THREE.Vector3(0, 3, 15), camLook = new THREE.Vector3(0, 1.2, 0);
  let camHeading = me.heading;
  let lastSky = "";
  const sky = new THREE.Color();
  const applySky = () => {
    const homeEl = host.closest(".home");
    const night = document.documentElement.dataset.theme === "dark";
    const key = night ? "night" : (homeEl?.dataset.time || host.dataset.time || "day");
    if (key === lastSky) return;
    lastSky = key;
    const s = SKIES[key] ?? SKIES.day;
    sky.setHex(s.sky);
    world.background = sky;
    world.fog.color.setHex(s.fog);
    hemi.color.setHex(s.hemi[0]); hemi.groundColor.setHex(s.hemi[1]); hemi.intensity = s.hemi[2];
    sun.color.setHex(s.sun[0]); sun.intensity = s.sun[1];
    grassMat.color.setHex(s.ground);
    const dark = key === "night";
    glowMats.forEach((m) => { m.emissiveIntensity = dark ? 0.9 : 0; });
    starMat.opacity = dark ? 0.9 : 0;
    cloudMat.opacity = dark ? 0.15 : 0.92;
  };

  /** ぶつかる ものと 広場の はしから 押しもどす */
  const pushOut = (x, z, r) => {
    for (const c of colliders) {
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
      if (d < min && d > 1e-4) { x = c.x + (dx / d) * min; z = c.z + (dz / d) * min; }
    }
    const inGate = Math.abs(z) < GATE_W;   // 門への 道は はしまで 行ける
    const lim = inGate ? GATE_X + 1 : LIMIT;
    const d = Math.hypot(x, z);
    if (!inGate && d > lim) { x = (x / d) * lim; z = (z / d) * lim; }
    if (inGate) x = Math.max(-lim, Math.min(lim, x));
    z = Math.max(-13.8, z);   // さくの 前まで
    return [x, z];
  };

  let gateBusy = false;
  const project = (obj, y) => {
    v.set(obj.position.x, y, obj.position.z).project(camera);
    if (v.z > 1) return null;   // カメラの うしろ
    const r = host.getBoundingClientRect();
    return { x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height, d: camera.position.distanceTo(obj.position) };
  };
  const placeTag = (tag, obj, y) => {
    const p = project(obj, y);
    if (!p || p.d > 34) { tag.style.visibility = "hidden"; return null; }
    tag.style.visibility = "";
    const s = Math.max(0.6, Math.min(1.1, 7 / p.d));
    tag.style.transform = `translate(${p.x}px, ${p.y}px) scale(${s}) translate(-50%, -100%)`;   // 下の まん中を 頭の 上に
    tag.style.zIndex = String(1000 - Math.round(p.d * 10));
    return p;
  };

  let last = performance.now(), raf = 0, t = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; t += dt;
    applySky();

    // 自分
    const turn = (keys.has("l") ? 1 : 0) - (keys.has("r") ? 1 : 0);
    const go = (keys.has("f") ? 1 : 0) - (keys.has("b") ? 0.6 : 0);
    me.heading += turn * TURN * dt;
    me.moving = go !== 0;
    if (me.moving || turn) { if (!moved) { moved = true; hint.classList.add("is-off"); } }
    if (me.moving) {
      const sp = (keys.has("run") ? RUN : WALK) * go;
      [me.x, me.z] = pushOut(me.x + Math.sin(me.heading) * sp * dt, me.z + Math.cos(me.heading) * sp * dt, ME_R);
      me.step += dt * (keys.has("run") ? 14 : 9);
    }
    // ほかの 人とも 重ならない
    for (const p of people) {
      const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.9 && d > 1e-4) { me.x = p.x + (dx / d) * 0.9; me.z = p.z + (dz / d) * 0.9; }
    }
    player.position.set(me.x, 0, me.z);
    player.rotation.y = me.heading;
    player.userData.doll.position.y = me.moving ? Math.abs(Math.sin(me.step)) * 0.12 : 0;
    player.userData.doll.rotation.z = me.moving ? Math.sin(me.step) * 0.06 : 0;

    // 門に 入ったら となりの 広場へ（右の 門 → フレンド 1、左の 門 → おすすめ 2）
    if (!gateBusy && Math.abs(me.z) < GATE_W && Math.abs(me.x) > GATE_X - 0.3) {
      gateBusy = true;
      keys.clear();
      o.onGate?.(me.x > 0 ? 1 : 2);
      setTimeout(() => { if (active) gateBusy = false; }, 1600);   // 切りかわらなかった ときは もう一度
    }

    // スタッピー：自分の 右うしろへ ついてくる
    const tx = me.x + Math.cos(me.heading) * -1.1 - Math.sin(me.heading) * 0.9;
    const tz = me.z - Math.sin(me.heading) * -1.1 - Math.cos(me.heading) * 0.9;
    const sd = Math.hypot(tx - st.x, tz - st.z);
    const follow = Math.min(1, dt * (sd > 3 ? 4 : 2.4));
    [st.x, st.z] = pushOut(st.x + (tx - st.x) * follow, st.z + (tz - st.z) * follow, 0.35);
    st.hop += dt * (sd > 0.15 ? 10 : 3);
    st.joy = Math.max(0, st.joy - dt * 1.2);
    const hopY = sd > 0.15 ? Math.abs(Math.sin(st.hop)) * 0.35 : Math.abs(Math.sin(st.hop)) * 0.06 + st.joy * Math.abs(Math.sin(t * 14)) * 0.5;
    stappy.position.set(st.x, 0.62 + hopY, st.z);
    stappyShadow.position.set(st.x, 0.03, st.z);
    stappyShadow.scale.setScalar(1 - hopY * 0.6);

    // フレンド：歩く・止まる。近くに 自分が いたら 止まって こちらを 向く
    let near = null, nearD = Infinity;
    for (const p of people) {
      const dm = Math.hypot(me.x - p.x, me.z - p.z);
      if (dm < nearD) { near = p; nearD = dm; }
      const meeting = dm < FAR || open?.p === p;
      if (meeting) {
        p.dir = Math.atan2(me.x - p.x, me.z - p.z);
        p.walking = false;
      } else if (p.wait > 0) {
        p.wait -= dt; p.walking = false;
      } else {
        const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.1) { p.wait = 2 + Math.random() * 4; [p.tx, p.tz] = spot(); }
        else {
          const sp = Math.min(d, 1.15 * dt);
          [p.x, p.z] = pushOut(p.x + (dx / d) * sp, p.z + (dz / d) * sp, 0.45);
          p.dir = Math.atan2(dx, dz);
          p.walking = true;
          p.step += dt * 8;
          if (Math.hypot(p.tx - p.x, p.tz - p.z) > d + 0.05) {   // ぶつかって すすめない → 少し 待って ほかの 場所へ
            p.wait = 0.5;
            [p.tx, p.tz] = spot();
          }
        }
      }
      // 向きは ゆっくり 回す
      let da = p.dir - p.obj.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      p.obj.rotation.y += da * Math.min(1, dt * 6);
      p.obj.position.set(p.x, 0, p.z);
      p.obj.userData.doll.position.y = p.walking ? Math.abs(Math.sin(p.step)) * 0.1 : 0;
    }
    // 近づいたら カード（はなれたら しまう）
    if (dismissed && Math.hypot(me.x - dismissed.x, me.z - dismissed.z) > FAR) dismissed = null;
    if (near && nearD < NEAR && near !== dismissed && open?.p !== near && !open?.pinned) openCard(near);
    if (open && !open.pinned && Math.hypot(me.x - open.p.x, me.z - open.p.z) > FAR) closeCard();
    if (open?.pinned && Math.hypot(me.x - open.p.x, me.z - open.p.z) > 14) closeCard();

    // 噴水の 水
    jet.scale.y = 1 + Math.sin(t * 6) * 0.08;
    for (const d of drops) {
      d.userData.t = (d.userData.t + dt * 0.8) % 1;
      const k = d.userData.t;
      d.position.set(Math.cos(d.userData.a) * (0.2 + k * 0.85), 3.2 + k * 0.6 - k * k * 1.7, Math.sin(d.userData.a) * (0.2 + k * 0.85));
    }
    clouds.forEach((c, i) => { c.position.x += dt * (0.6 + i * 0.1); if (c.position.x > 80) c.position.x = -80; });

    // カメラ：自分の うしろ（少し 上）から、ゆっくり ついてくる
    let dh = me.heading - camHeading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    camHeading += dh * Math.min(1, dt * 3.2);
    const want = new THREE.Vector3(me.x - Math.sin(camHeading) * 5.4, 3.0, me.z - Math.cos(camHeading) * 5.4);
    camPos.lerp(want, Math.min(1, dt * 5));
    camLook.lerp(new THREE.Vector3(me.x + Math.sin(camHeading) * 2.2, 1.3, me.z + Math.cos(camHeading) * 2.2), Math.min(1, dt * 6));
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    renderer.render(world, camera);

    // 札・カードを 3D の 位置に あわせる
    placeTag(meTag, player, 1.78);
    for (const p of people) {
      if (open?.p === p) p.tag.style.visibility = "hidden";   // カードを 出している 人の 札は かくす（カードに 名前が ある）
      else placeTag(p.tag, p.obj, 1.85);
    }
    if (!stTag.hidden) {
      if (now > sayUntil) stTag.hidden = true;
      else placeTag(stTag, stappy, 1.7);
    }
    if (open) {
      const pp = project(open.p.obj, 2.3), r = host.getBoundingClientRect();
      if (pp) {
        // 上の 帯・時間の 札（重ねて ある もの）に かからないように、その 下から
        const over = [...document.querySelectorAll(".home-hero, .home-records-foot")].reduce((m, e) => Math.max(m, e.getBoundingClientRect().bottom - r.top), 0);
        const w = card.offsetWidth, h = card.offsetHeight;
        card.style.left = `${Math.max(8, Math.min(r.width - w - 8, pp.x - w / 2))}px`;
        card.style.top = `${Math.max(over + 8, Math.min(r.height - h - 8, pp.y - h - 34))}px`;
      }
    }
  };

  // ───── 大きさ ─────
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // ───── 見ている ときだけ 動かす ─────
  const run = () => { if (!raf && active && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : run()));
  const drawHint = () => {
    hint.innerHTML = document.hasFocus()
      ? "<b>W A S D</b>・<b>矢印</b>：歩く　<b>Shift</b>：走る　ドラッグ：向きを かえる　左右の 門まで 行くと となりの 広場へ"
      : "<b>広場を クリック</b>すると、キーで 歩けます";
  };
  window.addEventListener("focus", drawHint);
  window.addEventListener("blur", drawHint);
  drawHint();
  setTimeout(() => hint.classList.add("is-off"), 12000);

  return {
    /** この 広場を 見ている（on）か。from … 前に いた 広場（1 フレンド → 右の 門の 前、2 おすすめ → 左の 門の 前に 立つ） */
    setActive(on, from) {
      active = on;
      host.classList.toggle("is-3d-on", on);   // css：おさんぽ中の 2D の スタッピーを かくす
      if (on) {
        if (from === 1 || from === 2) {
          const side = from === 1 ? 1 : -1;
          me.x = side * (GATE_X - 6); me.z = 0; me.heading = side > 0 ? -Math.PI / 2 : Math.PI / 2;   // 門の 少し 内がわ（カメラが 門の 柱に かからない）
          camHeading = me.heading;
          camPos.set(me.x - Math.sin(me.heading) * 5.4, 3, me.z - Math.cos(me.heading) * 5.4);
          st.x = me.x + side * 1; st.z = 1;
        }
        gateBusy = false;
        drawHint();
        run();
      } else { stop(); keys.clear(); closeCard(); }
    },
    isActive: () => active,
    setFriends,
    setBubbles(map) { bubbles = map || {}; people.forEach(drawTag); },
    drawBoard,
    closeCard,
    /** その人の 前に 行って カードを 開く（右下の リストの「広場へ」） */
    openFor(userId) {
      const p = people.find((q) => q.f.userId === userId);
      if (!p) return;
      // その人の 前の 少し 横に 立って、その人の ほうを 向く（自分の 体で かくれないように）
      const a = p.obj.rotation.y + 0.6;
      [me.x, me.z] = pushOut(p.x + Math.sin(a) * 2.6, p.z + Math.cos(a) * 2.6, ME_R);
      me.heading = Math.atan2(p.x - me.x, p.z - me.z) + 0.35;
      camHeading = me.heading;
      camPos.set(me.x - Math.sin(me.heading) * 5.4, 3, me.z - Math.cos(me.heading) * 5.4);
      dismissed = null;
      openCard(p, true);
    },
    say,
    /** 自分の 名前・色を 変える（ログインしている人が 変わったとき） */
    setMe(info) {
      meTag.innerHTML = `<span class="w3-name">${esc(info?.name || "あなた")}</span>`;
      if (info?.color) player.traverse((m) => { if (m.material?.color && m.material !== eyeMat && m.geometry?.type !== "CircleGeometry") m.material.color.set(info.color); });
    },
    destroy() {
      stop(); ro.disconnect();
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      renderer.dispose(); root.remove(); host.classList.remove("is-3d");
    },
  };
}

// ═══════════════════════════════════════════════════════════════
//  ホーム：スタッピーと おしゃべり（ローカル AI）・予定の 管理 ★ 自由に書きかえてよい
//  スタッピーを 押すと、すぐ となりに ふきだしの 形の 窓が 開く（js/main.js の mountStappyChat）
//
//  おしゃべり … 話しかけると、PC の中の AI（Ollama の gemma3:4b）が スタッピーとして 返事をする
//                返事は 1 文字ずつ 出る。会話は DB（home_stappy_chat）に 入る
//                スタッピーは 今日・今週の 勉強時間や ログイン日数、予定を 知っている（main.js の context から もらう）
//  予定　　　 … 「予定」の タブで 足す・終わった・消す。会話で「あしたの 10時に テスト」と 頼むと、
//                スタッピーが 提案の カードを 出す →「追加する」を 押すと 入る（DB の home_schedule）
//
//  Rust の 窓口は rust/main.rs の stappy_〇〇（中身は rust/stappy.rs ＝ AI、rust/stappy_db.rs ＝ DB）
//  返事の 受け取りかた：stappy_send で 受け取り箱の 番号を もらう → stappy_poll で 何度も のぞく（POLL_MS ごと）
//
//  使い方（main.js）
//    const chat = mountStappyChat({
//      app,                            … ホームの app
//      anchor: () => 要素,             … 窓を となりに 出す 相手（スタッピー）
//      context: () => ({ … }),         … 今の ようす（名前・学習時間・ログイン日数。rust/stappy.rs の Context）
//      onOpenChange: (open) => {},     … 開いた ／ 閉じた
//      onSchedules: (list) => {},      … 予定を 読みなおしたとき（スタッピーの ひとことに 使う）
//    });
//    chat.open() ／ chat.close() ／ chat.isOpen() ／ chat.refreshSchedules()
// ═══════════════════════════════════════════════════════════════
import { IMAGES } from "../../../object/character/images.js";   // スタッピーの 顔（窓の 左上）

const POLL_MS = 80;          // 返事の 受け取り箱を のぞく 間（ミリ秒）
const TYPE_MS = 28;          // 1 文字ずつ 出す 間（ミリ秒）。おくれているときは まとめて 出して 追いつく
const SLOW_MS = 8000;        // これだけ 待っても 返事が 来なければ「はじめは 準備に 時間が かかるよ」を 出す
const HISTORY = 10;          // AI に 送る 前の やりとりの 数
const MAX_INPUT = 2000;      // 1 回に 送れる 文字の 数（rust/stappy.rs の MAX_INPUT と 同じ）
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];

/** はじめて 開いたときの スタッピーの ことば（DB には 入れない） */
const WELCOME = "ホー！ぼくに なんでも 話しかけてね。\n勉強の 質問・今日の 記録・予定の 管理も まかせて！";
/** 下に 出す「話しかけの れい」（押すと そのまま 送る） */
const SUGGESTS = ["今日の 記録を 教えて", "勉強の やる気が 出ないよ", "あしたの 予定を 追加したい", "二次関数の 頂点の 求め方は？"];

/** 線の アイコン（ほかの 画面と 同じ 形の 書き方） */
const ICONS = {
  send: '<path d="M4 12 20 4l-4 16-4-7-8-1Z"/><path d="m12 13 8-9"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chat: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  alert: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
};
const icon = (name) => `<svg class="sc-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** 要素を作る（文字は textContent で入れるので、AI の 返事に 記号が あっても 安全） */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}
/** ボタンを作る（アイコン ＋ 文字） */
function button(className, iconName, text, title) {
  const b = el("button", className);
  b.type = "button";
  b.innerHTML = iconName ? icon(iconName) : "";
  if (text) b.append(el("span", "", text));
  if (title) { b.title = title; b.setAttribute("aria-label", title); }
  return b;
}

const pad = (n) => String(n).padStart(2, "0");
/** 日付の 形（2026-12-14）。DB の 予定と 同じ */
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** "2026-12-14" → Date（その日の 0 時） */
const toDate = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
/** "2026-12-14" →「今日 12月14日（月）」「あした …」「12月16日（水）」 */
function dayLabel(key) {
  const d = toDate(key), t = new Date();
  const diff = Math.round((d - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
  const base = `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
  return diff === 0 ? `今日 ${base}` : diff === 1 ? `あした ${base}` : diff === 2 ? `あさって ${base}` : base;
}
const reduced = () => document.documentElement.classList.contains("reduce-motion");

// ───────── AI の 返事を 画面用に する ─────────
/** 予定の 命令（[[予定追加|…]]）を かくす。とちゅうまで 届いた 命令も かくす */
const visible = (raw) => raw
  .replace(/\[\[[^\]]*\]\]/g, "")
  .replace(/\[\[[^\]]*\]?$/, "")
  .replace(/\[$/, "")
  .replace(/\n{3,}/g, "\n\n")
  .trimEnd();
/** 絵文字は 出さない（線の アイコンで そろえているため） */
const noEmoji = (s) => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "");
/** かんたんな 書式だけ 読む：**太字**・`コード`・行の はじめの「- 」「* 」→「・」・「# 見出し」→ ふつうの 文 */
function render(text) {
  const frag = document.createDocumentFragment();
  const lines = noEmoji(text).split("\n");
  lines.forEach((line, i) => {
    if (i) frag.append(document.createElement("br"));
    line = line.replace(/^\s*#{1,6}\s+/, "").replace(/^(\s*)[-*]\s+/, "$1・");
    // **太字** と `コード` を 分けて 入れる（とちゅうで 切れている ** は そのまま 文字として 出す）
    for (const part of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
      if (!part) continue;
      if (/^\*\*[^*]+\*\*$/.test(part)) frag.append(el("b", "", part.slice(2, -2)));
      else if (/^`[^`]+`$/.test(part)) frag.append(el("code", "", part.slice(1, -1)));
      else frag.append(part);
    }
  });
  return frag;
}

export function mountStappyChat({ app, anchor, context, onOpenChange, onSchedules }) {
  // ───────── 窓の 形 ─────────
  const root = el("section", "sc");
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "スタッピーと おしゃべり");
  root.innerHTML = `
    <div class="sc-head">
      <span class="sc-face"><img src="${IMAGES.main}" alt="" draggable="false"></span>
      <div class="sc-title"><b>スタッピー</b><span class="sc-state"><i></i><span>AI を 確かめています…</span></span></div>
      <div class="sc-tabs" role="tablist">
        <button type="button" role="tab" class="sc-tab active" data-tab="chat">${icon("chat")}<span>おしゃべり</span></button>
        <button type="button" role="tab" class="sc-tab" data-tab="plan">${icon("calendar")}<span>予定</span><i class="sc-badge" hidden></i></button>
      </div>
      <button type="button" class="sc-close" title="閉じる（Esc）" aria-label="閉じる">${icon("x")}</button>
    </div>
    <div class="sc-page sc-chat" data-page="chat">
      <div class="sc-log" aria-live="polite"></div>
      <div class="sc-suggest"></div>
      <form class="sc-form">
        <textarea class="sc-input" rows="1" maxlength="${MAX_INPUT}" placeholder="話しかけてね（Enter で 送る）" title="Enter で 送る ／ Shift + Enter で 改行"></textarea>
        <button type="submit" class="sc-send" title="送る" aria-label="送る">${icon("send")}</button>
      </form>
    </div>
    <div class="sc-page sc-plan" data-page="plan" hidden>
      <form class="sc-plan-form">
        <input class="sc-plan-title" type="text" maxlength="100" placeholder="予定の 内容（例：数学の 小テスト）" required>
        <div class="sc-plan-when">
          <input class="sc-plan-date" type="date" required aria-label="日付">
          <input class="sc-plan-time" type="time" aria-label="時刻（なくてもよい）">
          <button type="submit" class="sc-btn is-primary">${icon("plus")}<span>追加</span></button>
        </div>
      </form>
      <div class="sc-plan-list"></div>
    </div>
    <span class="sc-tail" aria-hidden="true"></span>`;
  document.querySelector(".home")?.append(root) ?? document.body.append(root);

  const $ = (s) => root.querySelector(s);
  const log = $(".sc-log"), input = $(".sc-input"), send = $(".sc-send"), suggest = $(".sc-suggest");
  const stateText = $(".sc-state span"), stateDot = $(".sc-state i"), badge = $(".sc-badge");
  const planList = $(".sc-plan-list"), planForm = $(".sc-plan-form");

  // ───────── 今の ようす ─────────
  let opened = false;
  let loadedFor;              // 会話を 読みこんだ 人（undefined ＝ まだ）
  let turns = [];             // AI に 送る 前の やりとり [{ role, text }]
  let streaming = null;       // 返事を 受け取っている ところ { id, stop }
  let schedules = [];         // 予定（DB から）
  let canSchedule = false;    // 予定を 使えるか（ログインしていて、DB に つながっている）
  let planError = "";         // 予定を 読めなかった わけ
  let tab = "chat";
  let placedAt = null;        // 窓を 出したときの スタッピーの 場所（はなれたら しっぽを かくす）

  const userId = () => app.user?.userId ?? null;
  /** Rust を 呼ぶ（ブラウザで 開いたときは エラーになる） */
  const call = (name, args) => app.invoke(name, args);
  /** エラーの 文 */
  const errText = (e) => String(e?.message ?? e);
  /** ブラウザ（npm run dev）で 開いている（Rust が 無い） */
  const noRust = (e) => /npm run tauri dev/.test(errText(e)) || errText(e) === "test";

  // ───────── 置く 場所（スタッピーの となり。右に 入らなければ 左） ─────────
  function place() {
    const a = anchor?.();
    if (!a) return;
    const r = a.getBoundingClientRect();
    const W = Math.min(390, window.innerWidth - 24);
    const H = Math.min(560, window.innerHeight - 110);
    root.style.width = `${W}px`;
    root.style.height = `${H}px`;
    let side = "right";
    let left = r.right + 16;
    if (left + W > window.innerWidth - 12) { side = "left"; left = r.left - 16 - W; }
    if (left < 12) { side = "none"; left = Math.max(12, Math.min(window.innerWidth - W - 12, r.left + r.width / 2 - W / 2)); }
    const point = r.top + r.height * 0.42;   // しっぽの 先（スタッピーの 顔の あたり）
    const top = Math.max(96, Math.min(window.innerHeight - H - 12, point - H * 0.7));
    root.style.left = `${left}px`;
    root.style.top = `${top}px`;
    root.style.setProperty("--tail-y", `${Math.max(28, Math.min(H - 28, point - top))}px`);
    root.dataset.side = side;
    placedAt = { x: r.left, y: r.top };
  }
  /** スタッピーが 歩いて はなれたら、しっぽを かくす（もどってきたら また 出す） */
  const followTimer = setInterval(() => {
    if (!opened || !placedAt) return;
    const r = anchor?.()?.getBoundingClientRect();
    if (r) root.classList.toggle("is-away", Math.hypot(r.left - placedAt.x, r.top - placedAt.y) > 40);
  }, 300);

  // ───────── 開く・閉じる ─────────
  function open() {
    if (!opened) {
      opened = true;
      root.hidden = false;
      root.classList.remove("is-away");
      place();
      onOpenChange?.(true);
      checkStatus();
      if (loadedFor !== userId()) loadHistory();
      refreshSchedules();
    }
    (tab === "chat" ? input : $(".sc-plan-title")).focus({ preventScroll: true });
  }
  function close() {
    if (!opened) return;
    opened = false;
    root.hidden = true;
    onOpenChange?.(false);
  }

  // ───────── タブ ─────────
  function showTab(name) {
    tab = name;
    root.querySelectorAll(".sc-tab").forEach((b) => { b.classList.toggle("active", b.dataset.tab === name); b.setAttribute("aria-selected", String(b.dataset.tab === name)); });
    root.querySelectorAll(".sc-page").forEach((p) => { p.hidden = p.dataset.page !== name; });
    if (name === "plan") drawPlans();
    (name === "chat" ? input : $(".sc-plan-title")).focus({ preventScroll: true });
  }

  // ───────── AI が 起きているか（上の 名前の 下に 出す） ─────────
  let aiReady = null;   // true 起きている ／ false 起きていない ／ null まだ わからない
  function setState(kind, text) {
    stateDot.className = `is-${kind}`;   // ok ／ ng ／ wait
    stateText.textContent = text;
  }
  async function checkStatus() {
    setState("wait", "AI を 確かめています…");
    try {
      const st = await call("stappy_status");
      aiReady = st.running && st.hasModel;
      if (aiReady) setState("ok", `AI（${st.model}）が 起きているよ`);
      else if (st.running) setState("ng", `AI の データ（${st.model}）が ありません`);
      else setState("ng", "AI（Ollama）が ねています");
      drawNotice(st.running ? (st.hasModel ? null : "no_model") : "offline");
    } catch (e) {
      aiReady = false;
      setState("ng", noRust(e) ? "アプリの 中で 使えます" : "AI を 確かめられません");
      drawNotice(noRust(e) ? "browser" : "other", errText(e));
    }
  }

  /** うまく 話せないときの 案内（会話の いちばん上に 出す。直ったら 消える） */
  function drawNotice(kind, detail = "") {
    log.querySelector(".sc-notice")?.remove();
    if (!kind) return;
    const box = el("div", "sc-notice");
    const head = el("div", "sc-notice-head");
    head.innerHTML = icon("alert");
    const body = el("div", "sc-notice-body");
    const steps = el("ol", "sc-steps");
    const step = (text, code, after = "") => { const li = el("li", "", text); if (code) li.append(" ", el("code", "", code), after); steps.append(li); };
    if (kind === "offline") {
      head.append(el("b", "", "AI が 起きていないよ"));
      body.append(el("p", "", "スタッピーと 話すには、PC で AI（Ollama）を 動かしておく 必要が あるよ。"));
      step("Ollama を 起動する（スタートメニューの「Ollama」か、コマンドで", "ollama serve", "）");
      step("はじめてなら、AI の データを 入れる：", "ollama pull gemma3:4b");
      step("下の「もう一度 確かめる」を 押す");
    } else if (kind === "no_model") {
      head.append(el("b", "", "AI の データが 入っていないよ"));
      body.append(el("p", "", "Ollama は 動いているけど、スタッピーが 使う AI（gemma3:4b）が まだ 入っていないみたい。"));
      step("コマンド（PowerShell）で 実行する：", "ollama pull gemma3:4b");
      step("終わったら「もう一度 確かめる」を 押す");
    } else if (kind === "browser") {
      head.append(el("b", "", "アプリの 中で 話せるよ"));
      body.append(el("p", "", "スタッピーとの 会話は、npm run tauri dev で 開いた アプリの 中で 使えます（ブラウザでは 使えません）。"));
    } else {
      head.append(el("b", "", "AI を 確かめられなかったよ"));
      body.append(el("p", "", detail));
    }
    if (steps.children.length) body.append(steps);
    box.append(head, body);
    if (kind !== "browser") {
      const again = button("sc-btn", "refresh", "もう一度 確かめる");
      again.addEventListener("click", checkStatus);
      box.append(again);
    }
    log.prepend(box);
  }

  // ───────── 会話を 出す ─────────
  /** 下の はしの 近くを 見ているときだけ、いちばん下まで 動かす（上を 読みかえしているときは 動かさない） */
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const toBottom = (force) => { if (force || nearBottom()) log.scrollTop = log.scrollHeight; };

  /** ことばを 1 つ 足す（role：user 自分 ／ stappy スタッピー）。返事を 入れる 場所（.sc-text）を 返す */
  function addMessage(role, text, { at, note } = {}) {
    const row = el("div", `sc-msg is-${role}`);
    if (role === "stappy") {
      const face = el("span", "sc-msg-face");
      face.innerHTML = `<img src="${IMAGES.main}" alt="" draggable="false">`;
      row.append(face);
    }
    const bubble = el("div", "sc-bubble");
    const body = el("div", "sc-text");
    if (text) body.append(role === "stappy" ? render(text) : text);
    bubble.append(body);
    if (at) bubble.append(el("time", "sc-at", at.slice(5).replace("-", "/")));
    if (note) bubble.append(el("p", "sc-note", note));
    row.append(bubble);
    log.append(row);
    toBottom(true);
    return { row, bubble, body };
  }

  /** これまでの 会話を DB から 読む（ゲスト・DB に つながっていない ときは あいさつだけ） */
  async function loadHistory() {
    const uid = userId();
    loadedFor = uid;
    turns = [];
    log.querySelectorAll(".sc-msg, .sc-day").forEach((n) => n.remove());
    let rows = [];
    let note = "";
    if (uid) {
      try { rows = await call("stappy_history", { userId: uid }); }
      catch (e) { if (!noRust(e)) note = `これまでの 会話を 読めなかったよ（${errText(e)}）`; }
    } else {
      note = "ゲストの ときは、会話は 保存されないよ（ログインすると おぼえておけるよ）";
    }
    if (loadedFor !== uid) return;   // 読んでいる あいだに 人が 変わった
    let lastDay = "";
    for (const r of rows) {
      const day = r.at.slice(0, 10);
      if (day !== lastDay) { log.append(el("div", "sc-day", dayLabel(day))); lastDay = day; }
      addMessage(r.role, r.text, { at: r.at.slice(0, 16) });
      turns.push({ role: r.role, text: r.text });
    }
    if (!rows.length) addMessage("stappy", app.user ? `${app.user.name} さん、${WELCOME}` : WELCOME, { note });
    else if (note) addMessage("stappy", "", { note });
    drawSuggest();
    toBottom(true);
  }

  /** 話しかけの れい（会話が 少ないときだけ 出す） */
  function drawSuggest() {
    suggest.replaceChildren();
    if (turns.length > 2 || streaming) return;
    for (const s of SUGGESTS) {
      const b = el("button", "sc-chip", s);
      b.type = "button";
      b.addEventListener("click", () => talk(s));
      suggest.append(b);
    }
  }

  // ───────── 話しかける → 返事を 1 文字ずつ 出す ─────────
  function setSending(on) {
    send.innerHTML = icon(on ? "stop" : "send");
    send.title = on ? "返事を 止める" : "送る";
    send.setAttribute("aria-label", send.title);
    send.classList.toggle("is-stop", on);
  }

  async function talk(text) {
    text = text.trim();
    if (!text || streaming) return;
    if (loadedFor !== userId()) await loadHistory();
    const now = new Date();
    addMessage("user", text, { at: `${dayKey(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}` });
    const history = turns.slice(-HISTORY);
    turns.push({ role: "user", text });
    input.value = "";
    grow();

    // スタッピーの 返事の 場所（はじめは「考え中…」）
    const reply = addMessage("stappy", "");
    reply.row.classList.add("is-thinking");
    reply.body.innerHTML = '<span class="sc-dots"><i></i><i></i><i></i></span>';
    const slow = setTimeout(() => { if (reply.row.classList.contains("is-thinking")) reply.bubble.append(el("p", "sc-note", "はじめは AI の 準備に 少し 時間が かかるよ…")); }, SLOW_MS);

    const job = { id: null, stop: false };
    streaming = job;
    setSending(true);
    drawSuggest();

    let start;
    try {
      start = await call("stappy_send", { userId: userId(), message: text, context: context?.() ?? {}, history });
    } catch (e) {
      clearTimeout(slow);
      finishError(reply, noRust(e) ? "browser" : "other", noRust(e) ? "スタッピーとの 会話は、アプリ（npm run tauri dev）の 中で 使えるよ。" : errText(e));
      return;
    }
    job.id = start.streamId;
    canSchedule = start.canSchedule;
    if (start.saveError) reply.row.previousElementSibling?.querySelector(".sc-bubble")?.append(el("p", "sc-note is-warn", `保存できなかったよ：${start.saveError}`));
    if (job.stop) call("stappy_stop", { streamId: job.id }).catch(() => {});

    // 1 文字ずつ 出す（届いた 文に 追いつくまで）
    let raw = "", shown = 0, done = null;
    const typer = setInterval(() => {
      const chars = Array.from(visible(raw));
      if (shown < chars.length) {
        if (reply.row.classList.contains("is-thinking")) { reply.row.classList.remove("is-thinking"); reply.bubble.querySelector(".sc-note")?.remove(); }
        shown = reduced() ? chars.length : Math.min(chars.length, shown + Math.max(1, Math.ceil((chars.length - shown) / 12)));
        reply.body.replaceChildren(render(chars.slice(0, shown).join("")));
        toBottom();
      } else if (done) {
        clearInterval(typer);
        finish(done);
      }
    }, TYPE_MS);

    // 受け取り箱を のぞく
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      let p;
      try { p = await call("stappy_poll", { streamId: job.id }); }
      catch (e) { p = { done: true, error: errText(e), errorCode: "other" }; }
      raw = p.text ?? raw;
      if (p.done) { done = p; break; }
    }
    clearTimeout(slow);

    function finish(p) {
      if (p.error) { finishError(reply, p.errorCode, p.error, raw); return; }
      const finalText = p.finalText ?? visible(raw);
      reply.row.classList.remove("is-thinking");
      reply.body.replaceChildren(render(finalText || (job.stop ? "（とちゅうで 止めたよ）" : "……")));
      if (finalText) turns.push({ role: "stappy", text: finalText });
      if (job.stop) reply.bubble.append(el("p", "sc-note", "とちゅうで 止めたよ"));
      if (p.saveError) reply.bubble.append(el("p", "sc-note is-warn", `保存できなかったよ：${p.saveError}`));
      for (const plan of p.plans ?? []) reply.bubble.append(planCard(plan));
      done = null;
      endStream();
      if (p.plans?.length) toBottom(true);   // 提案の カードが 見えるように
    }
  }
  function finishError(reply, code, message, raw = "") {
    reply.row.classList.remove("is-thinking");
    reply.row.classList.add("is-error");
    const part = visible(raw);
    reply.body.replaceChildren(render(part || (code === "offline" ? "ふぁ〜…ごめんね、今 ねむっていて 返事が できないみたい。" : "あれれ、うまく 返事が できなかったよ。")));
    reply.bubble.querySelector(".sc-note")?.remove();
    reply.bubble.append(el("p", "sc-note is-warn", message));
    if (code === "offline" || code === "no_model" || code === "browser") { setState("ng", code === "browser" ? "アプリの 中で 使えます" : code === "offline" ? "AI（Ollama）が ねています" : "AI の データが ありません"); drawNotice(code); log.scrollTop = 0; }
    endStream();
  }
  function endStream() {
    streaming = null;
    setSending(false);
    drawSuggest();
    toBottom();
  }

  // ───────── 予定の 提案（スタッピーの 返事の 下に 出す カード） ─────────
  function planCard(plan) {
    const card = el("div", `sc-plan-card is-${plan.kind}`);
    const what = { add: "予定を 追加する？", done: "終わったことに する？", delete: "予定を 消す？" }[plan.kind];
    card.append(el("b", "sc-plan-card-head", what));
    const line = el("div", "sc-plan-card-line");
    line.innerHTML = icon("calendar");
    line.append(el("span", "", `${dayLabel(plan.date)}${plan.time ? ` ${plan.time}` : ""}`));
    card.append(line, el("div", "sc-plan-card-title", plan.title));
    const btns = el("div", "sc-plan-card-btns");
    const yes = button(`sc-btn ${plan.kind === "delete" ? "is-danger" : "is-primary"}`, plan.kind === "delete" ? "trash" : "check",
      { add: "追加する", done: "終わった", delete: "消す" }[plan.kind]);
    const no = button("sc-btn", "", "やめる");
    btns.append(yes, no);
    card.append(btns);
    const result = (text, ok = true) => { btns.replaceWith(el("p", `sc-plan-card-result${ok ? "" : " is-warn"}`, text)); };
    no.addEventListener("click", () => result("やめたよ", false));
    yes.addEventListener("click", async () => {
      yes.disabled = no.disabled = true;
      const uid = userId();
      try {
        if (plan.kind === "add") await call("stappy_schedule_add", { userId: uid, title: plan.title, date: plan.date, time: plan.time ?? null });
        if (plan.kind === "done") await call("stappy_schedule_done", { userId: uid, scheduleId: plan.scheduleId, done: true });
        if (plan.kind === "delete") await call("stappy_schedule_delete", { userId: uid, scheduleId: plan.scheduleId });
        result({ add: "予定に 追加したよ", done: "終わったことに したよ。おつかれさま！", delete: "予定を 消したよ" }[plan.kind]);
        refreshSchedules();
      } catch (e) {
        yes.disabled = no.disabled = false;
        card.querySelector(".sc-note")?.remove();
        card.append(el("p", "sc-note is-warn", errText(e)));
      }
    });
    return card;
  }

  // ───────── 予定の タブ ─────────
  /** 予定を DB から 読みなおす（main.js にも わたす） */
  async function refreshSchedules() {
    const uid = userId();
    if (!uid) { schedules = []; canSchedule = false; planError = ""; drawPlans(); onSchedules?.([]); return; }
    try {
      const list = await call("stappy_schedules", { userId: uid });
      if (uid !== userId()) return;
      schedules = list; canSchedule = true; planError = "";
    } catch (e) {
      schedules = []; canSchedule = false; planError = noRust(e) ? "予定は、アプリ（npm run tauri dev）の 中で 使えるよ。" : errText(e);
    }
    drawPlans();
    onSchedules?.(schedules);
  }

  function drawPlans() {
    const today = dayKey(new Date());
    const left = schedules.filter((s) => s.date === today && !s.done).length;
    badge.hidden = !left;
    badge.textContent = left;
    planForm.hidden = !canSchedule;
    if (!$(".sc-plan-date").value) $(".sc-plan-date").value = today;
    planList.replaceChildren();
    if (!userId()) {
      const box = el("div", "sc-empty");
      box.append(el("p", "", "ログインすると、予定を スタッピーが 管理できるよ。"));
      const go = button("sc-btn is-primary", "", "ログインする");
      go.addEventListener("click", () => app.open("account"));
      box.append(go);
      planList.append(box);
      return;
    }
    if (planError) {
      const box = el("div", "sc-empty is-warn");
      box.append(el("p", "", planError));
      const again = button("sc-btn", "refresh", "もう一度 読む");
      again.addEventListener("click", refreshSchedules);
      box.append(again);
      planList.append(box);
      return;
    }
    if (!schedules.length) {
      planList.append(el("p", "sc-empty", "予定は まだ ないよ。上で 足すか、おしゃべりで「あしたの 10時に テスト」のように 頼んでね。"));
      return;
    }
    // 日ごとに まとめる（すぎたのに まだ 終わっていない ものは「すぎた 予定」に）
    const groups = new Map();
    for (const s of schedules) {
      const key = s.date < today ? "past" : s.date;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }
    for (const [key, list] of groups) {
      const g = el("section", `sc-group${key === "past" ? " is-past" : ""}`);
      g.append(el("h3", "", key === "past" ? "すぎた 予定（まだ 終わっていない）" : dayLabel(key)));
      const ul = el("ul", "sc-items");
      for (const s of list) ul.append(planItem(s, key === "past"));
      g.append(ul);
      planList.append(g);
    }
  }

  function planItem(s, past) {
    const li = el("li", `sc-item${s.done ? " is-done" : ""}`);
    const check = button("sc-check", "check", "", s.done ? "まだに もどす" : "終わった");
    check.setAttribute("aria-pressed", String(s.done));
    const when = el("span", "sc-item-time", past ? `${toDate(s.date).getMonth() + 1}/${toDate(s.date).getDate()}${s.time ? ` ${s.time}` : ""}` : (s.time ?? "—"));
    const title = el("span", "sc-item-title", s.title);
    const del = button("sc-del", "trash", "", "消す");
    li.append(check, when, title, del);
    check.addEventListener("click", async () => {
      check.disabled = true;
      try { await call("stappy_schedule_done", { userId: userId(), scheduleId: s.scheduleId, done: !s.done }); await refreshSchedules(); }
      catch (e) { check.disabled = false; app.notify?.({ type: "error", title: "予定を 変えられませんでした", message: errText(e) }); }
    });
    del.addEventListener("click", async () => {
      // まちがえて 消さないように、1 回目は「もう一度 押すと 消える」に する
      if (!del.classList.contains("is-confirm")) {
        del.classList.add("is-confirm");
        del.title = "もう一度 押すと 消えます";
        setTimeout(() => { del.classList.remove("is-confirm"); del.title = "消す"; }, 2500);
        return;
      }
      del.disabled = true;
      try { await call("stappy_schedule_delete", { userId: userId(), scheduleId: s.scheduleId }); await refreshSchedules(); }
      catch (e) { del.disabled = false; app.notify?.({ type: "error", title: "予定を 消せませんでした", message: errText(e) }); }
    });
    return li;
  }

  planForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $(".sc-plan-title"), date = $(".sc-plan-date"), time = $(".sc-plan-time");
    const btn = planForm.querySelector("button[type=submit]");
    if (!title.value.trim()) { title.focus(); return; }
    btn.disabled = true;
    try {
      await call("stappy_schedule_add", { userId: userId(), title: title.value.trim(), date: date.value, time: time.value || null });
      title.value = ""; time.value = "";
      await refreshSchedules();
      title.focus();
    } catch (err) {
      app.notify?.({ type: "error", title: "予定を 追加できませんでした", message: errText(err) });
    } finally {
      btn.disabled = false;
    }
  });

  // ───────── 入力 ─────────
  /** 入力らんを 文の 長さに 合わせて のばす（4 行まで） */
  function grow() {
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 104)}px`;
  }
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => {
    // 日本語の 変換中（isComposing）の Enter は 送らない
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); talk(input.value); }
  });
  $(".sc-form").addEventListener("submit", (e) => {
    e.preventDefault();
    if (streaming) {
      streaming.stop = true;
      if (streaming.id) call("stappy_stop", { streamId: streaming.id }).catch(() => {});
      return;
    }
    talk(input.value);
  });
  root.querySelectorAll(".sc-tab").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  $(".sc-close").addEventListener("click", close);
  const onKey = (e) => { if (e.key === "Escape" && opened) { e.preventDefault(); close(); } };
  document.addEventListener("keydown", onKey);
  // 窓の 中で 押した ← → は、広場の 切りかえに 伝えない（ボタンに いるときも）
  root.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.stopPropagation(); });
  const onResize = () => { if (opened) place(); };
  window.addEventListener("resize", onResize);

  // ログインしている人が 変わったら、その人の 会話・予定に
  app.onUserChange?.(() => {
    loadedFor = undefined;
    if (opened) loadHistory();
    refreshSchedules();
  });

  return {
    open, close,
    isOpen: () => opened,
    refreshSchedules,
    schedules: () => schedules,
    destroy() {
      clearInterval(followTimer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      root.remove();
    },
  };
}

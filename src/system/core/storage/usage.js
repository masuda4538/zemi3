// ═══════════════════════════════════════════════════════════════
//  アプリを開いている時間を計る（ホームの「使った時間」の円グラフで使う）
//
//  計るもの：左のプログラム学習〜問題作成（core/page-list.js の PAGES。ホームはのぞく）を、右に出しているあいだの時間
//    ・ホーム・記録・アチーブ・設定・アカウントを出しているときは計らない
//    ・ウィンドウを最小化しているあいだ（画面に見えていないとき）は計らない
//    ・ログインしているときだけ、ログイン ID ごとに記録する（ゲストのときは計らない）
//    ・30 秒ごと、ページを切りかえたとき、最小化したときに、ためた時間を記録に足す
//  呼んでいるところ：core/App.jsx の setUsagePage（開いているページが変わったら）
//
//  ★ 保存先：データベース（MariaDB の records_usage_time。人・アプリ・日付・時 ごとの 秒。src-tauri/src/records.rs）
//    読む … アプリ（ホーム・記録）を 開くときに、ロード画面の あいだに loadUsage() で DB から 読む（core/storage/app-data.js）
//    書く … 30 秒ごと・ページを 切りかえたとき・最小化したときに、ためた 時間を DB に 足す（invoke("records_add_usage")）
//    DB に つながっていないとき・ブラウザで 開いたとき（npm run dev）は 記録しない（足せなかった 時間は 捨てる）
//    ※ 前に 使っていた PC の 中の usage.json は もう 使わない（消しては いない）
//    読んだ 記録の 形（画面の 中で 持つ 形）：{ "ユーザ ID": { "2026-11-10": { "14": { "quiz": 300 }, "15": { … } } } }
//                     ↑ 日付ごと・時（0〜23 時）ごと・アプリごとの秒数（ホームの棒グラフで「何時に使ったか」を出すため）
//  窓の中（各アプリの js）からは app.usage("2026-11-01", "2026-11-30") で読めます（core/frame/bridge.js）
// ═══════════════════════════════════════════════════════════════
import { inTauri } from "./account.js";
import { currentUserId, callAccount } from "../../log_in/session.js";
import { PAGES } from "../page-list";

const FLUSH_MS = 30 * 1000;          // 30 秒ごとに記録に足す

const SKIP = ["home"];               // 計らないアプリ（ホーム）
/** 計るページ（プログラム学習〜タイマー）。ランキング（ranking.js）でも 使う */
export const APP_IDS = new Set(PAGES.map((p) => p.id).filter((id) => !SKIP.includes(id)));
let users = {};                      // DB から 読んだ 記録 { ユーザ ID: { "2026-11-10": { "14": { quiz: 秒 } } } }
let pending = new Map();             // まだ DB に 足していない 時間 { "人|日付|時|アプリ": 秒（小数も） }
let queue = Promise.resolve();       // DB との やりとりを 1 つずつ 順に する（読む と 書く が まざらないように）
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

/** 今計っているところ { who（ユーザ ID）, page, since（はじめた時刻 ms） }（計っていなければ null） */
let running = null;
let page = null;                     // 右に出しているページの id

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ───────── 読み込み・保存（DB） ─────────
/** 起動したときに 1 回だけ呼ぶ（src/main.jsx）：計る しくみを 動かす（記録は アプリを 開くときに loadUsage で 読む） */
export async function initUsage() {
  // 最小化したら止める・もどったら再開する。30 秒ごとに記録に足す
  document.addEventListener("visibilitychange", restart);
  setInterval(() => { if (running) restart(); }, FLUSH_MS);
}

/** ログインしている人の 記録を DB から 読みなおす（ホーム・記録の ページを 開くとき。core/storage/app-data.js）
 *  DB に つながっていなければ 何もしない（空の まま） */
export function loadUsage() {
  const who = currentUserId();
  if (!who || !inTauri) return Promise.resolve();
  queue = queue.then(async () => {
    try {
      const { usage } = await callAccount("records_load", { userId: who, appId: null, usage: true, study: false });
      const mine = {};
      for (const r of usage) {
        const day = (mine[r.date] ??= {});
        const h = (day[r.hour] ??= {});
        h[r.appId] = (h[r.appId] ?? 0) + r.sec;
      }
      users = { ...users, [who]: mine };
      notify();
    } catch (err) {
      console.warn("使った時間を データベースから 読めませんでした。", err);
    }
  });
  return queue;
}

/** たまった 時間を DB に 足す（1 秒に ならない 小数は 次に まわす）。足せたら 画面の 記録にも 入れる。足せなければ 捨てる */
function writeAll() {
  if (!inTauri) { pending.clear(); return; }   // ブラウザ（DB なし）は 記録しない
  const send = new Map();   // 人 → [{ date, hour, appId, sec }]
  for (const [key, sec] of pending) {
    const whole = Math.floor(sec);
    if (whole < 1) continue;
    const [who, date, hour, appId] = key.split("|");
    if (!send.has(who)) send.set(who, []);
    send.get(who).push({ date, hour: Number(hour), appId, sec: whole });
    const rest = sec - whole;
    if (rest > 0) pending.set(key, rest); else pending.delete(key);
  }
  for (const [who, rows] of send) {
    queue = queue.then(async () => {
      try {
        await callAccount("records_add_usage", { userId: who, rows });
        const mine = { ...(users[who] ?? {}) };
        for (const r of rows) {
          const day = { ...(mine[r.date] ?? {}) };
          const h = { ...(day[r.hour] ?? {}) };
          h[r.appId] = (h[r.appId] ?? 0) + r.sec;
          day[r.hour] = h;
          mine[r.date] = day;
        }
        users = { ...users, [who]: mine };
      } catch (err) {
        console.warn("使った時間を データベースに 記録できませんでした（記録しません）。", err);
      }
      notify();
    });
  }
}

// ───────── 計る ─────────
/** from〜to（ms）を「日付・時」ごとに分けて fn(日付, 時, 秒) を呼ぶ（0 時・ちょうどの時刻をまたいでも、それぞれに分ける） */
function eachHour(from, to, fn) {
  let t = from;
  while (t < to) {
    const d = new Date(t);
    const nextHour = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime();
    const end = Math.min(to, nextHour);
    fn(dayKey(d), d.getHours(), (end - t) / 1000);
    t = end;
  }
}

/** from〜to（ms）の時間を、DB に 送る まで ためておく（writeAll で 送る） */
function addTime(who, id, from, to) {
  eachHour(from, to, (key, hour, sec) => {
    const k = `${who}|${key}|${hour}|${id}`;
    pending.set(k, (pending.get(k) ?? 0) + sec);
  });
}

/** 今までの分を記録に足して、条件が合えば計りなおす（ページ・ログイン・最小化が変わったときにも呼ぶ） */
function restart() {
  const now = Date.now();
  if (running && now > running.since) {
    addTime(running.who, running.page, running.since, now);
    writeAll();
    notify();
  }
  const who = currentUserId();
  running = who && page && APP_IDS.has(page) && document.visibilityState !== "hidden"
    ? { who, page, since: now }
    : null;
}

/** 右に出しているページが変わったとき・ログインした人が変わったときに呼ぶ（core/App.jsx） */
export function setUsagePage(id) {
  page = id;
  restart();
}

/** アプリを閉じる前に呼ぶ：今までの分を記録に足す */
export function flushUsage() {
  restart();
}

// ───────── 調べる ─────────
/** ログインしている人の、from〜to（"2026-11-01"〜"2026-11-30"、両方ふくむ）の時間（ゲストなら null）
 *  {
 *    total:  合計の秒,
 *    apps:   { programming: 秒, quiz: 秒, … },                  … アプリごと
 *    days:   その中で使った日の数,
 *    byDay:  { "2026-11-10": { total: 秒, apps: { … } }, … },     … 日ごと（週・月・年の棒グラフ・カレンダー用）
 *    byHour: [{ total: 秒, apps: { … } } × 24]（0 時〜23 時）     … 時ごと（1 日の棒グラフ用。期間の中を足したもの）
 *  } */
export function getUsage(from, to) {
  const who = currentUserId();
  if (!who) return null;
  const empty = () => ({ total: 0, apps: {} });
  const out = { total: 0, apps: {}, days: 0, byDay: {}, byHour: Array.from({ length: 24 }, empty) };
  const add = (key, hour, id, sec) => {
    if (!APP_IDS.has(id) || !sec) return;   // 前に記録したホームの時間などは数えない
    out.total += sec;
    out.apps[id] = (out.apps[id] ?? 0) + sec;
    const day = (out.byDay[key] ??= empty());
    day.total += sec;
    day.apps[id] = (day.apps[id] ?? 0) + sec;
    if (hour != null) {
      out.byHour[hour].total += sec;
      out.byHour[hour].apps[id] = (out.byHour[hour].apps[id] ?? 0) + sec;
    }
  };
  for (const [key, day] of Object.entries(users[who] ?? {})) {
    if (key < from || key > to) continue;
    for (const [k, v] of Object.entries(day)) {
      if (typeof v === "number") add(key, null, k, v);                         // 前の形（何時かは分からない）
      else for (const [id, sec] of Object.entries(v)) add(key, Number(k), id, sec);   // 時ごとの形
    }
  }
  // まだ DB に 足していない 分（送っている とちゅう）と、今計っている分も入れる
  for (const [k, sec] of pending) {
    const [w, key, hour, id] = k.split("|");
    if (w === who && key >= from && key <= to) add(key, Number(hour), id, sec);
  }
  if (running && running.who === who) {
    eachHour(running.since, Date.now(), (key, hour, sec) => { if (key >= from && key <= to) add(key, hour, running.page, sec); });
  }
  out.days = Object.keys(out.byDay).length;
  return out;
}

/** 記録が増えたときに fn() を呼ぶ。やめるときは返ってきた関数を呼ぶ */
export function onUsageChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

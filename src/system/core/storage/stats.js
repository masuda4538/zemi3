// ═══════════════════════════════════════════════════════════════
//  アプリごとの学習時間の内訳と大事な数（記録のページ src/system/pages/records に出す）
//
//  内訳の名前は time、大事な数の名前と単位は stats に書きます（src/system/home_setting/<アプリの id>.js）。
//  大事な数は、各アプリの JS から入れます
//    app.addStat("solved") … 1 つ増やす / app.setStat("streak", 3) … 今の数を決める / app.stat("solved") … 今の数
//  時間は、各アプリの JS から計ります（core/frame/bridge.js が app に付ける）
//    app.startStudy("solve") … 計りはじめる / app.stopStudy() … やめる（ページを閉じても止まる）
//    app.addStudyTime("solve", 秒) … 自分で計った時間を足す
//  記録のページは getAllStats() で全部のアプリの時間を読み、onStatsChange で変わったら描き直します（窓の中からは app.stats()）。
//  home_setting にない id の時間は入りません。開発中はコンソールに警告が出ます（書きまちがいに気づけるように）。
//
//  ★ 保存先：データベース（MariaDB。src-tauri/src/records.rs）
//      学習時間の内訳 … records_study_time（人・アプリ・内訳・日付 ごとの 秒。画面では これまでの 合計を 出す）
//      大事な数       … records_user_stat（人・アプリ・数の キー）
//    読む … アプリを 開くときに、ロード画面の あいだに loadStats(アプリの id) で その アプリの 分を 読む
//           記録の ページは loadStats(null) で 全部の アプリを 読む（core/storage/app-data.js）
//    書く … addStudyTime・setStat の たびに DB に 送る（画面には すぐ 出して、送れなかったら もとに もどす）
//    DB に つながっていないとき・ブラウザで 開いたとき（npm run dev）は 記録しない
//    大事な数は、その アプリの 分を DB から 読んでからでないと 変えない（読む前の 0 で 上書きしないように）
//    ※ 前に 使っていた PC の 中の stats.json は もう 使わない（消しては いない）
//    画面の 中で 持つ 形：{ "ユーザ ID": { "quiz:answered": 30, "quiz:time:make": 600 } }（time: の付いたものは学習時間の秒。ほかは大事な数）
// ═══════════════════════════════════════════════════════════════
import { inTauri } from "./account.js";
import { currentUserId, callAccount } from "../../log_in/session.js";
import { PAGES } from "../page-list";

/** アプリの id → { stats: [{ id, name, unit }], time: [{ id, name }] }（home_setting/<id>.js の export default） */
const SETTINGS = Object.fromEntries(
  Object.entries(import.meta.glob("../../home_setting/*.js", { eager: true, import: "default" }))
    .map(([path, def]) => [path.match(/([^/]+)\.js$/)[1], def ?? { stats: [], time: [] }]),
);

let users = {};     // DB から 読んだ 記録 { ユーザ ID: { "quiz:answered": 30, "quiz:time:make": 600 } }
const loadedApps = new Set();   // DB から 読んだ「人|アプリ」（読んだ アプリだけ 大事な数を 変えられる）
let queue = Promise.resolve();  // DB との やりとりを 1 つずつ 順に する
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());
const pad = (n) => String(n).padStart(2, "0");
const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ───────── 読み込み・保存（DB） ─────────
/** 起動したときに呼ぶ（src/main.jsx）。記録は アプリを 開くときに loadStats で 読むので、ここでは 何もしない */
export async function initStats() {}

/** 学習時間の内訳と 大事な数を DB から 読みなおす。appId … その アプリの 分だけ（null なら 全部の アプリ） */
export function loadStats(appId = null) {
  const who = currentUserId();
  if (!who || !inTauri) return Promise.resolve();
  queue = queue.then(async () => {
    try {
      const { study, stats } = await callAccount("records_load", { userId: who, appId, usage: false, study: true });
      const apps = appId ? [appId] : Object.keys(SETTINGS);
      // 読んだ アプリの 分を 入れかえる（ほかの アプリの 分は そのまま）
      const mine = Object.fromEntries(Object.entries(users[who] ?? {}).filter(([k]) => !apps.includes(k.split(":")[0])));
      for (const r of study) mine[`${r.appId}:time:${r.timeKey}`] = r.sec;
      for (const r of stats) mine[`${r.appId}:${r.statKey}`] = r.value;
      users = { ...users, [who]: mine };
      apps.forEach((a) => loadedApps.add(`${who}|${a}`));
      notify();
    } catch (err) {
      console.warn("学習時間・大事な数を データベースから 読めませんでした。", err);
    }
  });
  return queue;
}

/** DB に 送る。送れなかったら undo() で 画面の 数を もとに もどす（記録しない） */
function send(name, args, undo) {
  queue = queue.then(() => callAccount(name, args)).catch((err) => {
    console.warn("学習の記録を データベースに 保存できませんでした（記録しません）。", err);
    undo();
    notify();
  });
}

// ───────── 学習時間を足す・調べる ─────────
/** 学習時間の内訳の id か（home_setting の time にあるか） */
function knownTime(appId, timeId) {
  const ok = SETTINGS[appId]?.time?.some((t) => t.id === timeId);
  if (!ok && import.meta.env.DEV) console.warn(`学習時間「${appId}:${timeId}」は home_setting/${appId}.js の time にありません。{ id: "${timeId}", name: "…" } を足してください。`);
  return ok;
}

/** 学習時間（秒）を足す。足したあとの秒が返る */
export function addStudyTime(appId, timeId, seconds) {
  const userId = currentUserId();
  const sec = Number(seconds);
  if (!userId || !(sec > 0) || !knownTime(appId, timeId)) return 0;
  if (!inTauri) return 0;   // DB が ないときは 記録しない
  const key = `${appId}:time:${timeId}`;
  const mine = users[userId] ?? {};
  const total = Math.round(((mine[key] ?? 0) + sec) * 10) / 10;
  users = { ...users, [userId]: { ...mine, [key]: total } };
  notify();
  const whole = Math.round(sec);   // DB は 秒（整数）
  if (whole > 0) {
    send("records_add_study", { userId, appId, timeKey: timeId, date: today(), sec: whole }, () => {
      const m = users[userId] ?? {};
      users = { ...users, [userId]: { ...m, [key]: Math.max(0, (m[key] ?? 0) - sec) } };
    });
  }
  return total;
}

/** home_setting の stats にある id か（なければ開発中だけ警告） */
function known(appId, statId) {
  const ok = SETTINGS[appId]?.stats?.some((x) => x.id === statId);
  if (!ok && import.meta.env.DEV) console.warn(`「${appId}:${statId}」は home_setting/${appId}.js の stats にありません。{ id: "${statId}", name: "…", unit: "…" } を足してください。`);
  return ok;
}

/** 大事な数の今の数（ログインしていない・まだ入れていないときは 0） */
export const getStat = (appId, statId) => users[currentUserId()]?.[`${appId}:${statId}`] ?? 0;

/** 大事な数を value にする。決めた数が返る */
export function setStat(appId, statId, value) {
  const userId = currentUserId();
  if (!userId || !known(appId, statId)) return 0;
  if (!inTauri) return 0;   // DB が ないときは 記録しない
  const key = `${appId}:${statId}`;
  const mine = users[userId] ?? {};
  if (!loadedApps.has(`${userId}|${appId}`)) {   // まだ DB から 読んでいない（読めなかった）→ 変えない
    console.warn(`「${appId}:${statId}」は まだ データベースから 読めていないので 変えません。`);
    return mine[key] ?? 0;
  }
  const n = Math.max(0, Math.floor(Number(value) || 0));
  if (mine[key] === n) return n;
  const before = mine[key];
  users = { ...users, [userId]: { ...mine, [key]: n } };
  notify();
  send("records_set_stat", { userId, appId, statKey: statId, value: n }, () => {
    const m = { ...(users[userId] ?? {}) };
    if (before === undefined) delete m[key]; else m[key] = before;
    users = { ...users, [userId]: m };
  });
  return n;
}

/** 大事な数を amount だけ増やす。増えたあとの数が返る */
export const addStat = (appId, statId, amount = 1) => setStat(appId, statId, getStat(appId, statId) + amount);

/** 記録のページ用：アプリごとの学習時間の内訳と大事な数（左のサイドバーと同じ順。home_setting があるアプリだけ）
 *  [{ app: { id, name, icon }, time: [{ id, name, sec }], stats: [{ id, name, unit, value }] }] */
export function getAllStats() {
  const mine = users[currentUserId()] ?? {};
  return PAGES.filter((p) => SETTINGS[p.id]?.time?.length || SETTINGS[p.id]?.stats?.length).map((p) => ({
    app: { id: p.id, name: p.name, icon: p.icon },
    time: (SETTINGS[p.id].time ?? []).map((t) => ({ id: t.id, name: t.name, sec: mine[`${p.id}:time:${t.id}`] ?? 0 })),
    stats: (SETTINGS[p.id].stats ?? []).map((x) => ({ id: x.id, name: x.name, unit: x.unit ?? "", value: mine[`${p.id}:${x.id}`] ?? 0 })),
  }));
}

/** 学習時間・大事な数が変わったときに fn() を呼ぶ。やめるときは返ってきた関数を呼ぶ */
export function onStatsChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

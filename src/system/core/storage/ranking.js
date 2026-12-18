// ═══════════════════════════════════════════════════════════════
//  ホームの 掲示板の ランキングに 出す、ほかの 人の 勉強時間と 連続ログイン日数（データベースから 読む）
//  使っているところ：core/storage/app-data.js（ホームを 開くとき に loadRanking）・core/frame/bridge.js（app.studyOf）
//    loadRanking(ids) … 自分・DB の フレンド・ids の 人の 時間を DB から 読む（invoke("records_ranking")。src-tauri/src/records.rs）
//    getRanking(userId) … その人の { todaySec, weekSec, lastWeekSec, totalSec, streak }（まだ 読んでいない・DB に いない人は null）
//  数える アプリは usage.js と 同じ（プログラム学習〜タイマー。ホームは 数えない）。週は 月曜日から（ホームと 同じ）
//  DB に つながっていないとき・ブラウザで 開いたときは 何も 読まない（ホームは 仮の データの まま）
// ═══════════════════════════════════════════════════════════════
import { inTauri } from "./account.js";
import { currentUserId, callAccount } from "../../log_in/session.js";
import { APP_IDS } from "./usage.js";

let ranks = new Map();   // ユーザ ID → { todaySec, weekSec, lastWeekSec, totalSec, streak }
const pad = (n) => String(n).padStart(2, "0");
const day = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 自分・DB の フレンド・ids の 人の 時間を DB から 読む */
export async function loadRanking(ids = []) {
  const me = currentUserId();
  if (!me || !inTauri) return;
  const t = new Date();
  const monday = new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7));
  const lastMonday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7);
  try {
    const rows = await callAccount("records_ranking", {
      userId: me, ids: [...new Set(ids)], apps: [...APP_IDS], today: day(t), monday: day(monday), lastMonday: day(lastMonday),
    });
    ranks = new Map(rows.map((r) => [r.userId, { todaySec: r.todaySec, weekSec: r.weekSec, lastWeekSec: r.lastWeekSec, totalSec: r.totalSec, streak: r.streak }]));
  } catch (err) {
    console.warn("ランキングの 時間を データベースから 読めませんでした。", err);
  }
}

/** その人の 時間（読んでいなければ null） */
export const getRanking = (userId) => ranks.get(userId) ?? null;

// ═══════════════════════════════════════════════════════════════
//  アプリ（ページ）を 開くときに、その アプリに 必要な データを データベースから 読む
//  使っているところ：core/components/AppFrame.jsx（HTML の アプリ。ロード画面の あいだに 読む）
//                    core/App.jsx（記録の ページなど React の ページ。読みおわってから 画面を 出す）
//  読みおわったら（読めなくても）ロード画面を 閉じて アプリを 開く
//
//  どの アプリで 何を 読むか（下の LOADERS。アプリを 増やしたら ここに 足す）
//    home    … アプリを 開いていた 時間（自分）・ランキング（フレンドと おすすめの人の 時間・連続日数）・ログインした日
//    records … アプリを 開いていた 時間・全部の アプリの 学習時間の内訳と 大事な数・ログインした日
//    home_setting/<id>.js が ある アプリ（プログラム学習・情報収集・図鑑・問題作成・タイマー）… その アプリの 内訳と 大事な数
//  読むのは PC の 中の データベース（SQLite。src-tauri/src/local.rs）なので、オフラインでも 読める
//  ログインしていない・ブラウザで 開いた（Rust なし）ときは 何も 読まない
//  DB が 返事を しないときも、TIMEOUT_MS たったら あきらめて 開く
// ═══════════════════════════════════════════════════════════════
import { inTauri } from "./account.js";
import { currentUserId, dbReady } from "../../log_in/session.js";
import { loadUsage } from "./usage.js";
import { loadStats } from "./stats.js";
import { loadRanking } from "./ranking.js";
import { refreshLoginDays } from "./logins.js";
import { FRIENDS_SAMPLE } from "../../pages/friends/friends-sample.js";                  // ホームの 広場の フレンド（仮の 一覧）
import { RECOMMEND_SAMPLE } from "../../application/home/js/recommend-sample.js";       // ホームの おすすめの人（仮の 一覧）

const TIMEOUT_MS = 8000;   // これ以上 かかったら 読むのを 待たずに 開く（ミリ秒）

/** home_setting/<id>.js が ある アプリ（学習時間の内訳・大事な数が ある） */
const STAT_APPS = new Set(Object.keys(import.meta.glob("../../home_setting/*.js")).map((p) => p.match(/([^/]+)\.js$/)[1]));

/** アプリの id → 読む 仕事（Promise の 配列を 返す 関数） */
const LOADERS = {
  home: () => [loadUsage(), loadRanking([...FRIENDS_SAMPLE, ...RECOMMEND_SAMPLE].map((f) => f.userId)), refreshLoginDays()],
  records: () => [loadUsage(), loadStats(null), refreshLoginDays()],
};

const running = new Map();   // 読んでいる とちゅうの アプリ id → Promise（同じ アプリを 2 回 続けて 開いても 1 回だけ 読む）

/** id の アプリを 開く 前に、必要な データを 読む（読めなくても エラーに しない。おわったら resolve） */
export function loadAppData(id) {
  if (!running.has(id)) running.set(id, load(id).finally(() => running.delete(id)));
  return running.get(id);
}

async function load(id) {
  if (!currentUserId() || !inTauri) return;
  const jobs = LOADERS[id] ?? (STAT_APPS.has(id) ? () => [loadStats(id)] : null);
  if (!jobs) return;   // 読む ものが ない アプリ
  const work = (async () => {
    await dbReady();   // 起動した すぐ あとは MariaDB に つながるのを 少し 待つ（つながらなくても PC の 中から 読む）
    await Promise.allSettled(jobs());
  })();
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, TIMEOUT_MS))]);
}

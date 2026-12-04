// ═══════════════════════════════════════════════════════════════
//  ホーム：おすすめの広場に出す人（★ 仮のデータ。見た目のイメージ用）
//  おすすめの機能（だれを おすすめするか・フレンド申請を送る）は まだ作っていません。
//  使っているところ：ホームの おすすめの広場（js/main.js・js/plaza.js）
//  機能を作るときは、この配列の かわりに、本当の おすすめの人の 一覧をわたします（DB から とってくる など）。
//    name・userId・color・online・lastLogin・achieve … フレンドの データ（pages/friends/friends-sample.js）と同じ
//    reason … おすすめの わけ（カードに出す）
//    weekSec … 今週の勉強時間（秒）、streak … 連続日数（どちらも ★ 仮。おすすめの広場の 掲示板の ランキングに出す）
// ═══════════════════════════════════════════════════════════════
const ago = (min) => new Date(Date.now() - min * 60 * 1000);   // 今から min 分前

export const RECOMMEND_SAMPLE = [
  { name: "みさき", userId: "misaki", color: "#14b8a6", online: true, lastLogin: null, achieve: 54, reason: "同じ「問題作成」を よく使っています", weekSec: 4 * 3600 + 40 * 60, streak: 8 },
  { name: "そうた", userId: "sota", color: "#f97316", online: false, lastLogin: ago(50), achieve: 31, reason: "今週の 勉強時間が あなたと 近いです", weekSec: 1 * 3600 + 15 * 60, streak: 2 },
  { name: "りん", userId: "rin", color: "#eab308", online: true, lastLogin: null, achieve: 72, reason: "たろう さんの フレンドです", weekSec: 6 * 3600 + 5 * 60, streak: 15 },
];

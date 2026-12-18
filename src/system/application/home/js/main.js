// ═══════════════════════════════════════════════════════════════
//  ホーム：動き（普通の JavaScript） ★ 自由に書きかえてよい
//  index.html の <script type="module" src="./js/main.js"> で読まれています。
//    要素は $("id") で探す（document.getElementById の短い書き方。下で作っている）
//    app.user                   ログインしている人 { name, userId, avatar（画像。なければ ""） }（ゲストのときは null）
//    app.onUserChange(関数)     ログインしている人・名前・アイコンが変わったら呼ぶ
//    app.loginDays()            ログインした日 { days: ["2026-11-10", …], total, streak, best }（ゲストなら null）
//    app.usage(from, to)        その間にアプリを開いていた時間 { total: 秒, apps: { quiz: 秒, … }, days }（ゲストなら null）
//    app.open("records")        ほかのページを開く
//
//  ★ 書きかえやすいところ
//    drawUser    … いちばん上の帯の左はしの、アイコンと名前
//    drawLogin   … いちばん上の帯の、ログイン日数・連続日数
//    greet       … ホームを開いたときの、スタッピーのあいさつ（スタッピーのふきだし。GREETS で言葉を変えられる）
//    drawScene   … 広場の空（時間帯で 朝・昼・夕方・夜 の色に。1 分ごとに見直す）
//                 夜か ダークモードの ときは、街灯と ビルの まどが 光って、フクロウが 飛んできて 木に とまる（drawOwls。絵は object/park）
//    モード切替  … 名前の帯の 右はしの 太陽／月の ボタン：ダーク／ホワイトを 切りかえる（アプリ全体が 円の アニメーションで 切りかわる）
//    drawRecords … 左上の札（帯の すぐ下。今日／今週／これまでの時間・「記録を見る」ボタン）と、スタッピーのひとこと
//    広場        … フレンドが歩きまわる（js/plaza.js。★ 今は pages/friends/friends-sample.js の仮のフレンドで、見た目だけ）
//                 お気に入りの広場は まん中に掲示板（勉強時間ランキング）。フレンドもスタッピーも、掲示板の前では立ち止まらない
//    公園の景色  … PARKS（広場ごとの 地面と、街灯・ベンチ・噴水・遊具 などの 置き場所の 表。絵は object/park）
//    ポスト      … 左下。チャットの通知（だれから来たか）と、フレンド申請 だけを受け取る（js/mailbox.js。★ フレンドは仮の人たち）
//    openFriend  … 広場のカードの「くわしく見る」・ポストの送った人 → フレンドのページの「フレンド詳細」へ
//    openChat    … ポストのチャットの通知・広場の吹き出し → フレンドのページの その人とのチャットへ
//    3 つの広場  … まん中が お気に入りの広場（plazaFav。噴水の公園・掲示板・スタッピー）、
//                 右どなりが フレンドの広場（plazaOther。石だたみの広場。お気に入りではないフレンド）、
//                 左どなりが おすすめの広場（plazaRec。遊具の公園。★ 仮の おすすめの人：js/recommend-sample.js）
//                 ぐるっと つながっている（右へ：お気に入り → フレンド → おすすめ → お気に入り）。goPlaza(0 ／ 1 ／ 2) で 行き来する
//                 行き来するときは カットイン：ぼかした 次の広場が ななめに 入ってきて、くっきりする
//                 えらぶのは 左右の矢印・← → キー（長押ししても 1 つずつ。カットインの とちゅうは うけつけない）
//                 右上（名前の帯の すぐ下）には、今いる 広場の名前と スタッピーを いつも 出す（drawPlace。切りかえると ふわっと 入れかわる）
//                 右下の 広場の札の 項目を 押すと、その広場の人の リストが 出る（js/plaza-list.js。項目を 押しても 移動は しない）
//                 リストの 人を 押すと 開いて、アチーブ・おすすめの わけ と「広場へ」「くわしく」「チャット」。☆ で お気に入り
//                 「広場へ」で その人の いる広場へ（カットイン）行って、その人の カードを 開く
//                 カードの ☆ で お気に入りを切りかえると、その人は となりの広場へ歩いていく
//                 おすすめの人の カードは「フレンド申請を送る」（★ 今は イメージだけ。送ったことは この画面の あいだだけ 覚える）
//    吹き出し    … まだ見ていないチャットがあるフレンドの頭の上に「チャットが来たよ！」（いちばん新しいのが問題なら「問題を送ったよ！」。drawBubbles）
//    掲示板      … どの広場も 奥の まん中。その広場の人 ＋ 自分の、今週の勉強時間ランキング（js/ranking.js。掲示板の絵は object/board。フレンド・おすすめの人の時間は仮）
//    噴水・プール … お気に入りの広場の 噴水と、おすすめの広場の プールは、フレンドも スタッピーも よけて歩く
//    スタッピー … いちばん下の mountCharacter（言葉は src/system/object/character/lines.js で変えられる）
//                 マウスのほうへ体を向ける・近づくとよろこぶ（follow）、つかんで投げられる（grab）、丘の上をとことこ（stroll）、
//                 ホームの画面の中をおさんぽ（roam）、時間帯・今日の学習時間・今日の予定でしゃべる（talk）
//    おしゃべり  … スタッピーを 押すと、となりに ふきだしの 窓が 開いて、ローカル AI（Ollama の gemma3:4b）の スタッピーと 話せる
//                 「予定」の タブで 予定（スケジュール）を 管理する。会話・予定は DB に 入る（js/stappy-chat.js ・ rust/stappy.rs ・ rust/stappy_db.rs）
//                 今日の 予定が あると、ホームを 開いたときに スタッピーが 教えてくれる（remindPlans）
//  くわしい記録（グラフ）は、左のサイドバーの「記録」のページ（src/system/pages/records）で見る
//  スタッピー（キャラクター）と広場の「もの」は src/system/object/ にまとめてある（絵・動き・見た目）。ここでは置く場所とふきだしだけ決める
// ═══════════════════════════════════════════════════════════════
import { mountCharacter } from "../../../object/character/character.js";   // スタッピー（src/system/object/character）
import { mountStappyChat } from "./stappy-chat.js";                      // スタッピーと おしゃべり・予定（押すと 開く 窓）
import { IMAGES } from "../../../object/character/images.js";              // スタッピーの絵（右上の 広場の名前の となりに出す）
// 広場の「もの」（絵と見た目。src/system/object）
import { drawPost } from "../../../object/post/post.js";               // 赤い丸ポスト
import { drawBackdrop, drawGround, drawProps, mountPigeons, mountOwl } from "../../../object/park/park.js";   // 公園の 景色と もの（街なみ・地面・街灯・ベンチ・噴水・遊具・ハト・フクロウ）
import { mountPlaza } from "./plaza.js";                              // 広場のフレンド（★ 今は見た目のイメージだけ）
import { RECOMMEND_SAMPLE } from "./recommend-sample.js";            // おすすめの広場の人（★ 仮のデータ）
import { FRIENDS_SAMPLE } from "../../../pages/friends/friends-sample.js";   // 仮のフレンド（フレンドのページと同じ）
import { mountMailbox } from "./mailbox.js";
import { mountRanking } from "./ranking.js";                          // 広場の掲示板（今週の勉強ランキング）
import { mountPlazaList } from "./plaza-list.js";                    // 右下の 札の 項目を 押すと出る、その広場の人の リスト
import { REQUEST_SAMPLE } from "../../../pages/friends/mail-sample.js";   // 届いたフレンド申請（仮のデータ）
import { stampOf } from "../../../pages/friends/stamps.js";                 // スタンプの名前（チャットの通知の文）
import { unreadChats, markAllRead } from "../../../pages/friends/chat-store.js";   // チャット（まだ見ていないもの）
import { requestFriend, requestChat } from "../../../pages/friends/open-friend.js";   // フレンドのページの「フレンド詳細」「チャット」を開く
import { loadFavorites, toggleFavorite } from "../../../pages/friends/favorites.js";   // お気に入りのフレンド（その PC の中に覚えておく）

/** アイコン（core/components/Icon.jsx と同じ形。ゲストのときのアイコンに使う） */
const ICONS = {
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
const icon = (name) => `<svg class="home-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ICONS.account}</svg>`;

/** 要素を作る（文字は textContent で入れるので、名前などに記号があっても安全） */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

/** id で要素を探す（document.getElementById の短い書き方） */
const $ = (id) => document.getElementById(id);

const pad = (n) => String(n).padStart(2, "0");
/** 日付の形（2026-11-03）。app.loginDays() の days・app.usage() と同じ */
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ───────── 1. いちばん上の帯の左はし：アイコンと名前 ─────────
const drawUser = () => {
  const user = app.user;   // ゲストなら null
  const box = $("user-avatar");
  box.replaceChildren();
  if (user?.avatar) {                     // アイコンの画像があるとき
    const img = el("img");
    img.src = user.avatar;
    img.alt = "";
    img.draggable = false;
    box.append(img);
  } else if (user) {                      // 画像がないとき：名前の 1 文字
    box.textContent = [...(user.name ?? "").trim()][0] ?? "?";
  } else {                                // ゲスト：人の形
    box.innerHTML = icon("account");
  }
  $("user-name").textContent = user ? user.name : "ゲスト";
  $("user-sub").textContent = user ? `ID：${user.userId}` : "ログインしていません";
};


// ───────── いちばん上の帯の右はし：ログイン日数・連続日数 ─────────
const drawLogin = () => {
  const info = app.loginDays();   // ゲストなら null
  $("login-stats").hidden = !info;
  $("go-login").hidden = !!info;
  if (!info) return;
  $("login-total").textContent = info.total;
  $("login-streak").textContent = info.streak;
  $("login-stats").title = `最高記録：${info.best} 日連続`;

  // ホームのアチーブ（achieve_setting/home.js）：ログイン日数を、そのままアチーブの数にする
  app.setProgress("streak-3", info.streak);   // 3 日連続
  app.setProgress("days-10", info.total);     // 合計 10 日
};

// ───────── 共通：時間の書き方 ─────────
/** 秒を「1時間23分」「12分」「40秒」の形にする */
function timeText(sec) {
  const s = Math.round(sec);
  if (s < 60) return `${s}秒`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}時間${m ? `${m}分` : ""}` : `${m}分`;
}

/** 今日・今週（月曜日から）・これまで の使った時間（秒）。ゲストなら null */
function studyTimes() {
  const t = new Date();
  const today = dayKey(t);
  const monday = dayKey(new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7)));
  const all = app.usage("2000-01-01", "2999-12-31");
  if (!all) return null;
  return {
    today: app.usage(today, today).total,
    week: app.usage(monday, today).total,
    all: all.total,
  };
}

// ───────── スタッピーのあいさつ（ホームを開いたとき。記録のカードのふきだしに 5 秒出して、いつもの言葉にもどる） ─────────
/** 時間ごとのあいさつ（[はじまりの時, ことば]。上から順に見て、いちばん最後に当てはまったもの） */
const GREETS = [
  [0, "こんばんは"],
  [5, "おはよう"],
  [11, "こんにちは"],
  [18, "こんばんは"],
];
let greetTimer = 0;
const greet = () => {
  const hour = new Date().getHours();
  const hello = GREETS.filter(([h]) => hour >= h).at(-1)[1];
  const user = app.user;
  const times = studyTimes();
  const line = !user ? "ログインすると、学んだ記録が残るよ。"
    : times.today > 0 ? `今日は ${timeText(times.today)} 学んだね。その調子！`
    : "今日もいっしょに学ぼう！";
  pop($("records-bubble"), `${user ? `${hello}、${user.name} さん！` : `${hello}！`}\n${line}`);   // \n のところで改行
  clearTimeout(greetTimer);
  greetTimer = setTimeout(() => { greetTimer = 0; drawRecords(); }, 5000);
};

// ───────── 広場の空（時間帯で色が変わる。css の .home-records-chara[data-time]） ─────────
/** 時間帯（[はじまりの時, 名前]）：5 時〜朝、10 時〜昼、16 時〜夕方、19 時〜夜 */
const SKY_TIMES = [[0, "night"], [5, "morning"], [10, "day"], [16, "evening"], [19, "night"]];
const drawScene = () => {
  const hour = new Date().getHours();
  const time = SKY_TIMES.filter(([h]) => hour >= h).at(-1)[1];
  // 3 つの広場と、ホーム全体（ポストの色に使う）に付ける
  for (const el of [$("records-chara"), $("plaza-2"), $("plaza-3"), document.querySelector(".home")]) el.dataset.time = time;
  if (time !== lastTime) { lastTime = time; drawOwls(); }   // 夜に なった ／ 朝に なった → フクロウ
};
let lastTime = "";

// ───────── 右下の札：今日・今週・これまでの時間（くわしいグラフは記録のページで） ─────────
const drawRecords = () => {
  const times = studyTimes();   // ゲストなら null
  const info = app.loginDays();
  $("records-nums").hidden = !times;
  $("open-records").textContent = times ? "記録を見る" : "ログインする";
  if (!times) {
    $("records-bubble").textContent = "ログインすると、学んだ時間を\nぼくが記録しておくよ！";
    return;
  }
  $("rec-today").textContent = timeText(times.today);
  $("rec-week").textContent = timeText(times.week);
  $("rec-all").textContent = timeText(times.all);
  // スタッピーのひとこと（今週の時間・連続ログインで変わる）
  $("records-bubble").textContent =
    times.week <= 0 ? "今週はまだ記録がないよ。\nいっしょにはじめよう！"
    : info?.streak >= 3 ? `${info.streak} 日連続ログイン中！\n今週は ${timeText(times.week)} がんばったね。`
    : `今週は ${timeText(times.week)} がんばったね！\n記録を見てみよう。`;   // \n のところで改行
};
$("open-records").addEventListener("click", () => app.open(app.user ? "records" : "account"));

$("go-login").addEventListener("click", () => app.open("account"));

// ───────── 広場の「もの」を置く（絵は src/system/object。置く場所と大きさは css/style.css） ─────────
drawPost($("mailbox-post"));

// ───────── 公園の景色（広場ごとの 地面と もの。絵は object/park） ─────────
//   ground … 地面の 形（"fountain" 噴水の公園 ／ "square" 石だたみの広場 ／ "playground" 遊具の公園）、fence … 奥に 赤い さく
//   props  … もの と 置く場所：kind（もの）・x（まん中の 左右 %）・y（足もとの 高さ 下から %）・h（高さ 広場の 高さの %）
//            flip（左右反対）・z（重なり：1 奥 ／ 2 掲示板 ／ 3〜8 フレンド（手前ほど 大きい）／ 9 スタッピー ／ 10 いちばん手前）
//   ★ フレンドが歩くのは 下から 14〜38% のあいだ。奥の もの（y が 38 より上）は フレンドの うしろに 見える
const PARKS = [
  { // ① お気に入り：噴水の公園（奥の 横の 道に 街灯と ベンチ、手前の まるい 広場に 噴水と ハト）
    ground: "fountain", fence: true,
    props: [
      { kind: "tree", x: 3, y: 37, h: 44, z: 1 }, { kind: "tree", x: 97, y: 37, h: 44, z: 1, flip: true },
      { kind: "bush", x: 11, y: 40, h: 8 }, { kind: "bush", x: 89, y: 40, h: 8, flip: true },
      { kind: "bench", x: 19, y: 39.5, h: 8.5 }, { kind: "bin", x: 25, y: 39.5, h: 5 },
      { kind: "lamp", x: 30, y: 39, h: 23 }, { kind: "lamp", x: 70, y: 39, h: 23 },
      { kind: "bin", x: 75, y: 39.5, h: 5 }, { kind: "bench", x: 81, y: 39.5, h: 8.5 },
      { kind: "fountain", x: 50, y: 7, h: 25, z: 5, id: "park-fountain" },
      { kind: "bush", x: 20, y: 1, h: 11, z: 10 },
    ],
  },
  { // ② フレンド：石だたみの広場（奥の ふち石に そって ベンチと 街灯。まん中は 広く あける）
    ground: "square",
    props: [
      { kind: "pine", x: 4, y: 39, h: 30 }, { kind: "pine", x: 96, y: 39, h: 30 },
      { kind: "bush", x: 10, y: 39.5, h: 7.5 }, { kind: "bush", x: 90, y: 39.5, h: 7.5, flip: true },
      { kind: "lamp", x: 14, y: 38, h: 27, z: 2 }, { kind: "bench", x: 22, y: 38.5, h: 9.5 }, { kind: "bin", x: 28, y: 39.5, h: 5 },
      { kind: "lamp", x: 32, y: 39.5, h: 22 }, { kind: "lamp", x: 68, y: 39.5, h: 22 },
      { kind: "bench", x: 78, y: 38.5, h: 9.5 }, { kind: "lamp", x: 86, y: 38, h: 27, z: 2 },
    ],
  },
  { // ③ おすすめ：遊具の公園（ブランコ・すべり台・シーソー・パラソル。手前の まん中に まるい プール）
    ground: "playground",
    props: [
      { kind: "tree", x: 95, y: 40, h: 36, flip: true },
      { kind: "bush", x: 4, y: 38, h: 9 }, { kind: "bush", x: 97, y: 37, h: 9 },
      { kind: "parasol", x: 7, y: 35, h: 17, z: 2 },
      { kind: "swing", x: 20, y: 36, h: 19, z: 2 },
      { kind: "lamp", x: 31, y: 39, h: 22 }, { kind: "lamp", x: 69, y: 39, h: 22 },
      { kind: "slide", x: 81, y: 36, h: 19, z: 2 },
      { kind: "seesaw", x: 89, y: 27, h: 6.5, z: 3 },
      { kind: "pool", x: 50, y: 5, h: 14, z: 5, id: "park-pool" },
      { kind: "bush", x: 28, y: 1, h: 10, z: 10 },
    ],
  },
];
// フクロウ：どの広場も、いちばん 右の 木（丸い木 か 細い木）に とまる（夜か ダークモードの ときだけ。drawOwls）
const owls = [];
PARKS.forEach((park, i) => {
  drawBackdrop($(`park-back-${i}`), { fence: park.fence });
  drawGround($(`park-ground-${i}`), park.ground);
  const items = drawProps($(`park-props-${i}`), park.props);
  const perch = items.filter((el) => el.matches(".pk-tree, .pk-pine")).sort((a, b) => a.style.getPropertyValue("--x") - b.style.getPropertyValue("--x")).at(-1);
  if (perch) owls.push(mountOwl($(`park-props-${i}`), perch));
});
/** 夜か（時間帯が 夜 か、ダークモード）→ フクロウが 来る ／ 帰る */
const isNight = () => document.querySelector(".home").dataset.time === "night" || document.documentElement.dataset.theme === "dark";
const drawOwls = () => owls.forEach((owl) => owl.setNight(isNight()));
// ハト（お気に入りの広場の 噴水の 左。空から 飛んできて 止まる。押すと みんな 飛びちって、しばらくすると もどってくる）
mountPigeons($("park-props-0"), [{ x: 34, y: 7, h: 4.2 }, { x: 39, y: 3, h: 4.2 }, { x: 42, y: 10, h: 3.8 }]);
/** 噴水・プールの 足もと（いちばん下）と ふち（.pk-rim）：フレンドが よけて歩く（js/plaza.js） */
const fountain = $("park-fountain"), pool = $("park-pool");

// ───────── スタッピー（なでる・押す・自分から動く。くわしくは src/system/object/character/character.js） ─────────
/** ふきだしの言葉を変えて、ぽんと出す */
function pop(node, text) {
  node.textContent = text;
  node.classList.remove("is-pop");
  void node.offsetWidth;   // いったん描き直させる（同じアニメーションをもう一度始めるため）
  node.classList.add("is-pop");
}
/** スタッピーがしゃべる言葉（今日の学習時間に合わせる。時間帯の言葉は character の lines.js が足す） */
const studyTalk = () => {
  const t = studyTimes();   // ゲストなら null
  if (!t) return ["ログインすると、学んだ時間をおぼえておくよ！"];
  const plan = todayPlans()[0];   // 今日の まだ 終わっていない 予定（いちばん はやい もの）
  const lines = plan ? [`今日は「${plan.title}」の予定があるよ！`, "ぼくを 押すと、おしゃべりできるよ！"] : ["ぼくを 押すと、おしゃべりできるよ！"];
  if (t.today <= 0) return ["今日はまだ勉強していないね。いっしょにはじめよう！", ...lines];
  if (t.today >= 3600) return [`今日は ${timeText(t.today)} も学んだね！すごい！`, ...lines];
  return [`今日は ${timeText(t.today)} 学んだね！その調子！`, ...lines];
};
/** なでたとき：ホームのアチーブ（achieve_setting/home.js）。はじめて → pet-1、合計 100 回 → pet-100 */
const onPet = () => { app.unlock("pet-1"); app.addProgress("pet-100"); };
// 記録へのカードのスタッピー（跳ねる姿の絵・かげつき。その場では跳ねない：motion "none"）：記録のふきだしが変わる
//   follow … マウスのほうを向く（立体的にかたむく）・近づくとよろこぶ
//   grab   … マウスでつかんで投げられる（重力で落ちて、地面でぽよんとはねる。止まったら歩いて丘に帰る）
//   stroll … 丘の上をとことこ歩く（ふきだしもいっしょ。右に寄ったら、ふきだしは左がわに出す）
//            rise … 奥へ歩ける高さ（px）。奥へ行くほど上に・小さく見える（css の --depth）
//            area  … 歩ける枠（スタッピーが 今いる広場）
//            avoid … 立ち止まらない場所（まん中の掲示板と、左下のポストと、手前の噴水・プール）。通りすぎるときは、掲示板の前に見える
//            block … 立ち止まらず、通りぬけもしない場所（その広場の 人。重ならないように）
//            busy  … フレンドが 歩いているあいだは 歩きださない（歩く道が 交わって 重ならないように）
//   roam   … しばらくさわらないと、ホームの画面の中をおさんぽ（歩くときは小さめ：143px。帰ってくるまで、ふきだしはかくす）
//   ground … 地面の高さ。おさんぽでは足もとが 丘の地面（画面の下から 5〜38%）の中だけを歩く（空は歩かない）。投げたときも地面に落ちる
//   スタッピーは 今 見ている広場に いる（広場を 切りかえても、画面の 同じ 場所に いる：showPlaza で 新しい広場へ 入れかえる）
//   なので stroll の 枠・よけるもの は、スタッピーが 今いる広場（stappyAt）の ものを かえす
let stappyAt = 0;   // スタッピーが いる広場（0 お気に入り ／ 1 フレンド ／ 2 おすすめ）
const SCENES = [$("records-chara"), $("plaza-2"), $("plaza-3")];
const BOARDS = [$("plaza-board"), $("plaza-board-2"), $("plaza-board-3")];
/** 広場の外に 重ねてある もの（ポスト・右下の 広場の札）の 四角を、i 番の広場の 中の 場所に なおす。
 *  となりの 広場（画面の外）に いるときは その分 ずらす */
const inScene = (i, el) => {
  const r = el.getBoundingClientRect(), shift = SCENES[i].getBoundingClientRect().left - $("plaza-world").getBoundingClientRect().left;
  return { left: r.left + shift, right: r.right + shift, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
};
let chatOpen = false;   // スタッピーと おしゃべりの 窓が 開いているか（開いているあいだは とことこ歩かない）
let plans = [];         // 予定（DB から。stappy-chat.js が 読みなおすたびに 来る。studyTalk・remindPlans で 使う）
const stappy = mountCharacter($("chara-records"), {
  pose: "jump", motion: "none", shadow: true, follow: true, grab: true, roam: true, roamHeight: 143, talk: studyTalk,
  ground: () => ({ top: window.innerHeight * 0.62, bottom: window.innerHeight * 0.95 }),
  stroll: {
    area: () => SCENES[stappyAt], mover: $("records-walker"), rise: 36,
    avoid: () => [
      ...[BOARDS[stappyAt], [fountain, null, pool][stappyAt]].filter(Boolean).map((e) => e.getBoundingClientRect()),
      inScene(stappyAt, $("mailbox-post")),
      inScene(stappyAt, document.querySelector(".home-plaza-label")),   // 右下の 広場の札
    ],
    block: () => PLAZAS[stappyAt].plaza().rects(), busy: () => chatOpen || PLAZAS[stappyAt].plaza().walking(),
    onMove: (r) => $("records-bubble").classList.toggle("is-left", r > 0.55),
  },
  onRoam: (on) => $("records-bubble").classList.toggle("is-away", on),
  onSay: (t) => { clearTimeout(greetTimer); greetTimer = 0; pop($("records-bubble"), t); },
  onRestore: () => drawRecords(), onPet,
});

// ───────── スタッピーと おしゃべり（押すと となりに 窓が 開く。js/stappy-chat.js） ─────────
//   なでる・つかんで投げる ときは 開かない（押した 場所から 12px より 動いたら「押した」にしない）
//   context … スタッピーが 知っている 今の ようす（名前・今日／今週／これまでの 時間・ログイン日数）
const chat = mountStappyChat({
  app,
  anchor: () => stappy.root,
  context: () => {
    const t = studyTimes(), info = app.loginDays(), user = app.user;
    return {
      name: user?.name ?? "", guest: !user,
      todaySec: Math.round(t?.today ?? 0), weekSec: Math.round(t?.week ?? 0), allSec: Math.round(t?.all ?? 0),
      loginTotal: info?.total ?? 0, loginStreak: info?.streak ?? 0, loginBest: info?.best ?? 0,
    };
  },
  onOpenChange: (open) => { chatOpen = open; $("records-walker").classList.toggle("is-chatting", open); },
  onSchedules: (list) => remindPlans(list),
});
let pressAt = null;   // スタッピーを 押した 場所と、そこから いちばん 動いた きょり
stappy.root.addEventListener("pointerdown", (e) => { pressAt = { x: e.clientX, y: e.clientY, far: 0 }; });
stappy.root.addEventListener("pointermove", (e) => { if (pressAt) pressAt.far = Math.max(pressAt.far, Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y)); });
stappy.root.addEventListener("click", () => {
  const moved = (pressAt?.far ?? 0) > 12;
  pressAt = null;
  if (!moved) chat.open();   // Enter キーで 押したときも 開く
});

// ───────── 今日の 予定（スタッピーが 教えてくれる） ─────────
let reminded = false;    // ホームを 開いてから もう 教えたか（1 回だけ）
/** 今日の まだ 終わっていない 予定（時刻の 順） */
function todayPlans() {
  const today = dayKey(new Date());
  return plans.filter((p) => p.date === today && !p.done);
}
/** 予定が 来たら：はじめの 1 回だけ、今日の 予定を ふきだしで 教える（あいさつが 終わってから） */
function remindPlans(list) {
  plans = list;
  const todays = todayPlans();
  if (reminded || !todays.length || chatOpen) return;
  reminded = true;
  const text = todays.slice(0, 2).map((p) => `${p.time ? `${p.time} ` : ""}${p.title}`).join("\n");
  setTimeout(() => {
    if (chatOpen) return;
    pop($("records-bubble"), `今日の予定だよ！\n${text}${todays.length > 2 ? `\nほか ${todays.length - 2} こ` : ""}`);
    clearTimeout(greetTimer);
    greetTimer = setTimeout(() => { greetTimer = 0; drawRecords(); }, 6000);
  }, greetTimer ? 5600 : 400);   // あいさつ中なら 終わってから
}
chat.refreshSchedules();   // はじめに 予定を 読む（ゲスト・DB に つながっていない ときは 何もしない）

// ───────── フレンド詳細を開く（フレンドのページ。だれを開くかは open-friend.js でメモしてわたす） ─────────
const openFriend = (userId) => { requestFriend(userId); app.open("friends"); };
/** その人とのチャットを開く（フレンドのページ） */
const openChat = (userId) => { requestChat(userId); app.open("friends"); };
const isFriend = (userId) => FRIENDS_SAMPLE.some((f) => f.userId === userId);

// ───────── 広場のフレンド（★ 今は仮のフレンドで、見た目のイメージだけ。js/plaza.js） ─────────
//   お気に入りの人は まん中の広場、そうでない人は 右どなりの フレンドの広場（お気に入りは favorites.js。その PC の中に覚えておく）
//   左どなりの おすすめの広場には、フレンドではない おすすめの人（★ 仮。js/recommend-sample.js）
const me = app.user?.userId ?? null;
let favorites = loadFavorites(me);
const plazaOpts = { edge: $("mailbox-post"), onDetail: (f) => openFriend(f.userId), isFavorite: (id) => favorites.has(id), onFavorite: (f) => flipFavorite(f), onBubble: (id) => openBubble(id) };
/** スタッピーと ふきだしの 四角（スタッピーが いる広場の人が よける）。
 *  スタッピーの 入れもの（#chara-records）は、おさんぽ中も 同じ大きさで のこるので、帰ってくる場所も あけておける */
const stappyRects = () => {
  const b = $("records-bubble");
  return [$("chara-records").getBoundingClientRect(), ...(b.classList.contains("is-away") ? [] : [b.getBoundingClientRect()])];
};
/** 右下の 広場の札（お気に入り・フレンド・おすすめ）の 四角：人が その うしろに かくれないように、どの広場でも よける */
const uiRects = (i) => [inScene(i, document.querySelector(".home-plaza-label"))];
/** i 番の広場の人が よけるもの：右下の 広場の札 と、スタッピーが その広場に いれば スタッピー */
const avoidIn = (i) => () => [...(stappyAt === i ? stappyRects() : []), ...uiRects(i)];
/** i 番の広場に スタッピーが いて、歩いて（走って）いるか：そのあいだ 広場の人は 歩きださない */
const stappyBusyIn = (i) => () => stappyAt === i && !!document.querySelector("#records-walker .chara.is-walking");
const plazaFav = mountPlaza({
  ...plazaOpts, scene: $("records-chara"), layer: $("plaza-friends"), empty: $("plaza-empty-1"),
  friends: FRIENDS_SAMPLE.filter((f) => favorites.has(f.userId)), noStop: $("plaza-board"),   // 掲示板の前では立ち止まらない
  fountain, rim: fountain.querySelector(".pk-rim"),   // 噴水を よける
  avoid: avoidIn(0),      // スタッピー（と ふきだし）・右下の 広場の札と 重ならない
  busy: stappyBusyIn(0),  // スタッピーが 歩いているあいだは 歩きださない
});
const plazaOther = mountPlaza({
  ...plazaOpts, scene: $("plaza-2"), layer: $("plaza-friends-2"), empty: $("plaza-empty-2"),
  friends: FRIENDS_SAMPLE.filter((f) => !favorites.has(f.userId)), noStop: $("plaza-board-2"),   // 掲示板の前では立ち止まらない
  avoid: avoidIn(1), busy: stappyBusyIn(1),
});
// おすすめの人：カードは「フレンド申請を送る」（★ 今は イメージだけ。送った人は この画面の あいだだけ 覚える）
const requested = new Set();
const plazaRec = mountPlaza({
  scene: $("plaza-3"), layer: $("plaza-friends-3"), empty: $("plaza-empty-3"), edge: $("mailbox-post"),
  friends: RECOMMEND_SAMPLE, fountain: pool, rim: pool.querySelector(".pk-rim"),   // プールを よける
  noStop: $("plaza-board-3"), avoid: avoidIn(2), busy: stappyBusyIn(2),
  isRequested: (id) => requested.has(id),
  onRequest: (f) => {
    requested.add(f.userId);
    app.notify({ type: "success", title: `${f.name} さんに フレンド申請を送りました`, message: "（イメージ）フレンドの機能が できたら、本当に 届くようになります。" });
  },
});

// ───────── 右上の 広場の名前（.home-place）の 高さ：名前の帯（いちばん上）の すぐ下 ─────────
//   画面が せまくて 時間の札（左上）と 左右が 重なるときは、時間の札の 下へ
const placePlace = () => {
  const place = $("plaza-place"), home = document.querySelector(".home").getBoundingClientRect();
  const hero = document.querySelector(".home-hero").getBoundingClientRect();
  const foot = document.querySelector(".home-records-foot").getBoundingClientRect();
  place.style.top = `${Math.round(hero.bottom - home.top + 10)}px`;
  const r = place.getBoundingClientRect();
  if (r.left < foot.right && r.right > foot.left && r.top < foot.bottom) place.style.top = `${Math.round(foot.bottom - home.top + 8)}px`;
};

// ───────── 掲示板の上のはし：時間の札（左上）の すぐ下。ただし わくの上の アーチの看板が、名前の帯（いちばん上）・時間の札・右上の 広場の名前に かからないように下げる ─────────
//   看板の大きさは 掲示板の大きさで変わるので、置いてから はかって、かかっていたら その分 下げる（2 回 くり返して ととのえる）
const placeBoard = () => {
  placePlace();   // 先に 右上の 広場の名前を 置く
  const home = document.querySelector(".home");
  const place = $("plaza-place").getBoundingClientRect();
  const label = document.querySelector(".home-records-foot").getBoundingClientRect();
  const hero = document.querySelector(".home-hero").getBoundingClientRect();
  let top = Math.round(label.bottom + 14);
  home.style.setProperty("--board-top", `${top}px`);
  for (let i = 0; i < 2; i++) {
    // 今 見ている 広場（スタッピーが いる 広場）の 掲示板で はかる（ほかの 広場の 掲示板は 画面の外）
    const sign = BOARDS[stappyAt].querySelector(".bd-sign")?.getBoundingClientRect();
    const board = BOARDS[stappyAt].getBoundingClientRect();
    // 看板が 帯（または 左右が 重なっている 時間の札）に かかっている長さ。右上の 広場の名前は、掲示板ぜんたいと 重なるかで みる（せまい 画面）
    const below = (r, el) => (el.left < r.right && el.right > r.left ? r.bottom + 8 - Math.min(el.top, sign.top) : 0);
    const over = sign ? Math.max(hero.bottom + 10 - sign.top, below(label, sign), below(place, board)) : 0;
    if (over <= 0) break;
    top += Math.ceil(over);
    home.style.setProperty("--board-top", `${top}px`);
  }
};
window.addEventListener("resize", placeBoard);

// ───────── 掲示板：今週の勉強時間ランキング（その広場の人 ＋ 自分。js/ranking.js。絵は object/board） ─────────
//   自分は本当の今週の時間（studyTimes）・連続ログイン日数
//   ほかの人は データベースの 今週の時間・連続日数（app.studyOf。ホームを 開くときに 読む）。DB に いない人は 仮の時間（weekSec）・連続日数（streak）
/** ランキングの 人の ならび：list の人 ＋ 自分（ゲストなら 自分は 入らない） */
function rankRows(list) {
  const rows = list.map((f) => {
    const db = app.studyOf?.(f.userId);   // DB の 時間（なければ null）
    return { userId: f.userId, name: f.name, color: f.color, sec: db ? db.weekSec : (f.weekSec ?? 0), streak: db ? db.streak : f.streak };
  });
  const times = studyTimes();   // ゲストなら null
  if (app.user && times) {
    rows.push({
      userId: app.user.userId, name: app.user.name || app.user.userId, color: "#2563eb", me: true,
      sec: times.week, streak: app.loginDays()?.streak ?? 0,
    });
  }
  return rows;
}
const rankOpts = { format: timeText, guestNote: () => (app.user ? "" : "ログインすると、あなたも ランキングに入ります。") };
const rankings = [
  mountRanking({ ...rankOpts, board: $("plaza-board"), title: "お気に入りの ランキング", getRows: () => rankRows(FRIENDS_SAMPLE.filter((f) => favorites.has(f.userId))) }),
  mountRanking({ ...rankOpts, board: $("plaza-board-2"), title: "フレンドの ランキング", getRows: () => rankRows(FRIENDS_SAMPLE.filter((f) => !favorites.has(f.userId))) }),
  mountRanking({ ...rankOpts, board: $("plaza-board-3"), title: "おすすめの人の ランキング", getRows: () => rankRows(RECOMMEND_SAMPLE) }),
];
/** 3 つの 掲示板を 書き直す（勉強時間・お気に入り・ログインしている人が 変わったとき） */
const drawRankings = () => rankings.forEach((r) => r.draw());
placeBoard();   // 掲示板（看板つき）を かいてから、置く場所を決める
/** お気に入りを切りかえる：その人は 今の広場の右はし（または左はし）へ歩いて出ていき、となりの広場に はしから入ってくる */
function flipFavorite(f) {
  favorites = toggleFavorite(me, f.userId);
  const nowFav = favorites.has(f.userId);
  const [from, to] = nowFav ? [plazaOther, plazaFav] : [plazaFav, plazaOther];
  from.remove(f.userId, nowFav ? "left" : "right");      // お気に入り（フレンドの広場の 左どなり）へは左へ、フレンドの広場（右どなり）へは右へ
  setTimeout(() => { to.add(f, nowFav ? "right" : "left"); drawBubbles(mailbox.list()); }, 400);
  drawPlazaCount();
  drawRankings();   // お気に入りが変わったので、ランキングも書き直す
  plazaList.draw(); // 右下の リストも（開いていれば）
  app.notify({ type: "success", title: nowFav ? `${f.name} さんを お気に入りにしました` : `${f.name} さんを お気に入りから外しました`, message: nowFav ? "まん中の お気に入りの広場に来ます。" : "右どなりの フレンドの広場へ行きます。" });
}
/** 上の札：それぞれの広場の人数と、オンラインの人数 */
function drawPlazaCount() {
  const fav = FRIENDS_SAMPLE.filter((f) => favorites.has(f.userId)).length;
  $("plaza-n-0").textContent = fav;
  $("plaza-n-1").textContent = FRIENDS_SAMPLE.length - fav;
  $("plaza-n-2").textContent = RECOMMEND_SAMPLE.length;
  $("plaza-count").textContent = `オンライン ${FRIENDS_SAMPLE.filter((f) => f.online).length}人`;
}
drawPlazaCount();

// ───────── 3 つの広場の行き来（左右の矢印・右下の 広場の札・← → キー） ─────────
//   広場は ぐるっと つながっている：右どなり ＝ (今 ＋ 1) ／ 左どなり ＝ (今 ＋ 2)（3 で わった あまり）
//   0 お気に入り（まん中）→ 1 フレンド（右）→ 2 おすすめ（左）→ 0 …
const PLAZAS = [
  { el: $("records-chara"), name: "お気に入り", plaza: () => plazaFav },
  { el: $("plaza-2"), name: "フレンド", plaza: () => plazaOther },
  { el: $("plaza-3"), name: "おすすめ", plaza: () => plazaRec },
];
let plazaNow = 0;
/** n 番の広場を まん中に見せる（すべらせずに、いっきに 切りかえる。ふつうは カットインで 次の広場が 画面を おおった ところで よぶ）。
 *  となりの 2 つは 右どなり（1）・左どなり（−1）の 画面の外へ */
function showPlaza(n) {
  PLAZAS.forEach((p, i) => {
    p.el.style.setProperty("--pos", String([0, 1, -1][(i - n + 3) % 3]));
    p.el.inert = i !== n;   // となりの 広場は 押せない（キーボードでも えらばれない）
  });
  // スタッピーは 走ってこない：ふきだしごと 新しい広場へ 入れかえるだけ（広場は どれも 同じ 大きさなので、画面の 同じ 場所に いる）
  if (n !== stappyAt) {
    SCENES[n].append($("records-walker"));
    stappyAt = n;
  }
  plazaNow = n;
  const right = PLAZAS[(n + 1) % 3], left = PLAZAS[(n + 2) % 3];
  $("plaza-next-name").textContent = right.name; $("plaza-next").setAttribute("aria-label", `右の広場（${right.name}）へ`);
  $("plaza-prev-name").textContent = left.name; $("plaza-prev").setAttribute("aria-label", `左の広場（${left.name}）へ`);
  document.querySelectorAll(".home-plaza-tabs [data-plaza]").forEach((b) => b.setAttribute("aria-current", String(Number(b.dataset.plaza) === n)));   // 右下の 札：今いる 広場に 色
  PLAZAS.forEach((p) => p.plaza().closeCard());
}
/** 右上の 広場の名前を n 番の広場に する */
function drawPlace(n) {
  $("place-name").textContent = `${PLAZAS[n].name}の広場`;
  $("place-sub").textContent = ["FAVORITE", "FRIENDS", "RECOMMEND"][n];
}
$("place-owl").src = IMAGES.jump;
showPlaza(0);
drawPlace(0);

// ───────── カットイン：ぼかした 次の広場が ななめに 入ってきて、くっきりする。右上の 広場の名前は ふわっと 入れかわる ─────────
//   CUTIN_MS   … ぜんぶの 時間（css の home-cut-next と同じ 1.3 秒）
//   CUTIN_SWAP … 次の広場が 画面を ぜんぶ おおった ところ（css の 45%）。ここで 広場を 切りかえる（スタッピーも 次の広場へ）
//   CUTIN_SWAP_NAME … 右上の 名前が 消えた ところ（css の home-place-swap の 50%）。ここで 名前を かえる
const CUTIN_MS = 1300, CUTIN_SWAP = 600, CUTIN_SWAP_NAME = 325;
let cutting = false;   // カットインの とちゅう（そのあいだは 次の 切りかえを うけつけない。1 つずつ 切りかわる）
/** n 番の広場へ 行く。done … 切りかえた あとに すること（その人の カードを 開く など）
 *  右どなりへは 右から、左どなりへは 左から 入ってくる。「へらす動き」の 設定なら カットインなしで すぐ切りかえる */
function goPlaza(n, done) {
  if (cutting) return;
  if (n === plazaNow) { done?.(); return; }
  if (document.documentElement.classList.contains("reduce-motion")) { showPlaza(n); drawPlace(n); done?.(); return; }
  const box = $("plaza-cutin"), place = $("plaza-place"), next = PLAZAS[n].el;
  const cls = n === (plazaNow + 1) % 3 ? "is-cut-next" : "is-cut-prev";   // 右どなり ／ 左どなり
  cutting = true;
  box.classList.add("is-on");   // とちゅうは 広場を 押せない
  place.classList.remove("is-changing");
  void place.offsetWidth;       // アニメーションを 最初から やりなおす
  place.classList.add("is-changing", "is-walking");   // 右上：名前が 入れかわる・スタッピーが 歩く
  next.style.setProperty("--pos", "0");   // 次の広場を 今の広場の 上に 重ねて、ななめに 見せていく（css）
  next.classList.add(cls);
  setTimeout(() => drawPlace(n), CUTIN_SWAP_NAME);
  setTimeout(() => { showPlaza(n); done?.(); }, CUTIN_SWAP);
  setTimeout(() => { box.classList.remove("is-on"); place.classList.remove("is-changing", "is-walking"); next.classList.remove(cls); cutting = false; }, CUTIN_MS);
}
$("plaza-next").addEventListener("click", () => goPlaza((plazaNow + 1) % 3));
$("plaza-prev").addEventListener("click", () => goPlaza((plazaNow + 2) % 3));

// ───────── 右下の 広場の札：項目を 押すと、その広場の人の リスト（js/plaza-list.js。項目を 押しても 移動は しない） ─────────
//   リストの 人を 押すと 開く：☆ お気に入り・「広場へ」・「くわしく」・「チャット」
//   「広場へ」… その人の いる 広場（お気に入り 0 ／ フレンド 1 ／ おすすめ 2）へ 行って、その人の カードを 開く（カードが 出ると、その人は その場で 止まる）
const plazaList = mountPlazaList({
  buttons: [...document.querySelectorAll(".home-plaza-tabs [data-plaza]")], box: $("plaza-list"),
  groups: [
    { title: "お気に入りの広場", kind: "friend", people: () => FRIENDS_SAMPLE.filter((f) => favorites.has(f.userId)) },
    { title: "フレンドの広場", kind: "friend", people: () => FRIENDS_SAMPLE.filter((f) => !favorites.has(f.userId)) },
    { title: "おすすめの広場", kind: "recommend", people: () => RECOMMEND_SAMPLE },
  ],
  isFavorite: (id) => favorites.has(id), onFavorite: (f) => flipFavorite(f),
  onGo: (f, n) => goPlaza(n, () => setTimeout(() => PLAZAS[n].plaza().openFor(f.userId), 60)),
  onDetail: openFriend, onChat: openChat,
});
document.addEventListener("keydown", (e) => {
  // e.repeat … 長押しで くり返し 来る キー。長押ししても 1 回だけ 切りかえる（次へは、いったん はなして もう一度 押す）
  if (e.repeat || e.target.closest?.("input, textarea, [contenteditable]") || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === "ArrowRight") goPlaza((plazaNow + 1) % 3);
  if (e.key === "ArrowLeft") goPlaza((plazaNow + 2) % 3);
});

// ───────── ダーク／ホワイトの 切りかえ（名前の帯の 右はしの ボタン） ─────────
//   この画面の <html data-theme> を かえると、本体（core/frame/bridge.js）が 気づいて、アプリ全体を 円の アニメーションで 切りかえる
//   ダークに なると 街灯と ビルの まどが 光って、フクロウが 来る（drawOwls）
const themeBtn = $("theme-toggle");
const drawThemeBtn = () => {
  const label = document.documentElement.dataset.theme === "dark" ? "ホワイトモードにする" : "ダークモードにする";
  themeBtn.setAttribute("aria-label", label);
  themeBtn.title = label;
};
themeBtn.addEventListener("click", () => {
  document.documentElement.dataset.theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
});
new MutationObserver(() => { drawThemeBtn(); drawOwls(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
drawThemeBtn();

// ───────── はじめに描く・変わったら描き直す ─────────
const drawAll = () => { drawUser(); drawLogin(); drawRecords(); };
drawAll();
drawScene();
setInterval(drawScene, 60 * 1000);   // 時間帯が変わったら、空の色も変える
greet();                             // ホームを開いたときのあいさつ
app.onLoginDaysChange(() => { drawAll(); drawRankings(); });          // ログインした日・ログインしている人が変わったとき
app.onUsageChange(() => { if (!greetTimer) drawRecords(); drawRankings(); });   // 使った時間の記録が増えたとき（30 秒ごとなど。あいさつ中は待つ）
app.onUserChange(drawUser);              // 名前・アイコンを変えたとき（アカウント → プロフィール）

// ───────── 左下のポスト（チャットの通知と フレンド申請。js/mailbox.js） ─────────
//   チャット … まだ見ていないメッセージがある人ごとに 1 つ（pages/friends/chat-store.js の unreadChats から作る）
//   申請     … 仮のデータ（pages/friends/mail-sample.js の REQUEST_SAMPLE）
//   本当の機能を作ったら：届いたときに mailbox.receive(届いたもの) を呼ぶ
//   onReceive … あとから届いたときに、右上にお知らせを出す
function postMails() {
  const chats = unreadChats(app.user?.userId).map(({ friendId, count, last }) => {
    const f = FRIENDS_SAMPLE.find((x) => x.userId === friendId);
    if (!f) return null;
    return {
      id: `chat:${friendId}:${last.id}`, type: "chat", from: { userId: f.userId, name: f.name, color: f.color },
      at: new Date(last.at), count, quiz: last.type === "quiz", read: false,
      text: last.type === "quiz" ? `問題「${last.quiz?.title ?? ""}」を送ってきました`
        : last.type === "code" ? `コード（${last.lang || "その他"}）を送ってきました`
        : last.type === "stamp" ? `スタンプ「${stampOf(last.stamp)?.name ?? ""}」を送ってきました` : last.text,
    };
  }).filter(Boolean);
  return [...chats, ...REQUEST_SAMPLE];
}
const mailbox = mountMailbox({
  post: $("mailbox-post"), badge: $("mailbox-badge"), box: $("mailbox"), mails: postMails(), isFriend, onFriend: openFriend,
  onChat: openChat, onAllRead: () => markAllRead(app.user?.userId),
  onChange: (items) => drawBubbles(items),
  onReceive: (m) => app.notify({ type: "info", title: `${m.from.name} さんから${m.type === "chat" ? "チャット" : "フレンド申請"}が届きました`, message: "左下のポストを押すと見られます。" }),
});
app.onUserChange(() => mailbox.setMails(postMails()));   // ログインしている人が変わったら、その人のチャットに
// ★ 本当の機能を作るまでは、receive はまだ呼ばない

// ───────── 吹き出し：まだ見ていないチャットがあるフレンドの頭の上に「チャットが来たよ！」 ─────────
//   いちばん新しいのが問題なら「問題を送ったよ！」。押すと、その人とのチャットを開く（開いたら見たことになり、吹き出しは消える）
function drawBubbles(items) {
  const map = {};
  for (const m of items) {
    if (m.type !== "chat" || m.read || map[m.from.userId]) continue;
    map[m.from.userId] = m.quiz ? { text: "問題を送ったよ！", kind: "quiz" } : { text: "チャットが来たよ！", kind: "chat" };
  }
  plazaFav.setBubbles(map);
  plazaOther.setBubbles(map);
}
/** 吹き出しを押したとき：その人とのチャットを開く */
function openBubble(userId) { openChat(userId); }
drawBubbles(mailbox.list());

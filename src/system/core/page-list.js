// ═══════════════════════════════════════════════════════════════
//  左のアイコンに出すページの一覧
//  名前・色・アイコンを変えるときは、ここを書きかえます。
//  色は青で統一しています（var(--primary)）。項目ごとに変えたいときは "#0ea5e9" のように書きます。
//
//  load の行は「押されたときに、その画面を読み込む」という意味です。
//    HTML_FOLDER … HTML・CSS・JS で作るページ。id と同じ名前のフォルダーの index.html を、
//                  右側の窓の中に普通の Web ページとして開く（core/components/AppFrame.jsx）
//    それ以外   … React で作るページ（フレンド・記録・アチーブ・設定・アカウント）。src/system/pages/<id>/main.jsx を読む
//  keepAlive: true を付けたページは、ほかのページを見ている間も裏で動き続けます（core/App.jsx）
//
//  ★ HTML・CSS・JS のページを増やすとき
//    1. src/system/application に、英語の名前でフォルダーを作る（例：memo）
//    2. その中に index.html を置く（CSS・JS は index.html から自分でつなぐ）
//    3. 下の PAGES に 1 行足す（id をフォルダー名と同じにして、load: HTML_FOLDER）
//    4. アチーブを作るときは src/system/achieve_setting/<id>.js を作る（自動で読み込まれる）
//    5. Rust を使うときは、そのフォルダーに rust/main.rs を作る（自動で読み込まれる。lib.rs は書きかえなくてよい）
// ═══════════════════════════════════════════════════════════════
export { APP_TITLE } from "./config";

/** HTML・CSS・JS で作るページの読み込み（フォルダー名 ＝ id） */
const HTML_FOLDER = () => import("./components/AppFrame.jsx");
/** HTML の アプリ（窓に 出す ページ）か。データベースの 読みこみを AppFrame が するか App.jsx が するかを 分けるのに 使う */
export const isHtmlPage = (page) => page?.load === HTML_FOLDER;

/** 左の上に並ぶページ（上から順に Ctrl + 1, 2, 3 … で開ける） */
export const PAGES = [
  { id: "home",        name: "ホーム",         icon: "home",        color: "var(--primary)", load: HTML_FOLDER },
  { id: "programming", name: "プログラム学習", icon: "programming", color: "var(--primary)", load: HTML_FOLDER },
  { id: "research",    name: "情報収集",       icon: "research",    color: "var(--primary)", load: HTML_FOLDER },
  { id: "zukan",       name: "デジタル図鑑",   icon: "zukan",       color: "var(--primary)", load: HTML_FOLDER },
  { id: "quiz",        name: "問題作成",       icon: "quiz",        color: "var(--primary)", load: HTML_FOLDER },
  // keepAlive: true … ほかのページに切りかえても、窓を消さずに裏で動かし続ける（タイマーが止まらないように）
  { id: "timer",       name: "タイマー",       icon: "timer",       color: "var(--primary)", load: HTML_FOLDER, keepAlive: true },
];

/** 左の下に並ぶページ（上から フレンド → 記録 → アチーブ → 設定 → アカウント。その下にホワイト／ダークの切り替え）
 *  フレンドは ★ 今は見た目のイメージだけ（仮のフレンド。pages/friends） */
export const FRIENDS  = { id: "friends",  name: "フレンド",   icon: "friends",  color: "var(--primary)", load: () => import("../pages/friends/main.jsx") };
export const RECORDS  = { id: "records",  name: "記録",       icon: "records",  color: "var(--primary)", load: () => import("../pages/records/main.jsx") };
export const ACHIEVE  = { id: "achieve",  name: "アチーブ",   icon: "trophy",   color: "var(--primary)", load: () => import("../pages/achievements/main.jsx") };
export const SETTINGS = { id: "settings", name: "設定",       icon: "settings", color: "var(--primary)", load: () => import("../pages/settings/main.jsx") };
export const ACCOUNT  = { id: "account",  name: "アカウント", icon: "account",  color: "var(--primary)", load: () => import("../pages/account/main.jsx") };
export const BOTTOM_PAGES = [FRIENDS, RECORDS, ACHIEVE, SETTINGS, ACCOUNT];

/** 起動したときに開くページ */
export const START_PAGE = "home";

/** id からページを探す */
export const findPage = (id) => [...PAGES, ...BOTTOM_PAGES].find((p) => p.id === id) ?? PAGES[0];

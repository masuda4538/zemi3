// 起動の入口（ふだんは触らなくて大丈夫です）
//   1. 設定（settings.json）・アチーブ（achievements.json）・ログインしている人（session.json）・ログインした日（logins.json）のファイルを読む
//      使った時間・アプリごとの学習時間は データベースに 保存していて、アプリを 開くときに 読む（core/storage/app-data.js）
//   2. 画面（system/core/App.jsx）を出す
//   3. exe で起動したときは、新しい版があるかを確かめる（あれば、スタート画面でアップデートする：src/system/start-end/update-screen.js）
//   4. スタート画面（青いロード画面。src/system/start-end/）に「Enter キーを押してはじめる」を出す（Enter キーで消える）
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./system/core/App";
import { initSettings } from "./system/pages/settings/settings.js";
import { initAchievements } from "./system/core/storage/achievements.js";
import { initSession } from "./system/log_in/session.js";
import { initLogins } from "./system/core/storage/logins.js";
import { initUsage } from "./system/core/storage/usage.js";
import { initStats } from "./system/core/storage/stats.js";
import { installScrollbars } from "./system/core/effects/scrollbar.js";
import { hideLoadingScreen } from "./system/start-end/loading-screen.js";
import { checkUpdate } from "./system/start-end/update-screen.js";

// ファイルを画面に落としたときに、アプリの画面がそのファイルに切りかわってしまわないようにする
// （落とした画像を受け取る場所は、それぞれの画面で決める。例：アカウントのアイコン）
for (const type of ["dragover", "drop"]) window.addEventListener(type, (e) => e.preventDefault());

// スクロールバーを、中身の上に重ねる細いバーにする（出たときに中身が「ガクッ」とずれないように）
installScrollbars(document);

Promise.allSettled([initSettings(), initAchievements(), initSession(), initLogins(), initUsage(), initStats()]).finally(() => {
  ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
  // 新しい版があれば、スタート画面の上でアップデートする（今の版のまま使うときは、そのあと「Enter キーを押してはじめる」）
  checkUpdate().finally(hideLoadingScreen);
});


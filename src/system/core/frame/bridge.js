// ═══════════════════════════════════════════════════════════════
//  各アプリのページ（窓の中）で使える「app」を作る
//  窓の中の index.html が開くと、いちばん最初に window.parent.__zemiApp(window) が呼ばれ（vite-apps.js が入れる）、
//  ここで作った app が、窓の中の window.app になります。
//
//  窓の中で使えるもの（各アプリの main.js から）
//    app.page                        … このページ { id, name }
//    app.user                        … ログインしている人（app.user.name で名前、app.user.avatar でアイコンの画像）
//    app.onUserChange(関数)          … ログインしている人・名前・アイコンが変わったら呼ぶ
//    app.notify({ type, title, message })   … 右上のお知らせ（type：success / info / warning / error）
//    app.unlock("id") / app.addProgress("id", 数) / app.setProgress("id", 数)   … このアプリのアチーブ
//    await app.invoke("関数の名前", { 引数 })   … このアプリの rust/main.rs の関数を呼ぶ
//    await app.sql.query("SELECT …", [値])      … PC の 中の SQLite を 読む → [{ 列名: 値 }, …]（説明書：docs/SQLiteの使い方.md）
//    await app.sql.run("INSERT …", [値])        … SQLite に 書く → { changes, lastId }
//    await app.sql.batch([{ sql, params }, …])  … まとめて 書く（ぜんぶ 成功するか、ぜんぶ やめるか）
//    await app.sql.tables()                     … この アプリの テーブルの 一覧と、rust/sqlite.sql の まちがい
//                                      テーブルは rust/sqlite.sql に 書く（名前の 頭は アプリの id。自分の テーブルだけ さわれる）
//    app.open("quiz")                … ほかのページを開く（id は core/page-list.js）
//    app.openUrl("https://…")        … PC のブラウザで Web ページを開く
//    app.pages                       … 左に並ぶページの一覧 [{ id, name }]
//    app.rarities                    … レア度の一覧 [{ id: "bronze", name: "ブロンズ" }, …]（手に入れにくいものほど後ろ）
//    app.achievements()              … すべてのアチーブと、手に入れたか・今の数・レア度（rarity / rarityName）
//    app.onAchievementsChange(関数)  … アチーブが変わったら呼ぶ
//    app.loginDays()                 … ログインした日 { days: ["2026-11-10", …], total, streak, best }（ゲストなら null）
//    app.onLoginDaysChange(関数)     … ログインした日・ログインしている人が変わったら呼ぶ
//    app.startStudy("id") / app.stopStudy() / app.addStudyTime("id", 秒) … 学習時間の内訳（home_setting/<id>.js の time）
//    app.addStat("id") / app.setStat("id", 数) / app.stat("id") … このアプリの大事な数（記録のページに出る。home_setting/<id>.js の stats）
//    app.stats()                     … 全部のアプリの学習時間・大事な数・アチーブの数
//                                      [{ app: { id, name, icon }, time: [{ id, name, sec }], stats: [{ id, name, unit, value }],
//                                         openSec（開いていた時間の合計）, achieve: { got, total } }]
//    app.onStatsChange(関数)         … 学習時間・大事な数が変わったら呼ぶ
//    app.usage("2026-11-01", "2026-11-30") … その間にアプリを開いていた時間（ゲストなら null）
//                                      { total: 秒, apps: { quiz: 秒, … }, days, byDay: { 日付: { total, apps } }, byHour: [0〜23 時の { total, apps }] }
//    app.onUsageChange(関数)         … 使った時間の記録が増えたら呼ぶ（30 秒ごとなど）
//    app.studyOf("taro")             … ほかの人の 勉強時間と 連続ログイン日数（データベースから。ホームを 開くときに 読む。core/storage/ranking.js）
//                                      { todaySec, weekSec, lastWeekSec, totalSec, streak }（読んでいない・DB に いない人は null）
//    ※ 学習の記録（時間・内訳・大事な数）は データベースに 保存する。アプリを 開くときに、ロード画面の あいだに 読む（core/storage/app-data.js）
//
//  左のサイドバー（src/system/sidebar/index.html）だけで使えるもの（core/components/SidebarFrame.jsx が足す）
//    app.sidebar.state()             … { current（開いているページの id）, theme, user, top: [ページ], bottom: [ページ] }
//    app.sidebar.onChange(関数)      … 上の state が変わったら呼ぶ
//    app.sidebar.setTheme("dark")    … ホワイト／ダークを切りかえる
//    app.sidebar.hide()              … サイドバーを隠す
//
//  ほかに、ここでしていること
//    ・ホワイト／ダーク・アニメーションを減らす・サイドバーを小さく・細いスクロールバー を、窓の中にも同じように付ける
//    ・ホワイト／ダークを 全部で そろえる（下の「ホワイト／ダークを 全部で そろえる」）
//        本体（設定・上のバー・サイドバー）で 切りかえたら、全部の アプリの 窓も 同じに なる
//        アプリの中の ボタンで 切りかえても、本体と ほかの アプリも 同じに なる（各アプリの ファイルは 変えずに、ここで 合わせる）
//    ・窓の中で押したショートカット（Ctrl + 1 など）を、外の画面に伝える
// ═══════════════════════════════════════════════════════════════
import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { PAGES } from "../page-list";
import { notify } from "../utils/notify.js";
import { inTauri } from "../storage/account.js";
import { cursorMoved, cursorClicked } from "../effects/mouse-effects.js";
import { notePoint } from "../effects/theme-transition.js";   // ダーク／ホワイトの アニメーションが 広がりはじめる 場所
import { installScrollbars } from "../effects/scrollbar.js";
import {
  unlockAchievement, addProgress, setProgress, getUnlocked, getProgress, onAchievementsChange,
} from "../storage/achievements.js";
import { getLoginDays, onLoginsChange } from "../storage/logins.js";
import { getUsage, onUsageChange } from "../storage/usage.js";
import { getRanking } from "../storage/ranking.js";
import { addStudyTime, getStat, setStat, addStat, getAllStats, onStatsChange } from "../storage/stats.js";
import { ALL, RARITIES } from "../../pages/achievements/achievement-list.js";

/** ログインしている人が変わったときに呼ぶ関数（app.onUserChange で登録） */
const userListeners = new Set();
const onUserChange = (fn) => { userListeners.add(fn); return () => userListeners.delete(fn); };

/** AppFrame.jsx から呼ぶ：ログインしている人（名前・アイコン）が変わったことを、窓の中に知らせる */
export function userChanged() { userListeners.forEach((fn) => fn()); }

// ═════════ ホワイト／ダークを 全部で そろえる ═════════
//  ・本体の モードは <html data-theme="light|dark">（pages/settings/settings.js の applySettings が 付ける）
//  ・アプリの 窓には 次の 2 つを 付ける：data-theme（本体と 同じ形）と、class="dark"（Tailwind を使う アプリ用）
//  ・アプリが 自分で 覚えている 保存先（localStorage）も 同じ値に しておく → アプリを 開きなおしても 同じ モードで はじまる
//  ・アプリに 自分の 切りかえ関数（ボタンの 見た目も 変える）が あれば、それも 呼ぶ
//    ★ アプリを 増やして、自分で 保存先や 関数を 持つときは、下の APP_THEME に 1 行 足す
const APP_THEME = {
  programming: { key: "codelab_theme", apply: (win, t) => win.setThemeMode?.(t, false) },   // プログラム学習（js/settings.js の setThemeMode）
  quiz:        { key: "app_quiz_theme", apply: (win, t) => win.applyTheme?.(t) },            // 問題作成（index.html の applyTheme）
  zukan:       { key: "zukan_theme" },                                                       // デジタル図鑑（js/common.js：data-theme）
  // research（情報収集）は 保存先が ないので、class="dark" だけで 合う
};

/** 本体の モードを 変える 関数（core/App.jsx が setThemeHandler で わたす）。アプリの 中で 切りかえたときに 呼ぶ */
let themeHandler = null;
export function setThemeHandler(fn) { themeHandler = fn; return () => { if (themeHandler === fn) themeHandler = null; }; }

/** 今の 本体の モード（"light" ／ "dark"） */
const mainTheme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

/** アプリが 覚えている 保存先を ぜんぶ 同じ モードに する（窓は 本体と 同じ 場所の localStorage を 使っている） */
function saveAppThemes(theme) {
  for (const { key } of Object.values(APP_THEME)) {
    try { if (key && localStorage.getItem(key) !== theme) localStorage.setItem(key, theme); } catch { /* 保存できなくても よい */ }
  }
}

/** 窓（iframe）→ { page, getUser, open, extra, stop: 前の app の後片付け } */
const frames = new Map();

/** AppFrame.jsx・SidebarFrame.jsx から呼ぶ：窓を登録する。やめるときは返ってきた関数を呼ぶ
 *  info.extra({ watch }) を渡すと、その窓の app に機能を足せる（サイドバーの app.sidebar など） */
export function registerFrame(iframe, info) {
  frames.set(iframe, { ...info, stop: null });
  return () => {
    frames.get(iframe)?.stop?.();
    frames.delete(iframe);
  };
}

/** このアプリの main.rs の関数を呼ぶ。__app で「どのアプリから呼んだか」を Rust に伝える（src-tauri/src/lib.rs） */
function invokeApp(appId, name, args = {}) {
  if (!inTauri) {
    return Promise.reject(new Error(`Rust の「${name}」は、npm run tauri dev で開いたアプリの中でだけ呼べます（ブラウザでは呼べません）。`));
  }
  return tauriInvoke(name, { ...args, __app: appId }).catch((err) => {
    const text = String(err?.message ?? err);
    if (/not found/i.test(text)) {
      throw new Error(`Rust の「${name}」が見つかりません。application/${appId}/rust/main.rs の名前と、いちばん下の crate::commands![ ] に書いたかを確認してください。`);
    }
    throw err;
  });
}

/** PC の 中の SQLite（本体の src-tauri/src/appdb.rs）を 呼ぶ。appId で「どの アプリの テーブルか」を 伝える */
function sqlApp(appId, name, args) {
  if (!inTauri) {
    return Promise.reject(new Error("app.sql は、npm run tauri dev で開いたアプリの中でだけ使えます（ブラウザでは使えません）。"));
  }
  return tauriInvoke(name, { ...args, appId }).catch((err) => { throw new Error(String(err?.message ?? err)); });
}

/** 窓の中の index.html が開いたときに呼ばれる（窓の中の window を受け取って、app を返す） */
function createApp(win) {
  const frame = [...frames.entries()].find(([el]) => el.contentWindow === win);
  if (!frame) return null;
  const [, info] = frame;
  info.stop?.();                         // 窓の中を読み直したとき：前の後片付け

  const stops = [];
  const { page } = info;

  // ───────── ホワイト／ダーク・アニメーションを減らす を、窓の中にも付ける ─────────
  //   ホワイト／ダークは 上の「ホワイト／ダークを 全部で そろえる」。窓の中の 変化（アプリの ボタン）は mine で 見張る
  let mine = null;   // 窓の中の <html> を 見張る（下）
  let lastInput = 0; // 窓の中で 最後に 押した・キーを 打った 時刻（アプリの ボタンで 切りかえたかを 見分ける）
  const applyTheme = (theme) => {
    const to = win.document?.documentElement;
    if (!to) return;
    saveAppThemes(theme);
    if (to.dataset.theme !== theme) to.dataset.theme = theme;
    if (to.classList.contains("dark") !== (theme === "dark")) to.classList.toggle("dark", theme === "dark");
    try { APP_THEME[page.id]?.apply?.(win, theme); } catch (err) { console.warn("アプリの モードを 切りかえられませんでした。", err); }
    mine?.takeRecords();   // 自分で 変えた分は「アプリの ボタン」と まちがえないように 捨てる
  };
  const copyLook = () => {
    const to = win.document?.documentElement;
    if (!to) return;
    const from = document.documentElement;
    applyTheme(mainTheme());
    to.classList.toggle("reduce-motion", from.classList.contains("reduce-motion"));
    to.classList.toggle("compact-sidebar", from.classList.contains("compact-sidebar"));
    mine?.takeRecords();
  };
  copyLook();
  installScrollbars(win.document);   // 細いスクロールバー（core/effects/scrollbar.js）
  const look = new MutationObserver(copyLook);
  look.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
  stops.push(() => look.disconnect());

  // 窓の中で モードが 変わったとき（アプリの ボタン）：本体を 同じ モードに する → 全部の 窓に 広がる
  //   押してから 1.5 秒の あいだの 変化だけを「切りかえた」と みなす（アプリが はじまるときの 変化は、本体の モードに もどす）
  const markInput = () => { lastInput = Date.now(); };
  win.addEventListener("pointerdown", markInput, true);
  win.addEventListener("keydown", markInput, true);
  stops.push(() => { try { win.removeEventListener("pointerdown", markInput, true); win.removeEventListener("keydown", markInput, true); } catch { /* 窓がもうない */ } });
  mine = new MutationObserver((records) => {
    const to = win.document?.documentElement;
    if (!to) return;
    // 最後に 変わったのが class なら class="dark" で、data-theme なら data-theme で 見る
    const last = records[records.length - 1]?.attributeName;
    const theme = last === "class" ? (to.classList.contains("dark") ? "dark" : "light") : (to.dataset.theme === "dark" ? "dark" : "light");
    if (theme === mainTheme()) { applyTheme(theme); return; }            // 本体と 同じ（片方だけ 変わった）→ もう片方も そろえる
    if (Date.now() - lastInput < 1500 && themeHandler) {                 // アプリの ボタン → 本体を 変える（全部に 広がる）
      applyTheme(mainTheme());   // いったん もどして、画面全体の アニメーション（theme-transition.js）で いっしょに 切りかえる
      themeHandler(theme);
    }
    else applyTheme(mainTheme());                                        // アプリが 勝手に 変えた → 本体の モードに もどす
  });
  mine.observe(win.document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
  stops.push(() => mine.disconnect());
  // アプリの 画面が できあがったら、もう一度 そろえる（ボタンの 見た目も 合わせる）
  const onReady = () => applyTheme(mainTheme());
  win.addEventListener("DOMContentLoaded", onReady);
  win.addEventListener("load", onReady);
  stops.push(() => { try { win.removeEventListener("DOMContentLoaded", onReady); win.removeEventListener("load", onReady); } catch { /* 窓がもうない */ } });

  // ───────── 窓の中のマウスの動き・クリックを、外の画面のカーソルの効果に伝える（core/effects/mouse-effects.js） ─────────
  const iframe = frame[0];
  const toOuter = (e) => { const r = iframe.getBoundingClientRect(); return [r.left + e.clientX, r.top + e.clientY]; };
  const onMove = (e) => cursorMoved(...toOuter(e));
  const onDown = (e) => { const [x, y] = toOuter(e); cursorClicked(x, y); notePoint(x, y); };
  win.addEventListener("pointermove", onMove, { passive: true });
  win.addEventListener("pointerdown", onDown, { passive: true });
  stops.push(() => { try { win.removeEventListener("pointermove", onMove); win.removeEventListener("pointerdown", onDown); } catch { /* 窓がもうない */ } });

  // ───────── 窓の中で押したショートカットを、外の画面に伝える ─────────
  const onKey = (e) => {
    if (!(e.ctrlKey || e.metaKey || e.altKey) && !/^F\d+$/.test(e.key)) return;   // 普通の文字入力は伝えない
    const copy = new KeyboardEvent("keydown", {
      key: e.key, code: e.code, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
      repeat: e.repeat, bubbles: true, cancelable: true,
    });
    window.dispatchEvent(copy);
    if (copy.defaultPrevented) e.preventDefault();
  };
  win.addEventListener("keydown", onKey);
  stops.push(() => { try { win.removeEventListener("keydown", onKey); } catch { /* 窓がもうない */ } });

  // ───────── ファイルを窓に落としたときに、窓の中がそのファイルに切りかわらないようにする ─────────
  //   （窓の中で受け取りたいときは、その要素で drop を受け取れば使える）
  const stopFileDrop = (e) => e.preventDefault();
  for (const type of ["dragover", "drop"]) win.addEventListener(type, stopFileDrop);
  stops.push(() => { try { for (const type of ["dragover", "drop"]) win.removeEventListener(type, stopFileDrop); } catch { /* 窓がもうない */ } });

  // ───────── 窓の中の関数を、外から安全に呼ぶ（窓が閉じたあとは呼ばない） ─────────
  const watch = (subscribe, fn) => {
    const off = subscribe((...a) => { try { fn(...a); } catch (err) { console.error(err); } });
    stops.push(off);
    return off;
  };

  // ───────── 学習時間：startStudy で計りはじめ、stopStudy（またはページを閉じたとき）で足す ─────────
  let studying = null;   // { id, since }
  const stopStudy = () => {
    if (!studying) return 0;
    const sec = (Date.now() - studying.since) / 1000;
    const { id } = studying;
    studying = null;
    return addStudyTime(page.id, id, sec);
  };
  const startStudy = (id) => { stopStudy(); studying = { id, since: Date.now() }; };
  stops.push(stopStudy);

  info.stop = () => stops.splice(0).forEach((off) => off());

  return {
    page: { id: page.id, name: page.name },
    get user() { const u = info.getUser(); return u ? { ...u } : null; },
    onUserChange: (fn) => watch(onUserChange, fn),
    pages: PAGES.map((p) => ({ id: p.id, name: p.name })),
    notify: (opts) => notify(opts),
    unlock: (id) => unlockAchievement(page.id, id),
    addProgress: (id, n) => addProgress(page.id, id, n),
    setProgress: (id, n) => setProgress(page.id, id, n),
    invoke: (name, args) => invokeApp(page.id, name, args),
    sql: {
      query: (sql, params = []) => sqlApp(page.id, "local_query", { sql, params }),
      run: (sql, params = []) => sqlApp(page.id, "local_run", { sql, params }),
      batch: (steps = []) => sqlApp(page.id, "local_batch", { steps: steps.map((s) => ({ sql: s.sql, params: s.params ?? [] })) }),
      tables: () => sqlApp(page.id, "local_tables", {}),
    },
    open: (id) => info.open(id),
    openUrl: (url) => {
      if (!/^https?:\/\//i.test(String(url))) return Promise.reject(new Error("http:// か https:// の URL だけ開けます"));
      return inTauri ? openUrl(url) : Promise.resolve(window.open(url, "_blank", "noopener"));
    },
    rarities: RARITIES.map((r) => ({ id: r.id, name: r.name })),   // レア度の一覧（ブロンズ → シルバー → ゴールド の順）
    achievements: () => {
      const unlocked = getUnlocked();
      const progress = getProgress();
      return ALL.map((a) => ({
        key: a.key, appId: a.key.split(":")[0], appName: a.appName,
        id: a.id, name: a.name, desc: a.desc ?? "", icon: a.icon, goal: a.goal ?? 0,
        rarity: a.rarity, rarityName: a.rarityName,          // レア度（"bronze" / "silver" / "gold"）と、その名前（「ゴールド」など）
        gotAt: unlocked[a.key] ?? null,                     // 手に入れた日時（まだなら null）
        now: unlocked[a.key] ? (a.goal ?? 0) : (progress[a.key] ?? 0),   // 数をためるアチーブの今の数
      }));
    },
    onAchievementsChange: (fn) => watch(onAchievementsChange, fn),
    loginDays: () => getLoginDays(),
    onLoginDaysChange: (fn) => watch(onLoginsChange, fn),
    usage: (from, to) => getUsage(from, to),
    studyOf: (userId) => getRanking(userId),
    startStudy: (id) => startStudy(id),
    stopStudy: () => stopStudy(),
    addStudyTime: (id, sec) => addStudyTime(page.id, id, sec),
    stat: (id) => getStat(page.id, id),
    setStat: (id, n) => setStat(page.id, id, n),
    addStat: (id, n = 1) => addStat(page.id, id, n),
    stats: () => {
      // アプリを開いていた時間（使った時間の記録）と、アチーブの数も付ける
      const usage = getUsage("2000-01-01", "2999-12-31");
      const got = getUnlocked();
      return getAllStats().map((a) => {
        const mine = ALL.filter((x) => x.key.startsWith(`${a.app.id}:`));
        return { ...a, openSec: usage?.apps?.[a.app.id] ?? 0, achieve: { got: mine.filter((x) => got[x.key]).length, total: mine.length } };
      });
    },
    onStatsChange: (fn) => watch(onStatsChange, fn),
    onUsageChange: (fn) => watch(onUsageChange, fn),
    ...(info.extra?.({ watch }) ?? {}),
  };
}

// 窓の中から呼べるようにしておく（同じアプリの中の窓だけが使える）
window.__zemiApp = createApp;

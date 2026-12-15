// ═══════════════════════════════════════════════════════════════
//  ログインの処理（ログイン・新規登録・ログアウト・ログインを覚えておく）
//    ・ログインした人は、その PC の中のファイル（AppData の session.json）に覚えておきます
//      （ブラウザで開いたときは localStorage）。ログアウトするまで、次に起動したときもログインしたまま。
//    ・最後に使ってから SESSION_MONTHS か月たっていたら、もう一度ログインしてもらいます
//      （同じ ID でログインし直したら、名前・アイコンなどは元のまま）。
//  画面：LoginScreen.jsx（起動したときの画面）・LoginForm.jsx（ログイン / 新規登録の入力）・register.js（新規登録の入力チェック）
//  プロフィールの変更などは core/storage/account.js にあります。
//
//  ★ データベース（MariaDB の user テーブル）を使います（Rust：src-tauri/src/account.rs）
//    ・ログイン … メールアドレスと パスワード。2 段階：
//        checkLogin で あっているか 確かめて（アイコン・ニックネーム・ID が 返る。まだ ログインしない）
//        画面で「この アカウントで 合っていますか？」→「はい」で login（invoke("account_login")）
//    ・新規登録 … user テーブルに 入れる。ユーザ ID は 自分で 決める（invoke("account_register")）
//        suggestUserId … まだ 使われていない ID を 1 つ もらう ／ checkUserIdFree … その ID が 使えるか
//    ・DB（MariaDB）に つながっていないとき（オフライン）
//        ログイン … この PC で 前に ログインした ことが ある 人だけ できる（PC の 中の SQLite に 写しが ある。src-tauri/src/local.rs）
//        新規登録・パスワードの 変更 … できない（理由の文が 出る）
//        前に ログインして 覚えている人は、そのまま 使える（起動したときに DB に つながっていれば、DB の 最新の 情報に する）
//      ログアウトしたら、今 使っている 人が いないことを Rust に 伝える（invoke("sync_now")。送る・もらう 人：src-tauri/src/sync.rs）
//    ・ブラウザで 開いたとき（npm run dev）は DB が 使えないので、ログイン・新規登録は できない
// ═══════════════════════════════════════════════════════════════
import { load } from "@tauri-apps/plugin-store";
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "../core/storage/account.js";

const copy = (u) => JSON.parse(JSON.stringify(u));
const pad = (n) => String(n).padStart(2, "0");
/** 今日（PC の 日付）を "2026-12-04" の形で */
export const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ───────── データベース（Rust）を 呼ぶ ─────────
const NO_APP = "ログイン・新規登録は アプリ（npm run tauri dev）で 開いたときだけ できます（データベースを 使うため）。";

/** 起動してすぐは DB に つないでいる とちゅうなので、結果が 出るまで 待つ（いちばん長く 5 秒）。つながっていれば true */
export async function dbReady() {
  if (!inTauri) return false;
  for (let i = 0; i < 50; i++) {
    try {
      const s = await invoke("db_status");
      if (s.connected) return true;
      if (!s.message.includes("つないでいるところ")) return false;   // つながらなかった（理由は s.message）
    } catch {
      return false;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/** DB の つながり具合と くわしい 情報（Rust の db_status。ログインの画面の「くわしく見る」：DbHelp.jsx） */
export async function dbStatus() {
  if (!inTauri) return { connected: false, message: NO_APP, detail: null };
  try { return await invoke("db_status"); } catch (err) { return { connected: false, message: String(err), detail: null }; }
}

/** もう一度 DB に つなぐ（.env も 読みなおす。Rust の db_reconnect）→ db_status と 同じ形 */
export async function reconnectDb() {
  if (!inTauri) return { connected: false, message: NO_APP, detail: null };
  try { return await invoke("db_reconnect"); } catch (err) { return { connected: false, message: String(err), detail: null }; }
}

/** Rust の アカウントの 関数を呼ぶ（src-tauri/src/account.rs の account_…）。失敗したら 画面に出せる文を throw */
export async function callAccount(name, args = {}) {
  if (!inTauri) throw NO_APP;
  await dbReady();
  try {
    return await invoke(name, args);
  } catch (err) {
    throw String(err);
  }
}

let me = null;   // ログインしている人（ログアウト中は null）

/** 最後に使ってから、何か月たったらもう一度ログインしてもらうか */
export const SESSION_MONTHS = 3;
let lastActiveAt = "";   // 最後に使った日時（ISO の文字。ログインしている間、touchSession で更新）
let expiredUser = null;  // 起動したときに期限が切れていた人（同じ ID でログインし直したら、名前・アイコンなどを元にもどす）

// ───────── ログインしている人を覚えておく（ログアウトするまで） ─────────
const SESSION_FILE = "session.json";
const SESSION_KEY = "session";       // ブラウザのとき（localStorage）
let sessionStore = null;

/** 起動したときに 1 回だけ呼ぶ：前にログインしていた人を読む（src/main.jsx）
 *  DB に つながっていれば、DB の 最新の 情報に する（DB に いない人・退会した人なら、ログアウトした ことにする） */
export async function initSession() {
  try {
    if (inTauri) {
      sessionStore = await load(SESSION_FILE, { autoSave: false, defaults: {} });
      me = (await sessionStore.get("user")) ?? null;
      lastActiveAt = (await sessionStore.get("lastActiveAt")) ?? "";
    } else {
      me = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null");
      lastActiveAt = localStorage.getItem(SESSION_KEY + ":lastActiveAt") ?? "";
    }
  } catch (err) {
    console.warn("ログインの記録を読めませんでした。", err);
    me = null;
  }
  // 最後に使ってから SESSION_MONTHS か月以上たっていたら、ログインしていないことにする（ID はログインの画面に入れる）
  if (me && lastActiveAt) {
    const limit = new Date();
    limit.setMonth(limit.getMonth() - SESSION_MONTHS);
    if (new Date(lastActiveAt) < limit) {
      expiredUser = me;   // ファイルの中身は消さない（ログインし直したら、そのまま使う）
      me = null;
    }
  }
  // 覚えていた人を DB で 確かめる（DB に つながっていないときは、覚えていた 情報の まま 使う）
  if (me && (await dbReady())) {
    try {
      me = await invoke("account_get_me", { userId: me.userId });
      await saveSession();
    } catch (err) {
      if (String(err).includes("見つかりません")) {   // DB に いない人（前の 仮の ログインの人・退会した人）→ ログインし直してもらう
        me = null;
        await saveSession();
      }
    }
  }
}

/** 起動したときに、期限が切れてログインし直してもらう人の ID（なければ ""） */
export const expiredUserId = () => expiredUser?.userId ?? "";
/** その人の メールアドレス（ログインの 欄に はじめから 入れておく。なければ ""） */
export const expiredUserMail = () => expiredUser?.mail ?? "";

/** 「今使っている」と記録する（ログインしている間、core/App.jsx が起動したときと 1 時間ごとに呼ぶ）
 *  DB の user.last_active_at も 今の 日時に する（オンラインの 表示に 使う。つながっていなければ しない） */
export async function touchSession() {
  if (!me) return;
  if (inTauri) invoke("account_touch", { userId: me.userId }).catch(() => { /* DB に つながっていなくても よい */ });
  lastActiveAt = new Date().toISOString();
  try {
    if (sessionStore) { await sessionStore.set("lastActiveAt", lastActiveAt); await sessionStore.save(); }
    else if (!inTauri) localStorage.setItem(SESSION_KEY + ":lastActiveAt", lastActiveAt);
  } catch (err) {
    console.warn("最後に使った日時を保存できませんでした。", err);
  }
}

/** 今の me を保存する（null ならログアウト → 消す） */
async function saveSession() {
  try {
    if (sessionStore) {
      if (me) await sessionStore.set("user", me);
      else await sessionStore.delete("user");
      await sessionStore.save();
    } else if (!inTauri) {
      if (me) localStorage.setItem(SESSION_KEY, JSON.stringify(me));
      else localStorage.removeItem(SESSION_KEY);
    }
  } catch (err) {
    console.warn("ログインの記録を保存できませんでした。", err);
  }
}

/** 起動したときにログインしている人（していなければ null）。App.jsx が最初に使う */
export const savedUser = () => (me ? copy(me) : null);

/** 新規登録（入力のチェックは register.js で済んでいる）。DB の user に 入れて、その人で ログインした状態になる
 *  ユーザ ID は input.userId（自分で 決めた ID。もう 使われていたら エラーの 文が throw される） */
export async function register(input) {
  me = await callAccount("account_register", { input, day: today() });
  expiredUser = null;
  await saveSession();
  await touchSession();
  return copy(me);
}

/** まだ 使われていない ユーザ ID を 1 つ もらう（mail … メールアドレス。@ の 前を もとに 作る：taro → 使われていれば taro2） */
export async function suggestUserId(mail) {
  return callAccount("account_suggest_id", { base: (mail ?? "").trim() });
}

/** その ユーザ ID が 使えるか：使えれば ""、だめなら 理由の文（形が ちがう・もう 使われている） */
export async function checkUserIdFree(userId) {
  try { await callAccount("account_check_id", { userId: (userId ?? "").trim() }); return ""; }
  catch (err) { return String(err); }
}

/** ログインの 前の 確認：メールアドレスと パスワードが あっていたら { userId, name, avatar, color } を返す
 *  （まだ ログインしない。画面で「この アカウントで 合っていますか？」と 聞いてから login を 呼ぶ） */
export async function checkLogin(mail, password) {
  const m = (mail ?? "").trim();
  if (!m) throw "メールアドレスを入力してください。";
  if (!password) throw "パスワードを入力してください。";
  return callAccount("account_check_login", { mail: m, password });
}

/** ログイン：メールアドレスと パスワード（checkLogin で 確かめた あと、「はい」を 押したら 呼ぶ） */
export async function login(mail, password) {
  const m = (mail ?? "").trim();
  if (!m) throw "メールアドレスを入力してください。";
  if (!password) throw "パスワードを入力してください。";
  me = await callAccount("account_login", { mail: m, password, day: today() });
  expiredUser = null;
  await saveSession();
  await touchSession();
  return copy(me);
}

/** ログインしている人の ID（していなければ ""）。アチーブ・使った時間などを人ごとに分けるのに使う */
export const currentUserId = () => me?.userId ?? "";

/** ログアウト（覚えていたログインも消す） */
export async function logout() {
  me = null;
  expiredUser = null;
  await saveSession();
  if (inTauri) invoke("sync_now", { userId: null }).catch(() => { /* 伝えられなくても よい */ });
}

// ───────── core/storage/account.js（プロフィールの変更）が使う ─────────
/** ログインしている人（そのままの形。していなければ null） */
export const sessionUser = () => me;

/** ログインしている人の情報を入れかえて保存する（変えたあとの人を返す） */
export async function setSessionUser(user) {
  me = user;
  await saveSession();
  return me;
}

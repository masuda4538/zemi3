// ═══════════════════════════════════════════════════════════════
//  アカウントのデータを扱う関数（データベース：MariaDB）
//    プロフィールの変更（updateMe・updateAvatar・changePassword）、性別・言語と試験の一覧、
//    どこでも使う inTauri（アプリとして動いているか）・isDev（開発中か）
//  ★ ログイン・新規登録・ログアウト・ログインを覚えておく処理は src/system/log_in/session.js にあります
//
//  ★ データベースの テーブル（docs/sql/01_create_tables.sql）を 使います（Rust：src-tauri/src/account.rs）
//    ・性別の一覧 … gender　　言語・試験の一覧 … language（追加もできる）
//    ・プロフィール … user（ニックネーム・姓・名・カタカナ・メール・生年月日・性別）と user_language（えらんだ 言語・試験）
//    ・パスワード … user.password（★ 今は 入力した文字の まま 入れている）
//    ・アイコンの画像 … DB には 入れない。AppData の images/avatar/<ユーザ ID>.png に 保存して、user.avatar_url に 場所だけ 入れる
//    変更したら、ログインしている人として PC の中のファイル（session.json）にも 覚えておく
//    DB に つながっていないときは、理由の文（「データベースに つながっていません…」）が throw されます
//
//  失敗したときは、画面に出せる文（文字列）が throw されます。
// ═══════════════════════════════════════════════════════════════

import { sessionUser, setSessionUser, callAccount, currentUserId } from "../../log_in/session.js";

/** Tauri のアプリとして動いているか（ブラウザで開いたときは false） */
export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** 開発中（npm run tauri dev）か。exe にしたときは false */
export const isDev = import.meta.env.DEV;

const copy = (u) => JSON.parse(JSON.stringify(u));

/** ログインしている人の ID（していなければ エラー） */
function myId() {
  const me = sessionUser();
  if (!me) throw "ログインしていません。もう一度ログインしてください。";
  return me.userId;
}

// ───────── 画面から呼ぶ関数 ─────────

/** 性別の一覧 [{ genderId, genderName }]（gender テーブル） */
export const getGenders = () => callAccount("account_genders");

/** 言語・試験の一覧 [{ languageId, languageName, languageKind }]（language テーブル。languageKind：0 言語 ／ 1 試験） */
export const getLanguages = () => callAccount("account_languages");

/** 言語・試験を追加する（同じ名前があれば、それが返る）。名前に「試験」が入っていれば 試験として 入る */
export async function addLanguage(name) {
  const n = name.trim();
  if (!n) throw "言語・試験の名前を入力してください。";
  return callAccount("account_add_language", { name: n, userId: currentUserId() || null });
}

/** ログインしている人の最新の情報（DB から 読みなおす） */
export async function getMe() {
  return copy(await setSessionUser(await callAccount("account_get_me", { userId: myId() })));
}

/** ログインしている人の情報を変更する（変更後の情報が返る）
 *  input：{ name（ニックネーム）, lastName, firstName, lastNameKana, firstNameKana, mail, genderId, birthDate, languageIds } */
export async function updateMe(input) {
  const next = await callAccount("account_update_me", { userId: myId(), input });
  return copy(await setSessionUser(next));
}

/** アイコンの画像を変える（dataUrl は画像の data URL。"" で画像なし）。変更後の情報が返る
 *  画像は AppData の images/avatar に ファイルで 保存して、DB には 場所だけ 入れる（Rust の account_update_avatar） */
export async function updateAvatar(dataUrl) {
  const next = await callAccount("account_update_avatar", { userId: myId(), dataUrl });
  return copy(await setSessionUser(next));
}

/** パスワードを変更する（今のパスワードが ちがうときは エラー） */
export async function changePassword(current, next) {
  await callAccount("account_change_password", { userId: myId(), current, next });
}

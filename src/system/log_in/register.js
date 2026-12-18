// ═══════════════════════════════════════════════════════════════
//  アカウント：新規登録の処理（ステップ・入力のチェック・送るデータを作る）
//  画面は LoginForm.jsx の RegisterForm、登録する関数は session.js の register
// ═══════════════════════════════════════════════════════════════
import {
  checkUserId, checkPassword, checkConfirm, checkNickname, checkRealName, checkKana, checkMail, checkGender, checkBirth, toDateString,
} from "../core/utils/validate.js";

/** 新規登録フォームの最初の値
 *  ユーザ ID は 自分で 決める（メールアドレスを 入れると、まだ 使われていない ID が 自動で 入る。LoginForm.jsx）
 *  ログインは メールアドレスと パスワード */
export const emptyRegister = () => ({
  userId: "",          // ユーザ ID（core_user.user_id。半角の 英字・数字・「_」で 3〜16 文字）
  idTaken: { id: "", message: "" },   // ユーザ ID が もう 使われていたとき：{ 確かめた ID, 理由の文 }（DB に 聞いた 結果）
  name: "",            // ニックネーム（user.user_name）
  lastName: "",        // 姓（漢字。外国の人は 本名）
  firstName: "",       // 名
  lastNameKana: "",    // 姓（カタカナ）
  firstNameKana: "",   // 名（カタカナ）
  password: "",
  confirm: "",
  mail: "",
  genderId: 0,
  birth: { year: "", month: "", day: "" },
  languageIds: [],   // 任意
});

/** 新規登録の入力チェック → 項目ごとのメッセージ（問題なければ ""） */
export const checkRegister = (f) => ({
  userId: checkUserId(f.userId.trim()) || (f.idTaken.id === f.userId.trim() ? f.idTaken.message : ""),
  name: checkNickname(f.name),
  lastName: checkRealName(f.lastName, "姓"),
  firstName: checkRealName(f.firstName, "名"),
  lastNameKana: checkKana(f.lastNameKana, "姓"),
  firstNameKana: checkKana(f.firstNameKana, "名"),
  password: checkPassword(f.password),
  confirm: checkConfirm(f.password, f.confirm),
  mail: checkMail(f.mail),
  genderId: checkGender(f.genderId),
  birth: checkBirth(f.birth),
});

// ───────── 新規登録のステップ ─────────
//  ステップを増やす・入れかえるときは、ここと LoginForm.jsx の RegisterForm（ステップごとの中身）を直します。
//  fields … そのステップで入力する項目（「次へ」を押したときに、ここだけチェックする）
export const STEPS = [
  { key: "account",   title: "アカウント",   desc: "ログインに使う メールアドレスとパスワード、ユーザ ID を決めます。", fields: ["mail", "userId", "password", "confirm"] },
  { key: "profile",   title: "プロフィール", desc: "ニックネーム・名前（カタカナも）・生年月日・性別を入力します。", fields: ["name", "lastName", "firstName", "lastNameKana", "firstNameKana", "birth", "genderId"] },
  { key: "languages", title: "言語・試験",   desc: "勉強している言語や、受ける・持っている試験を選びます。", fields: [], optional: true },
  { key: "confirm",   title: "確認",         desc: "内容を確かめて「登録してはじめる」を押してください。", fields: [] },
];

/** そのステップの項目だけのエラー */
export function stepErrors(form, index) {
  const all = checkRegister(form);
  return Object.fromEntries(STEPS[index].fields.map((k) => [k, all[k]]));
}

/** before より前で、エラーがある最初のステップ（なければ -1） */
export function firstInvalidStep(form, before = STEPS.length) {
  for (let i = 0; i < before; i++) {
    if (Object.values(stepErrors(form, i)).some(Boolean)) return i;
  }
  return -1;
}

/** session.js の register に送る形にする（Rust の account_register の input） */
export const toRegisterInput = (f) => ({
  userId: f.userId.trim(),
  name: f.name.trim(),
  lastName: f.lastName.trim(),
  firstName: f.firstName.trim(),
  lastNameKana: f.lastNameKana.trim(),
  firstNameKana: f.firstNameKana.trim(),
  password: f.password,
  mail: f.mail.trim(),
  genderId: f.genderId,
  birthDate: toDateString(f.birth),
  languageIds: f.languageIds,
});

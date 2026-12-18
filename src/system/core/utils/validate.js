// ═══════════════════════════════════════════════════════════════
//  入力のチェック（新規登録とアカウント画面で共通）
//  問題があればメッセージ、なければ "" を返します。
// ═══════════════════════════════════════════════════════════════

/** ユーザ ID（新規登録で 自分で 決める。半角の 英字・数字・「_」で 3〜16 文字。DB の きまりと 同じ） */
export function checkUserId(v) {
  if (!v) return "ユーザ ID を入力してください。";
  if (!/^[A-Za-z0-9_]+$/.test(v)) return "半角の 英字・数字・「_」だけで 入力してください。";
  if (v.length < 3 || v.length > 16) return "3〜16 文字にしてください。";
  return "";
}

export function checkPassword(v) {
  if (!v) return "パスワードを入力してください。";
  if ([...v].length < 8 || [...v].length > 64) return "8〜64 文字にしてください。";
  return "";
}

export function checkConfirm(password, confirm) {
  if (!confirm) return "確認のため、もう一度入力してください。";
  if (password !== confirm) return "パスワードが一致しません。";
  return "";
}

export function checkName(v) {
  if (!v.trim()) return "名前を入力してください。";
  if ([...v].length > 255) return "255 文字までにしてください。";
  return "";
}

/** ニックネーム（呼び名。広場や フレンド一覧に出す） */
export function checkNickname(v) {
  if (!v.trim()) return "ニックネームを入力してください。";
  if ([...v.trim()].length > 255) return "255 文字までにしてください。";
  return "";
}

/** 姓・名（漢字。外国の人は 本名）。label …「姓」か「名」 */
export function checkRealName(v, label) {
  if (!v.trim()) return `${label}を入力してください。`;
  if ([...v.trim()].length > 100) return "100 文字までにしてください。";
  return "";
}

/** 姓・名の カタカナ（カタカナ・のばす「ー」・中黒「・」・空白 だけ。DB の きまりと同じ） */
export function checkKana(v, label) {
  const s = v.trim();
  if (!s) return `${label}（カタカナ）を入力してください。`;
  if (!/^[ァ-ヶー・ 　]+$/.test(s)) return "カタカナで入力してください（ひらがな・漢字・半角カナ・英字は使えません）。";
  if ([...s].length > 100) return "100 文字までにしてください。";
  return "";
}

/** ひらがなを カタカナに かえる（カタカナの欄から 出たときに使う。「たなか」→「タナカ」） */
export const toKatakana = (v) => v.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

export function checkMail(v) {
  const s = v.trim();
  if (!s) return "メールアドレスを入力してください。";
  if (s.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(s)) return "メールアドレスの形が正しくありません。";
  return "";
}

export function checkGender(id) {
  return id ? "" : "性別を選んでください。";
}

/** 生年月日 { year, month, day }（どれも文字列）→ "" か メッセージ */
export function checkBirth({ year, month, day }) {
  if (!year || !month || !day) return "生年月日を選んでください。";
  const d = new Date(Number(year), Number(month) - 1, Number(day));
  if (d.getMonth() !== Number(month) - 1) return "ない日付です。";
  if (d > new Date()) return "未来の日付は選べません。";
  return "";
}

/** { year, month, day } → "YYYY-MM-DD" */
export const toDateString = ({ year, month, day }) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** "YYYY-MM-DD" → { year, month, day } */
export function fromDateString(s) {
  const [year = "", month = "", day = ""] = (s ?? "").split("-");
  return { year, month: String(Number(month) || ""), day: String(Number(day) || "") };
}

/** エラーが 1 つもないか */
export const noErrors = (errors) => Object.values(errors).every((m) => !m);

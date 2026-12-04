// ═══════════════════════════════════════════════════════════════
//  データベースに つながらないときの「くわしく見る」と「もう一度つなぐ」（ログイン・新規登録の エラーの下に出る）
//    error   … 今の エラーの文。「データベース」が 入っているときだけ 出す
//    onFixed … もう一度 つないで つながったときに 呼ぶ（エラーを 消して「つながりました」を出す）
//  くわしい 情報は Rust の db_status の detail（src-tauri/src/db.rs）。パスワードは 出さない
//    動いている場所（Windows ／ WSL）・今のフォルダー・読んだ .env の場所・つなぎ先・MariaDB からの エラー・直し方の ヒント
//  「くわしい情報をコピー」で 文にして コピーできる（先生や チームの人に 見せるとき）
// ═══════════════════════════════════════════════════════════════
import { useState } from "react";
import { Spinner } from "../core/components/Form";
import { dbStatus, reconnectDb } from "./session.js";

/** くわしい 情報 → コピー用の 文 */
function toText(st) {
  const d = st?.detail ?? {};
  return [
    `結果：${st?.message ?? ""}`,
    `動いている場所：${d.place ?? ""}`,
    `今のフォルダー：${d.workDir ?? ""}`,
    `.env：${d.envFile || "見つかりません"}`,
    ...(d.envFile ? [] : (d.searched ?? []).map((s) => `  さがした場所：${s}`)),
    `つなぎ先：${d.target || "—"}（パスワードは 出しません）`,
    ...(d.rawError ? [`MariaDB からの エラー：${d.rawError}`] : []),
    ...(d.warnings ?? []).map((w) => `注意：${w}`),
    ...(d.hints ?? []).map((h) => `ヒント：${h}`),
    `確かめた日時：${d.checkedAt ?? ""}`,
  ].join("\n");
}

export default function DbHelp({ error, onFixed }) {
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState(null);       // db_status の 結果
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!/データベース/.test(error ?? "")) return null;

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) setSt(await dbStatus());
  };

  // もう一度 つなぐ（.env も 読みなおす）
  const retry = async () => {
    setBusy(true);
    const s = await reconnectDb();
    setSt(s);
    setBusy(false);
    if (s?.connected) { setOpen(false); onFixed?.(); }
    else setOpen(true);
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(toText(st)); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* コピーできなくても よい */ }
  };

  const d = st?.detail;
  return (
    <div className="db-help">
      <div className="db-help-bar">
        <button type="button" className="db-help-link" onClick={toggle} aria-expanded={open}>
          {open ? "くわしい情報を閉じる" : "くわしく見る"}
        </button>
        <button type="button" className="btn btn-ghost db-help-retry" onClick={retry} disabled={busy}>
          {busy ? <><Spinner />つないでいます…</> : "もう一度つなぐ"}
        </button>
      </div>
      {open && (
        <div className="db-help-box">
          {!st ? <p className="db-help-wait"><Spinner />調べています…</p> : (
            <>
              <dl>
                <div><dt>結果</dt><dd>{st.message}</dd></div>
                {d && <>
                  <div><dt>動いている場所</dt><dd>{d.place}</dd></div>
                  <div><dt>今のフォルダー</dt><dd className="db-path">{d.workDir || "—"}</dd></div>
                  <div><dt>.env</dt><dd className="db-path">{d.envFile || "見つかりません"}</dd></div>
                  {!d.envFile && d.searched?.length > 0 && (
                    <div><dt>さがした場所</dt><dd className="db-path">{d.searched.map((s) => <span key={s}>{s}</span>)}</dd></div>
                  )}
                  <div><dt>つなぎ先</dt><dd className="db-path">{d.target || "—"}<small>（パスワードは 出しません）</small></dd></div>
                  {d.rawError && <div><dt>MariaDB からの エラー</dt><dd className="db-path">{d.rawError}</dd></div>}
                  {d.warnings?.map((w) => <div key={w}><dt>注意</dt><dd>{w}</dd></div>)}
                  <div><dt>確かめた日時</dt><dd>{d.checkedAt}</dd></div>
                </>}
              </dl>
              {d?.hints?.length > 0 && (
                <div className="db-help-hints">
                  <b>直し方の ヒント</b>
                  <ul>{d.hints.map((h) => <li key={h}>{h}</li>)}</ul>
                </div>
              )}
              <p className="db-help-foot">
                <span>.env を 直したり MariaDB を 起動したりしたら「もう一度つなぐ」を 押してください。</span>
                <button type="button" className="db-help-link" onClick={copy}>{copied ? "コピーしました" : "くわしい情報をコピー"}</button>
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

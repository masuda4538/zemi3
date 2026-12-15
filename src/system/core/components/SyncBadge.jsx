// ═══════════════════════════════════════════════════════════════
//  画面のいちばん上の帯（WindowControls）の まん中に出す、オフラインの 小さな札
//  データは いつも PC の 中（SQLite）に 保存して、MariaDB に つながったら 送っています（src-tauri/src/sync.rs）
//  この 札は、ふだんは 出ません。出るのは：
//    ・オフライン（MariaDB に つながらない）… 「オフライン PC に 保存中（送っていないもの 3 件）」
//    ・つながって、ためていた 分を 送っている あいだ … 「送っています 3 件」
//    ・MariaDB に ことわられた ものが ある … 「送れなかったもの 1 件」（上に のせると わけが 出る）
//  押すと、すぐ つなぎなおして 送る（invoke("sync_now")。送れなかった ものが あるときは もう一度 送る：sync_retry_failed）
//  送れなかった ものが あるときは、右に ごみ箱（2 回 押すと 消す：sync_discard_failed。MariaDB には 送らない）
//  3 秒ごとに invoke("sync_status") で ようすを 見る。MariaDB から 最新を もらったら（pulled が 変わったら）、
//  使った時間・学習時間・ログインした日を 読みなおす（ほかの PC で 使った 分も 画面に 出るように）
// ═══════════════════════════════════════════════════════════════
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "../storage/account.js";
import { loadUsage } from "../storage/usage.js";
import { loadStats } from "../storage/stats.js";
import { refreshLoginDays } from "../storage/logins.js";

const POLL_MS = 3000;

export default function SyncBadge({ userId }) {
  const [st, setSt] = useState(null);        // sync_status の 結果
  const [busy, setBusy] = useState(false);   // 押して つなぎなおしている とちゅう
  const [sure, setSure] = useState(false);   // ごみ箱を 1 回 押した（もう一度 押すと 消える）
  const pulled = useRef(null);

  useEffect(() => {
    if (!inTauri) return undefined;
    let alive = true;
    const tick = async () => {
      try {
        const s = await invoke("sync_status");
        if (!alive) return;
        setSt(s);
        // MariaDB から 最新を もらった → 画面の 記録を 読みなおす（はじめの 1 回は 数を 覚えるだけ）
        if (pulled.current !== null && s.pulled !== pulled.current) {
          loadUsage();
          loadStats(null);
          refreshLoginDays();
        }
        pulled.current = s.pulled;
      } catch { /* ブラウザ・とちゅうで 閉じた など */ }
    };
    tick();
    const t = setInterval(tick, POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // 起動したとき・ログインした人が 変わったとき：今 使っている 人を Rust に 伝えて、送る → もらう
  useEffect(() => {
    if (!inTauri || !userId) return;
    invoke("sync_now", { userId }).then(setSt).catch(() => {});
  }, [userId]);

  if (!st) return null;
  const offline = !st.online;
  const sending = st.online && st.pending > 0;
  if (!offline && !sending && !st.failed && !st.localError) return null;

  const retry = async () => {
    if (busy) return;
    setBusy(true);
    try { setSt(await invoke(st.failed ? "sync_retry_failed" : "sync_now", { userId })); } catch { /* なにもしない */ }
    setBusy(false);
  };
  /** 送れなかった ものを 消す（まちがえて 消さないように、1 回目は「もう一度 押すと 消えます」） */
  const discard = async () => {
    if (!sure) { setSure(true); setTimeout(() => setSure(false), 2500); return; }
    setSure(false);
    try { setSt(await invoke("sync_discard_failed")); } catch { /* なにもしない */ }
  };

  let kind = "offline", title = "オフライン", text = "PC に 保存中";
  if (st.localError) { kind = "error"; title = "保存できません"; text = "PC の 中の データベース"; }
  else if (offline) { if (st.pending > 0) text += `（送っていないもの ${st.pending} 件）`; }
  else if (sending) { kind = "sending"; title = "送っています"; text = `${st.pending} 件`; }
  else { kind = "error"; title = "送れなかったもの"; text = `${st.failed} 件`; }

  const tip = [
    st.localError
      ? st.localError
      : offline
        ? "データベース（MariaDB）に つながっていません。データは この PC の 中に 保存しています。つながったら 自動で 送ります（30 秒ごとに つなぎなおします）。"
        : "ためていた データを データベースに 送っています。",
    st.failed ? `データベースに ことわられた ものが ${st.failed} 件 あります：${st.lastError ?? ""}` : "",
    st.localPath ? `PC の 中の データベース：${st.localPath}` : "",
    st.failed ? "押すと、もう一度 送ります（右の ごみ箱を 2 回 押すと、送らずに 消します）。" : "押すと、すぐ つなぎなおして 送ります。",
  ].filter(Boolean).join("\n");

  return (
    <div className={`tb-sync is-${kind}${busy ? " is-busy" : ""}`} role="status">
    <button type="button" className="tb-sync-main" onClick={retry} title={tip} aria-label={`${title} ${text}。押すと つなぎなおします`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {kind === "sending"
          ? <><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></>
          : kind === "error"
            ? <><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4.5M12 17.5v.01" /></>
            : <><path d="M3 9.5a14 14 0 0 1 18 0" /><path d="M6.5 13a9 9 0 0 1 11 0" /><path d="M10 16.5a4 4 0 0 1 4 0" /><path d="M4 4l16 16" /></>}
      </svg>
      <b>{title}</b>
      <span>{text}</span>
    </button>
    {st.failed > 0 && (
      <button type="button" className={`tb-sync-del${sure ? " is-sure" : ""}`} onClick={discard}
        title={sure ? "もう一度 押すと、送れなかった ものを 消します" : "送れなかった ものを 消す（2 回 押す）"} aria-label="送れなかった ものを 消す">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6" /></svg>
      </button>
    )}
    </div>
  );
}

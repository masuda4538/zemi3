// ═══════════════════════════════════════════════════════════════
//  画面のいちばん上の帯（WindowControls）の まん中に出す、タイマーの小さな札
//  タイマーが 動いている・一時停止中のときだけ出る（どのページを見ているときも）
//    「● ポモドーロ 勉強中 12:34」… 押すと タイマーのページを開く
//    右の小さなボタン … 一時停止 ／ 再開（タイマーの窓に「切りかえて」と伝える）
//    いくつか はじまっていたら、いちばん あとから動かしたものと「ほか 1」
//  タイマーの様子は、タイマーが保存している中身から 0.5 秒ごとに 計算する（application/timer/js/status.js）
//  一時停止・再開は、タイマーの窓（iframe）に postMessage で伝える（application/timer/js/main.js が受け取る）
//    onOpen … タイマーのページを開く　onWake … タイマーの窓が まだないときに 裏で読み込ませる
// ═══════════════════════════════════════════════════════════════
import { useEffect, useState } from "react";
import { timerStatus } from "../../application/timer/js/status.js";

/** タイマーの窓（裏で動いている iframe） */
const timerFrame = () => document.querySelector('iframe[data-app-id="timer"]')?.contentWindow ?? null;

export default function TimerBadge({ onOpen, onWake }) {
  const [list, setList] = useState(() => timerStatus());
  useEffect(() => {
    const tick = () => setList(timerStatus());
    const t = setInterval(tick, 500);
    window.addEventListener("storage", tick);   // タイマーの窓が保存したら すぐ
    return () => { clearInterval(t); window.removeEventListener("storage", tick); };
  }, []);
  if (!list.length) return null;
  const top = list[0];
  const others = list.length - 1;

  /** 一時停止 ／ 再開（窓が まだなければ、読み込ませてから伝える） */
  const toggle = () => {
    const send = () => { const w = timerFrame(); if (w) w.postMessage({ type: "zemi-timer:toggle", mode: top.mode }, location.origin); return !!w; };
    if (send()) return;
    onWake?.();
    let n = 0;
    const retry = setInterval(() => { if (send() || ++n > 30) clearInterval(retry); }, 100);
  };
  const label = `${top.name}${top.phase ? ` ${top.phase}` : ""}`;
  const all = list.map((x) => `${x.name}${x.phase ? `（${x.phase}）` : ""} ${x.text}${x.running ? "" : "（一時停止中）"}`).join("\n");

  return (
    <div className={`tb-timer${top.running ? " is-run" : " is-pause"}${top.isBreak ? " is-break" : ""}`} role="status">
      <button type="button" className="tb-timer-main" onClick={onOpen} title={`${all}\n押すと タイマーを開きます`} aria-label={`${label} ${top.text}${top.running ? "" : " 一時停止中"}。タイマーを開く`}>
        <i aria-hidden="true">{top.running ? "" : "Ⅱ"}</i>
        <span className="tb-timer-name">{label}</span>
        <b>{top.text}</b>
        {others > 0 && <small>ほか {others}</small>}
      </button>
      <button type="button" className="tb-timer-btn" onClick={toggle} title={top.running ? "一時停止" : "再開"} aria-label={`${top.name}を${top.running ? "一時停止" : "再開"}する`}>
        {top.running
          ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12" /></svg>
          : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>}
      </button>
    </div>
  );
}

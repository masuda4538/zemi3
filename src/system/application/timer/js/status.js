// ═══════════════════════════════════════════════════════════════
//  タイマー：今の様子を 読むだけの部品（画面は さわらない）
//  タイマー（js/main.js）が localStorage の "zemi-timer" に 保存している中身から、
//  「はじまっているタイマー」の一覧を作ります。
//  使っているところ：本体の 画面のいちばん上の帯（core/components/TimerBadge.jsx）
//    → ほかのページを見ているときも、動いているタイマーを 上に出す
//  ★ main.js の 保存の形（sw・cd・pm）を変えたら、ここも合わせる
// ═══════════════════════════════════════════════════════════════

/** タイマーが 保存に使っている名前 */
export const TIMER_KEY = "zemi-timer";

const pad = (n) => String(n).padStart(2, "0");
/** 時間を文字にする（1 時間をこえたら 時:分:秒） */
function fmt(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
/** 残り時間は 切り上げて見せる（タイマーの画面と同じ） */
const fmtLeft = (ms) => fmt(Math.ceil(Math.max(0, ms) / 1000) * 1000);
const PHASE_NAME = { work: "勉強中", short: "休憩中", long: "長い休憩中" };

/** 保存してある中身を読む（なければ null） */
export function readTimer() {
  try { return JSON.parse(localStorage.getItem(TIMER_KEY) ?? "null"); } catch { return null; }
}

/** はじまっているタイマーの一覧（動いているものが先。その中では あとから動かしたものが先）
 *  [{ mode, name, phase, text, running, isBreak }]
 *    mode … "stopwatch" ／ "countdown" ／ "pomodoro"
 *    name … タイマーの名前　phase … ポモドーロの段階（「勉強中」など。ほかは ""）
 *    text … 見せる時間（ストップウォッチは たった時間、ほかは 残り時間）
 *    running … 動いているか（false なら 一時停止中）　isBreak … ポモドーロの休憩中か */
export function timerStatus(s = readTimer(), now = Date.now()) {
  if (!s) return [];
  const elapsed = (t) => (t?.acc ?? 0) + (t?.running ? now - (t.startedAt ?? now) : 0);
  const begun = (t) => !!t && (t.running || (t.acc ?? 0) > 0);
  const list = [];
  if (begun(s.sw)) {
    list.push({ mode: "stopwatch", name: "ストップウォッチ", phase: "", text: fmt(elapsed(s.sw)), running: !!s.sw.running, isBreak: false, at: s.sw.startedAt ?? 0 });
  }
  if (begun(s.cd) && !s.cd.done) {
    const total = (s.cd.seconds ?? (s.cd.minutes ?? 25) * 60) * 1000;
    list.push({ mode: "countdown", name: "カウントダウン", phase: "", text: fmtLeft(total - elapsed(s.cd)), running: !!s.cd.running, isBreak: false, at: s.cd.startedAt ?? 0 });
  }
  if (begun(s.pm)) {
    const phase = s.pm.phase ?? "work";
    const total = (s.pm[phase] ?? 25) * 60000;
    list.push({ mode: "pomodoro", name: "ポモドーロ", phase: PHASE_NAME[phase] ?? "", text: fmtLeft(total - elapsed(s.pm)), running: !!s.pm.running, isBreak: phase !== "work", at: s.pm.startedAt ?? 0 });
  }
  return list.sort((a, b) => (b.running - a.running) || (b.at - a.at));
}

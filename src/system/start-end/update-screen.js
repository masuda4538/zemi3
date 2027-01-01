// ═══════════════════════════════════════════════════════════════
//  アップデートの画面（exe で起動したときに、新しい版があるかを確かめる）★ 文を変えるときはここ
//  見た目は update-screen.css。スタート画面（loading-screen.html）の上に、そのまま出します
//
//  流れ
//    1. 起動すると、Rust（src-tauri/src/updater.rs）に「exe を作ったあとにプログラムを変えたか」を聞く
//    2. 変わっていなければ、何も出さずに、いつものスタート画面へ（「Enter キーを押してはじめる」）
//    3. 変わっていれば、スタッピーの下に「新しい版があります」
//         Enter … アップデートする ／ Esc … あとで（今の版のまま使う。次に起動したときにまた聞く）
//    4. アップデート中は、バーと「今なにをしているか」を出す（exeを作る.bat と同じビルドを、見えないところで動かす）
//         Esc を 2 回 … やめる（今の版のまま使う）
//    5. できたら「アップデートが終わりました」→ 新しい版が自動で起動して、この画面は閉じる
//       できなかったら、エラーの行を出す → Enter で 今の版のまま使う
//  npm run tauri dev（開発用）や、ブラウザで開いたときは、何もしない
//  呼んでいるところ：src/main.jsx（checkUpdate が終わってから、スタート画面の「Enter キーを押してはじめる」を出す）
// ═══════════════════════════════════════════════════════════════
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { inTauri } from "../core/storage/account.js";
import "./update-screen.css";

/** 画面に出す文 */
const TEXT = {
  askTitle: "新しい版があります",
  askGo: "アップデートする",
  askLater: "あとで",
  runTitle: "アップデートしています",
  cancel: "やめる",
  cancelAgain: "もう一度 Esc で やめます",
  cancelling: "止めています…",
  doneTitle: "アップデートが終わりました",
  doneSub: "新しい版を起動します…",
  errTitle: "アップデートできませんでした",
  errGo: "このまま起動する",
  errLog: "くわしい記録：src-tauri\\target\\selfupdate-log.txt",
  stage: {
    prepare: "準備しています",
    install: "部品を入れています（npm install）",
    front: "画面を作っています",
    compile: "プログラムを組み立てています",
    link: "最後のまとめをしています（数分かかることがあります）",
    swap: "新しい版に入れかえています",
    done: "できました",
  },
};

/** 新しい版があるかを確かめて、あればアップデートの画面を出す
 *  今の版のまま使うとき（新しい版が無い・あとで・やめた・できなかった）に終わる
 *  アップデートできたときは、新しい版が起動してこの画面は閉じるので、終わらない */
export async function checkUpdate() {
  if (!inTauri) return;
  const boot = document.getElementById("boot");
  if (!boot) return;
  let info;
  try { info = await invoke("selfupdate_check"); } catch { return; }   // 確かめられなくても、そのまま起動する
  if (!info?.available) return;
  await new Promise((resolve) => new UpdateScreen(boot, info, resolve).ask());
}

/** 秒を「2:05」の形に */
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
/** 前回にかかった時間の文 */
const lastText = (s) => (s ? `前回は 約 ${Math.max(1, Math.round(s / 60))} 分` : "はじめは 数分 かかります");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

class UpdateScreen {
  constructor(boot, info, resolve) {
    this.boot = boot;
    this.info = info;
    this.resolve = resolve;
    this.pct = 0;
    this.linkAt = 0;
    this.phase = "ask";
    this.box = document.createElement("div");
    this.box.className = "boot-up";
    this.box.setAttribute("role", "dialog");
    this.box.setAttribute("aria-live", "polite");
    boot.querySelector(".boot-sub")?.after(this.box);
    boot.classList.add("is-update");
    this.onKey = this.onKey.bind(this);
    window.addEventListener("keydown", this.onKey, true);
    this.box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-up]");
      if (b) this.act(b.dataset.up);
    });
  }

  /** 1. 聞く */
  ask() {
    this.phase = "ask";
    const { changed, files, lastSeconds } = this.info;
    this.box.innerHTML = `
      <p class="boot-up-title">${TEXT.askTitle}</p>
      <p class="boot-up-sub">変わったファイル ${changed} こ${files?.[0] ? `（いちばん新しいもの：${esc(files[0])}）` : ""}</p>
      <div class="boot-up-btns">
        <button type="button" class="boot-up-btn is-main" data-up="go"><kbd>Enter</kbd>${TEXT.askGo}</button>
        <button type="button" class="boot-up-btn" data-up="later"><kbd>Esc</kbd>${TEXT.askLater}</button>
      </div>
      <p class="boot-up-note">${lastText(lastSeconds)}</p>`;
  }

  /** 2. アップデートする */
  async start() {
    this.phase = "run";
    this.box.innerHTML = `
      <p class="boot-up-title">${TEXT.runTitle}</p>
      <div class="boot-up-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div>
      <div class="boot-up-row"><span class="boot-up-stage">${TEXT.stage.prepare}</span><b class="boot-up-pct">0%</b></div>
      <p class="boot-up-note"><span class="boot-up-time">経過 0:00</span> ・ ${lastText(this.info.lastSeconds)}</p>
      <button type="button" class="boot-up-btn is-small" data-up="cancel"><kbd>Esc</kbd><span>${TEXT.cancel}</span></button>`;
    this.unlisten = await listen("selfupdate-progress", (e) => this.show(e.payload));
    try {
      await invoke("selfupdate_start");
    } catch (err) {
      this.show({ stage: "error", message: String(err), tail: [] });
    }
  }

  /** 進みぐあいを出す */
  show(p) {
    if (p.stage === "cancelled") return this.finish();
    if (p.stage === "error") return this.fail(p);
    if (p.stage === "done") {
      this.phase = "done";
      this.box.innerHTML = `
        <p class="boot-up-title">${TEXT.doneTitle}</p>
        <div class="boot-up-bar is-done"><i style="width:100%"></i></div>
        <p class="boot-up-note">${TEXT.doneSub}</p>`;
      return;
    }
    if (this.phase !== "run") return;
    const pct = Math.max(this.pct, this.percent(p));
    this.pct = pct;
    const stage = TEXT.stage[p.stage] ?? TEXT.stage.prepare;
    const count = p.stage === "compile" && p.total ? `（${p.done} / ${p.total}）` : "";
    const q = (s) => this.box.querySelector(s);
    q(".boot-up-bar i").style.width = `${pct.toFixed(1)}%`;
    q(".boot-up-bar").setAttribute("aria-valuenow", String(Math.round(pct)));
    q(".boot-up-stage").textContent = stage + count;
    q(".boot-up-pct").textContent = `${Math.floor(pct)}%`;
    q(".boot-up-time").textContent = `経過 ${clock(p.elapsed ?? 0)}`;
  }

  /** 段階と数から、バーの長さ（0〜100）を決める */
  percent(p) {
    const creep = (from, to, sec, half) => from + (to - from) * (1 - Math.pow(0.5, sec / half));   // 時間がたつほど、ゆっくり近づく
    const t = p.elapsed ?? 0;
    switch (p.stage) {
      case "prepare": return 1;
      case "install": return creep(2, 8, t, 60);
      case "front":   return creep(4, 12, t, 20);
      case "compile": return p.total ? 12 + 78 * (p.done / p.total) : creep(12, 60, t, 120);
      case "link":
        if (!this.linkAt) this.linkAt = t;
        return creep(90, 98, t - this.linkAt, 90);
      case "swap":    return 99;
      default:        return this.pct;
    }
  }

  /** できなかった */
  fail(p) {
    this.phase = "error";
    const tail = (p.tail ?? []).map(esc).join("\n");
    this.box.innerHTML = `
      <p class="boot-up-title is-ng">${TEXT.errTitle}</p>
      <p class="boot-up-sub">${esc(p.message || "")}</p>
      ${tail ? `<pre class="boot-up-log">${tail}</pre>` : ""}
      <div class="boot-up-btns">
        <button type="button" class="boot-up-btn is-main" data-up="continue"><kbd>Enter</kbd>${TEXT.errGo}</button>
      </div>
      <p class="boot-up-note">${TEXT.errLog}</p>`;
  }

  act(what) {
    if (this.phase === "ask" && what === "go") this.start();
    else if (this.phase === "ask" && what === "later") this.finish();
    else if (this.phase === "run" && what === "cancel") this.cancel();
    else if (this.phase === "error" && what === "continue") this.finish();
  }

  /** やめる（1 回目は「もう一度」、2 回目で止める） */
  cancel() {
    const label = this.box.querySelector("[data-up='cancel'] span");
    if (!this.cancelArmed) {
      this.cancelArmed = true;
      if (label) label.textContent = TEXT.cancelAgain;
      clearTimeout(this.cancelTimer);
      this.cancelTimer = setTimeout(() => { this.cancelArmed = false; if (label) label.textContent = TEXT.cancel; }, 3000);
      return;
    }
    clearTimeout(this.cancelTimer);
    this.phase = "cancelling";
    if (label) label.textContent = TEXT.cancelling;
    invoke("selfupdate_cancel").catch(() => this.finish());
  }

  onKey(e) {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();   // うしろの画面（ログインのボタンなど）が押されないように
    if (e.repeat) return;
    const map = { ask: { Enter: "go", Escape: "later" }, run: { Escape: "cancel" }, error: { Enter: "continue" } };
    const what = map[this.phase]?.[e.key];
    if (what) this.act(what);
  }

  /** 今の版のまま使う（アップデートの画面を片づけて、いつものスタート画面にもどす） */
  finish() {
    if (this.phase === "closed") return;
    this.phase = "closed";
    window.removeEventListener("keydown", this.onKey, true);
    this.unlisten?.();
    this.box.remove();
    this.boot.classList.remove("is-update");
    this.resolve();
  }
}

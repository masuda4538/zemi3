// ═══════════════════════════════════════════════════════════════
//  ホーム：右下の 広場の札の「★ お気に入り ／ フレンド ／ おすすめ」を 押したときに 出る、その広場の人の リスト ★ 自由に書きかえてよい
//  項目を 押しても 広場は 移動しない（リストが 出るだけ）。広場の 行き来は 左右の矢印・← → キー
//  使い方（js/main.js）：
//    const plazaList = mountPlazaList({
//      buttons: [押す項目（data-plaza="0〜2"）], box: リストを 入れる要素,
//      groups: [{ title: "お気に入りの広場", kind: "friend", people: () => [人] }, …],   … 0 ／ 1 ／ 2 番の 広場
//                kind … "friend"（フレンド）／ "recommend"（おすすめの人）
//      isFavorite: (userId) => お気に入りか, onFavorite: (フレンド) => お気に入りを切りかえる,
//      onGo: (人, 広場の番号) => その広場へ 行って その人の カードを 開く,
//      onDetail: (userId) => くわしく（フレンド詳細）, onChat: (userId) => チャット,
//    });
//    plazaList.draw()   … 開いていれば 書き直す（お気に入りが 変わったとき など）
//    plazaList.close()  … 閉じる
//  1 人ぶん：アイコン（色と 名前の 1 文字目）・名前・オンライン（緑の点） ／ 最後のログイン。フレンドは 右に ☆（お気に入り）
//    行を 押すと その人が 開いて：アチーブの 取得率・おすすめの わけ（おすすめの人）・
//      「広場へ」（どの人も）・「くわしく」「チャット」（フレンド）
//  閉じる：同じ 項目を もう一度 押す ・ × ・ リストの 外を 押す ・ Esc キー
// ═══════════════════════════════════════════════════════════════
import { lastLoginText } from "../../../pages/friends/friends-sample.js";   // 最後のログインの書き方（フレンドのページと同じ）

/** 文字を HTML に 安全に 入れる（< や & を そのまま 出す） */
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// 線の アイコン（絵文字は 使わない）
const ICON = {
  close: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  chev: `<svg class="pl-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`,
  go: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>`,
  detail: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`,
  chat: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>`,
};

export function mountPlazaList({ buttons, box, groups, isFavorite, onFavorite, onGo, onDetail, onChat }) {
  let openAt = -1;     // 開いている 広場の 番号（閉じているときは −1）
  let openId = null;   // リストの中で 開いている 人（userId）

  /** 1 人ぶんの 行 */
  const row = (f, kind) => {
    const friend = kind === "friend", fav = friend && isFavorite(f.userId), on = openId === f.userId;
    const status = f.online ? "<i></i>オンライン" : `最後のログイン ${esc(lastLoginText(f.lastLogin, false))}`;
    return `
      <li class="pl-row${on ? " is-open" : ""}" style="--c:${esc(f.color)}" data-id="${esc(f.userId)}">
        <div class="pl-top">
          <button type="button" class="pl-toggle" data-act="toggle" aria-expanded="${on}">
            <span class="pl-avatar" aria-hidden="true">${esc([...(f.name || "?")][0])}</span>
            <span class="pl-who"><b>${esc(f.name)}</b><small>${status}</small></span>
            ${ICON.chev}
          </button>
          ${friend ? `<button type="button" class="pl-fav${fav ? " is-on" : ""}" data-act="fav" aria-pressed="${fav}" aria-label="${esc(f.name)} さんを お気に入り${fav ? "から外す" : "にする"}">${fav ? "★" : "☆"}</button>` : ""}
        </div>
        ${on ? `
        <div class="pl-open">
          <div class="pl-ach">アチーブ <span><i style="width:${Math.max(0, Math.min(100, f.achieve ?? 0))}%"></i></span><b>${f.achieve ?? 0}%</b></div>
          ${!friend && f.reason ? `<p class="pl-reason">${esc(f.reason)}</p>` : ""}
          <div class="pl-actions">
            <button type="button" class="pl-btn is-go" data-act="go">${ICON.go}広場へ</button>
            ${friend ? `<button type="button" class="pl-btn" data-act="detail">${ICON.detail}くわしく</button><button type="button" class="pl-btn" data-act="chat">${ICON.chat}チャット</button>` : ""}
          </div>
        </div>` : ""}
      </li>`;
  };

  /** リストの 中身を 書く */
  const draw = () => {
    if (openAt < 0) return;
    const g = groups[openAt], list = g.people();
    const scroll = box.querySelector(".pl-list")?.scrollTop ?? 0;   // 書き直しても いちばん上へ もどらないように
    box.setAttribute("aria-label", `${g.title}の人`);
    box.innerHTML = `
      <div class="pl-head">
        <h3>${esc(g.title)}</h3><i>${list.length}人</i>
        <button type="button" class="pl-close" data-act="close" aria-label="閉じる">${ICON.close}</button>
      </div>
      <ul class="pl-list">
        ${list.length ? list.map((f) => row(f, g.kind)).join("") : `<li class="pl-empty">この 広場には まだ だれも いません</li>`}
      </ul>`;
    box.querySelector(".pl-list").scrollTop = scroll;
  };
  const open = (i) => {
    if (openAt !== i) openId = null;
    openAt = i;
    draw();
    box.hidden = false;
    buttons.forEach((b) => b.setAttribute("aria-expanded", String(Number(b.dataset.plaza) === i)));
  };
  const close = (focus = false) => {
    if (openAt < 0) return;
    const b = buttons[openAt];
    openAt = -1; openId = null;
    box.hidden = true;
    buttons.forEach((x) => x.setAttribute("aria-expanded", "false"));
    if (focus) b?.focus();
  };

  // 項目を 押す：その広場の リストを 開く（同じ 項目なら 閉じる）
  buttons.forEach((b) => b.addEventListener("click", () => {
    const i = Number(b.dataset.plaza);
    if (openAt === i) close(); else open(i);
  }));
  // リストの中を 押したとき（1 か所で まとめて 受け取る）
  box.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const act = t.dataset.act;
    if (act === "close") { close(true); return; }
    const li = t.closest(".pl-row"), at = openAt;
    const f = groups[at].people().find((x) => x.userId === li?.dataset.id);
    if (!f) return;
    if (act === "toggle") {   // その人を 開く ／ 閉じる
      openId = openId === f.userId ? null : f.userId;
      draw();
      box.querySelector(`.pl-row[data-id="${CSS.escape(f.userId)}"] .pl-toggle`)?.focus();
    }
    if (act === "fav") { onFavorite(f); draw(); }   // その人は もう片方の 広場の リストへ 移る
    if (act === "go") { close(); onGo(f, at); }
    if (act === "detail") { close(); onDetail(f.userId); }
    if (act === "chat") { close(); onChat(f.userId); }
  });
  // リストの 外を 押したら 閉じる（項目そのものは 上の click で 開け閉めする）
  const onDown = (e) => { if (openAt >= 0 && !box.contains(e.target) && !buttons.some((b) => b.contains(e.target))) close(); };
  const onKey = (e) => { if (e.key === "Escape" && openAt >= 0) close(true); };
  document.addEventListener("pointerdown", onDown);
  document.addEventListener("keydown", onKey);

  return {
    draw, close,
    isOpen: () => openAt >= 0,
    destroy() { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); },
  };
}

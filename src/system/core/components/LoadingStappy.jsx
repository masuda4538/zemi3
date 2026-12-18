// ═══════════════════════════════════════════════════════════════
//  ロード画面の スタッピー（アプリごとに ちがう 姿）★ 見た目と 動きは loading-stappy.css
//  使っているところ：AppFrame.jsx（アプリを 開いている あいだの ロード画面）
//
//  スタッピーの 絵（object/character/images の 跳ねる姿）に、アプリに 合った 道具の 絵（SVG）を 重ねて いる
//    programming … ノートパソコンで プログラムを 書いている（画面の コードが 1 行ずつ 打たれる）
//    research    … 探偵の ぼうしと 大きな 虫めがね（虫めがねが ゆれる）
//    zukan       … ひらいた 図鑑を 読んでいる（ページが めくれる）
//    quiz        … リングの 単語カードを 見ている（カードが めくれる）
//    timer       … ストップウォッチで 計っている（針が まわる）
//    そのほか     … 本を 持った いつもの スタッピー
//  道具の 絵は、スタッピーの 絵と 同じ 大きさの 座標（たて 273 × よこ 256）で かいている
//
//  ★ 自分で 描いた 絵に したいときは、object/character/images/loading/ に「アプリの id.png」
//    （例：programming.png）を 入れると、その 絵が 出る（道具は 重ねない）
// ═══════════════════════════════════════════════════════════════
import { IMAGES } from "../../object/character/images.js";
import "./loading-stappy.css";

// 自分で 用意した 絵（object/character/images/loading/<id>.png）。ない アプリは 下の 道具の 絵
const CUSTOM = Object.fromEntries(
  Object.entries(import.meta.glob("../../object/character/images/loading/*.png", { eager: true, import: "default" }))
    .map(([path, url]) => [path.split("/").pop().replace(/\.png$/, ""), url]),
);

// ───── 道具の 絵（SVG の 中身。座標は スタッピーの 絵と 同じ 256 × 273） ─────
const LINE = 'stroke="#5c4640" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"';

const PROPS = {
  // ノートパソコン（画面に コードが 1 行ずつ 打たれる・カーソルが 点めつ）
  programming: `
    <g class="ls-pc">
      <rect x="54" y="146" width="148" height="96" rx="12" fill="#cbd5e1" ${LINE}/>
      <rect x="64" y="156" width="128" height="76" rx="6" fill="#1e2a47"/>
      <text x="72" y="172" class="ls-pc-tag">&lt;/&gt;</text>
      <g class="ls-code" stroke-width="5" stroke-linecap="round">
        <path class="ls-c1" d="M100 168h52" stroke="#7dd3fc"/>
        <path class="ls-c2" d="M80 184h34" stroke="#f472b6"/><path class="ls-c3" d="M120 184h50" stroke="#fde68a"/>
        <path class="ls-c4" d="M88 200h60" stroke="#86efac"/>
        <path class="ls-c5" d="M80 216h28" stroke="#c4b5fd"/>
      </g>
      <rect class="ls-cursor" x="114" y="210" width="7" height="12" rx="1.5" fill="#f8fafc"/>
      <path d="M30 242h196l-14 22H44z" fill="#e2e8f0" ${LINE}/>
      <path d="M108 252h40" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/>
    </g>`,
  // 探偵の ぼうし（チェックの 鹿撃ち帽）と 大きな 虫めがね
  research: `
    <g class="ls-hat">
      <path d="M40 54c10 10 34 14 52 12l-6 10c-22 2-40-6-46-22z" fill="#8a5a33" ${LINE}/>
      <path d="M216 54c-10 10-34 14-52 12l6 10c22 2 40-6 46-22z" fill="#8a5a33" ${LINE}/>
      <path d="M56 62C52 26 88 2 130 2s78 24 74 60c-26 10-122 10-148 0z" fill="#b07a45" ${LINE}/>
      <g stroke="#8a5a33" stroke-width="3" opacity=".75">
        <path d="M84 12v50M108 5v60M132 3v62M156 5v60M180 12v50"/><path d="M60 28h140M56 46h148"/>
      </g>
      <path d="M118 6c4-6 16-6 20 0-6 4-14 4-20 0z" fill="#8a5a33" ${LINE}/>
    </g>
    <g class="ls-lens">
      <path d="M186 124l40 52" stroke="#5c4640" stroke-width="20" stroke-linecap="round"/>
      <path d="M186 124l40 52" stroke="#8b5a2b" stroke-width="11" stroke-linecap="round"/>
      <circle cx="160" cy="94" r="36" fill="rgb(219 234 254 / .45)" stroke="#5c4640" stroke-width="14"/>
      <circle cx="160" cy="94" r="36" fill="none" stroke="#d4a24c" stroke-width="7"/>
      <path d="M140 80a24 24 0 0 1 18-12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>
    </g>`,
  // ひらいた 図鑑（右の ページが めくれる）
  zukan: `
    <g class="ls-book">
      <path d="M50 168l78 10 78-10v76l-78 12-78-12z" fill="#3a8f80" ${LINE}/>
      <path d="M58 164c26-4 50 0 70 12v72c-20-10-44-14-70-10z" fill="#fffaf0" ${LINE}/>
      <path d="M198 164c-26-4-50 0-70 12v72c20-10 44-14 70-10z" fill="#fffaf0" ${LINE}/>
      <path d="M78 196c4-14 18-20 30-14-2 14-16 22-30 14z" fill="#86c98f"/><path d="M80 196l26-12" stroke="#4d8f5a" stroke-width="2"/>
      <path d="M72 222h40M72 230h30" stroke="#cbb89a" stroke-width="3" stroke-linecap="round"/>
      <circle cx="162" cy="196" r="9" fill="#fbbf24"/><circle cx="162" cy="196" r="4" fill="#f97316"/>
      <path d="M144 220h40M144 228h28" stroke="#cbb89a" stroke-width="3" stroke-linecap="round"/>
      <path class="ls-page" d="M128 176c18-12 44-16 70-12v72c-26-4-50 0-70 10z" fill="#fff6e3" ${LINE}/>
    </g>`,
  // リングの 単語カード（いちばん 前の カードが めくれる）
  quiz: `
    <g class="ls-cards">
      <rect x="86" y="168" width="104" height="66" rx="10" fill="#e0f2fe" ${LINE} transform="rotate(10 96 176)"/>
      <rect x="80" y="170" width="104" height="66" rx="10" fill="#fff" ${LINE} transform="rotate(4 90 178)"/>
      <g class="ls-card-back"><rect x="74" y="172" width="104" height="66" rx="10" fill="#fff" ${LINE}/>
        <text x="128" y="214" class="ls-card-a">りんご</text></g>
      <g class="ls-card-front"><rect x="74" y="172" width="104" height="66" rx="10" fill="#fff" ${LINE}/>
        <text x="128" y="214" class="ls-card-q">apple</text><path d="M96 224h64" stroke="#bfdbfe" stroke-width="3" stroke-linecap="round"/></g>
      <circle cx="88" cy="184" r="9" fill="none" stroke="#f59e0b" stroke-width="5"/>
    </g>`,
  // ストップウォッチ（針が まわる・まわりの 青い わが のびる）
  timer: `
    <g class="ls-watch">
      <rect x="118" y="146" width="20" height="14" rx="3" fill="#3b82f6" ${LINE}/>
      <path d="M164 166l10-10" stroke="#5c4640" stroke-width="12" stroke-linecap="round"/><path d="M164 166l10-10" stroke="#3b82f6" stroke-width="6" stroke-linecap="round"/>
      <circle cx="128" cy="208" r="46" fill="#f8fafc" ${LINE}/>
      <circle class="ls-watch-arc" cx="128" cy="208" r="38" fill="none" stroke="#60a5fa" stroke-width="6" stroke-linecap="round" transform="rotate(-90 128 208)"/>
      <g stroke="#94a3b8" stroke-width="3" stroke-linecap="round"><path d="M128 176v6M128 234v6M96 208h6M154 208h6"/></g>
      <path class="ls-watch-hand" d="M128 208V180" stroke="#ef4444" stroke-width="5" stroke-linecap="round"/>
      <circle cx="128" cy="208" r="6" fill="#5c4640"/>
    </g>`,
};

/** id のアプリの ロード画面の スタッピー */
export default function LoadingStappy({ id }) {
  if (CUSTOM[id]) {
    return <div className="ls-stage"><img className="ls-img" src={CUSTOM[id]} alt="" draggable="false" /></div>;
  }
  const props = PROPS[id];
  return (
    <div className={`ls-stage ls-${props ? id : "default"}`}>
      <span className="ls-shadow" aria-hidden="true" />
      <div className="ls-body">
        <img className="ls-img" src={props ? IMAGES.jump : IMAGES.main} alt="" draggable="false" />
        {props && <svg className="ls-props" viewBox="0 0 256 273" aria-hidden="true" dangerouslySetInnerHTML={{ __html: props }} />}
      </div>
    </div>
  );
}

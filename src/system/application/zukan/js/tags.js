import {
    $,
    esc,
    initCommon,
    confirmDlg,
    updateNavCounts
} from "./common.js";

// 初期データ
const DEFAULT_ITEMS = [
    { id: 1, w: "IPアドレス", d: ["インターネットやイントラネットなどのネットワークに接続されたすべての機器を識別するための番号。"], t: ["ネットワーク", "応用情報技術者試験", "基礎知識"] },
    { id: 2, w: "サブネットマスク", d: ["IPアドレスのネットワーク部とホスト部を区別するための値。"], t: ["ネットワーク", "基礎知識"] },
    { id: 3, w: "正規化", d: ["データの重複や矛盾を避けるため、表を分割して整理すること。"], t: ["データベース", "応用情報技術者試験"] },
    { id: 4, w: "HSRP", d: ["ルータの冗長化を行うシスコ独自のプロトコル。"], t: ["ネットワーク", "プロトコル"] },
    { id: 5, w: "主キー", d: ["表の中で行を一意に識別するための列。"], t: ["データベース", "基礎知識"] },
    { id: 6, w: "TCP", d: ["信頼性のある通信を実現するトランスポート層のプロトコル。"], t: ["ネットワーク", "プロトコル"] }
];

const DEFAULT_TAGS = [
    "ネットワーク",
    "プロトコル",
    "応用情報技術者試験",
    "基礎知識",
    "データベース"
];

// データ読み込み
function loadData() {
    try {
        const savedItems = localStorage.getItem("zukan_items");
        const savedTags = localStorage.getItem("zukan_tags");

        return {
            items: savedItems ? JSON.parse(savedItems) : structuredClone(DEFAULT_ITEMS),
            tags: savedTags ? JSON.parse(savedTags) : [...DEFAULT_TAGS]
        };
    } catch (e) {
        return {
            items: structuredClone(DEFAULT_ITEMS),
            tags: [...DEFAULT_TAGS]
        };
    }
}

// データ保存
function saveData() {
    try {
        localStorage.setItem("zukan_items", JSON.stringify(items));
        localStorage.setItem("zukan_tags", JSON.stringify(tags));
    } catch (e) { }
}

let { items, tags } = loadData();

// ナビゲーション件数更新
updateNavCounts(items.length, tags.length);

// 状態管理
let adding = false;   // 新規追加行の表示状態
let addVal = "";      // 新規追加の入力保持用（エラー再描画時用）
let editing = -1;     // 編集中のインデックス
let terr = "";        // エラーメッセージ

// タグの使用件数
function cnt(t) {
    return items.filter(it => it.t.includes(t)).length;
}

// タグ名のバリデーション（ignoreIndex: 編集時に自分自身を重複判定から除外する用）
function validateTag(v, ignoreIndex = -1) {
    if (!v) return "タグ名を入力してください";
    if (v.length > 30) return "タグ名は30文字以内で入力してください。";
    if (tags.some((t, j) => j !== ignoreIndex && t === v)) {
        return "同じ名前のタグが既にあります。";
    }
    return "";
}

// タグ一覧表示
function renderTags() {
    // 新規追加用の先頭行HTML
    const addRow = adding
        ? `<tr>
      <td>
        <input type="text" id="tadd" value="${esc(addVal)}" placeholder="新しいタグ名" aria-label="新しいタグ名">
        ${terr ? `<p class="err">${esc(terr)}</p>` : ""}
      </td>
      <td>0</td>
      <td>
        <div class="btns">
          <button class="pri" data-add-ok><i data-lucide="check"></i>確定</button>
          <button data-add-cancel><i data-lucide="x"></i>取消</button>
        </div>
      </td>
    </tr>`
        : "";

    // 既存タグ一覧HTML
    const listRows = tags.map((t, i) =>
        `<tr>
      <td>
        ${i === editing
            ? `<input type="text" id="tedit" value="${esc(t)}" aria-label="変更後のタグ名">
             ${terr ? `<p class="err">${esc(terr)}</p>` : ""}`
            : esc(t)}
      </td>
      <td>${cnt(t)}</td>
      <td>
        <div class="btns">
          ${i === editing
            ? `<button class="pri" data-ok="${i}"><i data-lucide="check"></i>確定</button>`
            : `<button data-ed="${i}"><i data-lucide="pencil"></i>編集</button>`}
          <button class="out-dng" data-rm="${i}"><i data-lucide="trash-2"></i>削除</button>
        </div>
      </td>
    </tr>`
    ).join("");

    $("#tbody").innerHTML = addRow + listRows;
    $("#pcount").textContent = tags.length + " 件";
    updateNavCounts(items.length, tags.length);

    // 入力欄に自動フォーカス
    if (adding && $("#tadd")) $("#tadd").focus();
    if (editing >= 0 && $("#tedit")) $("#tedit").focus();
}

// 新規追加の確定処理
function commitAdd() {
    const input = $("#tadd");
    if (!input) return;

    const v = input.value.trim();
    addVal = input.value;
    terr = validateTag(v);

    if (!terr) {
        tags.unshift(v); // 先頭に追加（末尾にしたい場合は tags.push(v) に変更）
        adding = false;
        addVal = "";
        saveData();
    }

    renderTags();
}

// 編集の確定処理
function commitEdit(i) {
    const input = $("#tedit");
    if (!input) return;

    const v = input.value.trim();
    terr = validateTag(v, i);

    if (!terr) {
        items.forEach(it => {
            it.t = it.t.map(t => t === tags[i] ? v : t);
        });

        tags[i] = v;
        editing = -1;
        saveData();
    }

    renderTags();
}

// 共通初期化
initCommon();

// 「新規タグ追加」ボタン押下
$("#add-tag-btn").addEventListener("click", () => {
    adding = true;
    addVal = "";
    editing = -1; // 他行が編集中なら閉じる
    terr = "";
    renderTags();
});

// タグ一覧のボタン操作
$("#tbody").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;

    // 新規追加確定
    if (b.dataset.addOk !== undefined) {
        commitAdd();
    }

    // 新規追加キャンセル
    if (b.dataset.addCancel !== undefined) {
        adding = false;
        addVal = "";
        terr = "";
        renderTags();
    }

    // 編集開始
    if (b.dataset.ed !== undefined) {
        adding = false; // 新規追加中なら閉じる
        addVal = "";
        editing = +b.dataset.ed;
        terr = "";
        renderTags();
    }

    // 編集確定
    if (b.dataset.ok !== undefined) {
        commitEdit(+b.dataset.ok);
    }

    // タグ削除
    if (b.dataset.rm !== undefined) {
        const i = +b.dataset.rm;

        confirmDlg(
            `タグ「${tags[i]}」を削除します。`,
            "全ての単語から外されます（単語は残ります）。よろしいですか？",
            () => {
                items.forEach(it => {
                    it.t = it.t.filter(t => t !== tags[i]);
                });

                tags.splice(i, 1);
                if (editing === i) editing = -1;
                saveData();
                renderTags();
            }
        );
    }
});

// Enterで確定・Escでキャンセル
$("#tbody").addEventListener("keydown", e => {
    if (e.target.id === "tadd") {
        if (e.key === "Enter") {
            e.preventDefault();
            commitAdd();
        } else if (e.key === "Escape") {
            adding = false;
            addVal = "";
            terr = "";
            renderTags();
        }
    }

    if (e.target.id === "tedit") {
        if (e.key === "Enter") {
            e.preventDefault();
            commitEdit(editing);
        } else if (e.key === "Escape") {
            editing = -1;
            terr = "";
            renderTags();
        }
    }
});

// 初回表示
renderTags();
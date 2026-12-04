import {
    $,
    esc,
    initCommon,
    confirmDlg,
    updateNavCounts
} from "./common.js";

// ============================================================
// 初期データ（IDは固定。index.js と同じ値にすること）
// ============================================================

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

// ============================================================
// データ読み込み・保存
// ============================================================

// 次のID（DBの自動採番の代わり）
const nextId = list => Math.max(0, ...list.map(i => i.id)) + 1;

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

function saveData() {
    try {
        localStorage.setItem("zukan_items", JSON.stringify(items));
        localStorage.setItem("zukan_tags", JSON.stringify(tags));
    } catch (e) { }
}

let { items, tags } = loadData();

// ============================================================
// データ操作（将来ここをRust+DBに差し替える）
// ============================================================

function getItem(id) {
    return items.find(i => i.id === id) ?? null;
}

function createItem(data) {
    const item = { id: nextId(items), ...data };
    items.unshift(item);
    saveData();
    return item;
}

function updateItem(id, data) {
    const idx = items.findIndex(i => i.id === id);
    if (idx === -1) return null;
    items[idx] = { id, ...data };
    saveData();
    return items[idx];
}

function deleteItem(id) {
    items = items.filter(i => i.id !== id);
    saveData();
}

// 新規タグをタグ一覧に反映する
function registerTags(list) {
    list.forEach(t => {
        if (!tags.includes(t)) tags.push(t);
    });
}

// ============================================================
// モード判定：?id= なし=新規 / あり+該当=編集 / あり+なし=エラー
// ============================================================

const idParam = new URLSearchParams(location.search).get("id");
const target = idParam === null ? null : getItem(Number(idParam));
const mode = idParam === null ? "create" : target ? "edit" : "notfound";

// 戻り先：新規→一覧、編集→詳細
const backUrl = mode === "edit"
    ? `detail.html?id=${encodeURIComponent(target.id)}`
    : "index.html";

// ============================================================
// 共通初期化
// ============================================================

initCommon();
updateNavCounts(items.length, tags.length);

// 該当データなし：フォームを出さず、メッセージだけ表示
if (mode === "notfound") {
    $("#title").textContent = "データが見つかりません";
    $(".form").innerHTML = `
      <p class="err">指定された単語が見つかりません。削除されたか、URLが正しくない可能性があります。</p>
      <div class="actions">
        <button class="pri" id="toList">図鑑一覧へ戻る</button>
      </div>`;
    $("#toList").onclick = () => { location.href = "index.html"; };
} else {
    initForm();
}

// ============================================================
// フォーム（新規・編集 共通）
// ============================================================

function initForm() {
    // 説明文・タグ（編集なら既存の値で開始）
    let ex = mode === "edit" && target.d.length ? [...target.d] : [""];
    let ft = mode === "edit" ? [...target.t] : [];

    // --- 表示 ---

    function drawE() {
        $("#expls").innerHTML = ex.map((v, i) =>
            `<div class="expl">
          <label>説明${i + 1}</label>
          <textarea data-i="${i}" placeholder="説明を入力">${esc(v)}</textarea>
          ${i ? `<button class="dng" data-del="${i}" style="margin-top:6px;padding:2px 10px;font-size:13px">この説明を削除</button>` : ""}
        </div>`
        ).join("");
    }

    function drawT() {
        $("#tchips").innerHTML = ft.map(t =>
            `<span class="chip">${esc(t)}<button data-t="${esc(t)}" aria-label="外す">✕</button></span>`
        ).join("");

        const v = $("#tagin").value.trim();

        $("#tsug").innerHTML = tags
            .filter(t => !ft.includes(t) && t.includes(v))
            .map(t => `<button data-t="${esc(t)}">${esc(t)}</button>`)
            .join("") || `<span class="note">「${esc(v)}」は新しいタグとして追加されます</span>`;
    }

    function addTag(t) {
        t = t.trim();
        if (t && !ft.includes(t)) ft.push(t);
        $("#tagin").value = "";
        drawT();
    }

    // --- モードによる見た目の切り替え ---

    if (mode === "edit") {
        $("#title").textContent = "データ編集";
        document.title = "データ編集 - デジタル図鑑アプリ 画面モック";
        $("#word").value = target.w;
    } else {
        $("#title").textContent = "新規データ登録";
        $("#delWord").style.display = "none";
        $("#mocknote").style.display = "none";
    }

    // --- 説明文 ---

    $("#expls").addEventListener("input", e => {
        if (e.target.dataset.i) {
            ex[e.target.dataset.i] = e.target.value;
        }
    });

    $("#expls").addEventListener("click", e => {
        if (e.target.dataset.del) {
            ex.splice(e.target.dataset.del, 1);
            drawE();
        }
    });

    $("#addExpl").onclick = () => {
        ex.push("");
        drawE();
    };

    // --- タグ ---

    $("#tagin").onfocus = () => {
        drawT();
        $("#tsug").classList.add("on");
    };

    $("#tagin").oninput = drawT;

    $("#tagin").onkeydown = e => {
        if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            addTag($("#tagin").value);
        }
    };

    $("#tadd").onclick = () => addTag($("#tagin").value);

    $("#tsug").onclick = e => {
        if (e.target.dataset.t) addTag(e.target.dataset.t);
    };

    $("#tchips").onclick = e => {
        const t = e.target.dataset.t;
        if (t) {
            ft = ft.filter(x => x !== t);
            drawT();
        }
    };

    document.addEventListener("click", e => {
        if (!e.target.closest("#tsug,#tagin")) {
            $("#tsug").classList.remove("on");
        }
    });

    // --- 保存 ---

    $("#save").onclick = () => {
        const w = $("#word").value.trim();
        const d = ex.map(x => x.trim()).filter(Boolean);

        // 同名チェック（編集中の自分自身は除く）
        const dup = items.some(i => i.w === w && i.id !== target?.id);

        $("#werr").textContent =
            !w ? "単語名を入力してください。" :
            w.length > 50 ? "単語名は50文字以内で入力してください。" :
            dup ? "同じ単語名がすでに登録されています。" : "";

        $("#eerr").textContent =
            d.length ? "" : "説明を1つ以上入力してください。";

        if ($("#werr").textContent || $("#eerr").textContent) return;

        registerTags(ft);

        const data = { w, d, t: [...ft] };

        if (mode === "edit") {
            updateItem(target.id, data);
            location.href = backUrl;
        } else {
            const created = createItem(data);
            location.href = backUrl;
        }
    };

    // --- キャンセル ---

    $("#cancel").onclick = () => {
        location.href = backUrl;
    };

    // --- 削除（編集時のみ表示） ---

    $("#delWord").onclick = () => {
        if (mode !== "edit") return;

        confirmDlg(
            `「${target.w}」を削除します。`,
            "説明も一緒に削除されます。よろしいですか？",
            () => {
                deleteItem(target.id);
                location.href = "index.html";
            }
        );
    };

    // --- 初期表示 ---

    drawE();
    drawT();
}
import { $, esc, initCommon, updateNavCounts } from "./common.js";

// index.js と同一の初期データ（localStorage未保存時のフォールバック用）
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

const { items, tags } = loadData();

// クエリパラメータ (?id=) から対象を取得（未指定・該当なしは「見つかりません」）
const idParam = new URLSearchParams(location.search).get("id");
const item = idParam === null
    ? null
    : items.find(i => String(i.id) === idParam) ?? null;

function renderDetail() {
    updateNavCounts(items.length, tags.length);

    if (!item) {
        $("#detail").style.display = "none";
        $("#notFound").style.display = "block";
        return;
    }

    document.title = `${item.w} - デジタル図鑑アプリ 画面モック`;
    $("#wordTitle").textContent = item.w;

    $("#wordTags").innerHTML = item.t
        .map(t => `<span class="chip">${esc(t)}</span>`)
        .join("");

    $("#descList").innerHTML = item.d
        .map((text, idx) => `
            <div class="desc-item">
                ${item.d.length > 1 ? `<div class="desc-idx">説明 ${idx + 1}</div>` : ""}
                <p class="desc-text">${esc(text)}</p>
            </div>
        `)
        .join("");

    $("#editBtn").onclick = () => {
        location.href = `register.html?id=${item.id}`;
    };
}

// 共通初期化
initCommon();

// 戻るボタン
$("#back").onclick = () => {
    location.href = "index.html";
};

// 初回表示
renderDetail();
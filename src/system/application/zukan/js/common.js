export const $ = s => document.querySelector(s);

// HTMLエスケープ
export const esc = s => String(s).replace(/[&<>"]/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;"
}[c]));

// サイドバーの件数更新
export function updateNavCounts(itemCount, tagCount) {
  const nHome = $("#n-home");
  const nTags = $("#n-tags");

  if (nHome) nHome.textContent = itemCount;
  if (nTags) nTags.textContent = tagCount;
}

/* 確認ダイアログ */
let onYes = null;

export function confirmDlg(m, s, fn) {
  $("#dmsg").textContent = m;
  $("#dsub").textContent = s;
  onYes = fn;
  $("#dbg").classList.add("on");
  $("#dno").focus();
}

// 共通初期化
export function initCommon() {
  // サイドバーの自動開閉：画面幅が720pxの境目をまたいだときだけ動く
  // （common.css の @media (max-width: 720px) と揃える）
  // 同じ幅の中では、ハンバーガー／Ctrl+B で手動で開閉した状態がそのまま保たれる
  const narrow = matchMedia("(max-width: 720px)");
  const applyNav = e => {
    $("#nav").classList.toggle("closed", e.matches);
  };

  applyNav(narrow); // 初期状態（狭ければ閉じて開始）
  narrow.addEventListener("change", applyNav);

  $("#burger").onclick = () => {
    $("#nav").classList.toggle("closed");
  };

  addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      $("#nav").classList.toggle("closed");
    }
  });

  // テーマ設定
  let savedTheme = null;
  try {
    savedTheme = localStorage.getItem("zukan_theme");
  } catch (e) {}

  if (savedTheme) {
    document.documentElement.dataset.theme = savedTheme;
  }

  $("#theme").onclick = () => {
    const d = document.documentElement;
    const dark = d.dataset.theme
      ? d.dataset.theme === "dark"
      : matchMedia("(prefers-color-scheme:dark)").matches;

    const next = dark ? "light" : "dark";

    d.dataset.theme = next;
    try {
      localStorage.setItem("zukan_theme", next);
    } catch (e) {}
  };

  // ダイアログ操作
  if ($("#dno")) {
    $("#dno").onclick = () => {
      $("#dbg").classList.remove("on");
      onYes = null;
    };
  }

  if ($("#dyes")) {
    $("#dyes").onclick = () => {
      $("#dbg").classList.remove("on");

      if (onYes) onYes();
      onYes = null;
    };
  }

  // Lucideアイコンの更新
  // 未変換の <i data-lucide> が残っているときだけ変換する。
  // （変換済みのsvgを作り直すとDOMが変化→Observerが再発火、のループになるため）
  let tm;

  new MutationObserver(() => {
    clearTimeout(tm);

    tm = setTimeout(() => {
      if (window.lucide && document.querySelector("i[data-lucide]")) {
        lucide.createIcons();
      }
    }, 0);
  }).observe(document.body, {
    childList: true,
    subtree: true
  });

  if (window.lucide) lucide.createIcons();
}
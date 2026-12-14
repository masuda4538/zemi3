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
  // サイドバーの自動開閉：画面幅が768px未満(767px以下)の境目をまたいだときだけ動く
  // （common.css の @media (max-width: 767px) と揃える）
  // 広い画面での手動開閉は localStorage に保存し、ページ遷移後も保持する
  const NAV_KEY = "zukan_nav_closed";
  const narrow = matchMedia("(max-width: 767px)");
  const applyNav = e => {
    let closed = e.matches;
    if (!e.matches) {
      try {
        closed = localStorage.getItem(NAV_KEY) === "1";
      } catch (err) {
        closed = false;
      }
    }
    $("#nav").classList.toggle("closed", closed);
  };

  const toggleNav = () => {
    const closed = $("#nav").classList.toggle("closed");
    if (!narrow.matches) {
      try {
        localStorage.setItem(NAV_KEY, closed ? "1" : "0");
      } catch (err) {}
    }
  };

  applyNav(narrow); // 初期状態（狭ければ閉じて開始、広ければ保存状態を復元）
  narrow.addEventListener("change", applyNav);

  $("#burger").onclick = toggleNav;

  addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggleNav();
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
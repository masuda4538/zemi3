// ===================================================================
// エディタ表示設定・テーマ・設定カテゴリ切替・AI設定・D&Dレイアウト制御
// ===================================================================

let currentSettingsCategory = 'display';
let draggedLayoutPart = null;
const PANEL_SIZES_STORAGE_KEY = 'codelab_panel_sizes';
const CUSTOM_LAYOUTS_STORAGE_KEY = 'codelab_custom_layouts';
let customLayouts = [];
let panelSizes = {
    sidebarWidth: null,
    leftDockWidth: null,
    rightDockWidth: null,
    consoleHeight: null,
    detailPanelWidth: null,
    taskBoxHeight: null,
    aiAnalysisHeight: null,
    aiChatHeight: null,
    dictBoxHeight: null
};
let isDesktopSidebarCollapsed = false;

const BUILT_IN_LAYOUT_PRESETS = {
    standard: { name: '標準 (CodeLab)', editorStyle: 'standard', taskPos: 'right', aiPos: 'right', chatPos: 'right', dictPos: 'right' },
    simple: { name: 'シンプル集中', editorStyle: 'simple', taskPos: 'top', aiPos: 'bottom', chatPos: 'hide', dictPos: 'hide' },
    vscode: { name: 'VS Code 風', editorStyle: 'vscode', taskPos: 'top', aiPos: 'right', chatPos: 'right', dictPos: 'hide' },
    eclipse: { name: 'Eclipse 風', editorStyle: 'eclipse', taskPos: 'left', aiPos: 'right', chatPos: 'right', dictPos: 'right' },
    inline: { name: 'エディタ集中型', editorStyle: 'standard', taskPos: 'top', aiPos: 'bottom', chatPos: 'right', dictPos: 'right' },
    leftAi: { name: '左AI・右辞書 3カラム', editorStyle: 'standard', taskPos: 'top', aiPos: 'left', chatPos: 'left', dictPos: 'right' }
};

const EDITOR_STYLE_LABELS = {
    standard: '標準',
    simple: 'シンプル',
    vscode: 'VS Code風',
    eclipse: 'Eclipse風'
};

// 各フォント：端末に本家フォントが入っていれば最優先し、未導入環境でも字形の違いがはっきり分かる同系譜 Web フォントへフォールバック
const EDITOR_FONT_FAMILY_MAP = {
    default: "Consolas, Monaco, 'Courier New', monospace",
    hackgen: "'HackGen Console NF', 'HackGen Console', 'HackGen', 'M PLUS 1 Code', monospace",
    udevgothic: "'UDEV Gothic NF', 'UDEV Gothic 35NF', 'UDEV Gothic', 'UDEV Gothic 35', 'JetBrains Mono', 'BIZ UDGothic', monospace",
    plemoljp: "'PlemolJP Console NF', 'PlemolJP Console', 'PlemolJP', 'PlemolJP HS', 'IBM Plex Mono', 'IBM Plex Sans JP', monospace",
    moralerspace: "'Moralerspace Neon', 'Moralerspace Argon', 'Moralerspace Xenon', 'Moralerspace Radon', 'Moralerspace Krypton', 'Fira Code', 'Zen Kaku Gothic New', monospace",
    sourcehancodejp: "'Source Han Code JP', '源ノ角ゴシック Code JP', 'Noto Sans Mono', 'Noto Sans JP', monospace"
};

const EDITOR_FONT_LOCAL_CANDIDATES = {
    hackgen: ['HackGen Console NF', 'HackGen Console', 'HackGen'],
    udevgothic: ['UDEV Gothic NF', 'UDEV Gothic 35NF', 'UDEV Gothic', 'UDEV Gothic 35'],
    plemoljp: ['PlemolJP Console NF', 'PlemolJP Console', 'PlemolJP', 'PlemolJP HS'],
    moralerspace: ['Moralerspace Neon', 'Moralerspace Argon', 'Moralerspace Xenon', 'Moralerspace Radon', 'Moralerspace Krypton'],
    sourcehancodejp: ['Source Han Code JP', '源ノ角ゴシック Code JP']
};

const EDITOR_FONT_WEB_FALLBACK_LABELS = {
    hackgen: 'M PLUS 1 Code（白源風Webフォント）',
    udevgothic: 'JetBrains Mono + BIZ UDGothic（UDEV系）',
    plemoljp: 'IBM Plex Mono + Sans JP（PlemolJP系）',
    moralerspace: 'Fira Code + Zen Kaku（Moralerspace風）',
    sourcehancodejp: 'Noto Sans Mono + JP（Source Han同系）'
};

const EDITOR_FONT_PREVIEW_NAMES = {
    default: '標準フォント',
    hackgen: '白源（HackGen）',
    udevgothic: 'UDEV Gothic',
    plemoljp: 'PlemolJP',
    moralerspace: 'Moralerspace',
    sourcehancodejp: 'Source Han Code JP'
};

/**
 * 指定したローカルフォントが端末にインストールされているかを Canvas 幅差で判定する
 */
function isLocalFontInstalled(fontName) {
    try {
        const canvas = isLocalFontInstalled._canvas || (isLocalFontInstalled._canvas = document.createElement('canvas'));
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        const sample = 'mmmmmmmmmmlli0O1あいう漢字';
        ctx.font = '24px monospace';
        const baseWidth = ctx.measureText(sample).width;
        ctx.font = `24px "${fontName}", monospace`;
        const testWidth = ctx.measureText(sample).width;
        return Math.abs(testWidth - baseWidth) > 0.5;
    } catch (e) {
        return false;
    }
}

// ===================================================================
// Python シンタックスハイライト（予約語・関数・組み込み関数・変数・文字列・数値・コメント）
// ===================================================================

const PY_HIGHLIGHT_KEYWORDS = new Set([
    'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await',
    'break', 'class', 'continue', 'def', 'del', 'elif', 'else', 'except',
    'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is',
    'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return',
    'try', 'while', 'with', 'yield', 'match', 'case'
]);

const PY_HIGHLIGHT_BUILTINS = new Set([
    'print', 'input', 'len', 'range', 'int', 'str', 'float', 'bool',
    'list', 'dict', 'set', 'tuple', 'sum', 'min', 'max', 'abs', 'round',
    'type', 'isinstance', 'enumerate', 'zip', 'sorted', 'reversed', 'map',
    'filter', 'any', 'all', 'open', 'chr', 'ord', 'hex', 'bin', 'pow', 'divmod', 'super'
]);

const PY_TOKEN_REGEX = /(#[^\n]*)|((?:[fFbBrRuU]{0,2})(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'))|(@[A-Za-z_][A-Za-z0-9_.]*)|(\b(?:0[xXbBoO][0-9a-fA-F_]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)|([A-Za-z_][A-Za-z0-9_]*)|([+\-*/%=<>!&|^~]+|[()[\]{}:,.])/g;

/**
 * Python ソースコードをトークン単位で色分けされた HTML へ変換する
 */
function highlightPythonCode(code) {
    const src = String(code ?? '');
    if (!src) return ' ';

    let out = '';
    let lastIndex = 0;
    let expectDefName = false;
    PY_TOKEN_REGEX.lastIndex = 0;

    let m;
    while ((m = PY_TOKEN_REGEX.exec(src)) !== null) {
        if (m.index > lastIndex) {
            out += escapeHtml(src.slice(lastIndex, m.index));
        }

        const [full, comment, strLit, decorator, numLit, ident, op] = m;
        if (comment !== undefined) {
            out += `<span class="tok-comment">${escapeHtml(comment)}</span>`;
            expectDefName = false;
        } else if (strLit !== undefined) {
            out += `<span class="tok-string">${escapeHtml(strLit)}</span>`;
            expectDefName = false;
        } else if (decorator !== undefined) {
            out += `<span class="tok-decorator">${escapeHtml(decorator)}</span>`;
            expectDefName = false;
        } else if (numLit !== undefined) {
            out += `<span class="tok-number">${escapeHtml(numLit)}</span>`;
            expectDefName = false;
        } else if (ident !== undefined) {
            if (PY_HIGHLIGHT_KEYWORDS.has(ident)) {
                out += `<span class="tok-keyword">${escapeHtml(ident)}</span>`;
                expectDefName = (ident === 'def' || ident === 'class');
            } else {
                const after = src.slice(PY_TOKEN_REGEX.lastIndex);
                const isCall = /^[ \t]*\(/.test(after);
                if (expectDefName) {
                    out += `<span class="tok-function">${escapeHtml(ident)}</span>`;
                } else if (PY_HIGHLIGHT_BUILTINS.has(ident)) {
                    out += `<span class="tok-builtin">${escapeHtml(ident)}</span>`;
                } else if (isCall) {
                    out += `<span class="tok-function">${escapeHtml(ident)}</span>`;
                } else {
                    out += `<span class="tok-variable">${escapeHtml(ident)}</span>`;
                }
                expectDefName = false;
            }
        } else if (op !== undefined) {
            out += `<span class="tok-operator">${escapeHtml(op)}</span>`;
            if (op !== '.') expectDefName = false;
        } else {
            out += escapeHtml(full);
        }

        lastIndex = PY_TOKEN_REGEX.lastIndex;
    }

    if (lastIndex < src.length) {
        out += escapeHtml(src.slice(lastIndex));
    }

    // 末尾が改行の場合は最終行高さを textarea と完全一致させるため空白を1文字補う
    if (src.endsWith('\n')) {
        out += ' ';
    }
    return out;
}

/**
 * コードエディタのシンタックスハイライト層とスクロール位置を同期更新する
 */
function updateCodeHighlight() {
    const editor = document.getElementById('codeEditor');
    const layer = document.getElementById('codeHighlightLayer');
    if (!editor || !layer) return;
    layer.innerHTML = highlightPythonCode(editor.value);
    syncEditorScroll();
}

function syncEditorScroll() {
    const editor = document.getElementById('codeEditor');
    const layer = document.getElementById('codeHighlightLayer');
    const ghost = document.getElementById('codeGhostLayer');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor) return;
    if (layer) {
        layer.scrollTop = editor.scrollTop;
        layer.scrollLeft = editor.scrollLeft;
    }
    if (ghost) {
        ghost.scrollTop = editor.scrollTop;
        ghost.scrollLeft = editor.scrollLeft;
    }
    if (lineNumbers) {
        lineNumbers.scrollTop = editor.scrollTop;
    }
    if (typeof syncErrorLineOverlayPosition === 'function') {
        syncErrorLineOverlayPosition();
    }
}

/**
 * 設定画面のカテゴリ（display / editor / layout / ai / models）を切り替える
 * ドラッグ配置プレビューは「レイアウト」を開いているときのみ表示する
 */
function switchSettingsCategory(category) {
    const validCategories = ['display', 'editor', 'layout', 'shortcuts', 'ai', 'models'];
    currentSettingsCategory = validCategories.includes(category) ? category : 'display';
    const isLayout = currentSettingsCategory === 'layout';

    const previewCol = document.getElementById('settingsPreviewColumn');
    const mainCol = document.getElementById('settingsMainColumn');

    const activeCls = 'px-3 py-1.5 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors whitespace-nowrap';
    const idleCls = 'px-3 py-1.5 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap';

    validCategories.forEach(cat => {
        const panel = document.getElementById(`settingsPanel-${cat}`);
        const btn = document.getElementById(`settingsTabBtn-${cat}`);
        const isCurrent = currentSettingsCategory === cat;
        if (panel) {
            panel.classList.toggle('hidden', !isCurrent);
            if (isCurrent) {
                panel.classList.remove('anim-tab-panel-in');
                void panel.offsetWidth;
                panel.classList.add('anim-tab-panel-in');
            }
        }
        if (btn) btn.className = isCurrent ? activeCls : idleCls;
    });

    if (previewCol) previewCol.classList.toggle('hidden', !isLayout);
    if (mainCol) {
        mainCol.className = isLayout ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4';
    }

    if (currentSettingsCategory === 'shortcuts' && typeof renderShortcutSettingsUi === 'function') {
        renderShortcutSettingsUi();
    }
    if (isLayout) {
        highlightActiveDictLayoutCard();
        updateMiniPreview();
        renderCustomLayoutUi();
        if (typeof syncPanelSizeSettingsUi === 'function') syncPanelSizeSettingsUi();
    }
    if (currentSettingsCategory === 'models' && typeof refreshLocalGgufModels === 'function') {
        refreshLocalGgufModels(false);
    }
    if (currentSettingsCategory === 'ai' && typeof checkAiConnectionStatus === 'function') {
        checkAiConnectionStatus(false);
    }
    if (window.lucide) lucide.createIcons();
}

function updateAiBehaviorSettings() {
    const autoHintEl = document.getElementById('settingAiAutoHint');
    const defaultLvEl = document.getElementById('settingAiDefaultLevel');
    if (autoHintEl) aiPreferences.autoHintOnError = autoHintEl.value === 'true';
    if (defaultLvEl) aiPreferences.defaultHintLevel = Math.max(1, Math.min(3, parseInt(defaultLvEl.value, 10) || 1));
    try {
        localStorage.setItem('codelab_ai_pref', JSON.stringify(aiPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_ai_pref', aiPreferences);
    }
}

let currentEditorErrorLine = null;

/**
 * エラーメッセージ文字列から行番号を抽出する（line N / N行目 に対応）
 * @param {string} msg
 * @returns {number|null}
 */
function extractErrorLineFromText(msg) {
    if (!msg) return null;
    const s = String(msg);
    const m = s.match(/line\s+(\d+)/i) || s.match(/(\d+)\s*行目/);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return Number.isNaN(n) || n < 1 ? null : n;
}

/**
 * エディタ上のエラー行ハイライト帯と行番号マークを設定／解除する
 * @param {number|null} lineNum
 */
function setEditorErrorLine(lineNum) {
    const normalized = (typeof lineNum === 'number' && !Number.isNaN(lineNum) && lineNum >= 1)
        ? Math.floor(lineNum)
        : null;
    if (currentEditorErrorLine === normalized) {
        syncErrorLineOverlayPosition();
        return;
    }
    currentEditorErrorLine = normalized;
    updateLineNumbers();
}

function syncErrorLineOverlayPosition() {
    const overlay = document.getElementById('codeErrorLineOverlay');
    const editor = document.getElementById('codeEditor');
    if (!overlay || !editor) return;
    if (!currentEditorErrorLine) {
        overlay.classList.add('hidden');
        return;
    }
    const cs = window.getComputedStyle(editor);
    const padTop = parseFloat(cs.paddingTop) || 12;
    let lineH = parseFloat(cs.lineHeight);
    if (Number.isNaN(lineH) || lineH <= 0) {
        const fontSize = parseFloat(cs.fontSize) || 15;
        lineH = fontSize * 1.625;
    }
    const topPx = padTop + (currentEditorErrorLine - 1) * lineH - editor.scrollTop;
    overlay.style.top = `${Math.round(topPx)}px`;
    overlay.style.height = `${Math.round(lineH)}px`;
    overlay.classList.remove('hidden');
}

function updateLineNumbers() {
    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor || !lineNumbers) return;

    const lineCount = Math.max(1, editor.value.split('\n').length);
    if (currentEditorErrorLine && currentEditorErrorLine > lineCount) {
        currentEditorErrorLine = null;
    }
    let linesHtml = '';
    for (let i = 1; i <= lineCount; i++) {
        const isErr = currentEditorErrorLine === i;
        linesHtml += `<span class="line-num-row${isErr ? ' line-num-error' : ''}">${i}</span>`;
    }
    lineNumbers.innerHTML = linesHtml;
    updateCodeHighlight();
    syncErrorLineOverlayPosition();
}

function updateLineNumberSetting() {
    const select = document.getElementById('settingShowLineNumbers');
    if (!select) return;
    editorPreferences.showLineNumbers = (select.value === 'true');
    applyLineNumberSetting();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
}

function applyLineNumberSetting() {
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!lineNumbers) return;
    lineNumbers.classList.toggle('hidden-lines', !editorPreferences.showLineNumbers);
}

const EDITOR_FONT_PRESET_PX = {
    small: 13,
    medium: 15,
    large: 18,
    xlarge: 21
};
const EDITOR_FONT_MIN_PX = 10;
const EDITOR_FONT_MAX_PX = 32;
let editorFontSizeToastTimer = null;

function getEffectiveEditorFontSizePx() {
    if (typeof editorPreferences.fontSizePx === 'number' && !Number.isNaN(editorPreferences.fontSizePx)) {
        return Math.max(EDITOR_FONT_MIN_PX, Math.min(EDITOR_FONT_MAX_PX, Math.round(editorPreferences.fontSizePx)));
    }
    return EDITOR_FONT_PRESET_PX[editorPreferences.fontSize] || EDITOR_FONT_PRESET_PX.medium;
}

function syncFontSizeSelectUi() {
    const select = document.getElementById('settingFontSize');
    if (!select) return;
    const px = getEffectiveEditorFontSizePx();
    const matchedEntry = Object.entries(EDITOR_FONT_PRESET_PX).find(([, val]) => val === px);

    let customOpt = select.querySelector('option[data-custom-px="true"]');
    if (matchedEntry) {
        if (customOpt) customOpt.remove();
        select.value = matchedEntry[0];
    } else {
        if (!customOpt) {
            customOpt = document.createElement('option');
            customOpt.setAttribute('data-custom-px', 'true');
            select.appendChild(customOpt);
        }
        customOpt.value = `custom:${px}`;
        customOpt.textContent = `カスタム (${px}px)`;
        select.value = customOpt.value;
    }
}

function showEditorFontSizeToast(px) {
    const toast = document.getElementById('editorFontSizeToast');
    if (!toast) return;
    toast.innerText = `文字サイズ: ${px}px（Ctrl+0 で標準）`;
    toast.classList.remove('hidden');
    if (editorFontSizeToastTimer) clearTimeout(editorFontSizeToastTimer);
    editorFontSizeToastTimer = setTimeout(() => {
        toast.classList.add('hidden');
        editorFontSizeToastTimer = null;
    }, 1200);
}

function updateEditorFontSize() {
    const select = document.getElementById('settingFontSize');
    if (!select) return;
    const val = select.value;
    if (EDITOR_FONT_PRESET_PX[val]) {
        editorPreferences.fontSize = val;
        editorPreferences.fontSizePx = EDITOR_FONT_PRESET_PX[val];
    } else if (val.startsWith('custom:')) {
        const parsed = parseInt(val.slice(7), 10);
        if (!Number.isNaN(parsed)) {
            editorPreferences.fontSizePx = Math.max(EDITOR_FONT_MIN_PX, Math.min(EDITOR_FONT_MAX_PX, parsed));
        }
    }
    applyEditorFontSize();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
}

/**
 * エディタの文字サイズを 1px 刻みで増減する（Ctrl+ / Ctrl- ショートカット用）
 */
function adjustEditorFontSizeByStep(delta, showToast = true) {
    const currentPx = getEffectiveEditorFontSizePx();
    const nextPx = Math.max(EDITOR_FONT_MIN_PX, Math.min(EDITOR_FONT_MAX_PX, currentPx + delta));
    editorPreferences.fontSizePx = nextPx;
    const matchedPreset = Object.entries(EDITOR_FONT_PRESET_PX).find(([, val]) => val === nextPx);
    if (matchedPreset) {
        editorPreferences.fontSize = matchedPreset[0];
    }
    applyEditorFontSize();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
    if (showToast) showEditorFontSizeToast(nextPx);
}

/**
 * エディタの文字サイズを標準（15px）へ戻す（Ctrl+0 ショートカット用）
 */
function resetEditorFontSizeToDefault(showToast = true) {
    editorPreferences.fontSize = 'medium';
    editorPreferences.fontSizePx = EDITOR_FONT_PRESET_PX.medium;
    applyEditorFontSize();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
    if (showToast) showEditorFontSizeToast(editorPreferences.fontSizePx);
}

function applyEditorFontSize() {
    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    const highlightLayer = document.getElementById('codeHighlightLayer');
    const ghostLayer = document.getElementById('codeGhostLayer');
    const px = getEffectiveEditorFontSizePx();
    const lineHeight = px <= 13 ? 1.55 : (px <= 16 ? 1.625 : 1.66);

    document.documentElement.style.setProperty('--editor-font-size', `${px}px`);
    document.documentElement.style.setProperty('--editor-line-height', String(lineHeight));

    if (editor && lineNumbers) {
        ['small', 'medium', 'large', 'xlarge'].forEach(s => {
            editor.classList.remove(`editor-font-${s}`);
            lineNumbers.classList.remove(`editor-font-${s}`);
            if (highlightLayer) highlightLayer.classList.remove(`editor-font-${s}`);
            if (ghostLayer) ghostLayer.classList.remove(`editor-font-${s}`);
        });

        const presetKey = EDITOR_FONT_PRESET_PX[editorPreferences.fontSize] ? editorPreferences.fontSize : 'medium';
        editor.classList.add(`editor-font-${presetKey}`);
        lineNumbers.classList.add(`editor-font-${presetKey}`);
        if (highlightLayer) highlightLayer.classList.add(`editor-font-${presetKey}`);
        if (ghostLayer) ghostLayer.classList.add(`editor-font-${presetKey}`);
    }

    syncFontSizeSelectUi();
    if (typeof syncEditorScroll === 'function') syncEditorScroll();
}

function updateEditorFontFamily() {
    const select = document.getElementById('settingEditorFontFamily');
    if (!select) return;
    editorPreferences.fontFamily = EDITOR_FONT_FAMILY_MAP[select.value] ? select.value : 'default';
    applyEditorFontFamily();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
}

function applyEditorFontFamily() {
    const key = EDITOR_FONT_FAMILY_MAP[editorPreferences.fontFamily] ? editorPreferences.fontFamily : 'default';
    const stack = EDITOR_FONT_FAMILY_MAP[key];
    document.documentElement.style.setProperty('--editor-font-family', stack);

    const preview = document.getElementById('settingFontPreviewCode');
    const statusBadge = document.getElementById('settingFontStatusBadge');
    if (preview) {
        const fontLabel = EDITOR_FONT_PREVIEW_NAMES[key] || '標準フォント';
        const sampleCode = `print("これは${fontLabel}の文字です")\n# 0O 1lI {} [] => != こんにちは 12345`;
        preview.style.fontFamily = stack;
        preview.innerHTML = typeof highlightPythonCode === 'function'
            ? highlightPythonCode(sampleCode)
            : escapeHtml(sampleCode);
    }
    if (statusBadge) {
        if (key === 'default') {
            statusBadge.className = 'px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-bold';
            statusBadge.innerText = '標準フォント (Consolas) 適用中';
        } else {
            const candidates = EDITOR_FONT_LOCAL_CANDIDATES[key] || [];
            const matchedLocal = candidates.find(name => isLocalFontInstalled(name));
            if (matchedLocal) {
                statusBadge.className = 'px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 font-bold';
                statusBadge.innerText = `✓ 端末フォント「${matchedLocal}」を適用中`;
            } else {
                const webLabel = EDITOR_FONT_WEB_FALLBACK_LABELS[key] || 'Webフォント';
                statusBadge.className = 'px-2 py-0.5 rounded bg-indigo-950/80 text-indigo-300 border border-indigo-700/60 font-bold';
                statusBadge.innerText = `🌐 再現Webフォント適用中: ${webLabel}`;
            }
        }
    }
}

function updateAutocompleteModeSetting() {
    const select = document.getElementById('settingAutocompleteMode');
    if (!select) return;
    const val = ['off', 'ghost', 'popup'].includes(select.value) ? select.value : 'off';
    editorPreferences.autocompleteMode = val;
    if (typeof hideAutocomplete === 'function') hideAutocomplete();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
}

function updateEditorPaddingSetting() {
    const select = document.getElementById('settingEditorPadding');
    if (!select) return;
    editorPreferences.padding = select.value === 'none' ? 'none' : 'normal';
    applyEditorPaddingSetting();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
}

function updateAutoIndentCloseSetting() {
    const select = document.getElementById('settingAutoIndentClose');
    if (!select) return;
    editorPreferences.autoIndentAndClose = (select.value !== 'false');
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_editor_pref', editorPreferences);
    }
}

// ===================================================================
// 効果音（Web Audio API・音声ファイル不要・設定でON/OFF切替）
// ===================================================================

let soundEffectsEnabled = true;
let codelabAudioCtx = null;

function setSoundEffectsEnabled(enabled, save = true) {
    soundEffectsEnabled = Boolean(enabled);
    const onBtn = document.getElementById('soundSelectOnBtn');
    const offBtn = document.getElementById('soundSelectOffBtn');
    const activeCls = 'px-3.5 py-1.5 rounded-lg border border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold text-xs transition-colors';
    const inactiveCls = 'px-3.5 py-1.5 rounded-lg border border-slate-900/[0.09] dark:border-white/[0.09] bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 font-medium text-xs transition-colors';
    if (onBtn) onBtn.className = soundEffectsEnabled ? activeCls : inactiveCls;
    if (offBtn) offBtn.className = !soundEffectsEnabled ? activeCls : inactiveCls;

    if (save) {
        try {
            localStorage.setItem('codelab_sound_enabled', soundEffectsEnabled.toString());
        } catch (e) {}
        if (typeof sqliteSaveSetting === 'function') {
            sqliteSaveSetting('codelab_sound_enabled', soundEffectsEnabled.toString());
        }
        if (soundEffectsEnabled) playFeedbackSound('pass');
    }
}

/**
 * 合格・100点満点・エラー時に Web Audio API で軽快な効果音を再生する
 * @param {'pass'|'perfect'|'error'} kind
 */
function playFeedbackSound(kind = 'pass') {
    if (!soundEffectsEnabled) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!codelabAudioCtx) codelabAudioCtx = new AudioCtx();
        if (codelabAudioCtx.state === 'suspended') {
            codelabAudioCtx.resume().catch(() => {});
        }
        const now = codelabAudioCtx.currentTime;
        const playTone = (freq, startOffset, duration, type = 'sine', peakGain = 0.09) => {
            const osc = codelabAudioCtx.createOscillator();
            const gain = codelabAudioCtx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now + startOffset);
            gain.gain.setValueAtTime(0.0001, now + startOffset);
            gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.018);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
            osc.connect(gain);
            gain.connect(codelabAudioCtx.destination);
            osc.start(now + startOffset);
            osc.stop(now + startOffset + duration + 0.02);
        };

        if (kind === 'perfect') {
            // 100点満点：明るいファンファーレ（C5 -> E5 -> G5 -> C6）
            playTone(523.25, 0.0, 0.16, 'triangle', 0.1);
            playTone(659.25, 0.09, 0.16, 'triangle', 0.1);
            playTone(783.99, 0.18, 0.18, 'triangle', 0.11);
            playTone(1046.5, 0.27, 0.36, 'sine', 0.12);
        } else if (kind === 'pass') {
            // 合格：爽やかな「ピンポーン♪」（G5 -> C6）
            playTone(783.99, 0.0, 0.14, 'sine', 0.09);
            playTone(1046.5, 0.11, 0.28, 'sine', 0.1);
        } else if (kind === 'error') {
            // エラー：控えめでやさしい低い2音（E3 -> C3）
            playTone(220.0, 0.0, 0.12, 'triangle', 0.06);
            playTone(174.61, 0.09, 0.18, 'triangle', 0.06);
        }
    } catch (e) {
        // 再生不可環境では静かにスキップ
    }
}

function applyEditorPaddingSetting() {
    const container = document.getElementById('view-editor-container');
    if (!container) return;
    container.dataset.editorPadding = editorPreferences.padding === 'none' ? 'none' : 'normal';
}

// ===================================================================
// 全画面集中モード（任意キー解除・デフォルト Esc）
// ===================================================================

let isEditorFullscreen = false;
let isRecordingFullscreenExitKey = false;

function formatFullscreenKeyLabel(key) {
    if (!key || key === 'Escape') return 'Esc';
    if (key === ' ') return 'Space';
    if (key.length === 1) return key.toUpperCase();
    return key;
}

function updateFullscreenExitKeyUi() {
    const binding = (typeof getShortcutBinding === 'function')
        ? getShortcutBinding('fullscreenExit')
        : { ctrl: false, shift: false, alt: false, key: editorPreferences.fullscreenExitKey || 'Escape' };
    const label = (typeof formatShortcutLabel === 'function')
        ? formatShortcutLabel(binding)
        : formatFullscreenKeyLabel(editorPreferences.fullscreenExitKey || 'Escape');
    const hintText = document.getElementById('fullscreenExitHintText');
    if (hintText) hintText.innerText = `集中モード中 — [${label}] キーで終了`;
}

function matchesFullscreenExitKey(e) {
    if (typeof matchesShortcut === 'function') {
        return matchesShortcut('fullscreenExit', e);
    }
    const targetKey = editorPreferences.fullscreenExitKey || 'Escape';
    if (targetKey.length === 1 && e.key.length === 1) {
        return e.key.toLowerCase() === targetKey.toLowerCase();
    }
    return e.key === targetKey;
}

// ===================================================================
// カスタムショートカットキー設定（記録・保存・判定・サイドバー連動）
// ===================================================================

const SHORTCUTS_STORAGE_KEY = 'codelab_shortcuts';

const DEFAULT_SHORTCUT_KEYS = {
    runCode: { ctrl: true, shift: false, alt: false, key: 'Enter' },
    editorUndo: { ctrl: true, shift: false, alt: false, key: 'z' },
    editorRedo: { ctrl: true, shift: false, alt: false, key: 'y' },
    toggleComment: { ctrl: true, shift: false, alt: false, key: '/' },
    search: { ctrl: true, shift: false, alt: false, key: 'k' },
    autocomplete: { ctrl: true, shift: false, alt: false, key: 'Space' },
    toggleSidebar: { ctrl: true, shift: false, alt: false, key: 'b' },
    fontSizeUp: { ctrl: true, shift: false, alt: false, key: '+' },
    fontSizeDown: { ctrl: true, shift: false, alt: false, key: '-' },
    fontSizeReset: { ctrl: true, shift: false, alt: false, key: '0' },
    closePanel: { ctrl: false, shift: false, alt: false, key: 'Escape' },
    fullscreenExit: { ctrl: false, shift: false, alt: false, key: 'Escape' }
};

const SHORTCUT_ACTION_META = [
    { id: 'runCode', i18nKey: 'settings.scRunCode' },
    { id: 'editorUndo', i18nKey: 'settings.scEditorUndo' },
    { id: 'editorRedo', i18nKey: 'settings.scEditorRedo' },
    { id: 'toggleComment', i18nKey: 'settings.scToggleComment' },
    { id: 'search', i18nKey: 'settings.scSearch' },
    { id: 'autocomplete', i18nKey: 'settings.scAutocomplete' },
    { id: 'toggleSidebar', i18nKey: 'settings.scToggleSidebar' },
    { id: 'fontSizeUp', i18nKey: 'settings.scFontSizeUp' },
    { id: 'fontSizeDown', i18nKey: 'settings.scFontSizeDown' },
    { id: 'fontSizeReset', i18nKey: 'settings.scFontSizeReset' },
    { id: 'closePanel', i18nKey: 'settings.scClosePanel' },
    { id: 'fullscreenExit', i18nKey: 'settings.scFullscreenExit' }
];

let userShortcutKeys = JSON.parse(JSON.stringify(DEFAULT_SHORTCUT_KEYS));
let recordingShortcutAction = null;

function isShortcutRecordingActive() {
    return Boolean(recordingShortcutAction) || Boolean(isRecordingFullscreenExitKey);
}

function getShortcutBinding(actionId) {
    return userShortcutKeys[actionId] || DEFAULT_SHORTCUT_KEYS[actionId] || null;
}

function isSameShortcutBinding(a, b) {
    if (!a || !b) return false;
    return Boolean(a.ctrl) === Boolean(b.ctrl)
        && Boolean(a.shift) === Boolean(b.shift)
        && Boolean(a.alt) === Boolean(b.alt)
        && String(a.key || '').toLowerCase() === String(b.key || '').toLowerCase();
}

function formatShortcutKeyPart(key) {
    if (!key) return '';
    if (key === 'Escape') return 'Esc';
    if (key === ' ' || key === 'Space') return 'Space';
    if (key === 'ArrowUp') return '↑';
    if (key === 'ArrowDown') return '↓';
    if (key === 'ArrowLeft') return '←';
    if (key === 'ArrowRight') return '→';
    if (key.length === 1) return key.toUpperCase();
    return key;
}

function formatShortcutLabel(binding) {
    if (!binding || !binding.key) return '';
    const parts = [];
    if (binding.ctrl) parts.push('Ctrl');
    if (binding.alt) parts.push('Alt');
    if (binding.shift) parts.push('Shift');
    parts.push(formatShortcutKeyPart(binding.key));
    return parts.join('+');
}

function normalizeKeyEventToShortcut(e) {
    if (!e) return null;
    const rawKey = e.key || '';
    if (['Shift', 'Control', 'Alt', 'Meta', 'OS', 'Process', 'Unidentified'].includes(rawKey)) {
        return null;
    }
    let normKey = rawKey;
    if (e.code === 'Space' || rawKey === ' ') {
        normKey = 'Space';
    } else if (rawKey.length === 1) {
        normKey = rawKey.toLowerCase();
    }
    return {
        ctrl: Boolean(e.ctrlKey || e.metaKey),
        shift: Boolean(e.shiftKey),
        alt: Boolean(e.altKey),
        key: normKey
    };
}

/**
 * 指定アクションのカスタムショートカットが押下イベントと一致するか判定する
 * @param {string} actionId
 * @param {KeyboardEvent} e
 * @returns {boolean}
 */
function matchesShortcut(actionId, e) {
    const binding = getShortcutBinding(actionId);
    if (!binding || !e) return false;

    const def = DEFAULT_SHORTCUT_KEYS[actionId];
    const isDefault = def && isSameShortcutBinding(binding, def);
    const evCtrl = Boolean(e.ctrlKey || e.metaKey);
    const evAlt = Boolean(e.altKey);
    const evShift = Boolean(e.shiftKey);
    const code = e.code || '';
    const key = e.key || '';
    const kc = e.keyCode || e.which || 0;

    // 既定の文字サイズ拡大・縮小・標準キーは JIS/US/テンキー差異も吸収
    if (isDefault && actionId === 'fontSizeUp') {
        if (!evCtrl || evAlt) return false;
        return key === '+' || key === '=' || key === ';' || code === 'Equal' || code === 'NumpadAdd' || code === 'Semicolon' || kc === 187 || kc === 107;
    }
    if (isDefault && actionId === 'fontSizeDown') {
        if (!evCtrl || evAlt) return false;
        return key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract' || kc === 189 || kc === 109;
    }
    if (isDefault && actionId === 'fontSizeReset') {
        if (!evCtrl || evAlt) return false;
        return key === '0' || code === 'Digit0' || code === 'Numpad0' || kc === 48 || kc === 96;
    }

    if (Boolean(binding.ctrl) !== evCtrl) return false;
    if (Boolean(binding.alt) !== evAlt) return false;
    if (Boolean(binding.shift) !== evShift) return false;

    const targetKey = String(binding.key || '');
    if (targetKey === 'Space') {
        return code === 'Space' || key === ' ';
    }
    if (targetKey.length === 1 && key.length === 1) {
        return key.toLowerCase() === targetKey.toLowerCase();
    }
    return key === targetKey;
}

function saveShortcutKeys() {
    try {
        localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(userShortcutKeys));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting(SHORTCUTS_STORAGE_KEY, userShortcutKeys);
    }
}

function loadShortcutKeysFromStorage() {
    userShortcutKeys = JSON.parse(JSON.stringify(DEFAULT_SHORTCUT_KEYS));
    let hasSavedFullscreen = false;
    try {
        const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                Object.keys(DEFAULT_SHORTCUT_KEYS).forEach(actionId => {
                    const b = parsed[actionId];
                    if (b && typeof b === 'object' && typeof b.key === 'string' && b.key) {
                        if (actionId === 'fullscreenExit') hasSavedFullscreen = true;
                        userShortcutKeys[actionId] = {
                            ctrl: Boolean(b.ctrl),
                            shift: Boolean(b.shift),
                            alt: Boolean(b.alt),
                            key: b.key
                        };
                    }
                });
            }
        }
        // 旧設定（editorPreferences.fullscreenExitKey）からの引き継ぎ
        if (!hasSavedFullscreen && editorPreferences?.fullscreenExitKey && editorPreferences.fullscreenExitKey !== 'Escape') {
            userShortcutKeys.fullscreenExit = {
                ctrl: false,
                shift: false,
                alt: false,
                key: editorPreferences.fullscreenExitKey
            };
        }
    } catch (e) {
        console.warn('ショートカット設定読込エラー:', e);
    }
    updateFullscreenExitKeyUi();
    renderShortcutSettingsUi();
}


function startRecordingShortcutKey(actionId) {
    isRecordingFullscreenExitKey = false;
    recordingShortcutAction = (recordingShortcutAction === actionId) ? null : actionId;
    renderShortcutSettingsUi();
}


function captureCustomShortcutKey(e) {
    if (!recordingShortcutAction) return false;
    const binding = normalizeKeyEventToShortcut(e);
    if (!binding) {
        return true; // 修飾キー単体押下時は録音継続
    }
    e.preventDefault();
    e.stopPropagation();

    const targetAction = recordingShortcutAction;
    recordingShortcutAction = null;
    userShortcutKeys[targetAction] = binding;
    saveShortcutKeys();
    renderShortcutSettingsUi();
    return true;
}

function resetShortcutKey(actionId) {
    if (!DEFAULT_SHORTCUT_KEYS[actionId]) return;
    if (recordingShortcutAction === actionId) recordingShortcutAction = null;
    userShortcutKeys[actionId] = { ...DEFAULT_SHORTCUT_KEYS[actionId] };
    saveShortcutKeys();
    renderShortcutSettingsUi();
}


function resetAllShortcutKeys() {
    recordingShortcutAction = null;
    userShortcutKeys = JSON.parse(JSON.stringify(DEFAULT_SHORTCUT_KEYS));
    saveShortcutKeys();
    renderShortcutSettingsUi();
}

// ===================================================================
// データバックアップ（設定・カスタムキー・自作課題・履歴の書き出し／復元）
// ===================================================================

const BACKUP_STORAGE_KEYS = [
    'codelab_theme',
    'codelab_audience_mode',
    'codelab_ruby_enabled',
    'codelab_sound_enabled',
    'codelab_dict_layout',
    'codelab_kid_mode',
    'codelab_editor_pref',
    'codelab_shortcuts',
    'codelab_ai_pref',
    'codelab_layout',
    'codelab_custom_layouts',
    'codelab_panel_sizes',
    'codelab_custom_tasks',
    'codelab_dict_favorites',
    'codelab_passed_tasks',
    'codelab_passed_scores',
    'codelab_task_codes',
    'codelab_study_history'
];

/**
 * 設定・ショートカット・自作課題・学習履歴を JSON ファイルとしてダウンロード出力する
 */
function exportAppBackupJson() {
    const data = {};
    BACKUP_STORAGE_KEYS.forEach(k => {
        try {
            const raw = localStorage.getItem(k);
            if (raw !== null) {
                try {
                    data[k] = JSON.parse(raw);
                } catch {
                    data[k] = raw;
                }
            }
        } catch (e) {}
    });

    const payload = {
        app: 'CodeLab',
        version: 1,
        exportedAt: new Date().toISOString(),
        data
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const now = new Date();
    const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    a.href = url;
    a.download = `codelab_backup_${ymd}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (typeof showNavSwipeToast === 'function') {
        showNavSwipeToast(t('settings.backupExportDone'));
    }
}

function triggerImportAppBackup() {
    const input = document.getElementById('backupImportFileInput');
    if (input) {
        input.value = '';
        input.click();
    }
}

/**
 * 選択されたバックアップ JSON ファイルを検証し、設定・自作課題・履歴を一括復元する
 */
async function handleImportAppBackupFile(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || parsed.app !== 'CodeLab' || !parsed.data || typeof parsed.data !== 'object') {
            alert(t('settings.backupImportError'));
            return;
        }
        if (!confirm(t('settings.backupImportConfirm'))) {
            return;
        }

        BACKUP_STORAGE_KEYS.forEach(k => {
            if (!Object.prototype.hasOwnProperty.call(parsed.data, k)) return;
            const val = parsed.data[k];
            const strVal = typeof val === 'string' ? val : JSON.stringify(val);
            try {
                localStorage.setItem(k, strVal);
            } catch (e) {}
            if (typeof sqliteSaveSetting === 'function' && k !== 'codelab_study_history' && k !== 'codelab_task_codes') {
                sqliteSaveSetting(k, val);
            }
        });

        loadSavedPreferences();
        if (typeof loadCustomTasksFromStorage === 'function') loadCustomTasksFromStorage();
        if (typeof loadStudyHistory === 'function') loadStudyHistory();
        if (typeof loadDictionaryFavorites === 'function') loadDictionaryFavorites();
        refreshLocalizedDynamicViews();
        if (typeof renderDynamicLayout === 'function') renderDynamicLayout();
        alert(t('settings.backupImportDone'));
    } catch (e) {
        console.warn('バックアップ復元エラー:', e);
        alert(t('settings.backupImportError'));
    }
}

/**
 * サイドバー下部のショートカット早見表と設定画面のショートカット一覧を最新値で同期描画する
 */
function syncSidebarShortcutLabels() {
    const setKbd = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.innerText = text;
    };
    const searchLabel = formatShortcutLabel(getShortcutBinding('search'));
    const isDefaultSearch = isSameShortcutBinding(getShortcutBinding('search'), DEFAULT_SHORTCUT_KEYS.search);
    setKbd('sidebarScSearch', isDefaultSearch ? `/ または ${searchLabel}` : searchLabel);
    setKbd('sidebarScAutocomplete', formatShortcutLabel(getShortcutBinding('autocomplete')));
    setKbd('sidebarScRun', formatShortcutLabel(getShortcutBinding('runCode')));
    setKbd('sidebarScFontSize', `${formatShortcutLabel(getShortcutBinding('fontSizeUp'))} / ${formatShortcutLabel(getShortcutBinding('fontSizeDown'))}`);
    setKbd('sidebarScSidebar', formatShortcutLabel(getShortcutBinding('toggleSidebar')));
    setKbd('sidebarScClosePanel', formatShortcutLabel(getShortcutBinding('closePanel')));

    const runBtn = document.getElementById('tour-run-btn');
    if (runBtn) {
        runBtn.setAttribute('title', `${t('editor.run')} (${formatShortcutLabel(getShortcutBinding('runCode'))})`);
    }
}

function renderShortcutSettingsUi() {
    syncSidebarShortcutLabels();
    updateFullscreenExitKeyUi();

    const listEl = document.getElementById('shortcutSettingsList');
    const conflictEl = document.getElementById('shortcutConflictNotice');
    if (!listEl) return;

    // 重複キー検知（closePanel と fullscreenExit は発火場面が異なるため2者間のみ重複対象外）
    const labelToActions = new Map();
    SHORTCUT_ACTION_META.forEach(meta => {
        const lbl = formatShortcutLabel(getShortcutBinding(meta.id));
        if (!labelToActions.has(lbl)) labelToActions.set(lbl, []);
        labelToActions.get(lbl).push(meta);
    });
    const duplicatedIds = new Set();
    const duplicatedNames = [];
    labelToActions.forEach((metas) => {
        if (metas.length > 1) {
            const ids = metas.map(m => m.id).sort().join(',');
            if (ids === 'closePanel,fullscreenExit') return;
            metas.forEach(m => {
                duplicatedIds.add(m.id);
                duplicatedNames.push(t(m.i18nKey));
            });
        }
    });

    if (conflictEl) {
        if (duplicatedNames.length > 0) {
            conflictEl.innerHTML = tHtml('settings.shortcutDupNotice', { names: duplicatedNames.join(' / ') });
            conflictEl.classList.remove('hidden');
        } else {
            conflictEl.classList.add('hidden');
            conflictEl.textContent = '';
        }
    }

    listEl.innerHTML = SHORTCUT_ACTION_META.map(meta => {
        const binding = getShortcutBinding(meta.id);
        const label = formatShortcutLabel(binding);
        const isRec = recordingShortcutAction === meta.id;
        const isDup = duplicatedIds.has(meta.id);
        const isChanged = !isSameShortcutBinding(binding, DEFAULT_SHORTCUT_KEYS[meta.id]);

        const kbdCls = isRec
            ? 'px-2.5 py-1 bg-amber-100 dark:bg-amber-950/70 border border-amber-400 text-amber-800 dark:text-amber-200 text-xs font-bold animate-pulse'
            : isDup
                ? 'px-2.5 py-1 bg-rose-50 dark:bg-rose-950/60 border border-rose-400 text-rose-700 dark:text-rose-200 text-xs font-bold'
                : 'px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100';

        const changeBtnCls = isRec
            ? 'px-2.5 py-1 bg-amber-500 text-white rounded-lg text-[11px] font-bold animate-pulse'
            : 'px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold transition-colors';

        const changeBtnText = isRec ? tHtml('settings.shortcutRecording') : tHtml('settings.shortcutChangeBtn');
        const resetBtnCls = isChanged
            ? 'px-2 py-1 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-[10px] font-bold transition-colors'
            : 'px-2 py-1 bg-slate-200/50 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 rounded-lg text-[10px] font-bold opacity-60 cursor-default';

        return `
            <div class="px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap hover:bg-white/70 dark:hover:bg-slate-800/60 transition-colors">
                <span class="text-xs font-bold text-slate-800 dark:text-slate-200">${tHtml(meta.i18nKey)}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                    <kbd class="${kbdCls}">${escapeHtml(label)}</kbd>
                    <button type="button" onclick="startRecordingShortcutKey('${meta.id}')" class="${changeBtnCls}">${changeBtnText}</button>
                    <button type="button" onclick="resetShortcutKey('${meta.id}')" class="${resetBtnCls}" ${isChanged ? '' : 'disabled'}>${tHtml('settings.shortcutResetBtn')}</button>
                </div>
            </div>
        `;
    }).join('');
}

function enterEditorFullscreen() {
    isEditorFullscreen = true;
    document.body.classList.add('editor-fullscreen-mode');
    const overlay = document.getElementById('fullscreenExitOverlay');
    const btn = document.getElementById('btnToggleEditorFullscreen');
    if (overlay) overlay.classList.remove('hidden');
    if (btn) {
        btn.title = '通常表示に戻す';
        btn.setAttribute('aria-label', '通常表示に戻す');
        btn.innerHTML = '<i id="btnToggleEditorFullscreenIcon" data-lucide="minimize-2" class="w-3.5 h-3.5"></i>';
        if (window.lucide) lucide.createIcons();
    }
    updateFullscreenExitKeyUi();
    try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen().catch(() => {});
        }
    } catch (e) {}
}

function exitEditorFullscreen(syncNative = true) {
    if (!isEditorFullscreen && !document.body.classList.contains('editor-fullscreen-mode')) return;
    isEditorFullscreen = false;
    document.body.classList.remove('editor-fullscreen-mode');
    const overlay = document.getElementById('fullscreenExitOverlay');
    const btn = document.getElementById('btnToggleEditorFullscreen');
    if (overlay) overlay.classList.add('hidden');
    if (btn) {
        btn.title = '全画面で集中してコードを書く';
        btn.setAttribute('aria-label', '全画面で集中してコードを書く');
        btn.innerHTML = '<i id="btnToggleEditorFullscreenIcon" data-lucide="maximize-2" class="w-3.5 h-3.5"></i>';
        if (window.lucide) lucide.createIcons();
    }
    if (syncNative) {
        try {
            if (document.fullscreenElement && document.exitFullscreen) {
                document.exitFullscreen().catch(() => {});
            }
        } catch (e) {}
    }
}

function toggleEditorFullscreen() {
    if (isEditorFullscreen) {
        exitEditorFullscreen(true);
    } else {
        enterEditorFullscreen();
    }
}

document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && isEditorFullscreen) {
        exitEditorFullscreen(false);
    }
});

function resetAllSettingsToDefault() {
    if (!confirm('アプリの設定（テーマ、AI設定、レイアウト、文字サイズ、行番号表示）をすべて初期状態に戻しますか？')) {
        return;
    }

    try {
        localStorage.removeItem('codelab_theme');
        localStorage.removeItem('codelab_audience_mode');
        localStorage.removeItem('codelab_ruby_enabled');
        localStorage.removeItem('codelab_sound_enabled');
        localStorage.removeItem('codelab_kid_mode');
        localStorage.removeItem('codelab_layout');
        localStorage.removeItem('codelab_editor_pref');
        localStorage.removeItem(SHORTCUTS_STORAGE_KEY);
        localStorage.removeItem('codelab_ai_pref');
        localStorage.removeItem('codelab_tour_done');
        localStorage.removeItem(PANEL_SIZES_STORAGE_KEY);
        localStorage.removeItem(DICT_LAYOUT_STORAGE_KEY);
    } catch (e) {
        console.warn('LocalStorage clear error:', e);
    }

    setThemeMode('light', false);
    setAudienceMode('adult', false);
    setRubyMode(false, false);
    setSoundEffectsEnabled(true, false);
    setDictViewLayout('cards', false);
    layoutConfig = { editorStyle: 'standard', activeLayoutKey: 'preset:standard', taskPos: 'right', aiPos: 'right', chatPos: 'right', dictPos: 'right' };
    editorPreferences = { showLineNumbers: true, fontSize: 'medium', fontSizePx: 15, fontFamily: 'default', autocompleteMode: 'off', autoIndentAndClose: true, padding: 'normal', fullscreenExitKey: 'Escape' };
    aiPreferences = { autoHintOnError: true, defaultHintLevel: 1 };
    panelSizes = {
        sidebarWidth: null,
        leftDockWidth: null,
        rightDockWidth: null,
        consoleHeight: null,
        detailPanelWidth: null,
        taskBoxHeight: null,
        aiAnalysisHeight: null,
        aiChatHeight: null,
        dictBoxHeight: null
    };
    applySavedPanelSizes();

    if (document.getElementById('settingTaskPos')) document.getElementById('settingTaskPos').value = 'right';
    if (document.getElementById('settingAiPos')) document.getElementById('settingAiPos').value = 'right';
    if (document.getElementById('settingChatPos')) document.getElementById('settingChatPos').value = 'right';
    if (document.getElementById('settingDictPos')) document.getElementById('settingDictPos').value = 'right';
    if (document.getElementById('settingShowLineNumbers')) document.getElementById('settingShowLineNumbers').value = 'true';
    if (document.getElementById('settingFontSize')) document.getElementById('settingFontSize').value = 'medium';
    if (document.getElementById('settingEditorFontFamily')) document.getElementById('settingEditorFontFamily').value = 'default';
    if (document.getElementById('settingAutocompleteMode')) document.getElementById('settingAutocompleteMode').value = 'off';
    if (document.getElementById('settingAutoIndentClose')) document.getElementById('settingAutoIndentClose').value = 'true';
    if (document.getElementById('settingEditorPadding')) document.getElementById('settingEditorPadding').value = 'normal';
    if (document.getElementById('settingAiAutoHint')) document.getElementById('settingAiAutoHint').value = 'true';
    if (document.getElementById('settingAiDefaultLevel')) document.getElementById('settingAiDefaultLevel').value = '1';

    applyLayoutPreset('standard');
    applyLineNumberSetting();
    applyEditorFontSize();
    applyEditorFontFamily();
    applyEditorPaddingSetting();
    updateFullscreenExitKeyUi();
    resetAllShortcutKeys();
    if (typeof hideAutocomplete === 'function') hideAutocomplete();
    renderDynamicLayout();

    alert('すべての設定を初期状態にリセットしました。');
}

function loadSavedPreferences() {
    try {
        const savedTheme = localStorage.getItem('codelab_theme') || 'light';
        setThemeMode(savedTheme, false);

        const savedAudience = localStorage.getItem('codelab_audience_mode');
        if (savedAudience) {
            setAudienceMode(savedAudience, false);
        } else {
            const savedKidMode = localStorage.getItem('codelab_kid_mode');
            setAudienceMode(savedKidMode === 'true' ? 'kid_high' : 'adult', false);
        }

        const savedRuby = localStorage.getItem('codelab_ruby_enabled');
        if (savedRuby !== null) {
            setRubyMode(savedRuby === 'true', false);
        } else {
            setRubyMode(audienceMode !== 'adult', false);
        }

        const savedSound = localStorage.getItem('codelab_sound_enabled');
        setSoundEffectsEnabled(savedSound === null ? true : savedSound === 'true', false);

        const savedDictLayout = localStorage.getItem(DICT_LAYOUT_STORAGE_KEY);
        setDictViewLayout(savedDictLayout === 'list' ? 'list' : 'cards', false);

        const savedEditorPref = localStorage.getItem('codelab_editor_pref');
        if (savedEditorPref) {
            const parsedEditorPref = JSON.parse(savedEditorPref);
            editorPreferences = {
                showLineNumbers: true,
                fontSize: 'medium',
                fontSizePx: EDITOR_FONT_PRESET_PX[parsedEditorPref.fontSize] || 15,
                fontFamily: 'default',
                autocompleteMode: 'off',
                autoIndentAndClose: true,
                padding: 'normal',
                fullscreenExitKey: 'Escape',
                ...parsedEditorPref
            };
            if (document.getElementById('settingShowLineNumbers')) {
                document.getElementById('settingShowLineNumbers').value = editorPreferences.showLineNumbers.toString();
            }
            if (document.getElementById('settingFontSize')) {
                document.getElementById('settingFontSize').value = editorPreferences.fontSize || 'medium';
            }
            if (document.getElementById('settingEditorFontFamily')) {
                document.getElementById('settingEditorFontFamily').value = editorPreferences.fontFamily || 'default';
            }
            if (document.getElementById('settingAutocompleteMode')) {
                document.getElementById('settingAutocompleteMode').value = editorPreferences.autocompleteMode || 'off';
            }
            if (document.getElementById('settingAutoIndentClose')) {
                document.getElementById('settingAutoIndentClose').value = (editorPreferences.autoIndentAndClose !== false).toString();
            }
            if (document.getElementById('settingEditorPadding')) {
                document.getElementById('settingEditorPadding').value = editorPreferences.padding || 'normal';
            }
        }
        applyLineNumberSetting();
        applyEditorFontSize();
        applyEditorFontFamily();
        applyEditorPaddingSetting();
        updateFullscreenExitKeyUi();
        loadShortcutKeysFromStorage();

        const savedAiPref = localStorage.getItem('codelab_ai_pref');
        if (savedAiPref) {
            const parsedAi = JSON.parse(savedAiPref);
            aiPreferences = {
                autoHintOnError: parsedAi.autoHintOnError !== false,
                defaultHintLevel: Math.max(1, Math.min(3, parseInt(parsedAi.defaultHintLevel, 10) || 1))
            };
            if (document.getElementById('settingAiAutoHint')) {
                document.getElementById('settingAiAutoHint').value = aiPreferences.autoHintOnError.toString();
            }
            if (document.getElementById('settingAiDefaultLevel')) {
                document.getElementById('settingAiDefaultLevel').value = aiPreferences.defaultHintLevel.toString();
            }
        }

        const savedLayout = localStorage.getItem('codelab_layout');
        if (savedLayout) {
            const parsedLayout = JSON.parse(savedLayout);
            const fallbackChatPos = (parsedLayout.aiPos === 'left' || parsedLayout.aiPos === 'right')
                ? parsedLayout.aiPos
                : 'right';
            layoutConfig = {
                editorStyle: 'standard',
                activeLayoutKey: 'preset:standard',
                taskPos: 'right',
                aiPos: 'right',
                chatPos: fallbackChatPos,
                dictPos: 'right',
                ...parsedLayout
            };
            syncLayoutSelectInputs();
        }

        const savedCustomLayouts = localStorage.getItem(CUSTOM_LAYOUTS_STORAGE_KEY);
        if (savedCustomLayouts) {
            const parsedCustom = JSON.parse(savedCustomLayouts);
            customLayouts = Array.isArray(parsedCustom) ? parsedCustom : [];
        }
        renderCustomLayoutUi();

        const savedTaskId = localStorage.getItem('codelab_last_task');
        if (savedTaskId) lastWorkedTaskId = parseInt(savedTaskId, 10);

        const savedCodes = localStorage.getItem('codelab_task_codes');
        if (savedCodes) Object.assign(userTaskCodes, JSON.parse(savedCodes));

        const savedSizes = localStorage.getItem(PANEL_SIZES_STORAGE_KEY);
        if (savedSizes) {
            const parsed = JSON.parse(savedSizes);
            panelSizes = { ...panelSizes, ...parsed };
        }
        applySavedPanelSizes();
    } catch (err) {
        console.warn('LocalStorage load error:', err);
    }
}

/**
 * 表示モード（adult / kid_high / kid_low）を切り替えて保存・反映する
 * （後方互換のため boolean の true=kid_high / false=adult も受け付ける）
 */
function setAudienceMode(mode, save = true) {
    const normalized = (typeof normalizeI18nLocale === 'function')
        ? normalizeI18nLocale(mode)
        : (mode === 'kid_low' ? 'kid_low' : (mode === 'kid_high' || mode === true || mode === 'kid' ? 'kid_high' : 'adult'));

    audienceMode = normalized;
    isKidMode = normalized !== 'adult';

    const btnMap = {
        adult: document.getElementById('audienceSelectAdultBtn'),
        kid_high: document.getElementById('audienceSelectKidHighBtn'),
        kid_low: document.getElementById('audienceSelectKidLowBtn')
    };
    const activeCls = 'py-2.5 px-3 rounded-lg border border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold text-xs flex items-center justify-center transition-colors';
    const inactiveCls = 'py-2.5 px-3 rounded-lg border border-slate-900/[0.09] dark:border-white/[0.09] bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 font-medium text-xs flex items-center justify-center transition-colors';

    Object.entries(btnMap).forEach(([key, btn]) => {
        if (btn) {
            btn.className = (key === normalized) ? activeCls : inactiveCls;
        }
    });

    if (save) {
        try {
            localStorage.setItem('codelab_audience_mode', normalized);
            localStorage.setItem('codelab_kid_mode', isKidMode.toString());
        } catch (e) {}
        if (typeof sqliteSaveSetting === 'function') {
            sqliteSaveSetting('codelab_audience_mode', normalized);
            sqliteSaveSetting('codelab_kid_mode', isKidMode.toString());
        }
        // ユーザーがモードを切り替えた際は、そのモードの標準ルビ設定（こども＝あり / 大人＝なし）へ連動
        // その後「ルビあり／ルビなし」ボタンで自由に個別上書きできる
        setRubyMode(normalized !== 'adult', true);
    }

    if (typeof setAppLocale === 'function') {
        Promise.resolve(setAppLocale(normalized)).then(() => {
            refreshLocalizedDynamicViews();
        });
    } else {
        refreshLocalizedDynamicViews();
    }
}

/**
 * ロケール／ルビ切替後に、JS が動的描画している各ビューを一括再描画する
 */
function refreshLocalizedDynamicViews() {
    if (typeof updateTaskFilterUi === 'function') updateTaskFilterUi();
    if (typeof renderTasks === 'function') renderTasks();
    if (typeof renderResumeTaskCard === 'function') renderResumeTaskCard();
    if (typeof renderProjectCards === 'function') renderProjectCards();
    if (typeof renderDictCards === 'function') renderDictCards();
    if (typeof renderSideDictCards === 'function') renderSideDictCards();
    if (typeof renderStudyHistory === 'function') renderStudyHistory();
    if (typeof renderAiChatMessages === 'function') renderAiChatMessages();
    if (typeof updateMiniPreview === 'function') updateMiniPreview();
    if (typeof renderDictLayoutPreview === 'function') renderDictLayoutPreview();
    if (typeof renderShortcutSettingsUi === 'function') renderShortcutSettingsUi();

    if (typeof activeMode !== 'undefined' && activeMode === 'task' && typeof tasks !== 'undefined' && typeof getLocalizedTaskTitleHtml === 'function') {
        const curTask = tasks.find(item => item.id === lastWorkedTaskId);
        if (curTask) {
            const qb = document.getElementById('taskBannerQBadge');
            const bt = document.getElementById('taskBannerTitle');
            const bs = document.getElementById('taskBannerDiffStars');
            const rt = document.getElementById('rightTaskTitle');
            const rd = document.getElementById('rightTaskDesc');
            const rawHtml = getLocalizedTaskTitleHtml(curTask);
            if (qb) qb.innerHTML = curTask.isCustomScenario ? tHtml('tasks.customBadge') : `Q${String(curTask.id).padStart(2, '0')}`;
            if (bt) bt.innerHTML = (typeof stripTaskNumberPrefixHtml === 'function' ? stripTaskNumberPrefixHtml(rawHtml) : rawHtml) || rawHtml;
            if (bs && typeof getTaskDifficultyStarsHtml === 'function') bs.innerHTML = getTaskDifficultyStarsHtml(curTask);
            if (rt) rt.innerHTML = rawHtml;
            if (rd) rd.innerHTML = getLocalizedTaskDescHtml(curTask);
        }
    }
    if (typeof updateHeaderModeBadge === 'function') updateHeaderModeBadge();
    if (window.lucide) lucide.createIcons();
}

/**
 * ふりがな（ルビ）の表示あり／なしを切り替えて保存・反映する
 * @param {boolean} enabled
 * @param {boolean} [save=true]
 */
function setRubyMode(enabled, save = true) {
    isRubyEnabled = Boolean(enabled);
    if (document.documentElement) {
        document.documentElement.classList.toggle('ruby-enabled', isRubyEnabled);
        document.documentElement.dataset.ruby = isRubyEnabled ? 'on' : 'off';
    }

    const onBtn = document.getElementById('rubySelectOnBtn');
    const offBtn = document.getElementById('rubySelectOffBtn');
    const activeCls = 'px-3.5 py-1.5 rounded-lg border border-slate-900 dark:border-slate-100 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold text-xs transition-colors';
    const inactiveCls = 'px-3.5 py-1.5 rounded-lg border border-slate-900/[0.09] dark:border-white/[0.09] bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 font-medium text-xs transition-colors';
    if (onBtn) onBtn.className = isRubyEnabled ? activeCls : inactiveCls;
    if (offBtn) offBtn.className = !isRubyEnabled ? activeCls : inactiveCls;

    if (save) {
        try {
            localStorage.setItem('codelab_ruby_enabled', isRubyEnabled.toString());
        } catch (e) {}
        if (typeof sqliteSaveSetting === 'function') {
            sqliteSaveSetting('codelab_ruby_enabled', isRubyEnabled.toString());
        }
    }

    refreshLocalizedDynamicViews();
}

function setThemeMode(mode, save = true) {
    const html = document.documentElement;
    const lightBtn = document.getElementById('themeSelectLightBtn');
    const darkBtn = document.getElementById('themeSelectDarkBtn');

    if (mode === 'dark') {
        html.classList.add('dark');
        if (darkBtn && lightBtn) {
            darkBtn.className = 'flex-1 py-2 px-3 rounded-lg border border-slate-100 bg-slate-100 text-slate-900 font-semibold text-xs flex items-center justify-center gap-2 transition-colors';
            lightBtn.className = 'flex-1 py-2 px-3 rounded-lg border border-white/[0.09] bg-white/[0.04] text-slate-300 font-medium text-xs flex items-center justify-center gap-2 transition-colors';
        }
    } else {
        html.classList.remove('dark');
        if (darkBtn && lightBtn) {
            lightBtn.className = 'flex-1 py-2 px-3 rounded-lg border border-slate-900 bg-slate-900 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors';
            darkBtn.className = 'flex-1 py-2 px-3 rounded-lg border border-slate-900/[0.09] bg-slate-50 text-slate-600 font-medium text-xs flex items-center justify-center gap-2 transition-colors';
        }
    }

    if (save) {
        try {
            localStorage.setItem('codelab_theme', mode);
        } catch (e) {}
        if (typeof sqliteSaveSetting === 'function') {
            sqliteSaveSetting('codelab_theme', mode);
        }
    }
}

function toggleDarkMode() {
    const isDark = document.documentElement.classList.contains('dark');
    setThemeMode(isDark ? 'light' : 'dark', true);
}

function changeGlobalLanguage(lang) {
    currentSelectedLang = lang;

    ['python', 'java', 'javascript', 'c'].forEach(l => {
        const btn = document.getElementById(`langBtn-${l}`);
        if (btn) {
            btn.className = (l === lang)
                ? 'px-2.5 py-1 rounded-md text-xs font-semibold bg-white dark:bg-slate-800 text-slate-900 dark:text-white transition-colors'
                : 'px-2.5 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors';
        }
    });

    // 実行対象は Python のみ（他言語は構文比較表示専用・AC-09準拠）
    const engineNames = {
        'python': 'Python 実行エンジン',
        'java': 'Python 実行エンジン（辞書比較: Java）',
        'javascript': 'Python 実行エンジン（辞書比較: JS）',
        'c': 'Python 実行エンジン（辞書比較: C言語）'
    };
    const engineLabel = document.getElementById('engineVersionLabel');
    if (engineLabel) engineLabel.innerText = engineNames[lang] || engineNames.python;

    if (typeof dictDetailLang !== 'undefined') {
        dictDetailLang = lang;
    }

    renderDictCards();
    renderSideDictCards();
}

/**
 * 構文辞書の表示レイアウト（'cards': カード＋詳細パネル / 'list': リスト＋アコーディオン）を切替・保存する
 * @param {'cards'|'list'} mode
 * @param {boolean} [save=true]
 */
function setDictViewLayout(mode, save = true) {
    dictViewLayout = (mode === 'list') ? 'list' : 'cards';
    highlightActiveDictLayoutCard();

    if (save) {
        try {
            localStorage.setItem(DICT_LAYOUT_STORAGE_KEY, dictViewLayout);
        } catch (e) {}
        if (typeof sqliteSaveSetting === 'function') {
            sqliteSaveSetting(DICT_LAYOUT_STORAGE_KEY, dictViewLayout);
        }
    }

    if (typeof renderDictCards === 'function') {
        renderDictCards();
    }
}

/**
 * 設定画面「構文辞書のレイアウト」選択カードのアクティブ表示とリアルタイムプレビューを同期する
 */
function highlightActiveDictLayoutCard() {
    ['cards', 'list'].forEach(mode => {
        const el = document.getElementById(`dictLayoutLabel-${mode}`);
        if (!el) return;
        const isActive = dictViewLayout === mode;
        el.className = isActive
            ? 'border border-slate-900 dark:border-slate-100 rounded-lg p-3.5 cursor-pointer bg-slate-50/80 dark:bg-white/[0.04] block relative transition-colors'
            : 'border border-slate-900/[0.09] dark:border-white/[0.09] rounded-lg p-3.5 cursor-pointer hover:border-slate-900/25 dark:hover:border-white/25 block relative transition-colors';
        const radio = el.querySelector('input[type="radio"]');
        if (radio) radio.checked = isActive;
    });
    renderDictLayoutPreview();
}

let dictPreviewSelectedId = 'if';

const DICT_PREVIEW_SAMPLES = [
    { id: 'print', name: 'print()', desc: '画面に表示', code1: 'print("こんにちは")', fullCode: 'print("こんにちは")\n# 出力: こんにちは', note: '末尾に自動で改行がつきます。', task: '課題01' },
    { id: 'input', name: 'input()', desc: '文字を受取る', code1: 'name = input()', fullCode: 'age = input("年齢: ")\nprint(age)', note: '入力値は文字列(str)になります。', task: '課題09' },
    { id: 'if', name: 'if / elif', desc: '条件で分岐', code1: 'if score >= 70:', fullCode: 'score = 80\nif score >= 70:\n    print("合格！")', note: '末尾コロン(:)と字下げで書きます。', task: '課題05' },
    { id: 'for', name: 'for / range', desc: '回数くり返す', code1: 'for i in range(5):', fullCode: 'for i in range(3):\n    print(i)', note: '0, 1, 2 の3回くり返します。', task: '課題07' }
];

function selectDictPreviewSample(sampleId) {
    dictPreviewSelectedId = (dictPreviewSelectedId === sampleId && dictViewLayout === 'list') ? null : sampleId;
    renderDictLayoutPreview();
}

/**
 * 設定画面の右カラムに構文辞書の選択中レイアウトのミニプレビューを描画する
 */
function renderDictLayoutPreview() {
    const stage = document.getElementById('dictLayoutPreviewStage');
    const badge = document.getElementById('dictLayoutPreviewModeBadge');
    if (!stage) return;

    const isList = dictViewLayout === 'list';
    if (badge) {
        badge.innerHTML = isList
            ? (typeof tHtml === 'function' ? tHtml('settings.dictLayoutListTitle') : 'リスト＋アコーディオン')
            : (typeof tHtml === 'function' ? tHtml('settings.dictLayoutCardsTitle') : 'カード＋詳細パネル');
    }

    if (isList) {
        const rowsHtml = DICT_PREVIEW_SAMPLES.map(s => {
            const isOpen = dictPreviewSelectedId === s.id;
            return `
                <div class="border-b last:border-b-0 border-slate-900/[0.06] dark:border-white/[0.06]">
                    <button type="button" onclick="selectDictPreviewSample('${s.id}')"
                        class="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.04] ${isOpen ? 'bg-brand-500/[0.08]' : ''}">
                        <span class="font-mono text-[10px] font-semibold text-slate-900 dark:text-white w-[70px] shrink-0 truncate">${escapeHtml(s.name)}</span>
                        <span class="text-[9px] text-slate-500 dark:text-slate-400 flex-1 truncate">${escapeHtml(s.desc)}</span>
                        <span class="font-mono text-[9px] text-slate-400 hidden sm:inline truncate max-w-[92px] ${isOpen ? 'opacity-0' : ''}">${escapeHtml(s.code1)}</span>
                        <span class="text-[9px] text-slate-400 shrink-0">${isOpen ? '▲' : '▼'}</span>
                    </button>
                    ${isOpen ? `
                    <div class="px-2.5 pb-2.5 pt-1.5 bg-slate-50/70 dark:bg-white/[0.02] grid grid-cols-12 gap-2 text-left">
                        <div class="col-span-7 space-y-1">
                            <div class="flex gap-2 text-[8px] border-b border-slate-900/[0.08] dark:border-white/[0.08] pb-0.5">
                                <span class="text-brand-600 dark:text-brand-400 font-semibold border-b border-brand-600">Python</span>
                                <span class="text-slate-400">Java</span>
                                <span class="text-slate-400">JS</span>
                                <span class="text-slate-400">C</span>
                            </div>
                            <pre class="p-1.5 rounded bg-[#141a26] text-slate-100 font-mono text-[8px] leading-snug whitespace-pre-wrap m-0">${escapeHtml(s.fullCode)}</pre>
                        </div>
                        <div class="col-span-5 space-y-1 pt-1">
                            <p class="text-[8px] text-slate-600 dark:text-slate-300 leading-snug">${escapeHtml(s.note)}</p>
                            <span class="inline-block px-1.5 py-0.5 rounded bg-slate-900/[0.06] dark:bg-white/[0.08] text-[8px] text-slate-600 dark:text-slate-300">${escapeHtml(s.task)}</span>
                        </div>
                    </div>` : ''}
                </div>
            `;
        }).join('');

        stage.innerHTML = `
            <div class="bg-white dark:bg-[#12161f] rounded-lg border border-slate-900/[0.08] dark:border-white/[0.08] overflow-hidden">
                <div class="px-2.5 py-1 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-900/[0.07] dark:border-white/[0.07] flex items-center justify-between text-[8px] font-semibold text-slate-400">
                    <span>構文名 / 説明 / コード例</span>
                    <span>操作</span>
                </div>
                ${rowsHtml}
            </div>
        `;
        return;
    }

    // カード＋詳細パネルプレビュー
    const activeSample = DICT_PREVIEW_SAMPLES.find(s => s.id === dictPreviewSelectedId) || DICT_PREVIEW_SAMPLES[2];
    const cardsHtml = DICT_PREVIEW_SAMPLES.map(s => {
        const isSel = activeSample.id === s.id;
        return `
            <button type="button" onclick="selectDictPreviewSample('${s.id}')"
                class="p-2 rounded-lg text-left border transition-colors flex flex-col justify-between gap-1.5 ${
                    isSel
                        ? 'border-brand-500 bg-brand-500/[0.06] dark:bg-brand-500/[0.14]'
                        : 'border-slate-900/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#12161f] hover:border-slate-900/20 dark:hover:border-white/20'
                }">
                <div>
                    <div class="font-mono text-[9px] font-semibold text-slate-900 dark:text-white truncate">${escapeHtml(s.name)}</div>
                    <div class="text-[8px] text-slate-400 truncate">${escapeHtml(s.desc)}</div>
                </div>
                <div class="px-1.5 py-1 rounded bg-[#141a26] font-mono text-[7.5px] text-slate-200 truncate">${escapeHtml(s.code1)}</div>
            </button>
        `;
    }).join('');

    stage.innerHTML = `
        <div class="grid grid-cols-12 gap-2 items-stretch">
            <div class="col-span-7 grid grid-cols-2 gap-1.5">
                ${cardsHtml}
            </div>
            <div class="col-span-5 bg-white dark:bg-[#12161f] rounded-lg border border-slate-900/[0.09] dark:border-white/[0.09] p-2.5 flex flex-col gap-1.5 text-left">
                <div class="flex items-center justify-between gap-1">
                    <span class="font-mono text-[10px] font-bold text-slate-900 dark:text-white truncate">${escapeHtml(activeSample.name)}</span>
                    <span class="text-[8px] text-amber-400">★</span>
                </div>
                <div class="flex gap-1 text-[7.5px]">
                    <span class="px-1.5 py-0.5 rounded bg-brand-600 text-white font-semibold">Py</span>
                    <span class="px-1.5 py-0.5 rounded bg-slate-900/[0.05] dark:bg-white/[0.06] text-slate-500">Java</span>
                    <span class="px-1.5 py-0.5 rounded bg-slate-900/[0.05] dark:bg-white/[0.06] text-slate-500">JS</span>
                </div>
                <pre class="p-1.5 rounded bg-[#141a26] text-slate-100 font-mono text-[8px] leading-snug whitespace-pre-wrap m-0">${escapeHtml(activeSample.fullCode)}</pre>
                <p class="text-[8px] text-slate-500 dark:text-slate-400 leading-snug">${escapeHtml(activeSample.note)}</p>
                <span class="inline-block self-start px-1.5 py-0.5 rounded bg-slate-900/[0.06] dark:bg-white/[0.08] text-[8px] text-slate-600 dark:text-slate-300">${escapeHtml(activeSample.task)}</span>
            </div>
        </div>
    `;
}

function toggleSidebar() {
    const sidebar = document.getElementById('desktopSidebar');
    const backdrop = document.getElementById('sidebarBackdrop');
    const resizerSidebar = document.getElementById('resizerSidebar');
    if (!sidebar) return;

    if (window.innerWidth < 768) {
        const isClosed = sidebar.classList.contains('-translate-x-full');
        sidebar.classList.toggle('-translate-x-full', !isClosed);
        if (backdrop) {
            backdrop.classList.toggle('opacity-0', !isClosed);
            backdrop.classList.toggle('pointer-events-none', !isClosed);
        }
    } else {
        isDesktopSidebarCollapsed = !isDesktopSidebarCollapsed;
        sidebar.classList.toggle('md:hidden', isDesktopSidebarCollapsed);
        if (resizerSidebar) {
            resizerSidebar.classList.toggle('md:block', !isDesktopSidebarCollapsed);
            resizerSidebar.classList.toggle('hidden', true);
        }
    }
}

let rightDockAnimTimer = null;

function pulseAiPanelButton() {
    const btn = document.getElementById('headerAiPanelBtn');
    if (!btn) return;
    btn.classList.remove('panel-btn-pulse');
    void btn.offsetWidth;
    btn.classList.add('panel-btn-pulse');
}

/**
 * 右ドック（AI・辞書パネル）をスライドイン／スライドアウトのアニメーション付きで開閉する
 */
function setRightDockVisibleAnimated(show) {
    const rightDock = document.getElementById('editorRightDock');
    const resizerRight = document.getElementById('resizerRightDock');
    if (!rightDock) return;

    if (rightDockAnimTimer) {
        clearTimeout(rightDockAnimTimer);
        rightDockAnimTimer = null;
    }

    if (show) {
        rightDock.classList.remove('hidden', 'dock-slide-out', 'dock-slide-in');
        if (resizerRight) resizerRight.classList.remove('hidden');
        void rightDock.offsetWidth;
        rightDock.classList.add('dock-slide-in');
        rightDockAnimTimer = setTimeout(() => {
            rightDock.classList.remove('dock-slide-in');
            rightDockAnimTimer = null;
        }, 250);
    } else {
        if (rightDock.classList.contains('hidden')) {
            if (resizerRight) resizerRight.classList.add('hidden');
            return;
        }
        rightDock.classList.remove('dock-slide-in', 'dock-slide-out');
        void rightDock.offsetWidth;
        rightDock.classList.add('dock-slide-out');
        if (resizerRight) resizerRight.classList.add('hidden');
        rightDockAnimTimer = setTimeout(() => {
            rightDock.classList.add('hidden');
            rightDock.classList.remove('dock-slide-out');
            rightDockAnimTimer = null;
        }, 190);
    }
}

function toggleDetailPanel() {
    pulseAiPanelButton();
    const rightDock = document.getElementById('editorRightDock');
    const panel = document.getElementById('detailPanel');
    const hasRightDockItems = rightDock && Array.from(rightDock.children).some(el => !el.classList.contains('hidden'));

    // デスクトップで右ドックを使用中のときは右ドックをアニメーション開閉、それ以外はスライドインパネルを開閉
    if (hasRightDockItems && window.innerWidth >= 1024) {
        const isCurrentlyVisible = !rightDock.classList.contains('hidden') && !rightDock.classList.contains('dock-slide-out');
        setRightDockVisibleAnimated(!isCurrentlyVisible);
        return;
    }
    isDetailOpen = !isDetailOpen;
    if (panel) panel.classList.toggle('translate-x-full', !isDetailOpen);
}

function syncLayoutSelectInputs() {
    if (document.getElementById('settingEditorStyle')) {
        document.getElementById('settingEditorStyle').value = layoutConfig.editorStyle || 'standard';
    }
    if (document.getElementById('settingTaskPos')) {
        document.getElementById('settingTaskPos').value = layoutConfig.taskPos || 'right';
    }
    if (document.getElementById('settingAiPos')) {
        document.getElementById('settingAiPos').value = layoutConfig.aiPos || 'right';
    }
    if (document.getElementById('settingChatPos')) {
        document.getElementById('settingChatPos').value = layoutConfig.chatPos || 'right';
    }
    if (document.getElementById('settingDictPos')) {
        document.getElementById('settingDictPos').value = layoutConfig.dictPos || 'right';
    }
    highlightActivePresetCard();
    syncQuickLayoutDropdown();
}

function highlightActivePresetCard() {
    const activeKey = layoutConfig.activeLayoutKey || '';
    const activePreset = activeKey.startsWith('preset:') ? activeKey.slice(7) : '';

    Object.keys(BUILT_IN_LAYOUT_PRESETS).forEach(p => {
        const el = document.getElementById(`presetLabel-${p}`);
        if (el) {
            const isActive = p === activePreset;
            el.className = isActive
                ? 'border border-slate-900 dark:border-slate-100 rounded-lg p-3.5 cursor-pointer bg-slate-50/80 dark:bg-white/[0.04] block relative transition-colors'
                : 'border border-slate-900/[0.09] dark:border-white/[0.09] rounded-lg p-3.5 cursor-pointer hover:border-slate-900/25 dark:hover:border-white/25 block relative transition-colors';
            const radio = el.querySelector('input[type="radio"]');
            if (radio) radio.checked = isActive;
        }
    });
}

function applyLayoutPreset(preset) {
    const spec = BUILT_IN_LAYOUT_PRESETS[preset];
    if (!spec) return;

    layoutConfig = {
        editorStyle: spec.editorStyle,
        activeLayoutKey: `preset:${preset}`,
        taskPos: spec.taskPos,
        aiPos: spec.aiPos,
        chatPos: spec.chatPos || 'right',
        dictPos: spec.dictPos
    };
    syncLayoutSelectInputs();
    saveLayoutToStorage();
    renderCustomLayoutUi();
    renderDynamicLayout();
}

function updatePartPositions() {
    const styleEl = document.getElementById('settingEditorStyle');
    if (styleEl) layoutConfig.editorStyle = styleEl.value || 'standard';
    layoutConfig.taskPos = document.getElementById('settingTaskPos').value;
    layoutConfig.aiPos = document.getElementById('settingAiPos').value;
    const chatPosEl = document.getElementById('settingChatPos');
    if (chatPosEl) layoutConfig.chatPos = chatPosEl.value;
    layoutConfig.dictPos = document.getElementById('settingDictPos').value;
    layoutConfig.activeLayoutKey = 'manual';

    syncLayoutSelectInputs();
    saveLayoutToStorage();
    renderCustomLayoutUi();
    renderDynamicLayout();
}

function saveCustomLayoutsToStorage() {
    try {
        localStorage.setItem(CUSTOM_LAYOUTS_STORAGE_KEY, JSON.stringify(customLayouts));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting(CUSTOM_LAYOUTS_STORAGE_KEY, customLayouts);
    }
}

/**
 * 現在のスタイル・パーツ配置に名前を付けてカスタムレイアウトとして新規作成・保存する
 */
function saveCurrentAsCustomLayout() {
    const input = document.getElementById('customLayoutNameInput');
    const name = (input?.value || '').trim();
    if (!name) {
        alert('新しいレイアウトの名前を入力してください。');
        input?.focus();
        return;
    }

    const id = `custom_${Date.now()}`;
    const entry = {
        id,
        name,
        editorStyle: layoutConfig.editorStyle || 'standard',
        taskPos: layoutConfig.taskPos || 'right',
        aiPos: layoutConfig.aiPos || 'right',
        chatPos: layoutConfig.chatPos || 'right',
        dictPos: layoutConfig.dictPos || 'right'
    };
    customLayouts.push(entry);
    layoutConfig.activeLayoutKey = `custom:${id}`;
    saveCustomLayoutsToStorage();
    saveLayoutToStorage();

    if (input) input.value = '';
    syncLayoutSelectInputs();
    renderCustomLayoutUi();
    renderDynamicLayout();
}

/**
 * 保存済みカスタムレイアウトを適用する
 */
function applyCustomLayout(customId) {
    const found = customLayouts.find(c => c.id === customId);
    if (!found) return;
    const fallbackChatPos = (found.aiPos === 'left' || found.aiPos === 'right') ? found.aiPos : 'right';
    layoutConfig = {
        editorStyle: found.editorStyle || 'standard',
        activeLayoutKey: `custom:${found.id}`,
        taskPos: found.taskPos || 'right',
        aiPos: found.aiPos || 'right',
        chatPos: found.chatPos || fallbackChatPos,
        dictPos: found.dictPos || 'right'
    };
    syncLayoutSelectInputs();
    saveLayoutToStorage();
    renderCustomLayoutUi();
    renderDynamicLayout();
}

/**
 * 保存済みカスタムレイアウトを削除する
 */
function deleteCustomLayout(customId, event) {
    if (event) event.stopPropagation();
    const idx = customLayouts.findIndex(c => c.id === customId);
    if (idx === -1) return;
    if (!confirm(`カスタムレイアウト「${customLayouts[idx].name}」を削除しますか？`)) return;
    customLayouts.splice(idx, 1);
    if (layoutConfig.activeLayoutKey === `custom:${customId}`) {
        layoutConfig.activeLayoutKey = 'manual';
        saveLayoutToStorage();
    }
    saveCustomLayoutsToStorage();
    renderCustomLayoutUi();
    syncQuickLayoutDropdown();
}

/**
 * エディタ画面ツールバーのクイックレイアウト切替ドロップダウンを処理する
 */
function handleQuickLayoutChange(val) {
    if (val === 'open:settings') {
        switchView('settings');
        if (typeof switchSettingsCategory === 'function') switchSettingsCategory('display');
        syncQuickLayoutDropdown();
        return;
    }
    if (val.startsWith('preset:')) {
        applyLayoutPreset(val.slice(7));
    } else if (val.startsWith('custom:')) {
        applyCustomLayout(val.slice(7));
    }
}

function syncQuickLayoutDropdown() {
    const sel = document.getElementById('editorQuickLayoutSelect');
    if (!sel) return;

    const opts = [];
    Object.entries(BUILT_IN_LAYOUT_PRESETS).forEach(([key, spec]) => {
        opts.push(`<option value="preset:${key}">レイアウト: ${escapeHtml(spec.name)}</option>`);
    });
    if (customLayouts.length > 0) {
        opts.push('<option disabled>── カスタムレイアウト ──</option>');
        customLayouts.forEach(c => {
            opts.push(`<option value="custom:${escapeHtml(c.id)}">★ ${escapeHtml(c.name)}</option>`);
        });
    }
    if (layoutConfig.activeLayoutKey === 'manual') {
        opts.push(`<option value="manual">レイアウト: 個別設定 (${escapeHtml(EDITOR_STYLE_LABELS[layoutConfig.editorStyle] || '標準')})</option>`);
    }
    opts.push('<option disabled>────────────</option>');
    opts.push('<option value="open:settings">＋ 設定画面で新しく作る...</option>');

    sel.innerHTML = opts.join('');
    const targetVal = layoutConfig.activeLayoutKey || 'preset:standard';
    if (Array.from(sel.options).some(o => o.value === targetVal)) {
        sel.value = targetVal;
    }
}

function renderCustomLayoutUi() {
    const container = document.getElementById('customLayoutListContainer');
    syncQuickLayoutDropdown();
    if (!container) return;

    if (customLayouts.length === 0) {
        container.innerHTML = '<div class="sm:col-span-2 text-[11px] text-slate-400 text-center py-2">まだカスタムレイアウトはありません。好みの配置や外観を選んで上から保存できます。</div>';
        return;
    }

    const posLabel = { top: '上', left: '左', right: '右', bottom: '下', view: '別画面', hide: '非表示' };
    container.innerHTML = customLayouts.map(c => {
        const isActive = layoutConfig.activeLayoutKey === `custom:${c.id}`;
        const styleName = EDITOR_STYLE_LABELS[c.editorStyle] || '標準';
        const chatP = c.chatPos || ((c.aiPos === 'left' || c.aiPos === 'right') ? c.aiPos : 'right');
        const summary = `外観:${styleName} / 課題:${posLabel[c.taskPos] || c.taskPos} / AI分析:${posLabel[c.aiPos] || c.aiPos} / チャット:${posLabel[chatP] || chatP} / 辞書:${posLabel[c.dictPos] || c.dictPos}`;
        return `
            <div onclick="applyCustomLayout('${escapeHtml(c.id)}')" class="cursor-pointer p-2.5 rounded-lg border transition-all flex items-start justify-between gap-2 ${
                isActive
                    ? 'border-2 border-indigo-500 bg-white dark:bg-slate-900 shadow-xs'
                    : 'border-indigo-200/80 dark:border-indigo-800/70 bg-white/80 dark:bg-slate-900/60 hover:border-indigo-400'
            }">
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                        <span class="font-bold text-xs text-slate-900 dark:text-white truncate">★ ${escapeHtml(c.name)}</span>
                        ${isActive ? '<span class="text-[9px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold shrink-0">使用中</span>' : ''}
                    </div>
                    <p class="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">${escapeHtml(summary)}</p>
                </div>
                <button type="button" onclick="deleteCustomLayout('${escapeHtml(c.id)}', event)" title="このレイアウトを削除" class="p-1 text-slate-400 hover:text-rose-500 rounded shrink-0">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                </button>
            </div>
        `;
    }).join('');
    if (window.lucide) lucide.createIcons();
}

function saveLayoutToStorage() {
    try {
        localStorage.setItem('codelab_layout', JSON.stringify(layoutConfig));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_layout', layoutConfig);
    }
}

// ===================================================================
// ドラッグ＆ドロップによるレイアウト配置ビルダー
// ===================================================================

function handleLayoutDragStart(event, partKey) {
    draggedLayoutPart = partKey;
    if (event.dataTransfer) {
        event.dataTransfer.setData('text/plain', partKey);
        event.dataTransfer.effectAllowed = 'move';
    }
}

function handleLayoutDragOver(event) {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    event.currentTarget.classList.add('drop-active');
}

function handleLayoutDragLeave(event) {
    event.currentTarget.classList.remove('drop-active');
}

function handleLayoutDrop(event, targetZone) {
    event.preventDefault();
    event.currentTarget.classList.remove('drop-active');

    const part = draggedLayoutPart || event.dataTransfer?.getData('text/plain');
    draggedLayoutPart = null;
    if (!part) return;

    if (part === 'task') {
        if (['top', 'left', 'right', 'hide'].includes(targetZone)) {
            layoutConfig.taskPos = targetZone;
        } else if (targetZone === 'bottom') {
            layoutConfig.taskPos = 'top';
        }
    } else if (part === 'ai') {
        if (['left', 'right', 'bottom', 'hide'].includes(targetZone)) {
            layoutConfig.aiPos = targetZone;
        } else if (targetZone === 'top') {
            layoutConfig.aiPos = 'left';
        }
    } else if (part === 'chat') {
        if (['left', 'right', 'hide'].includes(targetZone)) {
            layoutConfig.chatPos = targetZone;
        } else if (targetZone === 'top' || targetZone === 'bottom') {
            layoutConfig.chatPos = 'right';
        }
    } else if (part === 'dict') {
        if (['left', 'right', 'hide'].includes(targetZone)) {
            layoutConfig.dictPos = targetZone;
        } else if (targetZone === 'top' || targetZone === 'bottom') {
            layoutConfig.dictPos = 'right';
        }
    }

    layoutConfig.activeLayoutKey = 'manual';
    syncLayoutSelectInputs();
    saveLayoutToStorage();
    renderCustomLayoutUi();
    renderDynamicLayout();
}

/**
 * 実際のエディタ画面にレイアウト配置（上・左・右・下・非表示）と外観スタイルを反映する
 */
function renderDynamicLayout() {
    const editorContainer = document.getElementById('view-editor-container');
    if (editorContainer) {
        editorContainer.dataset.editorStyle = layoutConfig.editorStyle || 'standard';
    }
    const topTaskBanner = document.getElementById('taskBanner');
    const freeScenarioBanner = document.getElementById('freeScenarioBanner');
    const freeStdinBar = document.getElementById('freeStdinBar');
    const rightTaskBox = document.getElementById('rightTaskBox');
    const rightAiBox = document.getElementById('rightAiBox');
    const rightAiChatBox = document.getElementById('rightAiChatBox');
    const tabBtnAi = document.getElementById('tabBtnAi');
    const rightDictBox = document.getElementById('rightDictBox');
    const leftDock = document.getElementById('editorLeftDock');
    const rightDock = document.getElementById('editorRightDock');
    const drawerContent = document.getElementById('rightPanelContent');

    if (!rightTaskBox || !rightAiBox || !rightDictBox) return;

    // 1. 各パーツの配置先コンテナ（leftDock / rightDock / drawerContent）へ安全に移動
    const placeBox = (boxEl, pos, visible) => {
        if (!visible) {
            boxEl.classList.add('hidden');
            if (drawerContent && boxEl.parentNode !== drawerContent) {
                drawerContent.appendChild(boxEl);
            }
            return;
        }
        boxEl.classList.remove('hidden');
        if (pos === 'left' && leftDock) {
            leftDock.appendChild(boxEl);
        } else if (pos === 'right' && rightDock) {
            rightDock.appendChild(boxEl);
        } else if (drawerContent) {
            drawerContent.appendChild(boxEl);
        }
    };

    // 課題・シナリオの配置
    if (activeMode === 'task') {
        if (freeScenarioBanner) freeScenarioBanner.classList.add('hidden');
        if (freeStdinBar) freeStdinBar.classList.add('hidden');
        if (layoutConfig.taskPos === 'top') {
            if (topTaskBanner) topTaskBanner.classList.remove('hidden');
            placeBox(rightTaskBox, 'hide', false);
        } else if (layoutConfig.taskPos === 'left' || layoutConfig.taskPos === 'right') {
            if (topTaskBanner) topTaskBanner.classList.add('hidden');
            placeBox(rightTaskBox, layoutConfig.taskPos, true);
        } else {
            if (topTaskBanner) topTaskBanner.classList.add('hidden');
            placeBox(rightTaskBox, 'hide', false);
        }
    } else if (activeMode === 'free') {
        if (topTaskBanner) topTaskBanner.classList.add('hidden');
        if (freeStdinBar) freeStdinBar.classList.remove('hidden');
        if (layoutConfig.taskPos === 'top') {
            if (freeScenarioBanner) freeScenarioBanner.classList.remove('hidden');
            placeBox(rightTaskBox, 'hide', false);
        } else if (layoutConfig.taskPos === 'left' || layoutConfig.taskPos === 'right') {
            if (freeScenarioBanner) freeScenarioBanner.classList.remove('hidden');
            placeBox(rightTaskBox, layoutConfig.taskPos, true);
        } else {
            if (freeScenarioBanner) freeScenarioBanner.classList.add('hidden');
            placeBox(rightTaskBox, 'hide', false);
        }
    } else {
        if (topTaskBanner) topTaskBanner.classList.add('hidden');
        if (freeScenarioBanner) freeScenarioBanner.classList.add('hidden');
        if (freeStdinBar) freeStdinBar.classList.add('hidden');
        placeBox(rightTaskBox, 'hide', false);
    }

    // AI分析パネルの配置（left / right / bottom / hide）
    if (layoutConfig.aiPos === 'bottom') {
        placeBox(rightAiBox, 'hide', false);
        if (tabBtnAi) tabBtnAi.classList.remove('hidden');
    } else if (layoutConfig.aiPos === 'left' || layoutConfig.aiPos === 'right') {
        placeBox(rightAiBox, layoutConfig.aiPos, true);
        if (tabBtnAi) tabBtnAi.classList.add('hidden');
    } else {
        placeBox(rightAiBox, 'hide', false);
        if (tabBtnAi) tabBtnAi.classList.add('hidden');
    }

    // AIチャットパネルの独立配置（left / right / hide）
    if (rightAiChatBox) {
        const chatPos = layoutConfig.chatPos || 'right';
        if (chatPos === 'left' || chatPos === 'right') {
            placeBox(rightAiChatBox, chatPos, true);
        } else {
            placeBox(rightAiChatBox, 'hide', false);
        }
    }

    // 辞書カードの配置（left / right / view / hide）
    if (layoutConfig.dictPos === 'left' || layoutConfig.dictPos === 'right') {
        placeBox(rightDictBox, layoutConfig.dictPos, true);
    } else {
        placeBox(rightDictBox, 'hide', false);
    }

    // 各ドック内の隣り合う可視アイテム同士の「間の空白」へスプリッターを配置
    injectDockPairSplitters(leftDock);
    injectDockPairSplitters(rightDock);
    injectDockPairSplitters(drawerContent);

    // 辞書・チャットのアコーディオン状態と上下の詰め配置を反映
    if (typeof syncDictAccordionUi === 'function') syncDictAccordionUi();
    if (typeof syncChatAccordionUi === 'function') syncChatAccordionUi();
    syncDockVerticalFill();

    // 配置変更で合計高さが溢れていれば自動で他アイテムを縮めて収める
    rebalanceDockHeights('left');
    rebalanceDockHeights('right');

    // 左右ドックとリサイズハンドルの表示切替（子要素が1つ以上あれば表示）
    const resizerLeft = document.getElementById('resizerLeftDock');
    const resizerRight = document.getElementById('resizerRightDock');
    if (leftDock) {
        const hasLeft = Array.from(leftDock.children).some(
            el => !el.classList.contains('hidden') && !el.classList.contains('dock-pair-splitter')
        );
        leftDock.classList.toggle('hidden', !hasLeft);
        if (resizerLeft) resizerLeft.classList.toggle('hidden', !hasLeft);
    }
    if (rightDock) {
        if (rightDockAnimTimer) {
            clearTimeout(rightDockAnimTimer);
            rightDockAnimTimer = null;
        }
        rightDock.classList.remove('dock-slide-in', 'dock-slide-out');
        const hasRight = Array.from(rightDock.children).some(
            el => !el.classList.contains('hidden') && !el.classList.contains('dock-pair-splitter')
        );
        rightDock.classList.toggle('hidden', !hasRight);
        if (resizerRight) resizerRight.classList.toggle('hidden', !hasRight);
    }

    applySavedPanelSizes();
    updateMiniPreview();
}

// ===================================================================
// 各パネル境界のドラッグリサイズ制御＆空きスペース基準のサイズ上限計算
// ===================================================================

const PANEL_HEIGHT_SPEC = {
    task: { boxId: 'rightTaskBox', sizeKey: 'taskBoxHeight', min: 180, topMin: 44, topMax: 160, defaultPx: 210 },
    ai: { boxId: 'rightAiBox', sizeKey: 'aiAnalysisHeight', min: 260, defaultPx: 280 },
    chat: { boxId: 'rightAiChatBox', sizeKey: 'aiChatHeight', min: 240, defaultPx: 260 },
    dict: { boxId: 'rightDictBox', sizeKey: 'dictBoxHeight', min: 200, defaultPx: 240 }
};

/**
 * 辞書またはチャットのアコーディオンを開いたときに、
 * 開いたパネルの中身が画面内でしっかり見えるよう、同ドック内の他パネルを自動で上へ押し上げ（縮小）てスペースを確保する
 */
function ensureDockSpaceForOpenedAccordion(openedKey) {
    const spec = PANEL_HEIGHT_SPEC[openedKey];
    if (!spec) return;
    const openedBox = document.getElementById(spec.boxId);
    if (!openedBox || openedBox.classList.contains('hidden')) return;

    const container = openedBox.parentElement;
    if (!container || (container.id !== 'editorLeftDock' && container.id !== 'editorRightDock' && container.id !== 'rightPanelContent')) {
        return;
    }

    const visibleBoxes = Array.from(container.children).filter(
        el => !el.classList.contains('hidden') && !el.classList.contains('dock-pair-splitter') && getPartKeyByBoxId(el.id) !== null
    );
    if (visibleBoxes.length < 2) return;

    const isDictOpen = (typeof isDictAccordionOpen !== 'undefined') ? Boolean(isDictAccordionOpen) : false;
    const isChatOpen = (typeof isChatAccordionOpen !== 'undefined') ? Boolean(isChatAccordionOpen) : false;

    const splitterGapTotal = Math.max(0, visibleBoxes.length - 1) * 8;
    const dockH = Math.max(360, container.clientHeight || getDockTotalHeightPx());
    const usableH = Math.max(200, dockH - splitterGapTotal);

    // 開いたパネルが必要とする目標高さ（保存値または標準高さ、最低でも spec.min）
    const savedOpened = panelSizes[spec.sizeKey];
    const desiredH = Math.max(spec.min, (typeof savedOpened === 'number' && !Number.isNaN(savedOpened)) ? savedOpened : spec.defaultPx);

    // 同ドック内の他パネルの現在の実測高さ（閉じているアコーディオンはそのままの固定高さ）を収集
    const others = visibleBoxes
        .filter(b => b !== openedBox)
        .map(b => {
            const key = getPartKeyByBoxId(b.id);
            const pSpec = PANEL_HEIGHT_SPEC[key];
            const isFixedCollapsed = (key === 'chat' && !isChatOpen) || (key === 'dict' && !isDictOpen);
            const currentH = Math.round(b.getBoundingClientRect().height) || (isFixedCollapsed ? 68 : pSpec.defaultPx);
            return { box: b, key, spec: pSpec, isFixedCollapsed, height: currentH };
        });

    const fixedTotal = others.filter(o => o.isFixedCollapsed).reduce((s, o) => s + o.height, 0);
    const flexOthers = others.filter(o => !o.isFixedCollapsed);
    const flexMinTotal = flexOthers.reduce((s, o) => s + o.spec.min, 0);

    // 開いたパネルの目標高さが上限を超える場合は、他パネルの最小高さを残してクランプ
    const maxAllowedOpened = Math.max(spec.min, usableH - fixedTotal - flexMinTotal);
    const targetOpenedH = Math.min(desiredH, maxAllowedOpened);

    const flexCurrentTotal = flexOthers.reduce((s, o) => s + o.height, 0);
    let excess = (fixedTotal + flexCurrentTotal + targetOpenedH) - usableH;

    if (excess > 0) {
        // 優先的に AI分析・問題文 → その他伸縮パネルの順で自動で縮めて上へ押し上げる
        const shrinkOrder = [...flexOthers].sort((a, b) => {
            const rank = (k) => (k === 'ai' ? 0 : k === 'task' ? 1 : 2);
            return rank(a.key) - rank(b.key);
        });
        for (const item of shrinkOrder) {
            if (excess <= 0) break;
            const shrinkable = Math.max(0, item.height - item.spec.min);
            if (shrinkable > 0) {
                const take = Math.min(shrinkable, excess);
                item.height -= take;
                excess -= take;
                // カスタム高さが付いていた場合は新しい縮めた高さで上書き保存（未設定なら自動伸縮に任せる）
                if (typeof panelSizes[item.spec.sizeKey] === 'number') {
                    panelSizes[item.spec.sizeKey] = Math.round(item.height);
                }
            }
        }
    }

    // 開いた辞書/チャットが十分に表示される高さを確保（カスタム指定が小さくても最小値以上へ引き上げ）
    if (typeof panelSizes[spec.sizeKey] === 'number' && panelSizes[spec.sizeKey] < targetOpenedH) {
        panelSizes[spec.sizeKey] = Math.round(targetOpenedH);
    }
}

/**
 * ドック内の縦方向の詰め配置を制御する
 * - パネルの開閉・サイズ変更後も空白が残らないよう、同ドック内の伸縮可能な主パネル1つが
 *   常に余白をすべて埋める（AI分析 → 問題文 → 開いたチャット → 開いた辞書の優先順）
 * - 辞書が閉じているときは上にあるパネルが下端の辞書バー直前まで詰まって表示される
 */
function syncDockVerticalFill() {
    const leftDock = document.getElementById('editorLeftDock');
    const rightDock = document.getElementById('editorRightDock');
    const drawerContent = document.getElementById('rightPanelContent');
    const rightTaskBox = document.getElementById('rightTaskBox');
    const rightAiBox = document.getElementById('rightAiBox');
    const rightAiChatBox = document.getElementById('rightAiChatBox');
    const rightDictBox = document.getElementById('rightDictBox');
    const isDictOpen = (typeof isDictAccordionOpen !== 'undefined') ? Boolean(isDictAccordionOpen) : false;
    const isChatOpen = (typeof isChatAccordionOpen !== 'undefined') ? Boolean(isChatAccordionOpen) : false;

    [rightTaskBox, rightAiBox, rightAiChatBox, rightDictBox].forEach(el => {
        if (!el) return;
        el.classList.remove('dock-fill-remaining', 'dict-dock-solo', 'chat-dock-solo', 'dict-no-auto-push', 'dict-fill-remaining');
    });

    const applyForContainer = (container) => {
        if (!container) return;
        container.querySelectorAll(':scope > .dock-pair-splitter').forEach(sp => {
            sp.classList.remove('splitter-disabled');
        });

        const visibleBoxes = Array.from(container.children).filter(
            el => !el.classList.contains('hidden') && !el.classList.contains('dock-pair-splitter') && getPartKeyByBoxId(el.id) !== null
        );
        if (visibleBoxes.length === 0) return;

        const dictIdx = rightDictBox ? visibleBoxes.indexOf(rightDictBox) : -1;
        if (dictIdx !== -1) {
            rightDictBox.classList.toggle('dict-dock-solo', dictIdx === 0);
        }
        if (rightAiChatBox) {
            const chatIdx = visibleBoxes.indexOf(rightAiChatBox);
            if (chatIdx !== -1) {
                rightAiChatBox.classList.toggle('chat-dock-solo', visibleBoxes.length === 1);
            }
        }

        // スプリッターの有効・無効判定
        if (dictIdx !== -1 && !isDictOpen) {
            const prevEl = rightDictBox.previousElementSibling;
            if (prevEl && prevEl.classList.contains('dock-pair-splitter')) {
                prevEl.classList.add('splitter-disabled');
            }
            if (!isChatOpen && rightAiChatBox && visibleBoxes[dictIdx - 1] === rightAiChatBox) {
                const prevChatSp = rightAiChatBox.previousElementSibling;
                if (prevChatSp && prevChatSp.classList.contains('dock-pair-splitter')) {
                    prevChatSp.classList.add('splitter-disabled');
                }
            }
        } else if (dictIdx === -1 && !isChatOpen && rightAiChatBox && visibleBoxes.includes(rightAiChatBox)) {
            const prevChatSp = rightAiChatBox.previousElementSibling;
            if (prevChatSp && prevChatSp.classList.contains('dock-pair-splitter')) {
                prevChatSp.classList.add('splitter-disabled');
            }
        }

        // ドック内で残り空間を吸収すべき主パネルを優先順（AI分析 → 問題文 → 開いたチャット → 開いた辞書）で1つ決定する
        // これにより、リサイズ後にチャットや辞書を閉じても必ず空白がゼロに自動充填される
        const pickFillTarget = (boxes) => {
            if (boxes.includes(rightAiBox)) return rightAiBox;
            if (boxes.includes(rightTaskBox)) return rightTaskBox;
            if (isChatOpen && boxes.includes(rightAiChatBox)) return rightAiChatBox;
            if (isDictOpen && boxes.includes(rightDictBox)) return rightDictBox;
            return null;
        };

        const fillTarget = pickFillTarget(visibleBoxes);
        if (fillTarget) {
            if (fillTarget === rightDictBox) {
                rightDictBox.classList.add('dict-fill-remaining');
            } else {
                fillTarget.classList.add('dock-fill-remaining');
            }
        } else if (dictIdx > 0 && rightDictBox) {
            // 閉じたチャットと閉じた辞書のみなど伸縮可能パネルが無い場合は、間の空白をなくすため上詰めにする
            rightDictBox.classList.add('dict-no-auto-push');
        }
    };

    applyForContainer(leftDock);
    applyForContainer(rightDock);
    applyForContainer(drawerContent);
}

function getPartKeyByBoxId(boxId) {
    if (boxId === 'rightTaskBox') return 'task';
    if (boxId === 'rightAiBox') return 'ai';
    if (boxId === 'rightAiChatBox') return 'chat';
    if (boxId === 'rightDictBox') return 'dict';
    return null;
}

/**
 * ドック内の隣り合う可視アイテム同士の「間の空白」にドラッグ調整用スプリッターを自動挿入する
 * - 辞書の上の境界（チャット⇔辞書）をドラッグすると、チャットの大きさは変えずにそのまま上下へ動かし、
 *   チャットの上にある AI分析（または問題文）と辞書が連動して伸縮する
 * - AI分析⇔開いたチャットの間をドラッグすると、AI分析とチャットが連動伸縮する
 */
function injectDockPairSplitters(container) {
    if (!container) return;
    container.querySelectorAll(':scope > .dock-pair-splitter').forEach(el => el.remove());

    const visibleBoxes = Array.from(container.children).filter(
        el => !el.classList.contains('hidden') && getPartKeyByBoxId(el.id) !== null
    );
    if (visibleBoxes.length < 2) return;

    for (let i = 0; i < visibleBoxes.length - 1; i++) {
        const upperBox = visibleBoxes[i];
        const lowerBox = visibleBoxes[i + 1];
        const upperKey = getPartKeyByBoxId(upperBox.id);
        const lowerKey = getPartKeyByBoxId(lowerBox.id);
        if (!upperKey || !lowerKey) continue;

        const splitter = document.createElement('div');
        splitter.className = 'dock-pair-splitter';
        splitter.title = 'ドラッグで上下のパネルサイズを調整（ダブルクリックで標準に戻す）';
        container.insertBefore(splitter, lowerBox);

        // 現在の開閉状態に応じて、実際に高さを伸縮する対象ペアを決定する
        const resolveResizePair = () => {
            const isDictOpen = (typeof isDictAccordionOpen !== 'undefined') ? Boolean(isDictAccordionOpen) : false;
            const isChatOpen = (typeof isChatAccordionOpen !== 'undefined') ? Boolean(isChatAccordionOpen) : false;

            let effUpper = upperBox;
            let effLower = lowerBox;

            // チャット⇔辞書の境界：チャットの大きさは変えず、上にある AI分析/問題文 と辞書を連動伸縮させる
            if (upperKey === 'chat' && lowerKey === 'dict') {
                if (!isDictOpen) return null;
                for (let j = i - 1; j >= 0; j--) {
                    const k = getPartKeyByBoxId(visibleBoxes[j].id);
                    if (k === 'ai' || k === 'task') {
                        effUpper = visibleBoxes[j];
                        break;
                    }
                }
                if (effUpper === upperBox && !isChatOpen) return null;
            } else if (lowerKey === 'chat' && !isChatOpen) {
                // 上パネル⇔閉じたチャットの境界：閉じたチャットはそのまま動かし、下にある開いた辞書と連動伸縮させる
                let foundOpenDict = null;
                for (let j = i + 2; j < visibleBoxes.length; j++) {
                    if (getPartKeyByBoxId(visibleBoxes[j].id) === 'dict' && isDictOpen) {
                        foundOpenDict = visibleBoxes[j];
                        break;
                    }
                }
                if (!foundOpenDict) return null;
                effLower = foundOpenDict;
            } else if (lowerKey === 'dict' && !isDictOpen) {
                return null;
            }

            return {
                effUpper,
                effLower,
                effUpperKey: getPartKeyByBoxId(effUpper.id),
                effLowerKey: getPartKeyByBoxId(effLower.id)
            };
        };

        splitter.addEventListener('dblclick', () => {
            const pair = resolveResizePair();
            if (!pair) return;
            panelSizes[PANEL_HEIGHT_SPEC[pair.effUpperKey].sizeKey] = null;
            panelSizes[PANEL_HEIGHT_SPEC[pair.effLowerKey].sizeKey] = null;
            applySavedPanelSizes();
            savePanelSizes();
        });

        splitter.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            const pair = resolveResizePair();
            if (!pair) return;
            e.preventDefault();

            const { effUpper, effLower, effUpperKey, effLowerKey } = pair;
            const startY = e.clientY;
            const startUpper = Math.round(effUpper.getBoundingClientRect().height);
            const startLower = Math.round(effLower.getBoundingClientRect().height);
            const minUpper = PANEL_HEIGHT_SPEC[effUpperKey].min;
            const minLower = PANEL_HEIGHT_SPEC[effLowerKey].min;
            const upperSizeKey = PANEL_HEIGHT_SPEC[effUpperKey].sizeKey;
            const lowerSizeKey = PANEL_HEIGHT_SPEC[effLowerKey].sizeKey;

            // ドラッグ対象外パネル（間のチャットなど）は現在の高さをそのまま固定保持する
            const splitterGapTotal = Math.max(0, visibleBoxes.length - 1) * 8;
            const otherBoxesHeight = visibleBoxes.reduce((sum, b) => {
                if (b === effUpper || b === effLower) return sum;
                return sum + Math.round(b.getBoundingClientRect().height);
            }, 0);
            const dockUsable = Math.max(
                startUpper + startLower + otherBoxesHeight,
                container.clientHeight - splitterGapTotal
            );
            const maxPairTotal = Math.max(minUpper + minLower, dockUsable - otherBoxesHeight);

            // 自動伸縮クラスを外してドラッグ中の高さ変化を即座に1px単位で反映
            effUpper.classList.remove('dock-fill-remaining');
            effLower.classList.remove('dock-fill-remaining', 'dict-fill-remaining');
            effUpper.classList.add('has-custom-height');
            effLower.classList.add('has-custom-height');
            effUpper.style.height = `${startUpper}px`;
            effLower.style.height = `${startLower}px`;

            splitter.classList.add('resizer-active');
            document.body.classList.add('is-resizing', 'is-resizing-row');

            const onMove = (ev) => {
                const delta = ev.clientY - startY;
                let nextUpper = startUpper;
                let nextLower = startLower;

                if (delta >= 0) {
                    // 下へドラッグ：上パネルを拡大し、下パネルを連動縮小（間のチャットは大きさそのまま下へ移動）
                    nextUpper = Math.round(Math.max(minUpper, Math.min(maxPairTotal - minLower, startUpper + delta)));
                    nextLower = Math.max(minLower, maxPairTotal - nextUpper);
                } else {
                    // 上へドラッグ：下パネルを拡大し、上パネルを連動縮小（間のチャットは大きさそのまま上へ移動）
                    nextLower = Math.round(Math.max(minLower, Math.min(maxPairTotal - minUpper, startLower - delta)));
                    nextUpper = Math.max(minUpper, maxPairTotal - nextLower);
                }

                panelSizes[upperSizeKey] = nextUpper;
                panelSizes[lowerSizeKey] = nextLower;

                effUpper.style.height = `${nextUpper}px`;
                effLower.style.height = `${nextLower}px`;
            };

            const onUp = () => {
                splitter.classList.remove('resizer-active');
                document.body.classList.remove('is-resizing', 'is-resizing-row');
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                applySavedPanelSizes();
                savePanelSizes();
            };

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });
    }
}

/**
 * 指定ドック（left / right）内の合計高さがドック高さを超える場合、
 * 優先パーツ（preferredPartKey）以外の最大化・大型化されているアイテムを自動で小さく縮めて収める
 */
function rebalanceDockHeights(zone, preferredPartKey = null) {
    if (zone !== 'left' && zone !== 'right') return;
    const map = getDockPartsMap();
    const parts = map[zone];
    if (!parts || parts.length === 0) return;

    const dockH = getDockTotalHeightPx();
    const usableH = Math.max(120, dockH - Math.max(0, parts.length - 1) * 8);

    // 単独アイテムが上限を超えていればクランプ
    if (parts.length === 1) {
        const only = parts[0];
        const spec = PANEL_HEIGHT_SPEC[only];
        if (spec && typeof panelSizes[spec.sizeKey] === 'number' && panelSizes[spec.sizeKey] > usableH) {
            panelSizes[spec.sizeKey] = Math.max(spec.min, usableH);
        }
        return;
    }

    const currentHeights = {};
    parts.forEach(k => {
        currentHeights[k] = getPartOccupiedHeightPx(k);
    });
    const total = parts.reduce((sum, k) => sum + currentHeights[k], 0);
    if (total <= usableH) return;

    let excess = total - usableH;
    // まず preferredPartKey 以外のアイテムから自動的に縮小してスペースを譲る
    const others = parts.filter(k => k !== preferredPartKey);
    for (const k of others) {
        if (excess <= 0) break;
        const spec = PANEL_HEIGHT_SPEC[k];
        const shrinkable = Math.max(0, currentHeights[k] - spec.min);
        if (shrinkable > 0) {
            const take = Math.min(shrinkable, excess);
            currentHeights[k] -= take;
            panelSizes[spec.sizeKey] = Math.round(currentHeights[k]);
            excess -= take;
        }
    }

    // それでも超過していれば優先アイテム側も収まるようクランプ
    if (excess > 0 && preferredPartKey && PANEL_HEIGHT_SPEC[preferredPartKey]) {
        const spec = PANEL_HEIGHT_SPEC[preferredPartKey];
        const nextH = Math.max(spec.min, Math.round(currentHeights[preferredPartKey] - excess));
        panelSizes[spec.sizeKey] = nextH;
    }
}

function getDockTotalHeightPx() {
    const rightDock = document.getElementById('editorRightDock');
    const leftDock = document.getElementById('editorLeftDock');
    const measured = Math.max(
        rightDock && !rightDock.classList.contains('hidden') ? rightDock.clientHeight : 0,
        leftDock && !leftDock.classList.contains('hidden') ? leftDock.clientHeight : 0
    );
    if (measured >= 320) return Math.round(measured);
    return Math.max(540, Math.min(920, Math.round((window.innerHeight || 860) - 120)));
}

function getDockPartsMap() {
    const map = { top: [], left: [], right: [], bottom: [], hide: [] };
    const push = (zone, partKey) => {
        const z = map[zone] ? zone : 'hide';
        map[z].push(partKey);
    };
    const chatPos = layoutConfig.chatPos || 'right';
    const dictZone = layoutConfig.dictPos === 'view' ? 'hide' : layoutConfig.dictPos;
    push(layoutConfig.taskPos, 'task');
    push(layoutConfig.aiPos, 'ai');
    push(chatPos, 'chat');
    push(dictZone, 'dict');
    return map;
}

function getPartZone(partKey) {
    if (partKey === 'task') return layoutConfig.taskPos || 'right';
    if (partKey === 'ai') return layoutConfig.aiPos || 'right';
    if (partKey === 'chat') return layoutConfig.chatPos || 'right';
    if (partKey === 'dict') return layoutConfig.dictPos === 'view' ? 'hide' : (layoutConfig.dictPos || 'right');
    return 'hide';
}

function getPartOccupiedHeightPx(partKey) {
    const spec = PANEL_HEIGHT_SPEC[partKey];
    if (!spec) return 160;
    const saved = panelSizes[spec.sizeKey];
    return (typeof saved === 'number' && !Number.isNaN(saved)) ? saved : spec.defaultPx;
}

/**
 * 指定パーツを同ドック内の最大高さ（他パーツの最小高さだけ残した上限）まで動かせる上限(px)を返す
 * ※他パーツが最大化されていてもスライダーを上げれば自動で相手が縮むため、最小高さ基準で上限を計算する
 */
function getPartMaxHeightPx(partKey) {
    const spec = PANEL_HEIGHT_SPEC[partKey];
    if (!spec) return 600;
    const zone = getPartZone(partKey);
    if (partKey === 'task' && zone === 'top') {
        return spec.topMax;
    }
    const dockH = getDockTotalHeightPx();
    if (zone !== 'left' && zone !== 'right') {
        return dockH;
    }
    const map = getDockPartsMap();
    const peers = map[zone].filter(k => k !== partKey);
    const gapTotal = peers.length * 8;
    const peersMinTotal = peers.reduce((sum, k) => sum + (PANEL_HEIGHT_SPEC[k]?.min || 80), 0);
    return Math.max(spec.min, Math.round(dockH - peersMinTotal - gapTotal));
}

function getDockMaxWidthPx() {
    const map = getDockPartsMap();
    const hasLeft = map.left.length > 0;
    const hasRight = map.right.length > 0;
    const avail = Math.max(600, (window.innerWidth || 1280) - 260);
    if (hasLeft && hasRight) {
        return Math.max(260, Math.min(540, Math.floor((avail - 240) / 2)));
    }
    return Math.max(320, Math.min(700, avail - 260));
}

function savePanelSizes() {
    try {
        localStorage.setItem(PANEL_SIZES_STORAGE_KEY, JSON.stringify(panelSizes));
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting(PANEL_SIZES_STORAGE_KEY, panelSizes);
    }
}

function applySavedPanelSizes() {
    const sidebar = document.getElementById('desktopSidebar');
    const leftDock = document.getElementById('editorLeftDock');
    const rightDock = document.getElementById('editorRightDock');
    const consolePanel = document.getElementById('editorConsolePanel');
    const detailPanel = document.getElementById('detailPanel');
    const rightTaskBox = document.getElementById('rightTaskBox');
    const taskBanner = document.getElementById('taskBanner');
    const rightAiBox = document.getElementById('rightAiBox');
    const rightAiChatBox = document.getElementById('rightAiChatBox');
    const rightDictBox = document.getElementById('rightDictBox');

    if (sidebar) {
        sidebar.style.width = (panelSizes.sidebarWidth && window.innerWidth >= 768)
            ? `${panelSizes.sidebarWidth}px`
            : '';
    }
    if (leftDock) {
        leftDock.style.width = panelSizes.leftDockWidth ? `${panelSizes.leftDockWidth}px` : '';
    }
    if (rightDock) {
        rightDock.style.width = panelSizes.rightDockWidth ? `${panelSizes.rightDockWidth}px` : '';
    }
    if (consolePanel) {
        consolePanel.style.height = panelSizes.consoleHeight ? `${panelSizes.consoleHeight}px` : '';
    }
    if (detailPanel) {
        detailPanel.style.width = (panelSizes.detailPanelWidth && window.innerWidth >= 640)
            ? `${panelSizes.detailPanelWidth}px`
            : '';
    }
    if (rightTaskBox) {
        const isSideTask = layoutConfig.taskPos === 'left' || layoutConfig.taskPos === 'right';
        const hasH = isSideTask && Boolean(panelSizes.taskBoxHeight);
        const clampedH = hasH ? Math.max(PANEL_HEIGHT_SPEC.task.min, panelSizes.taskBoxHeight) : null;
        rightTaskBox.classList.toggle('has-custom-height', hasH);
        rightTaskBox.style.height = clampedH ? `${clampedH}px` : '';
    }
    if (taskBanner) {
        // 問題文が上部配置のときは常に固定サイズにする
        taskBanner.classList.remove('has-custom-height');
        taskBanner.style.height = '';
    }
    if (rightAiBox) {
        const hasH = Boolean(panelSizes.aiAnalysisHeight);
        const clampedH = hasH ? Math.max(PANEL_HEIGHT_SPEC.ai.min, panelSizes.aiAnalysisHeight) : null;
        rightAiBox.classList.toggle('has-custom-height', hasH);
        rightAiBox.style.height = clampedH ? `${clampedH}px` : '';
    }
    if (rightAiChatBox) {
        const isChatOpen = (typeof isChatAccordionOpen !== 'undefined') ? Boolean(isChatAccordionOpen) : false;
        const hasH = isChatOpen && Boolean(panelSizes.aiChatHeight);
        const clampedH = hasH ? Math.max(PANEL_HEIGHT_SPEC.chat.min, panelSizes.aiChatHeight) : null;
        rightAiChatBox.classList.toggle('has-custom-height', hasH);
        rightAiChatBox.style.height = clampedH ? `${clampedH}px` : '';
    }
    if (rightDictBox) {
        const isDictOpen = (typeof isDictAccordionOpen !== 'undefined') ? Boolean(isDictAccordionOpen) : false;
        const hasH = isDictOpen && Boolean(panelSizes.dictBoxHeight);
        const clampedH = hasH ? Math.max(PANEL_HEIGHT_SPEC.dict.min, panelSizes.dictBoxHeight) : null;
        rightDictBox.classList.toggle('has-custom-height', hasH);
        rightDictBox.style.height = clampedH ? `${clampedH}px` : '';
    }

    if (typeof syncDictAccordionUi === 'function') syncDictAccordionUi();
    if (typeof syncChatAccordionUi === 'function') syncChatAccordionUi();
    syncDockVerticalFill();
    syncPanelSizeSettingsUi();
    updateMiniPreview();
}

/**
 * 設定画面のスライダー上限（空白限界）および数値表示を現在の panelSizes・配置と同期する
 */
function syncPanelSizeSettingsUi() {
    const dockMaxW = getDockMaxWidthPx();
    const dockPx = panelSizes.rightDockWidth || panelSizes.leftDockWidth || null;
    const dockRange = document.getElementById('settingDockWidthRange');
    const dockVal = document.getElementById('settingDockWidthVal');
    if (dockRange) {
        dockRange.max = String(dockMaxW);
        dockRange.value = String(Math.min(dockMaxW, dockPx || 288));
    }
    if (dockVal) dockVal.innerText = dockPx ? `${dockPx}px / 最大${dockMaxW}px` : `標準 (最大${dockMaxW}px)`;

    const taskIsTop = layoutConfig.taskPos === 'top';
    const taskMin = PANEL_HEIGHT_SPEC.task.min;
    const taskMax = getPartMaxHeightPx('task');
    const taskRange = document.getElementById('settingTaskBoxHeightRange');
    const taskVal = document.getElementById('settingTaskBoxHeightVal');
    if (taskRange) {
        taskRange.disabled = taskIsTop;
        taskRange.classList.toggle('opacity-45', taskIsTop);
        taskRange.classList.toggle('cursor-not-allowed', taskIsTop);
        taskRange.min = String(taskMin);
        taskRange.max = String(taskMax);
        taskRange.value = String(Math.min(taskMax, Math.max(taskMin, panelSizes.taskBoxHeight || 180)));
    }
    if (taskVal) {
        taskVal.innerText = taskIsTop
            ? '上部配置時は固定'
            : (panelSizes.taskBoxHeight ? `${panelSizes.taskBoxHeight}px / 最大${taskMax}px` : `標準 (最大${taskMax}px)`);
    }

    const aiMin = PANEL_HEIGHT_SPEC.ai.min;
    const aiMax = getPartMaxHeightPx('ai');
    const aiRange = document.getElementById('settingAiAnalysisHeightRange');
    const aiVal = document.getElementById('settingAiAnalysisHeightVal');
    if (aiRange) {
        aiRange.min = String(aiMin);
        aiRange.max = String(aiMax);
        aiRange.value = String(Math.min(aiMax, Math.max(aiMin, panelSizes.aiAnalysisHeight || PANEL_HEIGHT_SPEC.ai.defaultPx)));
    }
    if (aiVal) aiVal.innerText = panelSizes.aiAnalysisHeight ? `${Math.max(aiMin, panelSizes.aiAnalysisHeight)}px / 最大${aiMax}px` : `標準 (最大${aiMax}px)`;

    const chatMin = PANEL_HEIGHT_SPEC.chat.min;
    const chatMax = getPartMaxHeightPx('chat');
    const chatRange = document.getElementById('settingAiChatHeightRange');
    const chatVal = document.getElementById('settingAiChatHeightVal');
    if (chatRange) {
        chatRange.min = String(chatMin);
        chatRange.max = String(chatMax);
        chatRange.value = String(Math.min(chatMax, Math.max(chatMin, panelSizes.aiChatHeight || PANEL_HEIGHT_SPEC.chat.defaultPx)));
    }
    if (chatVal) chatVal.innerText = panelSizes.aiChatHeight ? `${Math.max(chatMin, panelSizes.aiChatHeight)}px / 最大${chatMax}px` : `標準 (展開時 / 最大${chatMax}px)`;

    const dictMin = PANEL_HEIGHT_SPEC.dict.min;
    const dictMax = getPartMaxHeightPx('dict');
    const dictRange = document.getElementById('settingDictBoxHeightRange');
    const dictVal = document.getElementById('settingDictBoxHeightVal');
    if (dictRange) {
        dictRange.min = String(dictMin);
        dictRange.max = String(dictMax);
        dictRange.value = String(Math.min(dictMax, Math.max(dictMin, panelSizes.dictBoxHeight || PANEL_HEIGHT_SPEC.dict.defaultPx)));
    }
    if (dictVal) dictVal.innerText = panelSizes.dictBoxHeight ? `${Math.max(dictMin, panelSizes.dictBoxHeight)}px / 最大${dictMax}px` : `標準 (最大${dictMax}px)`;
}

/**
 * 設定画面のスライダー操作から各パネルの幅・高さを空白の限界までリアルタイム反映・保存する
 */
function updatePanelSizeFromSettings(targetKey, rawValue) {
    const px = parseInt(rawValue, 10);
    if (Number.isNaN(px)) return;

    if (targetKey === 'dockWidth') {
        const maxW = getDockMaxWidthPx();
        const clamped = Math.max(220, Math.min(maxW, px));
        panelSizes.rightDockWidth = clamped;
        panelSizes.leftDockWidth = clamped;
        panelSizes.detailPanelWidth = Math.max(300, clamped);
    } else if (targetKey === 'taskBoxHeight') {
        // 問題文が上部配置のときはサイズ固定のため変更しない
        if (layoutConfig.taskPos === 'top') return;
        const maxH = getPartMaxHeightPx('task');
        panelSizes.taskBoxHeight = Math.max(PANEL_HEIGHT_SPEC.task.min, Math.min(maxH, px));
        rebalanceDockHeights(getPartZone('task'), 'task');
    } else if (targetKey === 'aiAnalysisHeight') {
        const maxH = getPartMaxHeightPx('ai');
        panelSizes.aiAnalysisHeight = Math.max(PANEL_HEIGHT_SPEC.ai.min, Math.min(maxH, px));
        rebalanceDockHeights(getPartZone('ai'), 'ai');
    } else if (targetKey === 'aiChatHeight') {
        const maxH = getPartMaxHeightPx('chat');
        panelSizes.aiChatHeight = Math.max(PANEL_HEIGHT_SPEC.chat.min, Math.min(maxH, px));
        rebalanceDockHeights(getPartZone('chat'), 'chat');
    } else if (targetKey === 'dictBoxHeight') {
        const maxH = getPartMaxHeightPx('dict');
        panelSizes.dictBoxHeight = Math.max(PANEL_HEIGHT_SPEC.dict.min, Math.min(maxH, px));
        rebalanceDockHeights(getPartZone('dict'), 'dict');
    }

    applySavedPanelSizes();
    savePanelSizes();
}

function resetSinglePanelSize(targetKey) {
    if (targetKey === 'dockWidth') {
        panelSizes.rightDockWidth = null;
        panelSizes.leftDockWidth = null;
        panelSizes.detailPanelWidth = null;
    } else if (Object.prototype.hasOwnProperty.call(panelSizes, targetKey)) {
        panelSizes[targetKey] = null;
    }
    applySavedPanelSizes();
    savePanelSizes();
}

function resetPanelSizeSettings() {
    panelSizes.leftDockWidth = null;
    panelSizes.rightDockWidth = null;
    panelSizes.detailPanelWidth = null;
    panelSizes.taskBoxHeight = null;
    panelSizes.aiAnalysisHeight = null;
    panelSizes.aiChatHeight = null;
    panelSizes.dictBoxHeight = null;
    applySavedPanelSizes();
    savePanelSizes();
}

function initPanelResizers() {
    const configs = [
        {
            handleId: 'resizerSidebar',
            targetId: 'desktopSidebar',
            axis: 'x',
            key: 'sidebarWidth',
            min: 170,
            max: () => Math.min(420, Math.floor(window.innerWidth * 0.4)),
            calc: (startSize, startPos, clientPos) => startSize + (clientPos - startPos)
        },
        {
            handleId: 'resizerLeftDock',
            targetId: 'editorLeftDock',
            axis: 'x',
            key: 'leftDockWidth',
            min: 220,
            max: () => getDockMaxWidthPx(),
            calc: (startSize, startPos, clientPos) => startSize + (clientPos - startPos)
        },
        {
            handleId: 'resizerRightDock',
            targetId: 'editorRightDock',
            axis: 'x',
            key: 'rightDockWidth',
            min: 220,
            max: () => getDockMaxWidthPx(),
            calc: (startSize, startPos, clientPos) => startSize - (clientPos - startPos)
        },
        {
            handleId: 'resizerConsole',
            targetId: 'editorConsolePanel',
            axis: 'y',
            key: 'consoleHeight',
            min: 110,
            max: () => Math.max(220, window.innerHeight - 230),
            calc: (startSize, startPos, clientPos) => startSize - (clientPos - startPos)
        },
        {
            handleId: 'resizerDetailPanel',
            targetId: 'detailPanel',
            axis: 'x',
            key: 'detailPanelWidth',
            min: 300,
            max: () => Math.min(720, window.innerWidth - 60),
            calc: (startSize, startPos, clientPos) => startSize - (clientPos - startPos)
        }
    ];

    configs.forEach(cfg => {
        const handle = document.getElementById(cfg.handleId);
        if (!handle || handle.dataset.resizerBound === '1') return;
        handle.dataset.resizerBound = '1';

        handle.addEventListener('dblclick', () => {
            panelSizes[cfg.key] = null;
            applySavedPanelSizes();
            savePanelSizes();
        });

        handle.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            const target = document.getElementById(cfg.targetId);
            if (!target) return;
            e.preventDefault();

            const rect = target.getBoundingClientRect();
            const startSize = cfg.axis === 'x' ? rect.width : rect.height;
            const startPos = cfg.axis === 'x' ? e.clientX : e.clientY;
            const maxVal = typeof cfg.max === 'function' ? cfg.max() : cfg.max;

            handle.classList.add('resizer-active');
            document.body.classList.add('is-resizing', cfg.axis === 'x' ? 'is-resizing-col' : 'is-resizing-row');

            const onMouseMove = (moveEvt) => {
                const clientPos = cfg.axis === 'x' ? moveEvt.clientX : moveEvt.clientY;
                const raw = cfg.calc(startSize, startPos, clientPos);
                const clamped = Math.round(Math.max(cfg.min, Math.min(maxVal, raw)));
                panelSizes[cfg.key] = clamped;
                if (cfg.customHeightClass) {
                    target.classList.add('has-custom-height');
                }
                if (cfg.axis === 'x') {
                    target.style.width = `${clamped}px`;
                } else {
                    target.style.height = `${clamped}px`;
                }
            };

            const onMouseUp = () => {
                handle.classList.remove('resizer-active');
                document.body.classList.remove('is-resizing', 'is-resizing-col', 'is-resizing-row');
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                applySavedPanelSizes();
                savePanelSizes();
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    });

    window.addEventListener('resize', applySavedPanelSizes);
}

/**
 * 設定画面のドラッグ＆ドロップ・レイアウトプレビューを描画する
 * - AI分析とAIチャット・問題文・辞書を完全に独立したチップとして配置
 * - 実ドック高さに対する正確な比率計算で、空きスペースの限界までプレビューでもぴったり伸びる
 * - 辞書の上に何もなければ下詰めで上端までフル表示
 */
function updateMiniPreview() {
    const zones = {
        top: document.getElementById('dropZone-top'),
        left: document.getElementById('dropZone-left'),
        right: document.getElementById('dropZone-right'),
        bottom: document.getElementById('dropZone-bottom'),
        hide: document.getElementById('dropZone-hide')
    };
    if (!zones.top) return;

    const placeholders = {
        top: t('settings.dropZoneTop'),
        left: '左エリア<br>(コード左側)',
        right: '右エリア<br>(コード右側)',
        bottom: '下コンソール（AIタブをドロップ可）',
        hide: '非表示トレイ（使わないパネルをここへ）'
    };

    const dockTotalH = getDockTotalHeightPx();
    const dockMaxW = getDockMaxWidthPx();
    const dockPx = panelSizes.rightDockWidth || panelSizes.leftDockWidth || null;
    const taskPx = panelSizes.taskBoxHeight || null;
    const aiPx = panelSizes.aiAnalysisHeight || null;
    const chatPx = panelSizes.aiChatHeight || null;
    const dictPx = panelSizes.dictBoxHeight || null;

    // プレビュー中央行(h-[14.5rem] = 232px) の内側有効高さ(上下padding 8px除く = 224px)
    const PREVIEW_INNER_H = 222;
    const PREVIEW_SPLITTER_H = 6;

    const scaleDockWidth = (px) => {
        const base = px || 288;
        const span = Math.max(120, dockMaxW - 220);
        const ratio = Math.max(0, Math.min(1, (base - 220) / span));
        return Math.round(72 + ratio * 84);
    };

    const zoneParts = getDockPartsMap();

    // ゾーン内のパーツ数に応じた比率スケーリング（アイテム間の空白スプリッター分を差し引いた正確な比率）
    const calcPrevHeightPx = (zone, partKey, realPx) => {
        const count = Math.max(1, zoneParts[zone].length);
        const totalGapPrev = (count - 1) * PREVIEW_SPLITTER_H;
        const totalGapReal = (count - 1) * 8;
        const usablePrev = Math.max(40, PREVIEW_INNER_H - totalGapPrev);
        const usableReal = Math.max(200, dockTotalH - totalGapReal);
        return Math.max(22, Math.min(usablePrev, Math.round((realPx / usableReal) * usablePrev)));
    };

    const renderPartHtml = (zone, key) => {
        const isSide = zone === 'left' || zone === 'right';
        const partsInZone = zoneParts[zone];
        const dictIsSolo = key === 'dict' && isSide && partsInZone.indexOf('dict') === 0;

        if (key === 'task') {
            if (isSide) {
                const h = calcPrevHeightPx(zone, 'task', taskPx || PANEL_HEIGHT_SPEC.task.defaultPx);
                return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'task')" class="layout-draggable-chip shrink-0 w-full px-1.5 py-1 rounded bg-blue-600/35 border border-blue-400/70 text-blue-200 text-[8px] font-bold flex flex-col items-center justify-center gap-0.5 shadow-xs transition-all duration-150" style="height: ${h}px;">
                    <span>⠿ 🎯 問題文</span>
                    <span class="text-[7px] opacity-80 font-mono">${taskPx ? `${taskPx}px` : '標準'}</span>
                </div>`;
            }
            if (zone === 'top') {
                return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'task')" class="layout-draggable-chip w-full px-2 py-1 rounded bg-blue-600/35 border border-blue-400/70 text-blue-200 text-[9px] font-bold flex items-center justify-center gap-1.5 shadow-xs" style="height: 26px;"><span>⠿ 🎯 問題文</span><span class="text-[7px] opacity-80 font-mono">固定</span></div>`;
            }
            return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'task')" class="layout-draggable-chip shrink-0 px-2 py-1 rounded bg-blue-600/35 border border-blue-400/70 text-blue-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>🎯 問題文</span></div>`;
        }
        if (key === 'ai') {
            if (isSide) {
                const h = calcPrevHeightPx(zone, 'ai', aiPx || PANEL_HEIGHT_SPEC.ai.defaultPx);
                return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'ai')" class="layout-draggable-chip shrink-0 w-full px-1.5 py-1 rounded bg-indigo-600/35 border border-indigo-400/70 text-indigo-200 text-[8px] font-bold flex flex-col items-center justify-center gap-0.5 shadow-xs transition-all duration-150" style="height: ${h}px;">
                    <span>⠿ 🤖 AI分析</span>
                    <span class="text-[7px] opacity-80 font-mono">${aiPx ? `${aiPx}px` : '標準'}</span>
                </div>`;
            }
            return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'ai')" class="layout-draggable-chip shrink-0 px-2 py-1 rounded bg-indigo-600/35 border border-indigo-400/70 text-indigo-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>🤖 AI分析</span></div>`;
        }
        if (key === 'chat') {
            if (isSide) {
                const h = calcPrevHeightPx(zone, 'chat', chatPx || PANEL_HEIGHT_SPEC.chat.defaultPx);
                return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'chat')" class="layout-draggable-chip shrink-0 w-full px-1.5 py-1 rounded bg-violet-600/35 border border-violet-400/70 text-violet-200 text-[8px] font-bold flex flex-col items-center justify-center gap-0.5 shadow-xs transition-all duration-150" style="height: ${h}px;">
                    <span>⠿ 💬 チャット</span>
                    <span class="text-[7px] opacity-80 font-mono">${chatPx ? `${chatPx}px` : '標準'}</span>
                </div>`;
            }
            return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'chat')" class="layout-draggable-chip shrink-0 px-2 py-1 rounded bg-violet-600/35 border border-violet-400/70 text-violet-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>💬 チャット</span></div>`;
        }
        if (key === 'dict') {
            if (isSide) {
                if (dictIsSolo && !dictPx) {
                    return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'dict')" class="layout-draggable-chip flex-1 min-h-0 w-full px-1.5 py-1.5 rounded bg-emerald-600/30 border border-emerald-400/70 text-emerald-200 text-[8px] font-bold flex flex-col items-center justify-end gap-0.5 shadow-xs transition-all duration-150">
                        <span>⠿ 📖 辞書</span>
                        <span class="text-[7px] opacity-80 font-mono">上まで展開</span>
                    </div>`;
                }
                const h = calcPrevHeightPx(zone, 'dict', dictPx || PANEL_HEIGHT_SPEC.dict.defaultPx);
                return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'dict')" class="layout-draggable-chip mt-auto shrink-0 w-full px-1.5 py-1 rounded bg-emerald-600/30 border border-emerald-400/70 text-emerald-200 text-[8px] font-bold flex flex-col items-center justify-center gap-0.5 shadow-xs transition-all duration-150" style="height: ${h}px;">
                    <span>⠿ 📖 辞書</span>
                    <span class="text-[7px] opacity-80 font-mono">${dictPx ? `${dictPx}px` : '標準'}</span>
                </div>`;
            }
            return `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'dict')" class="layout-draggable-chip shrink-0 px-2 py-1 rounded bg-emerald-600/30 border border-emerald-400/70 text-emerald-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>📖 辞書</span></div>`;
        }
        return '';
    };

    if (zones.left) {
        zones.left.style.width = zoneParts.left.length > 0
            ? `${scaleDockWidth(panelSizes.leftDockWidth || dockPx)}px`
            : '62px';
    }
    if (zones.right) {
        zones.right.style.width = zoneParts.right.length > 0
            ? `${scaleDockWidth(panelSizes.rightDockWidth || dockPx)}px`
            : '62px';
    }

    Object.keys(zones).forEach(z => {
        const el = zones[z];
        if (!el) return;
        const parts = zoneParts[z];
        if (parts.length > 0) {
            const isSide = z === 'left' || z === 'right';
            if (isSide) {
                el.style.gap = '0px';
                const chunks = [];
                parts.forEach((k, idx) => {
                    chunks.push(renderPartHtml(z, k));
                    if (idx < parts.length - 1) {
                        const nextKey = parts[idx + 1];
                        chunks.push(`<div class="preview-pair-splitter" data-zone="${z}" data-upper="${k}" data-lower="${nextKey}" title="間の空白をドラッグして上下のサイズ配分を調整（ダブルクリックで標準）"></div>`);
                    }
                });
                el.innerHTML = chunks.join('');
            } else {
                el.style.gap = '';
                el.innerHTML = parts.map(k => renderPartHtml(z, k)).join('');
            }
        } else {
            el.style.gap = '';
            el.innerHTML = `<span class="zone-placeholder text-[8px] text-slate-500 my-auto pointer-events-none">${placeholders[z]}</span>`;
        }
    });

    // プレビュー上のアイテム間空白スプリッターへドラッグイベントを紐づけ（最大化されていても自動で相手が縮む）
    document.querySelectorAll('#settingsPreviewColumn .preview-pair-splitter').forEach(sp => {
        sp.addEventListener('dblclick', () => {
            const upperKey = sp.getAttribute('data-upper');
            const lowerKey = sp.getAttribute('data-lower');
            if (upperKey && PANEL_HEIGHT_SPEC[upperKey]) panelSizes[PANEL_HEIGHT_SPEC[upperKey].sizeKey] = null;
            if (lowerKey && PANEL_HEIGHT_SPEC[lowerKey]) panelSizes[PANEL_HEIGHT_SPEC[lowerKey].sizeKey] = null;
            applySavedPanelSizes();
            savePanelSizes();
        });

        sp.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();

            const zone = sp.getAttribute('data-zone');
            const upperKey = sp.getAttribute('data-upper');
            const lowerKey = sp.getAttribute('data-lower');
            if (!zone || !upperKey || !lowerKey) return;

            const count = Math.max(2, (zoneParts[zone] || []).length);
            const usablePrev = Math.max(40, PREVIEW_INNER_H - (count - 1) * PREVIEW_SPLITTER_H);
            const usableReal = Math.max(200, dockTotalH - (count - 1) * 8);
            const pxPerPrevPx = usableReal / usablePrev;

            const startY = e.clientY;
            const startUpper = getPartOccupiedHeightPx(upperKey);
            const startLower = getPartOccupiedHeightPx(lowerKey);
            const minUpper = PANEL_HEIGHT_SPEC[upperKey].min;
            const minLower = PANEL_HEIGHT_SPEC[lowerKey].min;
            const upperSizeKey = PANEL_HEIGHT_SPEC[upperKey].sizeKey;
            const lowerSizeKey = PANEL_HEIGHT_SPEC[lowerKey].sizeKey;

            const otherHeight = (zoneParts[zone] || []).reduce((sum, k) => {
                if (k === upperKey || k === lowerKey) return sum;
                return sum + getPartOccupiedHeightPx(k);
            }, 0);
            const maxPairTotal = Math.max(minUpper + minLower, usableReal - otherHeight);

            sp.classList.add('resizer-active');
            document.body.classList.add('is-resizing', 'is-resizing-row');

            const onMove = (ev) => {
                const deltaReal = Math.round((ev.clientY - startY) * pxPerPrevPx);
                let nextUpper = startUpper;
                let nextLower = startLower;

                if (deltaReal >= 0) {
                    nextUpper = Math.round(Math.max(minUpper, Math.min(maxPairTotal - minLower, startUpper + deltaReal)));
                    nextLower = (nextUpper + startLower > maxPairTotal)
                        ? Math.max(minLower, maxPairTotal - nextUpper)
                        : startLower;
                } else {
                    nextLower = Math.round(Math.max(minLower, Math.min(maxPairTotal - minUpper, startLower - deltaReal)));
                    nextUpper = (startUpper + nextLower > maxPairTotal)
                        ? Math.max(minUpper, maxPairTotal - nextLower)
                        : startUpper;
                }

                panelSizes[upperSizeKey] = nextUpper;
                panelSizes[lowerSizeKey] = nextLower;
                applySavedPanelSizes();
            };

            const onUp = () => {
                sp.classList.remove('resizer-active');
                document.body.classList.remove('is-resizing', 'is-resizing-row');
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                savePanelSizes();
            };

            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });
    });

    const summaryBar = document.getElementById('previewSizeSummaryBar');
    if (summaryBar) {
        const taskSummary = layoutConfig.taskPos === 'top'
            ? '固定'
            : (taskPx ? `${taskPx}px` : '標準');
        summaryBar.innerHTML = `
            <span>横幅: ${dockPx ? `${dockPx}px` : '標準'}</span>
            <span>問題文: ${taskSummary}</span>
            <span>AI分析: ${aiPx ? `${aiPx}px` : '標準'}</span>
            <span>チャット: ${chatPx ? `${chatPx}px` : '標準'}</span>
            <span>辞書: ${dictPx ? `${dictPx}px` : '標準'}</span>
        `;
    }
}

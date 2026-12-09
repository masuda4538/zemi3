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
    detailPanelWidth: null
};
let isDesktopSidebarCollapsed = false;

const BUILT_IN_LAYOUT_PRESETS = {
    standard: { name: '標準 (CodeLab)', editorStyle: 'standard', taskPos: 'right', aiPos: 'right', dictPos: 'right' },
    simple: { name: 'シンプル集中', editorStyle: 'simple', taskPos: 'top', aiPos: 'bottom', dictPos: 'hide' },
    vscode: { name: 'VS Code 風', editorStyle: 'vscode', taskPos: 'top', aiPos: 'right', dictPos: 'hide' },
    eclipse: { name: 'Eclipse 風', editorStyle: 'eclipse', taskPos: 'left', aiPos: 'right', dictPos: 'right' },
    inline: { name: 'エディタ集中型', editorStyle: 'standard', taskPos: 'top', aiPos: 'bottom', dictPos: 'right' },
    leftAi: { name: '左AI・右辞書 3カラム', editorStyle: 'standard', taskPos: 'top', aiPos: 'left', dictPos: 'right' }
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
}

/**
 * 設定画面のカテゴリ（'display': 画面設定 / 'layout': レイアウト設定 / 'ai': AI設定）を切り替える
 * ドラッグ配置プレビューは「レイアウト設定」を開いているときのみ表示する
 */
function switchSettingsCategory(category) {
    currentSettingsCategory = ['display', 'layout', 'ai'].includes(category) ? category : 'display';
    const isDisplay = currentSettingsCategory === 'display';
    const isLayout = currentSettingsCategory === 'layout';
    const isAi = currentSettingsCategory === 'ai';

    const displayPanel = document.getElementById('settingsPanel-display');
    const layoutPanel = document.getElementById('settingsPanel-layout');
    const aiPanel = document.getElementById('settingsPanel-ai');
    const previewCol = document.getElementById('settingsPreviewColumn');
    const mainCol = document.getElementById('settingsMainColumn');
    const btnDisplay = document.getElementById('settingsTabBtn-display');
    const btnLayout = document.getElementById('settingsTabBtn-layout');
    const btnAi = document.getElementById('settingsTabBtn-ai');

    if (displayPanel) displayPanel.classList.toggle('hidden', !isDisplay);
    if (layoutPanel) layoutPanel.classList.toggle('hidden', !isLayout);
    if (aiPanel) aiPanel.classList.toggle('hidden', !isAi);
    if (previewCol) previewCol.classList.toggle('hidden', !isLayout);
    if (mainCol) {
        mainCol.className = isLayout ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4';
    }

    const activeCls = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-700 text-brand-600 dark:text-white shadow-xs flex items-center gap-1.5 transition-all whitespace-nowrap';
    const idleCls = 'px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 transition-all whitespace-nowrap';
    if (btnDisplay) btnDisplay.className = isDisplay ? activeCls : idleCls;
    if (btnLayout) btnLayout.className = isLayout ? activeCls : idleCls;
    if (btnAi) btnAi.className = isAi ? activeCls : idleCls;

    if (isLayout) {
        updateMiniPreview();
        renderCustomLayoutUi();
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
}

function updateLineNumbers() {
    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor || !lineNumbers) return;

    const lineCount = editor.value.split('\n').length;
    let linesText = '';
    for (let i = 1; i <= Math.max(1, lineCount); i++) {
        linesText += i + '\n';
    }
    lineNumbers.textContent = linesText;
    updateCodeHighlight();
}

function updateLineNumberSetting() {
    const select = document.getElementById('settingShowLineNumbers');
    if (!select) return;
    editorPreferences.showLineNumbers = (select.value === 'true');
    applyLineNumberSetting();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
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
}

function updateEditorPaddingSetting() {
    const select = document.getElementById('settingEditorPadding');
    if (!select) return;
    editorPreferences.padding = select.value === 'none' ? 'none' : 'normal';
    applyEditorPaddingSetting();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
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
    const key = editorPreferences.fullscreenExitKey || 'Escape';
    const label = formatFullscreenKeyLabel(key);
    const settingBadge = document.getElementById('settingFullscreenKeyLabel');
    const hintText = document.getElementById('fullscreenExitHintText');
    const btn = document.getElementById('btnRecordFullscreenKey');

    if (settingBadge) settingBadge.innerText = label;
    if (hintText) hintText.innerText = `集中モード中 — [${label}] キーで終了`;
    if (btn && !isRecordingFullscreenExitKey) {
        btn.className = 'px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold transition-colors';
        btn.innerText = 'キーを変更';
    }
}

function startRecordingFullscreenExitKey() {
    isRecordingFullscreenExitKey = true;
    const btn = document.getElementById('btnRecordFullscreenKey');
    if (btn) {
        btn.className = 'px-2.5 py-1.5 bg-amber-500 text-white rounded-lg text-[11px] font-bold animate-pulse';
        btn.innerText = '押したいキーを入力...';
    }
}

function captureFullscreenExitKey(e) {
    if (!isRecordingFullscreenExitKey) return false;
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        return true;
    }
    e.preventDefault();
    e.stopPropagation();

    editorPreferences.fullscreenExitKey = e.key || 'Escape';
    isRecordingFullscreenExitKey = false;
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (err) {}
    updateFullscreenExitKeyUi();
    return true;
}

function resetFullscreenExitKey() {
    isRecordingFullscreenExitKey = false;
    editorPreferences.fullscreenExitKey = 'Escape';
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
    updateFullscreenExitKeyUi();
}

function matchesFullscreenExitKey(e) {
    const targetKey = editorPreferences.fullscreenExitKey || 'Escape';
    if (targetKey.length === 1 && e.key.length === 1) {
        return e.key.toLowerCase() === targetKey.toLowerCase();
    }
    return e.key === targetKey;
}

function enterEditorFullscreen() {
    isEditorFullscreen = true;
    document.body.classList.add('editor-fullscreen-mode');
    const overlay = document.getElementById('fullscreenExitOverlay');
    const labelEl = document.getElementById('btnToggleEditorFullscreenLabel');
    if (overlay) overlay.classList.remove('hidden');
    if (labelEl) labelEl.innerText = '通常表示';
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
    const labelEl = document.getElementById('btnToggleEditorFullscreenLabel');
    if (overlay) overlay.classList.add('hidden');
    if (labelEl) labelEl.innerText = '拡大';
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
        localStorage.removeItem('codelab_kid_mode');
        localStorage.removeItem('codelab_layout');
        localStorage.removeItem('codelab_editor_pref');
        localStorage.removeItem('codelab_ai_pref');
        localStorage.removeItem('codelab_tour_done');
        localStorage.removeItem(PANEL_SIZES_STORAGE_KEY);
    } catch (e) {
        console.warn('LocalStorage clear error:', e);
    }

    setThemeMode('light', false);
    setAudienceMode(true, false);
    layoutConfig = { editorStyle: 'standard', activeLayoutKey: 'preset:standard', taskPos: 'right', aiPos: 'right', dictPos: 'right' };
    editorPreferences = { showLineNumbers: true, fontSize: 'medium', fontSizePx: 15, fontFamily: 'default', autocompleteMode: 'off', padding: 'normal', fullscreenExitKey: 'Escape' };
    aiPreferences = { autoHintOnError: true, defaultHintLevel: 1 };
    panelSizes = {
        sidebarWidth: null,
        leftDockWidth: null,
        rightDockWidth: null,
        consoleHeight: null,
        detailPanelWidth: null
    };
    applySavedPanelSizes();

    if (document.getElementById('settingTaskPos')) document.getElementById('settingTaskPos').value = 'right';
    if (document.getElementById('settingAiPos')) document.getElementById('settingAiPos').value = 'right';
    if (document.getElementById('settingDictPos')) document.getElementById('settingDictPos').value = 'right';
    if (document.getElementById('settingShowLineNumbers')) document.getElementById('settingShowLineNumbers').value = 'true';
    if (document.getElementById('settingFontSize')) document.getElementById('settingFontSize').value = 'medium';
    if (document.getElementById('settingEditorFontFamily')) document.getElementById('settingEditorFontFamily').value = 'default';
    if (document.getElementById('settingAutocompleteMode')) document.getElementById('settingAutocompleteMode').value = 'off';
    if (document.getElementById('settingEditorPadding')) document.getElementById('settingEditorPadding').value = 'normal';
    if (document.getElementById('settingAiAutoHint')) document.getElementById('settingAiAutoHint').value = 'true';
    if (document.getElementById('settingAiDefaultLevel')) document.getElementById('settingAiDefaultLevel').value = '1';

    applyLayoutPreset('standard');
    applyLineNumberSetting();
    applyEditorFontSize();
    applyEditorFontFamily();
    applyEditorPaddingSetting();
    updateFullscreenExitKeyUi();
    if (typeof hideAutocomplete === 'function') hideAutocomplete();
    renderDynamicLayout();

    alert('すべての設定を初期状態にリセットしました。');
}

function loadSavedPreferences() {
    try {
        const savedTheme = localStorage.getItem('codelab_theme') || 'light';
        setThemeMode(savedTheme, false);

        const savedKidMode = localStorage.getItem('codelab_kid_mode');
        setAudienceMode(savedKidMode !== null ? (savedKidMode === 'true') : true, false);

        const savedEditorPref = localStorage.getItem('codelab_editor_pref');
        if (savedEditorPref) {
            const parsedEditorPref = JSON.parse(savedEditorPref);
            editorPreferences = {
                showLineNumbers: true,
                fontSize: 'medium',
                fontSizePx: EDITOR_FONT_PRESET_PX[parsedEditorPref.fontSize] || 15,
                fontFamily: 'default',
                autocompleteMode: 'off',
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
            if (document.getElementById('settingEditorPadding')) {
                document.getElementById('settingEditorPadding').value = editorPreferences.padding || 'normal';
            }
        }
        applyLineNumberSetting();
        applyEditorFontSize();
        applyEditorFontFamily();
        applyEditorPaddingSetting();
        updateFullscreenExitKeyUi();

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
            layoutConfig = {
                editorStyle: 'standard',
                activeLayoutKey: 'preset:standard',
                taskPos: 'right',
                aiPos: 'right',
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

function setAudienceMode(isKid, save = true) {
    isKidMode = isKid;
    const kidBtn = document.getElementById('audienceSelectKidBtn');
    const adultBtn = document.getElementById('audienceSelectAdultBtn');

    if (kidBtn && adultBtn) {
        if (isKidMode) {
            kidBtn.className = 'flex-1 py-2.5 px-3 rounded-lg border-2 border-brand-500 bg-white text-slate-900 font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all';
            adultBtn.className = 'flex-1 py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-2 transition-all';
        } else {
            adultBtn.className = 'flex-1 py-2.5 px-3 rounded-lg border-2 border-brand-500 bg-white text-slate-900 font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all';
            kidBtn.className = 'flex-1 py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-2 transition-all';
        }
    }

    if (save) {
        try {
            localStorage.setItem('codelab_kid_mode', isKidMode.toString());
        } catch (e) {}
    }

    if (typeof renderDictCards === 'function') renderDictCards();
    if (typeof renderSideDictCards === 'function') renderSideDictCards();
}

function setThemeMode(mode, save = true) {
    const html = document.documentElement;
    const lightBtn = document.getElementById('themeSelectLightBtn');
    const darkBtn = document.getElementById('themeSelectDarkBtn');

    if (mode === 'dark') {
        html.classList.add('dark');
        if (darkBtn && lightBtn) {
            darkBtn.className = 'flex-1 py-2 px-3 rounded-lg border-2 border-indigo-500 bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all';
            lightBtn.className = 'flex-1 py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-400 font-bold text-xs flex items-center justify-center gap-2 transition-all';
        }
    } else {
        html.classList.remove('dark');
        if (darkBtn && lightBtn) {
            lightBtn.className = 'flex-1 py-2 px-3 rounded-lg border-2 border-brand-500 bg-white text-slate-900 font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all';
            darkBtn.className = 'flex-1 py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-400 font-bold text-xs flex items-center justify-center gap-2 transition-all';
        }
    }

    if (save) {
        try {
            localStorage.setItem('codelab_theme', mode);
        } catch (e) {}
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
                ? 'px-2 py-1 rounded text-[11px] font-bold bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs transition-all'
                : 'px-2 py-1 rounded text-[11px] font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-all';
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

    renderDictCards();
    renderSideDictCards();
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
                ? 'border-2 border-brand-500 rounded-xl p-3 cursor-pointer bg-brand-50/50 dark:bg-brand-950/20 block relative transition-all'
                : 'border border-slate-300 dark:border-slate-700 rounded-xl p-3 cursor-pointer hover:border-brand-400 block relative transition-all';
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
    layoutConfig = {
        editorStyle: found.editorStyle || 'standard',
        activeLayoutKey: `custom:${found.id}`,
        taskPos: found.taskPos || 'right',
        aiPos: found.aiPos || 'right',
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
        const summary = `外観:${styleName} / 課題:${posLabel[c.taskPos] || c.taskPos} / AI:${posLabel[c.aiPos] || c.aiPos} / 辞書:${posLabel[c.dictPos] || c.dictPos}`;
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

    // AI パネルの配置（left / right / bottom / hide）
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

    // 辞書カードの配置（left / right / view / hide）
    if (layoutConfig.dictPos === 'left' || layoutConfig.dictPos === 'right') {
        placeBox(rightDictBox, layoutConfig.dictPos, true);
    } else {
        placeBox(rightDictBox, 'hide', false);
    }

    // 左右ドックとリサイズハンドルの表示切替（子要素が1つ以上あれば表示）
    const resizerLeft = document.getElementById('resizerLeftDock');
    const resizerRight = document.getElementById('resizerRightDock');
    if (leftDock) {
        const hasLeft = Array.from(leftDock.children).some(el => !el.classList.contains('hidden'));
        leftDock.classList.toggle('hidden', !hasLeft);
        if (resizerLeft) resizerLeft.classList.toggle('hidden', !hasLeft);
    }
    if (rightDock) {
        if (rightDockAnimTimer) {
            clearTimeout(rightDockAnimTimer);
            rightDockAnimTimer = null;
        }
        rightDock.classList.remove('dock-slide-in', 'dock-slide-out');
        const hasRight = Array.from(rightDock.children).some(el => !el.classList.contains('hidden'));
        rightDock.classList.toggle('hidden', !hasRight);
        if (resizerRight) resizerRight.classList.toggle('hidden', !hasRight);
    }

    applySavedPanelSizes();
    updateMiniPreview();
}

// ===================================================================
// 各パネル境界のドラッグリサイズ制御（サイズ永続化＋ダブルクリックリセット）
// ===================================================================

function savePanelSizes() {
    try {
        localStorage.setItem(PANEL_SIZES_STORAGE_KEY, JSON.stringify(panelSizes));
    } catch (e) {}
}

function applySavedPanelSizes() {
    const sidebar = document.getElementById('desktopSidebar');
    const leftDock = document.getElementById('editorLeftDock');
    const rightDock = document.getElementById('editorRightDock');
    const consolePanel = document.getElementById('editorConsolePanel');
    const detailPanel = document.getElementById('detailPanel');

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
            min: 200,
            max: () => Math.min(540, Math.floor(window.innerWidth * 0.42)),
            calc: (startSize, startPos, clientPos) => startSize + (clientPos - startPos)
        },
        {
            handleId: 'resizerRightDock',
            targetId: 'editorRightDock',
            axis: 'x',
            key: 'rightDockWidth',
            min: 220,
            max: () => Math.min(560, Math.floor(window.innerWidth * 0.45)),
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
        top: '上エリア（お題バナーをドロップ）',
        left: '左エリア<br>(コード左側)',
        right: '右エリア<br>(コード右側)',
        bottom: '下コンソール（AIタブをドロップ可）',
        hide: '非表示トレイ（使わないパネルをここへ）'
    };

    const placements = { top: [], left: [], right: [], bottom: [], hide: [] };

    const pushChip = (zone, html) => {
        const key = placements[zone] ? zone : 'hide';
        placements[key].push(html);
    };

    pushChip(
        layoutConfig.taskPos,
        `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'task')" class="layout-draggable-chip px-2 py-1 rounded bg-blue-600/35 border border-blue-400/70 text-blue-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>🎯 課題</span></div>`
    );
    pushChip(
        layoutConfig.aiPos,
        `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'ai')" class="layout-draggable-chip px-2 py-1 rounded bg-indigo-600/35 border border-indigo-400/70 text-indigo-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>🤖 AI</span></div>`
    );
    pushChip(
        layoutConfig.dictPos === 'view' ? 'hide' : layoutConfig.dictPos,
        `<div draggable="true" ondragstart="handleLayoutDragStart(event, 'dict')" class="layout-draggable-chip px-2 py-1 rounded bg-emerald-600/30 border border-emerald-400/70 text-emerald-200 text-[9px] font-bold flex items-center justify-center gap-1 shadow-xs"><span>⠿</span><span>📖 辞書</span></div>`
    );

    Object.keys(zones).forEach(z => {
        const el = zones[z];
        if (!el) return;
        if (placements[z].length > 0) {
            el.innerHTML = placements[z].join('');
        } else {
            el.innerHTML = `<span class="zone-placeholder text-[8px] text-slate-500 my-auto pointer-events-none">${placeholders[z]}</span>`;
        }
    });
}

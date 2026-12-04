// ===================================================================
// エディタ表示設定・テーマ・設定カテゴリ切替・AI設定・D&Dレイアウト制御
// ===================================================================

let currentSettingsCategory = 'display';
let draggedLayoutPart = null;
const PANEL_SIZES_STORAGE_KEY = 'codelab_panel_sizes';
let panelSizes = {
    sidebarWidth: null,
    leftDockWidth: null,
    rightDockWidth: null,
    consoleHeight: null,
    detailPanelWidth: null
};
let isDesktopSidebarCollapsed = false;

/**
 * 設定画面のカテゴリ（'display': 画面設定 / 'ai': AI設定）を切り替える
 * プレビューは「画面設定」を開いているときのみ表示する
 */
function switchSettingsCategory(category) {
    currentSettingsCategory = category === 'ai' ? 'ai' : 'display';
    const isDisplay = currentSettingsCategory === 'display';

    const displayPanel = document.getElementById('settingsPanel-display');
    const aiPanel = document.getElementById('settingsPanel-ai');
    const previewCol = document.getElementById('settingsPreviewColumn');
    const mainCol = document.getElementById('settingsMainColumn');
    const btnDisplay = document.getElementById('settingsTabBtn-display');
    const btnAi = document.getElementById('settingsTabBtn-ai');

    if (displayPanel) displayPanel.classList.toggle('hidden', !isDisplay);
    if (aiPanel) aiPanel.classList.toggle('hidden', isDisplay);
    if (previewCol) previewCol.classList.toggle('hidden', !isDisplay);
    if (mainCol) {
        mainCol.className = isDisplay ? 'lg:col-span-7 space-y-4' : 'lg:col-span-12 space-y-4';
    }

    if (btnDisplay && btnAi) {
        const activeCls = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-white dark:bg-slate-700 text-brand-600 dark:text-white shadow-xs flex items-center gap-1.5 transition-all';
        const idleCls = 'px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 transition-all';
        btnDisplay.className = isDisplay ? activeCls : idleCls;
        btnAi.className = isDisplay ? idleCls : activeCls;
    }

    if (isDisplay) {
        updateMiniPreview();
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

function updateEditorFontSize() {
    const select = document.getElementById('settingFontSize');
    if (!select) return;
    editorPreferences.fontSize = select.value;
    applyEditorFontSize();
    try {
        localStorage.setItem('codelab_editor_pref', JSON.stringify(editorPreferences));
    } catch (e) {}
}

function applyEditorFontSize() {
    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor || !lineNumbers) return;

    ['small', 'medium', 'large', 'xlarge'].forEach(s => {
        editor.classList.remove(`editor-font-${s}`);
        lineNumbers.classList.remove(`editor-font-${s}`);
    });

    editor.classList.add(`editor-font-${editorPreferences.fontSize}`);
    lineNumbers.classList.add(`editor-font-${editorPreferences.fontSize}`);
}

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
    layoutConfig = { taskPos: 'right', aiPos: 'right', dictPos: 'right' };
    editorPreferences = { showLineNumbers: true, fontSize: 'medium' };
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
    if (document.getElementById('settingAiAutoHint')) document.getElementById('settingAiAutoHint').value = 'true';
    if (document.getElementById('settingAiDefaultLevel')) document.getElementById('settingAiDefaultLevel').value = '1';

    applyLayoutPreset('standard');
    applyLineNumberSetting();
    applyEditorFontSize();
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
            editorPreferences = JSON.parse(savedEditorPref);
            if (document.getElementById('settingShowLineNumbers')) {
                document.getElementById('settingShowLineNumbers').value = editorPreferences.showLineNumbers.toString();
            }
            if (document.getElementById('settingFontSize')) {
                document.getElementById('settingFontSize').value = editorPreferences.fontSize || 'medium';
            }
        }
        applyLineNumberSetting();
        applyEditorFontSize();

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
            layoutConfig = JSON.parse(savedLayout);
            syncLayoutSelectInputs();
        }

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

function toggleDetailPanel() {
    const rightDock = document.getElementById('editorRightDock');
    const resizerRight = document.getElementById('resizerRightDock');
    const panel = document.getElementById('detailPanel');
    const hasRightDockItems = rightDock && Array.from(rightDock.children).some(el => !el.classList.contains('hidden'));

    // デスクトップで右ドックを使用中のときは右ドックを開閉、それ以外はスライドインパネルを開閉
    if (hasRightDockItems && window.innerWidth >= 1024) {
        const willHide = !rightDock.classList.contains('hidden');
        rightDock.classList.toggle('hidden', willHide);
        if (resizerRight) resizerRight.classList.toggle('hidden', willHide);
        return;
    }
    isDetailOpen = !isDetailOpen;
    if (panel) panel.classList.toggle('translate-x-full', !isDetailOpen);
}

function syncLayoutSelectInputs() {
    if (document.getElementById('settingTaskPos')) {
        document.getElementById('settingTaskPos').value = layoutConfig.taskPos || 'right';
    }
    if (document.getElementById('settingAiPos')) {
        document.getElementById('settingAiPos').value = layoutConfig.aiPos || 'right';
    }
    if (document.getElementById('settingDictPos')) {
        document.getElementById('settingDictPos').value = layoutConfig.dictPos || 'right';
    }
}

function applyLayoutPreset(preset) {
    ['standard', 'inline', 'leftAi', 'separated'].forEach(p => {
        const el = document.getElementById(`presetLabel-${p}`);
        if (el) {
            el.className = (p === preset)
                ? 'border-2 border-brand-500 rounded-xl p-3 cursor-pointer bg-brand-50/50 dark:bg-brand-950/20 block relative transition-all'
                : 'border border-slate-300 dark:border-slate-700 rounded-xl p-3 cursor-pointer hover:border-brand-400 block relative transition-all';
        }
    });

    if (preset === 'standard') {
        layoutConfig = { taskPos: 'right', aiPos: 'right', dictPos: 'right' };
    } else if (preset === 'inline') {
        layoutConfig = { taskPos: 'top', aiPos: 'bottom', dictPos: 'right' };
    } else if (preset === 'leftAi') {
        layoutConfig = { taskPos: 'top', aiPos: 'left', dictPos: 'right' };
    } else if (preset === 'separated') {
        layoutConfig = { taskPos: 'top', aiPos: 'right', dictPos: 'view' };
    }
    syncLayoutSelectInputs();
    saveLayoutToStorage();
    renderDynamicLayout();
}

function updatePartPositions() {
    layoutConfig.taskPos = document.getElementById('settingTaskPos').value;
    layoutConfig.aiPos = document.getElementById('settingAiPos').value;
    layoutConfig.dictPos = document.getElementById('settingDictPos').value;

    saveLayoutToStorage();
    renderDynamicLayout();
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

    syncLayoutSelectInputs();
    saveLayoutToStorage();
    renderDynamicLayout();
}

/**
 * 実際のエディタ画面にレイアウト配置（上・左・右・下・非表示）を反映する
 */
function renderDynamicLayout() {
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

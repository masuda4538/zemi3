// ===================================================================
// 画面遷移・エディタイベント・アプリ起動時初期化
// ===================================================================

function getCurrentVisibleView() {
    if (!document.getElementById('view-tasks-container').classList.contains('hidden')) return 'tasks';
    if (!document.getElementById('view-projects-container').classList.contains('hidden')) return 'projects';
    if (!document.getElementById('view-dict-container').classList.contains('hidden')) return 'dict-view';
    if (!document.getElementById('view-editor-container').classList.contains('hidden')) {
        return activeMode === 'task' ? 'editor-task' : 'editor-free';
    }
    if (!document.getElementById('view-history-container').classList.contains('hidden')) return 'history';
    if (!document.getElementById('view-settings-container').classList.contains('hidden')) return 'settings';
    return 'tasks';
}

/**
 * 画面切替時にスライドインアニメーションを毎回滑らかに再生する
 */
function triggerViewSlideIn(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.classList.remove('view-slide-in');
    void el.offsetWidth;
    el.classList.add('view-slide-in');
}

function switchView(view, pushHistory = true) {
    if (typeof hideAutocomplete === 'function') hideAutocomplete();
    const currentVisible = getCurrentVisibleView();
    if (view !== 'editor-task' && view !== 'editor-free') {
        if (typeof exitEditorFullscreen === 'function') exitEditorFullscreen(true);
        if (typeof closeProblemPip === 'function') closeProblemPip();
        if (typeof closeAiChatModal === 'function') closeAiChatModal();
    }
    if (currentVisible !== view && typeof stopInteractiveSessionIfRunning === 'function') {
        stopInteractiveSessionIfRunning();
    }

    const isTourGuideNow = typeof isTourPracticeMode !== 'undefined' && isTourPracticeMode;
    if (currentVisible === 'editor-task' && lastWorkedTaskId && !isTourGuideNow) {
        const draftVal = document.getElementById('codeEditor').value;
        userTaskCodes[lastWorkedTaskId] = draftVal;
        try {
            localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes));
            localStorage.setItem('codelab_last_task', lastWorkedTaskId.toString());
        } catch (e) {}
        if (typeof sqliteSaveTaskProgress === 'function') {
            sqliteSaveTaskProgress(lastWorkedTaskId, { draftCode: draftVal });
        }
        if (typeof sqliteSaveSetting === 'function') {
            sqliteSaveSetting('codelab_last_task', lastWorkedTaskId.toString());
        }
    } else if (currentVisible === 'editor-free') {
        const proj = projectsData[currentProjectKey];
        if (proj && currentFileKey) {
            const content = document.getElementById('codeEditor').value;
            proj.files[currentFileKey] = content;
            invokeRust('save_project_file', {
                projectName: currentProjectKey,
                fileName: currentFileKey,
                content
            }).catch(() => {});
        }
    }

    if (pushHistory && currentVisible !== view) {
        navigationHistoryStack.push({
            view: currentVisible,
            taskId: lastWorkedTaskId,
            savedCode: document.getElementById('codeEditor').value,
            projectKey: currentProjectKey,
            fileKey: currentFileKey
        });
    }

    if (view === 'dict-view') {
        const peek = navigationHistoryStack[navigationHistoryStack.length - 1];
        const lastV = peek ? peek.view : 'tasks';
        const labelMap = {
            'tasks': '課題一覧へ戻る',
            'editor-task': `課題(${peek?.taskId || lastWorkedTaskId})へ戻る`,
            'editor-free': '制作エディタへ戻る',
            'projects': 'プロジェクト選択へ戻る',
            'history': '履歴へ戻る',
            'settings': '設定へ戻る'
        };
        document.getElementById('dictBackBtnLabel').innerText = labelMap[lastV] || '戻る';
    }

    ['tasks', 'projects', 'dict', 'editor', 'history', 'settings'].forEach(v => {
        document.getElementById(`view-${v}-container`).classList.add('hidden');
    });

    const taskCategoryNav = document.getElementById('taskCategoryNavSection');
    const dictCategoryNav = document.getElementById('dictCategoryNavSection');
    const fileTree = document.getElementById('fileTreeSection');
    const headerControls = document.getElementById('editorHeaderControls');
    const headerFileBtn = document.getElementById('headerFileBtn');
    const headerSearchArea = document.getElementById('headerSearchArea');
    const headerLangSelector = document.getElementById('headerLangSelector');
    const headerAiPanelBtn = document.getElementById('headerAiPanelBtn');
    const badge = document.getElementById('currentModeBadge');
    const projectBanner = document.getElementById('projectNavBanner');

    ['tasks', 'projects', 'history', 'dict', 'settings'].forEach(v => {
        const btn = document.getElementById(`nav-${v}`);
        if (btn) {
            const isTarget = (view === 'tasks' && v === 'tasks') ||
                (view === 'editor-task' && v === 'tasks') ||
                (view === 'projects' && v === 'projects') ||
                (view === 'editor-free' && v === 'projects') ||
                (view === 'dict-view' && v === 'dict') ||
                (view === v);
            btn.className = isTarget
                ? 'focus-ring w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-extrabold bg-brand-500 text-white shadow-xs transition-all'
                : 'focus-ring w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-all';
        }
    });

    if (view === 'tasks') {
        activeMode = 'task';
        document.getElementById('view-tasks-container').classList.remove('hidden');
        triggerViewSlideIn('view-tasks-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.remove('hidden');
        headerLangSelector.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        badge.classList.remove('hidden');
        taskCategoryNav.classList.remove('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        badge.innerText = '🎯 課題演習：問題選択';
        badge.className = 'hidden lg:inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-700/50';
        renderResumeTaskCard();
        renderTasks();
    } else if (view === 'projects') {
        activeMode = 'free';
        document.getElementById('view-projects-container').classList.remove('hidden');
        triggerViewSlideIn('view-projects-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerLangSelector.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        badge.classList.remove('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        badge.innerText = '📁 自由制作：プロジェクト';
        badge.className = 'hidden lg:inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60';
        renderProjectCards();
    } else if (view === 'dict-view') {
        activeMode = 'dict';
        document.getElementById('view-dict-container').classList.remove('hidden');
        triggerViewSlideIn('view-dict-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerLangSelector.classList.remove('hidden');
        headerAiPanelBtn.classList.add('hidden');
        badge.classList.remove('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.remove('hidden');
        fileTree.classList.add('hidden');
        badge.innerText = '📖 構文辞書：多言語カード';
        badge.className = 'hidden lg:inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60';
        renderDictCards();
    } else if (view === 'editor-task') {
        activeMode = 'task';
        document.getElementById('view-editor-container').classList.remove('hidden');
        triggerViewSlideIn('view-editor-container');
        headerControls.classList.remove('hidden');
        headerFileBtn.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerLangSelector.classList.add('hidden');
        headerAiPanelBtn.classList.remove('hidden');
        badge.classList.remove('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        projectBanner.classList.add('hidden');
        badge.innerText = '🎯 課題演習モード中';
        badge.className = 'hidden lg:inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-brand-50 dark:bg-brand-900/40 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-700/50';
        if (typeof updateAiHintUiLevel === 'function') updateAiHintUiLevel(currentAiHintLevel);
        if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    } else if (view === 'editor-free') {
        activeMode = 'free';
        document.getElementById('view-editor-container').classList.remove('hidden');
        triggerViewSlideIn('view-editor-container');
        headerControls.classList.remove('hidden');
        headerFileBtn.classList.remove('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerLangSelector.classList.remove('hidden');
        headerAiPanelBtn.classList.remove('hidden');
        badge.classList.remove('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.remove('hidden');
        projectBanner.classList.remove('hidden');
        badge.innerText = `📁 自由制作：${currentProjectKey}`;
        badge.className = 'hidden lg:inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60';
        renderFileTree();
        if (typeof renderFreeScenarioUi === 'function') renderFreeScenarioUi();
        if (typeof updateAiHintUiLevel === 'function') updateAiHintUiLevel(currentAiHintLevel);
        if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    } else if (view === 'history') {
        document.getElementById('view-history-container').classList.remove('hidden');
        triggerViewSlideIn('view-history-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerLangSelector.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        badge.classList.remove('hidden');
        badge.innerText = '📊 学習履歴・カルテ';
        badge.className = 'hidden lg:inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60';
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        if (typeof renderStudyHistory === 'function') renderStudyHistory();
    } else if (view === 'settings') {
        document.getElementById('view-settings-container').classList.remove('hidden');
        triggerViewSlideIn('view-settings-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerLangSelector.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        badge.classList.add('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        if (typeof switchSettingsCategory === 'function') switchSettingsCategory(currentSettingsCategory);
    }

    if (window.innerWidth < 768) {
        const sidebar = document.getElementById('desktopSidebar');
        const backdrop = document.getElementById('sidebarBackdrop');
        if (sidebar && !sidebar.classList.contains('-translate-x-full')) {
            sidebar.classList.add('-translate-x-full');
            if (backdrop) {
                backdrop.classList.add('opacity-0', 'pointer-events-none');
            }
        }
    }

    renderDynamicLayout();
    updateLineNumbers();
    if (window.lucide) lucide.createIcons();
}

function goBackFromDict() {
    if (navigationHistoryStack.length > 0) {
        const target = navigationHistoryStack.pop();
        if (target.view === 'editor-task' && target.taskId) {
            selectTask(target.taskId, false);
        } else if (target.view === 'editor-free') {
            currentProjectKey = target.projectKey;
            currentFileKey = target.fileKey;
            switchView('editor-free', false);
        } else {
            switchView(target.view || 'tasks', false);
        }
    } else {
        switchView('tasks', false);
    }
}

window.addEventListener('keydown', (e) => {
    // 1. 設定画面で全画面終了キーを記録中なら最優先でキャプチャ
    if (typeof captureFullscreenExitKey === 'function' && captureFullscreenExitKey(e)) {
        return;
    }

    // 2. 全画面集中モード中なら設定された任意キー（デフォルト Esc）で終了
    if (typeof isEditorFullscreen !== 'undefined' && isEditorFullscreen && typeof matchesFullscreenExitKey === 'function' && matchesFullscreenExitKey(e)) {
        if (e.key === 'Escape' && typeof isAutocompleteOpen === 'function' && isAutocompleteOpen()) {
            e.preventDefault();
            hideAutocomplete();
            return;
        }
        e.preventDefault();
        exitEditorFullscreen(true);
        return;
    }

    const activeTag = document.activeElement?.tagName.toLowerCase();
    const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

    if (e.key === 'Escape') {
        if (typeof isAutocompleteOpen === 'function' && isAutocompleteOpen()) {
            e.preventDefault();
            hideAutocomplete();
            return;
        }
        const aiChatModal = document.getElementById('aiChatModal');
        if (aiChatModal && !aiChatModal.classList.contains('hidden')) {
            e.preventDefault();
            closeAiChatModal();
            return;
        }
        const passedModal = document.getElementById('passedTaskChoiceModal');
        if (passedModal && !passedModal.classList.contains('hidden')) {
            e.preventDefault();
            closePassedTaskChoiceModal();
            return;
        }
        const promptModal = document.getElementById('promptReaderModal');
        if (promptModal && !promptModal.classList.contains('hidden')) {
            e.preventDefault();
            closePromptReaderModal();
            return;
        }
        const newProjModal = document.getElementById('newProjectModal');
        if (newProjModal && !newProjModal.classList.contains('hidden')) {
            e.preventDefault();
            closeNewProjectModal();
            return;
        }
        const current = getCurrentVisibleView();
        if (current === 'dict-view') {
            e.preventDefault();
            goBackFromDict();
        } else if (isDetailOpen) {
            toggleDetailPanel();
        }
        if (window.innerWidth < 768) {
            const sidebar = document.getElementById('desktopSidebar');
            if (sidebar && !sidebar.classList.contains('-translate-x-full')) {
                toggleSidebar();
            }
        }
    }

    if ((!isTyping && e.key === '/') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        const current = getCurrentVisibleView();
        if (current === 'dict-view') {
            e.preventDefault();
            document.getElementById('dictSearchInput')?.focus();
        } else if (current === 'tasks') {
            e.preventDefault();
            document.getElementById('taskSearchInput')?.focus();
        }
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
    }
});

// エディタ文字サイズ変更ショートカット（capture フェーズで確実に捕捉：JIS/US/テンキー/IME対応）
window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (typeof isRecordingFullscreenExitKey !== 'undefined' && isRecordingFullscreenExitKey) return;

    const current = getCurrentVisibleView();
    if (current !== 'editor-task' && current !== 'editor-free') return;

    const code = e.code || '';
    const key = e.key || '';
    const kc = e.keyCode || e.which || 0;

    // 拡大：Ctrl + '+' / Ctrl + ';'（JISの'+'キー・Shift有無問わず）/ Ctrl + '=' / テンキー'+'
    const isZoomIn =
        key === '+' ||
        key === '=' ||
        key === ';' ||
        code === 'Equal' ||
        code === 'NumpadAdd' ||
        code === 'Semicolon' ||
        kc === 187 ||
        kc === 107;

    // 縮小：Ctrl + '-' / テンキー'-'
    const isZoomOut =
        key === '-' ||
        key === '_' ||
        code === 'Minus' ||
        code === 'NumpadSubtract' ||
        kc === 189 ||
        kc === 109;

    // 標準へリセット：Ctrl + '0' / テンキー'0'
    const isZoomReset =
        key === '0' ||
        code === 'Digit0' ||
        code === 'Numpad0' ||
        kc === 48 ||
        kc === 96;

    if (isZoomIn && typeof adjustEditorFontSizeByStep === 'function') {
        e.preventDefault();
        e.stopPropagation();
        adjustEditorFontSizeByStep(1, true);
    } else if (isZoomOut && typeof adjustEditorFontSizeByStep === 'function') {
        e.preventDefault();
        e.stopPropagation();
        adjustEditorFontSizeByStep(-1, true);
    } else if (isZoomReset && typeof resetEditorFontSizeToDefault === 'function') {
        e.preventDefault();
        e.stopPropagation();
        resetEditorFontSizeToDefault(true);
    }
}, true);

// エディタ上での Ctrl + マウスホイールでも文字サイズを直感的に変更可能にする
window.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const current = getCurrentVisibleView();
    if (current !== 'editor-task' && current !== 'editor-free') return;
    const editorCard = document.getElementById('editorMainCard');
    if (!editorCard || !editorCard.contains(e.target)) return;

    e.preventDefault();
    if (typeof adjustEditorFontSizeByStep === 'function') {
        adjustEditorFontSizeByStep(e.deltaY < 0 ? 1 : -1, true);
    }
}, { passive: false });

function setupEditorEvents() {
    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor || !lineNumbers) return;

    editor.addEventListener('input', () => {
        const isTourGuideNow = typeof isTourPracticeMode !== 'undefined' && isTourPracticeMode;
        if (activeMode === 'task' && lastWorkedTaskId && !isTourGuideNow) {
            userTaskCodes[lastWorkedTaskId] = editor.value;
            if (typeof scheduleTaskDraftSqliteSave === 'function') {
                scheduleTaskDraftSqliteSave(lastWorkedTaskId, editor.value);
            }
        } else if (activeMode === 'free' && projectsData[currentProjectKey] && currentFileKey) {
            projectsData[currentProjectKey].files[currentFileKey] = editor.value;
            if (typeof scheduleProjectFileSave === 'function') {
                scheduleProjectFileSave();
            }
        }
        updateLineNumbers();
        scheduleSyntaxCheck();
        if (typeof updateAutocompleteForEditor === 'function') {
            updateAutocompleteForEditor(editor, false);
        }
    });

    editor.addEventListener('scroll', () => {
        if (typeof syncEditorScroll === 'function') {
            syncEditorScroll();
        } else {
            lineNumbers.scrollTop = editor.scrollTop;
        }
        if (typeof hideAutocomplete === 'function') hideAutocomplete();
    });

    editor.addEventListener('blur', () => {
        if (typeof hideAutocomplete === 'function') hideAutocomplete();
    });

    editor.addEventListener('click', () => {
        if (typeof hideAutocomplete === 'function') hideAutocomplete();
    });

    editor.addEventListener('keydown', (e) => {
        // 補完ポップアップのキー操作（↑↓ / Tab / Enter / Esc / Ctrl+Space）を優先処理
        if (typeof handleAutocompleteKeydown === 'function' && handleAutocompleteKeydown(e, editor)) {
            return;
        }
        if (e.key === 'Tab') {
            e.preventDefault();
            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            editor.setRangeText('    ', start, end, 'end');
            updateLineNumbers();
            scheduleSyntaxCheck();
            if (activeMode === 'free' && typeof scheduleProjectFileSave === 'function') {
                scheduleProjectFileSave();
            }
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            if (typeof hideAutocomplete === 'function') hideAutocomplete();
            runCode();
        }
    });
}

window.onload = () => {
    loadSavedPreferences();
    if (typeof loadCustomTasksFromStorage === 'function') loadCustomTasksFromStorage();
    if (typeof loadStudyHistory === 'function') loadStudyHistory();
    if (typeof loadDictionaryFavorites === 'function') loadDictionaryFavorites();
    setupEditorEvents();
    if (typeof initPanelResizers === 'function') initPanelResizers();
    if (typeof initProblemPipInteractions === 'function') initProblemPipInteractions();
    if (typeof renderAiChatMessages === 'function') renderAiChatMessages();

    // 他のアプリや他ウィンドウへ切り替えた際に問題 PiP を自動で閉じる
    window.addEventListener('blur', () => {
        if (typeof closeProblemPip === 'function') closeProblemPip();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && typeof closeProblemPip === 'function') closeProblemPip();
    });
    window.addEventListener('pagehide', () => {
        if (typeof closeProblemPip === 'function') closeProblemPip();
    });
    ensureAiStatusUi();
    ensureAiHintControls();
    if (window.lucide) lucide.createIcons();

    // 共通基盤アチーブ（初回起動・累計起動回数）
    unlockAppAchievement('first-open');
    addAppAchievementProgress('open-10', 1);

    if (typeof loadProjectsFromDisk === 'function') {
        loadProjectsFromDisk().then(() => {
            if (getCurrentVisibleView() === 'projects') {
                renderProjectCards();
            }
        });
    }
    if (typeof loadProblemsFromDisk === 'function') {
        loadProblemsFromDisk();
    }
    if (typeof initProgrammingSqliteStorage === 'function') {
        initProgrammingSqliteStorage();
    }

    switchView('tasks');
    renderSideDictCards();
    renderDynamicLayout();
    updateLineNumbers();

    // Ollama 稼働チェック（起動時 + 15秒ごと）＆専用フォルダの GGUF モデル状態同期
    if (typeof refreshLocalGgufModels === 'function') {
        refreshLocalGgufModels(false).then(() => checkAiConnectionStatus(false));
    } else {
        checkAiConnectionStatus(false);
    }
    setInterval(() => checkAiConnectionStatus(false), 15000);

    // オンライン回復時に保留中の学習記録キューを自動再送（AC-07）
    window.addEventListener('online', () => {
        if (typeof syncPendingStudyLogs === 'function') syncPendingStudyLogs(false);
        checkAiConnectionStatus(false);
    });
    if (typeof syncPendingStudyLogs === 'function') {
        setTimeout(() => syncPendingStudyLogs(false), 1500);
    }

    try {
        const tourDone = localStorage.getItem('codelab_tour_done');
        if (!tourDone) {
            setTimeout(startTour, 400);
        }
    } catch (e) {}
};
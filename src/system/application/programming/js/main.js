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

function switchView(view, pushHistory = true, forceLeave = false) {
    if (typeof hideAutocomplete === 'function') hideAutocomplete();
    const currentVisible = getCurrentVisibleView();
    if (
        currentVisible !== view &&
        !forceLeave &&
        typeof isAnyAiExecutionRunning === 'function' &&
        isAnyAiExecutionRunning()
    ) {
        if (typeof openAiLeaveConfirmModal === 'function') {
            openAiLeaveConfirmModal(() => switchView(view, pushHistory, true));
        }
        return;
    }
    if (view !== 'editor-task' && view !== 'editor-free') {
        if (typeof exitEditorFullscreen === 'function') exitEditorFullscreen(true);
        if (typeof closeProblemPip === 'function') closeProblemPip();
        if (typeof closeAiChatModal === 'function') closeAiChatModal();
    }
    if (view !== 'tasks' && typeof closeTaskDetailDrawer === 'function') {
        closeTaskDetailDrawer();
    }
    if (view !== 'projects' && typeof closeProjectDetailDrawer === 'function') {
        closeProjectDetailDrawer();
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
        const snap = captureCurrentNavSnapshot();
        navigationHistoryStack.push({
            view: currentVisible,
            taskId: lastWorkedTaskId,
            savedCode: document.getElementById('codeEditor').value,
            projectKey: currentProjectKey,
            fileKey: currentFileKey
        });
        recordNavHistoryStep(snap);
    }
    window.currentMainView = view;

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
    const headerAiPanelBtn = document.getElementById('headerAiPanelBtn');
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
                ? 'focus-ring w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 transition-colors'
                : 'focus-ring w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 transition-colors';
        }
    });

    if (view === 'tasks') {
        activeMode = 'task';
        document.getElementById('view-tasks-container').classList.remove('hidden');
        triggerViewSlideIn('view-tasks-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.remove('hidden');
        headerAiPanelBtn.classList.add('hidden');
        taskCategoryNav.classList.remove('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        renderResumeTaskCard();
        renderTasks();
    } else if (view === 'projects') {
        activeMode = 'free';
        document.getElementById('view-projects-container').classList.remove('hidden');
        triggerViewSlideIn('view-projects-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        renderProjectCards();
    } else if (view === 'dict-view') {
        activeMode = 'dict';
        document.getElementById('view-dict-container').classList.remove('hidden');
        triggerViewSlideIn('view-dict-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.remove('hidden');
        fileTree.classList.add('hidden');
        renderDictCards();
    } else if (view === 'editor-task') {
        activeMode = 'task';
        document.getElementById('view-editor-container').classList.remove('hidden');
        triggerViewSlideIn('view-editor-container');
        headerControls.classList.remove('hidden');
        headerFileBtn.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerAiPanelBtn.classList.remove('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        projectBanner.classList.add('hidden');
        if (typeof updateAiHintUiLevel === 'function') updateAiHintUiLevel(currentAiHintLevel);
        if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    } else if (view === 'editor-free') {
        activeMode = 'free';
        document.getElementById('view-editor-container').classList.remove('hidden');
        triggerViewSlideIn('view-editor-container');
        headerControls.classList.remove('hidden');
        headerFileBtn.classList.remove('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerAiPanelBtn.classList.remove('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.remove('hidden');
        projectBanner.classList.remove('hidden');
        renderFileTree();
        if (typeof renderFreeScenarioUi === 'function') renderFreeScenarioUi();
        if (typeof updateAiHintUiLevel === 'function') updateAiHintUiLevel(currentAiHintLevel);
        if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    } else if (view === 'history') {
        document.getElementById('view-history-container').classList.remove('hidden');
        triggerViewSlideIn('view-history-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
        taskCategoryNav.classList.add('hidden');
        dictCategoryNav.classList.add('hidden');
        fileTree.classList.add('hidden');
        if (typeof resetHistoryCalendarSelection === 'function') resetHistoryCalendarSelection();
        if (typeof renderStudyHistory === 'function') renderStudyHistory();
    } else if (view === 'settings') {
        document.getElementById('view-settings-container').classList.remove('hidden');
        triggerViewSlideIn('view-settings-container');
        headerControls.classList.add('hidden');
        if (headerSearchArea) headerSearchArea.classList.add('hidden');
        headerAiPanelBtn.classList.add('hidden');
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

window.addEventListener('beforeunload', (e) => {
    if (typeof isAnyAiExecutionRunning === 'function' && isAnyAiExecutionRunning()) {
        e.preventDefault();
        e.returnValue = '';
    }
});

/**
 * 現在のビューに合わせてヘッダーのモードバッジ表示を最新ロケールで再描画する
 */
function updateHeaderModeBadge(view = window.currentMainView) {
    const badge = document.getElementById('currentModeBadge');
    if (!badge || !view) return;
    if (view === 'tasks') badge.innerHTML = tHtml('header.badgeTasks');
    else if (view === 'projects') badge.innerHTML = tHtml('header.badgeProjects');
    else if (view === 'dict-view') badge.innerHTML = tHtml('header.badgeDict');
    else if (view === 'editor-task') badge.innerHTML = tHtml('header.badgeEditorTask');
    else if (view === 'editor-free') badge.innerHTML = tHtml('header.badgeEditorFree', { project: currentProjectKey });
    else if (view === 'history') badge.innerHTML = tHtml('header.badgeHistory');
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
    // 1. 設定画面でショートカットまたは全画面終了キーを記録中なら最優先でキャプチャ
    if (typeof captureCustomShortcutKey === 'function' && captureCustomShortcutKey(e)) {
        return;
    }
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

    const matchedClose = typeof matchesShortcut === 'function'
        ? matchesShortcut('closePanel', e)
        : (e.key === 'Escape');
    if (matchedClose) {
        if (typeof isAutocompleteOpen === 'function' && isAutocompleteOpen()) {
            e.preventDefault();
            hideAutocomplete();
            return;
        }
        const taskDrawer = document.getElementById('taskDetailDrawerOverlay');
        if (taskDrawer && !taskDrawer.classList.contains('hidden')) {
            e.preventDefault();
            closeTaskDetailDrawer();
            return;
        }
        const projectDrawer = document.getElementById('projectDetailDrawerOverlay');
        if (projectDrawer && !projectDrawer.classList.contains('hidden')) {
            e.preventDefault();
            closeProjectDetailDrawer();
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
        } else if (current === 'history' && typeof selectedHistoryDateKey !== 'undefined' && selectedHistoryDateKey && typeof clearHistoryCalendarSelection === 'function') {
            e.preventDefault();
            clearHistoryCalendarSelection();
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

    const matchedSearch = (!isTyping && e.key === '/')
        || (typeof matchesShortcut === 'function'
            ? matchesShortcut('search', e)
            : ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'));
    if (matchedSearch) {
        const current = getCurrentVisibleView();
        if (current === 'dict-view') {
            e.preventDefault();
            document.getElementById('dictSearchInput')?.focus();
        } else if (current === 'tasks') {
            e.preventDefault();
            document.getElementById('taskSearchInput')?.focus();
        }
    }

    const matchedSidebar = typeof matchesShortcut === 'function'
        ? matchesShortcut('toggleSidebar', e)
        : ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b');
    if (matchedSidebar) {
        e.preventDefault();
        toggleSidebar();
    }
});

// ショートカット録音キャプチャ & エディタ文字サイズ変更ショートカット（capture フェーズで確実に捕捉）
window.addEventListener('keydown', (e) => {
    if (typeof captureCustomShortcutKey === 'function' && captureCustomShortcutKey(e)) {
        return;
    }
    if (typeof isShortcutRecordingActive === 'function' && isShortcutRecordingActive()) return;

    const current = getCurrentVisibleView();
    if (current !== 'editor-task' && current !== 'editor-free') return;

    const isZoomIn = typeof matchesShortcut === 'function' && matchesShortcut('fontSizeUp', e);
    const isZoomOut = typeof matchesShortcut === 'function' && matchesShortcut('fontSizeDown', e);
    const isZoomReset = typeof matchesShortcut === 'function' && matchesShortcut('fontSizeReset', e);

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

// ===================================================================
// タッチパッド 2本指横スワイプ（戻る／進む：最大5回分記録）
// ===================================================================

const MAX_NAV_HISTORY_STEPS = 5;
const swipeBackStack = [];
const swipeForwardStack = [];
let navSwipeToastTimer = null;
let swipeAccumX = 0;
let swipeResetTimer = null;
let lastSwipeTriggerAt = 0;

function captureCurrentNavSnapshot() {
    return {
        view: getCurrentVisibleView(),
        taskId: lastWorkedTaskId,
        projectKey: currentProjectKey,
        fileKey: currentFileKey,
        historyDateKey: (typeof selectedHistoryDateKey !== 'undefined') ? selectedHistoryDateKey : null
    };
}

function isSameNavSnapshot(a, b) {
    if (!a || !b) return false;
    return a.view === b.view
        && a.taskId === b.taskId
        && a.projectKey === b.projectKey
        && a.fileKey === b.fileKey
        && (a.historyDateKey || null) === (b.historyDateKey || null);
}

function syncNavHistoryButtons() {
    const backBtn = document.getElementById('btnNavBack');
    const fwdBtn = document.getElementById('btnNavForward');
    if (backBtn) backBtn.disabled = swipeBackStack.length === 0;
    if (fwdBtn) fwdBtn.disabled = swipeForwardStack.length === 0;
}

/**
 * 画面遷移前のスナップショットを戻る履歴へ積む（最大5回分・新規遷移で進む履歴はクリア）
 */
function recordNavHistoryStep(snapshot = null) {
    const snap = snapshot || captureCurrentNavSnapshot();
    const top = swipeBackStack[swipeBackStack.length - 1];
    if (isSameNavSnapshot(top, snap)) return;
    swipeBackStack.push(snap);
    while (swipeBackStack.length > MAX_NAV_HISTORY_STEPS) {
        swipeBackStack.shift();
    }
    swipeForwardStack.length = 0;
    syncNavHistoryButtons();
}

function showNavSwipeToast(text) {
    let toast = document.getElementById('navSwipeToast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'navSwipeToast';
        toast.className = 'hidden fixed bottom-5 left-1/2 -translate-x-1/2 z-[95] px-3.5 py-2 rounded-xl bg-slate-900/92 text-slate-100 border border-slate-700 text-xs font-bold shadow-xl pointer-events-none';
        document.body.appendChild(toast);
    }
    toast.innerText = text;
    toast.classList.remove('hidden', 'anim-pop-in');
    void toast.offsetWidth;
    toast.classList.add('anim-pop-in');
    if (navSwipeToastTimer) clearTimeout(navSwipeToastTimer);
    navSwipeToastTimer = setTimeout(() => {
        toast.classList.add('hidden');
        navSwipeToastTimer = null;
    }, 1050);
}

async function restoreNavSnapshot(snap) {
    if (!snap || !snap.view) return;
    if (snap.view === 'editor-task') {
        const targetId = snap.taskId || lastWorkedTaskId || 1;
        if (typeof selectTask === 'function' && (getCurrentVisibleView() !== 'editor-task' || lastWorkedTaskId !== targetId)) {
            selectTask(targetId, false);
        } else {
            switchView('editor-task', false, true);
        }
        return;
    }
    if (snap.view === 'editor-free') {
        const projKey = snap.projectKey || currentProjectKey;
        const fKey = snap.fileKey || currentFileKey;
        if (projKey && typeof projectsData !== 'undefined' && projectsData[projKey]) {
            if (typeof openProject === 'function' && (getCurrentVisibleView() !== 'editor-free' || currentProjectKey !== projKey)) {
                await openProject(projKey, false);
            } else {
                switchView('editor-free', false, true);
            }
            if (fKey && projectsData[projKey]?.files?.[fKey] !== undefined && typeof selectFile === 'function') {
                await selectFile(fKey);
            }
        } else {
            switchView('projects', false, true);
        }
        return;
    }
    if (snap.view === 'history') {
        switchView('history', false, true);
        if (typeof selectedHistoryDateKey !== 'undefined') {
            selectedHistoryDateKey = snap.historyDateKey || null;
            if (typeof renderStudyHistory === 'function') renderStudyHistory();
        }
        return;
    }
    switchView(snap.view, false, true);
}

/**
 * 2本指左スワイプ：1つ前の画面へ戻る（最大5回分）
 */
function navigateSwipeBack(forceLeave = false) {
    if (swipeBackStack.length === 0) return;
    if (!forceLeave && typeof isAnyAiExecutionRunning === 'function' && isAnyAiExecutionRunning()) {
        if (typeof openAiLeaveConfirmModal === 'function') {
            openAiLeaveConfirmModal(() => navigateSwipeBack(true));
        }
        return;
    }
    const currentSnap = captureCurrentNavSnapshot();
    const target = swipeBackStack.pop();
    swipeForwardStack.push(currentSnap);
    while (swipeForwardStack.length > MAX_NAV_HISTORY_STEPS) {
        swipeForwardStack.shift();
    }
    restoreNavSnapshot(target);
    syncNavHistoryButtons();
    showNavSwipeToast(t('settings.navSwipeBack'));
}

/**
 * 2本指右スワイプ：戻る前の画面へ進む（最大5回分）
 */
function navigateSwipeForward(forceLeave = false) {
    if (swipeForwardStack.length === 0) return;
    if (!forceLeave && typeof isAnyAiExecutionRunning === 'function' && isAnyAiExecutionRunning()) {
        if (typeof openAiLeaveConfirmModal === 'function') {
            openAiLeaveConfirmModal(() => navigateSwipeForward(true));
        }
        return;
    }
    const currentSnap = captureCurrentNavSnapshot();
    const target = swipeForwardStack.pop();
    swipeBackStack.push(currentSnap);
    while (swipeBackStack.length > MAX_NAV_HISTORY_STEPS) {
        swipeBackStack.shift();
    }
    restoreNavSnapshot(target);
    syncNavHistoryButtons();
    showNavSwipeToast(t('settings.navSwipeForward'));
}

/**
 * イベント発生元から祖先を辿り、進行方向にまだ横スクロール可能な要素があるかを判定する
 */
function hasHorizontalScrollRoom(targetEl, deltaX) {
    let el = targetEl instanceof Element ? targetEl : null;
    while (el && el !== document.body && el !== document.documentElement) {
        if (el.scrollWidth > el.clientWidth + 2) {
            const style = window.getComputedStyle(el);
            const ox = style.overflowX;
            if (ox === 'auto' || ox === 'scroll') {
                if (deltaX > 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2) {
                    return true;
                }
                if (deltaX < 0 && el.scrollLeft > 2) {
                    return true;
                }
            }
        }
        el = el.parentElement;
    }
    return false;
}

/**
 * イベント発生元から最も近い縦スクロール可能な親コンテナ（ビュー本体など）を返す
 */
function findNearestVerticalScrollContainer(startEl) {
    let el = startEl instanceof Element ? startEl : null;
    while (el && el !== document.body && el !== document.documentElement) {
        if (el.scrollHeight > el.clientHeight + 1) {
            const oy = window.getComputedStyle(el).overflowY;
            if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') {
                return el;
            }
        }
        el = el.parentElement;
    }
    return null;
}

// ネイティブスクロールが動かなかった場合のみ滑らか補間するフォールバック
const cardSmoothScrollState = new WeakMap();

function cancelSmoothScrollFallback(container) {
    const st = container ? cardSmoothScrollState.get(container) : null;
    if (st && st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = null;
    }
}

function queueSmoothScrollFallback(container, deltaY) {
    if (!container || !deltaY) return;
    let st = cardSmoothScrollState.get(container);
    if (!st) {
        st = { target: container.scrollTop, rafId: null };
        cardSmoothScrollState.set(container, st);
    }
    const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
    if (!st.rafId) {
        st.target = container.scrollTop;
    }
    st.target = Math.max(0, Math.min(maxTop, st.target + deltaY));
    if (st.rafId) return;

    const step = () => {
        const diff = st.target - container.scrollTop;
        if (Math.abs(diff) < 0.6) {
            container.scrollTop = st.target;
            st.rafId = null;
            return;
        }
        container.scrollTop += diff * 0.24;
        st.rafId = requestAnimationFrame(step);
    };
    st.rafId = requestAnimationFrame(step);
}

// エディタ上の Ctrl+ホイール文字サイズ変更 ＆ カード上縦スクロール保護 ＆ タッチパッド2本指横スワイプ（戻る／進む）
window.addEventListener('wheel', (e) => {
    // 1. Ctrl+ホイールでのエディタ文字サイズ変更
    if (e.ctrlKey || e.metaKey) {
        const current = getCurrentVisibleView();
        if (current !== 'editor-task' && current !== 'editor-free') return;
        const editorCard = document.getElementById('editorMainCard');
        if (!editorCard || !editorCard.contains(e.target)) return;

        e.preventDefault();
        if (typeof adjustEditorFontSizeByStep === 'function') {
            adjustEditorFontSizeByStep(e.deltaY < 0 ? 1 : -1, true);
        }
        return;
    }

    const absX = Math.abs(e.deltaX);
    const absY = Math.abs(e.deltaY);

    // 2. 縦方向のホイール／タッチパッドスライド時：ネイティブの滑らかスクロールを優先し、動かなかった場合のみ滑らか補間で救済
    if (absY > 0 && absY >= absX) {
        swipeAccumX = 0;
        if (typeof hideTaskHoverPreview === 'function') {
            hideTaskHoverPreview(240);
        }
        const targetEl = e.target instanceof Element ? e.target : null;
        const cardEl = targetEl ? targetEl.closest('.task-card-item') : null;
        if (cardEl) {
            const scrollContainer = findNearestVerticalScrollContainer(cardEl.parentElement);
            if (scrollContainer) {
                const dy = e.deltaMode === 1
                    ? e.deltaY * 16
                    : (e.deltaMode === 2 ? e.deltaY * scrollContainer.clientHeight : e.deltaY);
                const beforeTop = scrollContainer.scrollTop;
                const maxTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
                const canScroll = (dy > 0 && beforeTop < maxTop - 1) || (dy < 0 && beforeTop > 1);
                if (canScroll) {
                    requestAnimationFrame(() => {
                        if (Math.abs(scrollContainer.scrollTop - beforeTop) < 0.5) {
                            queueSmoothScrollFallback(scrollContainer, dy);
                        } else {
                            cancelSmoothScrollFallback(scrollContainer);
                        }
                    });
                }
            }
        }
        return;
    }

    // 3. タッチパッド 2本指横スワイプ検知（左スライド＝戻る / 右スライド＝進む）
    if (absX < 4 || absX <= absY * 1.35) return;
    if (hasHorizontalScrollRoom(e.target, e.deltaX)) {
        swipeAccumX = 0;
        return;
    }

    const now = Date.now();
    if (now - lastSwipeTriggerAt < 480) return;

    // 逆方向に切り替わったら累積値をリセット
    if ((swipeAccumX > 0 && e.deltaX < 0) || (swipeAccumX < 0 && e.deltaX > 0)) {
        swipeAccumX = 0;
    }
    swipeAccumX += e.deltaX;

    if (swipeResetTimer) clearTimeout(swipeResetTimer);
    swipeResetTimer = setTimeout(() => {
        swipeAccumX = 0;
        swipeResetTimer = null;
    }, 180);

    const SWIPE_THRESHOLD = 95;
    if (swipeAccumX <= -SWIPE_THRESHOLD) {
        swipeAccumX = 0;
        lastSwipeTriggerAt = now;
        if (swipeBackStack.length > 0) {
            e.preventDefault();
            navigateSwipeBack();
        }
    } else if (swipeAccumX >= SWIPE_THRESHOLD) {
        swipeAccumX = 0;
        lastSwipeTriggerAt = now;
        if (swipeForwardStack.length > 0) {
            e.preventDefault();
            navigateSwipeForward();
        }
    }
}, { passive: false });

// ===================================================================
// エディタ限定 Undo (Ctrl+Z) / Redo (Ctrl+Y)：問題・ファイルごとに最大50回記録
// ===================================================================

const MAX_EDITOR_UNDO_STEPS = 50;
const editorHistoryByTarget = Object.create(null);

function getCurrentEditorHistoryKey() {
    if (typeof isTourPracticeMode !== 'undefined' && isTourPracticeMode) {
        return 'tour:practice';
    }
    if (activeMode === 'free') {
        return `free:${currentProjectKey || 'default'}:${currentFileKey || 'main.py'}`;
    }
    return `task:${lastWorkedTaskId || 1}`;
}

function getOrCreateEditorHistoryState(key, fallbackValue = '') {
    if (!editorHistoryByTarget[key]) {
        const val = String(fallbackValue ?? '');
        editorHistoryByTarget[key] = {
            undoStack: [],
            redoStack: [],
            current: { value: val, start: val.length, end: val.length },
            pendingStartSnapshot: null,
            debounceTimer: null
        };
    }
    return editorHistoryByTarget[key];
}

/**
 * 問題やファイルを開いた際に、その問題専用の Undo/Redo 履歴を同期・初期化する
 * （別問題へ移動して戻ってきた場合も既存の最大50回分履歴を保持する）
 */
function syncEditorHistoryOnTargetLoad(key, value) {
    const targetKey = key || getCurrentEditorHistoryKey();
    const val = String(value ?? '');
    const existing = editorHistoryByTarget[targetKey];
    if (!existing) {
        getOrCreateEditorHistoryState(targetKey, val);
        return;
    }
    if (existing.debounceTimer) {
        clearTimeout(existing.debounceTimer);
        existing.debounceTimer = null;
        existing.pendingStartSnapshot = null;
    }
    if (!existing.current || existing.current.value !== val) {
        if (existing.current) {
            existing.undoStack.push(existing.current);
            while (existing.undoStack.length > MAX_EDITOR_UNDO_STEPS) {
                existing.undoStack.shift();
            }
        }
        existing.current = { value: val, start: val.length, end: val.length };
        existing.redoStack = [];
    }
}

function readEditorSnapshotFromDom(editor) {
    const val = editor ? String(editor.value ?? '') : '';
    const start = editor ? (editor.selectionStart ?? val.length) : val.length;
    const end = editor ? (editor.selectionEnd ?? start) : start;
    return { value: val, start, end };
}

/**
 * 現在のエディタ状態を問題別 Undo スタックへ確定記録する（最大50回）
 */
function commitEditorHistorySnapshot(immediate = true) {
    const editor = document.getElementById('codeEditor');
    if (!editor) return;
    const key = getCurrentEditorHistoryKey();
    const state = getOrCreateEditorHistoryState(key, editor.value);

    if (state.debounceTimer) {
        clearTimeout(state.debounceTimer);
        state.debounceTimer = null;
    }

    const nextSnap = readEditorSnapshotFromDom(editor);
    const baseSnap = state.pendingStartSnapshot || state.current;
    state.pendingStartSnapshot = null;

    if (baseSnap && baseSnap.value === nextSnap.value) {
        state.current = nextSnap;
        return;
    }
    if (baseSnap) {
        state.undoStack.push(baseSnap);
        while (state.undoStack.length > MAX_EDITOR_UNDO_STEPS) {
            state.undoStack.shift();
        }
    }
    state.current = nextSnap;
    state.redoStack = [];
}

/**
 * タイピング中の連続入力を自然な単位（320ms）でまとめて履歴へ記録する
 */
function scheduleEditorHistorySnapshot(inputType = '') {
    const editor = document.getElementById('codeEditor');
    if (!editor) return;
    const key = getCurrentEditorHistoryKey();
    const state = getOrCreateEditorHistoryState(key, editor.value);

    // 改行・貼り付け・切り取り時は即座に1ステップとして確定
    const isBoundaryEdit = inputType === 'insertLineBreak'
        || inputType === 'insertFromPaste'
        || inputType === 'deleteByCut';
    if (isBoundaryEdit) {
        commitEditorHistorySnapshot(true);
        return;
    }

    if (!state.pendingStartSnapshot) {
        state.pendingStartSnapshot = state.current || readEditorSnapshotFromDom(editor);
    }
    if (state.debounceTimer) clearTimeout(state.debounceTimer);
    state.debounceTimer = setTimeout(() => {
        commitEditorHistorySnapshot(true);
    }, 320);
}

function applyEditorHistoryState(editor, snap) {
    if (!editor || !snap) return;
    editor.value = snap.value;
    try {
        editor.setSelectionRange(snap.start, snap.end);
    } catch (e) {}

    const isTourGuideNow = typeof isTourPracticeMode !== 'undefined' && isTourPracticeMode;
    if (activeMode === 'task' && lastWorkedTaskId && !isTourGuideNow) {
        userTaskCodes[lastWorkedTaskId] = snap.value;
        if (typeof scheduleTaskDraftSqliteSave === 'function') {
            scheduleTaskDraftSqliteSave(lastWorkedTaskId, snap.value);
        }
    } else if (activeMode === 'free' && projectsData[currentProjectKey] && currentFileKey) {
        projectsData[currentProjectKey].files[currentFileKey] = snap.value;
        if (typeof scheduleProjectFileSave === 'function') {
            scheduleProjectFileSave();
        }
    }
    updateLineNumbers();
    scheduleSyntaxCheck();
    if (typeof hideAutocomplete === 'function') hideAutocomplete();
}

/**
 * エディタ限定 Undo（Ctrl+Z）：現在の問題の履歴を1つ前へ戻す
 */
function performEditorUndo() {
    const editor = document.getElementById('codeEditor');
    if (!editor) return;
    const key = getCurrentEditorHistoryKey();
    const state = getOrCreateEditorHistoryState(key, editor.value);

    // 未確定のタイピング途中があれば先に確定してから戻す
    if (state.debounceTimer || (state.current && state.current.value !== editor.value)) {
        commitEditorHistorySnapshot(true);
    }
    if (state.undoStack.length === 0) return;

    if (state.current) {
        state.redoStack.push(state.current);
        while (state.redoStack.length > MAX_EDITOR_UNDO_STEPS) {
            state.redoStack.shift();
        }
    }
    const prev = state.undoStack.pop();
    state.current = prev;
    applyEditorHistoryState(editor, prev);
}

/**
 * エディタ限定 Redo（Ctrl+Y）：現在の問題の履歴を1つやり直す
 */
function performEditorRedo() {
    const editor = document.getElementById('codeEditor');
    if (!editor) return;
    const key = getCurrentEditorHistoryKey();
    const state = getOrCreateEditorHistoryState(key, editor.value);

    if (state.debounceTimer) {
        commitEditorHistorySnapshot(true);
    }
    if (state.redoStack.length === 0) return;

    if (state.current) {
        state.undoStack.push(state.current);
        while (state.undoStack.length > MAX_EDITOR_UNDO_STEPS) {
            state.undoStack.shift();
        }
    }
    const next = state.redoStack.pop();
    state.current = next;
    applyEditorHistoryState(editor, next);
}

function setupEditorEvents() {
    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor || !lineNumbers) return;

    editor.addEventListener('input', (ev) => {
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
        scheduleEditorHistorySnapshot(ev?.inputType || '');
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
        // エディタ限定 Undo (Ctrl+Z) / Redo (Ctrl+Y)（問題ごとに最大50回記録）
        const matchedUndo = typeof matchesShortcut === 'function'
            ? matchesShortcut('editorUndo', e)
            : ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z');
        if (matchedUndo) {
            e.preventDefault();
            performEditorUndo();
            return;
        }
        const matchedRedo = typeof matchesShortcut === 'function'
            ? matchesShortcut('editorRedo', e)
            : ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'y');
        if (matchedRedo) {
            e.preventDefault();
            performEditorRedo();
            return;
        }

        // コメントアウト切替（既定: Ctrl+/）
        const matchedComment = typeof matchesShortcut === 'function'
            ? matchesShortcut('toggleComment', e)
            : ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === '/');
        if (matchedComment) {
            e.preventDefault();
            toggleEditorLineComment(editor);
            return;
        }

        // 補完ポップアップのキー操作（↑↓ / Tab / Enter / Esc / Ctrl+Space）を優先処理
        if (typeof handleAutocompleteKeydown === 'function' && handleAutocompleteKeydown(e, editor)) {
            return;
        }

        // Shift+Tab（逆インデント）／ Tab（字下げ）
        if (e.key === 'Tab') {
            e.preventDefault();
            if (e.shiftKey) {
                unindentEditorSelection(editor);
            } else {
                indentEditorSelection(editor);
            }
            return;
        }

        // 自動インデント（: 後の自動字下げ）＆ カッコ・クォート自動閉じ
        const autoEditOn = (typeof editorPreferences === 'undefined') || editorPreferences.autoIndentAndClose !== false;
        if (autoEditOn && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
            if (e.key === 'Enter') {
                const start = editor.selectionStart;
                const end = editor.selectionEnd;
                const val = editor.value;
                const lineStart = val.lastIndexOf('\n', start - 1) + 1;
                const beforeCursorOnLine = val.slice(lineStart, start);
                const indentMatch = beforeCursorOnLine.match(/^[ \t]*/);
                const baseIndent = indentMatch ? indentMatch[0] : '';
                const trimmedBefore = beforeCursorOnLine.replace(/#.*$/, '').trimEnd();
                const extraIndent = trimmedBefore.endsWith(':') ? '    ' : '';
                if (baseIndent || extraIndent) {
                    e.preventDefault();
                    commitEditorHistorySnapshot(true);
                    editor.setRangeText(`\n${baseIndent}${extraIndent}`, start, end, 'end');
                    commitEditorHistorySnapshot(true);
                    notifyEditorProgrammaticChange(editor);
                    return;
                }
            }

            const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
            const closers = new Set([')', ']', '}', '"', "'"]);
            const start = editor.selectionStart;
            const end = editor.selectionEnd;
            const val = editor.value;
            const nextChar = val.slice(end, end + 1);
            const prevChar = start > 0 ? val.slice(start - 1, start) : '';

            // すでに同じ閉じ記号が直後にある場合はカーソルだけ進める
            if (start === end && closers.has(e.key) && nextChar === e.key && (e.key !== '"' && e.key !== "'" || prevChar !== '\\')) {
                e.preventDefault();
                editor.setSelectionRange(start + 1, start + 1);
                return;
            }
            // 開き記号・クォート自動閉じ
            if (pairs[e.key]) {
                const isQuote = e.key === '"' || e.key === "'";
                const avoidQuoteAfterWord = isQuote && start === end && /[A-Za-z0-9_]/.test(prevChar);
                if (!avoidQuoteAfterWord) {
                    e.preventDefault();
                    commitEditorHistorySnapshot(true);
                    const selectedText = val.slice(start, end);
                    const closing = pairs[e.key];
                    editor.setRangeText(`${e.key}${selectedText}${closing}`, start, end, 'select');
                    if (selectedText.length > 0) {
                        editor.setSelectionRange(start + 1, start + 1 + selectedText.length);
                    } else {
                        editor.setSelectionRange(start + 1, start + 1);
                    }
                    commitEditorHistorySnapshot(true);
                    notifyEditorProgrammaticChange(editor);
                    return;
                }
            }
            // 空のペア直中で Backspace を押したら両側まとめて削除
            if (e.key === 'Backspace' && start === end && start > 0 && pairs[prevChar] && pairs[prevChar] === nextChar) {
                e.preventDefault();
                commitEditorHistorySnapshot(true);
                editor.setRangeText('', start - 1, start + 1, 'end');
                commitEditorHistorySnapshot(true);
                notifyEditorProgrammaticChange(editor);
                return;
            }
        }
        const matchedRun = typeof matchesShortcut === 'function'
            ? matchesShortcut('runCode', e)
            : ((e.ctrlKey || e.metaKey) && e.key === 'Enter');
        if (matchedRun) {
            e.preventDefault();
            if (typeof hideAutocomplete === 'function') hideAutocomplete();
            runCode();
        }
    });
}

function notifyEditorProgrammaticChange(editor) {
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
}

/**
 * Tab インデント（単一カーソル＝4スペース挿入／複数行選択＝全行先頭へ4スペース追加）
 */
function indentEditorSelection(editor) {
    commitEditorHistorySnapshot(true);
    const val = editor.value;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (start === end || !val.slice(start, end).includes('\n')) {
        editor.setRangeText('    ', start, end, 'end');
    } else {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const block = val.slice(lineStart, end);
        const indented = block.replace(/^/gm, '    ');
        const addedLines = block.split('\n').length;
        editor.setRangeText(indented, lineStart, end, 'select');
        editor.setSelectionRange(start + 4, end + addedLines * 4);
    }
    commitEditorHistorySnapshot(true);
    notifyEditorProgrammaticChange(editor);
}

/**
 * Shift+Tab 逆インデント（現在行または選択範囲の全行から先頭スペース最大4つを削除）
 */
function unindentEditorSelection(editor) {
    commitEditorHistorySnapshot(true);
    const val = editor.value;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const lineStart = val.lastIndexOf('\n', start - 1) + 1;
    const lineEndIdx = val.indexOf('\n', end);
    const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
    const block = val.slice(lineStart, blockEnd);
    const lines = block.split('\n');
    let firstRemoved = 0;
    let totalRemoved = 0;
    const updated = lines.map((line, idx) => {
        const m = line.match(/^(\t| {1,4})/);
        if (!m) return line;
        const removed = m[1].length;
        if (idx === 0) firstRemoved = removed;
        totalRemoved += removed;
        return line.slice(removed);
    }).join('\n');

    if (totalRemoved === 0) return;
    editor.setRangeText(updated, lineStart, blockEnd, 'select');
    editor.setSelectionRange(Math.max(lineStart, start - firstRemoved), Math.max(lineStart, end - totalRemoved));
    commitEditorHistorySnapshot(true);
    notifyEditorProgrammaticChange(editor);
}

/**
 * Ctrl+/ 行コメントアウト切替（現在行または選択範囲の全行を # でトグル）
 */
function toggleEditorLineComment(editor) {
    commitEditorHistorySnapshot(true);
    const val = editor.value;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const lineStart = val.lastIndexOf('\n', start - 1) + 1;
    const lineEndIdx = val.indexOf('\n', end);
    const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
    const block = val.slice(lineStart, blockEnd);
    const lines = block.split('\n');
    const nonEmptyLines = lines.filter(l => l.trim().length > 0);
    const allCommented = nonEmptyLines.length > 0 && nonEmptyLines.every(l => /^\s*#/.test(l));

    let firstDelta = 0;
    let totalDelta = 0;
    const updated = lines.map((line, idx) => {
        if (allCommented) {
            const m = line.match(/^(\s*)#\s?/);
            if (!m) return line;
            const removed = m[0].length - m[1].length;
            if (idx === 0) firstDelta = -removed;
            totalDelta -= removed;
            return m[1] + line.slice(m[0].length);
        }
        if (line.trim().length === 0) return line;
        const m = line.match(/^(\s*)/);
        const lead = m ? m[1] : '';
        if (idx === 0) firstDelta = 2;
        totalDelta += 2;
        return `${lead}# ${line.slice(lead.length)}`;
    }).join('\n');

    editor.setRangeText(updated, lineStart, blockEnd, 'select');
    editor.setSelectionRange(Math.max(lineStart, start + firstDelta), Math.max(lineStart, end + totalDelta));
    commitEditorHistorySnapshot(true);
    notifyEditorProgrammaticChange(editor);
}

window.onload = async () => {
    loadSavedPreferences();
    if (typeof initAppI18n === 'function') {
        await initAppI18n(audienceMode);
    }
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
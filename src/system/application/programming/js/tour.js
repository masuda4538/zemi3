// ===================================================================
// 体験型ガイドツアー制御（4面切り抜きスポットライト・ガイド専用練習問題・実操作進行）
// ===================================================================

let currentTourIndex = 0;
let isTourActive = false;
let isTourPracticeMode = false;
let tourPracticeInitialized = false;
let tourActiveTargetSelector = null;
let tourSpotlightSyncTimer = null;
let tourActionCleanup = null;
let tourAutoAdvanceTimer = null;

/**
 * ガイドツアー専用の練習問題（TOUR_PRACTICE_TASK）をエディタへ読み込む
 * ※ 通常の課題コード・SQLite 進捗・学習履歴は一切変更しない
 */
function openTourPracticeTask() {
    if (typeof TOUR_PRACTICE_TASK === 'undefined') {
        selectTask(lastWorkedTaskId || 1, false);
        return;
    }

    const alreadyInPractice = isTourPracticeMode && tourPracticeInitialized && getCurrentVisibleView() === 'editor-task';
    isTourPracticeMode = true;
    activeMode = 'task';

    if (alreadyInPractice) return;

    if (typeof closeProblemPip === 'function') closeProblemPip();
    if (typeof invalidateAsyncRequests === 'function') invalidateAsyncRequests();
    if (typeof stopInteractiveSessionIfRunning === 'function') stopInteractiveSessionIfRunning();
    if (typeof resetLastRunState === 'function') resetLastRunState();
    if (typeof resetTargetSessionCounters === 'function') resetTargetSessionCounters();
    if (typeof resetAiHintLevel === 'function') resetAiHintLevel();

    const task = TOUR_PRACTICE_TASK;
    const bannerTitle = document.getElementById('taskBannerTitle');
    const bannerExpected = document.getElementById('taskBannerExpected');
    const rightKind = document.getElementById('rightTaskKindLabel');
    const rightTitle = document.getElementById('rightTaskTitle');
    const rightDesc = document.getElementById('rightTaskDesc');
    const rightExpectedWrap = document.getElementById('rightTaskExpectedWrap');
    const rightExpectedBadge = document.getElementById('rightTaskExpectedBadge');
    const readerBtnLabel = document.getElementById('btnOpenPromptReaderLabel');
    const fileNameEl = document.getElementById('currentEditorFileName');
    const consoleBody = document.getElementById('consoleBody');
    const aiText = document.getElementById('aiAdviceText');
    const editor = document.getElementById('codeEditor');

    if (bannerTitle) bannerTitle.innerText = task.title;
    if (bannerExpected) bannerExpected.innerText = task.expected;
    if (rightKind) rightKind.innerHTML = '<i data-lucide="graduation-cap" class="w-3.5 h-3.5"></i> ガイド体験問題';
    if (rightTitle) rightTitle.innerText = task.title;
    if (rightDesc) rightDesc.innerText = task.desc;
    if (rightExpectedWrap) rightExpectedWrap.classList.remove('hidden');
    if (rightExpectedBadge) rightExpectedBadge.innerText = task.expected;
    if (readerBtnLabel) readerBtnLabel.innerText = '問題文・期待結果を大きく見る';
    if (editor) editor.value = task.code;
    if (fileNameEl) {
        fileNameEl.innerHTML = '<i data-lucide="terminal" class="w-3.5 h-3.5 text-brand-500"></i> guide_practice.py';
    }
    if (consoleBody) {
        consoleBody.innerHTML = `<span class="text-slate-400">${tHtml('tour.practiceConsole')}</span>`;
    }
    if (aiText) {
        aiText.innerHTML = tHtml('tour.practiceAi');
    }

    tourPracticeInitialized = true;
    switchView('editor-task', false);
    if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    if (typeof updateLineNumbers === 'function') updateLineNumbers();
    if (typeof scheduleSyntaxCheck === 'function') scheduleSyntaxCheck();
}

/**
 * ステップ固有の事前準備／退出時クリーンアップを実行する
 */
function runTourStepHook(hookName) {
    if (!hookName) return;
    if (hookName === 'closePip' && typeof closeProblemPip === 'function') {
        closeProblemPip();
    } else if (hookName === 'ensurePipOpen' && typeof openProblemPip === 'function') {
        if (typeof isProblemPipOpen === 'undefined' || !isProblemPipOpen) {
            openProblemPip();
        }
    } else if (hookName === 'closeChat' && typeof toggleChatAccordion === 'function') {
        toggleChatAccordion(false);
    } else if (hookName === 'closeDict' && typeof toggleDictAccordion === 'function') {
        toggleDictAccordion(false);
    }
}

/**
 * 待機中のインタラクティブ操作リスナーと自動進行タイマーを解除する
 */
function clearTourActionWaiter() {
    if (tourActionCleanup) {
        try { tourActionCleanup(); } catch (e) {}
        tourActionCleanup = null;
    }
    if (tourAutoAdvanceTimer) {
        clearTimeout(tourAutoAdvanceTimer);
        tourAutoAdvanceTimer = null;
    }
}

/**
 * 4面シェード＋発光スポットライト枠を対象要素の周囲へ正確に配置する
 * 穴の内側には暗幕もブラーも一切かからないため、対象要素が鮮明に見えそのまま操作できる
 */
function updateTourSpotlight(targetEl) {
    const shadeTop = document.getElementById('tourShadeTop');
    const shadeBottom = document.getElementById('tourShadeBottom');
    const shadeLeft = document.getElementById('tourShadeLeft');
    const shadeRight = document.getElementById('tourShadeRight');
    const ring = document.getElementById('tourSpotlightRing');
    if (!shadeTop || !shadeBottom || !shadeLeft || !shadeRight || !ring) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (!targetEl) {
        shadeTop.style.cssText = `top:0;left:0;width:${vw}px;height:${vh}px;`;
        shadeBottom.style.cssText = 'top:0;left:0;width:0;height:0;';
        shadeLeft.style.cssText = 'top:0;left:0;width:0;height:0;';
        shadeRight.style.cssText = 'top:0;left:0;width:0;height:0;';
        ring.classList.add('hidden');
        return;
    }

    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 4 || rect.height <= 4) {
        shadeTop.style.cssText = `top:0;left:0;width:${vw}px;height:${vh}px;`;
        shadeBottom.style.cssText = 'top:0;left:0;width:0;height:0;';
        shadeLeft.style.cssText = 'top:0;left:0;width:0;height:0;';
        shadeRight.style.cssText = 'top:0;left:0;width:0;height:0;';
        ring.classList.add('hidden');
        return;
    }

    const pad = 6;
    const x1 = Math.max(0, Math.round(rect.left - pad));
    const y1 = Math.max(0, Math.round(rect.top - pad));
    const x2 = Math.min(vw, Math.round(rect.right + pad));
    const y2 = Math.min(vh, Math.round(rect.bottom + pad));
    const holeW = Math.max(0, x2 - x1);
    const holeH = Math.max(0, y2 - y1);

    shadeTop.style.top = '0px';
    shadeTop.style.left = '0px';
    shadeTop.style.width = `${vw}px`;
    shadeTop.style.height = `${y1}px`;

    shadeBottom.style.top = `${y2}px`;
    shadeBottom.style.left = '0px';
    shadeBottom.style.width = `${vw}px`;
    shadeBottom.style.height = `${Math.max(0, vh - y2)}px`;

    shadeLeft.style.top = `${y1}px`;
    shadeLeft.style.left = '0px';
    shadeLeft.style.width = `${x1}px`;
    shadeLeft.style.height = `${holeH}px`;

    shadeRight.style.top = `${y1}px`;
    shadeRight.style.left = `${x2}px`;
    shadeRight.style.width = `${Math.max(0, vw - x2)}px`;
    shadeRight.style.height = `${holeH}px`;

    ring.style.top = `${y1}px`;
    ring.style.left = `${x1}px`;
    ring.style.width = `${holeW}px`;
    ring.style.height = `${holeH}px`;
    ring.classList.remove('hidden');
}

function positionTourCardNearTarget(step, targetEl) {
    const card = document.getElementById('tourCard');
    if (!card) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardWidth = Math.min(360, vw - 24);
    const cardHeight = card.offsetHeight || 230;

    if (!targetEl) {
        card.style.top = `${Math.max(16, Math.round((vh - cardHeight) / 2))}px`;
        card.style.left = `${Math.max(16, Math.round((vw - cardWidth) / 2))}px`;
        return;
    }

    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 4 || rect.height <= 4) {
        card.style.top = `${Math.max(16, Math.round((vh - cardHeight) / 2))}px`;
        card.style.left = `${Math.max(16, Math.round((vw - cardWidth) / 2))}px`;
        return;
    }

    let top = 0;
    let left = 0;

    if (step.target === '#codeEditor') {
        top = rect.top + 24;
        left = rect.right - cardWidth - 24;
    } else if (step.target === '#tour-run-btn') {
        top = rect.bottom + 16;
        left = rect.left;
    } else if (step.target === '#editorConsolePanel' || step.target === '#consoleBody') {
        top = rect.top - cardHeight - 16;
        left = rect.left + 20;
    } else if (step.target === '#problemPipWindow') {
        left = rect.left - cardWidth - 18;
        top = rect.top;
        if (left < 16) {
            left = Math.max(16, rect.left);
            top = rect.bottom + 16;
        }
    } else if (step.target.startsWith('#nav-')) {
        top = rect.top - 10;
        left = rect.right + 18;
    } else if (step.target === '#view-history-container' || step.target === '#view-dict-container' || step.target === '#projectCardGrid') {
        top = Math.min(vh - cardHeight - 24, rect.top + 24);
        left = Math.max(16, vw - cardWidth - 28);
    } else if (step.ensureDockVisible || rect.left > vw * 0.55) {
        left = rect.left - cardWidth - 18;
        top = rect.top;
        if (left < 16) {
            left = Math.max(16, rect.left);
            top = rect.bottom + 14;
        }
    } else {
        top = rect.bottom + 14;
        left = rect.left;
        if (top + cardHeight > vh - 16) {
            top = rect.top - cardHeight - 14;
        }
    }

    if (left + cardWidth > vw - 16) left = vw - cardWidth - 16;
    if (left < 16) left = 16;
    if (top < 16) top = 16;
    if (top + cardHeight > vh - 16) top = vh - cardHeight - 16;

    card.style.top = `${Math.round(top)}px`;
    card.style.left = `${Math.round(left)}px`;
}

function handleTourKeydown(e) {
    if (!isTourActive) return;
    const step = tourSteps[currentTourIndex];
    const waitingAction = Boolean(step?.waitForAction);

    if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        endTour();
    } else if (!waitingAction && (e.key === 'ArrowRight' || e.key === 'Enter')) {
        // テキスト入力欄にフォーカス中は邪魔しない
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'textarea' || tag === 'input') return;
        e.preventDefault();
        e.stopPropagation();
        nextTourStep();
    } else if (e.key === 'ArrowLeft') {
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'textarea' || tag === 'input') return;
        e.preventDefault();
        e.stopPropagation();
        prevTourStep();
    }
}

function handleTourViewportChange() {
    if (!isTourActive || !tourActiveTargetSelector) return;
    const targetEl = document.querySelector(tourActiveTargetSelector);
    const step = tourSteps[currentTourIndex];
    if (targetEl && step) {
        updateTourSpotlight(targetEl);
        positionTourCardNearTarget(step, targetEl);
    }
}

/**
 * ツアー対象が左右ドック／ドロワー内にある場合、隠れていても自動で開いて見えるようにする
 */
function ensureTourTargetContainerVisible(targetSelector) {
    const targetEl = document.querySelector(targetSelector);
    if (!targetEl) return;

    const rightDock = document.getElementById('editorRightDock');
    const leftDock = document.getElementById('editorLeftDock');
    const detailPanel = document.getElementById('detailPanel');

    if (rightDock && rightDock.contains(targetEl)) {
        if (rightDock.classList.contains('hidden') || rightDock.classList.contains('dock-slide-out')) {
            if (typeof setRightDockVisibleAnimated === 'function') {
                setRightDockVisibleAnimated(true);
            } else {
                rightDock.classList.remove('hidden', 'dock-slide-out');
                document.getElementById('resizerRightDock')?.classList.remove('hidden');
            }
        }
    } else if (leftDock && leftDock.contains(targetEl)) {
        leftDock.classList.remove('hidden');
        document.getElementById('resizerLeftDock')?.classList.remove('hidden');
    } else if (detailPanel && detailPanel.contains(targetEl)) {
        isDetailOpen = true;
        detailPanel.classList.remove('translate-x-full');
    }
}

/**
 * 体験型ステップでユーザーの実際の操作（クリック・コード実行）を待ち、完了後に自動で次へ進める
 */
function bindTourInteractiveAction(step) {
    clearTourActionWaiter();
    const action = step.waitForAction;
    const promptEl = document.getElementById('tourActionPrompt');
    const nextBtn = document.getElementById('tourNextBtn');
    const shortcutHint = document.getElementById('tourShortcutHint');

    if (!action) {
        if (promptEl) {
            promptEl.classList.add('hidden');
            promptEl.innerText = '';
        }
        if (nextBtn) {
            nextBtn.className = 'px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-lg text-xs font-bold shadow-xs shrink-0 transition-colors';
            nextBtn.innerText = (currentTourIndex === tourSteps.length - 1)
                ? t('tour.finish')
                : t('tour.next');
        }
        if (shortcutHint) shortcutHint.innerText = t('tour.shortcutNav');
        return;
    }

    if (promptEl) {
        promptEl.className = 'px-2.5 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 animate-pulse';
        promptEl.innerText = action.label || t('tour.defaultActionPrompt');
    }
    if (nextBtn) {
        // 押さずに飛ばしたい場合でも詰まらないようにフォールバックボタンを残す
        nextBtn.className = 'px-2.5 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-lg text-[11px] font-bold shrink-0 transition-colors';
        nextBtn.innerText = t('tour.skipAction');
    }
    if (shortcutHint) shortcutHint.innerText = t('tour.shortcutAction');

    let triggered = false;
    const onActionSuccess = () => {
        if (triggered || !isTourActive) return;
        triggered = true;
        clearTourActionWaiter();
        if (promptEl) {
            promptEl.className = 'px-2.5 py-2 rounded-lg bg-emerald-600 text-white border border-emerald-500 text-[11px] font-extrabold flex items-center gap-1.5';
            promptEl.innerText = action.doneLabel || t('tour.defaultDonePrompt');
        }
        tourAutoAdvanceTimer = setTimeout(() => {
            tourAutoAdvanceTimer = null;
            if (isTourActive) nextTourStep();
        }, 620);
    };

    if (action.type === 'click') {
        const el = document.querySelector(action.selector || step.target);
        if (el) {
            const onClick = (ev) => {
                // アコーディオンヘッダー内の別ボタン（「拡大」「全て見る」等）押下時は誤進行しない
                if (el.tagName !== 'BUTTON' && ev.target?.closest && ev.target.closest('button')) {
                    return;
                }
                // 本来の onclick ハンドラが動いた直後に成功演出→次ステップへ遷移
                setTimeout(onActionSuccess, 40);
            };
            el.addEventListener('click', onClick, true);
            tourActionCleanup = () => el.removeEventListener('click', onClick, true);
        }
    } else if (action.type === 'custom') {
        const onCustom = (ev) => {
            if (ev?.detail?.type === action.eventName) {
                onActionSuccess();
            }
        };
        window.addEventListener('codelab-tour-action', onCustom);
        tourActionCleanup = () => window.removeEventListener('codelab-tour-action', onCustom);
    }
}

function startTour() {
    currentTourIndex = 0;
    isTourActive = true;
    isTourPracticeMode = false;
    tourPracticeInitialized = false;
    document.getElementById('tourBackdrop')?.classList.remove('hidden');
    document.getElementById('tourCard')?.classList.remove('hidden');
    window.addEventListener('keydown', handleTourKeydown, true);
    window.addEventListener('resize', handleTourViewportChange);
    window.addEventListener('scroll', handleTourViewportChange, true);

    if (tourSpotlightSyncTimer) clearInterval(tourSpotlightSyncTimer);
    tourSpotlightSyncTimer = setInterval(handleTourViewportChange, 160);

    renderTourStep();
}

function renderTourStep() {
    clearTourActionWaiter();
    const step = tourSteps[currentTourIndex];
    if (!step) {
        endTour();
        return;
    }

    const currentView = getCurrentVisibleView();
    if (step.view === 'tour-practice') {
        openTourPracticeTask();
    } else if (step.view) {
        if (step.view !== currentView) {
            switchView(step.view, false);
        }
    }

    if (step.view === 'settings' && step.settingsCategory && typeof switchSettingsCategory === 'function') {
        switchSettingsCategory(step.settingsCategory);
    }

    if (step.prepare) {
        runTourStepHook(step.prepare);
    }

    setTimeout(() => {
        if (!isTourActive) return;

        if (step.ensureDockVisible) {
            ensureTourTargetContainerVisible(step.target);
        }

        tourActiveTargetSelector = step.target;
        const targetEl = document.querySelector(step.target);
        const tipBox = document.getElementById('tourTipBox');
        const progressBar = document.getElementById('tourProgressBar');

        document.getElementById('tourStepBadge').innerText = `Step ${currentTourIndex + 1}/${tourSteps.length}`;
        document.getElementById('tourTitle').innerText = step.title;
        document.getElementById('tourText').innerText = step.text;

        if (progressBar) {
            const pct = Math.round(((currentTourIndex + 1) / tourSteps.length) * 100);
            progressBar.style.width = `${pct}%`;
        }

        if (tipBox) {
            if (step.tip) {
                tipBox.innerText = `💡 ${step.tip}`;
                tipBox.classList.remove('hidden');
            } else {
                tipBox.classList.add('hidden');
                tipBox.innerText = '';
            }
        }

        document.getElementById('tourPrevBtn').style.visibility = (currentTourIndex === 0) ? 'hidden' : 'visible';

        document.querySelectorAll('.tour-highlight').forEach(el => {
            el.classList.remove('tour-highlight');
        });

        if (targetEl) {
            targetEl.classList.add('tour-highlight');
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

        bindTourInteractiveAction(step);

        // スクロールとカード高さ更新後にスポットライトとカード位置を正確に合わせる
        requestAnimationFrame(() => {
            if (!isTourActive) return;
            updateTourSpotlight(targetEl);
            positionTourCardNearTarget(step, targetEl);
        });
        setTimeout(() => {
            if (!isTourActive) return;
            updateTourSpotlight(targetEl);
            positionTourCardNearTarget(step, targetEl);
        }, 220);

        if (window.lucide) lucide.createIcons();
    }, 180);
}

function nextTourStep() {
    const prevStep = tourSteps[currentTourIndex];
    if (prevStep?.onLeave) runTourStepHook(prevStep.onLeave);

    if (currentTourIndex < tourSteps.length - 1) {
        currentTourIndex++;
        renderTourStep();
    } else {
        endTour();
    }
}

function prevTourStep() {
    const curStep = tourSteps[currentTourIndex];
    if (curStep?.onLeave) runTourStepHook(curStep.onLeave);

    if (currentTourIndex > 0) {
        currentTourIndex--;
        renderTourStep();
    }
}

function endTour() {
    const wasPractice = isTourPracticeMode;
    isTourActive = false;
    isTourPracticeMode = false;
    tourPracticeInitialized = false;
    tourActiveTargetSelector = null;

    clearTourActionWaiter();
    if (tourSpotlightSyncTimer) {
        clearInterval(tourSpotlightSyncTimer);
        tourSpotlightSyncTimer = null;
    }

    window.removeEventListener('keydown', handleTourKeydown, true);
    window.removeEventListener('resize', handleTourViewportChange);
    window.removeEventListener('scroll', handleTourViewportChange, true);

    document.getElementById('tourBackdrop')?.classList.add('hidden');
    document.getElementById('tourSpotlightRing')?.classList.add('hidden');
    document.getElementById('tourCard')?.classList.add('hidden');
    document.querySelectorAll('.tour-highlight').forEach(el => {
        el.classList.remove('tour-highlight');
    });

    // ツアー中に開いた一時UIを綺麗に片付ける
    if (typeof closeProblemPip === 'function') closeProblemPip();
    if (typeof toggleChatAccordion === 'function') toggleChatAccordion(false);
    if (typeof toggleDictAccordion === 'function') toggleDictAccordion(true);
    if (wasPractice && typeof switchView === 'function') {
        switchView('tasks', false);
    }

    try {
        localStorage.setItem('codelab_tour_done', 'true');
    } catch (e) {}
    if (typeof sqliteSaveSetting === 'function') {
        sqliteSaveSetting('codelab_tour_done', 'true');
    }
}

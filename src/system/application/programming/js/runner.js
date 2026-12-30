// ===================================================================
// Python 実行・2段階自動採点・手動停止・マルチファイル実行・Traceback解析・随時構文チェック
// ===================================================================

let syntaxCheckTimer = null;

/**
 * 実行中 / 待機中のヘッダーボタン表示を切り替える（手動停止ボタン表示・二重実行防止）
 */
function setRunUiState(running) {
    isCodeRunning = running;
    const runBtn = document.getElementById('tour-run-btn');
    const stopBtn = document.getElementById('btnStopRun');
    if (runBtn) {
        runBtn.disabled = running;
        runBtn.classList.toggle('opacity-60', running);
        runBtn.classList.toggle('cursor-not-allowed', running);
    }
    if (stopBtn) {
        stopBtn.classList.toggle('hidden', !running);
    }
}

function clearFreeStdinInput() {
    const el = document.getElementById('freeStdinInput');
    if (el) {
        el.value = '';
        el.focus();
    }
}

/**
 * コンソール下部固定フッターにアクションボタン群を表示する（スクロール不要で常時押せる）
 */
function setConsoleFixedFooter(html) {
    const footer = document.getElementById('consoleFixedFooter');
    if (!footer) return;
    const trimmed = (html || '').trim();
    if (!trimmed) {
        footer.innerHTML = '';
        footer.classList.add('hidden');
        return;
    }
    footer.innerHTML = trimmed;
    footer.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

function clearConsoleFixedFooter() {
    setConsoleFixedFooter('');
}

/**
 * 実行中の対話型セッションがあればポーリングとバックエンドプロセスを安全に停止する
 */
function stopInteractiveSessionIfRunning() {
    if (interactivePollTimer) {
        clearInterval(interactivePollTimer);
        interactivePollTimer = null;
    }
    if (activeInteractiveSessionId) {
        activeInteractiveSessionId = null;
        invokeRust('stop_python_execution').catch(() => {});
        setRunUiState(false);
    }
}

/**
 * 実行中の Python プロセスツリーを手動停止する
 */
async function stopCodeExecution() {
    const consoleBody = document.getElementById('consoleBody');
    try {
        const stopped = await invokeRust('stop_python_execution');
        if (stopped && consoleBody && !activeInteractiveSessionId) {
            consoleBody.innerHTML = `<div class="text-amber-400 font-bold">⏹ 実行を停止しています...</div>`;
        }
    } catch (e) {
        console.warn('停止要求エラー:', e);
    }
}

/**
 * Python のエラー出力（Traceback）から呼び出し元とエラー発生元のファイル・行番号を抽出
 */
function parsePythonTraceback(errText, entryFile, projectFiles = null) {
    const result = {
        callerFile: entryFile,
        callerLine: null,
        errorFile: entryFile,
        errorLine: null
    };
    if (!errText) return result;

    const frameRegex = /File\s+"([^"]+)",\s+line\s+(\d+)/g;
    const allFrames = [];
    let match;
    while ((match = frameRegex.exec(errText)) !== null) {
        const rawPath = match[1];
        const lineNum = parseInt(match[2], 10);
        const baseName = rawPath.split(/[\\/]/).pop();
        allFrames.push({ rawPath, baseName, lineNum });
    }

    if (allFrames.length === 0) return result;

    if (projectFiles && typeof projectFiles === 'object') {
        const projectFrames = allFrames.filter(
            f => f.baseName === entryFile || Object.prototype.hasOwnProperty.call(projectFiles, f.baseName)
        );
        if (projectFrames.length > 0) {
            // 呼び出し元の行（実行ファイル側の最後のフレーム）
            const callerFrames = projectFrames.filter(f => f.baseName === entryFile);
            if (callerFrames.length > 0) {
                result.callerLine = callerFrames[callerFrames.length - 1].lineNum;
            } else {
                result.callerFile = projectFrames[0].baseName;
                result.callerLine = projectFrames[0].lineNum;
            }

            // エラーが実際に発生した一番深いプロジェクトファイル
            const deepest = projectFrames[projectFrames.length - 1];
            result.errorFile = deepest.baseName;
            result.errorLine = deepest.lineNum;
            return result;
        }
    }

    // 単一ファイル（課題演習など）の場合は最後のフレーム行を採用
    const last = allFrames[allFrames.length - 1];
    result.callerLine = last.lineNum;
    result.errorLine = last.lineNum;
    return result;
}

/**
 * 指定ファイルの指定行へエディタを移動・ハイライト選択する
 */
async function jumpToErrorLine(fileName, lineNum) {
    if (
        activeMode === 'free' &&
        fileName &&
        projectsData[currentProjectKey]?.files?.[fileName] !== undefined &&
        currentFileKey !== fileName
    ) {
        await selectFile(fileName);
    }

    const editor = document.getElementById('codeEditor');
    const lineNumbers = document.getElementById('editorLineNumbers');
    if (!editor) return;

    const lines = editor.value.split('\n');
    const targetIdx = Math.max(0, Math.min(lines.length - 1, (parseInt(lineNum, 10) || 1) - 1));

    let startPos = 0;
    for (let i = 0; i < targetIdx; i++) {
        startPos += lines[i].length + 1;
    }
    const endPos = startPos + lines[targetIdx].length;

    editor.focus();
    editor.setSelectionRange(startPos, endPos);

    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 22;
    editor.scrollTop = Math.max(0, targetIdx * lineHeight - editor.clientHeight / 3);
    if (typeof syncEditorScroll === 'function') {
        syncEditorScroll();
    } else if (lineNumbers) {
        lineNumbers.scrollTop = editor.scrollTop;
    }
}

/**
 * AI妥当性メモをAI分析パネル（#aiValidityMemoBox）にのみ表示する（出力タブには出さない）
 */
function renderAiValidityMemo(res) {
    const memoBox = document.getElementById('aiValidityMemoBox');
    if (!memoBox) return;

    if (!res) {
        memoBox.classList.add('hidden');
        memoBox.innerHTML = '';
        return;
    }

    const isPendingAi = res?.evaluationStatus === 'pending_ai';
    const validityScore = res?.evaluationBreakdown?.codeValidity;
    const scoreSuffix = (validityScore !== null && validityScore !== undefined)
        ? `（${escapeHtml(validityScore)}/20点）`
        : '';

    if (isPendingAi) {
        memoBox.classList.remove('hidden');
        memoBox.innerHTML = `<span class="font-bold text-indigo-700 dark:text-indigo-300 animate-pulse">🤖 AI妥当性（20点）をバックグラウンドで分析中...</span>`;
    } else if (res.aiReason) {
        memoBox.classList.remove('hidden');
        const hardcodedWarn = res.aiHardcoded
            ? ' <span class="text-rose-600 dark:text-rose-300 font-bold">（丸暗記出力の疑い）</span>'
            : '';
        memoBox.innerHTML = `<div class="font-bold text-[10px] text-indigo-700 dark:text-indigo-300 mb-0.5">🤖 AI妥当性メモ${scoreSuffix}</div><div>${escapeHtml(res.aiReason)}${hardcodedWarn}</div>`;
    } else {
        memoBox.classList.add('hidden');
        memoBox.innerHTML = '';
    }
}

/**
 * 2段階自動採点の内訳バッジHTMLを生成する（出力タブには点数と要件結果のみ表示し、AI妥当性メモは出さない）
 */
function renderGradeBreakdownHtml(res) {
    const bd = res?.evaluationBreakdown;
    if (!bd) return '';

    const isPendingAi = res?.evaluationStatus === 'pending_ai';
    const aiScoreLabel = isPendingAi
        ? '<span class="text-indigo-300 animate-pulse">AI採点中...</span>'
        : ((bd.codeValidity === null || bd.codeValidity === undefined)
            ? '<span class="text-amber-300">未評価</span>'
            : `${escapeHtml(bd.codeValidity)}/20`);

    const totalLabel = isPendingAi
        ? `第1段階: ${escapeHtml(res.score)}/80点（AI採点待ち）`
        : `合計: ${escapeHtml(res.score)}/100点`;

    const reqItemsHtml = (res.requirementResults || []).map(r => `
        <span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] ${
            r.passed
                ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/50'
                : 'bg-rose-950/70 text-rose-300 border border-rose-700/50'
        }">${r.passed ? '✔' : '✖'} ${escapeHtml(r.description)}</span>
    `).join('');

    return `
        <div class="mt-2 p-2 rounded-lg bg-slate-900/90 border border-slate-700/70 space-y-1.5">
            <div class="flex flex-wrap items-center gap-2 text-[11px]">
                <span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-bold">${totalLabel}</span>
                <span class="text-slate-300">要件: <strong class="text-sky-300">${escapeHtml(bd.requirement)}/50</strong></span>
                <span class="text-slate-300">テスト: <strong class="text-emerald-300">${escapeHtml(bd.executionResult)}/30</strong> (${escapeHtml(res.tests?.passed ?? 0)}/${escapeHtml(res.tests?.total ?? 0)})</span>
                <span class="text-slate-300">AI妥当性: <strong class="text-indigo-300">${aiScoreLabel}</strong></span>
            </div>
            ${reqItemsHtml ? `<div class="flex flex-wrap gap-1">${reqItemsHtml}</div>` : ''}
        </div>
    `;
}

/**
 * 課題採点結果（第1段階即時表示 or 第2段階確定後）をコンソールへ描画する
 */
function renderTaskGradeConsole(task, entryName, res, elapsedMs = null) {
    const consoleBody = document.getElementById('consoleBody');
    const aiText = document.getElementById('aiAdviceText');
    if (!consoleBody) return;

    const actualOut = (res?.output ?? '').trimEnd();
    const expectedOut = task.expected.trimEnd();
    const passed = Boolean(res?.isPassed);
    const score = typeof res?.score === 'number' ? res.score : 0;
    const errMsg = (res?.error ?? '').trim();
    const execStatus = res?.executionStatus || 'completed';
    const evalStatus = res?.evaluationStatus || 'completed';
    const errType = res?.errorType || null;
    const trace = parsePythonTraceback(errMsg, entryName, null);
    const breakdownHtml = renderGradeBreakdownHtml(res);
    // AI妥当性メモはAI分析パネル側にのみ反映する
    renderAiValidityMemo(res);
    const aiUsed = typeof getTaskAiUsageCount === 'function' ? getTaskAiUsageCount(task.id) : 0;
    const disqualifiedByAi = evalStatus === 'completed' && !passed && score >= 80 && aiUsed >= 2;
    const aiBtnSuffix = aiUsed >= 2
        ? ` (AI ${aiUsed}回・合格対象外)`
        : (aiUsed === 1 ? ' (次使うと合格不可)' : ' (あと1回まで合格OK)');
    const retrySelfBtnHtml = aiUsed >= 2
        ? `<button onclick="restartTaskWithoutAi(${task.id})" class="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95"><i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i><span>🔄 白紙から自力で再挑戦</span></button>`
        : '';
    const speedTag = typeof elapsedMs === 'number'
        ? `<span class="ml-2 text-[10px] text-slate-400 font-normal">(${elapsedMs}ms)</span>`
        : '';

    if (evalStatus === 'pending_ai') {
        const testPassed = (res?.tests?.failed ?? 0) === 0;
        const relatedKey = (task.relatedDictIds && task.relatedDictIds[0]) ? task.relatedDictIds[0] : 'print';
        consoleBody.innerHTML = `
            <div class="${testPassed ? 'text-sky-400' : 'text-amber-400'} font-bold mb-1">
                ${testPassed ? `✔ 実行完了！出力が一致しました（第1段階 ${escapeHtml(score)}/80点）` : `🤔 実行完了！期待した結果と少しちがうみたい（第1段階 ${escapeHtml(score)}/80点）`}${speedTag}
            </div>
            <div class="text-slate-400">出力結果: <span class="${testPassed ? 'text-emerald-300' : 'text-rose-400'} font-bold whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</span></div>
            ${testPassed ? '' : `<div class="text-slate-400">期待される結果: <span class="text-emerald-400 font-bold whitespace-pre-wrap">${escapeHtml(expectedOut)}</span></div>`}
            ${breakdownHtml}
        `;
        setConsoleFixedFooter(`
            ${retrySelfBtnHtml}
            <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>💡 AIの解説・ヒントを見る${aiBtnSuffix}</span>
            </button>
            <button onclick="openDictHelpFromConsole('${escapeHtml(relatedKey)}')" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors">
                <i data-lucide="book" class="w-3.5 h-3.5 text-brand-400"></i>
                <span>📖 関連する辞書(${escapeHtml(relatedKey)})を引く</span>
            </button>
        `);
    } else if (passed) {
        const isPerfect = score === 100;
        consoleBody.innerHTML = `
            <div class="${isPerfect ? 'text-emerald-400' : 'text-amber-300'} font-bold mb-1">
                ${isPerfect ? '✓ 100点 満点合格！' : `🎉 合格！（${escapeHtml(score)}点）`} 要件・テスト・コード妥当性をクリアしました${speedTag}
            </div>
            <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</pre>
            ${breakdownHtml}
        `;
        clearConsoleFixedFooter();
        if (aiText) {
            aiText.innerHTML = isPerfect
                ? tHtml('runner.passedPerfectAi', { reason: res.aiReason || t('runner.passedPerfectDefaultReason') })
                : tHtml('runner.passedAi', { score, reason: res.aiReason || t('runner.passedDefaultReason') });
        }
        const nextBtn = document.getElementById('btnNextHint');
        if (nextBtn) nextBtn.classList.add('hidden');
    } else if (disqualifiedByAi) {
        consoleBody.innerHTML = `
            <div class="text-rose-400 font-bold mb-1">🚫 合格対象外（スコア ${escapeHtml(score)}点 ／ AIを ${aiUsed}回使用）${speedTag}</div>
            <div class="mb-2 p-2 rounded bg-rose-950/60 border border-rose-500/40 text-rose-200 text-[11px] leading-relaxed">
                ${tHtml('runner.disqualifiedNotice')}
            </div>
            <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</pre>
            ${breakdownHtml}
        `;
        setConsoleFixedFooter(`
            <button onclick="restartTaskWithoutAi(${task.id})" class="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
                <span>${escapeHtml(t('runner.disqualifiedBtn'))}</span>
            </button>
        `);
        if (aiText) {
            aiText.innerHTML = tHtml('runner.disqualifiedAi', { score, aiUsed });
        }
    } else if (evalStatus === 'incomplete') {
        const mechScore = (res?.evaluationBreakdown?.requirement ?? 0) + (res?.evaluationBreakdown?.executionResult ?? 0);
        consoleBody.innerHTML = `
            <div class="text-amber-300 font-bold mb-1">⚠️ 採点未完了（第1段階: ${escapeHtml(mechScore)}/80点 / AI妥当性評価が未接続）${speedTag}</div>
            <div class="text-slate-300 text-[11px] mb-1">ローカルAI（Ollama）が接続できないため最終合否は確定していません。第1段階（機械的テスト）の結果を確認できます。</div>
            <div class="text-slate-400">出力結果: <span class="text-slate-100 font-bold whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</span></div>
            ${breakdownHtml}
        `;
        setConsoleFixedFooter(`
            <button onclick="runCode()" class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>🔄 AI採点を再試行する</span>
            </button>
            <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>💡 簡易ヒントを見る${aiBtnSuffix}</span>
            </button>
        `);
    } else {
        const isStopped = execStatus === 'stopped';
        const isRuntimeErr = Boolean(errMsg) && !isStopped;
        const relatedKey = (task.relatedDictIds && task.relatedDictIds[0]) ? task.relatedDictIds[0] : 'print';
        const jumpBtnHtml = (isRuntimeErr && trace.errorLine)
            ? `<button onclick="jumpToErrorLine('${escapeHtml(entryName)}', ${trace.errorLine})" class="px-2.5 py-1.5 bg-rose-900/80 hover:bg-rose-800 text-rose-100 border border-rose-500/40 rounded-lg text-xs font-bold transition-colors">👉 ${trace.errorLine}行目へ移動</button>`
            : '';

        const heading = isStopped
            ? '⏹ 実行を手動で停止しました'
            : (execStatus === 'timeout'
                ? '⏱ 時間切れ（5秒超過）のため自動停止しました'
                : (execStatus === 'output_limit'
                    ? '📦 出力サイズ上限（1 MiB）に達したため停止しました'
                    : (isRuntimeErr
                        ? `❌ ${formatErrorTypeLabel(errType)}が発生しました`
                        : `🤔 もう一歩！（現在 ${escapeHtml(score)}点 / 合格ライン 80点）`)));

        consoleBody.innerHTML = `
            <div class="${isRuntimeErr || execStatus !== 'completed' ? 'text-rose-400' : 'text-amber-400'} font-bold mb-1">${heading}${speedTag}</div>
            <div class="text-slate-400">出力結果: <span class="text-rose-400 font-bold whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</span></div>
            <div class="text-slate-400">期待される結果: <span class="text-emerald-400 font-bold whitespace-pre-wrap">${escapeHtml(expectedOut)}</span></div>
            ${errMsg ? `<pre class="mt-2 p-2 rounded bg-rose-950/60 border border-rose-500/30 text-rose-200 whitespace-pre-wrap">${escapeHtml(errMsg)}</pre>` : ''}
            ${breakdownHtml}
        `;
        setConsoleFixedFooter(`
            ${jumpBtnHtml}
            ${retrySelfBtnHtml}
            <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>${isRuntimeErr ? '🚨 AIでエラー原因を分析する' : '💡 AIの解説・ヒントを見る'}${aiBtnSuffix}</span>
            </button>
            <button onclick="openDictHelpFromConsole('${escapeHtml(relatedKey)}')" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors">
                <i data-lucide="book" class="w-3.5 h-3.5 text-brand-400"></i>
                <span>📖 関連する辞書(${escapeHtml(relatedKey)})を引く</span>
            </button>
        `);
    }

    if (window.lucide) lucide.createIcons();
}

let perfectScoreToastTimer = null;
let perfectScoreToastHideTimer = null;

/**
 * 100点満点クリア時に画面右上へスライドイントーストを表示する
 */
function showPerfectScoreToast(taskTitle = '') {
    const toast = document.getElementById('perfectScoreToast');
    const sub = document.getElementById('perfectScoreToastSub');
    if (!toast) return;

    if (perfectScoreToastTimer) {
        clearTimeout(perfectScoreToastTimer);
        perfectScoreToastTimer = null;
    }
    if (perfectScoreToastHideTimer) {
        clearTimeout(perfectScoreToastHideTimer);
        perfectScoreToastHideTimer = null;
    }

    if (sub) {
        sub.innerText = taskTitle
            ? `「${taskTitle}」を満点でクリアしました！`
            : '完璧なコードです！満点でクリアしました！';
    }

    toast.classList.remove('hidden', 'toast-anim-out', 'toast-anim-in');
    void toast.offsetWidth;
    toast.classList.add('toast-anim-in');
    if (window.lucide) lucide.createIcons();

    perfectScoreToastTimer = setTimeout(() => {
        hidePerfectScoreToast();
    }, 4500);
}

/**
 * 100点満点トーストをスライドアウトして閉じる
 */
function hidePerfectScoreToast() {
    const toast = document.getElementById('perfectScoreToast');
    if (!toast || toast.classList.contains('hidden')) return;

    if (perfectScoreToastTimer) {
        clearTimeout(perfectScoreToastTimer);
        perfectScoreToastTimer = null;
    }
    if (perfectScoreToastHideTimer) {
        clearTimeout(perfectScoreToastHideTimer);
        perfectScoreToastHideTimer = null;
    }

    toast.classList.remove('toast-anim-in');
    void toast.offsetWidth;
    toast.classList.add('toast-anim-out');
    perfectScoreToastHideTimer = setTimeout(() => {
        toast.classList.add('hidden');
        toast.classList.remove('toast-anim-out');
        perfectScoreToastHideTimer = null;
    }, 210);
}

/**
 * 第2段階（AI妥当性評価：20点）をバックグラウンドで非同期実行し、完了後に最終結果を反映する
 */
async function runStage2AiFinalizeAsync(task, entryName, code, stage1Res, token, stage1ElapsedMs) {
    window.isAiGradingInProgress = true;
    try {
        const aiUsageCount = typeof getTaskAiUsageCount === 'function' ? getTaskAiUsageCount(task.id) : 0;
        const fin = await invokeRust('finalize_task_grade_with_ai', {
            taskId: task.taskId || `task_python_00${task.id}`,
            taskTitle: task.title,
            taskDescription: task.desc,
            expectedSummary: task.expected,
            code,
            requirementScore: stage1Res?.evaluationBreakdown?.requirement ?? 0,
            executionResultScore: stage1Res?.evaluationBreakdown?.executionResult ?? 0,
            failedTests: stage1Res?.tests?.failed ?? 0,
            isKidMode,
            audienceMode,
            aiUsageCount
        });

        // 途中で再実行・課題切替が発生していれば古い AI 採点結果を破棄
        if (token !== gradeFinalizeToken) return;

        const merged = {
            ...stage1Res,
            evaluationStatus: fin.evaluationStatus,
            isPassed: fin.isPassed,
            score: fin.score,
            errorType: fin.errorType,
            evaluationBreakdown: {
                ...(stage1Res.evaluationBreakdown || {}),
                codeValidity: fin.codeValidity
            },
            aiReason: fin.aiReason,
            aiHardcoded: fin.aiHardcoded,
            feedback: fin.feedback,
            evaluatedAt: fin.evaluatedAt
        };

        lastRunState.passed = Boolean(merged.isPassed);
        lastRunState.score = merged.score;
        lastRunState.evaluationStatus = merged.evaluationStatus;
        lastRunState.errorType = merged.errorType;
        lastRunState.evaluationBreakdown = merged.evaluationBreakdown;
        lastRunState.aiReason = merged.aiReason || '';
        lastRunState.aiHardcoded = Boolean(merged.aiHardcoded);

        renderTaskGradeConsole(task, entryName, merged, stage1ElapsedMs);

        const disqualifiedByAi = merged.evaluationStatus === 'completed' && !merged.isPassed && merged.score >= 80 && aiUsageCount >= 2;

        if (merged.isPassed) {
            recordPassedTaskId(task.id, merged.score, code);
            if (typeof setEditorErrorLine === 'function') setEditorErrorLine(null);
            triggerConsoleFeedbackAnim('success');
            if (typeof playFeedbackSound === 'function') playFeedbackSound(merged.score === 100 ? 'perfect' : 'pass');
            launchCelebrationConfetti(merged.score === 100);
            if (merged.score === 100) {
                showPerfectScoreToast(task.title);
            }
            if (typeof resetTaskAiUsageCount === 'function') resetTaskAiUsageCount(task.id);
            runCountForCurrentTarget = 0;
            adviceShownInCurrentRun = false;
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
                taskNumId: task.id,
                title: task.title,
                statusText: merged.score === 100 ? '満点合格' : '合格',
                badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                isPassed: true,
                score: merged.score,
                evaluationStatus: 'completed',
                errorType: null,
                callerFile: entryName,
                memo: merged.aiReason || '2段階採点をクリア'
            });
        } else if (disqualifiedByAi) {
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
                taskNumId: task.id,
                title: task.title,
                statusText: 'AI利用超過（不合格）',
                badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
                isPassed: false,
                score: merged.score,
                evaluationStatus: 'completed',
                errorType: null,
                callerFile: entryName,
                memo: `スコア ${merged.score}点（AIを ${aiUsageCount}回使用したため合格対象外）`
            });
        } else if (merged.evaluationStatus === 'incomplete') {
            const mechScore = (merged.evaluationBreakdown?.requirement ?? 0) + (merged.evaluationBreakdown?.executionResult ?? 0);
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
                taskNumId: task.id,
                title: task.title,
                statusText: '採点未完了',
                badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
                isPassed: false,
                score: mechScore,
                evaluationStatus: 'incomplete',
                errorType: 'AIError',
                callerFile: entryName,
                memo: `第1段階 ${mechScore}/80点（AI未接続のため未完了）`
            });
        } else {
            triggerConsoleFeedbackAnim('error');
            if (typeof playFeedbackSound === 'function') playFeedbackSound('error');
            if (typeof setEditorErrorLine === 'function') {
                const errLine = lastRunState.errorLine || (typeof extractErrorLineFromText === 'function' ? extractErrorLineFromText(lastRunState.error) : null);
                setEditorErrorLine(errLine);
            }
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
                taskNumId: task.id,
                title: task.title,
                statusText: formatErrorTypeLabel(merged.errorType || 'LogicError'),
                badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
                isPassed: false,
                score: merged.score,
                evaluationStatus: 'completed',
                errorType: merged.errorType || 'LogicError',
                callerFile: entryName,
                memo: merged.feedback || `出力「${lastRunState.output || '(なし)'}」`
            });
            // 課題演習ではAI利用回数（2回以上で不合格）を自動消費しないよう、ボタン押下時のみヒントを取得する
        }
    } catch (e) {
        if (token !== gradeFinalizeToken) return;
        console.warn('第2段階AI採点エラー:', e);
    } finally {
        if (token === gradeFinalizeToken) {
            window.isAiGradingInProgress = false;
        }
    }
}

/**
 * コンソールパネルへ合格グロウ／エラー時の軽い横揺れアニメーションを再生する
 * @param {'success'|'error'} kind
 */
function triggerConsoleFeedbackAnim(kind) {
    const panel = document.getElementById('editorConsolePanel');
    if (!panel) return;
    panel.classList.remove('anim-error-shake', 'anim-success-glow');
    void panel.offsetWidth;
    panel.classList.add(kind === 'success' ? 'anim-success-glow' : 'anim-error-shake');
}

/**
 * 課題合格・100点満点達成時に軽量な紙吹雪（コンフェッティ）を舞わせる
 * @param {boolean} isPerfect
 */
function launchCelebrationConfetti(isPerfect = false) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }
    let layer = document.getElementById('codelabConfettiLayer');
    if (!layer) {
        layer = document.createElement('div');
        layer.id = 'codelabConfettiLayer';
        document.body.appendChild(layer);
    }

    const colors = isPerfect
        ? ['#10b981', '#f59e0b', '#3b82f6', '#ec4899', '#8b5cf6', '#eab308']
        : ['#10b981', '#34d399', '#38bdf8', '#60a5fa', '#a78bfa'];
    const count = isPerfect ? 34 : 20;

    for (let i = 0; i < count; i++) {
        const piece = document.createElement('span');
        piece.className = 'codelab-confetti-piece';
        const sizeW = 6 + Math.floor(Math.random() * 6);
        const sizeH = 8 + Math.floor(Math.random() * 8);
        const leftPct = 8 + Math.random() * 84;
        const dx = Math.round((Math.random() - 0.5) * 220);
        const dy = Math.round(62 + Math.random() * 34);
        const rot = Math.round((Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 480));
        const dur = (1.15 + Math.random() * 0.65).toFixed(2);
        const delay = Math.round(Math.random() * 260);

        piece.style.width = `${sizeW}px`;
        piece.style.height = `${sizeH}px`;
        piece.style.left = `${leftPct}%`;
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.setProperty('--confetti-dx', `${dx}px`);
        piece.style.setProperty('--confetti-dy', `${dy}vh`);
        piece.style.setProperty('--confetti-rot', `${rot}deg`);
        piece.style.setProperty('--confetti-dur', `${dur}s`);
        piece.style.setProperty('--confetti-delay', `${delay}ms`);
        layer.appendChild(piece);
        setTimeout(() => piece.remove(), 2100);
    }
}

async function runCode() {
    if (isCodeRunning) return;

    const code = document.getElementById('codeEditor').value;
    const consoleBody = document.getElementById('consoleBody');
    const aiText = document.getElementById('aiAdviceText');

    stopInteractiveSessionIfRunning();
    invalidateAsyncRequests();
    const myGradeToken = gradeFinalizeToken;
    resetLastRunState();
    renderAiValidityMemo(null);

    // 実行回数カウント連動の段階解放ルール（再実行でロック解除、3回目以降は制限なし）
    // ※ ヒント段階は未取得(0)のまま維持し、ユーザーがヒントを確認したときに初めて 1/3 から進む
    runCountForCurrentTarget++;
    adviceShownInCurrentRun = false;
    aiHintFetchedForCurrentRun = false;
    if (typeof isAiHintLoading !== 'undefined') isAiHintLoading = false;
    updateAiHintUiLevel(currentAiHintLevel);
    clearConsoleFixedFooter();
    setRunUiState(true);

    const tabBtnOutput = document.getElementById('tabBtnOutput');
    const tabBtnDiff = document.getElementById('tabBtnDiff');
    const tabBtnAi = document.getElementById('tabBtnAi');
    [tabBtnOutput, tabBtnDiff, tabBtnAi].forEach(btn => {
        if (btn) btn.className = 'text-xs font-medium text-slate-400 hover:text-white pb-0.5 flex items-center gap-1.5';
    });
    if (tabBtnOutput) {
        tabBtnOutput.className = 'text-xs font-semibold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1.5';
    }

    consoleBody.innerHTML = `<div class="text-amber-400 font-bold">⏳ Python を実行中...</div>`;
    const startedAt = performance.now();

    try {
        if (activeMode === 'task') {
            const isTourGuide = typeof isTourPracticeMode !== 'undefined' && isTourPracticeMode && typeof TOUR_PRACTICE_TASK !== 'undefined';
            const task = isTourGuide ? TOUR_PRACTICE_TASK : (tasks.find(t => t.id === lastWorkedTaskId) || tasks[0]);
            const entryName = isTourGuide ? 'guide_practice.py' : `task_${task.id}.py`;

            if (!isTourGuide) {
                userTaskCodes[task.id] = code;
                try { localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes)); } catch (e) {}
                if (typeof sqliteSaveTaskProgress === 'function') {
                    sqliteSaveTaskProgress(task.id, { draftCode: code });
                }
            }

            // 第1段階（要件50 + テスト30）のみ即時実行し、1秒以内に結果を表示する
            let res;
            try {
                res = await invokeRust('grade_task_stage1', {
                    taskId: task.taskId || `task_python_00${task.id}`,
                    code,
                    requirements: task.requirements,
                    testCases: task.testCases,
                    limits: task.limits || { timeoutMs: 5000, maxOutputBytes: 1048576 }
                });
            } catch (invokeErr) {
                if (!isTourGuide) throw invokeErr;
                // ブラウザ単独起動時でもガイド体験が途切れないよう簡易シミュレーション結果を返す
                const m = code.match(/print\(\s*["']([^"']*)["']\s*\)/);
                const simOut = m ? m[1] : task.expected;
                const matched = simOut.trim() === task.expected.trim();
                res = {
                    output: simOut,
                    error: '',
                    isPassed: matched,
                    score: matched ? 80 : 50,
                    executionStatus: 'completed',
                    evaluationStatus: 'completed',
                    errorType: matched ? null : 'LogicError',
                    evaluationBreakdown: { requirement: 50, executionResult: matched ? 30 : 0, codeValidity: 0 },
                    feedback: matched ? 'ガイド体験の実行に成功しました！' : '出力を確認してみましょう。'
                };
            }
            const elapsedMs = Math.round(performance.now() - startedAt);

            const actualOut = (res?.output ?? '').trimEnd();
            const expectedOut = task.expected.trimEnd();
            const errMsg = (res?.error ?? '').trim();
            const trace = parsePythonTraceback(errMsg, entryName, null);

            lastRunState = {
                code,
                output: actualOut,
                expected: expectedOut,
                passed: Boolean(res?.isPassed),
                error: errMsg,
                errorType: res?.errorType || null,
                executionStatus: res?.executionStatus || 'completed',
                evaluationStatus: res?.evaluationStatus || 'completed',
                score: typeof res?.score === 'number' ? res.score : 0,
                evaluationBreakdown: res?.evaluationBreakdown || null,
                callerFile: entryName,
                callerLine: trace.callerLine,
                errorFile: entryName,
                errorCode: '',
                errorLine: trace.errorLine
            };

            // 第1段階の結果を即座に画面へ描画
            renderTaskGradeConsole(task, entryName, res, elapsedMs);

            if (isTourGuide) {
                // ガイド体験モードでは学習履歴・SQLite・AI利用回数を汚さずに完了イベントだけ通知する
                window.dispatchEvent(new CustomEvent('codelab-tour-action', {
                    detail: { type: 'tour_run_complete', output: actualOut }
                }));
            } else if (res?.evaluationStatus === 'pending_ai') {
                // ボタン操作をブロックせず、第2段階（AI妥当性20点）を非同期で追走させる
                runStage2AiFinalizeAsync(task, entryName, code, res, myGradeToken, elapsedMs);
            } else {
                const isStopped = res?.executionStatus === 'stopped';
                recordStudyLog({
                    mode: 'task',
                    taskId: task.taskId,
                    taskNumId: task.id,
                    title: task.title,
                    statusText: isStopped ? '手動停止' : formatErrorTypeLabel(res?.errorType || 'RuntimeError'),
                    badgeClass: isStopped
                        ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
                    isPassed: false,
                    score: res?.score ?? 0,
                    evaluationStatus: 'completed',
                    errorType: res?.errorType || null,
                    callerFile: entryName,
                    callerLine: trace.callerLine,
                    errorFile: entryName,
                    errorLine: trace.errorLine,
                    memo: errMsg ? (errMsg.split('\n').pop() || 'エラー発生') : (res?.feedback || '')
                });
                // 課題演習ではAI利用回数（2回以上で不合格）を自動消費しないよう、ボタン押下時のみヒントを取得する
            }
        } else {
            // 自由制作モード（マルチファイル対応・差分ファイル保存＋ターミナル風リアルタイム対話型 input() 対応）
            const proj = projectsData[currentProjectKey];
            if (proj && currentFileKey) {
                proj.files[currentFileKey] = code;
                if (typeof formatNowStamp === 'function') {
                    proj.updated = formatNowStamp();
                }
            }

            const filesMap = proj ? { ...proj.files } : { [currentFileKey]: code };
            const rawStdin = document.getElementById('freeStdinInput')?.value ?? '';
            const stdinPayload = rawStdin.length > 0 ? rawStdin : null;

            // 1. キャッシュ済みフォルダがあれば編集中の1ファイルだけ保存して高速化
            if (typeof setProjectSaveStatus === 'function') setProjectSaveStatus('saving');
            let projectDir = projectDirCache[currentProjectKey];
            if (projectDir) {
                await invokeRust('save_project_file', {
                    projectName: currentProjectKey,
                    fileName: currentFileKey,
                    content: code
                });
            } else {
                projectDir = await invokeRust('save_all_project_files', {
                    projectName: currentProjectKey,
                    files: filesMap
                });
                projectDirCache[currentProjectKey] = projectDir;
            }
            if (typeof setProjectSaveStatus === 'function') setProjectSaveStatus('saved');

            // 2. 対話型実行セッションを開始（input() に到達すると一時停止しコンソール内で入力待ちになる）
            const poll = await invokeRust('start_interactive_project', {
                projectDir,
                entryFile: currentFileKey,
                initialStdin: stdinPayload
            });

            interactiveRunContext = {
                projectKey: currentProjectKey,
                fileKey: currentFileKey,
                code,
                filesMap,
                proj,
                startedAt,
                sentInputs: []
            };
            activeInteractiveSessionId = poll.sessionId || null;

            if (poll.finished) {
                await finalizeFreeInteractiveRun(poll);
            } else {
                initInteractiveTerminalDom();
                updateInteractiveTerminalUi(poll);
                startInteractivePollingLoop();
            }
        }
    } catch (err) {
        const msg = err?.message || String(err);
        activeInteractiveSessionId = null;
        lastRunState = {
            code,
            output: '',
            expected: '',
            passed: false,
            error: msg,
            errorType: 'EnvironmentError',
            executionStatus: 'environment_error',
            evaluationStatus: 'incomplete',
            score: null,
            evaluationBreakdown: null,
            callerFile: currentFileKey,
            callerLine: null,
            errorFile: '',
            errorCode: '',
            errorLine: null
        };
        consoleBody.innerHTML = `
            <div class="text-rose-400 font-bold mb-1">⚠ 実行エラー</div>
            <pre class="text-rose-300 whitespace-pre-wrap">${escapeHtml(msg)}</pre>
        `;
    } finally {
        // 対話セッション継続中は「とめる」ボタンを維持する
        if (!activeInteractiveSessionId) {
            setRunUiState(false);
        }
        if (window.lucide) lucide.createIcons();
    }
}

// ===================================================================
// 自由制作：ターミナル風リアルタイム対話型 input() セッション制御
// ===================================================================

let interactiveRunContext = null;
let isSendingInteractiveLine = false;

function initInteractiveTerminalDom() {
    const consoleBody = document.getElementById('consoleBody');
    if (!consoleBody) return;
    consoleBody.innerHTML = `
        <div id="interactiveTermWrap" class="space-y-1.5">
            <div id="interactiveTermStatus" class="text-amber-400 font-bold text-[11px] flex items-center gap-1.5">⏳ Python を実行中...</div>
            <pre id="interactiveTermOutput" class="text-slate-200 font-mono whitespace-pre-wrap empty:hidden"></pre>
            <div id="interactiveTermInputsLog" class="hidden flex items-center gap-1 flex-wrap text-[10px]"></div>
            <div id="interactiveTermInputRow" class="hidden terminal-input-line">
                <span class="text-emerald-400 font-bold select-none">&gt;</span>
                <input id="terminalInlineInput" type="text" autocomplete="off" placeholder="値を入力して Enter で送信..." onkeydown="if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); submitInteractiveTerminalInput(); }">
                <button id="btnSendTerminalInput" type="button" onclick="submitInteractiveTerminalInput()" class="px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[10px] font-bold shrink-0 transition-colors">送信 (Enter)</button>
            </div>
        </div>
    `;
}

function updateInteractiveTerminalUi(poll) {
    const consoleBody = document.getElementById('consoleBody');
    if (!document.getElementById('interactiveTermWrap')) {
        initInteractiveTerminalDom();
    }
    const statusEl = document.getElementById('interactiveTermStatus');
    const outEl = document.getElementById('interactiveTermOutput');
    const inputRow = document.getElementById('interactiveTermInputRow');
    const inputEl = document.getElementById('terminalInlineInput');
    const inputsLog = document.getElementById('interactiveTermInputsLog');

    if (outEl) {
        outEl.textContent = poll.output || '';
    }

    if (inputsLog && interactiveRunContext?.sentInputs?.length > 0) {
        inputsLog.classList.remove('hidden');
        inputsLog.innerHTML = `<span class="text-slate-400">送信済み入力:</span>` + interactiveRunContext.sentInputs
            .map(v => `<span class="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-700/50 text-emerald-300 font-mono">${escapeHtml(v)}</span>`)
            .join('');
    }

    if (poll.waitingForInput) {
        if (statusEl) {
            statusEl.className = 'text-emerald-400 font-bold text-[11px] flex items-center gap-1.5';
            statusEl.innerText = '⌨ 入力待ちです — 下の入力欄に値を入れて Enter キーを押してください';
        }
        if (inputRow && inputRow.classList.contains('hidden')) {
            inputRow.classList.remove('hidden');
            if (inputEl) {
                inputEl.disabled = false;
                inputEl.focus();
            }
        }
    } else {
        if (statusEl) {
            statusEl.className = 'text-amber-400 font-bold text-[11px] flex items-center gap-1.5';
            statusEl.innerText = '⏳ Python を実行中...';
        }
        if (inputRow) inputRow.classList.add('hidden');
    }

    if (consoleBody) {
        consoleBody.scrollTop = consoleBody.scrollHeight;
    }
}

function startInteractivePollingLoop() {
    if (interactivePollTimer) clearInterval(interactivePollTimer);
    interactivePollTimer = setInterval(async () => {
        if (!activeInteractiveSessionId) {
            clearInterval(interactivePollTimer);
            interactivePollTimer = null;
            return;
        }
        try {
            const poll = await invokeRust('poll_interactive_session', {
                sessionId: activeInteractiveSessionId
            });
            if (!activeInteractiveSessionId) return;
            if (poll.finished) {
                await finalizeFreeInteractiveRun(poll);
            } else {
                updateInteractiveTerminalUi(poll);
            }
        } catch (e) {
            clearInterval(interactivePollTimer);
            interactivePollTimer = null;
            activeInteractiveSessionId = null;
            setRunUiState(false);
        }
    }, 70);
}

async function submitInteractiveTerminalInput() {
    if (!activeInteractiveSessionId || isSendingInteractiveLine) return;
    const inputEl = document.getElementById('terminalInlineInput');
    const sendBtn = document.getElementById('btnSendTerminalInput');
    const line = inputEl ? inputEl.value : '';

    isSendingInteractiveLine = true;
    if (inputEl) {
        inputEl.value = '';
        inputEl.disabled = true;
    }
    if (sendBtn) sendBtn.disabled = true;

    if (interactiveRunContext) {
        interactiveRunContext.sentInputs.push(line === '' ? '(空行)' : line);
    }

    try {
        const poll = await invokeRust('send_interactive_input', {
            sessionId: activeInteractiveSessionId,
            line
        });
        if (poll.finished) {
            await finalizeFreeInteractiveRun(poll);
        } else {
            updateInteractiveTerminalUi(poll);
        }
    } catch (e) {
        console.warn('対話入力送信エラー:', e);
    } finally {
        isSendingInteractiveLine = false;
        if (inputEl) inputEl.disabled = false;
        if (sendBtn) sendBtn.disabled = false;
        const row = document.getElementById('interactiveTermInputRow');
        if (row && !row.classList.contains('hidden') && inputEl) {
            inputEl.focus();
        }
    }
}

async function finalizeFreeInteractiveRun(poll) {
    if (interactivePollTimer) {
        clearInterval(interactivePollTimer);
        interactivePollTimer = null;
    }
    activeInteractiveSessionId = null;
    setRunUiState(false);

    const ctx = interactiveRunContext || {
        projectKey: currentProjectKey,
        fileKey: currentFileKey,
        code: document.getElementById('codeEditor')?.value || '',
        filesMap: projectsData[currentProjectKey]?.files || {},
        proj: projectsData[currentProjectKey],
        startedAt: performance.now(),
        sentInputs: []
    };

    const consoleBody = document.getElementById('consoleBody');
    const aiText = document.getElementById('aiAdviceText');
    const elapsedMs = Math.round(performance.now() - ctx.startedAt);
    const outText = (poll?.output ?? '').toString();
    const errText = (poll?.error ?? '').toString().trim();
    const execStatus = poll?.executionStatus || 'completed';
    const errType = poll?.errorType || null;

    // Traceback を解析し、別ファイル起因なら呼び出し先コードも取得
    const trace = parsePythonTraceback(errText, ctx.fileKey, ctx.filesMap);
    let calleeCode = '';
    if (errText && trace.errorFile && trace.errorFile !== trace.callerFile) {
        calleeCode = ctx.filesMap[trace.errorFile] ?? '';
        if (!calleeCode) {
            calleeCode = await invokeRust('read_project_file', {
                projectName: ctx.projectKey,
                fileName: trace.errorFile
            }).catch(() => '');
        }
    }

    lastRunState = {
        code: ctx.code,
        output: outText,
        expected: '',
        passed: Boolean(poll?.success) && !errText,
        error: errText,
        errorType: errType,
        executionStatus: execStatus,
        evaluationStatus: 'completed',
        score: null,
        evaluationBreakdown: null,
        callerFile: trace.callerFile,
        callerLine: trace.callerLine,
        errorFile: trace.errorFile,
        errorCode: calleeCode,
        errorLine: trace.errorLine
    };

    const sentInputsHtml = ctx.sentInputs.length > 0
        ? `<div class="mb-1.5 flex items-center gap-1 flex-wrap text-[10px]"><span class="text-slate-400">入力した値:</span>${ctx.sentInputs.map(v => `<span class="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-700/50 text-emerald-300 font-mono">${escapeHtml(v)}</span>`).join('')}</div>`
        : '';

    if (execStatus === 'stopped') {
        consoleBody.innerHTML = `
            <div class="text-amber-400 font-bold mb-1">⏹ 実行を手動で停止しました (${escapeHtml(ctx.projectKey)} / ${escapeHtml(ctx.fileKey)})</div>
            ${sentInputsHtml}
            ${outText ? `<pre class="text-slate-300 font-mono whitespace-pre-wrap">${escapeHtml(outText)}</pre>` : ''}
        `;
        clearConsoleFixedFooter();
        recordStudyLog({
            mode: 'free',
            projectName: ctx.projectKey,
            title: `自由制作: ${ctx.projectKey}/${ctx.fileKey}`,
            statusText: '手動停止',
            badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
            isPassed: false,
            errorType: null,
            callerFile: ctx.fileKey,
            memo: '実行を手動停止しました'
        });
    } else if (errText || !poll?.success) {
        const isCross = Boolean(trace.errorFile && trace.errorFile !== trace.callerFile && calleeCode);
        const jumpBtns = [];

        if (trace.errorFile && trace.errorLine) {
            jumpBtns.push(
                `<button onclick="jumpToErrorLine('${escapeHtml(trace.errorFile)}', ${trace.errorLine})" class="px-2.5 py-1.5 bg-rose-900/80 hover:bg-rose-800 text-rose-100 border border-rose-500/40 rounded-lg text-xs font-bold transition-colors">👉 ${escapeHtml(trace.errorFile)} の ${trace.errorLine}行目を開く</button>`
            );
        }
        if (isCross && trace.callerFile && trace.callerLine) {
            jumpBtns.push(
                `<button onclick="jumpToErrorLine('${escapeHtml(trace.callerFile)}', ${trace.callerLine})" class="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 rounded-lg text-xs font-bold transition-colors">📄 呼び出し元 ${escapeHtml(trace.callerFile)} の ${trace.callerLine}行目</button>`
            );
        }

        const crossNotice = isCross
            ? `<div class="text-purple-300 text-[11px] font-bold mb-1">🔗 ${escapeHtml(trace.callerFile)}${trace.callerLine ? ` (${trace.callerLine}行目)` : ''} → ${escapeHtml(trace.errorFile)}${trace.errorLine ? ` (${trace.errorLine}行目)` : ''} の連携エラーを検出しました</div>`
            : '';

        const statusHeadline = execStatus === 'timeout'
            ? '⏱ タイムアウトのため停止しました'
            : (execStatus === 'output_limit'
                ? '📦 出力サイズ上限（1 MiB）到達のため停止しました'
                : '❌ プログラムエラー');

        consoleBody.innerHTML = `
            <div class="text-rose-400 font-bold mb-1">${statusHeadline} (プロジェクト: ${escapeHtml(ctx.projectKey)} / ${escapeHtml(ctx.fileKey)}) <span class="text-[10px] text-slate-400 font-normal">(${elapsedMs}ms)</span></div>
            ${crossNotice}
            ${sentInputsHtml}
            ${outText ? `<pre class="text-slate-300 font-mono whitespace-pre-wrap mb-2">${escapeHtml(outText)}</pre>` : ''}
            <pre class="p-2 rounded bg-rose-950/60 border border-rose-500/30 text-rose-200 font-mono whitespace-pre-wrap">${escapeHtml(errText)}</pre>
        `;
        setConsoleFixedFooter(`
            ${jumpBtns.join('')}
            <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                <span>${isCross ? '🔗 AIで両コードを分析する' : '🚨 AIでエラー原因を分析する'}</span>
            </button>
        `);
        recordStudyLog({
            mode: 'free',
            projectName: ctx.projectKey,
            title: `自由制作: ${ctx.projectKey}/${ctx.fileKey}`,
            statusText: formatErrorTypeLabel(errType || 'RuntimeError'),
            badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
            isPassed: false,
            errorType: errType || 'RuntimeError',
            callerFile: trace.callerFile,
            callerLine: trace.callerLine,
            errorFile: trace.errorFile,
            errorLine: trace.errorLine,
            memo: errText.split('\n').pop() || '実行エラー'
        });
        if (aiPreferences?.autoHintOnError !== false) {
            const targetLv = currentAiHintLevel > 0 ? currentAiHintLevel : Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));
            currentAiHintLevel = targetLv;
            fetchAiHintIntoPanel(ctx.code, buildCurrentAiPrompt(), targetLv);
        }
    } else {
        const hasScenario = Boolean((ctx.proj?.scenario || '').trim());
        consoleBody.innerHTML = `
            <div class="text-emerald-400 font-bold mb-1">✔ 実行が完了しました (プロジェクト: ${escapeHtml(ctx.projectKey)} / ${escapeHtml(ctx.fileKey)}) <span class="text-[10px] text-slate-400 font-normal">(${elapsedMs}ms)</span></div>
            ${sentInputsHtml}
            <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(outText || '(出力なし)')}</pre>
        `;
        if (hasScenario) {
            setConsoleFixedFooter(`
                <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                    <span>📝 シナリオに沿ってAIにサポートしてもらう</span>
                </button>
                <button onclick="openPromptReaderModal('free')" class="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold">
                    📄 シナリオを確認・編集
                </button>
            `);
            currentAiHintLevel = 3;
            fetchAiHintIntoPanel(ctx.code, buildCurrentAiPrompt(), 3);
        } else {
            setConsoleFixedFooter(`
                <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                    <span>🛠️ AIに改善案・次のアイデアをもらう</span>
                </button>
                <button onclick="openPromptReaderModal('free')" class="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 rounded-lg text-xs font-bold">
                    ＋ シナリオを書く
                </button>
            `);
            if (aiText) {
                aiText.innerHTML = tHtml('runner.freeSuccessAi');
            }
            updateAiHintUiLevel(0);
        }

        const otherFileModules = Object.keys(ctx.filesMap)
            .filter(f => f !== ctx.fileKey && f.endsWith('.py'))
            .map(f => f.replace(/\.py$/, ''));
        const usesOtherFile = otherFileModules.some(mod =>
            new RegExp(`\\b(import|from)\\s+${mod}\\b`).test(ctx.code)
        );

        recordStudyLog({
            mode: 'free',
            projectName: ctx.projectKey,
            title: `自由制作: ${ctx.projectKey}/${ctx.fileKey}`,
            statusText: '実行成功',
            badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
            isPassed: true,
            errorType: null,
            callerFile: ctx.fileKey,
            memo: usesOtherFile ? '複数ファイル連携の実行に成功' : '正常に実行完了'
        });
    }

    if (window.lucide) lucide.createIcons();
}

function formatCode() {
    const ed = document.getElementById('codeEditor');
    ed.value = ed.value.trim() + '\n';
    updateLineNumbers();
    scheduleSyntaxCheck();
    if (activeMode === 'free' && typeof scheduleProjectFileSave === 'function') {
        scheduleProjectFileSave();
    }
}

function insertSnippet(type) {
    const ed = document.getElementById('codeEditor');
    if (type === 'print') ed.value += '\nprint("こんにちは")';
    updateLineNumbers();
    scheduleSyntaxCheck();
    if (activeMode === 'free' && typeof scheduleProjectFileSave === 'function') {
        scheduleProjectFileSave();
    }
}

async function switchConsoleTab(tab) {
    const tabBtnOutput = document.getElementById('tabBtnOutput');
    const tabBtnDiff = document.getElementById('tabBtnDiff');
    const tabBtnAi = document.getElementById('tabBtnAi');
    const consoleBody = document.getElementById('consoleBody');

    [tabBtnOutput, tabBtnDiff, tabBtnAi].forEach(btn => {
        if (btn) btn.className = 'text-xs font-medium text-slate-400 hover:text-white pb-0.5 flex items-center gap-1.5';
    });

    if (tab === 'output') {
        tabBtnOutput.className = 'text-xs font-semibold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1.5';
        if (lastRunState.error) {
            consoleBody.innerHTML = `<pre class="text-rose-300 font-mono whitespace-pre-wrap">${escapeHtml(lastRunState.error)}</pre>`;
        } else if (lastRunState.output) {
            consoleBody.innerHTML = `<pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(lastRunState.output)}</pre>`;
        } else {
            consoleBody.innerHTML = `<span class="text-slate-400">実行結果がここに表示されます。</span>`;
        }
    } else if (tab === 'diff') {
        tabBtnDiff.className = 'text-xs font-semibold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1.5';
        const actual = lastRunState.output || '(未実行)';
        if (activeMode === 'free') {
            const scenario = (typeof getCurrentFreeScenario === 'function') ? getCurrentFreeScenario() : '';
            consoleBody.innerHTML = `
                <div class="text-slate-400 font-bold mb-1">シナリオ（目標）と実行結果の比較:</div>
                <div class="text-emerald-400 whitespace-pre-wrap mb-1.5">📝 シナリオ: ${escapeHtml(scenario || '(未設定 — 上のシナリオバーから入力できます)')}</div>
                <div class="text-sky-300 whitespace-pre-wrap">💻 実際の出力: ${escapeHtml(actual)}</div>
            `;
        } else {
            const task = tasks.find(t => t.id === lastWorkedTaskId);
            const expected = lastRunState.expected || task?.expected || '';
            consoleBody.innerHTML = `
                <div class="text-slate-400 font-bold mb-1">差分比較 (Diff):</div>
                <div class="text-emerald-400 whitespace-pre-wrap">+ 期待値: ${escapeHtml(expected)}</div>
                <div class="text-rose-400 whitespace-pre-wrap">- 実際の出力: ${escapeHtml(actual)}</div>
            `;
        }
    } else if (tab === 'ai') {
        tabBtnAi.className = 'text-xs font-bold text-indigo-400 border-b-2 border-indigo-500 pb-0.5 flex items-center gap-1';
        const isFree = activeMode === 'free';
        if (isFree) {
            currentAiHintLevel = 3;
        } else if (currentAiHintLevel <= 0) {
            currentAiHintLevel = Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));
        }
        const reqToken = ++aiRequestToken;
        if (typeof isAiHintLoading !== 'undefined') isAiHintLoading = true;
        adviceShownInCurrentRun = true;
        aiHintFetchedForCurrentRun = true;
        updateAiHintUiLevel(currentAiHintLevel);
        const currentError = (lastRunState.error || '').trim();
        const isCross = isCrossFileErrorState();
        const isErrorAnalysis = currentError.length > 0;
        const hasScenario = (typeof getCurrentFreeScenario === 'function') && Boolean(getCurrentFreeScenario());
        consoleBody.innerHTML = `<div class="text-indigo-400 font-bold animate-pulse">${
            isFree
                ? (isCross
                    ? `🔗 AIが2つのファイルの修正案を作成中...`
                    : isErrorAnalysis
                        ? `🚨 AIがエラー原因と修正案を作成中...`
                        : hasScenario
                            ? `📝 AIがシナリオ実現のサポートを作成中...`
                            : `🛠️ AIが制作サポート・改善案を作成中...`)
                : (isCross
                    ? `🔗 AIが2つのファイルを分析中... (ヒント ${currentAiHintLevel}/3)`
                    : isErrorAnalysis
                        ? `🚨 AIがプログラムエラーを分析中... (ヒント ${currentAiHintLevel}/3)`
                        : hasScenario
                            ? `📝 AIがシナリオから結果を予測して助言を作成中... (ヒント ${currentAiHintLevel}/3)`
                            : `🤖 AIエラー分析（ヒント ${currentAiHintLevel}/3）を取得中...`)
        }</div>`;

        const code = document.getElementById('codeEditor').value;
        try {
            const streamId = `hint_console_${reqToken}_${Date.now()}`;
            if (typeof activeAiHintStreamId !== 'undefined') {
                activeAiHintStreamId = streamId;
                activeAiHintStreamTarget = 'console';
            }
            const payload = { ...buildAiRequestPayload(code, buildCurrentAiPrompt(), currentAiHintLevel), streamId };
            const res = await invokeRust('ask_ai_hint', payload);
            if (reqToken !== aiRequestToken) return;
            if (typeof activeAiHintStreamId !== 'undefined') activeAiHintStreamId = null;
            if (activeMode === 'task' && typeof incrementTaskAiUsageCount === 'function') {
                incrementTaskAiUsageCount(lastWorkedTaskId);
            }
            if (typeof isAiHintLoading !== 'undefined') isAiHintLoading = false;
            markAdviceDisplayedInCurrentRun();
            const locked = isNextAdviceLocked();
            const unlimited = isAdviceUnlimited();
            let nextActionHtml = '';
            if (isFree) {
                nextActionHtml = `<button onclick="nextConsoleAiHintStep()" class="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold">🔄 もう一度アドバイスをもらう</button>`;
            } else if (locked) {
                // 3回目未満で1回表示したらボタン自体を消す
                nextActionHtml = '';
            } else if (currentAiHintLevel < 3) {
                nextActionHtml = `<button onclick="nextConsoleAiHintStep()" class="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold">次のヒント (${currentAiHintLevel + 1}/3) ▶</button>`;
            } else if (unlimited) {
                nextActionHtml = `<button onclick="nextConsoleAiHintStep()" class="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold">🔄 もう一度アドバイスをもらう</button>`;
            }
            const lockNoticeHtml = isFree
                ? ''
                : (locked
                    ? `<div class="mb-2 px-2 py-1 rounded bg-amber-950/60 border border-amber-700/50 text-amber-200 text-[10px]">${escapeHtml(getAdviceLockMessage())}</div>`
                    : (unlimited ? `<div class="mb-1.5 text-[10px] text-emerald-400 font-bold">🔓 3回目以降の実行：アドバイス制限なし</div>` : ''));
            const validityMemoHtml = lastRunState.aiReason
                ? `<div class="mb-2 px-2.5 py-1.5 rounded bg-indigo-950/60 border border-indigo-700/50 text-indigo-200 text-[11px]">🤖 AI妥当性メモ: ${escapeHtml(lastRunState.aiReason)}${lastRunState.aiHardcoded ? ' <span class="text-rose-300 font-bold">（丸暗記出力の疑い）</span>' : ''}</div>`
                : '';
            const consoleHeaderLabel = isFree ? 'AI制作サポート' : `AI分析 (ヒント ${currentAiHintLevel}/3)`;
            consoleBody.innerHTML = `
                <div class="flex items-center justify-between gap-2 mb-1.5">
                    <span class="text-indigo-400 font-bold flex items-center gap-1"><i data-lucide="sparkles" class="w-3.5 h-3.5"></i> ${consoleHeaderLabel}</span>
                    ${nextActionHtml}
                </div>
                ${validityMemoHtml}
                ${lockNoticeHtml}
                <div class="text-slate-300 leading-relaxed">${renderAiResultHtml(res, currentError)}</div>
            `;
            checkAiConnectionStatus(false);
        } catch (e) {
            if (reqToken !== aiRequestToken) return;
            if (typeof isAiHintLoading !== 'undefined') isAiHintLoading = false;
            updateAiHintUiLevel(currentAiHintLevel);
            consoleBody.innerHTML = `<div class="text-rose-400">AI分析の取得に失敗しました: ${escapeHtml(e?.message || e)}</div>`;
        }
    }
    if (window.lucide) lucide.createIcons();
}

function scheduleSyntaxCheck() {
    clearTimeout(syntaxCheckTimer);
    const checkToken = ++syntaxCheckToken;
    syntaxCheckTimer = setTimeout(async () => {
        if (isCodeRunning) return;
        const editor = document.getElementById('codeEditor');
        const label = document.getElementById('engineVersionLabel');
        if (!editor || !label) return;

        const code = editor.value;
        try {
            const res = await invokeRust('check_python_syntax', { code });
            // 問題・ファイル切替や後続編集が起きていれば古い結果を破棄
            if (checkToken !== syntaxCheckToken) return;

            if (res?.has_error) {
                label.innerText = `⚠ 構文エラー: ${res.error_message || '要確認'}`;
                label.className = 'text-[10px] text-rose-400 font-mono font-bold';
                if (typeof setEditorErrorLine === 'function' && typeof extractErrorLineFromText === 'function') {
                    setEditorErrorLine(extractErrorLineFromText(res.error_message));
                }
            } else {
                label.innerText = '✓ 構文OK | Python 実行エンジン';
                label.className = 'text-[10px] text-emerald-400 font-mono';
                if (typeof setEditorErrorLine === 'function') {
                    setEditorErrorLine(null);
                }
            }
        } catch (e) {
            // Tauri外ブラウザ表示時は無視
        }
    }, 400);
}

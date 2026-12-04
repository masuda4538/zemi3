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
 * 実行中の Python プロセスツリーを手動停止する
 */
async function stopCodeExecution() {
    const consoleBody = document.getElementById('consoleBody');
    try {
        const stopped = await invokeRust('stop_python_execution');
        if (stopped && consoleBody) {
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
    if (lineNumbers) {
        lineNumbers.scrollTop = editor.scrollTop;
    }
}

/**
 * 2段階自動採点の内訳バッジHTMLを生成する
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
        }">${r.passed ? '✔' : '✖'} ${escapeHtml(r.description)} (${r.earnedPoints}/${r.maxPoints})</span>
    `).join('');

    const aiReasonHtml = isPendingAi
        ? `<div class="mt-1.5 text-[11px] text-indigo-300 bg-indigo-950/50 border border-indigo-700/40 rounded px-2 py-1 animate-pulse">🤖 ローカルAIがコードの妥当性（20点）をバックグラウンドで採点中...（結果を見ながら次の編集・実行もできます）</div>`
        : (res.aiReason
            ? `<div class="mt-1.5 text-[11px] text-indigo-200 bg-indigo-950/50 border border-indigo-700/40 rounded px-2 py-1">🤖 AI妥当性メモ: ${escapeHtml(res.aiReason)}${res.aiHardcoded ? ' <span class="text-rose-300 font-bold">（丸暗記出力の疑い）</span>' : ''}</div>`
            : '');

    return `
        <div class="mt-2 p-2 rounded-lg bg-slate-900/90 border border-slate-700/70 space-y-1.5">
            <div class="flex flex-wrap items-center gap-2 text-[11px]">
                <span class="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-bold">${totalLabel}</span>
                <span class="text-slate-300">要件: <strong class="text-sky-300">${escapeHtml(bd.requirement)}/50</strong></span>
                <span class="text-slate-300">テスト: <strong class="text-emerald-300">${escapeHtml(bd.executionResult)}/30</strong> (${escapeHtml(res.tests?.passed ?? 0)}/${escapeHtml(res.tests?.total ?? 0)})</span>
                <span class="text-slate-300">AI妥当性: <strong class="text-indigo-300">${aiScoreLabel}</strong></span>
            </div>
            ${reqItemsHtml ? `<div class="flex flex-wrap gap-1">${reqItemsHtml}</div>` : ''}
            ${aiReasonHtml}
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
            <div class="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2 flex-wrap">
                <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                    <span>💡 AIの解説・ヒントを見る</span>
                </button>
                <button onclick="openDictHelpFromConsole('${escapeHtml(relatedKey)}')" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors">
                    <i data-lucide="book" class="w-3.5 h-3.5 text-brand-400"></i>
                    <span>📖 関連する辞書(${escapeHtml(relatedKey)})を引く</span>
                </button>
            </div>
        `;
    } else if (passed) {
        consoleBody.innerHTML = `
            <div class="text-emerald-400 font-bold mb-1">🎉 合格！（${escapeHtml(score)}点）要件・テスト・コード妥当性をクリアしました${speedTag}</div>
            <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</pre>
            ${breakdownHtml}
        `;
        if (aiText) {
            aiText.innerHTML = `すばらしい！${escapeHtml(score)}点で合格だよ。<br>${escapeHtml(res.aiReason || '次の課題にも挑戦してみよう！')}`;
        }
        const nextBtn = document.getElementById('btnNextHint');
        if (nextBtn) nextBtn.classList.add('hidden');
    } else if (evalStatus === 'incomplete') {
        const mechScore = (res?.evaluationBreakdown?.requirement ?? 0) + (res?.evaluationBreakdown?.executionResult ?? 0);
        consoleBody.innerHTML = `
            <div class="text-amber-300 font-bold mb-1">⚠️ 採点未完了（第1段階: ${escapeHtml(mechScore)}/80点 / AI妥当性評価が未接続）${speedTag}</div>
            <div class="text-slate-300 text-[11px] mb-1">ローカルAI（Ollama）が接続できないため最終合否は確定していません。第1段階（機械的テスト）の結果を確認できます。</div>
            <div class="text-slate-400">出力結果: <span class="text-slate-100 font-bold whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</span></div>
            ${breakdownHtml}
            <div class="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2 flex-wrap">
                <button onclick="runCode()" class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5">
                    <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                    <span>🔄 AI採点を再試行する</span>
                </button>
                <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                    <span>💡 簡易ヒントを見る</span>
                </button>
            </div>
        `;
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
            <div class="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2 flex-wrap">
                ${jumpBtnHtml}
                <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                    <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                    <span>${isRuntimeErr ? '🚨 AIでエラー原因を分析する' : '💡 AIの解説・ヒントを見る'}</span>
                </button>
                <button onclick="openDictHelpFromConsole('${escapeHtml(relatedKey)}')" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors">
                    <i data-lucide="book" class="w-3.5 h-3.5 text-brand-400"></i>
                    <span>📖 関連する辞書(${escapeHtml(relatedKey)})を引く</span>
                </button>
            </div>
        `;
    }

    if (window.lucide) lucide.createIcons();
}

/**
 * 第2段階（AI妥当性評価：20点）をバックグラウンドで非同期実行し、完了後に最終結果を反映する
 */
async function runStage2AiFinalizeAsync(task, entryName, code, stage1Res, token, stage1ElapsedMs) {
    try {
        const fin = await invokeRust('finalize_task_grade_with_ai', {
            taskId: task.taskId || `task_python_00${task.id}`,
            taskTitle: task.title,
            taskDescription: task.desc,
            expectedSummary: task.expected,
            code,
            requirementScore: stage1Res?.evaluationBreakdown?.requirement ?? 0,
            executionResultScore: stage1Res?.evaluationBreakdown?.executionResult ?? 0,
            failedTests: stage1Res?.tests?.failed ?? 0,
            isKidMode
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

        renderTaskGradeConsole(task, entryName, merged, stage1ElapsedMs);

        if (merged.isPassed) {
            recordPassedTaskId(task.id);
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
                title: task.title,
                statusText: '合格',
                badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                isPassed: true,
                score: merged.score,
                evaluationStatus: 'completed',
                errorType: null,
                callerFile: entryName,
                memo: merged.aiReason || '2段階採点をクリア'
            });
        } else if (merged.evaluationStatus === 'incomplete') {
            const mechScore = (merged.evaluationBreakdown?.requirement ?? 0) + (merged.evaluationBreakdown?.executionResult ?? 0);
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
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
            recordStudyLog({
                mode: 'task',
                taskId: task.taskId,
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
            if (aiPreferences?.autoHintOnError !== false) {
                fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), aiPreferences?.defaultHintLevel || 1);
            }
        }
    } catch (e) {
        if (token !== gradeFinalizeToken) return;
        console.warn('第2段階AI採点エラー:', e);
    }
}

async function runCode() {
    if (isCodeRunning) return;

    const code = document.getElementById('codeEditor').value;
    const consoleBody = document.getElementById('consoleBody');
    const aiText = document.getElementById('aiAdviceText');

    invalidateAsyncRequests();
    const myGradeToken = gradeFinalizeToken;
    resetLastRunState();
    resetAiHintLevel();
    aiHintFetchedForCurrentRun = false;
    setRunUiState(true);

    const tabBtnOutput = document.getElementById('tabBtnOutput');
    const tabBtnDiff = document.getElementById('tabBtnDiff');
    const tabBtnAi = document.getElementById('tabBtnAi');
    [tabBtnOutput, tabBtnDiff, tabBtnAi].forEach(btn => {
        if (btn) btn.className = 'text-xs font-bold text-slate-400 hover:text-white pb-0.5 flex items-center gap-1';
    });
    if (tabBtnOutput) {
        tabBtnOutput.className = 'text-xs font-bold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1';
    }

    consoleBody.innerHTML = `<div class="text-amber-400 font-bold">⏳ Python を実行中...</div>`;
    const startedAt = performance.now();

    try {
        if (activeMode === 'task') {
            const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
            const entryName = `task_${task.id}.py`;
            userTaskCodes[task.id] = code;
            try { localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes)); } catch (e) {}

            // 第1段階（要件50 + テスト30）のみ即時実行し、1秒以内に結果を表示する
            const res = await invokeRust('grade_task_stage1', {
                taskId: task.taskId || `task_python_00${task.id}`,
                code,
                requirements: task.requirements,
                testCases: task.testCases,
                limits: task.limits || { timeoutMs: 5000, maxOutputBytes: 1048576 }
            });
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

            if (res?.evaluationStatus === 'pending_ai') {
                // ボタン操作をブロックせず、第2段階（AI妥当性20点）を非同期で追走させる
                runStage2AiFinalizeAsync(task, entryName, code, res, myGradeToken, elapsedMs);
            } else {
                const isStopped = res?.executionStatus === 'stopped';
                recordStudyLog({
                    mode: 'task',
                    taskId: task.taskId,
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
                if (!isStopped && aiPreferences?.autoHintOnError !== false) {
                    fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), aiPreferences?.defaultHintLevel || 1);
                }
            }
        } else {
            // 自由制作モード（マルチファイル対応・差分ファイル保存＋標準入力対応）
            const proj = projectsData[currentProjectKey];
            if (proj && currentFileKey) {
                proj.files[currentFileKey] = code;
                if (typeof formatNowStamp === 'function') {
                    proj.updated = formatNowStamp();
                }
            }

            const filesMap = proj ? proj.files : { [currentFileKey]: code };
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

            // 2. 作業フォルダ内で現在のファイルを実行（別ファイル import ＋ 標準入力 stdin 対応）
            const res = await invokeRust('run_project_file', {
                projectDir,
                entryFile: currentFileKey,
                stdinInput: stdinPayload
            });
            const elapsedMs = Math.round(performance.now() - startedAt);
            const outText = (res?.output ?? '').toString();
            const errText = (res?.error ?? '').toString().trim();
            const execStatus = res?.execution_status || 'completed';
            const errType = res?.error_type || null;

            // 3. Traceback を解析し、別ファイル起因なら呼び出し先コードも取得
            const trace = parsePythonTraceback(errText, currentFileKey, filesMap);
            let calleeCode = '';
            if (errText && trace.errorFile && trace.errorFile !== trace.callerFile) {
                calleeCode = filesMap[trace.errorFile] ?? '';
                if (!calleeCode) {
                    calleeCode = await invokeRust('read_project_file', {
                        projectName: currentProjectKey,
                        fileName: trace.errorFile
                    }).catch(() => '');
                }
            }

            lastRunState = {
                code,
                output: outText,
                expected: '',
                passed: Boolean(res?.success) && !errText,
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

            if (execStatus === 'stopped') {
                consoleBody.innerHTML = `
                    <div class="text-amber-400 font-bold mb-1">⏹ 実行を手動で停止しました (${escapeHtml(currentProjectKey)} / ${escapeHtml(currentFileKey)})</div>
                    ${outText ? `<pre class="text-slate-300 font-mono whitespace-pre-wrap">${escapeHtml(outText)}</pre>` : ''}
                `;
                recordStudyLog({
                    mode: 'free',
                    title: `自由制作: ${currentProjectKey}/${currentFileKey}`,
                    statusText: '手動停止',
                    badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
                    isPassed: false,
                    errorType: null,
                    callerFile: currentFileKey,
                    memo: '実行を手動停止しました'
                });
            } else if (errText || !res?.success) {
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
                    ? '⏱ タイムアウト（5秒超過）のため停止しました'
                    : (execStatus === 'output_limit'
                        ? '📦 出力サイズ上限（1 MiB）到達のため停止しました'
                        : '❌ プログラムエラー');

                const eofGuide = errText.includes('EOFError')
                    ? `<div class="mb-2 p-2 rounded bg-sky-950/70 border border-sky-500/40 text-sky-200 text-[11px]">💡 <strong>input() の入力値が足りません：</strong>上の「⌨ 標準入力 (input用)」欄にテストしたい文字（複数回なら改行区切り）を入れてからもう一度「うごかす！」を押してみよう！</div>`
                    : '';

                consoleBody.innerHTML = `
                    <div class="text-rose-400 font-bold mb-1">${statusHeadline} (プロジェクト: ${escapeHtml(currentProjectKey)} / ${escapeHtml(currentFileKey)}) <span class="text-[10px] text-slate-400 font-normal">(${elapsedMs}ms)</span></div>
                    ${crossNotice}
                    ${eofGuide}
                    ${outText ? `<pre class="text-slate-300 font-mono whitespace-pre-wrap mb-2">${escapeHtml(outText)}</pre>` : ''}
                    <pre class="p-2 rounded bg-rose-950/60 border border-rose-500/30 text-rose-200 font-mono whitespace-pre-wrap">${escapeHtml(errText)}</pre>
                    <div class="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2 flex-wrap">
                        ${jumpBtns.join('')}
                        <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                            <span>${isCross ? '🔗 AIで両コードを分析する' : '🚨 AIでエラー原因を分析する'}</span>
                        </button>
                    </div>
                `;
                recordStudyLog({
                    mode: 'free',
                    title: `自由制作: ${currentProjectKey}/${currentFileKey}`,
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
                    fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), aiPreferences?.defaultHintLevel || 1);
                }
            } else {
                const hasScenario = Boolean((proj?.scenario || '').trim());
                const scenarioActionHtml = hasScenario
                    ? `<div class="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2 flex-wrap">
                        <button onclick="openAiHelpFromConsole()" class="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-transform active:scale-95">
                            <i data-lucide="sparkles" class="w-3.5 h-3.5"></i>
                            <span>📝 シナリオに沿ってAIに予測・助言をもらう</span>
                        </button>
                        <button onclick="openPromptReaderModal('free')" class="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold">
                            📄 シナリオを確認・編集
                        </button>
                    </div>`
                    : `<div class="mt-3 pt-2.5 border-t border-slate-800 flex items-center gap-2 flex-wrap">
                        <button onclick="openPromptReaderModal('free')" class="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 rounded-lg text-xs font-bold">
                            ＋ シナリオを書いて AI に結果を予測・助言してもらう
                        </button>
                    </div>`;

                consoleBody.innerHTML = `
                    <div class="text-emerald-400 font-bold mb-1">✔ 実行が完了しました (プロジェクト: ${escapeHtml(currentProjectKey)} / ${escapeHtml(currentFileKey)}) <span class="text-[10px] text-slate-400 font-normal">(${elapsedMs}ms)</span></div>
                    <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(outText || '(出力なし)')}</pre>
                    ${scenarioActionHtml}
                `;
                if (hasScenario) {
                    // 実行結果の即時表示を止めず、バックグラウンドでシナリオ予測・助言（Lv.1）を取得
                    fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), 1);
                } else {
                    if (aiText) {
                        aiText.innerHTML = '正常に実行できたね！シナリオを設定すると、AIが目指す結果を予測して改善アイデアや修正ポイントを助言してくれるよ。';
                    }
                    const nextBtn = document.getElementById('btnNextHint');
                    if (nextBtn) nextBtn.classList.add('hidden');
                }

                const otherFileModules = Object.keys(filesMap)
                    .filter(f => f !== currentFileKey && f.endsWith('.py'))
                    .map(f => f.replace(/\.py$/, ''));
                const usesOtherFile = otherFileModules.some(mod =>
                    new RegExp(`\\b(import|from)\\s+${mod}\\b`).test(code)
                );

                recordStudyLog({
                    mode: 'free',
                    title: `自由制作: ${currentProjectKey}/${currentFileKey}`,
                    statusText: '実行成功',
                    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                    isPassed: true,
                    errorType: null,
                    callerFile: currentFileKey,
                    memo: usesOtherFile ? '複数ファイル連携の実行に成功' : '正常に実行完了'
                });
            }
        }
    } catch (err) {
        const msg = err?.message || String(err);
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
        setRunUiState(false);
        if (window.lucide) lucide.createIcons();
    }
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
        if (btn) btn.className = 'text-xs font-bold text-slate-400 hover:text-white pb-0.5 flex items-center gap-1';
    });

    if (tab === 'output') {
        tabBtnOutput.className = 'text-xs font-bold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1';
        if (lastRunState.error) {
            consoleBody.innerHTML = `<pre class="text-rose-300 font-mono whitespace-pre-wrap">${escapeHtml(lastRunState.error)}</pre>`;
        } else if (lastRunState.output) {
            consoleBody.innerHTML = `<pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(lastRunState.output)}</pre>`;
        } else {
            consoleBody.innerHTML = `<span class="text-slate-400">実行結果がここに表示されます。</span>`;
        }
    } else if (tab === 'diff') {
        tabBtnDiff.className = 'text-xs font-bold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1';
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
        const reqToken = ++aiRequestToken;
        const currentError = (lastRunState.error || '').trim();
        const isCross = isCrossFileErrorState();
        const isErrorAnalysis = currentError.length > 0;
        const hasScenario = (typeof getCurrentFreeScenario === 'function') && Boolean(getCurrentFreeScenario());
        consoleBody.innerHTML = `<div class="text-indigo-400 font-bold animate-pulse">${
            isCross
                ? `🔗 AIが2つのファイルを分析中... (ヒント ${currentAiHintLevel}/3)`
                : isErrorAnalysis
                    ? `🚨 AIがプログラムエラーを分析中... (ヒント ${currentAiHintLevel}/3)`
                    : hasScenario
                        ? `📝 AIがシナリオから結果を予測して助言を作成中... (ヒント ${currentAiHintLevel}/3)`
                        : `🤖 AIエラー分析（ヒント ${currentAiHintLevel}/3）を取得中...`
        }</div>`;

        const code = document.getElementById('codeEditor').value;
        try {
            const payload = buildAiRequestPayload(code, buildCurrentAiPrompt(), currentAiHintLevel);
            const res = await invokeRust('ask_ai_hint', payload);
            if (reqToken !== aiRequestToken) return;
            consoleBody.innerHTML = `
                <div class="flex items-center justify-between mb-1.5">
                    <span class="text-indigo-400 font-bold flex items-center gap-1"><i data-lucide="sparkles" class="w-3.5 h-3.5"></i> AI分析 (ヒント ${currentAiHintLevel}/3)</span>
                    ${currentAiHintLevel < 3 ? `<button onclick="nextConsoleAiHintStep()" class="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold">次のヒント (${currentAiHintLevel + 1}/3) ▶</button>` : ''}
                </div>
                <div class="text-slate-300 leading-relaxed">${renderAiResultHtml(res, currentError)}</div>
            `;
            checkAiConnectionStatus(false);
        } catch (e) {
            if (reqToken !== aiRequestToken) return;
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
            } else {
                label.innerText = '✓ 構文OK | Python 実行エンジン';
                label.className = 'text-[10px] text-emerald-400 font-mono';
            }
        } catch (e) {
            // Tauri外ブラウザ表示時は無視
        }
    }, 400);
}

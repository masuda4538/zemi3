// ===================================================================
// AI (Ollama) 稼働ステータス監視 & 3段階（単一・両コード参照）エラー/差分分析
// ===================================================================

function isCrossFileErrorState() {
    return Boolean(
        (lastRunState.error || '').trim() &&
        lastRunState.errorFile &&
        lastRunState.callerFile &&
        lastRunState.errorFile !== lastRunState.callerFile &&
        lastRunState.errorCode
    );
}

function ensureAiStatusUi() {
    const aiPanelBtn = document.getElementById('headerAiPanelBtn');
    if (aiPanelBtn && !document.getElementById('aiStatusBadge')) {
        const badge = document.createElement('button');
        badge.id = 'aiStatusBadge';
        badge.type = 'button';
        badge.onclick = () => checkAiConnectionStatus(true);
        badge.title = 'クリックでAI (Ollama) の接続状態を再確認';
        badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-slate-200/60 dark:bg-slate-800/80 text-slate-500 border-slate-300/60 dark:border-slate-700/60';
        badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-slate-400"></span><span>AI確認中...</span>';
        aiPanelBtn.parentNode.insertBefore(badge, aiPanelBtn);
    }

    const rightAiBox = document.getElementById('rightAiBox');
    if (rightAiBox && !document.getElementById('aiPanelStatusLine')) {
        const line = document.createElement('div');
        line.id = 'aiPanelStatusLine';
        line.className = 'flex items-center justify-between text-[10px] px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-indigo-200/70 dark:border-indigo-800/60 text-slate-500';
        line.innerHTML = '<span>接続先を確認中...</span>';
        const adviceEl = document.getElementById('aiAdviceText');
        if (adviceEl) {
            rightAiBox.insertBefore(line, adviceEl);
        } else {
            rightAiBox.appendChild(line);
        }
    }
}

async function checkAiConnectionStatus(manual = false) {
    ensureAiStatusUi();
    const badge = document.getElementById('aiStatusBadge');
    const panelLine = document.getElementById('aiPanelStatusLine');

    if (manual && badge) {
        badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span><span>確認中...</span>';
    }

    try {
        const res = await invokeRust('check_ai_status');
        if (res?.running && res?.model_installed) {
            if (badge) {
                badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30';
                badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span><span>AI稼働中 (${escapeHtml(res.model_name)})</span>`;
            }
            if (panelLine) {
                panelLine.innerHTML = `<span class="text-emerald-600 dark:text-emerald-400 font-bold">● Ollama 接続OK (${escapeHtml(res.model_name)})</span><button onclick="checkAiConnectionStatus(true)" class="underline text-slate-400 hover:text-slate-600">再確認</button>`;
            }
        } else if (res?.running && !res?.model_installed) {
            if (badge) {
                badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30';
                badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span><span>モデル未導入</span>';
            }
            if (panelLine) {
                panelLine.innerHTML = `<span class="text-amber-600 dark:text-amber-400 font-bold">● ${escapeHtml(res.model_name)} 未導入</span><span class="flex items-center gap-2"><button onclick="switchView('settings')" class="underline text-indigo-500 hover:text-indigo-700 font-bold">取得する</button><button onclick="checkAiConnectionStatus(true)" class="underline text-slate-400 hover:text-slate-600">再確認</button></span>`;
            }
            updateAiManagerConnectionLabel('model_missing', res.model_name);
        } else {
            if (badge) {
                badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30';
                badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-rose-500"></span><span>AI未接続</span>';
            }
            if (panelLine) {
                panelLine.innerHTML = '<span class="text-rose-500 font-bold">● Ollama 未起動（簡易分析で動作中）</span><button onclick="checkAiConnectionStatus(true)" class="underline text-slate-400 hover:text-slate-600">再確認</button>';
            }
            updateAiManagerConnectionLabel('offline', res?.model_name || 'gemma3:4b');
        }
        if (res?.running && res?.model_installed) {
            updateAiManagerConnectionLabel('ready', res.model_name);
        }
    } catch (e) {
        if (badge) {
            badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-slate-200/70 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700';
            badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-slate-400"></span><span>AIオフライン</span>';
        }
        updateAiManagerConnectionLabel('offline', 'gemma3:4b');
    }
}

let aiDownloadPollTimer = null;

function formatBytesHuman(bytes) {
    if (!bytes || bytes <= 0) return '0 MB';
    const gb = bytes / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(2)} GB`;
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
}

function updateAiManagerConnectionLabel(status, modelName) {
    const textEl = document.getElementById('aiManagerStatusText');
    const startBtn = document.getElementById('btnStartAiDownload');
    if (!textEl) return;

    if (status === 'ready') {
        textEl.innerText = `🟢 導入済み・利用可能（${modelName} / オフラインでも動作します）`;
        if (startBtn) startBtn.innerHTML = '<i data-lucide="check-circle" class="w-3.5 h-3.5"></i><span>導入済み（再確認・更新）</span>';
    } else if (status === 'model_missing') {
        textEl.innerText = navigator.onLine
            ? `🟡 Ollama は起動中ですが ${modelName} が未導入です。下のボタンから取得できます。`
            : `🟡 AIモデル未導入（オフラインのためダウンロード待ち）。基本機能はそのまま使えます。`;
    } else {
        textEl.innerText = navigator.onLine
            ? '🔴 Ollama が起動していません（起動するとローカルAIが利用でき、モデルの自動取得も可能です）。'
            : '🔴 オフラインかつ Ollama 未起動です（簡易ヒントと機械的採点で動作中）。';
    }
    if (window.lucide) lucide.createIcons();
}

function renderAiDownloadProgress(prog) {
    const wrap = document.getElementById('aiDownloadProgressWrap');
    const stepEl = document.getElementById('aiDownloadStepLabel');
    const sizeEl = document.getElementById('aiDownloadSizeLabel');
    const barEl = document.getElementById('aiDownloadProgressBar');
    const errBox = document.getElementById('aiDownloadErrorBox');
    const startBtn = document.getElementById('btnStartAiDownload');
    const cancelBtn = document.getElementById('btnCancelAiDownload');
    if (!wrap || !prog) return;

    if (prog.state === 'downloading') {
        wrap.classList.remove('hidden');
        if (errBox) errBox.classList.add('hidden');
        if (startBtn) startBtn.classList.add('hidden');
        if (cancelBtn) cancelBtn.classList.remove('hidden');
        if (stepEl) stepEl.innerText = prog.statusText || 'ダウンロード中...';
        const pct = Math.round(prog.percent || 0);
        if (sizeEl) {
            sizeEl.innerText = prog.totalBytes > 0
                ? `${pct}% (${formatBytesHuman(prog.completedBytes)} / ${formatBytesHuman(prog.totalBytes)})`
                : `${pct}%`;
        }
        if (barEl) barEl.style.width = `${pct}%`;
    } else if (prog.state === 'completed') {
        wrap.classList.remove('hidden');
        if (errBox) errBox.classList.add('hidden');
        if (startBtn) startBtn.classList.remove('hidden');
        if (cancelBtn) cancelBtn.classList.add('hidden');
        if (stepEl) stepEl.innerText = prog.statusText || '導入完了！';
        if (sizeEl) sizeEl.innerText = '100%';
        if (barEl) barEl.style.width = '100%';
        stopAiDownloadPolling();
        checkAiConnectionStatus(true);
    } else if (prog.state === 'cancelled') {
        wrap.classList.remove('hidden');
        if (startBtn) startBtn.classList.remove('hidden');
        if (cancelBtn) cancelBtn.classList.add('hidden');
        if (stepEl) stepEl.innerText = prog.statusText || '中断しました';
        stopAiDownloadPolling();
    } else if (prog.state === 'error') {
        wrap.classList.add('hidden');
        if (startBtn) startBtn.classList.remove('hidden');
        if (cancelBtn) cancelBtn.classList.add('hidden');
        if (errBox) {
            errBox.classList.remove('hidden');
            errBox.innerText = `⚠️ ${prog.statusText}: ${prog.errorMessage || '原因不明のエラー'}`;
        }
        stopAiDownloadPolling();
    }
}

function stopAiDownloadPolling() {
    if (aiDownloadPollTimer) {
        clearInterval(aiDownloadPollTimer);
        aiDownloadPollTimer = null;
    }
}

async function startAiModelDownloadUi() {
    if (!navigator.onLine) {
        const errBox = document.getElementById('aiDownloadErrorBox');
        if (errBox) {
            errBox.classList.remove('hidden');
            errBox.innerText = '⚠️ 現在オフラインのためモデルを取得できません。オンライン接続後に再試行してください。';
        }
        return;
    }
    try {
        const prog = await invokeRust('start_ai_model_download');
        renderAiDownloadProgress(prog);
        stopAiDownloadPolling();
        aiDownloadPollTimer = setInterval(async () => {
            try {
                const st = await invokeRust('get_ai_model_download_status');
                renderAiDownloadProgress(st);
            } catch (e) {
                stopAiDownloadPolling();
            }
        }, 700);
    } catch (e) {
        const errBox = document.getElementById('aiDownloadErrorBox');
        if (errBox) {
            errBox.classList.remove('hidden');
            errBox.innerText = `⚠️ ダウンロード開始に失敗しました: ${e?.message || e}`;
        }
    }
}

async function cancelAiModelDownloadUi() {
    try {
        const prog = await invokeRust('cancel_ai_model_download');
        renderAiDownloadProgress(prog);
    } catch (e) {
        console.warn('キャンセルエラー:', e);
    }
}

function ensureAiHintControls() {
    const rightAiBox = document.getElementById('rightAiBox');
    if (!rightAiBox) return;

    let badge = document.getElementById('aiHintLevelBadge');
    if (!badge) {
        const spans = rightAiBox.querySelectorAll('span');
        spans.forEach(s => {
            if (s.innerText.includes('ヒント')) {
                s.id = 'aiHintLevelBadge';
                badge = s;
            }
        });
    }

    if (!document.getElementById('btnNextHint')) {
        const footer = document.createElement('div');
        footer.className = 'pt-2 border-t border-indigo-200/60 dark:border-indigo-800/60 flex items-center justify-between gap-2';
        footer.innerHTML = `
            <span class="text-[10px] text-slate-400" id="aiHintStepDesc">第1段階: 着眼点</span>
            <button id="btnNextHint" onclick="nextAiHintStep()" class="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[11px] font-bold flex items-center gap-1 shadow-xs transition-transform active:scale-95">
                <span>次のヒント (2/3)</span>
                <i data-lucide="chevron-right" class="w-3 h-3"></i>
            </button>
        `;
        rightAiBox.appendChild(footer);
        if (window.lucide) lucide.createIcons();
    }
}

function resetAiHintLevel() {
    currentAiHintLevel = aiPreferences?.defaultHintLevel || 1;
    updateAiHintUiLevel(currentAiHintLevel);
}

/**
 * 自由制作モードで現在選択中プロジェクトのシナリオを取得する
 */
function getCurrentFreeScenario() {
    if (activeMode !== 'free') return '';
    return (projectsData[currentProjectKey]?.scenario || '').trim();
}

function updateAiHintUiLevel(level) {
    ensureAiHintControls();
    const badge = document.getElementById('aiHintLevelBadge');
    const stepDesc = document.getElementById('aiHintStepDesc');
    const nextBtn = document.getElementById('btnNextHint');
    const isCross = isCrossFileErrorState();
    const isErrMode = Boolean((lastRunState.error || '').trim());
    const hasScenario = Boolean(getCurrentFreeScenario());

    if (badge) badge.innerText = `ヒント ${level}/3`;
    if (stepDesc) {
        const descs = isCross
            ? ['第1段階: 関係ファイルと場所', '第2段階: 両コードの原因解説', '第3段階: 双方の修正提案']
            : isErrMode
                ? ['第1段階: エラーの意味と場所', '第2段階: エラーの原因解説', '第3段階: 具体的な修正コード']
                : hasScenario
                    ? ['第1段階: シナリオ予測と着眼点', '第2段階: 予測とのズレ・改善点', '第3段階: シナリオ実現の修正コード']
                    : ['第1段階: 着眼点', '第2段階: 考え方・原因', '第3段階: 具体的な修正コード'];
        stepDesc.innerText = descs[level - 1] || '';
    }
    if (nextBtn) {
        if (level < 3) {
            nextBtn.classList.remove('hidden');
            nextBtn.innerHTML = `<span>次のヒント (${level + 1}/3)</span><i data-lucide="chevron-right" class="w-3 h-3"></i>`;
        } else {
            nextBtn.classList.add('hidden');
        }
        if (window.lucide) lucide.createIcons();
    }
}

function buildCurrentAiPrompt() {
    if (activeMode === 'task') {
        const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
        let prompt = `${task.title}: ${task.desc}\n期待される出力: ${task.expected}`;
        if (lastRunState.output) prompt += `\n実際の出力: ${lastRunState.output}`;
        if (lastRunState.error) prompt += `\nエラー内容: ${lastRunState.error}`;
        return prompt;
    }
    const proj = projectsData[currentProjectKey];
    let prompt = `自由制作プロジェクト: ${currentProjectKey}（実行ファイル: ${lastRunState.callerFile || currentFileKey}）`;
    if (proj?.desc) prompt += `\n概要: ${proj.desc}`;
    if (proj?.scenario && proj.scenario.trim()) prompt += `\nシナリオ: ${proj.scenario.trim()}`;
    if (lastRunState.output) prompt += `\n実際の出力: ${lastRunState.output}`;
    if (lastRunState.errorFile && lastRunState.errorFile !== lastRunState.callerFile) {
        prompt += `\nエラー発生ファイル: ${lastRunState.errorFile}`;
    }
    if (lastRunState.error) prompt += `\nエラー内容: ${lastRunState.error}`;
    return prompt;
}

function buildAiRequestPayload(userCode, taskPrompt, level) {
    const currentError = (lastRunState.error || '').trim();
    const isErrorAnalysis = currentError.length > 0;
    const isCross = isCrossFileErrorState();
    const scenario = getCurrentFreeScenario();

    // 実行直後に別ファイルへ切り替えても、必ず呼び出し元コード（lastRunState.code）を基準にする
    const effectiveCallerCode = (isCross && lastRunState.code) ? lastRunState.code : userCode;

    return {
        userCode: effectiveCallerCode,
        taskPrompt,
        hintLevel: level,
        errorMessage: isErrorAnalysis ? currentError : null,
        isKidMode,
        callerFile: lastRunState.callerFile || (activeMode === 'free' ? currentFileKey : `task_${lastWorkedTaskId}.py`),
        callerLine: lastRunState.callerLine || null,
        errorFile: isCross ? lastRunState.errorFile : null,
        errorCode: isCross ? lastRunState.errorCode : null,
        errorLine: lastRunState.errorLine || null,
        scenario: scenario || null,
        actualOutput: lastRunState.output || null
    };
}

function renderAiResultHtml(res, currentError) {
    const hint = res?.hint || (typeof res === 'string' ? res : '');
    const isOllama = res?.source === 'ollama';
    const isCross = res?.analysis_type === 'cross_file_error' || isCrossFileErrorState();
    const isScenarioReview = res?.analysis_type === 'scenario_review';
    const isErrResult = isCross || res?.analysis_type === 'error' || currentError.length > 0;
    const hasScenario = Boolean(getCurrentFreeScenario());

    const sourceBadge = isOllama
        ? '<span class="inline-block px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">⚡ Ollama (gemma3:4b)</span>'
        : '<span class="inline-block px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-bold">📝 簡易分析</span>';

    const modeBadge = isCross
        ? '<span class="inline-block px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[10px] font-bold">🔗 両コード参照分析</span>'
        : isErrResult
            ? '<span class="inline-block px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold">🚨 エラー内容分析</span>'
            : isScenarioReview
                ? '<span class="inline-block px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 text-[10px] font-bold">📝 シナリオ予測・助言</span>'
                : '<span class="inline-block px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-bold">🤔 出力の差分分析</span>';

    const scenarioSubBadge = (hasScenario && !isScenarioReview)
        ? '<span class="inline-block px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 text-[10px] font-bold">📝 シナリオ参照</span>'
        : '';

    const relationBanner = isCross
        ? `<div class="mb-2 p-1.5 rounded bg-purple-100/70 dark:bg-purple-950/60 border border-purple-300/60 dark:border-purple-700/60 text-[10px] text-purple-900 dark:text-purple-200 font-mono">
            📄 ${escapeHtml(lastRunState.callerFile)}${lastRunState.callerLine ? `:${lastRunState.callerLine}行目` : ''}
            → ⚠️ ${escapeHtml(lastRunState.errorFile)}${lastRunState.errorLine ? `:${lastRunState.errorLine}行目` : ''}
           </div>`
        : '';

    const errSummary = isErrResult && currentError
        ? `<div class="mb-2 p-1.5 rounded bg-rose-950/80 text-rose-200 font-mono text-[10px] border border-rose-500/40 overflow-x-auto whitespace-pre-wrap">${escapeHtml(currentError.split('\n').slice(-2).join('\n'))}</div>`
        : '';

    let jumpButtonsHtml = '';
    if (isErrResult && typeof jumpToErrorLine === 'function') {
        const btns = [];
        if (isCross && lastRunState.errorFile) {
            const eLine = lastRunState.errorLine || 1;
            btns.push(
                `<button onclick="jumpToErrorLine('${escapeHtml(lastRunState.errorFile)}', ${eLine})" class="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-bold transition-colors">👉 ${escapeHtml(lastRunState.errorFile)} の ${eLine}行目を開く</button>`
            );
            const cLine = lastRunState.callerLine || 1;
            btns.push(
                `<button onclick="jumpToErrorLine('${escapeHtml(lastRunState.callerFile)}', ${cLine})" class="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded text-[10px] font-bold transition-colors">📄 ${escapeHtml(lastRunState.callerFile)} の ${cLine}行目を開く</button>`
            );
        } else if (lastRunState.errorLine) {
            const targetFile = lastRunState.errorFile || lastRunState.callerFile || currentFileKey;
            btns.push(
                `<button onclick="jumpToErrorLine('${escapeHtml(targetFile)}', ${lastRunState.errorLine})" class="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-bold transition-colors">👉 ${lastRunState.errorLine}行目へ移動</button>`
            );
        }
        if (btns.length > 0) {
            jumpButtonsHtml = `<div class="mt-2.5 pt-2 border-t border-indigo-200/50 dark:border-indigo-800/50 flex flex-wrap gap-1.5">${btns.join('')}</div>`;
        }
    }

    return `<div class="mb-1.5 flex items-center gap-1.5 flex-wrap">${modeBadge}${scenarioSubBadge}${sourceBadge}</div>${relationBanner}${errSummary}${formatHintMarkdown(hint)}${jumpButtonsHtml}`;
}

async function nextAiHintStep() {
    if (currentAiHintLevel < 3) {
        currentAiHintLevel++;
        updateAiHintUiLevel(currentAiHintLevel);
        const code = document.getElementById('codeEditor').value;
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    }
}

async function nextConsoleAiHintStep() {
    if (currentAiHintLevel < 3) {
        currentAiHintLevel++;
        updateAiHintUiLevel(currentAiHintLevel);
        await switchConsoleTab('ai');
    }
}

async function fetchAiHintIntoPanel(userCode, taskPrompt, level = 1) {
    const reqToken = ++aiRequestToken;
    ensureAiStatusUi();
    ensureAiHintControls();
    updateAiHintUiLevel(level);

    const aiText = document.getElementById('aiAdviceText');
    if (!aiText) return;

    const currentError = (lastRunState.error || '').trim();
    const isCross = isCrossFileErrorState();
    const isErrorAnalysis = currentError.length > 0;
    const hasScenario = Boolean(getCurrentFreeScenario());

    aiText.innerHTML = `<span class="text-indigo-500 font-bold animate-pulse">${
        isCross
            ? `🔗 AIが2つのファイル (${escapeHtml(lastRunState.callerFile)} & ${escapeHtml(lastRunState.errorFile)}) を分析中... (${level}/3)`
            : isErrorAnalysis
                ? `🚨 AIがプログラムエラーを分析中... (${level}/3)`
                : hasScenario
                    ? `📝 AIがシナリオから結果を予測して助言を作成中... (${level}/3)`
                    : `AIがヒント(${level}/3)を分析中...`
    }</span>`;

    try {
        const payload = buildAiRequestPayload(userCode, taskPrompt, level);
        const res = await invokeRust('ask_ai_hint', payload);

        // 問題・ファイル切替や再実行が起きていれば古い応答を破棄
        if (reqToken !== aiRequestToken) return;

        if (res?.hint || typeof res === 'string') {
            aiText.innerHTML = renderAiResultHtml(res, currentError);
            aiHintFetchedForCurrentRun = true;
            checkAiConnectionStatus(false);
            return;
        }
    } catch (e) {
        if (reqToken !== aiRequestToken) return;
        console.warn('AI Hint Error:', e);
    }

    if (reqToken !== aiRequestToken) return;
    aiText.innerHTML = 'エラーメッセージや計算式、文字列のつなぎ方を見直してみよう！';
}

/**
 * 現在のレイアウト配置（左ドック / 右ドック / 下コンソール / 右ドロワー）に合わせてAIパネルを表示する
 */
function revealAiPanelInCurrentLayout() {
    if (layoutConfig?.aiPos === 'bottom') {
        if (typeof switchConsoleTab === 'function') switchConsoleTab('ai');
        return 'bottom';
    }
    const rightAiBox = document.getElementById('rightAiBox');
    const leftDock = document.getElementById('editorLeftDock');
    const rightDock = document.getElementById('editorRightDock');

    if (layoutConfig?.aiPos === 'left' && leftDock) {
        leftDock.classList.remove('hidden');
        if (rightAiBox) {
            rightAiBox.classList.remove('hidden');
            rightAiBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return 'left';
    }
    if (layoutConfig?.aiPos === 'right' && rightDock && window.innerWidth >= 1024) {
        rightDock.classList.remove('hidden');
        if (rightAiBox) {
            rightAiBox.classList.remove('hidden');
            rightAiBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return 'right';
    }

    const panel = document.getElementById('detailPanel');
    if (panel) {
        isDetailOpen = true;
        panel.classList.remove('translate-x-full');
    }
    if (rightAiBox) {
        rightAiBox.classList.remove('hidden');
        rightAiBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    return 'drawer';
}

/**
 * 自由制作シナリオをもとに、AIパネルを開いて予測・助言を新規取得する
 */
async function openAiScenarioReview() {
    const code = document.getElementById('codeEditor')?.value || '';
    const loc = revealAiPanelInCurrentLayout();
    ensureAiStatusUi();
    ensureAiHintControls();
    resetAiHintLevel();
    if (loc !== 'bottom') {
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    }
}

async function openAiHelpFromConsole() {
    const code = document.getElementById('codeEditor').value;
    const loc = revealAiPanelInCurrentLayout();
    ensureAiStatusUi();
    ensureAiHintControls();

    if (loc !== 'bottom' && !aiHintFetchedForCurrentRun) {
        resetAiHintLevel();
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    }
}
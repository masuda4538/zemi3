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
    // ヘッダー上の AI 稼働ステータスバッジおよび旧パネル行は非表示（設定画面の接続状態欄で確認）
    const existingBadge = document.getElementById('aiStatusBadge');
    if (existingBadge) existingBadge.remove();
    const legacyPanelLine = document.getElementById('aiPanelStatusLine');
    if (legacyPanelLine) legacyPanelLine.remove();
}

async function checkAiConnectionStatus(manual = false) {
    ensureAiStatusUi();
    const badge = document.getElementById('aiStatusBadge');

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
        } else if (res?.running && !res?.model_installed) {
            if (badge) {
                badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30';
                badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-amber-500"></span><span>モデル未導入</span>';
            }
            updateAiManagerConnectionLabel('model_missing', res.model_name);
        } else {
            if (badge) {
                badge.className = 'hidden sm:flex px-2 py-1 rounded-lg text-[11px] font-bold border items-center gap-1.5 transition-colors bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30';
                badge.innerHTML = '<span class="w-2 h-2 rounded-full bg-rose-500"></span><span>AI未接続</span>';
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
    if (!textEl) return;

    if (status === 'ready') {
        textEl.innerText = `🟢 接続済み・利用可能（${modelName} / オフラインでも動作します）`;
    } else if (status === 'model_missing') {
        textEl.innerText = `🟡 Ollama は起動中ですが ${modelName} が未登録です。「AIモデル」タブから models/ 内のモデルを登録して使えます。`;
    } else {
        textEl.innerText = '🔴 Ollama が起動していません（起動するとローカルAIが利用できます。未起動でも Python 実行・機械採点は動作します）。';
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
        if (typeof refreshLocalGgufModels === 'function') {
            refreshLocalGgufModels(false);
        }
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

// ===================================================================
// ファインチューニング済み GGUF モデル管理（専用フォルダ models/）
// ===================================================================

let isRegisteringGgufModel = false;

function showGgufActionStatus(type, message) {
    const box = document.getElementById('ggufActionStatusBox');
    if (!box) return;
    if (!message) {
        box.classList.add('hidden');
        box.innerText = '';
        return;
    }
    box.classList.remove('hidden');
    if (type === 'error') {
        box.className = 'p-2.5 rounded-lg text-[11px] font-bold bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 whitespace-pre-wrap';
    } else if (type === 'loading') {
        box.className = 'p-2.5 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 animate-pulse';
    } else {
        box.className = 'p-2.5 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300';
    }
    box.innerText = message;
}

function normalizeOllamaModelTagJs(name) {
    return String(name || '').trim().toLowerCase().replace(/:latest$/, '');
}

function isSameOllamaModelJs(a, b) {
    const na = normalizeOllamaModelTagJs(a);
    const nb = normalizeOllamaModelTagJs(b);
    return Boolean(na) && na === nb;
}

function renderLocalGgufModelsOverview(overview) {
    const dirEl = document.getElementById('ggufModelsDirPath');
    const activeEl = document.getElementById('ggufActiveModelName');
    const listEl = document.getElementById('ggufModelListContainer');
    if (!overview) return;

    if (dirEl && overview.modelsDir) {
        dirEl.innerText = overview.modelsDir;
    }

    // models/ フォルダに入っている .gguf モデルのみを対象にする
    const models = Array.isArray(overview.ggufModels) ? overview.ggufModels : [];
    const activeGguf = models.find(m => m.isActive);
    if (activeEl) {
        activeEl.innerText = activeGguf
            ? `${activeGguf.fileName} (${activeGguf.ollamaModelName})`
            : '未選択（下のモデルから選択してください）';
    }

    if (!listEl) return;

    if (models.length === 0) {
        listEl.innerHTML = `
            <div class="p-3 rounded-lg bg-white/80 dark:bg-slate-900/60 border border-dashed border-emerald-300/80 dark:border-emerald-800/70 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                <div class="font-bold text-slate-700 dark:text-slate-200">models/ フォルダ内に .gguf ファイルが見つかりません</div>
                <ol class="list-decimal list-inside space-y-0.5 text-[10px]">
                    <li>上の「<strong>フォルダを開く</strong>」をクリックして専用フォルダを開きます</li>
                    <li><code class="font-mono">.gguf</code> ファイルをそのフォルダへコピーします</li>
                    <li>「<strong>再スキャン</strong>」→「<strong>登録して使う</strong>」を押すと、そのAIモデルで動作します</li>
                </ol>
            </div>
        `;
        if (window.lucide) lucide.createIcons();
        return;
    }

    listEl.innerHTML = models.map(m => {
        const safeFile = escapeHtml(m.fileName);
        const safeModel = escapeHtml(m.ollamaModelName);
        const sizeLabel = formatBytesHuman(m.sizeBytes);
        const customMfTag = m.hasCustomModelfile
            ? '<span class="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 text-[9px] font-bold">Modelfile適用</span>'
            : '';

        let statusTag = '';
        let actionsHtml = '';

        if (m.isActive && m.isRegistered) {
            statusTag = '<span class="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-extrabold">✓ 使用中</span>';
            actionsHtml = `
                <button type="button" data-gguf-file="${safeFile}" onclick="registerAndUseGgufModelUi(this.dataset.ggufFile)" ${isRegisteringGgufModel ? 'disabled' : ''}
                    class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-600 dark:text-slate-300 border border-slate-300/70 dark:border-slate-700 text-[10px] font-bold transition-colors"
                    title="GGUFファイルを差し替えた場合に再登録します">
                    再登録
                </button>
            `;
        } else if (m.isRegistered) {
            statusTag = '<span class="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold">登録済み</span>';
            actionsHtml = `
                <button type="button" data-select-model="${safeModel}" onclick="selectActiveAiModelUi(this.dataset.selectModel)" ${isRegisteringGgufModel ? 'disabled' : ''}
                    class="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold shadow-xs transition-colors">
                    このモデルを使う
                </button>
                <button type="button" data-gguf-file="${safeFile}" onclick="registerAndUseGgufModelUi(this.dataset.ggufFile)" ${isRegisteringGgufModel ? 'disabled' : ''}
                    class="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-600 dark:text-slate-300 border border-slate-300/70 dark:border-slate-700 text-[10px] font-bold transition-colors">
                    再登録
                </button>
            `;
        } else {
            statusTag = '<span class="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 text-[9px] font-bold">未登録</span>';
            actionsHtml = `
                <button type="button" data-gguf-file="${safeFile}" onclick="registerAndUseGgufModelUi(this.dataset.ggufFile)" ${isRegisteringGgufModel ? 'disabled' : ''}
                    class="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold shadow-xs flex items-center gap-1 transition-colors">
                    <i data-lucide="sparkles" class="w-3 h-3"></i>
                    <span>登録して使う</span>
                </button>
            `;
        }

        return `
            <div class="p-2.5 rounded-lg bg-white dark:bg-slate-900 border ${m.isActive ? 'border-emerald-500 ring-1 ring-emerald-500/30' : 'border-slate-200 dark:border-slate-800'} flex items-center justify-between gap-2 flex-wrap">
                <div class="min-w-0 flex-1 space-y-0.5">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="font-mono font-bold text-xs text-slate-900 dark:text-white truncate">${safeFile}</span>
                        ${statusTag}
                        ${customMfTag}
                    </div>
                    <div class="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                        登録名: ${safeModel} ／ サイズ: ${sizeLabel}
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    ${actionsHtml}
                </div>
            </div>
        `;
    }).join('');
    if (window.lucide) lucide.createIcons();
}

async function downloadAndUseDefaultModelUi() {
    await selectActiveAiModelUi('gemma3:4b');
    await startAiModelDownloadUi();
}

async function refreshLocalGgufModels(showFeedback = false) {
    try {
        const overview = await invokeRust('list_local_gguf_models');
        renderLocalGgufModelsOverview(overview);
        if (showFeedback) {
            const count = overview?.ggufModels?.length || 0;
            showGgufActionStatus(
                'success',
                count > 0
                    ? `専用フォルダを再スキャンしました（.gguf ファイル ${count} 件を検出）。`
                    : '専用フォルダを再スキャンしました（.gguf ファイルはまだ配置されていません）。'
            );
        }
    } catch (e) {
        const listEl = document.getElementById('ggufModelListContainer');
        if (listEl) {
            listEl.innerHTML = `<div class="text-[11px] text-slate-500">専用フォルダ情報（src/system/application/programming/models）はデスクトップアプリ実行時に自動で読み込まれます。</div>`;
        }
        if (showFeedback) {
            showGgufActionStatus('error', `フォルダのスキャンに失敗しました: ${e?.message || e}`);
        }
    }
}

async function openAiModelsDirUi() {
    try {
        const dirPath = await invokeRust('open_ai_models_dir');
        const dirEl = document.getElementById('ggufModelsDirPath');
        if (dirEl && dirPath) dirEl.innerText = dirPath;
    } catch (e) {
        showGgufActionStatus('error', `フォルダを開けませんでした: ${e?.message || e}`);
    }
}

async function registerAndUseGgufModelUi(fileName) {
    if (isRegisteringGgufModel) return;
    isRegisteringGgufModel = true;
    showGgufActionStatus('loading', `⏳ 「${fileName}」をローカル Ollama へ登録しています（モデルサイズにより数秒〜数十秒かかります）...`);
    await refreshLocalGgufModels(false);

    try {
        const overview = await invokeRust('register_and_use_gguf_model', {
            fileName,
            customModelName: null
        });
        isRegisteringGgufModel = false;
        renderLocalGgufModelsOverview(overview);
        showGgufActionStatus('success', `✓ 登録完了！「${overview.activeModelName}」を現在のローカル AI モデルに切り替えました。`);
        await checkAiConnectionStatus(true);
    } catch (e) {
        isRegisteringGgufModel = false;
        showGgufActionStatus('error', `⚠️ ${e?.message || e}`);
        await refreshLocalGgufModels(false);
    }
}

async function selectActiveAiModelUi(modelName) {
    try {
        const overview = await invokeRust('select_active_ai_model', { modelName });
        renderLocalGgufModelsOverview(overview);
        showGgufActionStatus('success', `✓ 使用するローカル AI モデルを「${overview.activeModelName}」に切り替えました。`);
        await checkAiConnectionStatus(true);
    } catch (e) {
        showGgufActionStatus('error', `⚠️ モデルの切り替えに失敗しました: ${e?.message || e}`);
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
            <button id="btnNextHint" onclick="nextAiHintStep()" class="px-2.5 py-1 bg-white hover:bg-slate-100 dark:bg-white/[0.05] dark:hover:bg-white/[0.10] text-slate-700 dark:text-slate-200 border border-slate-900/[0.14] dark:border-white/[0.14] rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors">
                <span>次のヒント (2/3)</span>
                <i data-lucide="chevron-right" class="w-3 h-3"></i>
            </button>
        `;
        rightAiBox.appendChild(footer);
        if (window.lucide) lucide.createIcons();
    }
}

function resetAiHintLevel() {
    currentAiHintLevel = 0;
    updateAiHintUiLevel(0);
}

let isAiHintLoading = false;

/**
 * 3回目以降の実行、または自由制作モードではアドバイス制限なしになるかを判定する
 */
function isAdviceUnlimited() {
    if (activeMode === 'free') return true;
    return runCountForCurrentTarget >= 3;
}

/**
 * 課題演習で3回目未満の実行かつ既にアドバイスを1回要求（分析中含む）した場合、次のアドバイスボタンを隠してロックする
 * （自由制作モードでは常にロックしない）
 */
function isNextAdviceLocked() {
    if (activeMode === 'free') return false;
    return !isAdviceUnlimited() && adviceShownInCurrentRun;
}

/**
 * ロック中のユーザー向け案内文を生成する
 */
function getAdviceLockMessage() {
    const remaining = Math.max(1, 3 - runCountForCurrentTarget);
    return t('ai.lockNotice', { remaining });
}

/**
 * 課題演習モード時の AI 利用回数インジケータ＆自力再挑戦ボタンを中央エディタツールバーへ描画する（右パネルには入れない）
 */
function renderTaskAiUsageBanner() {
    const banner = document.getElementById('taskAiUsageBanner');
    if (!banner) return;

    if (activeMode !== 'task') {
        banner.classList.add('hidden');
        banner.classList.remove('flex');
        return;
    }

    const used = typeof getTaskAiUsageCount === 'function' ? getTaskAiUsageCount(lastWorkedTaskId) : 0;

    if (used >= 2) {
        banner.className = 'flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold';
        banner.innerHTML = `
            <span title="AIを2回以上使用したため今回は合格対象外です">🚫 AI ${used}回（合格対象外）</span>
            <button type="button" onclick="restartTaskWithoutAi(${lastWorkedTaskId})" class="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-bold shadow-xs transition-colors">
                🔄 白紙から自力で再挑戦
            </button>
        `;
    } else if (used === 1) {
        banner.className = 'flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-bold';
        banner.innerHTML = `
            <span title="次にAIを使うとこの挑戦は合格対象外になります">⚠️ AI 1/1回</span>
            <button type="button" onclick="restartTaskWithoutAi(${lastWorkedTaskId})" class="px-1.5 py-0.5 bg-amber-600/15 hover:bg-amber-600/25 text-amber-800 dark:text-amber-200 rounded text-[10px] font-bold transition-colors">
                白紙から再挑戦
            </button>
        `;
    } else {
        banner.className = 'flex items-center gap-1 px-2 py-0.5 rounded-lg border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold';
        banner.innerHTML = '<span title="AI利用2回以上で合格対象外になります">🤖 AI 0回（合格OK）</span>';
    }
}

/**
 * 今回の実行でアドバイスを表示済みとして記録し、UIを更新する
 */
function markAdviceDisplayedInCurrentRun() {
    adviceShownInCurrentRun = true;
    aiHintFetchedForCurrentRun = true;
    updateAiHintUiLevel(currentAiHintLevel);
    renderTaskAiUsageBanner();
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
    const titleText = document.getElementById('aiPanelTitleText');
    const chatSubDesc = document.getElementById('aiChatModalSubDesc');
    const badge = document.getElementById('aiHintLevelBadge');
    const limitBadge = document.getElementById('aiAdviceLimitBadge');
    const stepDesc = document.getElementById('aiHintStepDesc');
    const nextBtn = document.getElementById('btnNextHint');
    const lockNotice = document.getElementById('aiHintLockNotice');
    const isFree = activeMode === 'free';
    const isCross = isCrossFileErrorState();
    const isErrMode = Boolean((lastRunState.error || '').trim());
    const hasScenario = Boolean(getCurrentFreeScenario());
    const unlimited = isAdviceUnlimited();
    const locked = isNextAdviceLocked();
    const startLv = Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));

    if (titleText) {
        titleText.innerText = isFree ? 'AI制作サポート' : 'ローカルAIエラー分析';
    }
    if (chatSubDesc) {
        chatSubDesc.innerText = isFree
            ? '作りたいプログラムの実装方法・エラー解決・改善案を具体的に手助けします'
            : '答えは出さず、重要なポイントだけをわかりやすく伝えます';
    }

    // 自由制作モード：段階ヒント（1/3〜3/3）や実行回数ロックを撤廃し、いつでも使える実践サポートUIへ切替
    if (isFree) {
        if (badge) {
            badge.className = 'text-[10px] bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 rounded font-bold border border-emerald-300/60 dark:border-emerald-700/60';
            badge.innerText = '🛠️ サポート';
        }
        if (limitBadge) {
            limitBadge.classList.add('hidden');
        }
        if (stepDesc) {
            stepDesc.innerText = isCross
                ? '複数ファイル間のエラー原因と修正案を提案します'
                : isErrMode
                    ? 'エラーの原因と具体的な修正コードを提案します'
                    : hasScenario
                        ? 'シナリオ実現に向けた改善案・コード例を提案します'
                        : 'コードの改善案や次のアイデアを手助けします';
        }
        if (nextBtn) {
            nextBtn.classList.remove('hidden');
            if (isAiHintLoading) {
                nextBtn.disabled = true;
                nextBtn.className = 'px-2.5 py-1 bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 border border-slate-900/[0.10] dark:border-white/[0.10] rounded-md text-[11px] font-semibold flex items-center gap-1 opacity-80 cursor-wait';
                nextBtn.innerHTML = `<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i><span>サポート作成中...</span>`;
            } else {
                nextBtn.disabled = false;
                nextBtn.className = 'px-2.5 py-1 bg-white hover:bg-slate-100 dark:bg-white/[0.05] dark:hover:bg-white/[0.10] text-slate-700 dark:text-slate-200 border border-slate-900/[0.14] dark:border-white/[0.14] rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors';
                nextBtn.innerHTML = adviceShownInCurrentRun
                    ? `<i data-lucide="refresh-cw" class="w-3 h-3"></i><span>もう一度アドバイスをもらう</span>`
                    : `<span>AIに手伝ってもらう</span><i data-lucide="chevron-right" class="w-3 h-3"></i>`;
            }
            if (window.lucide) lucide.createIcons();
        }
        if (lockNotice) {
            lockNotice.classList.add('hidden');
            lockNotice.innerText = '';
        }
        return;
    }

    if (badge) {
        badge.className = 'text-[10px] bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 px-2 py-0.5 rounded font-mono font-semibold tabular-nums';
        badge.innerText = `ヒント ${level}/3`;
    }

    if (limitBadge) {
        if (unlimited) {
            limitBadge.classList.remove('hidden');
            limitBadge.className = 'text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-700/60';
            limitBadge.innerText = `🔓 制限なし (${runCountForCurrentTarget}回目)`;
        } else if (runCountForCurrentTarget > 0) {
            limitBadge.classList.remove('hidden');
            limitBadge.className = 'text-[9px] px-1.5 py-0.5 rounded font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border border-amber-300/60 dark:border-amber-700/60';
            limitBadge.innerText = `実行 ${runCountForCurrentTarget}/3回`;
        } else {
            limitBadge.classList.add('hidden');
        }
    }

    if (stepDesc) {
        if (level <= 0) {
            stepDesc.innerText = `未取得（第${startLv}段階から確認できます）`;
        } else {
            const descs = isCross
                ? ['第1段階: 関係ファイルと場所', '第2段階: 両コードの原因解説', '第3段階: 双方の修正提案']
                : isErrMode
                    ? ['第1段階: エラーの意味と場所', '第2段階: エラーの原因解説', '第3段階: 具体的な修正コード']
                    : hasScenario
                        ? ['第1段階: シナリオ予測と着眼点', '第2段階: 予測とのズレ・改善点', '第3段階: シナリオ実現の修正コード']
                        : ['第1段階: 着眼点', '第2段階: 考え方・原因', '第3段階: 具体的な修正コード'];
            stepDesc.innerText = descs[level - 1] || '';
        }
    }

    if (nextBtn) {
        if (locked) {
            // 3回目未満の実行で1回押したらボタン自体を非表示にする（分析中の誤押下も防止）
            nextBtn.classList.add('hidden');
            nextBtn.disabled = true;
        } else if (isAiHintLoading) {
            // 3回目以降はボタンを表示したまま分析中の二重連打のみ防ぐ
            nextBtn.classList.remove('hidden');
            nextBtn.disabled = true;
            nextBtn.className = 'px-2.5 py-1 bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 border border-slate-900/[0.10] dark:border-white/[0.10] rounded-md text-[11px] font-semibold flex items-center gap-1 opacity-80 cursor-wait';
            nextBtn.innerHTML = `<i data-lucide="loader-2" class="w-3 h-3 animate-spin"></i><span>分析中...</span>`;
        } else if (level <= 0) {
            nextBtn.classList.remove('hidden');
            nextBtn.disabled = false;
            nextBtn.className = 'px-2.5 py-1 bg-white hover:bg-slate-100 dark:bg-white/[0.05] dark:hover:bg-white/[0.10] text-slate-700 dark:text-slate-200 border border-slate-900/[0.14] dark:border-white/[0.14] rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors';
            nextBtn.innerHTML = `<span>ヒント ${startLv}/3 を見る</span><i data-lucide="chevron-right" class="w-3 h-3"></i>`;
        } else if (level < 3) {
            nextBtn.classList.remove('hidden');
            nextBtn.disabled = false;
            nextBtn.className = 'px-2.5 py-1 bg-white hover:bg-slate-100 dark:bg-white/[0.05] dark:hover:bg-white/[0.10] text-slate-700 dark:text-slate-200 border border-slate-900/[0.14] dark:border-white/[0.14] rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors';
            nextBtn.innerHTML = `<span>次のヒント (${level + 1}/3)</span><i data-lucide="chevron-right" class="w-3 h-3"></i>`;
        } else if (unlimited) {
            nextBtn.classList.remove('hidden');
            nextBtn.disabled = false;
            nextBtn.className = 'px-2.5 py-1 bg-white hover:bg-slate-100 dark:bg-white/[0.05] dark:hover:bg-white/[0.10] text-slate-700 dark:text-slate-200 border border-slate-900/[0.14] dark:border-white/[0.14] rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors';
            nextBtn.innerHTML = `<i data-lucide="refresh-cw" class="w-3 h-3"></i><span>もう一度アドバイスをもらう</span>`;
        } else {
            nextBtn.classList.add('hidden');
            nextBtn.disabled = false;
        }
        if (window.lucide) lucide.createIcons();
    }

    if (lockNotice) {
        if (locked) {
            lockNotice.classList.remove('hidden');
            lockNotice.innerText = getAdviceLockMessage();
        } else {
            lockNotice.classList.add('hidden');
            lockNotice.innerText = '';
        }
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
        hintLevel: activeMode === 'free' ? 3 : level,
        errorMessage: isErrorAnalysis ? currentError : null,
        isKidMode,
        audienceMode,
        rubyEnabled: typeof isRubyEnabled !== 'undefined' ? isRubyEnabled : isKidMode,
        callerFile: lastRunState.callerFile || (activeMode === 'free' ? currentFileKey : `task_${lastWorkedTaskId}.py`),
        callerLine: lastRunState.callerLine || null,
        errorFile: isCross ? lastRunState.errorFile : null,
        errorCode: isCross ? lastRunState.errorCode : null,
        errorLine: lastRunState.errorLine || null,
        scenario: scenario || null,
        actualOutput: lastRunState.output || null,
        isFreeMode: activeMode === 'free'
    };
}

function renderAiResultHtml(res, currentError) {
    const hint = res?.hint || (typeof res === 'string' ? res : '');
    const isOllama = res?.source === 'ollama';
    const isCross = res?.analysis_type === 'cross_file_error' || isCrossFileErrorState();
    const isScenarioReview = res?.analysis_type === 'scenario_review';
    const isFreeAssist = res?.analysis_type === 'free_assist' || (activeMode === 'free' && !isCross && !isScenarioReview && currentError.length === 0);
    const isErrResult = isCross || res?.analysis_type === 'error' || currentError.length > 0;
    const hasScenario = Boolean(getCurrentFreeScenario());

    const sourceBadge = isOllama
        ? '<span class="inline-block px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">⚡ Ollama AI</span>'
        : '<span class="inline-block px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-bold">📝 簡易サポート</span>';

    const modeBadge = isCross
        ? '<span class="inline-block px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[10px] font-bold">🔗 両コード参照分析</span>'
        : isErrResult
            ? '<span class="inline-block px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-bold">🚨 エラー解決サポート</span>'
            : isScenarioReview
                ? '<span class="inline-block px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 text-[10px] font-bold">📝 シナリオ制作サポート</span>'
                : isFreeAssist
                    ? '<span class="inline-block px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">🛠️ 制作サポート</span>'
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
    if (isAiHintLoading || isNextAdviceLocked()) {
        updateAiHintUiLevel(currentAiHintLevel);
        return;
    }
    const code = document.getElementById('codeEditor').value;
    if (activeMode === 'free') {
        currentAiHintLevel = 3;
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), 3);
        return;
    }
    if (currentAiHintLevel <= 0) {
        currentAiHintLevel = Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    } else if (currentAiHintLevel < 3) {
        currentAiHintLevel++;
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    } else if (isAdviceUnlimited()) {
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    }
}

async function nextConsoleAiHintStep() {
    if (isAiHintLoading || isNextAdviceLocked()) {
        updateAiHintUiLevel(currentAiHintLevel);
        return;
    }
    if (activeMode === 'free') {
        currentAiHintLevel = 3;
        await switchConsoleTab('ai');
        return;
    }
    if (currentAiHintLevel <= 0) {
        currentAiHintLevel = Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));
        await switchConsoleTab('ai');
    } else if (currentAiHintLevel < 3) {
        currentAiHintLevel++;
        await switchConsoleTab('ai');
    } else if (isAdviceUnlimited()) {
        await switchConsoleTab('ai');
    }
}

async function fetchAiHintIntoPanel(userCode, taskPrompt, level = 1, countAsUsage = true) {
    const reqToken = ++aiRequestToken;
    isAiHintLoading = true;
    // 分析開始時点で1回利用扱いとし、3回目未満ではボタン自体を即座に消して分析中の連打・第2ステップ押下を防ぐ
    adviceShownInCurrentRun = true;
    aiHintFetchedForCurrentRun = true;
    ensureAiStatusUi();
    ensureAiHintControls();
    updateAiHintUiLevel(level);

    const aiText = document.getElementById('aiAdviceText');
    if (!aiText) {
        isAiHintLoading = false;
        return;
    }

    const currentError = (lastRunState.error || '').trim();
    const isCross = isCrossFileErrorState();
    const isErrorAnalysis = currentError.length > 0;
    const hasScenario = Boolean(getCurrentFreeScenario());

    const isFree = activeMode === 'free';
    aiText.innerHTML = `<span class="text-indigo-500 font-bold animate-pulse">${
        isFree
            ? (isCross
                ? `🔗 AIが2つのファイル (${escapeHtml(lastRunState.callerFile)} & ${escapeHtml(lastRunState.errorFile)}) の修正案を作成中...`
                : isErrorAnalysis
                    ? `🚨 AIがエラー原因と修正コードを作成中...`
                    : hasScenario
                        ? `📝 AIがシナリオ実現に向けたアドバイスを作成中...`
                        : `🛠️ AIが制作サポート・改善案を作成中...`)
            : (isCross
                ? `🔗 AIが2つのファイル (${escapeHtml(lastRunState.callerFile)} & ${escapeHtml(lastRunState.errorFile)}) を分析中... (${level}/3)`
                : isErrorAnalysis
                    ? `🚨 AIがプログラムエラーを分析中... (${level}/3)`
                    : hasScenario
                        ? `📝 AIがシナリオから結果を予測して助言を作成中... (${level}/3)`
                        : `AIがヒント(${level}/3)を分析中...`)
    }</span>`;

    try {
        const streamId = `hint_${reqToken}_${Date.now()}`;
        activeAiHintStreamId = streamId;
        activeAiHintStreamTarget = 'panel';
        const payload = { ...buildAiRequestPayload(userCode, taskPrompt, level), streamId };
        const res = await invokeRust('ask_ai_hint', payload);

        // 問題・ファイル切替や再実行が起きていれば古い応答を破棄
        if (reqToken !== aiRequestToken) return;
        activeAiHintStreamId = null;

        if (res?.hint || typeof res === 'string') {
            if (activeMode === 'task' && countAsUsage && typeof incrementTaskAiUsageCount === 'function') {
                incrementTaskAiUsageCount(lastWorkedTaskId);
            }
            aiText.innerHTML = renderAiResultHtml(res, currentError);
            isAiHintLoading = false;
            markAdviceDisplayedInCurrentRun();
            checkAiConnectionStatus(false);
            return;
        }
    } catch (e) {
        if (reqToken !== aiRequestToken) return;
        console.warn('AI Hint Error:', e);
    }

    if (reqToken !== aiRequestToken) return;
    isAiHintLoading = false;
    aiText.innerHTML = tHtml('ai.fallbackSimple');
    markAdviceDisplayedInCurrentRun();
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
        const wasHidden = leftDock.classList.contains('hidden');
        leftDock.classList.remove('hidden');
        document.getElementById('resizerLeftDock')?.classList.remove('hidden');
        if (wasHidden) {
            leftDock.classList.remove('dock-slide-in');
            void leftDock.offsetWidth;
            leftDock.classList.add('dock-slide-in');
        }
        if (rightAiBox) {
            rightAiBox.classList.remove('hidden');
            rightAiBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        return 'left';
    }
    if (layoutConfig?.aiPos === 'right' && rightDock && window.innerWidth >= 1024) {
        const wasHidden = rightDock.classList.contains('hidden') || rightDock.classList.contains('dock-slide-out');
        if (wasHidden && typeof setRightDockVisibleAnimated === 'function') {
            setRightDockVisibleAnimated(true);
        } else {
            rightDock.classList.remove('hidden', 'dock-slide-out');
            document.getElementById('resizerRightDock')?.classList.remove('hidden');
        }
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
    currentAiHintLevel = activeMode === 'free' ? 3 : Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));
    updateAiHintUiLevel(currentAiHintLevel);
    if (loc !== 'bottom') {
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    }
}

async function openAiHelpFromConsole() {
    const code = document.getElementById('codeEditor').value;
    const loc = revealAiPanelInCurrentLayout();
    ensureAiStatusUi();
    ensureAiHintControls();

    if (activeMode === 'free') {
        currentAiHintLevel = 3;
        updateAiHintUiLevel(3);
        if (loc !== 'bottom') {
            await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), 3);
        }
        return;
    }

    if (loc !== 'bottom' && (!aiHintFetchedForCurrentRun || isAdviceUnlimited())) {
        if (currentAiHintLevel <= 0) {
            currentAiHintLevel = Math.max(1, Math.min(3, aiPreferences?.defaultHintLevel || 1));
        } else if (!isNextAdviceLocked() && currentAiHintLevel < 3) {
            currentAiHintLevel++;
        }
        updateAiHintUiLevel(currentAiHintLevel);
        await fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), currentAiHintLevel);
    } else {
        updateAiHintUiLevel(currentAiHintLevel);
    }
}

// ===================================================================
// AI 対話チャット機能（質問送信・会話履歴描画）
// ===================================================================

let isAiChatSending = false;
let isAiChatModalOpen = false;
let isChatAccordionOpen = false;

/**
 * チャットアコーディオンの見た目（開閉クラス・ARIA属性）を現在の状態へ同期する
 */
function syncChatAccordionUi() {
    const chatBox = document.getElementById('rightAiChatBox');
    const header = document.getElementById('aiChatInlineHeader');
    if (!chatBox) return;

    chatBox.classList.toggle('chat-accordion-open', isChatAccordionOpen);
    chatBox.classList.toggle('chat-accordion-closed', !isChatAccordionOpen);
    if (header) {
        header.setAttribute('aria-expanded', isChatAccordionOpen ? 'true' : 'false');
    }
}

/**
 * ドック内AIチャットパネルのアコーディオンを開閉する
 * @param {boolean|null} forceState true: 開く / false: 閉じる / null: トグル
 */
function toggleChatAccordion(forceState = null) {
    isChatAccordionOpen = (typeof forceState === 'boolean') ? forceState : !isChatAccordionOpen;
    syncChatAccordionUi();
    if (isChatAccordionOpen && typeof ensureDockSpaceForOpenedAccordion === 'function') {
        ensureDockSpaceForOpenedAccordion('chat');
    }
    if (typeof applySavedPanelSizes === 'function') {
        applySavedPanelSizes();
    } else if (typeof syncDockVerticalFill === 'function') {
        syncDockVerticalFill();
    }
    if (isChatAccordionOpen) {
        const msgBox = document.getElementById('aiChatMessages');
        if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
        const chatBox = document.getElementById('rightAiChatBox');
        if (chatBox) {
            requestAnimationFrame(() => chatBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
        }
    }
    if (window.lucide) lucide.createIcons();
}

/**
 * ドック側のAIチャット件数バッジを更新し、モーダルを閉じた後でも会話履歴の有無を分かりやすく示す
 */
function updateAiChatCountBadge() {
    const badge = document.getElementById('aiChatCountBadge');
    if (!badge) return;
    const count = Array.isArray(aiChatHistory)
        ? aiChatHistory.filter(m => m && m.source !== 'pending').length
        : 0;
    if (count > 0) {
        badge.textContent = `${count}件`;
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

/**
 * AIチャットを広い別モーダルへ移設して見やすく表示する
 */
function openAiChatModal() {
    const modal = document.getElementById('aiChatModal');
    const modalBody = document.getElementById('aiChatModalBody');
    const chatSection = document.getElementById('aiChatSection');
    const placeholder = document.getElementById('aiChatModalPlaceholder');
    if (!modal || !modalBody || !chatSection) return;

    if (chatSection.parentNode !== modalBody) {
        modalBody.appendChild(chatSection);
    }
    if (placeholder) placeholder.classList.remove('hidden');
    modal.classList.remove('hidden');
    isAiChatModalOpen = true;

    const msgBox = document.getElementById('aiChatMessages');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
    if (window.lucide) lucide.createIcons();
    setTimeout(() => document.getElementById('aiChatInput')?.focus(), 40);
}

/**
 * AIチャット拡大モーダルを閉じ、チャット本体を元のパネルへ戻す
 */
function closeAiChatModal() {
    const modal = document.getElementById('aiChatModal');
    const rightAiChatBox = document.getElementById('rightAiChatBox');
    const chatSection = document.getElementById('aiChatSection');
    const placeholder = document.getElementById('aiChatModalPlaceholder');

    if (rightAiChatBox && chatSection && chatSection.parentNode !== rightAiChatBox) {
        rightAiChatBox.appendChild(chatSection);
    }
    if (placeholder) placeholder.classList.add('hidden');
    if (modal) modal.classList.add('hidden');
    isAiChatModalOpen = false;
    updateAiChatCountBadge();

    const msgBox = document.getElementById('aiChatMessages');
    if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;
}

function renderAiChatMessages() {
    const box = document.getElementById('aiChatMessages');
    updateAiChatCountBadge();
    if (!box) return;

    if (!Array.isArray(aiChatHistory) || aiChatHistory.length === 0) {
        box.innerHTML = '<div class="text-slate-400 text-[11px] text-center py-2">メッセージはまだありません</div>';
        return;
    }

    box.innerHTML = aiChatHistory.map((msg, idx) => {
        const isLatest = idx === aiChatHistory.length - 1;
        const animCls = isLatest ? ' anim-chat-bubble-in' : '';
        if (msg.role === 'user') {
            return `
                <div class="flex justify-end${animCls}">
                    <div class="max-w-[88%] px-2.5 py-1.5 rounded-xl rounded-tr-xs bg-indigo-600 text-white text-[11px] leading-relaxed whitespace-pre-wrap break-words shadow-xs">${escapeHtml(msg.content)}</div>
                </div>
            `;
        }
        const srcTag = msg.source === 'ollama'
            ? '<span class="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">⚡ Ollama</span>'
            : msg.source === 'pending'
                ? '<span class="text-[9px] text-indigo-500 font-bold animate-pulse">考え中...</span>'
                : '<span class="text-[9px] text-amber-600 dark:text-amber-400 font-bold">📝 簡易応答</span>';
        return `
            <div class="flex justify-start${animCls}">
                <div class="max-w-[92%] px-2.5 py-1.5 rounded-xl rounded-tl-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] leading-relaxed break-words">
                    <div class="mb-0.5 flex items-center gap-1">${srcTag}</div>
                    <div>${msg.source === 'pending' ? escapeHtml(msg.content) : formatHintMarkdown(msg.content)}</div>
                </div>
            </div>
        `;
    }).join('');

    box.scrollTop = box.scrollHeight;
}

/**
 * 現在の課題・プロジェクトに応じた SQLite チャット保存キーを返す
 */
function getCurrentChatTargetKey() {
    if (activeMode === 'free') {
        return `free:${currentProjectKey || 'default'}`;
    }
    return `task:${lastWorkedTaskId || 1}`;
}

/**
 * 現在の課題／プロジェクトの AI チャット履歴を SQLite から復元する
 */
async function loadChatHistoryFromSqlite() {
    const targetKey = getCurrentChatTargetKey();
    const tokenAtStart = aiRequestToken;
    try {
        const rows = await invokeRust('sqlite_load_chat_history', {
            userId: typeof getCurrentSyncUserId === 'function' ? getCurrentSyncUserId() : 'guest',
            targetKey
        });
        if (tokenAtStart !== aiRequestToken || targetKey !== getCurrentChatTargetKey()) return;
        if (Array.isArray(rows) && rows.length > 0) {
            aiChatHistory = rows.map(r => ({
                role: r.role === 'user' ? 'user' : 'assistant',
                content: String(r.content || ''),
                source: String(r.source || 'ollama')
            }));
            renderAiChatMessages();
        }
    } catch (e) {
        console.warn('SQLite チャット履歴読込スキップ:', e);
    }
}

function clearAiChatHistory() {
    aiChatHistory = [];
    renderAiChatMessages();
    const targetKey = getCurrentChatTargetKey();
    invokeRust('sqlite_clear_chat_history', {
        userId: typeof getCurrentSyncUserId === 'function' ? getCurrentSyncUserId() : 'guest',
        targetKey
    }).catch(e => console.warn('SQLite チャット履歴削除スキップ:', e));
}

async function sendAiChatMessage(presetText = null) {
    if (isAiChatSending) return;
    const input = document.getElementById('aiChatInput');
    const sendBtn = document.getElementById('btnSendAiChat');
    const text = (presetText !== null ? String(presetText) : (input?.value || '')).trim();
    if (!text) return;

    if (input && presetText === null) input.value = '';

    // アコーディオンが閉じているときは送信と同時に自動でモーダルを開く
    // アコーディオンが開いているときはモーダルへ遷移せず、そのまま開いたチャット欄で会話する（拡大ボタンで任意にモーダル化可能）
    if (!isAiChatModalOpen && !isChatAccordionOpen) {
        openAiChatModal();
    }

    isAiChatSending = true;
    if (sendBtn) sendBtn.disabled = true;

    const historySnapshot = aiChatHistory
        .filter(m => m.source !== 'pending')
        .slice(-8)
        .map(m => ({ role: m.role, content: m.content }));

    const targetKey = getCurrentChatTargetKey();
    const chatUserId = typeof getCurrentSyncUserId === 'function' ? getCurrentSyncUserId() : 'guest';

    aiChatHistory.push({ role: 'user', content: text });
    const pendingItem = { role: 'assistant', content: 'AIが回答を作成しています...', source: 'pending' };
    aiChatHistory.push(pendingItem);
    renderAiChatMessages();

    // ユーザー発言を SQLite へ永続化
    invokeRust('sqlite_append_chat_message', {
        userId: chatUserId,
        targetKey,
        role: 'user',
        content: text,
        source: 'user'
    }).catch(e => console.warn('SQLite チャット保存スキップ:', e));

    const chatToken = aiRequestToken;
    const chatStreamId = `chat_${chatToken}_${Date.now()}`;
    activeAiChatStreamId = chatStreamId;
    try {
        const userCode = document.getElementById('codeEditor')?.value || '';
        const res = await invokeRust('chat_with_ai', {
            userMessage: text,
            history: historySnapshot,
            userCode,
            taskPrompt: buildCurrentAiPrompt(),
            errorMessage: (lastRunState.error || '').trim() || null,
            actualOutput: (lastRunState.output || '').trim() || null,
            scenario: getCurrentFreeScenario() || null,
            isKidMode,
            audienceMode,
            rubyEnabled: typeof isRubyEnabled !== 'undefined' ? isRubyEnabled : isKidMode,
            isFreeMode: activeMode === 'free',
            streamId: chatStreamId
        });

        if (chatToken !== aiRequestToken) return;
        activeAiChatStreamId = null;
        pendingItem.content = res?.reply || t('ai.chatFallbackReply');
        pendingItem.source = res?.source || 'fallback';
        if (activeMode === 'task' && typeof incrementTaskAiUsageCount === 'function') {
            incrementTaskAiUsageCount(lastWorkedTaskId);
        }
    } catch (e) {
        if (chatToken !== aiRequestToken) return;
        pendingItem.content = t('ai.chatNetworkError', { error: e?.message || e });
        pendingItem.source = 'fallback';
    } finally {
        isAiChatSending = false;
        if (sendBtn) sendBtn.disabled = false;
        if (chatToken === aiRequestToken && pendingItem.source !== 'pending') {
            invokeRust('sqlite_append_chat_message', {
                userId: chatUserId,
                targetKey,
                role: 'assistant',
                content: pendingItem.content,
                source: pendingItem.source
            }).catch(e => console.warn('SQLite AI応答保存スキップ:', e));
        }
        renderAiChatMessages();
        if (isAiChatModalOpen || isChatAccordionOpen) {
            document.getElementById('aiChatInput')?.focus();
        }
    }
}

// ===================================================================
// AI実行中のページ移動警告 ＆ 実行中断制御
// ===================================================================

let pendingAiLeaveAction = null;
let activeAiHintStreamId = null;
let activeAiHintStreamTarget = 'panel'; // 'panel' | 'console'
let activeAiChatStreamId = null;
let aiStreamListenerInitialized = false;

/**
 * Tauri の AI ストリーミングチャンクイベントを購読し、リアルタイム表示へ反映する
 */
function initAiStreamListener() {
    if (aiStreamListenerInitialized) return;
    const listenFn = window.__TAURI__?.event?.listen;
    if (typeof listenFn !== 'function') return;
    aiStreamListenerInitialized = true;

    listenFn('ai-stream-chunk', (ev) => {
        const payload = ev?.payload;
        if (!payload || !payload.streamId || typeof payload.text !== 'string') return;

        if (payload.kind === 'hint' && payload.streamId === activeAiHintStreamId) {
            const rendered = `${formatHintMarkdown(payload.text)}<span class="ai-stream-cursor"></span>`;
            if (activeAiHintStreamTarget === 'console') {
                const consoleBody = document.getElementById('consoleBody');
                if (consoleBody) {
                    consoleBody.innerHTML = `<div class="text-slate-200 leading-relaxed">${rendered}</div>`;
                    consoleBody.scrollTop = consoleBody.scrollHeight;
                }
            } else {
                const aiText = document.getElementById('aiAdviceText');
                if (aiText) {
                    aiText.innerHTML = rendered;
                }
            }
        } else if (payload.kind === 'chat' && payload.streamId === activeAiChatStreamId) {
            const pendingMsg = Array.isArray(aiChatHistory)
                ? aiChatHistory.find(m => m && m.source === 'pending')
                : null;
            if (pendingMsg) {
                pendingMsg.streamingText = payload.text;
                const box = document.getElementById('aiChatMessages');
                if (box) {
                    const lastBubble = box.lastElementChild?.querySelector('div > div:last-child');
                    if (lastBubble) {
                        lastBubble.innerHTML = `${formatHintMarkdown(payload.text)}<span class="ai-stream-cursor"></span>`;
                        box.scrollTop = box.scrollHeight;
                    }
                }
            }
        }
    }).catch((err) => {
        console.warn('AI ストリームリスナー登録スキップ:', err);
        aiStreamListenerInitialized = false;
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initAiStreamListener());
} else {
    initAiStreamListener();
}

/**
 * ヒント分析・AIチャット・第2段階AI採点のいずれかが実行中かを返す
 * @returns {boolean}
 */
function isAnyAiExecutionRunning() {
    return Boolean(isAiHintLoading) || Boolean(isAiChatSending) || Boolean(window.isAiGradingInProgress);
}

/**
 * 実行中のすべてのAI処理（フロント待機＆Rustバックエンド通信）を中断してクリーンに戻す
 */
function abortRunningAiExecutions() {
    aiRequestToken++;
    gradeFinalizeToken++;
    activeAiHintStreamId = null;
    activeAiChatStreamId = null;
    isAiHintLoading = false;
    isAiChatSending = false;
    window.isAiGradingInProgress = false;

    const sendBtn = document.getElementById('btnSendAiChat');
    if (sendBtn) sendBtn.disabled = false;

    // 送信中（pending）のまま残っているチャット仮メッセージを取り除く
    if (Array.isArray(aiChatHistory) && aiChatHistory.some(m => m && m.source === 'pending')) {
        aiChatHistory = aiChatHistory.filter(m => !(m && m.source === 'pending'));
        renderAiChatMessages();
    }

    const aiText = document.getElementById('aiAdviceText');
    if (aiText && aiText.querySelector('.animate-pulse')) {
        aiText.innerHTML = `<span class="text-slate-500 dark:text-slate-400 text-[11px]">${tHtml('ai.abortedNotice')}</span>`;
    }

    // Rust 側で進行中の Ollama HTTP リクエストも即座にキャンセル・切断する
    if (typeof invokeRust === 'function') {
        invokeRust('cancel_ai_execution').catch(() => {});
    }
}

/**
 * AI実行中に他ページへ移動しようとした際の確認モーダルを表示する
 * @param {Function} onProceed 中断して移動する選択時に実行するコールバック
 */
function openAiLeaveConfirmModal(onProceed) {
    pendingAiLeaveAction = typeof onProceed === 'function' ? onProceed : null;
    const modal = document.getElementById('aiLeaveConfirmModal');
    if (!modal) {
        if (confirm(`${t('ai.leaveTitle')}\n${t('ai.leaveDesc')}`)) {
            confirmAiLeaveAndAbort();
        } else {
            pendingAiLeaveAction = null;
        }
        return;
    }
    if (typeof applyI18nToDom === 'function') applyI18nToDom(modal);
    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
}

/**
 * 確認モーダルを閉じて現在のページに留まる（AI実行は継続）
 */
function closeAiLeaveConfirmModal() {
    pendingAiLeaveAction = null;
    document.getElementById('aiLeaveConfirmModal')?.classList.add('hidden');
}

/**
 * ユーザーの承認後にAI実行を中断し、保留していたページ移動を実行する
 */
function confirmAiLeaveAndAbort() {
    const action = pendingAiLeaveAction;
    pendingAiLeaveAction = null;
    document.getElementById('aiLeaveConfirmModal')?.classList.add('hidden');
    abortRunningAiExecutions();
    if (typeof action === 'function') {
        action();
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modal = document.getElementById('aiLeaveConfirmModal');
        if (modal && !modal.classList.contains('hidden')) {
            e.preventDefault();
            e.stopPropagation();
            closeAiLeaveConfirmModal();
        }
    }
}, true);
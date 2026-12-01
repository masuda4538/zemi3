// ===================================================================
// Python 実行・自動採点・マルチファイル実行・Traceback解析・行ジャンプ・随時構文チェック
// ===================================================================

let syntaxCheckTimer = null;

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

async function runCode() {
    const code = document.getElementById('codeEditor').value;
    const consoleBody = document.getElementById('consoleBody');
    const aiText = document.getElementById('aiAdviceText');

    resetLastRunState();
    resetAiHintLevel();
    aiHintFetchedForCurrentRun = false;

    const tabBtnOutput = document.getElementById('tabBtnOutput');
    const tabBtnDiff = document.getElementById('tabBtnDiff');
    const tabBtnAi = document.getElementById('tabBtnAi');
    [tabBtnOutput, tabBtnDiff, tabBtnAi].forEach(btn => {
        if (btn) btn.className = 'text-xs font-bold text-slate-400 hover:text-white pb-0.5 flex items-center gap-1';
    });
    if (tabBtnOutput) {
        tabBtnOutput.className = 'text-xs font-bold text-white border-b-2 border-brand-500 pb-0.5 flex items-center gap-1';
    }

    consoleBody.innerHTML = `<div class="text-amber-400 font-bold">⏳ Rust バックエンドで実行中...</div>`;

    try {
        if (activeMode === 'task') {
            const task = tasks.find(t => t.id === lastWorkedTaskId) || tasks[0];
            const entryName = `task_${task.id}.py`;
            userTaskCodes[task.id] = code;
            try { localStorage.setItem('codelab_task_codes', JSON.stringify(userTaskCodes)); } catch (e) {}

            const res = await invokeRust('grade_task_code', {
                code,
                expectedOutput: task.expected
            });

            const actualOut = (res?.output ?? '').trimEnd();
            const expectedOut = task.expected.trimEnd();
            const passed = Boolean(res?.passed);
            const score = res?.score ?? (passed ? 100 : 0);
            const errMsg = (res?.error ?? '').trim();
            const trace = parsePythonTraceback(errMsg, entryName, null);

            lastRunState = {
                code,
                output: actualOut,
                expected: expectedOut,
                passed,
                error: errMsg,
                callerFile: entryName,
                callerLine: trace.callerLine,
                errorFile: entryName,
                errorCode: '',
                errorLine: trace.errorLine
            };

            if (passed) {
                consoleBody.innerHTML = `
                    <div class="text-emerald-400 font-bold mb-1">🎉 合格！（${escapeHtml(score)}点）期待値と一致しました</div>
                    <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</pre>
                `;
                if (aiText) {
                    aiText.innerHTML = 'すばらしい！期待通りの結果が出せたね。<br>次の課題にも挑戦してみよう！';
                }
                const nextBtn = document.getElementById('btnNextHint');
                if (nextBtn) nextBtn.classList.add('hidden');
                appendHistoryRow(task.title, '合格', 'bg-emerald-100 text-emerald-800', '期待値と完全一致');
            } else {
                const isRuntimeErr = Boolean(errMsg);
                const relatedKey = (task.relatedDictIds && task.relatedDictIds[0]) ? task.relatedDictIds[0] : 'print';
                const jumpBtnHtml = (isRuntimeErr && trace.errorLine)
                    ? `<button onclick="jumpToErrorLine('${escapeHtml(entryName)}', ${trace.errorLine})" class="px-2.5 py-1.5 bg-rose-900/80 hover:bg-rose-800 text-rose-100 border border-rose-500/40 rounded-lg text-xs font-bold transition-colors">👉 ${trace.errorLine}行目へ移動</button>`
                    : '';

                consoleBody.innerHTML = `
                    <div class="${isRuntimeErr ? 'text-rose-400' : 'text-amber-400'} font-bold mb-1">
                        ${isRuntimeErr ? '❌ プログラムエラーが発生しました' : `🤔 期待した結果と少しちがうみたい！（${escapeHtml(score)}点）`}
                    </div>
                    <div class="text-slate-400">出力結果: <span class="text-rose-400 font-bold whitespace-pre-wrap">${escapeHtml(actualOut || '(出力なし)')}</span></div>
                    <div class="text-slate-400">期待される結果: <span class="text-emerald-400 font-bold whitespace-pre-wrap">${escapeHtml(expectedOut)}</span></div>
                    ${errMsg ? `<pre class="mt-2 p-2 rounded bg-rose-950/60 border border-rose-500/30 text-rose-200 whitespace-pre-wrap">${escapeHtml(errMsg)}</pre>` : ''}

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
                appendHistoryRow(
                    task.title,
                    isRuntimeErr ? '実行エラー' : '論理エラー',
                    'bg-rose-100 text-rose-800',
                    isRuntimeErr ? errMsg.split('\n').pop() : `出力「${actualOut || '(なし)'}」/ 期待「${expectedOut}」`
                );
                fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), 1);
            }
        } else {
            const proj = projectsData[currentProjectKey];
            if (proj && currentFileKey) {
                proj.files[currentFileKey] = code;
                if (typeof formatNowStamp === 'function') {
                    proj.updated = formatNowStamp();
                }
            }

            const filesMap = proj ? proj.files : { [currentFileKey]: code };

            // 1. プロジェクト内の全ファイルを一括保存し、作業フォルダパスを取得
            const projectDir = await invokeRust('save_all_project_files', {
                projectName: currentProjectKey,
                files: filesMap
            });

            // 2. 作業フォルダ内で現在のファイルを実行（別ファイル import 対応）
            const res = await invokeRust('run_project_file', {
                projectDir,
                entryFile: currentFileKey
            });
            const outText = (res?.output ?? '').toString();
            const errText = (res?.error ?? '').toString().trim();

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
                passed: !errText,
                error: errText,
                callerFile: trace.callerFile,
                callerLine: trace.callerLine,
                errorFile: trace.errorFile,
                errorCode: calleeCode,
                errorLine: trace.errorLine
            };

            if (errText) {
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

                consoleBody.innerHTML = `
                    <div class="text-rose-400 font-bold mb-1">❌ プログラムエラー (プロジェクト: ${escapeHtml(currentProjectKey)} / ${escapeHtml(currentFileKey)})</div>
                    ${crossNotice}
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
                fetchAiHintIntoPanel(code, buildCurrentAiPrompt(), 1);
            } else {
                consoleBody.innerHTML = `
                    <div class="text-emerald-400 font-bold mb-1">✔ 実行が完了しました (プロジェクト: ${escapeHtml(currentProjectKey)} / ${escapeHtml(currentFileKey)})</div>
                    <pre class="text-slate-200 font-mono whitespace-pre-wrap">${escapeHtml(outText || '(出力なし)')}</pre>
                `;
                if (aiText) {
                    aiText.innerHTML = '正常に実行できたね！新しい処理を追加したり、別のファイルに分けて import してみよう！';
                }
                const nextBtn = document.getElementById('btnNextHint');
                if (nextBtn) nextBtn.classList.add('hidden');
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
            callerFile: currentFileKey,
            callerLine: null,
            errorFile: '',
            errorCode: '',
            errorLine: null
        };
        consoleBody.innerHTML = `
            <div class="text-rose-400 font-bold mb-1">⚠ Rust バックエンド呼び出しエラー</div>
            <pre class="text-rose-300 whitespace-pre-wrap">${escapeHtml(msg)}</pre>
        `;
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
        const task = tasks.find(t => t.id === lastWorkedTaskId);
        const expected = lastRunState.expected || task?.expected || '';
        const actual = lastRunState.output || '(未実行)';
        consoleBody.innerHTML = `
            <div class="text-slate-400 font-bold mb-1">差分比較 (Diff):</div>
            <div class="text-emerald-400 whitespace-pre-wrap">+ 期待値: ${escapeHtml(expected)}</div>
            <div class="text-rose-400 whitespace-pre-wrap">- 実際の出力: ${escapeHtml(actual)}</div>
        `;
    } else if (tab === 'ai') {
        tabBtnAi.className = 'text-xs font-bold text-indigo-400 border-b-2 border-indigo-500 pb-0.5 flex items-center gap-1';
        const currentError = (lastRunState.error || '').trim();
        const isCross = isCrossFileErrorState();
        const isErrorAnalysis = currentError.length > 0;
        consoleBody.innerHTML = `<div class="text-indigo-400 font-bold animate-pulse">${
            isCross
                ? `🔗 AIが2つのファイルを分析中... (ヒント ${currentAiHintLevel}/3)`
                : isErrorAnalysis
                    ? `🚨 AIがプログラムエラーを分析中... (ヒント ${currentAiHintLevel}/3)`
                    : `🤖 AIエラー分析（ヒント ${currentAiHintLevel}/3）を取得中...`
        }</div>`;

        const code = document.getElementById('codeEditor').value;
        try {
            const payload = buildAiRequestPayload(code, buildCurrentAiPrompt(), currentAiHintLevel);
            const res = await invokeRust('ask_ai_hint', payload);
            consoleBody.innerHTML = `
                <div class="flex items-center justify-between mb-1.5">
                    <span class="text-indigo-400 font-bold flex items-center gap-1"><i data-lucide="sparkles" class="w-3.5 h-3.5"></i> AI分析 (ヒント ${currentAiHintLevel}/3)</span>
                    ${currentAiHintLevel < 3 ? `<button onclick="nextConsoleAiHintStep()" class="px-2 py-0.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold">次のヒント (${currentAiHintLevel + 1}/3) ▶</button>` : ''}
                </div>
                <div class="text-slate-300 leading-relaxed">${renderAiResultHtml(res, currentError)}</div>
            `;
            checkAiConnectionStatus(false);
        } catch (e) {
            consoleBody.innerHTML = `<div class="text-rose-400">AI分析の取得に失敗しました: ${escapeHtml(e?.message || e)}</div>`;
        }
    }
    if (window.lucide) lucide.createIcons();
}

function scheduleSyntaxCheck() {
    clearTimeout(syntaxCheckTimer);
    syntaxCheckTimer = setTimeout(async () => {
        const editor = document.getElementById('codeEditor');
        const label = document.getElementById('engineVersionLabel');
        if (!editor || !label) return;

        const code = editor.value;
        try {
            const res = await invokeRust('check_python_syntax', { code });
            if (res?.has_error) {
                label.innerText = `⚠ 構文エラー: ${res.error_message || '要確認'}`;
                label.className = 'text-[10px] text-rose-400 font-mono font-bold';
            } else {
                label.innerText = '✓ 構文OK | Python Engine (Rust)';
                label.className = 'text-[10px] text-emerald-400 font-mono';
            }
        } catch (e) {
            // Tauri外ブラウザ表示時は無視
        }
    }, 450);
}
// ===================================================================
// 自由制作プロジェクト & ファイルツリー管理（Rust ローカル保存連携）
// ===================================================================

let projectAutoSaveTimer = null;

/**
 * 自由制作プロジェクトの保存状態インジケータを更新（saved / saving / error）
 */
function setProjectSaveStatus(status) {
    const badge = document.getElementById('projectSaveStatusBadge');
    if (!badge) return;
    if (status === 'saving') {
        badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60 shrink-0';
        badge.innerText = '● 保存中...';
    } else if (status === 'error') {
        badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60 shrink-0';
        badge.innerText = '● 保存失敗';
    } else {
        badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 shrink-0';
        badge.innerText = '● 保存済み';
    }
}

function formatNowStamp() {
    const now = new Date();
    return `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

// 起動時にディスク上のプロジェクトと project.json メタデータを読み込む（初回はサンプルを書き出す）
async function loadProjectsFromDisk() {
    try {
        const savedList = await invokeRust('list_projects');
        if (Array.isArray(savedList) && savedList.length > 0) {
            savedList.forEach(p => {
                const existing = projectsData[p.name];
                const formattedUpdated = p.updated_at
                    ? formatDisplayTimestamp(p.updated_at)
                    : (existing?.updated || '保存済み');
                projectsData[p.name] = {
                    name: p.name,
                    projectId: p.project_id || `proj_${p.name}`,
                    entryFile: p.entry_file || 'main.py',
                    desc: (p.desc && p.desc !== 'ローカルに保存されたプロジェクト')
                        ? p.desc
                        : (existing?.desc || p.desc || 'ローカルに保存されたプロジェクト'),
                    scenario: (typeof p.scenario === 'string' && p.scenario.trim().length > 0)
                        ? p.scenario
                        : (existing?.scenario || ''),
                    updated: formattedUpdated,
                    files: Object.keys(p.files || {}).length > 0
                        ? p.files
                        : { 'main.py': `# [${p.name}/main.py]\n` }
                };
            });
        } else {
            // 初回起動時はサンプルプロジェクトと初期シナリオをローカルへ保存しておく
            for (const key of Object.keys(projectsData)) {
                await invokeRust('save_all_project_files', {
                    projectName: key,
                    files: projectsData[key].files
                });
                await invokeRust('update_project_metadata', {
                    projectName: key,
                    desc: projectsData[key].desc || null,
                    scenario: projectsData[key].scenario || ''
                }).catch(() => {});
            }
        }
    } catch (e) {
        console.warn('プロジェクト読込スキップ（ローカルメモリで継続）:', e);
    }
}

// 編集中のファイルを少し待ってから自動保存
function scheduleProjectFileSave() {
    if (activeMode !== 'free' || !currentProjectKey || !currentFileKey) return;
    setProjectSaveStatus('saving');
    clearTimeout(projectAutoSaveTimer);
    projectAutoSaveTimer = setTimeout(async () => {
        const proj = projectsData[currentProjectKey];
        if (!proj) return;
        const content = document.getElementById('codeEditor')?.value ?? '';
        proj.files[currentFileKey] = content;
        proj.updated = formatNowStamp();
        try {
            await invokeRust('save_project_file', {
                projectName: currentProjectKey,
                fileName: currentFileKey,
                content
            });
            setProjectSaveStatus('saved');
        } catch (e) {
            console.warn('自動保存エラー:', e);
            setProjectSaveStatus('error');
        }
    }, 500);
}

function renderProjectCards() {
    const grid = document.getElementById('projectCardGrid');
    if (!grid) return;
    grid.innerHTML = '';

    const keys = Object.keys(projectsData);
    const countBadge = document.getElementById('projectCountBadge');
    if (countBadge) countBadge.innerText = `${keys.length} 件`;

    const newCard = document.createElement('div');
    newCard.onclick = promptNewFolder;
    newCard.className = 'focus-ring card-hover-effect bg-white dark:bg-slate-900 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-500 cursor-pointer flex flex-col items-center justify-center min-h-[11.5rem] text-center shadow-xs group';
    newCard.innerHTML = `
        <div class="w-10 h-10 rounded-full bg-brand-50 dark:bg-brand-950/70 group-hover:bg-brand-100 dark:group-hover:bg-brand-900/60 flex items-center justify-center text-brand-600 dark:text-brand-400 mb-2 transition-colors">
            <i data-lucide="plus" class="w-5 h-5"></i>
        </div>
        <h3 class="font-bold text-xs text-slate-800 dark:text-slate-200">新規プロジェクト</h3>
        <p class="text-[11px] text-slate-400 mt-1">新しいフォルダを作成して制作を始める</p>
    `;
    grid.appendChild(newCard);

    keys.forEach(key => {
        const proj = projectsData[key];
        const card = document.createElement('div');
        card.className = 'focus-ring card-hover-effect bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800/80 cursor-pointer flex flex-col justify-between min-h-[11.5rem] shadow-xs relative group';
        card.innerHTML = `
            <div>
                <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-bold text-brand-600 dark:text-brand-400 flex items-center gap-1.5">
                        <i data-lucide="folder" class="w-4 h-4 fill-brand-500/20"></i> ${escapeHtml(proj.name)}
                    </span>
                    <button onclick="event.stopPropagation(); deleteFolder('${escapeHtml(key)}')" class="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-500 transition-all" title="フォルダを削除">
                        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    </button>
                </div>
                <p class="text-[11px] text-slate-600 dark:text-slate-400 leading-[1.45] line-clamp-2">${escapeHtml(proj.desc)}</p>
                <button type="button" onclick="openProjectScenarioPreview('${escapeHtml(key)}', event)" title="クリックしてシナリオ全文を確認・編集" class="mt-2 w-full text-left px-2 py-1 rounded-md border text-[10px] transition-colors flex items-center justify-between gap-1.5 ${
                    (proj.scenario && proj.scenario.trim())
                        ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 border-emerald-200/80 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }">
                    <span class="truncate">${(proj.scenario && proj.scenario.trim()) ? `📝 ${escapeHtml(proj.scenario.trim())}` : '📝 シナリオ未設定'}</span>
                    <span class="shrink-0 font-bold underline text-[9px]">確認</span>
                </button>
            </div>
            <div>
                <div class="text-[10px] text-slate-400 font-mono mb-2 flex items-center justify-between">
                    <span>ファイル: ${Object.keys(proj.files).length}件</span>
                    <span>${escapeHtml(proj.updated)}</span>
                </div>
                <div class="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex justify-between items-center gap-1.5 text-xs">
                    <button type="button" onclick="openProjectScenarioPreview('${escapeHtml(key)}', event)" class="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 rounded text-[10px] font-bold transition-colors flex items-center gap-1">
                        <i data-lucide="scroll-text" class="w-3 h-3"></i>
                        <span>シナリオ確認</span>
                    </button>
                    <span class="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 group-hover:bg-brand-500 group-hover:text-white dark:group-hover:bg-brand-600 text-slate-700 dark:text-slate-200 rounded text-[11px] font-bold transition-all flex items-center space-x-0.5">
                        <span>開く</span>
                        <i data-lucide="chevron-right" class="w-3 h-3"></i>
                    </span>
                </div>
            </div>
        `;
        card.onclick = () => openProject(key);
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

/**
 * プロジェクト一覧から開く前にシナリオ内容を押して確認・編集する
 */
function openProjectScenarioPreview(key, event) {
    if (event) event.stopPropagation();
    if (typeof openPromptReaderModal === 'function') {
        openPromptReaderModal('free', key);
    }
}

/**
 * 自由制作エディタのシナリオバナーと右パネルお題枠を最新化する
 */
function renderFreeScenarioUi() {
    const proj = projectsData[currentProjectKey];
    const scenarioText = (proj?.scenario || '').trim();

    const bannerText = document.getElementById('freeScenarioBannerText');
    const bannerAction = document.getElementById('freeScenarioBannerActionLabel');
    if (bannerText) {
        bannerText.innerText = scenarioText
            ? scenarioText.replace(/\s+/g, ' ')
            : 'シナリオを設定すると、問題文のように表示され AI が結果を予測して修正を助言してくれます（クリックして入力）';
    }
    if (bannerAction) {
        bannerAction.innerText = scenarioText ? '拡大・編集' : 'シナリオを書く';
    }

    const readerBtnLabel = document.getElementById('btnOpenPromptReaderLabel');
    if (readerBtnLabel) {
        readerBtnLabel.innerText = scenarioText ? '📝 シナリオを大きく見る・編集' : '📝 シナリオを設定する';
    }

    if (activeMode === 'free' && proj) {
        const rightKind = document.getElementById('rightTaskKindLabel');
        if (rightKind) {
            rightKind.innerHTML = '<i data-lucide="scroll-text" class="w-3.5 h-3.5 text-emerald-500"></i> 制作シナリオ';
        }
        const rightTitle = document.getElementById('rightTaskTitle');
        const rightDesc = document.getElementById('rightTaskDesc');
        const rightExpectedWrap = document.getElementById('rightTaskExpectedWrap');
        if (rightTitle) rightTitle.innerText = proj.desc ? `${proj.name}（${proj.desc}）` : proj.name;
        if (rightDesc) {
            rightDesc.innerText = scenarioText || 'シナリオ未設定（クリックして作りたい動きや目標を書くと、AIが結果を予測して助言してくれます）';
        }
        if (rightExpectedWrap) rightExpectedWrap.classList.add('hidden');
    }
    if (window.lucide) lucide.createIcons();
}

async function openProject(key) {
    if (typeof closeProblemPip === 'function') closeProblemPip();
    invalidateAsyncRequests();
    if (typeof stopInteractiveSessionIfRunning === 'function') {
        stopInteractiveSessionIfRunning();
    }
    currentProjectKey = key;
    const proj = projectsData[key];
    if (!proj) return;

    const firstFile = proj.files['main.py'] !== undefined
        ? 'main.py'
        : (Object.keys(proj.files)[0] || 'main.py');
    currentFileKey = firstFile;

    resetLastRunState();
    resetTargetSessionCounters();
    resetAiHintLevel();

    setProjectSaveStatus('saving');
    try {
        const dir = await invokeRust('save_all_project_files', {
            projectName: key,
            files: proj.files
        });
        if (dir) projectDirCache[key] = dir;
        setProjectSaveStatus('saved');
    } catch (e) {
        console.warn('プロジェクト同期エラー:', e);
        setProjectSaveStatus('error');
    }

    document.getElementById('activeProjectBreadcrumb').innerText = `${proj.name} / ${firstFile}`;
    document.getElementById('currentProjectTreeLabel').innerText = proj.name.toUpperCase();
    document.getElementById('codeEditor').value = proj.files[firstFile] || '';
    document.getElementById('currentEditorFileName').innerHTML = `<i data-lucide="terminal" class="w-3.5 h-3.5 text-brand-500"></i> ${escapeHtml(firstFile)}`;
    document.getElementById('consoleBody').innerHTML = `<span class="text-slate-500">「うごかす！」ボタンを押すとプロジェクトフォルダ内で Python が実行されます（別ファイルの import も可能です）。</span>`;

    switchView('editor-free');
    if (typeof renderTaskAiUsageBanner === 'function') renderTaskAiUsageBanner();
    renderFreeScenarioUi();
    updateLineNumbers();
    scheduleSyntaxCheck();
}

function renderFileTree() {
    const container = document.getElementById('fileTreeItems');
    if (!container) return;
    container.innerHTML = '';
    const proj = projectsData[currentProjectKey];
    if (!proj) return;

    Object.keys(proj.files).sort().forEach(f => {
        const item = document.createElement('div');
        const isActive = f === currentFileKey;
        item.className = isActive
            ? 'flex items-center justify-between px-2 py-1.5 rounded-lg text-xs font-bold bg-slate-200/70 dark:bg-slate-800 text-brand-600 dark:text-brand-400 cursor-pointer'
            : 'flex items-center justify-between px-2 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-200/40 dark:hover:bg-slate-800/60 cursor-pointer';
        item.innerHTML = `
            <span class="flex items-center gap-1.5"><i data-lucide="file" class="w-3.5 h-3.5"></i>${escapeHtml(f)}</span>
            ${isActive ? '<span class="text-[9px] text-slate-400 font-mono">active</span>' : ''}
        `;
        item.onclick = () => selectFile(f);
        container.appendChild(item);
    });
    if (window.lucide) lucide.createIcons();
}

async function selectFile(f) {
    invalidateAsyncRequests();
    const proj = projectsData[currentProjectKey];
    if (proj && currentFileKey) {
        const prevContent = document.getElementById('codeEditor').value;
        proj.files[currentFileKey] = prevContent;
        setProjectSaveStatus('saving');
        invokeRust('save_project_file', {
            projectName: currentProjectKey,
            fileName: currentFileKey,
            content: prevContent
        })
            .then(() => setProjectSaveStatus('saved'))
            .catch(() => setProjectSaveStatus('error'));
    }
    currentFileKey = f;
    document.getElementById('codeEditor').value = proj.files[f] || '';
    document.getElementById('currentEditorFileName').innerHTML = `<i data-lucide="terminal" class="w-3.5 h-3.5 text-brand-500"></i> ${escapeHtml(f)}`;
    document.getElementById('activeProjectBreadcrumb').innerText = `${proj.name} / ${f}`;
    renderFileTree();
    updateLineNumbers();
    scheduleSyntaxCheck();
}

function promptNewFolder() {
    openNewProjectModal();
}

function openNewProjectModal() {
    const modal = document.getElementById('newProjectModal');
    const nameInput = document.getElementById('newProjectNameInput');
    const descInput = document.getElementById('newProjectDescInput');
    const scenarioInput = document.getElementById('newProjectScenarioInput');
    const errEl = document.getElementById('newProjectNameError');
    if (!modal) return;

    if (nameInput) nameInput.value = '';
    if (descInput) descInput.value = '';
    if (scenarioInput) scenarioInput.value = '';
    if (errEl) {
        errEl.innerText = '';
        errEl.classList.add('hidden');
    }

    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
    if (nameInput) setTimeout(() => nameInput.focus(), 30);
}

function closeNewProjectModal() {
    const modal = document.getElementById('newProjectModal');
    if (modal) modal.classList.add('hidden');
}

async function submitNewProjectModal() {
    const nameInput = document.getElementById('newProjectNameInput');
    const descInput = document.getElementById('newProjectDescInput');
    const scenarioInput = document.getElementById('newProjectScenarioInput');
    const errEl = document.getElementById('newProjectNameError');

    const rawName = (nameInput?.value || '').trim();
    const clean = rawName.replace(/[^a-zA-Z0-9_-]/g, '');

    if (!rawName || rawName !== clean) {
        if (errEl) {
            errEl.innerText = 'プロジェクト名は半角英数字・アンダースコア(_)・ハイフン(-)のみで入力してください。';
            errEl.classList.remove('hidden');
        }
        return;
    }
    if (projectsData[clean]) {
        if (errEl) {
            errEl.innerText = `「${clean}」はすでに存在します。別の名前を入力してください。`;
            errEl.classList.remove('hidden');
        }
        return;
    }

    const scenario = (scenarioInput?.value || '').trim();
    const desc = (descInput?.value || '').trim()
        || (scenario ? scenario.split('\n')[0].slice(0, 60) : '新規作成されたプロジェクトフォルダ。');
    const scenarioHeader = scenario
        ? `# シナリオ: ${scenario.split('\n')[0]}\n`
        : '';

    const initialFiles = {
        'main.py': `# [main.py] ${clean}\n${scenarioHeader}print("Hello from ${clean}!")\n`
    };
    projectsData[clean] = {
        name: clean,
        desc,
        scenario,
        updated: formatNowStamp(),
        files: initialFiles
    };

    try {
        const dir = await invokeRust('save_all_project_files', {
            projectName: clean,
            files: initialFiles
        });
        if (dir) projectDirCache[clean] = dir;
        await invokeRust('update_project_metadata', {
            projectName: clean,
            desc,
            scenario
        });
    } catch (e) {
        console.warn('プロジェクト保存エラー:', e);
    }

    closeNewProjectModal();
    renderProjectCards();
    await openProject(clean);
}

async function deleteFolder(key) {
    if (!confirm(`フォルダ「${key}」を削除してもよろしいですか？\n中のファイルもすべて消去されます。`)) {
        return;
    }
    try {
        await invokeRust('delete_project_dir', { projectName: key });
    } catch (e) {
        console.warn('フォルダ削除エラー:', e);
    }
    delete projectsData[key];
    delete projectDirCache[key];
    renderProjectCards();
}

async function promptNewFile() {
    const fName = prompt("新しいファイル名（例: utils.py）を入力してください：", "utils.py");
    if (!fName) return;
    const cleanName = fName.trim();
    if (!cleanName.endsWith('.py') || cleanName.includes('/') || cleanName.includes('\\') || cleanName.includes('..')) {
        alert("英数字の .py で終わるファイル名を入力してください。");
        return;
    }
    const proj = projectsData[currentProjectKey];
    if (proj.files[cleanName]) {
        alert("同名のファイルがすでに存在します。");
        return;
    }
    const initialCode = `# [${cleanName}]\n`;
    proj.files[cleanName] = initialCode;
    try {
        await invokeRust('save_project_file', {
            projectName: currentProjectKey,
            fileName: cleanName,
            content: initialCode
        });
    } catch (e) {
        console.warn('新規ファイル保存エラー:', e);
    }
    selectFile(cleanName);
}

async function openFileAction() {
    if (activeMode !== 'free' || !currentProjectKey) return;
    const proj = projectsData[currentProjectKey];
    if (proj && currentFileKey) {
        proj.files[currentFileKey] = document.getElementById('codeEditor').value;
        try {
            const dir = await invokeRust('save_all_project_files', {
                projectName: currentProjectKey,
                files: proj.files
            });
            alert(`全ファイルを保存しました！\n保存先:\n${dir}`);
            return;
        } catch (e) {}
    }
    alert("【ファイル操作】\n・左のファイルツリーから新規作成・切替ができます\n・編集内容は自動保存されます");
}
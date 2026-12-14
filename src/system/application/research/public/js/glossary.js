// --- INLINE GLOSSARY & DICTIONARY MODAL ---
function escapeHtmlForGlossary(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeRegExpForGlossary(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isEnhancedGlossaryEnabled() {
    return typeof GLOSSARY_CONFIG === 'undefined' || GLOSSARY_CONFIG.ENHANCED_MODE !== false;
}

function getActiveGlossaryEntries() {
    const enhanced = isEnhancedGlossaryEnabled();
    const coreSet = typeof CORE_GLOSSARY_TERMS !== 'undefined' ? new Set(CORE_GLOSSARY_TERMS) : null;
    const keys = Object.keys(IT_DICTIONARY).filter(k => enhanced || !coreSet || coreSet.has(k));

    const aliasToKey = {};
    const patterns = [];

    keys.forEach(key => {
        aliasToKey[key.toLowerCase()] = key;
        patterns.push(key);
        if (enhanced && Array.isArray(IT_DICTIONARY[key]?.aliases)) {
            IT_DICTIONARY[key].aliases.forEach(alias => {
                if (alias) {
                    aliasToKey[alias.toLowerCase()] = key;
                    patterns.push(alias);
                }
            });
        }
    });

    patterns.sort((a, b) => b.length - a.length);
    return { aliasToKey, patterns };
}

function buildGlossaryRegex(patterns) {
    if (!patterns || patterns.length === 0) return null;
    const parts = patterns.map(term => {
        const escaped = escapeRegExpForGlossary(term);
        const startBoundary = /^[A-Za-z0-9_]/.test(term) ? '(?<![A-Za-z0-9_])' : '';
        const endBoundary = /[A-Za-z0-9_]$/.test(term) ? '(?![A-Za-z0-9_])' : '';
        return `${startBoundary}${escaped}${endBoundary}`;
    });
    return new RegExp(`(${parts.join('|')})`, 'gi');
}

function injectInlineGlossary(text, enableLinks = true) {
    const safeText = escapeHtmlForGlossary(text || '');
    if (!safeText || !enableLinks) return safeText;

    const { aliasToKey, patterns } = getActiveGlossaryEntries();
    const regex = buildGlossaryRegex(patterns);
    if (!regex) return safeText;

    return safeText.replace(regex, (match) => {
        const canonicalKey = aliasToKey[match.toLowerCase()] || match;
        const encodedKey = encodeURIComponent(canonicalKey);
        const safeTitle = escapeHtmlForGlossary(canonicalKey);
        return `<span onclick="openGlossaryModal(decodeURIComponent('${encodedKey}'), event)" role="button" tabindex="0" class="cursor-pointer underline decoration-indigo-500 decoration-dotted underline-offset-4 text-indigo-600 dark:text-indigo-400 font-semibold hover:bg-indigo-100/60 dark:hover:bg-indigo-900/40 px-1 rounded transition-colors" title="用語辞書を表示: ${safeTitle}">${match}</span>`;
    });
}

function extractGlossaryTerms(text) {
    if (!text) return [];
    const { aliasToKey, patterns } = getActiveGlossaryEntries();
    const regex = buildGlossaryRegex(patterns);
    if (!regex) return [];

    const seen = new Set();
    const results = [];
    let match;
    while ((match = regex.exec(text)) !== null) {
        const canonicalKey = aliasToKey[match[0].toLowerCase()];
        if (canonicalKey && !seen.has(canonicalKey)) {
            seen.add(canonicalKey);
            results.push(canonicalKey);
        }
    }
    return results;
}

function renderDetailGlossaryChips(art) {
    const container = document.getElementById('detailGlossaryChips');
    if (!container) return;

    if (!isEnhancedGlossaryEnabled() || !art) {
        container.innerHTML = '';
        container.classList.add('hidden');
        return;
    }

    const terms = extractGlossaryTerms(`${art.title || ''} ${art.description || ''}`);
    if (terms.length === 0) {
        container.innerHTML = '';
        container.classList.add('hidden');
        return;
    }

    container.innerHTML = `
        <span class="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
            <i data-lucide="book-open" class="w-3.5 h-3.5 text-indigo-500"></i>
            <span>関連IT用語:</span>
        </span>
        ${terms.map(term => {
            const encodedTerm = encodeURIComponent(term);
            const safeLabel = escapeHtmlForGlossary(term);
            return `<button type="button" onclick="openGlossaryModal(decodeURIComponent('${encodedTerm}'), event)" class="px-2 py-0.5 rounded-md text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 transition-colors cursor-pointer">${safeLabel}</button>`;
        }).join('')}
    `;
    container.classList.remove('hidden');
}

function resolveGlossaryKey(term) {
    if (!term) return null;
    const lower = term.toLowerCase();
    for (const key of Object.keys(IT_DICTIONARY)) {
        if (key.toLowerCase() === lower) return key;
        const aliases = IT_DICTIONARY[key]?.aliases;
        if (Array.isArray(aliases) && aliases.some(a => a.toLowerCase() === lower)) {
            return key;
        }
    }
    return null;
}

function openGlossaryModal(term, event) {
    if (event) event.stopPropagation();
    const dictKey = resolveGlossaryKey(term);
    const displayTerm = dictKey || term;
    const info = IT_DICTIONARY[dictKey] || {
        category: "IT Term",
        summary: `${term} に関するナレッジ情報`,
        detail: "この用語の詳細はローカルデータベースに登録可能です。"
    };
    document.getElementById('glossaryTerm').innerText = displayTerm;
    document.getElementById('glossaryCategory').innerText = info.category;
    document.getElementById('glossarySummary').innerText = info.summary;
    document.getElementById('glossaryDetail').innerText = info.detail;
    document.getElementById('glossaryModal').classList.remove('opacity-0', 'pointer-events-none');
    if (window.lucide) lucide.createIcons();
}

function closeGlossaryModal() {
    document.getElementById('glossaryModal').classList.add('opacity-0', 'pointer-events-none');
}

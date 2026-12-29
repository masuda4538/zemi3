// ===================================================================
// 文言辞書（i18n）管理モジュール（locales/adult.json 等を読み込み・画面反映）
// 将来 locales/kid.json（ふりがな・こども向け表記）を追加するだけで自動切替可能
// ===================================================================

const I18N_DEFAULT_LOCALE = 'adult';
const I18N_SUPPORTED_LOCALES = ['adult', 'kid_high', 'kid_low'];
let currentAppLocale = I18N_DEFAULT_LOCALE;

/**
 * ロケール指定値を 'adult' | 'kid_high' | 'kid_low' に正規化する（旧 'kid' / boolean も互換対応）
 * @param {unknown} raw
 * @returns {'adult'|'kid_high'|'kid_low'}
 */
function normalizeI18nLocale(raw) {
    if (raw === true || raw === 'kid') return 'kid_high';
    if (raw === false || raw === null || raw === undefined || raw === '') return I18N_DEFAULT_LOCALE;
    const s = String(raw).trim();
    if (I18N_SUPPORTED_LOCALES.includes(s)) return s;
    return I18N_DEFAULT_LOCALE;
}

/**
 * プレーンテキスト用途（placeholder / title / alert 等）で <ruby> タグを安全に除去する
 * @param {string} text
 * @returns {string}
 */
function stripRubyTags(text) {
    return String(text ?? '')
        .replace(/<ruby>([^<>]+?)<rt>[^<>]*?<\/rt><\/ruby>/g, '$1')
        .replace(/<\/?(?:ruby|rt|rp)>/g, '');
}
const i18nDictionaries = {};
const i18nLoadingPromises = {};

/**
 * HTML 特殊文字をエスケープする（state.js 読込前でも安全に動作させるためフォールバック内蔵）
 * @param {unknown} str
 * @returns {string}
 */
function i18nEscapeHtml(str) {
    if (typeof escapeHtml === 'function') {
        return escapeHtml(str);
    }
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/**
 * ドット区切りキー（例: "editor.run" / "tour.steps.0.title"）で辞書から値を取得する
 * @param {object|null|undefined} dict
 * @param {string} key
 * @returns {unknown}
 */
function lookupI18nValue(dict, key) {
    if (!dict || !key) return undefined;
    const parts = String(key).split('.');
    let cur = dict;
    for (const part of parts) {
        if (cur === null || cur === undefined || typeof cur !== 'object') {
            return undefined;
        }
        cur = cur[part];
    }
    return cur;
}

/**
 * テンプレート文字列の {param} を置換する
 * @param {string} template
 * @param {Record<string, unknown>} params
 * @param {boolean} escapeParams true の場合は埋め込み値のみ HTML エスケープする
 * @returns {string}
 */
function interpolateI18nTemplate(template, params = {}, escapeParams = false) {
    if (typeof template !== 'string') return '';
    if (!params || typeof params !== 'object') return template;
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
        if (!Object.prototype.hasOwnProperty.call(params, name)) {
            return match;
        }
        const val = params[name] ?? '';
        return escapeParams ? i18nEscapeHtml(val) : String(val);
    });
}

/**
 * 指定キーのプレーンテキスト文言を取得する（未読込・未定義時は adult → fallback → key）
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @param {string} [fallback]
 * @returns {string}
 */
function t(key, params = {}, fallback = '') {
    let raw = lookupI18nValue(i18nDictionaries[currentAppLocale], key);
    if (typeof raw !== 'string') {
        raw = lookupI18nValue(i18nDictionaries[I18N_DEFAULT_LOCALE], key);
    }
    if (typeof raw !== 'string') {
        raw = fallback || key;
    }
    return stripRubyTags(interpolateI18nTemplate(raw, params, false));
}

/**
 * 指定キーの HTML 文言を取得する（<ruby> や <strong> 等を保持しつつ、埋め込み値のみエスケープ）
 * @param {string} key
 * @param {Record<string, unknown>} [params]
 * @param {string} [fallback]
 * @returns {string}
 */
function tHtml(key, params = {}, fallback = '') {
    let raw = lookupI18nValue(i18nDictionaries[currentAppLocale], key);
    if (typeof raw !== 'string') {
        raw = lookupI18nValue(i18nDictionaries[I18N_DEFAULT_LOCALE], key);
    }
    if (typeof raw !== 'string') {
        raw = fallback || key;
    }
    return interpolateI18nTemplate(raw, params, true);
}

/**
 * 指定ロケールの JSON ファイル（locales/<locale>.json）を非同期で読み込みキャッシュする
 * @param {string} locale
 * @returns {Promise<object|null>}
 */
async function loadLocaleDictionary(locale) {
    const safeLocale = String(locale || I18N_DEFAULT_LOCALE).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeLocale) return null;
    if (i18nDictionaries[safeLocale]) {
        return i18nDictionaries[safeLocale];
    }
    if (i18nLoadingPromises[safeLocale]) {
        return i18nLoadingPromises[safeLocale];
    }

    const promise = (async () => {
        try {
            const resp = await fetch(`./locales/${safeLocale}.json`, { cache: 'no-cache' });
            if (resp.ok) {
                const json = await resp.json();
                if (json && typeof json === 'object') {
                    i18nDictionaries[safeLocale] = json;
                    return json;
                }
            }
        } catch (err) {
            console.warn(`文言JSON fetch スキップ (${safeLocale}):`, err);
        }

        // fetch が使えない環境向けフォールバック（Rust 埋め込み JSON から取得）
        try {
            if (typeof invokeRust === 'function') {
                const raw = await invokeRust('get_locale_json', { locale: safeLocale });
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') {
                        i18nDictionaries[safeLocale] = parsed;
                        return parsed;
                    }
                }
            }
        } catch (err) {
            console.warn(`文言JSON Rust取得スキップ (${safeLocale}):`, err);
        } finally {
            delete i18nLoadingPromises[safeLocale];
        }
        return null;
    })();

    i18nLoadingPromises[safeLocale] = promise;
    return promise;
}

/**
 * DOM 上の data-i18n* 属性へ現在の文言辞書を一括反映する
 * @param {ParentNode} [root=document]
 */
function applyI18nToDom(root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return;

    root.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (!key) return;
        const htmlVal = tHtml(key, {}, el.textContent || '');
        if (el.tagName !== 'OPTION' && (htmlVal.includes('<ruby>') || htmlVal.includes('<rt>'))) {
            el.innerHTML = htmlVal;
        } else {
            el.textContent = stripRubyTags(htmlVal);
        }
    });

    root.querySelectorAll('[data-i18n-html]').forEach(el => {
        const key = el.getAttribute('data-i18n-html');
        if (!key) return;
        el.innerHTML = tHtml(key, {}, el.innerHTML || '');
    });

    root.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (!key) return;
        el.setAttribute('placeholder', t(key, {}, el.getAttribute('placeholder') || ''));
    });

    root.querySelectorAll('[data-i18n-title]').forEach(el => {
        const key = el.getAttribute('data-i18n-title');
        if (!key) return;
        el.setAttribute('title', t(key, {}, el.getAttribute('title') || ''));
    });

    root.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
        const key = el.getAttribute('data-i18n-aria-label');
        if (!key) return;
        el.setAttribute('aria-label', t(key, {}, el.getAttribute('aria-label') || ''));
    });
}

/**
 * ツアー定義（TOUR_PRACTICE_TASK / tourSteps）の文言を現在のロケール JSON と同期する
 */
function syncTourLocaleData() {
    if (typeof TOUR_PRACTICE_TASK !== 'undefined' && TOUR_PRACTICE_TASK) {
        TOUR_PRACTICE_TASK.title = t('tour.practiceTitle');
        TOUR_PRACTICE_TASK.desc = t('tour.practiceDesc');
    }

    if (typeof tourSteps !== 'undefined' && Array.isArray(tourSteps)) {
        tourSteps.forEach((step, idx) => {
            const baseKey = `tour.steps.${idx}`;
            step.title = t(`${baseKey}.title`);
            step.text = t(`${baseKey}.text`);
            const tipVal = lookupI18nValue(i18nDictionaries[currentAppLocale], `${baseKey}.tip`)
                ?? lookupI18nValue(i18nDictionaries[I18N_DEFAULT_LOCALE], `${baseKey}.tip`);
            if (typeof tipVal === 'string') {
                step.tip = tipVal;
            }
            if (step.waitForAction) {
                const actionLabel = lookupI18nValue(i18nDictionaries[currentAppLocale], `${baseKey}.actionLabel`)
                    ?? lookupI18nValue(i18nDictionaries[I18N_DEFAULT_LOCALE], `${baseKey}.actionLabel`);
                const doneLabel = lookupI18nValue(i18nDictionaries[currentAppLocale], `${baseKey}.doneLabel`)
                    ?? lookupI18nValue(i18nDictionaries[I18N_DEFAULT_LOCALE], `${baseKey}.doneLabel`);
                if (typeof actionLabel === 'string') step.waitForAction.label = actionLabel;
                if (typeof doneLabel === 'string') step.waitForAction.doneLabel = doneLabel;
            }
        });
    }
}

/**
 * アプリ全体の表示ロケールを切り替えて DOM・動的データへ反映する
 * （指定ロケールの JSON がまだ無い場合は自動的に adult.json へフォールバック）
 * @param {'adult'|'kid'|string} locale
 * @returns {Promise<string>}
 */
async function setAppLocale(locale = I18N_DEFAULT_LOCALE) {
    const requested = normalizeI18nLocale(locale);
    await loadLocaleDictionary(I18N_DEFAULT_LOCALE);

    let active = I18N_DEFAULT_LOCALE;
    if (requested !== I18N_DEFAULT_LOCALE) {
        const loaded = await loadLocaleDictionary(requested);
        if (loaded) {
            active = requested;
        }
    }

    currentAppLocale = active;
    if (document.documentElement) {
        document.documentElement.dataset.locale = active;
        document.documentElement.classList.toggle('kid-mode', active !== I18N_DEFAULT_LOCALE);
        document.documentElement.classList.toggle('kid-low-mode', active === 'kid_low');
        document.documentElement.classList.toggle('kid-high-mode', active === 'kid_high');
    }

    syncTourLocaleData();
    applyI18nToDom(document);
    return active;
}

/**
 * 起動時に既定ロケールを読み込む
 * @param {'adult'|'kid_high'|'kid_low'|string} [initialLocale='adult']
 */
function initAppI18n(initialLocale = I18N_DEFAULT_LOCALE) {
    return setAppLocale(initialLocale);
}

// スクリプト読込直後に既定文言 JSON の取得を開始し、DOM 構築完了と同時に反映する
loadLocaleDictionary(I18N_DEFAULT_LOCALE);
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        const initial = (typeof audienceMode !== 'undefined') ? audienceMode : I18N_DEFAULT_LOCALE;
        initAppI18n(initial);
    });
} else {
    const initial = (typeof audienceMode !== 'undefined') ? audienceMode : I18N_DEFAULT_LOCALE;
    initAppI18n(initial);
}

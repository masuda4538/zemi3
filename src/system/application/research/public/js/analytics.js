// --- TREND ANALYTICS DASHBOARD (DOUGHNUT + RANKING BARS + KEYWORD BAR CHART) ---
let trendChartInstance = null;
let keywordChartInstance = null;

function jumpToCategoryFromAnalytics(cat) {
    state.selectedCategory = cat;
    const dropdown = document.getElementById('categoryDropdown');
    if (dropdown) dropdown.value = cat;
    setViewFilter('all');
}

function initChart() {
    const canvas = document.getElementById('trendChartCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (trendChartInstance) {
        trendChartInstance.destroy();
        trendChartInstance = null;
    }
    if (keywordChartInstance) {
        keywordChartInstance.destroy();
        keywordChartInstance = null;
    }

    const isDark = document.documentElement.classList.contains('dark');
    const textColor = isDark ? '#e2e8f0' : '#334155';
    const subTextColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';
    const borderColor = isDark ? '#0f172a' : '#ffffff';

    const regionArticles = typeof SAMPLE_ARTICLES !== 'undefined'
        ? SAMPLE_ARTICLES.filter(a => resolveArticleRegion(a) === state.currentRegion)
        : [];

    const regionTag = document.getElementById('analyticsRegionTag');
    if (regionTag) regionTag.innerText = state.currentRegion === 'jp' ? '🇯🇵 JP' : '🌐 Global';

    const categoryOrder = (typeof CATEGORIES !== 'undefined' ? CATEGORIES : ["すべて", "AI/LLM", "フロントエンド", "バックエンド", "Cloud/DevOps", "セキュリティ", "モバイル"])
        .filter(c => c !== 'すべて');

    const countMap = {};
    categoryOrder.forEach(c => { countMap[c] = 0; });
    regionArticles.forEach(art => {
        const cat = art.category || 'その他';
        countMap[cat] = (countMap[cat] || 0) + 1;
    });

    const sortedEntries = Object.entries(countMap)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1]);

    const labels = sortedEntries.map(([k]) => k);
    const counts = sortedEntries.map(([, v]) => v);

    const totalCount = counts.reduce((a, b) => a + b, 0);
    const palette = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#3b82f6', '#84cc16', '#64748b'];

    // --- 1. Render Top KPI Summary Cards ---
    const kpiRow = document.getElementById('analyticsKpiRow');
    if (kpiRow) {
        const trendingCount = regionArticles.filter(a => a.isTrending).length;
        const avgViews = regionArticles.length > 0
            ? Math.round(regionArticles.reduce((s, a) => s + (a.viewsCount || 0), 0) / regionArticles.length)
            : 0;
        const topCat = labels[0] || '-';
        const topPct = totalCount > 0 ? ((counts[0] / totalCount) * 100).toFixed(1) : '0.0';

        kpiRow.innerHTML = `
            <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
                <div class="text-[11px] font-bold text-slate-400">集計記事数</div>
                <div class="mt-1 text-xl font-black text-slate-900 dark:text-white">${regionArticles.length}<span class="text-xs font-semibold text-slate-400 ml-1">件</span></div>
            </div>
            <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
                <div class="text-[11px] font-bold text-slate-400">最多カテゴリ</div>
                <div class="mt-1 text-base sm:text-lg font-black text-indigo-600 dark:text-indigo-400 truncate">${topCat} <span class="text-xs font-bold text-slate-500">(${topPct}%)</span></div>
            </div>
            <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
                <div class="text-[11px] font-bold text-slate-400">トレンド (HOT)</div>
                <div class="mt-1 text-xl font-black text-rose-500">${trendingCount}<span class="text-xs font-semibold text-slate-400 ml-1">件</span></div>
            </div>
            <div class="bg-white dark:bg-slate-900 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 shadow-xs">
                <div class="text-[11px] font-bold text-slate-400">平均注目度</div>
                <div class="mt-1 text-xl font-black text-emerald-500">${avgViews.toLocaleString()}<span class="text-xs font-semibold text-slate-400 ml-1">views</span></div>
            </div>
        `;
    }

    // --- 2. Render Category Ranking Bars ---
    const barsEl = document.getElementById('analyticsCategoryBars');
    if (barsEl) {
        barsEl.innerHTML = labels.map((label, i) => {
            const val = counts[i];
            const pct = totalCount > 0 ? ((val / totalCount) * 100).toFixed(1) : '0.0';
            const color = palette[i % palette.length];
            return `
                <button onclick="jumpToCategoryFromAnalytics('${label}')" class="w-full text-left group hover:bg-slate-50 dark:hover:bg-slate-800/60 p-1.5 -mx-1.5 rounded-lg transition-colors">
                    <div class="flex items-center justify-between text-xs mb-1">
                        <span class="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                            <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:${color}"></span>
                            <span class="group-hover:text-brand-600 dark:group-hover:text-brand-400 transition-colors">${label}</span>
                        </span>
                        <span class="font-mono font-bold text-slate-600 dark:text-slate-300">${regionArticles.length > 0 ? `${val}件 · ` : ''}${pct}%</span>
                    </div>
                    <div class="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div class="h-full rounded-full transition-all duration-500" style="width:${pct}%; background:${color}"></div>
                    </div>
                </button>
            `;
        }).join('');
    }

    // --- 3. Modern Doughnut Chart with Center Total & Ring % Labels ---
    const doughnutCenterAndPctPlugin = {
        id: 'doughnutCenterAndPct',
        afterDatasetsDraw(chart) {
            const { ctx: c, data, chartArea } = chart;
            const dataset = data.datasets[0];
            const meta = chart.getDatasetMeta(0);
            if (!meta || !meta.data || !dataset) return;
            const total = dataset.data.reduce((a, b) => a + b, 0);
            if (total <= 0) return;

            c.save();
            // Center Total Text
            if (meta.data[0]) {
                const cx = meta.data[0].x;
                const cy = meta.data[0].y;
                c.textAlign = 'center';
                c.textBaseline = 'middle';
                c.fillStyle = subTextColor;
                c.font = 'bold 10px Inter, sans-serif';
                c.fillText(regionArticles.length > 0 ? 'TOTAL' : 'SHARE', cx, cy - 12);
                c.fillStyle = textColor;
                c.font = '900 22px Inter, sans-serif';
                c.fillText(regionArticles.length > 0 ? `${total}件` : '100%', cx, cy + 8);
            }

            // Percentage on each ring slice
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.font = 'bold 11px Inter, sans-serif';
            meta.data.forEach((arc, i) => {
                const val = dataset.data[i];
                if (!val || arc.hidden) return;
                const pct = (val / total) * 100;
                if (pct < 6) return;
                const { x, y, startAngle, endAngle, innerRadius, outerRadius } = arc.getProps(['x', 'y', 'startAngle', 'endAngle', 'innerRadius', 'outerRadius'], true);
                const midAngle = (startAngle + endAngle) / 2;
                const r = innerRadius + (outerRadius - innerRadius) * 0.5;
                const tx = x + Math.cos(midAngle) * r;
                const ty = y + Math.sin(midAngle) * r;
                c.fillStyle = '#ffffff';
                c.fillText(`${Math.round(pct)}%`, tx, ty);
            });
            c.restore();
        }
    };

    trendChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                label: '記事数',
                data: counts,
                backgroundColor: labels.map((_, i) => palette[i % palette.length]),
                borderColor,
                borderWidth: 3,
                borderRadius: 6,
                spacing: 2,
                hoverOffset: 6
            }]
        },
        plugins: [doughnutCenterAndPctPlugin],
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '62%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (context) => {
                            const val = context.parsed || 0;
                            const pct = totalCount > 0 ? ((val / totalCount) * 100).toFixed(1) : 0;
                            return regionArticles.length > 0
                                ? ` ${context.label}: ${val}件 (${pct}%)`
                                : ` ${context.label}: ${pct}%`;
                        }
                    }
                }
            }
        }
    });

    // --- 4. Keyword Mentions Horizontal Bar Chart ---
    const barCanvas = document.getElementById('keywordBarCanvas');
    if (barCanvas) {
        const bctx = barCanvas.getContext('2d');
        const keywordDefs = [
            { label: 'AI / LLM', pattern: /ai|llm|gpt|rag|mcp|ローカルllm/i, color: '#6366f1' },
            { label: 'React / TS', pattern: /react|typescript|tailwind|next|frontend/i, color: '#0ea5e9' },
            { label: 'Rust / Go', pattern: /rust|axum|tokio|go\s|wasm|tauri/i, color: '#f59e0b' },
            { label: 'Kubernetes / Cloud', pattern: /kubernetes|k8s|terraform|aws|docker|ebpf|opentelemetry/i, color: '#10b981' },
            { label: 'Security / SBOM', pattern: /sbom|security|セキュリティ|脆弱性|oauth|passkey|パスキー|vlan/i, color: '#ec4899' }
        ];

        const kwData = keywordDefs.map(kw => {
            if (regionArticles.length === 0) return 0;
            return regionArticles.filter(a => kw.pattern.test(`${a.title} ${a.description}`)).length;
        });

        const displayKwData = kwData;

        keywordChartInstance = new Chart(bctx, {
            type: 'bar',
            data: {
                labels: keywordDefs.map(k => k.label),
                datasets: [{
                    label: '言及記事数',
                    data: displayKwData,
                    backgroundColor: keywordDefs.map(k => k.color),
                    borderRadius: 8,
                    barThickness: 20
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: (c) => ` ${c.parsed.x} 件の記事で言及`
                        }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        ticks: { stepSize: 1, color: subTextColor, font: { size: 11 } },
                        grid: { color: gridColor }
                    },
                    y: {
                        ticks: { color: textColor, font: { size: 11, weight: 'bold' } },
                        grid: { display: false }
                    }
                }
            }
        });
    }
}

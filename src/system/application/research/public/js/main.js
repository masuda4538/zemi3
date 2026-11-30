// --- KEYBOARD SHORTCUTS & APP BOOTSTRAP ---
window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement?.tagName.toLowerCase();
    const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';

    if (e.key === 'Escape') {
        closeDetailPanel();
        closeGlossaryModal();
        hideContextMenu();
        if (state.sidebarOpenMobile) toggleSidebar();
    }

    if ((!isTyping && e.key === '/') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        const input = document.getElementById('searchInput');
        if (input) input.focus();
    }

    if (e.altKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        refreshArticlesFromAPI();
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
    }
});

window.addEventListener('click', () => { hideContextMenu(); });

window.onload = function() {
    loadLocalState();
    setViewFilter('all');
    initChart();
    fetchLiveNewsAPI();
};

// Ensure mouse wheel over cards always scrolls #mainScrollArea even in restricted WebViews
document.addEventListener('DOMContentLoaded', () => {
    const scrollArea = document.getElementById('mainScrollArea');
    if (!scrollArea) return;
    scrollArea.addEventListener('wheel', (e) => {
        if (e.deltaY === 0) return;
        const before = scrollArea.scrollTop;
        requestAnimationFrame(() => {
            if (scrollArea.scrollTop === before) {
                scrollArea.scrollTop += e.deltaY;
            }
        });
    }, { passive: true });
});

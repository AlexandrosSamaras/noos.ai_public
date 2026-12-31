(() => {
if (window.__noosai_injected) return;
window.__noosai_injected = true;

// content.js - v3.4.0

// --- Variables ---
let resultPanel = null;
let hidePanelTimeoutId = null;
const PANEL_FADE_DURATION = 250;
let panelJustShown = false;
let panelHistory = [];
let historyIndex = -1;
let isNavigatingHistory = false;

// Private closure state (inaccessible to host page scripts)
let currentPanelPlainText = '';
let currentPanelTitle = '';
let currentSummaryForTranslation = '';
let currentSearchResultForTranslation = '';
let currentFollowUpContext = '';
let currentPanelIsError = false;
let currentStreamCitationsHtml = '';

window.extensionEnabled = true;
window.magicPointerEnabled = true;
window.ghostWriterEnabled = true;

const DISABLED_DOMAINS = ["buy.stripe.com", "checkout.stripe.com"];

// Day-1 Sandbox isolated-world detection signal
if (window.location.origin === 'https://noosai.co.uk' && window.location.pathname.startsWith('/app/sandbox')) {
    document.documentElement.dataset.noosaiInstalled = '3.4.0';
    window.dispatchEvent(new CustomEvent('noosai-extension-ready', { detail: { version: '3.4.0' } }));
}

console.log("NoosAI Content Script: Initializing (v3.4.0)...");

// --- Initialization ---
function initializeExtensionState() { console.log("CS: Init state..."); chrome.storage.sync.get(['extensionEnabled', 'enableMagicPointer', 'enableGhostWriter'], (data) => { if (chrome.runtime.lastError) { console.error("CS: Error loading state", chrome.runtime.lastError); } else { window.extensionEnabled = data.extensionEnabled !== !1; window.magicPointerEnabled = data.enableMagicPointer !== !1; window.ghostWriterEnabled = data.enableGhostWriter !== !1; console.log("CS: State loaded."); } }); }

function checkExtentionRunAnalysis() { const host = window.location.hostname; if (DISABLED_DOMAINS.includes(host)) return false; return window.extensionEnabled; }

// --- Utility: Inject CSS ---
function injectStyles() {
    if (document.getElementById('noosai-styles')) return;
    const link = document.createElement('link');
    link.id = 'noosai-styles';
    link.rel = 'stylesheet';
    link.type = 'text/css';
    link.href = chrome.runtime.getURL('content.css');
    (document.head || document.documentElement).appendChild(link);
    console.log("CS: Injected content.css");
}

// --- Utility: Create Result Panel ---
function createResultPanel() {
    if (resultPanel) return;
    console.log("CS: Creating panel");

    injectStyles(); // Ensure CSS is loaded

    try {
        resultPanel = document.createElement('div');
        resultPanel.id = 'noosai-result-panel';
        resultPanel.classList.add('panel-hidden');

        // Header
        const header = document.createElement('div');

        // --- History Navigation ---
        const historyNavContainer = document.createElement('div');
        historyNavContainer.style.display = 'flex';
        historyNavContainer.style.gap = '8px';

        const backButton = document.createElement('button');
        backButton.id = 'noosai-panel-back-button';
        backButton.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>`;
        backButton.title = 'Previous Result';
        backButton.classList.add('noosai-nav-btn');

        const forwardButton = document.createElement('button');
        forwardButton.id = 'noosai-panel-forward-button';
        forwardButton.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>`;
        forwardButton.title = 'Next Result';
        forwardButton.classList.add('noosai-nav-btn');

        historyNavContainer.appendChild(backButton);
        historyNavContainer.appendChild(forwardButton);

        const title = document.createElement('span');
        title.id = 'noosai-panel-title';
        title.textContent = 'NoosAI';

        const closeButton = document.createElement('button');
        closeButton.id = 'noosai-panel-close-button';
        closeButton.innerHTML = '×';

        header.appendChild(historyNavContainer);
        header.appendChild(title);
        header.appendChild(closeButton);

        // Content Area
        const contentArea = document.createElement('div');
        contentArea.id = 'noosai-panel-content';

        // Translate Summary Container (Hidden by default)
        const translateSummaryContainer = document.createElement('div');
        translateSummaryContainer.id = 'noosai-translate-summary-container';
        // Keep functional styles inline or move to CSS (moving to CSS preferred, but keeping minimal here for logic safety if CSS fails)
        translateSummaryContainer.style.display = 'none';
        translateSummaryContainer.style.marginTop = '15px';
        translateSummaryContainer.style.padding = '10px 16px'; // Added side padding
        translateSummaryContainer.style.borderTop = '1px solid rgba(255,255,255,0.1)';

        const translateSummaryLabel = document.createElement('label');
        translateSummaryLabel.textContent = 'Translate this summary to:';
        translateSummaryLabel.style.display = 'block';
        translateSummaryLabel.style.marginBottom = '8px';
        translateSummaryLabel.style.fontSize = '12px';
        translateSummaryLabel.style.opacity = '0.7';

        const translateSummarySelect = document.createElement('select');
        translateSummarySelect.id = 'noosai-translate-summary-select';
        translateSummarySelect.className = 'noosai-select'; // Use CSS class
        // Removed inline styles to use .noosai-select in CSS

        const languages = [
            { code: 'en', name: 'English' }, { code: 'es', name: 'Spanish' }, { code: 'fr', name: 'French' },
            { code: 'de', name: 'German' }, { code: 'it', name: 'Italian' }, { code: 'pt', name: 'Portuguese' },
            { code: 'zh', name: 'Chinese' }, { code: 'ja', name: 'Japanese' }, { code: 'ru', name: 'Russian' },
            { code: 'el', name: 'Greek' }
        ];

        languages.forEach(lang => {
            const option = document.createElement('option');
            option.value = lang.code;
            option.textContent = lang.name;
            translateSummarySelect.appendChild(option);
        });

        translateSummaryContainer.appendChild(translateSummaryLabel);
        translateSummaryContainer.appendChild(translateSummarySelect);

        // Follow Up Area
        const followUpInputContainer = document.createElement('div');
        followUpInputContainer.id = 'noosai-followup-container';
        Object.assign(followUpInputContainer.style, {
            display: 'none', marginTop: '15px', paddingTop: '10px',
            borderTop: '1px solid rgba(255,255,255,0.1)', flexDirection: 'column', gap: '8px',
            padding: '10px 16px' // Added side padding
        });

        const followUpInput = document.createElement('input');
        followUpInput.type = 'text';
        followUpInput.id = 'noosai-followup-input';
        followUpInput.placeholder = 'Ask a follow-up question...';
        Object.assign(followUpInput.style, {
            width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.1)',
            fontSize: '13px', outline: 'none', boxSizing: 'border-box'
        });

        const followUpButton = document.createElement('button');
        followUpButton.id = 'noosai-followup-button';
        followUpButton.textContent = 'Send';
        followUpButton.className = 'noosai-action-btn'; // Use CSS class
        followUpButton.style.alignSelf = 'flex-end'; // Specific layout tweak

        followUpInputContainer.appendChild(followUpInput);
        followUpInputContainer.appendChild(followUpButton);


        // --- [NEW] Share Button & Dropdown ---
        const shareContainer = document.createElement('div');
        Object.assign(shareContainer.style, { position: 'relative', display: 'inline-block' });

        const shareButton = document.createElement('button');
        shareButton.id = 'noosai-panel-share-button';
        shareButton.className = 'noosai-icon-btn'; // Use new CSS class
        shareButton.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path><polyline points="16 6 12 2 8 6"></polyline><line x1="12" y1="2" x2="12" y2="15"></line></svg>`;

        // Removed inline styles and mouseover/out handlers for glow to rely on CSS

        const shareDropdown = document.createElement('div');
        shareDropdown.id = 'noosai-share-dropdown';
        Object.assign(shareDropdown.style, {
            display: 'none', position: 'absolute', bottom: '100%', right: '0', marginBottom: '5px',
            backgroundColor: 'rgba(30, 41, 59, 0.97)', border: '1px solid var(--primary-neon-blue, #00ffff)',
            borderRadius: '6px', boxShadow: '0 0 8px rgba(0, 255, 255, 0.5)', zIndex: '10', minWidth: '180px', overflow: 'hidden'
        });

        shareDropdown.innerHTML = `
            <a id="noosai-share-link" style="display: block; padding: 10px 15px; color: #00ffff; font-weight: 600; text-decoration: none; font-size: 13px; cursor: pointer;">Copy Shareable Link</a>
            <a id="noosai-share-txt" style="display: block; padding: 10px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">Download .txt</a>
            <a id="noosai-share-email" style="display: block; padding: 10px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">Draft in Email</a>
            <a id="noosai-share-docs" style="display: block; padding: 10px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">Draft in Docs</a>
            <a id="noosai-share-notion" style="display: block; padding: 10px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">Send to Notion</a>
            <div style="height: 1px; background-color: #334155; margin: 0 10px;"></div>
            <div style="padding: 8px 15px 4px; font-size: 11px; color: #b5c8e4; text-transform: uppercase; font-weight: 500;">Send to LLM</div>
            <a id="noosai-share-chatgpt" style="display: block; padding: 8px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">ChatGPT</a>
            <a id="noosai-share-gemini" style="display: block; padding: 8px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">Gemini</a>
            <a id="noosai-share-claude" style="display: block; padding: 8px 15px; color: #e7f1fd; text-decoration: none; font-size: 13px; cursor: pointer;">Claude</a>
        `;

        shareContainer.appendChild(shareButton);
        shareContainer.appendChild(shareDropdown);

        shareDropdown.querySelectorAll('a').forEach(link => {
            link.onmouseover = () => link.style.backgroundColor = 'rgba(0, 255, 255, 0.1)';
            link.onmouseout = () => link.style.backgroundColor = 'transparent';
        });
        // --- [END NEW] ---

        // Footer (Action Buttons)
        const footer = document.createElement('div');
        footer.className = 'noosai-footer'; // Use CSS class
        footer.id = 'noosai-panel-footer';
        footer.style.display = 'none'; // Hidden by default, shown when needed
        footer.style.gap = '8px';
        footer.style.justifyContent = 'flex-end';
        footer.style.display = 'flex'; // Reset to flex to match CSS assumption, but control visibility via class later

        const copyButton = document.createElement('button');
        copyButton.id = 'noosai-panel-copy-button';
        copyButton.textContent = 'Copy';
        copyButton.className = 'noosai-action-btn';

        const summarizeResultButton = document.createElement('button');
        summarizeResultButton.id = 'noosai-summarize-result-button';
        summarizeResultButton.textContent = 'Summarize Result';
        summarizeResultButton.className = 'noosai-action-btn';
        summarizeResultButton.style.display = 'none';

        const translateSummaryButton = document.createElement('button');
        translateSummaryButton.id = 'noosai-translate-summary-button';
        translateSummaryButton.textContent = 'Translate Summary';
        translateSummaryButton.className = 'noosai-action-btn';
        translateSummaryButton.style.display = 'none';

        const translateSearchResultButton = document.createElement('button');
        translateSearchResultButton.id = 'noosai-translate-search-result-button';
        translateSearchResultButton.textContent = 'Translate Result';
        translateSearchResultButton.className = 'noosai-action-btn';
        translateSearchResultButton.style.display = 'none';

        const exportButton = document.createElement('button');
        exportButton.id = 'noosai-panel-export-button';
        exportButton.textContent = 'Save to Notion';
        exportButton.className = 'noosai-action-btn';

        footer.appendChild(summarizeResultButton);
        footer.appendChild(translateSummaryButton);
        footer.appendChild(translateSearchResultButton);
        footer.appendChild(shareContainer);
        footer.appendChild(copyButton);
        footer.appendChild(exportButton);

        // Assemble
        resultPanel.appendChild(header);
        resultPanel.appendChild(contentArea);
        resultPanel.appendChild(translateSummaryContainer); // Append inside panel, but maybe separate from contentArea

        // [NEW] Add Search Result Translation Container
        const translateSearchResultContainer = document.createElement('div');
        translateSearchResultContainer.id = 'noosai-translate-search-result-container';
        Object.assign(translateSearchResultContainer.style, { display: 'none', flexShrink: '0', marginTop: '15px', padding: '10px 16px', borderTop: '1px solid #334155' });
        const translateSearchResultLabel = document.createElement('label');
        translateSearchResultLabel.textContent = 'Translate this result to:';
        Object.assign(translateSearchResultLabel.style, { display: 'block', marginBottom: '8px', fontSize: '13px', color: '#b5c8e4 !important', textAlign: 'left', fontFamily: 'inherit' });
        const translateSearchResultSelect = document.createElement('select');
        translateSearchResultSelect.id = 'noosai-translate-search-result-language';
        translateSearchResultSelect.className = 'noosai-select'; // Use CSS class
        // Reuse languages logic or clone
        languages.forEach(lang => {
            const option = document.createElement('option');
            option.value = lang.code;
            option.textContent = lang.name;
            if (lang.code === 'en') option.selected = true;
            translateSearchResultSelect.appendChild(option);
        });
        // Removed inline styles to use .noosai-select in CSS
        translateSearchResultContainer.appendChild(translateSearchResultLabel);
        translateSearchResultContainer.appendChild(translateSearchResultSelect);

        resultPanel.appendChild(translateSearchResultContainer);

        resultPanel.appendChild(followUpInputContainer);
        resultPanel.appendChild(footer);

        document.body.appendChild(resultPanel);

        // Event Listeners (guarded by event.isTrusted on sensitive actions)
        document.getElementById('noosai-panel-close-button')?.addEventListener('click', (e) => { if (!e.isTrusted) return; hideResultPanel(); });
        document.getElementById('noosai-panel-copy-button')?.addEventListener('click', (e) => { if (!e.isTrusted) return; copyPanelContent(); });
        document.getElementById('noosai-panel-export-button')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('notion-button'); });

        document.getElementById('noosai-translate-summary-button')?.addEventListener('click', handleTranslateSummaryClick);
        document.getElementById('noosai-summarize-result-button')?.addEventListener('click', handleSummarizeResultClick);
        document.getElementById('noosai-translate-search-result-button')?.addEventListener('click', handleTranslateSearchResultClick);
        document.getElementById('noosai-panel-share-button')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareButtonClick(); });

        // Share options listeners
        document.getElementById('noosai-share-link')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('link'); });
        document.getElementById('noosai-share-txt')?.addEventListener('click', (e) => { if (!e.isTrusted) return; exportResultText('txt'); });
        document.getElementById('noosai-share-email')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('email'); });
        document.getElementById('noosai-share-docs')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('docs'); });
        document.getElementById('noosai-share-notion')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('notion'); });
        document.getElementById('noosai-share-chatgpt')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('chatgpt'); });
        document.getElementById('noosai-share-gemini')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('gemini'); });
        document.getElementById('noosai-share-claude')?.addEventListener('click', (e) => { if (!e.isTrusted) return; handleShareOptionClick('claude'); });

        makeElementDraggable(resultPanel, header);

        // -- History Listeners --
        backButton.addEventListener('click', () => navigateHistoryBack());
        forwardButton.addEventListener('click', () => navigateHistoryForward());

        // -- Translate Listener --
        translateSummarySelect.addEventListener('change', () => {
            handleTranslateSummaryClick();
        });

        // -- Follow Up Listener --
        followUpButton.addEventListener('click', handleFollowUpSend);
        followUpInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') handleFollowUpSend();
        });

        console.log("CS: Result Panel Created (Glassmorphism Mode).");
    } catch (error) {
        console.error("CS: Error creating panel:", error);
        resultPanel = null;
    }
}


// Helper function to map sentiment labels to colors
function getSentimentColor(sentiment) {
    if (!sentiment) return '#e7f1fd';
    const s = sentiment.toLowerCase();
    if (s.includes('positive') || s.includes('joy') || s.includes('happy') || s.includes('satisfied')) return '#4ade80';
    if (s.includes('negative') || s.includes('angry') || s.includes('frustrat') || s.includes('hate')) return '#f87171';
    if (s.includes('urgent') || s.includes('escalat') || s.includes('critical')) return '#fb923c';
    if (s.includes('mixed') || s.includes('ambivalent')) return '#facc15';
    if (s.includes('neutral') || s.includes('calm')) return '#38bdf8';
    if (s.includes('sad') || s.includes('disappoint')) return '#a78bfa';
    return '#e7f1fd'; // Default: light blue-white
}

// Helper function to safely escape HTML
function escapeHTML(str) {
    if (typeof str !== 'string') return '';
    return str.replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// --- Utility: Show Panel (Simplified Data Handling) ---
function showResultPanel(titleText, resultData, resultType = 'info', isError = false) {
    const wasNavigatingHistory = isNavigatingHistory;
    // --- [NEW] History Management ---
    if (!wasNavigatingHistory && resultType !== 'processing') {
        if (historyIndex < panelHistory.length - 1) {
            panelHistory = panelHistory.slice(0, historyIndex + 1);
        }
        panelHistory.push({ titleText, resultData, resultType });
        historyIndex = panelHistory.length - 1;
        console.log(`CS: Added to history. Index: ${historyIndex}, Total: ${panelHistory.length}`);
    }
    isNavigatingHistory = false;
    // --- [END NEW] ---

    createResultPanel();
    if (resultPanel) {
        if (resultType === 'processing') {
            resultPanel.classList.add('is-processing');
        } else {
            resultPanel.classList.remove('is-processing');
        }
    }

    if (!resultPanel) { console.error("CS: showResultPanel - panel element not found."); return; }
    console.log(`CS: showResultPanel - Type: ${resultType}, Title: ${titleText}, IsError: ${isError}, Data:`, resultData);

    const panelTitle = document.getElementById('noosai-panel-title');
    const contentArea = document.getElementById('noosai-panel-content');
    const copyButton = document.getElementById('noosai-panel-copy-button');
    const summarizeResultButton = document.getElementById('noosai-summarize-result-button');
    const translateSummaryButton = document.getElementById('noosai-translate-summary-button');
    const translateSummaryContainer = document.getElementById('noosai-translate-summary-container');
    const translateSearchResultButton = document.getElementById('noosai-translate-search-result-button');
    const translateSearchResultContainer = document.getElementById('noosai-translate-search-result-container');
    const shareButton = document.getElementById('noosai-panel-share-button'); // [NEW]
    const followupContainer = document.getElementById('noosai-followup-container'); // [NEW]
    const followupInput = document.getElementById('noosai-followup-input'); // [NEW]

    // [MODIFIED] Added shareButton to the check
    if (!contentArea || !panelTitle || !copyButton || !summarizeResultButton || !translateSummaryContainer || !translateSummaryButton || !translateSearchResultButton || !translateSearchResultContainer || !shareButton || !followupContainer || !followupInput) { console.error("CS: Panel sub-elements not found for showResultPanel."); return; }


    if (resultType === 'sentiment') {
        const sentColor = getSentimentColor(resultData.sentiment);
        // Override the CSS gradient text effect (background-clip + text-fill-color)
        panelTitle.style.background = 'none';
        panelTitle.style.webkitTextFillColor = sentColor;
        panelTitle.style.filter = `drop-shadow(0 0 8px ${sentColor})`;
    } else if (resultType === 'search' || resultType === 'magicPointer') {
        panelTitle.style.background = 'none';
        panelTitle.style.webkitTextFillColor = '#00ffff';
        panelTitle.style.filter = 'drop-shadow(0 0 8px rgba(0, 255, 255, 0.5))';
    } else {
        // Reset to default gradient
        panelTitle.style.background = 'linear-gradient(90deg, #60a5fa, #c084fc)';
        panelTitle.style.webkitBackgroundClip = 'text';
        panelTitle.style.webkitTextFillColor = 'transparent';
        panelTitle.style.filter = 'drop-shadow(0 0 10px rgba(139, 92, 246, 0.6))';
    }

    let originalSummaryTextForTranslation = "";
    let originalSearchResultTextForTranslation = "";
    let formattedContent = '';
    let plainTextForCopy = '';
    let showFollowUp = false; // [NEW] Flag to control follow-up bar

    try {
        if (resultType === 'processing') {
            formattedContent = `
                <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px 20px; text-align: center;">
                    <div class="noosai-loading-spinner" style="width: 40px; height: 40px; border: 3px solid rgba(0, 255, 255, 0.1); border-top: 3px solid #00ffff; border-radius: 50%; animation: spin 1s linear infinite; margin-bottom: 20px;"></div>
                    <p style="color: #00ffff; font-size: 13px; letter-spacing: 1.5px; font-weight: 600; text-transform: uppercase; margin: 0 0 10px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">AI is Thinking</p>
                    <p style="color: #b5c8e4; font-size: 14px; line-height: 1.4; margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; opacity: 0.8;">${escapeHTML(resultData?.message || 'Analyzing pixels and context...')}</p>
                </div>`;
            plainTextForCopy = resultData?.message || 'Working...';
        } else if (resultType === 'error') {
            const errorMsg = resultData?.details || resultData?.error || 'An error occurred.';
            const isLimitError = /limit\s*(\([^)]+\))?\s*reached/i.test(errorMsg) || /not included|search.*(pro|byok|paid|upgrade)|requires\s+(pro|byok|paid)/i.test(errorMsg) || errorMsg.includes('Payment Required') || errorMsg.includes('Free tier') || errorMsg.includes('BYOK setup required') || errorMsg.includes('BYOK execution is disabled');
            if (isLimitError) {
                const isByokMissing = errorMsg.includes('BYOK setup required') || errorMsg.includes('BYOK execution is disabled');
                const isMonthlyPaidLimit = /monthly\s+.+limit/i.test(errorMsg) || /for\s+(pro|verifier_pro|studio_team)\s+tier/i.test(errorMsg);
                if (isByokMissing) {
                    formattedContent = `
                        <div style="text-align: center; padding: 18px 12px;">
                            <div style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(0, 255, 255, 0.12); border: 1px solid rgba(0, 255, 255, 0.4); color: #00ffff; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 10px;">BYOK Setup Required</div>
                            <p style="color: #ffffff; font-size: 14.5px; font-weight: 700; margin-bottom: 6px;">Configure Your Google Gemini API Key</p>
                            <p style="color: #b5c8e4; font-size: 12.5px; line-height: 1.5; margin-bottom: 14px;">${escapeHTML(errorMsg)}</p>
                            <button id="noosai-open-options-inline-btn" type="button" style="display: inline-block; background: linear-gradient(135deg, #00ffff, #0066ff); color: #050508; font-weight: 700; border: none; padding: 9px 22px; border-radius: 999px; font-size: 13px; cursor: pointer;">Open Noos.AI Options</button>
                        </div>
                    `;
                } else if (isMonthlyPaidLimit) {
                    formattedContent = `
                        <div style="text-align: center; padding: 16px 12px;">
                            <div style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.45); color: #fbbf24; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 10px;">Monthly Plan Limit Reached</div>
                            <p style="color: #ffffff; font-size: 14.5px; font-weight: 700; margin-bottom: 6px;">${escapeHTML(errorMsg)}</p>
                            <p style="color: #b5c8e4; font-size: 12.5px; line-height: 1.5; margin-bottom: 14px;">Upgrade for higher monthly quotas — or enable your own Gemini API key in Options (Direct Gemini API).</p>
                            <div style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-bottom: 10px;">
                                <button id="noosai-buy-verifier-inline-btn" type="button" style="display: inline-block; background: linear-gradient(135deg, #00ffff, #38bdf8); color: #050508; font-weight: 700; border: none; padding: 9px 14px; border-radius: 999px; font-size: 12px; cursor: pointer;">Verifier Pro — €29/mo</button>
                                <button id="noosai-buy-team-inline-btn" type="button" style="display: inline-block; background: linear-gradient(135deg, #a855f7, #ec4899); color: #ffffff; font-weight: 700; border: none; padding: 9px 14px; border-radius: 999px; font-size: 12px; cursor: pointer;">Studio Team — €49/seat/mo</button>
                            </div>
                            <button id="noosai-open-options-inline-btn" type="button" style="background: none; border: none; color: #38bdf8; font-size: 12px; text-decoration: underline; cursor: pointer;">Or plug in your own Gemini key in Options &rarr;</button>
                        </div>
                    `;
                } else {
                    const isSearchGate = /search|not included/i.test(errorMsg);
                    const headingText = isSearchGate ? 'AI Search Requires Pro or BYOK Solo' : 'You\'ve Hit Your 10 Free Daily Actions!';
                    const badgeText = isSearchGate ? 'Pro / BYOK Feature' : 'Daily Limit Reached';
                    formattedContent = `
                        <div style="text-align: center; padding: 16px 12px;">
                            <div style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(0, 255, 255, 0.12); border: 1px solid rgba(0, 255, 255, 0.4); color: #00ffff; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 10px;">${badgeText}</div>
                            <p style="color: #ffffff; font-size: 15px; font-weight: 700; margin-bottom: 6px;">${headingText}</p>
                            <p style="color: #b5c8e4; font-size: 12.5px; line-height: 1.5; margin-bottom: 14px;">Choose <strong>€39 One-Time BYOK Solo</strong> (Direct Gemini API) or <strong>Pro Annual — €119.88/yr (€9.99/mo eq.)</strong> / Pro Monthly (€12.99/mo) for 1,000 Studio &amp; Rewrite actions/mo, 200 Vision captures/mo &amp; Personal Writing Style.</p>
                            <div style="display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-bottom: 14px;">
                                <button id="noosai-buy-pro-inline-btn" type="button" style="display: inline-block; background: linear-gradient(135deg, #00ffff, #a855f7); color: #050508; font-weight: 700; border: none; padding: 9px 14px; border-radius: 999px; font-size: 12px; cursor: pointer; box-shadow: 0 0 16px rgba(0, 255, 255, 0.35);">Pro Annual — €119.88/yr (€9.99/mo eq.)</button>
                                <button id="noosai-buy-byok-inline-btn" type="button" style="display: inline-block; background: rgba(0, 255, 255, 0.14); border: 1px solid rgba(0, 255, 255, 0.55); color: #00ffff; font-weight: 700; padding: 9px 14px; border-radius: 999px; font-size: 12px; cursor: pointer;">€39 One-Time BYOK Solo</button>
                            </div>
                            <div style="border-top: 1px solid rgba(255,255,255,0.1); padding-top: 10px;">
                                <button id="noosai-open-options-inline-btn" type="button" style="background: none; border: none; color: #38bdf8; font-size: 12px; text-decoration: underline; cursor: pointer;">Already have a license key? Activate safely in Popup or Options &rarr;</button>
                            </div>
                        </div>
                    `;
                }
            } else {
                formattedContent = `<p style="color: #ffaaaa;">${escapeHTML(errorMsg)}</p>`;
            }
            plainTextForCopy = errorMsg;
            isError = true;
        } else if (resultType === 'sentiment') {
            const sentiment = resultData?.sentiment || 'Unknown';
            const rawScore = resultData?.score;
            const rawSentimentScore = resultData?.sentimentScore;
            const safeScore = (rawScore !== null && rawScore !== undefined && Number.isFinite(Number(rawScore))) ? Number(rawScore) : null;
            const safeSentimentScore = (rawSentimentScore !== null && rawSentimentScore !== undefined && Number.isFinite(Number(rawSentimentScore))) ? Number(rawSentimentScore) : null;
            const reasoning = resultData?.reasoning;
            const dominantEmotion = resultData?.dominantEmotion || "N/A";
            const secondaryEmotions = Array.isArray(resultData?.secondaryEmotions) ? resultData.secondaryEmotions : [];
            const primaryDriver = resultData?.primaryDriverPhrase || "";
            const secondaryDriver = resultData?.secondaryDriverPhrase || "";

            // Score Display
            let scoreDisplay = '';
            if (safeSentimentScore !== null) {
                scoreDisplay = ` <span style="font-size: 0.8em; opacity: 0.8;">(Intensity: ${escapeHTML(String(safeSentimentScore))}/10)</span>`;
            } else if (safeScore !== null) {
                scoreDisplay = ` <span style="font-size: 0.8em; opacity: 0.8;">(${escapeHTML(String(safeScore))}%)</span>`;
            }

            formattedContent = `<p style="font-size: 1.2em; font-weight: 600; margin-bottom: 8px; color: #e7f1fd !important;">${escapeHTML(sentiment)}${scoreDisplay}</p>`;

            if (reasoning) {
                const reasoningHtml = parseMarkdown(reasoning);
                formattedContent += `<div class="noosai-markdown-content" style="font-size: 0.95em; color: #b5c8e4 !important; margin-bottom: 12px; font-style: italic; border-left: 2px solid rgba(0, 255, 255, 0.4); padding-left: 10px;">${reasoningHtml}</div>`;
            }

            if (dominantEmotion && dominantEmotion !== "N/A") {
                formattedContent += `<p style="font-size: 0.95em; color: #e0e0e0 !important; margin-bottom: 6px;"><strong>Dominant Emotion:</strong> ${escapeHTML(dominantEmotion)}</p>`;
            }
            if (secondaryEmotions.length > 0) {
                formattedContent += `<p style="font-size: 0.9em; color: #b5c8e4 !important; margin-bottom: 8px;"><strong>Secondary Emotions:</strong> ${escapeHTML(secondaryEmotions.join(', '))}</p>`;
            }
            if (primaryDriver) {
                formattedContent += `<div style="margin-top: 8px; padding-top: 6px; border-top: 1px dashed #4a5568;">
                                      <p style="font-size: 0.9em; color: #b5c8e4 !important; margin-bottom: 4px; font-weight: 500;">Primary Driver:</p>
                                      <p style="font-size: 0.9em; color: #e0e0e0 !important; margin-bottom: 0; border-left: 3px solid var(--primary-neon-blue, #00ffff); padding-left: 8px; font-style: italic;">"${escapeHTML(primaryDriver)}"</p>
                                    </div>`;
            }
            plainTextForCopy = `Sentiment: ${sentiment} (${safeSentimentScore ?? safeScore ?? ''})\nReasoning: ${reasoning || ''}\nDominant: ${dominantEmotion}`;

        } else if (resultType === 'summarize') {
            const summaryText = resultData?.summary || '(No summary generated)';
            // Use parseMarkdown
            const htmlContent = parseMarkdown(summaryText);
            formattedContent = `<div class="noosai-markdown-content">${htmlContent}</div>`;
            originalSummaryTextForTranslation = summaryText;
            plainTextForCopy = summaryText;
            showFollowUp = true;

        } else if (resultType === 'keywords') {
            const keywordsArray = Array.isArray(resultData?.keywords) ? resultData.keywords : [];
            formattedContent = keywordsArray.length > 0 ? '<ul style="list-style-type: none; padding-left: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 6px;">' + keywordsArray.map(k => `<li style="padding: 4px 8px; background-color: rgba(255,255,255,0.1); border-radius: 6px; color: #e7f1fd !important; font-size: 13px; font-weight: 400 !important; border: 1px solid rgba(255,255,255,0.05);">${escapeHTML(k)}</li>`).join('') + '</ul>' : `<p style="color: #b5c8e4 !important;">(None found)</p>`;
            plainTextForCopy = keywordsArray.join(', ');

        } else if (resultType === 'translate') {
            const translatedText = resultData?.translation || '(No translation generated)';
            const htmlContent = parseMarkdown(translatedText);
            formattedContent = `<p style="font-weight: 500; margin-bottom: 8px; color: #e7f1fd !important;"><strong>Translation:</strong></p><div class="noosai-markdown-content">${htmlContent}</div>`;
            plainTextForCopy = translatedText;
            showFollowUp = true;

        } else if (resultType === 'explain') {
            const explanationText = resultData?.explanation || '(No explanation generated)';
            const htmlContent = parseMarkdown(explanationText);
            formattedContent = `<div class="noosai-markdown-content">${htmlContent}</div>`;
            plainTextForCopy = explanationText;
            showFollowUp = true;

        } else if (resultType === 'simplify') {
            const simplifiedText = resultData?.simplifiedText || '(No simplified text generated)';
            const htmlContent = parseMarkdown(simplifiedText);
            formattedContent = `<p style="font-weight: 500; margin-bottom: 8px; color: #e7f1fd !important;"><strong>Simplified:</strong></p><div class="noosai-markdown-content">${htmlContent}</div>`;
            plainTextForCopy = simplifiedText;
            showFollowUp = true;

        } else if (resultType === 'search') {
            const searchResultText = resultData?.searchResult || '(No search result generated)';
            const htmlContent = parseMarkdown(searchResultText);
            formattedContent = `<div class="noosai-markdown-content">${htmlContent}</div>`;
            if (Array.isArray(resultData?.citations) && resultData.citations.length > 0) {
                let citationsHtml = '<div style="margin-top: 15px; padding-top: 10px; border-top: 1px solid #334155;">';
                citationsHtml += '<p style="font-weight: 500; margin-bottom: 5px; color: #b5c8e4;">Sources:</p><ul style="list-style-type: disc; padding-left: 20px; margin:0;">';
                resultData.citations.forEach((citation) => {
                    if (citation.uri && /^https?:\/\//i.test(citation.uri.trim())) {
                        const safeUri = citation.uri.trim();
                        const label = citation.title ? citation.title : safeUri;
                        citationsHtml += `<li style="margin-bottom: 5px; font-size:0.9em;"><a href="${escapeHTML(safeUri)}" target="_blank" rel="noopener noreferrer" style="color: var(--link-color);">${escapeHTML(label)}</a></li>`;
                    }
                });
                citationsHtml += '</ul></div>';
                formattedContent += citationsHtml;
            }
            originalSearchResultTextForTranslation = searchResultText;
            plainTextForCopy = searchResultText;
            showFollowUp = true;

        } else if (resultType === 'rewrite') {
            const rewrittenText = resultData?.rewrittenText || '(No rewritten text generated)';
            const htmlContent = parseMarkdown(rewrittenText);
            formattedContent = `<p style="font-weight: 500; margin-bottom: 8px; color: #e7f1fd !important;"><strong>Rewritten Text:</strong></p><div class="noosai-markdown-content">${htmlContent}</div>`;
            plainTextForCopy = rewrittenText;
            showFollowUp = true;

        } else if (resultType === 'reply') {
            const replyText = resultData?.replyText || '(No reply generated)';
            const htmlContent = parseMarkdown(replyText);
            formattedContent = `<p style="font-weight: 500; margin-bottom: 8px; color: #e7f1fd !important;"><strong>Draft Reply:</strong></p><div class="noosai-markdown-content">${htmlContent}</div>`;

            // [NEW] Show RAG Metadata (Confidence & Sources)
            if (resultData?.confidenceScore !== undefined && resultData?.confidenceScore !== null && Number.isFinite(Number(resultData.confidenceScore))) {
                const score = Math.max(0, Math.min(100, Number(resultData.confidenceScore)));
                let color = '#4ade80'; // Green
                if (score < 80) color = '#facc15'; // Yellow
                if (score < 50) color = '#f87171'; // Red
                formattedContent += `<div style="margin-top: 10px; font-size: 0.8em; color: #b5c8e4; border-top: 1px solid #334155; padding-top: 5px;">
                    <strong>Confidence Score:</strong> <span style="color: ${color}; font-weight: bold;">${escapeHTML(String(score))}%</span>
                </div>`;
            }

            if (resultData?.relevantKnowledge && resultData.relevantKnowledge.length > 0) {
                formattedContent += `<div style="margin-top: 5px; font-size: 0.8em; color: #b5c8e4;">
                    <strong>Sources Used:</strong>
                    <ul style="padding-left: 15px; margin: 5px 0 0 0;">`;
                resultData.relevantKnowledge.forEach(source => {
                    formattedContent += `<li>${escapeHTML(source.title || 'Knowledge Article')}</li>`;
                });
                formattedContent += `</ul></div>`;
            }

            plainTextForCopy = replyText;
            showFollowUp = true;

        } else if (resultType === 'followUp') { // [NEW] Handle follow-up results
            const followUpText = resultData?.followUpResult || '(No response generated)';
            const htmlContent = parseMarkdown(followUpText);
            formattedContent = `<div class="noosai-markdown-content">${htmlContent}</div>`;
            plainTextForCopy = followUpText;
            showFollowUp = true; // [NEW] Show follow-up so conversation can continue

        } else if (resultType === 'success' || resultType === 'info') {
            formattedContent = `<p style="color: #4ade80; font-size: 14px; margin: 10px 0; font-weight: 500;">${escapeHTML(resultData?.message || 'Operation successful.')}</p>`;
            plainTextForCopy = resultData?.message || 'Success';

        } else {
            console.warn(`CS ShowPanel: Unknown result type '${resultType}'. Displaying raw data.`);
            const rawDataString = JSON.stringify(resultData, null, 2);
            formattedContent = `<p>Unexpected result type.</p><pre style="font-size:0.8em; color: #aaa;">${escapeHTML(rawDataString)}</pre>`;
            plainTextForCopy = rawDataString;
            isError = true;
        }

        // Add AI Level (if it exists) to all non-error types
        const aiLevel = resultData?.aiLevel;
        if (aiLevel && !isError) {
            formattedContent += `<p style="font-size: 0.75em; color: #8694a6 !important; text-align: right; margin-top: 8px; margin-bottom: -5px; font-style: italic;">${escapeHTML(aiLevel)}</p>`;
        }

    } catch (formatError) {
        console.error("CS ShowPanel: Error formatting content:", formatError);
        formattedContent = `<p style="color: #ffaaaa;">Error displaying result.</p>`;
        plainTextForCopy = "Display Error";
        isError = true;
    }

    console.log("CS ShowPanel: Setting panelContent");
    contentArea.innerHTML = formattedContent;
    panelTitle.textContent = titleText;

    // Store sensitive panel strings strictly in private closure variables (NOT light-DOM attributes)
    currentPanelTitle = titleText;
    currentPanelPlainText = plainTextForCopy;
    currentSummaryForTranslation = originalSummaryTextForTranslation;
    currentSearchResultForTranslation = originalSearchResultTextForTranslation;
    currentFollowUpContext = plainTextForCopy;
    currentPanelIsError = isError;

    // Wire inline paywall / BYOK controls if present
    const openOptsInlineBtn = document.getElementById('noosai-open-options-inline-btn');
    if (openOptsInlineBtn) {
        openOptsInlineBtn.addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            chrome.runtime.sendMessage({ action: 'openOptionsPage' });
        });
    }
    const wireInlineCheckoutBtn = (btnId, plan, defaultLabel, quantity) => {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        btn.addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            btn.textContent = 'Opening Checkout...';
            btn.disabled = true;
            const msg = quantity ? { action: 'createCheckoutSession', plan, quantity } : { action: 'createCheckoutSession', plan };
            chrome.runtime.sendMessage(msg, (resp) => {
                btn.disabled = false;
                btn.textContent = defaultLabel;
                if (resp && resp.success && resp.url) {
                    window.open(resp.url, '_blank', 'noopener,noreferrer');
                } else {
                    window.open('https://noosai.co.uk/#pricing', '_blank', 'noopener,noreferrer');
                }
            });
        });
    };
    wireInlineCheckoutBtn('noosai-buy-pro-inline-btn', 'pro_annual', 'Pro Annual — €119.88/yr (€9.99/mo eq.)');
    wireInlineCheckoutBtn('noosai-buy-byok-inline-btn', 'byok', '€39 One-Time BYOK Solo');
    wireInlineCheckoutBtn('noosai-buy-verifier-inline-btn', 'verifier_pro', 'Verifier Pro — €29/mo');
    wireInlineCheckoutBtn('noosai-buy-team-inline-btn', 'studio_team', 'Studio Team — €49/seat/mo', 1);

    // Automated CWS Review Loop: after 5th successful action, show a one-time unobtrusive review bar
    if (!isError && resultType !== 'processing' && resultType !== 'success' && !wasNavigatingHistory && chrome?.storage?.sync) {
        chrome.storage.sync.get(['successfulActionCount', 'cwsReviewPromptDismissed'], (st) => {
            if (chrome.runtime.lastError) return;
            const nextCount = (st.successfulActionCount || 0) + 1;
            chrome.storage.sync.set({ successfulActionCount: nextCount });
            if (nextCount >= 5 && !st.cwsReviewPromptDismissed && !document.getElementById('noosai-cws-review-nudge')) {
                const nudge = document.createElement('div');
                nudge.id = 'noosai-cws-review-nudge';
                nudge.style.cssText = 'margin-top:12px;padding:8px 10px;border-radius:8px;background:rgba(0,255,255,0.08);border:1px solid rgba(0,255,255,0.28);display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:#cbd5e1;';
                nudge.innerHTML = '<span>Using Noos.AI? <a id="noosai-cws-review-link" href="https://chromewebstore.google.com/detail/noosai/nlnlihekpmjephcloaphdhhfhlkngcgd/reviews" target="_blank" rel="noopener noreferrer" style="color:#00ffff;font-weight:700;text-decoration:underline;">Share feedback on the Chrome Web Store &rarr;</a></span><button id="noosai-cws-review-dismiss" type="button" title="Dismiss" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:14px;line-height:1;">&times;</button>';
                contentArea.appendChild(nudge);
                document.getElementById('noosai-cws-review-link')?.addEventListener('click', () => {
                    chrome.storage.sync.set({ cwsReviewPromptDismissed: true });
                    nudge.remove();
                });
                document.getElementById('noosai-cws-review-dismiss')?.addEventListener('click', () => {
                    chrome.storage.sync.set({ cwsReviewPromptDismissed: true });
                    nudge.remove();
                });
            }
        });
    }

    // Style based on error flag
    // resultPanel.style.backgroundColor = isError ? 'rgba(70, 20, 30, 0.97)' : 'rgba(15, 23, 42, 0.97)'; // [REMOVED] Let CSS handle glass background
    copyButton.style.display = (resultType === 'processing' || isError) ? 'none' : 'block';
    shareButton.style.display = (resultType === 'processing' || isError) ? 'none' : 'block'; // [NEW]

    // --- Visibility for action buttons and translate UI sections ---
    summarizeResultButton.style.display = (resultType === 'search' && !isError) ? 'inline-block' : 'none';

    if (resultType === 'summarize' && !isError) {
        translateSummaryContainer.style.display = 'block';
        translateSummaryButton.style.display = 'inline-block';
        translateSummaryButton.disabled = false;
        if (translateSummaryButton.textContent.includes('Translating')) translateSummaryButton.textContent = 'Translate Summary';
    } else {
        translateSummaryContainer.style.display = 'none';
        translateSummaryButton.style.display = 'none';
    }

    if (resultType === 'search' && !isError) {
        translateSearchResultContainer.style.display = 'block';
        translateSearchResultButton.style.display = 'inline-block';
        if (translateSearchResultButton.textContent.includes('Translating')) translateSearchResultButton.textContent = 'Translate Result';
    } else {
        translateSearchResultContainer.style.display = 'none';
        translateSearchResultButton.style.display = 'none';
    }

    // --- [NEW] Show/Hide Follow-up Bar ---
    if (showFollowUp && !isError) {
        followupContainer.style.display = 'flex'; // Show the bar
        followupInput.value = ''; // Clear old input
    } else {
        followupContainer.style.display = 'none'; // Hide the bar
    }
    // --- [END NEW] ---

    // Show panel
    console.log("CS ShowPanel: Setting panel to visible.");
    resultPanel.classList.remove('panel-hidden');
    panelJustShown = true;
    resultPanel.classList.add('panel-visible');
}


// --- [NEW] History Navigation Functions ---
function navigateHistoryBack() {
    if (historyIndex > 0) {
        historyIndex--;
        isNavigatingHistory = true; // Set flag
        const { titleText, resultData, resultType } = panelHistory[historyIndex];
        showResultPanel(titleText, resultData, resultType, resultType === 'error');
    }
}

function navigateHistoryForward() {
    if (historyIndex < panelHistory.length - 1) {
        historyIndex++;
        isNavigatingHistory = true; // Set flag
        const { titleText, resultData, resultType } = panelHistory[historyIndex];
        showResultPanel(titleText, resultData, resultType, resultType === 'error');
    }
}
// --- [END NEW] ---




// --- Utility: Hide Panel ---
function hideResultPanel() {
    if (resultPanel && resultPanel.classList.contains('panel-visible')) {
        console.log("CS: Hiding Result Panel...");
        resultPanel.classList.remove('panel-visible');
        resultPanel.classList.add('panel-hidden');
    }
    hideShareDropdown(); // [NEW] Hide dropdown when panel hides
    if (hidePanelTimeoutId) {
        clearTimeout(hidePanelTimeoutId);
        hidePanelTimeoutId = null;
    }
}

// --- Utility: Copy Content ---
function copyPanelContent() {
    console.log("CS: Copy button clicked.");
    const btn = document.getElementById('noosai-panel-copy-button');
    const text = currentPanelPlainText;

    if (text && btn) {
        navigator.clipboard.writeText(text).then(() => {
            console.log("CS: Copied to clipboard");
            const originalHTML = btn.innerHTML;
            btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px; vertical-align: middle;"><polyline points="20 6 9 17 4 12"/></svg> Copied!`;
            btn.classList.add('copy-success');
            
            setTimeout(() => {
                if (btn) {
                    btn.innerHTML = originalHTML;
                    btn.classList.remove('copy-success');
                }
            }, 2000);
        }).catch(err => {
            console.error('CS: Copy Failed:', err);
            const originalText = btn.textContent;
            btn.textContent = 'Error!';
            setTimeout(() => { if (btn) btn.textContent = originalText; }, 1500);
        });
    }
}
// --- Message Listener ---

function handleSummarizeResultClick() {
    console.log("CS: Summarize Result button clicked.");
    const textToSummarize = currentPanelPlainText;
    const summarizeButton = document.getElementById('noosai-summarize-result-button');

    if (!textToSummarize) {
        console.error("CS: No text found to summarize (from search result).");
        if (summarizeButton) summarizeButton.textContent = 'Error: No text';
        setTimeout(() => { if (summarizeButton) summarizeButton.textContent = 'Summarize Result'; }, 2000);
        return;
    }

    if (summarizeButton) {
        summarizeButton.textContent = 'Summarizing...';
        summarizeButton.disabled = true;
    }

    chrome.runtime.sendMessage({
        action: "summarizeExistingText",
        textToSummarize: textToSummarize,
        targetLanguage: "auto"
    });
}

function handleTranslateSummaryClick() {
    console.log("CS: Translate Summary button clicked.");
    const summaryText = currentSummaryForTranslation;
    const targetLangSelect = document.getElementById('noosai-translate-summary-select');
    const translateButton = document.getElementById('noosai-translate-summary-button');

    if (!summaryText) {
        console.error("CS: No summary text found to translate.");
        if (translateButton) translateButton.textContent = 'Error: No summary';
        setTimeout(() => { if (translateButton) translateButton.textContent = 'Translate Summary'; }, 2000);
        return;
    }
    if (!targetLangSelect) {
        console.error("CS: Target language select not found.");
        return;
    }
    const targetLanguage = targetLangSelect.value;

    if (translateButton) {
        translateButton.textContent = 'Translating...';
        translateButton.disabled = true;
    }

    chrome.runtime.sendMessage({ action: "translateExistingText", textToTranslate: summaryText, targetLanguage: targetLanguage });
}

function handleTranslateSearchResultClick() {
    console.log("CS: Translate Search Result button clicked.");
    const searchResultText = currentSearchResultForTranslation;
    const targetLangSelect = document.getElementById('noosai-translate-search-result-language');
    const translateButton = document.getElementById('noosai-translate-search-result-button');

    if (!searchResultText) {
        console.error("CS: No search result text found to translate.");
        if (translateButton) translateButton.textContent = 'Error: No result';
        setTimeout(() => { if (translateButton) translateButton.textContent = 'Translate Result'; }, 2000);
        return;
    }
    if (!targetLangSelect) {
        console.error("CS: Target language select for search result not found.");
        return;
    }
    const targetLanguage = targetLangSelect.value;

    if (translateButton) {
        translateButton.textContent = 'Translating...';
        translateButton.disabled = true;
    }

    chrome.runtime.sendMessage({ action: "translateExistingText", textToTranslate: searchResultText, targetLanguage: targetLanguage });
}

// --- [NEW] Handle Follow-up Send ---
function handleFollowUpSend() {
    const input = document.getElementById('noosai-followup-input');
    const sendButton = document.getElementById('noosai-followup-button');

    if (!input || !sendButton) {
        console.error("CS: Follow-up UI elements not found.");
        return;
    }

    const contextText = currentFollowUpContext;
    const promptText = input.value.trim();

    if (!promptText) {
        console.warn("CS: Follow-up prompt is empty.");
        return;
    }

    if (!contextText) {
        console.error("CS: No context text found for follow-up.");
        return;
    }

    console.log("CS: Sending follow-up request.");

    // Show processing state
    showResultPanel("Processing follow-up...", { message: "Working on your request..." }, 'processing', false);

    const langSelect = document.getElementById('noosai-translate-summary-select');
    const targetLanguage = langSelect ? langSelect.value : 'auto';

    chrome.runtime.sendMessage({
        action: "performFollowUp",
        context: contextText,
        prompt: promptText,
        targetLanguage: targetLanguage
    });

    input.value = '';
}
// --- [END NEW] ---

// --- [NEW] Share Functionality ---
function handleShareButtonClick() {
    const dropdown = document.getElementById('noosai-share-dropdown');
    if (dropdown) {
        const isVisible = dropdown.style.display === 'block';
        dropdown.style.display = isVisible ? 'none' : 'block';
    }
}

function hideShareDropdown() {
    const dropdown = document.getElementById('noosai-share-dropdown');
    if (dropdown) {
        dropdown.style.display = 'none';
    }
}

function showTemporaryLinkState(linkId, tempText = 'Copied!', duration = 1500) {
    const link = document.getElementById(linkId);
    if (!link) return;

    const originalText = link.textContent;
    const originalPointerEvents = link.style.pointerEvents;
    const originalOpacity = link.style.opacity;

    link.textContent = tempText;
    link.style.pointerEvents = 'none';
    link.style.opacity = '0.7';

    setTimeout(() => {
        if (link) {
            link.textContent = originalText;
            link.style.pointerEvents = originalPointerEvents;
            link.style.opacity = originalOpacity;
        }
    }, duration);
}


function exportResultText(format = 'txt') {
    const panelTitle = document.getElementById('noosai-panel-title');
    const textToExport = currentPanelPlainText;
    const title = currentPanelTitle || (panelTitle ? panelTitle.textContent.trim() : 'NoosAI-Report');
    if (!textToExport) {
        hideShareDropdown();
        return;
    }

    const footerBranding = `\n\n---\nAnalyzed with Noos.AI (https://noosai.co.uk)\n`;
    const blob = new Blob([`${title}\n${'='.repeat(title.length)}\n\n${textToExport}${footerBranding}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 150);
    showTemporaryLinkState('noosai-share-txt', 'Downloaded!', 2000);
    hideShareDropdown();
}

async function handleShareOptionClick(option) {
    const contentArea = document.getElementById('noosai-panel-content');
    const panelTitle = document.getElementById('noosai-panel-title');

    if (!contentArea || !panelTitle) {
        console.error("CS: Cannot share, panel elements not found.");
        hideShareDropdown();
        return;
    }

    const textToShare = currentPanelPlainText;
    const subject = currentPanelTitle || panelTitle.textContent;

    if (!textToShare) { console.warn("CS: No text to share."); hideShareDropdown(); return; }

    switch (option) {
        case 'link': {
            const confirmed = window.confirm("Create a public shareable link? Anyone with the link can view this analysis (auto-expires after 90 days). Your current page URL will NOT be included.");
            if (!confirmed) {
                hideShareDropdown();
                return;
            }
            showTemporaryLinkState('noosai-share-link', 'Creating link...', 10000);
            const reportData = {
                title: subject || 'Noos.AI Analysis',
                summary: textToShare,
                sourceTitle: window.location.hostname || 'Web Selection',
                createdAt: new Date().toISOString()
            };
            chrome.runtime.sendMessage({ action: "createShareReport", reportData }, async (res) => {
                if (res && res.success && res.publicUrl) {
                    try {
                        await navigator.clipboard.writeText(res.publicUrl);
                        showTemporaryLinkState('noosai-share-link', 'Link Copied!', 3000);
                    } catch (e) {
                        window.open(res.publicUrl, '_blank');
                    }
                } else {
                    // Fallback: copy formatted summary + viral link
                    const viralCopy = `${subject}\n\n${textToShare}\n\n— Analyzed via Noos.AI (https://noosai.co.uk)`;
                    await navigator.clipboard.writeText(viralCopy).catch(() => {});
                    showTemporaryLinkState('noosai-share-link', 'Copied with Noos.AI link!', 2500);
                }
            });
            return; // Keep dropdown visible briefly so user sees confirmation
        }

        case 'email':
            // [MODIFIED] Robust Email Handling: Copy body to clipboard, open mailto with SUBJECT ONLY.
            // This avoids URL length limits that break mailto links with long bodies.
            try {
                await navigator.clipboard.writeText(`${textToShare}\n\n— Analyzed with Noos.AI (https://noosai.co.uk)`);
                console.log(`CS: Email body copied to clipboard.`);
                showTemporaryLinkState('noosai-share-email', 'Copied! Paste in email.', 2500);

                // Open email client with just the subject.
                const mailtoLink = `mailto:?subject=${encodeURIComponent(subject)}`;
                window.open(mailtoLink, '_blank');
            } catch (err) {
                console.error(`CS: Could not copy text for email:`, err);
                showTemporaryLinkState('noosai-share-email', 'Copy Error!', 2000);
            }
            break;

        case 'notion':
        case 'notion-button': {
            const exportBtn = document.getElementById('noosai-panel-export-button');
            if (option === 'notion-button' && exportBtn) {
                exportBtn.textContent = 'Saving...';
                exportBtn.disabled = true;
            } else {
                showTemporaryLinkState('noosai-share-notion', 'Sending...', 99999);
            }

            // Notion's API has a 2000-character limit per rich_text item.
            const notionBlocks = [];
            notionBlocks.push({
                "object": "block", "type": "heading_2",
                "heading_2": { "rich_text": [{ "type": "text", "text": { "content": `${subject} — (${document.title || window.location.hostname})`.substring(0, 200) } }] }
            });

            for (let i = 0; i < textToShare.length; i += 2000) {
                const chunk = textToShare.substring(i, i + 2000);
                notionBlocks.push({
                    "object": "block", "type": "paragraph",
                    "paragraph": { "rich_text": [{ "type": "text", "text": { "content": chunk } }] }
                });
            }

            chrome.runtime.sendMessage({ action: "sendToNotion", blocks: notionBlocks }, (response) => {
                if (exportBtn) exportBtn.disabled = false;
                if (response?.success) {
                    console.log("CS: Successfully sent to Notion. URL:", response.url);
                    if (option === 'notion-button' && exportBtn) {
                        exportBtn.textContent = 'Saved to Notion!';
                        setTimeout(() => { if (exportBtn) exportBtn.textContent = 'Save to Notion'; }, 3000);
                    }
                    const notionLink = document.getElementById('noosai-share-notion');
                    if (notionLink && response.url) {
                        const originalHTML = notionLink.innerHTML;
                        const originalOnClick = notionLink.onclick;

                        notionLink.innerHTML = `Sent! <span style="text-decoration: underline;">Click to open</span>`;
                        notionLink.style.pointerEvents = 'auto';
                        notionLink.style.opacity = '1';
                        notionLink.onclick = (e) => {
                            e.preventDefault();
                            window.open(response.url, '_blank');
                        };

                        setTimeout(() => {
                            if (notionLink) {
                                notionLink.innerHTML = originalHTML;
                                notionLink.onclick = originalOnClick;
                            }
                        }, 4000);
                    } else {
                        showTemporaryLinkState('noosai-share-notion', 'Sent!', 2500);
                    }
                } else {
                    console.error("CS: Failed to send to Notion:", response?.error);
                    const errorMessage = response?.error || 'Failed!';
                    if (errorMessage.includes('Missing Notion')) {
                        if (exportBtn) {
                            exportBtn.textContent = 'Setup Notion';
                            setTimeout(() => { if (exportBtn) exportBtn.textContent = 'Save to Notion'; }, 3500);
                        }
                        chrome.runtime.sendMessage({ action: "openOptionsPage" });
                    } else if (option === 'notion-button' && exportBtn) {
                        exportBtn.textContent = 'Notion Error';
                        setTimeout(() => { if (exportBtn) exportBtn.textContent = 'Save to Notion'; }, 3500);
                    }
                    showToast(`Notion Error: ${errorMessage}`, 4500);
                    showTemporaryLinkState('noosai-share-notion', errorMessage, 4000);
                }
            });
            if (option === 'notion-button') return;
            return;
        }
        case 'docs':
        case 'chatgpt':
        case 'claude':
        case 'gemini':
            navigator.clipboard.writeText(textToShare).then(() => {
                showToast('Copied! Press Ctrl+V in the new tab.');
            }).catch(() => {});
            chrome.runtime.sendMessage({
                action: "openLLM",
                target: option,
                text: textToShare
            });
            showTemporaryLinkState(`noosai-share-${option}`, 'Copied & Opening...', 2000);
            break;
    }

    // Hide the dropdown after an option is clicked
    hideShareDropdown();
    return; // Explicit return
}


try {
    let currentStreamingAction = null;

    // --- Utility: Clean Toast Notification ---
    function showToast(message, durationMs = 3000) {
        let toast = document.getElementById('noosai-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'noosai-toast';
            Object.assign(toast.style, {
                position: 'fixed',
                bottom: '22px',
                right: '22px',
                zIndex: '2147483647',
                background: 'rgba(15, 23, 42, 0.96)',
                color: '#00ffff',
                border: '1px solid rgba(0, 255, 255, 0.45)',
                borderRadius: '10px',
                padding: '10px 16px',
                fontSize: '13px',
                fontWeight: '600',
                fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                transition: 'opacity 0.2s ease'
            });
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.style.opacity = '1';
        toast.style.display = 'block';
        clearTimeout(toast._hideTimer);
        toast._hideTimer = setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => { toast.style.display = 'none'; }, 200);
        }, durationMs);
    }

    // --- [NEW] Safe Replace Selection Function ---
    function replaceSelectedText(text, targetElement = null) {
        const activeElement = targetElement || document.activeElement;

        if (activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA') && !activeElement.readOnly && !activeElement.disabled) {
            const start = activeElement.selectionStart;
            const end = activeElement.selectionEnd;
            if (typeof activeElement.setRangeText === 'function') {
                if (start === end) {
                    activeElement.setRangeText(text, 0, activeElement.value.length, 'end');
                } else {
                    activeElement.setRangeText(text, start, end, 'end');
                }
            } else {
                const val = activeElement.value;
                activeElement.value = (start === end) ? text : (val.slice(0, start) + text + val.slice(end));
                activeElement.selectionStart = activeElement.selectionEnd = (start === end) ? text.length : start + text.length;
            }
            activeElement.dispatchEvent(new Event('input', { bubbles: true }));
            activeElement.dispatchEvent(new Event('change', { bubbles: true }));
            showToast('Text updated with Noos.AI');
        } else if (activeElement && activeElement.isContentEditable) {
            // Rich / contenteditable / canvas editors: copy safely to clipboard to avoid breaking frameworks
            navigator.clipboard.writeText(text).then(() => {
                showToast('Rewritten text copied — press Ctrl+V to paste');
            }).catch(() => {
                showResultPanel("Rewritten Text", { rewrittenText: text }, 'rewrite', false);
            });
        } else {
            // Non-editable webpage selection (e.g. right-click Rewrite & Improve): display in panel AND copy
            navigator.clipboard.writeText(text).then(() => {
                showToast('Rewritten text displayed & copied to clipboard');
            }).catch(() => {});
            showResultPanel("Rewritten Text", { rewrittenText: text }, 'rewrite', false);
        }
    }

    // --- On-Demand Ghost Writer (Triggered via Alt+W inside any focused editable field) ---
    let ghostMenu = null;
    let activeEditableEl = null;

    function isEditableField(el) {
        if (!el || el.id?.startsWith('noosai-')) return false;
        if (el.tagName === 'TEXTAREA' && !el.readOnly && !el.disabled) return true;
        if (el.tagName === 'INPUT' && ['text', 'search', 'email'].includes((el.type || 'text').toLowerCase()) && !el.readOnly && !el.disabled) {
            return true;
        }
        if (el.isContentEditable) return true;
        return false;
    }

    function getEditableText(el) {
        if (!el) return '';
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
            const start = el.selectionStart;
            const end = el.selectionEnd;
            if (start !== end) return el.value.substring(start, end);
            return el.value || '';
        }
        if (el.isContentEditable) {
            const sel = window.getSelection()?.toString()?.trim();
            if (sel) return sel;
            return el.innerText || el.textContent || '';
        }
        return '';
    }

    function ensureGhostMenu() {
        if (ghostMenu) return;
        injectStyles();

        ghostMenu = document.createElement('div');
        ghostMenu.id = 'noosai-ghost-menu';
        ghostMenu.style.display = 'none';
        ghostMenu.innerHTML = `
            <div class="noosai-ghost-menu-header">Writing Style Rewriter (Alt+W)</div>
            <button type="button" data-ghost-prompt="Rewrite and polish this text in my writing style so it sounds clear, confident, and natural.">Polish in My Style</button>
            <button type="button" data-ghost-prompt="Fix all grammar, spelling, and punctuation while keeping the exact meaning and tone.">Fix Grammar &amp; Tone</button>
            <button type="button" data-ghost-prompt="Make this text much more concise, punchy, and direct without losing key points.">Make Concise</button>
            <button type="button" data-ghost-prompt="Expand this draft into a complete, persuasive, and well-structured message or reply.">Expand / Draft Reply</button>
            <button type="button" data-ghost-prompt="Translate this text into fluent, natural English (or if already English, make it executive-grade).">Translate / Executive</button>
        `;

        ghostMenu.querySelectorAll('button[data-ghost-prompt]').forEach(btn => {
            btn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                runGhostAction(btn.getAttribute('data-ghost-prompt'));
            });
        });

        document.body.appendChild(ghostMenu);
    }

    function showGhostMenuNear(el) {
        ensureGhostMenu();
        const rect = el.getBoundingClientRect();
        let top = rect.top - 220;
        if (top < 12) top = Math.min(window.innerHeight - 230, rect.bottom + 8);
        let left = Math.max(12, Math.min(window.innerWidth - 230, rect.right - 220));
        ghostMenu.style.top = `${Math.max(12, top)}px`;
        ghostMenu.style.left = `${left}px`;
        ghostMenu.style.display = 'flex';
    }

    function hideGhostUI() {
        if (ghostMenu) ghostMenu.style.display = 'none';
    }

    function runGhostAction(promptInstruction) {
        if (!activeEditableEl) return;
        const text = getEditableText(activeEditableEl).trim();
        if (!text) {
            hideGhostUI();
            showToast('Type or select text first, then press Alt+W');
            return;
        }

        hideGhostUI();
        showToast('Noos.AI is polishing your text...', 10000);

        const targetEl = activeEditableEl;
        chrome.runtime.sendMessage({
            action: "performGhostAction",
            text: text,
            prompt: promptInstruction
        }, (res) => {
            if (res && res.success && res.rewrittenText) {
                replaceSelectedText(res.rewrittenText, targetEl);
            } else {
                const err = res?.error || "Could not rewrite text.";
                showResultPanel("Ghost Writer Error", { error: err }, 'error', true);
            }
        });
    }

    // Trigger on-demand via Alt+W (or macOS Option+W via e.code) inside any focused editable field
    document.addEventListener('keydown', (e) => {
        if (e.code === 'KeyW' && e.altKey && !e.ctrlKey && !e.metaKey) {
            if (!window.extensionEnabled || window.ghostWriterEnabled === false || DISABLED_DOMAINS.includes(window.location.hostname)) return;
            const el = document.activeElement;
            if (isEditableField(el)) {
                e.preventDefault();
                e.stopPropagation();
                activeEditableEl = el;
                showGhostMenuNear(el);
            }
        }
    }, true);

    document.addEventListener('mousedown', (e) => {
        if (ghostMenu && ghostMenu.style.display === 'flex' && !ghostMenu.contains(e.target)) {
            hideGhostUI();
        }
    }, true);

    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'sync') return;
            if (changes.extensionEnabled) {
                window.extensionEnabled = changes.extensionEnabled.newValue !== false;
                if (!window.extensionEnabled) {
                    hideResultPanel();
                    hideGhostUI();
                }
            }
            if (changes.enableGhostWriter) {
                window.ghostWriterEnabled = changes.enableGhostWriter.newValue !== false;
                if (!window.ghostWriterEnabled) hideGhostUI();
            }
            if (changes.enableMagicPointer) {
                window.magicPointerEnabled = changes.enableMagicPointer.newValue !== false;
            }
        });
    }
    // --- [END On-Demand Ghost Writer] ---


    // --- CSS Injection ---
    // (Existing CSS injection code...)
    // --- [END NEW] ---

    chrome.runtime.onMessage.addListener(
        function (request, sender, sendResponse) {
            console.log("CS: Message listener invoked, Request:", request);
            const currentHostname = window.location.hostname;
            if (DISABLED_DOMAINS.includes(currentHostname)) { return false; }

            if (request.message === "updateState") { window.extensionEnabled = request.enabled; if (!request.enabled) { hideResultPanel(); hideGhostUI(); } sendResponse({ received: true }); return true; }
            else if (request.message === "updateMagicPointerSetting") { window.magicPointerEnabled = request.enabled; sendResponse({ received: true }); return true; }
            else if (request.message === "updateGhostWriterSetting") { window.ghostWriterEnabled = request.enabled; if (!request.enabled) hideGhostUI(); sendResponse({ received: true }); return true; }
            else if (request.action === "hideTooltip") { hideResultPanel(); }
            else if (request.action === "replaceSelection") { // [NEW] Handle replacement
                replaceSelectedText(request.text);
                sendResponse({ received: true }); return true;
            }

            else if (request.action === "initializeStreamPanel") {
                console.log("CS Listener: Handling initializeStreamPanel. Data:", request.data);
                currentStreamingAction = request.data.action;
                currentPanelPlainText = '';
                currentPanelIsError = false;
                currentStreamCitationsHtml = '';

                let panelTitle = "Processing...";
                let initialContentMessage = '<p style="color: #b5c8e4; text-align: center; padding-top: 20px;">Processing request...</p>';

                if (currentStreamingAction === 'search') {
                    panelTitle = "AI Search";
                    initialContentMessage = `
                        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 30px 0;">
                            <p style="color: #00ffff; font-size: 14px; letter-spacing: 1px; font-weight: 500; text-transform: uppercase;">Searching the Web...</p>
                        </div>`;
                }

                // If panel is already open and showing the same message, don't reset it
                if (resultPanel && resultPanel.classList.contains('panel-visible')) {
                    const contentArea = document.getElementById('noosai-panel-content');
                    if (contentArea && contentArea.innerHTML.toLowerCase().includes("searching the web") && currentStreamingAction === 'search') {
                        console.log("CS: Panel already showing search loading state. Skipping reset.");
                        sendResponse({ received: true });
                        return true;
                    }
                }

                createResultPanel();
                const titleEl = document.getElementById('noosai-panel-title');
                const contentArea = document.getElementById('noosai-panel-content');
                const copyButton = document.getElementById('noosai-panel-copy-button');
                const summarizeResultButton = document.getElementById('noosai-summarize-result-button');
                const translateSummaryButton = document.getElementById('noosai-translate-summary-button');
                const translateSummaryContainer = document.getElementById('noosai-translate-summary-container');
                const translateSearchResultButton = document.getElementById('noosai-translate-search-result-button');
                const translateSearchResultContainer = document.getElementById('noosai-translate-search-result-container');
                const shareButton = document.getElementById('noosai-panel-share-button');
                const followupContainer = document.getElementById('noosai-followup-container');

                if (titleEl) {
                    titleEl.textContent = panelTitle;
                    currentPanelTitle = panelTitle;
                }
                if (summarizeResultButton) summarizeResultButton.style.display = 'none';
                if (contentArea) contentArea.innerHTML = initialContentMessage;
                if (copyButton) copyButton.style.display = 'none';
                if (shareButton) shareButton.style.display = 'none';
                if (translateSummaryButton) translateSummaryButton.style.display = 'none';
                if (translateSummaryContainer) translateSummaryContainer.style.display = 'none';
                if (translateSearchResultButton) translateSearchResultButton.style.display = 'none';
                if (translateSearchResultContainer) translateSearchResultContainer.style.display = 'none';
                if (followupContainer) followupContainer.style.display = 'none';

                if (resultPanel) {
                    resultPanel.classList.remove('panel-hidden');
                    resultPanel.classList.add('panel-visible');
                    resultPanel.classList.add('is-processing'); // Ensure processing style is on
                    panelJustShown = true;
                }
                sendResponse({ received: true }); return true;
            }
            else if (request.action === "appendResultChunk") {
                const contentArea = document.getElementById('noosai-panel-content');
                if (contentArea && request.data) {
                    if (currentStreamingAction === 'search' && contentArea.innerHTML.toLowerCase().includes("searching the web")) {
                        contentArea.innerHTML = '';
                    }
                    currentPanelPlainText += String(request.data);
                    const textNode = document.createTextNode(request.data);
                    contentArea.appendChild(textNode);
                    contentArea.scrollTop = contentArea.scrollHeight;
                }
                sendResponse({ received: true }); return true;
            }
            else if (request.action === "displayCitations") {
                console.log("CS Listener: Handling displayCitations. Data:", request.data);
                const contentArea = document.getElementById('noosai-panel-content');
                const citations = request.data?.citations;
                if (contentArea && citations && citations.length > 0) {
                    let citationsHtml = '<div id="noosai-sources-block" style="margin-top: 15px; padding-top: 10px; border-top: 1px solid #334155;">';
                    citationsHtml += '<p style="font-weight: 500; margin-bottom: 5px; color: #b5c8e4;">Sources:</p><ul style="list-style-type: disc; padding-left: 20px; margin:0;">';
                    citations.forEach((citation) => {
                        if (citation.uri && /^https?:\/\//i.test(citation.uri.trim())) {
                            const safeUri = citation.uri.trim();
                            citationsHtml += `<li style="margin-bottom: 5px; font-size:0.9em;"><a href="${escapeHTML(safeUri)}" target="_blank" rel="noopener noreferrer" style="color: var(--link-color);">${escapeHTML(safeUri)}</a></li>`;
                        }
                    });
                    citationsHtml += '</ul></div>';
                    currentStreamCitationsHtml = citationsHtml;
                    contentArea.insertAdjacentHTML('beforeend', citationsHtml);
                    contentArea.scrollTop = contentArea.scrollHeight;
                }
                sendResponse({ received: true }); return true;
            }
            else if (request.action === "finalizeStreamPanel") {
                console.log("CS Listener: Handling finalizeStreamPanel. Data:", request.data);
                const titleEl = document.getElementById('noosai-panel-title');
                if (currentStreamingAction === 'search' && titleEl) {
                    titleEl.textContent = "AI Search - Results";
                    currentPanelTitle = "AI Search - Results";
                }
                finalizePanelUIUpdates(request.data.fullTextForCopy || currentPanelPlainText, currentStreamingAction);
                currentStreamingAction = null;
                sendResponse({ received: true }); return true;
            }

            else if (request.action === "showProcessing") {
                console.log("CS Listener: Handling showProcessing");
                showResultPanel("Processing...", { message: request.message || 'Working...' }, 'processing', false);
            }
            else if (request.action === "showError") {
                console.log("CS Listener: Handling showError");
                showResultPanel("Error", { error: request.message || 'An unknown error occurred.' }, 'error', true); // Pass as object
            }
            else if (request.action === "showResult") {
                console.log("CS Listener: Handling showResult. Data:", request.data);
                if (currentStreamingAction) currentStreamingAction = null;

                const rawResultData = request.data || {};
                const resultType = rawResultData.action || (rawResultData.error ? 'error' : 'unknown');
                let panelTitle = "Result";
                let panelContentData = {};
                let sentimentForAnimation = null;
                let isErrorResult = !!rawResultData.error || resultType === 'error';

                if (isErrorResult) {
                    panelContentData = { error: rawResultData.error || rawResultData.details || "An unexpected error occurred." };
                } else {
                    panelContentData = rawResultData;
                }

                if (!isErrorResult) {
                    switch (resultType) {
                        case 'sentiment': panelTitle = "Sentiment Analysis"; sentimentForAnimation = rawResultData.sentiment; break;
                        case 'summarize': panelTitle = "Summary"; break;
                        case 'keywords': panelTitle = "Keywords"; break;
                        case 'translate': panelTitle = "Translation"; break;
                        case 'explain': panelTitle = "Explanation"; break;
                        case 'simplify': panelTitle = "Simplified Text"; break;
                        case 'rewrite': panelTitle = "Rewritten Text"; break;
                        case 'reply': panelTitle = "Draft Reply"; break;
                        case 'search': panelTitle = "Search Result"; break;
                        case 'magicPointer': panelTitle = "Magic Pointer Context"; break;
                        case 'followUp': panelTitle = "Follow-up Response"; break; // [NEW]
                        default: panelTitle = "AI Result"; isErrorResult = false; break;
                    }
                } else { panelTitle = "Error"; }

                showResultPanel(panelTitle, panelContentData, isErrorResult ? 'error' : resultType, isErrorResult);

                const summarizeButton = document.getElementById('noosai-summarize-result-button');
                const translateSummaryBtn = document.getElementById('noosai-translate-summary-button');
                const translateSearchResultBtn = document.getElementById('noosai-translate-search-result-button');

                if (summarizeButton && (resultType !== 'search' || isErrorResult)) {
                    if (summarizeButton.textContent.includes('Summarizing')) {
                        summarizeButton.textContent = 'Summarize Result';
                        summarizeButton.disabled = false;
                    }
                }
                if (translateSummaryBtn && (resultType !== 'summarize' || isErrorResult)) {
                    if (translateSummaryBtn.textContent.includes('Translating')) { translateSummaryBtn.textContent = 'Translate Summary'; translateSummaryBtn.disabled = false; }
                }
                if (translateSearchResultBtn && (resultType !== 'search' || isErrorResult)) {
                    if (translateSearchResultBtn.textContent.includes('Translating')) {
                        translateSearchResultBtn.textContent = 'Translate Result';
                        translateSearchResultBtn.disabled = false;
                    }
                }
                    // [REMOVED] Positive animation (particles/confetti)
            }
            return false;
        }
    );
    console.log("Content Script: Message listener successfully added.");
} catch (error) { console.error("Content Script: ERROR setting up message listener:", error); }

function finalizePanelUIUpdates(fullTextForCopy, actionType) {
    console.log(`%cCS: finalizePanelUIUpdates CALLED%c Action Type: %c${actionType}%c`, 'color: yellow; font-weight: bold;', 'color: inherit;', 'color: cyan;', 'color: inherit;');

    const contentArea = document.getElementById('noosai-panel-content');
    const copyButton = document.getElementById('noosai-panel-copy-button');
    const summarizeResultButton = document.getElementById('noosai-summarize-result-button');
    const translateSummaryButton = document.getElementById('noosai-translate-summary-button');
    const translateSummaryContainer = document.getElementById('noosai-translate-summary-container');
    const translateSearchResultButton = document.getElementById('noosai-translate-search-result-button');
    const translateSearchResultContainer = document.getElementById('noosai-translate-search-result-container');
    const shareButton = document.getElementById('noosai-panel-share-button'); // [NEW]
    const followupContainer = document.getElementById('noosai-followup-container'); // [NEW]

    if (!resultPanel) {
        console.error("CS: finalizePanelUIUpdates - resultPanel is NULL. Cannot update UI.");
        return;
    }
    resultPanel.classList.remove('is-processing');
    const isError = currentPanelIsError;

    if (contentArea && fullTextForCopy) {
        contentArea.innerHTML = `<div class="noosai-markdown-content">${parseMarkdown(fullTextForCopy)}</div>${currentStreamCitationsHtml}`;
        currentPanelPlainText = fullTextForCopy;
        currentFollowUpContext = fullTextForCopy;
        if (actionType === 'summarize' && !isError) {
            currentSummaryForTranslation = fullTextForCopy;
        }
        if (actionType === 'search' && !isError) {
            currentSearchResultForTranslation = fullTextForCopy;
        }
        if (!isError) {
            const titleText = document.getElementById('noosai-panel-title')?.textContent || 'AI Result';
            if (historyIndex < panelHistory.length - 1) {
                panelHistory = panelHistory.slice(0, historyIndex + 1);
            }
            const dataObj = actionType === 'followUp'
                ? { followUpResult: fullTextForCopy }
                : { searchResult: fullTextForCopy };
            panelHistory.push({ titleText, resultData: dataObj, resultType: actionType || 'search' });
            historyIndex = panelHistory.length - 1;
        }
    }
    currentStreamCitationsHtml = '';
    if (copyButton) {
        const newCopyDisplay = !isError ? 'block' : 'none';
        copyButton.style.display = newCopyDisplay;
    } else {
        console.warn("CS: finalizePanelUIUpdates - copyButton NOT FOUND.");
    }
    if (shareButton) {
        const newShareDisplay = !isError ? 'block' : 'none';
        shareButton.style.display = newShareDisplay;
    }

    // --- Show/Hide Follow-up Bar ---
    if ((actionType === 'search' || actionType === 'followUp') && !isError && followupContainer) {
        followupContainer.style.display = 'flex';
    } else if (followupContainer) {
        followupContainer.style.display = 'none';
    }

    if (actionType === 'search' && !isError) {
        console.log("CS: finalizePanelUIUpdates - Condition MET: actionType is 'search' AND not an error.");
        if (summarizeResultButton) {
            summarizeResultButton.style.display = 'inline-block';
            if (summarizeResultButton.textContent.includes('Summarizing')) summarizeResultButton.textContent = 'Summarize Result';
        }
        if (translateSearchResultButton) translateSearchResultButton.style.display = 'inline-block';
        if (translateSearchResultContainer) translateSearchResultContainer.style.display = 'block';
        if (translateSummaryButton) translateSummaryButton.style.display = 'none';
        if (translateSummaryContainer) translateSummaryContainer.style.display = 'none';

    } else if (actionType === 'summarize' && !isError) {
        console.log("CS: finalizePanelUIUpdates - Condition MET: actionType is 'summarize' AND not an error.");
        if (summarizeResultButton) {
            summarizeResultButton.style.display = 'none';
        }
        if (translateSummaryButton) translateSummaryButton.style.display = 'inline-block';
        if (translateSummaryContainer) translateSummaryContainer.style.display = 'block';
        if (translateSearchResultButton) translateSearchResultButton.style.display = 'none';
        if (translateSearchResultContainer) translateSearchResultContainer.style.display = 'none';
    } else {
        console.log(`CS: finalizePanelUIUpdates - Condition MET: Default or Error case. (actionType: ${actionType}, isError: ${isError})`);
        if (summarizeResultButton) {
            summarizeResultButton.style.display = 'none';
        }
        if (translateSummaryButton) translateSummaryButton.style.display = 'none';
        if (translateSummaryContainer) translateSummaryContainer.style.display = 'none';
        if (translateSearchResultButton) translateSearchResultButton.style.display = 'none';
        if (translateSearchResultContainer) translateSearchResultContainer.style.display = 'none';
    }
}

// --- Event Listeners ---
try {
    document.addEventListener('mousedown', (e) => {
        if (resultPanel && resultPanel.classList.contains('panel-visible')) {
            if (panelJustShown) {
                panelJustShown = false;
                return;
            }
            const inside = resultPanel.contains(e.target);
            if (!inside) { // [MODIFIED] Hide dropdown as well
                hideResultPanel();
            }
        }
    }, true);
    console.log("CS: Mousedown listener (for hiding panel) added.");
} catch (error) {
    console.error("CS: Error adding mousedown listener:", error);
}

// --- Positive Animation Removed ---

// --- CSS Injection ---
try {
    // Dynamic overrides handled via content.css and injectStyles()
} catch (e) {}

// --- [REMOVED] Fragile LLM Auto-Paste DOM Scraping (Now uses Clipboard Copy + Ctrl+V toast) ---

// --- [NEW] Magic Pointer Feature ---
let magicPointerThinking = false;
let isAltPressed = false;
let isDragging = false;
let startX, startY;
let selectionRect = null;
let hoverHighlight = null;
let suppressNextClick = false;

function setupMagicPointerV2() {
    if (document.getElementById('noosai-selection-rect')) return;
    selectionRect = document.createElement('div');
    selectionRect.id = 'noosai-selection-rect';
    document.body.appendChild(selectionRect);

    hoverHighlight = document.createElement('div');
    hoverHighlight.id = 'noosai-hover-highlight';
    document.body.appendChild(hoverHighlight);
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Alt' && !e.ctrlKey && window.extensionEnabled && window.magicPointerEnabled !== false) {
        isAltPressed = true;
        setupMagicPointerV2();
        document.body.classList.add('noosai-magic-pointer-ready');
        if (hoverHighlight) hoverHighlight.style.display = 'block';
    } else if (e.key === 'Escape') {
        if (isAltPressed) {
            isAltPressed = false;
            document.body.classList.remove('noosai-magic-pointer-ready');
            if (hoverHighlight) hoverHighlight.style.display = 'none';
            if (isDragging) cancelDrag();
        }
        if (resultPanel && resultPanel.classList.contains('panel-visible')) {
            hideResultPanel();
        }
    }
});

document.addEventListener('keyup', (e) => {
    if (e.key === 'Alt') {
        isAltPressed = false;
        document.body.classList.remove('noosai-magic-pointer-ready');
        if (hoverHighlight) hoverHighlight.style.display = 'none';
        if (isDragging) cancelDrag();
    }
});

// Reset Alt state when window loses focus (e.g. Alt+Tab, switching apps)
window.addEventListener('blur', () => {
    isAltPressed = false;
    document.body.classList.remove('noosai-magic-pointer-ready');
    if (hoverHighlight) hoverHighlight.style.display = 'none';
    if (isDragging) cancelDrag();
});

document.addEventListener('mousemove', (e) => {
    if (isAltPressed && window.extensionEnabled && window.magicPointerEnabled !== false) {
        if (isDragging) {
            updateDrag(e.clientX, e.clientY);
        } else if (hoverHighlight) {
            updateHoverHighlight(e.clientX, e.clientY);
        }
    }
});

function updateHoverHighlight(x, y) {
    hoverHighlight.style.display = 'none';
    const el = document.elementFromPoint(x, y);
    hoverHighlight.style.display = 'block';
    
    if (el && el !== document.body && el !== document.documentElement && !el.id?.startsWith('noosai-')) {
        const rect = el.getBoundingClientRect();
        hoverHighlight.style.width = rect.width + 'px';
        hoverHighlight.style.height = rect.height + 'px';
        hoverHighlight.style.left = rect.left + 'px';
        hoverHighlight.style.top = rect.top + 'px';
        hoverHighlight.style.opacity = '1';
    } else {
        hoverHighlight.style.opacity = '0';
    }
}

document.addEventListener('mousedown', (e) => {
    if (e.altKey && !e.ctrlKey && window.extensionEnabled && window.magicPointerEnabled !== false && !magicPointerThinking) {
        e.preventDefault();
        e.stopPropagation();
        setupMagicPointerV2();
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        selectionRect.style.left = startX + 'px';
        selectionRect.style.top = startY + 'px';
        selectionRect.style.width = '0px';
        selectionRect.style.height = '0px';
        selectionRect.style.display = 'block';
        hoverHighlight.style.display = 'none';
    }
}, true);

document.addEventListener('mouseup', (e) => {
    if (isDragging) {
        e.preventDefault();
        e.stopPropagation();
        suppressNextClick = true;
        setTimeout(() => suppressNextClick = false, 100);

        isDragging = false;
        selectionRect.style.display = 'none';
        
        const endX = e.clientX;
        const endY = e.clientY;
        const width = Math.abs(endX - startX);
        const height = Math.abs(endY - startY);
        
        if (width > 5 || height > 5) {
            const rect = { x: Math.min(startX, endX), y: Math.min(startY, endY), width, height };
            handleMagicPointerAction(rect.x + width/2, rect.y + height/2, rect);
        } else {
            handleMagicPointerAction(startX, startY, null);
        }
    }
}, true);

document.addEventListener('click', (e) => {
    if (suppressNextClick || (e.altKey && !e.ctrlKey && window.extensionEnabled && window.magicPointerEnabled !== false)) {
        e.preventDefault();
        e.stopPropagation();
    }
}, true);

function updateDrag(currentX, currentY) {
    const x = Math.min(startX, currentX);
    const y = Math.min(startY, currentY);
    const w = Math.abs(startX - currentX);
    const h = Math.abs(startY - currentY);
    selectionRect.style.left = x + 'px';
    selectionRect.style.top = y + 'px';
    selectionRect.style.width = w + 'px';
    selectionRect.style.height = h + 'px';
}

function cancelDrag() {
    isDragging = false;
    if (selectionRect) selectionRect.style.display = 'none';
}

function handleMagicPointerAction(x, y, customRect) {
    document.body.classList.remove('noosai-magic-pointer-ready');
    const domContext = getDOMContextAround(x, y);
    
    showMagicInputBox(x, y, (customPrompt) => {
        magicPointerThinking = true;
        document.body.classList.add('noosai-magic-pointer-loading');
        
        const loadingMsg = "Analyzing screen region with Vision AI...";
        showResultPanel("Analyzing Context...", { message: loadingMsg }, 'processing', false);
        
        // Visual Pulse
        const pulse = document.createElement('div');
        pulse.className = 'noosai-scan-pulse';
        pulse.style.left = x + 'px';
        pulse.style.top = y + 'px';
        document.body.appendChild(pulse);
        setTimeout(() => pulse.remove(), 800);

        chrome.runtime.sendMessage({
            action: "magicPointerCapture",
            coords: { x, y },
            customRect: customRect,
            viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
            context: domContext,
            customPrompt: customPrompt || ""
        });
    });
}

function showMagicInputBox(x, y, onComplete) {
    let container = document.getElementById('noosai-magic-input-container');
    if (container) container.remove();
    
    container = document.createElement('div');
    container.id = 'noosai-magic-input-container';
    
    let px = x + 15;
    let py = y + 15;
    if (px + 280 > window.innerWidth) px = x - 295;
    if (py + 60 > window.innerHeight) py = y - 75;
    
    container.style.left = px + 'px';
    container.style.top = py + 'px';
    
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Ask about this... (Optional)';
    
    const sendBtn = document.createElement('button');
    sendBtn.innerHTML = '&#10148;';
    
    container.appendChild(input);
    container.appendChild(sendBtn);
    document.body.appendChild(container);
    
    input.focus();
    
    const submit = () => {
        const val = input.value.trim();
        container.remove();
        onComplete(val);
    };
    
    const cancel = (e) => {
        if (e.key === 'Escape' || (e.type === 'mousedown' && !container.contains(e.target))) {
            container.remove();
        }
    };
    
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') cancel(e);
    });
    sendBtn.addEventListener('click', submit);
    
    setTimeout(() => {
        document.addEventListener('mousedown', cancel, {once: true});
    }, 100);
}

function getDOMContextAround(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return "No element found at pointer.";
    let tree = [];
    let curr = el;
    while(curr && curr !== document.body && tree.length < 5) {
        let info = `<${curr.tagName.toLowerCase()}`;
        if (curr.id) info += ` id="${curr.id}"`;
        if (curr.className && typeof curr.className === 'string') info += ` class="${curr.className}"`;
        if (curr.alt) info += ` alt="${curr.alt}"`;
        if (curr.ariaLabel) info += ` aria-label="${curr.ariaLabel}"`;
        if (curr.title) info += ` title="${curr.title}"`;
        info += `>`;
        let text = Array.from(curr.childNodes)
            .filter(n => n.nodeType === Node.TEXT_NODE)
            .map(n => n.textContent.trim())
            .filter(t => t).join(' ');
        if (text) info += ` ${text.substring(0, 100)}...`;
        tree.push(info);
        curr = curr.parentElement;
    }
    return tree.reverse().join('\n  └─ ');
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "magicPointerCaptureData") {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            let sx, sy, sw, sh, dx, dy, dw, dh;
            const VISION_SIZE = 1024;
            const dpr = request.viewport?.devicePixelRatio || window.devicePixelRatio || 1;

            if (request.customRect) {
                // SELECTION CROP (clamped strictly to screenshot bounds)
                sx = Math.max(0, Math.min(img.width - 1, Math.round(request.customRect.x * dpr)));
                sy = Math.max(0, Math.min(img.height - 1, Math.round(request.customRect.y * dpr)));
                sw = Math.max(1, Math.min(img.width - sx, Math.round(request.customRect.width * dpr)));
                sh = Math.max(1, Math.min(img.height - sy, Math.round(request.customRect.height * dpr)));

                const aspect = sw / sh;
                if (sw > sh) {
                    dw = Math.max(1, Math.round(Math.min(sw, VISION_SIZE)));
                    dh = Math.max(1, Math.round(dw / aspect));
                } else {
                    dh = Math.max(1, Math.round(Math.min(sh, VISION_SIZE)));
                    dw = Math.max(1, Math.round(dh * aspect));
                }
            } else {
                // POINT CROP (clamped strictly to screenshot bounds)
                const targetW = Math.min(VISION_SIZE, img.width);
                const targetH = Math.min(VISION_SIZE, img.height);
                sx = Math.max(0, Math.min(img.width - targetW, Math.round(request.coords.x * dpr - targetW / 2)));
                sy = Math.max(0, Math.min(img.height - targetH, Math.round(request.coords.y * dpr - targetH / 2)));
                sw = Math.max(1, Math.min(img.width - sx, targetW));
                sh = Math.max(1, Math.min(img.height - sy, targetH));
                dw = sw;
                dh = sh;
            }

            canvas.width = dw;
            canvas.height = dh;
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
            
            if (!request.customRect) {
                // Crosshair for point clicks
                ctx.strokeStyle = '#00ffff';
                ctx.lineWidth = 4;
                const cx = dw/2;
                const cy = dh/2;
                ctx.beginPath();
                ctx.moveTo(cx - 30, cy); ctx.lineTo(cx + 30, cy);
                ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy + 30);
                ctx.stroke();
            }

            const base64Data = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
            chrome.runtime.sendMessage({
                action: "magicPointerPayload",
                coords: request.coords,
                context: request.context,
                customPrompt: request.customPrompt,
                imageData: base64Data,
                isSelection: !!request.customRect
            });
        };
        img.onerror = () => {
            magicPointerThinking = false;
            document.body.classList.remove('noosai-magic-pointer-loading');
            showResultPanel("Error", { error: "Failed to load screenshot capture." }, 'error', true);
        };
        img.src = request.dataUrl;
    }
    
    if (request.action === "magicPointerResponse") {
        magicPointerThinking = false;
        document.body.classList.remove('noosai-magic-pointer-loading');
        
        if (request.error || request.result?.error) {
            const errMsg = request.error || request.result?.details || request.result?.error || "Magic Pointer request failed.";
            showResultPanel("Magic Pointer Error", { error: errMsg }, 'error', true);
            return;
        }
        
        // Use 'search' result type as it presents text well
        const resultText = request.result?.summary || request.result?.replyText || request.result?.raw || (typeof request.result === 'string' ? request.result : JSON.stringify(request.result));
        showResultPanel("Magic Pointer Context", { searchResult: resultText }, 'search', false);
    }
});
// --- [END NEW] ---

// --- [NEW] 1-Click Post-Purchase License Auto-Activation (Strict Origin + Path) ---
function checkAndPerformLicenseAutoActivation() {
    if (window.location.origin !== 'https://noosai.co.uk') return;
    if (window.location.pathname !== '/thank-you' && window.location.pathname !== '/thank-you.html') return;

    const activateKey = (key) => {
        if (!key || key.length < 8) return;
        chrome.storage.sync.get(['licenseKey', 'isPremium'], (existing) => {
            if (chrome.runtime.lastError) return;
            if (existing?.licenseKey && existing.licenseKey !== key && existing.isPremium) {
                if (!window.confirm('Replace your current Noos.AI license key with the new key from noosai.co.uk?')) {
                    return;
                }
            }
            chrome.runtime.sendMessage({ action: "verifyLicenseKey", licenseKey: key }, (res) => {
                if (res && res.success && res.isPremium) {
                    const tier = res.tier || 'pro';
                    chrome.storage.sync.set({
                        isPremium: true,
                        licenseTier: tier,
                        licenseKey: key,
                        licenseInvalid: false,
                        lastVerifiedAt: Date.now(),
                        useByokKey: tier === 'byok',
                        totalFreeTierUsageCount: 0
                    }, () => {
                        const statusEl = document.getElementById('noosai-auto-activate-status');
                        if (statusEl) {
                            statusEl.style.display = 'block';
                            statusEl.textContent = tier === 'byok'
                                ? "Noos.AI BYOK Solo Activated Automatically!"
                                : "Noos.AI Activated Automatically in Your Extension!";
                            statusEl.style.color = "#4ade80";
                        }
                        showResultPanel("Noos.AI Activated!", {
                            message: tier === 'byok'
                                ? "Your BYOK Solo license is verified! Open Noos.AI Options to add your Gemini API key."
                                : "Your license key has been verified and activated! You now have full access to your Noos.AI plan."
                        }, 'success', false);
                    });
                } else {
                    const statusEl = document.getElementById('noosai-auto-activate-status');
                    if (statusEl) {
                        statusEl.style.display = 'block';
                        statusEl.textContent = res?.message || "Invalid or inactive license key.";
                        statusEl.style.color = "#f87171";
                    }
                }
            });
        });
    };

    // 1. Check URL fragment (#license_key=...) or query (?license_key=...) strictly on noosai.co.uk/thank-you*
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search || '');
    const urlKey = hashParams.get('license_key') || searchParams.get('license_key');
    if (urlKey) {
        activateKey(urlKey.trim());
    }

    // 2. Check DOM attribute [data-noosai-license] strictly on noosai.co.uk/thank-you*
    const licenseNode = document.querySelector('[data-noosai-license]');
    if (licenseNode) {
        const attrKey = licenseNode.getAttribute('data-noosai-license');
        if (attrKey) activateKey(attrKey.trim());
    }

    // 3. Listen for custom event from thank-you.html 1-click activator
    window.addEventListener('noosai-activate-license', (e) => {
        const key = e.detail?.licenseKey;
        if (key) activateKey(key.trim());
    });
    window.dispatchEvent(new CustomEvent('noosai-activator-ready'));
}

// --- Initialization Call ---
initializeExtensionState();
checkAndPerformLicenseAutoActivation();
console.log("NoosAI Content Script: Initialization finished (v3.4.0)");
})();
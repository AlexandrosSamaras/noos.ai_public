// background.js - v3.3.1 - BYOK Direct Gemini Engine, Server Verification, Cloud Sync & Cold-Start Resilience

// --- Constants ---
const BACKEND_BASE_URL = "https://sentiment-analyzer-service-872183226779.us-central1.run.app";
const BACKEND_ANALYZE_URL = `${BACKEND_BASE_URL}/analyze`;
const BACKEND_VERIFY_URL = `${BACKEND_BASE_URL}/verify-license`;
const BACKEND_QUOTA_URL = `${BACKEND_BASE_URL}/quota/status`;
const BACKEND_REPORT_URL = `${BACKEND_BASE_URL}/report`;
const BACKEND_USER_CONFIG_URL = `${BACKEND_BASE_URL}/user-config`;
const BACKEND_RESEND_LICENSE_URL = `${BACKEND_BASE_URL}/license/resend`;
const BACKEND_CHECKOUT_URL = `${BACKEND_BASE_URL}/checkout/create-session`;
const BACKEND_PORTAL_URL = `${BACKEND_BASE_URL}/billing/portal`;
const NOTION_API_URL_BASE = "https://api.notion.com/v1/blocks/";
const NOTION_VERSION = "2022-06-28";
const DEFAULT_BYOK_MODEL = "gemini-2.5-flash";
const FALLBACK_BYOK_MODEL = "gemini-2.5-flash-lite";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

// --- Context Menu IDs ---
const CONTEXT_MENU_ID_SENTIMENT = "noosai_sentiment";
const CONTEXT_MENU_ID_SUMMARIZE = "noosai_summarize";
const CONTEXT_MENU_ID_KEYWORDS = "noosai_keywords";
const CONTEXT_MENU_ID_PAGE_SUMMARIZE = "noosai_summarize_page";
const CONTEXT_MENU_ID_EXPLAIN = "noosai_explain";
const CONTEXT_MENU_ID_SIMPLIFY = "noosai_simplify";
const CONTEXT_MENU_ID_REWRITE = "noosai_rewrite";
const CONTEXT_MENU_ID_REPLY = "noosai_reply";
const CONTEXT_MENU_ID_SEARCH = "noosai_search_selection";

// --- Helper: Fetch with Timeout & Cold-Start Retry ---
async function fetchWithTimeout(url, options = {}, timeoutMs = 25000, retries = 1) {
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const response = await fetch(url, { ...options, signal: controller.signal });
            clearTimeout(timer);
            if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt < retries) {
                console.warn(`BG: Transient HTTP ${response.status} on attempt ${attempt + 1}. Retrying...`);
                await new Promise(r => setTimeout(r, 1200));
                continue;
            }
            return response;
        } catch (err) {
            clearTimeout(timer);
            lastError = err;
            if (attempt < retries) {
                console.warn(`BG: Network/timeout error on attempt ${attempt + 1}: ${err.message}. Retrying...`);
                await new Promise(r => setTimeout(r, 1200));
                continue;
            }
        }
    }
    throw lastError || new Error("Network request failed.");
}

// --- Helper: Combine Persona & Voice Style ---
const BUILTIN_PERSONA_INSTRUCTIONS = {
    default: "",
    sales_rep: "You are a top-performing B2B sales expert. Focus on value, clarity, objection handling, and concise next steps.",
    marketer: "You are a senior growth marketer. Focus on audience hooks, clarity, persuasion, and actionable takeaways.",
    student: "You are a clear, rigorous academic tutor. Break down concepts logically with structured explanations.",
    developer: "You are a pragmatic senior software engineer. Be precise, concise, and technically accurate."
};

function resolvePersonaInstruction(persona, userVoiceStyle, allowVoiceStyle) {
    const rawPersona = (persona && persona !== "default")
        ? (BUILTIN_PERSONA_INSTRUCTIONS[persona] || persona)
        : "";
    if (allowVoiceStyle && userVoiceStyle) {
        if (rawPersona) {
            return `${rawPersona}\n\nAdditionally, match this exact writing voice style:\n${userVoiceStyle}`;
        }
        return userVoiceStyle;
    }
    return rawPersona || "default";
}

// --- Helper: Load sync + local BYOK settings together ---
function loadCombinedSettings() {
    return new Promise((resolve) => {
        chrome.storage.sync.get(
            ["isPremium", "licenseTier", "licenseKey", "userId", "userVoiceStyle", "userPersona"],
            (syncData) => {
                if (chrome.runtime.lastError) {
                    resolve({ error: chrome.runtime.lastError.message });
                    return;
                }
                chrome.storage.local.get(["geminiApiKey", "byokModel"], (localData) => {
                    const resolvedLocal = chrome.runtime.lastError ? {} : (localData || {});
                    resolve({
                        isPremium: syncData.isPremium === true,
                        licenseTier: syncData.licenseTier || (syncData.isPremium === true ? "pro" : "free"),
                        licenseKey: syncData.licenseKey || null,
                        userId: syncData.userId || null,
                        userVoiceStyle: syncData.userVoiceStyle || null,
                        userPersona: syncData.userPersona || "default",
                        geminiApiKey: (resolvedLocal.geminiApiKey || "").trim(),
                        byokModel: (resolvedLocal.byokModel || DEFAULT_BYOK_MODEL).trim() || DEFAULT_BYOK_MODEL
                    });
                });
            }
        );
    });
}

// --- Helper: Direct Client-Side Gemini BYOK Call ---
function extractJsonBlock(text) {
    if (!text) return null;
    const cleaned = text.trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
    try {
        return JSON.parse(cleaned);
    } catch (_) {
        const match = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
        if (match) {
            try { return JSON.parse(match[1]); } catch (__) {}
        }
        return null;
    }
}

async function callGeminiDirect({ apiKey, model, parts, systemInstruction = "", useGoogleSearch = false }) {
    const primaryModel = model || DEFAULT_BYOK_MODEL;
    const modelsToTry = primaryModel === FALLBACK_BYOK_MODEL
        ? [primaryModel]
        : [primaryModel, FALLBACK_BYOK_MODEL];

    const body = {
        contents: [{ role: "user", parts }]
    };
    if (systemInstruction && systemInstruction !== "default") {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
    }
    if (useGoogleSearch) {
        body.tools = [{ googleSearch: {} }];
    }

    let lastErr = null;
    for (let i = 0; i < modelsToTry.length; i++) {
        const targetModel = modelsToTry[i];
        const url = `${GEMINI_API_BASE}/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetchWithTimeout(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        }, 30000, 1);

        if (res.status === 404 && i < modelsToTry.length - 1) {
            console.warn(`BG BYOK: Model ${targetModel} returned 404. Falling back to ${modelsToTry[i + 1]}...`);
            continue;
        }

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const rawMsg = data?.error?.message || `Gemini API Error (${res.status})`;
            let friendlyMsg = rawMsg;
            if (res.status === 401 || res.status === 403) {
                friendlyMsg = `Invalid or restricted Gemini API key (HTTP ${res.status}). Check your key permissions in Google AI Studio and re-save it in Noos.AI Options.`;
            } else if (res.status === 429) {
                friendlyMsg = `Your Google Gemini API key hit its rate/quota limit (HTTP 429). Wait a moment, switch to gemini-2.5-flash-lite in Options, or check your AI Studio billing quota.`;
            }
            lastErr = new Error(friendlyMsg);
            throw lastErr;
        }

        const text = (data?.candidates?.[0]?.content?.parts || [])
            .map(p => p.text || "")
            .join("")
            .trim();
        if (!text) {
            throw new Error("Gemini returned an empty response.");
        }
        return { text, modelUsed: targetModel };
    }

    throw lastErr || new Error("Gemini API request failed.");
}

async function runByokAnalysis({ apiKey, model, action, text, targetLanguage, followUpPrompt, persona, imageData, customPrompt, isSelection }) {
    const sysInst = (persona && persona !== "default") ? persona : "";
    const langSuffix = (targetLanguage && targetLanguage !== "auto") ? ` Respond in language code "${targetLanguage}".` : "";

    let parts = [];
    if (action === "magicPointer") {
        const promptText = customPrompt
            ? `Analyze the attached screenshot region and answer the user's request concisely.\nUser request: ${customPrompt}\n\nDOM Context:\n${text}`
            : `Analyze the attached screenshot region (${isSelection ? "user-selected box" : "marked crosshair point"}). Explain clearly what it shows, key takeaways, numbers, or actionable insights in clean Markdown.\n\nDOM Context:\n${text}`;
        parts = [
            { text: promptText },
            { inline_data: { mime_type: "image/jpeg", data: imageData } }
        ];
        const { text: out, modelUsed } = await callGeminiDirect({ apiKey, model, parts, systemInstruction: sysInst });
        return { action: "magicPointer", summary: out, aiLevel: `BYOK • ${modelUsed}` };
    }

    let prompt = "";
    switch (action) {
        case "summarize":
            prompt = `Summarize the following text clearly using concise Markdown bullet points and a short key takeaway.${langSuffix}\n\nText:\n${text}`;
            break;
        case "rewrite":
            prompt = followUpPrompt
                ? `${followUpPrompt}${langSuffix}\nReturn ONLY the rewritten text without preamble or quotes.\n\nText:\n${text}`
                : `Rewrite and polish the following text so it is clear, natural, and compelling.${langSuffix}\nReturn ONLY the rewritten text without preamble or quotes.\n\nText:\n${text}`;
            break;
        case "reply":
            prompt = `Draft a clear, natural, helpful reply to the following message.${langSuffix}\nReturn ONLY the drafted reply.\n\nMessage:\n${text}`;
            break;
        case "explain":
            prompt = `Explain the following text clearly and thoroughly in plain language using Markdown.${langSuffix}\n\nText:\n${text}`;
            break;
        case "simplify":
            prompt = `Simplify the following text so it is very easy to understand while preserving key meaning.${langSuffix}\n\nText:\n${text}`;
            break;
        case "translate":
            prompt = `Translate the following text accurately into language code "${targetLanguage || "en"}". Return ONLY the translation.\n\nText:\n${text}`;
            break;
        case "sentiment":
            prompt = `Analyze the sentiment of the following text. Return ONLY a valid JSON object (no markdown fences) with these exact keys:
{
  "sentiment": "Positive" | "Negative" | "Neutral" | "Mixed" | "Urgent",
  "score": integer 0-100 confidence,
  "sentimentScore": integer 1-10 intensity,
  "dominantEmotion": string,
  "reasoning": string (1-2 concise sentences),
  "managerSummary": string (1 concise sentence executive summary)
}
Text:
${text}`;
            break;
        case "keywords":
            prompt = `Extract the 5 to 10 most important keywords or key phrases from the following text. Return ONLY a valid JSON array of strings (e.g., ["keyword1", "keyword2"]).\n\nText:\n${text}`;
            break;
        case "followUp":
            prompt = `Given the previous context below, answer the user's follow-up instruction concisely in Markdown.${langSuffix}\n\nContext:\n${text}\n\nFollow-up:\n${followUpPrompt || ""}`;
            break;
        case "search":
        default:
            prompt = `Provide a clear, structured, informative answer about the following topic/selection in Markdown.${langSuffix}\n\nQuery:\n${text}`;
            break;
    }

    parts = [{ text: prompt }];
    const { text: out, modelUsed } = await callGeminiDirect({
        apiKey,
        model,
        parts,
        systemInstruction: sysInst,
        useGoogleSearch: action === "search"
    });
    const aiLevel = `BYOK • ${modelUsed}`;

    if (action === "sentiment") {
        const parsed = extractJsonBlock(out);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            return {
                action: "sentiment",
                sentiment: parsed.sentiment || "Neutral",
                score: typeof parsed.score === "number" ? parsed.score : 80,
                sentimentScore: typeof parsed.sentimentScore === "number" ? parsed.sentimentScore : 5,
                dominantEmotion: parsed.dominantEmotion || "Neutral",
                reasoning: parsed.reasoning || out,
                managerSummary: parsed.managerSummary || parsed.reasoning || "",
                aiLevel
            };
        }
        return {
            action: "sentiment",
            sentiment: "Neutral",
            score: 70,
            sentimentScore: 5,
            dominantEmotion: "Neutral",
            reasoning: out,
            managerSummary: out.slice(0, 160),
            aiLevel
        };
    }

    if (action === "keywords") {
        const parsed = extractJsonBlock(out);
        const keywords = Array.isArray(parsed)
            ? parsed.map(k => String(k).trim()).filter(Boolean)
            : out.split(/[,\n]+/).map(s => s.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean).slice(0, 10);
        return { action: "keywords", keywords, aiLevel };
    }

    switch (action) {
        case "summarize": return { action: "summarize", summary: out, aiLevel };
        case "rewrite": return { action: "rewrite", rewrittenText: out, aiLevel };
        case "reply": return { action: "reply", replyText: out, aiLevel };
        case "explain": return { action: "explain", explanation: out, aiLevel };
        case "simplify": return { action: "simplify", simplifiedText: out, aiLevel };
        case "translate": return { action: "translate", translation: out, aiLevel };
        case "followUp": return { action: "followUp", followUpResult: out, aiLevel };
        case "search":
        default:
            return { action: "search", searchResult: out, aiLevel };
    }
}

// --- Helper: Create Context Menus ---
function setupContextMenus() {
    chrome.contextMenus.removeAll(() => {
        if (chrome.runtime.lastError) {
            console.error("BG: Error removing existing context menus:", chrome.runtime.lastError.message);
        }
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_SEARCH, title: "NoosAI: AI Search Selection", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create AI Search menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_REWRITE, title: "NoosAI: Rewrite & Improve", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Rewrite menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_REPLY, title: "NoosAI: Draft Reply", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Reply menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_EXPLAIN, title: "NoosAI: Explain Selection", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Explain menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_SIMPLIFY, title: "NoosAI: Simplify Selection", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Simplify menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_SENTIMENT, title: "NoosAI: Analyze Sentiment", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Sentiment menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_SUMMARIZE, title: "NoosAI: Summarize Selection", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Summarize menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_KEYWORDS, title: "NoosAI: Extract Keywords", contexts: ["selection"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Keywords menu:", chrome.runtime.lastError.message); });
        chrome.contextMenus.create({ id: CONTEXT_MENU_ID_PAGE_SUMMARIZE, title: "NoosAI: Summarize Page", contexts: ["page"] }, () => { if (chrome.runtime.lastError) console.error("BG: Err create Page Summarize menu:", chrome.runtime.lastError.message); });
        console.log("BG: Context menus created/updated.");
    });
}

// --- Helper: Pull Non-Secret Cloud Settings (Notion Page ID) on Startup/Activation ---
async function pullCloudSettingsForLicense(licenseKey) {
    if (!licenseKey) return;
    try {
        const res = await fetchWithTimeout(`${BACKEND_USER_CONFIG_URL}?licenseKey=${encodeURIComponent(licenseKey)}`, { method: "GET" }, 12000, 0);
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        if (data && data.notionPageId) {
            chrome.storage.sync.get(["notionPageId"], (cur) => {
                if (!cur.notionPageId) {
                    chrome.storage.sync.set({ notionPageId: data.notionPageId });
                }
            });
        }
    } catch (_) {}
}

// --- Helper: Verify License Against Backend (No Secret Header) ---
async function verifyLicenseWithServer(licenseKey) {
    const res = await fetchWithTimeout(BACKEND_VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseKey })
    }, 20000, 1);

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        return { success: false, isPremium: false, message: data.message || `Verification failed (${res.status})` };
    }
    if (data?.valid && data?.isPremium) {
        pullCloudSettingsForLicense(licenseKey);
        return { success: true, isPremium: true, tier: data.tier || "pro" };
    }
    return { success: false, isPremium: false, message: data.message || "Invalid Key" };
}

// --- Initialization ---
chrome.runtime.onInstalled.addListener((details) => {
    setupContextMenus();

    chrome.storage.sync.get([
        'userId',
        'userPersona',
        'extensionEnabled',
        'isPremium',
        'licenseTier',
        'licenseKey',
        'enableNegativeAnimation',
        'enablePositiveAnimation',
        'enableMagicPointer',
        'enableGhostWriter'
    ], (data) => {
        const toSet = {};
        if (!data.userId) {
            toSet.userId = crypto.randomUUID();
            console.log(`BG: No userId found. Creating new one: ${toSet.userId}`);
        }
        if (!data.userPersona) toSet.userPersona = 'default';
        if (data.extensionEnabled === undefined) toSet.extensionEnabled = true;
        if (data.enableNegativeAnimation === undefined) toSet.enableNegativeAnimation = true;
        if (data.enablePositiveAnimation === undefined) toSet.enablePositiveAnimation = true;
        if (data.enableMagicPointer === undefined) toSet.enableMagicPointer = true;
        if (data.enableGhostWriter === undefined) toSet.enableGhostWriter = true;

        if (data.isPremium === undefined && !data.licenseKey) {
            toSet.isPremium = false;
            toSet.licenseTier = 'free';
        }

        if (Object.keys(toSet).length > 0) {
            chrome.storage.sync.set(toSet, () => {
                if (chrome.runtime.lastError) {
                    console.error("BG: Error setting default values:", chrome.runtime.lastError);
                } else {
                    console.log("BG: Settings initialized/preserved on install/update.");
                }
            });
        }

        // Re-verify any stored license key asynchronously against the server instead of blindly trusting it
        if (data.licenseKey) {
            verifyLicenseWithServer(data.licenseKey)
                .then((result) => {
                    if (result.success && result.isPremium) {
                        chrome.storage.sync.set({ isPremium: true, licenseTier: result.tier || 'pro' });
                        console.log(`BG: Re-verified license key on update. Tier: ${result.tier || 'pro'}`);
                    } else {
                        chrome.storage.sync.set({ isPremium: false, licenseTier: 'free' });
                        console.warn(`BG: License re-verification declined: ${result.message}`);
                    }
                })
                .catch((err) => {
                    console.warn("BG: Could not re-verify license on update (offline/timeout):", err.message);
                });
        }

        // Auto-inject core content scripts (NOT live_hud.js) into open tabs
        chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }, (tabs) => {
            if (!tabs) return;
            for (const tab of tabs) {
                if (tab.id) {
                    chrome.scripting.executeScript({
                        target: { tabId: tab.id },
                        files: ["content_utils.js", "content.js"]
                    }).catch(() => {});
                    chrome.scripting.insertCSS({
                        target: { tabId: tab.id },
                        files: ["content.css"]
                    }).catch(() => {});
                }
            }
        });

        // Automatically open interactive onboarding on first install
        if (details.reason === 'install') {
            chrome.tabs.create({
                url: chrome.runtime.getURL('welcome.html')
            });
        }
    });
});

// --- Listener for Context Menu Clicks ---
chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (!tab?.id) {
        console.error("BG: No Tab ID for context menu action.");
        return;
    }
    const tabId = tab.id;
    const positionInfo = { type: "contextMenu" };

    if (info.menuItemId === CONTEXT_MENU_ID_PAGE_SUMMARIZE) {
        triggerPageSummary(tabId, positionInfo);
        return;
    }

    if (!info.selectionText || info.selectionText.trim().length === 0) return;

    const selectedText = info.selectionText.trim();
    let action = "";

    switch (info.menuItemId) {
        case CONTEXT_MENU_ID_SENTIMENT: action = "sentiment"; break;
        case CONTEXT_MENU_ID_SUMMARIZE: action = "summarize"; break;
        case CONTEXT_MENU_ID_KEYWORDS: action = "keywords"; break;
        case CONTEXT_MENU_ID_REWRITE: action = "rewrite"; break;
        case CONTEXT_MENU_ID_REPLY: action = "reply"; break;
        case CONTEXT_MENU_ID_EXPLAIN: action = "explain"; break;
        case CONTEXT_MENU_ID_SIMPLIFY: action = "simplify"; break;
        case CONTEXT_MENU_ID_SEARCH: action = "search"; break;
        default: return;
    }

    chrome.storage.sync.get("userPersona", (data) => {
        performAnalysisAction(tabId, selectedText, action, positionInfo, {
            targetLanguage: "auto",
            persona: data.userPersona || "default"
        });
    });
});

// --- Function to be injected to get page content ---
function getPageContentForSummary() { return document.body.innerText || ''; }

// --- Helper Function for Page Summary ---
function triggerPageSummary(tabId, positionInfo) {
    chrome.scripting.executeScript({ target: { tabId }, func: getPageContentForSummary }, (injectionResults) => {
        if (chrome.runtime.lastError || !injectionResults || injectionResults.length === 0) {
            chrome.tabs.sendMessage(tabId, { action: "showResult", resultType: "error", data: { error: "Could not read page content." }, position: positionInfo }).catch(() => {});
            return;
        }
        const pageText = injectionResults[0].result;
        if (pageText && pageText.trim().length > 0) {
            chrome.storage.sync.get("userPersona", (data) => {
                performAnalysisAction(tabId, pageText, "summarize", positionInfo, {
                    targetLanguage: "auto",
                    persona: data.userPersona || "default"
                });
            });
        } else {
            chrome.tabs.sendMessage(tabId, { action: "showResult", resultType: "error", data: { error: "Page has no readable text." }, position: positionInfo }).catch(() => {});
        }
    });
}

// --- Central Function to Perform Analysis Actions ---
async function performAnalysisAction(tabId, textToAnalyze, action, position, options = {}) {
    const { targetLanguage = "auto", followUpPrompt = null, persona = "default" } = options;
    const MIN_ANIMATION_TIME = 500;
    const startTime = Date.now();

    let processingMsg = "NoosAI is working its magic...";
    if (action === 'search') processingMsg = "Searching & synthesizing results...";
    if (action === 'rewrite') processingMsg = "Polishing your text...";
    if (action === 'translate') processingMsg = "Translating...";

    chrome.tabs.sendMessage(tabId, {
        action: "showProcessing",
        message: processingMsg,
        position
    }).catch(() => {});

    const settings = await loadCombinedSettings();
    if (settings.error) {
        chrome.tabs.sendMessage(tabId, { action: "showResult", resultType: "error", data: { error: "Error loading settings" }, position }).catch(() => {});
        return;
    }

    const { isPremium, licenseTier, licenseKey: userLicenseKey, userVoiceStyle, geminiApiKey, byokModel } = settings;
    let userId = settings.userId;
    if (!userId) {
        userId = crypto.randomUUID();
        chrome.storage.sync.set({ userId });
    }

    // BYOK guard: if user is on BYOK tier without a local Gemini key, prompt clearly
    if (licenseTier === "byok" && !geminiApiKey) {
        chrome.tabs.sendMessage(tabId, {
            action: "showResult",
            resultType: "error",
            data: { error: "BYOK setup required: Please open Noos.AI Options and paste your Google Gemini API key (stored locally only)." },
            position
        }).catch(() => {});
        return;
    }

    // Fix voice cloning paywall + combine with custom persona instead of overwriting it
    const isWritingAction = (action === 'rewrite' || action === 'followUp' || action === 'reply');
    const allowVoiceStyle = isPremium && isWritingAction;
    const finalPersona = resolvePersonaInstruction(persona, userVoiceStyle, allowVoiceStyle);

    // Direct Browser BYOK Path (for any paid user with a local Gemini API key)
    if (isPremium && geminiApiKey) {
        try {
            const data = await runByokAnalysis({
                apiKey: geminiApiKey,
                model: byokModel,
                action,
                text: textToAnalyze,
                targetLanguage,
                followUpPrompt,
                persona: finalPersona
            });
            const delay = Math.max(0, MIN_ANIMATION_TIME - (Date.now() - startTime));
            setTimeout(() => {
                if (data.action === 'rewrite' && data.rewrittenText) {
                    chrome.tabs.sendMessage(tabId, {
                        action: "replaceSelection",
                        text: data.rewrittenText
                    }).catch(() => {
                        chrome.tabs.sendMessage(tabId, { action: "showResult", resultType: "rewrite", data, position }).catch(() => {});
                    });
                } else {
                    const resultType = (action === 'followUp') ? 'followUp' : (data.action || action);
                    chrome.tabs.sendMessage(tabId, { action: "showResult", resultType, data, position }).catch(() => {});
                }
            }, delay);
        } catch (err) {
            console.error("BG BYOK Error:", err);
            chrome.tabs.sendMessage(tabId, {
                action: "showResult",
                resultType: "error",
                data: { error: `Gemini BYOK Error: ${err.message}` },
                position
            }).catch(() => {});
        }
        return;
    }

    // Hosted Backend Path
    chrome.tabs.get(tabId, (tab) => {
        const pageContext = {
            url: tab ? tab.url : "",
            title: tab ? tab.title : ""
        };

        fetchWithTimeout(BACKEND_ANALYZE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action,
                text: textToAnalyze,
                targetLanguage,
                followUpPrompt,
                persona: finalPersona,
                licenseKey: isPremium ? userLicenseKey : null,
                userId,
                pageContext,
                useKnowledgeBase: (action === 'reply')
            })
        }, 25000, 1)
            .then(response => {
                if (!response.ok) {
                    if (response.status === 402 || response.status === 403) {
                        return response.json().then(errData => {
                            if (response.status === 403) {
                                chrome.storage.sync.set({ isPremium: false, licenseTier: 'free' });
                            }
                            throw new Error(errData.details || "Daily limit reached.");
                        });
                    }
                    return response.text().then(text => { throw new Error(`Service Error (${response.status}) ${text.substring(0, 100)}`); });
                }
                return response;
            })
            .then(response => {
                const isStreamingAction = (action === 'search' || action === 'followUp') && response.headers.get("Content-Type")?.includes("application/jsonl");

                if (isStreamingAction) {
                    const reader = response.body.getReader();
                    const decoder = new TextDecoder();
                    let buffer = "";

                    function processStream() {
                        reader.read().then(({ done, value }) => {
                            if (done) {
                                if (buffer.trim()) {
                                    try {
                                        handleStreamObject(tabId, JSON.parse(buffer.trim()), position, action);
                                    } catch (e) {}
                                }
                                return;
                            }
                            buffer += decoder.decode(value, { stream: true });
                            const lines = buffer.split('\n');
                            buffer = lines.pop();

                            lines.forEach(line => {
                                if (line.trim()) {
                                    try {
                                        handleStreamObject(tabId, JSON.parse(line), position, action);
                                    } catch (e) {}
                                }
                            });
                            processStream();
                        }).catch(streamError => {
                            handleStreamObject(tabId, { type: 'error', payload: { message: 'Stream reading error', details: streamError.message } }, position, action);
                        });
                    }
                    processStream();
                } else {
                    return response.json().then(data => {
                        if (!data || !data.action) throw new Error("Invalid response format from analysis service.");
                        const delay = Math.max(0, MIN_ANIMATION_TIME - (Date.now() - startTime));
                        setTimeout(() => {
                            if (data.action === 'rewrite' && data.rewrittenText) {
                                chrome.tabs.sendMessage(tabId, {
                                    action: "replaceSelection",
                                    text: data.rewrittenText
                                }).catch(() => {
                                    chrome.tabs.sendMessage(tabId, { action: "showResult", resultType: "rewrite", data, position }).catch(() => {});
                                });
                            } else {
                                const resultType = (action === 'followUp') ? 'followUp' : (data.action || action);
                                chrome.tabs.sendMessage(tabId, { action: "showResult", resultType, data, position }).catch(() => {});
                            }
                        }, delay);
                    });
                }
            })
            .catch(error => {
                chrome.tabs.sendMessage(tabId, {
                    action: "showResult",
                    resultType: "error",
                    data: { error: `${error.message || 'Unknown backend error.'}` },
                    position
                }).catch(() => {});
            });
    });
}

// --- Helper to Handle Stream Objects ---
function handleStreamObject(tabId, streamObject, position, originalAction) {
    const messagePayload = { position, data: streamObject.payload };

    switch (streamObject.type) {
        case 'metadata':
            messagePayload.action = "initializeStreamPanel";
            messagePayload.data = { action: streamObject.action || originalAction };
            break;
        case 'chunk':
            messagePayload.action = "appendResultChunk";
            break;
        case 'citations':
            messagePayload.action = "displayCitations";
            messagePayload.data = { citations: streamObject.payload };
            break;
        case 'streamEnd':
            messagePayload.action = "finalizeStreamPanel";
            messagePayload.originalAction = originalAction;
            messagePayload.data = { fullTextForCopy: streamObject.fullTextForCopy };
            break;
        case 'error':
            messagePayload.action = "showResult";
            messagePayload.resultType = "error";
            messagePayload.data = { error: streamObject.payload.message, details: streamObject.payload.details };
            break;
        default:
            return;
    }
    chrome.tabs.sendMessage(tabId, messagePayload).catch(() => {});
}

// --- Main Message Listener ---
chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
    if (request.action === "sendToNotion") {
        chrome.storage.sync.get(['notionApiKey', 'notionPageId'], (data) => {
            if (chrome.runtime.lastError) {
                sendResponse({ success: false, error: "Error retrieving Notion keys." });
                return;
            }
            const { notionApiKey, notionPageId } = data;
            if (!notionApiKey || !notionPageId) {
                sendResponse({
                    success: false,
                    error: !notionApiKey
                        ? "Missing Notion API Key. Please set it in the extension options page."
                        : "Missing Notion Page ID. Please set it in the extension options page."
                });
                return;
            }

            const url = `${NOTION_API_URL_BASE}${notionPageId}/children`;
            fetchWithTimeout(url, {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${notionApiKey}`,
                    'Content-Type': 'application/json',
                    'Notion-Version': NOTION_VERSION
                },
                body: JSON.stringify({ children: request.blocks })
            }, 20000, 1)
                .then(response => {
                    if (!response.ok) {
                        return response.json().then(err => {
                            throw new Error(err.message || `Notion API Error (${response.status})`);
                        });
                    }
                    return response.json();
                })
                .then(() => {
                    const pageUrl = `https://www.notion.so/${notionPageId.replace(/-/g, '')}`;
                    sendResponse({ success: true, url: pageUrl });
                })
                .catch(error => {
                    sendResponse({ success: false, error: error.message || "Failed to send to Notion." });
                });
        });
        return true;
    }

    if (request.message === "updateState" || request.message === "updateAnimationSetting" || request.message === "updateMagicPointerSetting" || request.message === "updateGhostWriterSetting") {
        chrome.tabs.query({}, (tabs) => {
            tabs.forEach(tab => {
                if (tab.id) chrome.tabs.sendMessage(tab.id, request).catch(() => {});
            });
        });
        return false;
    }

    if (request.action === "verifyLicenseKey") {
        const key = (request.licenseKey || "").trim();
        verifyLicenseWithServer(key)
            .then(result => sendResponse(result))
            .catch(error => sendResponse({ success: false, message: error?.message || "Verify failed" }));
        return true;
    }

    if (request.action === "resendLicense") {
        const email = (request.email || "").trim();
        fetchWithTimeout(BACKEND_RESEND_LICENSE_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email })
        }, 20000, 0)
            .then(async res => {
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    sendResponse({ success: false, message: data.message || data.error || `Error (${res.status})` });
                    return;
                }
                sendResponse({ success: true, message: data.message || "If an active license exists for this email, we have sent your key and 1-click activation link." });
            })
            .catch(err => sendResponse({ success: false, message: err.message || "Network error." }));
        return true;
    }

    if (request.action === "createCheckoutSession") {
        const plan = request.plan || "byok";
        const quantity = request.quantity ? Number(request.quantity) : undefined;
        fetchWithTimeout(BACKEND_CHECKOUT_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(quantity ? { plan, quantity } : { plan })
        }, 20000, 1)
            .then(async res => {
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.url) {
                    sendResponse({ success: false, error: data.error || data.message || `Checkout error (${res.status})` });
                    return;
                }
                sendResponse({ success: true, url: data.url });
            })
            .catch(err => sendResponse({ success: false, error: err.message || "Network error." }));
        return true;
    }

    if (request.action === "openBillingPortal") {
        chrome.storage.sync.get(["licenseKey"], (settings) => {
            const licenseKey = settings.licenseKey || "";
            if (!licenseKey) {
                sendResponse({ success: true, url: "https://billing.stripe.com/p/login/7sIdUUabQ2n79y0cMM" });
                return;
            }
            fetchWithTimeout(BACKEND_PORTAL_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ licenseKey })
            }, 20000, 1)
                .then(async res => {
                    const data = await res.json().catch(() => ({}));
                    sendResponse({ success: true, url: data.url || "https://billing.stripe.com/p/login/7sIdUUabQ2n79y0cMM" });
                })
                .catch(() => sendResponse({ success: true, url: "https://billing.stripe.com/p/login/7sIdUUabQ2n79y0cMM" }));
        });
        return true;
    }

    if (request.action === "summarizePage") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (!chrome.runtime.lastError && tabs && tabs[0]?.id) {
                triggerPageSummary(tabs[0].id, { type: "pageAction" });
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: "No active tab." });
            }
        });
        return true;
    }

    if (request.action === "analyzeCustomText") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (chrome.runtime.lastError || !tabs || !tabs[0]?.id) {
                sendResponse({ success: false, error: "Could not find active tab." });
                return;
            }
            performAnalysisAction(tabs[0].id, request.text, request.analysisType, { type: "popupAction" }, {
                targetLanguage: request.targetLanguage,
                persona: request.persona || "default"
            });
            sendResponse({ success: true });
        });
        return true;
    }

    if (request.action === "translateExistingText") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (chrome.runtime.lastError || !tabs || !tabs[0]?.id) return;
            chrome.storage.sync.get("userPersona", (data) => {
                performAnalysisAction(tabs[0].id, request.textToTranslate, "translate", { type: "panelAction" }, {
                    targetLanguage: request.targetLanguage,
                    persona: data.userPersona || "default"
                });
            });
        });
        return false;
    }

    if (request.action === "summarizeExistingText") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (chrome.runtime.lastError || !tabs || !tabs[0]?.id) return;
            chrome.storage.sync.get("userPersona", (data) => {
                performAnalysisAction(tabs[0].id, request.textToSummarize, "summarize", { type: "panelAction" }, {
                    targetLanguage: request.targetLanguage || "auto",
                    persona: data.userPersona || "default"
                });
            });
        });
        return false;
    }

    if (request.action === "performFollowUp") {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (chrome.runtime.lastError || !tabs || !tabs[0]?.id) return;
            chrome.storage.sync.get("userPersona", (data) => {
                performAnalysisAction(tabs[0].id, request.context, "followUp", { type: "panelAction" }, {
                    targetLanguage: request.targetLanguage || "auto",
                    followUpPrompt: request.prompt,
                    persona: data.userPersona || "default"
                });
            });
        });
        return false;
    }

    if (request.action === "performGhostAction") {
        loadCombinedSettings().then(async (settings) => {
            if (settings.error) {
                sendResponse({ success: false, error: "Error loading settings." });
                return;
            }
            const { isPremium, licenseTier, licenseKey: userLicenseKey, userPersona, userVoiceStyle, geminiApiKey, byokModel } = settings;
            let userId = settings.userId;
            if (!userId) {
                userId = crypto.randomUUID();
                chrome.storage.sync.set({ userId });
            }

            const isVoiceAnalysisPreview = !!(request.prompt && request.prompt.includes("Analyze the writing style"));

            if (!isVoiceAnalysisPreview && licenseTier === "byok" && !geminiApiKey) {
                sendResponse({ success: false, error: "BYOK setup required: Paste your Google Gemini API key in Noos.AI Options." });
                return;
            }

            // Allow Voice DNA preview prompt on Free tier; gate actual voice cloning activation to paid tiers
            const finalPersona = isVoiceAnalysisPreview
                ? "default"
                : resolvePersonaInstruction(userPersona, userVoiceStyle, isPremium);

            // Direct Browser BYOK Path
            if (isPremium && geminiApiKey) {
                try {
                    const out = await runByokAnalysis({
                        apiKey: geminiApiKey,
                        model: byokModel,
                        action: "rewrite",
                        text: request.text,
                        targetLanguage: "auto",
                        followUpPrompt: request.prompt,
                        persona: finalPersona
                    });
                    sendResponse({ success: true, rewrittenText: out.rewrittenText });
                } catch (err) {
                    sendResponse({ success: false, error: `Gemini BYOK Error: ${err.message}` });
                }
                return;
            }

            // Hosted Backend Path
            const payload = {
                action: "rewrite",
                text: request.text,
                targetLanguage: "auto",
                followUpPrompt: request.prompt,
                persona: finalPersona,
                licenseKey: isPremium ? userLicenseKey : null,
                userId,
                pageContext: { url: "ghost-input", title: "Ghost Input" }
            };

            fetchWithTimeout(BACKEND_ANALYZE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }, 25000, 1)
                .then(async response => {
                    const data = await response.json().catch(() => ({}));
                    if (response.status === 403) {
                        chrome.storage.sync.set({ isPremium: false, licenseTier: 'free' });
                    }
                    if (!response.ok || data.error) {
                        sendResponse({ success: false, error: data.details || data.error || `Error (${response.status})` });
                    } else {
                        sendResponse({ success: true, rewrittenText: data.rewrittenText || data.result });
                    }
                })
                .catch(error => sendResponse({ success: false, error: error.message }));
        });
        return true;
    }

    if (request.action === "openLLM") {
        const urls = {
            chatgpt: 'https://chatgpt.com',
            claude: 'https://claude.ai/new',
            gemini: 'https://gemini.google.com/app',
            docs: 'https://docs.new'
        };
        const targetUrl = urls[request.target];
        if (targetUrl) {
            chrome.tabs.create({ url: targetUrl });
        }
        return false;
    }

    if (request.action === "magicPointerCapture") {
        chrome.tabs.captureVisibleTab(null, { format: "png" }, (dataUrl) => {
            if (chrome.runtime.lastError) {
                chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", error: chrome.runtime.lastError.message }).catch(() => {});
                return;
            }
            chrome.tabs.sendMessage(sender.tab.id, {
                action: "magicPointerCaptureData",
                dataUrl,
                coords: request.coords,
                context: request.context,
                customRect: request.customRect,
                viewport: request.viewport,
                customPrompt: request.customPrompt
            }).catch(() => {});
        });
        return true;
    }

    if (request.action === "magicPointerPayload") {
        loadCombinedSettings().then(async (settings) => {
            if (settings.error) {
                chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", error: "Error loading settings." }).catch(() => {});
                return;
            }
            const { isPremium, licenseTier, licenseKey: userLicenseKey, userPersona, geminiApiKey, byokModel } = settings;
            let userId = settings.userId;
            if (!userId) {
                userId = crypto.randomUUID();
                chrome.storage.sync.set({ userId });
            }

            if (licenseTier === "byok" && !geminiApiKey) {
                chrome.tabs.sendMessage(sender.tab.id, {
                    action: "magicPointerResponse",
                    error: "BYOK setup required: Paste your Google Gemini API key in Noos.AI Options."
                }).catch(() => {});
                return;
            }

            // Direct Browser BYOK Path
            if (isPremium && geminiApiKey) {
                try {
                    const out = await runByokAnalysis({
                        apiKey: geminiApiKey,
                        model: byokModel,
                        action: "magicPointer",
                        text: `User clicked at X:${request.coords.x}, Y:${request.coords.y}. DOM Context:\n${request.context}`,
                        imageData: request.imageData,
                        persona: resolvePersonaInstruction(userPersona, null, false),
                        customPrompt: request.customPrompt || null,
                        isSelection: !!request.isSelection
                    });
                    chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", result: out }).catch(() => {});
                } catch (err) {
                    chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", error: `Gemini BYOK Error: ${err.message}` }).catch(() => {});
                }
                return;
            }

            // Hosted Backend Path
            const payload = {
                action: "magicPointer",
                text: `User clicked at X:${request.coords.x}, Y:${request.coords.y}. DOM Context:\n${request.context}`,
                imageData: request.imageData,
                persona: userPersona || "default",
                licenseKey: isPremium ? userLicenseKey : null,
                userId,
                pageContext: { url: sender.tab?.url || "", title: sender.tab?.title || "" },
                customPrompt: request.customPrompt || null,
                isSelection: !!request.isSelection
            };

            fetchWithTimeout(BACKEND_ANALYZE_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }, 25000, 1)
                .then(async res => {
                    const data = await res.json().catch(() => ({}));
                    if (res.status === 403) {
                        chrome.storage.sync.set({ isPremium: false, licenseTier: 'free' });
                    }
                    if (!res.ok || data.error) {
                        chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", error: data.details || data.error || `Server Error (${res.status})` }).catch(() => {});
                    } else {
                        chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", result: data }).catch(() => {});
                    }
                })
                .catch(err => {
                    chrome.tabs.sendMessage(sender.tab.id, { action: "magicPointerResponse", error: err.message }).catch(() => {});
                });
        });
        return true;
    }

    if (request.action === "getQuotaStatus") {
        chrome.storage.sync.get(["isPremium", "licenseTier", "licenseKey", "userId"], (settings) => {
            let userId = settings.userId;
            if (!userId) {
                userId = crypto.randomUUID();
                chrome.storage.sync.set({ userId });
            }
            const isPremium = settings.isPremium === true;
            const localTier = settings.licenseTier || (isPremium ? "pro" : "free");
            const licenseKey = isPremium ? (settings.licenseKey || "") : "";
            const url = `${BACKEND_QUOTA_URL}?userId=${encodeURIComponent(userId)}${licenseKey ? `&licenseKey=${encodeURIComponent(licenseKey)}` : ""}`;

            fetchWithTimeout(url, { method: "GET" }, 15000, 1)
                .then(res => res.json())
                .then(data => {
                    const tier = data.tier || localTier;
                    sendResponse({
                        success: true,
                        tier,
                        isByok: !!data.isByok || tier === "byok",
                        limits: data.limits || { studioActions: 10, magicPointer: 10 },
                        usage: data.usage || { studioActions: 0, magicPointer: 0 },
                        remaining: data.remaining || { studioActions: 10, magicPointer: 10 }
                    });
                })
                .catch(() => {
                    sendResponse({
                        success: false,
                        tier: localTier,
                        isByok: localTier === "byok",
                        limits: { studioActions: 10, magicPointer: 10 },
                        usage: { studioActions: 0, magicPointer: 0 },
                        remaining: { studioActions: 10, magicPointer: 10 }
                    });
                });
        });
        return true;
    }

    if (request.action === "createShareReport") {
        chrome.storage.sync.get(["userId"], (settings) => {
            const userId = settings.userId || "anonymous";
            fetchWithTimeout(BACKEND_REPORT_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reportData: request.reportData, userId })
            }, 20000, 1)
                .then(res => res.json())
                .then(data => {
                    if (data && data.success && data.reportId) {
                        sendResponse({
                            success: true,
                            reportId: data.reportId,
                            publicUrl: `https://noosai.co.uk/app/report.html?id=${data.reportId}`
                        });
                    } else {
                        sendResponse({ success: false, error: data.error || "Could not create shareable report." });
                    }
                })
                .catch(err => sendResponse({ success: false, error: err.message || "Network error creating share link." }));
        });
        return true;
    }

    if (request.action === "syncCloudSettings") {
        chrome.storage.sync.get(["userId", "licenseKey", "isPremium", "notionApiKey", "notionPageId"], (settings) => {
            if (!settings.isPremium || !settings.licenseKey) {
                sendResponse({ success: false, skipped: true, reason: "Cloud sync requires an active paid license." });
                return;
            }
            fetchWithTimeout(BACKEND_USER_CONFIG_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    userId: settings.userId,
                    licenseKey: settings.licenseKey,
                    config: {
                        notionApiKey: request.notionApiKey !== undefined ? request.notionApiKey : (settings.notionApiKey || ""),
                        notionPageId: request.notionPageId !== undefined ? request.notionPageId : (settings.notionPageId || "")
                    }
                })
            }, 20000, 1)
                .then(res => res.json())
                .then(data => sendResponse({ success: !!data.success, data }))
                .catch(err => sendResponse({ success: false, error: err.message }));
        });
        return true;
    }

    if (request.action === "openOptionsPage") {
        chrome.runtime.openOptionsPage();
        sendResponse({ success: true });
        return false;
    }

    return false;
});

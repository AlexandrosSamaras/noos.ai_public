// popup.js - v3.1 - Added Persona Selector

document.addEventListener("DOMContentLoaded", () => {
  // --- Get Elements ---
  const upgradeButton = document.getElementById("upgradeButton");
  const toggleSwitch = document.getElementById("toggleSwitch");
  const tierInfo = document.getElementById("tierInfo");
  const usageCounter = document.getElementById("usageCounter");
  const licenseSection = document.getElementById("licenseSection");
  const licenseKeyInput = document.getElementById("licenseKeyInput");
  const verifyLicenseButton = document.getElementById("verifyLicenseButton");
  const licenseStatus = document.getElementById("licenseStatus");
  const customAnalysisText = document.getElementById("customAnalysisText");
  const outputLanguageSelect = document.getElementById("outputLanguageSelect");
  const personaSelect = document.getElementById("personaSelect"); // [NEW] Get Persona Dropdown
  const summarizePageButton = document.getElementById("summarizePageButton"); // [NEW] Get Page Summary Button
  const launchLiveHudButton = document.getElementById("launchLiveHudButton"); // [NEW] In-Call Live HUD Button
  const analyzeSentimentCustom = document.getElementById("analyzeSentimentCustom");
  const analyzeSummaryCustom = document.getElementById("analyzeSummaryCustom");
  const analyzeKeywordsCustom = document.getElementById("analyzeKeywordsCustom");
  const analyzeTranslateCustom = document.getElementById("analyzeTranslateCustom");
  const analyzeExplainCustom = document.getElementById("analyzeExplainCustom");
  const analyzeSimplifyCustom = document.getElementById("analyzeSimplifyCustom");
  const analyzeSearchCustom = document.getElementById("analyzeSearchCustom");
  const customAnalysisStatus = document.getElementById("customAnalysisStatus");

  const appName = chrome.runtime.getManifest().name;
  let statusLabel = document.getElementById("statusLabel"); // [UPDATED] Try to get if exists


  const linksContainer = document.createElement('div');

  // --- State ---
  let isPremium = false;
  let currentTier = 'free';

  // --- Helper Functions ---

  function updateStatusLabel(isEnabled) {
    if (statusLabel) statusLabel.textContent = isEnabled ? "On" : "Off";
  }

  function refreshQuotaMeter() {
    const quotaMeterBox = document.getElementById("quotaMeterBox");
    const quotaMeterLabel = document.getElementById("quotaMeterLabel");
    const quotaMeterCount = document.getElementById("quotaMeterCount");
    const quotaProgressFill = document.getElementById("quotaProgressFill");
    const proValueTeaser = document.getElementById("proValueTeaser");

    sendMessageToBackground({ action: "getQuotaStatus" }, (res) => {
      if (!res) return;
      if (res.revoked) {
        isPremium = false;
        currentTier = 'free';
        updateTierInfo(false);
        return;
      }
      if (!res.limits) return;
      const tier = res.tier || currentTier;
      if (tier === "byok" || res.isByok) {
        if (usageCounter) {
          usageCounter.textContent = "BYOK Solo · Direct Gemini API";
          usageCounter.style.display = "block";
          usageCounter.style.color = "var(--primary-cyan)";
        }
        if (quotaMeterBox) quotaMeterBox.style.display = "flex";
        if (quotaMeterLabel) quotaMeterLabel.textContent = "BYOK Solo Engine";
        if (quotaMeterCount) {
          quotaMeterCount.textContent = "Direct Gemini API";
          quotaMeterCount.style.color = "var(--primary-cyan)";
        }
        if (quotaProgressFill) quotaProgressFill.style.width = "100%";
        if (proValueTeaser) {
          proValueTeaser.style.display = "block";
          proValueTeaser.textContent = "Direct Gemini API calls from your browser · Google limits & terms apply";
        }
        return;
      }
      if (tier === "pro" || tier === "verifier_pro" || tier === "studio_team" || isPremium) {
        const tierName = tier === 'studio_team' ? 'Studio Team' : tier === 'verifier_pro' ? 'Verifier Pro' : 'Pro';
        const cap = res.limits.studioActions || 1000;
        const used = res.usage ? (res.usage.studioActions || 0) : 0;
        const remStudio = Math.max(0, cap - used);
        const remVision = res.remaining ? (res.remaining.magicPointer ?? 0) : 0;
        const remSearch = res.remaining ? (res.remaining.searchActions ?? 0) : 0;
        const remVerify = res.remaining ? (res.remaining.verifyActions ?? 0) : 0;
        const pct = Math.min(100, Math.round((used / cap) * 100));

        if (usageCounter) {
          usageCounter.textContent = `${tierName} · ${used}/${cap} mo`;
          usageCounter.style.display = "block";
          usageCounter.style.color = "var(--primary-cyan)";
        }
        if (quotaMeterBox) quotaMeterBox.style.display = "flex";
        if (quotaMeterLabel) quotaMeterLabel.textContent = `${tierName} Monthly Quota`;
        if (quotaMeterCount) {
          quotaMeterCount.textContent = `${remStudio} Studio left`;
          quotaMeterCount.style.color = pct >= 85 ? "#f59e0b" : "var(--primary-cyan)";
        }
        if (quotaProgressFill) {
          quotaProgressFill.style.width = `${pct}%`;
          quotaProgressFill.classList.toggle("warning", pct >= 85);
        }
        if (proValueTeaser) {
          proValueTeaser.style.display = "block";
          proValueTeaser.textContent = `Left this month: ${remVision} Vision · ${remVerify} Verify · ${remSearch} Search`;
        }
        return;
      }

      const limit = res.limits.studioActions || 10;
      const used = res.usage ? (res.usage.studioActions || 0) : 0;
      const remaining = Math.max(0, limit - used);
      const pct = Math.min(100, Math.round((used / limit) * 100));

      if (usageCounter) {
        usageCounter.textContent = `Free Actions: ${used}/${limit} used today`;
        usageCounter.style.display = "block";
      }
      if (quotaMeterBox) quotaMeterBox.style.display = "flex";
      if (quotaMeterLabel) quotaMeterLabel.textContent = "Free Daily Actions";
      if (quotaMeterCount) {
        quotaMeterCount.textContent = remaining === 0 ? "0 left — Limit Reached" : `${remaining} / ${limit} left today`;
        quotaMeterCount.style.color = remaining <= 2 ? "#f59e0b" : "var(--primary-cyan)";
      }
      if (quotaProgressFill) {
        quotaProgressFill.style.width = `${pct}%`;
        if (remaining <= 3) {
          quotaProgressFill.classList.add("warning");
        } else {
          quotaProgressFill.classList.remove("warning");
        }
      }
      if (proValueTeaser) {
        proValueTeaser.style.display = "block";
      }
    });
  }

  function updateTierInfo(premiumStatus) {
    isPremium = premiumStatus;
    const premiumStatusTopBarElement = document.getElementById('premiumStatusTopBar');
    const revenueSection = document.getElementById('revenueSection');

    if (premiumStatus) {
      if (tierInfo) tierInfo.textContent = currentTier === 'byok' ? "BYOK Solo" : "Premium Tier";
      if (usageCounter) {
        usageCounter.textContent = currentTier === 'byok'
          ? "BYOK Solo · Direct Gemini API"
          : "Pro Plan Active";
        usageCounter.style.display = 'block';
        usageCounter.style.color = 'var(--primary-cyan)';
      }
      refreshQuotaMeter();
      if (upgradeButton) upgradeButton.style.display = 'none';
      if (licenseSection) licenseSection.style.display = 'none';
      if (revenueSection) revenueSection.style.display = 'flex';
      
      if (tierInfo) {
        tierInfo.style.display = 'none';
        tierInfo.style.marginBottom = '0';
      }
      if (usageCounter) {
        usageCounter.style.marginBottom = '0';
      }
      if (premiumStatusTopBarElement) {
        premiumStatusTopBarElement.textContent = currentTier === 'byok' ? 'BYOK' : currentTier === 'studio_team' ? 'Team' : currentTier === 'verifier_pro' ? 'Verifier' : 'Pro';
        premiumStatusTopBarElement.style.display = 'inline-block';
      }
    } else {
      if (tierInfo) {
        tierInfo.textContent = "Free Tier (10 Actions/Day)";
        tierInfo.style.display = 'block';
        tierInfo.style.marginBottom = '';
      }
      if (usageCounter) {
        usageCounter.style.display = 'block';
        usageCounter.style.color = 'var(--text-dim)';
      }
      if (upgradeButton) {
        upgradeButton.style.display = 'block';
      }
      if (licenseSection) {
        licenseSection.style.display = 'flex';
      }
      if (revenueSection) {
        revenueSection.style.display = 'flex';
      }
      if (premiumStatusTopBarElement) {
        premiumStatusTopBarElement.style.display = 'none';
      }
      refreshQuotaMeter();
    }

    const versionEl = document.getElementById('extensionVersion');
    if (versionEl) {
      const ver = chrome.runtime?.getManifest?.()?.version || '3.4.0';
      const label = currentTier === 'byok' ? 'BYOK' : (premiumStatus ? 'Pro' : 'Free');
      versionEl.textContent = `v${ver} ${label}`;
    }
  }

  function updatePopupUIEnabledState(isEnabled) {
    const elementsToControl = [
      upgradeButton,
      licenseKeyInput,
      verifyLicenseButton,
      customAnalysisText,
      outputLanguageSelect,
      personaSelect, // [NEW] Add to list
      summarizePageButton, // [NEW] Add to list
      launchLiveHudButton,
      analyzeSentimentCustom,
      analyzeSummaryCustom,
      analyzeKeywordsCustom,
      analyzeTranslateCustom,
      analyzeExplainCustom,
      analyzeSimplifyCustom,
      analyzeSearchCustom
    ];
    const containersToControl = [licenseSection];

    elementsToControl.forEach(el => {
      if (el) {
        el.disabled = !isEnabled;
        el.style.cursor = isEnabled ? 'pointer' : 'not-allowed';
      }
    });

    containersToControl.forEach(el => {
      if (el) { isEnabled ? el.classList.remove('disabled-styling') : el.classList.add('disabled-styling'); }
    });

    document.querySelectorAll('.disabled-styling .toggle-label-small, .disabled-styling .setting-label')
      .forEach(label => { if (label) label.style.opacity = '0.6'; });
    document.querySelectorAll(':not(.disabled-styling) .toggle-label-small, :not(.disabled-styling) .setting-label')
      .forEach(label => { if (label) label.style.opacity = '1'; });

    if (customAnalysisStatus) {
      customAnalysisStatus.textContent = '';
    }
  }

  function sendMessageToBackground(message, callback) {
    console.log("Popup: Sending message:", message);
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        console.error(`Popup: Msg Err (${message.action || message.message}):`, chrome.runtime.lastError.message);
        if (callback) callback({ success: false, error: chrome.runtime.lastError.message });
      } else {
        console.log("Popup: Received response:", response);
        if (callback) callback(response);
      }
    });
  }

  function displayAnimatedLoading(element, text) {
    if (!element) return;
    element.innerHTML = '';
    element.style.color = 'var(--primary-neon-blue)';
    for (let i = 0; i < text.length; i++) {
      const charSpan = document.createElement('span');
      charSpan.textContent = text[i];
      charSpan.classList.add('glowing-letter');
      charSpan.style.animationDelay = `${i * 0.1}s`;
      element.appendChild(charSpan);
    }
  }

  // [REMOVED] Legacy Injections Purged


  // --- Load all settings on popup open ---
  chrome.storage.sync.get(
    ["extensionEnabled", "isPremium", "licenseTier", "licenseKey", "licenseInvalid", "userPersona", "customPersonas"], // [MODIFIED] Get custom personas
    (data) => {
      // createTopBar(); // [REMOVED] Using static HTML

      if (chrome.runtime.lastError) {
        console.error("Popup: Load settings err:", chrome.runtime.lastError);
        if (tierInfo) tierInfo.textContent = "Error loading";
        return;
      }
      const isEnabled = data.extensionEnabled !== false;

      if (toggleSwitch) {
        toggleSwitch.checked = isEnabled;
        toggleSwitch.addEventListener("change", handleToggleChange);
      }
      updateStatusLabel(isEnabled);

      isPremium = data.isPremium === true;
      currentTier = data.licenseTier || (isPremium ? 'pro' : 'free');
      updateTierInfo(isPremium);

      // Auto-heal: If user has a licenseKey saved that wasn't marked invalid, verify and restore
      if (!isPremium && data.licenseKey && !data.licenseInvalid) {
        console.log("Popup: License key detected without active premium flag. Attempting auto-restore...");
        sendMessageToBackground({ action: "verifyLicenseKey", licenseKey: data.licenseKey }, (response) => {
          if (response?.success && response?.isPremium) {
            const tier = response.tier || 'pro';
            chrome.storage.sync.set({ isPremium: true, licenseTier: tier, licenseInvalid: false, lastVerifiedAt: Date.now() });
            isPremium = true;
            currentTier = tier;
            updateTierInfo(true);
            console.log("Popup: Premium auto-restored successfully.");
          } else if (response && !response.networkError) {
            chrome.storage.sync.set({ isPremium: false, licenseTier: 'free', licenseInvalid: true });
          }
        });
      }

      // --- [MODIFIED] Persona Dropdown Population ---
      if (personaSelect) {
        // 1. Clear existing options (except defaults if they were hardcoded, but they are in HTML)
        // Let's clear all and rebuild for consistency.
        personaSelect.innerHTML = `
          <option value="default">Default</option>
          <option value="sales_rep">Sales Rep</option>
          <option value="marketer">Marketer</option>
          <option value="student">Student</option>
          <option value="developer">Developer</option>
        `;

        // 2. Add custom personas
        const customPersonas = data.customPersonas || [];
        if (customPersonas.length > 0) {
          const optGroup = document.createElement('optgroup');
          optGroup.label = 'My Personas';
          customPersonas.forEach(p => {
            const option = document.createElement('option');
            // The value will be the custom prompt itself
            option.value = p.prompt;
            option.textContent = p.name;
            optGroup.appendChild(option);
          });
          personaSelect.appendChild(optGroup);
        }

        // 3. Set the selected value
        if (data.userPersona) {
          personaSelect.value = data.userPersona;
        }

        // 4. Add listener to save persona on change
        personaSelect.addEventListener("change", (e) => {
          const newPersona = e.target.value;
          console.log(`Popup: Persona changed to ${newPersona}. Saving...`);
          chrome.storage.sync.set({ userPersona: newPersona });
        });
      }

      // createTopBar();
      // createExternalLinks();
      // displayVersionNumber();
      
      // Ensure UI state matches toggle
      if (toggleSwitch) {
        updatePopupUIEnabledState(toggleSwitch.checked);
      }
    }
  );

  // --- Event Listeners ---

  function handleToggleChange() {
    const isEnabled = toggleSwitch.checked;
    updateStatusLabel(isEnabled);
    chrome.storage.sync.set({ extensionEnabled: isEnabled }, () => { if (chrome.runtime.lastError) console.error("Popup: Err save toggle:", chrome.runtime.lastError); });
    sendMessageToBackground({ message: "updateState", enabled: isEnabled });
    updatePopupUIEnabledState(isEnabled);
  }

  if (upgradeButton) {
    upgradeButton.addEventListener("click", () => {
      if (toggleSwitch && toggleSwitch.checked) {
        const origText = upgradeButton.textContent;
        upgradeButton.disabled = true;
        upgradeButton.textContent = "Opening Stripe Checkout...";
        sendMessageToBackground({ action: "createCheckoutSession", plan: "pro_annual" }, (res) => {
          upgradeButton.disabled = false;
          upgradeButton.textContent = origText;
          if (res && res.success && res.url) {
            chrome.tabs.create({ url: res.url });
          } else {
            chrome.tabs.create({ url: "https://noosai.co.uk/#pricing" });
          }
        });
      }
    });
  }

  if (verifyLicenseButton) {
    verifyLicenseButton.addEventListener("click", () => {
      if (toggleSwitch && !toggleSwitch.checked) {
        if (licenseStatus) {
          licenseStatus.textContent = "Enable extension first.";
          licenseStatus.style.color = 'orange';
          setTimeout(() => { if (licenseStatus) licenseStatus.textContent = ''; licenseStatus.style.color = 'var(--primary-neon-blue)'; }, 2500);
        }
        return;
      }
      const key = licenseKeyInput ? licenseKeyInput.value.trim() : '';
      if (!key) {
        if (licenseStatus) {
          licenseStatus.textContent = "Please enter a key.";
          licenseStatus.style.color = 'red';
        }
        setTimeout(() => { if (licenseStatus) { licenseStatus.textContent = ''; licenseStatus.style.color = 'var(--primary-neon-blue)'; } }, 2000);
        return;
      }
      if (licenseStatus) {
        licenseStatus.textContent = "Verifying...";
        licenseStatus.style.color = '#aaa';
      }
      sendMessageToBackground({ action: "verifyLicenseKey", licenseKey: key }, (response) => {
        if (!licenseStatus) return;
        if (chrome.runtime.lastError) {
          console.error("Popup: Verify Msg Err:", chrome.runtime.lastError);
          licenseStatus.textContent = "Verification error.";
          licenseStatus.style.color = 'red';
        } else if (response?.success && response?.isPremium) {
          const tier = response.tier || 'pro';
          licenseStatus.textContent = tier === 'byok' ? "BYOK Solo Activated!" : "Premium Activated!";
          licenseStatus.style.color = 'var(--primary-neon-blue)';

          chrome.storage.sync.set({ isPremium: true, licenseTier: tier, licenseKey: key, licenseInvalid: false, lastVerifiedAt: Date.now(), useByokKey: tier === 'byok', totalFreeTierUsageCount: 0 }, () => {
            if (chrome.runtime.lastError) {
              console.error("Popup: CRITICAL: Failed to save premium status & license key:", chrome.runtime.lastError);
              licenseStatus.textContent = "Activated, but failed to save. Please retry.";
              licenseStatus.style.color = 'orange';
            } else {
              console.log("Popup: Premium status and license key saved successfully.");
            }

            currentTier = tier;
            updateTierInfo(true);
            if (toggleSwitch) updatePopupUIEnabledState(toggleSwitch.checked);
          });

        } else {
          licenseStatus.textContent = response?.message || "Invalid or inactive key.";
          licenseStatus.style.color = 'red';
        }
        setTimeout(() => { if (licenseStatus && licenseStatus.textContent !== "") { licenseStatus.textContent = ''; licenseStatus.style.color = 'var(--primary-neon-blue)'; } }, 4000);
      });
    });
  } else {
    console.warn("License verify button not found.");
  }

  // --- Custom Text Analysis Button Listeners ---
  function handleCustomAnalysis(analysisType) {
    if (toggleSwitch && !toggleSwitch.checked) {
      if (customAnalysisStatus) { customAnalysisStatus.textContent = "Enable extension first."; customAnalysisStatus.style.color = 'orange'; }
      setTimeout(() => { if (customAnalysisStatus) customAnalysisStatus.textContent = ''; }, 2500);
      return;
    }
    const text = customAnalysisText ? customAnalysisText.value.trim() : "";
    const targetLanguage = outputLanguageSelect ? outputLanguageSelect.value : "auto";

    // [MODIFIED] Get persona. If it's one of the default values, send the value.
    // If it's a custom one, the value *is* the prompt. The backend needs to handle this.
    // The backend already uses the value as the persona instruction if it's not a known key.
    // Let's adjust the server-side logic to handle this. The value sent will be the prompt itself for custom personas.
    const persona = personaSelect ? personaSelect.value : "default";

    if (!text) {
      if (customAnalysisStatus) { customAnalysisStatus.textContent = "Please enter text to analyze."; customAnalysisStatus.style.color = 'red'; }
      setTimeout(() => { if (customAnalysisStatus) customAnalysisStatus.textContent = ''; }, 2000);
      return;
    }

    if (analysisType === 'translate' && targetLanguage === 'auto') {
      if (customAnalysisStatus) { customAnalysisStatus.textContent = "Please select a specific target language for translation."; customAnalysisStatus.style.color = 'orange'; }
      setTimeout(() => { if (customAnalysisStatus) customAnalysisStatus.textContent = ''; }, 3000);
      return;
    }

    displayAnimatedLoading(customAnalysisStatus, "Processing...");

    sendMessageToBackground({
      action: "analyzeCustomText",
      text: text,
      analysisType: analysisType,
      targetLanguage: targetLanguage,
      persona: persona // [NEW] Send persona
    }, (response) => {
      if (customAnalysisStatus) {
        customAnalysisStatus.innerHTML = '';
        customAnalysisStatus.textContent = response?.success ? "Request sent!" : (response?.error || "Error sending request.");
        customAnalysisStatus.style.color = response?.success ? 'var(--primary-neon-blue)' : 'red';

        setTimeout(() => { if (customAnalysisStatus) customAnalysisStatus.textContent = ''; }, 2000);
      }
      if (response?.success) setTimeout(() => window.close(), 250);
    });
  }

  // [NEW] Add listener for the "Summarize Current Page" button
  if (summarizePageButton) {
    summarizePageButton.addEventListener("click", () => {
      console.log("Popup: Summarize Page button clicked.");
      sendMessageToBackground({ action: "summarizePage" }, (response) => {
        // The background script handles showing the panel, so we just close the popup.
        window.close();
      });
    });
  }

  if (launchLiveHudButton) {
    launchLiveHudButton.addEventListener("click", () => {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs && tabs[0];
        const url = activeTab?.url || "";
        if (!activeTab || !activeTab.id || url.startsWith("chrome://") || url.startsWith("edge://") || url.includes("chromewebstore.google.com")) {
          chrome.tabs.create({ url: "https://noosai.co.uk/app/cockpit.html" });
          window.close();
          return;
        }
        chrome.tabs.sendMessage(activeTab.id, { action: "toggleLiveCallHud" }, (resp) => {
          if (chrome.runtime.lastError || !resp?.success) {
            chrome.tabs.create({ url: "https://noosai.co.uk/app/cockpit.html" });
          }
          window.close();
        });
      });
    });
  }


  if (analyzeSentimentCustom) analyzeSentimentCustom.addEventListener("click", () => handleCustomAnalysis("sentiment"));
  if (analyzeSummaryCustom) analyzeSummaryCustom.addEventListener("click", () => handleCustomAnalysis("summarize"));
  if (analyzeKeywordsCustom) analyzeKeywordsCustom.addEventListener("click", () => handleCustomAnalysis("keywords"));
  if (analyzeTranslateCustom) analyzeTranslateCustom.addEventListener("click", () => handleCustomAnalysis("translate"));
  if (analyzeExplainCustom) analyzeExplainCustom.addEventListener("click", () => handleCustomAnalysis("explain"));
  if (analyzeSimplifyCustom) analyzeSimplifyCustom.addEventListener("click", () => handleCustomAnalysis("simplify"));
  if (analyzeSearchCustom) analyzeSearchCustom.addEventListener("click", () => handleCustomAnalysis("search"));

  const openOptionsBtn = document.getElementById('openOptionsBtn');
  if (openOptionsBtn) {
    openOptionsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
    });
  }

  const manageBillingBtn = document.getElementById('manageBillingBtn');
  const billingPortalStatus = document.getElementById('billingPortalStatus');
  const BILLING_PORTAL_ENDPOINT = 'https://sentiment-analyzer-service-872183226779.us-central1.run.app/billing/portal';
  const STRIPE_BILLING_LOGIN_URL = 'https://billing.stripe.com/p/login/dRmfZggqG89y2L83B5f7i00';

  if (manageBillingBtn) {
    manageBillingBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (billingPortalStatus) {
        billingPortalStatus.textContent = '';
        billingPortalStatus.classList.add('hidden');
      }
      const origText = manageBillingBtn.textContent;
      manageBillingBtn.textContent = '...';
      manageBillingBtn.style.pointerEvents = 'none';

      chrome.storage.local.get(['proLicenseKey', 'licenseKey'], (localData) => {
        chrome.storage.sync.get(['licenseKey', 'licenseInvalid'], async (syncData) => {
          const savedKey = (syncData?.licenseKey && !syncData?.licenseInvalid)
            ? String(syncData.licenseKey).trim()
            : (localData?.proLicenseKey || localData?.licenseKey || '').trim();

          if (!savedKey) {
            manageBillingBtn.textContent = origText;
            manageBillingBtn.style.pointerEvents = '';
            chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
            return;
          }

          try {
            const res = await fetch(BILLING_PORTAL_ENDPOINT, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-License-Key': savedKey
              },
              body: JSON.stringify({})
            });
            const data = await res.json().catch(() => ({}));

            if (res.status === 200 && data?.url) {
              chrome.tabs.create({ url: data.url });
            } else if (res.status === 403) {
              if (billingPortalStatus) {
                billingPortalStatus.textContent = '';
                const msgSpan = document.createElement('span');
                msgSpan.textContent = data?.error || data?.details || 'Billing management is restricted to the workspace purchaser email.';
                const loginLink = document.createElement('a');
                loginLink.href = STRIPE_BILLING_LOGIN_URL;
                loginLink.textContent = 'Stripe Billing Login →';
                loginLink.style.display = 'inline-block';
                loginLink.style.marginTop = '4px';
                loginLink.style.color = '#00ffff';
                loginLink.style.fontWeight = '600';
                loginLink.style.textDecoration = 'underline';
                loginLink.addEventListener('click', (ev) => {
                  ev.preventDefault();
                  chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
                });
                billingPortalStatus.appendChild(msgSpan);
                billingPortalStatus.appendChild(document.createElement('br'));
                billingPortalStatus.appendChild(loginLink);
                billingPortalStatus.classList.remove('hidden');
              } else {
                chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
              }
            } else {
              chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
            }
          } catch (_) {
            chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
          } finally {
            manageBillingBtn.textContent = origText;
            manageBillingBtn.style.pointerEvents = '';
          }
        });
      });
    });
  }

});
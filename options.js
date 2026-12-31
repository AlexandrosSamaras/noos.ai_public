// options.js - v3.4.0 - License Activation, Recovery, BYOK Solo & Notion URL Auto-Parser

document.addEventListener('DOMContentLoaded', () => {
  // --- Get Elements ---
  const magicPointerCheckbox = document.getElementById('enableMagicPointerOptions');
  const ghostWriterCheckbox = document.getElementById('enableGhostWriterOptions');
  const liveHudCheckbox = document.getElementById('enableLiveHudOptions');
  const useByokKeyCheckbox = document.getElementById('useByokKeyOptions');
  const notionApiKeyInput = document.getElementById('notionApiKey');
  const notionPageIdInput = document.getElementById('notionPageId');
  const notionPageIdHint = document.getElementById('notionPageIdHint');
  const saveButton = document.getElementById('saveOptionsButton');
  const statusEl = document.getElementById('status');

  // License & Recovery Elements
  const licenseKeyInputOptions = document.getElementById('licenseKeyInputOptions');
  const activateLicenseButtonOptions = document.getElementById('activateLicenseButtonOptions');
  const licenseStatusOptions = document.getElementById('licenseStatusOptions');
  const licenseTierTag = document.getElementById('licenseTierTag');
  const resendEmailInput = document.getElementById('resendEmailInput');
  const resendLicenseButton = document.getElementById('resendLicenseButton');
  const resendStatusOptions = document.getElementById('resendStatusOptions');

  // BYOK Elements
  const geminiApiKeyInput = document.getElementById('geminiApiKeyInput');
  const byokModelSelect = document.getElementById('byokModelSelect');
  const saveByokButton = document.getElementById('saveByokButton');
  const clearByokButton = document.getElementById('clearByokButton');
  const buyByokLicenseButton = document.getElementById('buyByokLicenseButton');
  const byokStatusOptions = document.getElementById('byokStatusOptions');
  const byokFreeLockBanner = document.getElementById('byokFreeLockBanner');

  // Persona Manager Elements
  const personasContainer = document.getElementById('customPersonasContainer');
  const addPersonaButton = document.getElementById('addPersonaButton');
  const newPersonaNameInput = document.getElementById('newPersonaName');
  const newPersonaPromptInput = document.getElementById('newPersonaPrompt');
  const personaProUpsell = document.getElementById('personaProUpsell');
  const personaLimitBadge = document.getElementById('personaLimitBadge');

  // Plan Banner Elements
  const optionsPlanBadge = document.getElementById('optionsPlanBadge');
  const optionsPlanTitle = document.getElementById('optionsPlanTitle');
  const optionsPlanDesc = document.getElementById('optionsPlanDesc');
  const optionsUpgradeBtn = document.getElementById('optionsUpgradeBtn');
  const voiceProLockNotice = document.getElementById('voiceProLockNotice');

  // State
  let customPersonas = [];
  let isPremiumUser = false;
  let currentTier = 'free';

  const TIER_LABELS = {
    free: 'FREE PLAN',
    byok: 'BYOK SOLO ACTIVE',
    pro: 'PRO PLAN ACTIVE',
    verifier_pro: 'VERIFIER PRO ACTIVE',
    studio_team: 'STUDIO TEAM ACTIVE'
  };

  // --- Auto-parse Notion 32-hex Page ID from full URL ---
  function extractNotionPageId(raw) {
    const val = (raw || '').trim();
    if (!val) return '';
    const pParamMatch = val.match(/[?&]p=([a-fA-F0-9]{32}|[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})/);
    if (pParamMatch) return pParamMatch[1].replace(/-/g, '').toLowerCase();
    // Match 32 hex chars (taking the last match so workspace/database IDs earlier in URL don't shadow ?p= or final page ID)
    const compactMatches = val.match(/[a-fA-F0-9]{32}/g);
    if (compactMatches && compactMatches.length > 0) return compactMatches[compactMatches.length - 1].toLowerCase();
    const uuidMatches = val.match(/[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}/g);
    if (uuidMatches && uuidMatches.length > 0) return uuidMatches[uuidMatches.length - 1].replace(/-/g, '').toLowerCase();
    return val;
  }

  function updatePlanUI() {
    const badgeLabel = TIER_LABELS[currentTier] || (isPremiumUser ? 'PRO PLAN ACTIVE' : 'FREE PLAN');
    if (licenseTierTag) licenseTierTag.textContent = badgeLabel;

    if (isPremiumUser) {
      if (optionsPlanBadge) {
        optionsPlanBadge.textContent = badgeLabel;
        optionsPlanBadge.classList.add('pro-active');
      }
      if (currentTier === 'byok') {
        if (optionsPlanTitle) optionsPlanTitle.textContent = 'BYOK Solo Active — Direct Gemini API';
        if (optionsPlanDesc) optionsPlanDesc.textContent = 'Browser actions call Google\'s cloud Gemini API directly from your browser using your own API key (stored in chrome.storage.local; Google rate limits and billing apply), with Personal Writing Style & Unlimited Custom Personas (Chrome Sync).';
      } else if (currentTier === 'verifier_pro') {
        if (optionsPlanTitle) optionsPlanTitle.textContent = 'Verifier Pro Plan Active';
        if (optionsPlanDesc) optionsPlanDesc.textContent = '1,000 Studio & Rewrite actions/mo, 200 Vision captures/mo, 2,500 Verify actions/mo, 50 Search Grounding/mo, Personal Writing Style & Chrome Sync active.';
      } else if (currentTier === 'studio_team') {
        if (optionsPlanTitle) optionsPlanTitle.textContent = 'Studio Team Plan Active';
        if (optionsPlanDesc) optionsPlanDesc.textContent = '5,000 Studio & Rewrite actions/mo, 1,000 Vision captures/mo, 5,000 Verify actions/mo, 20 Meeting Assistant sessions/mo, Personal Writing Style & Chrome Sync active.';
      } else {
        if (optionsPlanTitle) optionsPlanTitle.textContent = 'Pro Plan Active';
        if (optionsPlanDesc) optionsPlanDesc.textContent = '1,000 Studio & Rewrite actions/mo, 200 Vision captures/mo, 30 Search Grounding/mo, Personal Writing Style & Chrome Sync active — or optionally enable your own Gemini key below.';
      }
      if (optionsUpgradeBtn) optionsUpgradeBtn.classList.add('hidden');
      if (byokFreeLockBanner) byokFreeLockBanner.classList.add('hidden');
      if (personaLimitBadge) personaLimitBadge.textContent = 'Unlimited · Chrome Sync (Browser Profile)';
      if (personaProUpsell) personaProUpsell.classList.add('hidden');
      if (voiceProLockNotice) voiceProLockNotice.classList.add('hidden');
    } else {
      if (optionsPlanBadge) {
        optionsPlanBadge.textContent = 'FREE PLAN';
        optionsPlanBadge.classList.remove('pro-active');
      }
      if (optionsPlanTitle) optionsPlanTitle.textContent = 'Upgrade for Personal Writing Style, Higher Limits & Notion Sync';
      if (optionsPlanDesc) optionsPlanDesc.textContent = 'You get 10 daily AI actions + 1 custom persona free. Upgrade to Pro Annual — €119.88/yr (€9.99/mo eq.) or Pro Monthly (€12.99/mo) for 1,000 Studio & Rewrite actions/mo and 200 Vision captures/mo — or BYOK Solo (€39 one-time, Direct Gemini API).';
      if (optionsUpgradeBtn) optionsUpgradeBtn.classList.remove('hidden');
      if (byokFreeLockBanner) byokFreeLockBanner.classList.remove('hidden');
      if (personaLimitBadge) personaLimitBadge.textContent = '1 Free / Unlimited Paid · Chrome Sync';
      if (customPersonas.length >= 1 && personaProUpsell) {
        personaProUpsell.classList.remove('hidden');
      }
    }
  }

  // --- Load Settings ---
  function loadSettings() {
    chrome.storage.sync.get(
      ['enableMagicPointer', 'enableGhostWriter', 'enableLiveHud', 'useByokKey', 'notionApiKey', 'notionPageId', 'customPersonas', 'isPremium', 'licenseTier', 'licenseKey', 'userVoiceStyle'],
      (data) => {
        if (chrome.runtime.lastError) {
          if (statusEl) {
            statusEl.textContent = "Error loading settings.";
            statusEl.style.color = "#dc3545";
          }
          return;
        }

        isPremiumUser = !!data.isPremium;
        currentTier = data.licenseTier || (isPremiumUser ? 'pro' : 'free');
        if (licenseKeyInputOptions && data.licenseKey) {
          licenseKeyInputOptions.value = data.licenseKey;
        }

        if (magicPointerCheckbox) magicPointerCheckbox.checked = data.enableMagicPointer !== false;
        if (ghostWriterCheckbox) ghostWriterCheckbox.checked = data.enableGhostWriter !== false;
        if (liveHudCheckbox) {
          liveHudCheckbox.checked = data.enableLiveHud !== false;
          liveHudCheckbox.addEventListener('change', () => {
            chrome.storage.sync.set({ enableLiveHud: liveHudCheckbox.checked });
          });
        }
        if (useByokKeyCheckbox) {
          const defaultUseByok = data.useByokKey === undefined ? (currentTier === 'byok') : (data.useByokKey === true);
          useByokKeyCheckbox.checked = defaultUseByok;
          useByokKeyCheckbox.addEventListener('change', () => {
            chrome.storage.sync.set({ useByokKey: useByokKeyCheckbox.checked });
          });
        }

        if (notionApiKeyInput) notionApiKeyInput.value = data.notionApiKey || '';
        if (notionPageIdInput) notionPageIdInput.value = data.notionPageId || '';

        customPersonas = data.customPersonas || [];
        renderPersonas();
        updatePlanUI();

        if (data.userVoiceStyle) {
          showVoiceStyle(data.userVoiceStyle);
        }
      }
    );

    // Load BYOK keys strictly from chrome.storage.local
    chrome.storage.local.get(['geminiApiKey', 'byokModel'], (localData) => {
      if (chrome.runtime.lastError) return;
      if (geminiApiKeyInput) geminiApiKeyInput.value = localData.geminiApiKey || '';
      if (byokModelSelect) {
        const savedModel = localData.byokModel === 'gemini-2.0-flash' ? 'gemini-2.5-flash-lite' : (localData.byokModel || 'gemini-2.5-flash');
        byokModelSelect.value = savedModel;
      }
    });
  }

  // --- Notion URL Auto-Parsing Listener ---
  if (notionPageIdInput) {
    notionPageIdInput.addEventListener('blur', () => {
      const parsed = extractNotionPageId(notionPageIdInput.value);
      if (parsed && parsed !== notionPageIdInput.value.trim()) {
        notionPageIdInput.value = parsed;
        if (notionPageIdHint) notionPageIdHint.textContent = `Extracted Notion Page ID: ${parsed}`;
      }
    });
    notionPageIdInput.addEventListener('input', () => {
      if (notionPageIdInput.value.includes('notion.so') || notionPageIdInput.value.includes('notion.site')) {
        const parsed = extractNotionPageId(notionPageIdInput.value);
        if (parsed && parsed.length === 32) {
          notionPageIdInput.value = parsed;
          if (notionPageIdHint) notionPageIdHint.textContent = `Auto-extracted Page ID: ${parsed}`;
        }
      } else if (notionPageIdHint) {
        notionPageIdHint.textContent = '';
      }
    });
  }

  // --- License Activation & Resend ---
  if (activateLicenseButtonOptions) {
    activateLicenseButtonOptions.addEventListener('click', () => {
      const key = (licenseKeyInputOptions?.value || '').trim();
      if (!key) {
        if (licenseStatusOptions) {
          licenseStatusOptions.textContent = 'Please enter a valid NOOSAI-... license key.';
          licenseStatusOptions.style.color = '#f87171';
        }
        return;
      }
      activateLicenseButtonOptions.disabled = true;
      activateLicenseButtonOptions.textContent = 'Verifying...';
      if (licenseStatusOptions) {
        licenseStatusOptions.textContent = 'Checking with server...';
        licenseStatusOptions.style.color = '#94a3b8';
      }
      chrome.runtime.sendMessage({ action: 'verifyLicenseKey', licenseKey: key }, (res) => {
        activateLicenseButtonOptions.disabled = false;
        activateLicenseButtonOptions.textContent = 'Activate Key';
        if (res && res.success && res.isPremium) {
          const tier = res.tier || 'pro';
          const nextUseByok = tier === 'byok' ? true : (useByokKeyCheckbox ? useByokKeyCheckbox.checked : false);
          chrome.storage.sync.set({
            isPremium: true,
            licenseTier: tier,
            licenseKey: key,
            licenseInvalid: false,
            lastVerifiedAt: Date.now(),
            useByokKey: nextUseByok,
            totalFreeTierUsageCount: 0
          }, () => {
            isPremiumUser = true;
            currentTier = tier;
            if (useByokKeyCheckbox) useByokKeyCheckbox.checked = nextUseByok;
            updatePlanUI();
            if (licenseStatusOptions) {
              licenseStatusOptions.textContent = `${TIER_LABELS[tier] || 'Plan'} activated successfully!`;
              licenseStatusOptions.style.color = '#4ade80';
            }
          });
        } else if (licenseStatusOptions) {
          if (res && !res.networkError) {
            chrome.storage.sync.set({ isPremium: false, licenseTier: 'free', licenseInvalid: true });
            isPremiumUser = false;
            currentTier = 'free';
            updatePlanUI();
          }
          licenseStatusOptions.textContent = res?.message || 'Invalid or inactive license key.';
          licenseStatusOptions.style.color = '#f87171';
        }
      });
    });
  }

  if (resendLicenseButton) {
    resendLicenseButton.addEventListener('click', () => {
      const email = (resendEmailInput?.value || '').trim();
      if (!email || !email.includes('@')) {
        if (resendStatusOptions) {
          resendStatusOptions.textContent = 'Please enter a valid checkout email address.';
          resendStatusOptions.style.color = '#f87171';
        }
        return;
      }
      resendLicenseButton.disabled = true;
      resendLicenseButton.textContent = 'Sending...';
      chrome.runtime.sendMessage({ action: 'resendLicense', email }, (res) => {
        resendLicenseButton.disabled = false;
        resendLicenseButton.textContent = 'Resend Key';
        if (resendStatusOptions) {
          resendStatusOptions.textContent = res?.message || 'Request submitted.';
          resendStatusOptions.style.color = res?.success ? '#4ade80' : '#f87171';
        }
      });
    });
  }

  // --- BYOK Local Key Management ---
  if (saveByokButton) {
    saveByokButton.addEventListener('click', () => {
      const geminiApiKey = (geminiApiKeyInput?.value || '').trim();
      const byokModel = byokModelSelect?.value || 'gemini-2.5-flash';
      chrome.storage.local.set({ geminiApiKey, byokModel }, () => {
        if (byokStatusOptions) {
          if (chrome.runtime.lastError) {
            byokStatusOptions.textContent = 'Failed to save local key.';
            byokStatusOptions.style.color = '#f87171';
          } else if (!geminiApiKey) {
            byokStatusOptions.textContent = 'Local Gemini key cleared. Extension will use hosted backend.';
            byokStatusOptions.style.color = '#00ffff';
          } else if (!isPremiumUser) {
            byokStatusOptions.textContent = 'Key saved locally, but direct BYOK execution requires a €39 One-Time BYOK Solo (or Pro) license. Until activated, requests use your 10/day free hosted quota.';
            byokStatusOptions.style.color = '#f59e0b';
          } else if (useByokKeyCheckbox && !useByokKeyCheckbox.checked) {
            byokStatusOptions.textContent = 'Key saved locally. Enable "Use My Local Gemini Key (BYOK)" above if you want browser actions to bypass your hosted quota and call Google Gemini directly.';
            byokStatusOptions.style.color = '#00ffff';
          } else {
            byokStatusOptions.textContent = `Saved locally! Direct BYOK calls will use ${byokModel} (fallback: gemini-2.5-flash-lite).`;
            byokStatusOptions.style.color = '#00ffff';
          }
        }
      });
    });
  }

  if (clearByokButton) {
    clearByokButton.addEventListener('click', () => {
      chrome.storage.local.remove(['geminiApiKey'], () => {
        if (geminiApiKeyInput) geminiApiKeyInput.value = '';
        if (byokStatusOptions) {
          byokStatusOptions.textContent = 'Local Gemini API key removed.';
          byokStatusOptions.style.color = '#facc15';
        }
      });
    });
  }

  if (buyByokLicenseButton) {
    buyByokLicenseButton.addEventListener('click', () => {
      buyByokLicenseButton.disabled = true;
      buyByokLicenseButton.textContent = 'Opening Stripe Checkout...';
      chrome.runtime.sendMessage({ action: 'createCheckoutSession', plan: 'byok' }, (res) => {
        buyByokLicenseButton.disabled = false;
        buyByokLicenseButton.textContent = 'Buy €39 One-Time BYOK Solo';
        if (res && res.success && res.url) {
          window.open(res.url, '_blank', 'noopener,noreferrer');
        } else {
          if (byokStatusOptions) {
            byokStatusOptions.textContent = res?.error || 'Could not start checkout. Please try again.';
            byokStatusOptions.style.color = '#f87171';
          }
        }
      });
    });
  }

  if (optionsUpgradeBtn) {
    optionsUpgradeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const origText = optionsUpgradeBtn.textContent;
      optionsUpgradeBtn.textContent = 'Opening Stripe Checkout...';
      chrome.runtime.sendMessage({ action: 'createCheckoutSession', plan: 'pro_annual' }, (res) => {
        optionsUpgradeBtn.textContent = origText;
        if (res && res.success && res.url) {
          window.open(res.url, '_blank', 'noopener,noreferrer');
        } else {
          window.open('https://noosai.co.uk/#pricing', '_blank', 'noopener,noreferrer');
        }
      });
    });
  }

  const manageBillingBtnOptions = document.getElementById('manageBillingBtnOptions');
  const billingPortalStatusOptions = document.getElementById('billingPortalStatusOptions');
  const BILLING_PORTAL_ENDPOINT = 'https://sentiment-analyzer-service-872183226779.us-central1.run.app/billing/portal';
  const STRIPE_BILLING_LOGIN_URL = 'https://billing.stripe.com/p/login/dRmfZggqG89y2L83B5f7i00';

  if (manageBillingBtnOptions) {
    manageBillingBtnOptions.addEventListener('click', (e) => {
      e.preventDefault();
      if (billingPortalStatusOptions) {
        billingPortalStatusOptions.textContent = '';
        billingPortalStatusOptions.classList.add('hidden');
      }
      const origText = manageBillingBtnOptions.textContent;
      manageBillingBtnOptions.textContent = 'Opening Billing...';
      manageBillingBtnOptions.style.pointerEvents = 'none';

      chrome.storage.local.get(['proLicenseKey', 'licenseKey'], (localData) => {
        chrome.storage.sync.get(['licenseKey', 'licenseInvalid'], async (syncData) => {
          const savedKey = (syncData?.licenseKey && !syncData?.licenseInvalid)
            ? String(syncData.licenseKey).trim()
            : (localData?.proLicenseKey || localData?.licenseKey || '').trim();

          if (!savedKey) {
            manageBillingBtnOptions.textContent = origText;
            manageBillingBtnOptions.style.pointerEvents = '';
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
              if (billingPortalStatusOptions) {
                billingPortalStatusOptions.textContent = '';
                const msgSpan = document.createElement('span');
                msgSpan.textContent = data?.error || data?.details || 'Billing management is restricted to the workspace purchaser email.';
                const loginLink = document.createElement('a');
                loginLink.href = STRIPE_BILLING_LOGIN_URL;
                loginLink.className = 'upgrade-cta-small';
                loginLink.textContent = 'Stripe Billing Login →';
                loginLink.addEventListener('click', (ev) => {
                  ev.preventDefault();
                  chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
                });
                billingPortalStatusOptions.appendChild(msgSpan);
                billingPortalStatusOptions.appendChild(loginLink);
                billingPortalStatusOptions.classList.remove('hidden');
              } else {
                chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
              }
            } else {
              chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
            }
          } catch (_) {
            chrome.tabs.create({ url: STRIPE_BILLING_LOGIN_URL });
          } finally {
            manageBillingBtnOptions.textContent = origText;
            manageBillingBtnOptions.style.pointerEvents = '';
          }
        });
      });
    });
  }

  // --- Persona Management ---
  function renderPersonas() {
    if (!personasContainer) return;
    personasContainer.innerHTML = '';

    if (customPersonas.length === 0) {
      personasContainer.innerHTML = '<p class="note">No custom personas yet. Create your first custom AI persona below (1 included free!).</p>';
      if (personaProUpsell) personaProUpsell.classList.add('hidden');
      return;
    }

    const personaList = document.createElement('ul');
    personaList.className = 'persona-list';
    customPersonas.forEach((persona, index) => {
      const listItem = document.createElement('li');
      listItem.innerHTML = `
        <div class="persona-details">
          <strong>${escapeHTML(persona.name)}</strong>
          <p>${escapeHTML(persona.prompt)}</p>
        </div>
        <button class="delete-persona-btn" data-index="${index}" title="Delete Persona">&times;</button>
      `;
      personaList.appendChild(listItem);
    });
    personasContainer.appendChild(personaList);

    if (!isPremiumUser && customPersonas.length >= 1 && personaProUpsell) {
      personaProUpsell.classList.remove('hidden');
    } else if (personaProUpsell) {
      personaProUpsell.classList.add('hidden');
    }
  }

  function addPersona() {
    if (!newPersonaNameInput || !newPersonaPromptInput) return;

    if (!isPremiumUser && customPersonas.length >= 1) {
      if (personaProUpsell) {
        personaProUpsell.classList.remove('hidden');
        personaProUpsell.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (confirm("Free Plan includes 1 Custom Persona.\n\nUpgrade to Pro Annual (€119.88/yr, €9.99/mo eq.), Pro Monthly (€12.99/mo), or BYOK Solo (€39 one-time) to create Unlimited Custom Personas via Chrome Sync!\n\nWould you like to view plans now?")) {
        window.open('https://noosai.co.uk/#pricing', '_blank');
      }
      return;
    }

    const name = newPersonaNameInput.value.trim();
    const prompt = newPersonaPromptInput.value.trim();

    if (!name || !prompt) {
      alert("Please enter both a name and instructions for the new persona.");
      return;
    }

    customPersonas.push({ name, prompt });
    savePersonas();
    newPersonaNameInput.value = '';
    newPersonaPromptInput.value = '';
  }

  function deletePersona(index) {
    if (index >= 0 && index < customPersonas.length) {
      customPersonas.splice(index, 1);
      savePersonas();
    }
  }

  // --- Voice Training Logic ---
  const analyzeVoiceButton = document.getElementById('analyzeVoiceButton');
  const voiceResultDiv = document.getElementById('voiceAnalysisResult');
  const detectedStyleText = document.getElementById('detectedStyleText');
  const detectedStyleEdit = document.getElementById('detectedStyleEdit');
  const editVoiceButton = document.getElementById('editVoiceButton');
  const saveVoiceEditButton = document.getElementById('saveVoiceEditButton');
  const cancelVoiceEditButton = document.getElementById('cancelVoiceEditButton');
  const removeVoiceButton = document.getElementById('removeVoiceButton');

  function showVoiceStyle(style) {
    if (voiceResultDiv && detectedStyleText) {
      voiceResultDiv.classList.remove('hidden');
      detectedStyleText.textContent = style;
      detectedStyleText.classList.remove('hidden');
      detectedStyleEdit.classList.add('hidden');

      if (!isPremiumUser && voiceProLockNotice) {
        voiceProLockNotice.classList.remove('hidden');
      } else if (voiceProLockNotice) {
        voiceProLockNotice.classList.add('hidden');
      }

      editVoiceButton.classList.remove('hidden');
      removeVoiceButton.classList.remove('hidden');
      saveVoiceEditButton.classList.add('hidden');
      cancelVoiceEditButton.classList.add('hidden');
    }
  }

  if (analyzeVoiceButton) {
    analyzeVoiceButton.addEventListener('click', () => {
      const s1 = document.getElementById('voiceSample1').value;
      const s2 = document.getElementById('voiceSample2').value;
      const s3 = document.getElementById('voiceSample3').value;

      if (!s1 && !s2 && !s3) {
        alert("Please provide at least one writing sample to analyze your writing style.");
        return;
      }

      const samples = [s1, s2, s3].filter(s => s && s.trim().length > 0).join("\n---\n");
      analyzeVoiceButton.textContent = "Analyzing Writing Style...";
      analyzeVoiceButton.disabled = true;

      chrome.runtime.sendMessage({
        action: "performGhostAction",
        text: samples,
        prompt: "Analyze the writing style of the following text samples. Output a concise set of instructions (max 50 words) that describe the tone, sentence structure, and vocabulary, starting with 'You write with...'. Do not include the samples in the output."
      }, (response) => {
        analyzeVoiceButton.textContent = "Analyze Writing Style";
        analyzeVoiceButton.disabled = false;

        if (response && response.success && response.rewrittenText) {
          const style = response.rewrittenText;
          chrome.storage.sync.set({ userVoiceStyle: style }, () => {
            showVoiceStyle(style);
            if (isPremiumUser) {
              alert("Personal Writing Style analyzed and activated across Writing Style Rewriter (Alt+W)!");
            } else if (voiceProLockNotice) {
              voiceProLockNotice.classList.remove('hidden');
            }
          });
        } else {
          alert(response?.error || "Analysis failed. Please check your daily quota or try again.");
        }
      });
    });
  }

  if (editVoiceButton) {
    editVoiceButton.addEventListener('click', () => {
      detectedStyleEdit.value = detectedStyleText.textContent;
      detectedStyleText.classList.add('hidden');
      detectedStyleEdit.classList.remove('hidden');
      editVoiceButton.classList.add('hidden');
      removeVoiceButton.classList.add('hidden');
      saveVoiceEditButton.classList.remove('hidden');
      cancelVoiceEditButton.classList.remove('hidden');
    });
  }

  if (saveVoiceEditButton) {
    saveVoiceEditButton.addEventListener('click', () => {
      const newStyle = detectedStyleEdit.value.trim();
      if (newStyle) {
        chrome.storage.sync.set({ userVoiceStyle: newStyle }, () => {
          showVoiceStyle(newStyle);
          alert("Voice style updated!");
        });
      } else {
        alert("Voice style cannot be empty.");
      }
    });
  }

  if (cancelVoiceEditButton) {
    cancelVoiceEditButton.addEventListener('click', () => {
      showVoiceStyle(detectedStyleText.textContent);
    });
  }

  if (removeVoiceButton) {
    removeVoiceButton.addEventListener('click', () => {
      if (confirm("Are you sure you want to remove your saved voice style?")) {
        chrome.storage.sync.remove('userVoiceStyle', () => {
          voiceResultDiv.classList.add('hidden');
          detectedStyleText.textContent = "";
        });
      }
    });
  }

  // --- Save Settings ---
  function saveSettings() {
    if (!saveButton || !statusEl) return;

    const cleanPageId = extractNotionPageId(notionPageIdInput ? notionPageIdInput.value : '');
    if (notionPageIdInput && cleanPageId) {
      notionPageIdInput.value = cleanPageId;
    }

    const settingsToSave = {
      enableMagicPointer: magicPointerCheckbox ? magicPointerCheckbox.checked : true,
      enableGhostWriter: ghostWriterCheckbox ? ghostWriterCheckbox.checked : true,
      enableLiveHud: liveHudCheckbox ? liveHudCheckbox.checked : true,
      useByokKey: useByokKeyCheckbox ? useByokKeyCheckbox.checked : (currentTier === 'byok'),
      notionApiKey: notionApiKeyInput ? notionApiKeyInput.value.trim() : '',
      notionPageId: cleanPageId
    };

    chrome.storage.sync.set(settingsToSave, () => {
      if (chrome.runtime.lastError) {
        statusEl.textContent = "Error saving settings.";
        statusEl.style.color = "#dc3545";
      } else {
        statusEl.textContent = isPremiumUser ? "Settings saved & synced!" : "Settings saved locally!";
        statusEl.style.color = "#00ffff";

        if (isPremiumUser) {
          chrome.runtime.sendMessage({
            action: "syncCloudSettings",
            notionApiKey: settingsToSave.notionApiKey,
            notionPageId: settingsToSave.notionPageId
          });
        }

        chrome.runtime.sendMessage({ message: "updateMagicPointerSetting", enabled: settingsToSave.enableMagicPointer });
        chrome.runtime.sendMessage({ message: "updateGhostWriterSetting", enabled: settingsToSave.enableGhostWriter });
      }

      setTimeout(() => { if (statusEl) statusEl.textContent = ""; }, 3000);
    });
  }

  function savePersonas() {
    chrome.storage.sync.set({ customPersonas }, () => {
      if (chrome.runtime.lastError) {
        statusEl.textContent = "Error saving personas.";
        statusEl.style.color = "#dc3545";
      } else {
        renderPersonas();
      }
    });
  }

  function escapeHTML(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  if (saveButton) saveButton.addEventListener('click', saveSettings);
  [magicPointerCheckbox, ghostWriterCheckbox].forEach(cb => {
    if (cb) cb.addEventListener('change', saveSettings);
  });
  if (addPersonaButton) addPersonaButton.addEventListener('click', addPersona);
  if (personasContainer) {
    personasContainer.addEventListener('click', (e) => {
      if (e.target && e.target.classList.contains('delete-persona-btn')) {
        deletePersona(parseInt(e.target.getAttribute('data-index'), 10));
      }
    });
  }

  loadSettings();
});

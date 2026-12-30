document.addEventListener('DOMContentLoaded', () => {
  const startBtn = document.getElementById('startBtn');
  if (startBtn) {
    startBtn.addEventListener('click', () => {
      // If running inside Chrome extension context, cleanly close current tab
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.getCurrent) {
        chrome.tabs.getCurrent((tab) => {
          if (tab?.id) {
            chrome.tabs.remove(tab.id);
          } else {
            window.close();
          }
        });
      } else {
        window.close();
      }
    });
  }

  const openOptionsWelcomeBtn = document.getElementById('openOptionsWelcomeBtn');
  if (openOptionsWelcomeBtn) {
    openOptionsWelcomeBtn.addEventListener('click', () => {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      } else {
        window.open('options.html', '_blank');
      }
    });
  }

  const openSandboxBtn = document.getElementById('openSandboxBtn');
  if (openSandboxBtn) {
    openSandboxBtn.addEventListener('click', () => {
      const sandboxUrl = 'https://noosai.co.uk/app/sandbox.html?from=welcome';
      if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url: sandboxUrl });
      } else {
        window.open(sandboxUrl, '_blank', 'noopener,noreferrer');
      }
    });
  }
});

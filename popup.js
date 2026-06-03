/**
 * Popup script — toggle UI, persist preference, notify active tab.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "darkModeEnabled";
  const toggle = document.getElementById("darkModeToggle");
  const statusText = document.getElementById("statusText");

  function updateUI(isOn) {
    toggle.checked = isOn;
    statusText.textContent = isOn ? "On" : "Off";
    statusText.classList.toggle("is-on", isOn);
  }

  function saveAndNotify(isOn) {
    chrome.storage.local.set({ [STORAGE_KEY]: isOn }, function () {
      chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        const tab = tabs[0];
        if (!tab || !tab.id) return;
        chrome.tabs.sendMessage(tab.id, { type: "SET_DARK_MODE", enabled: isOn }, function () {
          if (chrome.runtime.lastError) {
            /* Content script may not be injected on chrome:// etc. */
          }
        });
      });
    });
  }

  toggle.addEventListener("change", function () {
    const isOn = toggle.checked;
    updateUI(isOn);
    saveAndNotify(isOn);
  });

  chrome.storage.local.get([STORAGE_KEY], function (result) {
    updateUI(Boolean(result[STORAGE_KEY]));
  });
})();

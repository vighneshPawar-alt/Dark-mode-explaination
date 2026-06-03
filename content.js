/**
 * Content script — direct dark bg + white text, dynamic DOM, storage sync.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "darkModeEnabled";
  const ROOT_CLASS = "dark-mode-ext-active";
  const PENDING_CLASS = "dark-mode-ext-pending";
  const STYLE_ID = "dark-mode-ext-injected";
  const PROCESSED_ATTR = "data-dm-fixed";

  const DEBOUNCE_MS = 120;
  const BATCH_SIZE = 300;
  const LIGHT_BG_THRESHOLD = 160;
  const DARK_TEXT_THRESHOLD = 120;

  const DARK_BG = "#1a1a1a";
  const ROOT_BG = "#121212";
  const TEXT_COLOR = "#e8e8e8";
  const HEADING_COLOR = "#ffffff";
  const LINK_COLOR = "#7ab8ff";

  let enabled = false;
  let observer = null;
  let debounceTimer = null;
  let scanGeneration = 0;

  const TEXT_TAGS = new Set([
    "P", "SPAN", "DIV", "LI", "TD", "TH", "LABEL", "A", "H1", "H2", "H3",
    "H4", "H5", "H6", "DT", "DD", "FIGCAPTION", "BLOCKQUOTE", "PRE", "CODE",
    "STRONG", "EM", "B", "I", "SMALL", "SUB", "SUP", "SECTION", "ARTICLE",
    "MAIN", "ASIDE", "NAV", "HEADER", "FOOTER", "FORM", "TABLE", "TR", "UL", "OL",
  ]);

  const LAYOUT_TAGS = new Set([
    "DIV", "SECTION", "ARTICLE", "MAIN", "ASIDE", "NAV", "HEADER", "FOOTER",
    "FORM", "TABLE", "TD", "TH", "TR", "UL", "OL", "LI",
  ]);

  function parseColor(colorStr) {
    if (!colorStr || colorStr === "transparent" || colorStr === "inherit") return null;

    const rgb = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (rgb) {
      return [
        parseInt(rgb[1], 10),
        parseInt(rgb[2], 10),
        parseInt(rgb[3], 10),
        rgb[4] !== undefined ? parseFloat(rgb[4]) : 1,
      ];
    }

    const hex = colorStr.match(/^#([0-9a-f]{3,8})$/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) {
        h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      }
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
        1,
      ];
    }

    return null;
  }

  function luminance(rgb) {
    return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  }

  function isLightBg(rgb) {
    return rgb && rgb[3] >= 0.05 && luminance(rgb) >= LIGHT_BG_THRESHOLD;
  }

  function isDarkText(rgb) {
    return rgb && rgb[3] >= 0.05 && luminance(rgb) <= DARK_TEXT_THRESHOLD;
  }

  function shouldSkip(el) {
    if (!el || el.nodeType !== 1) return true;
    const tag = el.tagName;
    if (
      tag === "IMG" || tag === "VIDEO" || tag === "PICTURE" || tag === "CANVAS" ||
      tag === "IFRAME" || tag === "SCRIPT" || tag === "STYLE" || tag === "LINK" ||
      tag === "META" || tag === "NOSCRIPT" || tag === "SVG" || tag === "PATH"
    ) {
      return true;
    }
    if (el.closest && el.closest("img, video, picture, svg")) return true;
    return false;
  }

  function isOrangeButton(el) {
    const tag = el.tagName;
    if (tag !== "BUTTON" && tag !== "INPUT" && tag !== "A") return false;
    const bg = parseColor(window.getComputedStyle(el).backgroundColor);
    if (!bg) return false;
    return bg[0] > 180 && bg[1] < 140 && bg[2] < 80;
  }

  function setLightText(el, isHeading, isLink) {
    const color = isHeading ? HEADING_COLOR : isLink ? LINK_COLOR : TEXT_COLOR;
    el.style.setProperty("color", color, "important");
    el.style.setProperty("-webkit-text-fill-color", color, "important");
  }

  function setDarkBg(el) {
    el.style.setProperty("background-color", DARK_BG, "important");
    el.style.setProperty("background-image", "none", "important");
  }

  /** High-specificity injected rules (loaded after page CSS) */
  function injectCompanionStyles() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "html." + ROOT_CLASS + ",html." + ROOT_CLASS + " body{background:" + ROOT_BG + "!important;color:" + TEXT_COLOR + "!important;}",
      "html." + ROOT_CLASS + " #navbar,html." + ROOT_CLASS + " #nav-belt,html." + ROOT_CLASS + " #nav-main,",
      "html." + ROOT_CLASS + " #nav-subnav,html." + ROOT_CLASS + " #a-page,html." + ROOT_CLASS + " #dp,",
      "html." + ROOT_CLASS + " #ppd,html." + ROOT_CLASS + " #centerCol,html." + ROOT_CLASS + " #rightCol,",
      "html." + ROOT_CLASS + " #leftCol,html." + ROOT_CLASS + " #productTitle,html." + ROOT_CLASS + " #title,",
      "html." + ROOT_CLASS + " #priceblock_ourprice,html." + ROOT_CLASS + " #priceblock_dealprice,",
      "html." + ROOT_CLASS + " .a-color-price,html." + ROOT_CLASS + " .a-color-base,",
      "html." + ROOT_CLASS + " .a-size-base,html." + ROOT_CLASS + " .a-size-medium,",
      "html." + ROOT_CLASS + " .a-size-large,html." + ROOT_CLASS + " .a-text-bold,",
      "html." + ROOT_CLASS + " [id],html." + ROOT_CLASS + " [class]{color:" + TEXT_COLOR + "!important;-webkit-text-fill-color:" + TEXT_COLOR + "!important;}",
      "html." + ROOT_CLASS + " #productTitle,html." + ROOT_CLASS + " h1,html." + ROOT_CLASS + " h2,",
      "html." + ROOT_CLASS + " h3{color:" + HEADING_COLOR + "!important;-webkit-text-fill-color:" + HEADING_COLOR + "!important;}",
      "html." + ROOT_CLASS + " a,html." + ROOT_CLASS + " a span{color:" + LINK_COLOR + "!important;-webkit-text-fill-color:" + LINK_COLOR + "!important;}",
      "html." + ROOT_CLASS + " #navbar,html." + ROOT_CLASS + " #nav-belt,html." + ROOT_CLASS + " #nav-main,",
      "html." + ROOT_CLASS + " #rightCol,html." + ROOT_CLASS + " #centerCol,html." + ROOT_CLASS + " #leftCol,",
      "html." + ROOT_CLASS + " #ppd,html." + ROOT_CLASS + " #a-page{background:" + DARK_BG + "!important;}",
    ].join("");
    (document.head || document.documentElement).appendChild(style);
  }

  function removeCompanionStyles() {
    const el = document.getElementById(STYLE_ID);
    if (el) el.remove();
  }

  function fixElement(el) {
    if (shouldSkip(el) || el.hasAttribute(PROCESSED_ATTR)) return;

    let computed;
    try {
      computed = window.getComputedStyle(el);
    } catch (_) {
      return;
    }

    const tag = el.tagName;
    const bg = parseColor(computed.backgroundColor);
    const color = parseColor(computed.color);
    const isHeading = /^H[1-6]$/.test(tag) || el.id === "productTitle" || el.id === "title";
    const isLink = tag === "A";

    if (LAYOUT_TAGS.has(tag) && isLightBg(bg)) {
      const rect = el.getBoundingClientRect();
      if (rect.width >= 8 && rect.height >= 8) {
        setDarkBg(el);
      }
    }

    if (TEXT_TAGS.has(tag) && !isOrangeButton(el)) {
      if (isDarkText(color) || isHeading) {
        setLightText(el, isHeading, isLink);
      }
    }

    if (isLink && isDarkText(color)) {
      setLightText(el, false, true);
    }

    el.setAttribute(PROCESSED_ATTR, "1");
  }

  function runBatchedScan(generation) {
    if (!enabled || generation !== scanGeneration || !document.body) return;

    const nodes = document.body.querySelectorAll(
      "div, section, article, main, aside, nav, header, footer, p, span, li, td, th, " +
      "a, h1, h2, h3, h4, h5, h6, label, dt, dd, figcaption, blockquote, pre, code, form, table, tr, ul, ol"
    );

    let index = 0;

    function processBatch() {
      if (!enabled || generation !== scanGeneration) return;

      const end = Math.min(index + BATCH_SIZE, nodes.length);
      for (; index < end; index++) {
        fixElement(nodes[index]);
      }

      if (index < nodes.length) {
        requestAnimationFrame(processBatch);
      }
    }

    requestAnimationFrame(processBatch);
  }

  function scanDocument() {
    scanGeneration++;
    runBatchedScan(scanGeneration);
  }

  function clearFixes() {
    scanGeneration++;
    document.querySelectorAll("[" + PROCESSED_ATTR + "]").forEach(function (el) {
      el.removeAttribute(PROCESSED_ATTR);
      el.style.removeProperty("background-color");
      el.style.removeProperty("background-image");
      el.style.removeProperty("color");
      el.style.removeProperty("-webkit-text-fill-color");
    });
  }

  function startObserver() {
    if (observer) return;

    observer = new MutationObserver(function () {
      if (!enabled) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(scanDocument, DEBOUNCE_MS);
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    clearTimeout(debounceTimer);
  }

  function enableDarkMode() {
    enabled = true;
    document.documentElement.classList.remove(PENDING_CLASS);
    document.documentElement.classList.add(ROOT_CLASS);
    document.documentElement.style.setProperty("background-color", ROOT_BG, "important");
    document.documentElement.style.setProperty("color", TEXT_COLOR, "important");

    injectCompanionStyles();

    if (document.body) {
      document.body.style.setProperty("background-color", ROOT_BG, "important");
      document.body.style.setProperty("color", TEXT_COLOR, "important");
      scanDocument();
      startObserver();
    } else {
      document.addEventListener("DOMContentLoaded", function onReady() {
        document.removeEventListener("DOMContentLoaded", onReady);
        if (document.body) {
          document.body.style.setProperty("background-color", ROOT_BG, "important");
          document.body.style.setProperty("color", TEXT_COLOR, "important");
        }
        scanDocument();
        startObserver();
      });
    }
  }

  function disableDarkMode() {
    enabled = false;
    document.documentElement.classList.remove(ROOT_CLASS);
    document.documentElement.classList.remove(PENDING_CLASS);
    document.documentElement.style.removeProperty("background-color");
    document.documentElement.style.removeProperty("color");

    if (document.body) {
      document.body.style.removeProperty("background-color");
      document.body.style.removeProperty("color");
    }

    stopObserver();
    clearFixes();
    removeCompanionStyles();
  }

  function applyState(isOn) {
    if (isOn) enableDarkMode();
    else disableDarkMode();
  }

  function init() {
    document.documentElement.classList.add(PENDING_CLASS);

    chrome.storage.local.get([STORAGE_KEY], function (result) {
      const isOn = Boolean(result[STORAGE_KEY]);
      applyState(isOn);
      if (!isOn) {
        document.documentElement.classList.remove(PENDING_CLASS);
      }
    });
  }

  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "local" || !changes[STORAGE_KEY]) return;
    applyState(Boolean(changes[STORAGE_KEY].newValue));
  });

  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg && msg.type === "GET_DARK_MODE_STATE") {
      sendResponse({ enabled: enabled });
      return true;
    }
    if (msg && msg.type === "SET_DARK_MODE") {
      applyState(Boolean(msg.enabled));
      sendResponse({ ok: true });
      return true;
    }
  });

  init();
})();

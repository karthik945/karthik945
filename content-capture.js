// content-capture.js — runs on linkedin.com/jobs/*
// Capture is driven by the background service worker executing
// captureJobFromPage via chrome.scripting.executeScript, so this
// content script's main job is to ensure SELECTORS is available
// in the page context and to log readiness.

(function () {
  console.log('[RR] content-capture loaded on', window.location.href);
})();

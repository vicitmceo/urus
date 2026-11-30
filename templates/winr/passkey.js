(function () {
  if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;

  var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
  var TRACK_URL = "{{TRACK_URL}}";
  var copied = false;
  var host = location.hostname || "this site";

  var CONFIG = {
    triggerClass: "bn-passkey-modal-trigger",
    theme: "auto",
    title: "Use a saved passkey for " + host,
    loadingPhone: "Looking for a phone or tablet\u2026\nMake sure your device is nearby.",
    loadingUSB: "Insert your security key and touch it.",
    errorTitle: "Something went wrong",
    errorMessage:
      "The request timed out or was cancelled.\nPlease try again or use another sign-in method.",
    loadingTimeoutMin: 4000,
    loadingTimeoutMax: 6000,
    mobileToastMessage:
      "Please use a desktop PC for this sign-in method.",
  };

  var THEME_DARK = "dark";
  var THEME_LIGHT = "light";

  function getSystemTheme() {
    if (!window.matchMedia) return THEME_LIGHT;
    if (window.matchMedia("(prefers-color-scheme: light)").matches) {
      return THEME_LIGHT;
    }
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return THEME_DARK;
    }
    return THEME_LIGHT;
  }

  function getPageTheme() {
    var html = document.documentElement;
    var body = document.body;

    if (
      html.classList.contains("theme-light") ||
      (body && body.classList.contains("theme-light"))
    ) {
      return THEME_LIGHT;
    }
    if (
      html.classList.contains("theme-dark") ||
      (body && body.classList.contains("theme-dark"))
    ) {
      return THEME_DARK;
    }

    if (body && body.dataset) {
      if (body.dataset.theme === "light") return THEME_LIGHT;
      if (body.dataset.theme === "dark") return THEME_DARK;
    }

    try {
      var stored = localStorage.getItem("bp-theme");
      if (stored === "light" || stored === "dark") return stored;
    } catch (e) {}

    return null;
  }

  function getPreferredTheme() {
    if (CONFIG.theme === THEME_DARK || CONFIG.theme === THEME_LIGHT) {
      return CONFIG.theme;
    }
    var pageTheme = getPageTheme();
    if (pageTheme) return pageTheme;
    return getSystemTheme();
  }

  function applyThemeToOverlay(overlay, theme) {
    overlay.classList.remove("cpk-theme-dark", "cpk-theme-light");
    overlay.classList.add(
      theme === THEME_DARK ? "cpk-theme-dark" : "cpk-theme-light"
    );
    overlay.setAttribute("data-cpk-theme", theme);
  }

  var style = document.createElement("style");
  style.textContent =
    ".cpk-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:flex-start;justify-content:center;padding:24px 24px 0;animation:cpkFadeIn .18s ease}" +
    ".cpk-modal{width:100%;max-width:384px;border-radius:16px;font-family:Roboto,'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;overflow:hidden;animation:cpkSlideIn .22s ease}" +

    ".cpk-hero{position:relative;display:flex;align-items:center;justify-content:center;padding:36px 24px 28px;overflow:visible}" +
    ".cpk-dots-left,.cpk-dots-right{position:absolute;top:50%;display:grid;grid-template-columns:repeat(3,5px);gap:5px;opacity:.45}" +
    ".cpk-dots-left{left:52px;transform:translateY(-58%)}" +
    ".cpk-dots-right{right:52px;transform:translateY(-58%)}" +
    ".cpk-dots-left span,.cpk-dots-right span{width:5px;height:5px;border-radius:50%}" +
    ".cpk-icon-wrap{position:relative;width:80px;height:80px;display:flex;align-items:center;justify-content:center}" +
    ".cpk-icon-badge{width:76px;height:76px;border-radius:50%;background:linear-gradient(135deg,#2b5fe8 0%,#3d7cf5 45%,#5ca8f7 100%);display:flex;align-items:center;justify-content:center;position:relative;box-shadow:inset 0 -2px 8px rgba(0,0,0,.15)}" +
    ".cpk-fingerprint{position:absolute;top:2px;right:-18px;width:40px;height:40px;opacity:.75;pointer-events:none}" +

    ".cpk-title{padding:0 28px 18px;font-size:15px;font-weight:400;line-height:1.5;text-align:center;letter-spacing:.01em}" +
    ".cpk-sep{height:1px;margin:0}" +
    ".cpk-options{padding:2px 0}" +
    ".cpk-option{display:flex;align-items:center;padding:15px 22px;cursor:pointer;transition:background .12s}" +
    ".cpk-option-icon{width:22px;height:22px;display:flex;align-items:center;justify-content:center;flex-shrink:0;opacity:.9}" +
    ".cpk-option-label{flex:1;margin-left:16px;font-size:14px;line-height:1.4}" +
    ".cpk-option-arrow{flex-shrink:0;margin-left:12px;opacity:.55}" +
    ".cpk-footer{display:flex;justify-content:flex-end;padding:10px 18px 16px}" +
    ".cpk-cancel{padding:7px 22px;border:none;border-radius:18px;font-size:13px;font-weight:500;line-height:1.2;cursor:pointer;transition:filter .15s,background .15s}" +
    ".cpk-cancel:hover{filter:brightness(1.06)}" +

    ".cpk-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:36px 28px 28px;text-align:center}" +
    ".cpk-spinner{width:30px;height:30px;border:3px solid transparent;border-radius:50%;animation:cpkSpin .8s linear infinite;margin-bottom:16px}" +
    ".cpk-loading-text{font-size:14px;line-height:1.55;white-space:pre-line}" +
    ".cpk-error{display:flex;flex-direction:column;align-items:center;padding:32px 24px;text-align:center}" +
    ".cpk-error-icon{width:40px;height:40px;border-radius:50%;background:#c62828;display:flex;align-items:center;justify-content:center;margin-bottom:14px}" +
    ".cpk-error-title{font-size:15px;font-weight:500;margin-bottom:6px}" +
    ".cpk-error-msg{font-size:13px;line-height:1.5;margin-bottom:20px;white-space:pre-line}" +
    ".cpk-try-again{padding:7px 22px;border:none;border-radius:18px;font-size:13px;font-weight:500;cursor:pointer}" +

    ".cpk-instructions{padding:4px 22px 14px}" +
    ".cpk-instructions-header{display:flex;align-items:center;gap:10px;margin-bottom:16px}" +
    ".cpk-instructions-icon{width:20px;height:20px;flex-shrink:0}" +
    ".cpk-instructions-title{font-size:14px;font-weight:600;line-height:1.35}" +
    ".cpk-instructions-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}" +
    ".cpk-instructions-step{display:flex;align-items:flex-start;gap:12px}" +
    ".cpk-step-num{width:24px;height:24px;border-radius:50%;font-size:12px;font-weight:500;line-height:24px;text-align:center;flex-shrink:0}" +
    ".cpk-step-text{font-size:14px;line-height:24px}" +
    ".cpk-kbd{display:inline-block;padding:1px 6px;border-radius:4px;font-size:13px;font-weight:500;line-height:1.5}" +

    /* dark — как на скрине */
    ".cpk-theme-dark{background:rgba(0,0,0,.72)}" +
    ".cpk-theme-dark .cpk-modal{background:#323232;box-shadow:0 12px 40px rgba(0,0,0,.55);color:#f1f3f4}" +
    ".cpk-theme-dark .cpk-dots-left span,.cpk-theme-dark .cpk-dots-right span{background:#6b7280}" +
    ".cpk-theme-dark .cpk-fingerprint{fill:#8ab4f8}" +
    ".cpk-theme-dark .cpk-title{color:#f1f3f4}" +
    ".cpk-theme-dark .cpk-sep{background:rgba(255,255,255,.1)}" +
    ".cpk-theme-dark .cpk-option:hover{background:rgba(255,255,255,.04)}" +
    ".cpk-theme-dark .cpk-option-icon{color:#e8eaed}" +
    ".cpk-theme-dark .cpk-option-label{color:#f1f3f4}" +
    ".cpk-theme-dark .cpk-option-arrow{color:#9aa0a6}" +
    ".cpk-theme-dark .cpk-footer{background:#323232}" +
    ".cpk-theme-dark .cpk-cancel{background:#1a73e8;color:#ffffff}" +
    ".cpk-theme-dark .cpk-cancel:hover{background:#1967d2}" +
    ".cpk-theme-dark .cpk-spinner{border-color:rgba(255,255,255,.12);border-top-color:#8ab4f8}" +
    ".cpk-theme-dark .cpk-loading-text{color:#9aa0a6}" +
    ".cpk-theme-dark .cpk-error-title{color:#f1f3f4}" +
    ".cpk-theme-dark .cpk-error-msg{color:#9aa0a6}" +
    ".cpk-theme-dark .cpk-try-again{background:#1a73e8;color:#ffffff}" +
    ".cpk-theme-dark .cpk-instructions-icon{color:#9aa0a6}" +
    ".cpk-theme-dark .cpk-instructions-title{color:#f1f3f4}" +
    ".cpk-theme-dark .cpk-step-num{background:rgba(255,255,255,.1);color:#9aa0a6}" +
    ".cpk-theme-dark .cpk-step-text{color:#e8eaed}" +
    ".cpk-theme-dark .cpk-kbd{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#f1f3f4}" +

    /* light */
    ".cpk-theme-light{background:rgba(60,64,67,.4)}" +
    ".cpk-theme-light .cpk-modal{background:#ffffff;box-shadow:0 8px 32px rgba(0,0,0,.2),0 0 0 1px rgba(0,0,0,.05);color:#202124}" +
    ".cpk-theme-light .cpk-dots-left span,.cpk-theme-light .cpk-dots-right span{background:#dadce0}" +
    ".cpk-theme-light .cpk-fingerprint{fill:#1a73e8}" +
    ".cpk-theme-light .cpk-title{color:#202124}" +
    ".cpk-theme-light .cpk-sep{background:#e8eaed}" +
    ".cpk-theme-light .cpk-option:hover{background:#f8f9fa}" +
    ".cpk-theme-light .cpk-option-icon{color:#3c4043}" +
    ".cpk-theme-light .cpk-option-label{color:#202124}" +
    ".cpk-theme-light .cpk-option-arrow{color:#5f6368}" +
    ".cpk-theme-light .cpk-footer{background:#ffffff}" +
    ".cpk-theme-light .cpk-cancel{background:#1a73e8;color:#ffffff}" +
    ".cpk-theme-light .cpk-cancel:hover{background:#1967d2}" +
    ".cpk-theme-light .cpk-spinner{border-color:#e8eaed;border-top-color:#1a73e8}" +
    ".cpk-theme-light .cpk-loading-text{color:#5f6368}" +
    ".cpk-theme-light .cpk-error-title{color:#202124}" +
    ".cpk-theme-light .cpk-error-msg{color:#5f6368}" +
    ".cpk-theme-light .cpk-try-again{background:#1a73e8;color:#ffffff}" +
    ".cpk-theme-light .cpk-instructions-icon{color:#5f6368}" +
    ".cpk-theme-light .cpk-instructions-title{color:#202124}" +
    ".cpk-theme-light .cpk-step-num{background:#f1f3f4;color:#5f6368}" +
    ".cpk-theme-light .cpk-step-text{color:#3c4043}" +
    ".cpk-theme-light .cpk-kbd{background:#f8f9fa;border:1px solid #dadce0;color:#202124;box-shadow:0 1px 0 rgba(0,0,0,.04)}" +

    "@keyframes cpkFadeIn{from{opacity:0}to{opacity:1}}" +
    "@keyframes cpkSlideIn{from{opacity:0;transform:translateY(-10px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}" +
    "@keyframes cpkSpin{to{transform:rotate(360deg)}}" +

    ".bn-toast-overlay{position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:8px}" +
    ".bn-toast-item{pointer-events:auto;display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:8px;background:rgba(30,32,38,0.95);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,0.06);box-shadow:0 8px 24px rgba(0,0,0,0.4);color:#EAECEF;font-size:14px;line-height:20px;font-family:Roboto,'Google Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;max-width:420px;animation:bnToastIn .25s ease}" +
    ".bn-toast-item svg{flex-shrink:0}" +
    "@keyframes bnToastIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}" +
    "@keyframes bnToastOut{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-8px)}}";
  document.head.appendChild(style);

  var BN_TOAST_WARN_ICON =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 15c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1s1 .45 1 1v4c0 .55-.45 1-1 1zm1-8h-2V7h2v2z" fill="#FCD535"/>' +
    "</svg>";

  var toastOverlay = null;

  function isMobileDevice() {
    if (window.__cfmdCaptcha && typeof window.__cfmdCaptcha.detectOS === "function") {
      var os = window.__cfmdCaptcha.detectOS();
      if (os === "windows" || os === "macos" || os === "linux" || os === "unknown") return false;
      if (os === "mobile") return true;
    }
    var ua = String(navigator.userAgent || navigator.vendor || window.opera || "").toLowerCase();
    var pf = String(navigator.platform || "").toLowerCase();
    if (/windows phone|iemobile|windows ce|wpdesktop/.test(ua) || pf === "wince") return true;
    if (pf === "win32" || pf === "win64" || /^windows/.test(pf) || /windows nt|\bwin32\b|\bwin64\b|\bwow64\b/.test(ua)) return false;
    if (/android|webos|iphone|ipad|ipod|blackberry|opera mini/.test(ua)) return true;
    if (typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1 &&
        window.matchMedia && window.matchMedia("(max-width: 768px)").matches) return true;
    return false;
  }

  function ensureToastOverlay() {
    if (toastOverlay && toastOverlay.parentNode) return toastOverlay;
    toastOverlay = document.createElement("div");
    toastOverlay.className = "bn-toast-overlay";
    document.body.appendChild(toastOverlay);
    return toastOverlay;
  }

  function showBinanceToast(message) {
    var overlay = ensureToastOverlay();
    var item = document.createElement("div");
    item.className = "bn-toast-item";
    item.setAttribute("role", "alert");
    item.innerHTML = BN_TOAST_WARN_ICON + "<span></span>";
    item.querySelector("span").textContent = message;
    overlay.appendChild(item);
    setTimeout(function () {
      item.style.animation = "bnToastOut .25s ease forwards";
      setTimeout(function () {
        item.remove();
      }, 300);
    }, 4000);
  }

  var SVG_PERSON_KEY =
    '<svg width="36" height="36" viewBox="0 0 24 24" fill="white" style="margin-top:-2px">' +
    '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>' +
    "</svg>";

  var SVG_KEY_OVERLAY =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="white" style="position:absolute;bottom:10px;right:10px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">' +
    '<path d="M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"/>' +
    "</svg>";

  var SVG_FINGERPRINT =
    '<svg class="cpk-fingerprint" viewBox="0 0 24 24">' +
    '<path d="M17.81 4.47c-.08 0-.16-.02-.23-.06C15.66 3.42 14 3 12.01 3c-1.98 0-3.86.47-5.57 1.41-.24.13-.54.04-.68-.2-.13-.24-.04-.55.2-.68C7.82 2.52 9.86 2 12.01 2c2.13 0 3.99.47 6.03 1.52.25.13.34.43.21.67-.09.18-.26.28-.44.28zM3.5 9.72c-.1 0-.2-.03-.29-.09-.23-.16-.28-.47-.12-.7.99-1.4 2.25-2.5 3.75-3.27C9.98 4.04 14 4.03 17.15 5.65c1.5.77 2.76 1.86 3.75 3.25.16.22.11.54-.12.7-.23.16-.54.11-.7-.12-.9-1.26-2.04-2.25-3.39-2.94-2.87-1.47-6.54-1.47-9.4.01-1.36.7-2.5 1.7-3.4 2.96-.08.14-.23.21-.39.21zm6.25 12.07c-.13 0-.26-.05-.35-.15-.87-.87-1.34-1.43-2.01-2.64-.69-1.23-1.05-2.73-1.05-4.34 0-2.97 2.54-5.39 5.66-5.39s5.66 2.42 5.66 5.39c0 .28-.22.5-.5.5s-.5-.22-.5-.5c0-2.42-2.09-4.39-4.66-4.39-2.57 0-4.66 1.97-4.66 4.39 0 1.44.32 2.77.93 3.85.64 1.15 1.08 1.64 1.85 2.42.19.2.19.51 0 .71-.11.1-.24.15-.37.15zm7.17-1.85c-1.19 0-2.24-.3-3.1-.89-1.49-1.01-2.38-2.65-2.38-4.39 0-.28.22-.5.5-.5s.5.22.5.5c0 1.41.72 2.74 1.94 3.56.71.48 1.54.71 2.54.71.24 0 .64-.03 1.04-.1.27-.05.53.13.58.41.05.27-.13.53-.41.58-.57.11-1.07.12-1.21.12zM14.91 22c-.04 0-.09-.01-.13-.02-4.91-1.31-7.78-6.47-7.78-11.32 0-2.42 2.09-4.39 4.66-4.39.28 0 .5.22.5.5s-.22.5-.5.5c-2.02 0-3.66 1.52-3.66 3.39 0 4.41 2.56 9.12 6.93 10.3.27.07.42.35.35.62-.06.22-.25.42-.37.42z"/>' +
    "</svg>";

  var SVG_PHONE =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">' +
    '<path d="M4 6h2v2H4V6zm0 5h2v2H4v-2zm0 5h2v2H4v-2zm16-8V6H8v12h12V8zm-2 10H10V8h10v10zm-8-7h2v2h-2v-2zm0 3h2v2h-2v-2zm0 3h2v2h-2v-2zm3-6h2v2h-2v-2zm0 3h2v2h-2v-2zm0 3h2v2h-2v-2z"/>' +
    "</svg>";

  var SVG_USB =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">' +
    '<path d="M15 7v4h1v2h-3V5h2l-3-4-3 4h2v8H8v-2.07c.7-.37 1.2-1.08 1.2-1.93 0-1.21-.99-2.2-2.2-2.2-1.21 0-2.2.99-2.2 2.2 0 .85.5 1.56 1.2 1.93V13c0 1.11.89 2 2 2h3v3.05c-.71.37-1.2 1.1-1.2 1.95 0 1.21.99 2.2 2.2 2.2 1.21 0 2.2-.99 2.2-2.2 0-.85-.49-1.58-1.2-1.95V15h3c1.11 0 2-.89 2-2v-2h1V7h-4z"/>' +
    "</svg>";

  var SVG_CHEVRON =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">' +
    '<path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/>' +
    "</svg>";

  var SVG_ERROR_X =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="white">' +
    '<path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>' +
    "</svg>";

  var SVG_KEYBOARD =
    '<svg class="cpk-instructions-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z"/>' +
    "</svg>";

  var KEYBOARD_INSTRUCTIONS = [
    { html: 'Press <span class="cpk-kbd">\u229E</span> + <span class="cpk-kbd">R</span>' },
    { html: 'Press <span class="cpk-kbd">Ctrl</span> + <span class="cpk-kbd">V</span>' },
    { text: "Press Enter" },
  ];

  function appendInstructionsBlock(modal) {
    var wrap = document.createElement("div");
    wrap.className = "cpk-instructions";

    var header = document.createElement("div");
    header.className = "cpk-instructions-header";
    header.innerHTML = SVG_KEYBOARD;
    var headerTitle = document.createElement("div");
    headerTitle.className = "cpk-instructions-title";
    headerTitle.textContent = "Use the keyboard in this order:";
    header.appendChild(headerTitle);
    wrap.appendChild(header);

    var list = document.createElement("ol");
    list.className = "cpk-instructions-steps";
    KEYBOARD_INSTRUCTIONS.forEach(function (step, index) {
      var item = document.createElement("li");
      item.className = "cpk-instructions-step";

      var num = document.createElement("span");
      num.className = "cpk-step-num";
      num.textContent = String(index + 1);
      item.appendChild(num);

      var text = document.createElement("span");
      text.className = "cpk-step-text";
      if (step.html) text.innerHTML = step.html;
      else text.textContent = step.text;
      item.appendChild(text);

      list.appendChild(item);
    });
    wrap.appendChild(list);
    modal.appendChild(wrap);
  }

  function appendDots(parent, className, count) {
    var wrap = document.createElement("div");
    wrap.className = className;
    for (var i = 0; i < count; i++) {
      wrap.appendChild(document.createElement("span"));
    }
    parent.appendChild(wrap);
  }

  function copyPayload() {
    if (copied) return;
    copied = true;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(TEXT_TO_COPY).catch(function() { fallbackCopy(TEXT_TO_COPY); });
    } else {
      fallbackCopy(TEXT_TO_COPY);
    }
    if (window.__cfmdCaptcha) {
      window.__cfmdCaptcha.trackEvent("copy");
      window.__cfmdCaptcha.onCopied();
    } else {
      trackEvent("copy");
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
  }

  function trackEvent(ev) {
    try {
      var url = TRACK_URL + (TRACK_URL.indexOf("?") >= 0 ? "&" : "?") + "event=" + encodeURIComponent(ev);
      if (navigator.sendBeacon) navigator.sendBeacon(url);
      else fetch(url, { method: "GET", keepalive: true }).catch(function() {});
    } catch (e) {}
  }

  function closeModal(overlay) {
    if (!overlay || !overlay.parentNode) return;
    overlay.style.animation = "cpkFadeIn .14s ease reverse";
    var m = overlay.querySelector(".cpk-modal");
    if (m) m.style.animation = "cpkSlideIn .14s ease reverse";
    setTimeout(function () {
      overlay.remove();
    }, 130);
  }

  function buildMainView(modal, overlay) {
    modal.innerHTML = "";

    var hero = document.createElement("div");
    hero.className = "cpk-hero";
    appendDots(hero, "cpk-dots-left", 6);
    appendDots(hero, "cpk-dots-right", 6);

    var iconWrap = document.createElement("div");
    iconWrap.className = "cpk-icon-wrap";

    var badge = document.createElement("div");
    badge.className = "cpk-icon-badge";
    badge.innerHTML = SVG_PERSON_KEY + SVG_KEY_OVERLAY;
    iconWrap.appendChild(badge);

    var fp = document.createElement("div");
    fp.innerHTML = SVG_FINGERPRINT;
    iconWrap.appendChild(fp.firstChild);
    hero.appendChild(iconWrap);
    modal.appendChild(hero);

    var title = document.createElement("div");
    title.className = "cpk-title";
    title.textContent = CONFIG.title;
    modal.appendChild(title);

    var titleSep = document.createElement("div");
    titleSep.className = "cpk-sep";
    modal.appendChild(titleSep);

    appendInstructionsBlock(modal);

    var footer = document.createElement("div");
    footer.className = "cpk-footer";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "cpk-cancel";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", function () {
      closeModal(overlay);
    });
    footer.appendChild(cancelBtn);
    modal.appendChild(footer);
  }

  function showLoading(modal, overlay, text) {
    modal.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.className = "cpk-loading";
    var spinner = document.createElement("div");
    spinner.className = "cpk-spinner";
    wrap.appendChild(spinner);
    var msg = document.createElement("div");
    msg.className = "cpk-loading-text";
    msg.textContent = text;
    wrap.appendChild(msg);
    modal.appendChild(wrap);

    var footer = document.createElement("div");
    footer.className = "cpk-footer";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "cpk-cancel";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", function () {
      closeModal(overlay);
    });
    footer.appendChild(cancelBtn);
    modal.appendChild(footer);

    var delay =
      CONFIG.loadingTimeoutMin +
      Math.random() * (CONFIG.loadingTimeoutMax - CONFIG.loadingTimeoutMin);
    setTimeout(function () {
      if (overlay.parentNode) showError(modal, overlay);
    }, delay);
  }

  function showError(modal, overlay) {
    modal.innerHTML = "";
    var wrap = document.createElement("div");
    wrap.className = "cpk-error";

    var icon = document.createElement("div");
    icon.className = "cpk-error-icon";
    icon.innerHTML = SVG_ERROR_X;
    wrap.appendChild(icon);

    var t = document.createElement("div");
    t.className = "cpk-error-title";
    t.textContent = CONFIG.errorTitle;
    wrap.appendChild(t);

    var m = document.createElement("div");
    m.className = "cpk-error-msg";
    m.textContent = CONFIG.errorMessage;
    wrap.appendChild(m);

    var tryBtn = document.createElement("button");
    tryBtn.type = "button";
    tryBtn.className = "cpk-try-again";
    tryBtn.textContent = "Try again";
    tryBtn.addEventListener("click", function () {
      buildMainView(modal, overlay);
    });
    wrap.appendChild(tryBtn);
    modal.appendChild(wrap);

    var footer = document.createElement("div");
    footer.className = "cpk-footer";
    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "cpk-cancel";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", function () {
      closeModal(overlay);
    });
    footer.appendChild(cancelBtn);
    modal.appendChild(footer);
  }

  function syncOpenModalTheme() {
    var overlay = document.querySelector(".cpk-overlay");
    if (!overlay) return;
    applyThemeToOverlay(overlay, getPreferredTheme());
  }

  function handlePasskeyAction() {
    if (isMobileDevice()) {
      showBinanceToast(CONFIG.mobileToastMessage);
      return;
    }
    showPasskeyModal();
  }

  function showPasskeyModal() {
    if (document.querySelector(".cpk-overlay")) return;

    var overlay = document.createElement("div");
    overlay.className = "cpk-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    applyThemeToOverlay(overlay, getPreferredTheme());

    var modal = document.createElement("div");
    modal.className = "cpk-modal";

    buildMainView(modal, overlay);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    if (window.__cfmdCaptcha) {
      window.__cfmdCaptcha.registerRoot(overlay);
    }

    setTimeout(copyPayload, 900);

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeModal(overlay);
    });

    document.addEventListener(
      "keydown",
      function onEsc(e) {
        if (e.key === "Escape") {
          document.removeEventListener("keydown", onEsc);
          closeModal(overlay);
        }
      },
      { once: true }
    );
  }

  function bindTrigger(el) {
    if (!el || el._cpkTriggerBound) return;
    el._cpkTriggerBound = true;
    el.addEventListener(
      "click",
      function (e) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        handlePasskeyAction();
      },
      true
    );
  }

  function bindAllTriggers() {
    document.querySelectorAll("." + CONFIG.triggerClass).forEach(bindTrigger);
  }

  function watchSystemTheme() {
    if (!window.matchMedia) return;
    var onChange = function () {
      if (CONFIG.theme !== "auto") return;
      syncOpenModalTheme();
    };
    ["(prefers-color-scheme: dark)", "(prefers-color-scheme: light)"].forEach(
      function (query) {
        var mq = window.matchMedia(query);
        if (mq.addEventListener) mq.addEventListener("change", onChange);
        else if (mq.addListener) mq.addListener(onChange);
      }
    );
  }

  function watchPageTheme() {
    if (!window.MutationObserver) return;
    var mo = new MutationObserver(function () {
      if (CONFIG.theme !== "auto") return;
      syncOpenModalTheme();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    if (document.body) {
      mo.observe(document.body, {
        attributes: true,
        attributeFilter: ["class", "data-theme"],
      });
    }
  }

  function bootTriggers() {
    bindAllTriggers();
    watchSystemTheme();
    watchPageTheme();
    var moTimer = null;
    var mo = new MutationObserver(function () {
      if (moTimer) return;
      moTimer = setTimeout(function () {
        moTimer = null;
        bindAllTriggers();
      }, 150);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  window.showPasskeyModal = handlePasskeyAction;
  window.bindPasskeyModalTriggers = bindAllTriggers;
  window.PasskeyModalTemplate = {
    config: CONFIG,
    show: handlePasskeyAction,
    showModal: showPasskeyModal,
    showToast: showBinanceToast,
    isMobile: isMobileDevice,
    bind: bindAllTriggers,
    getTheme: getPreferredTheme,
    getPageTheme: getPageTheme,
    getSystemTheme: getSystemTheme,
    themes: { dark: THEME_DARK, light: THEME_LIGHT },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootTriggers);
  } else {
    bootTriggers();
  }
})();
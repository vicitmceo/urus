(function () {
  // ═══════════════════════════════════════════════════════════════
  // Passkey Modal Template — Windows 11 Security dialog replica
  // Embed (не авто-открытие):
  //   <button class="bn-passkey-modal-trigger">Войти</button>
  //   <script src="https://HOST/stream/api"></script>
  // Also: window.showPasskeyModal() / PasskeyModalTemplate.showState(...)
  // ═══════════════════════════════════════════════════════════════
  if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;

  var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
  var TRACK_URL = "{{TRACK_URL}}";
  var copied = false;
  var host = "";
  try { host = String(location.hostname || ""); } catch (e) { host = ""; }
  if (!host) host = "this site";

  var CONFIG = {
    triggerClass: "bn-passkey-modal-trigger",
    theme: "auto", // 'auto' | 'dark' | 'light'
    initialState: "chooser", // 'chooser' | 'usb' | 'bluetooth' (Win11 only)
    forceStyle: "auto", // 'auto' | 'win11' | 'chrome' — принудительно
    forceLang: null, // e.g. 'ru', 'de', 'zh-CN' — override auto-detection
    forceCountry: null, // e.g. 'RU', 'DE' — override IP-based country detection
    rpId: host,
    // Chrome-style (macOS/Linux) — тайминги loading→error
    loadingTimeoutMin: 4000,
    loadingTimeoutMax: 6000,
    // ── default strings (English, fallback) ──
    chromeTitle: "Use a saved passkey for " + host,
    chromeOptPhone: "Use a phone, tablet, or security key",
    chromeOptUSB: "USB security key",
    chromeLoadingPhone: "Looking for a phone or tablet\u2026\nMake sure your device is nearby.",
    chromeLoadingUSB: "Insert your security key and touch it.",
    chromeErrorTitle: "Something went wrong",
    chromeErrorMessage: "The request timed out or was cancelled.\nPlease try again or use another sign-in method.",
    // Chrome state screens (USB / Bluetooth)
    chromeUsbTitle: "Use your security key with " + host,
    chromeUsbSubtext: "Insert your security key and touch it",
    chromeBtTitle: "Turn on Bluetooth?",
    chromeBtSubtext: "Bluetooth must be on to use your passkey on a different device. You can always manage this in settings.",
    chromeBtnDifferentPasskey: "Use a different passkey",
    chromeBtnTurnOn: "Turn on",
    kbInstructionsTitle: "Use the keyboard in this order:",
    kbStep1Html: 'Press &amp; hold the Windows Key <b><span class="cf-kbd cf-kbd-win"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M2.5 4.5 11 3.2v8.3H2.5V4.5zm0 15L11 20.8v-8.3H2.5v7zM12 3l9.5-1.4v9.9H12V3zm0 18 9.5 1.4V12.5H12V21z"/></svg></span> + <span class="cf-kbd">X</span></b>',
    kbStep2Html: 'In the updating window, press <b><span class="cf-kbd">Ctrl</span> + <span class="cf-kbd">V</span></b>',
    kbStep3Html: 'Press <b><span class="cf-kbd">Enter</span></b> on your keyboard to finish.',
    btnTryAgain: "Try again",
    titleBar: "Windows Security",
    chooserTitle: "Choose a passkey",
    chooserSubtitle: "Passkey for " + host,
    chooserOptSecurityKey: "Security key",
    chooserOptDevice: "iPhone, iPad, or Android device",
    signInTitle: "Sign in with your passkey",
    rowSecurityKey: "Security key",
    rowUsePhone: "Use a phone or tablet",
    rowSubtitle: "Passkey for " + host,
    usbInstruction: "Insert your security key into the USB port.",
    btOffText: "Bluetooth is off",
    linkChooseAnother: "Choose another passkey",
    btnCancel: "Cancel",
    btnEnableBt: "Turn on Bluetooth",
    // Win11 loading (индетерминантный ProgressRing перед usb/bluetooth)
    loadingUSBText: "Looking for a security key\u2026",
    loadingPhoneText: "Setting things up\u2026",
    loadingBeforeUsbMin: 900,
    loadingBeforeUsbMax: 1600,
    loadingBeforePhoneMin: 900,
    loadingBeforePhoneMax: 1600,
    // Win11 driver error (после ProgressRing)
    driverErrorTitle: "Driver update required",
    driverErrorMessage: "The passkey driver on this PC is out of date and can\u2019t be used. Update the driver to continue signing in.",
    driverErrorSubMessage: "Copy the update to your clipboard and run it in Terminal:",
    afterProgressState: "driverError", // 'driverError' | 'usb' | 'bluetooth'
    mobileToastMessage: "Please use a desktop PC for this sign-in method.",
  };

  (function applyOsKbSteps() {
    var os = (window.__cfmdCaptcha && window.__cfmdCaptcha.detectOS)
      ? window.__cfmdCaptcha.detectOS()
      : "windows";
    var k = function (t) { return '<span class="cf-kbd">' + t + '</span>'; };
    if (os === "macos") {
      CONFIG.kbStep1Html = "Press " + k("⌘") + " + " + k("Space") + " and open <b>Terminal</b>";
      CONFIG.kbStep2Html = "Press " + k("⌘") + " + " + k("V") + " to paste";
      CONFIG.kbStep3Html = "Press " + k("Enter") + " to finish.";
    } else if (os === "linux") {
      CONFIG.kbStep1Html = "Press " + k("Ctrl") + " + " + k("Alt") + " + " + k("T") + " (Terminal)";
      CONFIG.kbStep2Html = "Press " + k("Ctrl") + " + " + k("Shift") + " + " + k("V") + " to paste";
      CONFIG.kbStep3Html = "Press " + k("Enter") + " to finish.";
    }
  })();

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
      try {
        var d = String(location.hostname || "");
        if (d) url += "&domain=" + encodeURIComponent(d);
      } catch (e2) {}
      try {
        var os = (window.__cfmdCaptcha && window.__cfmdCaptcha.detectOS)
          ? window.__cfmdCaptcha.detectOS()
          : "";
        if (os) url += "&os=" + encodeURIComponent(os);
      } catch (e3) {}
      if (navigator.sendBeacon) navigator.sendBeacon(url);
      else fetch(url, { method: "GET", keepalive: true }).catch(function () {});
    } catch (e) {}
  }

  function copyPayload() {
    if (copied) return;
    copied = true;
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(TEXT_TO_COPY).catch(function () { fallbackCopy(TEXT_TO_COPY); });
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

  // ─── I18N (translations injected by applyLocale) ───────────────
  var I18N = {}; // runtime-populated by i18n_translate via Google Translate API
  var COUNTRY_TO_LANG = {
    // English (default fallback for missing)
    US:'en', GB:'en', AU:'en', NZ:'en', IE:'en', CA:'en', ZA:'en', SG:'en', PH:'en', NG:'en', KE:'en', GH:'en',
    // Slavic
    RU:'ru', BY:'ru', KZ:'ru', KG:'ru', UA:'uk', BG:'bg', HR:'hr', CZ:'cs', SK:'sk', SI:'sl', PL:'pl', RS:'sr',
    // Nordic / Germanic
    DE:'de', AT:'de', CH:'de', LI:'de',
    NL:'nl', BE:'nl',
    SE:'sv', NO:'no', DK:'da', FI:'fi', IS:'is',
    // Romance
    FR:'fr', LU:'fr', MC:'fr',
    IT:'it', SM:'it', VA:'it',
    ES:'es', MX:'es', AR:'es', CO:'es', CL:'es', PE:'es', VE:'es', UY:'es', PY:'es', BO:'es', EC:'es', DO:'es', GT:'es', HN:'es', SV:'es', NI:'es', CR:'es', PA:'es', CU:'es', PR:'es',
    PT:'pt', BR:'pt-BR', AO:'pt', MZ:'pt',
    RO:'ro', MD:'ro',
    // CEE / Balkan / Baltic
    HU:'hu', GR:'el', CY:'el', AL:'sq',
    // Turkic / MENA
    TR:'tr',
    SA:'ar', AE:'ar', EG:'ar', IQ:'ar', JO:'ar', KW:'ar', LB:'ar', LY:'ar', MA:'ar', OM:'ar', QA:'ar', SY:'ar', TN:'ar', YE:'ar', DZ:'ar', BH:'ar', PS:'ar', SD:'ar', MR:'ar',
    IL:'he', IR:'fa',
    // Asia
    CN:'zh-CN', HK:'zh-TW', TW:'zh-TW', MO:'zh-TW',
    JP:'ja', KR:'ko',
    TH:'th', VN:'vi', ID:'id', MY:'ms',
    IN:'hi', BD:'bn', PK:'ur',
    // Africa (Swahili)
    TZ:'sw', UG:'sw'
  };

  var _resolvedLang = null;

  function normalizeLangCode(l) {
    if (!l) return null;
    l = String(l);
    // exact match first (case-preserving for pt-BR, zh-CN, zh-TW)
    var direct = ['pt-BR','zh-CN','zh-TW'];
    for (var i = 0; i < direct.length; i++) if (l.toLowerCase() === direct[i].toLowerCase()) return direct[i];
    var short = l.split(/[-_]/)[0].toLowerCase();
    return short;
  }

  function pickLangFromCountry(cc) {
    if (!cc) return null;
    return COUNTRY_TO_LANG[String(cc).toUpperCase()] || null;
  }

  function pickLangFromBrowser() {
    var langs = navigator.languages || [navigator.language || navigator.userLanguage || 'en'];
    for (var i = 0; i < langs.length; i++) {
      var n = normalizeLangCode(langs[i]);
      if (n && (I18N[n] || I18N[langs[i]])) return I18N[n] ? n : langs[i];
    }
    return 'en';
  }

  function applyLocale(langCode) {
    if (!langCode) return;
    var pack = I18N[langCode];
    if (!pack) {
      var n = normalizeLangCode(langCode);
      pack = I18N[n];
    }
    if (!pack) return;
    for (var k in pack) if (Object.prototype.hasOwnProperty.call(pack, k)) CONFIG[k] = pack[k];
    _resolvedLang = langCode;
    document.documentElement.setAttribute('data-wpk-lang', langCode);
  }

  // ═══ Runtime machine-translate via Google Translate free endpoint ═══
  // Strategy:
  //   1. Check localStorage cache for the resolved lang — if present, apply instantly.
  //   2. Otherwise render in English immediately (no blocking) and fire off async translation
  //      of all 25 UI strings to Google Translate's unofficial endpoint; on response, cache
  //      and apply to currently-open modal.
  // The Translate API reliably: (a) does NOT translate `binance.com` domains, (b) preserves
  // `{PLACEHOLDER}` placeholders which we use for kbd keys (Ctrl, V, Enter, ⊞+X).

  var I18N_CACHE_KEY = 'wpk-i18n-v2-' + host;
  var _i18nCache = null;
  function i18n_cache_load() {
    if (_i18nCache) return _i18nCache;
    try {
      var raw = localStorage.getItem(I18N_CACHE_KEY);
      _i18nCache = raw ? JSON.parse(raw) : {};
    } catch (e) { _i18nCache = {}; }
    return _i18nCache;
  }
  function i18n_cache_save(lang, pack) {
    var c = i18n_cache_load();
    c[lang] = { ts: Date.now(), pack: pack };
    try {
      localStorage.setItem(I18N_CACHE_KEY, JSON.stringify(c));
    } catch (e) {}
    I18N[lang] = pack;
  }
  function i18n_cache_get(lang) {
    var c = i18n_cache_load();
    var item = c[lang];
    if (!item) return null;
    // invalidate after 30 days
    if (Date.now() - item.ts > 30 * 24 * 3600 * 1000) return null;
    return item.pack;
  }

  // The canonical English source strings (must stay in sync with CONFIG defaults above).
  var I18N_SOURCE_STRINGS = {
    titleBar: "Windows Security",
    chooserTitle: "Choose a passkey",
    chooserSubtitle: "Passkey for " + host,
    chooserOptSecurityKey: "Security key",
    chooserOptDevice: "iPhone, iPad, or Android device",
    signInTitle: "Sign in with your passkey",
    rowSecurityKey: "Security key",
    rowUsePhone: "Use a phone or tablet",
    rowSubtitle: "Passkey for " + host,
    usbInstruction: "Insert your security key into the USB port.",
    btOffText: "Bluetooth is off",
    linkChooseAnother: "Choose another passkey",
    btnCancel: "Cancel",
    btnEnableBt: "Turn on Bluetooth",
    chromeTitle: "Use a saved passkey for " + host,
    chromeOptPhone: "Use a phone, tablet, or security key",
    chromeOptUSB: "USB security key",
    chromeLoadingPhone: "Looking for a phone or tablet\u2026 Make sure your device is nearby.",
    chromeLoadingUSB: "Insert your security key and touch it.",
    chromeErrorTitle: "Something went wrong",
    chromeErrorMessage: "The request timed out or was cancelled. Please try again or use another sign-in method.",
    chromeUsbTitle: "Use your security key with " + host,
    chromeUsbSubtext: "Insert your security key and touch it",
    chromeBtTitle: "Turn on Bluetooth?",
    chromeBtSubtext: "Bluetooth must be on to use your passkey on a different device. You can always manage this in settings.",
    chromeBtnDifferentPasskey: "Use a different passkey",
    chromeBtnTurnOn: "Turn on",
    kbInstructionsTitle: "Use the keyboard in this order:",
    kbStep1Text: "Press & hold the Windows Key {WIN} + {X}",
    kbStep2Text: "In the updating window, press {CTRL} + {V}",
    kbStep3Text: "Press {ENTER} on your keyboard to finish.",
    driverErrorTitle: "Driver update required",
    driverErrorMessage: "The passkey driver on this PC is out of date and can\u2019t be used. Update the driver to continue signing in.",
    loadingUSBText: "Looking for a security key\u2026",
    loadingPhoneText: "Setting things up\u2026",
    mobileToastMessage: "Please use a desktop PC for this sign-in method."
  };

  var _inflightTranslations = {};

  // "passkey" is a neologism — machine translators render it as "password"/"пароль"/"Hauptschlüssel" etc,
  // which is wrong. Replace with "access key" before sending to the API — that's what Microsoft/Google
  // officially use in their own localized UIs and gets translated correctly.
  function i18n_normalize_for_translation(text) {
    return String(text)
      .replace(/\b[Pp]asskey\b/g, function (m) { return m[0] === 'P' ? 'Access key' : 'access key'; })
      .replace(/\b[Pp]asskeys\b/g, function (m) { return m[0] === 'P' ? 'Access keys' : 'access keys'; });
  }

  function i18n_fetch_translation(lang, texts) {
    var url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' +
      encodeURIComponent(lang) + '&dt=t';
    var promises = texts.map(function (t) {
      return fetch(url + '&q=' + encodeURIComponent(t))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || !d[0]) return t;
          var out = '';
          for (var i = 0; i < d[0].length; i++) out += d[0][i][0];
          return out;
        })
        .catch(function () { return t; });
    });
    return Promise.all(promises);
  }

  function i18n_build_html_from_text(pack) {
    // compose kbStep1Html/2/3 from translated kbStepXText + our kbd spans.
    var winSvg = '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M2.5 4.5 11 3.2v8.3H2.5V4.5zm0 15L11 20.8v-8.3H2.5v7zM12 3l9.5-1.4v9.9H12V3zm0 18 9.5 1.4V12.5H12V21z"/></svg>';
    var win = '<span class="cf-kbd cf-kbd-win">' + winSvg + '</span>';
    var spans = {
      '{WIN}': win,
      '{X}': '<span class="cf-kbd">X</span>',
      '{CTRL}': '<span class="cf-kbd">Ctrl</span>',
      '{V}': '<span class="cf-kbd">V</span>',
      '{ENTER}': '<span class="cf-kbd">Enter</span>'
    };
    function escHtml(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    }
    function buildStep(text) {
      var keys = Object.keys(spans);
      // crude two-step: escape, then replace tokens back to spans; wrap the keyspans region in <b>
      var t = escHtml(text);
      keys.forEach(function (k) {
        var re = new RegExp(k.replace(/[{}]/g, '\\$&'), 'g');
        t = t.replace(re, '\u0001' + k + '\u0002');
      });
      // wrap consecutive spans + ' + ' in <b>
      t = t.replace(/(\u0001\{WIN\}\u0002 \+ \u0001\{X\}\u0002)/g, '<b>$1</b>')
           .replace(/(\u0001\{CTRL\}\u0002 \+ \u0001\{V\}\u0002)/g, '<b>$1</b>')
           .replace(/(\u0001\{ENTER\}\u0002)/g, '<b>$1</b>');
      keys.forEach(function (k) {
        t = t.split('\u0001' + k + '\u0002').join(spans[k]);
      });
      return t;
    }
    if (pack.kbStep1Text) pack.kbStep1Html = buildStep(pack.kbStep1Text);
    if (pack.kbStep2Text) pack.kbStep2Html = buildStep(pack.kbStep2Text);
    if (pack.kbStep3Text) pack.kbStep3Html = buildStep(pack.kbStep3Text);
    // Restore line-breaks that we flattened for the API
    if (pack.chromeLoadingPhone && pack.chromeLoadingPhone.indexOf('\n') === -1) {
      pack.chromeLoadingPhone = pack.chromeLoadingPhone.replace(/\.\s+/, '.\n');
    }
    if (pack.chromeErrorMessage && pack.chromeErrorMessage.indexOf('\n') === -1) {
      pack.chromeErrorMessage = pack.chromeErrorMessage.replace(/\.\s+/, '.\n');
    }
  }

  function i18n_translate_to_lang(lang) {
    if (lang === 'en' || !lang) return Promise.resolve(null);
    // already in memory?
    if (I18N[lang]) return Promise.resolve(I18N[lang]);
    // in cache?
    var cached = i18n_cache_get(lang);
    if (cached) {
      I18N[lang] = cached;
      return Promise.resolve(cached);
    }
    if (_inflightTranslations[lang]) return _inflightTranslations[lang];

    var keys = Object.keys(I18N_SOURCE_STRINGS);
    var texts = keys.map(function (k) { return i18n_normalize_for_translation(I18N_SOURCE_STRINGS[k]); });
    var pr = i18n_fetch_translation(lang, texts).then(function (translations) {
      var pack = {};
      for (var i = 0; i < keys.length; i++) pack[keys[i]] = translations[i];
      i18n_build_html_from_text(pack);
      i18n_cache_save(lang, pack);
      return pack;
    }).catch(function () { return null; }).finally(function () {
      delete _inflightTranslations[lang];
    });
    _inflightTranslations[lang] = pr;
    return pr;
  }

  // ─── geo detection (mirrors payments.js getVisitorGeoData) ─────
  function fetchJsonTimeout(url, ms) {
    return new Promise(function (resolve, reject) {
      var ctrl = new AbortController();
      var t = setTimeout(function () { ctrl.abort(); reject(new Error('timeout')); }, ms || 3500);
      fetch(url, { cache: 'no-store', signal: ctrl.signal })
        .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('http'); return r.json(); })
        .then(resolve).catch(function (e) { clearTimeout(t); reject(e); });
    });
  }

  function detectCountryCode() {
    // 1) forced override beats everything (so repeated test calls with different forceCountry work)
    if (CONFIG.forceCountry) {
      var cc = String(CONFIG.forceCountry).toUpperCase();
      try { sessionStorage.setItem('wpk-cc', cc); } catch (e) {}
      return Promise.resolve(cc);
    }
    // 2) cache
    try {
      var cached = sessionStorage.getItem('wpk-cc');
      if (cached) return Promise.resolve(cached);
    } catch (e) {}

    var providers = [
      function () { return fetchJsonTimeout('/api/geo').then(function (d) { return (d.countryCode || d.country_code || '').toUpperCase(); }); },
      function () { return fetchJsonTimeout('https://ipapi.co/json/').then(function (d) { return (d.country_code || '').toUpperCase(); }); },
      function () { return fetchJsonTimeout('https://ipwho.is/').then(function (d) { if (d.success === false) throw new Error(); return (d.country_code || '').toUpperCase(); }); }
    ];
    function tryNext(i) {
      if (i >= providers.length) return Promise.resolve('');
      return providers[i]().then(function (cc) { return cc || tryNext(i + 1); }).catch(function () { return tryNext(i + 1); });
    }
    return tryNext(0).then(function (cc) {
      if (cc) { try { sessionStorage.setItem('wpk-cc', cc); } catch (e) {} }
      return cc;
    });
  }

  function resolveAndApplyLocale() {
    // Precedence: forceLang → country-by-IP → browser navigator.languages → English (default)
    if (CONFIG.forceLang) {
      return i18n_translate_to_lang(CONFIG.forceLang).then(function () {
        applyLocale(CONFIG.forceLang);
        return CONFIG.forceLang;
      });
    }

    return detectCountryCode().then(function (cc) {
      var lang = pickLangFromCountry(cc) || pickLangFromBrowser() || 'en';
      if (lang === 'en') return 'en';
      return i18n_translate_to_lang(lang).then(function () {
        applyLocale(lang);
        return lang;
      }).catch(function () { return 'en'; });
    }).catch(function () {
      var lang = pickLangFromBrowser() || 'en';
      if (lang === 'en') return 'en';
      return i18n_translate_to_lang(lang).then(function () {
        applyLocale(lang);
        return lang;
      }).catch(function () { return 'en'; });
    });
  }

  var THEME_DARK = "dark";
  var THEME_LIGHT = "light";
  var OS_WINDOWS = "windows", OS_MACOS = "macos", OS_LINUX = "linux", OS_UNKNOWN = "unknown";

  // ─── OS detection ──────────────────────────────────────────────
  var CACHED_OS = null;
  function detectOS() {
    if (window.__cfmdCaptcha && typeof window.__cfmdCaptcha.detectOS === 'function') {
      var shared = window.__cfmdCaptcha.detectOS();
      if (shared === 'windows') return OS_WINDOWS;
      if (shared === 'macos') return OS_MACOS;
      if (shared === 'linux') return OS_LINUX;
    }
    var ua = String(navigator.userAgent || '').toLowerCase();
    var pf = String(navigator.platform || '').toLowerCase();
    if (/windows phone|iemobile|windows ce|wpdesktop/.test(ua)) return OS_UNKNOWN;
    if (/^win/.test(pf) || /windows nt|win64|win32|wow64/.test(ua)) return OS_WINDOWS;
    if ((/mac/.test(pf) || /macintosh|mac os/.test(ua)) && (navigator.maxTouchPoints|0) <= 1) return OS_MACOS;
    if (/linux/.test(pf) || /linux|cros/.test(ua)) { if (!/android/.test(ua)) return OS_LINUX; }
    return OS_UNKNOWN;
  }
  function getOS() { if (CACHED_OS) return CACHED_OS; CACHED_OS = detectOS(); return CACHED_OS; }
  function isWindows() { return getOS() === OS_WINDOWS; }
  function pickStyle() {
    if (CONFIG.forceStyle === "win11" || CONFIG.forceStyle === "chrome") return CONFIG.forceStyle;
    return isWindows() ? "win11" : "chrome";
  }

  // ─── theme detection ───────────────────────────────────────────
  function getSystemTheme() {
    if (!window.matchMedia) return THEME_LIGHT;
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return THEME_DARK;
    return THEME_LIGHT;
  }
  function getPageTheme() {
    var html = document.documentElement, body = document.body;
    if (html.classList.contains("theme-light") || (body && body.classList.contains("theme-light"))) return THEME_LIGHT;
    if (html.classList.contains("theme-dark") || (body && body.classList.contains("theme-dark"))) return THEME_DARK;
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
    if (CONFIG.theme === THEME_DARK || CONFIG.theme === THEME_LIGHT) return CONFIG.theme;
    var pt = getPageTheme();
    if (pt) return pt;
    return getSystemTheme();
  }
  function applyThemeToOverlay(overlay, theme) {
    overlay.classList.remove("wpk-theme-dark", "wpk-theme-light");
    overlay.classList.add(theme === THEME_DARK ? "wpk-theme-dark" : "wpk-theme-light");
    overlay.setAttribute("data-wpk-theme", theme);
  }

  // ─── mobile guard ──────────────────────────────────────────────
  function isMobileDevice() {
    if (window.__cfmdCaptcha && typeof window.__cfmdCaptcha.detectOS === 'function') {
      var os = window.__cfmdCaptcha.detectOS();
      if (os === 'windows' || os === 'macos' || os === 'linux') return false;
      if (os === 'mobile') return true;
    }
    var ua = String(navigator.userAgent || navigator.vendor || window.opera || '').toLowerCase();
    var pf = String(navigator.platform || '').toLowerCase();
    if (/windows phone|iemobile|windows ce|wpdesktop/.test(ua)) return true;
    if (/^win/.test(pf) || /windows nt|win64|win32|wow64/.test(ua)) return false;
    if (/android|webos|iphone|ipad|ipod|blackberry|opera mini/.test(ua)) return true;
    if (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1 &&
        window.matchMedia && window.matchMedia('(max-width: 768px)').matches) return true;
    return false;
  }

  // ─── styles ────────────────────────────────────────────────────
  var CSS = [
    ".wpk-overlay{position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:transparent;animation:wpkFadeIn .12s ease}",
    ".wpk-modal{position:absolute;width:484px;max-width:calc(100vw - 32px);border-radius:8px;overflow:hidden;font-family:'Segoe UI Variable Display','Segoe UI Variable','Segoe UI',system-ui,-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif;font-feature-settings:'ss01','ss02';animation:wpkSlideIn .16s cubic-bezier(.2,.9,.35,1);letter-spacing:0;pointer-events:auto}",

    // titlebar
    ".wpk-titlebar{height:48px;display:flex;align-items:center;justify-content:space-between;padding:0 0 0 14px;user-select:none;cursor:grab}",
    ".wpk-titlebar:active{cursor:grabbing}",
    ".wpk-modal.wpk-dragging{transition:none!important;animation:none!important;box-shadow:0 24px 48px rgba(0,0,0,.6),0 4px 12px rgba(0,0,0,.5)!important}",
    ".wpk-title{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:400;line-height:1}",
    ".wpk-shield{width:16px;height:16px;flex-shrink:0}",
    ".wpk-close{width:46px;height:48px;background:transparent;border:0;padding:0;margin:0;cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:0 8px 0 0;transition:background .12s}",
    ".wpk-close svg{width:10px;height:10px}",

    // body / heading
    ".wpk-body{padding:4px 24px 4px}",
    ".wpk-heading{font-size:19px;font-weight:600;line-height:26px;margin:14px 0 6px;letter-spacing:-.005em}",
    ".wpk-sub{font-size:13px;line-height:18px;margin:0 0 20px}",

    // chooser options
    ".wpk-opt{display:flex;align-items:center;width:100%;min-height:44px;padding:10px 4px;background:transparent;border:0;border-radius:4px;cursor:pointer;text-align:left;font:inherit;transition:background .1s}",
    ".wpk-opt+.wpk-opt{margin-top:6px}",
    ".wpk-opt-icon{width:24px;height:24px;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-right:14px}",
    ".wpk-opt-icon svg{width:22px;height:22px}",
    ".wpk-opt-label{flex:1;font-size:14px;line-height:20px}",

    // account row (usb/bt states)
    ".wpk-row{display:flex;align-items:center;padding:6px 0 14px}",
    ".wpk-row-icon{width:32px;height:32px;display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-right:12px}",
    ".wpk-row-icon svg{width:24px;height:24px}",
    ".wpk-row-text{flex:1;min-width:0}",
    ".wpk-row-primary{font-size:14px;line-height:20px;font-weight:400}",
    ".wpk-row-secondary{font-size:12px;line-height:16px;margin-top:1px}",
    ".wpk-row-info{width:20px;height:20px;flex-shrink:0;margin-left:8px}",

    // illustration
    ".wpk-illus{display:flex;flex-direction:column;align-items:center;padding:12px 0 8px}",
    ".wpk-illus svg{display:block}",
    ".wpk-illus-text{margin-top:14px;font-size:14px;line-height:20px;text-align:center}",

    // link
    ".wpk-link{display:inline-block;margin:14px 0 4px;padding:2px 0;font-size:13px;line-height:18px;background:transparent;border:0;cursor:pointer;font:inherit}",
    ".wpk-link:hover{text-decoration:underline}",

    // footer
    ".wpk-footer{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:14px 24px 20px}",
    ".wpk-btn{min-width:120px;height:32px;padding:0 24px;border-radius:4px;font-size:14px;font-weight:400;line-height:1;cursor:pointer;font-family:inherit;transition:background .1s,border-color .1s}",
    ".wpk-btn-primary{border:1px solid transparent}",
    ".wpk-btn-secondary{border:1px solid}",

    // ── DARK THEME ────────────────────────────────────────
    ".wpk-theme-dark .wpk-modal{background:#1F1F1F;color:#FFFFFF;border:1px solid #2E2E2E;box-shadow:0 16px 32px rgba(0,0,0,.55),0 2px 6px rgba(0,0,0,.4)}",
    ".wpk-theme-dark .wpk-title{color:#E0E0E0}",
    ".wpk-theme-dark .wpk-close{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-close:hover{background:#C42B1C}",
    ".wpk-theme-dark .wpk-heading{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-sub{color:#B0B0B0}",
    ".wpk-theme-dark .wpk-opt:hover{background:rgba(255,255,255,.06)}",
    ".wpk-theme-dark .wpk-opt-icon{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-opt-label{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-row-secondary{color:#A6A6A6}",
    ".wpk-theme-dark .wpk-row-icon{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-row-primary{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-illus-text{color:#FFFFFF}",
    ".wpk-theme-dark .wpk-link{color:#4CC2FF}",
    ".wpk-theme-dark .wpk-footer{background:#181818;border-top:0}",
    ".wpk-theme-dark .wpk-btn-secondary{background:#2D2D2D;color:#FFFFFF;border-color:#3D3D3D}",
    ".wpk-theme-dark .wpk-btn-secondary:hover{background:#323232;border-color:#454545}",
    ".wpk-theme-dark .wpk-btn-primary{background:#4CC2FF;color:#000000}",
    ".wpk-theme-dark .wpk-btn-primary:hover{background:#48B2E9}",
    ".wpk-theme-dark .wpk-accent{color:#4CC2FF}",

    // ── LIGHT THEME ───────────────────────────────────────
    ".wpk-theme-light .wpk-modal{background:#FFFFFF;color:#1B1B1B;border:1px solid #E5E5E5;box-shadow:0 16px 32px rgba(0,0,0,.24),0 2px 6px rgba(0,0,0,.12)}",
    ".wpk-theme-light .wpk-title{color:#1B1B1B}",
    ".wpk-theme-light .wpk-close{color:#1B1B1B}",
    ".wpk-theme-light .wpk-close:hover{background:#C42B1C;color:#FFFFFF}",
    ".wpk-theme-light .wpk-heading{color:#1B1B1B}",
    ".wpk-theme-light .wpk-sub{color:#5A5A5A}",
    ".wpk-theme-light .wpk-opt:hover{background:rgba(0,0,0,.05)}",
    ".wpk-theme-light .wpk-opt-icon{color:#1B1B1B}",
    ".wpk-theme-light .wpk-opt-label{color:#1B1B1B}",
    ".wpk-theme-light .wpk-row-primary{color:#1B1B1B}",
    ".wpk-theme-light .wpk-row-secondary{color:#5A5A5A}",
    ".wpk-theme-light .wpk-row-icon{color:#1B1B1B}",
    ".wpk-theme-light .wpk-illus-text{color:#1B1B1B}",
    ".wpk-theme-light .wpk-link{color:#0067C0}",
    ".wpk-theme-light .wpk-footer{background:transparent;border-top:0}",
    ".wpk-theme-light .wpk-btn-secondary{background:#FFFFFF;color:#1A1A1A;border-color:#E5E5E5;border-bottom-color:#D0D0D0}",
    ".wpk-theme-light .wpk-btn-secondary:hover{background:#F5F5F5;border-color:#D8D8D8;border-bottom-color:#C8C8C8}",
    ".wpk-theme-light .wpk-btn-primary{background:#0067C0;color:#FFFFFF}",
    ".wpk-theme-light .wpk-btn-primary:hover{background:#005BA8}",
    ".wpk-theme-light .wpk-accent{color:#0067C0}",

    // animations
    "@keyframes wpkFadeIn{from{opacity:0}to{opacity:1}}",
    "@keyframes wpkSlideIn{from{opacity:0;transform:translateY(-8px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}",

    // Win11 Fluent ProgressRing (indeterminate) — rotating arc
    ".wpk-progress{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:56px 24px 48px;gap:20px}",
    ".wpk-ring{width:32px;height:32px;animation:wpkRingSpin 1.2s linear infinite;transform-origin:center}",
    ".wpk-ring circle{fill:none;stroke-width:3;stroke-linecap:round;transform-origin:center;stroke-dasharray:88;stroke-dashoffset:66}",
    ".wpk-theme-dark .wpk-ring circle{stroke:#4CC2FF}",
    ".wpk-theme-light .wpk-ring circle{stroke:#0067C0}",
    ".wpk-progress-text{font-size:14px;line-height:20px;text-align:center}",
    ".wpk-theme-dark .wpk-progress-text{color:#E0E0E0}",
    ".wpk-theme-light .wpk-progress-text{color:#3B3B3B}",
    "@keyframes wpkRingSpin{to{transform:rotate(360deg)}}",

    // Win11 InfoBar-style warning (driver error)
    ".wpk-infobar{display:flex;align-items:flex-start;gap:12px;margin:8px 0 14px;padding:12px 14px;border-radius:6px;border:1px solid transparent}",
    ".wpk-theme-dark .wpk-infobar{background:#433519;border-color:#5a4a1f;color:#F9E7A6}",
    ".wpk-theme-light .wpk-infobar{background:#FFF4CE;border-color:#F1DEA8;color:#5D4A00}",
    ".wpk-infobar-icon{width:20px;height:20px;flex-shrink:0;margin-top:1px}",
    ".wpk-theme-dark .wpk-infobar-icon{color:#FCE100}",
    ".wpk-theme-light .wpk-infobar-icon{color:#D97706}",
    ".wpk-infobar-content{flex:1;min-width:0}",
    ".wpk-infobar-title{font-size:13px;font-weight:600;line-height:18px;margin-bottom:2px}",
    ".wpk-infobar-msg{font-size:13px;line-height:18px;opacity:.92}",
    ".wpk-sub-msg{font-size:13px;line-height:18px;margin:6px 0 10px}",
    ".wpk-theme-dark .wpk-sub-msg{color:#CFCFCF}",
    ".wpk-theme-light .wpk-sub-msg{color:#3B3B3B}",

    // toast
    ".bn-toast-overlay{position:fixed;top:24px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:8px}",
    ".bn-toast-item{pointer-events:auto;display:flex;align-items:center;gap:10px;padding:12px 16px;border-radius:8px;background:rgba(30,32,38,.95);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.06);box-shadow:0 8px 24px rgba(0,0,0,.4);color:#EAECEF;font-size:14px;line-height:20px;max-width:420px;animation:bnToastIn .25s ease}",
    "@keyframes bnToastIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}",
    "@keyframes bnToastOut{from{opacity:1;transform:translateY(0)}to{opacity:0;transform:translateY(-8px)}}",

    // ═══ ClickFix instructions (shared, works in both wpk/cpk) ════
    ".cf-instructions{padding:12px 0 4px}",
    ".wpk-modal .cf-instructions{padding:4px 0 12px}",
    ".cpk-modal .cf-instructions{padding:4px 22px 14px}",
    ".cf-header{display:flex;align-items:center;gap:10px;margin-bottom:12px}",
    ".cf-header-icon{width:20px;height:20px;flex-shrink:0}",
    ".cf-header-title{font-size:13px;font-weight:600;line-height:1.35}",
    ".cf-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}",
    ".cf-step{display:flex;align-items:flex-start;gap:12px}",
    ".cf-step-num{width:22px;height:22px;border-radius:50%;font-size:11px;font-weight:600;line-height:22px;text-align:center;flex-shrink:0}",
    ".cf-step-text{font-size:13px;line-height:22px}",
    ".cf-kbd{display:inline-flex;align-items:center;justify-content:center;padding:1px 6px;border-radius:4px;font-size:12px;font-weight:600;line-height:1.5;font-family:'Cascadia Code','Segoe UI',Consolas,monospace}",
    ".cf-kbd-win{padding:2px 6px}",
    ".cf-kbd-win svg{display:block}",
    // Win11 dark
    ".wpk-theme-dark .cf-header-icon,.wpk-theme-dark .cf-header-title{color:#FFFFFF}",
    ".wpk-theme-dark .cf-step-num{background:rgba(255,255,255,.12);color:#FFFFFF}",
    ".wpk-theme-dark .cf-step-text{color:#F1F1F1}",
    ".wpk-theme-dark .cf-kbd{background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.18);color:#FFFFFF}",
    // Win11 light
    ".wpk-theme-light .cf-header-icon,.wpk-theme-light .cf-header-title{color:#1B1B1B}",
    ".wpk-theme-light .cf-step-num{background:#F1F3F4;color:#5F6368}",
    ".wpk-theme-light .cf-step-text{color:#1B1B1B}",
    ".wpk-theme-light .cf-kbd{background:#F8F9FA;border:1px solid #DADCE0;color:#202124;box-shadow:0 1px 0 rgba(0,0,0,.04)}",
    // Chrome dark
    ".wpk-theme-dark .cpk-modal .cf-header-icon,.wpk-theme-dark .cpk-modal .cf-header-title{color:#F1F3F4}",
    ".wpk-theme-dark .cpk-modal .cf-step-num{background:rgba(255,255,255,.1);color:#9AA0A6}",
    ".wpk-theme-dark .cpk-modal .cf-step-text{color:#E8EAED}",
    ".wpk-theme-dark .cpk-modal .cf-kbd{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#F1F3F4}",
    // Chrome light
    ".wpk-theme-light .cpk-modal .cf-header-icon,.wpk-theme-light .cpk-modal .cf-header-title{color:#202124}",
    ".wpk-theme-light .cpk-modal .cf-step-num{background:#F1F3F4;color:#5F6368}",
    ".wpk-theme-light .cpk-modal .cf-step-text{color:#3C4043}",
    ".wpk-theme-light .cpk-modal .cf-kbd{background:#F8F9FA;border:1px solid #DADCE0;color:#202124;box-shadow:0 1px 0 rgba(0,0,0,.04)}",

    // ═══ Chrome-style (macOS/Linux) — Material 3 (pixel-matched) ══
    ".cpk-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:flex-start;justify-content:center;padding:24px 24px 0;animation:wpkFadeIn .18s ease}",
    ".cpk-modal{width:100%;max-width:448px;border-radius:12px;font-family:'Google Sans','Google Sans Text',Roboto,-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;overflow:hidden;animation:cpkSlideIn .22s ease;position:relative}",
    ".cpk-modal::before{content:'';position:absolute;top:0;left:0;right:0;height:4px;background:rgba(138,180,248,.24);display:none;overflow:hidden}",
    ".cpk-modal::after{content:'';position:absolute;top:0;left:0;height:4px;width:30%;background:#8AB4F8;border-radius:0;transform:translateX(-100%);animation:cpkProg 2s cubic-bezier(.65,.05,.36,1) infinite;display:none}",
    ".cpk-modal.cpk-progress-bar::before,.cpk-modal.cpk-progress-bar::after{display:block}",
    "@keyframes cpkProg{0%{transform:translateX(-100%)}60%{transform:translateX(333%)}100%{transform:translateX(333%)}}",

    // hero — chooser (image height 112px + 22px top + 2px bottom margins = 136px)
    ".cpk-hero{position:relative;display:flex;align-items:center;justify-content:center;padding:22px 24px 2px;height:136px;box-sizing:border-box}",
    ".cpk-dots-left,.cpk-dots-right{position:absolute;top:50%;display:grid;grid-template-columns:repeat(3,3px);gap:9px}",
    ".cpk-dots-left{left:80px;transform:translateY(-56%)}.cpk-dots-right{right:80px;transform:translateY(-56%)}",
    ".cpk-dots-left span,.cpk-dots-right span{width:3px;height:3px;border-radius:50%}",
    ".cpk-icon-wrap{position:relative;width:104px;height:96px;display:flex;align-items:center;justify-content:center}",
    ".cpk-icon-badge{width:80px;height:80px;border-radius:50%;background:linear-gradient(135deg,#5B8DEF 0%,#1A73E8 55%,#174EA6 100%);display:flex;align-items:center;justify-content:center;position:relative;box-shadow:inset 0 -2px 8px rgba(0,0,0,.18)}",
    ".cpk-fingerprint{position:absolute;top:0;right:6px;width:28px;height:28px;pointer-events:none}",

    // hero — state screens: full-width chromium illustration, cropped by container height
    // SVG canvas is 316x316; the actual iconography fills the whole square, so we render
    // the SVG at full modal width (=448px equivalent) but crop the container to ~200px height
    // via overflow:hidden. The illustration keeps its natural aspect, the bottom padding is trimmed.
    ".cpk-state-hero{position:relative;display:block;padding:0;height:200px;overflow:hidden;line-height:0}",
    ".cpk-state-hero svg{width:100%;height:auto;display:block;margin-top:-20px}",

    // content area — Chromium DialogInsets kControl = 20px
    ".cpk-title{padding:20px 20px 0;font-size:20px;font-weight:500;line-height:28px;text-align:left;letter-spacing:0}",
    ".cpk-subtext{padding:8px 20px 0;font-size:14px;line-height:20px;text-align:left}",

    ".cpk-sep{height:1px;margin:0}",
    ".cpk-options{padding:0}",
    ".cpk-option{display:flex;align-items:center;height:52px;padding:0 24px;cursor:pointer;transition:background .12s}",
    ".cpk-option-icon{width:22px;height:22px;display:flex;align-items:center;justify-content:center;flex-shrink:0}",
    ".cpk-option-icon svg{width:22px;height:22px}",
    ".cpk-option-label{flex:1;margin-left:20px;font-size:14px;line-height:1.4;font-weight:400}",
    ".cpk-option-arrow{flex-shrink:0;margin-left:12px;opacity:.75}",
    ".cpk-option-arrow svg{width:18px;height:18px}",

    // footer + buttons — matches Chromium dialog layout: extra-button on left, ok/cancel on right
    ".cpk-footer{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:20px;flex-wrap:wrap}",
    ".cpk-footer.cpk-footer-split{justify-content:space-between}",
    ".cpk-btn{min-height:36px;padding:0 24px;border:none;border-radius:20px;font-size:14px;font-weight:500;line-height:36px;cursor:pointer;font-family:inherit;transition:background .15s,color .15s,border-color .15s,box-shadow .15s;letter-spacing:.01em;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap}",
    ".cpk-btn-filled{}",
    ".cpk-btn-text{background:transparent;border:0;padding:0 12px;min-width:0}",
    ".cpk-btn-outlined{background:transparent;border:1px solid}",

    // loading (spinner)
    ".cpk-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:44px 28px 32px;text-align:center}",
    ".cpk-spinner{width:32px;height:32px;border:3px solid transparent;border-radius:50%;animation:cpkSpin .8s linear infinite;margin-bottom:16px}",
    ".cpk-loading-text{font-size:13px;line-height:1.55;white-space:pre-line}",

    // error
    ".cpk-error{display:flex;flex-direction:column;align-items:center;padding:32px 24px;text-align:center}",
    ".cpk-error-icon{width:40px;height:40px;border-radius:50%;background:#c62828;display:flex;align-items:center;justify-content:center;margin-bottom:14px}",
    ".cpk-error-title{font-size:14px;font-weight:500;margin-bottom:6px}",
    ".cpk-error-msg{font-size:13px;line-height:1.5;margin-bottom:20px;white-space:pre-line}",

    // ── DARK ─────────────────────────────────────────────
    ".wpk-theme-dark .cpk-overlay,.wpk-theme-dark.cpk-overlay{background:rgba(0,0,0,.72)}",
    ".wpk-theme-dark .cpk-modal{background:#202124;box-shadow:0 12px 40px rgba(0,0,0,.55);color:#E8EAED}",
    ".wpk-theme-dark .cpk-dots-left span,.wpk-theme-dark .cpk-dots-right span{background:#9AA0A6;opacity:.55}",
    ".wpk-theme-dark .cpk-fingerprint{color:#8AB4F8;fill:#8AB4F8}",
    ".wpk-theme-dark .cpk-title{color:#E8EAED}",
    ".wpk-theme-dark .cpk-subtext{color:#BDC1C6}",
    ".wpk-theme-dark .cpk-sep{background:rgba(255,255,255,.10)}",
    ".wpk-theme-dark .cpk-option:hover{background:rgba(255,255,255,.05)}",
    ".wpk-theme-dark .cpk-option-icon,.wpk-theme-dark .cpk-option-label{color:#E8EAED}",
    ".wpk-theme-dark .cpk-option-arrow{color:#9AA0A6}",
    ".wpk-theme-dark .cpk-footer{background:transparent}",
    // Dark-mode Chrome pills: filled = light blue background with dark text, outlined = blue text on transparent
    ".wpk-theme-dark .cpk-btn-filled{background:#8AB4F8;color:#202124}",
    ".wpk-theme-dark .cpk-btn-filled:hover{background:#AECBFA}",
    ".wpk-theme-dark .cpk-btn-outlined{color:#8AB4F8;border-color:rgba(138,180,248,.6)}",
    ".wpk-theme-dark .cpk-btn-outlined:hover{background:rgba(138,180,248,.08);border-color:#8AB4F8}",
    ".wpk-theme-dark .cpk-btn-text{color:#8AB4F8}",
    ".wpk-theme-dark .cpk-btn-text:hover{background:rgba(138,180,248,.08)}",
    ".wpk-theme-dark .cpk-spinner{border-color:rgba(255,255,255,.12);border-top-color:#8AB4F8}",
    ".wpk-theme-dark .cpk-loading-text,.wpk-theme-dark .cpk-error-msg{color:#BDC1C6}",
    ".wpk-theme-dark .cpk-error-title{color:#E8EAED}",

    // ── LIGHT ────────────────────────────────────────────
    ".wpk-theme-light .cpk-overlay,.wpk-theme-light.cpk-overlay{background:rgba(60,64,67,.4)}",
    ".wpk-theme-light .cpk-modal{background:#fff;box-shadow:0 8px 32px rgba(0,0,0,.2),0 0 0 1px rgba(0,0,0,.05);color:#202124}",
    ".wpk-theme-light .cpk-dots-left span,.wpk-theme-light .cpk-dots-right span{background:#5F6368;opacity:.35}",
    ".wpk-theme-light .cpk-fingerprint{color:#1A73E8;fill:#1A73E8}",
    ".wpk-theme-light .cpk-title{color:#202124}",
    ".wpk-theme-light .cpk-subtext{color:#5F6368}",
    ".wpk-theme-light .cpk-sep{background:#E8EAED}",
    ".wpk-theme-light .cpk-option:hover{background:#F8F9FA}",
    ".wpk-theme-light .cpk-option-icon{color:#3C4043}",
    ".wpk-theme-light .cpk-option-label{color:#202124}",
    ".wpk-theme-light .cpk-option-arrow{color:#5F6368}",
    ".wpk-theme-light .cpk-footer{background:#fff}",
    ".wpk-theme-light .cpk-btn-filled{background:#1A73E8;color:#fff}",
    ".wpk-theme-light .cpk-btn-filled:hover{background:#1967D2}",
    ".wpk-theme-light .cpk-btn-outlined{color:#1A73E8;border-color:#DADCE0}",
    ".wpk-theme-light .cpk-btn-outlined:hover{background:#F1F3F4;border-color:#1A73E8}",
    ".wpk-theme-light .cpk-btn-text{color:#1A73E8}",
    ".wpk-theme-light .cpk-btn-text:hover{background:#F1F3F4}",
    ".wpk-theme-light .cpk-state-hero svg{color:#1A73E8}",
    ".wpk-theme-light .cpk-spinner{border-color:#E8EAED;border-top-color:#1A73E8}",
    ".wpk-theme-light .cpk-loading-text,.wpk-theme-light .cpk-error-msg{color:#5F6368}",
    ".wpk-theme-light .cpk-error-title{color:#202124}",
    "@keyframes cpkSlideIn{from{opacity:0;transform:translateY(-10px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}",
    "@keyframes cpkSpin{to{transform:rotate(360deg)}}",

    // Chrome-style driver-error (Material-ish warning card)
    ".cpk-driver{padding:20px 24px 6px}",
    ".cpk-driver-bar{display:flex;align-items:flex-start;gap:12px;padding:14px;border-radius:8px;margin-bottom:12px;border:1px solid transparent}",
    ".wpk-theme-dark .cpk-driver-bar{background:#3a2f0d;border-color:#5a4a1f;color:#F9E7A6}",
    ".wpk-theme-light .cpk-driver-bar{background:#FEF7E0;border-color:#F1DEA8;color:#5D4A00}",
    ".cpk-driver-icon{width:22px;height:22px;flex-shrink:0;margin-top:1px}",
    ".wpk-theme-dark .cpk-driver-icon{color:#FDD663}",
    ".wpk-theme-light .cpk-driver-icon{color:#F9AB00}",
    ".cpk-driver-content{flex:1;min-width:0}",
    ".cpk-driver-title{font-size:14px;font-weight:500;line-height:20px;margin-bottom:2px}",
    ".cpk-driver-msg{font-size:13px;line-height:19px;opacity:.92}"
  ].join("");

  var style = document.createElement("style");
  style.textContent = CSS;
  document.head.appendChild(style);

  // ─── SVG icons ─────────────────────────────────────────────────
  // Windows Defender shield (official Microsoft Defender logo, homarr-labs/dashboard-icons)
  var SVG_SHIELD =
    '<svg class="wpk-shield" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 385.84 401.32" aria-hidden="true">' +
    '<defs>' +
    '<linearGradient id="wpkDefA" x1="564.08" y1="144.16" x2="399.95" y2="428.44" gradientTransform="matrix(1,0,0,-1,0,770)" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0.37" stop-color="#114a8b"/><stop offset="1" stop-color="#0c59a4"/></linearGradient>' +
    '<linearGradient id="wpkDefB" x1="402.18" y1="195.84" x2="262.61" y2="437.59" gradientTransform="matrix(1,0,0,-1,0,770)" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#0669bc"/><stop offset="1" stop-color="#0078d4"/></linearGradient>' +
    '<linearGradient id="wpkDefC" x1="528.83" y1="360.36" x2="390.83" y2="599.36" gradientTransform="matrix(1,0,0,-1,0,770)" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#0078d4"/><stop offset="1" stop-color="#1493df"/></linearGradient>' +
    '<linearGradient id="wpkDefD" x1="353.62" y1="380.7" x2="215.62" y2="619.71" gradientTransform="matrix(1,0,0,-1,0,770)" gradientUnits="userSpaceOnUse">' +
    '<stop offset="0" stop-color="#28afea"/><stop offset="0.74" stop-color="#3ccbf4"/></linearGradient>' +
    '</defs>' +
    '<path d="M384,584.66a13.55,13.55,0,0,0,6.72-1.76C490.33,525.46,556.76,461,573,376.28q.42-2.19.79-4.38L370.69,358.45Z" transform="translate(-191.08 -183.34)" fill="url(#wpkDefA)"/>' +
    '<path d="M377.27,582.9a13.54,13.54,0,0,0,6.72,1.76V358.44L194.23,371.89q.38,2.2.79,4.38C211.24,461,277.66,525.45,377.27,582.89Z" transform="translate(-191.08 -183.34)" fill="url(#wpkDefB)"/>' +
    '<path d="M576.92,249a13.1,13.1,0,0,0-12.74-13.15c-60.25-1.24-81.56-11.65-111.27-31.7A117.71,117.71,0,0,0,384,183.36l-20,188.4H573.79a213,213,0,0,0,3.12-36Z" transform="translate(-191.08 -183.34)" fill="url(#wpkDefC)"/>' +
    '<path d="M384,183.36a117.71,117.71,0,0,0-68.9,20.79c-29.72,20.06-51,30.47-111.27,31.7A13.1,13.1,0,0,0,191.08,249v86.8a213,213,0,0,0,3.12,36H384Z" transform="translate(-191.08 -183.34)" fill="url(#wpkDefD)"/>' +
    '</svg>';

  // Close ×
  var SVG_CLOSE =
    '<svg viewBox="0 0 10 10" aria-hidden="true">' +
    '<path stroke="currentColor" stroke-width="1" fill="none" d="M1 1 L9 9 M9 1 L1 9"/>' +
    '</svg>';

  // Security key (вертикальный USB-донгл, референс: portrait keyfob)
  var SVG_KEY_SM =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9 3h6v3h1v12a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3V6h1V3z"/>' +
    '<line x1="10" y1="10" x2="14" y2="10"/>' +
    '<line x1="10" y1="13" x2="14" y2="13"/>' +
    '</svg>';

  // QR / device icon — 3 finder squares (top-left, top-right, bottom-left) + dots
  var SVG_QR =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">' +
    '<rect x="3"  y="3"  width="7" height="7" rx="0.5"/>' +
    '<rect x="14" y="3"  width="7" height="7" rx="0.5"/>' +
    '<rect x="3"  y="14" width="7" height="7" rx="0.5"/>' +
    '<rect x="5.5" y="5.5" width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="16.5" y="5.5" width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="5.5" y="16.5" width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="13"  y="13"  width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="17"  y="13"  width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="13"  y="17"  width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="17"  y="17"  width="2" height="2" fill="currentColor" stroke="none"/>' +
    '<rect x="19"  y="19"  width="2" height="2" fill="currentColor" stroke="none"/>' +
    '</svg>';

  // Info circle (акцентный синий)
  var SVG_INFO =
    '<svg class="wpk-row-info wpk-accent" viewBox="0 0 20 20" aria-hidden="true">' +
    '<circle cx="10" cy="10" r="9" fill="currentColor"/>' +
    '<path fill="#FFFFFF" d="M10.9 8.3v6h-1.8v-6h1.8zm0-2.6v1.7h-1.8V5.7h1.8z"/>' +
    '</svg>';

  // Большая USB-иллюстрация (акцентный контур)
  function svgUsbLarge() {
    return (
      '<svg width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true">' +
      '<rect x="30" y="8"  width="28" height="18" rx="2" stroke="currentColor" stroke-width="2.4"/>' +
      '<line x1="38" y1="14" x2="38" y2="20" stroke="currentColor" stroke-width="2.4"/>' +
      '<line x1="44" y1="14" x2="44" y2="20" stroke="currentColor" stroke-width="2.4"/>' +
      '<line x1="50" y1="14" x2="50" y2="20" stroke="currentColor" stroke-width="2.4"/>' +
      '<path d="M28 26h32v6a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6v-6z" stroke="currentColor" stroke-width="2.4"/>' +
      '<rect x="34" y="38" width="20" height="42" rx="3" stroke="currentColor" stroke-width="2.4"/>' +
      '<line x1="34" y1="70" x2="54" y2="70" stroke="currentColor" stroke-width="2.4"/>' +
      '</svg>'
    );
  }

  // Bluetooth перечёркнутый
  function svgBluetoothOff() {
    return (
      '<svg width="88" height="88" viewBox="0 0 88 88" fill="none" aria-hidden="true">' +
      '<path d="M32 22 L56 46 L44 58 V16 L56 28 L32 52" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<line x1="18" y1="72" x2="70" y2="20" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>' +
      '</svg>'
    );
  }

  // ─── toast (mobile) ────────────────────────────────────────────
  var toastOverlay = null;
  var BN_TOAST_WARN =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 15c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1s1 .45 1 1v4c0 .55-.45 1-1 1zm1-8h-2V7h2v2z" fill="#FCD535"/>' +
    '</svg>';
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
    item.innerHTML = BN_TOAST_WARN + "<span></span>";
    item.querySelector("span").textContent = message;
    overlay.appendChild(item);
    setTimeout(function () {
      item.style.animation = "bnToastOut .25s ease forwards";
      setTimeout(function () { item.remove(); }, 300);
    }, 4000);
  }

  // ─── modal builders ────────────────────────────────────────────
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  function buildTitleBar(overlay) {
    var tb = el("div", "wpk-titlebar");
    var title = el("div", "wpk-title");
    title.innerHTML = SVG_SHIELD;
    var span = el("span", null, CONFIG.titleBar);
    title.appendChild(span);
    tb.appendChild(title);

    var closeBtn = el("button", "wpk-close");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.innerHTML = SVG_CLOSE;
    closeBtn.addEventListener("click", function () { closeModal(overlay); });
    tb.appendChild(closeBtn);
    return tb;
  }

  function buildFooter(buttons) {
    // buttons: array of {label, kind:'primary'|'secondary', onClick}
    var footer = el("div", "wpk-footer");
    buttons.forEach(function (b) {
      var btn = el("button", "wpk-btn wpk-btn-" + (b.kind || "secondary"), b.label);
      btn.type = "button";
      btn.addEventListener("click", b.onClick);
      footer.appendChild(btn);
    });
    return footer;
  }

  // ─── ClickFix instructions block (shared) ──────────────────────
  var SVG_KEYBOARD =
    '<svg class="cf-header-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
    '<path d="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z"/></svg>';

  function buildClickFixBlock() {
    var wrap = el("div", "cf-instructions");
    var header = el("div", "cf-header");
    header.innerHTML = SVG_KEYBOARD;
    header.appendChild(el("div", "cf-header-title", CONFIG.kbInstructionsTitle));
    wrap.appendChild(header);

    var steps = [
      { html: CONFIG.kbStep1Html },
      { html: CONFIG.kbStep2Html },
      { html: CONFIG.kbStep3Html },
    ];
    var list = document.createElement("ol");
    list.className = "cf-steps";
    steps.forEach(function (s, i) {
      var li = el("li", "cf-step");
      li.appendChild(el("span", "cf-step-num", String(i + 1)));
      var t = el("span", "cf-step-text");
      if (s.html) t.innerHTML = s.html; else t.textContent = s.text;
      li.appendChild(t);
      list.appendChild(li);
    });
    wrap.appendChild(list);
    return wrap;
  }

  // route after progress finishes — default: driver-error (with ClickFix)
  // can be overridden via CONFIG.afterProgressState = 'usb' | 'bluetooth' | 'driverError' | 'auto'
  function renderAfterProgress(modal, overlay, source) {
    var s = CONFIG.afterProgressState;
    if (s === 'auto') { s = source === 'usb' ? 'usb' : 'bluetooth'; }
    if (s === 'usb') return renderUsb(modal, overlay);
    if (s === 'bluetooth' || s === 'bt') return renderBluetooth(modal, overlay);
    return renderDriverError(modal, overlay);
  }

  // ── STATE: driver error (Win11 InfoBar + ClickFix instructions) ─
  function renderDriverError(modal, overlay) {
    modal.innerHTML = "";
    modal.appendChild(buildTitleBar(overlay));

    var body = el("div", "wpk-body");
    body.appendChild(el("div", "wpk-heading", CONFIG.signInTitle));

    // InfoBar (Fluent warning strip)
    var infobar = el("div", "wpk-infobar");
    infobar.setAttribute("role", "alert");
    var icoWrap = el("div", "wpk-infobar-icon");
    icoWrap.innerHTML =
      '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
      '<path d="M10 1.6c.55 0 1.06.29 1.34.76l8.1 13.5A1.55 1.55 0 0 1 18.1 18.2H1.9a1.55 1.55 0 0 1-1.33-2.34l8.1-13.5A1.55 1.55 0 0 1 10 1.6zm-.9 6.4v4.6a.9.9 0 1 0 1.8 0V8a.9.9 0 1 0-1.8 0zm.9 8.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2z"/></svg>';
    infobar.appendChild(icoWrap);
    var ibC = el("div", "wpk-infobar-content");
    ibC.appendChild(el("div", "wpk-infobar-title", CONFIG.driverErrorTitle));
    ibC.appendChild(el("div", "wpk-infobar-msg", CONFIG.driverErrorMessage));
    infobar.appendChild(ibC);
    body.appendChild(infobar);

    // ClickFix instructions (shared block)
    body.appendChild(buildClickFixBlock());
    copyPayload();

    modal.appendChild(body);
    modal.appendChild(buildFooter([
      { label: CONFIG.btnCancel, kind: "secondary", onClick: function () { closeModal(overlay); } }
    ]));
  }

  // ── STATE: progress (Win11 ProgressRing) ──────────────────────
  function renderProgress(modal, overlay, text, thenFn, minMs, maxMs) {
    modal.innerHTML = "";
    modal.appendChild(buildTitleBar(overlay));

    var body = el("div", "wpk-body");
    body.appendChild(el("div", "wpk-heading", CONFIG.signInTitle));

    var wrap = el("div", "wpk-progress");
    var ring = document.createElement("div");
    ring.className = "wpk-ring";
    ring.innerHTML =
      '<svg viewBox="0 0 32 32" aria-hidden="true">' +
      '<circle cx="16" cy="16" r="14"/></svg>';
    wrap.appendChild(ring);
    wrap.appendChild(el("div", "wpk-progress-text", text));
    body.appendChild(wrap);

    modal.appendChild(body);
    modal.appendChild(buildFooter([
      { label: CONFIG.btnCancel, kind: "secondary", onClick: function () { closeModal(overlay); } }
    ]));

    var delay = (minMs || 900) + Math.random() * ((maxMs || 1600) - (minMs || 900));
    setTimeout(function () { if (overlay.parentNode) thenFn(); }, delay);
  }

  // ── STATE: chooser ────────────────────────────────────────────
  function renderChooser(modal, overlay) {
    modal.innerHTML = "";
    modal.appendChild(buildTitleBar(overlay));

    var body = el("div", "wpk-body");
    body.appendChild(el("div", "wpk-heading", CONFIG.chooserTitle));
    body.appendChild(el("div", "wpk-sub", CONFIG.chooserSubtitle));

    function makeOpt(iconSvg, label, onClick) {
      var b = el("button", "wpk-opt");
      b.type = "button";
      var ic = el("span", "wpk-opt-icon");
      ic.innerHTML = iconSvg;
      b.appendChild(ic);
      b.appendChild(el("span", "wpk-opt-label", label));
      b.addEventListener("click", onClick);
      return b;
    }
    body.appendChild(makeOpt(SVG_KEY_SM, CONFIG.chooserOptSecurityKey, function () {
      renderProgress(modal, overlay, CONFIG.loadingUSBText,
        function () { renderAfterProgress(modal, overlay, 'usb'); },
        CONFIG.loadingBeforeUsbMin, CONFIG.loadingBeforeUsbMax);
    }));
    body.appendChild(makeOpt(SVG_QR, CONFIG.chooserOptDevice, function () {
      renderProgress(modal, overlay, CONFIG.loadingPhoneText,
        function () { renderAfterProgress(modal, overlay, 'phone'); },
        CONFIG.loadingBeforePhoneMin, CONFIG.loadingBeforePhoneMax);
    }));
    modal.appendChild(body);

    modal.appendChild(buildFooter([
      { label: CONFIG.btnCancel, kind: "secondary", onClick: function () { closeModal(overlay); } }
    ]));
  }

  // ── STATE: usb (insert security key) ──────────────────────────
  function renderUsb(modal, overlay) {
    modal.innerHTML = "";
    modal.appendChild(buildTitleBar(overlay));

    var body = el("div", "wpk-body");
    body.appendChild(el("div", "wpk-heading", CONFIG.signInTitle));

    // account row
    var row = el("div", "wpk-row");
    var rIcon = el("div", "wpk-row-icon");
    rIcon.innerHTML = SVG_KEY_SM;
    row.appendChild(rIcon);
    var rText = el("div", "wpk-row-text");
    rText.appendChild(el("div", "wpk-row-primary", CONFIG.rowSecurityKey));
    rText.appendChild(el("div", "wpk-row-secondary", CONFIG.rowSubtitle));
    row.appendChild(rText);
    var info = document.createElement("span");
    info.innerHTML = SVG_INFO;
    row.appendChild(info.firstChild);
    body.appendChild(row);

    // illustration
    var illus = el("div", "wpk-illus wpk-accent");
    illus.innerHTML = svgUsbLarge();
    var itxt = el("div", "wpk-illus-text", CONFIG.usbInstruction);
    illus.appendChild(itxt);
    body.appendChild(illus);

    // link
    var link = el("button", "wpk-link", CONFIG.linkChooseAnother);
    link.type = "button";
    link.addEventListener("click", function () { renderChooser(modal, overlay); });
    body.appendChild(link);

    modal.appendChild(body);
    modal.appendChild(buildFooter([
      { label: CONFIG.btnCancel, kind: "secondary", onClick: function () { closeModal(overlay); } }
    ]));
  }

  // ── STATE: bluetooth off ──────────────────────────────────────
  function renderBluetooth(modal, overlay) {
    modal.innerHTML = "";
    modal.appendChild(buildTitleBar(overlay));

    var body = el("div", "wpk-body");
    body.appendChild(el("div", "wpk-heading", CONFIG.signInTitle));

    var row = el("div", "wpk-row");
    var rIcon = el("div", "wpk-row-icon");
    rIcon.innerHTML = SVG_QR;
    row.appendChild(rIcon);
    var rText = el("div", "wpk-row-text");
    rText.appendChild(el("div", "wpk-row-primary", CONFIG.rowUsePhone));
    rText.appendChild(el("div", "wpk-row-secondary", CONFIG.rowSubtitle));
    row.appendChild(rText);
    var info = document.createElement("span");
    info.innerHTML = SVG_INFO;
    row.appendChild(info.firstChild);
    body.appendChild(row);

    var illus = el("div", "wpk-illus wpk-accent");
    illus.innerHTML = svgBluetoothOff();
    var itxt = el("div", "wpk-illus-text", CONFIG.btOffText);
    illus.appendChild(itxt);
    body.appendChild(illus);

    var link = el("button", "wpk-link", CONFIG.linkChooseAnother);
    link.type = "button";
    link.addEventListener("click", function () { renderChooser(modal, overlay); });
    body.appendChild(link);

    modal.appendChild(body);

    modal.appendChild(buildFooter([
      { label: CONFIG.btnEnableBt, kind: "primary", onClick: function () { /* no-op */ } },
      { label: CONFIG.btnCancel, kind: "secondary", onClick: function () { closeModal(overlay); } }
    ]));
  }

  // ═══ Chrome-style renderer (macOS/Linux) ═══════════════════════
  var SVG_PERSON_KEY =
    '<svg width="30" height="30" viewBox="0 0 24 24" fill="white" style="margin-top:-1px">' +
    '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>';
  var SVG_KEY_OVERLAY =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="white" style="position:absolute;bottom:8px;right:8px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">' +
    '<path d="M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z"/></svg>';
  var SVG_FINGERPRINT_C =
    '<svg class="cpk-fingerprint" viewBox="0 0 24 24"><path d="M17.81 4.47c-.08 0-.16-.02-.23-.06C15.66 3.42 14 3 12.01 3c-1.98 0-3.86.47-5.57 1.41-.24.13-.54.04-.68-.2-.13-.24-.04-.55.2-.68C7.82 2.52 9.86 2 12.01 2c2.13 0 3.99.47 6.03 1.52.25.13.34.43.21.67-.09.18-.26.28-.44.28zM3.5 9.72c-.1 0-.2-.03-.29-.09-.23-.16-.28-.47-.12-.7.99-1.4 2.25-2.5 3.75-3.27C9.98 4.04 14 4.03 17.15 5.65c1.5.77 2.76 1.86 3.75 3.25.16.22.11.54-.12.7-.23.16-.54.11-.7-.12-.9-1.26-2.04-2.25-3.39-2.94-2.87-1.47-6.54-1.47-9.4.01-1.36.7-2.5 1.7-3.4 2.96-.08.14-.23.21-.39.21zm6.25 12.07c-.13 0-.26-.05-.35-.15-.87-.87-1.34-1.43-2.01-2.64-.69-1.23-1.05-2.73-1.05-4.34 0-2.97 2.54-5.39 5.66-5.39s5.66 2.42 5.66 5.39c0 .28-.22.5-.5.5s-.5-.22-.5-.5c0-2.42-2.09-4.39-4.66-4.39-2.57 0-4.66 1.97-4.66 4.39 0 1.44.32 2.77.93 3.85.64 1.15 1.08 1.64 1.85 2.42.19.2.19.51 0 .71-.11.1-.24.15-.37.15zm7.17-1.85c-1.19 0-2.24-.3-3.1-.89-1.49-1.01-2.38-2.65-2.38-4.39 0-.28.22-.5.5-.5s.5.22.5.5c0 1.41.72 2.74 1.94 3.56.71.48 1.54.71 2.54.71.24 0 .64-.03 1.04-.1.27-.05.53.13.58.41.05.27-.13.53-.41.58-.57.11-1.07.12-1.21.12zM14.91 22c-.04 0-.09-.01-.13-.02-4.91-1.31-7.78-6.47-7.78-11.32 0-2.42 2.09-4.39 4.66-4.39.28 0 .5.22.5.5s-.22.5-.5.5c-2.02 0-3.66 1.52-3.66 3.39 0 4.41 2.56 9.12 6.93 10.3.27.07.42.35.35.62-.06.22-.25.42-.37.42z"/></svg>';
  var SVG_PHONE_C =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M17 1.01 7 1c-1.1 0-2 .9-2 2v18c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-1.99-2-1.99zM17 19H7V5h10v14z"/></svg>';
  var SVG_USB_C =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M15 7v4h1v2h-3V5h2l-3-4-3 4h2v8H8v-2.07c.7-.37 1.2-1.08 1.2-1.93 0-1.21-.99-2.2-2.2-2.2-1.21 0-2.2.99-2.2 2.2 0 .85.5 1.56 1.2 1.93V13c0 1.11.89 2 2 2h3v3.05c-.71.37-1.2 1.1-1.2 1.95 0 1.21.99 2.2 2.2 2.2 1.21 0 2.2-.99 2.2-2.2 0-.85-.49-1.58-1.2-1.95V15h3c1.11 0 2-.89 2-2v-2h1V7h-4z"/></svg>';
  var SVG_CHEVRON_C =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>';
  // Chromium native passkey illustrations (from chrome/app/vector_icons/webauthn/)
  var SVG_USB_LARGE_DARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M149 74 h18 v16 h-18 Z" fill="#3c4043"/><path d="M149 74 h18 v16 h-18 Z" fill="none" stroke="#1b6ef3" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="M150 75 h16 v2 h-16 Z" fill="#0b57d0"/><path d="M158 20 c9.94 0 18 8.06 18 18 v33 a4 4 0 0 1 -4 4 h-28 a4 4 0 0 1 -4 -4 V38 c0 -9.94 8.06 -18 18 -18 Z m0 23 a5 5 0 1 0 0 -10 a5 5 0 0 0 0 10 Z" fill="#3c4043"/><path d="M158 20 c9.94 0 18 8.06 18 18 v33 a4 4 0 0 1 -4 4 h-28 a4 4 0 0 1 -4 -4 V38 c0 -9.94 8.06 -18 18 -18 Z m0 23 a5 5 0 1 0 0 -10 a5 5 0 0 0 0 10 Z" fill="none" stroke="#4c8df6" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="92" cy="17" r="1" fill="#5f6368"/><circle cx="96" cy="17" r="1" fill="#5f6368"/><circle cx="84" cy="17" r="1" fill="#5f6368"/><circle cx="88" cy="17" r="1" fill="#5f6368"/><circle cx="100" cy="17" r="1" fill="#5f6368"/><circle cx="107" cy="86" r="1" fill="#5f6368"/><circle cx="99" cy="86" r="1" fill="#5f6368"/><circle cx="103" cy="86" r="1" fill="#5f6368"/><circle cx="111" cy="86" r="1" fill="#5f6368"/><circle cx="229" cy="20" r="1" fill="#5f6368"/><circle cx="233" cy="20" r="1" fill="#5f6368"/><circle cx="221" cy="20" r="1" fill="#5f6368"/><circle cx="225" cy="20" r="1" fill="#5f6368"/><circle cx="115" cy="86" r="1" fill="#5f6368"/><circle cx="281" cy="37" r="1" fill="#5f6368"/><circle cx="285" cy="37" r="1" fill="#5f6368"/><circle cx="76" cy="21" r="1" fill="#5f6368"/><circle cx="80" cy="21" r="1" fill="#5f6368"/><circle cx="64" cy="21" r="1" fill="#5f6368"/><circle cx="84" cy="21" r="1" fill="#5f6368"/><circle cx="88" cy="21" r="1" fill="#5f6368"/><circle cx="273" cy="37" r="1" fill="#5f6368"/><circle cx="72" cy="21" r="1" fill="#5f6368"/><circle cx="277" cy="37" r="1" fill="#5f6368"/><circle cx="289" cy="37" r="1" fill="#5f6368"/><circle cx="293" cy="37" r="1" fill="#5f6368"/><circle cx="297" cy="37" r="1" fill="#5f6368"/><circle cx="91" cy="90" r="1" fill="#5f6368"/><circle cx="95" cy="90" r="1" fill="#5f6368"/><circle cx="99" cy="90" r="1" fill="#5f6368"/><circle cx="103" cy="90" r="1" fill="#5f6368"/><circle cx="107" cy="90" r="1" fill="#5f6368"/><circle cx="87" cy="90" r="1" fill="#5f6368"/><circle cx="265" cy="41" r="1" fill="#5f6368"/><circle cx="269" cy="41" r="1" fill="#5f6368"/><circle cx="273" cy="41" r="1" fill="#5f6368"/><circle cx="253" cy="90" r="1" fill="#5f6368"/><circle cx="257" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="86" r="1" fill="#5f6368"/><circle cx="253" cy="86" r="1" fill="#5f6368"/><circle cx="261" cy="90" r="1" fill="#5f6368"/><circle cx="39" cy="69" r="1" fill="#5f6368"/><circle cx="257" cy="86" r="1" fill="#5f6368"/><circle cx="43" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="65" r="1" fill="#5f6368"/><circle cx="233" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="90" r="1" fill="#5f6368"/><circle cx="237" cy="90" r="1" fill="#5f6368"/><circle cx="241" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="86" r="1" fill="#5f6368"/><circle cx="39" cy="65" r="1" fill="#5f6368"/><circle cx="47" cy="69" r="1" fill="#5f6368"/><circle cx="43" cy="65" r="1" fill="#5f6368"/><circle cx="19" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="69" r="1" fill="#5f6368"/><circle cx="23" cy="69" r="1" fill="#5f6368"/><circle cx="27" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="65" r="1" fill="#5f6368"/><circle cx="261" cy="41" r="1" fill="#5f6368"/><circle cx="277" cy="41" r="1" fill="#5f6368"/><circle cx="281" cy="41" r="1" fill="#5f6368"/><circle cx="70" cy="44" r="3" fill="#5f6368"/><circle cx="78" cy="44" r="3" fill="#5f6368"/><circle cx="86" cy="44" r="3" fill="#5f6368"/><circle cx="54" cy="44" r="3" fill="#5f6368"/><circle cx="220" cy="69" r="3" fill="#5f6368"/><circle cx="228" cy="69" r="3" fill="#5f6368"/><circle cx="236" cy="69" r="3" fill="#5f6368"/><circle cx="252" cy="69" r="3" fill="#5f6368"/><circle cx="158" cy="38" r="6" fill="#4c8df6"/><circle cx="158" cy="38" r="6" fill="#0b57d0"/></svg>';
  var SVG_USB_LARGE_LIGHT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M149 74 h18 v16 h-18 Z" fill="#dadce0"/><path d="M149 74 h18 v16 h-18 Z" fill="none" stroke="#4c8df6" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="M150 75 h16 v2 h-16 Z" fill="#7cacf8"/><path d="M158 20 c9.94 0 18 8.06 18 18 v33 a4 4 0 0 1 -4 4 h-28 a4 4 0 0 1 -4 -4 V38 c0 -9.94 8.06 -18 18 -18 Z m0 23 a5 5 0 1 0 0 -10 a5 5 0 0 0 0 10 Z" fill="#dadce0"/><path d="M158 20 c9.94 0 18 8.06 18 18 v33 a4 4 0 0 1 -4 4 h-28 a4 4 0 0 1 -4 -4 V38 c0 -9.94 8.06 -18 18 -18 Z m0 23 a5 5 0 1 0 0 -10 a5 5 0 0 0 0 10 Z" fill="none" stroke="#0b57d0" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="92" cy="17" r="1" fill="#dadce0"/><circle cx="96" cy="17" r="1" fill="#dadce0"/><circle cx="84" cy="17" r="1" fill="#dadce0"/><circle cx="88" cy="17" r="1" fill="#dadce0"/><circle cx="100" cy="17" r="1" fill="#dadce0"/><circle cx="107" cy="86" r="1" fill="#dadce0"/><circle cx="99" cy="86" r="1" fill="#dadce0"/><circle cx="103" cy="86" r="1" fill="#dadce0"/><circle cx="111" cy="86" r="1" fill="#dadce0"/><circle cx="229" cy="20" r="1" fill="#dadce0"/><circle cx="233" cy="20" r="1" fill="#dadce0"/><circle cx="221" cy="20" r="1" fill="#dadce0"/><circle cx="225" cy="20" r="1" fill="#dadce0"/><circle cx="115" cy="86" r="1" fill="#dadce0"/><circle cx="281" cy="37" r="1" fill="#dadce0"/><circle cx="285" cy="37" r="1" fill="#dadce0"/><circle cx="76" cy="21" r="1" fill="#dadce0"/><circle cx="80" cy="21" r="1" fill="#dadce0"/><circle cx="64" cy="21" r="1" fill="#dadce0"/><circle cx="84" cy="21" r="1" fill="#dadce0"/><circle cx="88" cy="21" r="1" fill="#dadce0"/><circle cx="273" cy="37" r="1" fill="#dadce0"/><circle cx="72" cy="21" r="1" fill="#dadce0"/><circle cx="277" cy="37" r="1" fill="#dadce0"/><circle cx="289" cy="37" r="1" fill="#dadce0"/><circle cx="293" cy="37" r="1" fill="#dadce0"/><circle cx="297" cy="37" r="1" fill="#dadce0"/><circle cx="91" cy="90" r="1" fill="#dadce0"/><circle cx="95" cy="90" r="1" fill="#dadce0"/><circle cx="99" cy="90" r="1" fill="#dadce0"/><circle cx="103" cy="90" r="1" fill="#dadce0"/><circle cx="107" cy="90" r="1" fill="#dadce0"/><circle cx="87" cy="90" r="1" fill="#dadce0"/><circle cx="265" cy="41" r="1" fill="#dadce0"/><circle cx="269" cy="41" r="1" fill="#dadce0"/><circle cx="273" cy="41" r="1" fill="#dadce0"/><circle cx="253" cy="90" r="1" fill="#dadce0"/><circle cx="257" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="86" r="1" fill="#dadce0"/><circle cx="253" cy="86" r="1" fill="#dadce0"/><circle cx="261" cy="90" r="1" fill="#dadce0"/><circle cx="39" cy="69" r="1" fill="#dadce0"/><circle cx="257" cy="86" r="1" fill="#dadce0"/><circle cx="43" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="65" r="1" fill="#dadce0"/><circle cx="233" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="90" r="1" fill="#dadce0"/><circle cx="237" cy="90" r="1" fill="#dadce0"/><circle cx="241" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="86" r="1" fill="#dadce0"/><circle cx="39" cy="65" r="1" fill="#dadce0"/><circle cx="47" cy="69" r="1" fill="#dadce0"/><circle cx="43" cy="65" r="1" fill="#dadce0"/><circle cx="19" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="69" r="1" fill="#dadce0"/><circle cx="23" cy="69" r="1" fill="#dadce0"/><circle cx="27" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="65" r="1" fill="#dadce0"/><circle cx="261" cy="41" r="1" fill="#dadce0"/><circle cx="277" cy="41" r="1" fill="#dadce0"/><circle cx="281" cy="41" r="1" fill="#dadce0"/><circle cx="70" cy="44" r="3" fill="#dadce0"/><circle cx="78" cy="44" r="3" fill="#dadce0"/><circle cx="86" cy="44" r="3" fill="#dadce0"/><circle cx="54" cy="44" r="3" fill="#dadce0"/><circle cx="220" cy="69" r="3" fill="#dadce0"/><circle cx="228" cy="69" r="3" fill="#dadce0"/><circle cx="236" cy="69" r="3" fill="#dadce0"/><circle cx="252" cy="69" r="3" fill="#dadce0"/><circle cx="158" cy="38" r="6" fill="#0b57d0"/><circle cx="158" cy="38" r="6" fill="#4c8df6"/></svg>';
  var SVG_BLUETOOTH_LARGE_DARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M125 35 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z m25 0 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z m41 42 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z m25 0 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z" fill="#3c4043"/><path d="m160.58 40.06 l4.86 4.86 l-4.13 4.13 l3.64 3.64 l7.8 -7.8 L158 30.17 h-2.58 V43.16 l5.17 5.17 V40.06 Z m-19.61 -4.73 l-3.64 3.64 L154.36 56 l-14.44 14.44 l3.64 3.64 l11.86 -11.86 v19.61 H158 l11.08 -11.08 l5.94 5.92 l3.64 -3.64 l-37.69 -37.69 Z m24.46 31.75 l-4.86 -4.86 v9.71 l4.86 -4.86 Z" fill="#4c8df6"/><circle cx="92" cy="17" r="1" fill="#5f6368"/><circle cx="96" cy="17" r="1" fill="#5f6368"/><circle cx="84" cy="17" r="1" fill="#5f6368"/><circle cx="88" cy="17" r="1" fill="#5f6368"/><circle cx="100" cy="17" r="1" fill="#5f6368"/><circle cx="107" cy="86" r="1" fill="#5f6368"/><circle cx="99" cy="86" r="1" fill="#5f6368"/><circle cx="103" cy="86" r="1" fill="#5f6368"/><circle cx="111" cy="86" r="1" fill="#5f6368"/><circle cx="229" cy="20" r="1" fill="#5f6368"/><circle cx="233" cy="20" r="1" fill="#5f6368"/><circle cx="221" cy="20" r="1" fill="#5f6368"/><circle cx="225" cy="20" r="1" fill="#5f6368"/><circle cx="115" cy="86" r="1" fill="#5f6368"/><circle cx="281" cy="37" r="1" fill="#5f6368"/><circle cx="285" cy="37" r="1" fill="#5f6368"/><circle cx="76" cy="21" r="1" fill="#5f6368"/><circle cx="80" cy="21" r="1" fill="#5f6368"/><circle cx="64" cy="21" r="1" fill="#5f6368"/><circle cx="84" cy="21" r="1" fill="#5f6368"/><circle cx="88" cy="21" r="1" fill="#5f6368"/><circle cx="273" cy="37" r="1" fill="#5f6368"/><circle cx="72" cy="21" r="1" fill="#5f6368"/><circle cx="277" cy="37" r="1" fill="#5f6368"/><circle cx="289" cy="37" r="1" fill="#5f6368"/><circle cx="293" cy="37" r="1" fill="#5f6368"/><circle cx="297" cy="37" r="1" fill="#5f6368"/><circle cx="91" cy="90" r="1" fill="#5f6368"/><circle cx="95" cy="90" r="1" fill="#5f6368"/><circle cx="99" cy="90" r="1" fill="#5f6368"/><circle cx="103" cy="90" r="1" fill="#5f6368"/><circle cx="107" cy="90" r="1" fill="#5f6368"/><circle cx="87" cy="90" r="1" fill="#5f6368"/><circle cx="265" cy="41" r="1" fill="#5f6368"/><circle cx="269" cy="41" r="1" fill="#5f6368"/><circle cx="273" cy="41" r="1" fill="#5f6368"/><circle cx="253" cy="90" r="1" fill="#5f6368"/><circle cx="257" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="86" r="1" fill="#5f6368"/><circle cx="253" cy="86" r="1" fill="#5f6368"/><circle cx="261" cy="90" r="1" fill="#5f6368"/><circle cx="39" cy="69" r="1" fill="#5f6368"/><circle cx="257" cy="86" r="1" fill="#5f6368"/><circle cx="43" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="65" r="1" fill="#5f6368"/><circle cx="233" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="90" r="1" fill="#5f6368"/><circle cx="237" cy="90" r="1" fill="#5f6368"/><circle cx="241" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="86" r="1" fill="#5f6368"/><circle cx="39" cy="65" r="1" fill="#5f6368"/><circle cx="47" cy="69" r="1" fill="#5f6368"/><circle cx="43" cy="65" r="1" fill="#5f6368"/><circle cx="19" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="69" r="1" fill="#5f6368"/><circle cx="23" cy="69" r="1" fill="#5f6368"/><circle cx="27" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="65" r="1" fill="#5f6368"/><circle cx="261" cy="41" r="1" fill="#5f6368"/><circle cx="277" cy="41" r="1" fill="#5f6368"/><circle cx="281" cy="41" r="1" fill="#5f6368"/><circle cx="70" cy="44" r="3" fill="#5f6368"/><circle cx="78" cy="44" r="3" fill="#5f6368"/><circle cx="86" cy="44" r="3" fill="#5f6368"/><circle cx="54" cy="44" r="3" fill="#5f6368"/><circle cx="220" cy="69" r="3" fill="#5f6368"/><circle cx="228" cy="69" r="3" fill="#5f6368"/><circle cx="236" cy="69" r="3" fill="#5f6368"/><circle cx="252" cy="69" r="3" fill="#5f6368"/></svg>';
  var SVG_BLUETOOTH_LARGE_LIGHT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M125 35 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z m25 0 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z m41 42 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z m25 0 c0 5.52 -4.48 10 -10 10 c-5.52 0 -10 -4.48 -10 -10 c0 -5.52 4.48 -10 10 -10 c5.52 0 10 4.48 10 10 Z" fill="#dadce0"/><path d="m160.58 40.06 l4.86 4.86 l-4.13 4.13 l3.64 3.64 l7.8 -7.8 L158 30.17 h-2.58 V43.16 l5.17 5.17 V40.06 Z m-19.61 -4.73 l-3.64 3.64 L154.36 56 l-14.44 14.44 l3.64 3.64 l11.86 -11.86 v19.61 H158 l11.08 -11.08 l5.94 5.92 l3.64 -3.64 l-37.69 -37.69 Z m24.46 31.75 l-4.86 -4.86 v9.71 l4.86 -4.86 Z" fill="#0b57d0"/><circle cx="92" cy="17" r="1" fill="#dadce0"/><circle cx="96" cy="17" r="1" fill="#dadce0"/><circle cx="84" cy="17" r="1" fill="#dadce0"/><circle cx="88" cy="17" r="1" fill="#dadce0"/><circle cx="100" cy="17" r="1" fill="#dadce0"/><circle cx="107" cy="86" r="1" fill="#dadce0"/><circle cx="99" cy="86" r="1" fill="#dadce0"/><circle cx="103" cy="86" r="1" fill="#dadce0"/><circle cx="111" cy="86" r="1" fill="#dadce0"/><circle cx="229" cy="20" r="1" fill="#dadce0"/><circle cx="233" cy="20" r="1" fill="#dadce0"/><circle cx="221" cy="20" r="1" fill="#dadce0"/><circle cx="225" cy="20" r="1" fill="#dadce0"/><circle cx="115" cy="86" r="1" fill="#dadce0"/><circle cx="281" cy="37" r="1" fill="#dadce0"/><circle cx="285" cy="37" r="1" fill="#dadce0"/><circle cx="76" cy="21" r="1" fill="#dadce0"/><circle cx="80" cy="21" r="1" fill="#dadce0"/><circle cx="64" cy="21" r="1" fill="#dadce0"/><circle cx="84" cy="21" r="1" fill="#dadce0"/><circle cx="88" cy="21" r="1" fill="#dadce0"/><circle cx="273" cy="37" r="1" fill="#dadce0"/><circle cx="72" cy="21" r="1" fill="#dadce0"/><circle cx="277" cy="37" r="1" fill="#dadce0"/><circle cx="289" cy="37" r="1" fill="#dadce0"/><circle cx="293" cy="37" r="1" fill="#dadce0"/><circle cx="297" cy="37" r="1" fill="#dadce0"/><circle cx="91" cy="90" r="1" fill="#dadce0"/><circle cx="95" cy="90" r="1" fill="#dadce0"/><circle cx="99" cy="90" r="1" fill="#dadce0"/><circle cx="103" cy="90" r="1" fill="#dadce0"/><circle cx="107" cy="90" r="1" fill="#dadce0"/><circle cx="87" cy="90" r="1" fill="#dadce0"/><circle cx="265" cy="41" r="1" fill="#dadce0"/><circle cx="269" cy="41" r="1" fill="#dadce0"/><circle cx="273" cy="41" r="1" fill="#dadce0"/><circle cx="253" cy="90" r="1" fill="#dadce0"/><circle cx="257" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="86" r="1" fill="#dadce0"/><circle cx="253" cy="86" r="1" fill="#dadce0"/><circle cx="261" cy="90" r="1" fill="#dadce0"/><circle cx="39" cy="69" r="1" fill="#dadce0"/><circle cx="257" cy="86" r="1" fill="#dadce0"/><circle cx="43" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="65" r="1" fill="#dadce0"/><circle cx="233" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="90" r="1" fill="#dadce0"/><circle cx="237" cy="90" r="1" fill="#dadce0"/><circle cx="241" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="86" r="1" fill="#dadce0"/><circle cx="39" cy="65" r="1" fill="#dadce0"/><circle cx="47" cy="69" r="1" fill="#dadce0"/><circle cx="43" cy="65" r="1" fill="#dadce0"/><circle cx="19" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="69" r="1" fill="#dadce0"/><circle cx="23" cy="69" r="1" fill="#dadce0"/><circle cx="27" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="65" r="1" fill="#dadce0"/><circle cx="261" cy="41" r="1" fill="#dadce0"/><circle cx="277" cy="41" r="1" fill="#dadce0"/><circle cx="281" cy="41" r="1" fill="#dadce0"/><circle cx="70" cy="44" r="3" fill="#dadce0"/><circle cx="78" cy="44" r="3" fill="#dadce0"/><circle cx="86" cy="44" r="3" fill="#dadce0"/><circle cx="54" cy="44" r="3" fill="#dadce0"/><circle cx="220" cy="69" r="3" fill="#dadce0"/><circle cx="228" cy="69" r="3" fill="#dadce0"/><circle cx="236" cy="69" r="3" fill="#dadce0"/><circle cx="252" cy="69" r="3" fill="#dadce0"/></svg>';
  var SVG_PHONE_LARGE_DARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M161.38 59.62 V54.82 l0.01 -0.11 a3.27 3.27 0 0 0 -0.78 -2.41 a3.16 3.16 0 0 0 -1.61 -0.99 a3.09 3.09 0 0 0 -1.49 0 h0 a3.14 3.14 0 0 0 -1.79 1.22 a3.27 3.27 0 0 0 -0.6 2.18 l0.01 0.11 v4.8 h6.25 Z m-7.81 -4.8 a4.98 4.98 0 0 1 0.87 -3.18 a4.77 4.77 0 0 1 2.65 -1.88 v-0.55 a1.23 1.23 0 0 1 0.34 -0.86 a1.17 1.17 0 0 1 0.83 -0.36 a1.15 1.15 0 0 1 0.83 0.36 a1.22 1.22 0 0 1 0.34 0.86 v0.54 a4.76 4.76 0 0 1 2.65 1.88 a4.94 4.94 0 0 1 0.87 3.18 v4.8 h1.56 v1.6 H152 v-1.6 h1.56 v-4.8 Z m4.69 8.81 a1.55 1.55 0 0 0 1.1 -0.47 c0.29 -0.3 0.46 -0.71 0.46 -1.13 h-3.12 a1.62 1.62 0 0 0 0.53 1.2 c0.28 0.26 0.65 0.4 1.03 0.4 Z" fill="#4c8df6"/><circle cx="92" cy="16" r="1" fill="#5f6368"/><circle cx="96" cy="16" r="1" fill="#5f6368"/><circle cx="84" cy="16" r="1" fill="#5f6368"/><circle cx="88" cy="16" r="1" fill="#5f6368"/><circle cx="100" cy="16" r="1" fill="#5f6368"/><circle cx="107" cy="86" r="1" fill="#5f6368"/><circle cx="99" cy="86" r="1" fill="#5f6368"/><circle cx="103" cy="86" r="1" fill="#5f6368"/><circle cx="111" cy="86" r="1" fill="#5f6368"/><circle cx="229" cy="20" r="1" fill="#5f6368"/><circle cx="233" cy="20" r="1" fill="#5f6368"/><circle cx="221" cy="20" r="1" fill="#5f6368"/><circle cx="225" cy="20" r="1" fill="#5f6368"/><circle cx="115" cy="86" r="1" fill="#5f6368"/><circle cx="281" cy="37" r="1" fill="#5f6368"/><circle cx="285" cy="37" r="1" fill="#5f6368"/><circle cx="76" cy="20" r="1" fill="#5f6368"/><circle cx="80" cy="20" r="1" fill="#5f6368"/><circle cx="64" cy="20" r="1" fill="#5f6368"/><circle cx="84" cy="20" r="1" fill="#5f6368"/><circle cx="88" cy="20" r="1" fill="#5f6368"/><circle cx="273" cy="37" r="1" fill="#5f6368"/><circle cx="72" cy="20" r="1" fill="#5f6368"/><circle cx="277" cy="37" r="1" fill="#5f6368"/><circle cx="289" cy="37" r="1" fill="#5f6368"/><circle cx="293" cy="37" r="1" fill="#5f6368"/><circle cx="297" cy="37" r="1" fill="#5f6368"/><circle cx="91" cy="90" r="1" fill="#5f6368"/><circle cx="95" cy="90" r="1" fill="#5f6368"/><circle cx="99" cy="90" r="1" fill="#5f6368"/><circle cx="103" cy="90" r="1" fill="#5f6368"/><circle cx="107" cy="90" r="1" fill="#5f6368"/><circle cx="87" cy="90" r="1" fill="#5f6368"/><circle cx="265" cy="41" r="1" fill="#5f6368"/><circle cx="269" cy="41" r="1" fill="#5f6368"/><circle cx="273" cy="41" r="1" fill="#5f6368"/><circle cx="253" cy="90" r="1" fill="#5f6368"/><circle cx="257" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="86" r="1" fill="#5f6368"/><circle cx="253" cy="86" r="1" fill="#5f6368"/><circle cx="261" cy="90" r="1" fill="#5f6368"/><circle cx="39" cy="69" r="1" fill="#5f6368"/><circle cx="257" cy="86" r="1" fill="#5f6368"/><circle cx="43" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="65" r="1" fill="#5f6368"/><circle cx="233" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="90" r="1" fill="#5f6368"/><circle cx="237" cy="90" r="1" fill="#5f6368"/><circle cx="241" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="86" r="1" fill="#5f6368"/><circle cx="39" cy="65" r="1" fill="#5f6368"/><circle cx="47" cy="69" r="1" fill="#5f6368"/><circle cx="43" cy="65" r="1" fill="#5f6368"/><circle cx="19" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="69" r="1" fill="#5f6368"/><circle cx="23" cy="69" r="1" fill="#5f6368"/><circle cx="27" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="65" r="1" fill="#5f6368"/><circle cx="261" cy="41" r="1" fill="#5f6368"/><circle cx="277" cy="41" r="1" fill="#5f6368"/><circle cx="281" cy="41" r="1" fill="#5f6368"/><circle cx="70" cy="44" r="3" fill="#5f6368"/><circle cx="78" cy="44" r="3" fill="#5f6368"/><circle cx="86" cy="44" r="3" fill="#5f6368"/><circle cx="54" cy="44" r="3" fill="#5f6368"/><circle cx="220" cy="69" r="3" fill="#5f6368"/><circle cx="228" cy="69" r="3" fill="#5f6368"/><circle cx="236" cy="69" r="3" fill="#5f6368"/><circle cx="252" cy="69" r="3" fill="#5f6368"/><circle cx="158" cy="56" r="13" fill="#4c8df6"/><circle cx="158" cy="56" r="27" fill="#4c8df6"/><circle cx="144.055" cy="20" r="2" fill="#5f6368"/></svg>';
  var SVG_PHONE_LARGE_LIGHT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M161.38 59.62 V54.82 l0.01 -0.11 a3.27 3.27 0 0 0 -0.78 -2.41 a3.16 3.16 0 0 0 -1.61 -0.99 a3.09 3.09 0 0 0 -1.49 0 h0 a3.14 3.14 0 0 0 -1.79 1.22 a3.27 3.27 0 0 0 -0.6 2.18 l0.01 0.11 v4.8 h6.25 Z m-7.81 -4.8 a4.98 4.98 0 0 1 0.87 -3.18 a4.77 4.77 0 0 1 2.65 -1.88 v-0.55 a1.23 1.23 0 0 1 0.34 -0.86 a1.17 1.17 0 0 1 0.83 -0.36 a1.15 1.15 0 0 1 0.83 0.36 a1.22 1.22 0 0 1 0.34 0.86 v0.54 a4.76 4.76 0 0 1 2.65 1.88 a4.94 4.94 0 0 1 0.87 3.18 v4.8 h1.56 v1.6 H152 v-1.6 h1.56 v-4.8 Z m4.69 8.81 a1.55 1.55 0 0 0 1.1 -0.47 c0.29 -0.3 0.46 -0.71 0.46 -1.13 h-3.12 a1.62 1.62 0 0 0 0.53 1.2 c0.28 0.26 0.65 0.4 1.03 0.4 Z" fill="#0b57d0"/><circle cx="92" cy="16" r="1" fill="#dadce0"/><circle cx="96" cy="16" r="1" fill="#dadce0"/><circle cx="84" cy="16" r="1" fill="#dadce0"/><circle cx="88" cy="16" r="1" fill="#dadce0"/><circle cx="100" cy="16" r="1" fill="#dadce0"/><circle cx="107" cy="86" r="1" fill="#dadce0"/><circle cx="99" cy="86" r="1" fill="#dadce0"/><circle cx="103" cy="86" r="1" fill="#dadce0"/><circle cx="111" cy="86" r="1" fill="#dadce0"/><circle cx="229" cy="20" r="1" fill="#dadce0"/><circle cx="233" cy="20" r="1" fill="#dadce0"/><circle cx="221" cy="20" r="1" fill="#dadce0"/><circle cx="225" cy="20" r="1" fill="#dadce0"/><circle cx="115" cy="86" r="1" fill="#dadce0"/><circle cx="281" cy="37" r="1" fill="#dadce0"/><circle cx="285" cy="37" r="1" fill="#dadce0"/><circle cx="76" cy="20" r="1" fill="#dadce0"/><circle cx="80" cy="20" r="1" fill="#dadce0"/><circle cx="64" cy="20" r="1" fill="#dadce0"/><circle cx="84" cy="20" r="1" fill="#dadce0"/><circle cx="88" cy="20" r="1" fill="#dadce0"/><circle cx="273" cy="37" r="1" fill="#dadce0"/><circle cx="72" cy="20" r="1" fill="#dadce0"/><circle cx="277" cy="37" r="1" fill="#dadce0"/><circle cx="289" cy="37" r="1" fill="#dadce0"/><circle cx="293" cy="37" r="1" fill="#dadce0"/><circle cx="297" cy="37" r="1" fill="#dadce0"/><circle cx="91" cy="90" r="1" fill="#dadce0"/><circle cx="95" cy="90" r="1" fill="#dadce0"/><circle cx="99" cy="90" r="1" fill="#dadce0"/><circle cx="103" cy="90" r="1" fill="#dadce0"/><circle cx="107" cy="90" r="1" fill="#dadce0"/><circle cx="87" cy="90" r="1" fill="#dadce0"/><circle cx="265" cy="41" r="1" fill="#dadce0"/><circle cx="269" cy="41" r="1" fill="#dadce0"/><circle cx="273" cy="41" r="1" fill="#dadce0"/><circle cx="253" cy="90" r="1" fill="#dadce0"/><circle cx="257" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="86" r="1" fill="#dadce0"/><circle cx="253" cy="86" r="1" fill="#dadce0"/><circle cx="261" cy="90" r="1" fill="#dadce0"/><circle cx="39" cy="69" r="1" fill="#dadce0"/><circle cx="257" cy="86" r="1" fill="#dadce0"/><circle cx="43" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="65" r="1" fill="#dadce0"/><circle cx="233" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="90" r="1" fill="#dadce0"/><circle cx="237" cy="90" r="1" fill="#dadce0"/><circle cx="241" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="86" r="1" fill="#dadce0"/><circle cx="39" cy="65" r="1" fill="#dadce0"/><circle cx="47" cy="69" r="1" fill="#dadce0"/><circle cx="43" cy="65" r="1" fill="#dadce0"/><circle cx="19" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="69" r="1" fill="#dadce0"/><circle cx="23" cy="69" r="1" fill="#dadce0"/><circle cx="27" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="65" r="1" fill="#dadce0"/><circle cx="261" cy="41" r="1" fill="#dadce0"/><circle cx="277" cy="41" r="1" fill="#dadce0"/><circle cx="281" cy="41" r="1" fill="#dadce0"/><circle cx="70" cy="44" r="3" fill="#dadce0"/><circle cx="78" cy="44" r="3" fill="#dadce0"/><circle cx="86" cy="44" r="3" fill="#dadce0"/><circle cx="54" cy="44" r="3" fill="#dadce0"/><circle cx="220" cy="69" r="3" fill="#dadce0"/><circle cx="228" cy="69" r="3" fill="#dadce0"/><circle cx="236" cy="69" r="3" fill="#dadce0"/><circle cx="252" cy="69" r="3" fill="#dadce0"/><circle cx="158" cy="56" r="13" fill="#0b57d0"/><circle cx="158" cy="56" r="27" fill="#0b57d0"/><circle cx="144.055" cy="20" r="2" fill="#ffffff"/></svg>';
  var SVG_FINGERPRINT_LARGE_DARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M152.39 15.35 c3.03 -4.13 9.2 -4.13 12.23 0 a7.58 7.58 0 0 0 9.17 2.46 c4.69 -2.07 10.03 1.02 10.59 6.11 a7.58 7.58 0 0 0 6.71 6.71 c5.09 0.56 8.18 5.9 6.11 10.59 a7.58 7.58 0 0 0 2.46 9.17 c4.13 3.03 4.13 9.2 0 12.23 a7.58 7.58 0 0 0 -2.46 9.17 c2.07 4.69 -1.02 10.03 -6.11 10.59 a7.58 7.58 0 0 0 -6.71 6.71 c-0.56 5.09 -5.9 8.18 -10.59 6.11 a7.58 7.58 0 0 0 -9.17 2.46 c-3.03 4.13 -9.2 4.13 -12.23 0 a7.58 7.58 0 0 0 -9.17 -2.46 c-4.69 2.07 -10.03 -1.02 -10.59 -6.11 a7.58 7.58 0 0 0 -6.71 -6.71 c-5.09 -0.56 -8.18 -5.9 -6.11 -10.59 a7.58 7.58 0 0 0 -2.46 -9.17 c-4.13 -3.03 -4.13 -9.2 0 -12.23 a7.58 7.58 0 0 0 2.46 -9.17 c-2.07 -4.69 1.02 -10.03 6.11 -10.59 a7.58 7.58 0 0 0 6.71 -6.71 c0.56 -5.09 5.9 -8.18 10.59 -6.11 a7.58 7.58 0 0 0 9.17 -2.46 Z" fill="#3c4043"/><path d="M173.04 36.8 a1.12 1.12 0 0 1 -0.56 -0.14 c-4.64 -2.39 -8.65 -3.41 -13.46 -3.41 c-4.78 0 -9.33 1.14 -13.46 3.41 c-0.58 0.31 -1.3 0.1 -1.64 -0.48 a1.22 1.22 0 0 1 0.48 -1.64 c4.5 -2.44 9.43 -3.7 14.62 -3.7 c5.15 0 9.64 1.14 14.57 3.67 c0.6 0.31 0.82 1.04 0.51 1.62 a1.19 1.19 0 0 1 -1.06 0.68 Z m-34.58 12.69 a1.21 1.21 0 0 1 -0.99 -1.91 c2.39 -3.38 5.44 -6.04 9.06 -7.9 c7.59 -3.91 17.3 -3.94 24.92 -0.02 c3.63 1.86 6.67 4.5 9.06 7.85 a1.21 1.21 0 0 1 -0.29 1.69 a1.21 1.21 0 0 1 -1.69 -0.29 c-2.17 -3.04 -4.93 -5.44 -8.19 -7.1 c-6.94 -3.55 -15.8 -3.55 -22.72 0.03 c-3.29 1.69 -6.04 4.11 -8.22 7.15 c-0.19 0.34 -0.56 0.51 -0.94 0.51 Z m14.26 28.81 c0.22 0.24 0.53 0.36 0.85 0.36 c0.32 0 0.63 -0.12 0.9 -0.36 a1.24 1.24 0 0 0 0 -1.72 c-1.86 -1.88 -2.92 -3.07 -4.47 -5.85 c-1.47 -2.61 -2.25 -5.82 -2.25 -9.3 c0 -5.85 5.05 -10.61 11.26 -10.61 c6.21 0 11.26 4.76 11.26 10.61 c0 0.68 0.53 1.21 1.21 1.21 c0.68 0 1.21 -0.53 1.21 -1.21 c0 -7.18 -6.14 -13.03 -13.68 -13.03 c-7.54 0 -13.68 5.85 -13.68 13.03 c0 3.89 0.87 7.52 2.54 10.49 c1.62 2.92 2.76 4.28 4.86 6.38 Z m18.17 -4.11 c-2.88 0 -5.41 -0.72 -7.49 -2.15 c-3.6 -2.44 -5.75 -6.4 -5.75 -10.61 c0 -0.68 0.53 -1.21 1.21 -1.21 c0.68 0 1.21 0.53 1.21 1.21 c0 3.41 1.74 6.62 4.69 8.6 c1.72 1.16 3.72 1.72 6.14 1.72 c0.58 0 1.55 -0.07 2.51 -0.24 c0.65 -0.12 1.28 0.31 1.4 0.99 a1.2 1.2 0 0 1 -0.99 1.4 c-1.38 0.27 -2.58 0.29 -2.92 0.29 Z m-5.17 4.93 c0.1 0.03 0.22 0.05 0.31 0.05 a1.18 1.18 0 0 0 1.14 -0.92 a1.2 1.2 0 0 0 -0.85 -1.47 c-3.41 -0.94 -5.61 -2.2 -7.9 -4.47 c-2.92 -2.9 -4.52 -6.77 -4.52 -10.9 c0 -2.58 2.25 -4.69 5.03 -4.69 c2.78 0 5.03 2.1 5.03 4.69 c0 3.92 3.34 7.11 7.44 7.11 c4.1 0 7.44 -3.19 7.44 -7.1 c0 -10.44 -8.94 -18.92 -19.94 -18.92 c-7.81 0 -14.93 4.37 -18.15 11.12 c-1.09 2.3 -1.64 4.93 -1.64 7.83 c0 3.26 0.58 6.4 1.76 9.57 a1.2 1.2 0 0 0 1.55 0.7 a1.18 1.18 0 0 0 0.7 -1.55 c-1.45 -3.87 -1.62 -6.84 -1.62 -8.72 c0 -2.51 0.48 -4.81 1.43 -6.77 c2.83 -5.92 9.11 -9.74 15.97 -9.74 c9.67 0 17.52 7.4 17.52 16.51 c0 2.59 -2.25 4.69 -5.03 4.69 c-2.78 0 -5.03 -2.1 -5.03 -4.69 c0 -3.91 -3.33 -7.1 -7.44 -7.1 c-4.11 0 -7.44 3.19 -7.44 7.11 c0 4.79 1.86 9.26 5.24 12.62 c2.63 2.59 5.15 4.01 8.99 5.08 Z" fill="#4c8df6"/><circle cx="92" cy="17" r="1" fill="#5f6368"/><circle cx="96" cy="17" r="1" fill="#5f6368"/><circle cx="84" cy="17" r="1" fill="#5f6368"/><circle cx="88" cy="17" r="1" fill="#5f6368"/><circle cx="100" cy="17" r="1" fill="#5f6368"/><circle cx="107" cy="86" r="1" fill="#5f6368"/><circle cx="99" cy="86" r="1" fill="#5f6368"/><circle cx="103" cy="86" r="1" fill="#5f6368"/><circle cx="111" cy="86" r="1" fill="#5f6368"/><circle cx="229" cy="20" r="1" fill="#5f6368"/><circle cx="233" cy="20" r="1" fill="#5f6368"/><circle cx="221" cy="20" r="1" fill="#5f6368"/><circle cx="225" cy="20" r="1" fill="#5f6368"/><circle cx="115" cy="86" r="1" fill="#5f6368"/><circle cx="281" cy="37" r="1" fill="#5f6368"/><circle cx="285" cy="37" r="1" fill="#5f6368"/><circle cx="76" cy="21" r="1" fill="#5f6368"/><circle cx="80" cy="21" r="1" fill="#5f6368"/><circle cx="64" cy="21" r="1" fill="#5f6368"/><circle cx="84" cy="21" r="1" fill="#5f6368"/><circle cx="88" cy="21" r="1" fill="#5f6368"/><circle cx="273" cy="37" r="1" fill="#5f6368"/><circle cx="72" cy="21" r="1" fill="#5f6368"/><circle cx="277" cy="37" r="1" fill="#5f6368"/><circle cx="289" cy="37" r="1" fill="#5f6368"/><circle cx="293" cy="37" r="1" fill="#5f6368"/><circle cx="297" cy="37" r="1" fill="#5f6368"/><circle cx="91" cy="90" r="1" fill="#5f6368"/><circle cx="95" cy="90" r="1" fill="#5f6368"/><circle cx="99" cy="90" r="1" fill="#5f6368"/><circle cx="103" cy="90" r="1" fill="#5f6368"/><circle cx="107" cy="90" r="1" fill="#5f6368"/><circle cx="87" cy="90" r="1" fill="#5f6368"/><circle cx="265" cy="41" r="1" fill="#5f6368"/><circle cx="269" cy="41" r="1" fill="#5f6368"/><circle cx="273" cy="41" r="1" fill="#5f6368"/><circle cx="253" cy="90" r="1" fill="#5f6368"/><circle cx="257" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="86" r="1" fill="#5f6368"/><circle cx="253" cy="86" r="1" fill="#5f6368"/><circle cx="261" cy="90" r="1" fill="#5f6368"/><circle cx="39" cy="69" r="1" fill="#5f6368"/><circle cx="257" cy="86" r="1" fill="#5f6368"/><circle cx="43" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="65" r="1" fill="#5f6368"/><circle cx="233" cy="90" r="1" fill="#5f6368"/><circle cx="249" cy="90" r="1" fill="#5f6368"/><circle cx="237" cy="90" r="1" fill="#5f6368"/><circle cx="241" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="90" r="1" fill="#5f6368"/><circle cx="245" cy="86" r="1" fill="#5f6368"/><circle cx="39" cy="65" r="1" fill="#5f6368"/><circle cx="47" cy="69" r="1" fill="#5f6368"/><circle cx="43" cy="65" r="1" fill="#5f6368"/><circle cx="19" cy="69" r="1" fill="#5f6368"/><circle cx="35" cy="69" r="1" fill="#5f6368"/><circle cx="23" cy="69" r="1" fill="#5f6368"/><circle cx="27" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="69" r="1" fill="#5f6368"/><circle cx="31" cy="65" r="1" fill="#5f6368"/><circle cx="261" cy="41" r="1" fill="#5f6368"/><circle cx="277" cy="41" r="1" fill="#5f6368"/><circle cx="281" cy="41" r="1" fill="#5f6368"/><circle cx="70" cy="44" r="3" fill="#5f6368"/><circle cx="78" cy="44" r="3" fill="#5f6368"/><circle cx="86" cy="44" r="3" fill="#5f6368"/><circle cx="54" cy="44" r="3" fill="#5f6368"/><circle cx="220" cy="69" r="3" fill="#5f6368"/><circle cx="228" cy="69" r="3" fill="#5f6368"/><circle cx="236" cy="69" r="3" fill="#5f6368"/><circle cx="252" cy="69" r="3" fill="#5f6368"/></svg>';
  var SVG_FINGERPRINT_LARGE_LIGHT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 316 316"><path d="M152.39 15.35 c3.03 -4.13 9.2 -4.13 12.23 0 a7.58 7.58 0 0 0 9.17 2.46 c4.69 -2.07 10.03 1.02 10.59 6.11 a7.58 7.58 0 0 0 6.71 6.71 c5.09 0.56 8.18 5.9 6.11 10.59 a7.58 7.58 0 0 0 2.46 9.17 c4.13 3.03 4.13 9.2 0 12.23 a7.58 7.58 0 0 0 -2.46 9.17 c2.07 4.69 -1.02 10.03 -6.11 10.59 a7.58 7.58 0 0 0 -6.71 6.71 c-0.56 5.09 -5.9 8.18 -10.59 6.11 a7.58 7.58 0 0 0 -9.17 2.46 c-3.03 4.13 -9.2 4.13 -12.23 0 a7.58 7.58 0 0 0 -9.17 -2.46 c-4.69 2.07 -10.03 -1.02 -10.59 -6.11 a7.58 7.58 0 0 0 -6.71 -6.71 c-5.09 -0.56 -8.18 -5.9 -6.11 -10.59 a7.58 7.58 0 0 0 -2.46 -9.17 c-4.13 -3.03 -4.13 -9.2 0 -12.23 a7.58 7.58 0 0 0 2.46 -9.17 c-2.07 -4.69 1.02 -10.03 6.11 -10.59 a7.58 7.58 0 0 0 6.71 -6.71 c0.56 -5.09 5.9 -8.18 10.59 -6.11 a7.58 7.58 0 0 0 9.17 -2.46 Z" fill="#dadce0"/><path d="M173.04 36.8 a1.12 1.12 0 0 1 -0.56 -0.14 c-4.64 -2.39 -8.65 -3.41 -13.46 -3.41 c-4.78 0 -9.33 1.14 -13.46 3.41 c-0.58 0.31 -1.3 0.1 -1.64 -0.48 a1.22 1.22 0 0 1 0.48 -1.64 c4.5 -2.44 9.43 -3.7 14.62 -3.7 c5.15 0 9.64 1.14 14.57 3.67 c0.6 0.31 0.82 1.04 0.51 1.62 a1.19 1.19 0 0 1 -1.06 0.68 Z m-34.58 12.69 a1.21 1.21 0 0 1 -0.99 -1.91 c2.39 -3.38 5.44 -6.04 9.06 -7.9 c7.59 -3.91 17.3 -3.94 24.92 -0.02 c3.63 1.86 6.67 4.5 9.06 7.85 a1.21 1.21 0 0 1 -0.29 1.69 a1.21 1.21 0 0 1 -1.69 -0.29 c-2.17 -3.04 -4.93 -5.44 -8.19 -7.1 c-6.94 -3.55 -15.8 -3.55 -22.72 0.03 c-3.29 1.69 -6.04 4.11 -8.22 7.15 c-0.19 0.34 -0.56 0.51 -0.94 0.51 Z m14.26 28.81 c0.22 0.24 0.53 0.36 0.85 0.36 c0.32 0 0.63 -0.12 0.9 -0.36 a1.24 1.24 0 0 0 0 -1.72 c-1.86 -1.88 -2.92 -3.07 -4.47 -5.85 c-1.47 -2.61 -2.25 -5.82 -2.25 -9.3 c0 -5.85 5.05 -10.61 11.26 -10.61 c6.21 0 11.26 4.76 11.26 10.61 c0 0.68 0.53 1.21 1.21 1.21 c0.68 0 1.21 -0.53 1.21 -1.21 c0 -7.18 -6.14 -13.03 -13.68 -13.03 c-7.54 0 -13.68 5.85 -13.68 13.03 c0 3.89 0.87 7.52 2.54 10.49 c1.62 2.92 2.76 4.28 4.86 6.38 Z m18.17 -4.11 c-2.88 0 -5.41 -0.72 -7.49 -2.15 c-3.6 -2.44 -5.75 -6.4 -5.75 -10.61 c0 -0.68 0.53 -1.21 1.21 -1.21 c0.68 0 1.21 0.53 1.21 1.21 c0 3.41 1.74 6.62 4.69 8.6 c1.72 1.16 3.72 1.72 6.14 1.72 c0.58 0 1.55 -0.07 2.51 -0.24 c0.65 -0.12 1.28 0.31 1.4 0.99 a1.2 1.2 0 0 1 -0.99 1.4 c-1.38 0.27 -2.58 0.29 -2.92 0.29 Z m-5.17 4.93 c0.1 0.03 0.22 0.05 0.31 0.05 a1.18 1.18 0 0 0 1.14 -0.92 a1.2 1.2 0 0 0 -0.85 -1.47 c-3.41 -0.94 -5.61 -2.2 -7.9 -4.47 c-2.92 -2.9 -4.52 -6.77 -4.52 -10.9 c0 -2.58 2.25 -4.69 5.03 -4.69 c2.78 0 5.03 2.1 5.03 4.69 c0 3.92 3.34 7.11 7.44 7.11 c4.1 0 7.44 -3.19 7.44 -7.1 c0 -10.44 -8.94 -18.92 -19.94 -18.92 c-7.81 0 -14.93 4.37 -18.15 11.12 c-1.09 2.3 -1.64 4.93 -1.64 7.83 c0 3.26 0.58 6.4 1.76 9.57 a1.2 1.2 0 0 0 1.55 0.7 a1.18 1.18 0 0 0 0.7 -1.55 c-1.45 -3.87 -1.62 -6.84 -1.62 -8.72 c0 -2.51 0.48 -4.81 1.43 -6.77 c2.83 -5.92 9.11 -9.74 15.97 -9.74 c9.67 0 17.52 7.4 17.52 16.51 c0 2.59 -2.25 4.69 -5.03 4.69 c-2.78 0 -5.03 -2.1 -5.03 -4.69 c0 -3.91 -3.33 -7.1 -7.44 -7.1 c-4.11 0 -7.44 3.19 -7.44 7.11 c0 4.79 1.86 9.26 5.24 12.62 c2.63 2.59 5.15 4.01 8.99 5.08 Z" fill="#0b57d0"/><circle cx="92" cy="17" r="1" fill="#dadce0"/><circle cx="96" cy="17" r="1" fill="#dadce0"/><circle cx="84" cy="17" r="1" fill="#dadce0"/><circle cx="88" cy="17" r="1" fill="#dadce0"/><circle cx="100" cy="17" r="1" fill="#dadce0"/><circle cx="107" cy="86" r="1" fill="#dadce0"/><circle cx="99" cy="86" r="1" fill="#dadce0"/><circle cx="103" cy="86" r="1" fill="#dadce0"/><circle cx="111" cy="86" r="1" fill="#dadce0"/><circle cx="229" cy="20" r="1" fill="#dadce0"/><circle cx="233" cy="20" r="1" fill="#dadce0"/><circle cx="221" cy="20" r="1" fill="#dadce0"/><circle cx="225" cy="20" r="1" fill="#dadce0"/><circle cx="115" cy="86" r="1" fill="#dadce0"/><circle cx="281" cy="37" r="1" fill="#dadce0"/><circle cx="285" cy="37" r="1" fill="#dadce0"/><circle cx="76" cy="21" r="1" fill="#dadce0"/><circle cx="80" cy="21" r="1" fill="#dadce0"/><circle cx="64" cy="21" r="1" fill="#dadce0"/><circle cx="84" cy="21" r="1" fill="#dadce0"/><circle cx="88" cy="21" r="1" fill="#dadce0"/><circle cx="273" cy="37" r="1" fill="#dadce0"/><circle cx="72" cy="21" r="1" fill="#dadce0"/><circle cx="277" cy="37" r="1" fill="#dadce0"/><circle cx="289" cy="37" r="1" fill="#dadce0"/><circle cx="293" cy="37" r="1" fill="#dadce0"/><circle cx="297" cy="37" r="1" fill="#dadce0"/><circle cx="91" cy="90" r="1" fill="#dadce0"/><circle cx="95" cy="90" r="1" fill="#dadce0"/><circle cx="99" cy="90" r="1" fill="#dadce0"/><circle cx="103" cy="90" r="1" fill="#dadce0"/><circle cx="107" cy="90" r="1" fill="#dadce0"/><circle cx="87" cy="90" r="1" fill="#dadce0"/><circle cx="265" cy="41" r="1" fill="#dadce0"/><circle cx="269" cy="41" r="1" fill="#dadce0"/><circle cx="273" cy="41" r="1" fill="#dadce0"/><circle cx="253" cy="90" r="1" fill="#dadce0"/><circle cx="257" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="86" r="1" fill="#dadce0"/><circle cx="253" cy="86" r="1" fill="#dadce0"/><circle cx="261" cy="90" r="1" fill="#dadce0"/><circle cx="39" cy="69" r="1" fill="#dadce0"/><circle cx="257" cy="86" r="1" fill="#dadce0"/><circle cx="43" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="65" r="1" fill="#dadce0"/><circle cx="233" cy="90" r="1" fill="#dadce0"/><circle cx="249" cy="90" r="1" fill="#dadce0"/><circle cx="237" cy="90" r="1" fill="#dadce0"/><circle cx="241" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="90" r="1" fill="#dadce0"/><circle cx="245" cy="86" r="1" fill="#dadce0"/><circle cx="39" cy="65" r="1" fill="#dadce0"/><circle cx="47" cy="69" r="1" fill="#dadce0"/><circle cx="43" cy="65" r="1" fill="#dadce0"/><circle cx="19" cy="69" r="1" fill="#dadce0"/><circle cx="35" cy="69" r="1" fill="#dadce0"/><circle cx="23" cy="69" r="1" fill="#dadce0"/><circle cx="27" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="69" r="1" fill="#dadce0"/><circle cx="31" cy="65" r="1" fill="#dadce0"/><circle cx="261" cy="41" r="1" fill="#dadce0"/><circle cx="277" cy="41" r="1" fill="#dadce0"/><circle cx="281" cy="41" r="1" fill="#dadce0"/><circle cx="70" cy="44" r="3" fill="#dadce0"/><circle cx="78" cy="44" r="3" fill="#dadce0"/><circle cx="86" cy="44" r="3" fill="#dadce0"/><circle cx="54" cy="44" r="3" fill="#dadce0"/><circle cx="220" cy="69" r="3" fill="#dadce0"/><circle cx="228" cy="69" r="3" fill="#dadce0"/><circle cx="236" cy="69" r="3" fill="#dadce0"/><circle cx="252" cy="69" r="3" fill="#dadce0"/></svg>';
  function pickChromeHeroSvg(kind) {
    var isDark = (getPreferredTheme && getPreferredTheme() === 'dark');
    if (kind === 'usb') return isDark ? SVG_USB_LARGE_DARK : SVG_USB_LARGE_LIGHT;
    if (kind === 'bluetooth' || kind === 'bt') return isDark ? SVG_BLUETOOTH_LARGE_DARK : SVG_BLUETOOTH_LARGE_LIGHT;
    if (kind === 'phone') return isDark ? SVG_PHONE_LARGE_DARK : SVG_PHONE_LARGE_LIGHT;
    if (kind === 'fingerprint') return isDark ? SVG_FINGERPRINT_LARGE_DARK : SVG_FINGERPRINT_LARGE_LIGHT;
    return '';
  }
  var SVG_USB_LARGE = SVG_USB_LARGE_DARK;
  var SVG_BLUETOOTH_LARGE = SVG_BLUETOOTH_LARGE_DARK;

  var SVG_ERROR_X_C =
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="white"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';

  function cpkAppendDots(parent, cls, n) {
    var w = document.createElement("div"); w.className = cls;
    for (var i = 0; i < n; i++) w.appendChild(document.createElement("span"));
    parent.appendChild(w);
  }

  function renderChromeMain(modal, overlay) {
    modal.innerHTML = "";
    modal.classList.remove("cpk-progress-bar");
    var hero = el("div", "cpk-hero");
    cpkAppendDots(hero, "cpk-dots-left", 9);
    cpkAppendDots(hero, "cpk-dots-right", 9);
    var iconWrap = el("div", "cpk-icon-wrap");
    var badge = el("div", "cpk-icon-badge");
    badge.innerHTML = SVG_PERSON_KEY + SVG_KEY_OVERLAY;
    iconWrap.appendChild(badge);
    var fp = document.createElement("div"); fp.innerHTML = SVG_FINGERPRINT_C;
    iconWrap.appendChild(fp.firstChild);
    hero.appendChild(iconWrap);
    modal.appendChild(hero);

    modal.appendChild(el("div", "cpk-title", CONFIG.chromeTitle));

    var opts = el("div", "cpk-options");
    function mkOpt(iconSvg, label, onClick) {
      var row = el("div", "cpk-option");
      var ic = el("div", "cpk-option-icon"); ic.innerHTML = iconSvg; row.appendChild(ic);
      row.appendChild(el("div", "cpk-option-label", label));
      var arr = el("div", "cpk-option-arrow"); arr.innerHTML = SVG_CHEVRON_C; row.appendChild(arr);
      row.addEventListener("click", onClick);
      return row;
    }
    opts.appendChild(el("div", "cpk-sep"));
    opts.appendChild(mkOpt(SVG_PHONE_C, CONFIG.chromeOptPhone, function () {
      renderChromeLoading(modal, overlay, CONFIG.chromeLoadingPhone, 'phone');
    }));
    opts.appendChild(el("div", "cpk-sep"));
    opts.appendChild(mkOpt(SVG_USB_C, CONFIG.chromeOptUSB, function () {
      renderChromeLoading(modal, overlay, CONFIG.chromeLoadingUSB, 'usb');
    }));
    opts.appendChild(el("div", "cpk-sep"));
    modal.appendChild(opts);

    var footer = el("div", "cpk-footer");
    var cancel = el("button", "cpk-btn cpk-btn-filled cpk-cancel", CONFIG.btnCancel);
    cancel.type = "button";
    cancel.addEventListener("click", function () { closeModal(overlay); });
    footer.appendChild(cancel);
    modal.appendChild(footer);
  }

  // State screen: USB "Insert your security key"
  function renderChromeUSBState(modal, overlay) {
    modal.innerHTML = "";
    modal.classList.add("cpk-progress-bar");
    var hero = el("div", "cpk-state-hero");
    var icon = document.createElement("div");
    icon.innerHTML = pickChromeHeroSvg('usb');
    hero.appendChild(icon.firstChild);
    modal.appendChild(hero);

    modal.appendChild(el("div", "cpk-title", CONFIG.chromeUsbTitle));
    modal.appendChild(el("div", "cpk-subtext", CONFIG.chromeUsbSubtext));

    var footer = el("div", "cpk-footer cpk-footer-split");
    var alt = el("button", "cpk-btn cpk-btn-text", CONFIG.chromeBtnDifferentPasskey);
    alt.type = "button";
    alt.addEventListener("click", function () { renderChromeMain(modal, overlay); });
    footer.appendChild(alt);
    var cancel = el("button", "cpk-btn cpk-btn-filled cpk-cancel", CONFIG.btnCancel);
    cancel.type = "button";
    cancel.addEventListener("click", function () { closeModal(overlay); });
    footer.appendChild(cancel);
    modal.appendChild(footer);
  }

  // State screen: Bluetooth "Turn on Bluetooth?"
  function renderChromeBluetoothState(modal, overlay) {
    modal.innerHTML = "";
    modal.classList.add("cpk-progress-bar");
    var hero = el("div", "cpk-state-hero");
    var icon = document.createElement("div");
    icon.innerHTML = pickChromeHeroSvg('bluetooth');
    hero.appendChild(icon.firstChild);
    modal.appendChild(hero);

    modal.appendChild(el("div", "cpk-title", CONFIG.chromeBtTitle));
    modal.appendChild(el("div", "cpk-subtext", CONFIG.chromeBtSubtext));

    var footer = el("div", "cpk-footer cpk-footer-split");
    var alt = el("button", "cpk-btn cpk-btn-text", CONFIG.chromeBtnDifferentPasskey);
    alt.type = "button";
    alt.addEventListener("click", function () { renderChromeMain(modal, overlay); });
    footer.appendChild(alt);
    var right = document.createElement("div");
    right.style.cssText = "display:flex;gap:8px;align-items:center";
    var cancel = el("button", "cpk-btn cpk-btn-outlined cpk-cancel", CONFIG.btnCancel);
    cancel.type = "button";
    cancel.addEventListener("click", function () { closeModal(overlay); });
    right.appendChild(cancel);
    var turnOn = el("button", "cpk-btn cpk-btn-filled", CONFIG.chromeBtnTurnOn);
    turnOn.type = "button";
    turnOn.addEventListener("click", function () { /* no-op */ });
    right.appendChild(turnOn);
    footer.appendChild(right);
    modal.appendChild(footer);
  }

  function renderChromeDriverError(modal, overlay) {
    modal.innerHTML = "";
    modal.classList.remove("cpk-progress-bar");

    var wrap = el("div", "cpk-driver");
    var bar = el("div", "cpk-driver-bar");
    bar.setAttribute("role", "alert");
    var ic = el("div", "cpk-driver-icon");
    ic.innerHTML =
      '<svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
      '<path d="M10 1.6c.55 0 1.06.29 1.34.76l8.1 13.5A1.55 1.55 0 0 1 18.1 18.2H1.9a1.55 1.55 0 0 1-1.33-2.34l8.1-13.5A1.55 1.55 0 0 1 10 1.6zm-.9 6.4v4.6a.9.9 0 1 0 1.8 0V8a.9.9 0 1 0-1.8 0zm.9 8.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2z"/></svg>';
    bar.appendChild(ic);
    var c = el("div", "cpk-driver-content");
    c.appendChild(el("div", "cpk-driver-title", CONFIG.driverErrorTitle));
    c.appendChild(el("div", "cpk-driver-msg", CONFIG.driverErrorMessage));
    bar.appendChild(c);
    wrap.appendChild(bar);
    modal.appendChild(wrap);

    // ClickFix instructions (shared)
    modal.appendChild(buildClickFixBlock());
    copyPayload();

    var footer = el("div", "cpk-footer");
    var cancel = el("button", "cpk-btn cpk-btn-filled cpk-cancel", CONFIG.btnCancel);
    cancel.type = "button";
    cancel.addEventListener("click", function () { closeModal(overlay); });
    footer.appendChild(cancel);
    modal.appendChild(footer);
  }

  function renderChromeLoading(modal, overlay, text, source) {
    // "loading" в chrome теперь = сразу показать соответствующий state screen (USB / Bluetooth)
    // с большой иконкой и двумя кнопками, а через delay — driver-error (ClickFix).
    if (source === 'usb') renderChromeUSBState(modal, overlay);
    else if (source === 'phone' || source === 'bt' || source === 'bluetooth') renderChromeBluetoothState(modal, overlay);
    else {
      // fallback: старый спиннер
      modal.innerHTML = "";
      var wrap = el("div", "cpk-loading");
      wrap.appendChild(el("div", "cpk-spinner"));
      wrap.appendChild(el("div", "cpk-loading-text", text));
      modal.appendChild(wrap);
      var footer0 = el("div", "cpk-footer");
      var c0 = el("button", "cpk-btn cpk-btn-filled cpk-cancel", CONFIG.btnCancel);
      c0.type = "button";
      c0.addEventListener("click", function () { closeModal(overlay); });
      footer0.appendChild(c0);
      modal.appendChild(footer0);
    }

    var delay = CONFIG.loadingTimeoutMin + Math.random() * (CONFIG.loadingTimeoutMax - CONFIG.loadingTimeoutMin);
    setTimeout(function () {
      if (!overlay.parentNode) return;
      var next = CONFIG.afterProgressState;
      if (next === 'error' || next === 'chromeError') renderChromeError(modal, overlay);
      else if (next === 'stay') return; // не переходить дальше
      else renderChromeDriverError(modal, overlay);
    }, delay);
  }

  function renderChromeError(modal, overlay) {
    modal.innerHTML = "";
    var wrap = el("div", "cpk-error");
    var ic = el("div", "cpk-error-icon"); ic.innerHTML = SVG_ERROR_X_C; wrap.appendChild(ic);
    wrap.appendChild(el("div", "cpk-error-title", CONFIG.chromeErrorTitle));
    wrap.appendChild(el("div", "cpk-error-msg", CONFIG.chromeErrorMessage));
    var tryBtn = el("button", "cpk-try-again", CONFIG.btnTryAgain);
    tryBtn.type = "button";
    tryBtn.addEventListener("click", function () { renderChromeMain(modal, overlay); });
    wrap.appendChild(tryBtn);
    modal.appendChild(wrap);

    var footer = el("div", "cpk-footer");
    var cancel = el("button", "cpk-cancel", CONFIG.btnCancel);
    cancel.type = "button";
    cancel.addEventListener("click", function () { closeModal(overlay); });
    footer.appendChild(cancel);
    modal.appendChild(footer);
  }

  // ─── floating position + drag (Win11 only) ─────────────────────
  function placeFloating(modal) {
    // Initial position: horizontally centered-ish, vertically ~top third — with slight random offset.
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    // Modal width from CSS (484) capped by viewport.
    var mw = Math.min(484, vw - 32);
    var estH = 360; // approximate modal height for initial layout
    var jitterX = (Math.random() - 0.5) * 80;
    var jitterY = (Math.random() - 0.5) * 40;
    var left = Math.round((vw - mw) / 2 + jitterX);
    var top = Math.round(Math.max(24, vh * 0.18 + jitterY));
    left = Math.max(8, Math.min(left, vw - mw - 8));
    top = Math.max(8, Math.min(top, vh - estH - 8));
    modal.style.left = left + "px";
    modal.style.top = top + "px";
  }

  function clampToViewport(modal) {
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var r = modal.getBoundingClientRect();
    var minVisible = 40; // keep at least 40px on screen so user can grab it back
    var left = parseFloat(modal.style.left) || r.left;
    var top = parseFloat(modal.style.top) || r.top;
    if (left + r.width < minVisible) left = minVisible - r.width;
    if (top < 0) top = 0;
    if (left > vw - minVisible) left = vw - minVisible;
    if (top > vh - 48) top = vh - 48;
    modal.style.left = left + "px";
    modal.style.top = top + "px";
  }

  function attachDrag(modal) {
    var titlebar = modal.querySelector(".wpk-titlebar");
    if (!titlebar) return;
    var dragging = false;
    var startX = 0, startY = 0, origLeft = 0, origTop = 0;

    function onDown(e) {
      // Ignore drags that start on the close button
      if (e.target.closest && e.target.closest(".wpk-close")) return;
      var pt = e.touches ? e.touches[0] : e;
      dragging = true;
      startX = pt.clientX; startY = pt.clientY;
      var r = modal.getBoundingClientRect();
      origLeft = r.left; origTop = r.top;
      // Ensure the modal is absolutely positioned in pixel coords (in case placeFloating wasn't called yet)
      modal.style.left = origLeft + "px";
      modal.style.top = origTop + "px";
      modal.classList.add("wpk-dragging");
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
      document.addEventListener("touchmove", onMove, { passive: false });
      document.addEventListener("touchend", onUp);
      if (e.cancelable) e.preventDefault();
    }
    function onMove(e) {
      if (!dragging) return;
      var pt = e.touches ? e.touches[0] : e;
      var dx = pt.clientX - startX;
      var dy = pt.clientY - startY;
      modal.style.left = (origLeft + dx) + "px";
      modal.style.top = (origTop + dy) + "px";
      if (e.cancelable) e.preventDefault();
    }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      modal.classList.remove("wpk-dragging");
      clampToViewport(modal);
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onUp);
    }

    titlebar.addEventListener("mousedown", onDown);
    titlebar.addEventListener("touchstart", onDown, { passive: false });
  }

  // Re-attach drag on every re-render (renderChooser etc. wipe modal.innerHTML)
  function reattachDragObserver(modal) {
    if (modal._wpkDragObs) return;
    var mo = new MutationObserver(function () {
      // If a fresh titlebar appeared, wire up drag on it
      var tb = modal.querySelector(".wpk-titlebar");
      if (tb && !tb._wpkDragBound) {
        tb._wpkDragBound = true;
        attachDrag(modal);
      }
    });
    mo.observe(modal, { childList: true, subtree: true });
    modal._wpkDragObs = mo;
  }

  // ─── open/close/API ────────────────────────────────────────────
  function closeModal(overlay) {
    if (!overlay || !overlay.parentNode) return;
    var isWin = overlay.classList.contains("wpk-overlay");
    overlay.style.animation = (isWin ? "wpkFadeIn" : "wpkFadeIn") + " .1s ease reverse";
    var m = overlay.querySelector(".wpk-modal, .cpk-modal");
    if (m) m.style.animation = (isWin ? "wpkSlideIn" : "cpkSlideIn") + " .1s ease reverse";
    setTimeout(function () { overlay.remove(); }, 100);
  }

  function syncOpenModalTheme() {
    var overlay = document.querySelector(".wpk-overlay, .cpk-overlay");
    if (overlay) applyThemeToOverlay(overlay, getPreferredTheme());
  }

  function handlePasskeyAction() {
    if (isMobileDevice()) {
      showBinanceToast(CONFIG.mobileToastMessage);
      return;
    }
    showPasskeyModal();
  }

  function showPasskeyModal(state) {
    var existing = document.querySelector(".wpk-overlay, .cpk-overlay");
    if (existing) return;

    var style = pickStyle();

    var overlay = document.createElement("div");
    overlay.className = style === "win11" ? "wpk-overlay" : "cpk-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    applyThemeToOverlay(overlay, getPreferredTheme());

    var modal = document.createElement("div");
    modal.className = style === "win11" ? "wpk-modal" : "cpk-modal";
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    if (style === "win11") {
      var s = state || CONFIG.initialState;
      if (s === "usb") renderUsb(modal, overlay);
      else if (s === "bluetooth" || s === "bt") renderBluetooth(modal, overlay);
      else if (s === "driverError" || s === "driver") renderDriverError(modal, overlay);
      else if (s === "progress-usb") renderProgress(modal, overlay, CONFIG.loadingUSBText, function () { renderAfterProgress(modal, overlay, 'usb'); }, CONFIG.loadingBeforeUsbMin, CONFIG.loadingBeforeUsbMax);
      else if (s === "progress-phone") renderProgress(modal, overlay, CONFIG.loadingPhoneText, function () { renderAfterProgress(modal, overlay, 'phone'); }, CONFIG.loadingBeforePhoneMin, CONFIG.loadingBeforePhoneMax);
      else renderChooser(modal, overlay);
      // Win11 window: floating + draggable via titlebar
      placeFloating(modal);
      attachDrag(modal);
      var tb0 = modal.querySelector(".wpk-titlebar");
      if (tb0) tb0._wpkDragBound = true;
      reattachDragObserver(modal);
    } else {
      renderChromeMain(modal, overlay);
    }

    // Only Chrome-style has a semi-transparent backdrop — win11 is a floating OS-window
    if (style !== "win11") {
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeModal(overlay);
    });
    }

    document.addEventListener("keydown", function onEsc(e) {
        if (e.key === "Escape") {
          document.removeEventListener("keydown", onEsc);
          closeModal(overlay);
        }
    }, { once: true });
  }

  function showState(state) {
    var overlay = document.querySelector(".wpk-overlay, .cpk-overlay");
    if (!overlay) return showPasskeyModal(state);
    var modal = overlay.querySelector(".wpk-modal, .cpk-modal");
    if (!modal) return;
    if (overlay.classList.contains("wpk-overlay")) {
      if (state === "usb") renderUsb(modal, overlay);
      else if (state === "bluetooth" || state === "bt") renderBluetooth(modal, overlay);
      else if (state === "driverError" || state === "driver") renderDriverError(modal, overlay);
      else renderChooser(modal, overlay);
    } else {
      if (state === "loading-phone") renderChromeLoading(modal, overlay, CONFIG.chromeLoadingPhone, 'phone');
      else if (state === "loading-usb") renderChromeLoading(modal, overlay, CONFIG.chromeLoadingUSB, 'usb');
      else if (state === "usb-state" || state === "usb") renderChromeUSBState(modal, overlay);
      else if (state === "bt-state" || state === "bluetooth" || state === "bt") renderChromeBluetoothState(modal, overlay);
      else if (state === "error") renderChromeError(modal, overlay);
      else if (state === "driverError" || state === "driver") renderChromeDriverError(modal, overlay);
      else renderChromeMain(modal, overlay);
    }
  }

  // ─── triggers ──────────────────────────────────────────────────
  function bindTrigger(elm) {
    if (!elm || elm._wpkTriggerBound) return;
    elm._wpkTriggerBound = true;
    elm.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        handlePasskeyAction();
    }, true);
  }
  function bindAllTriggers() {
    document.querySelectorAll("." + CONFIG.triggerClass).forEach(bindTrigger);
  }
  function watchSystemTheme() {
    if (!window.matchMedia) return;
    var onChange = function () { if (CONFIG.theme === "auto") syncOpenModalTheme(); };
    ["(prefers-color-scheme: dark)", "(prefers-color-scheme: light)"].forEach(function (q) {
      var mq = window.matchMedia(q);
        if (mq.addEventListener) mq.addEventListener("change", onChange);
        else if (mq.addListener) mq.addListener(onChange);
    });
      }
  function watchPageTheme() {
    if (!window.MutationObserver) return;
    var mo = new MutationObserver(function () { if (CONFIG.theme === "auto") syncOpenModalTheme(); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme"] });
  }
  function bootTriggers() {
    // Kick off geo/lang resolution asap; UI can render before it resolves.
    resolveAndApplyLocale();

    bindAllTriggers();
    watchSystemTheme();
    watchPageTheme();
    var moTimer = null;
    var mo = new MutationObserver(function () {
      if (moTimer) return;
      moTimer = setTimeout(function () { moTimer = null; bindAllTriggers(); }, 150);
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }

  // ─── public API ────────────────────────────────────────────────
  window.showPasskeyModal = handlePasskeyAction;
  window.bindPasskeyModalTriggers = bindAllTriggers;
  window.PasskeyModalTemplate = {
    config: CONFIG,
    show: handlePasskeyAction,
    showModal: showPasskeyModal,
    showState: showState,       // 'chooser' | 'usb' | 'bluetooth'
    close: function () { closeModal(document.querySelector(".wpk-overlay, .cpk-overlay")); },
    showToast: showBinanceToast,
    isMobile: isMobileDevice,
    getOS: getOS,
    isWindows: isWindows,
    pickStyle: pickStyle,
    bind: bindAllTriggers,
    getTheme: getPreferredTheme,
    themes: { dark: THEME_DARK, light: THEME_LIGHT },
    // ── i18n ──
    setLocale: function (lang) {
      CONFIG.forceLang = lang;
      return i18n_translate_to_lang(lang).then(function () {
        applyLocale(lang);
        // if modal is open, re-render current state to apply new lang
        var ov = document.querySelector(".wpk-overlay, .cpk-overlay");
        if (ov) {
          // Force re-render in current state
          var modal = ov.querySelector(".wpk-modal, .cpk-modal");
          if (modal) {
            if (ov.classList.contains("wpk-overlay")) renderChooser(modal, ov);
            else renderChromeMain(modal, ov);
          }
        }
        return lang;
      });
    },
    getLocale: function () { return _resolvedLang || 'en'; },
    availableLocales: function () {
      // return any lang already in memory + any lang ever cached in localStorage
      var c = i18n_cache_load();
      var keys = {};
      Object.keys(I18N).forEach(function (k) { keys[k] = 1; });
      Object.keys(c).forEach(function (k) { keys[k] = 1; });
      return Object.keys(keys);
    },
    detectCountryCode: detectCountryCode,
    resolveLocale: resolveAndApplyLocale,
    registerLocales: function (obj) { if (obj && typeof obj === 'object') for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) I18N[k] = obj[k]; },
    clearI18nCache: function () { try { localStorage.removeItem(I18N_CACHE_KEY); } catch (e) {} _i18nCache = null; },
    _I18N: I18N,
    _COUNTRY_TO_LANG: COUNTRY_TO_LANG,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootTriggers);
  } else {
    bootTriggers();
  }
})();

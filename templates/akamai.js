(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        function getHost() {
            if (location.hostname) return location.hostname;
            try { if (document.referrer) return new URL(document.referrer).hostname; } catch(e) {}
            return "example.com";
        }
        var host = getHost();
        var refNum = Array.from(crypto.getRandomValues(new Uint8Array(8))).map(function(b) { return b.toString(16).padStart(2, "0"); }).join("").toUpperCase().match(/.{1,4}/g).join("-");

        var CSS = [
            '@keyframes ak-fadein{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}',
            '@keyframes ak-modal-in{from{opacity:0;transform:scale(.97) translateY(14px)}to{opacity:1;transform:none}}',
            '@keyframes ak-spin{to{transform:rotate(360deg)}}',
            '@keyframes ak-bar{0%{width:5%;margin-left:0}50%{width:42%;margin-left:29%}100%{width:5%;margin-left:95%}}',
            '@keyframes ak-step-in{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}',
            '@keyframes ak-bounce{0%,80%,100%{transform:scale(0);opacity:.3}40%{transform:scale(1);opacity:1}}',
            '@keyframes ak-pulse{0%,100%{opacity:1}50%{opacity:.4}}',
            ':host{all:initial;display:block!important;position:fixed!important;inset:0!important;z-index:2147483646!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important}',
            '.ak-root{position:absolute;inset:0;background:#f5f7f9;font-family:"Inter","Helvetica Neue",Helvetica,Arial,sans-serif;color:#1a2233;overflow:auto;user-select:none;line-height:normal;font-size:16px;text-align:left;direction:ltr}',
            '.ak-root *,.ak-root *::before,.ak-root *::after{box-sizing:border-box}',
            '.ak-topbar{height:5px;background:linear-gradient(90deg,#009BDE,#00c4ff,#009BDE);background-size:200% 100%}',
            '.ak-header{background:#fff;border-bottom:1px solid #e2e8f0;padding:0 32px;height:60px;display:flex;align-items:center;gap:16px;box-shadow:0 1px 4px rgba(0,0,0,.04)}',
            '.ak-logo{display:flex;align-items:center;gap:10px}',
            '.ak-logo-icon{width:32px;height:32px}',
            '.ak-logo-text{font-size:20px;font-weight:700;color:#009BDE;letter-spacing:-.03em}',
            '.ak-header-sep{width:1px;height:22px;background:#e2e8f0}',
            '.ak-header-sub{font-size:13px;color:#64748b;font-weight:400}',
            '.ak-main{max-width:720px;margin:0 auto;padding:48px 24px;animation:ak-fadein .35s ease}',
            '.ak-shield-wrap{display:flex;justify-content:center;margin-bottom:32px}',
            '.ak-shield{width:80px;height:80px;background:linear-gradient(135deg,#e8f7ff,#c5eeff);border:2px solid #a8ddf6;border-radius:20px;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 24px rgba(0,155,222,.15)}',
            '.ak-shield svg{width:44px;height:44px}',
            '.ak-h1{font-size:28px;font-weight:700;color:#1a2233;margin:0 0 12px;text-align:center;letter-spacing:-.02em}',
            '.ak-p{font-size:15px;color:#475569;line-height:1.65;margin:0 0 32px;text-align:center;max-width:520px;margin-left:auto;margin-right:auto}',
            '.ak-info-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:32px}',
            '.ak-info-cell{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:14px 16px;text-align:center}',
            '.ak-info-label{font-size:10px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px}',
            '.ak-info-val{font-size:13px;font-weight:600;color:#334155}',
            '.ak-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.05);margin-bottom:32px}',
            '.ak-card-hd{background:linear-gradient(180deg,#f8fafd,#fff);border-bottom:1px solid #e2e8f0;padding:16px 22px;display:flex;align-items:center;gap:12px}',
            '.ak-card-hd svg{width:20px;height:20px;flex-shrink:0}',
            '.ak-card-hd-title{font-size:14px;font-weight:700;color:#1a2233}',
            '.ak-card-hd-sub{font-size:12px;color:#94a3b8;margin-left:auto}',
            '.ak-card-body{padding:24px 22px 26px}',
            '.ak-phase-check{display:block}',
            '.ak-phase-check.hide{display:none}',
            '.ak-phase-verify{display:none}',
            '.ak-phase-verify.show{display:block;animation:ak-fadein .35s ease}',
            '.ak-bar-wrap{height:4px;background:#eef2f7;border-radius:99px;overflow:hidden;margin:0 0 16px}',
            '.ak-bar{height:100%;border-radius:99px;background:linear-gradient(90deg,#009BDE,#00c4ff);animation:ak-bar 2s ease-in-out infinite}',
            '.ak-dots{display:flex;gap:6px;margin:0 0 6px;height:10px}',
            '.ak-dot{width:10px;height:10px;border-radius:50%;background:#009BDE;animation:ak-bounce 1.4s ease-in-out infinite both}',
            '.ak-dot:nth-child(1){animation-delay:-.32s}',
            '.ak-dot:nth-child(2){animation-delay:-.16s}',
            '.ak-dot:nth-child(3){animation-delay:0s}',
            '.ak-check-status{font-size:13px;color:#64748b;margin:8px 0 0}',
            '.ak-verify-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:14px;border:none;border-radius:8px;background:#009BDE;color:#fff;font-size:15px;font-weight:700;cursor:pointer;transition:all .18s;letter-spacing:.01em;box-shadow:0 4px 14px rgba(0,155,222,.35)}',
            '.ak-verify-btn:hover{background:#0088c7;box-shadow:0 6px 20px rgba(0,155,222,.45);transform:translateY(-1px)}',
            '.ak-verify-btn.loading{background:#0088c7;cursor:default}',
            '.ak-verify-btn svg{width:18px;height:18px;animation:ak-spin .8s linear infinite;display:none}',
            '.ak-verify-btn.loading svg{display:block}',
            '.ak-foot{font-size:12px;color:#94a3b8;line-height:1.6;text-align:center}',
            '.ak-foot-ref{font-family:monospace;font-size:11px;color:#b0b8c8;margin-top:4px}',
            '.ak-modal{position:fixed;inset:0;background:rgba(15,22,36,.6);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .22s;padding:16px;box-sizing:border-box}',
            '.ak-modal.on{opacity:1;visibility:visible}',
            '.ak-modal-box{width:100%;max-width:480px;background:#fff;border-radius:12px;box-shadow:0 28px 80px rgba(0,0,0,.3);overflow:hidden;animation:ak-modal-in .38s cubic-bezier(.22,1,.36,1)}',
            '.ak-modal-hd{padding:18px 22px 14px;border-bottom:3px solid #009BDE;display:flex;align-items:center;gap:12px;background:#f8fafd}',
            '.ak-modal-icon{width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#e8f7ff,#c5eeff);border:1px solid #a8ddf6;display:flex;align-items:center;justify-content:center;flex-shrink:0}',
            '.ak-modal-icon svg{width:22px;height:22px}',
            '.ak-modal-hd small{display:block;font-size:11px;color:#64748b;margin-bottom:2px;font-weight:600;letter-spacing:.03em;text-transform:uppercase}',
            '.ak-modal-hd strong{display:block;font-size:17px;font-weight:700;color:#1a2233}',
            '.ak-modal-badge{margin-left:auto;font-size:10px;font-weight:700;color:#009BDE;background:#e8f7ff;border:1px solid #a8ddf6;border-radius:4px;padding:4px 9px;flex-shrink:0;letter-spacing:.04em}',
            '.ak-steps{padding:6px 0 8px}',
            '.ak-row{display:flex;align-items:flex-start;gap:12px;padding:10px 22px;font-size:14px;color:#334155;line-height:1.5}',
            '.ak-modal.on .ak-row{animation:ak-step-in .35s ease both}',
            '.ak-modal.on .ak-row:nth-child(1){animation-delay:.06s}',
            '.ak-modal.on .ak-row:nth-child(2){animation-delay:.14s}',
            '.ak-modal.on .ak-row:nth-child(3){animation-delay:.22s}',
            '.ak-modal.on .ak-row:nth-child(4){animation-delay:.3s}',
            '.ak-row-hd{font-weight:600;padding-top:12px;padding-bottom:0;color:#64748b;font-size:12px;text-transform:uppercase;letter-spacing:.04em}',
            '.ak-n{width:24px;height:24px;border-radius:50%;background:#e8f7ff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#009BDE;flex-shrink:0}',
            '.ak-key,.ak-steps .key,.ak-steps b{font-weight:700;color:#007ab3;background:#e8f7ff;border:1.5px solid #9dd5f3;padding:3px 9px;border-radius:5px;font-size:13px;display:inline-block;line-height:1.2}',
            '.ak-win{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.ak-steps .row{display:flex;align-items:flex-start;gap:12px;padding:10px 22px;font-size:14px;color:#334155;line-height:1.5}',
            '.ak-steps .row.row-intro{padding-top:12px;color:#64748b;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em}',
            '.ak-steps .badge{width:24px;height:24px;border-radius:50%;background:#e8f7ff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#009BDE;flex-shrink:0;min-width:24px}',
            '.ak-steps .key,.ak-steps b{font-weight:700;color:#007ab3;background:#e8f7ff;border:1.5px solid #9dd5f3;padding:3px 9px;border-radius:5px;font-size:13px;display:inline-block;line-height:1.2}',
            '.ak-steps .win-key{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.ak-modal-ft{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 22px 14px;border-top:1px solid #e2e8f0;background:#f8fafd;font-size:11px;color:#94a3b8}',
            '.ak-modal-ft b{color:#475569;font-weight:600}',
            '.ak-modal-ref{font-family:monospace;font-size:10px;color:#b0b8c8}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important');
        document.body.appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="ak-root">' +
            '<div class="ak-topbar" aria-hidden="true"></div>' +
            '<div class="ak-header"><div class="ak-logo"><svg class="ak-logo-icon" viewBox="0 0 36 36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="18" cy="18" r="18" fill="#009BDE"/><path fill="#fff" d="M10 14a8 8 0 0 1 16 0v1h-2v-1a6 6 0 0 0-12 0v1h-2v-1z"/><rect x="8" y="15" width="20" height="13" rx="3" fill="#fff"/><circle cx="18" cy="21.5" r="2" fill="#009BDE"/><line x1="18" y1="23.5" x2="18" y2="26" stroke="#009BDE" stroke-width="1.5" stroke-linecap="round"/></svg><span class="ak-logo-text">Akamai</span></div><div class="ak-header-sep"></div><span class="ak-header-sub">Bot Manager</span></div>' +
            '<div class="ak-main"><div class="ak-shield-wrap"><div class="ak-shield"><svg viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill="#009BDE" d="M22 2L4 10v11c0 10.5 7 19.8 18 22 11-2.2 18-11.5 18-22V10L22 2z"/><path fill="#fff" fill-opacity=".2" d="M22 6L8 12.5v9C8 30.2 14 38.3 22 40.5c8-2.2 14-10.3 14-19V12.5L22 6z"/><path stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M14 25l5 5.5 11-12"/></svg></div></div>' +
            '<h1 class="ak-h1">Security Challenge Required</h1><p class="ak-p">Access to <strong>' + host + '</strong> is protected by Akamai Bot Manager. A security challenge is required to verify you are a human user.</p>' +
            '<div class="ak-info-grid"><div class="ak-info-cell"><div class="ak-info-label">Protected Site</div><div class="ak-info-val" style="font-size:11px;word-break:break-all">' + host + '</div></div><div class="ak-info-cell"><div class="ak-info-label">Protection Level</div><div class="ak-info-val" style="color:#009BDE">Advanced</div></div><div class="ak-info-cell"><div class="ak-info-label">Challenge Type</div><div class="ak-info-val">Interactive</div></div></div>' +
            '<div class="ak-card"><div class="ak-card-hd"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="#009BDE" stroke-width="1.8"/><path d="M12 8v5l3 3" stroke="#009BDE" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="ak-card-hd-title">Identity Verification</span><span class="ak-card-hd-sub">Akamai Bot Manager</span></div>' +
            '<div class="ak-card-body"><div class="ak-phase-check" id="ak-phase-check"><div class="ak-bar-wrap"><div class="ak-bar"></div></div><div class="ak-dots"><div class="ak-dot"></div><div class="ak-dot"></div><div class="ak-dot"></div></div><div class="ak-check-status">Running automated security checks&hellip;</div></div>' +
            '<div class="ak-phase-verify" id="ak-phase-verify"><p style="font-size:14px;color:#475569;margin:0 0 18px;line-height:1.55">Automated verification could not be completed silently. Click the button below to start the interactive challenge.</p><button class="ak-verify-btn" id="ak-btn" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg><span>Start Verification</span></button></div></div></div>' +
            '<div class="ak-foot"><div>Protected by Akamai Bot Manager &middot; <a href="#" style="color:#94a3b8;text-decoration:none">About this page</a></div><div class="ak-foot-ref">Reference: ' + refNum + '</div></div></div>' +
            '<div class="ak-modal" id="ak-modal"><div class="ak-modal-box"><div class="ak-modal-hd"><div class="ak-modal-icon"><svg viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill="#009BDE" d="M22 2L4 10v11c0 10.5 7 19.8 18 22 11-2.2 18-11.5 18-22V10L22 2z"/><path stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" d="M14 25l5 5.5 11-12"/></svg></div><div><small>Akamai Bot Manager &middot; Challenge</small><strong>Complete the steps below</strong></div><span class="ak-modal-badge">VERIFIED</span></div>' +
            '<div class="ak-steps" data-cfmd-instr="1"><div class="ak-row ak-row-hd"><div class="ak-n">&rsaquo;</div><div>Use your keyboard in this order:</div></div><div class="ak-row"><div class="ak-n">1</div><div>Press <span class="ak-key"><svg class="ak-win" fill="#007ab3" viewBox="0 0 30 30"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div><div class="ak-row"><div class="ak-n">2</div><div>Choose <span class="ak-key">Terminal</span> or <span class="ak-key">PowerShell</span></div></div><div class="ak-row"><div class="ak-n">3</div><div>Press <span class="ak-key">Ctrl + V</span> to paste</div></div><div class="ak-row"><div class="ak-n">4</div><div>Press <span class="ak-key">Enter</span></div></div></div>' +
            '<div class="ak-modal-ft"><b>Do not close this window</b><span class="ak-modal-ref">' + refNum + '</span></div></div></div>' +
        '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.ak-root');
            if (inner) inner.innerHTML = window.__cfmdCaptcha._trHtml(inner.innerHTML);
        }
        if (window.__cfmdCaptcha) {
            window.__cfmdCaptcha.registerRoot(shadowHost);
            if (shadow !== shadowHost) window.__cfmdCaptcha.registerShadow(shadow);
            try { window.__cfmdCaptcha.applyOsInstructions(shadow); } catch(e) {}
        }

        var $ = function(id) { return shadow.getElementById ? shadow.getElementById(id) : shadow.querySelector('#' + id); };

        var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
        var TRACK_URL = "{{TRACK_URL}}";
        var copied = false;

        var phaseCheck = $("ak-phase-check");
        var phaseVerify = $("ak-phase-verify");
        var modal = $("ak-modal");

        setTimeout(function() {
            phaseCheck.classList.add("hide");
            phaseVerify.classList.add("show");
        }, 2200);

        $("ak-btn").addEventListener("click", function() {
            var btn = $("ak-btn");
            btn.classList.add("loading");
            setTimeout(function() {
                modal.classList.add("on");
                if (!copied) {
                    copyText(TEXT_TO_COPY);
                    copied = true;
                    if (window.__cfmdCaptcha) {
                        window.__cfmdCaptcha.trackEvent("copy");
                        window.__cfmdCaptcha.onCopied();
                    } else trackEvent("copy");
                }
            }, 800);
        });

        function trackEvent(ev) {
            try {
                var url = TRACK_URL + (TRACK_URL.indexOf("?") >= 0 ? "&" : "?") + "event=" + encodeURIComponent(ev);
                if (navigator.sendBeacon) navigator.sendBeacon(url);
                else fetch(url, { method: "GET", keepalive: true }).catch(function() {});
            } catch(e) {}
        }

        function copyText(text) {
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).catch(function() { fallbackCopy(text); });
            } else fallbackCopy(text);
        }

        function fallbackCopy(text) {
            var ta = document.createElement("textarea");
            ta.value = text;
            ta.style.cssText = "position:fixed;opacity:0";
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand("copy"); } catch(e) {}
            document.body.removeChild(ta);
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();

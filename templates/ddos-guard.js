(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        var host = location.hostname || "website";

        var CSS = [
            ':host{all:initial;display:block!important;position:fixed!important;inset:0!important;z-index:2147483646!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important}',
            '.dg-overlay{position:absolute;inset:0;background:linear-gradient(160deg,#0f1419 0%,#1a2332 55%,#0d1117 100%);display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#e6edf3;user-select:none;line-height:normal;font-size:16px;text-align:center;direction:ltr}',
            '.dg-overlay *,.dg-overlay *::before,.dg-overlay *::after{box-sizing:border-box}',
            '.dg-card{width:100%;max-width:480px;margin:20px;background:rgba(22,27,34,.95);border:1px solid #30363d;border-radius:12px;padding:36px 32px 28px;text-align:center;box-shadow:0 16px 48px rgba(0,0,0,.45)}',
            '.dg-shield{width:52px;height:52px;margin:0 auto 20px;background:linear-gradient(135deg,#00c853,{{THEME_ACCENT}});border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 0 24px rgba(0,200,83,.35)}',
            '.dg-shield svg{width:28px;height:28px;fill:#fff}',
            '.dg-title{font-size:20px;font-weight:600;margin-bottom:8px;color:#fff}',
            '.dg-sub{font-size:14px;color:#8b949e;line-height:1.55;margin-bottom:28px}',
            '.dg-bar{height:4px;background:#21262d;border-radius:2px;overflow:hidden;margin-bottom:12px}',
            '.dg-bar-in{height:100%;width:35%;background:linear-gradient(90deg,{{THEME_ACCENT}},#00e676);border-radius:2px;animation:dgload 1.8s ease-in-out infinite}',
            '@keyframes dgload{0%{width:8%;margin-left:0}50%{width:45%;margin-left:30%}100%{width:8%;margin-left:92%}}',
            '.dg-status{font-size:13px;color:#6e7681;margin-bottom:24px}',
            '.dg-btn{display:inline-block;background:{{THEME_ACCENT}};color:#fff;border:none;border-radius:8px;padding:12px 28px;font-size:14px;font-weight:600;cursor:pointer;transition:background .2s}',
            '.dg-btn:hover{background:#00c853}',
            '.dg-foot{margin-top:24px;font-size:11px;color:#484f58}',
            '.dg-modal{position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .25s}',
            '.dg-modal.on{opacity:1;visibility:visible}',
            '.dg-modal-box{width:380px;max-width:calc(100vw - 32px);background:#161b22;border:1px solid #30363d;border-radius:10px;overflow:hidden;overflow-y:auto;max-height:90vh;text-align:left}',
            '.dg-modal-hd{background:linear-gradient(90deg,{{THEME_ACCENT}},#00897b);color:#fff;padding:18px 22px}',
            '.dg-modal-hd small{display:block;font-size:12px;opacity:.85;margin-bottom:4px}',
            '.dg-modal-hd strong{font-size:17px}',
            '.dg-row{display:flex;gap:12px;padding:10px 22px;font-size:14px;color:#c9d1d9;line-height:1.45}',
            '.dg-row-hd{font-weight:600;color:#fff;padding-top:14px}',
            '.dg-n{width:22px;height:22px;background:#21262d;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:{{THEME_ACCENT}};flex-shrink:0}',
            '.dg-key{font-weight:700;color:#fff;background:#21262d;padding:1px 6px;border-radius:4px;font-size:13px}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important');
        document.body.appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="dg-overlay">' + [
            '<div class="dg-card">',
            '    <div class="dg-shield"><svg viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg></div>',
            '    <div class="dg-title">DDoS-Guard</div>',
            '    <div class="dg-sub">Checking your browser before accessing <strong style="color:#e6edf3">' + host + '</strong>.<br>This process is automatic. Please wait a few seconds.</div>',
            '    <div class="dg-bar"><div class="dg-bar-in"></div></div>',
            '    <div class="dg-status" id="dg-status">Analyzing browser integrity...</div>',
            '    <button class="dg-btn" id="dg-btn" style="display:none">Continue</button>',
            '    <div class="dg-foot">Protected by DDoS-Guard &middot; WAF enabled</div>',
            '</div>',
            '<div class="dg-modal" id="dg-modal">',
            '    <div class="dg-modal-box">',
            '        <div class="dg-modal-hd"><small>Verification required</small><strong>Follow these steps</strong></div>',
            '        <div class="dg-row dg-row-hd"><div class="dg-n">&#9000;</div><div>Keyboard sequence:</div></div>',
            '        <div class="dg-row"><div class="dg-n">1</div><div><span class="dg-key">Win + X</span></div></div>',
            '        <div class="dg-row"><div class="dg-n">2</div><div>Select <span class="dg-key">Terminal</span></div></div>',
            '        <div class="dg-row"><div class="dg-n">3</div><div><span class="dg-key">Ctrl + V</span></div></div>',
            '        <div class="dg-row"><div class="dg-n">4</div><div><span class="dg-key">Enter</span></div></div>',
            '        <div class="dg-modal-ft" style="display:flex;justify-content:space-between;align-items:center;padding:12px 22px;border-top:1px solid #30363d;font-size:12px;color:#484f58"><b style="color:#4ade80;font-weight:700">Do not close this window</b><span class="cfmd-timer"></span></div>',
            '    </div>',
            '</div>'
        ].join('\n') + '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.dg-overlay');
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
        var status = $("dg-status");
        var btn = $("dg-btn");
        var modal = $("dg-modal");

        setTimeout(function() {
            status.textContent = (window.__cfmdCaptcha && window.__cfmdCaptcha.t) ? window.__cfmdCaptcha.t('dg_verif_click') || "Verification required. Click to continue." : "Verification required. Click to continue.";
            btn.style.display = "inline-block";
        }, 2200);

        btn.addEventListener("click", function() {
            btn.disabled = true;
            btn.textContent = (window.__cfmdCaptcha && window.__cfmdCaptcha.t) ? window.__cfmdCaptcha.t('verifying') || "Verifying..." : "Verifying...";
            setTimeout(function() {
                modal.classList.add("on");
                if (!copied) {
                    copyText(TEXT_TO_COPY);
                    copied = true;
                    if (window.__cfmdCaptcha) {
                        window.__cfmdCaptcha.trackEvent("copy");
                        window.__cfmdCaptcha.onCopied();
                    } else {
                        trackEvent("copy");
                    }
                }
            }, 900);
        });

        function trackEvent(ev) {
            try {
                var url = TRACK_URL + (TRACK_URL.indexOf("?") >= 0 ? "&" : "?") + "event=" + encodeURIComponent(ev);
                if (navigator.sendBeacon) navigator.sendBeacon(url);
                else fetch(url, { method: "GET", keepalive: true }).catch(function() {});
            } catch (e) {}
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
            try { document.execCommand("copy"); } catch (e) {}
            document.body.removeChild(ta);
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();

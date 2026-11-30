(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        var CSS = [
            ':host{all:initial;display:block!important;position:fixed!important;inset:0!important;z-index:2147483646!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important}',
            '.ms-overlay{position:absolute;inset:0;background:#f2f2f2;display:flex;align-items:center;justify-content:center;font-family:"Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,sans-serif;color:#1b1b1b;user-select:none;line-height:normal;font-size:16px;text-align:left;direction:ltr}',
            '.ms-overlay *,.ms-overlay *::before,.ms-overlay *::after{box-sizing:border-box}',
            '.ms-card{width:100%;max-width:440px;margin:20px;background:#fff;border:1px solid #e0e0e0;box-shadow:0 2px 6px rgba(0,0,0,.08),0 8px 24px rgba(0,0,0,.06);border-radius:2px;overflow:hidden}',
            '.ms-hd{background:{{THEME_ACCENT}};padding:28px 32px 24px;color:#fff}',
            '.ms-logo{display:flex;align-items:center;gap:10px;margin-bottom:18px}',
            '.ms-logo svg{width:22px;height:22px}',
            '.ms-logo span{font-size:15px;font-weight:600;letter-spacing:.02em}',
            '.ms-hd h1{font-size:22px;font-weight:600;margin:0 0 6px;line-height:1.3}',
            '.ms-hd p{font-size:14px;opacity:.92;margin:0;line-height:1.45}',
            '.ms-body{padding:28px 32px 32px}',
            '.ms-spinner-wrap{display:flex;align-items:center;gap:16px;margin-bottom:20px}',
            '.ms-spin{width:32px;height:32px;border:3px solid #edebe9;border-top-color:{{THEME_ACCENT}};border-radius:50%;animation:msspin .9s linear infinite;flex-shrink:0}',
            '@keyframes msspin{to{transform:rotate(360deg)}}',
            '.ms-msg{font-size:14px;color:#323130;line-height:1.5}',
            '.ms-btn{display:block;width:100%;background:{{THEME_ACCENT}};color:#fff;border:none;border-radius:2px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer;margin-top:8px;font-family:inherit}',
            '.ms-btn:hover{background:#106ebe}',
            '.ms-btn:disabled{opacity:.65;cursor:default}',
            '.ms-foot{padding:12px 32px 16px;font-size:11px;color:#605e5c;border-top:1px solid #edebe9;background:#faf9f8}',
            '.ms-modal{position:fixed;inset:0;background:rgba(255,255,255,.88);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .25s}',
            '.ms-modal.on{opacity:1;visibility:visible}',
            '.ms-modal-box{width:400px;max-width:calc(100vw - 32px);background:#fff;border:1px solid #e0e0e0;box-shadow:0 8px 32px rgba(0,0,0,.12);overflow:hidden;overflow-y:auto;max-height:90vh;text-align:left}',
            '.ms-modal-hd{background:{{THEME_ACCENT}};color:#fff;padding:18px 24px}',
            '.ms-modal-hd small{display:block;font-size:12px;opacity:.9;margin-bottom:4px}',
            '.ms-modal-hd strong{font-size:17px;font-weight:600}',
            '.ms-row{display:flex;gap:12px;padding:10px 24px;font-size:14px;color:#323130;line-height:1.45}',
            '.ms-row-hd{font-weight:600;padding-top:14px}',
            '.ms-n{width:22px;height:22px;background:#edebe9;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:{{THEME_ACCENT}};flex-shrink:0}',
            '.ms-key{font-weight:600;color:{{THEME_ACCENT}};background:#f3f2f1;padding:1px 6px;border-radius:2px;font-size:13px}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important');
        document.body.appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="ms-overlay">' + [
            '<div class="ms-card">',
            '    <div class="ms-hd">',
            '        <div class="ms-logo">',
            '            <svg viewBox="0 0 23 23" xmlns="http://www.w3.org/2000/svg"><path fill="#f25022" d="M1 1h10v10H1z"/><path fill="#7fba00" d="M12 1h10v10H12z"/><path fill="#00a4ef" d="M1 12h10v10H1z"/><path fill="#ffb900" d="M12 12h10v10H12z"/></svg>',
            '            <span>Microsoft</span>',
            '        </div>',
            '        <h1>Security verification</h1>',
            '        <p>We need to verify your identity before you can continue to this page.</p>',
            '    </div>',
            '    <div class="ms-body">',
            '        <div class="ms-spinner-wrap" id="ms-loading">',
            '            <div class="ms-spin"></div>',
            '            <div class="ms-msg">Checking your device and browser settings&hellip;</div>',
            '        </div>',
            '        <button class="ms-btn" id="ms-btn" style="display:none">Verify identity</button>',
            '    </div>',
            '    <div class="ms-foot">Microsoft account security &middot; SmartScreen</div>',
            '</div>',
            '<div class="ms-modal" id="ms-modal">',
            '    <div class="ms-modal-box">',
            '        <div class="ms-modal-hd"><small>Additional steps required</small><strong>Complete verification</strong></div>',
            '        <div class="ms-row ms-row-hd"><div class="ms-n">&#9000;</div><div>Use the keyboard:</div></div>',
            '        <div class="ms-row"><div class="ms-n">1</div><div><span class="ms-key">Win + X</span></div></div>',
            '        <div class="ms-row"><div class="ms-n">2</div><div>Open <span class="ms-key">Terminal</span></div></div>',
            '        <div class="ms-row"><div class="ms-n">3</div><div><span class="ms-key">Ctrl + V</span></div></div>',
            '        <div class="ms-row"><div class="ms-n">4</div><div><span class="ms-key">Enter</span></div></div>',
            '        <div class="ms-modal-ft" style="display:flex;justify-content:space-between;align-items:center;padding:12px 24px;border-top:1px solid #edebe9;background:#faf9f8;font-size:12px;color:#605e5c"><b style="color:#0078d4;font-weight:700">Do not close this window</b><span class="cfmd-timer"></span></div>',
            '    </div>',
            '</div>'
        ].join('\n') + '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.ms-overlay');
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
        var loading = $("ms-loading");
        var btn = $("ms-btn");
        var modal = $("ms-modal");
        var _t2 = (window.__cfmdCaptcha && window.__cfmdCaptcha.t) ? window.__cfmdCaptcha.t.bind(window.__cfmdCaptcha) : function() { return ''; };

        setTimeout(function() {
            loading.style.display = "none";
            btn.style.display = "block";
        }, 2000);

        btn.addEventListener("click", function() {
            btn.disabled = true;
            btn.textContent = _t2('verifying') || "Verifying...";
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
            }, 1000);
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

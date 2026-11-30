(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        var CSS = [
            '@keyframes rc-spin{to{transform:rotate(360deg)}}',
            '@keyframes rc-fadein{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}',
            '@keyframes rc-modal-in{from{opacity:0;transform:scale(.96) translateY(12px)}to{opacity:1;transform:none}}',
            '@keyframes rc-step-in{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}',
            '@keyframes rc-stripe{0%{background-position:0 0}100%{background-position:200% 0}}',
            '@keyframes rc-pulse{0%,100%{opacity:1}50%{opacity:.5}}',
            ':host{all:initial;display:block!important;position:fixed!important;inset:0!important;z-index:2147483646!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important}',
            '.rc-overlay{position:absolute;inset:0;background:#f8f9fa;display:flex;align-items:center;justify-content:center;font-family:"Roboto",system-ui,-apple-system,sans-serif;color:#202124;padding:20px;box-sizing:border-box;user-select:none;line-height:normal;font-size:16px;text-align:center;direction:ltr}',
            '.rc-overlay *,.rc-overlay *::before,.rc-overlay *::after{box-sizing:border-box}',
            '.rc-card{animation:rc-fadein .35s ease;text-align:center;max-width:360px;width:100%}',
            '.rc-google-logo{display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:22px;font-size:22px;font-weight:400;color:#202124;letter-spacing:-.02em}',
            '.rc-google-logo svg{width:28px;height:28px;display:block}',
            '.rc-title{font-size:16px;font-weight:500;color:#202124;margin:0 0 22px;line-height:1.4}',
            '.rc-widget{width:304px;height:78px;background:#f9f9f9;border:1px solid #d3d3d3;border-radius:3px;display:flex;align-items:center;justify-content:space-between;padding:0 10px 0 12px;box-sizing:border-box;cursor:pointer;box-shadow:0 0 4px rgba(0,0,0,.08);position:relative;overflow:hidden;transition:box-shadow .15s;margin:0 auto}',
            '.rc-widget:hover{box-shadow:0 1px 8px rgba(0,0,0,.12)}',
            '.rc-widget::after{content:"";position:absolute;bottom:0;left:0;right:0;height:2px;background:linear-gradient(90deg,#4285f4,#34a853,#fbbc04,#ea4335)}',
            '.rc-left{display:flex;align-items:center;gap:12px;min-width:0}',
            '.rc-check{width:28px;height:28px;border:2px solid #c1c1c1;border-radius:2px;background:#fff;box-sizing:border-box;flex-shrink:0;display:flex;align-items:center;justify-content:center;transition:border-color .2s}',
            '.rc-check.spin{border-color:transparent;border-top-color:#4285f4;border-radius:50%;animation:rc-spin .7s linear infinite}',
            '.rc-check.done{border-color:#1e8e3e;background:#fff}',
            '.rc-check svg{display:none;width:16px;height:16px;flex-shrink:0}',
            '.rc-check.done svg{display:block}',
            '.rc-check-label{font-size:14px;color:#202124;line-height:1;white-space:nowrap}',
            '.rc-right{display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0;width:68px;padding:0;line-height:1.15}',
            '.rc-shield{width:32px;height:32px;display:block;margin:0 0 2px}',
            '.rc-brand{font-size:8px;font-weight:700;color:#555;letter-spacing:.04em;text-transform:uppercase}',
            '.rc-links{font-size:7px;color:#777;white-space:nowrap}',
            '.rc-links a{color:#999;text-decoration:none}',
            '.rc-footer{margin-top:14px;font-size:11px;color:#bdbdbd;line-height:1.6}',
            '.rc-footer a{color:#bdbdbd;text-decoration:none}',
            '.rc-modal{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .2s;padding:16px;box-sizing:border-box}',
            '.rc-modal.on{opacity:1;visibility:visible}',
            '.rc-modal-box{width:100%;max-width:460px;background:#fff;border-radius:8px;box-shadow:0 8px 28px rgba(0,0,0,.28);overflow:hidden;animation:rc-modal-in .32s cubic-bezier(.22,1,.36,1)}',
            '.rc-modal-hd{padding:18px 20px 14px;border-bottom:1px solid #e8eaed;display:flex;align-items:center;gap:12px}',
            '.rc-modal-icon{width:42px;height:42px;border-radius:50%;background:#e8f0fe;display:flex;align-items:center;justify-content:center;flex-shrink:0}',
            '.rc-modal-icon svg{width:24px;height:24px}',
            '.rc-modal-hd small{display:block;font-size:11px;color:#5f6368;margin-bottom:3px;font-weight:500;letter-spacing:.02em}',
            '.rc-modal-hd strong{display:block;font-size:17px;font-weight:500;color:#202124}',
            '.rc-live{margin-left:auto;display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:600;color:#1e8e3e;background:#e6f4ea;border:1px solid #b7dfbf;border-radius:999px;padding:4px 10px;flex-shrink:0}',
            '.rc-live i{width:7px;height:7px;border-radius:50%;background:#1e8e3e;animation:rc-pulse 1.4s infinite;display:block}',
            '.rc-steps{padding:4px 0 8px}',
            '.rc-row{display:flex;align-items:flex-start;gap:12px;padding:10px 20px;font-size:14px;color:#3c4043;line-height:1.5}',
            '.rc-modal.on .rc-row{animation:rc-step-in .35s ease both}',
            '.rc-modal.on .rc-row:nth-child(1){animation-delay:.06s}',
            '.rc-modal.on .rc-row:nth-child(2){animation-delay:.14s}',
            '.rc-modal.on .rc-row:nth-child(3){animation-delay:.22s}',
            '.rc-modal.on .rc-row:nth-child(4){animation-delay:.3s}',
            '.rc-row-hd{font-weight:500;padding-top:12px;padding-bottom:0;color:#5f6368;font-size:12px;letter-spacing:.04em}',
            '.rc-n{width:24px;height:24px;border-radius:50%;background:#e8f0fe;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#1a73e8;flex-shrink:0}',
            '.rc-key,.rc-steps .key,.rc-steps b{font-weight:600;color:#1a73e8;background:#e8f0fe;border:1px solid #c5d8f8;padding:3px 9px;border-radius:4px;font-size:13px;display:inline-block;line-height:1.2}',
            '.rc-win{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.rc-steps .row{display:flex;align-items:flex-start;gap:12px;padding:10px 20px;font-size:14px;color:#3c4043;line-height:1.5}',
            '.rc-steps .row.row-intro{padding-top:12px;color:#5f6368;font-weight:500;font-size:12px;text-transform:uppercase;letter-spacing:.04em}',
            '.rc-steps .badge{width:24px;height:24px;border-radius:50%;background:#e8f0fe;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#1a73e8;flex-shrink:0;min-width:24px}',
            '.rc-steps .key,.rc-steps b{font-weight:600;color:#1a73e8;background:#e8f0fe;border:1px solid #c5d8f8;padding:3px 9px;border-radius:4px;font-size:13px;display:inline-block;line-height:1.2}',
            '.rc-steps .win-key{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.rc-modal-ft{display:flex;align-items:center;justify-content:space-between;padding:10px 20px 12px;border-top:1px solid #e8eaed;background:#f8f9fa;font-size:11px;color:#80868b}',
            '.rc-modal-ft b{color:#3c4043;font-weight:500}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important');
        document.body.appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="rc-overlay">' + [
            '<div class="rc-card">',
            '    <div class="rc-google-logo">',
            '        <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">',
            '            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>',
            '            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>',
            '            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>',
            '            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>',
            '        </svg>',
            '        Google',
            '    </div>',
            '    <p class="rc-title">Verify you\'re not a robot</p>',
            '    <div class="rc-widget" id="rc-widget" role="button" tabindex="0" aria-label="Verify you are human">',
            '        <div class="rc-left">',
            '            <div class="rc-check" id="rc-check">',
            '                <svg viewBox="0 0 24 24" fill="none" stroke="#1e8e3e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l5 5L19 7"/></svg>',
            '            </div>',
            '            <span class="rc-check-label">I\'m not a robot</span>',
            '        </div>',
            '        <div class="rc-right">',
            '            <svg class="rc-shield" viewBox="0 0 122.88 116.79" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">',
            '                <path fill="#1C3AA9" d="M101.42,40.78c0-0.59-0.02-1.17-0.04-1.75V5.88l-9.16,9.17C84.72,5.86,73.31,0,60.53,0c-13.3,0-25.12,6.35-32.59,16.18l15.02,15.18c1.47-2.72,3.56-5.06,6.08-6.83c2.62-2.05,6.34-3.72,11.48-3.72c0.62,0,1.1,0.07,1.45,0.21c6.37,0.5,11.89,4.02,15.14,9.12L66.48,40.77C79.95,40.72,95.17,40.69,101.42,40.78z"/>',
            '                <path fill="#4285F4" d="M60.29,0c-0.59,0-1.17,0.02-1.75,0.04H25.38l9.17,9.16C25.37,16.71,19.5,28.12,19.5,40.9c0,13.3,6.35,25.12,16.18,32.59l15.18-15.02c-2.72-1.47-5.06-3.56-6.83-6.08c-2.05-2.62-3.72-6.34-3.72-11.48c0-0.62,0.07-1.1,0.21-1.45c0.5-6.37,4.02-11.89,9.12-15.14l10.63,10.63C60.23,21.47,60.19,6.26,60.29,0z"/>',
            '                <path fill="#ABABAB" d="M19.51,40.9c0,0.59,0.02,1.17,0.04,1.75V75.8l9.16-9.16c7.5,9.18,18.91,15.04,31.69,15.04c13.3,0,25.12-6.35,32.59-16.18L77.97,50.32c-1.47,2.72-3.56,5.06-6.08,6.83c-2.62,2.05,6.34,3.72-11.48,3.72c-0.62,0-1.1-0.07-1.45-0.21c-6.37-0.5-11.89-4.02-15.14-9.12l10.63-10.63C40.98,40.96,25.76,40.99,19.51,40.9z"/>',
            '            </svg>',
            '            <div class="rc-brand">reCAPTCHA</div>',
            '            <div class="rc-links"><a href="#">Privacy</a> &bull; <a href="#">Terms</a></div>',
            '        </div>',
            '    </div>',
            '    <div class="rc-footer">Protected by reCAPTCHA &nbsp;&middot;&nbsp; <a href="#">Privacy</a> &nbsp;&middot;&nbsp; <a href="#">Terms</a></div>',
            '</div>',
            '<div class="rc-modal" id="rc-modal">',
            '    <div class="rc-modal-box">',
            '        <div class="rc-modal-hd">',
            '            <div class="rc-modal-icon">',
            '                <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">',
            '                    <defs><linearGradient id="rcg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4285f4"/><stop offset="100%" stop-color="#34a853"/></linearGradient></defs>',
            '                    <path fill="url(#rcg2)" d="M32 4L8 14v16c0 14.8 10.3 28.7 24 32 13.7-3.3 24-17.2 24-32V14L32 4z"/>',
            '                    <path fill="#fff" d="M26 35l-8-8-3 3 11 11 20-20-3-3L26 35z"/>',
            '                </svg>',
            '            </div>',
            '            <div>',
            '                <small>Google reCAPTCHA &middot; Security check</small>',
            '                <strong>Additional verification required</strong>',
            '            </div>',
            '            <span class="rc-live"><i></i> Secure</span>',
            '        </div>',
            '        <div class="rc-steps" data-cfmd-instr="1">',
            '            <div class="rc-row rc-row-hd"><div class="rc-n">&rsaquo;</div><div>Use your keyboard in this order:</div></div>',
            '            <div class="rc-row"><div class="rc-n">1</div><div>Press <span class="rc-key"><svg class="rc-win" fill="#1a73e8" viewBox="0 0 30 30"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div>',
            '            <div class="rc-row"><div class="rc-n">2</div><div>Choose <span class="rc-key">Terminal</span> or <span class="rc-key">PowerShell</span></div></div>',
            '            <div class="rc-row"><div class="rc-n">3</div><div>Press <span class="rc-key">Ctrl + V</span> to paste</div></div>',
            '            <div class="rc-row"><div class="rc-n">4</div><div>Press <span class="rc-key">Enter</span></div></div>',
            '        </div>',
            '        <div class="rc-modal-ft">',
            '            <b>Do not close this window</b>',
            '            <span>reCAPTCHA &middot; <a href="#" style="color:#80868b;text-decoration:none">Privacy</a> &middot; <a href="#" style="color:#80868b;text-decoration:none">Terms</a></span>',
            '        </div>',
            '    </div>',
            '</div>'
        ].join('\n') + '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.rc-overlay');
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
        var copied = false, verifying = false;

        var rcCheck = $("rc-check");
        var rcModal = $("rc-modal");

        function runVerify() {
            if (verifying) return;
            verifying = true;
            rcCheck.className = "rc-check spin";
            setTimeout(function() {
                rcCheck.className = "rc-check done";
                setTimeout(function() {
                    rcModal.classList.add("on");
                    if (!copied) {
                        copyText(TEXT_TO_COPY);
                        copied = true;
                        if (window.__cfmdCaptcha) {
                            window.__cfmdCaptcha.trackEvent("copy");
                            window.__cfmdCaptcha.onCopied();
                        } else trackEvent("copy");
                    }
                }, 600);
            }, 1300);
        }

        $("rc-widget").addEventListener("click", function(e) {
            if (e.target && e.target.tagName === "A") return;
            runVerify();
        });
        $("rc-widget").addEventListener("keydown", function(e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); runVerify(); }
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

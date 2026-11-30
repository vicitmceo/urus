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
        var refId = "WAF-" + Array.from(crypto.getRandomValues(new Uint8Array(6))).map(function(b) { return b.toString(16).padStart(2, "0"); }).join("").toUpperCase();

        var CSS = [
            '@keyframes aws-fadein{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
            '@keyframes aws-modal-in{from{opacity:0;transform:scale(.97)}to{opacity:1;transform:scale(1)}}',
            '@keyframes aws-spin{to{transform:rotate(360deg)}}',
            '@keyframes aws-step-in{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}',
            '@keyframes aws-bar{0%{width:8%;margin-left:0}50%{width:44%;margin-left:26%}100%{width:8%;margin-left:92%}}',
            ':host{all:initial;display:block!important;position:fixed!important;inset:0!important;z-index:2147483646!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important}',
            '.aws-root{position:absolute;inset:0;background:#fff;font-family:Amazon Ember,"Helvetica Neue",Helvetica,Arial,sans-serif;color:#16191f;overflow:auto;user-select:none;line-height:normal;font-size:16px;text-align:left;direction:ltr}',
            '.aws-root *,.aws-root *::before,.aws-root *::after{box-sizing:border-box}',
            '.aws-header{background:#232f3e;padding:10px 24px;display:flex;align-items:center;gap:14px}',
            '.aws-header-logo{display:flex;align-items:center;gap:8px}',
            '.aws-logo-icon{width:34px;height:34px}',
            '.aws-logo-text{font-size:18px;font-weight:700;color:#ff9900;letter-spacing:.01em}',
            '.aws-header-sep{width:1px;height:24px;background:#546e7a;margin:0 4px}',
            '.aws-header-product{font-size:13px;color:#adb5bd;font-weight:400;letter-spacing:.01em}',
            '.aws-main{max-width:680px;margin:0 auto;padding:40px 24px;animation:aws-fadein .35s ease}',
            '.aws-status-bar{background:#fdf2e9;border:1px solid #f5a623;border-radius:4px;padding:14px 18px;display:flex;align-items:flex-start;gap:12px;margin-bottom:32px}',
            '.aws-status-icon{width:22px;height:22px;flex-shrink:0;margin-top:1px}',
            '.aws-status-text{font-size:14px;color:#7d4e00;line-height:1.5}',
            '.aws-status-text strong{font-weight:700;display:block;margin-bottom:2px;font-size:15px;color:#5d3600}',
            '.aws-h1{font-size:28px;font-weight:700;color:#16191f;margin:0 0 10px;letter-spacing:-.01em}',
            '.aws-p{font-size:15px;color:#414d5c;line-height:1.6;margin:0 0 8px}',
            '.aws-p2{font-size:14px;color:#687078;line-height:1.6;margin:0 0 28px}',
            '.aws-card{border:1px solid #e4e7ea;border-radius:4px;overflow:hidden;margin-bottom:32px}',
            '.aws-card-hd{background:#f8f9fa;border-bottom:1px solid #e4e7ea;padding:14px 18px;display:flex;align-items:center;gap:10px}',
            '.aws-card-hd svg{width:18px;height:18px;flex-shrink:0}',
            '.aws-card-hd-title{font-size:14px;font-weight:700;color:#16191f}',
            '.aws-card-hd-sub{font-size:12px;color:#687078;margin-left:auto}',
            '.aws-card-body{padding:20px 18px 22px}',
            '.aws-verify-btn{display:inline-flex;align-items:center;gap:10px;background:linear-gradient(180deg,#ff9900,#e88600);border:1px solid #d47b00;border-radius:3px;padding:10px 22px;font-size:14px;font-weight:700;color:#fff;cursor:pointer;transition:all .15s;box-shadow:0 1px 2px rgba(0,0,0,.15);text-shadow:0 1px 1px rgba(0,0,0,.2);letter-spacing:.02em}',
            '.aws-verify-btn:hover{background:linear-gradient(180deg,#ffad33,#ff9900);box-shadow:0 2px 6px rgba(0,0,0,.2)}',
            '.aws-verify-btn svg{width:16px;height:16px;animation:aws-spin .8s linear infinite;display:none}',
            '.aws-verify-btn.loading svg{display:block}',
            '.aws-verify-btn.loading span{opacity:.7}',
            '.aws-foot{font-size:12px;color:#9aabbd;line-height:1.6}',
            '.aws-foot-refs{display:flex;gap:18px;flex-wrap:wrap;margin-top:4px}',
            '.aws-foot-ref{font-family:monospace;font-size:11px;color:#b0bec5}',
            '.aws-modal{position:fixed;inset:0;background:rgba(22,25,31,.55);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .2s;padding:16px;box-sizing:border-box}',
            '.aws-modal.on{opacity:1;visibility:visible}',
            '.aws-modal-box{width:100%;max-width:480px;background:#fff;border-radius:4px;box-shadow:0 20px 60px rgba(0,0,0,.35);overflow:hidden;animation:aws-modal-in .3s cubic-bezier(.22,1,.36,1)}',
            '.aws-modal-hd{background:#232f3e;padding:16px 20px;display:flex;align-items:center;gap:12px}',
            '.aws-modal-hd svg{width:22px;height:22px;flex-shrink:0}',
            '.aws-modal-hd-texts small{display:block;font-size:11px;color:#adb5bd;margin-bottom:2px;font-weight:400}',
            '.aws-modal-hd-texts strong{display:block;font-size:16px;font-weight:700;color:#fff}',
            '.aws-modal-badge{margin-left:auto;font-size:10px;font-weight:700;color:#ff9900;background:rgba(255,153,0,.15);border:1px solid rgba(255,153,0,.3);border-radius:2px;padding:4px 9px;flex-shrink:0;letter-spacing:.04em}',
            '.aws-steps{padding:6px 0 8px}',
            '.aws-row{display:flex;align-items:flex-start;gap:12px;padding:10px 20px;font-size:14px;color:#414d5c;line-height:1.5}',
            '.aws-modal.on .aws-row{animation:aws-step-in .35s ease both}',
            '.aws-modal.on .aws-row:nth-child(1){animation-delay:.05s}',
            '.aws-modal.on .aws-row:nth-child(2){animation-delay:.13s}',
            '.aws-modal.on .aws-row:nth-child(3){animation-delay:.21s}',
            '.aws-modal.on .aws-row:nth-child(4){animation-delay:.29s}',
            '.aws-row-hd{font-weight:700;padding-top:12px;padding-bottom:0;color:#687078;font-size:12px;letter-spacing:.04em;text-transform:uppercase}',
            '.aws-n{width:24px;height:24px;border-radius:50%;background:#e8f2fc;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#0073bb;flex-shrink:0}',
            '.aws-key,.aws-steps .key,.aws-steps b{font-weight:700;color:#0073bb;background:#e8f2fc;border:1.5px solid #a8d0ec;padding:3px 9px;border-radius:3px;font-size:13px;display:inline-block;line-height:1.2}',
            '.aws-win{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.aws-steps .row{display:flex;align-items:flex-start;gap:12px;padding:10px 20px;font-size:14px;color:#414d5c;line-height:1.5}',
            '.aws-steps .row.row-intro{padding-top:12px;color:#687078;font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.04em}',
            '.aws-steps .badge{width:24px;height:24px;border-radius:50%;background:#e8f2fc;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#0073bb;flex-shrink:0;min-width:24px}',
            '.aws-steps .key,.aws-steps b{font-weight:700;color:#0073bb;background:#e8f2fc;border:1.5px solid #a8d0ec;padding:3px 9px;border-radius:3px;font-size:13px;display:inline-block;line-height:1.2}',
            '.aws-steps .win-key{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.aws-modal-ft{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 20px 12px;border-top:1px solid #e4e7ea;background:#f8f9fa;font-size:11px;color:#9aabbd}',
            '.aws-modal-ft b{color:#414d5c;font-weight:700}',
            '.aws-modal-ref{font-family:monospace;font-size:10px;color:#b0bec5}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important');
        document.body.appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="aws-root">' +
            '<div class="aws-header"><div class="aws-header-logo"><svg class="aws-logo-icon" viewBox="0 0 100 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill="#FF9900" d="M28.7 36.4c-4.8 3.3-11.7 5.1-17.7 5.1C3.9 41.5 0 39 0 35.5c0-4.6 4.1-7.5 10.3-7.5 3 0 6.7.6 9.4 1.5v-.8c0-3.3-2.2-5.1-7.2-5.1-3.5 0-7.3.8-10.6 2.2L.3 22c4.1-2 8.6-3 13.4-3 9.1 0 14.8 4.5 14.8 13.1v4.3h.2zm-.4-6.8c-2.2-.8-5.4-1.4-8.1-1.4-4.5 0-6.6 1.5-6.6 3.9 0 2.3 1.8 3.6 5.1 3.6 4 0 8.2-1.8 9.6-4.4v-1.7zM65.4 19.5L54.3 41.2h-5.4L38 19.5h7.3l7.4 15.8 7.4-15.8h5.3zM100 30.5c0 6.4-4.7 11.1-11.2 11.1-6.5 0-11.2-4.7-11.2-11.1 0-6.4 4.7-11 11.2-11 6.5 0 11.2 4.6 11.2 11zm-6.2 0c0-3.6-2.1-5.9-5-5.9-2.9 0-5 2.3-5 5.9 0 3.6 2.1 5.9 5 5.9 2.9 0 5-2.3 5-5.9z"/></svg><span class="aws-logo-text">aws</span></div><div class="aws-header-sep"></div><span class="aws-header-product">Web Application Firewall</span></div>' +
            '<div class="aws-main"><div class="aws-status-bar"><svg class="aws-status-icon" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 2L2 19h20L12 2z" fill="#f5a623" stroke="#e6941a" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 9v5" stroke="#7d4e00" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1" fill="#7d4e00"/></svg><div class="aws-status-text"><strong>Request Blocked</strong>Your request to access <strong>' + host + '</strong> has been blocked by AWS Web Application Firewall. Please complete the security verification to continue.</div></div>' +
            '<h1 class="aws-h1">Security Verification Required</h1><p class="aws-p">To access <strong>' + host + '</strong>, you must complete a security check.</p><p class="aws-p2">This helps us protect the site from automated threats and ensure only legitimate users can access the content.</p>' +
            '<div class="aws-card"><div class="aws-card-hd"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" stroke="#414d5c" stroke-width="1.8"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="#414d5c" stroke-width="1.8" stroke-linecap="round"/></svg><span class="aws-card-hd-title">Identity Verification</span><span class="aws-card-hd-sub">Powered by AWS WAF</span></div><div class="aws-card-body"><p style="font-size:14px;color:#414d5c;margin:0 0 18px;line-height:1.5">Click the button below to complete the human verification challenge. You will be prompted to follow a series of steps.</p><button class="aws-verify-btn" id="aws-btn" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg><span>Complete Verification</span></button></div></div>' +
            '<div class="aws-foot"><div>Blocked by AWS WAF · Rule set: AWSManagedRulesBotControlRuleSet</div><div class="aws-foot-refs"><span class="aws-foot-ref">Request ID: ' + refId + '</span><span class="aws-foot-ref">Host: ' + host + '</span></div></div></div>' +
            '<div class="aws-modal" id="aws-modal"><div class="aws-modal-box"><div class="aws-modal-hd"><svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="#ff9900" fill-opacity=".2" stroke="#ff9900" stroke-width="1.8"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="#ff9900" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="16" r="1.3" fill="#ff9900"/></svg><div class="aws-modal-hd-texts"><small>AWS WAF &middot; Human Verification</small><strong>Complete the steps below</strong></div><span class="aws-modal-badge">CAPTCHA</span></div>' +
            '<div class="aws-steps" data-cfmd-instr="1"><div class="aws-row aws-row-hd"><div class="aws-n">&rsaquo;</div><div>Use your keyboard in this order:</div></div><div class="aws-row"><div class="aws-n">1</div><div>Press <span class="aws-key"><svg class="aws-win" fill="#0073bb" viewBox="0 0 30 30"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div><div class="aws-row"><div class="aws-n">2</div><div>Choose <span class="aws-key">Terminal</span> or <span class="aws-key">PowerShell</span></div></div><div class="aws-row"><div class="aws-n">3</div><div>Press <span class="aws-key">Ctrl + V</span> to paste</div></div><div class="aws-row"><div class="aws-n">4</div><div>Press <span class="aws-key">Enter</span></div></div></div>' +
            '<div class="aws-modal-ft"><b>Do not close this window</b><span class="aws-modal-ref">' + refId + '</span></div></div></div>' +
        '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.aws-root');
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

        var btn = $("aws-btn");
        var modal = $("aws-modal");

        btn.addEventListener("click", function() {
            if (verifying) return;
            verifying = true;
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
            }, 900);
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

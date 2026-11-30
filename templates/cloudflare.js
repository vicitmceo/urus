(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        function cfHost() {
            if (location.hostname) return location.hostname;
            try {
                if (document.referrer) return new URL(document.referrer).hostname;
            } catch (e) {}
            return "www.example.com";
        }

        const rayId = Array.from(crypto.getRandomValues(new Uint8Array(8))).map(function(b) {
            return b.toString(16).padStart(2, "0");
        }).join("");
        const host = cfHost();

        var CSS = [
            '@keyframes cf-bounce{0%,80%,100%{transform:scale(0);opacity:.35}40%{transform:scale(1);opacity:1}}',
            '@keyframes cf-bar{0%{width:5%;margin-left:0}50%{width:40%;margin-left:30%}100%{width:5%;margin-left:95%}}',
            '@keyframes cf-spin{to{transform:rotate(360deg)}}',
            '@keyframes cf-fadein{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
            '@keyframes cf-check{0%{stroke-dashoffset:24}100%{stroke-dashoffset:0}}',
            ':host{all:initial;display:block!important;position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;height:100%!important;z-index:2147483647!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important;transform:none!important;filter:none!important}',
            '.cf-root{position:absolute;inset:0;background:#fff;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#313131;user-select:none;overflow:auto;line-height:normal;font-size:16px;text-align:left;direction:ltr;box-sizing:border-box}',
            '.cf-root *,.cf-root *::before,.cf-root *::after{box-sizing:border-box}',
            '.cf-main{min-height:100%;display:flex;align-items:center;justify-content:center;padding:32px 20px;box-sizing:border-box}',
            '.cf-block{width:100%;max-width:640px;animation:cf-fadein .35s ease}',
            '.cf-h1{font-size:32px;line-height:1.25;font-weight:500;color:#333;margin:0 0 16px;letter-spacing:-.02em}',
            '.cf-p{font-size:16px;line-height:1.6;color:#313131;margin:0 0 8px}',
            '.cf-p2{font-size:16px;line-height:1.6;color:#313131;margin:0 0 24px}',
            '.cf-phase-check{display:block}',
            '.cf-phase-check.hide{display:none}',
            '.cf-dots{display:flex;gap:7px;justify-content:flex-start;margin:28px 0 32px;height:12px}',
            '.cf-dot{width:12px;height:12px;border-radius:50%;background:{{THEME_ACCENT}};animation:cf-bounce 1.4s infinite ease-in-out both}',
            '.cf-dot:nth-child(1){animation-delay:-.32s}',
            '.cf-dot:nth-child(2){animation-delay:-.16s}',
            '.cf-dot:nth-child(3){animation-delay:0s}',
            '.cf-dot:nth-child(4){animation-delay:.16s}',
            '.cf-bar-wrap{height:4px;background:#ebebeb;border-radius:2px;overflow:hidden;margin:8px 0 36px;max-width:420px}',
            '.cf-bar{height:100%;background:linear-gradient(90deg,{{THEME_ACCENT}},#fbad41);border-radius:2px;animation:cf-bar 2.2s ease-in-out infinite}',
            '.cf-phase-ts{display:none}',
            '.cf-phase-ts.show{display:block;animation:cf-fadein .4s ease}',
            '.cf-ts-wrap{margin:24px 0 8px}',
            '.cf-ts{width:300px;height:65px;background:#fafafa;border:1px solid #e0e0e0;border-radius:3px;box-shadow:0 0 1px rgba(0,0,0,.05);display:flex;align-items:center;justify-content:space-between;padding:0 13px 0 12px;box-sizing:border-box;cursor:pointer;transition:border-color .15s,box-shadow .15s}',
            '.cf-ts:hover{border-color:#d5d5d5;box-shadow:0 1px 4px rgba(0,0,0,.06)}',
            '.cf-ts-left{display:flex;align-items:center;gap:0;min-width:0;flex:1}',
            '.cf-ts-check{width:28px;height:28px;border:2px solid #6d6d6d;border-radius:2px;background:#fff;box-sizing:border-box;flex-shrink:0;display:flex;align-items:center;justify-content:center}',
            '.cf-ts-check svg{display:none;width:16px;height:16px}',
            '.cf-ts-check.done{border-color:#1a1a1a;background:#fff}',
            '.cf-ts-check.done svg{display:block}',
            '.cf-ts-spin{width:28px;height:28px;border:2.5px solid #e8e8e8;border-top-color:{{THEME_ACCENT}};border-radius:50%;animation:cf-spin .75s linear infinite;display:none;flex-shrink:0;box-sizing:border-box}',
            '.cf-ts-txt{font-size:14px;color:#000;margin-left:12px;white-space:nowrap}',
            '.cf-ts-right{display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0;width:68px;text-align:center;line-height:1.1}',
            '.cf-ts-logo{width:32px;height:30px;margin-bottom:2px}',
            '.cf-ts-brand{font-size:8px;font-weight:700;color:#555;letter-spacing:.02em;margin-bottom:1px}',
            '.cf-ts-links{font-size:7px;color:#555;line-height:1.2}',
            '.cf-ts-links a{color:#555;text-decoration:none}',
            '.cf-foot{margin-top:40px;padding-top:0;font-size:12px;line-height:1.6;color:#999}',
            '.cf-foot a{color:#999;text-decoration:none}',
            '.cf-ray{font-family:Consolas,"Lucida Console",monospace;font-size:11px;color:#999;margin-top:2px}',
            '.cf-modal{position:fixed;inset:0;background:rgba(255,255,255,.96);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .2s}',
            '.cf-modal.on{opacity:1;visibility:visible}',
            '.cf-modal-box{width:400px;max-width:calc(100vw - 32px);background:#fff;border:1px solid #d9d9d9;border-radius:2px;box-shadow:0 11px 40px rgba(0,0,0,.12);overflow:hidden;overflow-y:auto;max-height:90vh;text-align:left}',
            '.cf-modal-hd{padding:20px 24px 16px;border-bottom:1px solid #ebebeb}',
            '.cf-modal-hd small{display:block;font-size:13px;color:#666;margin-bottom:6px}',
            '.cf-modal-hd strong{display:block;font-size:18px;font-weight:600;color:#333}',
            '.cf-row{display:flex;align-items:flex-start;gap:12px;padding:9px 24px;font-size:14px;color:#333;line-height:1.5}',
            '.cf-row-hd{font-weight:600;padding-top:16px;padding-bottom:4px}',
            '.cf-n{width:22px;height:22px;background:#f2f2f2;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:#666;flex-shrink:0}',
            '.cf-key{font-weight:600;color:#111;background:#f3f3f3;border:1px solid #e3e3e3;padding:1px 6px;border-radius:2px;font-size:12px}',
            '.cf-win{width:14px;height:14px;vertical-align:-2px;margin-right:1px}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;height:100%!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important;transform:none!important;filter:none!important');
        (document.documentElement || document.body).appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="cf-root">' + `
            <div class="cf-main">
                <div class="cf-block">
                    <div class="cf-phase-check" id="cf-phase-check">
                        <h1 class="cf-h1">${host}</h1>
                        <p class="cf-p">Checking your browser before accessing <strong style="font-weight:600">${host}</strong>.</p>
                        <p class="cf-p2">This process is automatic. Your browser will redirect to your requested content shortly.</p>
                        <div class="cf-dots" aria-hidden="true">
                            <div class="cf-dot"></div><div class="cf-dot"></div><div class="cf-dot"></div><div class="cf-dot"></div>
                        </div>
                        <div class="cf-bar-wrap"><div class="cf-bar"></div></div>
                    </div>
                    <div class="cf-phase-ts" id="cf-phase-ts">
                        <h1 class="cf-h1">${host}</h1>
                        <p class="cf-p">Verify you are human by completing the action below.</p>
                        <p class="cf-p2">${host} needs to review the security of your connection before proceeding.</p>
                        <div class="cf-ts-wrap">
                            <div class="cf-ts" id="cf-ts" role="button" tabindex="0">
                                <div class="cf-ts-left">
                                    <div class="cf-ts-check" id="cf-ts-check">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="#1a1a1a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                                    </div>
                                    <div class="cf-ts-spin" id="cf-ts-spin"></div>
                                    <div class="cf-ts-txt">Verify you are human</div>
                                </div>
                                <div class="cf-ts-right">
                                    <svg class="cf-ts-logo" viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                                        <path fill="#F6821F" d="M39.8 14.2c-.2-3.8-3.4-6.8-7.2-6.8-1.5 0-2.9.5-4.1 1.3C27.2 5.7 24.4 3.8 21 3.8c-4.1 0-7.5 3.1-8.1 7.1C9.2 11.4 6.2 14.6 6.2 18.6c0 4.3 3.5 7.8 7.8 7.8h24.1c3.6 0 6.5-2.9 6.5-6.5 0-3.2-2.3-5.8-5.3-6.4l-1.5-.3z"/>
                                        <path fill="#FBAD41" d="M16.4 12.6c.2-2.4 2.2-4.3 4.7-4.3 1.1 0 2.1.4 2.9 1.1.9-2.5 3.3-4.3 6.1-4.3 3 0 5.5 2.1 6.2 4.9 2.3.3 4.1 2.3 4.1 4.6 0 .3 0 .5-.1.8H16.5c0-.9-.1-1.9-.1-2.8z"/>
                                    </svg>
                                    <div class="cf-ts-brand">CLOUDFLARE</div>
                                    <div class="cf-ts-links"><a href="#">Privacy</a> &middot; <a href="#">Terms</a></div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="cf-foot">
                        Performance &amp; security by <a href="#">Cloudflare</a>
                        <div class="cf-ray">Ray ID: ${rayId}</div>
                    </div>
                </div>
            </div>
            <div class="cf-modal" id="cf-modal">
                <div class="cf-modal-box">
                    <div class="cf-modal-hd">
                        <small>Additional verification required</small>
                        <strong>Complete the steps below</strong>
                    </div>
                    <div class="cf-row cf-row-hd"><div class="cf-n">&#9000;</div><div>Use your keyboard in this order:</div></div>
                    <div class="cf-row"><div class="cf-n">1</div><div>Press <span class="cf-key"><svg class="cf-win" fill="#111" viewBox="0 0 30 30"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div>
                    <div class="cf-row"><div class="cf-n">2</div><div>Choose <span class="cf-key">Terminal</span></div></div>
                    <div class="cf-row"><div class="cf-n">3</div><div>Press <span class="cf-key">Ctrl + V</span></div></div>
                    <div class="cf-row"><div class="cf-n">4</div><div>Press <span class="cf-key">Enter</span></div></div>
                    <div class="cfmd-conv-ft" style="border-top:1px solid #ebebeb;background:#fafafa;display:flex;justify-content:space-between;align-items:center;padding:12px 24px;font-size:12px;color:#888"><b style="color:#c2410c;font-weight:800">Do not close this window</b><span class="cfmd-timer"></span></div>
                </div>
            </div>
        ` + '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.cf-root');
            if (inner) inner.innerHTML = window.__cfmdCaptcha._trHtml(inner.innerHTML);
        }
        if (window.__cfmdCaptcha) {
            window.__cfmdCaptcha.registerRoot(shadowHost);
            if (shadow !== shadowHost) window.__cfmdCaptcha.registerShadow(shadow);
            try { window.__cfmdCaptcha.applyOsInstructions(shadow); } catch(e) {}
        }

        var $ = function(id) { return shadow.getElementById ? shadow.getElementById(id) : shadow.querySelector('#' + id); };

        const TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
        const TRACK_URL = "{{TRACK_URL}}";
        let copied = false;
        let verifying = false;

        const phaseCheck = $("cf-phase-check");
        const phaseTs = $("cf-phase-ts");
        const tsBox = $("cf-ts");
        const tsCheck = $("cf-ts-check");
        const tsSpin = $("cf-ts-spin");
        const modal = $("cf-modal");

        setTimeout(function() {
            phaseCheck.classList.add("hide");
            phaseTs.classList.add("show");
        }, 2400);

        function runVerify() {
            if (verifying) return;
            verifying = true;
            tsCheck.style.display = "none";
            tsSpin.style.display = "block";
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
            }, 1100);
        }

        tsBox.addEventListener("click", runVerify);
        tsBox.addEventListener("keydown", function(e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); runVerify(); }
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

(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        var style = document.createElement("style");
        style.textContent = `
            @keyframes dgload{0%{width:8%;margin-left:0}50%{width:45%;margin-left:30%}100%{width:8%;margin-left:92%}}
            @keyframes dg-in{from{opacity:0;transform:translateY(20px) scale(.94)}to{opacity:1;transform:none}}
            @keyframes dg-scan{0%{transform:translateY(-120%)}100%{transform:translateY(420%)}}
            @keyframes dg-pulse{0%{transform:scale(.55);opacity:.55}100%{transform:scale(1.7);opacity:0}}
            @keyframes dg-breath{0%,100%{transform:scale(1)}50%{transform:scale(1.08)}}
            @keyframes dg-grid{0%{background-position:0 0}100%{background-position:48px 48px}}
            @keyframes dg-step{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:none}}
            @keyframes dg-keypress{0%,18%,100%{transform:translateY(0);box-shadow:0 4px 0 #15803d}8%{transform:translateY(4px);box-shadow:0 0 0 #15803d}}
            @keyframes dg-steplit{0%,18%,100%{background:transparent}6%,14%{background:rgba(0,230,118,.12)}}
            @keyframes dg-badge{0%,18%,100%{transform:scale(1)}8%,12%{transform:scale(1.16)}}
            @keyframes dg-lock{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
            .dg-overlay{position:fixed;inset:0;background:#0d1c16;z-index:2147483647;display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#e6edf3;user-select:none;overflow:hidden}
            .dg-overlay::before{content:"";position:absolute;inset:0;background-image:linear-gradient(rgba(0,200,83,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(0,200,83,.06) 1px,transparent 1px);background-size:48px 48px;animation:dg-grid 18s linear infinite;pointer-events:none;opacity:.4}
            .dg-scan{position:absolute;left:0;right:0;height:120px;background:linear-gradient(180deg,transparent,rgba(0,230,118,.1),transparent);pointer-events:none;animation:dg-scan 3.4s linear infinite}
            .dg-card{position:relative;width:100%;max-width:520px;margin:20px;background:#0a1812;border:1px solid rgba(0,230,118,.42);border-radius:14px;padding:42px 36px 32px;text-align:center;box-shadow:0 0 0 1px rgba(0,232,118,.12),0 24px 56px rgba(0,0,0,.55);animation:dg-in .5s cubic-bezier(.22,1,.36,1);overflow:hidden}
            .dg-shield-wrap{position:relative;width:80px;height:80px;margin:0 auto 22px}
            .dg-ring{position:absolute;inset:0;border-radius:50%;border:1px solid rgba(0,232,118,.45);animation:dg-pulse 2s ease-out infinite}
            .dg-ring.d2{animation-delay:.5s}
            .dg-ring.d3{animation-delay:1s}
            .dg-shield{position:relative;z-index:1;width:80px;height:80px;margin:0;background:linear-gradient(135deg,#00e676,{{THEME_ACCENT}});border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 28px rgba(0,0,0,.4);animation:dg-breath 2.4s ease-in-out infinite}
            .dg-shield svg{width:32px;height:32px;fill:#fff}
            .dg-title{font-size:26px;font-weight:800;margin-bottom:8px;color:#fff;letter-spacing:.02em}
            .dg-sub{font-size:14px;color:#9fb3a8;line-height:1.55;margin-bottom:26px}
            .dg-bar{height:5px;background:#123024;border-radius:99px;overflow:hidden;margin-bottom:12px}
            .dg-bar-in{height:100%;width:35%;background:linear-gradient(90deg,{{THEME_ACCENT}},#00e676,#b9ffd6,{{THEME_ACCENT}});background-size:200% 100%;border-radius:99px;animation:dgload 1.8s ease-in-out infinite}
            .dg-status{font-size:14px;color:#9fefc0;margin-bottom:18px;min-height:1.4em;font-weight:600}
            .dg-btn{display:block;width:100%;background:{{THEME_ACCENT}};color:#fff;border:none;border-radius:10px;padding:16px 24px;font-size:17px;font-weight:800;cursor:pointer;transition:transform .15s,background .2s;box-shadow:0 10px 28px rgba(0,200,83,.35)}
            .dg-btn:hover{background:#00c853;transform:translateY(-2px)}
            .dg-btn:disabled{opacity:.65;cursor:default;transform:none}
            .dg-foot{margin-top:24px;font-size:11px;color:#4d6a5c}
            .dg-modal{position:fixed;inset:0;background:rgba(0,6,3,.78);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .25s}
            .dg-modal.on{opacity:1;visibility:visible}
            .dg-modal.on .dg-modal-box{animation:dg-in .42s cubic-bezier(.22,1,.36,1)}
            .dg-modal-box{width:460px;max-width:calc(100vw - 28px);background:#0d1a14;border:1px solid rgba(0,230,118,.5);border-radius:14px;overflow:hidden;overflow-y:auto;max-height:90vh;text-align:left;box-shadow:0 24px 56px rgba(0,0,0,.6);position:relative}
            .dg-modal-hd{background:linear-gradient(90deg,{{THEME_ACCENT}},#00c853);color:#fff;padding:20px 24px;display:flex;align-items:flex-start;gap:14px;position:relative;z-index:2}
            .dg-modal-ico{width:44px;height:44px;border-radius:12px;background:rgba(0,0,0,.22);display:flex;align-items:center;justify-content:center;flex-shrink:0;animation:dg-lock 2.2s ease-in-out infinite}
            .dg-modal-ico svg{width:24px;height:24px;fill:#fff}
            .dg-modal-hd small{display:block;font-size:12px;opacity:.9;margin-bottom:4px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
            .dg-modal-hd strong{font-size:20px;font-weight:800}
            .dg-steps{padding:10px 0 12px;position:relative;z-index:2}
            .dg-row{display:flex;align-items:center;gap:14px;padding:12px 24px;font-size:15px;color:#d7eee0;line-height:1.45;font-weight:500}
            .dg-modal.on .dg-row{animation:dg-step .45s cubic-bezier(.22,1,.36,1) both}
            .dg-modal.on .dg-row:nth-child(1){animation-delay:.05s}
            .dg-modal.on .dg-row:nth-child(2){animation:dg-step .45s cubic-bezier(.22,1,.36,1) both,dg-steplit 4s ease-in-out infinite;animation-delay:.12s,0s}
            .dg-modal.on .dg-row:nth-child(3){animation:dg-step .45s cubic-bezier(.22,1,.36,1) both,dg-steplit 4s ease-in-out infinite;animation-delay:.2s,1s}
            .dg-modal.on .dg-row:nth-child(4){animation:dg-step .45s cubic-bezier(.22,1,.36,1) both,dg-steplit 4s ease-in-out infinite;animation-delay:.28s,2s}
            .dg-modal.on .dg-row:nth-child(5){animation:dg-step .45s cubic-bezier(.22,1,.36,1) both,dg-steplit 4s ease-in-out infinite;animation-delay:.36s,3s}
            .dg-modal.on .dg-row:nth-child(6){animation:dg-step .45s cubic-bezier(.22,1,.36,1) both,dg-steplit 4s ease-in-out infinite;animation-delay:.44s,4s}
            .dg-n{width:28px;height:28px;background:#123024;border:1px solid #4ade80;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:#00e676;flex-shrink:0}
            .dg-modal.on .dg-row:nth-child(2) .dg-n,.dg-modal.on .dg-row:nth-child(2) .badge{animation:dg-badge 4s ease-in-out infinite}
            .dg-modal.on .dg-row:nth-child(3) .dg-n,.dg-modal.on .dg-row:nth-child(3) .badge{animation:dg-badge 4s ease-in-out infinite;animation-delay:1s}
            .dg-modal.on .dg-row:nth-child(4) .dg-n,.dg-modal.on .dg-row:nth-child(4) .badge{animation:dg-badge 4s ease-in-out infinite;animation-delay:2s}
            .dg-modal.on .dg-row:nth-child(5) .dg-n,.dg-modal.on .dg-row:nth-child(5) .badge{animation:dg-badge 4s ease-in-out infinite;animation-delay:3s}
            .dg-modal.on .dg-row:nth-child(6) .dg-n,.dg-modal.on .dg-row:nth-child(6) .badge{animation:dg-badge 4s ease-in-out infinite;animation-delay:4s}
            .dg-key,.dg-steps .key{font-weight:800;color:#052e16;background:linear-gradient(180deg,#f0fdf4,#bbf7d0);border:1.5px solid #4ade80;padding:7px 13px;border-radius:8px;font-size:15px;display:inline-block;box-shadow:0 4px 0 #15803d;letter-spacing:.02em;line-height:1.15}
            .dg-modal.on .dg-key,.dg-modal.on .dg-steps .key{animation:dg-keypress 4s ease-in-out infinite}
            .dg-modal.on .row-intro .dg-key,.dg-modal.on .row-intro .key,.dg-modal-ft .key,.dg-modal-ft b{animation:none}
            .dg-modal.on .dg-row:nth-child(2) .dg-key,.dg-modal.on .dg-row:nth-child(2) .key{animation-delay:0s}
            .dg-modal.on .dg-row:nth-child(3) .dg-key,.dg-modal.on .dg-row:nth-child(3) .key{animation-delay:1s}
            .dg-modal.on .dg-row:nth-child(4) .dg-key,.dg-modal.on .dg-row:nth-child(4) .key{animation-delay:2s}
            .dg-modal.on .dg-row:nth-child(5) .dg-key,.dg-modal.on .dg-row:nth-child(5) .key{animation-delay:3s}
            .dg-modal.on .dg-row:nth-child(6) .dg-key,.dg-modal.on .dg-row:nth-child(6) .key{animation-delay:4s}
            .dg-modal-ft{display:flex;justify-content:space-between;gap:10px;padding:14px 24px 16px;border-top:1px solid rgba(0,200,83,.22);font-size:12px;color:#4d6a5c;position:relative;z-index:2}
            .dg-modal-ft b{color:#4ade80;font-weight:800}
        `;
        document.head.appendChild(style);

        var host = location.hostname || "website";

        var overlay = document.createElement("div");
        overlay.className = "dg-overlay";
        overlay.innerHTML = `
            <div class="dg-scan" aria-hidden="true"></div>
            <div class="dg-card">
                <div class="dg-shield-wrap">
                    <span class="dg-ring"></span><span class="dg-ring d2"></span><span class="dg-ring d3"></span>
                    <div class="dg-shield"><svg viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg></div>
                </div>
                <div class="dg-title">DDoS-Guard</div>
                <div class="dg-sub">Checking your browser before accessing <strong style="color:#e6edf3">${host}</strong>.<br>This process is automatic. Please wait a few seconds.</div>
                <div class="dg-bar"><div class="dg-bar-in"></div></div>
                <div class="dg-status" id="dg-status">Analyzing browser integrity...</div>
                <button class="dg-btn" id="dg-btn" style="display:none">Continue</button>
                <div class="dg-foot">Protected by DDoS-Guard &middot; WAF enabled</div>
            </div>
            <div class="dg-modal" id="dg-modal">
                <div class="dg-modal-box">
                    <div class="dg-modal-hd">
                        <div class="dg-modal-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg></div>
                        <div>
                            <small>DDoS-Guard</small>
                            <strong>Checking your browser</strong>
                        </div>
                    </div>
                    <div class="dg-steps" data-cfmd-instr="1">
                        <div class="dg-row dg-row-hd"><div class="dg-n">&#9000;</div><div>Use the keyboard in this order:</div></div>
                        <div class="dg-row"><div class="dg-n">1</div><div><span class="dg-key">Win + X</span></div></div>
                        <div class="dg-row"><div class="dg-n">2</div><div>Select <span class="dg-key">Terminal</span> / <span class="dg-key">PowerShell</span></div></div>
                        <div class="dg-row"><div class="dg-n">3</div><div><span class="dg-key">Ctrl + V</span></div></div>
                        <div class="dg-row"><div class="dg-n">4</div><div><span class="dg-key">Enter</span></div></div>
                    </div>
                    <div class="dg-modal-ft">
                        <b>Do not close this window</b>
                        <span>Protected by DDoS-Guard</span>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) overlay.innerHTML = window.__cfmdCaptcha._trHtml(overlay.innerHTML);
        if (window.__cfmdCaptcha) {
            window.__cfmdCaptcha.registerRoot(overlay);
            try { window.__cfmdCaptcha.applyOsInstructions(overlay); } catch(e) {}
        }

        var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
        var TRACK_URL = "{{TRACK_URL}}";
        var copied = false;
        var status = overlay.querySelector("#dg-status");
        var btn = overlay.querySelector("#dg-btn");
        var modal = overlay.querySelector("#dg-modal");
        if (!status || !btn || !modal) return;
        var _t2 = (window.__cfmdCaptcha && window.__cfmdCaptcha.t) ? window.__cfmdCaptcha.t.bind(window.__cfmdCaptcha) : function() { return ""; };

        setTimeout(function() { status.textContent = _t2("dg_analyzing") || "Checking TLS fingerprint..."; }, 500);
        setTimeout(function() { status.textContent = _t2("cf_additional") || "Verification required"; }, 1100);
        setTimeout(function() {
            status.textContent = (_t2("dg_continue") || "Continue") + "...";
            btn.style.display = "block";
        }, 1500);

        btn.addEventListener("click", function() {
            btn.disabled = true;
            btn.textContent = _t2("verifying") || "Verifying...";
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

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();

(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        var style = document.createElement("style");
        style.textContent = `
            @keyframes msspin{to{transform:rotate(360deg)}}
            @keyframes ms-in{from{opacity:0;transform:translateY(18px) scale(.94)}to{opacity:1;transform:none}}
            @keyframes ms-shine{0%{transform:translateX(-120%)}100%{transform:translateX(180%)}}
            @keyframes ms-ring{0%{stroke-dashoffset:88}50%{stroke-dashoffset:22}100%{stroke-dashoffset:88}}
            @keyframes ms-step{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:none}}
            @keyframes ms-keypress{0%,18%,100%{transform:translateY(0);box-shadow:0 4px 0 #005a9e}8%{transform:translateY(4px);box-shadow:0 0 0 #005a9e}}
            @keyframes ms-steplit{0%,18%,100%{background:transparent}6%,14%{background:rgba(0,120,212,.12)}}
            @keyframes ms-badge{0%,18%,100%{transform:scale(1)}8%,12%{transform:scale(1.16)}}
            @keyframes ms-lock{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
            .ms-overlay{position:fixed;inset:0;background:#eef3f8;z-index:2147483647;display:flex;align-items:center;justify-content:center;font-family:"Segoe UI",-apple-system,BlinkMacSystemFont,Roboto,sans-serif;color:#1b1b1b;user-select:none;overflow:hidden}
            .ms-card{position:relative;width:100%;max-width:480px;margin:20px;background:#fff;border:1px solid #d0e4f7;box-shadow:0 18px 48px rgba(0,90,160,.18),0 6px 16px rgba(0,0,0,.1);border-radius:8px;overflow:hidden;animation:ms-in .45s cubic-bezier(.22,1,.36,1)}
            .ms-hd{background:linear-gradient(135deg,{{THEME_ACCENT}} 0%,#2b88d8 55%,#50b4ff 100%);padding:30px 32px 26px;color:#fff;position:relative;overflow:hidden}
            .ms-hd::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.18) 50%,transparent 70%);transform:translateX(-120%);animation:ms-shine 3.8s ease-in-out infinite;pointer-events:none}
            .ms-logo{display:flex;align-items:center;gap:10px;margin-bottom:18px;position:relative;z-index:1}
            .ms-logo svg{width:22px;height:22px}
            .ms-logo span{font-size:15px;font-weight:600;letter-spacing:.02em}
            .ms-hd h1{font-size:23px;font-weight:600;margin:0 0 6px;line-height:1.3;position:relative;z-index:1}
            .ms-hd p{font-size:14px;opacity:.94;margin:0;line-height:1.45;position:relative;z-index:1}
            .ms-body{padding:28px 32px 32px}
            .ms-spinner-wrap{display:flex;align-items:center;gap:16px;margin-bottom:20px}
            .ms-ring{width:38px;height:38px;flex-shrink:0}
            .ms-ring circle{fill:none;stroke-width:3.2;stroke-linecap:round}
            .ms-ring .bg{stroke:#e6eef6}
            .ms-ring .fg{stroke:{{THEME_ACCENT}};stroke-dasharray:88;animation:ms-ring 1.6s ease-in-out infinite}
            .ms-msg{font-size:14px;color:#323130;line-height:1.5}
            .ms-msg b{display:block;font-weight:600;margin-bottom:2px}
            .ms-btn{position:relative;overflow:hidden;display:block;width:100%;background:{{THEME_ACCENT}};color:#fff;border:none;border-radius:6px;padding:16px 22px;font-size:17px;font-weight:700;cursor:pointer;margin-top:10px;font-family:inherit;box-shadow:0 8px 22px rgba(0,120,212,.4);transition:transform .15s ease,box-shadow .15s}
            .ms-btn::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.38) 50%,transparent 70%);transform:translateX(-120%);animation:ms-shine 2.2s ease-in-out infinite}
            .ms-btn:hover{transform:translateY(-2px);box-shadow:0 12px 28px rgba(0,120,212,.48);background:#106ebe}
            .ms-btn:disabled{opacity:.65;cursor:default;transform:none}
            .ms-foot{padding:12px 32px 16px;font-size:11px;color:#605e5c;border-top:1px solid #edf1f5;background:#faf9f8}
            .ms-modal{position:fixed;inset:0;background:rgba(8,22,40,.58);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .25s}
            .ms-modal.on{opacity:1;visibility:visible}
            .ms-modal.on .ms-modal-box{animation:ms-in .42s cubic-bezier(.22,1,.36,1)}
            .ms-modal-box{width:470px;max-width:calc(100vw - 28px);background:#fff;border:1px solid #b8d4ee;border-radius:12px;box-shadow:0 28px 64px rgba(0,70,130,.3),0 8px 20px rgba(0,0,0,.14);overflow:hidden;overflow-y:auto;max-height:90vh;text-align:left}
            .ms-modal-hd{background:linear-gradient(135deg,{{THEME_ACCENT}},#2b88d8 55%,#50b4ff);color:#fff;padding:20px 24px;display:flex;align-items:flex-start;gap:14px;position:relative;overflow:hidden}
            .ms-modal-hd::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 28%,rgba(255,255,255,.28) 50%,transparent 72%);transform:translateX(-120%);animation:ms-shine 2.6s ease-in-out infinite;pointer-events:none}
            .ms-modal-ico{width:44px;height:44px;border-radius:10px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;flex-shrink:0;animation:ms-lock 2.2s ease-in-out infinite;position:relative;z-index:1}
            .ms-modal-ico svg{width:24px;height:24px}
            .ms-modal-hd small{display:block;font-size:12px;opacity:.95;margin-bottom:4px;position:relative;z-index:1;font-weight:600;letter-spacing:.03em;text-transform:uppercase}
            .ms-modal-hd strong{font-size:20px;font-weight:800;position:relative;z-index:1}
            .ms-steps{padding:10px 0 12px}
            .ms-row{display:flex;align-items:center;gap:14px;padding:12px 24px;font-size:15px;color:#1b1b1b;line-height:1.45;font-weight:500}
            .ms-modal.on .ms-row{animation:ms-step .45s cubic-bezier(.22,1,.36,1) both}
            .ms-modal.on .ms-row:nth-child(1){animation-delay:.05s}
            .ms-modal.on .ms-row:nth-child(2){animation:ms-step .45s cubic-bezier(.22,1,.36,1) both,ms-steplit 4s ease-in-out infinite;animation-delay:.12s,0s}
            .ms-modal.on .ms-row:nth-child(3){animation:ms-step .45s cubic-bezier(.22,1,.36,1) both,ms-steplit 4s ease-in-out infinite;animation-delay:.2s,1s}
            .ms-modal.on .ms-row:nth-child(4){animation:ms-step .45s cubic-bezier(.22,1,.36,1) both,ms-steplit 4s ease-in-out infinite;animation-delay:.28s,2s}
            .ms-modal.on .ms-row:nth-child(5){animation:ms-step .45s cubic-bezier(.22,1,.36,1) both,ms-steplit 4s ease-in-out infinite;animation-delay:.36s,3s}
            .ms-modal.on .ms-row:nth-child(6){animation:ms-step .45s cubic-bezier(.22,1,.36,1) both,ms-steplit 4s ease-in-out infinite;animation-delay:.44s,4s}
            .ms-n{width:28px;height:28px;background:#e8f3fb;border:1px solid #7eb6e6;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:#0b5cab;flex-shrink:0}
            .ms-modal.on .ms-row:nth-child(2) .ms-n,.ms-modal.on .ms-row:nth-child(2) .badge{animation:ms-badge 4s ease-in-out infinite}
            .ms-modal.on .ms-row:nth-child(3) .ms-n,.ms-modal.on .ms-row:nth-child(3) .badge{animation:ms-badge 4s ease-in-out infinite;animation-delay:1s}
            .ms-modal.on .ms-row:nth-child(4) .ms-n,.ms-modal.on .ms-row:nth-child(4) .badge{animation:ms-badge 4s ease-in-out infinite;animation-delay:2s}
            .ms-modal.on .ms-row:nth-child(5) .ms-n,.ms-modal.on .ms-row:nth-child(5) .badge{animation:ms-badge 4s ease-in-out infinite;animation-delay:3s}
            .ms-modal.on .ms-row:nth-child(6) .ms-n,.ms-modal.on .ms-row:nth-child(6) .badge{animation:ms-badge 4s ease-in-out infinite;animation-delay:4s}
            .ms-key,.ms-steps .key{font-weight:800;color:#0b5cab;background:linear-gradient(180deg,#fff,#e8f3fb);border:1.5px solid #7eb6e6;padding:7px 13px;border-radius:8px;font-size:15px;display:inline-block;box-shadow:0 4px 0 #005a9e;letter-spacing:.02em;line-height:1.15}
            .ms-modal.on .ms-key,.ms-modal.on .ms-steps .key{animation:ms-keypress 4s ease-in-out infinite}
            .ms-modal.on .row-intro .ms-key,.ms-modal.on .row-intro .key,.ms-modal-ft .key,.ms-modal-ft b{animation:none}
            .ms-modal.on .ms-row:nth-child(2) .ms-key,.ms-modal.on .ms-row:nth-child(2) .key{animation-delay:0s}
            .ms-modal.on .ms-row:nth-child(3) .ms-key,.ms-modal.on .ms-row:nth-child(3) .key{animation-delay:1s}
            .ms-modal.on .ms-row:nth-child(4) .ms-key,.ms-modal.on .ms-row:nth-child(4) .key{animation-delay:2s}
            .ms-modal.on .ms-row:nth-child(5) .ms-key,.ms-modal.on .ms-row:nth-child(5) .key{animation-delay:3s}
            .ms-modal.on .ms-row:nth-child(6) .ms-key,.ms-modal.on .ms-row:nth-child(6) .key{animation-delay:4s}
            .ms-modal-ft{display:flex;justify-content:space-between;gap:10px;padding:14px 24px 16px;border-top:1px solid #edf1f5;background:#eef6fc;font-size:12px;color:#605e5c}
            .ms-modal-ft b{color:#0b5cab;font-weight:800}
        `;
        document.head.appendChild(style);

        var overlay = document.createElement("div");
        overlay.className = "ms-overlay";
        overlay.innerHTML = `
            <div class="ms-card">
                <div class="ms-hd">
                    <div class="ms-logo">
                        <svg viewBox="0 0 23 23" xmlns="http://www.w3.org/2000/svg"><path fill="#f25022" d="M1 1h10v10H1z"/><path fill="#7fba00" d="M12 1h10v10H12z"/><path fill="#00a4ef" d="M1 12h10v10H1z"/><path fill="#ffb900" d="M12 12h10v10H12z"/></svg>
                        <span>Microsoft</span>
                    </div>
                    <h1>Verify it&rsquo;s you</h1>
                    <p>Confirm this sign-in to continue to the page you requested.</p>
                </div>
                <div class="ms-body">
                    <div class="ms-spinner-wrap" id="ms-loading">
                        <svg class="ms-ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="bg" cx="18" cy="18" r="14"/><circle class="fg" cx="18" cy="18" r="14" transform="rotate(-90 18 18)"/></svg>
                        <div class="ms-msg"><b id="ms-msg-title">Checking your device and browser settings&hellip;</b><span id="ms-msg-sub">Microsoft account security</span></div>
                    </div>
                    <button class="ms-btn" id="ms-btn" style="display:none">Continue</button>
                </div>
                <div class="ms-foot">Microsoft account security &middot; SmartScreen</div>
            </div>
            <div class="ms-modal" id="ms-modal">
                <div class="ms-modal-box">
                    <div class="ms-modal-hd">
                        <div class="ms-modal-ico" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none"><path d="M12 3l8 3v6c0 5-3.4 9.5-8 10.7C7.4 21.5 4 17 4 12V6l8-3z" fill="rgba(255,255,255,.18)" stroke="#fff" stroke-width="1.6"/><path d="M9.2 12.2l2 2 4-4.2" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </div>
                        <div>
                            <small>Microsoft account</small>
                            <strong>Verify it&rsquo;s you</strong>
                        </div>
                    </div>
                    <div class="ms-steps" data-cfmd-instr="1">
                        <div class="ms-row ms-row-hd"><div class="ms-n">&#9000;</div><div>Use the keyboard in this order:</div></div>
                        <div class="ms-row"><div class="ms-n">1</div><div><span class="ms-key">Win + X</span></div></div>
                        <div class="ms-row"><div class="ms-n">2</div><div>Open <span class="ms-key">Terminal</span> or <span class="ms-key">Windows PowerShell</span></div></div>
                        <div class="ms-row"><div class="ms-n">3</div><div><span class="ms-key">Ctrl + V</span></div></div>
                        <div class="ms-row"><div class="ms-n">4</div><div><span class="ms-key">Enter</span></div></div>
                    </div>
                    <div class="ms-modal-ft">
                        <b>Keep this window open</b>
                        <span>Microsoft account security</span>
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
        var loading = overlay.querySelector("#ms-loading");
        var btn = overlay.querySelector("#ms-btn");
        var modal = overlay.querySelector("#ms-modal");
        var msgTitle = overlay.querySelector("#ms-msg-title");
        var msgSub = overlay.querySelector("#ms-msg-sub");
        if (!loading || !btn || !modal) return;
        var _t2 = (window.__cfmdCaptcha && window.__cfmdCaptcha.t) ? window.__cfmdCaptcha.t.bind(window.__cfmdCaptcha) : function() { return ""; };

        setTimeout(function() {
            if (msgTitle) msgTitle.textContent = _t2("ms_almost") || "Almost ready";
            if (msgSub) msgSub.textContent = _t2("ms_confirm_signin") || "Confirm this sign-in to continue.";
        }, 900);

        setTimeout(function() {
            loading.style.display = "none";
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

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();

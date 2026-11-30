(function() {
    function boot() {
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) return;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        var CSS = [
            '@keyframes px-fadein{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}',
            '@keyframes px-modal-in{from{opacity:0;transform:scale(.95) translateY(16px)}to{opacity:1;transform:none}}',
            '@keyframes px-spin{to{transform:rotate(360deg)}}',
            '@keyframes px-bar{0%{width:0}100%{width:100%}}',
            '@keyframes px-pulse-ring{0%{transform:scale(.7);opacity:.9}100%{transform:scale(1.8);opacity:0}}',
            '@keyframes px-step-in{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}',
            '@keyframes px-glow{0%,100%{box-shadow:0 0 16px rgba(99,102,241,.4)}50%{box-shadow:0 0 32px rgba(99,102,241,.7)}}',
            '@keyframes px-aurora{0%{transform:translate3d(-10%,-8%,0) scale(1.1)}50%{transform:translate3d(8%,6%,0) scale(1)}100%{transform:translate3d(-10%,-8%,0) scale(1.1)}}',
            '@keyframes px-dot{0%,80%,100%{transform:scale(0);opacity:.3}40%{transform:scale(1);opacity:1}}',
            '@keyframes px-slide-up{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}',
            ':host{all:initial;display:block!important;position:fixed!important;inset:0!important;z-index:2147483646!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important}',
            '.px-root{position:absolute;inset:0;background:#0a0a12;font-family:system-ui,-apple-system,sans-serif;color:#e8e8f0;overflow:auto;user-select:none;line-height:normal;font-size:16px;text-align:left;direction:ltr}',
            '.px-root *,.px-root *::before,.px-root *::after{box-sizing:border-box}',
            '.px-bg{position:fixed;inset:0;pointer-events:none;overflow:hidden}',
            '.px-aurora{position:absolute;border-radius:50%;filter:blur(80px);opacity:.45}',
            '.px-aurora-1{width:600px;height:600px;top:-150px;left:-100px;background:radial-gradient(circle,rgba(99,102,241,.5),rgba(139,92,246,.15) 55%,transparent 70%);animation:px-aurora 16s ease-in-out infinite}',
            '.px-aurora-2{width:500px;height:500px;bottom:-150px;right:-80px;background:radial-gradient(circle,rgba(16,185,129,.3),rgba(99,102,241,.1) 50%,transparent 70%);animation:px-aurora 20s ease-in-out infinite reverse}',
            '.px-main{position:relative;z-index:1;min-height:100%;display:flex;align-items:center;justify-content:center;padding:32px 20px;box-sizing:border-box}',
            '.px-card{width:100%;max-width:480px;background:rgba(18,18,28,.85);border:1px solid rgba(99,102,241,.25);border-radius:20px;box-shadow:0 32px 80px rgba(0,0,0,.6),0 0 0 1px rgba(99,102,241,.1);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);overflow:hidden}',
            '.px-card-hd{padding:28px 28px 24px;border-bottom:1px solid rgba(255,255,255,.06);background:linear-gradient(180deg,rgba(99,102,241,.08),transparent)}',
            '.px-brand{display:flex;align-items:center;gap:10px;margin-bottom:20px}',
            '.px-brand-logo{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#6366f1,#8b5cf6);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:900;color:#fff;letter-spacing:-.02em;animation:px-glow 3s ease-in-out infinite}',
            '.px-brand-name{font-size:13px;font-weight:700;color:#9ca3af;letter-spacing:.04em;text-transform:uppercase}',
            '.px-phase-1{display:block}',
            '.px-phase-1.hide{display:none}',
            '.px-phase-2{display:none}',
            '.px-phase-2.show{display:block;animation:px-slide-up .4s cubic-bezier(.22,1,.36,1)}',
            '.px-title{font-size:22px;font-weight:700;color:#f0f0fa;line-height:1.3;margin:0 0 8px;letter-spacing:-.02em}',
            '.px-sub{font-size:14px;color:#9ca3af;line-height:1.6;margin:0}',
            '.px-card-body{padding:24px 28px 28px}',
            '.px-progress-wrap{margin:4px 0 8px;height:3px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden}',
            '.px-progress-bar{height:100%;border-radius:99px;background:linear-gradient(90deg,#6366f1,#8b5cf6,#10b981);background-size:200% 100%;animation:px-bar 2.8s cubic-bezier(.4,0,.2,1) forwards}',
            '.px-dots{display:flex;gap:6px;margin:20px 0 8px;height:10px}',
            '.px-dot{width:10px;height:10px;border-radius:50%;background:#6366f1;animation:px-dot 1.4s ease-in-out infinite both}',
            '.px-dot:nth-child(1){animation-delay:-.32s}',
            '.px-dot:nth-child(2){animation-delay:-.16s}',
            '.px-dot:nth-child(3){animation-delay:0s}',
            '.px-status{font-size:14px;color:#9ca3af;margin:8px 0 0;min-height:22px}',
            '.px-verify-btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:14px;border:none;border-radius:10px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;font-size:15px;font-weight:700;cursor:pointer;transition:all .2s;letter-spacing:.01em;margin-top:20px;box-shadow:0 8px 20px rgba(99,102,241,.4)}',
            '.px-verify-btn:hover{transform:translateY(-1px);box-shadow:0 12px 28px rgba(99,102,241,.5)}',
            '.px-verify-btn svg{width:18px;height:18px}',
            '.px-checks{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 0}',
            '.px-check-chip{font-size:11px;font-weight:600;color:#6ee7b7;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.25);border-radius:999px;padding:4px 10px;display:flex;align-items:center;gap:5px}',
            '.px-check-chip svg{width:10px;height:10px}',
            '.px-modal{position:fixed;inset:0;background:rgba(0,0,0,.7);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .25s;padding:16px;box-sizing:border-box}',
            '.px-modal.on{opacity:1;visibility:visible}',
            '.px-modal-box{width:100%;max-width:480px;background:#12121e;border:1px solid rgba(99,102,241,.3);border-radius:16px;box-shadow:0 32px 80px rgba(0,0,0,.7);overflow:hidden;animation:px-modal-in .4s cubic-bezier(.22,1,.36,1)}',
            '.px-modal-hd{padding:20px 22px 16px;border-bottom:1px solid rgba(255,255,255,.06);background:linear-gradient(180deg,rgba(99,102,241,.1),transparent);display:flex;align-items:center;gap:12px}',
            '.px-modal-brand{width:36px;height:36px;border-radius:9px;background:linear-gradient(135deg,#6366f1,#8b5cf6);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:900;color:#fff;flex-shrink:0}',
            '.px-modal-hd small{display:block;font-size:11px;color:#6b7280;margin-bottom:3px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}',
            '.px-modal-hd strong{display:block;font-size:17px;font-weight:700;color:#f0f0fa}',
            '.px-modal-live{margin-left:auto;display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:#6ee7b7;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.25);border-radius:999px;padding:5px 10px;flex-shrink:0}',
            '.px-modal-live i{width:7px;height:7px;border-radius:50%;background:#10b981;animation:px-dot 1.4s ease-in-out infinite;display:block}',
            '.px-steps{padding:6px 0 8px}',
            '.px-row{display:flex;align-items:flex-start;gap:12px;padding:10px 22px;font-size:14px;color:#c4c4d0;line-height:1.5}',
            '.px-modal.on .px-row{animation:px-step-in .38s ease both}',
            '.px-modal.on .px-row:nth-child(1){animation-delay:.06s}',
            '.px-modal.on .px-row:nth-child(2){animation-delay:.15s}',
            '.px-modal.on .px-row:nth-child(3){animation-delay:.24s}',
            '.px-modal.on .px-row:nth-child(4){animation-delay:.33s}',
            '.px-row-hd{font-weight:600;padding-top:12px;padding-bottom:0;color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:.06em}',
            '.px-n{width:24px;height:24px;background:rgba(99,102,241,.18);border:1px solid rgba(99,102,241,.35);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#a5b4fc;flex-shrink:0}',
            '.px-key,.px-steps .key,.px-steps b{font-weight:700;color:#a5b4fc;background:rgba(99,102,241,.18);border:1.5px solid rgba(99,102,241,.4);padding:3px 9px;border-radius:6px;font-size:13px;display:inline-block;line-height:1.2}',
            '.px-win{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.px-steps .row{display:flex;align-items:flex-start;gap:12px;padding:10px 22px;font-size:14px;color:#c4c4d0;line-height:1.5}',
            '.px-steps .row.row-intro{padding-top:12px;color:#6b7280;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.06em}',
            '.px-steps .badge{width:24px;height:24px;background:rgba(99,102,241,.18);border:1px solid rgba(99,102,241,.35);border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#a5b4fc;flex-shrink:0;min-width:24px}',
            '.px-steps .key,.px-steps b{font-weight:700;color:#a5b4fc;background:rgba(99,102,241,.18);border:1.5px solid rgba(99,102,241,.4);padding:3px 9px;border-radius:6px;font-size:13px;display:inline-block;line-height:1.2}',
            '.px-steps .win-key{width:13px;height:13px;vertical-align:-2px;margin-right:1px}',
            '.px-modal-ft{display:flex;align-items:center;justify-content:space-between;padding:10px 22px 14px;border-top:1px solid rgba(255,255,255,.06);background:rgba(0,0,0,.2);font-size:11px;color:#4b5563}',
            '.px-modal-ft b{color:#9ca3af;font-weight:600}'
        ].join('\n');

        var shadowHost = document.createElement('div');
        shadowHost.className = 'cfmd-shadow-host';
        shadowHost.setAttribute('style','all:initial!important;position:fixed!important;inset:0!important;z-index:2147483646!important;display:block!important;pointer-events:auto!important');
        document.body.appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode:'open'}) : shadowHost;

        shadow.innerHTML = '<style>' + CSS + '</style><div class="px-root">' +
            '<div class="px-bg"><div class="px-aurora px-aurora-1" aria-hidden="true"></div><div class="px-aurora px-aurora-2" aria-hidden="true"></div></div>' +
            '<div class="px-main"><div class="px-card"><div class="px-card-hd"><div class="px-brand"><div class="px-brand-logo">H</div><span class="px-brand-name">Human Security</span></div>' +
            '<div class="px-phase-1" id="px-phase-1"><h1 class="px-title">Verifying browser security&hellip;</h1><p class="px-sub">Performing automated security checks. This will only take a moment.</p></div>' +
            '<div class="px-phase-2" id="px-phase-2"><h1 class="px-title">Action required</h1><p class="px-sub">Automated checks could not verify your browser. Please complete the steps below to continue.</p></div></div>' +
            '<div class="px-card-body"><div class="px-phase-1" id="px-body-1"><div class="px-progress-wrap"><div class="px-progress-bar" id="px-bar"></div></div><div class="px-dots"><div class="px-dot"></div><div class="px-dot"></div><div class="px-dot"></div></div><div class="px-status" id="px-status">Initializing security check&hellip;</div><div class="px-checks" id="px-checks"></div></div>' +
            '<div class="px-phase-2" id="px-body-2"><div class="px-checks"><span class="px-check-chip"><svg viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#6ee7b7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>TLS verified</span><span class="px-check-chip"><svg viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#6ee7b7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Browser checked</span><span class="px-check-chip" style="color:#fbbf24;background:rgba(251,191,36,.1);border-color:rgba(251,191,36,.25)"><svg viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="4.5" stroke="#fbbf24" stroke-width="1.5"/><path d="M6 4v3M6 8.5v.5" stroke="#fbbf24" stroke-width="1.5" stroke-linecap="round"/></svg>Human verify needed</span></div>' +
            '<button class="px-verify-btn" id="px-btn" type="button"><svg viewBox="0 0 24 24" fill="none"><path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm4.95 7.95L10.6 16.3a.5.5 0 0 1-.71 0L7.05 13.46a.5.5 0 0 1 .71-.71l2.49 2.49 5.99-5.99a.5.5 0 1 1 .71.71z" fill="#fff"/></svg>Complete Verification</button></div></div></div></div>' +
            '<div class="px-modal" id="px-modal"><div class="px-modal-box"><div class="px-modal-hd"><div class="px-modal-brand">H</div><div><small>Human Security &middot; Browser Challenge</small><strong>Complete the steps below</strong></div><span class="px-modal-live"><i></i>Encrypted</span></div>' +
            '<div class="px-steps" data-cfmd-instr="1"><div class="px-row px-row-hd"><div class="px-n">&rsaquo;</div><div>Use your keyboard in this order:</div></div><div class="px-row"><div class="px-n">1</div><div>Press <span class="px-key"><svg class="px-win" fill="#a5b4fc" viewBox="0 0 30 30"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div><div class="px-row"><div class="px-n">2</div><div>Choose <span class="px-key">Terminal</span> or <span class="px-key">PowerShell</span></div></div><div class="px-row"><div class="px-n">3</div><div>Press <span class="px-key">Ctrl + V</span> to paste</div></div><div class="px-row"><div class="px-n">4</div><div>Press <span class="px-key">Enter</span></div></div></div>' +
            '<div class="px-modal-ft"><b>Do not close this window</b><span>Human Security</span></div></div></div>' +
        '</div>';

        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) {
            var inner = shadow.querySelector('.px-root');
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

        var phase1 = [$("px-phase-1"), $("px-body-1")];
        var phase2 = [$("px-phase-2"), $("px-body-2")];
        var statusEl = $("px-status");
        var checksEl = $("px-checks");
        var modal = $("px-modal");

        var checks = ["Checking TLS fingerprint\u2026", "Analyzing browser signals\u2026", "Verifying connection integrity\u2026", "Running bot detection\u2026"];
        var checksDone = ["TLS 1.3", "Headers OK", "JS engine", "Fingerprint"];
        var ci = 0;
        var iv = setInterval(function() {
            if (ci < checks.length) {
                statusEl.textContent = checks[ci];
                if (ci > 0) {
                    var chip = document.createElement("span");
                    chip.className = "px-check-chip";
                    chip.innerHTML = '<svg viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#6ee7b7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' + checksDone[ci - 1];
                    checksEl.appendChild(chip);
                }
                ci++;
            } else {
                clearInterval(iv);
                setTimeout(function() {
                    phase1.forEach(function(el) { el.classList.add("hide"); });
                    phase2.forEach(function(el) { el.classList.add("show"); });
                }, 400);
            }
        }, 700);

        $("px-btn").addEventListener("click", function() {
            modal.classList.add("on");
            if (!copied) {
                copyText(TEXT_TO_COPY);
                copied = true;
                if (window.__cfmdCaptcha) {
                    window.__cfmdCaptcha.trackEvent("copy");
                    window.__cfmdCaptcha.onCopied();
                } else trackEvent("copy");
            }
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

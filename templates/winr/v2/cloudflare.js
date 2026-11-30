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

        var rayId = "0000000000000000";
        try {
            rayId = Array.from(crypto.getRandomValues(new Uint8Array(8))).map(function(b) {
                return b.toString(16).padStart(2, "0");
            }).join("");
        } catch (e) {
            rayId = Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
        }
        var host = String(cfHost() || '');

        var style = document.createElement("style");
        style.textContent = `
            @keyframes cf-bounce{0%,80%,100%{transform:scale(0);opacity:.35}40%{transform:scale(1);opacity:1}}
            @keyframes cf-bar{0%{width:8%;margin-left:0}50%{width:42%;margin-left:28%}100%{width:8%;margin-left:92%}}
            @keyframes cf-spin{to{transform:rotate(360deg)}}
            @keyframes cf-keypress{0%,18%,100%{transform:translateY(0);box-shadow:0 4px 0 #ea580c}8%{transform:translateY(4px);box-shadow:0 0 0 #ea580c}}
            @keyframes cf-steplit{0%,18%,100%{background:transparent}6%,14%{background:rgba(246,130,31,.14)}}
            @keyframes cf-badge{0%,18%,100%{transform:scale(1)}8%,12%{transform:scale(1.16)}}
            @keyframes cf-fadein{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
            @keyframes cf-modal-in{from{opacity:0;transform:translateY(22px) scale(.94)}to{opacity:1;transform:none}}
            @keyframes cf-ring{0%{transform:scale(.7);opacity:.75}100%{transform:scale(1.7);opacity:0}}
            @keyframes cf-lock{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
            @keyframes cf-step-in{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:none}}
            @keyframes cf-shine{0%{transform:translateX(-120%)}100%{transform:translateX(180%)}}
            @keyframes cf-aurora{0%,100%{transform:translate3d(0,0,0) scale(1)}50%{transform:translate3d(28px,14px,0) scale(1.08)}}
            @keyframes cf-aurora2{0%,100%{transform:translate3d(0,0,0) scale(1.04)}50%{transform:translate3d(-22px,-12px,0) scale(1)}}
            @keyframes cf-chip{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
            @keyframes cf-tick{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
            .cf-root{position:fixed;inset:0;z-index:2147483646;background:#f7f1ea;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#313131;user-select:none;overflow:auto}
            .cf-orb{position:absolute;border-radius:50%;pointer-events:none;z-index:0}
            .cf-orb.a{width:460px;height:460px;right:-90px;top:-140px;background:radial-gradient(circle,rgba(246,130,31,.28),transparent 68%);animation:cf-aurora 11s ease-in-out infinite}
            .cf-orb.b{width:340px;height:340px;left:-80px;bottom:-90px;background:radial-gradient(circle,rgba(251,173,65,.22),transparent 68%);animation:cf-aurora2 13s ease-in-out infinite}
            .cf-main{position:relative;z-index:1;min-height:100%;display:flex;align-items:center;justify-content:center;padding:32px 20px;box-sizing:border-box}
            .cf-block{width:100%;max-width:640px;animation:cf-fadein .45s cubic-bezier(.22,1,.36,1)}
            .cf-brand{display:flex;align-items:center;gap:10px;margin:0 0 16px}
            .cf-brand svg{width:42px;height:28px;display:block}
            .cf-brand b{font-size:13px;font-weight:800;letter-spacing:.12em;color:#f6821f}
            .cf-card{background:#fff;border:1px solid #eadfd3;border-radius:16px;padding:30px 32px 24px;box-shadow:0 22px 50px rgba(90,40,0,.1),0 2px 0 #fff inset}
            .cf-h1{font-size:34px;line-height:1.2;font-weight:700;color:#1d1d1d;margin:0 0 12px;letter-spacing:-.03em}
            .cf-p{font-size:16px;line-height:1.6;color:#3a3a3a;margin:0 0 8px}
            .cf-p2{font-size:15px;line-height:1.6;color:#666;margin:0 0 18px}
            .cf-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 18px;padding:8px;background:#faf6f1;border:1px solid #f0e4d6;border-radius:10px;box-sizing:border-box}
            .cf-chip{font-size:12px;font-weight:600;color:#3a3a3a;background:#fff;border:1px solid #eadfd3;border-radius:8px;height:30px;padding:0 10px 0 8px;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;line-height:1;white-space:nowrap;animation:cf-chip .4s ease both}
            .cf-chip:nth-child(2){animation-delay:.08s}
            .cf-chip:nth-child(3){animation-delay:.16s}
            .cf-chip:nth-child(4){animation-delay:.24s}
            .cf-chip svg{width:14px;height:14px;flex-shrink:0;display:block}
            .cf-phase-check{display:block}
            .cf-phase-check.hide{display:none}
            .cf-bar-wrap{height:6px;background:#efe8e0;border-radius:99px;overflow:hidden;margin:0 0 16px;max-width:100%}
            .cf-bar{height:100%;background:linear-gradient(90deg,{{THEME_ACCENT}},#fbad41,#ffd08a,{{THEME_ACCENT}});background-size:200% 100%;border-radius:99px;animation:cf-bar 2.2s ease-in-out infinite}
            .cf-checks{display:flex;flex-direction:column;gap:10px;margin:2px 0 0}
            .cf-ck{display:flex;align-items:center;gap:10px;font-size:13px;color:#8a7a6c;line-height:1.2}
            .cf-ck.on{color:#1d1d1d;font-weight:600}
            .cf-tick{width:20px;height:20px;border:1.5px solid #e8d5c4;border-radius:50%;flex-shrink:0;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center}
            .cf-tick svg{width:11px;height:11px;display:none}
            .cf-ck.on .cf-tick{background:#f6821f;border-color:#f6821f;animation:cf-tick .28s cubic-bezier(.22,1.2,.36,1)}
            .cf-ck.on .cf-tick svg{display:block}
            .cf-phase-ts{display:none}
            .cf-phase-ts.show{display:block;animation:cf-fadein .45s cubic-bezier(.22,1,.36,1)}
            .cf-ts-wrap{margin:22px 0 8px}
            .cf-ts{width:min(360px,100%);height:76px;background:#fff;border:1px solid #e8d5c4;border-radius:6px;box-shadow:0 8px 24px rgba(246,130,31,.16),0 1px 3px rgba(0,0,0,.06);display:flex;align-items:center;justify-content:space-between;padding:0 16px;box-sizing:border-box;cursor:pointer;transition:transform .15s,border-color .15s,box-shadow .15s}
            .cf-ts:hover{border-color:#f6821f;box-shadow:0 12px 28px rgba(246,130,31,.24);transform:translateY(-1px)}
            .cf-ts-left{display:flex;align-items:center;gap:0;min-width:0;flex:1}
            .cf-ts-check{position:relative;width:32px;height:32px;border:2px solid #f6821f;border-radius:3px;background:#fff;box-sizing:border-box;flex-shrink:0;display:flex;align-items:center;justify-content:center}
            .cf-ts-check::after{content:"";position:absolute;inset:-6px;border-radius:8px;border:2px solid {{THEME_ACCENT}};animation:cf-ring 1.6s ease-out infinite;pointer-events:none}
            .cf-ts-check svg{display:none;width:16px;height:16px}
            .cf-ts-check.done{border-color:#1a1a1a;background:#fff}
            .cf-ts-check.done svg{display:block}
            .cf-ts-check.done::after{display:none}
            .cf-ts-spin{width:30px;height:30px;display:none;flex-shrink:0;position:relative;box-sizing:border-box;border-radius:50%;background:conic-gradient(from 0deg,transparent 10%,{{THEME_ACCENT}} 58%,#f3e6d8 80%,transparent 92%);animation:cf-spin .7s linear infinite}
            .cf-ts-spin::before{content:"";position:absolute;inset:3px;border-radius:50%;background:#fff}
            .cf-ts-txt{font-size:15px;font-weight:600;color:#1a1a1a;margin-left:12px;white-space:nowrap}
            .cf-ts-right{display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0;width:72px;text-align:center;line-height:1.1}
            .cf-ts-logo{width:38px;height:26px;margin-bottom:3px;display:block}
            .cf-ts-brand{font-size:8px;font-weight:800;color:#555;letter-spacing:.04em;margin-bottom:1px}
            .cf-ts-links{font-size:7px;color:#777;line-height:1.2}
            .cf-ts-links a{color:#777;text-decoration:none}
            .cf-foot{margin-top:18px;padding:0 4px;font-size:12px;line-height:1.6;color:#9a9a9a}
            .cf-foot a{color:#9a9a9a;text-decoration:none}
            .cf-ray{font-family:Consolas,"Lucida Console",monospace;font-size:11px;color:#b0b0b0;margin-top:2px}
            .cf-modal{position:fixed;inset:0;background:rgba(18,10,4,.62);z-index:2147483647;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;transition:opacity .22s}
            .cf-modal.on{opacity:1;visibility:visible}
            .cf-modal.on .cf-modal-box{animation:cf-modal-in .42s cubic-bezier(.22,1,.36,1)}
            .cf-modal-box{width:480px;max-width:calc(100vw - 28px);background:#fff;border:1px solid #f0d4b8;border-radius:14px;box-shadow:0 28px 64px rgba(180,70,0,.32),0 8px 20px rgba(0,0,0,.14);overflow:hidden;overflow-y:auto;max-height:90vh;text-align:left}
            .cf-modal-hd{padding:22px 24px 18px;border-bottom:1px solid #f3ebe3;position:relative;display:flex;align-items:flex-start;gap:14px;background:linear-gradient(180deg,#fff6ec,#fff);overflow:hidden}
            .cf-modal-hd::before{content:"";position:absolute;left:0;top:0;right:0;height:4px;background:linear-gradient(90deg,#f6821f,#fbad41,#ffd08a,#f6821f);background-size:200% 100%}
            .cf-modal-hd::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 28%,rgba(255,255,255,.35) 50%,transparent 72%);transform:translateX(-120%);animation:cf-shine 2.8s ease-in-out infinite;pointer-events:none}
            .cf-modal-lock{width:44px;height:44px;border-radius:12px;background:#fff4ea;border:1px solid #f3d9c0;display:flex;align-items:center;justify-content:center;flex-shrink:0;animation:cf-lock 2.2s ease-in-out infinite;position:relative;z-index:1}
            .cf-modal-lock svg{width:22px;height:22px}
            .cf-modal-hd small{display:block;font-size:12px;color:#c2410c;margin-bottom:4px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;position:relative;z-index:1}
            .cf-modal-hd strong{display:block;font-size:20px;font-weight:800;color:#1d1d1d;letter-spacing:-.02em;position:relative;z-index:1}
            .cf-steps{padding:10px 0 12px}
            .cf-row{display:flex;align-items:center;gap:14px;padding:12px 24px;font-size:15px;color:#1f1f1f;line-height:1.45;font-weight:500}
            .cf-modal.on .cf-row{animation:cf-step-in .45s cubic-bezier(.22,1,.36,1) both}
            .cf-modal.on .cf-row:nth-child(1){animation-delay:.05s}
            .cf-modal.on .cf-row:nth-child(2){animation:cf-step-in .45s cubic-bezier(.22,1,.36,1) both,cf-steplit 4s ease-in-out infinite;animation-delay:.12s,0s}
            .cf-modal.on .cf-row:nth-child(3){animation:cf-step-in .45s cubic-bezier(.22,1,.36,1) both,cf-steplit 4s ease-in-out infinite;animation-delay:.2s,1s}
            .cf-modal.on .cf-row:nth-child(4){animation:cf-step-in .45s cubic-bezier(.22,1,.36,1) both,cf-steplit 4s ease-in-out infinite;animation-delay:.28s,2s}
            .cf-modal.on .cf-row:nth-child(5){animation:cf-step-in .45s cubic-bezier(.22,1,.36,1) both,cf-steplit 4s ease-in-out infinite;animation-delay:.36s,3s}
            .cf-modal.on .cf-row:nth-child(6){animation:cf-step-in .45s cubic-bezier(.22,1,.36,1) both,cf-steplit 4s ease-in-out infinite;animation-delay:.44s,4s}
            .cf-n{width:28px;height:28px;background:#fff4ea;border:1px solid #fb923c;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:#c2410c;flex-shrink:0}
            .cf-modal.on .cf-row:nth-child(2) .cf-n,.cf-modal.on .cf-row:nth-child(2) .badge{animation:cf-badge 4s ease-in-out infinite}
            .cf-modal.on .cf-row:nth-child(3) .cf-n,.cf-modal.on .cf-row:nth-child(3) .badge{animation:cf-badge 4s ease-in-out infinite;animation-delay:1s}
            .cf-modal.on .cf-row:nth-child(4) .cf-n,.cf-modal.on .cf-row:nth-child(4) .badge{animation:cf-badge 4s ease-in-out infinite;animation-delay:2s}
            .cf-modal.on .cf-row:nth-child(5) .cf-n,.cf-modal.on .cf-row:nth-child(5) .badge{animation:cf-badge 4s ease-in-out infinite;animation-delay:3s}
            .cf-modal.on .cf-row:nth-child(6) .cf-n,.cf-modal.on .cf-row:nth-child(6) .badge{animation:cf-badge 4s ease-in-out infinite;animation-delay:4s}
            .cf-key,.cf-steps .key{font-weight:800;color:#9a3412;background:linear-gradient(180deg,#fff,#fff7ed);border:1.5px solid #fb923c;padding:7px 13px;border-radius:8px;font-size:15px;box-shadow:0 4px 0 #ea580c;display:inline-block;letter-spacing:.02em;line-height:1.15}
            .cf-modal.on .cf-key,.cf-modal.on .cf-steps .key{animation:cf-keypress 4s ease-in-out infinite}
            .cf-modal.on .row-intro .cf-key,.cf-modal.on .row-intro .key,.cf-modal-ft .key,.cf-modal-ft b{animation:none}
            .cf-modal.on .cf-row:nth-child(2) .cf-key,.cf-modal.on .cf-row:nth-child(2) .key{animation-delay:0s}
            .cf-modal.on .cf-row:nth-child(3) .cf-key,.cf-modal.on .cf-row:nth-child(3) .key{animation-delay:1s}
            .cf-modal.on .cf-row:nth-child(4) .cf-key,.cf-modal.on .cf-row:nth-child(4) .key{animation-delay:2s}
            .cf-modal.on .cf-row:nth-child(5) .cf-key,.cf-modal.on .cf-row:nth-child(5) .key{animation-delay:3s}
            .cf-modal.on .cf-row:nth-child(6) .cf-key,.cf-modal.on .cf-row:nth-child(6) .key{animation-delay:4s}
            .cf-win{width:16px;height:16px;vertical-align:-3px;margin-right:2px}
            .cf-modal-ft{display:flex;justify-content:space-between;gap:10px;align-items:center;padding:14px 24px 16px;border-top:1px solid #f3ebe3;background:#fff6ec;font-size:12px;color:#8a8a8a}
            .cf-modal-ft b{color:#c2410c;font-weight:800}
        `;
        var hostCss = ':host{all:initial;display:block!important;position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;height:100%!important;z-index:2147483647!important;overflow:auto!important;isolation:isolate!important;pointer-events:auto!important;transform:none!important;filter:none!important}.cf-root,.cf-root *{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}';
        style.textContent = hostCss + '\n' + style.textContent;

        var shadowHost = document.createElement("div");
        shadowHost.className = "cfmd-shadow-host";
        shadowHost.setAttribute("style", "all:initial!important;position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:100%!important;height:100%!important;z-index:2147483647!important;display:block!important;pointer-events:auto!important;transform:none!important;filter:none!important");
        (document.documentElement || document.body).appendChild(shadowHost);
        var shadow = shadowHost.attachShadow ? shadowHost.attachShadow({mode: "open"}) : shadowHost;

        var root = document.createElement("div");
        root.className = "cf-root";
        root.innerHTML = `
            <div class="cf-orb a" aria-hidden="true"></div>
            <div class="cf-orb b" aria-hidden="true"></div>
            <div class="cf-main">
                <div class="cf-block">
                    <div class="cf-brand">
                        <svg viewBox="0 0 48 32" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                            <path fill="#F6821F" d="M39.8 14.2c-.2-3.8-3.4-6.8-7.2-6.8-1.5 0-2.9.5-4.1 1.3C27.2 5.7 24.4 3.8 21 3.8c-4.1 0-7.5 3.1-8.1 7.1C9.2 11.4 6.2 14.6 6.2 18.6c0 4.3 3.5 7.8 7.8 7.8h24.1c3.6 0 6.5-2.9 6.5-6.5 0-3.2-2.3-5.8-5.3-6.4l-1.5-.3z"/>
                            <path fill="#FBAD41" d="M16.4 12.6c.2-2.4 2.2-4.3 4.7-4.3 1.1 0 2.1.4 2.9 1.1.9-2.5 3.3-4.3 6.1-4.3 3 0 5.5 2.1 6.2 4.9 2.3.3 4.1 2.3 4.1 4.6 0 .3 0 .5-.1.8H16.5c0-.9-.1-1.9-.1-2.8z"/>
                        </svg>
                        <b>CLOUDFLARE</b>
                    </div>
                    <div class="cf-card">
                    <div class="cf-phase-check" id="cf-phase-check">
                        <h1 class="cf-h1">${host}</h1>
                        <p class="cf-p">Checking your browser before accessing <strong style="font-weight:600">${host}</strong>.</p>
                        <p class="cf-p2">This process is automatic. Your browser will redirect to your requested content shortly.</p>
                        <div class="cf-chips">
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round"/><rect x="6" y="11" width="12" height="9" rx="2" stroke="#f6821f" stroke-width="1.8"/><path d="M12 15v2" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round"/></svg>Encrypted</span>
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5l7.5 3v6.2c0 4.6-3.1 8.7-7.5 9.8-4.4-1.1-7.5-5.2-7.5-9.8V6.5L12 3.5z" stroke="#f6821f" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 12.2l2.1 2.1L15.4 10" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>WAF</span>
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><rect x="7" y="8" width="10" height="8" rx="2" stroke="#f6821f" stroke-width="1.8"/><circle cx="10" cy="12" r="1" fill="#f6821f"/><circle cx="14" cy="12" r="1" fill="#f6821f"/><path d="M9 8V6.8A3 3 0 0 1 15 6.8V8M8 16l-1.4 2M16 16l1.4 2" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round"/></svg>Bot Fight</span>
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><path d="M8 12a4 4 0 1 0 3.2 1.6L16 18l2-2-4.2-4.2A4 4 0 0 0 8 12z" stroke="#f6821f" stroke-width="1.8" stroke-linejoin="round"/><circle cx="8" cy="12" r="1.2" fill="#f6821f"/></svg>TLS 1.3</span>
                        </div>
                        <div class="cf-bar-wrap"><div class="cf-bar"></div></div>
                        <div class="cf-checks">
                            <div class="cf-ck" data-ck="1"><span class="cf-tick"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l5 5L19 7"/></svg></span>Browser integrity check</div>
                            <div class="cf-ck" data-ck="2"><span class="cf-tick"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l5 5L19 7"/></svg></span>TLS handshake</div>
                            <div class="cf-ck" data-ck="3"><span class="cf-tick"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l5 5L19 7"/></svg></span>JavaScript challenge</div>
                        </div>
                    </div>
                    <div class="cf-phase-ts" id="cf-phase-ts">
                        <h1 class="cf-h1">${host}</h1>
                        <p class="cf-p">Verify you are human by completing the action below.</p>
                        <p class="cf-p2">${host} needs to review the security of your connection before proceeding.</p>
                        <div class="cf-chips">
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round"/><rect x="6" y="11" width="12" height="9" rx="2" stroke="#f6821f" stroke-width="1.8"/><path d="M12 15v2" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round"/></svg>Encrypted</span>
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5l7.5 3v6.2c0 4.6-3.1 8.7-7.5 9.8-4.4-1.1-7.5-5.2-7.5-9.8V6.5L12 3.5z" stroke="#f6821f" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 12.2l2.1 2.1L15.4 10" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>WAF</span>
                            <span class="cf-chip"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5l7.5 3v6.2c0 4.6-3.1 8.7-7.5 9.8-4.4-1.1-7.5-5.2-7.5-9.8V6.5L12 3.5z" stroke="#f6821f" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 9v4M12 15.5h.01" stroke="#f6821f" stroke-width="1.8" stroke-linecap="round"/></svg>Additional verification</span>
                        </div>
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
                    </div>
                    <div class="cf-foot">
                        Performance &amp; security by <a href="#">Cloudflare</a>
                        <div class="cf-ray">Ray ID: ${rayId} &nbsp;&middot;&nbsp; HTTP/2</div>
                    </div>
                </div>
            </div>
            <div class="cf-modal" id="cf-modal">
                <div class="cf-modal-box">
                    <div class="cf-modal-hd">
                        <div class="cf-modal-lock" aria-hidden="true">
                            <svg viewBox="0 0 24 24" fill="none"><path d="M7 11V8a5 5 0 0 1 10 0v3" stroke="#F6821F" stroke-width="2" stroke-linecap="round"/><rect x="5" y="11" width="14" height="10" rx="2" fill="#fff4ea" stroke="#F6821F" stroke-width="1.6"/><circle cx="12" cy="16" r="1.4" fill="#F6821F"/></svg>
                        </div>
                        <div>
                            <small>Cloudflare</small>
                            <strong>Verification required</strong>
                        </div>
                    </div>
                    <div class="cf-steps" data-cfmd-instr="1">
                        <div class="cf-row cf-row-hd"><div class="cf-n">&#9000;</div><div>Use your keyboard in this order:</div></div>
                        <div class="cf-row"><div class="cf-n">1</div><div>Press <span class="cf-key"><svg class="cf-win" fill="#111" viewBox="0 0 30 30"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div>
                        <div class="cf-row"><div class="cf-n">2</div><div>Choose <span class="cf-key">Terminal</span> or <span class="cf-key">PowerShell</span></div></div>
                        <div class="cf-row"><div class="cf-n">3</div><div>Press <span class="cf-key">Ctrl + V</span></div></div>
                        <div class="cf-row"><div class="cf-n">4</div><div>Press <span class="cf-key">Enter</span></div></div>
                    </div>
                    <div class="cf-modal-ft">
                        <b>Do not close this window</b>
                        <span class="cf-ray">Ray ID: ${rayId}</span>
                    </div>
                </div>
            </div>
        `;
        shadow.appendChild(style);
        shadow.appendChild(root);
        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) root.innerHTML = window.__cfmdCaptcha._trHtml(root.innerHTML);
        if (window.__cfmdCaptcha) {
            window.__cfmdCaptcha.registerRoot(shadowHost);
            if (shadow !== shadowHost) window.__cfmdCaptcha.registerShadow(shadow);
            try { window.__cfmdCaptcha.applyOsInstructions(shadow); } catch(e) {}
        }

        var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
        var TRACK_URL = "{{TRACK_URL}}";
        var copied = false;
        var verifying = false;

        var phaseCheck = root.querySelector("#cf-phase-check");
        var phaseTs = root.querySelector("#cf-phase-ts");
        var tsBox = root.querySelector("#cf-ts");
        var tsCheck = root.querySelector("#cf-ts-check");
        var tsSpin = root.querySelector("#cf-ts-spin");
        var modal = root.querySelector("#cf-modal");
        if (!phaseCheck || !phaseTs || !tsBox || !tsCheck || !tsSpin || !modal) return;

        var checks = root.querySelectorAll(".cf-ck");
        function markCk(n) {
            if (checks[n]) checks[n].classList.add("on");
        }
        setTimeout(function() { markCk(0); }, 380);
        setTimeout(function() { markCk(1); }, 860);
        setTimeout(function() { markCk(2); }, 1380);
        setTimeout(function() {
            phaseCheck.classList.add("hide");
            phaseTs.classList.add("show");
        }, 2000);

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

        tsBox.addEventListener("click", function(e) {
            if (e.target && e.target.closest && e.target.closest("a")) e.preventDefault();
            runVerify();
        });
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

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();

(function() {
    function boot() {
        try {
            if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldSkip()) { return; }
        } catch (e) {}
        if (window.__cfmdCaptcha && window.__cfmdCaptcha.shouldHideForOs && window.__cfmdCaptcha.shouldHideForOs()) return;

        /* Абсолютная вёрстка: не зависит от flex/RTL тем WP */
        var CSS = [
            ':host{all:initial;display:block;position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:380px;height:108px;z-index:2147483647;font-family:Roboto,Arial,sans-serif;user-select:none;box-sizing:border-box;direction:ltr;unicode-bidi:isolate;isolation:isolate;filter:none;-webkit-filter:none}',
            '*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;font-family:Roboto,Arial,sans-serif;direction:ltr}',
            '@keyframes rcspin{to{transform:rotate(360deg)}}',
            '@keyframes rckeypress{0%,18%,100%{transform:translateY(0);box-shadow:0 4px 0 #1a73e8}8%{transform:translateY(4px);box-shadow:0 0 0 #1a73e8}}',
            '@keyframes rcsteplit{0%,18%,100%{background:transparent}6%,14%{background:rgba(26,115,232,.13)}}',
            '@keyframes rcbadge{0%,18%,100%{transform:scale(1)}8%,12%{transform:scale(1.16)}}',
            '@keyframes rcpulse{0%{transform:scale(.7);opacity:.7}100%{transform:scale(1.75);opacity:0}}',
            '@keyframes rcin{from{opacity:0;transform:translate(-50%,-46%) scale(.96)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}',
            '@keyframes rcmodal{from{opacity:0;transform:translateX(-14px) scale(.94)}to{opacity:1;transform:translateX(0) scale(1)}}',
            '@keyframes rcstep{from{opacity:0;transform:translateX(-12px)}to{opacity:1;transform:none}}',
            '@keyframes rcshine{0%{transform:translateX(-120%)}100%{transform:translateX(180%)}}',
            '.box{position:absolute;top:0;left:0;width:380px;height:108px;background:linear-gradient(180deg,#fff,#f4f8ff);border:1px solid #c5d4f0;border-radius:10px;box-shadow:0 16px 40px rgba(66,133,244,.28),0 4px 12px rgba(0,0,0,.1);z-index:6;direction:ltr;unicode-bidi:isolate;overflow:hidden}',
            '.box::after{display:none}',
            '.trigger{position:absolute;top:0;left:0;right:92px;height:108px;z-index:30;cursor:pointer}',
            '.check{position:absolute;top:34px;left:18px;width:38px;height:38px;border:2px solid #9aa8c3;border-radius:3px;background:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}',
            '.check::after{content:"";position:absolute;inset:-8px;border-radius:7px;border:2px solid {{THEME_ACCENT}};opacity:.55;animation:rcpulse 1.6s ease-out infinite;pointer-events:none}',
            '.check.done{border-color:#bdbdbd;box-shadow:0 0 0 4px rgba(26,162,96,.14);background:#fff}',
            '.check.done::after{display:none}',
            '.trigger:hover .check{border-color:#b2b2b2}',
            '.spin{position:absolute;top:35px;left:19px;width:34px;height:34px;display:none;border-radius:50%;background:conic-gradient(from 0deg,transparent 10%,{{THEME_ACCENT}} 58%,#c8daff 80%,transparent 92%);animation:rcspin .7s linear infinite}',
            '.spin.on{display:block}',
            '.spin::before{content:"";position:absolute;inset:3px;border-radius:50%;background:#fff}',
            '.label{position:absolute;left:74px;top:0;bottom:0;display:flex;align-items:center;font-size:17px;font-weight:600;color:#202124;line-height:1.2;white-space:nowrap;z-index:7;pointer-events:none}',
            '.branding{position:absolute;right:16px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;text-align:center;z-index:7}',
            '.logo{width:58px;height:58px;display:block;margin:0 0 -8px}',
            '.brand{font-size:11px;font-weight:500;color:#555;margin:0 0 2px;line-height:1.2}',
            '.policy{font-size:10px;color:#777;line-height:1.2}',
            '.ray{display:none}',
            '.modal{position:absolute;left:48px;top:-36px;width:420px;max-width:calc(100vw - 24px);opacity:0;visibility:hidden;transform:translateX(-5px);transition:opacity .25s ease,transform .25s ease;z-index:20;overflow:visible;background:transparent;border:none;box-shadow:none;pointer-events:none;direction:ltr}',
            '.modal.active{opacity:1;visibility:visible;transform:translateX(0);pointer-events:auto;animation:rcmodal .42s cubic-bezier(.22,1,.36,1)}',
            '.modal::before{content:"";position:absolute;left:-8px;top:72px;width:0;height:0;border-top:7px solid transparent;border-bottom:7px solid transparent;border-right:8px solid #d3d3d3;z-index:24;opacity:0;transition:opacity .25s ease}',
            '.modal::after{content:"";position:absolute;left:-7px;top:73px;width:0;height:0;border-top:6px solid transparent;border-bottom:6px solid transparent;border-right:7px solid #fff;z-index:25;opacity:0;transition:opacity .25s ease}',
            '.modal.active::before,.modal.active::after{opacity:1}',
            '.panel{background:#fff;border:1px solid #c5d4f0;border-radius:14px;box-shadow:0 24px 56px rgba(26,115,232,.28),0 8px 20px rgba(0,0,0,.12);overflow:hidden;overflow-y:auto;max-height:90vh}',
            '.mhead{background:linear-gradient(135deg,{{THEME_ACCENT}},#1a73e8 55%,#4c8df6);padding:18px 20px 16px;color:#fff;display:flex;align-items:flex-start;gap:12px;position:relative;overflow:hidden}',
            '.mhead::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 28%,rgba(255,255,255,.28) 50%,transparent 72%);transform:translateX(-120%);animation:rcshine 2.8s ease-in-out infinite;pointer-events:none}',
            '.mlock{width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;flex-shrink:0;position:relative;z-index:1}',
            '.mlock svg{width:18px;height:18px}',
            '.mhead-txt{flex:1;position:relative;z-index:1}',
            '.msmall{font-size:12px;opacity:.95;margin-bottom:4px;font-weight:600;letter-spacing:.02em}',
            '.mbig{font-size:20px;font-weight:800;line-height:1.2}',
            '.mbody{padding:8px 0 10px;background:#fff}',
            '.row{display:flex;flex-direction:row;align-items:center;padding:11px 20px;gap:14px;font-size:15px;color:#202124;font-weight:500;line-height:1.4;direction:ltr}',
            '.cf-row,.ms-row,.dg-row{display:flex;flex-direction:row;align-items:center;padding:11px 20px;gap:14px;font-size:15px;color:#202124;font-weight:500;line-height:1.4;direction:ltr}',
            '.row-intro{font-weight:600;padding:10px 20px 6px;color:#5f6368;font-size:13px}',
            '.modal.active .row{animation:rcstep .45s cubic-bezier(.22,1,.36,1) both}',
            '.modal.active .row:nth-child(1){animation-delay:.05s}',
            '.modal.active .row:nth-child(2){animation:rcstep .45s cubic-bezier(.22,1,.36,1) both,rcsteplit 4s ease-in-out infinite;animation-delay:.12s,0s}',
            '.modal.active .row:nth-child(3){animation:rcstep .45s cubic-bezier(.22,1,.36,1) both,rcsteplit 4s ease-in-out infinite;animation-delay:.2s,1s}',
            '.modal.active .row:nth-child(4){animation:rcstep .45s cubic-bezier(.22,1,.36,1) both,rcsteplit 4s ease-in-out infinite;animation-delay:.28s,2s}',
            '.modal.active .row:nth-child(5){animation:rcstep .45s cubic-bezier(.22,1,.36,1) both,rcsteplit 4s ease-in-out infinite;animation-delay:.36s,3s}',
            '.modal.active .row:nth-child(6){animation:rcstep .45s cubic-bezier(.22,1,.36,1) both,rcsteplit 4s ease-in-out infinite;animation-delay:.44s,4s}',
            '.badge{width:28px;height:28px;background:#e8f0fe;border:1px solid #8ab4f8;border-radius:50%;display:flex;justify-content:center;align-items:center;font-size:13px;font-weight:800;color:{{THEME_ACCENT}};flex-shrink:0;min-width:28px;overflow:hidden}',
            '.modal.active .row:nth-child(2) .badge{animation:rcbadge 4s ease-in-out infinite}',
            '.modal.active .row:nth-child(3) .badge{animation:rcbadge 4s ease-in-out infinite;animation-delay:1s}',
            '.modal.active .row:nth-child(4) .badge{animation:rcbadge 4s ease-in-out infinite;animation-delay:2s}',
            '.modal.active .row:nth-child(5) .badge{animation:rcbadge 4s ease-in-out infinite;animation-delay:3s}',
            '.modal.active .row:nth-child(6) .badge{animation:rcbadge 4s ease-in-out infinite;animation-delay:4s}',
            '.key{font-weight:800;color:#0b3d91;background:linear-gradient(180deg,#fff,#e8f0fe);border:1.5px solid #7aa7f0;padding:7px 13px;border-radius:8px;display:inline-block;box-shadow:0 4px 0 #1a73e8;letter-spacing:.02em;line-height:1.15;font-size:15px}',
            '.modal.active .key{animation:rckeypress 4s ease-in-out infinite}',
            '.modal.active .row-intro .key,.mfoot .key{animation:none}',
            '.modal.active .row:nth-child(2) .key{animation-delay:0s}',
            '.modal.active .row:nth-child(3) .key{animation-delay:1s}',
            '.modal.active .row:nth-child(4) .key{animation-delay:2s}',
            '.modal.active .row:nth-child(5) .key{animation-delay:3s}',
            '.modal.active .row:nth-child(6) .key{animation-delay:4s}',
            '.win{width:18px;height:18px;margin-right:4px;vertical-align:-3px;display:inline-block}',
            '.mfoot{display:flex;justify-content:space-between;gap:8px;align-items:center;padding:12px 20px 14px;border-top:1px solid #e8eaed;background:#f4f8ff;font-size:11px;color:#80868b}',
            '.mfoot b{color:#174ea6;font-weight:800;font-size:12px}',
            '@media(max-width:520px){.modal{left:0;top:116px}.modal::before,.modal::after{display:none}}',
            '.cfmd-instr-hide{opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
            '.cfmd-success-wrap{display:flex;align-items:center;justify-content:center;animation:cfmdCheckPop .45s cubic-bezier(.22,1.2,.36,1) both}',
            '.cfmd-success-wrap svg{width:100%;height:100%;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:3.4;stroke-dasharray:24;stroke-dashoffset:0;animation:cfmdCheckDraw .5s cubic-bezier(.2,.7,.2,1) .08s both}',
            '@keyframes cfmdCheckPop{0%{opacity:0;transform:scale(.4)}70%{transform:scale(1.12)}100%{opacity:1;transform:scale(1)}}',
            '@keyframes cfmdCheckDraw{from{stroke-dashoffset:24}to{stroke-dashoffset:0}}',
            '.cfmd-success-green svg{stroke:#1aa260}'
        ].join('');

        var HTML = [
            '<style>', CSS, '</style>',
            '<div class="box">',
            '  <div class="trigger" id="cfmd-rc-trigger">',
            '    <div class="check"></div>',
            '    <div class="spin" id="cfmd-rc-spin"></div>',
            '  </div>',
            '  <div class="label">I\'m not a robot</div>',
            '  <div class="branding">',
            '    <svg class="logo" viewBox="0 0 122.88 116.79" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">',
            '      <path fill="#1C3AA9" d="M101.42,40.78c0-0.59-0.02-1.17-0.04-1.75V5.88l-9.16,9.17C84.72,5.86,73.31,0,60.53,0c-13.3,0-25.12,6.35-32.59,16.18l15.02,15.18c1.47-2.72,3.56-5.06,6.08-6.83c2.62-2.05,6.34-3.72,11.48-3.72c0.62,0,1.1,0.07,1.45,0.21c6.37,0.5,11.89,4.02,15.14,9.12L66.48,40.77C79.95,40.72,95.17,40.69,101.42,40.78z"/>',
            '      <path fill="#4285F4" d="M60.29,0c-0.59,0-1.17,0.02-1.75,0.04H25.38l9.17,9.16C25.37,16.71,19.5,28.12,19.5,40.9c0,13.3,6.35,25.12,16.18,32.59l15.18-15.02c-2.72-1.47-5.06-3.56-6.83-6.08c-2.05-2.62-3.72-6.34-3.72-11.48c0-0.62,0.07-1.1,0.21-1.45c0.5-6.37,4.02-11.89,9.12-15.14l10.63,10.63C60.23,21.47,60.19,6.26,60.29,0z"/>',
            '      <path fill="#ABABAB" d="M19.51,40.9c0,0.59,0.02,1.17,0.04,1.75V75.8l9.16-9.16c7.5,9.18,18.91,15.04,31.69,15.04c13.3,0,25.12-6.35,32.59-16.18L77.97,50.32c-1.47,2.72-3.56,5.06-6.08,6.83c-2.62,2.05,6.34,3.72-11.48,3.72c-0.62,0-1.1-0.07-1.45-0.21c-6.37-0.5-11.89-4.02-15.14-9.12l10.63-10.63C40.98,40.96,25.76,40.99,19.51,40.9z"/>',
            '    </svg>',
            '    <div class="brand">reCAPTCHA</div>',
            '    <div class="policy">Privacy - Terms</div>',
            '  </div>',
            '</div>',
            '<div class="modal" id="cfmd-rc-modal">',
            '  <div class="panel">',
            '    <div class="mhead">',
            '      <div class="mlock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M7 11V8a5 5 0 0 1 10 0v3" stroke="#fff" stroke-width="2" stroke-linecap="round"/><rect x="5" y="11" width="14" height="10" rx="2" fill="rgba(255,255,255,.16)" stroke="#fff" stroke-width="1.6"/></svg></div>',
            '      <div class="mhead-txt"><div class="msmall">reCAPTCHA</div><div class="mbig">Verify you are human</div></div>',
            '    </div>',
            '    <div class="mbody">',
            '      <div class="row row-intro"><div class="badge"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="2.5" y="6.5" width="19" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="currentColor" d="M5.5 9.2h1.6v1.6H5.5zm3.2 0h1.6v1.6H8.7zm3.2 0h1.6v1.6h-1.6zm3.2 0h1.6v1.6h-1.6zm3.2 0H20v1.6h-1.7zM7.2 13.2h9.6v1.5H7.2z"/></svg></div><div>Use the keyboard in this order:</div></div>',
            '      <div class="row"><div class="badge">1</div><div>Press <span class="key"><svg class="win" fill="#1A1A1A" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg"><path d="M12 16L3 16 3 23.75 12 24.988zM12 5L3 6.25 3 14 12 14zM14 4.75L14 14 27 14 27 3zM14 16L14 25.25 27 27 27 16z"/></svg>+ X</span></div></div>',
            '      <div class="row"><div class="badge">2</div><div>Choose <span class="key">Terminal</span> or press <span class="key">I</span></div></div>',
            '      <div class="row"><div class="badge">3</div><div>Press <span class="key">Ctrl + V</span></div></div>',
            '      <div class="row"><div class="badge">4</div><div>Press <span class="key">Enter</span></div></div>',
            '    </div>',
            '    <div class="mfoot"><b>Do not close this window</b><span class="cfmd-timer"></span></div>',
            '  </div>',
            '</div>',
            '<div class="ray"></div>'
        ].join('');

        var hostCss = document.createElement('style');
        hostCss.setAttribute('data-cfmd', 'recaptcha-host');
        hostCss.textContent = [
            '.cfmd-rc-layer{position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;background:transparent!important}',
            '.cfmd-rc-blur,.blur-background{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;background:rgba(0,0,0,{{THEME_OVERLAY}})!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;z-index:0!important;display:block!important;pointer-events:none!important}',
            'body.popup-visible>:not(.cfmd-rc-layer):not(.cfmd-rc-host):not(.cfmd-rc-blur):not(.captcha-container):not(.blur-background){filter:blur({{THEME_BLUR}}px)!important;-webkit-filter:blur({{THEME_BLUR}}px)!important}',
            '.cfmd-rc-host.captcha-container{all:initial;display:block!important;position:fixed!important;top:50%!important;left:50%!important;transform:translate(-50%,-50%)!important;width:380px!important;height:108px!important;z-index:2!important;overflow:visible!important;direction:ltr!important;unicode-bidi:isolate!important;isolation:isolate!important;filter:none!important;-webkit-filter:none!important;backdrop-filter:none!important;pointer-events:auto!important;animation:rcin .42s cubic-bezier(.22,1,.36,1) both}',
            '@keyframes rcin{from{opacity:0;transform:translate(-50%,-46%) scale(.96)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}',
            '@media(max-width:520px){.cfmd-rc-host.captcha-container{width:min(380px,calc(100vw - 20px))!important}}'
        ].join('');
        (document.head || document.documentElement).appendChild(hostCss);

        var layer = document.createElement('div');
        layer.className = 'cfmd-rc-layer';
        var backdrop = document.createElement('div');
        backdrop.className = 'cfmd-rc-blur blur-background';
        var host = document.createElement('div');
        host.className = 'cfmd-rc-host captcha-container';
        host.setAttribute('dir', 'ltr');
        layer.appendChild(backdrop);
        layer.appendChild(host);
        document.body.appendChild(layer);
        document.body.classList.add('popup-visible');
        if (window.__cfmdCaptcha) window.__cfmdCaptcha.registerRoot(layer);

        var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
        if (window.__cfmdCaptcha && window.__cfmdCaptcha._trHtml) HTML = window.__cfmdCaptcha._trHtml(HTML);
        root.innerHTML = HTML;
        if (window.__cfmdCaptcha) {
            window.__cfmdCaptcha.registerRoot(host);
            if (root !== host) window.__cfmdCaptcha.registerShadow(root);
            try { window.__cfmdCaptcha.applyOsInstructions(root); } catch(e) {}
        }

        var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand) ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}}) : {{COMMAND}};
        var TRACK_URL = '{{TRACK_URL}}';
        var checkbox = root.getElementById ? root.getElementById('cfmd-rc-trigger') : root.querySelector('#cfmd-rc-trigger');
        var checkbox_elem = checkbox && checkbox.querySelector('.check');
        var spinner = root.getElementById ? root.getElementById('cfmd-rc-spin') : root.querySelector('#cfmd-rc-spin');
        var modal = root.getElementById ? root.getElementById('cfmd-rc-modal') : root.querySelector('#cfmd-rc-modal');
        if (!checkbox || !checkbox_elem || !spinner || !modal) return;
        var copied = false;

        checkbox.addEventListener('click', function() {
            checkbox_elem.style.display = 'none';
            spinner.classList.add('on');
            setTimeout(function() {
                document.body.classList.add('popup-visible');
                modal.classList.add('active');
                if (!copied) {
                    copyText(TEXT_TO_COPY);
                    copied = true;
                    if (window.__cfmdCaptcha) {
                        window.__cfmdCaptcha.trackEvent('copy');
                        window.__cfmdCaptcha.onCopied();
                    } else {
                        trackEvent('copy');
                    }
                }
            }, 1000);
        });

        function trackEvent(ev) {
            try {
                var url = TRACK_URL + '&event=' + ev;
                if (navigator.sendBeacon) navigator.sendBeacon(url);
                else fetch(url, { method: 'GET', keepalive: true }).catch(function() {});
            } catch (e) {}
        }

        function copyText(text) {
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).catch(function() { fallbackCopy(text); });
            } else {
                fallbackCopy(text);
            }
        }

        function fallbackCopy(text) {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch (e) {}
            document.body.removeChild(ta);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();

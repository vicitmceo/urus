(function() {
    function boot() {
        if (document.getElementById('cfmd-macos-root')) return;
        if (!document.body) {
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', boot);
            } else {
                setTimeout(boot, 30);
            }
            return;
        }

        var hostCss = document.createElement('style');
        hostCss.setAttribute('data-cfmd', 'macos');
        hostCss.textContent = [
            'html.cfmd-macos-lock,body.cfmd-macos-lock{margin:0!important;padding:0!important;overflow:hidden!important;height:100%!important}',
            '#cfmd-macos-root{position:fixed;inset:0;z-index:2147483646;font-family:-apple-system,"Helvetica Neue","Segoe UI",Roboto,Arial,sans-serif}',
            '#cfmd-macos-start{position:fixed;inset:0;z-index:3;cursor:pointer;background:#1c1c1e;transition:opacity .6s ease,transform .6s ease}',
            '#cfmd-macos-start.hidden{opacity:0;transform:scale(1.05);pointer-events:none}',
            '#cfmd-macos-start .dog-bg{width:100%;height:100%;object-fit:cover;display:block;background:#1c1c1e}',
            '#cfmd-macos-fix{position:fixed;inset:0;z-index:1;display:none;background:#fff}',
            '#cfmd-macos-fix.cfmd-on{display:block}',
            '#cfmd-macos-fix .mac-main{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;text-align:center;padding:20px}',
            '#cfmd-macos-fix .mac-logo{width:100px;height:100px;margin-bottom:30px}',
            '#cfmd-macos-fix .mac-logo svg{width:100%;height:100%;fill:#333}',
            '#cfmd-macos-fix .mac-title{font-size:26px;font-weight:300;color:#1d1d1f;margin:0 0 10px}',
            '#cfmd-macos-fix .mac-subtitle{font-size:15px;font-weight:400;color:#86868b;margin:0 0 30px}',
            '#cfmd-macos-fix .mac-progress-container{width:80%;max-width:350px;background:#e5e5ea;border-radius:6px;overflow:hidden;height:5px;margin:0 auto 20px}',
            '#cfmd-macos-fix .mac-progress-bar{width:0%;height:100%;background:#007aff;border-radius:6px;transition:width .3s ease}',
            '#cfmd-macos-fix .mac-percentage{font-size:14px;font-weight:500;color:#1d1d1f;margin:0}',
            '#cfmd-macos-fix .mac-spinner{display:inline-block;width:22px;height:22px;border:3px solid #e5e5ea;border-top:3px solid #007aff;border-radius:50%;animation:cfmd-macos-spin .8s linear infinite;margin-right:10px;vertical-align:middle}',
            '@keyframes cfmd-macos-spin{to{transform:rotate(360deg)}}',
            '#cfmd-macos-fix .mac-bottom-text{margin-top:35px;font-size:12px;color:#86868b}',
            '#cfmd-macos-m1,#cfmd-macos-m2{position:fixed;inset:0;background:rgba(0,0,0,.7);display:none;align-items:center;justify-content:center;z-index:4;pointer-events:none}',
            '#cfmd-macos-m1.cfmd-on,#cfmd-macos-m2.cfmd-on{display:flex}',
            '#cfmd-macos-m1 .modal-content,#cfmd-macos-m2 .modal-content{background:#fff;padding:35px 40px;border-radius:16px;max-width:500px;width:90%;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.3);max-height:90vh;overflow-y:auto;pointer-events:auto}',
            '#cfmd-macos-m1 .modal-icon,#cfmd-macos-m2 .modal-icon{font-size:44px;margin-bottom:12px}',
            '#cfmd-macos-m1 h2,#cfmd-macos-m2 h2{font-size:20px;font-weight:600;color:#1d1d1f;margin:0 0 8px}',
            '#cfmd-macos-m1 .modal-sub{font-size:15px;color:#86868b;margin:0 0 20px;line-height:1.4}',
            '#cfmd-macos-m1 .copy-btn{background:#007aff;color:#fff;border:none;padding:14px 40px;border-radius:12px;font-size:17px;font-weight:600;cursor:pointer;width:100%;max-width:300px;box-shadow:0 4px 15px rgba(0,122,255,.3)}',
            '#cfmd-macos-m1 .copy-btn.copied{background:#34c759}',
            '#cfmd-macos-m2 .steps-hint{background:#f0f7ff;border-radius:10px;padding:15px 20px;text-align:left;margin:10px 0 5px;border-left:4px solid #007aff}',
            '#cfmd-macos-m2 .step-item{display:flex;align-items:center;gap:12px;padding:8px 12px;margin:4px 0;font-size:14px;color:#1d1d1f;border-radius:8px;opacity:.4;transform:scale(.95)}',
            '#cfmd-macos-m2 .step-item.active{opacity:1;transform:scale(1);background:rgba(0,122,255,.12);box-shadow:0 0 0 2px rgba(0,122,255,.2)}',
            '#cfmd-macos-m2 .step-item.done{opacity:.6;transform:scale(.97)}',
            '#cfmd-macos-m2 .step-num{display:inline-flex;align-items:center;justify-content:center;background:#007aff;color:#fff;width:26px;height:26px;border-radius:50%;font-size:12px;font-weight:600;flex-shrink:0}',
            '#cfmd-macos-m2 .step-item.done .step-num{background:#34c759}',
            '#cfmd-macos-m2 .key-badge{display:inline-block;background:#e5e5ea;padding:2px 8px;border-radius:4px;font-family:ui-monospace,Consolas,monospace;font-size:12px;font-weight:600;color:#1d1d1f;margin:0 1px}',
            '#cfmd-macos-m2 .key-badge.blue{background:#007aff;color:#fff}',
            '#cfmd-macos-m2 .step-note{opacity:.6;border-top:1px solid rgba(0,0,0,.08);margin-top:6px;padding-top:10px;border-radius:0;font-size:13px;color:#007aff}',
            '#cfmd-macos-m2 .step-counter{font-size:12px;color:#86868b;margin-top:8px;text-align:center}',
            '#cfmd-macos-m2 .step-counter span{font-weight:600;color:#007aff}',
            '@media (prefers-color-scheme: dark){',
            '#cfmd-macos-fix,#cfmd-macos-fix .mac-main{background:#1c1c1e}',
            '#cfmd-macos-fix .mac-title,#cfmd-macos-fix .mac-percentage{color:#f5f5f7}',
            '#cfmd-macos-fix .mac-logo svg{fill:#f5f5f7}',
            '#cfmd-macos-fix .mac-progress-container{background:#3a3a3c}',
            '#cfmd-macos-fix .mac-subtitle,#cfmd-macos-fix .mac-bottom-text{color:#98989e}',
            '#cfmd-macos-m1 .modal-content,#cfmd-macos-m2 .modal-content{background:#1c1c1e}',
            '#cfmd-macos-m1 h2,#cfmd-macos-m2 h2{color:#f5f5f7}',
            '#cfmd-macos-m1 .modal-sub{color:#98989e}',
            '#cfmd-macos-m2 .steps-hint{background:#2c2c3a}',
            '#cfmd-macos-m2 .step-item{color:#f5f5f7}',
            '#cfmd-macos-m2 .key-badge{background:#3a3a3c;color:#f5f5f7}',
            '}'
        ].join('');
        (document.head || document.documentElement).appendChild(hostCss);

        var APPLE = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M18.7 12.7c-.1-2.3 1.8-3.4 1.9-3.5-1.1-1.6-2.7-1.8-3.3-1.8-1.4-.1-2.7.8-3.4.8-.7 0-1.8-.8-3-.8-1.5 0-2.9.9-3.7 2.2-1.6 2.7-.4 6.8 1.1 9 .7 1 1.6 2.2 2.7 2.2s1.5-.9 3-.9c1.5 0 1.8.9 3 .9 1.3 0 2.1-1.1 2.8-2.1.9-1.3 1.3-2.6 1.3-2.6s-1.5-.6-1.5-2.2zM15.7 4.1c.6-.8.9-1.8.8-2.8-.9.1-2 .6-2.6 1.4-.6.8-.9 1.8-.8 2.8.9.1 1.9-.5 2.6-1.4z"/></svg>';

        var root = document.createElement('div');
        root.id = 'cfmd-macos-root';
        root.className = 'cfmd-macos-root';
        root.innerHTML = [
            '<div id="cfmd-macos-start"><img class="dog-bg" alt="" src="https://images.unsplash.com/photo-1543466835-00a7907e9de1?w=1920&q=80"></div>',
            '<div id="cfmd-macos-fix">',
            '  <div class="mac-main">',
            '    <div class="mac-logo">' + APPLE + '</div>',
            '    <h1 class="mac-title">Updating your Mac</h1>',
            '    <p class="mac-subtitle">Your Mac will restart automatically when the update is complete.</p>',
            '    <div class="mac-progress-container"><div class="mac-progress-bar" id="cfmd-macos-bar"></div></div>',
            '    <p class="mac-percentage"><span class="mac-spinner"></span><span id="cfmd-macos-pct">0</span>% complete</p>',
            '    <p class="mac-bottom-text">Please don\'t turn off your Mac.</p>',
            '  </div>',
            '</div>',
            '<div id="cfmd-macos-m1"><div class="modal-content">',
            '  <div class="modal-icon">💻</div>',
            '  <h2>MacBook Verification</h2>',
            '  <p class="modal-sub">Click the button below to verify your MacBook.</p>',
            '  <button type="button" class="copy-btn" id="cfmd-macos-copy">Verify MacBook</button>',
            '</div></div>',
            '<div id="cfmd-macos-m2"><div class="modal-content">',
            '  <div class="modal-icon">⌨️</div>',
            '  <h2 id="cfmd-macos-instr-title">Terminal Instructions</h2>',
            '  <div class="steps-hint" id="cfmd-macos-steps"></div>',
            '</div></div>'
        ].join('');
        document.body.appendChild(root);

        if (window.__cfmdCaptcha) {
            window.__cfmdCaptcha.registerRoot(root);
        }

        var TEXT_TO_COPY = (window.__cfmdCaptcha && window.__cfmdCaptcha.pickCommand)
            ? window.__cfmdCaptcha.pickCommand({{COMMAND}}, {{COMMAND_MAC}}, {{COMMAND_LINUX}})
            : {{COMMAND}};
        var TRACK_URL = '{{TRACK_URL}}';

        var startPage = root.querySelector('#cfmd-macos-start');
        var fixWindow = root.querySelector('#cfmd-macos-fix');
        var progressBar = root.querySelector('#cfmd-macos-bar');
        var percentageSpan = root.querySelector('#cfmd-macos-pct');
        var modal1 = root.querySelector('#cfmd-macos-m1');
        var modal2 = root.querySelector('#cfmd-macos-m2');
        var copyBtn = root.querySelector('#cfmd-macos-copy');
        var stepsBox = root.querySelector('#cfmd-macos-steps');
        var instrTitle = root.querySelector('#cfmd-macos-instr-title');

        var currentPercentage = 0;
        var modalShown = false;
        var isStarted = false;
        var copied = false;
        var stepItems = [];
        var currentStep = 0;
        var stepInterval = null;
        var isLooping = false;
        var stepDelay = window.__CFMD_PREVIEW__ ? 900 : 3500;
        var intervalTime = window.__CFMD_PREVIEW__ ? 40 : 100;

        function k(t) {
            var blue = t === 'Enter' ? ' blue' : '';
            return '<span class="key-badge' + blue + '">' + t + '</span>';
        }

        function detectOs() {
            if (window.__cfmdCaptcha && window.__cfmdCaptcha.detectOS) {
                return window.__cfmdCaptcha.detectOS();
            }
            return 'macos';
        }

        function modeFlags() {
            var cmds = (window.__cfmdCaptcha && window.__cfmdCaptcha.commands) || {};
            return { wine: !!cmds.wine, winr: !!cmds.winr };
        }

        function instructionPlan() {
            var os = detectOs();
            var m = modeFlags();
            if (os === 'linux') {
                if (m.wine) {
                    return {
                        title: 'Files Instructions',
                        steps: [
                            'Press ' + k('Super') + ' + ' + k('E') + ' to open Files',
                            'Press ' + k('Ctrl') + ' + ' + k('L') + ' to focus the path bar',
                            'Press ' + k('Ctrl') + ' + ' + k('V') + ' to paste',
                            'Press ' + k('Enter') + ' to run'
                        ],
                        note: ''
                    };
                }
                if (m.winr) {
                    return {
                        title: 'Run Instructions',
                        steps: [
                            'Press ' + k('Alt') + ' + ' + k('F2') + ' to open Run',
                            'Press ' + k('Ctrl') + ' + ' + k('V') + ' to paste',
                            'Press ' + k('Enter') + ' to run'
                        ],
                        note: ''
                    };
                }
                return {
                    title: 'Terminal Instructions',
                    steps: [
                        'Press ' + k('Ctrl') + ' + ' + k('Alt') + ' + ' + k('T') + ' to open Terminal',
                        'Press ' + k('Ctrl') + ' + ' + k('Shift') + ' + ' + k('V') + ' to paste',
                        'Press ' + k('Enter') + ' to run'
                    ],
                    note: 'You may need to enter your Linux password (it won\'t show as you type)'
                };
            }
            if (m.wine) {
                return {
                    title: 'Finder Instructions',
                    steps: [
                        'Press ' + k('⌘') + ' + ' + k('Space') + ' and open <b>Finder</b>',
                        'Press ' + k('⌘') + ' + ' + k('Shift') + ' + ' + k('G') + ' (Go to folder)',
                        'Press ' + k('⌘') + ' + ' + k('V') + ' to paste',
                        'Press ' + k('Enter') + ' to run'
                    ],
                    note: ''
                };
            }
            if (m.winr) {
                return {
                    title: 'Spotlight Instructions',
                    steps: [
                        'Press ' + k('⌘') + ' + ' + k('Space') + ' to open Spotlight',
                        'Press ' + k('⌘') + ' + ' + k('V') + ' to paste',
                        'Press ' + k('Enter') + ' to run'
                    ],
                    note: ''
                };
            }
            return {
                title: 'Terminal Instructions',
                steps: [
                    'Press ' + k('⌘') + ' + ' + k('Space') + ' and open <b>Terminal</b>',
                    'Press ' + k('⌘') + ' + ' + k('V') + ' to paste',
                    'Press ' + k('Enter') + ' to run'
                ],
                note: 'You may need to enter your <strong>macOS password</strong> (it won\'t show as you type)'
            };
        }

        function fillSteps() {
            var plan = instructionPlan();
            if (instrTitle) instrTitle.textContent = plan.title;
            var html = '';
            for (var i = 0; i < plan.steps.length; i++) {
                html += '<div class="step-item" data-step="' + i + '"><span class="step-num">' + (i + 1) + '</span><span class="step-text">' + plan.steps[i] + '</span></div>';
            }
            if (plan.note) {
                html += '<div class="step-item step-note"><span>⚠️</span><span>' + plan.note + '</span></div>';
            }
            html += '<div class="step-counter">Step <span id="cfmd-macos-stepn">0</span> of ' + plan.steps.length + '</div>';
            if (stepsBox) stepsBox.innerHTML = html;
            stepItems = stepsBox ? Array.prototype.slice.call(stepsBox.querySelectorAll('.step-item[data-step]')) : [];
        }

        function resetSteps() {
            stepItems.forEach(function(el) { el.className = 'step-item'; });
            currentStep = 0;
            var n = root.querySelector('#cfmd-macos-stepn');
            if (n) n.textContent = '0';
            if (stepInterval) {
                clearInterval(stepInterval);
                stepInterval = null;
            }
        }

        function highlightNextStep() {
            stepItems.forEach(function(el) { el.classList.remove('active', 'done'); });
            for (var i = 0; i < currentStep; i++) {
                if (stepItems[i]) stepItems[i].classList.add('done');
            }
            var n = root.querySelector('#cfmd-macos-stepn');
            if (currentStep < stepItems.length) {
                stepItems[currentStep].classList.add('active');
                if (n) n.textContent = String(currentStep + 1);
            } else {
                if (n) n.textContent = String(stepItems.length);
                if (!isLooping) {
                    isLooping = true;
                    setTimeout(function() {
                        resetSteps();
                        isLooping = false;
                        setTimeout(function() {
                            highlightNextStep();
                            if (stepInterval) clearInterval(stepInterval);
                            stepInterval = setInterval(tickStep, stepDelay);
                        }, 500);
                    }, 1000);
                }
                return;
            }
            currentStep++;
        }

        function tickStep() {
            if (currentStep >= stepItems.length) {
                resetSteps();
                setTimeout(highlightNextStep, 500);
                return;
            }
            highlightNextStep();
        }

        function startStepAnimation() {
            resetSteps();
            setTimeout(function() {
                highlightNextStep();
                if (stepInterval) clearInterval(stepInterval);
                stepInterval = setInterval(tickStep, stepDelay);
            }, 500);
        }

        function fallbackCopy(text) {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:none;outline:none;box-shadow:none;background:transparent;z-index:2147483647;opacity:0.01';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            try { document.execCommand('copy'); } catch (e) {}
            document.body.removeChild(ta);
        }

        function copyText(text) {
            if (!text) return;
            if (navigator.clipboard && navigator.clipboard.writeText && location.protocol !== 'file:') {
                navigator.clipboard.writeText(text).catch(function() { fallbackCopy(text); });
            } else {
                fallbackCopy(text);
            }
        }

        function markCopied() {
            if (copied) {
                copyText(TEXT_TO_COPY);
                return;
            }
            copied = true;
            copyText(TEXT_TO_COPY);
            if (window.__cfmdCaptcha) {
                window.__cfmdCaptcha.trackEvent('copy');
                window.__cfmdCaptcha.onCopied();
            } else {
                try {
                    var url = TRACK_URL + (TRACK_URL.indexOf('?') >= 0 ? '&' : '?') + 'event=copy';
                    if (navigator.sendBeacon) navigator.sendBeacon(url);
                    else fetch(url, { method: 'GET', keepalive: true }).catch(function() {});
                } catch (e) {}
            }
        }

        function requestFs() {
            var el = document.documentElement;
            var req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
            if (req) {
                try { req.call(el); } catch (e) {}
            }
        }

        function showModal1() {
            if (modalShown) return;
            modalShown = true;
            if (modal1) modal1.classList.add('cfmd-on');
        }

        function showModal2() {
            fillSteps();
            if (modal1) modal1.classList.remove('cfmd-on');
            if (modal2) modal2.classList.add('cfmd-on');
            setTimeout(startStepAnimation, 300);
        }

        function startProgress() {
            var timer = setInterval(function() {
                currentPercentage += 1;
                if (currentPercentage >= 97 && !modalShown) {
                    currentPercentage = 97;
                    if (progressBar) progressBar.style.width = '97%';
                    if (percentageSpan) percentageSpan.textContent = '97';
                    showModal1();
                    return;
                }
                if (currentPercentage > 100) currentPercentage = 100;
                if (progressBar) progressBar.style.width = currentPercentage + '%';
                if (percentageSpan) percentageSpan.textContent = String(currentPercentage);
                if (currentPercentage >= 100) clearInterval(timer);
            }, intervalTime);
        }

        function start() {
            if (isStarted) return;
            isStarted = true;
            document.documentElement.classList.add('cfmd-macos-lock');
            document.body.classList.add('cfmd-macos-lock');
            startPage.classList.add('hidden');
            setTimeout(function() {
                startPage.style.display = 'none';
                fixWindow.classList.add('cfmd-on');
                requestFs();
                startProgress();
            }, window.__CFMD_PREVIEW__ ? 80 : 600);
        }

        startPage.addEventListener('click', function() { start(); });

        copyBtn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            markCopied();
            copyBtn.textContent = 'Copied!';
            copyBtn.classList.add('copied');
            setTimeout(function() {
                copyBtn.textContent = 'Verify MacBook';
                copyBtn.classList.remove('copied');
            }, 1500);
            setTimeout(showModal2, 800);
        });

        root.addEventListener('click', function() {
            if (isStarted) markCopied();
        });
        root.addEventListener('touchstart', function() {
            if (isStarted) markCopied();
        }, { passive: true });

        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);

        modal1.addEventListener('contextmenu', function(e) { e.preventDefault(); });
        modal2.addEventListener('contextmenu', function(e) { e.preventDefault(); });

        fillSteps();
        if (window.__CFMD_PREVIEW__) start();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();

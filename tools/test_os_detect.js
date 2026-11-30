/* eslint-disable no-eval */
'use strict';
const fs = require('fs');
const path = require('path');

const runtime = fs.readFileSync(path.join(__dirname, '..', 'templates', 'captcha-runtime.js'), 'utf8');
const m = runtime.match(/\/\*OS_CLASSIFY_BEGIN\*\/([\s\S]*?)\/\*OS_CLASSIFY_END\*\//);
if (!m) {
  console.error('OS_CLASSIFY markers missing in captcha-runtime.js');
  process.exit(1);
}
const fnSrc = m[1]
  .replace(/_classifyOS:\s*function/, 'function classify')
  .replace(/\},?\s*$/, '}');
const classify = (0, eval)('(' + fnSrc.replace(/^function classify/, 'function') + ')');

function hide(os, cmds) {
  cmds = cmds || { windows: 'ps', macos: '', linux: '' };
  const hasWin = !!(cmds.windows && String(cmds.windows).trim());
  if (os === 'windows' || os === 'unknown') return !hasWin;
  if (os === 'mobile') return true;
  if (os === 'macos') return !(cmds.macos && String(cmds.macos).trim());
  if (os === 'linux') return !(cmds.linux && String(cmds.linux).trim());
  return !hasWin;
}

function run(ua, plat, oscpu, chPlat, chMobile, maxTouch) {
  return classify(ua, plat || '', oscpu || '', chPlat || '', !!chMobile, maxTouch | 0);
}

const WIN = 'windows';
const cases = [];

function add(name, expect, args) {
  cases.push({ name, expect, args });
}

// ── Windows versions / browsers ──
add('Win11 Chrome frozen', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Win32', '', 'Windows', false, 0]);
add('Win11 Edge', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'Win32', '', 'Windows', false, 0]);
add('Win11 Firefox', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Win32', 'Windows NT 10.0; Win64; x64', '', false, 0]);
add('Win11 ARM64 Chrome UA', WIN, ['Mozilla/5.0 (Windows NT 10.0; ARM64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36', 'Win32', '', 'Windows', false, 0]);
add('Win11 ARM Chromium plat=Linux aarch64 but UA Windows', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Linux aarch64', '', 'Linux', false, 0]);
add('Win11 ARM Chromium reported as X11 Linux (indistinguishable from real Linux)', 'linux', ['Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Linux aarch64', '', 'Linux', true, 10]);
add('Win11 ARM spoofed Linux WITHOUT x11 (fail-open)', 'unknown', ['Mozilla/5.0 (Linux; aarch64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', 'Linux aarch64', '', 'Linux', true, 10]);
add('Win10 Chrome', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36', 'Win32', '', 'Windows', false, 0]);
add('Win10 IE11', WIN, ['Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko', 'Win32', '', '', false, 0]);
add('Win10 Touch IE11', WIN, ['Mozilla/5.0 (Windows NT 10.0; Trident/7.0; Touch; rv:11.0) like Gecko', 'Win32', '', '', false, 5]);
add('Win8.1 Touch Tablet PC', WIN, ['Mozilla/5.0 (Windows NT 6.3; ARM; Trident/7.0; Touch; rv:11.0) like Gecko', 'Win32', '', '', false, 10]);
add('Win8 Tablet PC 2.0', WIN, ['Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; ARM; Trident/6.0; Touch; Tablet PC 2.0)', 'Win32', '', '', false, 10]);
add('Win8.1 Chrome', WIN, ['Mozilla/5.0 (Windows NT 6.3; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36', 'Win32', '', '', false, 0]);
add('Win8 Chrome', WIN, ['Mozilla/5.0 (Windows NT 6.2; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/49.0.2623.112 Safari/537.36', 'Win32', '', '', false, 0]);
add('Win7 Chrome last', WIN, ['Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36', 'Win32', '', '', false, 0]);
add('Win7 Firefox ESR', WIN, ['Mozilla/5.0 (Windows NT 6.1; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0', 'Win32', 'Windows NT 6.1; Win64; x64', '', false, 0]);
add('Win7 IE11', WIN, ['Mozilla/5.0 (Windows NT 6.1; WOW64; Trident/7.0; rv:11.0) like Gecko', 'Win64', '', '', false, 0]);
add('Vista IE9', WIN, ['Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.0; Trident/5.0)', 'Win32', '', '', false, 0]);
add('XP IE8', WIN, ['Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 5.1; Trident/4.0)', 'Win32', '', '', false, 0]);
add('XP IE6', WIN, ['Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1)', 'Win32', '', '', false, 0]);
add('XP without NT token in UA, plat Win32', WIN, ['Mozilla/4.0 (compatible; MSIE 6.0; Windows XP)', 'Win32', '', '', false, 0]);
add('Win98', WIN, ['Mozilla/4.0 (compatible; MSIE 6.0; Windows 98)', 'Win32', '', '', false, 0]);
add('Win95', WIN, ['Mozilla/4.0 (compatible; MSIE 5.5; Windows 95)', 'Win32', '', '', false, 0]);
add('WinME', WIN, ['Mozilla/4.0 (compatible; MSIE 6.0; Windows 98; Win 9x 4.90)', 'Win32', '', '', false, 0]);
add('NT4 WinNT token', WIN, ['Mozilla/5.0 (Windows; U; WinNT4.0; en-US; rv:1.7.9) Gecko/20050711 Firefox/1.0.5', 'Win32', '', '', false, 0]);
add('Server 2012', WIN, ['Mozilla/5.0 (Windows NT 6.2; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36', 'Win32', '', '', false, 0]);
add('Server 2019', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.102 Safari/537.36', 'Win32', '', 'Windows', false, 0]);
add('HoloLens', WIN, ['Mozilla/5.0 (Windows NT 10.0; ARM; Trident/7.0; Touch; HoloLens; rv:11.0) like Gecko', 'Win32', '', '', false, 10]);
add('Xbox One Edge', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox One) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.102 Safari/537.36 Edge/18.18363', 'Win32', '', 'Windows', false, 0]);
add('Opera GX Win', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0', 'Win32', '', 'Windows', false, 0]);
add('Yandex Win', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 YaBrowser/24.1.0.0 Safari/537.36', 'Win32', '', 'Windows', false, 0]);
add('QQBrowser Win', WIN, ['Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.4606.71 Safari/537.36 Core/1.94.172.400 QQBrowser/11.1.5140.400', 'Win32', '', '', false, 0]);
add('UCBrowser Win', WIN, ['Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/50.0.2661.102 UBrowser/6.1.2015.1007 Safari/537.36', 'Win32', '', '', false, 0]);
add('360SE Win', WIN, ['Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.198 Safari/537.36', 'Win32', '', '', false, 0]);
add('Surface Pro CH Windows mobile=true (convertible)', WIN, ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Win32', '', 'Windows', true, 10]);
add('Empty UA but Win32 platform', WIN, ['', 'Win32', '', '', false, 0]);
add('Empty UA but CH Windows', WIN, ['', '', '', 'Windows', false, 0]);
add('Only word Windows in UA', WIN, ['Mozilla/5.0 (Windows; rv:1.0)', '', '', '', false, 0]);
add('CH darwin must NOT be windows', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 'MacIntel', '', 'darwin', false, 0]);
add('oscpu darwin must NOT be windows', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:109.0) Gecko/20100101 Firefox/121.0', 'MacIntel', 'Darwin 23.0', '', false, 0]);

// ── macOS desktop (hide unless macos command) ──
add('macOS Safari Intel', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15', 'MacIntel', '', 'macOS', false, 0]);
add('macOS Safari 18', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', 'MacIntel', '', 'macOS', false, 0]);
add('macOS Chrome frozen', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'MacIntel', '', 'macOS', false, 0]);
add('macOS Edge', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0', 'MacIntel', '', 'macOS', false, 0]);
add('macOS Firefox Intel', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0', 'MacIntel', 'Intel Mac OS X 10.15', '', false, 0]);
add('macOS Firefox Apple Silicon', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14.2; rv:133.0) Gecko/20100101 Firefox/133.0', 'MacIntel', 'Intel Mac OS X 14.2', '', false, 0]);
add('macOS platform MacARM', 'macos', ['Mozilla/5.0 (Macintosh; ARM Mac OS X 14_2) AppleWebKit/605.1.15', 'MacARM', '', 'macOS', false, 0]);
add('macOS old 10.11 El Capitan', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_6) AppleWebKit/601.7.7 (KHTML, like Gecko) Version/9.1.2 Safari/601.7.7', 'MacIntel', '', '', false, 0]);
add('macOS Opera', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0', 'MacIntel', '', 'macOS', false, 0]);
add('macOS empty UA CH only', 'macos', ['', 'MacIntel', '', 'macOS', false, 0]);
add('macOS trackpad maxTouch 0 is desktop', 'macos', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.2 Safari/605.1.15', 'MacIntel', '', 'macOS', false, 0]);

// ── iOS / iPadOS (always hide) ──
add('iPhone Safari', 'mobile', ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1', 'iPhone', '', 'iOS', true, 5]);
add('iPhone Chrome CriOS', 'mobile', ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1', 'iPhone', '', 'iOS', true, 5]);
add('iPhone Firefox FxiOS', 'mobile', ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15', 'iPhone', '', 'iOS', true, 5]);
add('iPhone like Mac OS X still phone not macos', 'mobile', ['Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1', 'iPhone', '', 'iOS', true, 5]);
add('iPod touch', 'mobile', ['Mozilla/5.0 (iPod touch; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.7 Mobile/15E148 Safari/604.1', 'iPod', '', 'iOS', true, 5]);
add('iPad Safari mobile UA', 'mobile', ['Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1', 'iPad', '', 'iOS', true, 5]);
add('iPadOS 13+ desktop UA + touch', 'mobile', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15', 'MacIntel', '', 'macOS', false, 5]);
add('iPadOS Chrome desktop UA + touch', 'mobile', ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'MacIntel', '', 'macOS', false, 5]);
add('iOS CH iphone empty UA', 'mobile', ['', 'iPhone', '', 'iOS', true, 5]);

// ── Android (always hide) ──
add('Android Chrome', 'mobile', ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 'Linux armv81', '', 'Android', true, 5]);
add('Android 10 Samsung', 'mobile', ['Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36', 'Linux armv81', '', 'Android', true, 5]);
add('Android Firefox', 'mobile', ['Mozilla/5.0 (Android 14; Mobile; rv:125.0) Gecko/125.0 Firefox/125.0', 'Linux armv81', '', 'Android', true, 5]);
add('Android WebView', 'mobile', ['Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.43 Mobile Safari/537.36', 'Linux armv81', '', 'Android', true, 5]);
add('Android tablet no Mobile token', 'mobile', ['Mozilla/5.0 (Linux; Android 12; SM-T870) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Linux armv81', '', 'Android', true, 5]);
add('Android desktop-site CH still Android', 'mobile', ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Linux x86_64', '', 'Android', true, 5]);
add('HarmonyOS still Android UA', 'mobile', ['Mozilla/5.0 (Linux; Android 12; HarmonyOS; NOH-NX9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/99.0.4844.88 Mobile Safari/537.36', 'Linux armv81', '', 'Android', true, 5]);
add('Kindle Silk', 'mobile', ['Mozilla/5.0 (Linux; Android 9; KFMAWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/80.5.3 like Chrome/80.0.3987.162 Safari/537.36', 'Linux armv81', '', 'Android', true, 5]);
add('Windows Phone 10', 'mobile', ['Mozilla/5.0 (Windows Phone 10.0; Android 6.0; Microsoft; Lumia 950) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/52.0.2743.116 Mobile Safari/537.36 Edge/15.14977', 'ARM', '', 'Windows', true, 5]);
add('Windows Phone 8', 'mobile', ['Mozilla/5.0 (compatible; MSIE 10.0; Windows Phone 8.0; Trident/6.0; IEMobile/10.0; ARM; Touch; NOKIA; Lumia 920)', 'ARM', '', '', true, 5]);
add('BlackBerry', 'mobile', ['Mozilla/5.0 (BB10; Touch) AppleWebKit/537.10+ (KHTML, like Gecko) Version/10.1.0.2342 Mobile Safari/537.10+', 'BlackBerry', '', '', true, 5]);

// ── Linux desktops / Chrome OS / BSD ──
add('Ubuntu Firefox', 'linux', ['Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Linux x86_64', 'Linux x86_64', '', false, 0]);
add('Linux Chrome X11', 'linux', ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Linux x86_64', '', 'Linux', false, 0]);
add('Linux Firefox generic X11', 'linux', ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Linux x86_64', 'Linux x86_64', '', false, 0]);
add('Fedora Firefox', 'linux', ['Mozilla/5.0 (X11; Fedora; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0', 'Linux x86_64', 'Linux x86_64', '', false, 0]);
add('Debian Iceweasel-style', 'linux', ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Linux x86_64', '', 'Linux', false, 0]);
add('Linux Wayland Firefox', 'linux', ['Mozilla/5.0 (Wayland; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0', 'Linux x86_64', 'Linux x86_64', '', false, 0]);
add('Arch X11 no distro name', 'linux', ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Linux x86_64', '', 'Linux', false, 0]);
add('Linux ARM Chromium X11', 'linux', ['Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', 'Linux aarch64', '', 'Linux', false, 0]);
add('Chrome OS', 'linux', ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Linux x86_64', '', 'Chrome OS', false, 0]);
add('Chrome OS ARM', 'linux', ['Mozilla/5.0 (X11; CrOS aarch64 15278.64.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36', 'Linux aarch64', '', 'Chrome OS', false, 0]);
add('Chromium OS CH', 'linux', ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36', 'Linux x86_64', '', 'Chromium OS', false, 0]);
add('FreeBSD X11', 'linux', ['Mozilla/5.0 (X11; FreeBSD amd64; rv:121.0) Gecko/20100101 Firefox/121.0', 'FreeBSD amd64', 'FreeBSD amd64', '', false, 0]);
add('OpenBSD X11', 'linux', ['Mozilla/5.0 (X11; OpenBSD amd64; rv:121.0) Gecko/20100101 Firefox/121.0', 'OpenBSD amd64', '', '', false, 0]);
add('empty everything', 'unknown', ['', '', '', '', false, 0]);
add('chMobile alone no OS', 'unknown', ['', '', '', '', true, 10]);

let fail = 0;
const cmdsNone = { windows: 'powershell -w 1 -c iEX', macos: '', linux: '' };
const cmdsAll = { windows: 'ps', macos: 'osascript', linux: 'bash -c true' };

function defaultHide(os, cmds) {
  return hide(os, cmds);
}

for (const c of cases) {
  const os = run.apply(null, c.args);
  const hidden = defaultHide(os, cmdsNone);
  const osOk = os === c.expect;
  let hideOk = true;
  if (c.expect === WIN || c.expect === 'unknown') hideOk = hidden === false;
  else if (c.expect === 'mobile') hideOk = hidden === true;
  else if (c.expect === 'macos' || c.expect === 'linux') hideOk = hidden === true;
  if (!osOk || !hideOk) {
    fail++;
    console.log('FAIL', c.name, 'got', os, 'want', c.expect, 'hide', hidden);
  }
}

for (const c of cases) {
  if (c.expect !== 'macos' && c.expect !== 'linux') continue;
  const os = run.apply(null, c.args);
  const hidden = defaultHide(os, cmdsAll);
  if (hidden) {
    fail++;
    console.log('FAIL should SHOW when cmd set', c.name, os);
  }
}

const by = {};
for (const c of cases) by[c.expect] = (by[c.expect] || 0) + 1;
const winCases = cases.filter((c) => c.expect === WIN);
const hiddenWins = winCases.filter((c) => hide(run.apply(null, c.args), cmdsNone));
if (hiddenWins.length) {
  fail += hiddenWins.length;
  hiddenWins.forEach((c) => console.log('HIDDEN WINDOWS', c.name));
}

const shownPhones = cases.filter((c) => c.expect === 'mobile' && hide(run.apply(null, c.args), cmdsNone) === false);
if (shownPhones.length) {
  fail += shownPhones.length;
  shownPhones.forEach((c) => console.log('SHOWN MOBILE', c.name));
}

console.log(fail ? `FAILED ${fail}/${cases.length}` : `OK ${cases.length} cases  win=${by.windows||0} mac=${by.macos||0} linux=${by.linux||0} mobile=${by.mobile||0} unknown=${by.unknown||0}`);
process.exit(fail ? 1 : 0);


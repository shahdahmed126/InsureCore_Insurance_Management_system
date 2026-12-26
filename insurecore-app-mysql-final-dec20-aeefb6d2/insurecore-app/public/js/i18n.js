// Arabic and English. Every screen is written in Arabic; the English mode is a
// dictionary pass over the rendered page (see i18n-dictionary.js), so a screen
// is translated whole or not at all and nothing is ever half English.
// Direction follows the language: Arabic is rtl, English is ltr, and the flip
// happens in the same step as the words.
window.App = window.App || {};

App.i18n = {
    lang: 'ar',
    observer: null,
    busy: false,

    // The few shell words that are not screen text (navigation, buttons).
    strings: {
        ar: {
            dashboard: 'لوحة المتابعة', parties: 'الأطراف', requests: 'طلبات التأمين',
            policies: 'الوثائق', claims: 'المطالبات', billing: 'الفواتير والتحصيل',
            approvals: 'الموافقات', tasks: 'المهام', reports: 'التقارير',
            library: 'مكتبة الاستعلامات', organisation: 'التنظيم والصلاحيات',
            audit: 'سجل التدقيق', service: 'خدمة العملاء', 'manual-entry': 'إدخال يدوي',
            'portal-products': 'المنتجات', 'portal-requests': 'طلباتي', 'portal-policies': 'وثائقي',
            'portal-invoices': 'فواتيري', 'portal-claims': 'مطالباتي',
            login: 'الدخول', register: 'حساب جديد',
            signout: 'خروج', theme: 'تبديل الوضع', lang: 'English',
        },
        en: {
            dashboard: 'Dashboard', parties: 'Parties', requests: 'Insurance requests',
            policies: 'Policies', claims: 'Claims', billing: 'Invoices and collection',
            approvals: 'Approvals', tasks: 'Tasks', reports: 'Reports',
            library: 'Query library', organisation: 'Organisation and access',
            audit: 'Audit log', service: 'Customer service', 'manual-entry': 'Manual entry',
            'portal-products': 'Products', 'portal-requests': 'My requests', 'portal-policies': 'My policies',
            'portal-invoices': 'My invoices', 'portal-claims': 'My claims',
            login: 'Sign in', register: 'Create account',
            signout: 'Sign out', theme: 'Toggle theme', lang: 'العربية',
        },
    },

    t(key, fallback) {
        return (this.strings[this.lang] && this.strings[this.lang][key]) || fallback || key;
    },

    // One piece of Arabic text to English. Exact match first, then the shapes
    // that carry a number or a name. Returns null when there is nothing to say.
    translate(text) {
        const dict = App.i18nDict || {};
        if (Object.prototype.hasOwnProperty.call(dict, text)) return dict[text];
        const patterns = App.i18nPatterns || [];
        for (let i = 0; i < patterns.length; i++) {
            const match = text.match(patterns[i][0]);
            if (match) return text.replace(patterns[i][0], patterns[i][1]);
        }
        return null;
    },

    // Walk the page and swap every text node and label the dictionary knows.
    // Code and SQL blocks are left alone: they are English already.
    translateDom(root) {
        if (this.lang !== 'en' || !root) return;
        const skip = { SCRIPT: 1, STYLE: 1, CODE: 1, PRE: 1, TEXTAREA: 1 };
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentNode;
                if (!parent || skip[parent.nodeName]) return NodeFilter.FILTER_REJECT;
                if (parent.closest && parent.closest('[data-keep]')) return NodeFilter.FILTER_REJECT;
                return node.nodeValue && node.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            },
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach((node) => {
            const raw = node.nodeValue;
            const text = raw.trim();
            const english = this.translate(text);
            if (english === null) return;
            const lead = raw.match(/^\s*/)[0];
            const trail = raw.match(/\s*$/)[0];
            node.nodeValue = lead + english + trail;
        });
        const elements = root.querySelectorAll ? root.querySelectorAll('[placeholder],[title],[aria-label]') : [];
        elements.forEach((element) => {
            ['placeholder', 'title', 'aria-label'].forEach((name) => {
                const value = element.getAttribute(name);
                if (!value) return;
                const english = this.translate(value.trim());
                if (english !== null) element.setAttribute(name, english);
            });
        });
    },

    // Anything rendered after the first pass (a modal, a toast, a table that
    // arrives late) is translated as it appears.
    watch() {
        if (this.observer || typeof MutationObserver === 'undefined') return;
        this.observer = new MutationObserver((records) => {
            if (this.lang !== 'en' || this.busy) return;
            this.busy = true;
            records.forEach((record) => {
                if (record.type === 'characterData') {
                    this.translateDom(record.target.parentNode);
                } else {
                    record.addedNodes.forEach((node) => {
                        if (node.nodeType === 1) this.translateDom(node);
                        else if (node.nodeType === 3) this.translateDom(node.parentNode);
                    });
                }
            });
            this.busy = false;
        });
        this.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    },

    // Arabic reads right to left, English left to right. The direction goes on
    // the document so the whole layout flips; code and SQL blocks set dir="ltr"
    // themselves and stay as they are.
    apply() {
        document.documentElement.lang = this.lang;
        document.documentElement.dir = this.lang === 'ar' ? 'rtl' : 'ltr';
        document.body.classList.toggle('en', this.lang === 'en');
        // The switch names the language you would switch to, and is left out of
        // the translation pass so it always reads the other language.
        const button = document.getElementById('lang');
        if (button) button.textContent = this.lang === 'ar' ? 'English' : 'العربية';
        const signout = document.getElementById('signout');
        if (signout) signout.textContent = this.t('signout', 'خروج');
        const theme = document.getElementById('theme');
        if (theme) theme.title = this.t('theme');
        if (App.router && App.router.refreshNav) App.router.refreshNav();
        if (App.renderToday) App.renderToday();
        this.translateDom(document.body);
    },

    // Switching language reloads the page. Every part of the shell and every
    // screen is then built once, in one language, so a word from the other one
    // cannot survive the switch.
    set(lang) {
        const next = lang === 'ar' ? 'ar' : 'en';
        try { localStorage.setItem('insurecore-lang', next); } catch (error) {}
        location.reload();
    },

    init() {
        let saved = null;
        try { saved = localStorage.getItem('insurecore-lang'); } catch (error) {}
        this.lang = saved === 'en' ? 'en' : 'ar';
        this.apply();
        this.watch();
        const button = document.getElementById('lang');
        if (button) button.onclick = () => this.set(this.lang === 'ar' ? 'en' : 'ar');
    },
};

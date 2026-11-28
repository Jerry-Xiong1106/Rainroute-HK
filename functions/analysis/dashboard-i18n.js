(() => {
    'use strict';

    const english = window.rainrouteEnglish;
    const storageKey = 'rainroute-language';
    let language = 'zh-Hans';
    try {
        if (localStorage.getItem(storageKey) === 'en') language = 'en';
    } catch {
        // A standalone preview can run with storage disabled.
    }

    function t(message, ...values) {
        const template = language === 'en' && Object.hasOwn(english, message) ? english[message] : message;
        return template.replace(/\{(\d+)\}/g, (_, index) => String(values[index]));
    }

    function monthName(yearMonth) {
        const [year, month] = yearMonth.split('-');
        if (language !== 'en') return year + ' 年 ' + Number(month) + ' 月';
        return new Intl.DateTimeFormat('en-HK', {year: 'numeric', month: 'long', timeZone: 'UTC'})
            .format(new Date(yearMonth + '-01T00:00:00Z'));
    }

    // Record the original HTML labels before the dashboard starts rendering data.
    const staticLabels = [];
    const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.nodeValue.trim();
        if (Object.hasOwn(english, text) && !node.parentElement.closest('script, style')) {
            const original = node.nodeValue;
            staticLabels.push(() => { node.nodeValue = original.replace(text, () => t(text)); });
        }
    }
    for (const node of document.querySelectorAll('[aria-label], meta[name="description"]')) {
        const attr = node.hasAttribute('aria-label') ? 'aria-label' : 'content';
        const original = node.getAttribute(attr);
        staticLabels.push(() => node.setAttribute(attr, t(original)));
    }

    const button = document.getElementById('language-switch');
    function apply() {
        document.documentElement.lang = language;
        staticLabels.forEach(update => update());
        button.lang = language === 'en' ? 'zh-Hans' : 'en';
        button.textContent = language === 'en' ? '简体中文' : 'English';
        button.title = language === 'en' ? '切换到简体中文' : 'Switch to English';
    }
    button.addEventListener('click', () => {
        language = language === 'en' ? 'zh-Hans' : 'en';
        try {
            localStorage.setItem(storageKey, language);
        } catch {
            // Keep the in-page selection when storage is unavailable.
        }
        apply();
        window.dispatchEvent(new Event('rainroute:language'));
    });
    window.rainrouteI18n = {t, monthName};
    apply();
})();

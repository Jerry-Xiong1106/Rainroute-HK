(() => {
    'use strict';

    // Keep direct links to saved observation ranges usable on their own.
    const query = new URLSearchParams(location.search);
    if (query.has('from') || query.has('to')) return;

    const entry = document.getElementById('entry-screen');
    const app = document.getElementById('dashboard-shell');
    const button = document.getElementById('enter-dashboard');
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const stopMap = window.rainrouteEntryMap.create({
        entry, reduced: reduceMotion, atlas: window.rainrouteEntryAtlas,
        terrain: document.getElementById('entry-terrain'),
        staticCanvas: document.getElementById('entry-roads'),
        flowCanvas: document.getElementById('entry-flow')
    });

    document.body.classList.add('entry-open');
    app.inert = true;
    entry.hidden = false;
    button.focus({preventScroll: true});

    button.addEventListener('click', async () => {
        entry.inert = true;
        stopMap();
        window.scrollTo(0, 0);

        if (!reduceMotion.matches && entry.animate) {
            const options = {duration: 660, easing: 'ease-in-out', fill: 'both'};
            const outgoing = entry.animate([{opacity: 1}, {opacity: 0}], options);
            const incoming = app.animate([{opacity: 0}, {opacity: 1}], options);
            await Promise.allSettled([outgoing.finished, incoming.finished]);
            entry.hidden = true;
            document.body.classList.remove('entry-open');
            outgoing.cancel();
            incoming.cancel();
        } else {
            entry.hidden = true;
            document.body.classList.remove('entry-open');
        }
        app.inert = false;
        const title = app.querySelector('h1');
        title.tabIndex = -1;
        title.focus({preventScroll: true});
    }, {once: true});
})();

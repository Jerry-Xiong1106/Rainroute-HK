'use strict';

const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = file => readFileSync(join(__dirname, file), 'utf8');
const inline = data => JSON.stringify(data).replace(/</g, '\\u003c');

function savedHistory() {
    try {
        const result = JSON.parse(readFileSync(process.env.RAINROUTE_HISTORY_FILE || '/data/rainroute-history.json', 'utf8'));
        return result?.schemaVersion === 1 && Array.isArray(result.days) && result.days.length &&
            Array.isArray(result.weeks) && Array.isArray(result.profiles) && Array.isArray(result.cases) ? result : null;
    } catch (error) {
        if (error.code !== 'ENOENT') console.warn('RainRoute history could not be read:', error.message);
        return null;
    }
}

function dashboardPage(sample = null, history = sample ? null : savedHistory()) {
    const coast = readFileSync(join(__dirname, 'hk-coast.png')).toString('base64');
    return read('dashboard.html')
        .replace('/* RAINROUTE_STYLES */', () => read('dashboard.css'))
        .replace('/* RAINROUTE_ANALYTICS */', () => read('analyze.js'))
        .replace('/* RAINROUTE_SAMPLE */', () => `window.rainrouteSample = ${inline(sample)}; window.rainrouteHistory = ${inline(history)}; window.rainrouteCoast = 'data:image/png;base64,${coast}';`)
        .replace('/* RAINROUTE_VISUALS */', () => read('visuals.js'))
        .replace('/* RAINROUTE_UI */', () => read('dashboard-client.js'))
        .replace('/* RAINROUTE_HISTORY_UI */', () => read('history-client.js'));
}

module.exports = {dashboardPage};

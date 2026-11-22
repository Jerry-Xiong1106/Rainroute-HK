'use strict';

const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = file => readFileSync(join(__dirname, file), 'utf8');

function dashboardPage(sample = null) {
    const data = JSON.stringify(sample).replace(/</g, '\\u003c');
    return read('dashboard.html')
        .replace('/* RAINROUTE_STYLES */', () => read('dashboard.css'))
        .replace('/* RAINROUTE_ANALYTICS */', () => read('analyze.js'))
        .replace('/* RAINROUTE_SAMPLE */', () => `window.rainrouteSample = ${data};`)
        .replace('/* RAINROUTE_UI */', () => read('dashboard-client.js'));
}

module.exports = {dashboardPage};

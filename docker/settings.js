'use strict';

const intake = require('/opt/rainroute/functions/ingestion/normalize');
const access = require('/opt/rainroute/functions/operations/access');
const store = require('/opt/rainroute/functions/ingestion/store');
const analytics = require('/opt/rainroute/functions/analysis/analyze');
const dashboard = require('/opt/rainroute/functions/analysis/dashboard');

module.exports = {
    uiPort: 1880,
    httpRequestTimeout: 20000,
    functionGlobalContext: {rainroute: {...intake, ...store, ...access, ...analytics, ...dashboard}},
    editorTheme: {projects: {enabled: false}}
};

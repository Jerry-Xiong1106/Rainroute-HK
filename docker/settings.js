'use strict';

const intake = require('/opt/rainroute/functions/ingestion/normalize');
const access = require('/opt/rainroute/functions/operations/access');
const store = require('/opt/rainroute/functions/ingestion/store');
const analytics = require('/opt/rainroute/functions/analysis/analyze');

module.exports = {
    uiPort: 1880,
    httpRequestTimeout: 20000,
    functionGlobalContext: {rainroute: {...intake, ...store, ...access, ...analytics}},
    editorTheme: {projects: {enabled: false}}
};

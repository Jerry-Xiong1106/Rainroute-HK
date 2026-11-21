'use strict';

const intake = require('/opt/rainroute/functions/ingestion/normalize');
const store = require('/opt/rainroute/functions/ingestion/store');

module.exports = {
    uiPort: 1880,
    httpRequestTimeout: 20000,
    functionGlobalContext: {rainroute: {...intake, ...store}},
    editorTheme: {projects: {enabled: false}}
};

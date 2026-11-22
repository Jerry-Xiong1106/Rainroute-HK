'use strict';

const {readFileSync, writeFileSync} = require('node:fs');
const {join} = require('node:path');
const {dashboardPage} = require('../functions/analysis/dashboard');
const root = join(__dirname, '..');
const sample = JSON.parse(readFileSync(join(root, 'samples', 'api-observations.json'), 'utf8'));
const output = process.argv[2] || join(root, 'demo', 'index.html');
writeFileSync(output, dashboardPage({...sample, mode: 'sample'}), 'utf8');
console.log('Wrote sample dashboard to ' + output);

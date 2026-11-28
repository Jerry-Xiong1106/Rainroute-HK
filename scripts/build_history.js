'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {buildHistory} = require('../functions/analysis/history');
const {values} = parseArgs({options: Object.fromEntries(
    ['observations', 'label', 'out', 'cases'].map(key => [key, {type: 'string'}])
)});
if (!values.observations || !values.label || !values.out) {
    throw new Error('Use --observations FILE --label LABEL --out FILE [--cases CASE_CONFIG].');
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const cases = values.cases ? read(values.cases).map(item => ({...item, observations: read(item.file)})) : [];
const data = buildHistory(read(values.observations), values.label, cases);
fs.mkdirSync(path.dirname(values.out), {recursive: true});
const temporary = values.out + '.tmp-' + process.pid;
try {
    fs.writeFileSync(temporary, JSON.stringify(data) + '\n', {flag: 'wx'});
    fs.renameSync(temporary, values.out);
} finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
}
console.log('Wrote ' + data.days.length + ' days and ' + data.weeks.length + ' calendar weeks to ' + values.out);

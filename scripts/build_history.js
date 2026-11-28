'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {parseArgs} = require('node:util');
const {buildHistory} = require('../functions/analysis/history');
const {values} = parseArgs({options: {
    observations: {type: 'string'}, label: {type: 'string'}, out: {type: 'string'}, cases: {type: 'string'},
    'additional-observations': {type: 'string', multiple: true}
}});
if (!values.observations || !values.label || !values.out) {
    throw new Error('Use --observations FILE --label LABEL --out FILE [--cases CASE_CONFIG] [--additional-observations FILE].');
}
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const cases = values.cases ? read(values.cases).map(item => ({...item, observations: read(item.file)})) : [];
const data = buildHistory(read(values.observations), values.label, cases);
if (values['additional-observations']?.length) {
    data.datasets = values['additional-observations'].map(file => {
        const input = read(file);
        return buildHistory(input, input.historyLabel || path.basename(file), []);
    });
    const months = [data, ...data.datasets].map(dataset => dataset.days[0].day.slice(0, 7));
    if (new Set(months).size !== months.length) throw new Error('Multiple history datasets start in the same month.');
    const days = [data, ...data.datasets].flatMap(dataset => dataset.days.map(item => item.day));
    if (new Set(days).size !== days.length) throw new Error('History datasets must not contain the same date.');
}
fs.mkdirSync(path.dirname(values.out), {recursive: true});
const temporary = values.out + '.tmp-' + process.pid;
try {
    fs.writeFileSync(temporary, JSON.stringify(data) + '\n', {flag: 'wx'});
    fs.renameSync(temporary, values.out);
} finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
}
const published = [data, ...(data.datasets ?? [])];
console.log('Wrote ' + published.map(dataset => dataset.days[0].day.slice(0, 7) + ' (' +
    dataset.days.length + ' days)').join(', ') + ' to ' + values.out);

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const sample = require('../samples/acceptance-2026-11-22.json');

// A corridor-filtered API response must keep its own profile and time range.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rainroute-history-'));
try {
    const profile = sample.profiles.find(row => row.corridorId === 'C5');
    const traffic = sample.traffic.filter(row => row.corridorId === profile.corridorId);
    const input = path.join(dir, 'observations.json');
    const output = path.join(dir, 'summary.json');
    fs.writeFileSync(input, JSON.stringify({...sample, profiles: [profile], traffic,
        weather: sample.weather.filter(row => row.district === profile.district)}));
    const run = (...args) => spawnSync(process.execPath, [
        path.join(__dirname, 'summarize_history.js'), '--observations', input,
        '--out', output, '--label', 'Acceptance check', ...args
    ], {encoding: 'utf8'});
    const success = run();
    assert.equal(success.status, 0, success.stderr);
    const summary = JSON.parse(fs.readFileSync(output, 'utf8'));
    const all = summary.coverage.filter(row => row.period === 'all');
    assert.deepEqual(all.map(row => row.corridorId), ['C5']);
    assert.equal(all[0].validRows, 2);
    assert.equal(all[0].expectedRows, 3);
    assert.equal(summary.common.all.commonSlots, 1);
    assert.equal(summary.replay[0].slots.length, 0);
    const wider = run('--from', '2026-11-01T00:00:00+08:00');
    assert.notEqual(wider.status, 0);
    assert.match(wider.stderr, /exceed the coverage interval/);
} finally {
    fs.rmSync(dir, {recursive: true, force: true});
}
console.log('Verified corridor selection, coverage and requested export bounds.');

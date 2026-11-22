'use strict';

const assert = require('node:assert/strict');
const {analyze, compare, period, expectedWindows} = require('../functions/analysis/analyze');
const sample = require('../samples/api-observations.json');
const stamp = value => new Date('2026-11-23T' + value + '+08:00').valueOf();

for (const [clock, category] of [
    ['07:29:59', 'off'], ['07:30:00', 'am'], ['09:30:00', 'off'],
    ['17:30:00', 'pm'], ['19:30:00', 'off']
]) assert.equal(period(stamp(clock)), category);
assert.equal(period(Date.parse('2026-11-22T08:00+08:00')), 'weekend');
assert.equal(expectedWindows(new Date(stamp('07:29:30')), new Date(stamp('07:30:31')), 'all'), 3);
assert.equal(expectedWindows(new Date(stamp('07:29:30')), new Date(stamp('07:30:31')), 'am'), 1);

const [a, b] = sample.profiles;
const row = (profile, observedAt, speedKmh, speedVehicleCount, quality = 'valid') => ({
    corridorId: profile.corridorId, direction: profile.direction, linkId: profile.detectorId,
    observedAt: new Date(stamp(observedAt)), fetchedAt: new Date(stamp(observedAt) + 300000), speedKmh, speedVehicleCount, quality
});
const rainRow = (profile, windowEnd, mm) => ({
    district: profile.district, windowEnd: new Date(stamp(windowEnd)),
    windowStart: new Date(stamp(windowEnd) - 3600000), rainMaxMm: mm, quality: 'valid'
});
const input = {...sample, profiles: [a, b], from: new Date(stamp('07:00:00')), to: new Date(stamp('10:00:00')),
    traffic: [
        row(a, '07:30:30', 50, 2), row(a, '07:31:00', 80, 1),
        row(a, '07:31:30', null, 0, 'no_vehicles'), row(a, '07:32:00', 5, 1, 'partial'),
        row(a, '08:30:30', 45, 2), row(b, '07:30:30', 35, 4), row(b, '08:00:30', 15, 2)
    ],
    weather: [rainRow(a, '07:30:00', 0), rainRow(a, '08:40:00', 15), rainRow(b, '07:30:00', 2)]};
const result = analyze(input);
const [left, right] = result.corridors;
assert.equal(left.slots[0].speedKmh, 60);
assert.equal(left.slots[0].validCount, 2);
assert.equal(left.slots[0].expectedCount, 30);
assert.equal(left.slots[0].observedCount, 4);
assert.equal(left.slots[0].rainClass, 'dry');
assert.equal(left.slots[0].rain.mm, 0);
assert.equal(left.slots[1].rain, null);
assert.equal(right.slots[0].rainClass, 'wet');
assert.equal(compare(result.corridors, 'am').commonCount, 1);
assert.equal(compare(result.corridors, 'am').rows[0].overall.count, 2);
assert.equal(compare(result.corridors, 'pm').commonCount, 0);
assert.equal(analyze({...sample, traffic: [], status: 'empty'}).corridors[0].audit, null);

const boundary = analyze({...input, profiles: [a],
    traffic: [row(a, '08:30:00', 54, 2)],
    weather: [rainRow(a, '07:30:00', 0), {...rainRow(a, '08:30:00', null), quality: 'missing'}]});
assert.equal(boundary.corridors[0].slots[0].rainClass, 'unmatched');
assert.equal(boundary.corridors[0].slots[0].rain, null);

const suspect = {...row(a, '07:32:00', 90, 2), fetchedAt: new Date(stamp('07:31:00'))};
const checkTime = traffic => analyze({...input, profiles: [a], traffic}).corridors[0];
assert.equal(checkTime([suspect]).slots[0].validCount, 0);
assert.equal(checkTime([suspect]).latest.quality, 'timestamp_unverified');
assert.equal(checkTime([suspect]).latest.speedKmh, null);
assert.equal(checkTime([{...suspect, timestampQc: 'confirmed_by_official_archive'}]).slots[0].validCount, 1);

const observed = analyze(sample);
assert.deepEqual(observed.corridors.map(item => item.profile.corridorId), ['C1', 'C2', 'C3', 'C4', 'C5']);
for (const {audit, profile} of observed.corridors) {
    assert.ok(audit, profile.corridorId + ' has no auditable sample');
    assert.ok(sample.traffic.some(row => row.linkId === audit.linkId &&
        Date.parse(row.observedAt) === Date.parse(audit.observedAt) && row.speedKmh === audit.speedKmh));
}
console.log('Validated weighted speed, missing data, rain matching, Hong Kong peak boundaries, common coverage and five original sample points.');

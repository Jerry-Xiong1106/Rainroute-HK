'use strict';

const assert = require('node:assert/strict');
const {buildHistory} = require('../functions/analysis/history');
const {dashboardPage} = require('../functions/analysis/dashboard');
const profiles = require('../config/corridors.json');
const stamp = (day, clock) => '2026-11-' + day + 'T' + clock + '+08:00';
const rows = (day, clock, speed, roads = profiles) => roads.map(p => ({
    corridorId: p.corridorId, linkId: p.linkIds[0], direction: p.direction, quality: 'valid',
    speedKmh: speed, speedVehicleCount: 1, observedAt: stamp(day, clock), fetchedAt: stamp(day, clock)
}));
const rain = (day, mm) => ({
    district: profiles[0].district, quality: 'valid', rainMaxMm: mm,
    windowStart: stamp(day, '06:30:00'), windowEnd: stamp(day, '07:30:00')
});
const input = {
    from: stamp('01', '00:00:00'), to: stamp('09', '00:00:00'), profiles,
    traffic: [
        ...rows('01', '00:00:00', 90), ...rows('02', '07:30:30', 60),
        ...rows('03', '07:30:30', 30, profiles.slice(0, 4)), ...rows('07', '07:30:30', 20, [profiles[0]]),
        ...rows('09', '00:00:00', 24, [profiles[0]])
    ],
    weather: [rain('02', 0), rain('03', 4), rain('07', 4)]
};
const replay = {
    label: '核对案例', source: '测试样例', corridorId: 'C1', pointTime: stamp('03', '07:30:30'),
    observations: {...input, from: stamp('03', '07:30:00'), to: stamp('03', '09:30:00')}
};
const history = buildHistory(input, '11 月测试', [replay]);
assert.equal(history.weeks.length, 2);
assert.equal(history.weeks[0].complete, false);
assert.deepEqual(history.weeks[0].days, ['2026-11-01']);
assert.equal(history.weeks[0].start, '2026-11-01');
assert.equal(history.days[0].periods.all.common, 0);
assert.equal(history.days[0].periods.am.expected, 0);
const week = history.weeks[1];
assert.equal(week.days.length, 7);
assert.equal(week.days.at(-1), '2026-11-08');
assert.equal(week.periods.all.expected, 672);
assert.equal(week.periods.am.expected, 40);
assert.equal(week.periods.weekend.expected, 192);
assert.equal(week.periods.weekend.rows[0].slots, 2);
assert.equal(history.days.at(-1).periods.weekend.rows[0].speedKmh, 24);
assert.equal(week.periods.all.common, 1);
for (const row of week.periods.all.rows) assert.equal(row.commonSpeedKmh, 60);
const road = week.periods.all.rows[0];
assert.deepEqual(road.composition, {wet: 2, dry: 1, mixed: 0, unmatched: 1});
assert.equal(road.comparison.wet.slots, 1);
assert.equal(road.comparison.wet.speedKmh, 30);
assert.equal(road.comparison.dry.speedKmh, 60);
assert.equal(road.comparison.wetDates, 1);
assert.equal(road.comparison.wetWindows, 1);
assert.equal(history.cases[0].audit.rain.mm, 4);
assert.match(dashboardPage(null, history), /window\.rainrouteHistory = \{"schemaVersion":1/);
const holidayWeek = buildHistory({...input, publicHolidays: ['2026-11-02']}, 'Holiday check').weeks[1];
assert.equal(holidayWeek.periods.all.expected, 672);
assert.equal(holidayWeek.periods.am.expected, 32);
assert.equal(holidayWeek.periods.am.common, 0);
assert.equal(holidayWeek.periods.all.rows[0].comparison.matchedClocks, 0);
console.log('Verified Monday–Sunday groups, five-road intersections, rain matching and archived replay.');

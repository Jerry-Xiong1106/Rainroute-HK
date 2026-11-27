'use strict';

const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {parseArgs} = require('node:util');
const {analyze, compare, expectedWindows} = require('../functions/analysis/analyze');
const configuredProfiles = require('../config/corridors.json');

const MINUTE = 60_000;
const SLOT = 15 * MINUTE;
const HKT = 8 * 60 * MINUTE;
const DAY = 24 * 60 * MINUTE;
const REPLAY_FROM = Date.parse('2026-11-18T17:30:00+08:00');
const REPLAY_TO = Date.parse('2026-11-18T19:30:00+08:00');

function readExport(file, inputs) {
    const bytes = fs.readFileSync(file);
    inputs.push({file: require('node:path').basename(file), sha256: createHash('sha256').update(bytes).digest('hex')});
    return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''), (_, value) => {
        if (value && typeof value === 'object' && '$date' in value) {
            return value.$date.$numberLong != null ? Number(value.$date.$numberLong) : value.$date;
        }
        return value;
    });
}

const localTime = stamp => new Date(Date.parse(stamp) + HKT).toISOString();

function stats(slots, wetWindowEnds) {
    const valid = slots.filter(slot => slot.speedKmh != null);
    const windows = new Set(valid.flatMap(slot => slot.rainWindows));
    const weight = valid.reduce((sum, slot) => sum + slot.speedWeight, 0);
    return {
        observedSlots: slots.length,
        validSlots: valid.length,
        observedRows: slots.reduce((sum, slot) => sum + slot.observedCount, 0),
        validRows: valid.reduce((sum, slot) => sum + slot.validCount, 0),
        dates: new Set(valid.map(slot => localTime(slot.start).slice(0, 10))).size,
        speedWeight: weight,
        speedKmh: weight ? valid.reduce((sum, slot) => sum + slot.speedWeight * slot.speedKmh, 0) / weight : null,
        matchedRainWindows: windows.size,
        wetRainWindows: Array.from(windows).filter(end => wetWindowEnds.has(end)).length
    };
}

function clockComparison(slots, wetWindowEnds) {
    const clocks = new Map();
    for (const slot of slots) {
        if (slot.rainClass !== 'wet' && slot.rainClass !== 'dry') continue;
        const clock = localTime(slot.start).slice(11, 16);
        if (!clocks.has(clock)) clocks.set(clock, {wet: [], dry: []});
        clocks.get(clock)[slot.rainClass].push(slot);
    }
    return Array.from(clocks, ([clock, groups]) => {
        const wet = stats(groups.wet, wetWindowEnds);
        const dry = stats(groups.dry, wetWindowEnds);
        return {clock, wet, dry, differenceKmh: wet.validSlots && dry.validSlots ? wet.speedKmh - dry.speedKmh : null};
    }).sort((a, b) => a.clock.localeCompare(b.clock));
}

function buildSummary(input, inputs, label) {
    const profiles = input.profiles ?? configuredProfiles;
    const from = Date.parse(input.from);
    const to = Date.parse(input.to);
    if (!(from < to) || ![input.from, input.to].every(value => /(?:Z|[+-]\d{2}:\d{2})$/.test(value))) {
        throw new Error('Supply increasing --from and --to timestamps with explicit offsets.');
    }
    if (!Array.isArray(input.traffic) || !Array.isArray(input.weather)) {
        throw new Error('Expected traffic and weather arrays in RainRoute contract v1.');
    }
    const traffic = input.traffic.filter(row => {
        const end = new Date(row.observedAt).valueOf();
        return end >= from && end < to;
    });
    const weather = input.weather.filter(row => {
        const end = new Date(row.windowEnd).valueOf();
        return end >= from - 60 * MINUTE && end < to;
    });
    // A window ending on a slot boundary belongs to the preceding slot.
    // At an aligned left boundary it is part of the input slice but outside the report.
    const reportFrom = from % SLOT === 0 ? from + 1 : from;
    const reportTraffic = traffic.filter(row => new Date(row.observedAt).valueOf() >= reportFrom);
    const result = analyze({...input, from: new Date(reportFrom).toISOString(), profiles, traffic: reportTraffic, weather});
    const replayFrom = Math.max(from, REPLAY_FROM);
    const replayTo = Math.min(to, REPLAY_TO);
    const replayTraffic = traffic.filter(row => {
        const time = new Date(row.observedAt).valueOf();
        return time >= replayFrom && time < replayTo;
    });
    const replayResult = analyze({...input, from: new Date(replayFrom).toISOString(), to: new Date(replayTo).toISOString(),
        profiles, traffic: replayTraffic, weather});
    const replaySlots = new Map(replayResult.corridors.map(({profile, slots}) => [profile.corridorId, slots]));
    const wetWindowEnds = new Map(profiles.map(({district}) => [district, new Set()]));
    for (const row of weather) {
        const end = new Date(row.windowEnd);
        if (row.quality === 'valid' && Number.isFinite(row.rainMaxMm) && row.rainMaxMm > 0 &&
            new Date(row.windowStart) < end) wetWindowEnds.get(row.district)?.add(end.toISOString());
    }

    const coverage = [];
    const matchedClocks = [];
    const daily = [];
    const replay = [];
    for (const corridor of result.corridors) {
        const {profile, slots} = corridor;
        const {corridorId, direction, district} = profile;
        const wetWindows = wetWindowEnds.get(district);
        const key = {corridorId, direction, district};
        const peak = slots.filter(slot => slot.period === 'am' || slot.period === 'pm');
        for (const period of ['all', 'am', 'pm']) {
            const group = period === 'all' ? slots : peak.filter(slot => slot.period === period);
            const valid = group.filter(slot => slot.speedKmh != null);
            coverage.push({...key, period, expectedRows: expectedWindows(new Date(reportFrom), input.to, period),
                firstObservedSlot: group[0]?.start ?? null, lastObservedSlot: group.at(-1)?.start ?? null,
                firstValidSlot: valid[0]?.start ?? null, lastValidSlot: valid.at(-1)?.start ?? null,
                ...stats(group, wetWindows), wet: stats(group.filter(slot => slot.rainClass === 'wet'), wetWindows),
                dry: stats(group.filter(slot => slot.rainClass === 'dry'), wetWindows),
                mixedSlots: valid.filter(slot => slot.rainClass === 'mixed').length,
                unmatchedSlots: valid.filter(slot => slot.rainClass === 'unmatched').length});
            if (period !== 'all') {
                for (const row of clockComparison(group, wetWindows)) matchedClocks.push({...key, period, ...row});
            }
        }

        const byDate = new Map();
        for (const slot of slots) {
            const date = localTime(slot.start).slice(0, 10);
            if (!byDate.has(date)) byDate.set(date, []);
            byDate.get(date).push(slot);
        }
        for (let day = Math.floor((reportFrom + HKT) / DAY) * DAY - HKT; day < to; day += DAY) {
            const date = localTime(new Date(day).toISOString()).slice(0, 10);
            const expectedRows = expectedWindows(Math.max(reportFrom, day + 1), Math.min(to, day + DAY + 1), 'all');
            if (!expectedRows) continue;
            daily.push({corridorId, date, expectedRows, ...stats(byDate.get(date) ?? [], wetWindows)});
        }

        const episode = replaySlots.get(corridorId).filter(slot => Date.parse(slot.start) >= REPLAY_FROM);
        const wetSlot = episode.find(slot => slot.rainClass === 'wet');
        let audit = null;
        if (wetSlot) {
            const start = Date.parse(wetSlot.start);
            audit = analyze({...input, profiles: [profile], weather, traffic: replayTraffic.filter(row => {
                const time = new Date(row.observedAt).valueOf();
                return row.corridorId === corridorId && time > start && time <= start + SLOT;
            })}).corridors[0].audit;
        }
        replay.push({...key, slots: episode, audit});
    }

    return {label, inputs, from: input.from, to: input.to, rawTrafficRows: traffic.length, rawWeatherRows: weather.length,
        analysisTrafficRows: reportTraffic.length,
        coverage, daily, matchedClocks, common: Object.fromEntries(['all', 'am', 'pm'].map(period => {
            const {commonCount, first, last} = compare(result.corridors, period);
            return [period, {commonSlots: commonCount, first, last}];
        })), replay};
}

const {values} = parseArgs({options: Object.fromEntries(
    ['observations', 'traffic', 'weather', 'from', 'to', 'label', 'out'].map(key => [key, {type: 'string'}])
)});
if (!values.out || !values.label || (values.observations ? values.traffic || values.weather : !values.traffic || !values.weather)) {
    throw new Error('Use --observations FILE or --traffic FILE --weather FILE, with --label NAME --out FILE. Set --from and --to for collection exports.');
}
const inputs = [];
const input = values.observations ? readExport(values.observations, inputs) : {
    traffic: readExport(values.traffic, inputs), weather: readExport(values.weather, inputs)
};
if (values.observations && (Date.parse(values.from) < Date.parse(input.from) || Date.parse(values.to) > Date.parse(input.to))) {
    throw new Error('Requested dates exceed the coverage interval of the supplied observation export.');
}
if (values.from) input.from = values.from;
if (values.to) input.to = values.to;
fs.writeFileSync(values.out, JSON.stringify(buildSummary(input, inputs, values.label), null, 2) + '\n');

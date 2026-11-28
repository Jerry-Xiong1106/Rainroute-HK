'use strict';

const {analyze, compare, period} = require('./analyze');
const DAY = 86_400_000;
const SLOT = 900_000;
const HKT = 28_800_000;
const periods = ['all', 'am', 'pm', 'weekend'];
const rainClasses = ['wet', 'dry', 'mixed', 'unmatched'];
const localDate = timestamp => new Date(timestamp + HKT).toISOString().slice(0, 10);
const midnight = day => Date.parse(day + 'T00:00:00+08:00');

function dates(from, to) {
    const days = [];
    for (let timestamp = from; timestamp < to; timestamp += DAY) days.push(localDate(timestamp));
    return days;
}

function monday(day) {
    const timestamp = midnight(day);
    const dayOfWeek = new Date(timestamp + HKT).getUTCDay();
    return localDate(timestamp - ((dayOfWeek + 6) % 7) * DAY);
}

function speedSummary(slots) {
    const weight = slots.reduce((sum, slot) => sum + slot.speedWeight, 0);
    return {
        slots: slots.length,
        speedKmh: weight ? slots.reduce((sum, slot) => sum + slot.speedKmh * slot.speedWeight, 0) / weight : null
    };
}

function rainComparison(slots) {
    const groups = new Map();
    for (const slot of slots) {
        if (slot.rainClass !== 'wet' && slot.rainClass !== 'dry') continue;
        const clock = new Date(Date.parse(slot.start) + HKT).toISOString().slice(11, 16);
        const dayType = ['weekend', 'holiday'].includes(slot.period) ? slot.period : 'weekday';
        const key = dayType + '|' + clock;
        if (!groups.has(key)) groups.set(key, {wet: [], dry: []});
        groups.get(key)[slot.rainClass].push(slot);
    }
    const pairedGroups = [...groups.values()].filter(group => group.wet.length && group.dry.length);
    const wet = pairedGroups.flatMap(group => group.wet);
    const dry = pairedGroups.flatMap(group => group.dry);
    const pairedAverage = kind => pairedGroups.length
        ? pairedGroups.reduce((sum, group) => sum + speedSummary(group[kind]).speedKmh, 0) / pairedGroups.length
        : null;
    return {
        wet: {slots: wet.length, speedKmh: pairedAverage('wet')},
        dry: {slots: dry.length, speedKmh: pairedAverage('dry')},
        wetDates: new Set(wet.map(slot => localDate(Date.parse(slot.start)))).size,
        wetWindows: new Set(wet.flatMap(slot => slot.rainWindows)).size,
        matchedClocks: pairedGroups.length
    };
}

function measure(corridors, days, holidays) {
    const daySet = new Set(days);
    const selected = corridors.map(({profile, slots}) => ({
        profile,
        slots: slots.filter(slot => slot.speedKmh != null && daySet.has(localDate(Date.parse(slot.start))))
            .map(slot => holidays.has(localDate(Date.parse(slot.start))) ? {...slot, period: 'holiday'} : slot)
    }));
    return Object.fromEntries(periods.map(key => {
        let expected = 0;
        for (const day of days) {
            const start = midnight(day);
            for (let t = start; t < start + DAY; t += SLOT) {
                if (key === 'all' || (!holidays.has(day) && period(t) === key)) expected++;
            }
        }
        const common = compare(selected, key);
        const rows = selected.map(({profile, slots}, i) => {
            const visible = slots.filter(slot => key === 'all' || slot.period === key);
            const composition = Object.fromEntries(rainClasses.map(name => [
                name, visible.filter(slot => slot.rainClass === name).length
            ]));
            return {
                corridorId: profile.corridorId,
                ...speedSummary(visible),
                commonSpeedKmh: common.rows[i].overall.speedKmh,
                composition,
                ...(days.length > 1 ? {comparison: rainComparison(visible)} : {})
            };
        });
        return [key, {expected, common: common.commonCount, rows}];
    }));
}

function buildReplay({label, source, corridorId, pointTime, observations}) {
    const duration = Date.parse(observations.to) - Date.parse(observations.from);
    const profile = observations.profiles?.find(row => row.corridorId === corridorId);
    if (!(duration > 0 && duration <= DAY) || !profile || !Array.isArray(observations.traffic) ||
        !Array.isArray(observations.weather)) {
        throw new Error('A featured replay needs v1 observations up to 24 hours with the selected corridor.');
    }
    const point = observations.traffic.find(row => row.corridorId === corridorId &&
        Date.parse(row.observedAt) === Date.parse(pointTime));
    const audit = point && analyze({...observations, profiles: [profile], traffic: [point]}).corridors[0].audit;
    if (!audit?.rain) throw new Error('The featured audit point needs a valid speed and matched rainfall: ' + label);
    return {label, source, corridorId, audit, observations};
}

function buildHistory(observations, label, cases = []) {
    const from = Date.parse(observations.from);
    const to = Date.parse(observations.to);
    if (!(from < to) || (from + HKT) % DAY !== 0 || (to + HKT) % DAY !== 0 || to - from > 93 * DAY) {
        throw new Error('History must be a 1–93 day interval bounded by Hong Kong midnight.');
    }
    const {profiles, traffic, weather} = observations;
    if (!Array.isArray(profiles) || profiles.length !== 5 ||
        new Set(profiles.map(profile => profile.corridorId)).size !== 5 ||
        !Array.isArray(traffic) || !Array.isArray(weather)) {
        throw new Error('History requires the five configured corridor profiles and v1 observation arrays.');
    }
    const analysis = analyze({...observations, traffic: traffic.filter(row => {
        const end = Date.parse(row.observedAt);
        // A row stamped at midnight describes the 30 seconds just before midnight.
        return end > from && end <= to;
    }), weather: weather.filter(row => {
        const end = Date.parse(row.windowEnd);
        return end >= from - 3_600_000 && end < to;
    })});
    const days = dates(from, to);
    const holidays = new Set((observations.publicHolidays ?? []).filter(day => days.includes(day)));
    const weeks = new Map();
    for (const day of days) {
        const key = monday(day);
        if (!weeks.has(key)) weeks.set(key, []);
        weeks.get(key).push(day);
    }
    return {
        schemaVersion: 1, label, from: observations.from, to: observations.to, profiles,
        archiveOnly: observations.historyArchiveOnly === true,
        publicHolidays: Array.from(holidays),
        days: days.map(day => ({day, periods: measure(analysis.corridors, [day], holidays)})),
        weeks: [...weeks.values()].map(coveredDays => ({
            start: coveredDays[0], days: coveredDays,
            complete: coveredDays.length === 7,
            periods: measure(analysis.corridors, coveredDays, holidays)
        })),
        cases: cases.map(buildReplay)
    };
}

module.exports = {buildHistory};

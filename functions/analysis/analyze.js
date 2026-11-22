'use strict';

const SLOT_MS = 15 * 60 * 1000;
const OBSERVATION_MS = 30 * 1000;
const MAX_RAIN_AGE_MS = 60 * 60 * 1000;
const HK_OFFSET_MS = 8 * 60 * 60 * 1000;

const iso = time => new Date(time).toISOString();
const timeOf = value => value == null ? NaN : new Date(value).valueOf();
const nonnegative = value => Number.isFinite(value) && value >= 0;
const trustedTimestamp = row => {
    const fetchedAt = timeOf(row.fetchedAt);
    return Number.isFinite(fetchedAt) && (
        fetchedAt >= timeOf(row.observedAt) || row.timestampQc === 'confirmed_by_official_archive'
    );
};
const hasSpeed = row => trustedTimestamp(row) && row.quality === 'valid' && nonnegative(row.speedKmh) &&
    Number.isFinite(row.speedVehicleCount) && row.speedVehicleCount > 0;

function period(time) {
    const local = new Date(time + HK_OFFSET_MS);
    const day = local.getUTCDay();
    if (day === 0 || day === 6) return 'weekend';
    const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
    if (minutes >= 450 && minutes < 570) return 'am';
    if (minutes >= 1050 && minutes < 1170) return 'pm';
    return 'off';
}

function expectedInSlot(from, to, start) {
    return Math.max(0,
        Math.min(Math.floor((to - 1) / OBSERVATION_MS), (start + SLOT_MS) / OBSERVATION_MS) -
        Math.max(Math.ceil(from / OBSERVATION_MS) - 1, start / OBSERVATION_MS));
}

function expectedWindows(fromValue, toValue, selectedPeriod) {
    const from = timeOf(fromValue);
    const to = timeOf(toValue);
    let count = 0;
    for (let start = Math.floor((from - 1) / SLOT_MS) * SLOT_MS; start < to; start += SLOT_MS) {
        if (selectedPeriod === 'all' || selectedPeriod === period(start)) {
            count += expectedInSlot(from, to, start);
        }
    }
    return count;
}

function indexRain(rows) {
    const byDistrict = new Map();
    for (const row of rows) {
        const end = timeOf(row.windowEnd);
        const start = timeOf(row.windowStart);
        if (!(start < end)) continue;
        const mm = row.quality === 'valid' && nonnegative(row.rainMaxMm) ? row.rainMaxMm : null;
        if (!byDistrict.has(row.district)) byDistrict.set(row.district, []);
        byDistrict.get(row.district).push({end, start, mm});
    }
    for (const series of byDistrict.values()) series.sort((a, b) => a.end - b.end);
    return byDistrict;
}

function matchRain(series, time) {
    let low = 0;
    let high = series.length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (series[middle].end <= time) low = middle + 1;
        else high = middle;
    }
    const match = series[low - 1];
    if (!match || match.mm === null || time - match.end > MAX_RAIN_AGE_MS) return null;
    return {mm: match.mm, windowStart: iso(match.start), windowEnd: iso(match.end),
        ageMinutes: (time - match.end) / 60000};
}

function analyze(observations) {
    const rain = indexRain(observations.weather);
    const entries = new Map(observations.profiles.map(profile => [profile.corridorId, {
        profile, rows: new Map(), slots: new Map(), latest: null, audit: null, auditByPeriod: {}
    }]));
    for (const row of observations.traffic) {
        const entry = entries.get(row.corridorId);
        const timestamp = timeOf(row.observedAt);
        if (!entry || !Number.isFinite(timestamp) || row.direction !== entry.profile.direction ||
            !entry.profile.linkIds.includes(row.linkId)) continue;
        entry.rows.set(`${row.linkId}|${timestamp}`, {row, timestamp});
    }
    for (const entry of entries.values()) {
        const rows = [...entry.rows.values()].sort((a, b) => a.timestamp - b.timestamp);
        const districtRain = rain.get(entry.profile.district) || [];
        for (const {row, timestamp} of rows) {
            const start = Math.floor((timestamp - 1) / SLOT_MS) * SLOT_MS;
            if (!entry.slots.has(start)) entry.slots.set(start, {
                start, observedCount: 0, validCount: 0, speedWeight: 0, speedSum: 0,
                wetCount: 0, dryCount: 0, rainWindows: new Set(), rain: null
            });
            const slot = entry.slots.get(start);
            slot.observedCount++;
            entry.latest = {linkId: row.linkId, observedAt: iso(timestamp),
                speedKmh: trustedTimestamp(row) && nonnegative(row.speedKmh) ? row.speedKmh : null,
                quality: trustedTimestamp(row) ? row.quality : 'timestamp_unverified'};
            if (!hasSpeed(row)) continue;
            const match = matchRain(districtRain, timestamp);
            entry.audit = {...entry.latest, direction: row.direction, district: entry.profile.district,
                periodStart: row.periodStart ?? null, speedVehicleCount: row.speedVehicleCount, rain: match};
            entry.auditByPeriod[period(start)] = entry.audit;
            slot.validCount++;
            slot.speedWeight += row.speedVehicleCount;
            slot.speedSum += row.speedKmh * row.speedVehicleCount;
            if (match) {
                slot.rain = match;
                slot.rainWindows.add(match.windowEnd);
                if (match.mm > 0) slot.wetCount++;
                else slot.dryCount++;
            }
        }
    }
    const from = timeOf(observations.from);
    const to = timeOf(observations.to);
    return {schemaVersion: 1, status: observations.status, mode: observations.mode,
        from: observations.from, to: observations.to, maxRainAgeMinutes: MAX_RAIN_AGE_MS / 60000,
        slotMinutes: SLOT_MS / 60000, corridors: [...entries.values()].map(entry => ({
            profile: entry.profile, latest: entry.latest, audit: entry.audit, auditByPeriod: entry.auditByPeriod,
            slots: [...entry.slots.values()].map(slot => {
                const expected = expectedInSlot(from, to, slot.start);
                let rainClass = 'unmatched';
                if (slot.wetCount && slot.dryCount) rainClass = 'mixed';
                else if (slot.validCount && slot.wetCount === slot.validCount) rainClass = 'wet';
                else if (slot.validCount && slot.dryCount === slot.validCount) rainClass = 'dry';
                return {start: iso(slot.start), period: period(slot.start),
                    speedKmh: slot.speedWeight ? slot.speedSum / slot.speedWeight : null,
                    speedWeight: slot.speedWeight, validCount: slot.validCount, observedCount: slot.observedCount,
                    expectedCount: expected, rain: slot.rain, rainClass, rainWindows: [...slot.rainWindows]};
            })
        }))};
}

function compare(corridors, selectedPeriod) {
    const tables = corridors.map(({slots}) => new Map(slots.filter(slot =>
        slot.speedKmh != null && (selectedPeriod === 'all' || slot.period === selectedPeriod))
        .map(slot => [slot.start, slot])));
    const common = [...(tables[0]?.keys() || [])].filter(time => tables.every(table => table.has(time)));
    const summarize = slots => {
        const totals = {count: 0, vehicles: 0, windows: new Set(), speedSum: 0, slots: slots.length};
        for (const slot of slots) {
            totals.count += slot.validCount;
            totals.vehicles += slot.speedWeight;
            totals.speedSum += slot.speedKmh * slot.speedWeight;
            for (const window of slot.rainWindows) totals.windows.add(window);
        }
        return {speedKmh: totals.vehicles ? totals.speedSum / totals.vehicles : null,
            count: totals.count, vehicles: totals.vehicles, rainWindows: totals.windows.size, slots: totals.slots};
    };
    return {commonCount: common.length, first: common[0] ?? null, last: common.at(-1) ?? null,
        rows: corridors.map(({profile}, index) => {
            const slots = common.map(time => tables[index].get(time));
            return {profile, availableSlots: tables[index].size, overall: summarize(slots),
                wet: summarize(slots.filter(slot => slot.rainClass === 'wet')),
                dry: summarize(slots.filter(slot => slot.rainClass === 'dry'))};
        })};
}

const analytics = {analyze, compare, period, expectedWindows};
if (typeof module === 'object' && module.exports) module.exports = analytics;
else window.rainrouteAnalytics = analytics;

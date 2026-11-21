'use strict';

const profiles = require('../../config/corridors.json');

const HKO_URL = 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=en';
const TD_URL = 'https://resource.data.one.gov.hk/td/traffic-detectors/rawSpeedVol-all.xml';
const zones = [...new Set(profiles.map(profile => profile.district))];
const detectors = new Map(profiles.map(profile => [profile.detectorId, profile]));
const one = value => Array.isArray(value) ? value[0] : value;

function nonnegative(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
}

function parseDate(value) {
    if (typeof value !== 'string' || !/(?:Z|[+-]\d\d:\d\d)$/i.test(value)) {
        throw new Error('Expected an ISO timestamp with timezone');
    }
    const date = new Date(value);
    if (!Number.isFinite(date.valueOf())) throw new Error('Invalid source timestamp');
    return date;
}

function parseWeather(response, fetchedAt = new Date()) {
    const rainfall = response?.rainfall;
    if (!Array.isArray(rainfall?.data) || !rainfall.data.length) throw new Error('HKO returned no rainfall rows');
    const windowStart = parseDate(rainfall.startTime);
    const windowEnd = parseDate(rainfall.endTime);
    if (windowEnd <= windowStart) throw new Error('Invalid HKO rainfall window');
    const byDistrict = new Map(rainfall.data.map(row => [row.place, row]));
    if (!zones.some(zone => byDistrict.has(zone))) throw new Error('No matching HKO districts');
    return zones.map(district => {
        const row = byDistrict.get(district);
        const rainMaxMm = row?.unit === 'mm' ? nonnegative(row.max) : null;
        const rainMinMm = row?.unit === 'mm' ? nonnegative(row.min) : null;
        return {
            schemaVersion: 1, source: 'HKO', district, windowStart, windowEnd,
            rainMaxMm, rainMinMm, fetchedAt,
            quality: rainMaxMm === null ? 'missing' : 'valid'
        };
    });
}

function hongKongTime(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)) {
        throw new Error('Invalid TD date or time format');
    }
    return parseDate(date + 'T' + time + '+08:00');
}

function summarizeLanes(lanes) {
    let vehicleCount = 0;
    let speedVehicleCount = 0;
    let weightedSpeed = 0;
    let validLanes = 0;
    let incomplete = false;
    for (const lane of lanes) {
        const count = nonnegative(one(lane.volume));
        if (one(lane.valid) !== 'Y' || !Number.isInteger(count)) {
            incomplete = true;
            continue;
        }
        validLanes++;
        vehicleCount += count;
        const speed = nonnegative(one(lane.speed));
        if (!count) continue;
        if (speed === null) {
            incomplete = true;
            continue;
        }
        speedVehicleCount += count;
        weightedSpeed += count * speed;
    }
    return {
        speedKmh: speedVehicleCount ? Math.round(weightedSpeed / speedVehicleCount * 100) / 100 : null,
        vehicleCount: validLanes ? vehicleCount : null,
        speedVehicleCount, laneCount: lanes.length, validLanes,
        quality: !validLanes ? 'missing' : incomplete ? 'partial' : vehicleCount === 0 ? 'no_vehicles' : 'valid'
    };
}

function parseTraffic(response, fetchedAt = new Date()) {
    const root = one(response?.raw_speed_volume_list);
    const date = one(root?.date);
    const periods = one(root?.periods)?.period;
    if (!Array.isArray(periods) || !periods.length) throw new Error('TD returned no detector periods');

    const rows = [];
    let offset = 0;
    let previousStart = null;
    for (const period of periods) {
        const from = one(period.period_from);
        const to = one(period.period_to);
        const day = 24 * 60 * 60 * 1000;
        if (previousStart !== null && previousStart > from) offset += day;
        previousStart = from;
        const periodStart = new Date(+hongKongTime(date, from) + offset);
        const observedAt = new Date(+hongKongTime(date, to) + offset + (to < from ? day : 0));
        if (+observedAt - +periodStart !== 30000) throw new Error('Unexpected TD period duration');
        const records = one(period.detectors)?.detector;
        if (!Array.isArray(records) || !records.length) throw new Error('TD returned an empty detector list');
        for (const detector of records) {
            const linkId = one(detector.detector_id);
            const profile = detectors.get(linkId);
            if (!profile) continue;
            const lanes = one(detector.lanes)?.lane || [];
            rows.push({
                schemaVersion: 1, source: 'TD', corridorId: profile.corridorId, linkId,
                direction: profile.direction, detectorHeading: one(detector.direction) || null,
                observedAt, periodStart, fetchedAt, ...summarizeLanes(lanes)
            });
        }
    }
    if (!rows.length) throw new Error('No configured detectors in TD response');
    return rows;
}

module.exports = {profiles, HKO_URL, TD_URL, parseDate, parseWeather, parseTraffic};

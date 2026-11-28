'use strict';
const {createInterface} = require('node:readline');
const {parseTraffic} = require('../functions/ingestion/normalize');
const start = Date.parse('2026-10-01T00:00:00+08:00');
const end = Date.parse('2026-11-01T00:00:00+08:00');

async function main() {
    const rows = new Map();
    let outside = 0, future = 0, duplicates = 0, conflicts = 0;
    for await (const line of createInterface({input: process.stdin, crlfDelay: Infinity})) {
        const snapshot = JSON.parse(line);
        const capture = new Date(snapshot.archiveCapturedAt);
        for (const row of parseTraffic(snapshot.body, capture)) {
            const t = +row.observedAt;
            if (t < start || t >= end) { outside++; continue; }
            if (t >= +capture + 60000) { future++; continue; }
            const key = row.observedAt.toISOString() + ',' + row.corridorId;
            const values = [row.linkId, row.direction, row.speedKmh, row.vehicleCount, row.speedVehicleCount,
                row.laneCount, row.validLanes, row.quality].join(',');
            if (rows.has(key)) {
                if (rows.get(key).values !== values) conflicts++;
                else duplicates++;
                continue;
            }
            rows.set(key, {values, capture: capture.toISOString()});
        }
    }
    if (conflicts || !rows.size) throw Error('Conflicting or absent TD rows: ' + conflicts);
    console.log('observedAt,corridorId,linkId,direction,speedKmh,vehicleCount,speedVehicleCount,laneCount,validLanes,quality,archiveCapturedAt');
    for (const key of [...rows.keys()].sort()) {
        const row = rows.get(key);
        console.log([key, row.values, row.capture].join(','));
    }
    console.error(JSON.stringify({unique: rows.size, duplicates, outside, future}));
}
main().catch(error => {console.error(error); process.exitCode = 1;});

'use strict';

const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {profiles, parseDate} = require('../ingestion/normalize');
const {getDb, names, runs} = require('../ingestion/store');

const hour = 60 * 60 * 1000;

function parseQuery(query) {
    const {corridorIds, from, to, mode = 'live'} = query;
    if (mode !== 'live') throw new Error('Only live mode is available.');
    const keys = corridorIds === undefined ? profiles.map(p => p.corridorId)
        : typeof corridorIds === 'string' ? [...new Set(corridorIds.split(',').map(x => x.trim()))] : [];
    const selected = profiles.filter(p => keys.includes(p.corridorId));
    if (!keys.length || selected.length !== keys.length) throw new Error('Unknown corridorIds. Use ' + profiles.map(p => p.corridorId).join(',') + '.');
    const until = to === undefined ? new Date() : parseDate(to);
    const since = from === undefined ? new Date(+until - 2 * hour) : parseDate(from);
    if (until <= since || until - since > 24 * hour) throw new Error('Use an increasing time range of at most 24 hours.');
    return {keys, profiles: selected, from: since, to: until, weatherFrom: new Date(+since - hour)};
}

async function observations(query) {
    let options;
    try {
        options = parseQuery(query);
    } catch (error) {
        return {code: 400, body: {schemaVersion: 1, status: 'error', error: error.message}};
    }
    const db = await getDb();
    const districts = [...new Set(options.profiles.map(p => p.district))];
    const [traffic, weather] = await Promise.all([
        db.collection(names.TD).find({
            corridorId: {$in: options.keys}, observedAt: {$gte: options.from, $lt: options.to}
        }, {projection: {_id: 0}}).sort({observedAt: 1, corridorId: 1}).toArray(),
        db.collection(names.HKO).find({
            district: {$in: districts}, windowEnd: {$gte: options.weatherFrom, $lt: options.to}
        }, {projection: {_id: 0}}).sort({windowEnd: 1, district: 1}).toArray()
    ]);
    const {from, to, weatherFrom} = options;
    return {code: 200, body: {schemaVersion: 1, status: traffic.length ? 'ok' : 'empty',
        mode: 'live', from, to, weatherFrom, profiles: options.profiles, traffic, weather}};
}

async function state() {
    const db = await getDb();
    const [collectors, traffic, weather, corridors] = await Promise.all([
        db.collection(runs).find().sort({_id: 1}).toArray(),
        db.collection(names.TD).countDocuments({}),
        db.collection(names.HKO).countDocuments({}),
        Promise.all(profiles.map(async profile => {
            const options = {projection: {_id: 0}};
            const [traffic, weather] = await Promise.all([
                db.collection(names.TD).findOne({corridorId: profile.corridorId}, {...options, sort: {observedAt: -1}}),
                db.collection(names.HKO).findOne({district: profile.district}, {...options, sort: {windowEnd: -1}})
            ]);
            return {profile, traffic, weather};
        }))
    ]);
    return {updatedAt: new Date(), collectors, totals: {traffic, weather}, corridors};
}

function page() {
    return readFileSync(join(__dirname, 'status.html'), 'utf8');
}

module.exports = {observations, state, page};

'use strict';

const {MongoClient} = require('/usr/src/node-red/node_modules/mongodb');
const {profiles, parseDate} = require('./normalize');

const names = {HKO: 'rainroute_weather', TD: 'rainroute_traffic'};
const runs = 'rainroute_runs';
let connection;

function getDb() {
    if (!connection) {
        const client = new MongoClient(process.env.HKO_MONGODB_URI, {serverSelectionTimeoutMS: 5500});
        connection = (async () => {
            await client.connect();
            const db = client.db();
            await Promise.all([
                db.collection(names.HKO).createIndex({district: 1, windowEnd: 1}),
                db.collection(names.TD).createIndex({corridorId: 1, observedAt: 1})
            ]);
            return db;
        })().catch(async error => {
            connection = null;
            await client.close().catch(() => {});
            throw error;
        });
    }
    return connection;
}

function key(row) {
    if (row.source === 'HKO') {
        return [row.source, row.district, row.windowStart.toISOString(), row.windowEnd.toISOString()].join('|');
    }
    return [row.source, row.linkId, row.direction, row.observedAt.toISOString()].join('|');
}

async function save(source, rows) {
    if (!rows.length) throw new Error('Empty normalized response');
    const db = await getDb();
    const result = await db.collection(names[source]).bulkWrite(rows.map(row => ({
        updateOne: {
            filter: {_id: key(row)},
            update: {$set: row},
            upsert: true
        }
    })), {ordered: false});
    const times = rows.map(row => +(row.observedAt || row.windowEnd));
    const update = {
        $set: {
            status: 'ok', lastAttemptAt: new Date(), lastSuccessAt: new Date(),
            processed: rows.length, inserted: result.upsertedCount, error: null
        },
        $max: {latestObservedAt: new Date(Math.max(...times))},
        $inc: {successes: 1}
    };
    await db.collection(runs).updateOne({_id: source}, update, {upsert: true});
    return {source, processed: rows.length, inserted: result.upsertedCount};
}

async function fail(source, reason) {
    const db = await getDb();
    await db.collection(runs).updateOne({_id: source}, {
        $set: {status: 'error', lastAttemptAt: new Date(), error: String(reason).slice(0, 250)},
        $inc: {failures: 1}
    }, {upsert: true});
}

module.exports = {getDb, names, runs, save, fail};

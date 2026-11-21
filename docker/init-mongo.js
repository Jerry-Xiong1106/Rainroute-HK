// The official MongoDB image runs this on an empty database directory.
const weather = db.getSiblingDB("hko");
weather.createUser({
    user: "hko_app",
    pwd: process.env.HKO_MONGO_PASSWORD,
    roles: [{ role: "readWrite", db: "hko" }]
});

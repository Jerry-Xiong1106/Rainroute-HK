"""Read a frozen RainRoute release ZIP and emit observations API v1 JSON."""
import argparse
import gzip
import json
from datetime import datetime, timedelta, timezone
from zipfile import ZipFile


def utc_timestamp(value):
    timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if timestamp.utcoffset() is None:
        raise ValueError("Use an ISO 8601 timestamp with a timezone.")
    return timestamp.astimezone(timezone.utc)


def iso(timestamp):
    return timestamp.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def read_rows(snapshot, filename, time_field, start, end):
    with snapshot.open(filename) as compressed:
        with gzip.GzipFile(fileobj=compressed) as source:
            for line in source:
                row = json.loads(line)
                if start <= utc_timestamp(row[time_field]) < end:
                    yield row


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", help="Downloaded rainroute-hk-observations ZIP")
    parser.add_argument("--from", dest="start", required=True, help="Inclusive ISO 8601 timestamp")
    parser.add_argument("--to", dest="end", required=True, help="Exclusive ISO 8601 timestamp")
    parser.add_argument("--output", required=True, help="Path for the output observation JSON")
    args = parser.parse_args()
    try:
        start, end = utc_timestamp(args.start), utc_timestamp(args.end)
    except (OverflowError, ValueError) as error:
        parser.error(str(error))
    if end <= start:
        parser.error("--to must be later than --from")

    weather_start = start - timedelta(hours=1)
    with ZipFile(args.snapshot) as snapshot:
        profiles = json.loads(snapshot.read("profiles.json"))
        traffic = list(read_rows(snapshot, "traffic.ndjson.gz", "observedAt", start, end))
        weather = list(read_rows(snapshot, "weather.ndjson.gz", "windowEnd", weather_start, end))

    result = {
        "schemaVersion": 1,
        "status": "ok" if traffic else "empty",
        "mode": "sample",
        "from": iso(start),
        "to": iso(end),
        "weatherFrom": iso(weather_start),
        "profiles": profiles,
        "traffic": traffic,
        "weather": weather,
    }
    with open(args.output, "w", encoding="utf-8") as target:
        json.dump(result, target, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        target.write("\n")
    print(f"Wrote {len(traffic)} traffic and {len(weather)} weather rows to {args.output}")


if __name__ == "__main__":
    main()

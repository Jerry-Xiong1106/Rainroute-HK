"""Emit a v1 observation slice from the checked-in October package."""
import argparse
import csv
import gzip
import json
from datetime import timedelta
from pathlib import Path

from october_summary import DATA, PROFILES, hk

parser = argparse.ArgumentParser()
parser.add_argument("--from", dest="start", required=True, help="Timestamp with explicit UTC offset")
parser.add_argument("--hours", type=int, default=2)
parser.add_argument("--output", required=True, type=Path)
args = parser.parse_args()
from datetime import datetime
if datetime.fromisoformat(args.start.replace("Z","+00:00")).tzinfo is None:
    parser.error("Include a time zone")
start = hk(args.start)
end = start + timedelta(hours=args.hours)
if not (1 <= args.hours <= 24 and hk("2026-10-01T00:00:00+08:00") <= start < end <= hk("2026-11-01T00:00:00+08:00")):
    parser.error("Select 1–24 hours within October 2026")

traffic = []
with gzip.open(DATA / "traffic-30s.csv.gz", "rt", encoding="utf-8") as stream:
    for x in csv.DictReader(stream):
        t = hk(x["observedAt"])
        if start <= t < end:
            for col in ("vehicleCount","speedVehicleCount","laneCount","validLanes"):
                x[col] = int(x[col]) if x[col] else None
            x["speedKmh"] = float(x["speedKmh"]) if x["speedKmh"] else None
            traffic.append(dict(x,schemaVersion=1,source="TD",periodStart=(t-timedelta(seconds=30)).isoformat(),
                                fetchedAt=x["archiveCapturedAt"],recordOrigin="TD_OFFICIAL_ARCHIVE"))
weather = []
weather_from = start-timedelta(hours=1)
with (DATA / "weather-hourly.csv").open(encoding="utf-8", newline="") as stream:
    for x in csv.DictReader(stream):
        if weather_from <= hk(x["windowEnd"]) < end:
            for col in ("rainMinMm","rainMaxMm"):
                x[col]=float(x[col]) if x[col] else None
            weather.append(dict(x,schemaVersion=1,source="HKO",recordOrigin="HKO_REGIONAL_ARCHIVE",
                                quality="missing" if x["rainMaxMm"] is None else "valid"))
result = dict(schemaVersion=1,status="ok" if traffic else "empty",mode="sample",profiles=PROFILES,
              weatherFrom=weather_from.isoformat(),to=end.isoformat(),traffic=traffic,weather=weather)
result["from"] = start.isoformat()
args.output.parent.mkdir(exist_ok=True, parents=True)
args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n", encoding="utf-8")

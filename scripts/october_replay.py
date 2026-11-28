"""Emit a v1 observation slice from the checked-in October package."""
import argparse
import csv
import gzip
import json
from datetime import datetime, timedelta
from pathlib import Path

from october_summary import DATA, PROFILES, hk

parser = argparse.ArgumentParser()
scope = parser.add_mutually_exclusive_group(required=True)
scope.add_argument("--from", dest="start", help="Timestamp with explicit UTC offset")
scope.add_argument("--month", action="store_true", help="Export all October observations for offline summaries")
parser.add_argument("--hours", type=int, help="Slice duration for --from (default 2)")
parser.add_argument("--append-next-day", type=Path, help="Append the November 1 snapshot slice to the final October week")
parser.add_argument("--output", required=True, type=Path)
args = parser.parse_args()
month_start = hk("2026-10-01T00:00:00+08:00")
month_end = hk("2026-11-01T00:00:00+08:00")
if args.month:
    if args.hours is not None:
        parser.error("--hours is only used with --from")
    start, end = month_start, month_end
else:
    if args.append_next_day:
        parser.error("--append-next-day requires --month")
    if datetime.fromisoformat(args.start.replace("Z","+00:00")).tzinfo is None:
        parser.error("Include a time zone")
    hours = args.hours if args.hours is not None else 2
    start = hk(args.start)
    end = start + timedelta(hours=hours)
    if not (1 <= hours <= 24 and month_start <= start < end <= month_end):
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
if args.append_next_day:
    tail = json.loads(args.append_next_day.read_text(encoding="utf-8-sig"))
    next_day = month_end + timedelta(days=1)
    # The source export is exclusive, so request 1 ms extra to include the closing 30-second traffic row.
    if (tail["schemaVersion"] != 1 or hk(tail["from"]) != month_end
            or hk(tail["to"]) != next_day + timedelta(milliseconds=1)
            or tail["profiles"] != PROFILES):
        parser.error("Use a November 1 v1 snapshot slice with the same corridor profiles")
    traffic.extend(row for row in tail["traffic"] if month_end <= hk(row["observedAt"]) <= next_day)
    weather.extend(row for row in tail["weather"] if month_end <= hk(row["windowEnd"]) < next_day)
    end = next_day

result = dict(schemaVersion=1,status="ok" if traffic else "empty",mode="sample",profiles=PROFILES,
              weatherFrom=weather_from.isoformat(),to=end.isoformat(),traffic=traffic,weather=weather)
result["from"] = start.isoformat()
if args.month:
    result["historyLabel"] = "10 月 1–31 日观测来自香港天文台与运输署档案。"
    if args.append_next_day:
        result["historyLabel"] += "11 月 1 日来自项目观测快照中的官方补录，计入十月最后一周。"
    result["historyArchiveOnly"] = True
    result["publicHolidays"] = ["2026-10-01", "2026-10-19"]
args.output.parent.mkdir(exist_ok=True, parents=True)
args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n", encoding="utf-8")

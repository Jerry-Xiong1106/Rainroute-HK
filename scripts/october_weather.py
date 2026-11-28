"""Extract the 744 official hourly bulletins into a complete five-district grid."""
import csv
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from html import unescape
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data/raw/october/regional"
OUT = ROOT / "data/2026-10"
PROFILES = json.loads((ROOT / "config/corridors.json").read_text())
START = datetime(2026, 10, 1, tzinfo=ZoneInfo("Asia/Hong_Kong"))
HOUR = timedelta(hours=1)
URL = "https://www.weather.gov.hk/dps/wxinfo/rainfall/archive/rf_record_{}00e.htm"
HEADER = re.compile(r"Between\s+(\d+):(\d+)(?:\s*([ap])\.m\.)?\s+and\s+(\d+):(\d+)\s*([ap])\.m\.,\s*the rainfall recorded", re.I)
TABLE = re.compile(r'<table[^>]+title="Table of the rainfall recorded in various regions"[^>]*>(.*?)</table>', re.I | re.S)
AMOUNT = re.compile(r"(\d+(?:\.\d+)?)(?:\s+to\s+(\d+(?:\.\d+)?))?\s*mm", re.I)


def get_hour(index):
    slot = START + index * HOUR
    tag = slot.strftime("%Y%m%d%H")
    path = CACHE / (tag + ".html")
    url = URL.format(tag)
    if not path.exists():
        response = subprocess.check_output(["curl", "-fsSL", "--retry", "3", "--max-time", "30", url])
        path.write_bytes(response)
    html = path.read_text()
    end = slot.replace(minute=45)
    dry = "There is currently no rainfall recorded in various regions of Hong Kong" in html
    entries = {}
    if not dry:
        header = HEADER.search(html)
        table = TABLE.search(html)
        if not header or not table:
            raise ValueError(f"Unrecognized bulletin {tag}")
        h1, m1, sign1, h2, m2, sign2 = header.groups()
        start = end - HOUR
        assert (int(h2) % 12 + 12 * (sign2.lower() == "p"), int(m2)) == (end.hour, end.minute)
        assert (int(h1) % 12, int(m1)) == (start.hour % 12, start.minute)
        assert not sign1 or (sign1.lower() == "p") == (start.hour >= 12)
        for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", table[1], re.I | re.S):
            cells = [" ".join(unescape(re.sub(r"<[^>]+>", " ", c)).split())
                     for c in re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.I | re.S)]
            if len(cells) == 2:
                entries[cells[0]] = cells[1]
    rows = []
    for p in PROFILES:
        value = entries.get(p["district"], "")
        match = AMOUNT.fullmatch(value)
        minimum = float(match[1]) if match and match[2] else None
        maximum = 0 if dry else float(match[2] or match[1]) if match else None
        if minimum is not None and maximum < minimum:
            raise ValueError(f"Inverted range {tag} {value}")
        status = "territory_dry" if dry else "published" if match else "non_numeric" if value else "not_listed"
        rows.append([p["corridorId"], p["district"], (end-HOUR).isoformat(), end.isoformat(),
                     minimum, maximum, status, value, url])
    return rows


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        rows = [row for batch in pool.map(get_hour, range(31 * 24)) for row in batch]
    assert len({(r[0], r[3]) for r in rows}) == 3720
    with (OUT / "weather-hourly.csv").open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["corridorId", "district", "windowStart", "windowEnd", "rainMinMm", "rainMaxMm",
                    "valueStatus", "publishedValue", "archiveUrl"])
        w.writerows(rows)

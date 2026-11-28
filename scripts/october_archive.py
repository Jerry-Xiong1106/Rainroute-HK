import sys
from datetime import datetime
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
PROFILES = json.loads((ROOT / "config/corridors.json").read_text())
IDS = {p["detectorId"].encode() for p in PROFILES}
HKT = ZoneInfo("Asia/Hong_Kong")
ORIGIN = "https://resource.data.one.gov.hk/td/traffic-detectors/rawSpeedVol-all.xml"
ARCHIVE_API = "https://app.data.gov.hk/v1/historical-archive/get-file?url=" + ORIGIN + "&time="
VERSION = re.compile(r"(\d{8}-\d{4})-rawSpeedVol-all\.xml$")

def xml_to_object(el):
    if len(el) == 0:
        return el.text or ""
    value = {}
    for child in el:
        value.setdefault(child.tag, []).append(xml_to_object(child))
    return value

def extract(blob, slot):
    if len(blob) > 2_000_000 or b'<raw_speed_volume_list' not in blob[:500]:
        raise ValueError("Unexpected archive file format")
    day = re.search(rb"<date>(\d{4}-\d{2}-\d{2})</date>", blob)
    if not day:
        raise ValueError("Missing TD source date")
    out = []
    start = 0
    while (a := blob.find(b"<period>", start)) != -1:
        b = blob.find(b"</period>", a)
        if b == -1:
            raise ValueError("Unclosed TD period")
        header = blob[a:blob.index(b"<detectors>", a, b)]
        times = re.search(rb"<period_from>([\d:]+)</period_from><period_to>([\d:]+)</period_to>", header)
        if not times:
            raise ValueError("Missing TD source interval")
        entries = []
        for detector in sorted(IDS):
            needle = b"<detector_id>"+detector+b"</detector_id>"
            at = blob.find(needle, a, b)
            if at < 0:
                continue
            left = blob.rindex(b"<detector>", a, at)
            right = blob.index(b"</detector>", at, b)+len(b"</detector>")
            entries.append(xml_to_object(ET.fromstring(blob[left:right])))
        if entries:
            out.append({"period_from":[times[1].decode()], "period_to":[times[2].decode()],
                        "detectors":[{"detector":entries}]})
        start = b + len(b"</period>")
    if not out or len(out) > 2:
        raise ValueError("Unexpected number of TD archive intervals")
    crawl = datetime.strptime(slot,"%Y%m%d-%H%M").replace(tzinfo=HKT)
    return {"archiveCapturedAt":crawl.isoformat(), "archiveUrl":ARCHIVE_API+slot,
        "body":{"raw_speed_volume_list":{"date":[day[1].decode()],"periods":[{"period":out}]}}}


def snapshots(path):
    with ZipFile(path) as archive:
        for member in sorted(archive.infolist(), key=lambda item: item.filename):
            match = VERSION.search(member.filename)
            if not match:
                continue
            slot = match[1]
            if not (slot.startswith("202610") or slot.startswith("20261101-00")):
                continue
            if member.file_size > 2000000:
                raise ValueError(f"Oversized XML at {slot}")
            parsed = extract(archive.read(member), slot)
            print(json.dumps(parsed, separators=(",", ":")))


if __name__ == "__main__":
    for path in sys.argv[1:]:
        snapshots(path)

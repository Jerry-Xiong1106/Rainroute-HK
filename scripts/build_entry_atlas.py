"""Prepare the welcome-page road network and outer boundary from public HK GIS data.

Usage: python scripts/build_entry_atlas.py CENTERLINE.kmz hksar_18_district_boundary.json
Requires NumPy and Shapely.
"""
import argparse
import base64
import gzip
import json
import re
import xml.etree.ElementTree as ET
from array import array
from pathlib import Path
from sys import byteorder
from zipfile import ZipFile

import numpy as np
from shapely import LineString, make_valid, union_all
from shapely.geometry import shape

BOUNDS = 113.775, 22.105, 114.545, 22.595
SIZE = 1000, 650
PRECISION = 20
KML = "{http://www.opengis.net/kml/2.2}"
ROUTE = re.compile(r"<td>ROUTE_NUM</td>\s*<td>(\d+)</td>")
OUTPUT = Path(__file__).resolve().parents[1] / "functions" / "analysis" / "hk-entry-atlas.json"


def project(points):
    west, south, east, north = BOUNDS
    lon, lat = np.asarray(points).T
    return np.column_stack(((lon - west) * SIZE[0] / (east - west), (north - lat) * SIZE[1] / (north - south)))


def extract_roads(path):
    packed = array("H")
    seen = set()
    major_count = 0
    with ZipFile(path) as archive, archive.open("doc.kml") as kml:
        stack = []
        for event, node in ET.iterparse(kml, events=("start", "end")):
            if event == "start":
                stack.append(node)
                continue
            stack.pop()
            if node.tag != KML + "Placemark":
                continue
            major = bool(ROUTE.search(node.findtext(KML + "description", "")))
            for coords in node.iter(KML + "coordinates"):
                positions = [tuple(map(float, token.split(",")[:2])) for token in (coords.text or "").split()]
                if len(positions) < 2:
                    continue
                points = project(positions)
                # The official HK road dataset should be entirely within this display margin.
                if (points < 0).any() or (points > SIZE).any():
                    raise ValueError("Road lies outside the welcome map bounds")
                path = LineString(points).simplify(0.09)
                quantized = [tuple(p) for p in np.rint(np.asarray(path.coords) * PRECISION).astype(int)]
                vertices = [point for i, point in enumerate(quantized) if not i or point != quantized[i - 1]]
                if len(vertices) < 2:
                    continue
                forward = tuple(vertices)
                identity = min(forward, forward[::-1])
                if identity in seen:
                    continue
                seen.add(identity)
                packed.extend((len(vertices), int(major)))
                packed.extend(value for pair in vertices for value in pair)
                major_count += major
            stack[-1].remove(node)
    if byteorder != "little":
        packed.byteswap()
    return base64.b64encode(gzip.compress(packed.tobytes(), mtime=0)).decode("ascii"), len(seen), major_count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("centerlines", type=Path)
    parser.add_argument("districts", type=Path)
    args = parser.parse_args()
    features = json.loads(args.districts.read_text())["features"]
    if len(features) != 18:
        raise ValueError("Expected the 18 official district geometries")
    outline = union_all([make_valid(shape(feature["geometry"])) for feature in features])
    if outline.geom_type != "Polygon":
        raise ValueError("Expected a continuous outer boundary")
    boundary = project(outline.simplify(0.00019, preserve_topology=True).exterior.coords)
    roads, count, major = extract_roads(args.centerlines)
    if count < 10000 or major < 500:
        raise ValueError("Unexpectedly small network")
    OUTPUT.write_text(json.dumps({"roads": roads, "roadCount": count, "precision": PRECISION,
                                  "boundary": boundary.round(2).tolist()}, separators=(",", ":")) + "\n")
    print(f"Wrote {count:,} road lines, including {major:,} strategic routes, and the outer boundary")


if __name__ == "__main__":
    main()

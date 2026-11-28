"""Render the dashboard's light relief map from the LandsD 5 m ASCII grid ZIP.

Usage: python scripts/build_terrain.py runtime/landsd-dtm-5m.zip
Requires numpy, Pillow and pyproj. The output uses the atlas's WGS84 bounds.
"""
import argparse
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image
from pyproj import Transformer


WEST, SOUTH, EAST, NORTH = 113.88, 22.18, 114.42, 22.49
SIZE = 1600, 1000
# Same territory extent and aspect ratio as scripts/build_entry_atlas.py.
ENTRY_BOUNDS = 113.775, 22.105, 114.545, 22.595
ENTRY_SIZE = 1600, 1040
ASSETS = Path(__file__).resolve().parents[1] / "functions" / "analysis"


def read_elevation(file, bounds, size):
    west, south, east_bound, north_bound = bounds
    width, height = size
    longitude = west + (np.arange(width) + 0.5) * (east_bound - west) / width
    latitude = north_bound - (np.arange(height) + 0.5) * (north_bound - south) / height
    convert = Transformer.from_crs("EPSG:4326", "EPSG:2326", always_xy=True)
    east, north = convert.transform(*np.meshgrid(longitude, latitude))
    with ZipFile(file) as archive, archive.open("Whole_HK_DTM_5m.asc") as grid:
        header = dict(line.decode().lower().split() for line in (grid.readline() for _ in range(6)))
        ncols, nrows = int(header["ncols"]), int(header["nrows"])
        cell = float(header["cellsize"])
        x = (east - float(header["xllcorner"])) / cell - 0.5
        y = nrows - 0.5 - (north - float(header["yllcorner"])) / cell
        inside = (x >= 0) & (x < ncols - 1) & (y >= 0) & (y < nrows - 1)
        lo_x = max(0, int(np.floor(x[inside].min())))
        hi_x = min(ncols, int(np.floor(x[inside].max())) + 2)
        lo_y = max(0, int(np.floor(y[inside].min())))
        hi_y = min(nrows, int(np.floor(y[inside].max())) + 2)
        crop = np.empty((hi_y - lo_y, hi_x - lo_x), dtype=np.float32)
        for row in range(hi_y):
            line = grid.readline()
            if row >= lo_y:
                values = np.fromstring(line, dtype=np.float32, sep=" ")
                if values.size != ncols:
                    raise ValueError(f"Unexpected raster width in row {row}")
                crop[row - lo_y] = values[lo_x:hi_x]
    crop[crop == float(header["nodata_value"])] = np.nan
    x = np.clip(x - lo_x, 0, crop.shape[1] - 2)
    y = np.clip(y - lo_y, 0, crop.shape[0] - 2)
    ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
    dx, dy = x - ix, y - iy
    a, b, c, d = crop[iy, ix], crop[iy, ix + 1], crop[iy + 1, ix], crop[iy + 1, ix + 1]
    z = (a * (1 - dx) + b * dx) * (1 - dy) + (c * (1 - dx) + d * dx) * dy
    return np.where(inside, z, np.nan), latitude


def render(elevation, latitude, bounds, size, entry):
    west, south, east, north = bounds
    land = np.isfinite(elevation) & (elevation >= 0.8)
    z = np.nan_to_num(elevation, nan=0.0).clip(min=0)
    lat_sample = 111_132 * (north - south) / size[1]
    lon_sample = 111_320 * np.cos(np.radians(latitude.mean())) * (east - west) / size[0]
    dy, dx = np.gradient(z, lat_sample, lon_sample)
    # Northwest light plus ambient illumination. Clamp deep shadows for map readability.
    normal = np.sqrt(1 + 1.5**2 * (dx**2 + dy**2))
    light = (0.76 + 0.46 * 1.5 * (dx + dy)) / normal
    shade = np.clip((light - 0.72) * 52, -33, 25)
    palette = np.array([[246, 247, 237], [229, 238, 215], [197, 219, 189], [224, 210, 177]])
    terrain = np.stack([np.interp(z, [0, 150, 550, 950], colors) for colors in palette.T], axis=-1)
    terrain += shade[..., None]

    if entry:
        background = [232, 239, 240]
    else:
        coast = np.asarray(Image.open(ASSETS / "hk-coast.png").convert("RGB").resize(size))
        # Use the existing coarse coastline for northern land outside LandsD coverage.
        northern_land = (latitude[:, None] > 22.445) & (coast[..., 0] > 228) & (coast[..., 2] < coast[..., 0] - 12)
        background = np.where(northern_land[..., None], [241, 244, 232], [222, 239, 246])
    rgb = np.where(land[..., None], terrain, background).clip(0, 255).astype(np.uint8)
    return Image.fromarray(rgb)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--entry", action="store_true", help="Render the welcome page territory extent")
    args = parser.parse_args()
    bounds = ENTRY_BOUNDS if args.entry else (WEST, SOUTH, EAST, NORTH)
    size = ENTRY_SIZE if args.entry else SIZE
    elevation, latitude = read_elevation(args.archive, bounds, size)
    if not 930 <= np.nanmax(elevation) <= 980:
        raise ValueError("Unexpected maximum elevation in the Hong Kong atlas bounds")
    output = ASSETS / ("hk-entry-terrain.webp" if args.entry else "hk-terrain.webp")
    render(elevation, latitude, bounds, size, args.entry).save(output, "WEBP", quality=88, method=6)
    print(f"Wrote {output.name} at {size[0]} × {size[1]}; maximum {np.nanmax(elevation):.1f} m")


if __name__ == "__main__":
    main()

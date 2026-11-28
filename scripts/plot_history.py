"""Render RainRoute figures from approved detector locations and a historical summary."""

import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Polygon
import numpy as np


INK = "#162c3d"
MUTED = "#526879"
TEAL = "#005d61"
BLUE = "#225e9a"
HKT = timezone(timedelta(hours=8))
NAMES = {
    "C1": "Lion Rock Tunnel Rd",
    "C2": "Tuen Mun Rd · Ting Kau",
    "C3": "Kwun Tong Rd",
    "C4": "Gloucester Rd",
    "C5": "Pok Fu Lam Rd",
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def save(fig, path):
    fig.savefig(path.with_suffix(".png"), dpi=240, facecolor="white")
    plt.close(fig)


def plot_map(profiles, boundaries, out):
    fig = plt.figure(figsize=(10, 5.7), facecolor="white")
    ax = fig.add_axes((0.09, 0.18, 0.57, 0.65), facecolor="#f5f8f9")
    fig.text(0.069, 0.94, "RainRoute HK monitoring points", fontsize=24, weight="bold", color=INK)
    fig.text(0.07, 0.887, "Five directional traffic detectors and their matched rainfall districts", color=MUTED, fontsize=11)

    fig.text(0.68, 0.814, "Corridor / vehicle direction", weight="bold", color=INK, fontsize=10)
    for feature in boundaries["features"]:
        geometry = feature["geometry"]
        polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
        for ring, *holes in polygons:
            ax.add_patch(Polygon(ring, closed=True, facecolor="#e8eff0", edgecolor="#a9b6b0", linewidth=0.6))
            for hole in holes:
                ax.add_patch(Polygon(hole, closed=True, facecolor="#f5f8f9", edgecolor="#a9b6b0", linewidth=0.4))
    ax.set(xlim=(114.02, 114.28), ylim=(22.220, 22.405), aspect=1 / np.cos(np.deg2rad(22.31)))
    ax.set_xticks([114.05, 114.10, 114.15, 114.20, 114.25])
    ax.set_yticks([22.25, 22.30, 22.35, 22.40])
    ax.set_xticklabels(["114.05°E", "114.10°E", "114.15°E", "114.20°E", "114.25°E"])
    ax.set_yticklabels(["22.25°N", "22.30°N", "22.35°N", "22.40°N"])
    ax.tick_params(labelsize=8, colors=MUTED, length=3)
    for spine in ax.spines.values():
        spine.set_color("#b0bec4")

    for index, p in enumerate(profiles):
        cid = p["corridorId"]
        ax.scatter(p["lng"], p["lat"], s=370, c=TEAL, edgecolors="white", linewidths=1.5, zorder=3)
        ax.text(p["lng"], p["lat"], cid, weight="bold", fontsize=8, color="white", ha="center", va="center", zorder=4)
        y = 0.749 - index * 0.119
        fig.text(0.68, y, f"{cid}  {NAMES[cid]}  ·  {p['direction'][0].upper()}B", weight="bold", color=INK, fontsize=10)
        fig.text(0.68, y - 0.038, f"{p['detectorId']}  /  {p['district']}", color=MUTED, fontsize=9)

    fig.text(0.07, 0.105, "District boundaries include waters. The key lists each detector’s matched HKO rainfall district.", color=MUTED, fontsize=9)
    fig.text(0.07, 0.065, "Sources: Transport Department detector metadata; Home Affairs Department district boundaries.", color=MUTED, fontsize=8)
    save(fig, out / "five-corridor-map")


def plot_coverage(data, out):
    dates = sorted({row["date"] for row in data["daily"]})
    corridors = sorted({row["corridorId"] for row in data["coverage"]})
    if not dates:
        return
    days = {(row["corridorId"], row["date"]): row for row in data["daily"]}
    values = np.array([[100 * days[(cid, day)]["validRows"] / days[(cid, day)]["expectedRows"]
                        for day in dates] for cid in corridors])
    plotted = np.ma.masked_equal(values, 0)
    cmap = matplotlib.colormaps["GnBu"].with_extremes(bad="#eeeeee")
    fig, ax = plt.subplots(figsize=(max(7, len(dates) * 0.42 + 1.5), 3.9), layout="constrained")
    heat = ax.imshow(plotted, vmin=0, vmax=100, cmap=cmap, aspect="auto")
    ax.set(title=f"Valid 30-second speed coverage\n{data['label']}", xlabel="Day (Hong Kong time)")
    ax.set_xticks(range(len(dates)), [d[5:] for d in dates], rotation=45, ha="right")
    ax.set_yticks(range(len(corridors)), corridors)
    for i, j in np.argwhere(values == 0):
        ax.text(j, i, "×", ha="center", va="center", color=MUTED, fontsize=10)
    if len(dates) == 1:
        for i, cid in enumerate(corridors):
            row = days[(cid, dates[0])]
            if row["validRows"]:
                ax.text(0, i, f"{row['validRows']} / {row['expectedRows']}", ha="center", va="center", fontsize=10)
    fig.colorbar(heat, ax=ax, label="Percent of expected windows")
    fig.supxlabel("× = no valid speed in that corridor and day", fontsize=9, color=MUTED)
    save(fig, out / "daily-coverage")


def plot_replay(data, out):
    start = datetime(2026, 11, 18, 17, 30, tzinfo=HKT)
    times = [start + timedelta(minutes=15 * i) for i in range(8)]
    observations = data["replay"]
    if not any(slot["speedKmh"] is not None for row in observations for slot in row["slots"]):
        return
    fig, (speed, rain) = plt.subplots(2, 1, sharex=True, height_ratios=[2.1, 1],
                                      figsize=(10, 6), layout="constrained")
    amounts = np.full((len(observations), len(times)), np.nan)
    for i, (row, color, marker) in enumerate(zip(observations, [BLUE, "#ad4b19", TEAL, "#785388", "#555555"], "os^DP")):
        slots = {datetime.fromisoformat(s["start"].replace("Z", "+00:00")): s for s in row["slots"]}
        speed.plot(range(len(times)), [slots.get(t, {}).get("speedKmh") for t in times],
                   marker=marker, color=color, label=row["corridorId"])
        for j, time in enumerate(times):
            slot = slots.get(time, {})
            matched = slot.get("rain")
            if matched is None:
                label = "—"
            else:
                amounts[i, j] = matched["mm"]
                label = f"{matched['mm']:g}"
                if slot["rainClass"] in {"mixed", "unmatched"}:
                    label += "†"
            rain.text(j, i, label, ha="center", va="center", color=INK, fontsize=9)
    cmap = matplotlib.colors.ListedColormap(["#ffffff", "#b9ddee"]).with_extremes(bad="#eeeeee")
    rain.imshow(np.where(np.isnan(amounts), np.nan, amounts > 0), vmin=0, vmax=1, cmap=cmap, aspect="auto")
    rain.set_yticks(range(len(observations)), [row["corridorId"] for row in observations])
    rain.set_xticks(range(len(times)), [time.strftime("%H:%M") for time in times])
    rain.set_xticks(np.arange(-0.5, len(times), 1), minor=True)
    rain.set_yticks(np.arange(-0.5, len(observations), 1), minor=True)
    rain.grid(which="minor", color="#c4cfd3", linewidth=0.7)
    rain.tick_params(which="minor", bottom=False, left=False)
    speed.legend(loc="best", ncols=len(observations), frameon=False)
    speed.set_ylabel("Weighted speed (km/h)")
    rain.set_ylabel("District max (mm / 1 h)")
    rain.set_xlabel("Hong Kong time · 15-minute slot start")
    speed.grid(axis="y", alpha=0.22)
    fig.suptitle(f"18 Nov 2026 evening peak replay\n{data['label']}", fontsize=15, color=INK)
    fig.supxlabel("Rain shows the last valid match in each slot. — = no match. † = mixed rain or partial match.", fontsize=9, color=MUTED)
    save(fig, out / "2026-11-18-evening-replay")


def plot_comparison(data, out):
    pairs = {(row["period"], row["corridorId"], row["clock"]): row for row in data["matchedClocks"]
             if row["differenceKmh"] is not None}
    if not pairs:
        return
    corridors = sorted({row["corridorId"] for row in data["coverage"]})
    limit = max(1, max(abs(row["differenceKmh"]) for row in pairs.values()))
    cmap = matplotlib.colormaps["RdBu"].with_extremes(bad="#f0f1f2")
    fig, axes = plt.subplots(2, 1, figsize=(10, 7.2), layout="constrained")
    for ax, period, start_minute, title in zip(axes, ["am", "pm"], [450, 1050], ["Morning peak", "Evening peak"]):
        minutes = range(start_minute, start_minute + 120, 15)
        clocks = [f"{m // 60:02}:{m % 60:02}" for m in minutes]
        differences = np.full((len(corridors), len(clocks)), np.nan)
        for i, cid in enumerate(corridors):
            for j, clock in enumerate(clocks):
                entry = pairs.get((period, cid, clock))
                if entry is None:
                    ax.text(j, i, "—", ha="center", va="center", color=MUTED, fontsize=9)
                    continue
                value = entry["differenceKmh"]
                differences[i, j] = value
                nwet, ndry = entry["wet"]["validSlots"], entry["dry"]["validSlots"]
                color = "white" if abs(value) > 0.70 * limit else INK
                ax.text(j, i, f"{value:+.1f}\n{nwet} / {ndry}", ha="center", va="center", color=color, fontsize=8)
        heat = ax.imshow(differences, vmin=-limit, vmax=limit, cmap=cmap, aspect="auto")
        ax.set_title(title, loc="left", fontsize=11, color=INK)
        ax.set_xticks(range(len(clocks)), clocks)
        ax.set_yticks(range(len(corridors)), corridors)
        ax.set_xticks(np.arange(-0.5, len(clocks), 1), minor=True)
        ax.set_yticks(np.arange(-0.5, len(corridors), 1), minor=True)
        ax.grid(which="minor", color="white", linewidth=1.2)
        ax.tick_params(which="minor", bottom=False, left=False)
    fig.colorbar(heat, ax=axes, label="Wet minus dry speed (km/h)", shrink=0.85)
    fig.suptitle(f"Wet and dry speed at the same clock time\n{data['label']}", fontsize=15, color=INK)
    fig.supxlabel("Hong Kong time. Each cell shows the speed difference and wet / dry slot counts. — = unavailable.",
                  fontsize=9, color=MUTED)
    save(fig, out / "peak-wet-dry")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--boundaries", type=Path)
    parser.add_argument("--summary", type=Path)
    args = parser.parse_args()
    if not (args.boundaries or args.summary):
        parser.error("Provide --boundaries, --summary, or both")
    args.out.mkdir(parents=True, exist_ok=True)
    if args.boundaries:
        config = Path(__file__).resolve().parents[1] / "config" / "corridors.json"
        plot_map(read_json(config), read_json(args.boundaries), args.out)
    if args.summary:
        data = read_json(args.summary)
        plot_coverage(data, args.out)
        plot_replay(data, args.out)
        plot_comparison(data, args.out)


if __name__ == "__main__":
    main()

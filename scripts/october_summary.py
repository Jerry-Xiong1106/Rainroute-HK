"""Recompute descriptive rain rankings and traffic-supported replay candidates."""
import csv
import gzip
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/2026-10"
HOUR = timedelta(hours=1)
HK = ZoneInfo("Asia/Hong_Kong")
HOLIDAYS = {"2026-10-01", "2026-10-19"}
PROFILES = json.loads((ROOT / "config/corridors.json").read_text(encoding="utf-8"))
IDS = [p["corridorId"] for p in PROFILES]


def hk(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(HK)


def category(t):
    if t.date().isoformat() in HOLIDAYS:
        return "公众假期"
    return "周末" if t.weekday() >= 5 else "工作日"


def save(name, records):
    with (DATA / name).open("w", newline="") as f:
        writer = csv.DictWriter(f, records[0], lineterminator="\n")
        writer.writeheader()
        writer.writerows(records)


def metrics(items):
    values = [(t, v) for t, v in items if v is not None]
    wet = [(t, v) for t, v in values if v > 0]
    peak_time, peak = max(wet, key=lambda x: x[1], default=(None, 0))
    longest, streak, last = 0, 0, None
    run_start = run_end = change_start = change_end = None
    change = None
    for t, v in items:
        adjacent = last is not None and t - last[0] == HOUR
        if adjacent and last[1] is not None and v is not None:
            diff = v - last[1]
            if change is None or abs(diff) > abs(change):
                change_start, change_end, change = last[0], t, diff
        streak = (streak + 1 if adjacent else 1) if v is not None and v > 0 else 0
        if streak > longest:
            longest, run_start, run_end = streak, t - streak * HOUR, t
        last = (t, v)
    iso = lambda t: t.isoformat() if t else ""
    return dict(expected=len(items), known=len(values), wet=len(wet), wetPct=round(100*len(wet)/len(values),2) if values else "",
                peakMm=peak if values else "", peakEnd=iso(peak_time), longestHours=longest,
                runStart=iso(run_start), runEnd=iso(run_end), changeMm=change,
                changeFromEnd=iso(change_start), changeToEnd=iso(change_end))


def main():
    series = defaultdict(list)
    for x in csv.DictReader((DATA / "weather-hourly.csv").open()):
        series[x["corridorId"]].append((hk(x["windowEnd"]), float(x["rainMaxMm"]) if x["rainMaxMm"] else None))
    td = defaultdict(Counter)
    valid_bins = defaultdict(Counter)
    with gzip.open(DATA / "traffic-30s.csv.gz", "rt") as f:
        for x in csv.DictReader(f):
            c, t = x["corridorId"], hk(x["observedAt"])
            td[c][x["quality"]] += 1
            if x["quality"] == "valid":
                # Half-open query buckets starting at :00/:15/:30/:45.
                valid_bins[c][t.replace(minute=t.minute//15*15, second=0)] += 1
    groups = ["全月"] + [f"W{n}" for n in range(40,45)] + ["工作日", "周末", "公众假期"]
    rows, daily, candidates = [], [], []
    quarter = timedelta(minutes=15)
    for c in IDS:
        items = sorted(series[c])
        assert len(items) == 744 and all(b[0]-a[0] == HOUR for a,b in zip(items,items[1:]))
        for g in groups:
            subset = [(t,v) for t,v in items if g in ("全月", f"W{t.isocalendar().week}", category(t))]
            rows.append(dict(group=g, corridorId=c, **metrics(subset)))
        for day in range(1,32):
            daily.append(dict(date=f"2026-10-{day:02}",corridorId=c,**metrics([(t,v) for t,v in items if t.day == day])))
        for (t,a),(u,b) in zip(items,items[1:]):
            if a is None or b is None or a == b or category(t) != category(u): continue
            end = u+HOUR
            if end.month != 10 or category(end-timedelta(microseconds=1)) != category(t): continue
            n = [valid_bins[c][t+i*quarter] for i in range(8)]
            if min(n) == 0: continue
            full = sum(all(valid_bins[route][t+i*quarter] for i in range(8)) for route in IDS)
            candidates.append(dict(corridorId=c,dayType=category(t),replayFrom=t.isoformat(),replayTo=end.isoformat(),
                                   firstMm=a,secondMm=b,changeMm=b-a,validTraffic=sum(n),
                                   eligibleCorridors=full,minValidPerQuarter=min(n)))
    candidates.sort(key=lambda r:(-abs(r["changeMm"]),-r["eligibleCorridors"],-r["validTraffic"],r["replayFrom"],r["corridorId"]))
    save("group-summary.csv",rows)
    save("daily-summary.csv",daily)
    save("replay-windows.csv",candidates)
    route_rows = []
    for c in IDS:
        counts=td[c]
        route_rows.append(dict(corridorId=c,trafficRows=sum(counts.values()),valid=counts["valid"],missing=counts["missing"],
                               noVehicles=counts["no_vehicles"],partial=counts["partial"]))
    save("traffic-coverage.csv",route_rows)
    def fmt(s):
        return hk(s).strftime("%m-%d %H:%M") if s else "—"
    def peak_text(r):
        if not r["peakEnd"]: return "无已知正雨量窗口"
        end = hk(r["peakEnd"])
        return f'{r["corridorId"]} · {(end-HOUR):%m-%d %H:%M}–{end:%H:%M} · {r["peakMm"]:g} mm'
    def run_text(r):
        return f'{r["corridorId"]} · {fmt(r["runStart"])} 至 {fmt(r["runEnd"])} · {r["longestHours"]} 窗' if r["longestHours"] else "无已知连续湿窗"
    lines = ["# 2026 年 10 月五走廊降雨与车速", "", "香港时间。首选回放按相邻两份公报的分区最大雨量绝对变化排序，并要求同一走廊在回放的八个 15 分钟段均有有效车速。下表的雨量用于公报结束后的一小时交通匹配。", "",
             "| 分组 | 走廊 | 回放时段（香港时间） | 两窗雨量 | 变化 | 有效交通记录 | 八段均有记录的走廊 |",
             "|---|---|---|---:|---:|---:|---:|"]
    for g in ("全月","工作日","周末","公众假期"):
        r = next((r for r in candidates if g=="全月" or r["dayType"]==g),None)
        if r:
            lines.append(f'| {g} | {r["corridorId"]} | {fmt(r["replayFrom"])} 至 {fmt(r["replayTo"])} | {r["firstMm"]:g} → {r["secondMm"]:g} mm | {r["changeMm"]:+g} mm | {r["validTraffic"]} | {r["eligibleCorridors"]}/5 |')
        else: lines.append(f"| {g} | — | 未找到满足覆盖要求的非零变化 | — | — | — | — |")
    lines += ["","## 全月、逐周及日型","","周一至周日为一个自然周，首尾周只取十月。工作日指周一至周五并扣除 10 月 1 日和 19 日两个公众假期。周末为周六及周日。每个小时归入窗口结束时间所在日；首窗从 9 月 30 日 23:45 开始，末窗于 10 月 31 日 23:45 结束。以下按单一分区排名，并列显示最早者，再按走廊编号。","","| 分组 | 已知湿窗 / 已知区小时 | 最高小时雨量 | 最长连续湿窗 | 最大相邻变化（两窗结束时刻） |","|---|---:|---|---|---|"]
    labels={"W40":"10/01–04","W41":"10/05–11","W42":"10/12–18","W43":"10/19–25","W44":"10/26–31"}
    for g in groups:
        sub = [r for r in rows if r["group"]==g]
        p = min(sub,key=lambda r:(-r["peakMm"],r["peakEnd"],r["corridorId"]))
        l = min(sub,key=lambda r:(-r["longestHours"],r["runStart"],r["corridorId"]))
        delta = min(sub,key=lambda r:(-abs(r["changeMm"] or 0),r["changeFromEnd"],r["corridorId"]))
        change = (f'{delta["corridorId"]} · {fmt(delta["changeFromEnd"])} → {fmt(delta["changeToEnd"])} · {delta["changeMm"]:+g} mm'
                  if delta["changeMm"] else "已知相邻窗口无变化")
        wet,known=sum(r["wet"] for r in sub),sum(r["known"] for r in sub)
        lines.append(f'| {labels.get(g,g)} | {wet}/{known}（{wet/known:.1%}） | {peak_text(p)} | {run_text(l)} | {change} |')
    rolling = []
    for first_day in range(1, 26):
        window = [r for r in daily if first_day <= int(r["date"][-2:]) < first_day + 7]
        rolling.append((sum(r["wet"] for r in window), sum(r["known"] for r in window), first_day))
    best = max(rolling)
    ties = sorted(r[2] for r in rolling if r[0] == best[0])
    ranges = "、".join(f"10 月 {d}–{d+6} 日" for d in ties)
    lines += ["", f"**完整七天的选择。** 逐日移动七天窗口，{ranges}并列检出最多湿窗（各 {best[0]} 个区小时）。按可判窗口数优先，建议选 10 月 {best[2]}–{best[2]+6} 日，可判 {best[1]}/840 个区小时。"]
    lines += ["","## 五条走廊各自的十月覆盖","","| 走廊及分区 | 有效 / 全部交通记录 | 有雨 / 可判雨量窗 | 小时峰值 | 最长连湿 |","|---|---:|---:|---|---|"]
    for p in PROFILES:
        c=p["corridorId"]; r=next(r for r in rows if r["group"]=="全月" and r["corridorId"]==c)
        lines.append(f'| {c} {p["name"]} · {p["district"]} | {td[c]["valid"]:,} / {sum(td[c].values()):,} | {r["wet"]}/{r["known"]} | {peak_text(r)} | {run_text(r)} |')
    lines += ["","[数据、字段、复算命令与限制](README.md) · [每周每条走廊的完整统计](group-summary.csv) · [所有符合条件的回放](replay-windows.csv)"]
    (DATA/"analysis.md").write_text("\n".join(lines)+"\n")


if __name__ == "__main__":
    main()

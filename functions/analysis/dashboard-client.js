(() => {
    'use strict';

    const byId = id => document.getElementById(id);
    const controls = ['corridor', 'range', 'period', 'refresh'].map(byId);
    const [corridorFilter, rangeFilter, periodFilter, refresh] = controls;
    const sample = window.rainrouteSample;
    const pageQuery = new URLSearchParams(window.location.search);
    const fixedRange = pageQuery.has('from') || pageQuery.has('to');
    const number = (value, digits = 1) => value == null ? '—' :
        Number(value).toLocaleString('en-HK', {maximumFractionDigits: digits});
    const clock = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });
    const shortClock = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    const fullTime = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
    const time = value => value ? fullTime.format(new Date(value)) : '—';
    const speed = value => value == null ? '暂无有效车速' : number(value) + ' km/h';
    const qualities = {valid: '有效', partial: '部分车道缺测', missing: '缺测', no_vehicles: '无车辆', timestamp_unverified: '时间戳待核验'};
    const directions = {northbound: '北行', southbound: '南行', eastbound: '东行', westbound: '西行'};
    const hasPeriod = slot => periodFilter.value === 'all' || slot.period === periodFilter.value;
    const asTimestamp = value => new Date(value).valueOf();
    const inRange = (slot, start, end, duration) => {
        const time = asTimestamp(slot.start);
        return time < end && time + duration > start;
    };
    const canvas = byId('plot');
    const plotMessage = byId('plot-message');
    const traceControl = byId('trace-control');
    const traceSlider = byId('trace-slider');
    let result = null;
    let chosen = new Set();
    let initialized = false;
    let traceKey;
    let traceIndex = 0;
    let tracePointer;
    let drawTrace;
    let loading = false;
    let featured = null;
    let reloadRequested = false;
    let applyQueryFilters = true;

    function create(tag, text, classes) {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        if (classes) el.className = classes;
        return el;
    }

    function setStatus(message, state) {
        const status = byId('status');
        status.textContent = message;
        status.dataset.state = state;
    }

    function setupFilters() {
        const old = corridorFilter.value;
        const profiles = result.corridors.map(item => item.profile);
        corridorFilter.replaceChildren(...profiles.map(p =>
            new Option(p.corridorId + ' · ' + p.name, p.corridorId)));
        if (profiles.some(p => p.corridorId === old)) corridorFilter.value = old;
        corridorFilter.disabled = false;
        if (!initialized) {
            chosen = new Set(profiles.slice(0, 3).map(p => p.corridorId));
            initialized = true;
        }
        const options = byId('compare-options');
        options.replaceChildren(create('legend', '比较走廊'));
        for (const {corridorId, name} of profiles) {
            const label = create('label');
            const checkbox = create('input');
            checkbox.type = 'checkbox';
            checkbox.value = corridorId;
            checkbox.checked = chosen.has(corridorId);
            checkbox.addEventListener('change', () => {
                if (checkbox.checked) chosen.add(corridorId);
                else chosen.delete(corridorId);
                renderComparison();
            });
            label.append(checkbox, document.createTextNode(corridorId + ' ' + name));
            options.append(label);
        }
    }

    function selectCorridor(id) {
        corridorFilter.value = id;
        render();
    }

    function renderCorridors() {
        const list = byId('corridor-list');
        list.replaceChildren();
        const mapEl = byId('map');
        if (!result) {
            mapEl.replaceChildren(create('span', '等待观测数据'));
            return;
        }
        mapEl.replaceChildren(window.rainrouteVisuals.atlas(result.corridors.map(({profile, latest}) => ({
            profile, active: profile.corridorId === corridorFilter.value, missing: latest?.speedKmh == null,
            detail: speed(latest?.speedKmh)
        })), selectCorridor));
        for (const {profile: p, latest} of result.corridors) {
            const btn = create('button');
            btn.type = 'button';
            const selected = corridorFilter.value === p.corridorId;
            btn.setAttribute('aria-pressed', String(selected));
            btn.addEventListener('click', () => selectCorridor(p.corridorId));
            const details = create('span', p.name);
            const datum = latest ? time(latest.observedAt) + ' · ' + (qualities[latest.quality] || latest.quality)
                : '该查询区间暂无观测';
            details.append(create('small', datum));
            btn.append(create('strong', p.corridorId), details, create('span', speed(latest?.speedKmh), 'speed'));
            const item = create('li');
            item.append(btn);
            list.append(item);
        }
    }

    function renderAudit(audit) {
        const dl = byId('audit-fields');
        dl.replaceChildren();
        if (!audit) {
            dl.append(create('div', '当前走廊和时段暂无可核对的原始车速点。'));
            return;
        }
        const fields = [
            ['探测器与方向', audit.linkId + ' · ' + (directions[audit.direction] || audit.direction)],
            ['车速观测结束时间', time(audit.observedAt)],
            ['原始车速与有效车辆数', number(audit.speedKmh, 2) + ' km/h · ' +
                number(audit.speedVehicleCount) + ' 辆'],
            ['分区最大雨量及观测窗口', audit.rain
                ? audit.district + ' · ' + number(audit.rain.mm) + ' mm · ' +
                    time(audit.rain.windowStart) + ' 至 ' + time(audit.rain.windowEnd)
                : audit.district + ' · 未匹配到有效雨量窗口']
        ];
        for (const [index, [label, value]] of fields.entries()) {
            const field = create('div');
            field.append(create('dt', label), create('dd', value, index >= 2 ? 'emphasis' : ''));
            dl.append(field);
        }
    }

    function renderTrend() {
        const selected = result?.corridors.find(item => item.profile.corridorId === corridorFilter.value);
        const audit = periodFilter.value === 'all' ? selected?.audit : selected?.auditByPeriod?.[periodFilter.value];
        renderAudit(audit);
        byId('trend-title').textContent = selected ? selected.profile.name : '车速与分区雨量';
        const from = asTimestamp(result?.from);
        const to = asTimestamp(result?.to);
        const interval = (result?.slotMinutes ?? 15) * 60000;
        const scoped = selected?.slots.filter(slot => hasPeriod(slot) && inRange(slot, from, to, interval)) || [];
        const slots = scoped.filter(slot => slot.speedKmh != null);
        const observed = scoped.reduce((n, slot) => n + slot.observedCount, 0);
        const valid = slots.reduce((n, slot) => n + slot.validCount, 0);
        const lowerBound = from % interval === 0 ? new Date(from + 1) : result?.from;
        const expected = result && window.rainrouteAnalytics.expectedWindows(lowerBound, result.to, periodFilter.value);
        plotMessage.textContent = slots.length ? valid + ' 个有效 · ' + observed + ' 个入库 · ' + expected + ' 个预计窗口'
            : (result ? '此走廊和时段暂无有效车速' : '暂无可展示的观测数据');
        canvas.parentElement.dataset.validPoints = String(slots.length);
        traceControl.hidden = !slots.length;
        tracePointer = null;
        drawTrace = null;
        if (!slots.length) {
            canvas.setAttribute('aria-label', '当前筛选没有有效车速');
            canvas.hidden = true;
            return;
        }
        canvas.hidden = false;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (width < 100 || !height) return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        const ctx = canvas.getContext('2d');
        ctx.scale(ratio, ratio);
        const left = 45, right = width - 17, top = 30, speedBottom = Math.round(height * .58);
        const rainTop = speedBottom + 33, bottom = height - 28;
        const speedMax = Math.max(20, Math.ceil(Math.max(...slots.map(s => s.speedKmh), audit?.speedKmh ?? 0) / 20) * 20);
        const rainPeak = Math.max(0, ...slots.map(slot => slot.rain?.mm ?? 0));
        const step = rainPeak >= 9 ? 10 : 1;
        const rainMax = Math.max(1, Math.ceil(rainPeak / step) * step);
        const x = timestamp => left + (Math.max(from, Math.min(to, timestamp)) - from) / (to - from) * (right - left);
        const sy = value => speedBottom - value / speedMax * (speedBottom - top);
        const ry = value => bottom - value / rainMax * (bottom - rainTop);
        const center = start => (Math.max(from, start) + Math.min(to, start + interval)) / 2;
        const byTime = new Map(slots.map(slot => [asTimestamp(slot.start), slot]));
        const timeline = [];
        for (let time = Math.floor(from / interval) * interval; time < to; time += interval) {
            if (hasPeriod({period: window.rainrouteAnalytics.period(time)})) timeline.push(time);
        }
        const key = [result.from, result.to, selected.profile.corridorId, periodFilter.value].join('|');
        if (key !== traceKey) {
            const auditSlot = audit ? Math.floor((asTimestamp(audit.observedAt) - 1) / interval) * interval : NaN;
            const first = audit ? auditSlot : asTimestamp(slots[0].start);
            traceIndex = Math.max(0, timeline.indexOf(first));
            traceKey = key;
        }
        traceSlider.max = String(timeline.length - 1);
        const labels = {wet: '有雨', dry: '无雨', mixed: '雨况混合', unmatched: '未完全匹配'};
        const font = '11px "Atkinson Hyperlegible Next", "Microsoft YaHei UI", sans-serif';
        const numberFont = '11px Consolas, monospace';
        const line = (ax, ay, bx, by, color, weight = 1) => {
            ctx.strokeStyle = color;
            ctx.lineWidth = weight;
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
        };
        const dot = (cx, cy, r, color, stroke) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
            if (stroke) {
                ctx.strokeStyle = stroke;
                ctx.lineWidth = 2;
                ctx.stroke();
            }
        };

        drawTrace = () => {
            const current = timeline[traceIndex];
            const slot = byTime.get(current);
            const label = clock.format(new Date(current)) + ' 起';
            traceSlider.value = String(traceIndex);
            traceSlider.setAttribute('aria-valuetext', label);
            const readings = [
                ['15 分钟时段', label + (slot ? ' · ' + slot.validCount + ' 个有效观测' : ' · 车速缺测')],
                ['加权车速', slot ? speed(slot.speedKmh) : '—'],
                ['分区雨量', slot?.rain ? number(slot.rain.mm) + ' mm · ' + labels[slot.rainClass] +
                    ' · 截至 ' + clock.format(new Date(slot.rain.windowEnd)) : '未匹配到雨量']
            ];
            byId('trace-readings').replaceChildren(...readings.map(([title, value]) => {
                const field = create('div', title);
                field.append(create('strong', value));
                return field;
            }));

            ctx.clearRect(0, 0, width, height);
            ctx.fillStyle = '#f0f5fa';
            ctx.fillRect(left, rainTop, right - left, bottom - rainTop);
            ctx.fillStyle = '#e7f2ea';
            const selectedStart = x(current);
            const selectedWidth = Math.max(2, x(current + interval) - selectedStart);
            ctx.fillRect(selectedStart, top, selectedWidth, speedBottom - top);
            ctx.fillStyle = '#deebf3';
            ctx.fillRect(selectedStart, rainTop, selectedWidth, bottom - rainTop);
            ctx.fillStyle = '#53665e';
            ctx.font = font;
            ctx.fillText('车速 · km/h', left, top - 12);
            ctx.fillText('过去一小时分区最大雨量 · mm', left, rainTop - 11);
            const rule = (y, value) => {
                line(left, y, right, y, '#d9e4db');
                ctx.fillStyle = '#53665e';
                ctx.font = numberFont;
                ctx.fillText(String(value), 5, y + 4);
            };
            for (const n of [0, speedMax / 2, speedMax]) rule(sy(n), n);
            for (const n of [0, rainMax]) rule(ry(n), n);
            line(x(center(current)), top, x(center(current)), bottom, '#86a697');

            for (const time of timeline) {
                const match = byTime.get(time)?.rain;
                const bx = x(time);
                const barWidth = Math.max(1, x(time + interval) - bx - 2);
                if (!match) {
                    ctx.fillStyle = '#77868d';
                    if (timeline.length <= 32) ctx.fillText('×', x(center(time)) - 3, bottom - 3);
                    else ctx.fillRect(bx + 1, bottom - 1, barWidth, 1);
                } else {
                    const y = match.mm ? ry(match.mm) : bottom - 2;
                    ctx.fillStyle = match.mm ? '#5589b4' : '#9ab5ca';
                    ctx.fillRect(bx + 1, y, barWidth, bottom - y);
                }
            }
            let previous = null;
            for (const item of slots) {
                const stamp = asTimestamp(item.start);
                const px = x(center(stamp));
                const py = sy(item.speedKmh);
                if (previous && stamp - previous.stamp === interval) {
                    line(previous.px, previous.py, px, py, '#0b7163', 2.2);
                }
                dot(px, py, stamp === current ? 4.5 : 3, '#0b7163', stamp === current ? '#fdfef9' : null);
                previous = {stamp, px, py};
            }
            if (audit) dot(x(asTimestamp(audit.observedAt)), sy(audit.speedKmh), 5.5, '#fdfef9', '#a15424');
            ctx.fillStyle = '#53665e';
            ctx.font = numberFont;
            const ticks = width < 410 ? 3 : 6;
            const offsets = [30000, 60000, 120000, 300000, 600000, 900000, 1800000, 3600000, 7200000, 10800000, 14400000, 21600000];
            const spacing = offsets.find(value => value >= (to - from) / ticks) ?? (to - from) / ticks;
            const stamps = [from];
            for (let t = from + spacing; t < to - spacing * .5; t += spacing) stamps.push(t);
            stamps.push(to);
            for (const stamp of stamps) {
                const tick = (to - from < 600000 ? shortClock : clock).format(new Date(stamp));
                const bound = ctx.measureText(tick).width;
                ctx.fillText(tick, Math.min(width - bound, Math.max(0, x(stamp) - bound / 2)), height - 8);
            }
        };
        tracePointer = offset => {
            if (offset < left || offset > right) return;
            const nearest = timeline.reduce((best, time, index) => Math.abs(x(center(time)) - offset) <
                Math.abs(x(center(timeline[best])) - offset) ? index : best, 0);
            if (nearest !== traceIndex) {
                traceIndex = nearest;
                drawTrace();
            }
        };
        drawTrace();
        canvas.setAttribute('aria-label', selected.profile.name + '车速与雨量轨道。缺测车速断线。');
    }

    function renderComparison() {
        const from = asTimestamp(result?.from), to = asTimestamp(result?.to);
        const interval = (result?.slotMinutes ?? 15) * 60000;
        const items = result?.corridors.filter(item => chosen.has(item.profile.corridorId)).map(item => ({
            ...item, slots: item.slots.filter(slot => inRange(slot, from, to, interval))
        })) || [];
        const table = byId('comparison-rows');
        table.replaceChildren();
        for (const input of byId('compare-options').querySelectorAll('input')) {
            input.disabled = !result || (chosen.size >= 3 && !input.checked);
        }
        if (!items.length) {
            byId('compare-status').textContent = result ? '请选择至少一条走廊。' : '等待有效观测。';
            return;
        }
        const summary = window.rainrouteAnalytics.compare(items, periodFilter.value);
        const periodLabel = summary.commonCount === 1 ? time(summary.first) + '（桶起点）'
            : time(summary.first) + ' 至 ' + time(summary.last) + '（首末桶起点）';
        byId('compare-status').textContent = summary.commonCount
            ? '共同有效时段 ' + summary.commonCount + ' 个 · ' + periodLabel
            : '当前选择没有共同有效时段，请缩小走廊范围或切换时段。';
        for (const row of summary.rows) {
            const tr = create('tr');
            const name = create('th', row.profile.corridorId + ' ' + row.profile.name);
            name.scope = 'row';
            tr.append(name, create('td', String(row.availableSlots)));
            for (const group of [row.overall, row.wet, row.dry]) {
                const cell = create('td', speed(group.speedKmh));
                if (group.count) cell.append(create('small', group.count + ' 个车速窗口 · ' + group.rainWindows + ' 个雨量窗口'));
                tr.append(cell);
            }
            table.append(tr);
        }
    }

    function render() {
        renderCorridors();
        renderTrend();
        renderComparison();
    }

    function updatePeriodOptions() {
        const from = asTimestamp(result?.from);
        const interval = (result?.slotMinutes ?? 15) * 60000;
        const lowerBound = from % interval === 0 ? new Date(from + 1) : result?.from;
        for (const option of periodFilter.options) {
            option.disabled = Boolean(result && option.value !== 'all' &&
                !window.rainrouteAnalytics.expectedWindows(lowerBound, result.to, option.value));
            option.label = option.textContent + (option.disabled ? '（本区间不适用）' : '');
        }
        if (periodFilter.selectedOptions[0]?.disabled) periodFilter.value = 'all';
    }

    async function load() {
        if (loading) {
            reloadRequested = true;
            return;
        }
        const activeCase = featured;
        loading = true;
        refresh.disabled = true;
        rangeFilter.disabled = true;
        byId('raw-link').hidden = true;
        setStatus('正在读取观测数据…', 'loading');
        try {
            if (activeCase) {
                result = window.rainrouteAnalytics.analyze(activeCase.observations);
                const corridor = result.corridors.find(item => item.profile.corridorId === activeCase.auditCorridorId);
                corridor.audit = activeCase.audit;
                corridor.auditByPeriod[window.rainrouteAnalytics.period(asTimestamp(activeCase.audit.observedAt) - 1)] =
                    activeCase.audit;
                byId('mode').textContent = '已保存观测 · 事件回放';
            } else if (sample) {
                result = window.rainrouteAnalytics.analyze(sample);
            } else {
                const to = new Date();
                const query = new URLSearchParams({mode: 'live'});
                if (fixedRange) {
                    query.set('from', pageQuery.get('from') ?? '');
                    query.set('to', pageQuery.get('to') ?? '');
                } else if (rangeFilter.value === 'replay') {
                    query.set('from', '2026-11-18T17:30:00+08:00');
                    query.set('to', '2026-11-18T19:30:00+08:00');
                } else {
                    query.set('from', new Date(+to - Number(rangeFilter.value) * 3600000).toISOString());
                    query.set('to', to.toISOString());
                }
                byId('mode').textContent = fixedRange || rangeFilter.value === 'replay'
                    ? '已入库观测 · 固定时段' : '实时观测';
                const response = await fetch('/rainroute/api/analysis?' + query, {
                    cache: 'no-store', signal: AbortSignal.timeout(15000)
                });
                if (!response.ok) throw new Error(response.status === 503 ? '数据库暂不可用' : '查询失败（HTTP ' + response.status + '）');
                result = await response.json();
                byId('raw-link').href = '/rainroute/api/observations?' + query;
                byId('raw-link').hidden = false;
            }
            setupFilters();
            if (activeCase) {
                corridorFilter.value = activeCase.corridorId;
                periodFilter.value = 'all';
            } else if (applyQueryFilters) {
                const corridor = pageQuery.get('corridor');
                const requestedPeriod = pageQuery.get('period');
                if (result.corridors.some(item => item.profile.corridorId === corridor)) corridorFilter.value = corridor;
                if ([...periodFilter.options].some(option => option.value === requestedPeriod)) periodFilter.value = requestedPeriod;
                applyQueryFilters = false;
            }
            const covered = result.corridors.filter(item => item.latest).length;
            let emptyMessage = '';
            if (result.status === 'empty') {
                emptyMessage = !sample && !fixedRange && rangeFilter.value === 'replay'
                    ? '本机暂无回放观测，请先恢复正式快照 · ' : '该区间暂无交通观测 · ';
            }
            setStatus(emptyMessage +
                time(result.from) + ' 至 ' + time(result.to) + ' · 走廊覆盖 ' + covered +
                ' / ' + result.corridors.length + ' 条', result.status);
        } catch (error) {
            result = null;
            corridorFilter.disabled = true;
            setStatus(error.message + '。请检查采集状态后重试。', 'error');
        } finally {
            updatePeriodOptions();
            loading = false;
            refresh.disabled = false;
            rangeFilter.disabled = false;
            if (reloadRequested) {
                reloadRequested = false;
                load();
            } else {
                render();
            }
        }
    }

    byId('mode').textContent = sample ? '真实历史样本 · 非实时' : '实时观测';
    if (fixedRange && !sample) {
        byId('mode').textContent = '已入库观测 · 固定时段';
        byId('range-label').hidden = true;
    }
    if (sample) {
        for (const id of ['range-label', 'refresh', 'raw-link', 'status-link']) byId(id).hidden = true;
    }
    refresh.addEventListener('click', load);
    rangeFilter.addEventListener('change', () => {
        featured = null;
        rangeFilter.querySelector('option[value="archive"]')?.remove();
        window.dispatchEvent(new Event('rainroute:live'));
        load();
    });
    window.addEventListener('rainroute:feature', event => {
        featured = event.detail;
        if (!rangeFilter.querySelector('option[value="archive"]')) {
            const option = new Option('所选历史档案', 'archive');
            option.disabled = true;
            rangeFilter.append(option);
        }
        rangeFilter.value = 'archive';
        load();
    });
    corridorFilter.addEventListener('change', render);
    periodFilter.addEventListener('change', render);
    canvas.addEventListener('pointermove', event => tracePointer?.(event.offsetX));
    canvas.addEventListener('click', event => tracePointer?.(event.offsetX));
    traceSlider.addEventListener('input', () => {
        traceIndex = Number(traceSlider.value);
        drawTrace?.();
    });
    new ResizeObserver(renderTrend).observe(byId('plot-wrap'));
    window.addEventListener('load', renderCorridors, {once: true});
    window.addEventListener('rainroute:observe', () => {
        if (!result && !loading) load();
    });
    if (!window.rainrouteHistory || fixedRange) load();
})();

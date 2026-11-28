(() => {
    'use strict';
    const {t} = window.rainrouteI18n;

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
    const speed = value => value == null ? t('暂无有效车速') : number(value) + ' km/h';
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
    let corridorAtlas;
    let nextMapState;
    let statusMessage = () => t('正在读取观测数据…');
    let reloadRequested = false;
    let applyQueryFilters = true;

    function create(tag, text, classes) {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        if (classes) el.className = classes;
        return el;
    }

    function setStatus(message, state) {
        statusMessage = message;
        byId('status').textContent = statusMessage();
        byId('status').dataset.state = state;
    }

    function renderMode() {
        const mode = featured ? '已保存观测 · 事件回放' : sample ? '真实历史样本 · 非实时'
            : fixedRange || rangeFilter.value === 'replay' ? '已入库观测 · 固定时段' : '实时观测';
        byId('mode').textContent = t(mode);
    }

    function setupFilters() {
        const old = corridorFilter.value;
        const profiles = result.corridors.map(item => item.profile);
        corridorFilter.replaceChildren(...profiles.map(p =>
            new Option(p.corridorId + ' · ' + t(p.name), p.corridorId)));
        if (profiles.some(p => p.corridorId === old)) corridorFilter.value = old;
        corridorFilter.disabled = false;
        if (!initialized) {
            chosen = new Set(profiles.slice(0, 3).map(p => p.corridorId));
            initialized = true;
        }
        const options = byId('compare-options');
        options.replaceChildren(create('legend', t('比较走廊')));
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
            label.append(checkbox, document.createTextNode(corridorId + ' ' + t(name)));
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
            corridorAtlas?.dispose();
            corridorAtlas = null;
            mapEl.replaceChildren(create('span', t('等待观测数据')));
            return;
        }
        const points = result.corridors.map(({profile, latest}) => ({
            profile, active: profile.corridorId === corridorFilter.value,
            value: latest?.quality === 'valid' ? latest.speedKmh : null,
            detail: speed(latest?.quality === 'valid' ? latest.speedKmh : null)
        }));
        const key = points.map(p => p.profile.corridorId).join('|');
        if (!corridorAtlas || corridorAtlas.dataset.corridors !== key) {
            corridorAtlas?.dispose();
            corridorAtlas = window.rainrouteVisuals.atlas(points, {
                onSelect: selectCorridor, caption: t('区间内各路末次观测'), mapState: nextMapState
            });
            nextMapState = null;
            corridorAtlas.dataset.corridors = key;
            mapEl.replaceChildren(corridorAtlas);
        } else {
            corridorAtlas.update(points);
        }
        for (const {profile: p, latest} of result.corridors) {
            const btn = create('button');
            btn.type = 'button';
            const selected = corridorFilter.value === p.corridorId;
            btn.setAttribute('aria-pressed', String(selected));
            btn.addEventListener('click', () => selectCorridor(p.corridorId));
            const details = create('span', t(p.name));
            const datum = latest ? time(latest.observedAt) + ' · ' + t(qualities[latest.quality] || latest.quality)
                : t('该查询区间暂无观测');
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
            dl.append(create('div', t('当前走廊和时段暂无可核对的原始车速点。')));
            return;
        }
        const fields = [
            [t('探测器与方向'), audit.linkId + ' · ' + t(directions[audit.direction] || audit.direction)],
            [t('车速观测结束时间'), time(audit.observedAt)],
            [t('原始车速与有效车辆数'), number(audit.speedKmh, 2) + ' km/h · ' +
                t('{0} 辆', number(audit.speedVehicleCount))],
            [t('分区最大雨量及观测窗口'), audit.rain
                ? audit.district + ' · ' + number(audit.rain.mm) + ' mm · ' +
                    t('{0} 至 {1}', time(audit.rain.windowStart), time(audit.rain.windowEnd))
                : audit.district + ' · ' + t('未匹配到有效雨量窗口')]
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
        byId('trend-title').textContent = selected ? t(selected.profile.name) : t('车速与分区雨量');
        const from = asTimestamp(result?.from);
        const to = asTimestamp(result?.to);
        const interval = (result?.slotMinutes ?? 15) * 60000;
        const scoped = selected?.slots.filter(slot => hasPeriod(slot) && inRange(slot, from, to, interval)) || [];
        const slots = scoped.filter(slot => slot.speedKmh != null);
        const observed = scoped.reduce((n, slot) => n + slot.observedCount, 0);
        const valid = slots.reduce((n, slot) => n + slot.validCount, 0);
        const lowerBound = from % interval === 0 ? new Date(from + 1) : result?.from;
        const expected = result && window.rainrouteAnalytics.expectedWindows(lowerBound, result.to, periodFilter.value);
        plotMessage.textContent = slots.length ? t('{0} 个有效 · {1} 个入库 · {2} 个预计窗口', valid, observed, expected)
            : (result ? t('此走廊和时段暂无有效车速') : t('暂无可展示的观测数据'));
        canvas.parentElement.dataset.validPoints = String(slots.length);
        traceControl.hidden = !slots.length;
        tracePointer = null;
        drawTrace = null;
        if (!slots.length) {
            canvas.setAttribute('aria-label', t('当前筛选没有有效车速'));
            canvas.hidden = true;
            if (result) corridorAtlas?.update(result.corridors.map(({profile}) => ({
                profile, value: null, detail: speed(null)
            })), t('当前筛选暂无可同步时段'));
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
        const roadSlots = result.corridors.map(({profile, slots}) => ({
            profile, byTime: new Map(slots.map(slot => [asTimestamp(slot.start), slot.speedKmh]))
        }));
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
        const labels = {wet: t('有雨'), dry: t('无雨'), mixed: t('雨况混合'), unmatched: t('未完全匹配')};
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
            const label = t('{0} 起', clock.format(new Date(current)));
            corridorAtlas?.update(roadSlots.map(({profile, byTime}) => {
                const value = byTime.get(current);
                return {profile, value, detail: speed(value)};
            }), clock.format(new Date(current)) + ' · ' + t('15 分钟加权车速'));
            traceSlider.value = String(traceIndex);
            traceSlider.setAttribute('aria-valuetext', label);
            const readings = [
                [t('15 分钟时段'), label + ' · ' + (slot ? t('{0} 个有效观测', slot.validCount) : t('车速缺测'))],
                [t('加权车速'), slot ? speed(slot.speedKmh) : '—'],
                [t('分区雨量'), slot?.rain ? number(slot.rain.mm) + ' mm · ' + labels[slot.rainClass] +
                    ' · ' + t('截至 {0}', clock.format(new Date(slot.rain.windowEnd))) : t('未匹配到雨量')]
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
            ctx.fillText(t('车速 · km/h'), left, top - 12);
            ctx.fillText(t('过去一小时分区最大雨量 · mm'), left, rainTop - 11);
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
        canvas.setAttribute('aria-label', t('{0}车速与雨量轨道。缺测车速断线。', t(selected.profile.name)));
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
            byId('compare-status').textContent = result ? t('请选择至少一条走廊。') : t('等待有效观测。');
            return;
        }
        const summary = window.rainrouteAnalytics.compare(items, periodFilter.value);
        const periodLabel = summary.commonCount === 1 ? t('{0}（桶起点）', time(summary.first))
            : t('{0}（首末桶起点）', t('{0} 至 {1}', time(summary.first), time(summary.last)));
        byId('compare-status').textContent = summary.commonCount
            ? t('共同有效时段 {0} 个 · {1}', summary.commonCount, periodLabel)
            : t('当前选择没有共同有效时段，请缩小走廊范围或切换时段。');
        for (const row of summary.rows) {
            const tr = create('tr');
            const name = create('th', row.profile.corridorId + ' ' + t(row.profile.name));
            name.scope = 'row';
            tr.append(name, create('td', String(row.availableSlots)));
            for (const group of [row.overall, row.wet, row.dry]) {
                const cell = create('td', speed(group.speedKmh));
                if (group.count) cell.append(create('small', t('{0} 个车速窗口 · {1} 个雨量窗口', group.count, group.rainWindows)));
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
            option.label = option.textContent + (option.disabled ? t('（本区间不适用）') : '');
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
        renderMode();
        setStatus(() => t('正在读取观测数据…'), 'loading');
        try {
            if (activeCase) {
                result = window.rainrouteAnalytics.analyze(activeCase.observations);
                const corridor = result.corridors.find(item => item.profile.corridorId === activeCase.auditCorridorId);
                corridor.audit = activeCase.audit;
                corridor.auditByPeriod[window.rainrouteAnalytics.period(asTimestamp(activeCase.audit.observedAt) - 1)] =
                    activeCase.audit;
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
                const response = await fetch('/rainroute/api/analysis?' + query, {
                    cache: 'no-store', signal: AbortSignal.timeout(15000)
                });
                if (!response.ok) throw Object.assign(new Error('Request failed'), {httpStatus: response.status});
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
            const {from, to, status, corridors} = result;
            const covered = corridors.filter(item => item.latest).length;
            const empty = !sample && !fixedRange && rangeFilter.value === 'replay'
                ? '本机暂无回放观测，请先恢复正式快照' : '该区间暂无交通观测';
            setStatus(() => (status === 'empty' ? t(empty) + ' · ' : '') +
                t('{0} 至 {1}', time(from), time(to)) + ' · ' +
                t('走廊覆盖 {0} / {1} 条', covered, corridors.length), status);
        } catch (error) {
            result = null;
            corridorFilter.disabled = true;
            const {httpStatus} = error;
            setStatus(() => {
                const problem = httpStatus === 503 ? t('数据库暂不可用') : httpStatus
                    ? t('查询失败（HTTP {0}）', httpStatus) : t('无法读取观测数据');
                return problem + t('。请检查采集状态后重试。');
            }, 'error');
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

    renderMode();
    if (fixedRange && !sample) {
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
            const option = new Option(t('所选历史档案'), 'archive');
            option.disabled = true;
            rangeFilter.append(option);
        }
        rangeFilter.value = 'archive';
        load();
    });
    window.addEventListener('rainroute:language', () => {
        renderMode();
        byId('status').textContent = statusMessage();
        const archivedOption = rangeFilter.querySelector('option[value="archive"]');
        if (archivedOption) archivedOption.textContent = t('所选历史档案');
        updatePeriodOptions();
        if (result) setupFilters();
        if (corridorAtlas) {
            nextMapState = corridorAtlas.getState();
            corridorAtlas.dispose();
            corridorAtlas = null;
        }
        render();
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
    window.addEventListener('rainroute:observe', () => {
        if (!result && !loading) load();
    });
    if (!window.rainrouteHistory || fixedRange) load();
})();

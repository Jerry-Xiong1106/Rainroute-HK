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
    const canvas = byId('plot');
    const plotMessage = byId('plot-message');
    let result = null;
    let chosen = new Set();
    let initialized = false;
    let map;
    let markerLayer;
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
        if (!map && window.L) {
            mapEl.replaceChildren();
            map = L.map(mapEl, {scrollWheelZoom: false}).setView([22.32, 114.16], 11);
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            }).addTo(map);
            markerLayer = L.featureGroup().addTo(map);
        } else if (!map) {
            mapEl.replaceChildren(create('span', '底图不可用，可从下方列表选择监测点'));
        }
        if (markerLayer) markerLayer.clearLayers();
        if (!result) return;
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
            if (markerLayer && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
                L.circleMarker([p.lat, p.lng], {
                    color: '#fff', weight: 2, radius: selected ? 9 : 6,
                    fillColor: selected ? '#195c9b' : '#24867f', fillOpacity: 1
                }).bindTooltip(create('strong', p.corridorId), {
                    permanent: true, direction: 'top', className: 'site-label'
                }).on('click', () => selectCorridor(p.corridorId)).addTo(markerLayer);
            }
        }
        if (markerLayer?.getBounds().isValid() && !map.hasFittedCorridors) {
            map.fitBounds(markerLayer.getBounds(), {padding: [22, 24], maxZoom: 12});
            map.hasFittedCorridors = true;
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
        for (const [label, value] of fields) {
            const field = create('div');
            field.append(create('dt', label), create('dd', value));
            dl.append(field);
        }
    }

    function renderTrend() {
        const selected = result?.corridors.find(item => item.profile.corridorId === corridorFilter.value);
        const slots = selected?.slots.filter(slot => slot.speedKmh != null && hasPeriod(slot)) || [];
        const audit = periodFilter.value === 'all' ? selected?.audit : selected?.auditByPeriod?.[periodFilter.value];
        const auditTime = audit ? asTimestamp(audit.observedAt) : NaN;
        renderAudit(audit);
        const valid = slots.reduce((count, slot) => count + slot.validCount, 0);
        const available = selected?.slots.filter(hasPeriod).reduce((count, slot) => count + slot.observedCount, 0) || 0;
        byId('trend-title').textContent = selected ? '车速与雨量趋势 · ' + selected.profile.corridorId : '车速与雨量趋势';
        const parent = canvas.parentElement;
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        if (width < 100 || !height) return;
        canvas.width = width * ratio;
        canvas.height = height * ratio;
        const ctx = canvas.getContext('2d');
        ctx.scale(ratio, ratio);
        const expected = result && window.rainrouteAnalytics.expectedWindows(result.from, result.to, periodFilter.value);
        plotMessage.textContent = slots.length ? '有效 ' + valid + ' · 已入库 ' + available + ' · 预计 ' + expected + ' 个窗口'
            : (result ? '此筛选条件下暂无有效车速，请切换走廊或时段。' : '暂无可展示的观测数据。');
        parent.dataset.validPoints = String(slots.length);
        if (!slots.length && !audit) {
            canvas.setAttribute('aria-label', '当前筛选没有有效车速');
            return;
        }
        const start = asTimestamp(result.from);
        const finish = asTimestamp(result.to);
        const left = 44, right = width - 12, top = 47, speedBottom = Math.round(height * .64);
        const rainTop = speedBottom + 36, bottom = height - 30;
        const speedMax = Math.max(20, Math.ceil(Math.max(0, ...slots.map(s => s.speedKmh),
            audit ? audit.speedKmh : 0) / 20) * 20);
        const rainMax = Math.max(1, Math.ceil(Math.max(0, ...slots.map(s => s.rain?.mm ?? 0))));
        const x = t => left + (Math.max(start, Math.min(finish, t)) - start) / (finish - start) * (right - left);
        const sy = n => speedBottom - n / speedMax * (speedBottom - top);
        const ry = n => bottom - n / rainMax * (bottom - rainTop);
        ctx.font = '12px sans-serif';
        ctx.fillStyle = '#526879';
        ctx.fillText('km/h', 3, top - 10);
        ctx.fillText('mm', 3, rainTop - 10);
        const rule = (y, label) => {
            ctx.strokeStyle = '#d7e3e9';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(left, y);
            ctx.lineTo(right, y);
            ctx.stroke();
            ctx.fillStyle = '#526879';
            ctx.fillText(String(label), 3, y + 4);
        };
        for (const n of [0, speedMax / 2, speedMax]) rule(sy(n), n);
        for (const n of [0, rainMax]) rule(ry(n), n);
        const interval = result.slotMinutes * 60000;
        const visibleCenter = bucketStart =>
            (Math.max(start, bucketStart) + Math.min(finish, bucketStart + interval)) / 2;
        ctx.fillStyle = '#24867f';
        for (const slot of slots) {
            if (!slot.rain) continue;
            const center = visibleCenter(asTimestamp(slot.start));
            const y = ry(slot.rain.mm);
            ctx.fillRect(x(center) - 3, Math.min(y, bottom - 2), 6, Math.max(2, bottom - y));
        }
        ctx.strokeStyle = '#195c9b';
        ctx.fillStyle = '#195c9b';
        ctx.lineWidth = 2;
        let previous = null;
        for (const slot of slots) {
            const time = asTimestamp(slot.start);
            const point = [x(visibleCenter(time)), sy(slot.speedKmh)];
            if (previous && time - previous.time === interval) {
                ctx.beginPath();
                ctx.moveTo(...previous.point);
                ctx.lineTo(...point);
                ctx.stroke();
            }
            ctx.beginPath();
            ctx.arc(...point, 3.5, 0, Math.PI * 2);
            ctx.fill();
            previous = {time, point};
        }
        if (audit) {
            ctx.strokeStyle = '#9c4f16';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.arc(x(auditTime), sy(audit.speedKmh), 6, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.fillStyle = '#526879';
        const ticks = width < 400 ? 3 : 5;
        for (let i = 0; i <= ticks; i++) {
            const ts = start + i / ticks * (finish - start);
            const label = (finish - start < 10 * 60000 ? shortClock : clock).format(new Date(ts));
            const labelWidth = ctx.measureText(label).width;
            ctx.fillText(label, Math.min(width - labelWidth, Math.max(0, x(ts) - labelWidth / 2)), height - 10);
        }
        canvas.setAttribute('aria-label', selected.profile.name + '车速与雨量，' + valid + ' 个有效车速窗口');
    }

    function renderComparison() {
        const items = result?.corridors.filter(item => chosen.has(item.profile.corridorId)) || [];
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
                byId('mode').textContent = '历史档案 · 事件回放';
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
                time(result.from) + ' 至 ' + time(result.to) + ' · 已入库观测覆盖 ' + covered +
                ' / ' + result.corridors.length + ' 条', result.status);
        } catch (error) {
            result = null;
            corridorFilter.disabled = true;
            setStatus(error.message + '。请检查采集状态后重试。', 'error');
        } finally {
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
    new ResizeObserver(renderTrend).observe(canvas);
    window.addEventListener('load', renderCorridors, {once: true});
    window.addEventListener('rainroute:observe', () => {
        if (!result && !loading) load();
    });
    if (!window.rainrouteHistory || fixedRange) load();
})();

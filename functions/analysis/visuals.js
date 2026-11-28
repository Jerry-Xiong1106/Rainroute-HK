(() => {
    'use strict';
    const {t} = window.rainrouteI18n;

    function el(tag, text, className) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function panel(title, subtitle, ...contents) {
        const section = el('section', null, 'panel data-panel');
        const header = el('div', null, 'panel-header');
        header.append(el('h3', title));
        if (subtitle) header.append(el('p', subtitle));
        section.append(header, ...contents);
        return section;
    }

    function atlas(points, {onSelect, openRoad, caption = t('所选区间加权车速'), mapState} = {}) {
        const geometry = window.rainrouteRoadAtlas;
        const map = el('div', null, 'atlas-map');
        map.setAttribute('role', 'group');
        map.setAttribute('aria-label', t('浅色地形与五条监测走廊路网，向上为北'));
        const world = el('div', null, 'atlas-world');
        const terrain = el('img', null, 'atlas-terrain');
        terrain.src = window.rainrouteTerrain;
        terrain.alt = '';
        const roads = el('canvas', null, 'atlas-layer');
        const motion = el('canvas', null, 'atlas-layer');
        for (const canvas of [roads, motion]) {
            canvas.width = 1600;
            canvas.height = 1000;
            canvas.setAttribute('aria-hidden', 'true');
        }
        const base = roads.getContext('2d');
        const flow = motion.getContext('2d');
        base.scale(2, 2);
        flow.scale(2, 2);
        base.lineCap = flow.lineCap = 'round';
        base.lineJoin = 'round';
        const background = [new Path2D(geometry.local), new Path2D(geometry.major)];

        const north = el('span', t('↑ 北'), 'atlas-north');
        const water = el('span', t('维港'), 'atlas-water');
        world.append(terrain, roads, motion, water);
        const toolbar = el('div', null, 'atlas-toolbar');
        const readout = el('div', null, 'atlas-readout');
        const name = el('strong');
        const detail = el('span');
        const time = el('small');
        const footer = el('div', null, 'atlas-footer');
        const legend = el('div', null, 'atlas-legend');
        for (const [label, type] of [['<30', 'slow'], ['30–<55', 'mid'], ['≥55 km/h', 'fast'], [t('缺测'), 'missing']]) {
            const item = el('span', label);
            item.dataset.kind = type;
            legend.append(item);
        }
        legend.setAttribute('aria-label', t('监测点车速分档'));
        footer.append(legend, el('small', t('流向按监测方向示意 · 底图为数字地形与周边路网')));
        readout.append(name, detail, time);
        map.append(world, north, toolbar, readout);
        const wrap = el('div', null, 'atlas');
        wrap.append(map, footer);

        const color = value => value == null ? '#657381' : value < 30 ? '#be4b30' : value < 55 ? '#986312' : '#077d72';
        const fullView = {x: 47, y: 56, zoom: 1};
        let view = fullView;
        let cameraFrame = 0;
        let focused = null;
        let visible = false;
        let frame = 0;
        let paused = Boolean(mapState?.paused);
        let label = caption;
        const reduce = matchMedia('(prefers-reduced-motion: reduce)');
        const records = new Map(points.filter(p => geometry.corridors[p.profile.corridorId]).map(p => {
            const {profile} = p;
            const id = profile.corridorId;
            const x = (profile.lng - 113.88) / .54 * 800;
            const y = (22.49 - profile.lat) / .31 * 500;
            const route = geometry.corridors[id].points;
            const distances = [0];
            for (let i = 1; i < route.length; i++) {
                distances.push(distances[i - 1] + Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]));
            }
            const track = new Path2D();
            route.forEach(([px, py], i) => i ? track.lineTo(px, py) : track.moveTo(px, py));
            const marker = el('button', id, 'atlas-pin');
            marker.type = 'button';
            marker.style.left = x / 8 + '%';
            marker.style.top = y / 5 + '%';
            marker.addEventListener('click', () => {
                if (focused !== id) focus(id);
                onSelect?.(id);
            });
            world.append(marker);
            return [id, {...p, x, y, route, distances, track, marker}];
        }));
        const reset = el('button', t('全图'), 'atlas-tool');
        reset.type = 'button';
        reset.addEventListener('click', () => {
            records.get(focused)?.marker.focus({preventScroll: true});
            focus(null);
        });
        const toggle = el('button', paused ? t('播放流动') : t('暂停流动'), 'atlas-tool');
        toggle.type = 'button';
        toggle.addEventListener('click', () => {
            paused = !paused;
            toggle.textContent = paused ? t('播放流动') : t('暂停流动');
            syncMotion();
        });
        toolbar.append(reset, toggle);
        if (openRoad) {
            const open = el('button', t('单路分析 ↗'), 'atlas-open');
            open.type = 'button';
            open.addEventListener('click', () => openRoad(focused));
            readout.append(open);
        }

        function applyView(next) {
            view = next;
            const {x, y, zoom} = next;
            const tx = Math.min(0, Math.max(100 - 100 * zoom, 47 - x * zoom));
            const ty = Math.min(0, Math.max(100 - 100 * zoom, 56 - y * zoom));
            world.style.transform = 'translate(' + tx + '%, ' + ty + '%) scale(' + zoom + ')';
            world.style.setProperty('--pin-scale', 1 / zoom);
        }

        function showFocusControls(show) {
            toolbar.hidden = !show;
            readout.hidden = !show;
        }

        function focus(id, animate = true) {
            cancelAnimationFrame(cameraFrame);
            cameraFrame = 0;
            const point = records.get(id);
            focused = point ? id : null;
            map.dataset.focus = focused ?? 'all';
            const target = point ? {x: point.x / 8, y: point.y / 5, zoom: 5.4} : fullView;
            const start = view;
            showFocusControls(false);
            render();

            if (!animate || reduce.matches) {
                applyView(target);
                showFocusControls(Boolean(focused));
                return;
            }

            const duration = point ? 1450 : 1050;
            const ease = progress => progress * progress * (3 - 2 * progress);
            const interpolate = (a, b, progress) => a + (b - a) * progress;
            const started = performance.now();
            function move(now) {
                const progress = Math.min(1, (now - started) / duration);
                // Position settles before magnification to keep the approach legible.
                const pan = ease(Math.min(1, progress / .78));
                const zoom = ease(progress);
                applyView({
                    x: interpolate(start.x, target.x, pan),
                    y: interpolate(start.y, target.y, pan),
                    zoom: interpolate(start.zoom, target.zoom, zoom)
                });
                if (progress < 1) {
                    cameraFrame = requestAnimationFrame(move);
                } else {
                    cameraFrame = 0;
                    showFocusControls(Boolean(focused));
                }
            }
            cameraFrame = requestAnimationFrame(move);
        }

        function render() {
            base.clearRect(0, 0, 800, 500);
            base.strokeStyle = '#5b73804b';
            base.lineWidth = .8;
            base.stroke(background[0]);
            base.strokeStyle = '#53687582';
            base.lineWidth = 1.4;
            base.stroke(background[1]);
            for (const [id, point] of records) {
                const selected = focused ? focused === id : point.active;
                const tone = color(point.value);
                base.strokeStyle = '#fffdf2';
                base.lineWidth = selected ? 5 : 4;
                base.stroke(point.track);
                base.strokeStyle = tone;
                base.lineWidth = selected ? 2.6 : 1.8;
                base.stroke(point.track);
                const tip = t(point.profile.name) + ' · ' + point.detail;
                point.marker.title = tip;
                point.marker.setAttribute('aria-label', id + ' ' + tip);
                point.marker.style.setProperty('--pin', tone);
                point.marker.setAttribute('aria-pressed', String(Boolean(selected)));
                point.marker.tabIndex = focused && focused !== id ? -1 : 0;
            }
            const current = records.get(focused) || [...records.values()].find(r => r.active) || records.values().next().value;
            name.textContent = current ? t(current.profile.name) : t('监测走廊');
            detail.textContent = current?.detail || t('暂无有效车速');
            time.textContent = label;
        }

        function paint(now) {
            flow.clearRect(0, 0, 800, 500);
            for (const point of records.values()) {
                if (!(point.value > 0)) continue;
                const total = point.distances.at(-1);
                const velocity = 4 + Math.min(point.value, 110) * .22;
                const phase = now / 1000 * velocity % total;
                const dots = Math.max(1, Math.round(total / 7));
                for (let i = 0; i < dots; i++) {
                    const d = (phase + total * i / dots) % total;
                    const j = point.distances.findIndex(value => value > d);
                    if (j < 1) continue;
                    const fraction = (d - point.distances[j - 1]) / (point.distances[j] - point.distances[j - 1]);
                    const [ax, ay] = point.route[j - 1];
                    const [bx, by] = point.route[j];
                    flow.fillStyle = '#fffde8';
                    flow.beginPath();
                    flow.arc(ax + (bx - ax) * fraction, ay + (by - ay) * fraction, 1.45, 0, Math.PI * 2);
                    flow.fill();
                }
            }
            frame = requestAnimationFrame(paint);
        }

        function syncMotion() {
            toggle.disabled = reduce.matches;
            if (reduce.matches && cameraFrame) focus(focused, false);
            if (visible && !paused && !reduce.matches) {
                if (!frame) frame = requestAnimationFrame(paint);
            } else {
                cancelAnimationFrame(frame);
                frame = 0;
                flow.clearRect(0, 0, 800, 500);
            }
        }

        const observer = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            syncMotion();
        });
        observer.observe(map);
        reduce.addEventListener('change', syncMotion);

        wrap.update = (next, nextLabel = caption) => {
            label = nextLabel;
            for (const row of next) {
                const record = records.get(row.profile.corridorId);
                if (record) Object.assign(record, row);
            }
            render();
        };
        wrap.dispose = () => {
            observer.disconnect();
            reduce.removeEventListener('change', syncMotion);
            cancelAnimationFrame(frame);
            cancelAnimationFrame(cameraFrame);
        };
        wrap.getState = () => ({focused, paused});
        focus(mapState?.focused ?? null, false);
        return wrap;
    }

    function dotChart(rows, {paired = false, format} = {}) {
        const values = rows.flatMap(row => row.marks.map(mark => mark.value)).filter(Number.isFinite);
        const max = Math.max(40, Math.ceil(Math.max(0, ...values) / 20) * 20);
        const chart = el('div', null, 'dot-chart');
        const scale = el('div', null, 'dot-axis');
        scale.setAttribute('aria-hidden', 'true');
        for (let i = 0; i <= 4; i++) scale.append(el('span', i * max / 4));
        chart.append(el('div', 'km/h', 'dot-unit'), scale);
        for (const row of rows) {
            const label = el('div', null, 'dot-label');
            label.append(row.label, el('small', row.note));
            const track = el('div', null, 'dot-track');
            chart.append(label, track);
            const available = row.marks.filter(mark => Number.isFinite(mark.value));
            if (paired && available.length === 2) {
                const [low, high] = available.map(mark => mark.value).sort((a, b) => a - b);
                const link = el('span', null, 'dot-connection');
                link.style.left = low / max * 100 + '%';
                link.style.width = (high - low) / max * 100 + '%';
                track.append(link);
            }
            if (!available.length) {
                track.append(el('span', row.empty || t('暂无共同车速'), 'dot-empty'));
                continue;
            }
            const identical = available.length === 2 && Math.abs(available[0].value - available[1].value) < max * 0.022;
            for (const mark of available) {
                const point = el('span', null, 'dot-mark');
                point.dataset.kind = mark.kind || 'speed';
                if (identical) point.classList.add('near-pair');
                point.style.left = mark.value / max * 100 + '%';
                point.title = mark.name + ' ' + format(mark.value);
                track.append(point);
                if (!paired) point.append(el('span', format(mark.value)));
            }
            if (paired) {
                const readings = el('div', null, 'dot-reading');
                for (const mark of available) {
                    const item = el('span', mark.name + ' ' + format(mark.value));
                    item.dataset.kind = mark.kind;
                    readings.append(item);
                }
                track.append(readings);
            }
        }
        return chart;
    }

    function weekColumns(rows) {
        const max = Math.max(40, Math.ceil(Math.max(0, ...rows.map(row => row.value ?? 0)) / 20) * 20);
        const figure = el('div', null, 'week-columns');
        figure.style.setProperty('--week-days', rows.length);
        const axis = el('div', null, 'week-axis');
        axis.setAttribute('aria-hidden', 'true');
        for (let i = 4; i >= 0; i--) axis.append(el('span', max * i / 4));
        figure.append(axis);
        for (const row of rows) {
            const column = el('div', null, 'week-column' + (row.holiday ? ' holiday' : row.weekend ? ' weekend' : ''));
            const well = el('div', null, 'week-well');
            if (row.value == null) {
                well.append(el('span', '—', 'week-empty'));
            } else {
                const fill = el('div', null, 'week-fill');
                fill.style.height = row.value / max * 100 + '%';
                fill.append(el('strong', row.value.toFixed(1)));
                well.append(fill);
            }
            well.title = row.day + ' · ' + (row.value == null ? t('无有效车速') : row.value.toFixed(1) + ' km/h') + ' · ' + row.note;
            column.append(well, el('b', row.dayLabel), el('small', row.shortDate + (row.holiday ? ' ' + t('假') : '')));
            if (row.action) column.append(row.action);
            figure.append(column);
        }
        return figure;
    }

    window.rainrouteVisuals = {el, panel, atlas, dotChart, weekColumns};
})();

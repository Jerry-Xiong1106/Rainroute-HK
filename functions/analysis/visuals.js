(() => {
    'use strict';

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

    function atlas(points, select) {
        const map = el('div', null, 'atlas-map');
        map.setAttribute('role', 'group');
        map.setAttribute('aria-label', '香港海岸线与探测器点位，向上为北');
        const image = el('img');
        image.src = window.rainrouteCoast;
        image.alt = '';
        map.append(image, el('span', '↑ 北', 'atlas-north'));
        const water = el('span', '维港', 'atlas-water');
        water.setAttribute('aria-hidden', 'true');
        map.append(water);
        for (const {profile, active, missing, detail} of points) {
            const marker = el('button', profile.corridorId, 'atlas-pin');
            marker.type = 'button';
            marker.style.left = (profile.lng - 113.88) / 0.54 * 100 + '%';
            marker.style.top = (22.49 - profile.lat) / 0.31 * 100 + '%';
            marker.setAttribute('aria-pressed', String(Boolean(active)));
            marker.dataset.missing = String(Boolean(missing));
            marker.title = profile.name + (detail ? ' · ' + detail : '');
            marker.setAttribute('aria-label', profile.corridorId + ' ' + marker.title);
            marker.addEventListener('click', () => select(profile.corridorId));
            map.append(marker);
        }
        return map;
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
                track.append(el('span', row.empty || '暂无共同车速', 'dot-empty'));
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
            well.title = row.day + ' · ' + (row.value == null ? '无有效车速' : row.value.toFixed(1) + ' km/h') + ' · ' + row.note;
            column.append(well, el('b', row.dayLabel), el('small', row.shortDate + (row.holiday ? ' 假' : '')));
            if (row.action) column.append(row.action);
            figure.append(column);
        }
        return figure;
    }

    window.rainrouteVisuals = {el, panel, atlas, dotChart, weekColumns};
})();

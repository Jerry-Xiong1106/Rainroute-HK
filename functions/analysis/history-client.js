(() => {
    'use strict';
    const history = window.rainrouteHistory;
    if (!history) return;

    const byId = id => document.getElementById(id);
    const nav = byId('history-nav');
    const controls = byId('history-controls');
    const chart = byId('history-chart');
    const details = byId('history-details');
    const days = new Map(history.days.map(day => [day.day, day]));
    const profiles = new Map(history.profiles.map(p => [p.corridorId, p]));
    const periods = [['all', '全天'], ['am', '工作日早高峰'], ['pm', '工作日晚高峰']];
    const rainfall = [['wet', '有雨'], ['dry', '无雨'], ['mixed', '混合'], ['unmatched', '未完全匹配']];
    const weekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const query = new URLSearchParams(location.search);
    const short = day => day.slice(5).replace('-', '/');
    const hkDay = time => new Date(new Date(time).valueOf() + 28_800_000).toISOString().slice(0, 10);
    const speed = value => value == null ? '—' : value.toFixed(1) + ' km/h';
    const coverage = (n, total) => total ? n + ' / ' + total + '（' + (100 * n / total).toFixed(1) + '%）' : '该日型无此高峰';
    const range = week => short(week.days[0]) + '–' + short(week.days[6]) + (week.complete ? '' : ' · 部分周');
    const dayOf = replay => hkDay(replay.observations.from);
    const defaultCase = history.cases.at(-1);
    const monthStart = history.days[0].day;
    const lastDay = history.days.at(-1).day;
    const fromQuery = Date.parse(query.get('from'));
    const requestedDay = Number.isFinite(fromQuery) ? hkDay(fromQuery) : null;
    const initialDay = days.has(requestedDay) ? requestedDay
        : days.has(defaultCase && dayOf(defaultCase)) ? dayOf(defaultCase) : lastDay;
    const initialWeek = history.weeks.find(week => week.days.includes(initialDay));
    const requestedPeriod = query.get('period');
    const state = {
        page: query.has('from') || query.has('to') ? 'replay' : 'overview',
        mode: 'day', overviewView: 'bars', singleView: 'bars', weeklyView: 'bars',
        period: periods.some(([value]) => value === requestedPeriod) ? requestedPeriod : 'all',
        day: initialDay, week: initialWeek.start,
        corridor: profiles.has(query.get('corridor')) ? query.get('corridor')
            : defaultCase?.corridorId ?? history.profiles[0].corridorId
    };
    let activeCase;
    let map;

    function element(tag, text, classes) {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        if (classes) el.className = classes;
        return el;
    }

    function button(label, action, pressed, id) {
        const el = element('button', label);
        el.type = 'button';
        if (id) el.id = id;
        if (pressed != null) el.setAttribute('aria-pressed', String(pressed));
        el.addEventListener('click', action);
        return el;
    }

    function selector(title, options, field, onChange) {
        const select = element('select');
        select.id = 'history-' + field;
        for (const [value, label] of options) select.append(new Option(label, value));
        select.value = state[field];
        select.addEventListener('change', () => {
            state[field] = select.value;
            onChange?.();
            render();
        });
        const label = element('label', title);
        label.append(select);
        return label;
    }

    function viewButtons(field, options) {
        const group = element('div', null, 'history-switch');
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', '图表形式');
        options.forEach(([value, label]) => group.append(button(label, () => {
            state[field] = value;
            render();
        }, state[field] === value, 'history-' + field + '-' + value)));
        return group;
    }

    const weekFor = day => history.weeks.find(week => week.days.includes(day));
    const rowFor = (unit, id) => unit?.periods[state.period].rows.find(row => row.corridorId === id);

    function table(columns, rows) {
        const wrap = element('div', null, 'table-scroll');
        const table = element('table');
        const head = table.createTHead().insertRow();
        for (const title of columns) {
            const th = element('th', title);
            th.scope = 'col';
            head.append(th);
        }
        const body = table.createTBody();
        for (const cells of rows) {
            const row = body.insertRow();
            cells.forEach((value, index) => {
                const cell = element(index ? 'td' : 'th');
                if (!index) cell.scope = 'row';
                cell.append(value instanceof Node ? value : document.createTextNode(String(value)));
                row.append(cell);
            });
        }
        wrap.append(table);
        return wrap;
    }

    function bars(rows) {
        const max = Math.max(20, Math.ceil(Math.max(0, ...rows.map(row => row.value ?? 0)) / 20) * 20);
        const list = element('ul', null, 'history-bars');
        for (const {label, value, note, weekend, series} of rows) {
            const line = element('li', null, series || (weekend ? 'weekend' : ''));
            const title = element('span');
            title.append(label);
            const track = element('span', null, 'history-bar-track');
            const fill = element('span', null, 'history-bar-fill');
            fill.style.width = (value ?? 0) / max * 100 + '%';
            track.append(fill);
            track.setAttribute('aria-hidden', 'true');
            line.append(title, track, element('strong', speed(value)), element('small', note));
            list.append(line);
        }
        return list;
    }

    function showRoad(corridor) {
        state.corridor = corridor;
        state.page = 'single';
        if (state.mode === 'day') state.week = weekFor(state.day).start;
        render();
    }

    function pointMap(rows) {
        const wrap = element('div', null, 'history-coordinates');
        const selected = rows.map(row => ({row, profile: profiles.get(row.corridorId)}));
        const longitudes = selected.map(({profile}) => profile.lng);
        const latitudes = selected.map(({profile}) => profile.lat);
        const position = (value, values) => 11 + 78 * (value - Math.min(...values)) / (Math.max(...values) - Math.min(...values) || 1);
        if (window.L) {
            chart.append(wrap);
            map = L.map(wrap, {scrollWheelZoom: false});
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            }).addTo(map);
            const locations = selected.map(({row, profile}) => {
                const label = button(row.corridorId + ' · ' + speed(row.commonSpeedKmh), () => showRoad(row.corridorId));
                const latLng = [profile.lat, profile.lng];
                L.circleMarker(latLng, {
                    radius: 8, color: row.commonSpeedKmh == null ? '#72818c' : '#195c9b'
                }).bindTooltip(label, {permanent: true, direction: 'top', interactive: true}).addTo(map)
                    .on('click', () => showRoad(row.corridorId));
                return latLng;
            });
            map.fitBounds(locations, {padding: [48, 42], maxZoom: 12});
        } else {
            wrap.setAttribute('aria-label', '五个探测器经纬度点位，向上为北');
            for (const {row, profile} of selected) {
                const point = button(row.corridorId + ' · ' + speed(row.commonSpeedKmh), () => showRoad(row.corridorId));
                point.title = profile.name + ' · ' + profile.lat + '°N, ' + profile.lng + '°E';
                point.style.left = position(profile.lng, longitudes) + '%';
                point.style.top = (100 - position(profile.lat, latitudes)) + '%';
                wrap.append(point);
            }
        }
        return wrap;
    }

    function openDay(day, corridor) {
        if (window.rainrouteSample) {
            const matching = history.cases.find(item => dayOf(item) === day);
            if (matching) openCase(matching, corridor);
            return;
        }
        const from = new Date(day + 'T00:00:00.001+08:00');
        const to = new Date(+from + 86_400_000);
        const params = new URLSearchParams({from: from.toISOString(), to: to.toISOString(), corridor, period: state.period});
        location.search = params.toString();
    }

    function dayAction(day, corridor) {
        const matching = history.cases.some(item => dayOf(item) === day);
        if (window.rainrouteSample && !matching) return null;
        return button(window.rainrouteSample ? '查看该日精选回放' : '查看当日 15 分钟趋势', () => openDay(day, corridor));
    }

    function overview(week) {
        const isDay = state.mode === 'day';
        const current = (isDay ? days.get(state.day) : week).periods[state.period];
        byId('history-status').textContent = '五路共同有效时段 ' + coverage(current.common, current.expected) +
            ' · 均速按有效车辆数加权。各路覆盖使用各自有效时段。';
        const rows = current.rows;
        const road = row => button(row.corridorId + ' · ' + profiles.get(row.corridorId).name,
            () => showRoad(row.corridorId));
        if (state.overviewView === 'table') {
            chart.append(table(['走廊', '共同区间加权均速', '各路有效时段'], rows.map(row => [
                road(row), speed(row.commonSpeedKmh), coverage(row.slots, current.expected)
            ])));
        } else if (state.overviewView === 'map') {
            const points = pointMap(rows);
            if (!chart.contains(points)) chart.append(points);
            chart.append(table(['点位', '共同区间加权均速', '各路有效时段'], rows.map(row => [
                road(row), speed(row.commonSpeedKmh), coverage(row.slots, current.expected)
            ])));
        } else {
            chart.append(bars(rows.map(row => ({
                label: road(row), value: row.commonSpeedKmh, note: '各路覆盖 ' + coverage(row.slots, current.expected)
            }))));
        }
        if (isDay) {
            const action = dayAction(state.day, state.corridor);
            if (action) details.append(action);
        } else {
            details.append(element('h3', '本周每天的五路共同覆盖'));
            details.append(table(['日期', '五路共同覆盖'], week.days.map((day, i) => {
                const entry = days.get(day)?.periods[state.period];
                const label = weekdayNames[i] + ' ' + short(day);
                return [entry ? button(label, () => {
                    state.day = day;
                    state.mode = 'day';
                    render();
                }) : label, entry ? coverage(entry.common, entry.expected) : '超出分析范围'];
            })));
        }
    }

    function composition(row) {
        const box = element('div', null, 'history-composition');
        const ring = element('div', null, 'history-ring');
        ring.setAttribute('aria-hidden', 'true');
        const legend = element('ul');
        const colors = ['#1d7e74', '#4279a7', '#a6642e', '#87949d'];
        let start = 0;
        const segments = [];
        rainfall.forEach(([key, text], i) => {
            const amount = row.composition[key];
            const end = start + (row.slots ? amount / row.slots * 100 : 0);
            segments.push(colors[i] + ' ' + start + '% ' + end + '%');
            start = end;
            const label = element('li', text + ' · ' + amount + ' 段' +
                (row.slots ? '（' + (100 * amount / row.slots).toFixed(1) + '%）' : ''));
            label.style.setProperty('--segment', colors[i]);
            legend.append(label);
        });
        if (row.slots) ring.style.background = 'conic-gradient(' + segments.join(',') + ')';
        ring.append(element('strong', row.slots + ' 段'));
        box.append(ring, legend);
        return box;
    }

    function single(week) {
        const current = rowFor(week, state.corridor);
        const data = week.periods[state.period];
        byId('history-status').textContent = profiles.get(state.corridor).name + ' · ' + range(week) +
            ' · 各路有效时段 ' + coverage(current.slots, data.expected);
        const daily = week.days.map((day, i) => {
            const unit = days.get(day);
            const row = rowFor(unit, state.corridor);
            const action = row?.slots ? dayAction(day, state.corridor) : null;
            const label = element('span', weekdayNames[i] + ' ' + short(day));
            if (action) label.append(' ', action);
            return {label, value: row?.speedKmh, note: unit ? coverage(row.slots, unit.periods[state.period].expected)
                : '超出分析范围', weekend: i > 4};
        });
        if (state.singleView === 'rain') {
            chart.append(composition(current));
        } else if (state.singleView === 'table') {
            chart.append(table(['星期与日期', '加权均速', '有效时段'], daily.map(row => [
                row.label, speed(row.value), row.note
            ])));
        } else {
            chart.append(bars(daily));
        }
        details.append(element('h3', '各周均速与同钟点雨况比较'));
        details.append(viewButtons('weeklyView', [['bars', '跨周柱图'], ['table', '跨周表格']]));
        const counts = p => p.wet.slots + ' 有雨 / ' + p.dry.slots + ' 无雨 · ' + p.matchedClocks +
            ' 个日型与钟点组合 · ' + p.wetDates + ' 个有雨日期 / ' + p.wetWindows + ' 个有雨窗口' +
            (p.wetDates === 1 ? ' · 单日观察' : '');
        const weeklyRows = history.weeks.map(item => {
            const row = rowFor(item, state.corridor);
            const p = row.comparison;
            return {label: range(item), row, paired: p?.matchedClocks ? p : null};
        });
        if (state.weeklyView === 'table') {
            details.append(table(['周次', '当周加权均速', '同类有雨', '同类无雨', '差值', '可比样本'],
                weeklyRows.map(({label, row, paired}) => {
                    const delta = paired ? paired.wet.speedKmh - paired.dry.speedKmh : null;
                    return [label, speed(row.speedKmh), speed(paired?.wet.speedKmh), speed(paired?.dry.speedKmh),
                        delta == null ? '—' : (delta > 0 ? '+' : '') + delta.toFixed(1) + ' km/h',
                        paired ? counts(paired) : '暂无可比样本'];
                })));
        } else {
            details.append(bars(weeklyRows.flatMap(({label, row, paired}) => [
                {label: element('span', label + ' · 全部'), value: row.speedKmh, note: row.slots + ' 个有效时段'},
                {label: element('span', label + ' · 有雨'), value: paired?.wet.speedKmh, series: 'wet',
                    note: paired ? counts(paired) : '暂无可比样本'},
                {label: element('span', label + ' · 无雨'), value: paired?.dry.speedKmh, series: 'dry',
                    note: paired ? paired.dry.slots + ' 个匹配时段' : '暂无可比样本'}
            ])));
        }
        details.append(element('p', '同一路段同周内按工作日／周末及相同 15 分钟起点配对。组内按有效车辆数加权，再等权平均各匹配组合。雨量窗口可重叠，差值用于描述样本。', 'history-note'));
    }

    function openCase(item, corridor) {
        activeCase = item;
        state.page = 'replay';
        render();
        const preferred = corridor && item.observations.profiles.some(p => p.corridorId === corridor) ? corridor : item.corridorId;
        window.dispatchEvent(new CustomEvent('rainroute:feature', {
            detail: {...item, auditCorridorId: item.corridorId, corridorId: preferred}
        }));
    }

    function render() {
        const focused = document.activeElement?.id;
        const replay = state.page === 'replay';
        document.body.dataset.rrPage = state.page;
        byId('history-view').hidden = replay;
        byId('observation-view').hidden = !replay;
        byId('mode').hidden = !replay;
        for (const button of nav.querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button.dataset.page === state.page));
        }
        if (replay) {
            byId('history-cases').hidden = !history.cases.length;
            byId('history-case-source').textContent = activeCase?.source ?? '香港时间 · 选择已核对的真实档案';
            byId('history-case-options').replaceChildren(...history.cases.map(item =>
                button(item.label, () => openCase(item), item === activeCase)));
            return;
        }
        if (map) { map.remove(); map = null; }
        chart.replaceChildren();
        details.replaceChildren();
        controls.replaceChildren();
        const isOverview = state.page === 'overview';
        byId('history-title').textContent = isOverview ? '五条走廊的日／周对比' : '单条走廊的七天与跨周比较';
        byId('history-source').textContent = history.label + ' · 香港时间 ' + monthStart + ' 至 ' + lastDay;
        if (isOverview) controls.append(selector('统计粒度', [['day', '按天'], ['week', '按周']], 'mode', () => {
            if (state.mode === 'week') state.week = weekFor(state.day).start;
        }));
        if (isOverview && state.mode === 'day') {
            controls.append(selector('日期', history.days.map(item => [item.day, item.day]), 'day', () => {
                state.week = weekFor(state.day).start;
            }));
        } else {
            controls.append(selector('自然周', history.weeks.map(item => [item.start, range(item)]), 'week', () => {
                state.day = history.weeks.find(item => item.start === state.week).days.find(day => days.has(day));
            }));
        }
        controls.append(selector('走廊', history.profiles.map(p => [p.corridorId, p.corridorId + ' · ' + p.name]), 'corridor'));
        controls.append(selector('时段', periods, 'period'));
        const week = history.weeks.find(item => item.start === state.week);
        if (isOverview) {
            controls.append(viewButtons('overviewView', [['bars', '柱图'], ['map', '地图'], ['table', '表格']]));
            overview(week);
        } else {
            controls.append(viewButtons('singleView', [['bars', '七天柱图'], ['rain', '雨况构成'], ['table', '七天表格']]));
            single(week);
        }
        if (focused && (controls.contains(byId(focused)) || details.contains(byId(focused)))) byId(focused).focus();
    }

    nav.hidden = false;
    window.addEventListener('rainroute:live', () => {
        activeCase = null;
        render();
    });
    for (const button of nav.querySelectorAll('button')) {
        button.addEventListener('click', () => {
            if (button.dataset.page === 'replay' && !activeCase && defaultCase) {
                openCase(defaultCase);
                return;
            }
            state.page = button.dataset.page;
            render();
            if (state.page === 'replay') window.dispatchEvent(new Event('rainroute:observe'));
        });
    }
    render();
})();

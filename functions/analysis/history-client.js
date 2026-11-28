(() => {
    'use strict';
    const {t, monthName} = window.rainrouteI18n;
    const catalog = window.rainrouteHistory;
    if (!catalog) return;

    const {el: element, panel, atlas, dotChart, weekColumns} = window.rainrouteVisuals;
    const byId = id => document.getElementById(id);
    const nav = byId('history-nav');
    const controls = byId('history-controls');
    const chart = byId('history-chart');
    const details = byId('history-details');
    const datasets = new Map([catalog, ...(catalog.datasets ?? [])].map(dataset => [
        dataset.days[0].day.slice(0, 7), dataset
    ]));
    const cases = catalog.cases;
    const periods = [['all', '全天'], ['am', '工作日早高峰'], ['pm', '工作日晚高峰']];
    if ([...datasets.values()].every(dataset => dataset.days[0].periods.weekend)) periods.push(['weekend', '周末全天']);
    const rainfall = [['wet', '有雨'], ['dry', '无雨'], ['mixed', '混合'], ['unmatched', '未完全匹配']];
    const weekdayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const weekday = day => (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const query = new URLSearchParams(location.search);
    const short = day => day.slice(5).replace('-', '/');
    const hkDay = time => new Date(new Date(time).valueOf() + 28_800_000).toISOString().slice(0, 10);
    const speed = value => value == null ? '—' : value.toFixed(1) + ' km/h';
    const inactivePeriod = () => state.period === 'weekend' ? t('没有周末日期') : t('没有适用的工作日');
    const coverage = (n, total) => total ? t('{0} / {1}（{2}%）', n, total, (100 * n / total).toFixed(1)) : inactivePeriod();
    const range = week => short(week.days[0]) + '–' + short(week.days.at(-1)) + (week.complete ? '' : ' · ' + t('部分周'));
    const dayOf = replay => hkDay(replay.observations.from);
    const defaultCase = cases.at(-1);
    const fromQuery = Date.parse(query.get('from'));
    const requestedDay = Number.isFinite(fromQuery) ? hkDay(fromQuery) : null;
    const defaultMonth = catalog.days[0].day.slice(0, 7);
    const initialMonth = [...datasets].find(([, dataset]) => dataset.days.some(item => item.day === requestedDay))?.[0] ?? defaultMonth;
    let history = datasets.get(initialMonth);
    let days = indexedDays();
    let profiles = indexedProfiles();
    let holidays = new Set(history.publicHolidays ?? []);
    const initialDay = days.has(requestedDay) ? requestedDay : preferredDay();
    const initialWeek = history.weeks.find(week => week.days.includes(initialDay));
    const requestedPeriod = query.get('period');
    const state = {
        page: query.has('from') || query.has('to') ? 'replay' : 'overview',
        mode: 'day', scope: 'common', overviewView: 'dots', singleView: 'columns', weeklyView: 'dots',
        period: periods.some(([value]) => value === requestedPeriod) ? requestedPeriod : 'all',
        day: initialDay, week: initialWeek.start, month: initialMonth,
        corridor: profiles.has(query.get('corridor')) ? query.get('corridor')
            : defaultCase?.corridorId ?? history.profiles[0].corridorId
    };
    let activeCase;

    function indexedDays() {
        return new Map(history.days.map(day => [day.day, day]));
    }

    function indexedProfiles() {
        return new Map(history.profiles.map(p => [p.corridorId, p]));
    }

    function preferredDay() {
        const preferred = cases.find(item => days.has(dayOf(item)));
        return preferred ? dayOf(preferred) : history.days.at(-1).day;
    }

    function changeMonth() {
        history = datasets.get(state.month);
        days = indexedDays();
        profiles = indexedProfiles();
        holidays = new Set(history.publicHolidays ?? []);
        state.day = preferredDay();
        state.week = weekFor(state.day).start;
        if (!profiles.has(state.corridor)) state.corridor = history.profiles[0].corridorId;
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
        group.setAttribute('aria-label', t('图表形式'));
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

    function showRoad(corridor) {
        state.corridor = corridor;
        state.page = 'single';
        if (state.mode === 'day') state.week = weekFor(state.day).start;
        render();
    }

    function openDay(day, corridor) {
        const from = new Date(day + 'T00:00:00.001+08:00');
        const to = new Date(+from + 86_400_000);
        const params = new URLSearchParams({from: from.toISOString(), to: to.toISOString(), corridor, period: state.period});
        location.search = params.toString();
    }

    function dayAction(day, corridor, compact = false) {
        const archive = window.rainrouteSample || history.archiveOnly;
        if (!days.get(day).periods[state.period].expected) return null;
        const matching = archive && cases.find(item => {
            if (dayOf(item) !== day) return false;
            const {from, to} = item.observations;
            return window.rainrouteAnalytics.expectedWindows(new Date(Date.parse(from) + 1), to, state.period) > 0;
        });
        if (archive && !matching) return null;
        const label = archive ? t('查看该日精选回放') : t('查看当日趋势');
        const action = button(compact ? t('查看 ↗') : label + ' ↗', () => archive ? openCase(matching, corridor) : openDay(day, corridor));
        if (compact) action.setAttribute('aria-label', day + ' ' + label);
        action.className = 'history-action';
        return action;
    }

    function coverageMatrix(week) {
        const wrap = element('div', null, 'coverage-grid');
        const matrix = element('table');
        matrix.setAttribute('aria-label', t('各日各走廊有效时段比例'));
        const header = matrix.createTHead().insertRow();
        header.append(element('th', t('走廊')));
        week.days.forEach(day => {
            const cell = element('th', t(weekdayNames[weekday(day)]));
            cell.append(element('div', short(day)));
            if (holidays.has(day)) cell.title = t('公众假期');
            cell.scope = 'col';
            header.append(cell);
        });
        const body = matrix.createTBody();
        for (const id of [...profiles.keys(), '共同']) {
            const tr = body.insertRow();
            if (id === '共同') tr.className = 'coverage-common';
            if (id === state.corridor) tr.className = 'selected-road';
            const label = element('th', t(id));
            label.scope = 'row';
            tr.append(label);
            for (const day of week.days) {
                const current = days.get(day)?.periods[state.period];
                const used = id === '共同' ? current?.common : current?.rows.find(row => row.corridorId === id).slots;
                const percent = current?.expected ? Math.round(used / current.expected * 100) : null;
                const td = tr.insertCell();
                const cell = button(percent == null ? '—' : percent + '%', () => {
                    state.day = day;
                    state.mode = 'day';
                    if (id !== '共同') state.corridor = id;
                    render();
                    byId('history-day').focus();
                }, state.mode === 'day' && state.day === day && (state.corridor === id || id === '共同'));
                cell.disabled = !current;
                cell.title = day + ' · ' + t(id) + ' · ' + (current ? coverage(used, current.expected) : t('超出分析范围'));
                cell.setAttribute('aria-label', cell.title);
                if (percent == null) cell.classList.add('coverage-empty');
                else {
                    const tone = percent === 100 ? '#176b59' : percent >= 90 ? '#a0c8b5' :
                        percent >= 50 ? '#c4e0cf' : percent > 0 ? '#dfede0' : '#edf0eb';
                    cell.style.setProperty('--cell', tone);
                    if (percent === 100) cell.classList.add('coverage-high');
                }
                td.append(cell);
            }
        }
        wrap.append(matrix, element('p', t('百分比按理论 15 分钟时段计算。点选单元格查看对应日期。'), 'coverage-ramp'));
        return wrap;
    }

    function overview(week, mapState) {
        const isDay = state.mode === 'day';
        const current = (isDay ? days.get(state.day) : week).periods[state.period];
        const common = state.scope === 'common';
        const hasIndividual = current.rows.some(row => row.slots > 0);
        byId('history-status').textContent = (current.expected ? t('五路共同覆盖') + ' ' : '') + coverage(current.common, current.expected) +
            (common && current.common === 0 && hasIndividual ? ' · ' + t('可切换至各路有效') : '');
        const rows = current.rows;
        const selectedSpeed = row => common ? row.commonSpeedKmh : row.speedKmh;
        const road = row => {
            const link = button(row.corridorId + ' · ' + t(profiles.get(row.corridorId).name), () => showRoad(row.corridorId));
            link.className = 'road-button';
            return link;
        };
        let values;
        if (state.overviewView === 'table') {
            values = table([t('走廊'), t('加权均速'), t('各路有效时段')], rows.map(row => [
                road(row), speed(selectedSpeed(row)), coverage(row.slots, current.expected)
            ]));
        } else {
            values = dotChart(rows.map(row => ({
                label: road(row), marks: [{value: selectedSpeed(row), name: t('车速')}],
                empty: !current.expected ? inactivePeriod() : common ? t('暂无共同车速') : t('暂无有效车速'),
                note: t('各路覆盖') + ' ' + coverage(row.slots, current.expected)
            })), {format: value => value.toFixed(1)});
        }
        const grid = element('div', null, 'dashboard-grid overview-grid');
        const comparison = common
            ? panel(t('共同区间车速'), t('五路使用同一批有效时段，按有效车辆数加权'), values)
            : panel(t('各路有效车速'), t('按各路有效观测加权，各路覆盖时段可能不同'), values);
        const map = panel(t('监测路网'), t('点选地图上的监测点查看路段'), atlas(rows.map(row => ({
            profile: profiles.get(row.corridorId), active: row.corridorId === state.corridor,
            value: selectedSpeed(row), detail: speed(selectedSpeed(row))
        })), {openRoad: showRoad, mapState}));
        if (isDay) {
            const action = dayAction(state.day, state.corridor);
            if (action) map.append(action);
        }
        grid.append(comparison, map);
        chart.append(grid);
        details.append(panel(t('本周覆盖'), range(week) + ' · ' + t('各路与五路共同区间'), coverageMatrix(week)));
    }

    function composition(row) {
        const box = element('div', null, 'composition');
        const strip = element('div', null, 'composition-track');
        strip.setAttribute('aria-hidden', 'true');
        const legend = element('ul', null, 'composition-legend');
        const colors = ['#386a9a', '#62a890', '#b88752', '#8b978d'];
        rainfall.forEach(([key, text], i) => {
            const amount = row.composition[key];
            const segment = element('span');
            segment.style.setProperty('--swatch', colors[i]);
            segment.style.width = (row.slots ? amount / row.slots * 100 : 0) + '%';
            strip.append(segment);
            const label = element('li');
            label.style.setProperty('--swatch', colors[i]);
            label.append(element('i'), element('span', t(text)), element('strong',
                t('{0} 段', amount) + (row.slots ? ' · ' + (100 * amount / row.slots).toFixed(1) + '%' : '')));
            legend.append(label);
        });
        box.append(strip, legend);
        return box;
    }

    function single(week) {
        const current = rowFor(week, state.corridor);
        const data = week.periods[state.period];
        byId('history-status').textContent = range(week) + ' · ' + (data.expected ? t('有效时段') + ' ' : '') + coverage(current.slots, data.expected);
        const daily = week.days.map(day => {
            const i = weekday(day);
            const unit = days.get(day);
            const row = rowFor(unit, state.corridor);
            return {day, shortDate: short(day), dayLabel: t(weekdayNames[i]), value: row?.speedKmh,
                note: unit ? coverage(row.slots, unit.periods[state.period].expected) : t('超出分析范围'),
                action: row?.slots ? dayAction(day, state.corridor, true) : null,
                weekend: i > 4, holiday: holidays.has(day)};
        });
        const dayView = state.singleView === 'table'
            ? table([t('星期与日期'), t('加权均速'), t('有效时段')], daily.map(row => {
                const label = element('span', row.dayLabel + ' ' + row.shortDate);
                if (row.action) label.append(' ', row.action);
                return [label, speed(row.value), row.note];
            })) : weekColumns(daily);
        const grid = element('div', null, 'dashboard-grid');
        grid.append(panel(t('周内车速'), t('每天按有效车辆数加权 · km/h'), dayView),
            panel(t('雨况构成'), t('{0} 个有效车速时段', current.slots), composition(current)));
        chart.append(grid);
        const pairedControls = viewButtons('weeklyView', [['dots', t('配对点图')], ['table', t('数据表')]]);
        pairedControls.classList.add('panel-switches');
        const counts = p => t('{0} 有雨 / {1} 无雨 · {2} 个日型与钟点组合 · {3} 个有雨日期 / {4} 个有雨窗口',
            p.wet.slots, p.dry.slots, p.matchedClocks, p.wetDates, p.wetWindows) +
            (p.wetDates === 1 ? ' · ' + t('单日观察') : '');
        const weeklyRows = history.weeks.map(item => {
            const row = rowFor(item, state.corridor);
            const p = row.comparison;
            return {label: range(item), row, paired: p?.matchedClocks ? p : null};
        });
        let weeklyView;
        if (state.weeklyView === 'table') {
            weeklyView = table([t('周次'), t('当周加权均速'), t('同类有雨'), t('同类无雨'), t('差值'), t('可比样本')],
                weeklyRows.map(({label, row, paired}) => {
                    const delta = paired ? paired.wet.speedKmh - paired.dry.speedKmh : null;
                    return [label, speed(row.speedKmh), speed(paired?.wet.speedKmh), speed(paired?.dry.speedKmh),
                        delta == null ? '—' : (delta > 0 ? '+' : '') + delta.toFixed(1) + ' km/h',
                        paired ? counts(paired) : t('暂无可比样本')];
                }));
        } else {
            weeklyView = dotChart(weeklyRows.map(({label, row, paired}) => ({
                label: element('strong', label), empty: t('暂无可比样本'),
                note: t('当周') + ' ' + speed(row.speedKmh) + (paired ? ' · ' + counts(paired) : ''),
                marks: [{name: t('有雨'), kind: 'wet', value: paired?.wet.speedKmh},
                    {name: t('无雨'), kind: 'dry', value: paired?.dry.speedKmh}]
            })), {paired: true, format: value => value.toFixed(1)});
        }
        const dayTypeNote = holidays.size ? ' · ' + t('公众假期单列') : '';
        details.append(panel(t('有雨与无雨车速'), t('同周、同日型、同一 15 分钟起点配对') + dayTypeNote, pairedControls, weeklyView,
            element('p', t('组内按有效车辆数加权，再等权平均各匹配组合。雨量窗口可重叠，差值用于描述样本。'), 'history-note')));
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

    function render(mapState) {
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
            byId('history-cases').hidden = !cases.length;
            byId('case-source-details').hidden = !activeCase?.source;
            byId('case-provenance').textContent = t(activeCase?.source ?? '');
            byId('replay-title').textContent = t('车速与降雨回放');
            byId('history-case-options').replaceChildren(...cases.map(item => {
                const control = button(null, () => openCase(item), item === activeCase);
                const date = new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Hong_Kong', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
                control.append(element('strong', t(item.label)), element('small', item.corridorId + ' · ' +
                    date.format(new Date(item.observations.from)) + '–' + date.format(new Date(item.observations.to))));
                return control;
            }));
            return;
        }
        chart.querySelector('.atlas')?.dispose();
        chart.replaceChildren();
        details.replaceChildren();
        controls.replaceChildren();
        const isOverview = state.page === 'overview';
        byId('history-title').textContent = isOverview ? t('五条走廊的车速与覆盖') : t(profiles.get(state.corridor).name);
        byId('history-source').textContent = t('RainRoute HK · 交通与降雨观测');
        byId('history-provenance').textContent = t('{0} 至 {1}', history.days[0].day, history.days.at(-1).day) + ' · ' + t(history.label);
        if (datasets.size > 1) controls.append(selector(t('月份'), [...datasets.keys()].sort().map(month => [month, monthName(month)]), 'month', changeMonth));
        if (isOverview) controls.append(selector(t('统计粒度'), [['day', t('按天')], ['week', t('按周')]], 'mode', () => {
            if (state.mode === 'week') state.week = weekFor(state.day).start;
        }));
        if (isOverview && state.mode === 'day') {
            controls.append(selector(t('日期'), history.days.map(item => [item.day, item.day + (holidays.has(item.day) ? ' · ' + t('假期') : '')]), 'day', () => {
                state.week = weekFor(state.day).start;
            }));
        } else {
            controls.append(selector(t('自然周'), history.weeks.map(item => [item.start, range(item)]), 'week', () => {
                state.day = history.weeks.find(item => item.start === state.week).days.find(day => days.has(day));
            }));
        }
        controls.append(selector(t('走廊'), history.profiles.map(p => [p.corridorId, p.corridorId + ' · ' + t(p.name)]), 'corridor'));
        controls.append(selector(t('时段'), periods.map(([value, label]) => [value, t(label)]), 'period'));
        if (isOverview) controls.append(selector(t('比较口径'), [['common', t('五路共同')], ['individual', t('各路有效')]], 'scope'));
        const week = history.weeks.find(item => item.start === state.week);
        if (isOverview) {
            controls.append(viewButtons('overviewView', [['dots', t('车速点图')], ['table', t('数据表')]]));
            overview(week, mapState);
        } else {
            controls.append(viewButtons('singleView', [['columns', t('周内图')], ['table', t('数据表')]]));
            single(week);
        }
        if (focused && (controls.contains(byId(focused)) || details.contains(byId(focused)))) byId(focused).focus();
    }

    nav.hidden = false;
    window.addEventListener('rainroute:language', () => render(chart.querySelector('.atlas')?.getState()));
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

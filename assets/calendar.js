/* Bethel Youth United — Calendar renderer and homepage controller.
 *
 * Exports window.ByuCalendar = { create(container, options) }.
 * Auto-initializes on the homepage only when #byu-calendar[data-public] exists.
 * All dynamic data uses textContent only. All calendar dates use UTC / German dates.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var TYPE_ORDER = ['bible', 'prayer', 'special'];
    var DEFAULT_TYPES = {
        bible: 'Bible class',
        prayer: 'Prayer',
        special: 'Special'
    };
    var WEEKDAYS = [
        { short: 'MO', full: 'Monday', highlight: false },
        { short: 'TU', full: 'Tuesday', highlight: false },
        { short: 'WE', full: 'Wednesday', highlight: false },
        { short: 'TH', full: 'Thursday', highlight: false },
        { short: 'FR', full: 'Friday', highlight: true },
        { short: 'SA', full: 'Saturday', highlight: false },
        { short: 'SU', full: 'Sunday', highlight: false }
    ];

    var monthYearFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        month: 'long',
        year: 'numeric'
    });

    var dayPartsFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    var shortPartsFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });

    function clearElement(el) {
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
    }

    function getEventTypes() {
        if (window.EventStore && window.EventStore.types) {
            return window.EventStore.types;
        }
        return DEFAULT_TYPES;
    }

    function normalizeType(value) {
        var t = normalizeText(value);
        return TYPE_ORDER.indexOf(t) !== -1 ? t : 'special';
    }

    function getTypeLabel(type) {
        var map = getEventTypes();
        return Object.prototype.hasOwnProperty.call(map, type) ? map[type] : DEFAULT_TYPES.special;
    }

    function getToday() {
        if (window.EventStore && typeof window.EventStore.today === 'function') {
            return window.EventStore.today();
        }
        var parts = {};
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Berlin',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(new Date()).forEach(function (p) {
            if (p.type !== 'literal') parts[p.type] = Number(p.value);
        });
        return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).toISOString().slice(0, 10);
    }

    function addDays(iso, days) {
        if (window.EventStore && typeof window.EventStore.addDays === 'function') {
            return window.EventStore.addDays(iso, days);
        }
        var d = new Date(iso + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
    }

    function parseIso(iso) {
        if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
        var d = new Date(iso + 'T00:00:00Z');
        if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return null;
        return d;
    }

    function isoFromYMD(year, month1To12, day) {
        return new Date(Date.UTC(year, month1To12 - 1, day)).toISOString().slice(0, 10);
    }

    function monthIndex(year, month0To11) {
        return year * 12 + month0To11;
    }

    function fromMonthIndex(idx) {
        var year = Math.floor(idx / 12);
        var month = ((idx % 12) + 12) % 12;
        return { year: year, month: month };
    }

    function getDateParts(iso, fmt) {
        var d = parseIso(iso);
        if (!d) return null;
        var map = {};
        fmt.formatToParts(d).forEach(function (p) {
            if (p.type !== 'literal') map[p.type] = p.value;
        });
        return map;
    }

    function formatMonthYear(year, month0To11) {
        return monthYearFmt.format(new Date(Date.UTC(year, month0To11, 1)));
    }

    function formatDayLabel(iso) {
        var p = getDateParts(iso, dayPartsFmt);
        if (!p) return iso;
        return p.weekday + ' ' + p.day + ' ' + p.month;
    }

    function formatTooltipDate(iso) {
        var p = getDateParts(iso, shortPartsFmt);
        if (!p) return iso;
        return p.weekday + ' ' + p.day + ' ' + p.month;
    }

    function formatFullDate(iso) {
        var p = getDateParts(iso, dayPartsFmt);
        if (!p) return iso;
        return p.weekday + ' ' + p.day + ' ' + p.month + ' ' + p.year;
    }

    function formatLongDateRange(startIso, endIso) {
        if (!endIso || endIso <= startIso) return formatFullDate(startIso);
        var s = getDateParts(startIso, dayPartsFmt);
        var e = getDateParts(endIso, dayPartsFmt);
        if (!s || !e) return startIso + ' \u2013 ' + endIso;
        if (s.year === e.year) {
            return s.weekday + ' ' + s.day + ' ' + s.month + ' \u2013 ' + e.weekday + ' ' + e.day + ' ' + e.month + ' ' + e.year;
        }
        return formatFullDate(startIso) + ' \u2013 ' + formatFullDate(endIso);
    }

    function formatShortDateRange(startIso, endIso) {
        if (!endIso || endIso <= startIso) return '';
        var s = getDateParts(startIso, shortPartsFmt);
        var e = getDateParts(endIso, shortPartsFmt);
        if (!s || !e) return startIso + ' \u2013 ' + endIso;
        if (s.year === e.year && s.month === e.month) {
            return s.day + ' \u2013 ' + e.day + ' ' + e.month + ' ' + e.year;
        }
        if (s.year === e.year) {
            return s.day + ' ' + s.month + ' \u2013 ' + e.day + ' ' + e.month + ' ' + e.year;
        }
        return s.day + ' ' + s.month + ' ' + s.year + ' \u2013 ' + e.day + ' ' + e.month + ' ' + e.year;
    }

    function formatTileParts(iso) {
        var p = getDateParts(iso, shortPartsFmt);
        if (!p) return { weekday: '', day: '', month: '' };
        return {
            weekday: String(p.weekday || '').toUpperCase(),
            day: String(p.day || ''),
            month: String(p.month || '').toUpperCase()
        };
    }

    function formatClockTime(value) {
        var m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || '');
        if (!m) return value || '';
        var h24 = parseInt(m[1], 10);
        var suffix = h24 >= 12 ? 'PM' : 'AM';
        var h12 = h24 % 12;
        if (h12 === 0) h12 = 12;
        return h12 + ':' + m[2] + ' ' + suffix;
    }

    function formatTimeText(ev) {
        if (ev.start && ev.end) return formatClockTime(ev.start) + ' \u2013 ' + formatClockTime(ev.end);
        if (ev.start) return formatClockTime(ev.start);
        return 'All day';
    }

    function isOnlinePlace(place) {
        return /zoom|online/i.test(place || '');
    }

    function isTouchOnlyDevice() {
        return Boolean(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    }

    function getWeeklyZoomHref() {
        var weekly = document.getElementById('weekly');
        if (!weekly) return '';
        var links = weekly.querySelectorAll('a[href]');
        for (var i = 0; i < links.length; i += 1) {
            var raw = links[i].getAttribute('href') || '';
            try {
                var url = new URL(raw, window.location.href);
                if ((url.protocol === 'https:' || url.protocol === 'http:') &&
                    (url.hostname === 'zoom.us' || url.hostname.slice(-8) === '.zoom.us')) {
                    return url.href;
                }
            } catch (e) {
                /* ignore invalid href */
            }
        }
        return '';
    }

    function normalizeText(value) {
        if (value == null) return '';
        return String(value).replace(/\r\n?/g, '\n').trim();
    }

    function normalizeEvents(list) {
        if (!Array.isArray(list)) return [];
        var clean = [];
        list.forEach(function (item) {
            if (!item || typeof item !== 'object') return;
            var date = normalizeText(item.date);
            var title = normalizeText(item.title);
            if (!parseIso(date) || !title) return;
            var endDate = normalizeText(item.endDate);
            if (!parseIso(endDate) || endDate <= date) endDate = '';
            clean.push({
                id: normalizeText(item.id),
                title: title,
                type: normalizeType(item.type),
                date: date,
                endDate: endDate,
                start: normalizeText(item.start),
                end: normalizeText(item.end),
                place: normalizeText(item.place),
                details: normalizeText(item.details),
                weekly: Boolean(item.weekly)
            });
        });
        clean.sort(function (a, b) {
            var x = a.date + (a.start || '00:00') + a.title;
            var y = b.date + (b.start || '00:00') + b.title;
            return x < y ? -1 : x > y ? 1 : 0;
        });
        return clean;
    }

    function scheduleEvents(saved, fromIso, toIso) {
        if (window.EventStore && typeof window.EventStore.schedule === 'function') {
            return normalizeEvents(window.EventStore.schedule(saved, fromIso, toIso));
        }
        return saved.slice();
    }

    function eventsForDate(events, iso) {
        return events.filter(function (ev) {
            var end = ev.endDate || ev.date;
            return ev.date <= iso && end >= iso;
        });
    }

    function uniqueTypesForDay(dayEvents) {
        var seen = Object.create(null);
        dayEvents.forEach(function (ev) {
            seen[normalizeType(ev.type)] = true;
        });
        return TYPE_ORDER.filter(function (t) {
            return Boolean(seen[t]);
        });
    }

    function buildMonthEventMap(events, year, month0To11) {
        var map = Object.create(null);
        var daysInMonth = new Date(Date.UTC(year, month0To11 + 1, 0)).getUTCDate();
        var monthStart = isoFromYMD(year, month0To11 + 1, 1);
        var monthEnd = isoFromYMD(year, month0To11 + 1, daysInMonth);

        events.forEach(function (ev) {
            var evEnd = ev.endDate || ev.date;
            if (ev.date > monthEnd || evEnd < monthStart) return;
            var cur = ev.date < monthStart ? monthStart : ev.date;
            var stop = evEnd > monthEnd ? monthEnd : evEnd;
            var guard = 0;
            while (cur <= stop && guard < 65) {
                if (!map[cur]) map[cur] = [];
                map[cur].push(ev);
                if (cur === stop) break;
                cur = addDays(cur, 1);
                guard += 1;
            }
        });
        return map;
    }

    function createSvg(className, elements) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', className);
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.75');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');

        elements.forEach(function (spec) {
            var node = document.createElementNS(SVG_NS, spec.tag);
            Object.keys(spec.attrs).forEach(function (k) {
                node.setAttribute(k, spec.attrs[k]);
            });
            svg.appendChild(node);
        });
        return svg;
    }

    function iconChevronLeft() {
        return createSvg('cal-icon', [{ tag: 'path', attrs: { d: 'M15 6l-6 6 6 6' } }]);
    }

    function iconChevronRight(small) {
        return createSvg(small ? 'cal-icon cal-icon--sm' : 'cal-icon', [{ tag: 'path', attrs: { d: 'M9 6l6 6-6 6' } }]);
    }

    function iconArrowRight() {
        return createSvg('cal-icon cal-icon--sm', [{ tag: 'path', attrs: { d: 'M5 12h14M13 6l6 6-6 6' } }]);
    }

    function iconClose() {
        return createSvg('cal-icon', [{ tag: 'path', attrs: { d: 'M6 6l12 12M18 6l-12 12' } }]);
    }

    function iconClock() {
        return createSvg('cal-icon cal-icon--sm', [
            { tag: 'circle', attrs: { cx: '12', cy: '12', r: '9' } },
            { tag: 'path', attrs: { d: 'M12 7v5l3.5 2' } }
        ]);
    }

    function iconPin() {
        return createSvg('cal-icon cal-icon--sm', [
            { tag: 'path', attrs: { d: 'M12 21s-6.5-5.3-6.5-11a6.5 6.5 0 1 1 13 0c0 5.7-6.5 11-6.5 11z' } },
            { tag: 'circle', attrs: { cx: '12', cy: '10', r: '2.5' } }
        ]);
    }

    function iconVideo() {
        return createSvg('cal-icon cal-icon--sm', [
            { tag: 'rect', attrs: { x: '2.5', y: '6', width: '13.5', height: '12', rx: '2.5' } },
            { tag: 'path', attrs: { d: 'M16 10.2l5.2-3a.75.75 0 0 1 1.1.65v8.3a.75.75 0 0 1-1.1.65l-5.2-3' } }
        ]);
    }

    function iconCalendar(small) {
        return createSvg(small ? 'cal-icon cal-icon--sm' : 'cal-icon', [
            { tag: 'rect', attrs: { x: '3', y: '4.5', width: '18', height: '16.5', rx: '2.5' } },
            { tag: 'path', attrs: { d: 'M8 2.5v4M16 2.5v4M3 9.5h18' } }
        ]);
    }

    function iconCalendarPlus() {
        return createSvg('cal-icon cal-icon--sm', [
            { tag: 'rect', attrs: { x: '3', y: '4.5', width: '18', height: '16.5', rx: '2.5' } },
            { tag: 'path', attrs: { d: 'M8 2.5v4M16 2.5v4M3 9.5h18M12 13v4.5M9.75 15.25h4.5' } }
        ]);
    }

    function iconAlert() {
        return createSvg('cal-icon', [
            { tag: 'circle', attrs: { cx: '12', cy: '12', r: '9.5' } },
            { tag: 'path', attrs: { d: 'M12 8v5M12 16.5h.01' } }
        ]);
    }

    function createTypeBadge(type) {
        var badge = document.createElement('span');
        badge.className = 'cal-type-badge cal-type-badge--' + normalizeType(type);
        badge.textContent = getTypeLabel(type);
        return badge;
    }

    function createCalendar(container, options) {
        if (!container) return null;
        void options;

        var savedEvents = [];
        var initToday = parseIso(getToday());
        var viewYear = initToday.getUTCFullYear();
        var viewMonth = initToday.getUTCMonth();
        var selectedDate = null;
        var showAllUpcoming = false;
        var activeTooltipBtn = null;

        clearElement(container);

        var widget = document.createElement('div');
        widget.className = 'cal-widget';

        /* Message view (loading / error) */
        var messageWrap = document.createElement('div');
        messageWrap.className = 'cal-card cal-message-card';
        messageWrap.hidden = true;
        widget.appendChild(messageWrap);

        /* Main two-column layout */
        var layout = document.createElement('div');
        layout.className = 'cal-layout';

        /* Left: Month panel */
        var monthPanel = document.createElement('div');
        monthPanel.className = 'cal-card cal-month-panel';

        var header = document.createElement('div');
        header.className = 'cal-header';

        var monthTitle = document.createElement('h3');
        monthTitle.className = 'cal-month-title';
        monthTitle.setAttribute('aria-live', 'polite');

        var nav = document.createElement('div');
        nav.className = 'cal-nav';

        var prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'cal-nav-btn';
        prevBtn.setAttribute('aria-label', 'Previous month');
        prevBtn.appendChild(iconChevronLeft());

        var todayBtn = document.createElement('button');
        todayBtn.type = 'button';
        todayBtn.className = 'cal-today-btn';
        todayBtn.textContent = 'Today';

        var nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'cal-nav-btn';
        nextBtn.setAttribute('aria-label', 'Next month');
        nextBtn.appendChild(iconChevronRight(false));

        nav.appendChild(prevBtn);
        nav.appendChild(todayBtn);
        nav.appendChild(nextBtn);
        header.appendChild(monthTitle);
        header.appendChild(nav);
        monthPanel.appendChild(header);

        var tableWrap = document.createElement('div');
        tableWrap.className = 'cal-table-wrap';

        var table = document.createElement('table');
        table.className = 'cal-table';

        var thead = document.createElement('thead');
        var headRow = document.createElement('tr');
        WEEKDAYS.forEach(function (wd) {
            var th = document.createElement('th');
            th.setAttribute('scope', 'col');
            if (wd.highlight) th.className = 'cal-weekday--fri';
            var vis = document.createElement('span');
            vis.setAttribute('aria-hidden', 'true');
            vis.textContent = wd.short;
            var sr = document.createElement('span');
            sr.className = 'cal-sr-only';
            sr.textContent = wd.full;
            th.appendChild(vis);
            th.appendChild(sr);
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        var tbody = document.createElement('tbody');
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        monthPanel.appendChild(tableWrap);

        var legend = document.createElement('div');
        legend.className = 'cal-legend';
        legend.setAttribute('aria-hidden', 'true');
        TYPE_ORDER.forEach(function (type, idx) {
            if (idx > 0) {
                var sep = document.createElement('span');
                sep.className = 'cal-legend-sep';
                sep.textContent = '\u00B7';
                legend.appendChild(sep);
            }
            var item = document.createElement('span');
            item.className = 'cal-legend-item';
            var dot = document.createElement('span');
            dot.className = 'cal-dot cal-dot--' + type;
            var text = document.createElement('span');
            text.textContent = getTypeLabel(type);
            item.appendChild(dot);
            item.appendChild(text);
            legend.appendChild(item);
        });
        monthPanel.appendChild(legend);

        var dayPanel = document.createElement('div');
        dayPanel.className = 'cal-day-panel cal-day-panel--empty';
        dayPanel.setAttribute('aria-live', 'polite');
        monthPanel.appendChild(dayPanel);

        /* Pure-addition floating tooltip (aria-hidden, desktop/keyboard only) */
        var tooltip = document.createElement('div');
        tooltip.className = 'cal-tooltip';
        tooltip.setAttribute('aria-hidden', 'true');

        var tooltipDot = document.createElement('span');
        tooltipDot.className = 'cal-dot cal-tooltip-dot';

        var tooltipDate = document.createElement('span');
        tooltipDate.className = 'cal-tooltip-date';

        var tooltipTitle = document.createElement('span');
        tooltipTitle.className = 'cal-tooltip-title';

        var tooltipMore = document.createElement('span');
        tooltipMore.className = 'cal-tooltip-more';

        tooltip.appendChild(tooltipDot);
        tooltip.appendChild(tooltipDate);
        tooltip.appendChild(tooltipTitle);
        tooltip.appendChild(tooltipMore);
        monthPanel.appendChild(tooltip);

        layout.appendChild(monthPanel);

        /* Right: Coming up panel */
        var upcomingPanel = document.createElement('div');
        upcomingPanel.className = 'cal-card cal-upcoming-panel';

        var upcomingHeader = document.createElement('div');
        upcomingHeader.className = 'cal-upcoming-header';

        var upcomingHeadingGroup = document.createElement('div');
        upcomingHeadingGroup.className = 'cal-upcoming-heading-group';

        var upcomingTitle = document.createElement('h3');
        upcomingTitle.className = 'cal-upcoming-title';
        upcomingTitle.textContent = 'Coming up';

        var countPill = document.createElement('span');
        countPill.className = 'cal-count-pill';
        countPill.textContent = '0 events';

        upcomingHeadingGroup.appendChild(upcomingTitle);
        upcomingHeadingGroup.appendChild(countPill);

        var icsBtn = document.createElement('button');
        icsBtn.type = 'button';
        icsBtn.className = 'cal-ics-btn';
        icsBtn.appendChild(iconCalendarPlus());
        var icsLabel = document.createElement('span');
        icsLabel.textContent = 'Add to my calendar';
        icsBtn.appendChild(icsLabel);
        icsBtn.addEventListener('click', function () {
            if (!window.EventStore || typeof window.EventStore.toIcs !== 'function') return;
            var icsContent = window.EventStore.toIcs(savedEvents);
            var blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
            var url = URL.createObjectURL(blob);
            var link = document.createElement('a');
            link.href = url;
            link.download = 'bethel-youth-united.ics';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(function () {
                URL.revokeObjectURL(url);
            }, 60000);
        });

        upcomingHeader.appendChild(upcomingHeadingGroup);
        upcomingHeader.appendChild(icsBtn);
        upcomingPanel.appendChild(upcomingHeader);

        var upcomingContent = document.createElement('div');
        upcomingContent.className = 'cal-upcoming-content';
        upcomingPanel.appendChild(upcomingContent);

        layout.appendChild(upcomingPanel);

        widget.appendChild(layout);
        container.appendChild(widget);

        function getBounds() {
            var todayIso = getToday();
            var t = parseIso(todayIso);
            var curIdx = monthIndex(t.getUTCFullYear(), t.getUTCMonth());
            return {
                todayIso: todayIso,
                todayYear: t.getUTCFullYear(),
                todayMonth: t.getUTCMonth(),
                minIdx: curIdx - 12,
                maxIdx: curIdx + 36
            };
        }

        function getMonthEvents(year, month0To11) {
            var daysInMonth = new Date(Date.UTC(year, month0To11 + 1, 0)).getUTCDate();
            var fromIso = isoFromYMD(year, month0To11 + 1, 1);
            var toIso = isoFromYMD(year, month0To11 + 1, daysInMonth);
            return scheduleEvents(savedEvents, fromIso, toIso);
        }

        function getUpcomingEvents() {
            var todayIso = getToday();
            var toIso = addDays(todayIso, 34);
            var all = scheduleEvents(savedEvents, todayIso, toIso);
            return all.filter(function (ev) {
                return (ev.endDate || ev.date) >= todayIso;
            });
        }

        function hideTooltip() {
            activeTooltipBtn = null;
            tooltip.classList.remove('cal-tooltip--open');
        }

        function showTooltip(btn, iso, dayEvents) {
            if (isTouchOnlyDevice() || !btn || !dayEvents || !dayEvents.length) return;
            var first = dayEvents[0];
            var firstType = normalizeType(first.type);

            tooltipDot.className = 'cal-dot cal-tooltip-dot cal-dot--' + firstType;
            tooltipDate.textContent = formatTooltipDate(iso) + ' \u00B7 ';
            tooltipTitle.textContent = first.title;
            if (dayEvents.length > 1) {
                tooltipMore.textContent = ' +' + (dayEvents.length - 1) + ' more';
                tooltipMore.hidden = false;
            } else {
                tooltipMore.textContent = '';
                tooltipMore.hidden = true;
            }

            activeTooltipBtn = btn;
            tooltip.style.setProperty('--cal-tip-left', '10px');
            tooltip.style.setProperty('--cal-tip-top', '0px');

            var panelRect = monthPanel.getBoundingClientRect();
            var targetEl = btn.querySelector('.cal-day-num') || btn;
            var targetRect = targetEl.getBoundingClientRect();
            var tipW = tooltip.offsetWidth;
            var tipH = tooltip.offsetHeight;
            var edgePad = 10;

            var centerX = targetRect.left - panelRect.left + targetRect.width / 2;
            var maxLeft = Math.max(edgePad, panelRect.width - tipW - edgePad);
            var left = Math.min(maxLeft, Math.max(edgePad, centerX - tipW / 2));
            var top = Math.max(edgePad, targetRect.top - panelRect.top - tipH - 10);
            var arrowX = Math.min(tipW - 14, Math.max(14, centerX - left));

            tooltip.style.setProperty('--cal-tip-left', Math.round(left) + 'px');
            tooltip.style.setProperty('--cal-tip-top', Math.round(top) + 'px');
            tooltip.style.setProperty('--cal-tip-arrow', Math.round(arrowX) + 'px');
            tooltip.classList.add('cal-tooltip--open');
        }

        function renderDayPanel() {
            clearElement(dayPanel);
            if (!selectedDate) {
                dayPanel.classList.add('cal-day-panel--empty');
                return;
            }
            var monthEvents = getMonthEvents(viewYear, viewMonth);
            var dayEvents = eventsForDate(monthEvents, selectedDate);
            if (!dayEvents.length) {
                selectedDate = null;
                dayPanel.classList.add('cal-day-panel--empty');
                return;
            }
            dayPanel.classList.remove('cal-day-panel--empty');

            var head = document.createElement('div');
            head.className = 'cal-day-panel-head';

            var heading = document.createElement('h4');
            heading.className = 'cal-day-panel-heading';
            heading.textContent = formatFullDate(selectedDate);

            var closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'cal-day-close';
            closeBtn.setAttribute('aria-label', 'Close day details');
            closeBtn.appendChild(iconClose());
            closeBtn.addEventListener('click', function () {
                var prevSelected = selectedDate;
                selectedDate = null;
                syncSelectedButtons();
                renderDayPanel();
                if (prevSelected) {
                    var btn = tbody.querySelector('button[data-date="' + prevSelected + '"]');
                    if (btn) btn.focus();
                }
            });

            head.appendChild(heading);
            head.appendChild(closeBtn);
            dayPanel.appendChild(head);

            var zoomHref = getWeeklyZoomHref();
            var list = document.createElement('ul');
            list.className = 'cal-day-list';

            dayEvents.forEach(function (ev) {
                var evType = normalizeType(ev.type);
                var li = document.createElement('li');
                li.className = 'cal-day-event cal-day-event--' + evType;

                var topRow = document.createElement('div');
                topRow.className = 'cal-day-event-head';

                var titleEl = document.createElement('div');
                titleEl.className = 'cal-day-event-title';
                titleEl.textContent = ev.title;
                topRow.appendChild(titleEl);
                topRow.appendChild(createTypeBadge(evType));
                li.appendChild(topRow);

                var meta = document.createElement('div');
                meta.className = 'cal-day-event-meta';

                if (ev.endDate && ev.endDate > ev.date) {
                    var dateChip = document.createElement('span');
                    dateChip.className = 'cal-day-event-chip cal-day-event-chip--date';
                    dateChip.appendChild(iconCalendar(true));
                    var dateText = document.createElement('span');
                    dateText.textContent = formatLongDateRange(ev.date, ev.endDate);
                    dateChip.appendChild(dateText);
                    meta.appendChild(dateChip);
                }

                var timeChip = document.createElement('span');
                timeChip.className = 'cal-day-event-chip';
                timeChip.appendChild(iconClock());
                var timeText = document.createElement('span');
                timeText.textContent = formatTimeText(ev);
                timeChip.appendChild(timeText);
                meta.appendChild(timeChip);

                if (ev.place) {
                    var placeChip = document.createElement('span');
                    placeChip.className = 'cal-day-event-chip';
                    placeChip.appendChild(isOnlinePlace(ev.place) ? iconVideo() : iconPin());
                    var placeText = document.createElement('span');
                    placeText.textContent = ev.place;
                    placeChip.appendChild(placeText);
                    meta.appendChild(placeChip);
                }

                li.appendChild(meta);

                if (ev.details) {
                    var detailsP = document.createElement('p');
                    detailsP.className = 'cal-day-event-details';
                    detailsP.textContent = ev.details;
                    li.appendChild(detailsP);
                }

                if (ev.weekly && zoomHref) {
                    var zoomLink = document.createElement('a');
                    zoomLink.className = 'cal-zoom-link';
                    zoomLink.href = zoomHref;
                    zoomLink.target = '_blank';
                    zoomLink.rel = 'noopener noreferrer';
                    zoomLink.appendChild(iconVideo());
                    var zoomText = document.createElement('span');
                    zoomText.textContent = 'Join on Zoom';
                    zoomLink.appendChild(zoomText);
                    zoomLink.appendChild(iconArrowRight());
                    li.appendChild(zoomLink);
                }

                list.appendChild(li);
            });

            dayPanel.appendChild(list);
        }

        function syncSelectedButtons() {
            var buttons = tbody.querySelectorAll('button.cal-day-btn');
            buttons.forEach(function (btn) {
                var isSelected = btn.getAttribute('data-date') === selectedDate;
                btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
            });
        }

        function renderMonth() {
            hideTooltip();
            var bounds = getBounds();
            var curIdx = monthIndex(viewYear, viewMonth);

            monthTitle.textContent = formatMonthYear(viewYear, viewMonth);
            prevBtn.disabled = curIdx <= bounds.minIdx;
            nextBtn.disabled = curIdx >= bounds.maxIdx;

            var firstDate = new Date(Date.UTC(viewYear, viewMonth, 1));
            var startOffset = (firstDate.getUTCDay() + 6) % 7;
            var daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
            var totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
            var monthEvents = getMonthEvents(viewYear, viewMonth);
            var monthMap = buildMonthEventMap(monthEvents, viewYear, viewMonth);

            clearElement(tbody);

            for (var cellIdx = 0; cellIdx < totalCells; cellIdx += 7) {
                var tr = document.createElement('tr');
                for (var col = 0; col < 7; col += 1) {
                    var dayNum = cellIdx + col - startOffset + 1;
                    var td = document.createElement('td');

                    if (dayNum < 1 || dayNum > daysInMonth) {
                        td.className = 'cal-cell cal-cell--outside';
                        td.setAttribute('aria-hidden', 'true');
                        tr.appendChild(td);
                        continue;
                    }

                    var iso = isoFromYMD(viewYear, viewMonth + 1, dayNum);
                    var isToday = iso === bounds.todayIso;
                    var dayEvents = monthMap[iso] || [];

                    td.className = 'cal-cell' + (isToday ? ' cal-cell--today' : '');

                    if (dayEvents.length > 0) {
                        td.classList.add('cal-cell--has-events');

                        var btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'cal-day-btn';
                        btn.setAttribute('data-date', iso);
                        btn.setAttribute('aria-pressed', selectedDate === iso ? 'true' : 'false');
                        if (isToday) {
                            btn.setAttribute('aria-current', 'date');
                        }
                        var countLabel = dayEvents.length === 1 ? '1 event' : dayEvents.length + ' events';
                        btn.setAttribute('aria-label', formatDayLabel(iso) + ', ' + countLabel);

                        var numSpan = document.createElement('span');
                        numSpan.className = 'cal-day-num';
                        numSpan.setAttribute('aria-hidden', 'true');
                        numSpan.textContent = String(dayNum);
                        btn.appendChild(numSpan);

                        var dotTypes = uniqueTypesForDay(dayEvents);
                        var dots = document.createElement('span');
                        dots.className = 'cal-dots';
                        dots.setAttribute('aria-hidden', 'true');
                        dotTypes.forEach(function (type) {
                            var dot = document.createElement('span');
                            dot.className = 'cal-dot cal-dot--' + type;
                            dots.appendChild(dot);
                        });
                        btn.appendChild(dots);

                        (function (buttonEl, targetIso, targetEvents) {
                            var lastPointerTouch = false;

                            buttonEl.addEventListener('pointerdown', function (e) {
                                lastPointerTouch = e.pointerType === 'touch';
                                if (lastPointerTouch) hideTooltip();
                            });
                            buttonEl.addEventListener('pointerenter', function (e) {
                                if (e.pointerType === 'touch') return;
                                showTooltip(buttonEl, targetIso, targetEvents);
                            });
                            buttonEl.addEventListener('pointerleave', function () {
                                if (activeTooltipBtn === buttonEl) hideTooltip();
                            });
                            buttonEl.addEventListener('focus', function () {
                                if (lastPointerTouch) return;
                                showTooltip(buttonEl, targetIso, targetEvents);
                            });
                            buttonEl.addEventListener('blur', function () {
                                lastPointerTouch = false;
                                if (activeTooltipBtn === buttonEl) hideTooltip();
                            });
                            buttonEl.addEventListener('keydown', function (e) {
                                if (e.key === 'Escape') hideTooltip();
                            });
                            buttonEl.addEventListener('click', function () {
                                selectedDate = selectedDate === targetIso ? null : targetIso;
                                syncSelectedButtons();
                                renderDayPanel();
                            });
                        })(btn, iso, dayEvents);

                        td.appendChild(btn);
                    } else {
                        if (isToday) {
                            td.setAttribute('aria-current', 'date');
                        }
                        var staticBox = document.createElement('div');
                        staticBox.className = 'cal-day-static';
                        var staticNum = document.createElement('span');
                        staticNum.className = 'cal-day-num';
                        staticNum.textContent = String(dayNum);
                        staticBox.appendChild(staticNum);
                        td.appendChild(staticBox);
                    }

                    tr.appendChild(td);
                }
                tbody.appendChild(tr);
            }
        }

        function renderUpcoming(keepToggleFocus) {
            clearElement(upcomingContent);
            var todayIso = getToday();
            var fullList = getUpcomingEvents();

            countPill.textContent = fullList.length === 1 ? '1 event' : fullList.length + ' events';

            if (fullList.length <= 3) {
                showAllUpcoming = false;
            }

            if (!fullList.length) {
                var empty = document.createElement('div');
                empty.className = 'cal-upcoming-empty';
                var iconWrap = document.createElement('div');
                iconWrap.className = 'cal-upcoming-empty-icon';
                iconWrap.setAttribute('aria-hidden', 'true');
                iconWrap.appendChild(iconCalendar(false));
                var msg = document.createElement('p');
                msg.textContent = 'No upcoming events yet. Check back soon.';
                empty.appendChild(iconWrap);
                empty.appendChild(msg);
                upcomingContent.appendChild(empty);
                return;
            }

            var visibleList = showAllUpcoming ? fullList : fullList.slice(0, 3);
            var list = document.createElement('ul');
            list.className = 'cal-upcoming-list';

            visibleList.forEach(function (ev, idx) {
                var evType = normalizeType(ev.type);
                var isFirst = idx === 0;
                var isRunningToday = ev.date <= todayIso && (ev.endDate || ev.date) >= todayIso;

                var li = document.createElement('li');
                li.className = 'cal-upcoming-item' + (isFirst ? ' cal-upcoming-item--next' : '');
                if (ev.id) li.setAttribute('data-id', ev.id);

                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'cal-upcoming-btn' + (isFirst ? ' cal-upcoming-btn--next' : '');

                var srDate = document.createElement('span');
                srDate.className = 'cal-sr-only';
                srDate.textContent = formatLongDateRange(ev.date, ev.endDate) + ', ';
                btn.appendChild(srDate);

                var tileParts = formatTileParts(ev.date);
                var tile = document.createElement('span');
                tile.className = 'cal-tile cal-tile--' + evType;
                tile.setAttribute('aria-hidden', 'true');

                var wdSpan = document.createElement('span');
                wdSpan.className = 'cal-tile-weekday';
                wdSpan.textContent = tileParts.weekday;

                var daySpan = document.createElement('span');
                daySpan.className = 'cal-tile-day';
                daySpan.textContent = tileParts.day;

                var monSpan = document.createElement('span');
                monSpan.className = 'cal-tile-month';
                monSpan.textContent = tileParts.month;

                tile.appendChild(wdSpan);
                tile.appendChild(daySpan);
                tile.appendChild(monSpan);
                btn.appendChild(tile);

                var body = document.createElement('span');
                body.className = 'cal-upcoming-body';

                var nameEl = document.createElement('span');
                nameEl.className = 'cal-upcoming-name';
                nameEl.textContent = ev.title;
                body.appendChild(nameEl);

                if (ev.endDate && ev.endDate > ev.date) {
                    var rangeEl = document.createElement('span');
                    rangeEl.className = 'cal-upcoming-range';
                    rangeEl.textContent = formatShortDateRange(ev.date, ev.endDate);
                    body.appendChild(rangeEl);
                }

                var meta = document.createElement('span');
                meta.className = 'cal-upcoming-meta';

                var timeItem = document.createElement('span');
                timeItem.className = 'cal-upcoming-meta-item';
                timeItem.appendChild(iconClock());
                var timeLabel = document.createElement('span');
                timeLabel.textContent = formatTimeText(ev);
                timeItem.appendChild(timeLabel);
                meta.appendChild(timeItem);

                if (ev.place) {
                    var sep = document.createElement('span');
                    sep.className = 'cal-upcoming-meta-sep';
                    sep.setAttribute('aria-hidden', 'true');
                    sep.textContent = '\u00B7';
                    meta.appendChild(sep);

                    var placeItem = document.createElement('span');
                    placeItem.className = 'cal-upcoming-meta-item';
                    placeItem.appendChild(isOnlinePlace(ev.place) ? iconVideo() : iconPin());
                    var placeLabel = document.createElement('span');
                    placeLabel.textContent = ev.place;
                    placeItem.appendChild(placeLabel);
                    meta.appendChild(placeItem);
                }

                body.appendChild(meta);
                btn.appendChild(body);

                var badges = document.createElement('span');
                badges.className = 'cal-upcoming-badges';

                if (isFirst) {
                    var statusPill = document.createElement('span');
                    statusPill.className = 'cal-status-pill';
                    var statusDot = document.createElement('span');
                    statusDot.className = 'cal-status-dot';
                    statusDot.setAttribute('aria-hidden', 'true');
                    var statusText = document.createElement('span');
                    statusText.textContent = isRunningToday ? 'Today' : 'Next';
                    statusPill.appendChild(statusDot);
                    statusPill.appendChild(statusText);
                    badges.appendChild(statusPill);
                }

                badges.appendChild(createTypeBadge(evType));
                btn.appendChild(badges);

                var chev = document.createElement('span');
                chev.className = 'cal-upcoming-chevron';
                chev.setAttribute('aria-hidden', 'true');
                chev.appendChild(iconChevronRight(true));
                btn.appendChild(chev);

                btn.addEventListener('click', function () {
                    var bounds = getBounds();
                    var startD = parseIso(ev.date);
                    var targetDate = ev.date;
                    if (startD && monthIndex(startD.getUTCFullYear(), startD.getUTCMonth()) < bounds.minIdx) {
                        targetDate = bounds.todayIso;
                    }
                    api.showDate(targetDate);
                    if (typeof dayPanel.scrollIntoView === 'function') {
                        var rect = dayPanel.getBoundingClientRect();
                        var outOfView = rect.top < 0 || rect.bottom > (window.innerHeight || 0);
                        if (outOfView) {
                            var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                            dayPanel.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
                        }
                    }
                });

                li.appendChild(btn);
                list.appendChild(li);
            });

            upcomingContent.appendChild(list);

            if (fullList.length > 3) {
                var toggleBtn = document.createElement('button');
                toggleBtn.type = 'button';
                toggleBtn.className = 'cal-more-btn';
                toggleBtn.setAttribute('aria-expanded', showAllUpcoming ? 'true' : 'false');

                var toggleLabel = document.createElement('span');
                toggleLabel.textContent = showAllUpcoming ? 'Show fewer' : 'See all events';
                toggleBtn.appendChild(toggleLabel);

                if (!showAllUpcoming) {
                    toggleBtn.appendChild(iconArrowRight());
                }

                toggleBtn.addEventListener('click', function () {
                    showAllUpcoming = !showAllUpcoming;
                    renderUpcoming(true);
                });

                upcomingContent.appendChild(toggleBtn);
                if (keepToggleFocus) {
                    toggleBtn.focus();
                }
            }
        }

        function showLayout() {
            messageWrap.hidden = true;
            layout.hidden = false;
        }

        prevBtn.addEventListener('click', function () {
            var bounds = getBounds();
            var curIdx = monthIndex(viewYear, viewMonth);
            if (curIdx <= bounds.minIdx) return;
            var next = fromMonthIndex(curIdx - 1);
            viewYear = next.year;
            viewMonth = next.month;
            selectedDate = null;
            renderMonth();
            renderDayPanel();
        });

        nextBtn.addEventListener('click', function () {
            var bounds = getBounds();
            var curIdx = monthIndex(viewYear, viewMonth);
            if (curIdx >= bounds.maxIdx) return;
            var next = fromMonthIndex(curIdx + 1);
            viewYear = next.year;
            viewMonth = next.month;
            selectedDate = null;
            renderMonth();
            renderDayPanel();
        });

        todayBtn.addEventListener('click', function () {
            var bounds = getBounds();
            var changed = viewYear !== bounds.todayYear || viewMonth !== bounds.todayMonth;
            viewYear = bounds.todayYear;
            viewMonth = bounds.todayMonth;
            if (changed) {
                selectedDate = null;
            }
            renderMonth();
            renderDayPanel();
        });

        window.addEventListener('resize', hideTooltip);

        var api = {
            setEvents: function (nextEvents) {
                savedEvents = normalizeEvents(nextEvents);
                hasEvents = true;

                if (selectedDate) {
                    var selDate = parseIso(selectedDate);
                    var inShownMonth = selDate &&
                        selDate.getUTCFullYear() === viewYear &&
                        selDate.getUTCMonth() === viewMonth;
                    if (!inShownMonth || !eventsForDate(getMonthEvents(viewYear, viewMonth), selectedDate).length) {
                        selectedDate = null;
                    }
                }

                showLayout();
                renderMonth();
                renderDayPanel();
                renderUpcoming(false);
            },

            showDate: function (date) {
                var parsed = parseIso(date);
                if (!parsed) return;
                viewYear = parsed.getUTCFullYear();
                viewMonth = parsed.getUTCMonth();
                selectedDate = eventsForDate(getMonthEvents(viewYear, viewMonth), date).length ? date : null;
                showLayout();
                renderMonth();
                renderDayPanel();
            },

            showMessage: function (text, retryCallback) {
                hideTooltip();
                clearElement(messageWrap);
                layout.hidden = true;
                messageWrap.hidden = false;

                var isError = typeof retryCallback === 'function';
                messageWrap.setAttribute('role', isError ? 'alert' : 'status');
                if (isError) {
                    messageWrap.removeAttribute('aria-live');
                    var iconWrap = document.createElement('div');
                    iconWrap.className = 'cal-message-icon';
                    iconWrap.setAttribute('aria-hidden', 'true');
                    iconWrap.appendChild(iconAlert());
                    messageWrap.appendChild(iconWrap);
                } else {
                    messageWrap.setAttribute('aria-live', 'polite');
                    var dots = document.createElement('div');
                    dots.className = 'cal-loading-dots';
                    dots.setAttribute('aria-hidden', 'true');
                    for (var i = 0; i < 3; i += 1) {
                        dots.appendChild(document.createElement('span'));
                    }
                    messageWrap.appendChild(dots);
                }

                var msgP = document.createElement('p');
                msgP.className = 'cal-message-text';
                msgP.textContent = text || '';
                messageWrap.appendChild(msgP);

                if (isError) {
                    var retryBtn = document.createElement('button');
                    retryBtn.type = 'button';
                    retryBtn.className = 'cal-retry-btn';
                    retryBtn.textContent = 'Try again';
                    retryBtn.addEventListener('click', function () {
                        retryCallback();
                    });
                    messageWrap.appendChild(retryBtn);
                }
            }
        };

        renderMonth();
        renderDayPanel();
        renderUpcoming(false);

        /* The time, title or place of the weekly class was changed. */
        var hasEvents = false;
        document.addEventListener('byu-weekly', function () {
            if (hasEvents) api.setEvents(savedEvents);
        });

        return api;
    }

    window.ByuCalendar = {
        create: createCalendar
    };

    /* Homepage controller: runs only when #byu-calendar[data-public] exists. */
    function initPublicCalendar() {
        var root = document.getElementById('byu-calendar');
        if (!root || !root.hasAttribute('data-public')) return;

        var mount = root.querySelector('.cal-mount') || root;
        var cal = createCalendar(mount);
        if (!cal) return;

        var loadSeq = 0;
        var subscribed = false;
        var started = false;

        cal.showMessage('Loading calendar\u2026');

        function loadEvents() {
            loadSeq += 1;
            var mySeq = loadSeq;
            cal.showMessage('Loading calendar\u2026');

            if (!window.EventStore || typeof window.EventStore.getEvents !== 'function') {
                cal.showMessage('The calendar could not be loaded right now. Please try again in a moment.', loadEvents);
                return;
            }

            Promise.resolve()
                .then(function () {
                    return window.EventStore.getEvents();
                })
                .then(function (events) {
                    if (mySeq !== loadSeq) return;
                    cal.setEvents(events);
                    if (!subscribed && typeof window.EventStore.onChange === 'function') {
                        subscribed = true;
                        window.EventStore.onChange(function (updated) {
                            cal.setEvents(updated);
                        });
                    }
                })
                .catch(function () {
                    if (mySeq !== loadSeq) return;
                    cal.showMessage('The calendar could not be loaded right now. Please try again in a moment.', loadEvents);
                });
        }

        function triggerLoad() {
            if (started) return;
            started = true;
            loadEvents();
        }

        if ('IntersectionObserver' in window) {
            var io = new IntersectionObserver(function (entries) {
                for (var i = 0; i < entries.length; i += 1) {
                    if (entries[i].isIntersecting) {
                        io.disconnect();
                        triggerLoad();
                        break;
                    }
                }
            }, { rootMargin: '600px' });
            io.observe(root);
        } else {
            triggerLoad();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPublicCalendar);
    } else {
        initPublicCalendar();
    }
})();

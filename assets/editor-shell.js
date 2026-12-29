/* Frame of the editor: menu, page switching, overview, short messages and small helpers.
 *
 * Exports window.EditorShell for recap-editor.js, calendar-editor.js and weekly-editor.js.
 * All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var TOAST_MS = 10000;
    var PANELS = {
        overview: { name: 'Overview', site: '../index.html' },
        recap: { name: 'Friday Recap', site: '../friday-recap/' },
        weekly: { name: 'This Week', site: '../index.html#weekly' },
        calendar: { name: 'Calendar', site: '../index.html#byu-calendar' }
    };

    function make(tag, className, text) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    }

    /* An icon from the list at the top of the page. */
    function icon(name, className) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'ed-icon' + (className ? ' ' + className : ''));
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        var use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', '#i-' + name);
        svg.appendChild(use);
        return svg;
    }

    function button(className, iconName, text) {
        var el = make('button', className);
        el.type = 'button';
        if (iconName) el.appendChild(icon(iconName));
        el.appendChild(make('span', '', text));
        return el;
    }

    /* Dates are 'YYYY-MM-DD'. dateParts('2026-12-25') -> { weekday: 'Fri', day: '25', month: 'Dec', ... } */
    var partsFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
    });

    function dateParts(iso) {
        var parts = {};
        partsFmt.formatToParts(new Date(iso + 'T00:00:00Z')).forEach(function (p) { parts[p.type] = p.value; });
        return parts;
    }

    /* '2026-12-25' -> '25.12.2026' */
    function shortDate(iso) {
        return iso.split('-').reverse().join('.');
    }

    /* '2026-12-25' -> 'Fri, 25.12.2026' */
    function dayAndDate(iso) {
        return dateParts(iso).weekday + ', ' + shortDate(iso);
    }

    /* Small calendar sheet: weekday, day, month */
    function dateTile(iso, className) {
        var p = dateParts(iso);
        var tile = make('div', 'ed-tile' + (className ? ' ' + className : ''));
        tile.appendChild(make('span', '', p.weekday.toUpperCase()));
        tile.appendChild(make('strong', '', p.day));
        tile.appendChild(make('span', '', p.month.toUpperCase()));
        return tile;
    }

    /* Date and time fields show the same format on every device while nobody is typing in them. */
    function refreshPicker(input) {
        var text = input.parentElement.querySelector('.ed-picker-text');
        var isDate = input.type === 'date';
        text.textContent = !input.value ? (isDate ? 'Choose a date' : '--:--') : isDate ? dayAndDate(input.value) : input.value.slice(0, 5);
        text.classList.toggle('is-empty', !input.value);
    }

    function setupPicker(input) {
        var text = make('span', 'ed-picker-text');
        text.setAttribute('aria-hidden', 'true');
        input.after(text);
        ['input', 'change', 'blur'].forEach(function (type) {
            input.addEventListener(type, function () { refreshPicker(input); });
        });
        refreshPicker(input);
    }

    function setValue(input, value) {
        input.value = value;
        if (input.parentElement.querySelector('.ed-picker-text')) refreshPicker(input);
    }

    function openPicker(input) {
        input.focus();
        try { input.showPicker(); } catch (e) { /* older browser: type the date */ }
    }

    function openDialog(dialog) {
        if (!dialog.open) dialog.showModal();
    }

    function closeDialog(dialog) {
        if (dialog.open) dialog.close();
    }

    /* Message under a field; '' removes it. */
    function setFieldError(input, errorEl, message) {
        errorEl.textContent = message;
        errorEl.hidden = !message;
        var ids = (input.getAttribute('aria-describedby') || '').split(' ').filter(function (id) { return id && id !== errorEl.id; });
        if (message) {
            ids.unshift(errorEl.id);
            input.setAttribute('aria-invalid', 'true');
        } else {
            input.removeAttribute('aria-invalid');
        }
        if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
        else input.removeAttribute('aria-describedby');
    }

    /* Red box at the top of a page; '' removes it. */
    function showAlert(el, message) {
        el.replaceChildren();
        el.hidden = !message;
        if (!message) return;
        el.appendChild(icon('alert'));
        el.appendChild(make('span', '', message));
        if (el.getClientRects().length) el.scrollIntoView({ block: 'nearest' });
    }

    /* Short message at the bottom right. options: busy (stays until replaced), action { text, run } */
    var toastTimers = new Map();

    function toast(el, message, options) {
        options = options || {};
        clearTimeout(toastTimers.get(el));
        el.replaceChildren();
        el.hidden = !message;
        if (!message) return;
        el.classList.toggle('is-busy', Boolean(options.busy));
        el.appendChild(icon(options.busy ? 'repeat' : 'check-circle'));
        el.appendChild(make('span', '', message));
        if (options.action) {
            var act = make('button', 'ed-link ed-link--gold', options.action.text);
            act.type = 'button';
            act.addEventListener('click', function () {
                toast(el, '');
                options.action.run();
            });
            el.appendChild(act);
        }
        if (!options.busy) hideLater(el);
    }

    function hideLater(el) {
        toastTimers.set(el, setTimeout(function () {
            if (el.matches(':hover') || el.contains(document.activeElement)) hideLater(el);
            else toast(el, '');
        }, TOAST_MS));
    }

    /* A button that was switched off while saving gets the keyboard focus back. */
    function keepFocus(el) {
        if (document.activeElement === document.body && !el.disabled && el.getClientRects().length) el.focus();
    }

    window.EditorShell = {
        make: make, icon: icon, button: button, dateParts: dateParts, shortDate: shortDate, dayAndDate: dayAndDate,
        dateTile: dateTile, setupPicker: setupPicker, setValue: setValue, openPicker: openPicker, openDialog: openDialog, closeDialog: closeDialog,
        setFieldError: setFieldError, showAlert: showAlert, toast: toast, keepFocus: keepFocus,
        show: function (panel) { show(panel, false); }
    };

    function byId(id) { return document.getElementById(id); }

    /* Pages. The address (#recap, #weekly ...) keeps the open page over a reload. */
    function panelInAddress() {
        var name = location.hash.slice(1);
        return Object.prototype.hasOwnProperty.call(PANELS, name) ? name : 'overview';
    }

    function show(name, moveFocus) {
        Object.keys(PANELS).forEach(function (key) {
            var tab = byId('tab-' + key);
            byId('panel-' + key).hidden = key !== name;
            if (key === name) tab.setAttribute('aria-current', 'page');
            else tab.removeAttribute('aria-current');
        });
        byId('crumb').textContent = PANELS[name].name;
        byId('view-live').href = PANELS[name].site;
        if (panelInAddress() !== name) history.replaceState(null, '', '#' + name);
        window.scrollTo(0, 0);
        byId('tab-' + name).scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (moveFocus) byId('panel-' + name).querySelector('h1').focus({ preventScroll: true });
    }

    document.querySelectorAll('[data-panel]').forEach(function (tab) {
        tab.addEventListener('click', function () { show(tab.dataset.panel, false); });
    });
    document.querySelectorAll('[data-go]').forEach(function (link) {
        link.addEventListener('click', function () { show(link.dataset.go, true); });
    });
    window.addEventListener('hashchange', function () { show(panelInAddress(), false); });
    show(panelInAddress(), false);

    document.querySelectorAll('.ed-picker input').forEach(setupPicker);

    /* Clicking beside a dialog closes it. */
    document.querySelectorAll('dialog').forEach(function (dialog) {
        dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(dialog); });
    });

    /* Desktop / Mobile switch of the previews */
    document.querySelectorAll('[data-device-for]').forEach(function (group) {
        var device = byId(group.dataset.deviceFor);
        var buttons = group.querySelectorAll('button');
        buttons.forEach(function (chosen) {
            chosen.addEventListener('click', function () {
                buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b === chosen)); });
                device.classList.toggle('is-mobile', chosen.dataset.device === 'mobile');
            });
        });
    });

    /* "Website online": asks the website itself */
    var siteState = byId('site-state');

    function checkSite() {
        if (byId('editor-view').hidden || document.hidden) return;
        fetch('../index.html', { method: 'HEAD', cache: 'no-store' })
            .then(function (response) { return response.ok; }, function () { return false; })
            .then(function (ok) {
                var text = ok ? 'Website online' : navigator.onLine ? 'Website not reachable' : 'You are offline';
                if (siteState.textContent !== text) siteState.textContent = text;
                siteState.className = 'ed-tag ' + (ok ? 'ed-tag--online' : 'ed-tag--offline');
            });
    }
    setInterval(checkSite, 120000);
    ['online', 'offline'].forEach(function (type) { window.addEventListener(type, checkSite); });
    document.addEventListener('visibilitychange', checkSite);
    document.addEventListener('byu-login', checkSite);

    /* Overview. The three editors report what is on the website with 'byu-state'. */
    var store = window.RecapStore, events = window.EventStore, weekly = window.WeeklyStore;

    function overview(part, main, note, needsWork) {
        byId('over-' + part).textContent = main;
        byId('over-' + part + '-note').textContent = note;
        byId('over-' + part + '-note').classList.toggle('is-due', Boolean(needsWork));
    }

    var reports = {
        recap: function (recap) {
            var friday = store.lastFriday();
            if (!recap) overview('recap', 'No recap on the website', 'The last meeting was on ' + dayAndDate(friday) + '.', true);
            else if (recap.date < friday) overview('recap', recap.topic, 'From ' + dayAndDate(recap.date) + '. The recap for ' + shortDate(friday) + ' is still missing.', true);
            else overview('recap', recap.topic, 'From ' + dayAndDate(recap.date) + '. Up to date.');
        },
        weekly: function (value) {
            var topic = weekly.topicNow(value), when = dayAndDate(weekly.meetingDate()) + ' \u00B7 ' + value.start + ' \u00B7 ' + value.place;
            overview('weekly', topic || 'Topic to be announced', when, !topic);
        },
        calendar: function (list) {
            var today = events.today();
            var next = list.filter(function (ev) { return (ev.endDate || ev.date) >= today; });
            var count = byId('badge-calendar');
            count.replaceChildren(String(next.length), make('span', 'rcp-sr-only', ' upcoming'));
            count.hidden = !next.length;
            if (!next.length) overview('calendar', 'No special events planned', 'The weekly Bible class is shown automatically.');
            else overview('calendar', next[0].title, 'Next: ' + dayAndDate(next[0].date) + (next.length > 1 ? ' \u00B7 ' + next.length + ' events planned' : ''));
        }
    };
    document.addEventListener('byu-state', function (e) {
        if (e.detail.failed) overview(e.detail.part, 'Could not be loaded', 'Please reload the page to try again.', true);
        else reports[e.detail.part](e.detail.value);
    });
})();

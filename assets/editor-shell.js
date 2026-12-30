/* Frame of the editor: menu, page switching and overview.
 *
 * Exports window.EditorShell (the helpers of editor-ui.js and show) for recap-editor.js, calendar-editor.js and weekly-editor.js.
 * All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var PANELS = {
        overview: { name: 'Overview', site: '../index.html' },
        recap: { name: 'Friday Recap', site: '../friday-recap/' },
        weekly: { name: 'This Week', site: '../index.html#weekly' },
        calendar: { name: 'Calendar', site: '../index.html#byu-calendar' }
    };

    var ui = window.EditorUI;
    var make = ui.make, setupPicker = ui.setupPicker, shortDate = ui.shortDate, dayAndDate = ui.dayAndDate, closeDialog = ui.closeDialog;

    window.EditorShell = Object.assign({
        show: function (panel) { show(panel, false); }
    }, ui);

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

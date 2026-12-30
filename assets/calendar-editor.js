/* "Calendar" page of the editor: event form, month and list of events.
 *
 * Talks to window.EventStore only. All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var TYPES = ['bible', 'prayer', 'special'];
    var monthFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
    var dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

    function byId(id) { return document.getElementById(id); }

    function init() {
        var store = window.EventStore, ui = window.EditorShell;
        if (!store || !ui) return;

        var form = byId('event-form');
        var saveBtn = byId('event-save');
        var clearBtn = byId('event-cancel');
        var undoBtn = byId('event-undo');
        var listEl = byId('event-list');
        var searchEl = byId('event-search');
        var statusEl = byId('cal-status');
        var errorEl = byId('cal-error');
        var multiDay = byId('ev-multi');
        var allDay = byId('ev-allday');
        var deleteDialog = byId('event-delete-dialog');

        var fields = {};
        [['title', 'title'], ['date', 'date'], ['endDate', 'end-date'], ['start', 'start'], ['end', 'end'], ['place', 'place'], ['details', 'details']].forEach(function (f) {
            fields[f[0]] = { input: byId('ev-' + f[1]), err: byId('err-ev-' + f[1]), counter: byId('count-ev-' + f[1]), limit: store.limits[f[0]] };
        });

        /* State */
        var saved = [];             /* events in the file */
        var hasPrevious = false;
        var loadState = 'loading';  /* 'loading', 'ready' or 'failed' */
        var editingId = '';
        var isBusy = false;
        var pendingDelete = null;
        var deleteTrigger = null;
        var month = store.today().slice(0, 7);  /* 'YYYY-MM' */

        function setBusy(busy) {
            isBusy = busy;
            [saveBtn, clearBtn, undoBtn, byId('event-delete-confirm')].forEach(function (el) { el.disabled = busy; });
            listEl.querySelectorAll('.ed-event button').forEach(function (el) { el.disabled = busy; });
        }

        function setFieldError(name, message) {
            ui.setFieldError(fields[name].input, fields[name].err, message);
        }

        function showFieldErrors(errors) {
            var first = null;
            Object.keys(fields).forEach(function (name) {
                setFieldError(name, errors[name] || '');
                if (errors[name] && !first) first = fields[name].input;
            });
            if (first) first.focus();
        }

        function updateCounter(name) {
            var f = fields[name];
            if (!f.counter) return;
            var length = f.input.value.replace(/\r\n?/g, '\n').trim().length;
            f.counter.textContent = length + ' / ' + f.limit;
            f.counter.classList.toggle('is-over', length > f.limit);
            /* Place and details show their counter only when the text gets long. */
            f.counter.hidden = name !== 'title' && length < f.limit * 0.8;
        }

        /* Form */
        function getType() {
            return form.elements.type.value;
        }

        function getFormValues() {
            var values = { id: editingId, type: getType() };
            Object.keys(fields).forEach(function (name) { values[name] = fields[name].input.value; });
            if (!multiDay.checked) values.endDate = '';
            if (allDay.checked) values.start = values.end = '';
            return values;
        }

        function updateSwitches() {
            byId('ev-end-wrap').hidden = !multiDay.checked;
            byId('ev-times').hidden = allDay.checked;
            ['start', 'end'].forEach(function (name) { fields[name].input.disabled = allDay.checked; });
        }

        /* Puts an event or (with {}) nothing into the form. */
        function fillForm(ev) {
            editingId = ev.id || '';
            Object.keys(fields).forEach(function (name) {
                ui.setValue(fields[name].input, ev[name] || '');
                updateCounter(name);
            });
            form.elements.type.value = ev.type || 'special';
            multiDay.checked = Boolean(ev.endDate);
            allDay.checked = Boolean(ev.id && !ev.start);
            showFieldErrors({});
            updateSwitches();
            showEditing();
            renderMonth();
        }

        function showEditing() {
            byId('event-form-title').textContent = editingId ? 'Edit event' : 'New event';
            byId('event-save-text').textContent = editingId ? 'Save changes' : 'Add event';
            clearBtn.textContent = editingId ? 'Cancel editing' : 'Clear';
            listEl.querySelectorAll('.ed-event').forEach(function (row) {
                row.classList.toggle('is-editing', Boolean(editingId) && row.dataset.id === editingId);
            });
        }

        function startEditing(ev) {
            fillForm(ev);
            ui.showAlert(errorEl, '');
            showMonth(ev.date.slice(0, 7));
            form.scrollIntoView({ block: 'nearest' });
            fields.title.input.focus();
        }

        /* Month */
        function daysOf(iso, events) {
            return events.filter(function (ev) { return ev.date <= iso && (ev.endDate || ev.date) >= iso; });
        }

        function dayButton(iso, events) {
            var values = getFormValues();
            var button = ui.make('button', 'ed-day');
            button.type = 'button';
            button.dataset.date = iso;
            button.appendChild(ui.make('span', 'ed-day-num', String(Number(iso.slice(8)))));
            var marks = ui.make('span', 'ed-day-marks');
            TYPES.forEach(function (type) {
                if (events.some(function (ev) { return ev.type === type; })) marks.appendChild(ui.make('span', 'ed-mark ed-mark--' + type));
            });
            button.appendChild(marks);

            if (iso === store.today()) {
                button.classList.add('is-today');
                button.setAttribute('aria-current', 'date');
            }
            var isStart = iso === values.date;
            if (isStart) button.classList.add('is-selected', 'is-' + values.type);
            else if (values.date && iso > values.date && iso <= values.endDate) button.classList.add('is-range', 'is-' + values.type);
            button.setAttribute('aria-pressed', String(isStart));

            var titles = events.map(function (ev) { return ev.title; }).join(', ');
            button.title = titles || (window.EditLock.mine() ? 'Choose this day' : '');
            button.setAttribute('aria-label', dayFmt.format(new Date(iso + 'T00:00:00Z')) + (titles ? ': ' + titles : ''));
            button.addEventListener('click', function () {
                if (!window.EditLock.mine()) return;
                ui.setValue(fields.date.input, iso);
                fields.date.input.dispatchEvent(new Event('change'));
                byId('month-days').querySelector('[data-date="' + iso + '"]').focus();
            });
            return button;
        }

        function renderMonth() {
            var first = month + '-01';
            var next = store.addDays(first, 31).slice(0, 7) + '-01';
            var last = store.addDays(next, -1);
            var events = loadState === 'ready' ? store.schedule(saved, first, last) : [];
            byId('month-title').textContent = monthFmt.format(new Date(first + 'T00:00:00Z'));

            var rows = [], row = null;
            var offset = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;     /* weeks start on Monday */
            for (var day = store.addDays(first, -offset); day <= last || row.children.length < 7; day = store.addDays(day, 1)) {
                if (!row || row.children.length === 7) {
                    row = ui.make('tr');
                    rows.push(row);
                }
                var cell = ui.make('td');
                if (day >= first && day <= last) cell.appendChild(dayButton(day, daysOf(day, events)));
                row.appendChild(cell);
            }
            byId('month-days').replaceChildren.apply(byId('month-days'), rows);
        }

        function showMonth(value) {
            month = value;
            renderMonth();
        }

        byId('month-prev').addEventListener('click', function () { showMonth(store.addDays(month + '-01', -1).slice(0, 7)); });
        byId('month-next').addEventListener('click', function () { showMonth(store.addDays(month + '-01', 31).slice(0, 7)); });
        byId('month-today').addEventListener('click', function () { showMonth(store.today().slice(0, 7)); });
        /* Title and time of the weekly class can change. */
        document.addEventListener('byu-weekly', renderMonth);

        /* List */
        function whenText(ev) {
            var end = ev.endDate && ev.endDate !== ev.date ? ui.shortDate(ev.endDate) : '';
            var from = ui.shortDate(ev.date) + (ev.start ? ' ' + ev.start : '');
            var to = [end, ev.end].filter(Boolean).join(' ');
            return from + (to ? ' \u2013 ' + to : '') + (ev.start ? '' : ' \u00B7 All day') + (ev.place ? ' \u00B7 ' + ev.place : '');
        }

        function eventRow(ev) {
            var row = ui.make('div', 'ed-event');
            row.dataset.id = ev.id;
            row.appendChild(ui.dateTile(ev.date, 'ed-tile--' + ev.type));

            var text = ui.make('div', 'ed-event-text');
            text.appendChild(ui.make('strong', '', ev.title));
            var meta = ui.make('p', 'ed-event-meta');
            meta.appendChild(ui.icon('calendar'));
            meta.appendChild(ui.make('span', '', whenText(ev)));
            text.appendChild(meta);
            text.appendChild(ui.make('span', 'ed-type-tag ed-type-tag--' + ev.type, store.types[ev.type]));
            row.appendChild(text);

            var editBtn = ui.button('ed-btn ed-btn--small', 'edit', 'Edit');
            editBtn.setAttribute('aria-label', 'Edit ' + ev.title);
            editBtn.addEventListener('click', function () { startEditing(ev); });
            var deleteBtn = ui.button('ed-btn ed-btn--small ed-btn--danger', 'trash', 'Delete');
            deleteBtn.setAttribute('aria-label', 'Delete ' + ev.title);
            deleteBtn.addEventListener('click', function () {
                pendingDelete = ev;
                deleteTrigger = deleteBtn;
                byId('event-delete-text').textContent = 'Visitors will no longer see \u201C' + ev.title + '\u201D (' + ui.dayAndDate(ev.date) +
                    ') in the calendar. You can still bring it back with Undo.';
                ui.openDialog(deleteDialog);
            });
            var actions = ui.make('div', 'ed-event-actions');
            [editBtn, deleteBtn].forEach(function (button) {
                button.disabled = isBusy;
                actions.appendChild(button);
            });
            row.appendChild(actions);
            return row;
        }

        function renderList() {
            var today = store.today(), words = searchEl.value.trim().toLowerCase();
            var pastWasOpen = Boolean(listEl.querySelector('.ed-past[open]'));
            function isPast(ev) { return (ev.endDate || ev.date) < today; }
            function matches(ev) {
                return [ev.title, ev.place, ev.details, store.types[ev.type], ui.dayAndDate(ev.date)].join(' ').toLowerCase().indexOf(words) !== -1;
            }
            var found = saved.filter(matches);
            var upcoming = found.filter(function (ev) { return !isPast(ev); });
            var past = found.filter(isPast).reverse();

            byId('event-count').textContent = saved.filter(function (ev) { return !isPast(ev); }).length + ' upcoming';
            byId('event-count').hidden = loadState !== 'ready';
            listEl.replaceChildren();
            if (!upcoming.length) {
                listEl.appendChild(ui.make('p', 'ed-empty', loadState === 'loading' ? 'Loading\u2026'
                    : loadState === 'failed' ? 'The events could not be loaded.'
                    : words && !past.length ? 'No event found.' : saved.length ? 'No upcoming events.' : 'No events yet.'));
            }
            upcoming.forEach(function (ev) { listEl.appendChild(eventRow(ev)); });

            if (past.length) {
                var details = ui.make('details', 'ed-past');
                details.id = 'past-events';
                details.open = pastWasOpen || Boolean(words);
                var summary = ui.make('summary');
                summary.appendChild(ui.make('span', '', 'Past events'));
                summary.appendChild(ui.make('span', 'ed-count', String(past.length)));
                details.appendChild(summary);
                past.forEach(function (ev) { details.appendChild(eventRow(ev)); });
                listEl.appendChild(details);
            }
            showEditing();
        }
        searchEl.addEventListener('input', renderList);

        /* Loading and saving */
        function useState(state) {
            saved = state.current || [];
            hasPrevious = Boolean(state.previous);
            loadState = 'ready';
            /* Someone else deleted the event being edited: the typed text stays and becomes a new event. */
            if (editingId && !saved.some(function (ev) { return ev.id === editingId; })) editingId = '';
            undoBtn.hidden = !hasPrevious;
            byId('event-undo-wrap').hidden = !hasPrevious;
            renderList();
            renderMonth();
            document.dispatchEvent(new CustomEvent('byu-state', { detail: { part: 'calendar', value: saved } }));
        }

        /* True if the key stopped working; recap-editor.js then shows the login page. */
        function sessionLost(err) {
            if (err.code !== 'login') return false;
            ui.closeDialog(deleteDialog);
            ui.toast(statusEl, '');
            ui.showAlert(errorEl, '');
            document.dispatchEvent(new CustomEvent('byu-login-lost'));
            return true;
        }

        function load() {
            return store.getState().then(useState).catch(function (err) {
                if (sessionLost(err)) return;
                if (loadState !== 'ready') loadState = 'failed';
                renderList();
                document.dispatchEvent(new CustomEvent('byu-state', { detail: { part: 'calendar', failed: true } }));
                ui.showAlert(errorEl, err.message || 'Could not load the calendar.');
            });
        }

        function change(action, done, failed, trigger, undoable) {
            if (isBusy) return;
            setBusy(true);
            ui.showAlert(errorEl, '');
            ui.toast(statusEl, 'Saving\u2026', { busy: true });
            action().then(function (state) {
                useState(state);
                ui.toast(statusEl, done + (state.live ? ' Visitors see the change now.' : ' It can take up to 5 minutes until visitors see the change.'),
                    undoable ? { action: { text: 'Undo', run: undo } } : null);
            }).catch(function (err) {
                if (sessionLost(err)) return null;
                ui.toast(statusEl, '');
                if (err.fields) showFieldErrors(err.fields);
                ui.showAlert(errorEl, err.message || failed);
                return err.code === 'conflict' ? store.getState().then(useState).catch(sessionLost) : null;
            }).finally(function () {
                setBusy(false);
                ui.keepFocus(trigger);
            });
        }

        function undo() {
            change(store.undo, 'Last change undone.', 'Could not undo the last change.', undoBtn);
        }
        undoBtn.addEventListener('click', undo);

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (isBusy) return;
            ui.showAlert(errorEl, '');
            var values = getFormValues();
            var errors = store.validate(values).errors;
            if (multiDay.checked && !values.endDate) errors.endDate = 'Please choose the last day.';
            if (!allDay.checked && !values.start && !errors.start) errors.start = 'Please enter a time or turn on \u201CAll day\u201D.';
            showFieldErrors(errors);
            if (Object.keys(errors).length) return;
            change(function () {
                return store.saveEvent(values).then(function (state) {
                    fillForm({});
                    month = values.date.slice(0, 7);
                    return state;
                });
            }, editingId ? 'Event saved.' : 'Event added.', 'Could not save the event.', saveBtn, true);
        });

        clearBtn.addEventListener('click', function () {
            fillForm({});
            ui.showAlert(errorEl, '');
            fields.title.input.focus();
        });

        byId('event-delete-cancel').addEventListener('click', function () {
            ui.closeDialog(deleteDialog);
            deleteTrigger.focus();
        });
        byId('event-delete-confirm').addEventListener('click', function () {
            ui.closeDialog(deleteDialog);
            var id = pendingDelete.id;
            change(function () {
                return store.deleteEvent(id).then(function (state) {
                    if (editingId === id) fillForm({});
                    return state;
                });
            }, 'Event deleted.', 'Could not delete the event.', undoBtn, true);
        });

        /* Typing */
        ['title', 'place', 'details'].forEach(function (name) {
            fields[name].input.addEventListener('input', function () {
                setFieldError(name, '');
                updateCounter(name);
            });
        });
        ['date', 'endDate', 'start', 'end'].forEach(function (name) {
            ['input', 'change'].forEach(function (type) {
                fields[name].input.addEventListener(type, function () {
                    (name === 'date' || name === 'endDate' ? ['date', 'endDate'] : ['start', 'end']).forEach(function (n) { setFieldError(n, ''); });
                    var date = fields.date.input.value;
                    if (name === 'date' && type === 'change' && date > '2000') month = date.slice(0, 7);
                    renderMonth();
                });
            });
        });
        form.querySelectorAll('[name="type"]').forEach(function (radio) { radio.addEventListener('change', renderMonth); });
        multiDay.addEventListener('change', function () {
            setFieldError('endDate', '');
            updateSwitches();
            var date = fields.date.input.value;
            if (multiDay.checked && date && fields.endDate.input.value <= date) ui.setValue(fields.endDate.input, store.addDays(date, 1));
            renderMonth();
        });
        allDay.addEventListener('change', function () {
            setFieldError('start', '');
            setFieldError('end', '');
            updateSwitches();
        });
        form.querySelectorAll('[data-place]').forEach(function (chip) {
            chip.addEventListener('click', function () {
                fields.place.input.value = chip.dataset.place;
                fields.place.input.dispatchEvent(new Event('input'));
            });
        });

        document.addEventListener('byu-editing', renderMonth);
        document.addEventListener('byu-refresh', function () { if (!isBusy) load(); });

        /* Login from recap-editor.js */
        document.addEventListener('byu-login', function (e) {
            ui.showAlert(errorEl, '');
            if (!e.detail.keepDraft) {
                ui.toast(statusEl, '');
                saved = [];
                loadState = 'loading';
                searchEl.value = '';
                month = store.today().slice(0, 7);
                fillForm({});
                renderList();
            }
            load();
        });

        fillForm({});
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

/* Calendar Editor controller.
 *
 * Manages the Recap / Calendar / Weekly tab bar and the Calendar editor panel.
 * Talks exclusively to window.EventStore and renders visitor preview via window.ByuCalendar.
 * All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';

    var shortDateFmt = new Intl.DateTimeFormat('en-GB', {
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

    function parseIso(iso) {
        if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
        var d = new Date(iso + 'T00:00:00Z');
        if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return null;
        return d;
    }

    function getShortParts(iso) {
        var d = parseIso(iso);
        if (!d) return null;
        var map = {};
        shortDateFmt.formatToParts(d).forEach(function (p) {
            if (p.type !== 'literal') map[p.type] = p.value;
        });
        return map;
    }

    function formatRowDate(ev) {
        var s = getShortParts(ev.date);
        if (!s) return ev.date || '';
        var startStr = s.weekday + ' ' + s.day + ' ' + s.month + ' ' + s.year;
        if (ev.endDate && ev.endDate > ev.date) {
            var e = getShortParts(ev.endDate);
            if (e) {
                if (s.year === e.year) {
                    return s.weekday + ' ' + s.day + ' ' + s.month + ' \u2013 ' + e.weekday + ' ' + e.day + ' ' + e.month + ' ' + e.year;
                }
                return startStr + ' \u2013 ' + e.weekday + ' ' + e.day + ' ' + e.month + ' ' + e.year;
            }
        }
        return startStr;
    }

    function formatTimeText(ev) {
        if (ev.start && ev.end) return ev.start + ' \u2013 ' + ev.end;
        if (ev.start) return ev.start;
        return 'All day';
    }

    function openDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
    }

    function closeDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.close === 'function') {
            if (dialog.open) dialog.close();
        } else {
            dialog.removeAttribute('open');
        }
    }

    function createChevronIcon() {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'cal-past-chevron');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        var path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', 'M9 6l6 6-6 6');
        svg.appendChild(path);
        return svg;
    }

    function initCalendarEditor() {
        var store = window.EventStore;
        var calLib = window.ByuCalendar;
        var panelCalendar = document.getElementById('panel-calendar');
        if (!store || !calLib || !panelCalendar) return;

        var limits = store.limits || { title: 80, place: 100, details: 500 };

        /* Tabs */
        var tabRecap = document.getElementById('tab-recap');
        var tabCalendar = document.getElementById('tab-calendar');
        var panelRecap = document.getElementById('panel-recap');
        var tabList = tabRecap ? tabRecap.parentElement : null;
        var tabs = [tabRecap, tabCalendar, document.getElementById('tab-weekly')];
        var panels = [panelRecap, panelCalendar, document.getElementById('panel-weekly')];

        /* Banners */
        var calStatus = document.getElementById('cal-status');
        var calError = document.getElementById('cal-error');

        /* Form */
        var form = document.getElementById('event-form');
        var formTitle = document.getElementById('event-form-title');
        var saveBtn = document.getElementById('event-save');
        var cancelBtn = document.getElementById('event-cancel');

        var fields = {
            title: {
                input: document.getElementById('ev-title'),
                err: document.getElementById('err-ev-title'),
                hintId: 'hint-ev-title',
                counter: document.getElementById('count-ev-title'),
                limit: limits.title
            },
            type: {
                input: document.getElementById('ev-type'),
                err: document.getElementById('err-ev-type'),
                hintId: 'hint-ev-type'
            },
            date: {
                input: document.getElementById('ev-date'),
                err: document.getElementById('err-ev-date'),
                hintId: 'hint-ev-date'
            },
            endDate: {
                input: document.getElementById('ev-end-date'),
                err: document.getElementById('err-ev-end-date'),
                hintId: 'hint-ev-end-date'
            },
            start: {
                input: document.getElementById('ev-start'),
                err: document.getElementById('err-ev-start'),
                hintId: 'hint-ev-time'
            },
            end: {
                input: document.getElementById('ev-end'),
                err: document.getElementById('err-ev-end'),
                hintId: 'hint-ev-time'
            },
            place: {
                input: document.getElementById('ev-place'),
                err: document.getElementById('err-ev-place'),
                hintId: 'hint-ev-place',
                counter: document.getElementById('count-ev-place'),
                limit: limits.place
            },
            details: {
                input: document.getElementById('ev-details'),
                err: document.getElementById('err-ev-details'),
                hintId: 'hint-ev-details',
                counter: document.getElementById('count-ev-details'),
                limit: limits.details
            }
        };

        var fieldOrder = ['title', 'type', 'date', 'endDate', 'start', 'end', 'place', 'details'];

        /* List & undo */
        var eventListEl = document.getElementById('event-list');
        var undoBtn = document.getElementById('event-undo');
        var undoBar = document.getElementById('event-undo-wrap');

        /* Preview */
        var previewContainer = document.getElementById('cal-preview-container');
        var previewCal = calLib.create(previewContainer);

        /* Delete dialog */
        var deleteDialog = document.getElementById('event-delete-dialog');
        var deleteDialogText = document.getElementById('event-delete-text');
        var deleteConfirmBtn = document.getElementById('event-delete-confirm');
        var deleteCancelBtn = document.getElementById('event-delete-cancel');

        /* State */
        var calState = { current: [], previous: null };
        var editingId = '';
        var isBusy = false;
        var pendingDelete = null;
        var lastDeleteTrigger = null;

        /* Tab switching */
        function activateTab(index, moveFocus) {
            tabs.forEach(function (tab, i) {
                if (!tab || !panels[i]) return;
                var selected = i === index;
                tab.setAttribute('aria-selected', selected ? 'true' : 'false');
                tab.setAttribute('tabindex', selected ? '0' : '-1');
                panels[i].hidden = !selected;
            });
            if (moveFocus && tabs[index]) {
                tabs[index].focus();
            }
        }

        if (tabRecap && tabCalendar) {
            tabs.forEach(function (tab, i) {
                tab.addEventListener('click', function () {
                    activateTab(i, false);
                });
            });
            if (tabList) {
                tabList.addEventListener('keydown', function (e) {
                    var currentIdx = tabs.indexOf(document.activeElement);
                    if (currentIdx === -1) return;
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                        e.preventDefault();
                        var dir = e.key === 'ArrowRight' ? 1 : -1;
                        var nextIdx = (currentIdx + dir + tabs.length) % tabs.length;
                        activateTab(nextIdx, true);
                    } else if (e.key === 'Home') {
                        e.preventDefault();
                        activateTab(0, true);
                    } else if (e.key === 'End') {
                        e.preventDefault();
                        activateTab(tabs.length - 1, true);
                    }
                });
            }
        }

        function showStatus(message) {
            if (!message) {
                calStatus.hidden = true;
                calStatus.textContent = '';
                return;
            }
            calStatus.textContent = message;
            calStatus.hidden = false;
        }

        function showError(message) {
            if (!message) {
                calError.hidden = true;
                calError.textContent = '';
                return;
            }
            calError.textContent = message;
            calError.hidden = false;
        }

        function visibleNote(result) {
            return result && result.live
                ? ' Visitors see the change now.'
                : ' It can take up to 5 minutes until visitors see the change.';
        }

        function isSessionError(err) {
            return Boolean(err && err.code === 'login');
        }

        function handleSessionLoss() {
            closeDialog(deleteDialog);
            pendingDelete = null;
            showStatus('');
            showError('');
            document.dispatchEvent(new CustomEvent('byu-login-lost'));
        }

        function setBusy(busy) {
            isBusy = busy;
            saveBtn.disabled = busy;
            cancelBtn.disabled = busy;
            undoBtn.disabled = busy;
            deleteConfirmBtn.disabled = busy;
            var rowButtons = eventListEl.querySelectorAll('button.cal-row-btn');
            rowButtons.forEach(function (btn) {
                btn.disabled = busy;
            });
        }

        function setFieldError(name, message) {
            var f = fields[name];
            if (!f || !f.input || !f.err) return;
            if (message) {
                f.err.textContent = message;
                f.err.hidden = false;
                f.input.setAttribute('aria-invalid', 'true');
                f.input.setAttribute('aria-describedby', f.err.id + ' ' + f.hintId);
            } else {
                f.err.textContent = '';
                f.err.hidden = true;
                f.input.removeAttribute('aria-invalid');
                f.input.setAttribute('aria-describedby', f.hintId);
            }
        }

        function clearAllFieldErrors() {
            fieldOrder.forEach(function (name) {
                setFieldError(name, '');
            });
        }

        function applyFieldErrors(errors) {
            var firstInvalid = null;
            fieldOrder.forEach(function (name) {
                var msg = errors && errors[name] ? errors[name] : '';
                setFieldError(name, msg);
                if (msg && !firstInvalid && fields[name].input) {
                    firstInvalid = fields[name].input;
                }
            });
            if (firstInvalid) {
                firstInvalid.focus();
            }
        }

        function updateCounter(name) {
            var f = fields[name];
            if (!f || !f.counter || !f.input) return;
            var len = String(f.input.value || '').replace(/\r\n?/g, '\n').trim().length;
            f.counter.textContent = len + ' / ' + f.limit;
            var isOver = len > f.limit;
            f.counter.classList.toggle('rcp-is-over', isOver);
            if (isOver) {
                setFieldError(name, 'Please keep this under ' + f.limit + ' characters.');
            } else if (f.err && f.err.textContent.indexOf('Please keep this under') === 0) {
                setFieldError(name, '');
            }
        }

        function updateAllCounters() {
            ['title', 'place', 'details'].forEach(updateCounter);
        }

        function getFormValues() {
            return {
                title: fields.title.input.value,
                type: fields.type.input.value,
                date: fields.date.input.value,
                endDate: fields.endDate.input.value,
                start: fields.start.input.value,
                end: fields.end.input.value,
                place: fields.place.input.value,
                details: fields.details.input.value
            };
        }

        function syncEditModeUI() {
            var isEditing = Boolean(editingId);
            formTitle.textContent = isEditing ? 'Edit event' : 'New event';
            saveBtn.textContent = isEditing ? 'Save changes' : 'Add event';
            cancelBtn.hidden = !isEditing;

            var rows = eventListEl.querySelectorAll('.cal-edit-row');
            rows.forEach(function (row) {
                row.classList.toggle('cal-edit-row--editing', isEditing && row.getAttribute('data-id') === editingId);
            });
        }

        function resetForm() {
            editingId = '';
            fieldOrder.forEach(function (name) {
                if (fields[name].input) fields[name].input.value = '';
            });
            fields.type.input.value = 'special';
            clearAllFieldErrors();
            updateAllCounters();
            syncEditModeUI();
        }

        function startEditing(ev) {
            editingId = ev.id;
            fields.title.input.value = ev.title || '';
            fields.type.input.value = ev.type || 'special';
            fields.date.input.value = ev.date || '';
            fields.endDate.input.value = ev.endDate || '';
            fields.start.input.value = ev.start || '';
            fields.end.input.value = ev.end || '';
            fields.place.input.value = ev.place || '';
            fields.details.input.value = ev.details || '';
            clearAllFieldErrors();
            showError('');
            updateAllCounters();
            syncEditModeUI();
            fields.title.input.focus();
            if (typeof formTitle.scrollIntoView === 'function') {
                var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                formTitle.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
            }
        }

        function updateUndoUI() {
            var hasPrev = calState.previous !== null && calState.previous !== undefined;
            undoBtn.hidden = !hasPrev;
            if (undoBar) undoBar.hidden = !hasPrev;
        }

        function createEventRow(ev) {
            var row = document.createElement('div');
            row.className = 'cal-edit-row' + (editingId && ev.id === editingId ? ' cal-edit-row--editing' : '');
            if (ev.id) row.setAttribute('data-id', ev.id);

            var info = document.createElement('div');
            info.className = 'cal-edit-row-info';

            var titleEl = document.createElement('div');
            titleEl.className = 'cal-edit-row-title';
            titleEl.textContent = ev.title;

            var metaEl = document.createElement('div');
            metaEl.className = 'cal-edit-row-meta';
            metaEl.textContent = formatRowDate(ev) + ' \u00B7 ' + formatTimeText(ev) + ' \u00B7 ' + store.types[ev.type];

            info.appendChild(titleEl);
            info.appendChild(metaEl);

            var actions = document.createElement('div');
            actions.className = 'cal-edit-row-actions';

            var editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'rcp-btn rcp-btn--outline cal-row-btn';
            editBtn.textContent = 'Edit';
            editBtn.setAttribute('aria-label', 'Edit ' + ev.title);
            editBtn.disabled = isBusy;
            editBtn.addEventListener('click', function () {
                if (isBusy) return;
                startEditing(ev);
            });

            var deleteBtn = document.createElement('button');
            deleteBtn.type = 'button';
            deleteBtn.className = 'rcp-btn rcp-btn--danger cal-row-btn';
            deleteBtn.textContent = 'Delete';
            deleteBtn.setAttribute('aria-label', 'Delete ' + ev.title);
            deleteBtn.disabled = isBusy;
            deleteBtn.addEventListener('click', function () {
                if (isBusy) return;
                pendingDelete = ev;
                lastDeleteTrigger = deleteBtn;
                deleteDialogText.textContent =
                    'Delete \u201C' + ev.title + '\u201D (' + formatRowDate(ev) + ')? ' +
                    'Visitors will no longer see it on the calendar. You can still bring it back with Undo.';
                openDialog(deleteDialog);
            });

            actions.appendChild(editBtn);
            actions.appendChild(deleteBtn);

            row.appendChild(info);
            row.appendChild(actions);
            return row;
        }

        function renderEventList() {
            clearElement(eventListEl);
            var list = Array.isArray(calState.current) ? calState.current : [];
            if (!list.length) {
                var emptyP = document.createElement('p');
                emptyP.className = 'cal-edit-empty';
                emptyP.textContent = 'No events yet.';
                eventListEl.appendChild(emptyP);
                return;
            }

            var todayIso = store.today();
            var upcoming = [];
            var past = [];

            list.forEach(function (ev) {
                if ((ev.endDate || ev.date) >= todayIso) {
                    upcoming.push(ev);
                } else {
                    past.push(ev);
                }
            });

            if (upcoming.length) {
                var upWrap = document.createElement('div');
                upWrap.className = 'cal-edit-rows';
                upcoming.forEach(function (ev) {
                    upWrap.appendChild(createEventRow(ev));
                });
                eventListEl.appendChild(upWrap);
            } else {
                var noneUp = document.createElement('p');
                noneUp.className = 'cal-edit-subnote';
                noneUp.textContent = 'No upcoming events.';
                eventListEl.appendChild(noneUp);
            }

            if (past.length) {
                var details = document.createElement('details');
                details.id = 'past-events';
                details.className = 'cal-past-details';

                var summary = document.createElement('summary');
                summary.className = 'cal-past-summary';

                var left = document.createElement('span');
                left.className = 'cal-past-summary-left';
                left.appendChild(createChevronIcon());
                var label = document.createElement('span');
                label.textContent = 'Past events';
                left.appendChild(label);

                var count = document.createElement('span');
                count.className = 'cal-past-count';
                count.textContent = String(past.length);

                summary.appendChild(left);
                summary.appendChild(count);
                details.appendChild(summary);

                var pastBody = document.createElement('div');
                pastBody.className = 'cal-past-body';
                past.slice().reverse().forEach(function (ev) {
                    pastBody.appendChild(createEventRow(ev));
                });
                details.appendChild(pastBody);
                eventListEl.appendChild(details);
            }
        }

        function applyState(state) {
            calState = {
                current: state && Array.isArray(state.current) ? state.current : [],
                previous: state && state.previous !== undefined ? state.previous : null
            };
            if (editingId && !calState.current.some(function (ev) { return ev.id === editingId; })) {
                /* Keep typed text in the inputs so nothing is lost, but exit edit mode for the removed id. */
                editingId = '';
                syncEditModeUI();
            }
            renderEventList();
            updateUndoUI();
            if (previewCal) {
                previewCal.setEvents(calState.current);
            }
        }

        function refreshState() {
            return store.getState().then(function (state) {
                applyState(state);
                return state;
            });
        }

        function loadInitialState() {
            clearElement(eventListEl);
            var loadingP = document.createElement('p');
            loadingP.className = 'cal-edit-subnote';
            loadingP.textContent = 'Loading\u2026';
            eventListEl.appendChild(loadingP);
            if (previewCal) {
                previewCal.showMessage('Loading calendar\u2026');
            }

            return refreshState().catch(function (err) {
                if (isSessionError(err)) {
                    handleSessionLoss();
                    return;
                }
                showError(err && err.message ? err.message : 'Could not load the calendar.');
                renderEventList();
                if (previewCal) {
                    previewCal.showMessage('Could not load the calendar.', loadInitialState);
                }
            });
        }

        /* Live counters & field error clearing */
        ['title', 'place', 'details'].forEach(function (name) {
            fields[name].input.addEventListener('input', function () {
                if (fields[name].err.textContent && fields[name].err.textContent.indexOf('Please keep this under') !== 0) {
                    setFieldError(name, '');
                }
                updateCounter(name);
            });
        });

        ['date', 'endDate', 'start', 'end'].forEach(function (name) {
            function onDateOrTimeChange() {
                setFieldError(name, '');
                if (name === 'date') setFieldError('endDate', '');
                if (name === 'start') setFieldError('end', '');
                if (name === 'end') setFieldError('start', '');
            }
            fields[name].input.addEventListener('input', onDateOrTimeChange);
            fields[name].input.addEventListener('change', onDateOrTimeChange);
        });

        /* Cancel editing */
        cancelBtn.addEventListener('click', function () {
            if (isBusy) return;
            resetForm();
            showError('');
            fields.title.input.focus();
        });

        /* Form submit */
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (isBusy) return;

            showError('');
            var values = getFormValues();
            var checked = store.validate(values);
            if (Object.keys(checked.errors).length > 0) {
                applyFieldErrors(checked.errors);
                return;
            }

            clearAllFieldErrors();
            setBusy(true);
            showStatus('Saving\u2026');

            var wasEditing = Boolean(editingId);
            var targetDate = checked.event.date;
            var payload = {
                id: wasEditing ? editingId : '',
                title: values.title,
                type: values.type,
                date: values.date,
                endDate: values.endDate,
                start: values.start,
                end: values.end,
                place: values.place,
                details: values.details
            };

            store.saveEvent(payload)
                .then(function (result) {
                    resetForm();
                    applyState(result);
                    if (previewCal && targetDate) {
                        previewCal.showDate(targetDate);
                    }
                    showStatus((wasEditing ? 'Event saved.' : 'Event added.') + visibleNote(result));
                    calStatus.focus();
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    showStatus('');
                    if (err && err.fields) {
                        applyFieldErrors(err.fields);
                    }
                    showError(err && err.message ? err.message : 'Could not save the event.');
                    if (err && err.code === 'conflict') {
                        refreshState().catch(function (reloadErr) {
                            if (isSessionError(reloadErr)) handleSessionLoss();
                        });
                    }
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Delete dialog actions */
        deleteCancelBtn.addEventListener('click', function () {
            closeDialog(deleteDialog);
            pendingDelete = null;
            if (lastDeleteTrigger && document.contains(lastDeleteTrigger)) {
                lastDeleteTrigger.focus();
            }
        });

        deleteDialog.addEventListener('click', function (e) {
            if (e.target === deleteDialog) {
                closeDialog(deleteDialog);
                pendingDelete = null;
            }
        });

        deleteConfirmBtn.addEventListener('click', function () {
            if (isBusy || !pendingDelete) return;
            var target = pendingDelete;
            pendingDelete = null;
            closeDialog(deleteDialog);

            setBusy(true);
            showError('');
            showStatus('Saving\u2026');

            store.deleteEvent(target.id)
                .then(function (result) {
                    if (editingId === target.id) {
                        resetForm();
                    }
                    applyState(result);
                    showStatus('Event deleted.' + visibleNote(result));
                    calStatus.focus();
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    showStatus('');
                    showError(err && err.message ? err.message : 'Could not delete the event.');
                    if (err && err.code === 'conflict') {
                        refreshState().catch(function (reloadErr) {
                            if (isSessionError(reloadErr)) handleSessionLoss();
                        });
                    }
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Undo last change */
        undoBtn.addEventListener('click', function () {
            if (isBusy || calState.previous === null || calState.previous === undefined) return;

            setBusy(true);
            showError('');
            showStatus('Saving\u2026');

            store.undo()
                .then(function (result) {
                    applyState(result);
                    showStatus('Last change undone.' + visibleNote(result));
                    calStatus.focus();
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    showStatus('');
                    showError(err && err.message ? err.message : 'Could not undo the last change.');
                    if (err && err.code === 'conflict') {
                        refreshState().catch(function (reloadErr) {
                            if (isSessionError(reloadErr)) handleSessionLoss();
                        });
                    }
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Login lifecycle from recap-editor.js */
        document.addEventListener('byu-login', function (e) {
            var keepDraft = Boolean(e && e.detail && e.detail.keepDraft);
            if (!keepDraft) {
                activateTab(0, false);
                showStatus('');
                showError('');
                resetForm();
            } else {
                showError('');
                updateAllCounters();
            }
            loadInitialState();
        });

        updateAllCounters();
        updateUndoUI();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCalendarEditor);
    } else {
        initCalendarEditor();
    }
})();

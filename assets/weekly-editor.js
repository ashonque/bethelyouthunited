/* "Weekly edit" tab: edits the "This Week at BYU" section of the home page.
 *
 * Talks to window.WeeklyStore only. All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var GROUPS = [
        { title: 'This Friday', open: true, fields: [
            { name: 'topic', label: 'Topic', optional: true, hint: ' ', placeholder: 'e.g. Trusting God in every season' },
            { name: 'start', label: 'Start time', type: 'time', hint: 'German time. Also changes the countdown and the calendar.' },
            { name: 'place', label: 'Where', hint: 'Also shown in the calendar and at the other places that name the Friday meeting.' },
            { name: 'zoom', label: 'Zoom link', type: 'url', hint: 'Used by every Join button on the website.' }
        ] },
        { title: 'Weekly Bible Class', fields: [
            { name: 'title', label: 'Title' },
            { name: 'description', label: 'Text', area: true },
            { name: 'expect', label: 'What to expect', area: true, hint: 'One per line, 6 at most.' }
        ] },
        { title: 'Bible Quiz', fields: [
            { name: 'quizTitle', label: 'Title' },
            { name: 'quizText', label: 'Text', area: true },
            { name: 'quizLinkText', label: 'Link text', optional: true },
            { name: 'quizLink', label: 'Link', type: 'url', optional: true, hint: 'Leave this empty to hide the link.' }
        ] },
        { title: 'Special Guest', fields: [
            { name: 'guestTitle', label: 'Title' },
            { name: 'guestText', label: 'Text', area: true },
            { name: 'guestLinkText', label: 'Link text', optional: true },
            { name: 'guestLink', label: 'Link', type: 'url', optional: true, hint: 'Leave this empty to hide the link.' }
        ] },
        { title: 'Follow us and social media', fields: [
            { name: 'followTitle', label: 'Title' },
            { name: 'followText', label: 'Text', area: true },
            { name: 'instagram', label: 'Instagram link', type: 'url', hint: 'The social media links change everywhere on the home page.' },
            { name: 'youtube', label: 'YouTube link', type: 'url' },
            { name: 'facebook', label: 'Facebook link', type: 'url', optional: true, hint: 'While this is empty, visitors see \u201Ccoming soon\u201D.' }
        ] },
        { title: 'Headline and Friday Recap box', fields: [
            { name: 'heading', label: 'Headline' },
            { name: 'subtitle', label: 'Text below the headline', area: true },
            { name: 'recapTitle', label: 'Friday Recap box: title' },
            { name: 'recapText', label: 'Friday Recap box: text', area: true }
        ] }
    ];

    var dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

    function make(tag, className, text) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    }

    function init() {
        var store = window.WeeklyStore;
        var form = document.getElementById('weekly-form');
        if (!store || !form) return;

        var fieldsEl = document.getElementById('weekly-fields');
        var previewEl = document.getElementById('weekly-preview');
        var saveBtn = document.getElementById('weekly-save');
        var undoBtn = document.getElementById('weekly-undo');
        var statusEl = document.getElementById('weekly-status');
        var errorEl = document.getElementById('weekly-error');

        var fields = {};
        var names = [];
        var topicDate = '';     /* the Friday the typed topic is for */
        var hasPrevious = false;
        var loaded = false;
        var isBusy = false;

        /* Form */
        function addField(parent, spec) {
            var wrap = make('div', 'rcp-field');
            var id = 'wk-' + spec.name;
            var row = make('div', 'rcp-label-row');
            var label = make('label', 'rcp-label', spec.label);
            label.htmlFor = id;
            if (spec.optional) {
                label.appendChild(document.createTextNode(' '));
                label.appendChild(make('span', 'rcp-optional', '(optional)'));
            }
            row.appendChild(label);

            var input = make(spec.area ? 'textarea' : 'input', spec.area ? 'rcp-textarea rcp-textarea--short' : 'rcp-input');
            input.id = id;
            input.name = spec.name;
            if (spec.area) input.rows = 3;
            else input.type = spec.type || 'text';
            input.autocomplete = 'off';
            input.required = !spec.optional;
            if (spec.placeholder) input.placeholder = spec.placeholder;

            var limit = spec.type ? 0 : store.limits[spec.name];
            var counter = null;
            if (limit) {
                counter = make('span', 'rcp-counter');
                row.appendChild(counter);
            }
            wrap.appendChild(row);
            wrap.appendChild(input);

            var hint = null;
            if (spec.hint) {
                hint = make('p', 'rcp-hint', spec.hint);
                hint.id = 'hint-' + id;
                input.setAttribute('aria-describedby', hint.id);
                wrap.appendChild(hint);
            }
            var err = make('p', 'rcp-field-error');
            err.id = 'err-' + id;
            err.hidden = true;
            wrap.appendChild(err);
            parent.appendChild(wrap);

            fields[spec.name] = { input: input, err: err, hint: hint, counter: counter, limit: limit };
            names.push(spec.name);
            input.addEventListener('input', function () {
                if (spec.name === 'topic') topicDate = store.meetingDate();
                setFieldError(spec.name, '');
                updateCounter(spec.name);
                updatePreview();
            });
        }

        GROUPS.forEach(function (group) {
            var details = make('details', 'wk-group');
            details.open = Boolean(group.open);
            details.appendChild(make('summary', 'wk-group-title', group.title));
            var body = make('div', 'wk-group-body');
            group.fields.forEach(function (spec) { addField(body, spec); });
            details.appendChild(body);
            fieldsEl.appendChild(details);
        });

        function setFieldError(name, message) {
            var f = fields[name];
            f.err.textContent = message;
            f.err.hidden = !message;
            if (message) f.input.setAttribute('aria-invalid', 'true');
            else f.input.removeAttribute('aria-invalid');
            var ids = [message ? f.err.id : '', f.hint ? f.hint.id : ''].filter(Boolean).join(' ');
            if (ids) f.input.setAttribute('aria-describedby', ids);
            else f.input.removeAttribute('aria-describedby');
        }

        function showFieldErrors(errors) {
            var first = null;
            names.forEach(function (name) {
                setFieldError(name, errors[name] || '');
                if (!errors[name]) return;
                fields[name].input.closest('details').open = true;
                first = first || fields[name].input;
            });
            if (first) first.focus();
        }

        function updateCounter(name) {
            var f = fields[name];
            if (!f.counter) return;
            var length = f.input.value.replace(/\s+/g, ' ').trim().length;
            f.counter.textContent = length + ' / ' + f.limit;
            f.counter.classList.toggle('rcp-is-over', length > f.limit);
        }

        function getValues() {
            var values = { topicDate: topicDate };
            names.forEach(function (name) { values[name] = fields[name].input.value; });
            return values;
        }

        function fill(weekly) {
            names.forEach(function (name) {
                var value = name === 'topic' ? store.topicNow(weekly) : weekly[name];
                fields[name].input.value = name === 'expect' ? value.join('\n') : value;
                setFieldError(name, '');
                updateCounter(name);
            });
            topicDate = fields.topic.input.value ? weekly.topicDate : '';
            updatePreview();
        }

        /* Preview */
        function updatePreview() {
            var friday = dayFmt.format(new Date(store.meetingDate() + 'T00:00:00Z'));
            fields.topic.hint.textContent = 'For ' + friday + '. After that class it goes back to \u201CTo be announced\u201D.';

            var v = getValues();
            var time = /^\d\d:\d\d$/.test(v.start) ? store.timeText(v.start) : '\u2026';
            function infoCard(name, linkText) {
                var card = make('div', 'rcp-card wk-card');
                card.appendChild(make('h4', 'wk-card-title', v[name + 'Title']));
                card.appendChild(make('p', 'wk-text', v[name + 'Text']));
                if (linkText) card.appendChild(make('p', 'wk-link', linkText));
                return card;
            }

            var pill = make('p', 'wk-pill', 'Every Friday \u00B7 ' + time + ' (German time)');
            var main = make('div', 'rcp-card rcp-card--gold wk-card');
            main.appendChild(make('p', 'wk-date', friday));
            main.appendChild(make('h4', 'wk-card-title wk-card-title--main', v.title));
            main.appendChild(make('p', 'wk-text', v.description));
            var list = make('dl', 'wk-details');
            [['When', 'Friday, ' + time + ' (German time)'], ['Where', v.place], ['Topic', v.topic.trim() || 'To be announced']].forEach(function (row) {
                var item = make('div', 'wk-detail');
                item.appendChild(make('dt', '', row[0]));
                item.appendChild(make('dd', '', row[1]));
                list.appendChild(item);
            });
            main.appendChild(list);
            var chips = make('div', 'wk-chips');
            v.expect.split('\n').forEach(function (label) {
                if (label.trim()) chips.appendChild(make('span', 'wk-chip', label.trim()));
            });
            main.appendChild(chips);

            var recap = make('div', 'rcp-card wk-card');
            recap.appendChild(make('h4', 'wk-card-title', v.recapTitle));
            recap.appendChild(make('p', 'wk-text', v.recapText));

            previewEl.replaceChildren(
                pill, make('h3', 'wk-heading', v.heading), make('p', 'wk-subtitle', v.subtitle), main,
                infoCard('quiz', v.quizLink.trim() && v.quizLinkText),
                infoCard('guest', v.guestLink.trim() && v.guestLinkText),
                infoCard('follow', 'Instagram \u00B7 YouTube \u00B7 Facebook' + (v.facebook.trim() ? '' : ' (coming soon)')),
                recap
            );
        }

        /* Saving */
        function showStatus(message) {
            statusEl.textContent = message;
            statusEl.hidden = !message;
        }

        function showError(message, retry) {
            errorEl.textContent = message;
            errorEl.hidden = !message;
            if (!retry) return;
            var button = make('button', 'rcp-btn rcp-btn--outline wk-retry', 'Try again');
            button.type = 'button';
            button.addEventListener('click', retry);
            errorEl.appendChild(button);
        }

        function updateControls() {
            names.forEach(function (name) { fields[name].input.disabled = !loaded; });
            saveBtn.disabled = isBusy || !loaded;
            undoBtn.disabled = isBusy || !loaded;
            undoBtn.hidden = !hasPrevious;
        }

        function useState(state, keepTyped) {
            hasPrevious = Boolean(state.previous);
            loaded = true;
            if (!keepTyped) fill(state.current);
            updateControls();
        }

        /* True if the key stopped working; recap-editor.js then shows the login page. */
        function sessionLost(err) {
            if (!err || err.code !== 'login') return false;
            showStatus('');
            showError('');
            document.dispatchEvent(new CustomEvent('byu-login-lost'));
            return true;
        }

        function load(keepTyped) {
            showError('');
            showStatus(loaded ? '' : 'Loading\u2026');
            return store.getState().then(function (state) {
                showStatus('');
                useState(state, keepTyped);
            }).catch(function (err) {
                if (sessionLost(err)) return;
                showStatus('');
                showError((err && err.message ? err.message : 'Could not load the weekly section.') + ' ', function () { load(keepTyped); });
            });
        }

        function change(action, done, failed) {
            if (isBusy || !loaded) return;
            isBusy = true;
            updateControls();
            showError('');
            showStatus('Saving\u2026');
            action().then(function (state) {
                useState(state, false);
                showStatus(done + (state.live
                    ? ' Visitors see the change now.'
                    : ' It can take up to 5 minutes until visitors see the change.'));
                statusEl.focus();
            }).catch(function (err) {
                if (sessionLost(err)) return;
                showStatus('');
                if (err && err.fields) showFieldErrors(err.fields);
                if (err && err.code === 'conflict') {
                    showError('Someone else changed this section in the meantime. Your text is still here: save again to use it, or reload the page to see theirs.');
                    return store.getState().then(function (state) { useState(state, true); }).catch(sessionLost);
                }
                showError(err && err.message ? err.message : failed);
            }).finally(function () {
                isBusy = false;
                updateControls();
            });
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var values = getValues();
            var checked = store.validate(values);
            showFieldErrors(checked.errors);
            if (Object.keys(checked.errors).length) {
                showError('Please check the marked fields.');
                return;
            }
            change(function () { return store.save(values); }, 'Saved.', 'Could not save the changes.');
        });

        undoBtn.addEventListener('click', function () {
            change(store.undo, 'Last change undone.', 'Could not undo the last change.');
        });

        /* Login lifecycle from recap-editor.js */
        document.addEventListener('byu-login', function (e) {
            var keepTyped = loaded && Boolean(e.detail && e.detail.keepDraft);
            if (!keepTyped) {
                loaded = false;
                hasPrevious = false;
                updateControls();
            }
            load(keepTyped);
        });

        fill(store.defaults);
        updateControls();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

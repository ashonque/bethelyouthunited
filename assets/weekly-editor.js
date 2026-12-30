/* "This Week" page of the editor: edits the "This Week at BYU" section of the home page.
 *
 * Talks to window.WeeklyStore only. All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var GROUPS = [
        { title: 'This Friday', icon: 'calendar', open: true, about: function (v, friday) { return friday + ' \u00B7 ' + v.start + ' \u00B7 ' + v.place.replace(/\s*\(online\)$/i, ''); }, fields: [
            { name: 'topic', label: 'Topic', optional: true, hint: ' ', placeholder: 'e.g. Trusting God in every season' },
            { name: 'start', label: 'Start time', type: 'time', icon: 'clock', hint: 'German time', pair: true },
            { name: 'place', label: 'Where', icon: 'pin', pair: true },
            { name: 'zoom', label: 'Zoom link', type: 'url', icon: 'video', hint: 'Used by every Join button on the website.', placeholder: 'https://zoom.us/j/\u2026', tools: true }
        ] },
        { title: 'Weekly Bible Class', icon: 'book', about: function (v) {
            var count = lines(v.expect).length;
            return 'Description and ' + count + (count === 1 ? ' tag' : ' tags');
        }, fields: [
            { name: 'title', label: 'Title' },
            { name: 'description', label: 'Text', area: true },
            { name: 'expect', label: 'Tags', area: true, hint: 'One per line, 6 at most.' }
        ] },
        { title: 'Bible Quiz', icon: 'target', about: function (v) { return linkAbout(v.quizLink, v.quizLinkText); }, fields: [
            { name: 'quizTitle', label: 'Title' },
            { name: 'quizText', label: 'Text', area: true },
            { name: 'quizLinkText', label: 'Link text', optional: true },
            { name: 'quizLink', label: 'Link', type: 'url', optional: true, hint: 'Leave this empty to hide the link.' }
        ] },
        { title: 'Special Guest', icon: 'mic', about: function (v) { return linkAbout(v.guestLink, v.guestLinkText); }, fields: [
            { name: 'guestTitle', label: 'Title' },
            { name: 'guestText', label: 'Text', area: true },
            { name: 'guestLinkText', label: 'Link text', optional: true },
            { name: 'guestLink', label: 'Link', type: 'url', optional: true, hint: 'Leave this empty to hide the link.' }
        ] },
        { title: 'Social media', icon: 'share', about: function (v) { return 'Instagram \u00B7 YouTube \u00B7 Facebook' + (v.facebook.trim() ? '' : ' (coming soon)'); }, fields: [
            { name: 'followTitle', label: 'Title' },
            { name: 'followText', label: 'Text', area: true },
            { name: 'instagram', label: 'Instagram link', type: 'url', hint: 'The social media links change everywhere on the home page.' },
            { name: 'youtube', label: 'YouTube link', type: 'url' },
            { name: 'facebook', label: 'Facebook link', type: 'url', optional: true, hint: 'While this is empty, visitors see \u201Ccoming soon\u201D.' }
        ] },
        { title: 'Headline and Friday Recap box', icon: 'text', about: function () { return 'Heading, subtitle and recap teaser'; }, fields: [
            { name: 'heading', label: 'Headline' },
            { name: 'subtitle', label: 'Text below the headline', area: true },
            { name: 'recapTitle', label: 'Friday Recap box: title' },
            { name: 'recapText', label: 'Friday Recap box: text', area: true }
        ] }
    ];

    var dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

    function byId(id) { return document.getElementById(id); }

    function lines(text) {
        return text.split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
    }

    function linkAbout(link, text) {
        return link.trim() ? 'Text and \u2018' + text.trim() + '\u2019 link' : 'Text without a link';
    }

    function init() {
        var store = window.WeeklyStore, events = window.EventStore, ui = window.EditorShell;
        var form = byId('weekly-form');
        if (!store || !ui || !form) return;

        var make = ui.make, icon = ui.icon;
        var previewEl = byId('weekly-preview');
        var saveBtn = byId('weekly-save');
        var undoBtn = byId('weekly-undo');
        var discardBtn = byId('weekly-discard');
        var statusEl = byId('weekly-status');
        var errorEl = byId('weekly-error');

        var fields = {};
        var names = [];
        var baseline = {};          /* the field values on the website */
        var topicDate = '';         /* the Friday the typed topic is for */
        var hasPrevious = false;
        var loaded = false;
        var isBusy = false;
        var editing = '';           /* field that has the cursor */
        var openParts = {};         /* opened boxes of the preview */

        /* Form */
        function addField(parent, spec) {
            var wrap = make('div', 'ed-field');
            var id = 'wk-' + spec.name;
            var row = make('div', 'ed-label-row');
            var label = make('label', 'ed-label', spec.label);
            label.htmlFor = id;
            if (spec.optional) label.append(' ', make('span', 'ed-optional', '(optional)'));
            row.appendChild(label);
            wrap.appendChild(row);

            var control = make('div', 'ed-control' + (spec.area ? ' ed-control--area' : spec.type === 'time' ? ' ed-picker' : ''));
            if (spec.icon) control.appendChild(icon(spec.icon));
            var input = make(spec.area ? 'textarea' : 'input');
            input.id = id;
            input.name = spec.name;
            if (spec.area) input.rows = 3;
            else input.type = spec.type || 'text';
            input.autocomplete = 'off';
            input.required = !spec.optional;
            if (spec.placeholder) input.placeholder = spec.placeholder;
            control.appendChild(input);
            wrap.appendChild(control);

            var limit = spec.type ? 0 : store.limits[spec.name];
            var counter = limit ? make('span', 'ed-counter') : null;
            if (counter) row.appendChild(counter);
            if (spec.tools) addLinkTools(control, input);

            var hint = null;
            if (spec.hint) {
                hint = make('p', 'ed-hint', spec.hint);
                hint.id = 'hint-' + id;
                input.setAttribute('aria-describedby', hint.id);
                wrap.appendChild(hint);
            }
            var err = make('p', 'ed-error');
            err.id = 'err-' + id;
            err.hidden = true;
            wrap.appendChild(err);
            parent.appendChild(wrap);
            if (spec.type === 'time') ui.setupPicker(input);

            fields[spec.name] = { input: input, err: err, hint: hint, counter: counter, limit: limit };
            names.push(spec.name);
            input.addEventListener('input', function () {
                if (spec.name === 'topic') topicDate = store.meetingDate();
                setFieldError(spec.name, '');
                update();
            });
            input.addEventListener('focus', function () {
                editing = spec.name;
                updatePreview(true);
            });
            input.addEventListener('blur', function () {
                editing = '';
                /* Only take the mark away: a click into the preview must still find its target. */
                previewEl.querySelectorAll('.ed-editing').forEach(function (el) {
                    el.parentElement.classList.remove('is-active');
                    el.remove();
                });
            });
        }

        function addLinkTools(control, input) {
            var test = make('a', 'ed-mini', 'Test link');
            test.target = '_blank';
            test.rel = 'noopener noreferrer';
            test.id = 'wk-zoom-test';
            var copy = ui.button('ed-mini', 'copy', 'Copy');
            copy.addEventListener('click', function () {
                navigator.clipboard.writeText(input.value.trim()).then(function () {
                    ui.toast(statusEl, 'Zoom link copied.');
                }, function () {
                    input.select();
                });
            });
            control.append(test, copy);
        }

        GROUPS.forEach(function (group) {
            var details = make('details', 'ed-card ed-group');
            details.open = Boolean(group.open);
            var head = make('summary', 'ed-group-head');
            var text = make('span', 'ed-group-text');
            text.appendChild(make('strong', '', group.title));
            group.aboutEl = make('span');
            text.appendChild(group.aboutEl);
            group.tag = make('span', 'ed-tag');
            head.append(icon(group.icon), text, group.tag, icon('right', 'ed-group-chevron'));
            details.appendChild(head);

            var body = make('div', 'ed-group-body'), pair = null;
            group.fields.forEach(function (spec) {
                if (spec.pair && !pair) body.appendChild(pair = make('div', 'ed-pair'));
                addField(spec.pair ? pair : body, spec);
            });
            details.appendChild(body);
            form.appendChild(details);
        });

        function setFieldError(name, message) {
            ui.setFieldError(fields[name].input, fields[name].err, message);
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

        function getValues() {
            var values = { topicDate: topicDate };
            names.forEach(function (name) { values[name] = fields[name].input.value; });
            return values;
        }

        /* What the form shows for a saved state */
        function toFields(weekly) {
            var values = {};
            names.forEach(function (name) { values[name] = weekly[name]; });
            values.topic = store.topicNow(weekly);
            values.expect = weekly.expect.join('\n');
            return values;
        }

        function fill(values, date) {
            names.forEach(function (name) {
                ui.setValue(fields[name].input, values[name]);
                setFieldError(name, '');
            });
            topicDate = values.topic ? date : '';
            update();
        }

        function isChanged(name) {
            var typed = fields[name].input.value;
            if (name === 'expect') return lines(typed).join('\n') !== baseline.expect;
            return typed.replace(/\s+/g, ' ').trim() !== baseline[name];
        }

        /* Everything on the page that depends on the typed values */
        function update() {
            var values = getValues();
            var friday = dayFmt.format(new Date(store.meetingDate() + 'T00:00:00Z')).replace(',', '');
            names.forEach(function (name) {
                var f = fields[name];
                if (!f.counter) return;
                var length = f.input.value.replace(/\s+/g, ' ').trim().length;
                f.counter.textContent = length + ' / ' + f.limit;
                f.counter.classList.toggle('is-over', length > f.limit);
            });
            fields.topic.hint.textContent = 'Only for ' + friday + '. After that it goes back to \u201CTo be announced\u201D.';

            GROUPS.forEach(function (group) {
                var edited = loaded && group.fields.some(function (spec) { return isChanged(spec.name); });
                group.aboutEl.textContent = group.about(values, friday);
                group.tag.className = 'ed-tag ' + (edited ? 'ed-tag--edited' : 'ed-tag--live');
                group.tag.textContent = edited ? 'Edited' : 'Live';
                group.tag.hidden = !loaded;
            });

            var test = byId('wk-zoom-test');
            if (values.zoom.trim() && !store.validate(values).errors.zoom) test.href = values.zoom.trim();
            else test.removeAttribute('href');

            updateControls();
            updatePreview();
        }

        function updateControls() {
            var count = loaded ? names.filter(isChanged).length : 0;
            names.forEach(function (name) { fields[name].input.disabled = !loaded; });
            byId('weekly-dot').className = 'ed-dot ' + (count ? 'is-gold' : loaded ? 'is-green' : 'is-grey');
            byId('weekly-count').textContent = count ? count + (count === 1 ? ' unsaved change' : ' unsaved changes')
                : loaded ? 'Everything is saved' : 'Loading\u2026';
            byId('badge-weekly').hidden = !count;
            discardBtn.hidden = !count;
            undoBtn.hidden = Boolean(count) || !hasPrevious;
            saveBtn.disabled = isBusy || !loaded || !count;
            discardBtn.disabled = undoBtn.disabled = isBusy;
        }

        /* Preview */
        function timeLeft(start) {
            var days = (new Date(store.meetingDate()) - new Date(events.today())) / 86400000, now = events.clock();
            function minutes(time) { return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)); }
            var left = days * 1440 + minutes(start) - minutes(now);
            if (left <= 0) return 'Live now';
            return Math.floor(left / 1440) + ' d \u00B7 ' + Math.floor(left % 1440 / 60) + ' h \u00B7 ' + left % 60 + ' min';
        }

        function updatePreview(scroll) {
            var v = getValues(), hasTime = /^\d\d:\d\d/.test(v.start);
            var time = hasTime ? store.timeText(v.start) : '\u2026';

            /* Marks the element as "being edited" if the cursor is in one of these fields. */
            function part(el) {
                if (Array.prototype.slice.call(arguments, 1).indexOf(editing) !== -1) {
                    el.classList.add('is-active');
                    el.appendChild(make('span', 'ed-editing', 'You are editing this'));
                }
                return el;
            }

            function row(iconName, name, text) {
                var li = make('li', 'ed-week-row'), span = make('span');
                span.append(make('b', '', name + ':'), ' ' + text);
                li.append(icon(iconName), span);
                return li;
            }

            function fakeButton(className, iconName, text) {
                var el = make('span', 'ed-week-btn' + className);
                el.append(icon(iconName), make('span', '', text));
                return el;
            }

            function box(key, iconName, title, text, link, fieldNames) {
                var details = make('details', 'ed-week-part');
                var head = make('summary');
                head.append(icon(iconName), make('span', '', title));
                var body = make('div', 'ed-week-part-body');
                body.appendChild(make('p', '', text));
                if (link) body.appendChild(make('p', 'ed-week-link', link));
                details.append(head, body);
                var active = fieldNames.indexOf(editing) !== -1;
                if (active) part(body, editing);
                details.open = active || Boolean(openParts[key]);
                details.addEventListener('toggle', function () { openParts[key] = details.open; });
                return details;
            }

            var card = make('div', 'ed-week-card');
            var top = make('div', 'ed-week-top');
            top.append(make('span', 'ed-week-badge', 'This Friday'), make('span', 'ed-week-left', hasTime ? timeLeft(v.start) : ''));
            var about = make('div');
            about.append(part(make('h4', 'ed-week-title', v.title), 'title'), part(make('p', 'ed-week-text', v.description), 'description'));
            var main = make('div', 'ed-week-main');
            main.append(ui.dateTile(store.meetingDate()), about);
            var rows = make('ul', 'ed-week-rows');
            rows.append(
                part(row('clock', 'When', 'Friday, ' + time + ' (German time)'), 'start'),
                part(row('video', 'Where', v.place), 'place'),
                part(row('book', 'Topic', v.topic.trim() || 'To be announced'), 'topic')
            );
            var chips = make('div', 'ed-week-chips');
            lines(v.expect).forEach(function (label) { chips.appendChild(make('span', '', label)); });
            var buttons = make('div', 'ed-week-buttons');
            buttons.append(fakeButton(' ed-week-btn--zoom', 'video', 'Join Zoom Meeting'), fakeButton('', 'calendar', 'Add to calendar'));
            card.append(top, main, rows, part(chips, 'expect'), part(buttons, 'zoom'));

            previewEl.replaceChildren(
                make('p', 'ed-week-pill', 'Every Friday \u00B7 ' + time + ' (German time)'),
                part(make('h3', 'ed-week-heading', v.heading), 'heading'),
                part(make('p', 'ed-week-subtitle', v.subtitle), 'subtitle'),
                card,
                box('quiz', 'target', v.quizTitle, v.quizText, v.quizLink.trim() && v.quizLinkText, ['quizTitle', 'quizText', 'quizLinkText', 'quizLink']),
                box('guest', 'mic', v.guestTitle, v.guestText, v.guestLink.trim() && v.guestLinkText, ['guestTitle', 'guestText', 'guestLinkText', 'guestLink']),
                box('follow', 'send', v.followTitle, v.followText, 'Instagram \u00B7 YouTube \u00B7 Facebook' + (v.facebook.trim() ? '' : ' (coming soon)'),
                    ['followTitle', 'followText', 'instagram', 'youtube', 'facebook']),
                box('recap', 'book', v.recapTitle, v.recapText, '', ['recapTitle', 'recapText'])
            );

            /* Bring the edited part into view inside the preview, without moving the page. */
            var active = scroll && previewEl.querySelector('.is-active'), frame = previewEl.parentElement;
            if (active && frame.scrollHeight > frame.clientHeight) {
                var a = active.getBoundingClientRect(), f = frame.getBoundingClientRect();
                if (a.top < f.top || a.bottom > f.bottom) frame.scrollTop += a.top - f.top - (f.height - a.height) / 2;
            }
        }
        setInterval(function () {
            if (!byId('panel-weekly').hidden && !document.hidden) updatePreview();
        }, 60000);

        /* Loading and saving */
        function useState(state, keepTyped) {
            hasPrevious = Boolean(state.previous);
            var typed = keepTyped && loaded ? names.filter(isChanged) : [];
            baseline = toFields(state.current);
            loaded = true;
            if (typed.length) {
                /* Own changes stay; everything else follows the website. */
                names.forEach(function (name) {
                    if (typed.indexOf(name) === -1) ui.setValue(fields[name].input, baseline[name]);
                });
                if (typed.indexOf('topic') === -1) topicDate = baseline.topic ? state.current.topicDate : '';
                update();
            } else fill(baseline, state.current.topicDate);
            document.dispatchEvent(new CustomEvent('byu-state', { detail: { part: 'weekly', value: state.current } }));
        }

        /* True if the key stopped working; recap-editor.js then shows the login page. */
        function sessionLost(err) {
            if (err.code !== 'login') return false;
            ui.toast(statusEl, '');
            ui.showAlert(errorEl, '');
            document.dispatchEvent(new CustomEvent('byu-login-lost'));
            return true;
        }

        function load(keepTyped) {
            ui.showAlert(errorEl, '');
            return store.getState().then(function (state) {
                useState(state, keepTyped);
            }).catch(function (err) {
                if (sessionLost(err)) return;
                document.dispatchEvent(new CustomEvent('byu-state', { detail: { part: 'weekly', failed: true } }));
                ui.showAlert(errorEl, err.message || 'Could not load this section.');
                var again = ui.button('ed-btn ed-btn--small', '', 'Try again');
                again.addEventListener('click', function () { load(keepTyped); });
                errorEl.appendChild(again);
            });
        }

        function change(action, done, failed, trigger, undoable) {
            if (isBusy || !loaded) return;
            isBusy = true;
            updateControls();
            ui.showAlert(errorEl, '');
            ui.toast(statusEl, 'Saving\u2026', { busy: true });
            action().then(function (state) {
                useState(state, false);
                ui.toast(statusEl, done + (state.live ? ' Visitors see the change now.' : ' It can take up to 5 minutes until visitors see the change.'),
                    undoable ? { action: { text: 'Undo', run: undo } } : null);
            }).catch(function (err) {
                if (sessionLost(err)) return null;
                ui.toast(statusEl, '');
                if (err.fields) showFieldErrors(err.fields);
                if (err.code !== 'conflict') {
                    ui.showAlert(errorEl, err.message || failed);
                    return null;
                }
                ui.showAlert(errorEl, 'Someone else changed this section in the meantime. Your text is still here: save again to use it, or discard it to see theirs.');
                return store.getState().then(function (state) { useState(state, true); }).catch(sessionLost);
            }).finally(function () {
                isBusy = false;
                updateControls();
                ui.keepFocus(trigger);
            });
        }

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            if (saveBtn.disabled) return;
            var values = getValues();
            var errors = store.validate(values).errors;
            showFieldErrors(errors);
            ui.showAlert(errorEl, Object.keys(errors).length ? 'Please check the marked fields.' : '');
            if (Object.keys(errors).length) return;
            change(function () { return store.save(values); }, 'Saved.', 'Could not save the changes.', undoBtn, true);
        });

        function undo() {
            change(store.undo, 'Last change undone.', 'Could not undo the last change.', undoBtn);
        }
        undoBtn.addEventListener('click', undo);

        discardBtn.addEventListener('click', function () {
            var typed = getValues();
            fill(baseline, store.meetingDate());
            ui.showAlert(errorEl, '');
            ui.toast(statusEl, 'Changes discarded.', { action: { text: 'Undo', run: function () { fill(typed, typed.topicDate); } } });
        });

        document.addEventListener('byu-refresh', function () { if (loaded && !isBusy) load(true); });

        /* Login from recap-editor.js */
        document.addEventListener('byu-login', function (e) {
            var keepTyped = loaded && e.detail.keepDraft;
            if (!keepTyped) {
                loaded = false;
                hasPrevious = false;
                ui.toast(statusEl, '');
                update();
            }
            load(keepTyped);
        });

        fill(toFields(store.defaults), '');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

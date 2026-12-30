/* Only one person edits at a time; everybody else who is logged in can read.
 *
 * "Start editing" writes { token, id, name, beat } into a small private file (RecapStore.team), "Stop editing"
 * empties it. GitHub refuses a change that is based on an old version, so two people can never both win.
 * While editing, the file is touched about every minute. If that stops (computer off, no internet), the place is free
 * again after three minutes. Everything inside [data-needs-editing] is switched off while reading.
 *
 * Exports window.EditLock { mine, whileEditing, leave, holder, now, clockReady }. Sends 'byu-editing' { mine } when that changes and
 * 'byu-refresh' when the website may have changed.
 */
(function () {
    'use strict';

    var LOOK_MS = 10000;            /* how often readers look who is editing */
    var BEAT_MS = 45000;
    var GONE_MS = 3 * 60000;
    var IDLE_MS = 30 * 60000;       /* an editor who does nothing for this long makes room */
    var FILE = 'editing.json';
    var RELOADED = 'byu-editing';   /* this tab was editing before the reload */

    var store = window.RecapStore, ui = window.EditorShell;
    function byId(id) { return document.getElementById(id); }
    var bar = byId('edit-lock'), textEl = byId('edit-lock-text'), button = byId('edit-lock-btn'), dialog = byId('stop-dialog');
    var statusEl = byId('editor-status');

    var active = false;     /* somebody is logged in on this page */
    var mode = '';          /* 'checking', 'failed', 'free', 'other' or 'mine' */
    var token = '';         /* identifies this tab while it is editing */
    var lock = {};          /* the file: { token, id, name, sid: login, beat, saved: counts saves, n: counts changes } */
    var sha = '';
    var seenAt = 0;         /* when this version of the file was first seen */
    var offset = null;      /* server time minus the time of this device */
    var isBusy = false;
    var lastInput = 0, lastBeat = 0;
    var queue = Promise.resolve();
    var clock = Promise.resolve();

    /* One change after the other */
    function inTurn(task) {
        var result = queue.then(task);
        queue = result.catch(function () {});
        return result;
    }

    function wait(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    /* The clock of a device can be wrong, so times are compared in the time of the web server. */
    function readClock() {
        return fetch('../index.html', { method: 'HEAD', cache: 'no-store' }).then(function (response) {
            var time = Date.parse(response.headers.get('Date'));
            if (time) offset = time - Date.now();
        }).catch(function () { /* then an unchanged file tells that somebody is gone */ });
    }

    function isGone() {
        if (Date.now() - seenAt > GONE_MS) return true;
        return Boolean(lock.beat) && offset !== null && Date.now() + offset - lock.beat > GONE_MS;
    }

    function who() {
        var self = store.me();
        return 'ID number ' + lock.id + (lock.name ? ' (' + lock.name + ')' : '') +
            (self && self.id === lock.id ? ' \u2013 you, in another window \u2013' : '');
    }

    function mayOnlyRead() { return window.Team.role() === 'read'; }

    /* Bar at the top */
    function draw() {
        var texts = {
            checking: 'Checking who is editing\u2026',
            failed: 'Could not check who is editing. You can only read for now.',
            free: 'Nobody is editing right now. ' + (mayOnlyRead() ? 'Your ID number can read, but not edit.' : 'You can read everything.'),
            other: mode === 'other' ? who() + ' is editing now. You can only read' + (mayOnlyRead() ? '.' : ' until they stop.') : '',
            mine: 'You are editing now. The others can only read.'
        };
        if (textEl.textContent !== texts[mode]) textEl.textContent = texts[mode];
        bar.className = 'ed-lock is-' + mode;
        button.textContent = mode === 'mine' ? 'Stop editing' : mode === 'failed' ? 'Try again' : 'Start editing';
        button.classList.toggle('ed-btn--primary', mode === 'free');
        button.hidden = mayOnlyRead() && mode !== 'mine' && mode !== 'failed';
        button.disabled = isBusy || mode === 'other' || mode === 'checking';
    }

    function setMode(next) {
        var before = mode;
        mode = next;
        draw();
        if (before === next || (before !== 'mine' && next !== 'mine')) return;
        var editing = next === 'mine';
        document.querySelectorAll('[data-needs-editing]').forEach(function (el) { el.disabled = !editing; });
        byId('editor-view').classList.toggle('is-reading', !editing);
        try {
            if (editing) sessionStorage.setItem(RELOADED, token);
            else sessionStorage.removeItem(RELOADED);
        } catch (e) { /* then a reload ends editing */ }
        document.dispatchEvent(new CustomEvent('byu-editing', { detail: { mine: editing } }));
    }

    function refresh() {
        document.dispatchEvent(new CustomEvent('byu-refresh'));
    }

    function take(value, version) {
        /* GitHub sometimes hands out an older copy for a moment. */
        if (sha && Number(value.n || 0) < Number(lock.n || 0)) return;
        if (version !== sha) seenAt = Date.now();
        var savedBefore = sha ? lock.saved : value.saved;
        var wasMine = mode === 'mine';
        lock = value;
        sha = version;
        if (token && lock.token === token) setMode('mine');
        else setMode(lock.token && !isGone() ? 'other' : 'free');
        if (wasMine && mode !== 'mine') {
            ui.toast(statusEl, (mode === 'other' ? who() + ' is editing now.' : 'Your editing time has ended.') + ' What you typed is still here.');
        }
        if (!wasMine && lock.saved !== savedBefore) refresh();
    }

    async function look() {
        var file = await store.team.read(FILE);
        if (active) take(file.value, file.sha);
    }

    /* Changes the file. Throws an error with the code 'conflict' if somebody else was faster. */
    async function write(entry, saved) {
        var value = Object.assign({}, entry, { saved: (lock.saved || 0) + (saved || 0), n: (lock.n || 0) + 1 });
        sha = await store.team.write(FILE, value, sha);
        lock = value;
        seenAt = lastBeat = Date.now();
    }

    function myEntry() {
        var self = store.me();
        return { token: token, id: self.id, name: self.name, sid: self.sid, beat: offset === null ? 0 : Date.now() + offset };
    }

    function failed(err) {
        if (err.code === 'login') document.dispatchEvent(new CustomEvent('byu-login-lost'));
        else if (active && mode !== 'mine') setMode('failed');
    }

    /* Becomes the editor if the place is free. earlier: token this tab had before a reload. */
    async function start(earlier) {
        await window.Team.check();
        for (var tries = 0; tries < 6 && active; tries++) {
            if (tries) await wait(300 * tries);
            await look();
            if (mayOnlyRead()) return;
            if (!active || mode === 'mine') return;
            if (mode === 'other' && lock.token !== earlier) return;
            var next = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
            token = next;
            try {
                await write(myEntry());
            } catch (err) {
                token = '';
                if (err.code === 'conflict') continue;
                throw err;
            }
            if (!active) return;
            lastInput = Date.now();
            setMode('mine');
            refresh();
            return;
        }
        if (active) throw new Error('Busy');
    }

    async function stop() {
        for (var tries = 0; tries < 6 && mode === 'mine'; tries++) {
            if (tries) await wait(300 * tries);
            try {
                await write({});
                token = '';
                setMode('free');
            } catch (err) {
                if (err.code !== 'conflict') throw err;
                await look();
            }
        }
    }

    async function beat(saved) {
        if (mode !== 'mine') return;
        try {
            await write(myEntry(), saved);
        } catch (err) {
            if (err.code === 'login') failed(err);
            if (err.code !== 'conflict') return;    /* no internet: the next beat tries again */
            await look();
            if (mode === 'mine') await write(myEntry(), saved).catch(function () {});
        }
    }

    function busy(task, problem) {
        if (isBusy) return;
        isBusy = true;
        draw();
        inTurn(task).catch(function (err) {
            failed(err);
            if (active && err.code !== 'login') ui.toast(statusEl, problem);
        }).finally(function () {
            isBusy = false;
            if (!active) return;
            draw();
            ui.keepFocus(button);
        });
    }

    function stopNow() {
        busy(stop, 'Could not stop editing. Please check your internet connection and try again.');
    }

    /* Recaps are kept as a draft; the other two pages keep typed text only while the tab is open. */
    function hasUnsaved() {
        return !byId('badge-weekly').hidden || Boolean(byId('ev-title').value.trim());
    }

    button.addEventListener('click', function () {
        if (isBusy) return;
        if (mode === 'mine') {
            if (hasUnsaved()) ui.openDialog(dialog);
            else stopNow();
        } else {
            busy(function () { return start(); }, 'Could not start editing. Please check your internet connection and try again.');
        }
    });
    byId('stop-cancel').addEventListener('click', function () {
        ui.closeDialog(dialog);
        button.focus();
    });
    byId('stop-confirm').addEventListener('click', function () {
        ui.closeDialog(dialog);
        stopNow();
    });

    ['pointerdown', 'keydown', 'input'].forEach(function (type) {
        document.addEventListener(type, function () { lastInput = Date.now(); }, true);
    });

    function check() {
        if (!active || isBusy) return;
        if (mode !== 'mine') {
            if (!document.hidden) inTurn(look).catch(failed);
        } else if (Date.now() - lastInput > IDLE_MS) {
            inTurn(stop).then(function () {
                ui.toast(statusEl, 'Editing was stopped because nothing happened for 30 minutes. What you typed is still here.');
            }).catch(function () {});
        } else if (Date.now() - lastBeat >= BEAT_MS) {
            inTurn(function () { return beat(0); });
        }
    }
    setInterval(check, LOOK_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });

    /* The site owner changed the right of this person. */
    document.addEventListener('byu-role', function () {
        if (!active) return;
        draw();
        if (mode !== 'mine' || !mayOnlyRead()) return;
        inTurn(stop).then(function () {
            ui.toast(statusEl, 'Your ID number can now only read. What you typed is still here.');
        }).catch(function () {});
    });

    /* Closing the tab makes room at once. After a reload, this tab continues editing if nobody was faster. */
    function letGo() {
        if (mode !== 'mine') return;
        store.team.write(FILE, { saved: lock.saved || 0, n: (lock.n || 0) + 1 }, sha, true).catch(function () {});
    }
    window.addEventListener('pagehide', letGo);
    window.addEventListener('pageshow', function (e) { if (e.persisted && active) location.reload(); });

    document.addEventListener('byu-login', function () {
        var earlier = '';
        try {
            earlier = sessionStorage.getItem(RELOADED) || '';
            sessionStorage.removeItem(RELOADED);
        } catch (e) { /* not kept */ }
        active = true;
        token = '';
        lock = {};
        sha = '';
        setMode('checking');
        clock = readClock();
        busy(async function () {
            await clock;
            await (earlier ? start(earlier) : look());
        }, 'Could not check who is editing.');
    });

    window.EditLock = {
        mine: function () { return mode === 'mine'; },
        /* { id, name, sid } of the person who is editing, or null */
        holder: function () { return mode === 'mine' || mode === 'other' ? lock : null; },
        /* Time of the web server in ms, once clockReady() is done */
        now: function () { return Date.now() + (offset || 0); },
        clockReady: function () { return clock; },

        /* Runs a save, but only if this tab is still the one that is editing. */
        whileEditing: function (save) {
            return inTurn(async function () {
                if (mode === 'mine') await window.Team.check();
                if (mode === 'mine') await look();
                if (mode !== 'mine' || mayOnlyRead()) {
                    var err = new Error(mode === 'other' ? who() + ' is editing now, so this was not saved.'
                        : mayOnlyRead() ? 'This was not saved. Your ID number can read, but not edit.'
                        : 'This was not saved. Please click \u201CStart editing\u201D first.');
                    err.code = 'not-editing';
                    throw err;
                }
                return save();
            }).then(function (result) {
                inTurn(function () { return beat(1); });
                return result;
            });
        },

        /* Logged out. Call this before the key is forgotten. */
        leave: function () {
            letGo();
            active = false;
            token = '';
            ui.closeDialog(dialog);
            setMode('checking');
        }
    };
})();

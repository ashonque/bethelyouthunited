/* The editor's side of the control page (editorcontrol/): says that this login is open and obeys what the site
 * owner decided there.
 *
 * Small private files (RecapStore.team):
 *   access.json          { n, people: { check value: { role } }, out: { login: time } }, written by the control page
 *   online/<login>.json  one per open editor tab; its owner touches it every few minutes and deletes it when leaving
 *   people/<check>.json  the name and ID number a person used last
 * Every open tab reads access.json a few times a minute. That is how a changed right or a remote logout arrives.
 *
 * Exports window.Team { role, check, leave }. Sends 'byu-role' when the right changes and
 * 'byu-logged-out' { message } when the site owner ended this login.
 */
(function () {
    'use strict';

    var LOOK_MS = 15000;
    var HIDDEN_LOOK_MS = 55000;     /* browsers slow down tabs in the background anyway */
    var BEAT_MS = 4 * 60000;
    var ACCESS = 'access.json';

    var store = window.RecapStore;
    function byId(id) { return document.getElementById(id); }

    var me = null;              /* the login of this tab while somebody is logged in */
    var role = '';
    var access = {};
    var accessSha = '';
    var place = null;           /* { path, sha } of this tab's own file */
    var isKnown = false;        /* people/ has this login */
    var isReporting = false;
    var lastLook = 0, lastBeat = 0, lastInput = 0;

    function now() { return window.EditLock.now(); }

    function wait(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    /* Another change arrived at the same moment, or the file is not the version we know. */
    function isClash(err) {
        return err.status === 409 || err.status === 422 || err.status === 404;
    }

    /* Rights */
    function setRole(next) {
        if (role === next) return;
        role = next;
        byId('user-role').textContent = role === 'read' ? 'Can read' : 'Editor';
        document.dispatchEvent(new CustomEvent('byu-role'));
    }

    function endLogin(message) {
        document.dispatchEvent(new CustomEvent('byu-logged-out', { detail: { message: message } }));
    }

    function takeAccess(value, sha) {
        if (accessSha && Number(value.n || 0) < Number(access.n || 0)) return;     /* an older copy */
        access = value;
        accessSha = sha;
        var next = store.roleOf(access, me.check);
        if (access.out && access.out[me.sid]) endLogin('The site owner logged you out. What you typed is still here after you log in again.');
        else if (next === 'none') endLogin('Your ID number has no access at the moment. Please ask the site owner.');
        else setRole(next);
    }

    async function look() {
        var self = me;
        lastLook = Date.now();
        var file = await store.team.read(ACCESS);
        if (me && me === self) takeAccess(file.value, file.sha);
    }

    /* This tab's own file */
    function myEntry() {
        return {
            sid: me.sid, id: me.id, name: me.name, check: me.check, beat: now(),
            since: me.since + now() - Date.now(), active: lastInput + now() - Date.now()
        };
    }

    async function register() {
        var self = me;
        var path = 'online/' + me.sid + '-' + Math.random().toString(36).slice(2, 8) + '.json';
        for (var tries = 0; tries < 5 && me === self; tries++) {
            if (tries) await wait(400 * tries);
            try {
                lastBeat = Date.now();
                var sha = await store.team.write(path, myEntry(), '');
                if (me === self) place = { path: path, sha: sha };
                else store.team.remove(path, sha).catch(function () {});
                return;
            } catch (err) {
                if (!isClash(err)) throw err;
            }
        }
    }

    async function beat() {
        var self = me, mine = place;
        lastBeat = Date.now();
        if (!mine) return register();
        for (var tries = 0; tries < 4 && me === self; tries++) {
            if (tries) await wait(400 * tries);
            try {
                mine.sha = await store.team.write(mine.path, myEntry(), mine.sha);
                return;
            } catch (err) {
                if (!isClash(err)) throw err;
            }
        }
        if (me === self) return register();
    }

    async function rememberPerson() {
        var path = 'people/' + me.check.slice(0, 16) + '.json';
        var entry = { check: me.check, id: me.id, name: me.name, at: now() };
        for (var tries = 0; tries < 4; tries++) {
            if (tries) await wait(500 * tries);
            try {
                await store.team.write(path, entry, (await store.team.read(path)).sha);
                return;
            } catch (err) {
                if (!isClash(err)) throw err;
            }
        }
    }

    /* Says that this login is open. What did not work is tried again with the next tick. */
    async function report() {
        if (isReporting) return;
        isReporting = true;
        var self = me;
        try {
            await beat();
            if (me === self && !isKnown) {
                await rememberPerson();
                if (me === self) isKnown = true;
            }
        } finally {
            isReporting = false;
        }
    }

    function leave() {
        if (me && place) store.team.remove(place.path, place.sha, true).catch(function () {});
        place = null;
    }
    window.addEventListener('pagehide', leave);

    ['pointerdown', 'keydown', 'input'].forEach(function (type) {
        document.addEventListener(type, function () { lastInput = Date.now(); }, true);
    });

    function lost(err) {
        if (err.code === 'login') document.dispatchEvent(new CustomEvent('byu-login-lost'));
    }

    function tick() {
        if (!me) return;
        if (!document.hidden || Date.now() - lastLook >= HIDDEN_LOOK_MS) look().catch(lost);
        if (!place || !isKnown || Date.now() - lastBeat >= BEAT_MS) report().catch(lost);
    }
    setInterval(tick, LOOK_MS);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });

    document.addEventListener('byu-login', async function (e) {
        me = store.me();
        role = '';
        access = {};
        accessSha = '';
        place = null;
        isKnown = e.detail.continued;
        lastInput = lastBeat = lastLook = Date.now();
        setRole(store.roleOf({}, me.check));
        var self = me;
        try {
            await window.EditLock.clockReady();
            if (me === self) await Promise.all([look(), report()]);
        } catch (err) {
            lost(err);
        }
    });

    window.Team = {
        role: function () { return role; },

        /* Asks again. Afterwards role() is up to date, or nobody is logged in any more. */
        check: look,

        /* Logged out. Call this before the key is forgotten. */
        leave: function () {
            leave();
            me = null;
            role = '';
        }
    };
})();

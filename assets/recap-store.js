/* Friday Recap storage.
 *
 * The recap is one public file, recap.json, in its own GitHub repository.
 * Visitors read it without logging in. Writers save it with a GitHub key that
 * works for that repository only; GitHub itself checks the key on every save.
 * The key is kept in memory only and is sent to api.github.com only.
 *
 * Recap: { date:'YYYY-MM-DD', topic, passage, summary, verse, photo, publishedAt }
 */
(function () {
    'use strict';

    var REPO = 'ashonque/friday-recap';
    var FILE = 'recap.json';
    var BRANCH = 'main';
    /* GitHub may hand out a copy of this address that is up to 5 minutes old. */
    var COPY_URL = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/' + FILE;
    var API = 'https://api.github.com/repos/' + REPO + '/';
    /* Only keys that can be limited to one repository; the older kind opens the whole account. */
    var KEY_FORMAT = /^github_pat_[A-Za-z0-9_]{40,200}$/;
    var AUTHOR = { name: 'Friday Recap Editor', email: 'noreply@bethelyouthunited.com' };
    var LIMITS = { topic: 100, passage: 80, summary: 1200, verse: 300 };
    var MAX_PHOTO_CHARS = 700000;

    var key = '';
    var state = null;   /* { current, previous } as last seen by the editor */
    var fileSha = '';   /* version of recap.json that the state belongs to */
    var shown = null;   /* file text the public page shows right now */
    var channel = 'BroadcastChannel' in window ? new BroadcastChannel('byu-friday-recap') : null;

    /* Most recent Friday (YYYY-MM-DD) in Germany; today counts once the meeting has started (20:30). */
    function lastFriday(now) {
        var parts = {};
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).formatToParts(now || new Date()).forEach(function (p) { parts[p.type] = Number(p.value); });
        var day = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
        var back = (day.getUTCDay() + 2) % 7;
        if (back === 0 && parts.hour * 60 + parts.minute < 20 * 60 + 30) back = 7;
        day.setUTCDate(day.getUTCDate() - back);
        return day.toISOString().slice(0, 10);
    }

    function validDate(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        var d = new Date(value + 'T00:00:00Z');
        return !isNaN(d) && d.toISOString().slice(0, 10) === value;
    }

    function safePhoto(value) {
        return typeof value === 'string' && value.length <= MAX_PHOTO_CHARS &&
            /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : '';
    }

    /* Returns { recap, errors }. errors maps a field name to a message; it is empty when valid. */
    function validate(input) {
        var recap = {}, errors = {};
        input = input || {};
        ['date', 'topic', 'passage', 'summary', 'verse'].forEach(function (f) {
            recap[f] = String(input[f] == null ? '' : input[f]).replace(/\r\n?/g, '\n').trim();
        });
        recap.photo = safePhoto(input.photo);
        if (!validDate(recap.date)) errors.date = 'Please choose the date of the Friday meeting.';
        else if (new Date(recap.date + 'T00:00:00Z').getUTCDay() !== 5) errors.date = 'This date is not a Friday.';
        else if (recap.date > lastFriday()) errors.date = 'This Friday has not happened yet.';
        if (!recap.topic) errors.topic = 'Please enter the topic.';
        if (!recap.summary) errors.summary = 'Please write a short summary.';
        Object.keys(LIMITS).forEach(function (f) {
            if (recap[f].length > LIMITS[f]) errors[f] = 'Please keep this under ' + LIMITS[f] + ' characters.';
        });
        if (input.photo && !recap.photo) errors.photo = 'This photo could not be used. Please choose another one.';
        return { recap: recap, errors: errors };
    }

    /* An empty or damaged file counts as "no recap". */
    function parse(text) {
        try {
            var r = JSON.parse(text);
            return r && typeof r === 'object' && r.topic && r.summary ? r : null;
        } catch (e) {
            return null;
        }
    }

    async function read(url, headers) {
        var response = await fetch(url, { headers: headers || {}, cache: 'no-store', credentials: 'omit' });
        if (!response.ok) throw new Error('The recap could not be loaded.');
        return response.text();
    }

    /* The newest version, about 2 seconds after saving. The changing address avoids stored copies.
       GitHub allows 60 of these per hour and internet connection, so callers need a fallback. */
    function readNewest() {
        return read(API + 'contents/' + FILE + '?ref=' + BRANCH + '&t=' + Date.now() + Math.random().toString(36).slice(2),
            { 'Accept': 'application/vnd.github.raw+json' });
    }

    function wait(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
    }

    /* Reads like a visitor until the saved text appears. False: visitors may need up to 5 minutes. */
    async function visitorsSee(text) {
        for (var i = 0; i < 6; i++) {
            try {
                if (await readNewest() === text) return true;
            } catch (e) {
                return false;
            }
            await wait(700);
        }
        return false;
    }

    function toBase64(text) {
        var bytes = new TextEncoder().encode(text), out = '';
        for (var i = 0; i < bytes.length; i += 8192) {
            out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        }
        return btoa(out);
    }

    function fromBase64(text) {
        var raw = atob(text.replace(/\s/g, ''));
        return new TextDecoder().decode(Uint8Array.from(raw, function (c) { return c.charCodeAt(0); }));
    }

    function fail(message, code) {
        var err = new Error(message);
        err.code = code;
        return err;
    }

    async function github(path, method, body) {
        if (!key) throw fail('Please log in first.', 'login');
        var response;
        try {
            response = await fetch(API + path, {
                method: method || 'GET',
                headers: {
                    'Accept': 'application/vnd.github+json',
                    'Authorization': 'Bearer ' + key,
                    'X-GitHub-Api-Version': '2022-11-28'
                },
                body: body ? JSON.stringify(body) : undefined,
                cache: 'no-store',
                credentials: 'omit',
                referrerPolicy: 'no-referrer'
            });
        } catch (e) {
            throw fail('GitHub could not be reached. Please check your internet connection and try again.');
        }
        if (response.ok) return response.json();
        if (response.status === 401) {
            key = '';
            throw fail('Please log in first.', 'login');
        }
        if (response.status === 409) {
            throw fail('Someone else changed the recap in the meantime. Please check \u201COn the page now\u201D, then try again.', 'conflict');
        }
        if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' || response.headers.get('retry-after')) {
            throw fail('GitHub is asking us to slow down. Please try again in a few minutes.');
        }
        if (response.status === 403 || response.status === 404) {
            throw fail('This key is not allowed to save the recap. Please ask the site owner for a new one.', 'denied');
        }
        throw fail('GitHub could not do this right now (error ' + response.status + '). Please try again.');
    }

    async function load() {
        var file = await github('contents/' + FILE + '?ref=' + BRANCH);
        var commits = await github('commits?path=' + FILE + '&sha=' + BRANCH + '&per_page=2');
        var previous = null;
        if (commits.length > 1) {
            previous = parse(fromBase64((await github('contents/' + FILE + '?ref=' + commits[1].sha)).content));
        }
        fileSha = file.sha;
        state = { current: parse(fromBase64(file.content)), previous: previous };
        return state;
    }

    /* Saving null takes the recap off the page. */
    async function save(recap) {
        var text = JSON.stringify(recap || {}, null, 2) + '\n';
        var result = await github('contents/' + FILE, 'PUT', {
            message: 'Update Friday Recap',
            content: toBase64(text),
            sha: fileSha,
            branch: BRANCH,
            committer: AUTHOR,
            author: AUTHOR
        });
        fileSha = result.content.sha;
        state = { current: recap, previous: state.current };
        if (channel) channel.postMessage(text);
        return { current: state.current, previous: state.previous, live: await visitorsSee(text) };
    }

    window.RecapStore = {
        limits: LIMITS,
        lastFriday: lastFriday,
        validate: validate,

        /* Public: the one recap visitors see (or null). */
        getCurrent: async function () {
            try {
                shown = await readNewest();
            } catch (e) {
                shown = await read(COPY_URL);
            }
            return parse(shown);
        },

        /* Calls back with the new recap (or null) whenever it changes while the page is open. */
        onChange: function (callback) {
            var lastAsk = Date.now(), lastCopy = null;

            function show(text) {
                if (text === shown) return;
                shown = text;
                callback(parse(text));
            }

            /* Coming back to the page */
            function refresh() {
                if (document.hidden || Date.now() - lastAsk < 10000) return;
                lastAsk = Date.now();
                readNewest().then(show, function () {});
            }
            document.addEventListener('visibilitychange', refresh);
            window.addEventListener('focus', refresh);

            /* Editor open in the same browser: update at once */
            if (channel) {
                channel.onmessage = function (e) {
                    lastAsk = Date.now();
                    if (typeof e.data === 'string') show(e.data);
                };
            }

            /* Page left open: watch the stored copy, which has no hourly limit */
            setInterval(function () {
                if (document.hidden) return;
                read(COPY_URL).then(function (copy) {
                    var before = lastCopy;
                    lastCopy = copy;
                    if (copy === before || copy === shown) return;
                    return readNewest().then(show, function () { if (before !== null) show(copy); });
                }).catch(function () {});
            }, 60000);
        },

        /* Editor only */
        signIn: async function (value) {
            value = String(value || '').trim();
            if (!KEY_FORMAT.test(value)) {
                throw fail('This does not look like a recap key. It starts with \u201Cgithub_pat_\u201D.');
            }
            key = value;
            try {
                /* Storing an unused scrap of text shows whether the key may save; it changes nothing visible. */
                await github('git/blobs', 'POST', { content: 'check' });
            } catch (err) {
                key = '';
                throw err.code === 'login' ? fail('This key is wrong, expired or was cancelled.') : err;
            }
        },
        signOut: async function () { key = ''; state = null; fileSha = ''; },
        getState: load,

        /* Replaces the recap. GitHub refuses if someone else saved since we last looked. */
        publish: async function (input) {
            var checked = validate(input);
            if (Object.keys(checked.errors).length) {
                var err = fail('Please check the marked fields.');
                err.fields = checked.errors;
                throw err;
            }
            if (!state) await load();
            checked.recap.publishedAt = new Date().toISOString();
            return save(checked.recap);
        },

        /* Takes the recap off the page; undo brings it back. */
        remove: async function () {
            if (!state) await load();
            if (!state.current) throw fail('There is no published recap to delete.');
            return save(null);
        },

        /* Swaps back to the recap that was replaced. Running it again swaps forward. */
        undo: async function () {
            if (!state) await load();
            if (!state.previous) throw fail('There is no earlier recap to restore.');
            return save(state.previous);
        }
    };
})();

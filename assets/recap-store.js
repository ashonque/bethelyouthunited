/* Friday Recap storage.
 *
 * DEMO VERSION: everything is kept in this browser only (localStorage).
 * Nothing is sent anywhere, and there is no real login.
 * The pages only talk to window.RecapStore, so the real storage can replace
 * this file later without changing them. Every method returns a Promise.
 *
 * Recap: { date:'YYYY-MM-DD', topic, passage, summary, verse, photo, publishedAt }
 */
(function () {
    'use strict';

    var KEY = 'byu-recap-demo-v1';
    var SESSION = 'byu-recap-demo-session';
    var LIMITS = { topic: 100, passage: 80, summary: 1200, verse: 300 };
    var MAX_PHOTO_CHARS = 1500000;

    var SAMPLE = {
        date: '',
        topic: 'Sample topic: Trusting God in every season',
        passage: 'Proverbs 3:5-6',
        summary: 'This is a sample recap to show how the page looks. Your colleague writes a short summary here of what was shared on Friday.\n\nThree to five sentences are enough: what the topic was, what stood out, and one thing to take into the week.',
        verse: 'Trust in the LORD with all your heart and lean not on your own understanding.',
        photo: '',
        publishedAt: ''
    };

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

    function sample() {
        var s = Object.assign({}, SAMPLE);
        s.date = lastFriday();
        return s;
    }

    function read() {
        try {
            var s = JSON.parse(localStorage.getItem(KEY));
            if (s && s.current) return { current: s.current, previous: s.previous || null };
        } catch (e) { /* unreadable: fall back to the sample */ }
        return { current: sample(), previous: null };
    }

    function write(state) {
        try {
            localStorage.setItem(KEY, JSON.stringify(state));
        } catch (e) {
            throw new Error('This browser could not save the recap. Try a smaller photo.');
        }
    }

    function requireLogin() {
        if (sessionStorage.getItem(SESSION) !== '1') throw new Error('Please log in first.');
    }

    window.RecapStore = {
        isDemo: true,
        limits: LIMITS,
        lastFriday: lastFriday,
        validate: validate,

        /* Public: the one recap visitors see (or null). */
        getCurrent: async function () { return read().current; },

        /* Calls back when the recap changes in another tab. */
        onChange: function (callback) {
            window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) callback(); });
        },

        /* Editor only */
        getSession: async function () { return sessionStorage.getItem(SESSION) === '1' ? { email: 'demo@example.com' } : null; },
        signIn: async function () { sessionStorage.setItem(SESSION, '1'); return { email: 'demo@example.com' }; },
        signOut: async function () { sessionStorage.removeItem(SESSION); },
        getState: async function () { requireLogin(); return read(); },

        /* Replaces the recap; the one it replaces is kept once, for undo. */
        publish: async function (input) {
            requireLogin();
            var checked = validate(input);
            if (Object.keys(checked.errors).length) {
                var err = new Error('Please check the marked fields.');
                err.fields = checked.errors;
                throw err;
            }
            checked.recap.publishedAt = new Date().toISOString();
            var state = { current: checked.recap, previous: read().current };
            write(state);
            return state;
        },

        /* Swaps back to the recap that was replaced. Running it again swaps forward. */
        undo: async function () {
            requireLogin();
            var s = read();
            if (!s.previous) throw new Error('There is no earlier recap to restore.');
            var state = { current: s.previous, previous: s.current };
            write(state);
            return state;
        }
    };
})();

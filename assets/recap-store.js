/* Friday Recap, calendar and weekly section storage.
 *
 * All are public files in their own GitHub repository: recap.json, events.json and weekly.json.
 * Visitors read them without logging in. The editor saves them with a GitHub key that
 * works for that repository only; GitHub itself checks the key on every save.
 * The key stays in the open tab until the editor logs out or closes it, and is sent to api.github.com only.
 *
 * Recap: { date:'YYYY-MM-DD', topic, passage, summary, verse, photo, publishedAt }
 * Event: { id, title, type:'bible'|'prayer'|'special', date:'YYYY-MM-DD', endDate:'' or later date,
 *          start:'HH:MM' or '', end, place, details }
 */
(function () {
    'use strict';

    var REPO = 'ashonque/friday-recap';
    var BRANCH = 'main';
    var API = 'https://api.github.com/repos/' + REPO + '/';
    /* Only keys that can be limited to one repository; the older kind opens the whole account. */
    var KEY_FORMAT = /^github_pat_[A-Za-z0-9_]{40,200}$/;
    /* Check values for the editor's ID numbers, one per person (PBKDF2, SHA-256). This is an extra step on the
       login page; the GitHub key is what really protects the files. */
    var ID_CHECK = {
        rounds: 1000000,
        salt: 'dc2c3ac938866efb92b9adead450bada',
        hashes: [
            'd9ce5d715556fb9f2dd90fb5d324c2faeee66430c23feafd2458cf0da5f41d33',
            '39bd15a9235bafcfb8ec86234c2e4ffc3ff03b0ba803efde1cd2f8501df28ea8',
            '4d80c76e141683d2dfe0151aafc69c7ec5bc855605f67fe6ccf55f6f5736406c'
        ]
    };
    var TEAM = 'https://api.github.com/repos/ashonque/bethelyouthunited-editor-log/';
    /* GitHub refuses two changes to one branch at the same moment. A closing tab sends two, so they are apart,
       and both are apart from the login log. */
    function teamBranch(path) { return path === 'editing.json' ? 'editing' : 'team'; }
    var AUTHOR = { name: 'Friday Recap Editor', email: 'noreply@bethelyouthunited.com' };
    var LIMITS = { topic: 100, passage: 80, summary: 1200, verse: 300 };
    var MAX_PHOTO_CHARS = 700000;
    var EVENT_LIMITS = { title: 80, place: 100, details: 500 };
    var EVENT_TYPES = { bible: 'Bible class', prayer: 'Prayer', special: 'Special' };
    var MAX_EVENTS = 200;
    /* "This Week at BYU" on the home page. The same texts are in index.html; a missing or damaged part of
       weekly.json falls back to them. The class also appears in the calendar on every Friday that has no
       Bible class of its own in events.json. */
    var WEEKLY_DEFAULTS = {
        heading: 'This Week at BYU',
        subtitle: 'Stay updated with our weekly Bible class topics, quizzes and special announcements.',
        title: 'Weekly Bible Class',
        description: 'Join us this Friday for an engaging Bible study session. Grow in knowledge, ask questions and deepen your faith together as a family.',
        start: '20:30',
        place: 'Zoom (online)',
        zoom: 'https://us06web.zoom.us/j/85421151544?pwd=TjNYd080NitrRWhwOWdwUTN1c2kyQT09',
        topic: '',
        topicDate: '',      /* the Friday this topic is for; afterwards it is no longer shown */
        expect: ['Bible Study', 'Worship', 'Prayer', 'Fellowship', 'Bible Quiz'],
        quizTitle: 'Bible Quiz',
        quizText: "Test your knowledge! Our interactive Bible quiz sessions are a fun way to learn and grow. Stay tuned for this week's quiz topic.",
        quizLinkText: 'Quiz details',
        quizLink: 'https://www.instagram.com/bethel_youth_united/',
        guestTitle: 'Special Guest',
        guestText: 'We sometimes invite guest speakers to share testimonies and teachings. Follow our Instagram for announcements about upcoming guests.',
        guestLinkText: 'See past guests',
        guestLink: 'https://www.youtube.com/@BethelYouthUnited',
        followTitle: 'Follow us for updates',
        followText: 'Get the latest weekly topics, quiz alerts and guest announcements on our social media.',
        instagram: 'https://www.instagram.com/bethel_youth_united/',
        youtube: 'https://www.youtube.com/@BethelYouthUnited',
        facebook: '',
        recapTitle: 'Friday Recap',
        recapText: 'Missed last Friday? Read a short summary of what we shared.'
    };
    var WEEKLY_LIMITS = {
        heading: 50, subtitle: 160, title: 50, description: 240, place: 60, topic: 100,
        quizTitle: 40, quizText: 240, quizLinkText: 30, guestTitle: 40, guestText: 240, guestLinkText: 30,
        followTitle: 40, followText: 240, recapTitle: 40, recapText: 160,
        zoom: 300, quizLink: 300, guestLink: 300, instagram: 300, youtube: 300, facebook: 300
    };
    /* Links and the sites they must lead to; [] allows every https address. */
    var WEEKLY_LINKS = {
        zoom: ['zoom.us'], instagram: ['instagram.com'], youtube: ['youtube.com', 'youtu.be'],
        facebook: ['facebook.com', 'fb.com', 'fb.me'], quizLink: [], guestLink: []
    };
    var WEEKLY_OPTIONAL = ['topic', 'topicDate', 'facebook', 'quizLink', 'quizLinkText', 'guestLink', 'guestLinkText'];
    var EXPECT_MAX = 6, EXPECT_LENGTH = 24;
    var WEEKLY_MINUTES = 120;   /* length of the class */
    var weekly = WEEKLY_DEFAULTS;

    var key = '';

    /* The login belongs to the open tab: it survives a reload, and closing the tab or the window ends it.
       Browsers can bring back a closed tab together with its storage, so a login that was away for longer than
       a reload takes no longer counts. The ID number is kept too, because the others see who is editing.
       Removing a check value from ID_CHECK ends the login of that person only. */
    var LOGIN = 'byu-login', LEFT = 'byu-left';
    var RELOAD_MS = 30000;
    var me = null;      /* { id, name, check, sid: identifies this login, since: time in ms } */

    function savedLogin() {
        try {
            var saved = JSON.parse(sessionStorage.getItem(LOGIN));
            var left = Number(sessionStorage.getItem(LEFT));
            sessionStorage.removeItem(LEFT);
            if (left && Date.now() - left > RELOAD_MS) return null;
            return saved && ID_CHECK.hashes.indexOf(saved.check) !== -1 && KEY_FORMAT.test(saved.key) &&
                typeof saved.name === 'string' && typeof saved.id === 'string' && typeof saved.sid === 'string' && saved.since > 0 ? saved : null;
        } catch (e) {
            return null;
        }
    }

    function rememberLogin() {
        try {
            sessionStorage.setItem(LOGIN, JSON.stringify(Object.assign({ key: key }, me)));
        } catch (e) { /* storage not allowed: logged in until the next reload */ }
    }

    function forgetLogin() {
        me = null;
        try { sessionStorage.removeItem(LOGIN); } catch (e) { /* nothing stored */ }
    }

    /* Until December 2026 logins were kept in the browser after closing it. */
    try { localStorage.removeItem(LOGIN); } catch (e) { /* nothing stored */ }

    /* Coming back with the Back button */
    window.addEventListener('pageshow', function (e) {
        if (e.persisted && key && !savedLogin()) {
            forgetLogin();
            key = '';
        }
    });
    window.addEventListener('pagehide', function () {
        try { if (key) sessionStorage.setItem(LEFT, String(Date.now())); } catch (e) { /* not kept anyway */ }
    });

    /* Date and time in Germany right now, as numbers. */
    function berlin(now) {
        var parts = {};
        new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).formatToParts(now || new Date()).forEach(function (p) { parts[p.type] = Number(p.value); });
        return parts;
    }

    function addDays(date, days) {
        var d = new Date(date + 'T00:00:00Z');
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
    }

    function today(now) {
        var p = berlin(now);
        return new Date(Date.UTC(p.year, p.month - 1, p.day)).toISOString().slice(0, 10);
    }

    /* '20:30' + 120 minutes = '22:30' */
    function later(time, minutes) {
        var total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
        return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
    }

    function clock(now) {
        var p = berlin(now);
        return later('00:00', p.hour * 60 + p.minute);
    }

    /* The Friday (YYYY-MM-DD) of the running or next weekly class. */
    function meetingDate(now) {
        var date = today(now), days = (12 - new Date(date + 'T00:00:00Z').getUTCDay()) % 7;
        if (days === 0 && clock(now) >= later(weekly.start, WEEKLY_MINUTES)) days = 7;
        return addDays(date, days);
    }

    /* Most recent Friday (YYYY-MM-DD) in Germany; today counts once the meeting has started. */
    function lastFriday(now) {
        var date = today(now);
        var back = (new Date(date + 'T00:00:00Z').getUTCDay() + 2) % 7;
        if (back === 0 && clock(now) < weekly.start) back = 7;
        return addDays(date, -back);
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

    /* Returns { event, errors }, like validate() above. */
    function validateEvent(input) {
        var event = {}, errors = {};
        input = input || {};
        ['id', 'title', 'type', 'date', 'endDate', 'start', 'end', 'place', 'details'].forEach(function (f) {
            event[f] = String(input[f] == null ? '' : input[f]).replace(/\r\n?/g, '\n').trim();
        });
        if (!Object.prototype.hasOwnProperty.call(EVENT_TYPES, event.type)) event.type = 'special';
        if (event.endDate === event.date) event.endDate = '';
        if (!event.title) errors.title = 'Please enter a title.';
        if (!validDate(event.date)) errors.date = 'Please choose a date.';
        else if (event.date > addDays(today(), 1100)) errors.date = 'Please choose a date within the next three years.';
        if (event.endDate && !errors.date) {
            if (!validDate(event.endDate) || event.endDate < event.date) errors.endDate = 'The last day must be after the first day.';
            else if (event.endDate > addDays(event.date, 60)) errors.endDate = 'An event can last 60 days at most.';
        }
        ['start', 'end'].forEach(function (f) {
            if (event[f] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event[f])) errors[f] = 'Please enter a valid time.';
        });
        if (event.end && !event.start) errors.start = 'Please enter the start time too.';
        else if (event.end && !event.endDate && !errors.end && event.end <= event.start) {
            errors.end = 'The end must be after the start. If it ends after midnight, turn on \u201CLasts more than one day\u201D.';
        }
        Object.keys(EVENT_LIMITS).forEach(function (f) {
            if (event[f].length > EVENT_LIMITS[f]) errors[f] = 'Please keep this under ' + EVENT_LIMITS[f] + ' characters.';
        });
        return { event: event, errors: errors };
    }

    function safeLink(value, sites) {
        try {
            var url = new URL(value);
            if (url.protocol !== 'https:' || url.username || url.password) return false;
            return !sites.length || sites.some(function (site) {
                return url.hostname === site || url.hostname.slice(-site.length - 1) === '.' + site;
            });
        } catch (e) {
            return false;
        }
    }

    /* Returns { weekly, errors }, like validate() above. */
    function validateWeekly(input) {
        var value = {}, errors = {};
        input = input || {};
        Object.keys(WEEKLY_DEFAULTS).forEach(function (f) {
            if (f === 'expect') return;
            value[f] = String(input[f] == null ? '' : input[f]).replace(/\s+/g, ' ').trim();
            if (!value[f] && WEEKLY_OPTIONAL.indexOf(f) === -1) errors[f] = 'Please fill this in.';
            else if (value[f].length > WEEKLY_LIMITS[f]) errors[f] = 'Please keep this under ' + WEEKLY_LIMITS[f] + ' characters.';
        });
        Object.keys(WEEKLY_LINKS).forEach(function (f) {
            if (!value[f] || errors[f] || safeLink(value[f], WEEKLY_LINKS[f])) return;
            errors[f] = WEEKLY_LINKS[f].length
                ? 'Please paste the full ' + WEEKLY_LINKS[f][0] + ' link, starting with https://'
                : 'Please paste the full link, starting with https://';
        });
        ['quiz', 'guest'].forEach(function (f) {
            if (value[f + 'Link'] && !value[f + 'LinkText']) errors[f + 'LinkText'] = 'Please enter the text for the link.';
        });
        if (!errors.start && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.start)) errors.start = 'Please enter a valid time.';
        else if (!errors.start && value.start > '21:59') errors.start = 'Please choose a time before 10:00 PM.';
        if (!value.topic || !validDate(value.topicDate)) value.topicDate = '';
        value.expect = (Array.isArray(input.expect) ? input.expect : String(input.expect || '').split('\n')).map(function (item) {
            return String(item).replace(/\s+/g, ' ').trim();
        }).filter(Boolean);
        if (!value.expect.length) errors.expect = 'Please enter at least one.';
        else if (value.expect.length > EXPECT_MAX) errors.expect = 'Please enter ' + EXPECT_MAX + ' at most.';
        else if (value.expect.some(function (item) { return item.length > EXPECT_LENGTH; })) {
            errors.expect = 'Please keep each line under ' + EXPECT_LENGTH + ' characters.';
        }
        return { weekly: value, errors: errors };
    }

    function sortEvents(events) {
        return events.slice().sort(function (a, b) {
            var x = a.date + (a.start || '00:00') + a.title, y = b.date + (b.start || '00:00') + b.title;
            return x < y ? -1 : x > y ? 1 : 0;
        });
    }

    /* The Fridays from..to (dates) on which the weekly Bible class takes place. */
    function weeklyDates(events, from, to) {
        var dates = [], day = addDays(from, (12 - new Date(from + 'T00:00:00Z').getUTCDay()) % 7);
        function replaced(event) {
            return event.type === 'bible' && event.date <= day && (event.endDate || event.date) >= day;
        }
        for (; day <= to; day = addDays(day, 7)) {
            if (!events.some(replaced)) dates.push(day);
        }
        return dates;
    }

    /* The saved events plus the weekly Bible classes between two dates. */
    function schedule(events, from, to) {
        return sortEvents(events.concat(weeklyDates(events, from, to).map(function (date) {
            return {
                id: 'weekly-' + date, title: weekly.title, type: 'bible', date: date, endDate: '',
                start: weekly.start, end: '', place: weekly.place.replace(/\s*\(online\)$/i, ''), details: '', weekly: true
            };
        })));
    }

    /* Calendar file (.ics) with the coming events and the weekly Bible class as a repeating entry. */
    function toIcs(events) {
        var from = today(), encoder = new TextEncoder();
        var stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
        function text(value) {
            return value.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\n/g, '\\n');
        }
        function at(date, time) {
            return ';TZID=Europe/Berlin:' + date.replace(/-/g, '') + 'T' + time.replace(':', '') + '00';
        }
        /* Lines may be 75 bytes long at most. */
        function fold(line) {
            var out = '', size = 0;
            Array.from(line).forEach(function (char) {
                var bytes = encoder.encode(char).length;
                if (size + bytes > 73) { out += '\r\n '; size = 1; }
                out += char;
                size += bytes;
            });
            return out;
        }
        var lines = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bethel Youth United//Calendar//EN', 'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH', 'X-WR-CALNAME:Bethel Youth United', 'X-WR-TIMEZONE:Europe/Berlin',
            'BEGIN:VTIMEZONE', 'TZID:Europe/Berlin',
            'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000',
            'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
            'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000',
            'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'
        ];
        events.forEach(function (event) {
            var last = event.endDate || event.date;
            if (last < from) return;
            lines.push('BEGIN:VEVENT', 'UID:' + event.id.replace(/[^\w-]/g, '') + '@bethelyouthunited.com', 'DTSTAMP:' + stamp);
            if (event.start) {
                lines.push('DTSTART' + at(event.date, event.start));
                if (event.end || event.endDate) lines.push('DTEND' + at(last, event.end || '23:59'));
            } else {
                lines.push('DTSTART;VALUE=DATE:' + event.date.replace(/-/g, ''));
                lines.push('DTEND;VALUE=DATE:' + addDays(last, 1).replace(/-/g, ''));
            }
            lines.push('SUMMARY:' + text(event.title));
            if (event.place) lines.push('LOCATION:' + text(event.place));
            if (event.details) lines.push('DESCRIPTION:' + text(event.details));
            lines.push('END:VEVENT');
        });
        /* Same UID as byu-weekly.ics, so nobody gets the class twice. */
        var held = weeklyDates(events, from, addDays(from, 1200));
        var skipped = weeklyDates([], held[0], addDays(from, 1200)).filter(function (d) { return held.indexOf(d) === -1; });
        lines.push('BEGIN:VEVENT', 'UID:byu-weekly-bible-class@bethelyouthunited.com', 'DTSTAMP:' + stamp,
            'DTSTART' + at(held[0], weekly.start), 'DTEND' + at(held[0], later(weekly.start, WEEKLY_MINUTES)), 'RRULE:FREQ=WEEKLY;BYDAY=FR');
        skipped.forEach(function (date) { lines.push('EXDATE' + at(date, weekly.start)); });
        lines.push('SUMMARY:' + text('BYU ' + weekly.title), 'LOCATION:' + text(weekly.place + ' - ' + weekly.zoom), 'URL:' + weekly.zoom, 'END:VEVENT', 'END:VCALENDAR');
        return lines.map(fold).join('\r\n') + '\r\n';
    }

    /* A damaged file or entry is skipped instead of breaking the page. */
    function parseEvents(text) {
        try {
            var list = JSON.parse(text).events;
            return sortEvents(list.map(validateEvent).filter(function (r) {
                return r.event.id && !Object.keys(r.errors).length;
            }).map(function (r) { return r.event; }));
        } catch (e) {
            return [];
        }
    }

    function parseWeekly(text) {
        var input = {};
        try { input = Object.assign(input, WEEKLY_DEFAULTS, JSON.parse(text)); } catch (e) { return WEEKLY_DEFAULTS; }
        var checked = validateWeekly(input);
        Object.keys(checked.errors).forEach(function (f) { checked.weekly[f] = WEEKLY_DEFAULTS[f]; });
        return checked.weekly;
    }

    /* An empty or damaged file counts as "no recap". */
    function parseRecap(text) {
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

    function wait(ms) {
        return new Promise(function (resolve) { setTimeout(resolve, ms); });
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

    /* Returns the matching check value, or '' for a wrong ID number. */
    async function checkId(id) {
        var salt = Uint8Array.from(ID_CHECK.salt.match(/../g), function (h) { return parseInt(h, 16); });
        var secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(id), 'PBKDF2', false, ['deriveBits']);
        var bits = await crypto.subtle.deriveBits(
            { name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: ID_CHECK.rounds }, secret, 256);
        var hash = Array.from(new Uint8Array(bits), function (b) {
            return b.toString(16).padStart(2, '0');
        }).join('');
        return ID_CHECK.hashes.indexOf(hash) !== -1 ? hash : '';
    }

    /* path: in the public repository, or a full address. leaving: finish even if the page closes. */
    async function github(path, method, body, leaving) {
        if (!key) throw fail('Please log in first.', 'login');
        var response;
        try {
            response = await fetch(path.indexOf('https://') === 0 ? path : API + path, {
                method: method || 'GET',
                headers: {
                    'Accept': 'application/vnd.github+json',
                    'Authorization': 'Bearer ' + key,
                    'X-GitHub-Api-Version': '2022-11-28'
                },
                body: body ? JSON.stringify(body) : undefined,
                cache: 'no-store',
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                keepalive: Boolean(leaving)
            });
        } catch (e) {
            throw fail('GitHub could not be reached. Please check your internet connection and try again.');
        }
        if (response.ok) return response.json();
        if (response.status === 401) {
            forgetLogin();
            key = '';
            throw fail('Please log in first.', 'login');
        }
        var problem = refusal(response);
        problem.status = response.status;
        throw problem;
    }

    function refusal(response) {
        if (response.status === 409) {
            return fail('Someone else changed the recap in the meantime. Please check \u201COn the page now\u201D, then try again.', 'conflict');
        }
        if (response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0' || response.headers.get('retry-after')) {
            return fail('GitHub is asking us to slow down. Please try again in a few minutes.');
        }
        if (response.status === 403 || response.status === 404) {
            return fail('This key is not allowed to save the recap. Please ask the site owner for a new one.', 'denied');
        }
        return fail('GitHub could not do this right now (error ' + response.status + '). Please try again.');
    }

    /* One public file: how visitors read it, and how the editor changes it.
       parse turns the file text into a value; format turns a value into file text. */
    function publicFile(name, message, parse, format) {
        /* GitHub may hand out a copy of this address that is up to 5 minutes old. */
        var copyUrl = 'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/' + name;
        var channel = 'BroadcastChannel' in window ? new BroadcastChannel('byu-' + name) : null;
        var shown = null;   /* file text the public page shows right now */
        var state = null;   /* { current, previous } as last seen by the editor */
        var sha = '';       /* file version that the state belongs to */

        /* The newest version, about 2 seconds after saving. The changing address avoids stored copies.
           GitHub allows 60 of these per hour and internet connection, so callers need a fallback. */
        function readNewest() {
            return read(API + 'contents/' + name + '?ref=' + BRANCH + '&t=' + Date.now() + Math.random().toString(36).slice(2),
                { 'Accept': 'application/vnd.github.raw+json' });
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

        async function load() {
            var file = await github('contents/' + name + '?ref=' + BRANCH);
            var commits = await github('commits?path=' + name + '&sha=' + BRANCH + '&per_page=2');
            var previous = null;
            if (commits.length > 1) {
                previous = parse(fromBase64((await github('contents/' + name + '?ref=' + commits[1].sha)).content));
            }
            sha = file.sha;
            state = { current: parse(fromBase64(file.content)), previous: previous };
            return state;
        }

        return {
            load: load,
            state: async function () { return state || load(); },
            forget: function () { state = null; sha = ''; },

            /* Only the person who is editing may save, and GitHub refuses if someone else saved since we last looked. */
            save: async function (value) {
                var text = format(value);
                var result = await window.EditLock.whileEditing(function () {
                    return github('contents/' + name, 'PUT', {
                        message: message,
                        content: toBase64(text),
                        sha: sha,
                        branch: BRANCH,
                        committer: AUTHOR,
                        author: AUTHOR
                    });
                });
                sha = result.content.sha;
                state = { current: value, previous: state.current };
                if (channel) channel.postMessage(text);
                return { current: state.current, previous: state.previous, live: await visitorsSee(text) };
            },

            getPublic: async function () {
                try {
                    shown = await readNewest();
                } catch (e) {
                    shown = await read(copyUrl);
                }
                return parse(shown);
            },

            /* Calls back with the new value whenever the file changes while the page is open. */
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
                    read(copyUrl).then(function (copy) {
                        var before = lastCopy;
                        lastCopy = copy;
                        if (copy === before || copy === shown) return;
                        return readNewest().then(show, function () { if (before !== null) show(copy); });
                    }).catch(function () {});
                }, 60000);
            }
        };
    }

    /* A missing file is empty and has no version. */
    function parseTeam(content) {
        var value = null;
        try { value = JSON.parse(fromBase64(content)); } catch (e) { /* damaged: like an empty file */ }
        return value && typeof value === 'object' ? value : {};
    }

    function teamBody(path, sha) {
        var body = { message: 'Update editor team', branch: teamBranch(path), committer: AUTHOR, author: AUTHOR };
        if (sha) body.sha = sha;
        return body;
    }

    var team = {
        read: async function (path) {
            try {
                var file = await github(TEAM + 'contents/' + path + '?ref=' + teamBranch(path) + '&t=' + Date.now());
                return { value: parseTeam(file.content), sha: file.sha };
            } catch (err) {
                if (err.status === 404 && path !== 'editing.json') return { value: {}, sha: '' };
                throw err;
            }
        },
        write: async function (path, value, sha, leaving) {
            var body = teamBody(path, sha);
            body.content = toBase64(JSON.stringify(value) + '\n');
            return (await github(TEAM + 'contents/' + path, 'PUT', body, leaving)).content.sha;
        },
        remove: function (path, sha, leaving) {
            return github(TEAM + 'contents/' + path, 'DELETE', teamBody(path, sha), leaving);
        }
    };

    /* 'read', 'write' or 'none', as chosen on the control page; without a choice it is 'write'. */
    function roleOf(access, check) {
        var entry = access.people && access.people[check];
        return entry && (entry.role === 'read' || entry.role === 'none') ? entry.role : 'write';
    }

    function invalid(errors) {
        var err = fail('Please check the marked fields.');
        err.fields = errors;
        return err;
    }

    /* null means: no recap on the page */
    var recapFile = publicFile('recap.json', 'Update Friday Recap', parseRecap, function (recap) {
        return JSON.stringify(recap || {}, null, 2) + '\n';
    });
    var eventsFile = publicFile('events.json', 'Update calendar', parseEvents, function (events) {
        return JSON.stringify({ events: events }, null, 2) + '\n';
    });
    var weeklyFile = publicFile('weekly.json', 'Update weekly section', parseWeekly, function (value) {
        return JSON.stringify(value, null, 2) + '\n';
    });

    /* Login log: a table in a private repository. The page has no key of its own, so rows wait in this
       browser until a working key can save them. Keys and ID numbers are never part of a row.
       Row: { id, at: time in ms, name, result, seconds: time in the editor, or null } */
    var LoginLog = (function () {
        var FILE = 'https://api.github.com/repos/ashonque/bethelyouthunited-editor-log/contents/editorlogin.md';
        var HEAD = '| Date | Time | Name | Result | Time spent |\n| --- | --- | --- | --- | --- |\n';
        var WAITING = 'byu-login-log';
        var SAVE_EVERY = 5 * 60000;
        var PARKED = 'byu-login-row';
        var SAME_VISIT = 30 * 60000;
        var memory = [];        /* used if this browser does not allow storage */
        var session = null;     /* row of the current login */
        var timer = 0, countedAt = 0, savedAt = 0, wasVisible = false;
        var queue = Promise.resolve();

        function waiting() {
            try {
                var rows = JSON.parse(localStorage.getItem(WAITING));
                return Array.isArray(rows) ? rows : [];
            } catch (e) {
                return memory;
            }
        }

        function setWaiting(rows) {
            memory = rows.slice(-100);
            try { localStorage.setItem(WAITING, JSON.stringify(memory)); } catch (e) { /* memory only */ }
        }

        function keep(row) {
            setWaiting(waiting().filter(function (r) { return r.id !== row.id; }).concat(row));
        }

        function newRow(name, result, seconds) {
            name = name.replace(/github_pat_\S*/gi, '(key)');   /* pasted into the wrong field */
            return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), at: Date.now(), name: name, result: result, seconds: seconds };
        }

        function duration(seconds) {
            var s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
            return (h ? h + ' h ' : '') + (h || m ? m + ' min ' : '') + s % 60 + ' s';
        }

        /* Typed text must not turn into links, pictures or extra columns. */
        function plain(text) {
            return String(text).replace(/\s+/g, ' ').replace(/[^\p{L}\p{M}\p{N} .'\u2019-]/gu, function (ch) {
                return '&#' + ch.codePointAt(0) + ';';
            });
        }

        function line(row) {
            var when = new Date(row.at).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).split(' ');
            return '| ' + [when[0], when[1], plain(row.name), row.result, row.seconds === null ? '\u2013' : duration(row.seconds)].join(' | ') +
                ' <!--' + row.id + '--> |';
        }

        function merge(text, rows) {
            rows.forEach(function (row) {
                var lines = text.split('\n');
                var found = lines.findIndex(function (l) { return l.indexOf('<!--' + row.id + '-->') !== -1; });
                if (found !== -1) {
                    lines[found] = line(row);
                    text = lines.join('\n');
                } else {
                    if (text.indexOf(HEAD) === -1) text = text.replace(/\n*$/, '\n\n') + HEAD;
                    text = text.replace(HEAD, function () { return HEAD + line(row) + '\n'; });
                }
            });
            return text;
        }

        async function ask(withKey, method, body) {
            var response = await fetch(FILE + (body ? '' : '?ref=' + BRANCH + '&t=' + Date.now()), {
                method: method,
                headers: { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + withKey, 'X-GitHub-Api-Version': '2022-11-28' },
                body: body ? JSON.stringify(body) : undefined,
                cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'
            });
            if (response.ok) return response.json();
            throw fail('The login log could not be saved.', response.status === 409 ? 'conflict' : 'log');
        }

        async function push(withKey) {
            var rows = waiting();
            if (!rows.length) return;
            for (var tries = 0; ; tries++) {
                var file = await ask(withKey, 'GET');
                /* GitHub leaves out the content of very big files; never overwrite in that case. */
                if (file.encoding !== 'base64') throw fail('The login log is too big.', 'log');
                var text = fromBase64(file.content), next = merge(text, rows);
                try {
                    if (next !== text) {
                        await ask(withKey, 'PUT', {
                            message: 'Update login log', content: toBase64(next), sha: file.sha,
                            branch: BRANCH, committer: AUTHOR, author: AUTHOR
                        });
                    }
                    break;
                } catch (err) {
                    if (err.code !== 'conflict' || tries === 3) throw err;
                }
            }
            /* Keep rows that are new or changed since, and the running one. */
            var saved = rows.map(function (r) { return JSON.stringify(r); });
            setWaiting(waiting().filter(function (r) {
                return (session && r.id === session.id) || saved.indexOf(JSON.stringify(r)) === -1;
            }));
        }

        function save(withKey) {
            savedAt = Date.now();
            queue = queue.catch(function () {}).then(function () { return push(withKey); });
            return queue;
        }

        /* Counts only the time in which the editor is visible; a sleeping computer does not count. */
        function count() {
            var now = Date.now();
            if (wasVisible) session.seconds += Math.min(now - countedAt, 30000) / 1000;
            wasVisible = !document.hidden;
            countedAt = now;
            keep(session);
        }

        function tick() {
            if (!session) return;
            var before = session.seconds;
            count();
            var pause = document.hidden ? 60000 : SAVE_EVERY;
            if (session.seconds !== before && Date.now() - savedAt >= pause) save(key).catch(function () {});
        }
        document.addEventListener('visibilitychange', tick);

        function stop() {
            if (!session) return;
            count();
            session = null;
            clearInterval(timer);
        }

        /* A reload continues the same row. Only this tab can see the parked row. */
        window.addEventListener('pagehide', function () {
            if (!session) return;
            count();
            wasVisible = false;
            try { sessionStorage.setItem(PARKED, JSON.stringify({ row: session, at: Date.now() })); } catch (e) { /* new row */ }
        });

        function takeParked() {
            try {
                var parked = JSON.parse(sessionStorage.getItem(PARKED));
                sessionStorage.removeItem(PARKED);
                return parked && Date.now() - parked.at < SAME_VISIT ? parked.row : null;
            } catch (e) {
                return null;
            }
        }

        return {
            /* After a login, or when a remembered login continues. The result tells whether the log could be saved. */
            start: function (name, continued) {
                stop();
                var parked = takeParked();
                session = (continued && parked) || newRow(name, continued ? 'Came back, still logged in' : 'Logged in', 0);
                countedAt = Date.now();
                wasVisible = !document.hidden;
                keep(session);
                timer = setInterval(tick, 15000);
                return save(key);
            },

            /* Call before signing out. result: other text than "Logged in" for the log. */
            end: function (result) {
                if (!session) return Promise.resolve();
                if (result) session.result = result;
                stop();
                return save(key);
            },

            /* The key stopped working: the row waits for the next login. */
            lost: stop,

            /* A login that did not work. If the key itself is good, it is saved at once. */
            failed: function (name, code, typedKey) {
                var results = { id: 'Wrong ID number', key: 'Wrong key', denied: 'Key without permission', blocked: 'No access' };
                keep(newRow(name, results[code] || 'Could not connect', null));
                typedKey = String(typedKey || '').trim();
                if ((code === 'id' || code === 'blocked') && KEY_FORMAT.test(typedKey)) save(typedKey).catch(function () {});
            }
        };
    })();
    window.LoginLog = LoginLog;

    window.RecapStore = {
        limits: LIMITS,
        lastFriday: lastFriday,
        validate: validate,

        /* Public: the one recap visitors see (or null). */
        getCurrent: recapFile.getPublic,
        onChange: recapFile.onChange,

        /* Editor only. The login also opens the calendar. */
        signIn: async function (id, value, name) {
            id = String(id || '').replace(/\s/g, '');
            value = String(value || '').trim();
            if (!id) throw fail('Please enter your ID number.', 'empty-id');
            if (!value) throw fail('Please enter your editor key.', 'empty-key');
            if (!KEY_FORMAT.test(value)) {
                throw fail('This does not look like an editor key. It starts with \u201Cgithub_pat_\u201D.', 'key');
            }
            var check = await checkId(id);
            if (!check) throw fail('This ID number is not right.', 'id');
            key = value;
            try {
                /* Storing an unused scrap of text shows whether the key may save; it changes nothing visible. */
                await github('git/blobs', 'POST', { content: 'check' });
            } catch (err) {
                key = '';
                throw err.code === 'login' ? fail('This key is wrong, expired or was cancelled.', 'key') : err;
            }
            var access = await team.read('access.json').catch(function () { return { value: {} }; });
            if (roleOf(access.value, check) === 'none') {
                key = '';
                throw fail('This ID number has no access at the moment. Please ask the site owner.', 'blocked');
            }
            me = { id: id, name: name, check: check, sid: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), since: Date.now() };
            rememberLogin();
        },
        /* After a reload: continues the login of this tab. Returns its name, or null. */
        resume: function () {
            var saved = savedLogin();
            if (!saved) {
                forgetLogin();
                return null;
            }
            key = saved.key;
            me = { id: saved.id, name: saved.name, check: saved.check, sid: saved.sid, since: saved.since };
            return saved.name;
        },
        /* { id, name, check, sid, since } of the person who is logged in, or null */
        me: function () { return me; },
        signOut: async function () { forgetLogin(); key = ''; recapFile.forget(); eventsFile.forget(); weeklyFile.forget(); },
        getState: recapFile.load,

        /* Small private files: who is editing (edit-lock.js), who is logged in and who may do what (team.js). Every
           change needs the version (sha) it is based on, so if two people try at the same moment, GitHub refuses
           the second one. */
        team: team,
        /* Check values of all ID numbers */
        people: ID_CHECK.hashes.slice(),
        roleOf: roleOf,

        publish: async function (input) {
            var checked = validate(input);
            if (Object.keys(checked.errors).length) throw invalid(checked.errors);
            await recapFile.state();
            checked.recap.publishedAt = new Date().toISOString();
            return recapFile.save(checked.recap);
        },

        /* Takes the recap off the page; undo brings it back. */
        remove: async function () {
            if (!(await recapFile.state()).current) throw fail('There is no published recap to delete.');
            return recapFile.save(null);
        },

        /* Swaps back to the recap that was replaced. Running it again swaps forward. */
        undo: async function () {
            var previous = (await recapFile.state()).previous;
            if (!previous) throw fail('There is no earlier recap to restore.');
            return recapFile.save(previous);
        }
    };

    /* Calendar. Lists are sorted by date. Changes return { current, previous, live }. */
    window.EventStore = {
        limits: EVENT_LIMITS,
        types: EVENT_TYPES,
        today: today,
        clock: clock,
        addDays: addDays,
        validate: validateEvent,
        schedule: schedule,
        toIcs: toIcs,

        /* Public */
        getEvents: eventsFile.getPublic,
        onChange: eventsFile.onChange,

        /* Editor only; log in through RecapStore. */
        getState: eventsFile.load,

        /* Adds the event, or replaces the one with the same id. */
        saveEvent: async function (input) {
            var checked = validateEvent(input), event = checked.event;
            if (Object.keys(checked.errors).length) throw invalid(checked.errors);
            var yearAgo = addDays(today(), -365);
            var list = (await eventsFile.state()).current;
            if (event.id && !list.some(function (e) { return e.id === event.id; })) {
                throw fail('This event was deleted in the meantime.', 'conflict');
            }
            if (!event.id) {
                event.id = Array.from(crypto.getRandomValues(new Uint8Array(6)), function (b) {
                    return b.toString(16).padStart(2, '0');
                }).join('');
            }
            list = list.filter(function (e) { return e.id !== event.id && (e.endDate || e.date) >= yearAgo; }).concat(event);
            if (list.length > MAX_EVENTS) throw fail('The calendar is full. Please delete some old events first.');
            return eventsFile.save(sortEvents(list));
        },

        deleteEvent: async function (id) {
            var list = (await eventsFile.state()).current;
            return eventsFile.save(list.filter(function (e) { return e.id !== id; }));
        },

        /* Takes back the last change. Running it again brings the change back. */
        undo: async function () {
            var previous = (await eventsFile.state()).previous;
            if (!previous) throw fail('There is nothing to undo.');
            return eventsFile.save(previous);
        }
    };

    /* Time, title, place and link of the class are used by the calendar and the countdown too. */
    function useWeekly(value) {
        weekly = value;
        document.dispatchEvent(new CustomEvent('byu-weekly', { detail: value }));
        return value;
    }

    function useState(state) {
        useWeekly(state.current);
        return state;
    }

    window.WeeklyStore = {
        limits: WEEKLY_LIMITS,
        defaults: WEEKLY_DEFAULTS,
        validate: validateWeekly,
        meetingDate: meetingDate,

        /* The topic, if it is for the running or next class; otherwise ''. */
        topicNow: function (value) { return value.topicDate === meetingDate() ? value.topic : ''; },

        /* '20:30' -> '8:30 PM' */
        timeText: function (time) {
            var hour = Number(time.slice(0, 2));
            return (hour % 12 || 12) + ':' + time.slice(3) + (hour < 12 ? ' AM' : ' PM');
        },

        /* Calendar file for the class alone, or '' while byu-weekly.ics is still right. */
        icsIfChanged: function () {
            var same = ['title', 'start', 'place', 'zoom'].every(function (f) { return weekly[f] === WEEKLY_DEFAULTS[f]; });
            return same ? '' : toIcs([]);
        },

        /* Public */
        getWeekly: function () { return weeklyFile.getPublic().then(useWeekly); },
        onChange: function (callback) {
            weeklyFile.onChange(function (value) { callback(useWeekly(value)); });
        },

        /* Editor only; log in through RecapStore. */
        getState: function () { return weeklyFile.load().then(useState); },
        save: async function (input) {
            var checked = validateWeekly(input);
            if (Object.keys(checked.errors).length) throw invalid(checked.errors);
            await weeklyFile.state();
            return useState(await weeklyFile.save(checked.weekly));
        },
        undo: async function () {
            var previous = (await weeklyFile.state()).previous;
            if (!previous) throw fail('There is nothing to undo.');
            return useState(await weeklyFile.save(previous));
        }
    };
})();

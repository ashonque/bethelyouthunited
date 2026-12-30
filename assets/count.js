/* Counts the visitors of the website, without cookies and without storing anything on their device.
 *
 * Every count loads a tiny file from a GitHub release of this project, and GitHub counts the downloads. No name,
 * number or other mark of the visitor is sent. The control page adds the counts up (collect.js there).
 * There is one file for every kind of count and weekday (German time, 0 = Sunday):
 *   view   a page was opened            s3 ... s600  the page was in view for that many seconds
 *   visit  somebody came to the site    c-DE ...     country of a visit, from the time zone of the device
 *
 * The first lines of each page count view and visit at once (window.byuCount, window.byuVisit). Coming from another
 * page of this website, or reloading, is still the same visit. GitHub counts the same address only once for a while,
 * so every count has its own. This file adds the country and the time.
 */
(function () {
    'use strict';

    var STEPS = [3, 10, 30, 60, 120, 300, 600];
    var ZONES = {
        DE: 'Europe/Berlin Europe/Busingen', AT: 'Europe/Vienna', CH: 'Europe/Zurich', NL: 'Europe/Amsterdam', BE: 'Europe/Brussels',
        LU: 'Europe/Luxembourg', FR: 'Europe/Paris', GB: 'Europe/London Europe/Belfast', IE: 'Europe/Dublin', IT: 'Europe/Rome',
        ES: 'Europe/Madrid Atlantic/Canary Africa/Ceuta', PT: 'Europe/Lisbon Atlantic/Madeira Atlantic/Azores', DK: 'Europe/Copenhagen',
        SE: 'Europe/Stockholm', NO: 'Europe/Oslo', FI: 'Europe/Helsinki', PL: 'Europe/Warsaw', CZ: 'Europe/Prague', HU: 'Europe/Budapest',
        RO: 'Europe/Bucharest', GR: 'Europe/Athens', MT: 'Europe/Malta', TR: 'Europe/Istanbul', UA: 'Europe/Kiev Europe/Kyiv',
        IN: 'Asia/Kolkata Asia/Calcutta', AE: 'Asia/Dubai', QA: 'Asia/Qatar', KW: 'Asia/Kuwait', BH: 'Asia/Bahrain', OM: 'Asia/Muscat',
        SA: 'Asia/Riyadh', IL: 'Asia/Jerusalem', LK: 'Asia/Colombo', NP: 'Asia/Kathmandu Asia/Katmandu', SG: 'Asia/Singapore',
        MY: 'Asia/Kuala_Lumpur Asia/Kuching', PH: 'Asia/Manila', NG: 'Africa/Lagos', GH: 'Africa/Accra', KE: 'Africa/Nairobi',
        ZA: 'Africa/Johannesburg', BR: 'America/Sao_Paulo America/Fortaleza America/Bahia America/Recife America/Manaus',
        US: 'America/New_York America/Chicago America/Denver America/Los_Angeles America/Phoenix America/Detroit America/Anchorage ' +
            'America/Boise America/Indiana/Indianapolis America/Indianapolis America/Kentucky/Louisville America/Louisville Pacific/Honolulu',
        CA: 'America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/Regina America/St_Johns America/Montreal',
        AU: 'Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Perth Australia/Adelaide Australia/Hobart Australia/Darwin',
        NZ: 'Pacific/Auckland'
    };

    if (!window.byuCount) return;       /* not the real website, or a program that opens pages by itself */

    function country() {
        var zone = '';
        try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* unknown */ }
        return Object.keys(ZONES).find(function (code) { return ZONES[code].split(' ').indexOf(zone) !== -1; }) || 'other';
    }

    var seconds = 0, next = 0, isStarted = false;

    function start() {
        if (isStarted || document.hidden) return;
        isStarted = true;
        if (window.byuVisit === 'new') window.byuCount('c-' + country());
        var timer = setInterval(function () {
            if (document.hidden) return;
            seconds++;
            if (seconds < STEPS[next]) return;
            window.byuCount('s' + STEPS[next++]);
            if (next === STEPS.length) clearInterval(timer);
        }, 1000);
    }

    document.addEventListener('visibilitychange', start);
    start();
})();

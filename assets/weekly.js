/* Home page: fills "This Week at BYU" and everything that repeats its time and links from weekly.json.
 * If the file cannot be read, the texts in index.html simply stay.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var ICONS = [
        [/quiz/i, 'trophy'],
        [/pray/i, 'pray'],
        [/worship|sing|song|music/i, 'waveform'],
        [/bible|study|teach|word/i, 'book'],
        [/fellow|games?|friend|group/i, 'users'],
        [/guest|testimon|speaker|talk/i, 'mic']
    ];

    function init() {
        var store = window.WeeklyStore;
        var chips = document.querySelector('[data-weekly-expect]');
        var topicEl = document.querySelector('[data-weekly-topic]');
        if (!store || !chips || !topicEl) return;

        var shown = store.defaults;

        function all(selector, callback) {
            document.querySelectorAll(selector).forEach(callback);
        }

        function setText(el, text) {
            if (el.textContent !== text) el.textContent = text;
        }

        function createChip(label) {
            var match = ICONS.find(function (entry) { return entry[0].test(label); });
            var icon = match ? match[1] : 'cross';
            var chip = document.createElement('span');
            chip.className = 'byu-chip' + (icon === 'trophy' ? ' byu-chip--amber' : '');
            var svg = document.createElementNS(SVG_NS, 'svg');
            svg.setAttribute('class', 'byu-icon');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            svg.setAttribute('focusable', 'false');
            var use = document.createElementNS(SVG_NS, 'use');
            use.setAttribute('href', '#byu-ic-' + icon);
            svg.appendChild(use);
            var text = document.createElement('span');
            text.textContent = label;
            chip.appendChild(svg);
            chip.appendChild(text);
            return chip;
        }

        function openInNewTab(link, href) {
            link.href = href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
        }

        /* "Coming soon" labels turn into links once there is an address, and back. */
        var facebook = Array.from(document.querySelectorAll('[data-weekly-facebook]')).map(function (el) {
            if (el.tagName === 'A') {
                return function (href) {
                    if (href) return openInNewTab(el, href);
                    el.setAttribute('href', '#');
                    el.removeAttribute('target');
                };
            }
            var link = document.createElement('a');
            link.className = el.className.replace(/\s*is-pending/, '');
            Array.from(el.childNodes).forEach(function (node) { link.appendChild(node.cloneNode(true)); });
            link.querySelectorAll('[class*="sr-only"]').forEach(function (note) { note.remove(); });
            return function (href) {
                if (href) openInNewTab(link, href);
                var now = href ? link : el, before = href ? el : link;
                if (before.parentNode) before.replaceWith(now);
            };
        });

        function showTopic() {
            setText(topicEl, store.topicNow(shown) || 'To be announced');
        }

        var whereTexts = new Map();
        all('[data-weekly-where]', function (el) { whereTexts.set(el, el.textContent); });

        function show(weekly) {
            shown = weekly;
            all('[data-weekly]', function (el) { setText(el, weekly[el.dataset.weekly]); });
            all('[data-weekly-time]', function (el) { setText(el, store.timeText(weekly.start)); });
            whereTexts.forEach(function (text, el) { setText(el, weekly.place === store.defaults.place ? text : weekly.place); });
            all('[data-weekly-link]', function (el) {
                var href = weekly[el.dataset.weeklyLink];
                el.hidden = !href;
                if (href) el.href = href;
            });
            facebook.forEach(function (set) { set(weekly.facebook); });
            var labels = Array.from(chips.children).map(function (chip) { return chip.textContent.trim(); });
            if (labels.join('\n') !== weekly.expect.join('\n')) chips.replaceChildren.apply(chips, weekly.expect.map(createChip));
            showTopic();
        }

        /* After the class the topic goes back to "To be announced", also on a page left open. */
        setInterval(showTopic, 30000);

        all('a[href="byu-weekly.ics"]', function (link) {
            link.addEventListener('click', function (e) {
                var ics = store.icsIfChanged();
                if (!ics) return;
                e.preventDefault();
                var url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
                var download = document.createElement('a');
                download.href = url;
                download.download = link.download;
                document.body.appendChild(download);
                download.click();
                download.remove();
                setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
            });
        });

        /* Runs before calendar.js hears of the change, because that reads the Zoom link from this section. */
        document.addEventListener('byu-weekly', function (e) { show(e.detail); });
        function watch() { store.onChange(function () {}); }
        store.getWeekly().then(watch, watch);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();

/* Friday Recap renderer and public page controller.
 *
 * Exports window.renderRecap(container, recap, options).
 * Auto-starts only when the page contains an element with id="recap-root".
 * All dynamic values are inserted via textContent / img.src only.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var SAFE_PHOTO_RE = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;

    var fullDateFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    var tileDateFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'short',
        day: 'numeric',
        month: 'short'
    });

    function clearElement(el) {
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
    }

    function createSvgIcon(className, paths) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', className);
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.75');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');

        paths.forEach(function (d) {
            var path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svg.appendChild(path);
        });
        return svg;
    }

    function createBookIcon(className) {
        return createSvgIcon(className, [
            'M2 5.5A2.5 2.5 0 0 1 4.5 3H10a2 2 0 0 1 2 2v14.5a1.5 1.5 0 0 0-1.5-1.5H4.5A2.5 2.5 0 0 0 2 20.5z',
            'M22 5.5A2.5 2.5 0 0 0 19.5 3H14a2 2 0 0 0-2 2v14.5a1.5 1.5 0 0 1 1.5-1.5h6a2.5 2.5 0 0 1 2.5 2.5z'
        ]);
    }

    function createAlertIcon(className) {
        var svg = createSvgIcon(className, [
            'M12 8v5',
            'M12 16.5h.01'
        ]);
        var circle = document.createElementNS(SVG_NS, 'circle');
        circle.setAttribute('cx', '12');
        circle.setAttribute('cy', '12');
        circle.setAttribute('r', '9.5');
        svg.insertBefore(circle, svg.firstChild);
        return svg;
    }

    function parseDateInfo(dateStr) {
        if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
            return null;
        }
        var d = new Date(dateStr + 'T12:00:00Z');
        if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateStr) {
            return null;
        }
        var parts = {};
        tileDateFmt.formatToParts(d).forEach(function (p) {
            if (p.type !== 'literal') parts[p.type] = p.value;
        });
        return {
            iso: dateStr,
            weekday: (parts.weekday || 'FRI').toUpperCase(),
            day: parts.day || '',
            month: (parts.month || '').toUpperCase(),
            full: fullDateFmt.format(d)
        };
    }

    function normalizeText(value) {
        if (value == null) return '';
        return String(value).replace(/\r\n?/g, '\n').trim();
    }

    function getSafePhoto(value) {
        if (typeof value !== 'string') return '';
        return SAFE_PHOTO_RE.test(value) ? value : '';
    }

    /* Renders a recap into container without creating any id attributes inside. */
    function renderRecap(container, recap, options) {
        if (!container) return null;
        var opts = options || {};
        var isPreview = Boolean(opts.isPreview);
        var data = recap || {};

        var dateInfo = parseDateInfo(normalizeText(data.date));
        var topic = normalizeText(data.topic);
        var passage = normalizeText(data.passage);
        var summary = normalizeText(data.summary);
        var verse = normalizeText(data.verse);
        var photo = getSafePhoto(data.photo);

        var article;
        if (container.tagName === 'ARTICLE') {
            article = container;
            clearElement(article);
            article.classList.add('rcp-card', 'rcp-article');
        } else {
            clearElement(container);
            article = document.createElement('article');
            article.className = 'rcp-card rcp-article';
            container.appendChild(article);
        }

        /* Header: date tile + full date + topic + optional passage chip */
        var head = document.createElement('header');
        head.className = 'rcp-article-head';

        var tile = document.createElement('div');
        tile.className = 'rcp-date-tile';
        tile.setAttribute('aria-hidden', 'true');

        var tileDay = document.createElement('span');
        tileDay.className = 'rcp-date-day';
        tileDay.textContent = dateInfo ? dateInfo.weekday : 'FRI';

        var tileNum = document.createElement('span');
        tileNum.className = 'rcp-date-num';
        tileNum.textContent = dateInfo ? dateInfo.day : '\u2014';

        var tileMonth = document.createElement('span');
        tileMonth.className = 'rcp-date-month';
        tileMonth.textContent = dateInfo ? dateInfo.month : '\u2014';

        tile.appendChild(tileDay);
        tile.appendChild(tileNum);
        tile.appendChild(tileMonth);
        head.appendChild(tile);

        var meta = document.createElement('div');
        meta.className = 'rcp-article-meta';

        var timeEl = document.createElement('time');
        timeEl.className = 'rcp-date-full';
        timeEl.setAttribute('data-field', 'date');
        if (dateInfo) {
            timeEl.setAttribute('datetime', dateInfo.iso);
            timeEl.textContent = dateInfo.full;
        } else {
            timeEl.textContent = isPreview ? 'Choose a Friday date' : '';
            if (isPreview) timeEl.classList.add('rcp-is-placeholder');
        }
        meta.appendChild(timeEl);

        var topicEl = document.createElement('h2');
        topicEl.className = 'rcp-topic';
        topicEl.setAttribute('data-field', 'topic');
        if (topic) {
            topicEl.textContent = topic;
        } else if (isPreview) {
            topicEl.textContent = 'Your Friday topic will appear here';
            topicEl.classList.add('rcp-is-placeholder');
        }
        meta.appendChild(topicEl);

        if (passage) {
            var passageEl = document.createElement('div');
            passageEl.className = 'rcp-passage';
            passageEl.setAttribute('data-field', 'passage');
            passageEl.appendChild(createBookIcon('rcp-passage-icon'));
            var passageText = document.createElement('span');
            passageText.textContent = passage;
            passageEl.appendChild(passageText);
            meta.appendChild(passageEl);
        }

        head.appendChild(meta);
        article.appendChild(head);

        /* Optional photo */
        if (photo) {
            var figure = document.createElement('figure');
            figure.className = 'rcp-photo-wrap';

            var img = document.createElement('img');
            img.className = 'rcp-photo';
            img.setAttribute('data-field', 'photo');
            img.src = photo;
            img.alt = dateInfo
                ? 'Photo from the Friday meeting on ' + dateInfo.full
                : 'Photo from the Friday meeting';
            img.decoding = 'sync';

            figure.appendChild(img);
            article.appendChild(figure);
        }

        /* Summary paragraphs (split on blank lines; single newlines preserved via CSS) */
        var summaryWrap = document.createElement('div');
        summaryWrap.className = 'rcp-summary';
        summaryWrap.setAttribute('data-field', 'summary');

        if (summary) {
            var paragraphs = summary.split(/\n[ \t]*\n+/);
            paragraphs.forEach(function (part) {
                var text = part.trim();
                if (!text) return;
                var p = document.createElement('p');
                p.textContent = text;
                summaryWrap.appendChild(p);
            });
        } else if (isPreview) {
            var placeholderP = document.createElement('p');
            placeholderP.className = 'rcp-is-placeholder';
            placeholderP.textContent = 'Write a short summary of what was shared on Friday. It will appear here as visitors will see it.';
            summaryWrap.appendChild(placeholderP);
        }
        article.appendChild(summaryWrap);

        /* Optional key verse */
        if (verse) {
            var verseBlock = document.createElement('div');
            verseBlock.className = 'rcp-verse-block';

            var quoteMark = document.createElement('span');
            quoteMark.className = 'rcp-quote-mark';
            quoteMark.setAttribute('aria-hidden', 'true');
            quoteMark.textContent = '\u201C';

            var blockquote = document.createElement('blockquote');
            blockquote.className = 'rcp-verse';
            blockquote.setAttribute('data-field', 'verse');
            blockquote.textContent = verse;

            verseBlock.appendChild(quoteMark);
            verseBlock.appendChild(blockquote);
            article.appendChild(verseBlock);
        }

        return article;
    }

    window.renderRecap = renderRecap;

    /* Public page controller: only auto-starts if #recap-root exists. */
    function initPublicPage() {
        var root = document.getElementById('recap-root');
        if (!root) return;

        var activeLoad = 0;

        function renderLoading() {
            clearElement(root);
            var card = document.createElement('div');
            card.className = 'rcp-card rcp-card--gold rcp-state-card';
            card.setAttribute('role', 'status');
            card.setAttribute('aria-live', 'polite');

            var dots = document.createElement('div');
            dots.className = 'rcp-loading-dots';
            dots.setAttribute('aria-hidden', 'true');
            for (var i = 0; i < 3; i += 1) {
                dots.appendChild(document.createElement('span'));
            }

            var text = document.createElement('p');
            text.className = 'rcp-state-text';
            text.textContent = 'Loading last Friday\u2019s recap\u2026';

            card.appendChild(dots);
            card.appendChild(text);
            root.appendChild(card);
        }

        function renderEmpty() {
            clearElement(root);
            var card = document.createElement('div');
            card.className = 'rcp-card rcp-card--gold rcp-state-card';

            var iconWrap = document.createElement('div');
            iconWrap.className = 'rcp-state-icon';
            iconWrap.setAttribute('aria-hidden', 'true');
            iconWrap.appendChild(createBookIcon('rcp-icon'));

            var title = document.createElement('h2');
            title.className = 'rcp-state-title';
            title.textContent = 'No recap posted yet';

            var text = document.createElement('p');
            text.className = 'rcp-state-text';
            text.textContent = 'We have not shared a summary yet. Check back after our next meeting, or join us this Friday at 8:30 PM.';

            card.appendChild(iconWrap);
            card.appendChild(title);
            card.appendChild(text);
            root.appendChild(card);
        }

        function renderError() {
            clearElement(root);
            var card = document.createElement('div');
            card.className = 'rcp-card rcp-card--gold rcp-state-card';
            card.setAttribute('role', 'alert');

            var iconWrap = document.createElement('div');
            iconWrap.className = 'rcp-state-icon rcp-state-icon--error';
            iconWrap.setAttribute('aria-hidden', 'true');
            iconWrap.appendChild(createAlertIcon('rcp-icon'));

            var title = document.createElement('h2');
            title.className = 'rcp-state-title';
            title.textContent = 'Could not load the recap';

            var text = document.createElement('p');
            text.className = 'rcp-state-text';
            text.textContent = 'Something went wrong while loading the Friday Recap. Please try again in a moment.';

            var retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'rcp-btn rcp-btn--outline';
            retryBtn.textContent = 'Try again';
            retryBtn.addEventListener('click', loadRecap);

            card.appendChild(iconWrap);
            card.appendChild(title);
            card.appendChild(text);
            card.appendChild(retryBtn);
            root.appendChild(card);
        }

        function loadRecap() {
            activeLoad += 1;
            var thisLoad = activeLoad;
            renderLoading();

            if (!window.RecapStore || typeof window.RecapStore.getCurrent !== 'function') {
                renderError();
                return;
            }

            Promise.resolve()
                .then(function () {
                    return window.RecapStore.getCurrent();
                })
                .then(function (recap) {
                    if (thisLoad !== activeLoad) return;
                    renderResult(recap);
                })
                .catch(function () {
                    if (thisLoad !== activeLoad) return;
                    renderError();
                });
        }

        function renderResult(recap) {
            if (!recap || (!normalizeText(recap.topic) && !normalizeText(recap.summary))) {
                renderEmpty();
                return;
            }
            clearElement(root);
            var article = document.createElement('article');
            article.id = 'recap-article';
            article.className = 'rcp-card rcp-article';
            root.appendChild(article);
            renderRecap(article, recap);
        }

        loadRecap();

        if (window.RecapStore && typeof window.RecapStore.onChange === 'function') {
            window.RecapStore.onChange(function (recap) {
                activeLoad += 1;
                renderResult(recap);
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPublicPage);
    } else {
        initPublicPage();
    }
})();

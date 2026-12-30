/* Small helpers for the editor and for the control page: icons, buttons, dates, messages.
 *
 * Exports window.EditorUI. All dynamic data uses textContent / .value only. No inline styles.
 */
(function () {
    'use strict';

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var TOAST_MS = 10000;

    function make(tag, className, text) {
        var el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    }

    /* An icon from the list at the top of the page. */
    function icon(name, className) {
        var svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'ed-icon' + (className ? ' ' + className : ''));
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        var use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', '#i-' + name);
        svg.appendChild(use);
        return svg;
    }

    function button(className, iconName, text) {
        var el = make('button', className);
        el.type = 'button';
        if (iconName) el.appendChild(icon(iconName));
        el.appendChild(make('span', '', text));
        return el;
    }

    /* Dates are 'YYYY-MM-DD'. dateParts('2026-12-25') -> { weekday: 'Fri', day: '25', month: 'Dec', ... } */
    var partsFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
    });

    function dateParts(iso) {
        var parts = {};
        partsFmt.formatToParts(new Date(iso + 'T00:00:00Z')).forEach(function (p) { parts[p.type] = p.value; });
        return parts;
    }

    /* '2026-12-25' -> '25.12.2026' */
    function shortDate(iso) {
        return iso.split('-').reverse().join('.');
    }

    /* '2026-12-25' -> 'Fri, 25.12.2026' */
    function dayAndDate(iso) {
        return dateParts(iso).weekday + ', ' + shortDate(iso);
    }

    /* Small calendar sheet: weekday, day, month */
    function dateTile(iso, className) {
        var p = dateParts(iso);
        var tile = make('div', 'ed-tile' + (className ? ' ' + className : ''));
        tile.appendChild(make('span', '', p.weekday.toUpperCase()));
        tile.appendChild(make('strong', '', p.day));
        tile.appendChild(make('span', '', p.month.toUpperCase()));
        return tile;
    }

    /* Date and time fields show the same format on every device while nobody is typing in them. */
    function refreshPicker(input) {
        var text = input.parentElement.querySelector('.ed-picker-text');
        var isDate = input.type === 'date';
        text.textContent = !input.value ? (isDate ? 'Choose a date' : '--:--') : isDate ? dayAndDate(input.value) : input.value.slice(0, 5);
        text.classList.toggle('is-empty', !input.value);
    }

    function setupPicker(input) {
        var text = make('span', 'ed-picker-text');
        text.setAttribute('aria-hidden', 'true');
        input.after(text);
        ['input', 'change', 'blur'].forEach(function (type) {
            input.addEventListener(type, function () { refreshPicker(input); });
        });
        refreshPicker(input);
    }

    function setValue(input, value) {
        input.value = value;
        if (input.parentElement.querySelector('.ed-picker-text')) refreshPicker(input);
    }

    function openPicker(input) {
        input.focus();
        try { input.showPicker(); } catch (e) { /* older browser: type the date */ }
    }

    function openDialog(dialog) {
        if (!dialog.open) dialog.showModal();
    }

    function closeDialog(dialog) {
        if (dialog.open) dialog.close();
    }

    /* Message under a field; '' removes it. */
    function setFieldError(input, errorEl, message) {
        errorEl.textContent = message;
        errorEl.hidden = !message;
        var ids = (input.getAttribute('aria-describedby') || '').split(' ').filter(function (id) { return id && id !== errorEl.id; });
        if (message) {
            ids.unshift(errorEl.id);
            input.setAttribute('aria-invalid', 'true');
        } else {
            input.removeAttribute('aria-invalid');
        }
        if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
        else input.removeAttribute('aria-describedby');
    }

    /* Red box at the top of a page; '' removes it. */
    function showAlert(el, message) {
        el.replaceChildren();
        el.hidden = !message;
        if (!message) return;
        el.appendChild(icon('alert'));
        el.appendChild(make('span', '', message));
        if (el.getClientRects().length) el.scrollIntoView({ block: 'nearest' });
    }

    /* Short message at the bottom right. options: busy (stays until replaced), action { text, run } */
    var toastTimers = new Map();

    function toast(el, message, options) {
        options = options || {};
        clearTimeout(toastTimers.get(el));
        el.replaceChildren();
        el.hidden = !message;
        if (!message) return;
        el.classList.toggle('is-busy', Boolean(options.busy));
        el.appendChild(icon(options.busy ? 'repeat' : 'check-circle'));
        el.appendChild(make('span', '', message));
        if (options.action) {
            var act = make('button', 'ed-link ed-link--gold', options.action.text);
            act.type = 'button';
            act.addEventListener('click', function () {
                toast(el, '');
                options.action.run();
            });
            el.appendChild(act);
        }
        if (!options.busy) hideLater(el);
    }

    function hideLater(el) {
        toastTimers.set(el, setTimeout(function () {
            if (el.matches(':hover') || el.contains(document.activeElement)) hideLater(el);
            else toast(el, '');
        }, TOAST_MS));
    }

    /* A button that was switched off while saving gets the keyboard focus back. */
    function keepFocus(el) {
        if (document.activeElement === document.body && !el.disabled && el.getClientRects().length) el.focus();
    }

    window.EditorUI = {
        make: make,
        icon: icon,
        button: button,
        dateParts: dateParts,
        shortDate: shortDate,
        dayAndDate: dayAndDate,
        dateTile: dateTile,
        setupPicker: setupPicker,
        setValue: setValue,
        openPicker: openPicker,
        openDialog: openDialog,
        closeDialog: closeDialog,
        setFieldError: setFieldError,
        showAlert: showAlert,
        toast: toast,
        keepFocus: keepFocus
    };
})();

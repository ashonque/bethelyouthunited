/* Login of the control page (editorcontrol/).
 *
 * The control page itself is not on the website. It is in the private repository bethelyouthunited-editor-control:
 *   login.json    check value of the control ID number
 *   control.html  the page
 *   control.js    what it does; registers window.startControl
 *   visitors.js   the dashboard with the visits to the website, and collect.js, which adds them up
 * The live website uses the branch main of that repository, every other copy of the website the branch preview.
 * GitHub only hands these files out for a key that may open that repository, so the key is the real protection and
 * the ID number is an extra step. The key stays in the open tab and is sent to api.github.com only.
 */
(function () {
    'use strict';

    var OWNER = 'https://api.github.com/repos/ashonque/';
    var PAGE = OWNER + 'bethelyouthunited-editor-control/contents/';
    var BRANCH = location.hostname === 'bethelyouthunited.com' ? 'main' : 'preview';
    var DATA = OWNER + 'bethelyouthunited-editor-log/';
    var KEY_FORMAT = /^github_pat_[A-Za-z0-9_]{40,200}$/;
    var LOGIN = 'byu-control', LEFT = 'byu-control-left';
    var RELOAD_MS = 30000;      /* away for longer than a reload takes: a closed tab that was brought back */

    var ui = window.EditorUI;
    function byId(id) { return document.getElementById(id); }
    var loginView = byId('login-view'), controlView = byId('control-view'), errorEl = byId('login-error');
    var form = byId('login-form'), idInput = byId('login-id'), keyInput = byId('login-key'), loginBtn = byId('login-btn');
    var key = '';
    var running = null;         /* the control page while it is open: { stop } */

    function fail(message, field) {
        var err = new Error(message);
        err.field = field;
        return err;
    }

    /* Errors carry the answer of GitHub in err.status (0: no connection). */
    async function github(url, method, body) {
        var response;
        try {
            response = await fetch(url, {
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
            response = { status: 0 };
        }
        if (response.ok) return response.json();
        var err = fail(response.status ? 'GitHub could not do this right now (error ' + response.status + '). Please try again.'
            : 'GitHub could not be reached. Please check your internet connection and try again.');
        err.status = response.status;
        throw err;
    }

    function decode(content) {
        var raw = atob(content.replace(/\s/g, ''));
        return new TextDecoder().decode(Uint8Array.from(raw, function (c) { return c.charCodeAt(0); }));
    }

    async function pageFile(name) {
        try {
            return decode((await github(PAGE + name + '?ref=' + BRANCH + '&t=' + Date.now())).content);
        } catch (err) {
            if (err.status === 401) throw fail('This key is wrong, expired or was cancelled.', keyInput);
            if (err.status === 403 || err.status === 404) {
                throw fail('This key cannot open the control page. It needs the repository \u201Cbethelyouthunited-editor-control\u201D.', keyInput);
            }
            throw err;
        }
    }

    async function isRightId(id, check) {
        var salt = Uint8Array.from(check.salt.match(/../g), function (h) { return parseInt(h, 16); });
        var secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(id), 'PBKDF2', false, ['deriveBits']);
        var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: check.rounds }, secret, 256);
        return check.hash === Array.from(new Uint8Array(bits), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }

    /* Storing an unused scrap of text shows whether the key may save; it changes nothing visible. */
    async function checkData() {
        try {
            await github(DATA + 'git/blobs', 'POST', { content: 'check' });
        } catch (err) {
            if (err.status === 404) throw fail('This key also needs the repository \u201Cbethelyouthunited-editor-log\u201D.', keyInput);
            if (err.status === 403) {
                throw fail('This key may not save. It needs \u201CContents: Read and write\u201D for \u201Cbethelyouthunited-editor-control\u201D and \u201Cbethelyouthunited-editor-log\u201D.', keyInput);
            }
            throw err;
        }
    }

    async function openControl() {
        var parts = await Promise.all([pageFile('control.html'), pageFile('collect.js'), pageFile('visitors.js'), pageFile('control.js')]);
        await runScript(parts[1]);
        await runScript(parts[2]);
        await runScript(parts[3]);
        controlView.innerHTML = parts[0];
        loginView.hidden = true;
        controlView.hidden = false;
        running = window.startControl({ github: github, data: DATA, page: PAGE, decode: decode, close: close });
    }

    function runScript(text) {
        var address = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
        return new Promise(function (resolve, reject) {
            var script = document.createElement('script');
            script.src = address;
            script.onload = resolve;
            script.onerror = function () { reject(fail('The control page could not be started. Please try again.')); };
            document.head.appendChild(script);
        }).finally(function () { URL.revokeObjectURL(address); });
    }

    /* Logged out, or the key stopped working */
    function close(message) {
        if (running) running.stop();
        running = null;
        key = '';
        try { sessionStorage.removeItem(LOGIN); } catch (e) { /* nothing stored */ }
        controlView.replaceChildren();
        controlView.hidden = true;
        loginView.hidden = false;
        ui.showAlert(errorEl, message || '');
        idInput.focus();
    }

    form.addEventListener('submit', async function (e) {
        e.preventDefault();
        eyes.forEach(function (eye) { showSecret(eye, false); });
        ui.showAlert(errorEl, '');
        loginBtn.disabled = true;
        try {
            var id = idInput.value.replace(/\s/g, ''), value = keyInput.value.trim();
            if (!id) throw fail('Please enter your control ID number.', idInput);
            if (!value) throw fail('Please enter your control key.', keyInput);
            if (!KEY_FORMAT.test(value)) throw fail('This does not look like a key. It starts with \u201Cgithub_pat_\u201D.', keyInput);
            key = value;
            if (!await isRightId(id, JSON.parse(await pageFile('login.json')))) throw fail('This ID number is not right.', idInput);
            await checkData();
            await openControl();
            try { sessionStorage.setItem(LOGIN, key); } catch (err) { /* logged in until the next reload */ }
            form.reset();
        } catch (err) {
            key = '';
            ui.showAlert(errorEl, err.message);
            if (err.field) err.field.focus();
        }
        loginBtn.disabled = false;
    });

    /* Eye buttons: show or hide what was typed */
    var eyes = form.querySelectorAll('.ed-eye');

    function showSecret(eye, show) {
        byId(eye.dataset.shows).type = show ? 'text' : 'password';
        eye.setAttribute('aria-pressed', show ? 'true' : 'false');
    }

    eyes.forEach(function (eye) {
        eye.addEventListener('mousedown', function (e) { e.preventDefault(); });    /* keep the cursor in the field */
        eye.addEventListener('click', function () { showSecret(eye, eye.getAttribute('aria-pressed') !== 'true'); });
    });

    /* The login belongs to the open tab and survives a reload. */
    function savedKey() {
        try {
            var saved = sessionStorage.getItem(LOGIN), left = Number(sessionStorage.getItem(LEFT));
            sessionStorage.removeItem(LEFT);
            return saved && KEY_FORMAT.test(saved) && !(left && Date.now() - left > RELOAD_MS) ? saved : '';
        } catch (e) {
            return '';
        }
    }

    window.addEventListener('pagehide', function () {
        try { if (key) sessionStorage.setItem(LEFT, String(Date.now())); } catch (e) { /* not kept anyway */ }
    });
    window.addEventListener('pageshow', function (e) {
        if (e.persisted && key && !savedKey()) close('');
    });

    key = savedKey();
    if (key) {
        openControl().catch(function (err) { close(err.message); });
    } else {
        close('');
    }
})();

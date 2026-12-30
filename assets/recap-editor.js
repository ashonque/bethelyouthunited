/* Login and "Friday Recap" page of the editor.
 *
 * Talks to window.RecapStore only and renders the preview via window.renderRecap.
 * All dynamic text uses textContent / .value / safe img.src only.
 */
(function () {
    'use strict';

    var MAX_FILE_BYTES = 25 * 1024 * 1024;
    var MAX_PHOTO_SIDE = 1400;
    var MAX_DATA_URL_CHARS = 700000;
    var ALLOWED_TYPES = /^image\/(jpeg|png|webp)$/;
    var SAFE_PHOTO_RE = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
    var DRAFT = 'byu-recap-draft';
    var AUTOSAVE_MS = 1500;
    var TEXTS = ['topic', 'passage', 'summary', 'verse'];

    function byId(id) { return document.getElementById(id); }

    function decodeImageFile(file) {
        return new Promise(function (resolve, reject) {
            var objectUrl = URL.createObjectURL(file);
            var img = new Image();

            function cleanup() {
                URL.revokeObjectURL(objectUrl);
            }

            img.onload = function () {
                cleanup();
                if (!img.naturalWidth || !img.naturalHeight) {
                    reject(new Error('Image has no readable dimensions.'));
                    return;
                }
                resolve(img);
            };

            img.onerror = function () {
                cleanup();
                reject(new Error('Could not decode image.'));
            };

            img.src = objectUrl;
        });
    }

    function encodeJpegCanvas(img, width, height, quality) {
        var canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        var ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas is not available in this browser.');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        return canvas.toDataURL('image/jpeg', quality);
    }

    function processPhotoFile(file) {
        return decodeImageFile(file).then(function (img) {
            var srcW = img.naturalWidth;
            var srcH = img.naturalHeight;
            var scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(srcW, srcH));
            var w = Math.max(1, Math.round(srcW * scale));
            var h = Math.max(1, Math.round(srcH * scale));
            var quality = 0.8;

            var dataUrl = encodeJpegCanvas(img, w, h, quality);

            while (dataUrl.length >= MAX_DATA_URL_CHARS) {
                if (quality > 0.45) {
                    quality = Math.max(0.4, Math.round((quality - 0.1) * 100) / 100);
                } else if (Math.max(w, h) > 320) {
                    w = Math.max(1, Math.round(w * 0.8));
                    h = Math.max(1, Math.round(h * 0.8));
                } else {
                    break;
                }
                dataUrl = encodeJpegCanvas(img, w, h, quality);
            }

            if (dataUrl.length >= MAX_DATA_URL_CHARS || !SAFE_PHOTO_RE.test(dataUrl)) {
                throw new Error('Photo could not be compressed small enough.');
            }
            return dataUrl;
        });
    }

    function initEditor() {
        var store = window.RecapStore, ui = window.EditorShell;
        if (!store || !ui) return;

        /* Login */
        var loginView = byId('login-view');
        var loginForm = byId('login-form');
        var loginBtn = byId('login-btn');
        var loginName = byId('login-name');
        var loginId = byId('login-id');
        var loginKey = byId('login-key');
        var loginError = byId('login-error');
        var logNote = byId('log-note');

        /* Editor */
        var editorView = byId('editor-view');
        var logoutBtn = byId('logout-btn');
        var statusEl = byId('editor-status');
        var errorEl = byId('editor-error');
        var recapForm = byId('recap-form');
        var publishBtn = byId('publish-btn');
        var loadCurrentBtn = byId('load-current');
        var deleteBtn = byId('delete-btn');
        var undoBtn = byId('undo-btn');

        var fields = {};
        ['date'].concat(TEXTS, 'photo').forEach(function (name) {
            fields[name] = { input: byId('f-' + name), err: byId('err-' + name), counter: byId('count-' + name), limit: store.limits[name] };
        });
        var lastFridayBtn = byId('date-last');
        var pickDateBtn = byId('date-pick');
        var topicOk = byId('topic-ok');

        var photoDrop = byId('photo-drop');
        var photoDropText = byId('photo-drop-text');
        var photoThumbBox = byId('photo-thumb-box');
        var photoThumbImg = byId('photo-thumb-img');
        var consent = byId('f-consent');
        var PHOTO_PROMPT = photoDropText.textContent;

        var draftDot = byId('draft-dot');
        var draftText = byId('draft-state');
        var draftSaveBtn = byId('draft-save');
        var draftDiscardBtn = byId('draft-discard');
        var draftBadge = byId('badge-recap');

        var publishDialog = byId('publish-dialog');
        var undoDialog = byId('undo-dialog');
        var deleteDialog = byId('delete-dialog');
        var loadDialog = byId('load-dialog');
        var dialogs = [publishDialog, undoDialog, deleteDialog, loadDialog];

        /* State */
        var currentPhoto = '';
        var photoOpId = 0;
        var photoProcessing = false;
        var isBusy = false;
        var website = { current: null, previous: null };
        var keptPhoto = '';     /* old photo that is wanted for the new Friday too */
        var preserveDraftOnRelogin = false;
        var UPDATED = 'byu-updated';    /* reloaded right after the login to get the newest scripts */
        var draftSavedAt = 0;       /* 0: the text in the form is not saved as a draft */
        var hasUnsavedText = false; /* another tab may have a draft too, so only own changes are written */
        var draftFailed = false;
        var draftTimer = 0;

        function setBusy(busy) {
            isBusy = busy;
            publishBtn.disabled = busy || photoProcessing;
            byId('publish-confirm').disabled = busy || photoProcessing;
            [undoBtn, deleteBtn, loadCurrentBtn, logoutBtn, byId('undo-confirm'), byId('delete-confirm')].forEach(function (el) {
                el.disabled = busy;
            });
        }

        function setFieldError(name, message) {
            ui.setFieldError(fields[name].input, fields[name].err, message);
        }

        function showFieldErrors(errors) {
            var first = null;
            Object.keys(fields).forEach(function (name) {
                setFieldError(name, errors[name] || '');
                if (errors[name] && !first) first = fields[name].input;
            });
            if (first) first.focus();
        }

        /* Form */
        function getFormData() {
            var data = { date: fields.date.input.value, photo: currentPhoto };
            TEXTS.forEach(function (name) { data[name] = fields[name].input.value; });
            return data;
        }

        function isFormEmpty() {
            return !currentPhoto && TEXTS.every(function (name) { return !fields[name].input.value.trim(); });
        }

        function isOnWebsite() {
            var typed = store.validate(getFormData()).recap;
            return Boolean(website.current) && Object.keys(typed).every(function (name) {
                return typed[name] === (website.current[name] || '');
            });
        }

        function updateCounter(name) {
            var f = fields[name];
            var length = f.input.value.replace(/\r\n?/g, '\n').trim().length;
            var tooLong = length > f.limit;
            f.counter.textContent = length + ' / ' + f.limit;
            f.counter.classList.toggle('is-over', tooLong);
            if (tooLong) setFieldError(name, 'Please keep this under ' + f.limit + ' characters.');
            else if (f.err.textContent.indexOf('Please keep this under') === 0) setFieldError(name, '');
            if (name === 'topic') topicOk.hidden = !length || tooLong;
        }

        function updateForm() {
            TEXTS.forEach(updateCounter);
            var friday = store.lastFriday(), date = fields.date.input.value;
            lastFridayBtn.setAttribute('aria-pressed', String(date === friday));
            pickDateBtn.setAttribute('aria-pressed', String(Boolean(date) && date !== friday));
            photoThumbBox.hidden = !currentPhoto;
            if (currentPhoto) photoThumbImg.src = currentPhoto;
            else photoThumbImg.removeAttribute('src');
            photoDropText.textContent = photoProcessing ? 'Preparing photo\u2026' : PHOTO_PROMPT;
            /* Without a text of their own, readers see the recap that is on the website. */
            var shown = !window.EditLock.mine() && isFormEmpty() && website.current ? website.current : getFormData();
            window.renderRecap(byId('preview-container'), shown, { isPreview: true });
            updateDraftBar();
        }

        /* Puts a recap, a draft or (with {}) nothing into the form. */
        function fillForm(data) {
            photoOpId += 1;
            photoProcessing = false;
            keptPhoto = '';
            ui.setValue(fields.date.input, data.date || store.lastFriday());
            TEXTS.forEach(function (name) { fields[name].input.value = data[name] || ''; });
            fields.photo.input.value = '';
            currentPhoto = SAFE_PHOTO_RE.test(data.photo) ? data.photo : '';
            consent.checked = Boolean(currentPhoto && data.consent);
            showFieldErrors({});
            setBusy(isBusy);
            updateForm();
        }

        /* Drafts are kept in this browser only. */
        function readDraft() {
            try {
                var draft = JSON.parse(localStorage.getItem(DRAFT));
                return draft && typeof draft === 'object' && draft.savedAt ? draft : null;
            } catch (e) {
                return null;
            }
        }

        function dropDraft() {
            clearTimeout(draftTimer);
            hasUnsavedText = false;
            draftSavedAt = 0;
            draftFailed = false;
            try { localStorage.removeItem(DRAFT); } catch (e) { /* nothing stored */ }
        }

        function saveDraft() {
            clearTimeout(draftTimer);
            if (isFormEmpty() || isOnWebsite()) {
                dropDraft();
            } else {
                var draft = Object.assign(getFormData(), { consent: consent.checked, savedAt: Date.now() });
                try {
                    localStorage.setItem(DRAFT, JSON.stringify(draft));
                    draftSavedAt = draft.savedAt;
                    draftFailed = false;
                    hasUnsavedText = false;
                } catch (e) {
                    draftSavedAt = 0;
                    draftFailed = true;
                }
            }
            updateDraftBar();
        }

        function edited() {
            hasUnsavedText = true;
            draftSavedAt = 0;
            clearTimeout(draftTimer);
            draftTimer = setTimeout(saveDraft, AUTOSAVE_MS);
            updateForm();
        }

        function ago(time) {
            var seconds = Math.round((Date.now() - time) / 1000);
            function text(count, unit) { return count + ' ' + unit + (count === 1 ? '' : 's') + ' ago'; }
            if (seconds < 5) return 'just now';
            if (seconds < 60) return text(seconds, 'second');
            if (seconds < 3600) return text(Math.floor(seconds / 60), 'minute');
            if (seconds < 86400) return text(Math.floor(seconds / 3600), 'hour');
            return text(Math.floor(seconds / 86400), 'day');
        }

        function updateDraftBar() {
            var empty = isFormEmpty(), online = !empty && isOnWebsite(), isDraft = !empty && !online;
            draftDot.className = 'ed-dot ' + (isDraft ? 'is-gold' : online ? 'is-green' : 'is-grey');
            draftText.textContent = empty ? 'Nothing written yet'
                : online ? 'This is on the website now'
                : draftSavedAt ? 'Draft \u00B7 saved ' + ago(draftSavedAt)
                : draftFailed ? 'Draft \u00B7 could not be saved in this browser' : 'Draft \u00B7 not saved yet';
            draftBadge.hidden = !isDraft;
            draftSaveBtn.disabled = !isDraft;
            draftDiscardBtn.hidden = !isDraft;
        }
        setInterval(updateDraftBar, 5000);
        window.addEventListener('pagehide', function () {
            if (!editorView.hidden && hasUnsavedText) saveDraft();
        });

        draftSaveBtn.addEventListener('click', function () {
            saveDraft();
            ui.toast(statusEl, draftFailed ? 'The draft could not be saved in this browser.' : 'Draft saved on this device. Visitors do not see it yet.');
        });

        draftDiscardBtn.addEventListener('click', function () {
            var before = Object.assign(getFormData(), { consent: consent.checked });
            fillForm({});
            dropDraft();
            fields.topic.input.focus();
            ui.toast(statusEl, 'Draft discarded.', { action: { text: 'Undo', run: function () {
                fillForm(before);
                saveDraft();
            } } });
        });

        TEXTS.forEach(function (name) {
            fields[name].input.addEventListener('input', function () {
                setFieldError(name, '');
                edited();
            });
        });
        ['input', 'change'].forEach(function (type) {
            fields.date.input.addEventListener(type, function () {
                setFieldError('date', '');
                leaveOldPhoto();
                edited();
            });
        });

        /* A photo belongs to its Friday: a recap for a newer Friday does not take it along. */
        function leaveOldPhoto() {
            var old = website.current, date = fields.date.input.value;
            if (!old || !currentPhoto || currentPhoto !== old.photo || currentPhoto === keptPhoto) return;
            if (date <= old.date || date > store.lastFriday()) return;
            var agreed = consent.checked;
            currentPhoto = '';
            consent.checked = false;
            ui.toast(statusEl, 'The photo of the old Friday was removed.', { action: { text: 'Keep it', run: function () {
                keptPhoto = currentPhoto = old.photo;
                consent.checked = agreed;
                edited();
            } } });
        }
        lastFridayBtn.addEventListener('click', function () {
            ui.setValue(fields.date.input, store.lastFriday());
            setFieldError('date', '');
            leaveOldPhoto();
            edited();
        });
        pickDateBtn.addEventListener('click', function () { ui.openPicker(fields.date.input); });

        /* Photo: made smaller in the browser, which also removes the location data */
        function takePhoto(file) {
            photoOpId += 1;
            var myOp = photoOpId;
            setFieldError('photo', '');
            fields.photo.input.value = '';
            if (file.size > MAX_FILE_BYTES) {
                setFieldError('photo', 'This photo is larger than 25 MB. Please choose a smaller one.');
                return;
            }
            if (file.type && !ALLOWED_TYPES.test(file.type)) {
                setFieldError('photo', 'Please choose a JPG, PNG or WebP photo.');
                return;
            }
            photoProcessing = true;
            setBusy(isBusy);
            updateForm();
            processPhotoFile(file).then(function (dataUrl) {
                if (myOp !== photoOpId) return;
                currentPhoto = dataUrl;
                consent.checked = false;
            }).catch(function () {
                if (myOp !== photoOpId) return;
                setFieldError('photo', 'This photo could not be read. Please choose a different JPG, PNG or WebP photo.');
            }).finally(function () {
                if (myOp !== photoOpId) return;
                photoProcessing = false;
                setBusy(isBusy);
                edited();
            });
        }

        fields.photo.input.addEventListener('change', function () {
            if (fields.photo.input.files[0]) takePhoto(fields.photo.input.files[0]);
        });
        photoDrop.addEventListener('dragover', function () { if (window.EditLock.mine()) photoDrop.classList.add('is-over'); });
        ['dragleave', 'drop'].forEach(function (type) {
            photoDrop.addEventListener(type, function () { photoDrop.classList.remove('is-over'); });
        });
        photoDrop.addEventListener('drop', function (e) {
            if (window.EditLock.mine() && e.dataTransfer.files[0]) takePhoto(e.dataTransfer.files[0]);
        });
        /* A photo dropped beside the box must not replace the page. */
        ['dragover', 'drop'].forEach(function (type) {
            document.addEventListener(type, function (e) {
                if (Array.from(e.dataTransfer.types).indexOf('Files') !== -1) e.preventDefault();
            });
        });
        byId('photo-remove').addEventListener('click', function () {
            photoOpId += 1;
            photoProcessing = false;
            currentPhoto = '';
            consent.checked = false;
            setFieldError('photo', '');
            setBusy(isBusy);
            edited();
            fields.photo.input.focus();
        });
        consent.addEventListener('change', function () {
            ui.setFieldError(consent, fields.photo.err, '');
            edited();
        });

        /* "On the website now" */
        function publishedOn(recap) {
            var time = new Date(recap.publishedAt);
            return isNaN(time) ? '\u00B7 ' + ui.dayAndDate(recap.date) : '\u00B7 published ' + ui.shortDate(window.EventStore.today(time));
        }

        function showWebsite(state) {
            website = state;
            var current = state.current, previous = state.previous;
            byId('live-current-topic').textContent = current ? current.topic : 'No recap published yet.';
            byId('live-current-date').textContent = current ? publishedOn(current) : '';
            [loadCurrentBtn, deleteBtn, byId('live-view')].forEach(function (el) { el.hidden = !current; });
            byId('live-prev-topic').textContent = previous ? previous.topic : '';
            byId('live-prev-date').textContent = previous ? '\u00B7 ' + ui.shortDate(previous.date) : '';
            byId('live-prev-item').hidden = !previous;
            undoBtn.hidden = !previous;
            updateForm();
            document.dispatchEvent(new CustomEvent('byu-state', { detail: { part: 'recap', value: current } }));
        }

        function refreshState() {
            return store.getState().then(showWebsite);
        }

        /* Login and logout */
        function showLoginView(message) {
            clearTimeout(draftTimer);
            dialogs.forEach(ui.closeDialog);
            ui.showAlert(errorEl, '');
            ui.toast(statusEl, '');
            editorView.hidden = true;
            loginView.hidden = false;
            ui.showAlert(loginError, message);
        }

        function handleSessionLoss() {
            if (editorView.hidden) return;      /* already logged out while something was loading */
            preserveDraftOnRelogin = true;
            window.LoginLog.lost();
            window.EditLock.leave();
            window.Team.leave();
            showLoginView('Your key no longer works. Please log in again; what you typed is still here.');
            (loginName.value.trim() ? loginId : loginName).focus();
        }

        /* The other pages noticed that the key stopped working. */
        document.addEventListener('byu-login-lost', handleSessionLoss);

        /* The site owner ended this login on the control page. */
        document.addEventListener('byu-logged-out', function (e) {
            if (editorView.hidden) return;
            if (hasUnsavedText) saveDraft();
            preserveDraftOnRelogin = true;
            window.EditLock.leave();
            window.Team.leave();
            window.LoginLog.end('Logged in, then logged out by the site owner').catch(function () {});
            store.signOut();
            showLoginView(e.detail.message);
        });

        function openEditor(name, continued) {
            byId('user-name').textContent = name;
            byId('user-initial').textContent = (Array.from(name)[0] || '').toUpperCase();
            logNote.hidden = true;
            window.LoginLog.start(name, continued).catch(function () { logNote.hidden = false; });

            ui.showAlert(loginError, '');
            ui.showAlert(errorEl, '');
            loginView.hidden = true;
            editorView.hidden = false;
            document.dispatchEvent(new CustomEvent('byu-login', { detail: { keepDraft: preserveDraftOnRelogin, continued: continued } }));

            var keepsTyped = preserveDraftOnRelogin && !isFormEmpty();
            preserveDraftOnRelogin = false;
            if (keepsTyped) {
                saveDraft();
                updateForm();
            } else {
                var draft = readDraft();
                fillForm(draft || {});
                hasUnsavedText = false;
                draftSavedAt = draft ? draft.savedAt : 0;
                updateDraftBar();
            }

            refreshState().catch(function (err) {
                if (err.code === 'login') handleSessionLoss();
                else {
                    document.dispatchEvent(new CustomEvent('byu-state', { detail: { part: 'recap', failed: true } }));
                    ui.showAlert(errorEl, err.message || 'Could not load the current recap.');
                }
            });
        }

        logoutBtn.addEventListener('click', function () {
            if (isBusy) return;
            if (hasUnsavedText) saveDraft();
            window.EditLock.leave();
            window.Team.leave();
            window.LoginLog.end().catch(function () {});
            store.signOut();
            preserveDraftOnRelogin = false;
            loginName.value = '';
            byId('user-name').textContent = '';
            byId('user-initial').textContent = '';
            fillForm({});
            ui.show('overview');
            showLoginView('');
        });

        /* Eye buttons: show or hide what was typed */
        var eyeButtons = loginForm.querySelectorAll('.ed-eye');

        function showSecret(button, show) {
            byId(button.dataset.shows).type = show ? 'text' : 'password';
            button.setAttribute('aria-pressed', show ? 'true' : 'false');
        }

        eyeButtons.forEach(function (button) {
            /* Keep the cursor in the field */
            button.addEventListener('mousedown', function (e) { e.preventDefault(); });
            button.addEventListener('click', function () {
                showSecret(button, button.getAttribute('aria-pressed') !== 'true');
            });
        });

        /* A tab that was open during an update of the website still runs the old scripts. */
        async function isOutdated() {
            try {
                var response = await fetch(location.pathname, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
                var page = new DOMParser().parseFromString(await response.text(), 'text/html');
                var scripts = function (doc) {
                    return Array.from(doc.querySelectorAll('script[src]'), function (s) { return s.getAttribute('src'); }).join();
                };
                return response.ok && scripts(page) !== scripts(document);
            } catch (e) {
                return false;
            }
        }

        loginForm.addEventListener('submit', function (e) {
            e.preventDefault();
            eyeButtons.forEach(function (button) { showSecret(button, false); });
            ui.showAlert(loginError, '');
            var name = loginName.value.trim().replace(/\s+/g, ' ');
            if (!name) {
                ui.showAlert(loginError, 'Please enter your name.');
                loginName.focus();
                return;
            }
            loginBtn.disabled = true;
            store.signIn(loginId.value, loginKey.value, name)
                .then(async function () {
                    /* The login survives the reload. Not if typed text is waiting in the other pages. */
                    if (!preserveDraftOnRelogin && await isOutdated()) {
                        try { sessionStorage.setItem(UPDATED, '1'); } catch (err) { /* then the log says "Came back" */ }
                        location.reload();
                        return;
                    }
                    loginId.value = '';
                    loginKey.value = '';
                    openEditor(name, false);
                })
                .catch(function (err) {
                    ui.showAlert(loginError, err.message || 'Could not log in.');
                    var code = err.code;
                    if (code === 'id' || code === 'empty-id') loginId.select();
                    if (code === 'empty-key') loginKey.focus();
                    if (code !== 'empty-id' && code !== 'empty-key') window.LoginLog.failed(name, code, loginKey.value);
                })
                .finally(function () {
                    loginBtn.disabled = false;
                });
        });

        /* Changes the website: publish, delete, restore. */
        function change(action, done, failed, trigger, options) {
            if (isBusy) return;
            setBusy(true);
            ui.showAlert(errorEl, '');
            ui.toast(statusEl, 'Saving\u2026', { busy: true });
            action().then(function (state) {
                showWebsite(state);
                /* Nothing of a published recap may slip into the next one, least of all the photo. */
                if (options && options.clearForm) fillForm({});
                if (isFormEmpty() || isOnWebsite()) dropDraft();
                updateDraftBar();
                ui.toast(statusEl, done + (state.live ? ' Visitors see the change now.' : ' It can take up to 5 minutes until visitors see the change.'),
                    options && options.undoable ? { action: { text: 'Undo', run: restorePrevious } } : null);
            }).catch(function (err) {
                if (err.code === 'login') {
                    handleSessionLoss();
                    return;
                }
                ui.toast(statusEl, '');
                if (err.fields) showFieldErrors(err.fields);
                ui.showAlert(errorEl, err.message || failed);
                if (err.code === 'conflict') refreshState().catch(function () {});
            }).finally(function () {
                setBusy(false);
                ui.keepFocus(trigger);
            });
        }

        function restorePrevious() {
            change(store.undo, 'Restored the previous recap.', 'Could not restore the previous recap.', undoBtn);
        }

        /* Buttons of a dialog: Cancel returns to the button that opened it. */
        function setupDialog(dialog, name, opener, confirmed) {
            byId(name + '-cancel').addEventListener('click', function () {
                ui.closeDialog(dialog);
                opener.focus();
            });
            byId(name + '-confirm').addEventListener('click', function () {
                ui.closeDialog(dialog);
                confirmed();
            });
        }

        recapForm.addEventListener('submit', function (e) {
            e.preventDefault();
            if (isBusy) return;
            if (photoProcessing) {
                setFieldError('photo', 'Please wait a moment until the photo is ready.');
                return;
            }
            ui.showAlert(errorEl, '');
            var errors = store.validate(getFormData()).errors;
            showFieldErrors(errors);
            if (Object.keys(errors).length) return;
            if (currentPhoto && !consent.checked) {
                ui.setFieldError(consent, fields.photo.err, 'Please confirm that everyone in this photo agreed, or remove the photo.');
                consent.focus();
                return;
            }
            ui.openDialog(publishDialog);
        });

        setupDialog(publishDialog, 'publish', publishBtn, function () {
            change(function () { return store.publish(getFormData()); }, 'Published.', 'Could not publish the recap.', publishBtn, { clearForm: true });
        });

        undoBtn.addEventListener('click', function () {
            var previous = website.previous;
            if (isBusy || !previous) return;
            byId('undo-dialog-text').textContent = 'Visitors will see \u201C' + previous.topic + '\u201D (' + ui.dayAndDate(previous.date) + ')' +
                (website.current ? ' instead of \u201C' + website.current.topic + '\u201D.' : ' again.');
            ui.openDialog(undoDialog);
        });
        setupDialog(undoDialog, 'undo', undoBtn, restorePrevious);

        deleteBtn.addEventListener('click', function () {
            if (!isBusy) ui.openDialog(deleteDialog);
        });
        setupDialog(deleteDialog, 'delete', deleteBtn, function () {
            change(store.remove, 'Deleted.', 'Could not delete the recap.', undoBtn, { undoable: true });
        });

        /* Edit the recap that is on the website */
        function editPublished() {
            if (isBusy) return;
            setBusy(true);
            ui.showAlert(errorEl, '');
            refreshState().then(function () {
                if (!website.current) {
                    ui.showAlert(errorEl, 'There is no published recap to edit.');
                    return;
                }
                fillForm(website.current);
                dropDraft();
                updateDraftBar();
                fields.topic.input.focus();
            }).catch(function (err) {
                if (err.code === 'login') handleSessionLoss();
                else ui.showAlert(errorEl, err.message || 'Could not load the current recap.');
            }).finally(function () {
                setBusy(false);
            });
        }
        loadCurrentBtn.addEventListener('click', function () {
            if (isBusy) return;
            if (isFormEmpty() || isOnWebsite()) editPublished();
            else ui.openDialog(loadDialog);
        });
        setupDialog(loadDialog, 'load', loadCurrentBtn, editPublished);

        document.addEventListener('byu-editing', function () {
            if (!editorView.hidden && hasUnsavedText) saveDraft();
            updateForm();
        });
        document.addEventListener('byu-refresh', function () {
            if (!isBusy) refreshState().catch(function (err) { if (err.code === 'login') handleSessionLoss(); });
        });

        /* After a reload the login continues, once the other pages are ready too. */
        setTimeout(function () {
            var name = store.resume(), isNew = false;
            try {
                isNew = sessionStorage.getItem(UPDATED) === '1';
                sessionStorage.removeItem(UPDATED);
            } catch (e) { /* an ordinary reload */ }
            if (name === null) showLoginView('');
            else openEditor(name, !isNew);
        }, 0);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initEditor);
    } else {
        initEditor();
    }
})();

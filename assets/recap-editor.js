/* Recap Editor controller.
 *
 * Talks exclusively to window.RecapStore and renders live preview via window.renderRecap.
 * All dynamic text uses textContent / .value / safe img.src only.
 */
(function () {
    'use strict';

    var MAX_FILE_BYTES = 25 * 1024 * 1024;
    var MAX_PHOTO_SIDE = 1400;
    var MAX_DATA_URL_CHARS = 700000;
    var ALLOWED_TYPES = /^image\/(jpeg|png|webp)$/;
    var SAFE_PHOTO_RE = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

    var fullDateFmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
    });

    function clearElement(el) {
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
    }

    function formatDateWords(dateStr) {
        if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
        var d = new Date(dateStr + 'T12:00:00Z');
        if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateStr) return '';
        return fullDateFmt.format(d);
    }

    function openDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
    }

    function closeDialog(dialog) {
        if (!dialog) return;
        if (typeof dialog.close === 'function') {
            if (dialog.open) dialog.close();
        } else {
            dialog.removeAttribute('open');
        }
    }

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
        var store = window.RecapStore;
        if (!store) return;

        var limits = store.limits || { topic: 100, passage: 80, summary: 1200, verse: 300 };

        /* Views & alerts */
        var loginView = document.getElementById('login-view');
        var loginForm = document.getElementById('login-form');
        var loginBtn = document.getElementById('login-btn');
        var loginName = document.getElementById('login-name');
        var userName = document.getElementById('user-name');
        var logNote = document.getElementById('log-note');
        var loginId = document.getElementById('login-id');
        var loginKey = document.getElementById('login-key');
        var loginError = document.getElementById('login-error');

        var editorView = document.getElementById('editor-view');
        var logoutBtn = document.getElementById('logout-btn');
        var editorStatus = document.getElementById('editor-status');
        var editorError = document.getElementById('editor-error');

        /* Form & fields */
        var recapForm = document.getElementById('recap-form');
        var loadCurrentBtn = document.getElementById('load-current');
        var publishBtn = document.getElementById('publish-btn');

        var fields = {
            date: {
                input: document.getElementById('f-date'),
                err: document.getElementById('err-date'),
                hintId: 'hint-date'
            },
            topic: {
                input: document.getElementById('f-topic'),
                err: document.getElementById('err-topic'),
                hintId: 'hint-topic',
                counter: document.getElementById('count-topic'),
                limit: limits.topic
            },
            passage: {
                input: document.getElementById('f-passage'),
                err: document.getElementById('err-passage'),
                hintId: 'hint-passage',
                counter: document.getElementById('count-passage'),
                limit: limits.passage
            },
            summary: {
                input: document.getElementById('f-summary'),
                err: document.getElementById('err-summary'),
                hintId: 'hint-summary',
                counter: document.getElementById('count-summary'),
                limit: limits.summary
            },
            verse: {
                input: document.getElementById('f-verse'),
                err: document.getElementById('err-verse'),
                hintId: 'hint-verse',
                counter: document.getElementById('count-verse'),
                limit: limits.verse
            },
            photo: {
                input: document.getElementById('f-photo'),
                err: document.getElementById('err-photo'),
                hintId: 'hint-photo'
            }
        };

        var fieldOrder = ['date', 'topic', 'passage', 'summary', 'verse', 'photo'];

        var photoThumbBox = document.getElementById('photo-thumb-box');
        var photoThumbImg = document.getElementById('photo-thumb-img');
        var photoThumbCaption = document.getElementById('photo-thumb-caption');
        var photoRemoveBtn = document.getElementById('photo-remove');

        /* "On the page now" panel */
        var liveCurrentTopic = document.getElementById('live-current-topic');
        var liveCurrentDate = document.getElementById('live-current-date');
        var livePrevItem = document.getElementById('live-prev-item');
        var livePrevTopic = document.getElementById('live-prev-topic');
        var livePrevDate = document.getElementById('live-prev-date');
        var undoWrap = document.getElementById('undo-wrap');
        var undoBtn = document.getElementById('undo-btn');
        var deleteWrap = document.getElementById('delete-wrap');
        var deleteBtn = document.getElementById('delete-btn');

        /* Preview */
        var previewContainer = document.getElementById('preview-container');

        /* Dialogs */
        var publishDialog = document.getElementById('publish-dialog');
        var publishConfirm = document.getElementById('publish-confirm');
        var publishCancel = document.getElementById('publish-cancel');

        var undoDialog = document.getElementById('undo-dialog');
        var undoDialogText = document.getElementById('undo-dialog-text');
        var undoConfirm = document.getElementById('undo-confirm');
        var undoCancel = document.getElementById('undo-cancel');

        var deleteDialog = document.getElementById('delete-dialog');
        var deleteConfirm = document.getElementById('delete-confirm');
        var deleteCancel = document.getElementById('delete-cancel');

        var loadDialog = document.getElementById('load-dialog');
        var loadConfirm = document.getElementById('load-confirm');
        var loadCancel = document.getElementById('load-cancel');

        /* State */
        var currentPhoto = '';
        var photoOpId = 0;
        var photoProcessing = false;
        var isBusy = false;
        var lastKnownState = { current: null, previous: null };
        var preserveDraftOnRelogin = false;

        function setBusy(busy) {
            isBusy = busy;
            var disabled = busy || photoProcessing;
            publishBtn.disabled = disabled;
            publishConfirm.disabled = disabled;
            undoBtn.disabled = busy;
            undoConfirm.disabled = busy;
            deleteBtn.disabled = busy;
            deleteConfirm.disabled = busy;
            loadCurrentBtn.disabled = busy;
            logoutBtn.disabled = busy;
        }

        function showLoginError(message) {
            if (!message) {
                loginError.hidden = true;
                loginError.textContent = '';
                return;
            }
            loginError.textContent = message;
            loginError.hidden = false;
        }

        function showEditorError(message) {
            if (!message) {
                editorError.hidden = true;
                editorError.textContent = '';
                return;
            }
            editorError.textContent = message;
            editorError.hidden = false;
        }

        function showEditorStatus(message, includeViewLink) {
            clearElement(editorStatus);
            if (!message) {
                editorStatus.hidden = true;
                return;
            }
            editorStatus.appendChild(document.createTextNode(message));
            if (includeViewLink) {
                editorStatus.appendChild(document.createTextNode(' '));
                var link = document.createElement('a');
                link.href = '../friday-recap/';
                link.target = '_blank';
                link.rel = 'noopener';
                link.textContent = 'View the page';
                editorStatus.appendChild(link);
            }
            editorStatus.hidden = false;
        }

        function setFieldError(name, message) {
            var f = fields[name];
            if (!f) return;
            if (message) {
                f.err.textContent = message;
                f.err.hidden = false;
                f.input.setAttribute('aria-invalid', 'true');
                f.input.setAttribute('aria-describedby', f.err.id + ' ' + f.hintId);
            } else {
                f.err.textContent = '';
                f.err.hidden = true;
                f.input.removeAttribute('aria-invalid');
                f.input.setAttribute('aria-describedby', f.hintId);
            }
        }

        function clearAllFieldErrors() {
            fieldOrder.forEach(function (name) {
                setFieldError(name, '');
            });
        }

        function applyFieldErrors(errors) {
            var firstInvalid = null;
            fieldOrder.forEach(function (name) {
                var msg = errors && errors[name] ? errors[name] : '';
                setFieldError(name, msg);
                if (msg && !firstInvalid) {
                    firstInvalid = fields[name].input;
                }
            });
            if (firstInvalid) {
                firstInvalid.focus();
            }
        }

        function updateCounter(name) {
            var f = fields[name];
            if (!f || !f.counter) return;
            var len = String(f.input.value || '').replace(/\r\n?/g, '\n').trim().length;
            f.counter.textContent = len + ' / ' + f.limit;
            var isOver = len > f.limit;
            f.counter.classList.toggle('rcp-is-over', isOver);
            if (isOver) {
                setFieldError(name, 'Please keep this under ' + f.limit + ' characters.');
            } else if (f.err.textContent.indexOf('Please keep this under') === 0) {
                setFieldError(name, '');
            }
        }

        function updateAllCounters() {
            ['topic', 'passage', 'summary', 'verse'].forEach(updateCounter);
        }

        function updatePhotoUI() {
            if (currentPhoto) {
                photoThumbImg.src = currentPhoto;
                photoThumbCaption.textContent = 'Photo ready (location data removed).';
                photoThumbBox.hidden = false;
            } else {
                photoThumbImg.removeAttribute('src');
                photoThumbBox.hidden = true;
            }
        }

        function getFormData() {
            return {
                date: fields.date.input.value,
                topic: fields.topic.input.value,
                passage: fields.passage.input.value,
                summary: fields.summary.input.value,
                verse: fields.verse.input.value,
                photo: currentPhoto
            };
        }

        function isFormEmpty() {
            return (
                !fields.topic.input.value.trim() &&
                !fields.passage.input.value.trim() &&
                !fields.summary.input.value.trim() &&
                !fields.verse.input.value.trim() &&
                !currentPhoto
            );
        }

        function updatePreview() {
            if (typeof window.renderRecap === 'function') {
                window.renderRecap(previewContainer, getFormData(), { isPreview: true });
            }
        }

        function resetFormForNewRecap() {
            photoOpId += 1;
            photoProcessing = false;
            fields.date.input.value = store.lastFriday();
            fields.topic.input.value = '';
            fields.passage.input.value = '';
            fields.summary.input.value = '';
            fields.verse.input.value = '';
            fields.photo.input.value = '';
            currentPhoto = '';
            clearAllFieldErrors();
            updateAllCounters();
            updatePhotoUI();
            setBusy(isBusy);
            updatePreview();
        }

        function populateFormFromRecap(recap) {
            if (!recap) return;
            photoOpId += 1;
            photoProcessing = false;
            fields.date.input.value = recap.date || store.lastFriday();
            fields.topic.input.value = recap.topic || '';
            fields.passage.input.value = recap.passage || '';
            fields.summary.input.value = recap.summary || '';
            fields.verse.input.value = recap.verse || '';
            fields.photo.input.value = '';
            currentPhoto = typeof recap.photo === 'string' && SAFE_PHOTO_RE.test(recap.photo) ? recap.photo : '';
            clearAllFieldErrors();
            updateAllCounters();
            updatePhotoUI();
            setBusy(isBusy);
            updatePreview();
        }

        function renderLivePanel(state) {
            lastKnownState = state || { current: null, previous: null };
            var cur = lastKnownState.current;
            var prev = lastKnownState.previous;

            if (cur && (cur.topic || cur.date)) {
                liveCurrentTopic.textContent = cur.topic || 'Untitled recap';
                liveCurrentDate.textContent = formatDateWords(cur.date) || cur.date || '';
                loadCurrentBtn.hidden = false;
                deleteWrap.hidden = false;
            } else {
                liveCurrentTopic.textContent = 'No recap published yet.';
                liveCurrentDate.textContent = '';
                loadCurrentBtn.hidden = true;
                deleteWrap.hidden = true;
            }

            if (prev && (prev.topic || prev.date)) {
                livePrevTopic.textContent = prev.topic || 'Untitled recap';
                livePrevDate.textContent = formatDateWords(prev.date) || prev.date || '';
                livePrevItem.hidden = false;
                undoWrap.hidden = false;
                undoBtn.hidden = false;
            } else {
                livePrevTopic.textContent = '';
                livePrevDate.textContent = '';
                livePrevItem.hidden = true;
                undoWrap.hidden = true;
                undoBtn.hidden = true;
            }
        }

        function showLoginView(message) {
            editorView.hidden = true;
            loginView.hidden = false;
            showLoginError(message || '');
        }

        function handleSessionLoss() {
            preserveDraftOnRelogin = true;
            window.LoginLog.lost();
            closeDialog(publishDialog);
            closeDialog(undoDialog);
            closeDialog(deleteDialog);
            closeDialog(loadDialog);
            showEditorError('');
            showEditorStatus('');
            showLoginView('Your key no longer works. Please log in again; what you typed is still here.');
            (loginName.value.trim() ? loginId : loginName).focus();
        }

        /* The calendar part noticed that the key stopped working. */
        document.addEventListener('byu-login-lost', handleSessionLoss);

        function visibleNote(state) {
            return state.live
                ? 'Visitors see the change now.'
                : 'It can take up to 5 minutes until visitors see the change.';
        }

        function isSessionError(err) {
            return Boolean(err && err.code === 'login');
        }

        function refreshState() {
            return store.getState().then(function (state) {
                renderLivePanel(state);
                return state;
            });
        }

        function openEditor(name, continued) {
            userName.textContent = name;
            logNote.hidden = true;
            window.LoginLog.start(name, continued).catch(function () { logNote.hidden = false; });
            enterEditor();
        }

        /* Logging out in one tab logs out the others; what was typed there is kept. */
        function followLogout() {
            if (editorView.hidden || !store.endedElsewhere()) return;
            window.LoginLog.end().catch(function () {});
            store.signOut();
            preserveDraftOnRelogin = true;
            [publishDialog, undoDialog, deleteDialog, loadDialog].forEach(closeDialog);
            showEditorError('');
            showEditorStatus('');
            showLoginView('You logged out in another tab. What you typed here is still here after you log in again.');
        }
        window.addEventListener('storage', followLogout);
        window.addEventListener('pageshow', followLogout);

        function enterEditor() {
            showLoginError('');
            showEditorError('');
            loginView.hidden = true;
            editorView.hidden = false;
            document.dispatchEvent(new CustomEvent('byu-login', { detail: { keepDraft: preserveDraftOnRelogin } }));

            if (preserveDraftOnRelogin) {
                preserveDraftOnRelogin = false;
                updateAllCounters();
                updatePhotoUI();
                updatePreview();
            } else {
                showEditorStatus('');
                resetFormForNewRecap();
            }

            refreshState().catch(function (err) {
                if (isSessionError(err)) {
                    handleSessionLoss();
                    return;
                }
                showEditorError(err && err.message ? err.message : 'Could not load the current recap.');
            });
        }

        /* Eye buttons: show or hide what was typed */
        var eyeButtons = loginForm.querySelectorAll('.rcp-eye');

        function showSecret(button, show) {
            document.getElementById(button.dataset.shows).type = show ? 'text' : 'password';
            button.setAttribute('aria-pressed', show ? 'true' : 'false');
        }

        function hideSecrets() {
            eyeButtons.forEach(function (button) { showSecret(button, false); });
        }

        eyeButtons.forEach(function (button) {
            /* Keep the cursor in the field */
            button.addEventListener('mousedown', function (e) { e.preventDefault(); });
            button.addEventListener('click', function () {
                showSecret(button, button.getAttribute('aria-pressed') !== 'true');
            });
        });

        /* Login form submit */
        loginForm.addEventListener('submit', function (e) {
            e.preventDefault();
            hideSecrets();
            showLoginError('');
            var name = loginName.value.trim().replace(/\s+/g, ' ');
            if (!name) {
                showLoginError('Please enter your name.');
                loginName.focus();
                return;
            }
            loginBtn.disabled = true;
            store.signIn(loginId.value, loginKey.value, name)
                .then(function () {
                    loginId.value = '';
                    loginKey.value = '';
                    openEditor(name, false);
                })
                .catch(function (err) {
                    showLoginError(err && err.message ? err.message : 'Could not log in.');
                    var code = err && err.code;
                    if (code === 'id' || code === 'empty-id') loginId.select();
                    if (code === 'empty-key') loginKey.focus();
                    if (code !== 'empty-id' && code !== 'empty-key') window.LoginLog.failed(name, code, loginKey.value);
                })
                .finally(function () {
                    loginBtn.disabled = false;
                });
        });

        /* Logout */
        logoutBtn.addEventListener('click', function () {
            if (isBusy) return;
            setBusy(true);
            window.LoginLog.end().catch(function () {});
            store.signOut()
                .then(function () {
                    preserveDraftOnRelogin = false;
                    loginName.value = '';
                    userName.textContent = '';
                    resetFormForNewRecap();
                    showEditorError('');
                    showEditorStatus('');
                    showLoginView('');
                })
                .catch(function (err) {
                    showEditorError(err && err.message ? err.message : 'Could not log out.');
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Live input updates */
        ['topic', 'passage', 'summary', 'verse'].forEach(function (name) {
            fields[name].input.addEventListener('input', function () {
                if (fields[name].err.textContent && fields[name].err.textContent.indexOf('Please keep this under') !== 0) {
                    setFieldError(name, '');
                }
                updateCounter(name);
                updatePreview();
            });
        });

        fields.date.input.addEventListener('input', function () {
            setFieldError('date', '');
            updatePreview();
        });
        fields.date.input.addEventListener('change', function () {
            setFieldError('date', '');
            updatePreview();
        });

        /* Photo upload & compression with stale-decode guard */
        fields.photo.input.addEventListener('change', function () {
            var file = fields.photo.input.files && fields.photo.input.files[0];
            if (!file) return;

            photoOpId += 1;
            var myOp = photoOpId;
            setFieldError('photo', '');

            if (file.size > MAX_FILE_BYTES) {
                fields.photo.input.value = '';
                setFieldError('photo', 'This photo is larger than 25 MB. Please choose a smaller image.');
                return;
            }

            if (file.type && !ALLOWED_TYPES.test(file.type)) {
                fields.photo.input.value = '';
                setFieldError('photo', 'Please choose a JPEG, PNG or WebP image.');
                return;
            }

            photoProcessing = true;
            setBusy(isBusy);
            photoThumbCaption.textContent = 'Preparing photo\u2026';

            processPhotoFile(file)
                .then(function (dataUrl) {
                    if (myOp !== photoOpId) return;
                    photoProcessing = false;
                    currentPhoto = dataUrl;
                    setFieldError('photo', '');
                    updatePhotoUI();
                    updatePreview();
                    setBusy(isBusy);
                })
                .catch(function () {
                    if (myOp !== photoOpId) return;
                    photoProcessing = false;
                    fields.photo.input.value = '';
                    setFieldError('photo', 'This photo could not be read. Please choose a different JPEG, PNG or WebP image.');
                    updatePhotoUI();
                    setBusy(isBusy);
                });
        });

        photoRemoveBtn.addEventListener('click', function () {
            photoOpId += 1;
            photoProcessing = false;
            currentPhoto = '';
            fields.photo.input.value = '';
            setFieldError('photo', '');
            updatePhotoUI();
            updatePreview();
            setBusy(isBusy);
            fields.photo.input.focus();
        });

        /* Load current recap into form */
        function loadCurrentRecapIntoForm() {
            if (isBusy) return;
            setBusy(true);
            showEditorError('');
            store.getState()
                .then(function (state) {
                    renderLivePanel(state);
                    if (state && state.current) {
                        populateFormFromRecap(state.current);
                        showEditorStatus('Loaded the current recap into the form.', false);
                        fields.topic.input.focus();
                    } else {
                        showEditorError('There is no published recap to edit yet.');
                    }
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    showEditorError(err && err.message ? err.message : 'Could not load the current recap.');
                })
                .finally(function () {
                    setBusy(false);
                });
        }

        loadCurrentBtn.addEventListener('click', function () {
            if (isBusy) return;
            if (isFormEmpty()) {
                loadCurrentRecapIntoForm();
            } else {
                openDialog(loadDialog);
            }
        });

        loadCancel.addEventListener('click', function () {
            closeDialog(loadDialog);
            loadCurrentBtn.focus();
        });

        loadConfirm.addEventListener('click', function () {
            closeDialog(loadDialog);
            loadCurrentRecapIntoForm();
        });

        /* Form submit -> validate -> open publish confirmation dialog */
        recapForm.addEventListener('submit', function (e) {
            e.preventDefault();
            if (isBusy) return;

            if (photoProcessing) {
                setFieldError('photo', 'Please wait a moment while the photo finishes preparing.');
                fields.photo.input.focus();
                return;
            }

            showEditorError('');
            var checked = store.validate(getFormData());
            if (Object.keys(checked.errors).length > 0) {
                applyFieldErrors(checked.errors);
                return;
            }

            clearAllFieldErrors();
            openDialog(publishDialog);
        });

        publishCancel.addEventListener('click', function () {
            closeDialog(publishDialog);
            publishBtn.focus();
        });

        publishConfirm.addEventListener('click', function () {
            if (isBusy) return;
            closeDialog(publishDialog);
            setBusy(true);
            showEditorError('');
            showEditorStatus('Saving\u2026');

            store.publish(getFormData())
                .then(function (state) {
                    renderLivePanel(state);
                    showEditorStatus('Published. ' + visibleNote(state), true);
                    editorStatus.focus();
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    if (err && err.fields) {
                        applyFieldErrors(err.fields);
                    }
                    showEditorStatus('');
                    showEditorError(err && err.message ? err.message : 'Could not publish the recap.');
                    if (err && err.code === 'conflict') refreshState().catch(function () {});
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Undo previous recap */
        undoBtn.addEventListener('click', function () {
            if (isBusy || !lastKnownState.previous) return;
            var prev = lastKnownState.previous;
            var label = prev.topic ? '\u201C' + prev.topic + '\u201D' : 'the previous recap';
            var dateText = formatDateWords(prev.date);
            undoDialogText.textContent = dateText
                ? 'This will replace the current recap with ' + label + ' (' + dateText + ').'
                : 'This will replace the current recap with ' + label + '.';
            openDialog(undoDialog);
        });

        undoCancel.addEventListener('click', function () {
            closeDialog(undoDialog);
            undoBtn.focus();
        });

        undoConfirm.addEventListener('click', function () {
            if (isBusy) return;
            closeDialog(undoDialog);
            setBusy(true);
            showEditorError('');
            showEditorStatus('Saving\u2026');

            store.undo()
                .then(function (state) {
                    renderLivePanel(state);
                    showEditorStatus('Restored the previous recap. ' + visibleNote(state), true);
                    editorStatus.focus();
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    showEditorStatus('');
                    showEditorError(err && err.message ? err.message : 'Could not restore the previous recap.');
                    if (err && err.code === 'conflict') refreshState().catch(function () {});
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Delete the published recap */
        deleteBtn.addEventListener('click', function () {
            if (isBusy) return;
            openDialog(deleteDialog);
        });

        deleteCancel.addEventListener('click', function () {
            closeDialog(deleteDialog);
            deleteBtn.focus();
        });

        deleteConfirm.addEventListener('click', function () {
            if (isBusy) return;
            closeDialog(deleteDialog);
            setBusy(true);
            showEditorError('');
            showEditorStatus('Saving\u2026');

            store.remove()
                .then(function (state) {
                    renderLivePanel(state);
                    showEditorStatus('Deleted. ' + visibleNote(state), true);
                    editorStatus.focus();
                })
                .catch(function (err) {
                    if (isSessionError(err)) {
                        handleSessionLoss();
                        return;
                    }
                    showEditorStatus('');
                    showEditorError(err && err.message ? err.message : 'Could not delete the recap.');
                    if (err && err.code === 'conflict') refreshState().catch(function () {});
                })
                .finally(function () {
                    setBusy(false);
                });
        });

        /* Allow clicking the dialog backdrop to close */
        [publishDialog, undoDialog, deleteDialog, loadDialog].forEach(function (dlg) {
            dlg.addEventListener('click', function (e) {
                if (e.target === dlg) {
                    closeDialog(dlg);
                }
            });
        });

        /* A remembered login continues once the calendar part is ready too. */
        setTimeout(function () {
            var name = store.resume();
            if (name === null) showLoginView('');
            else openEditor(name, true);
        }, 0);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initEditor);
    } else {
        initEditor();
    }
})();

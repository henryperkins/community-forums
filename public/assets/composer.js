// RetroBoards shared composer — progressive enhancement (P3-02/P3-03/P3-04).
// Everything here is optional: the server-rendered <textarea> posts fine without
// it. When present it adds a Markdown toolbar, a live server-rendered preview,
// a character counter, image paste/drag-drop upload, and local draft autosave.
(function () {
    'use strict';
    if (!window.fetch) { return; }

    // Composing preferences (P3-01) are stamped on <body> by the layout for
    // signed-in users. Defaults match the schema: enter-to-send, preview, and
    // smart lists on.
    function composingPrefs() {
        var b = document.body;
        return {
            enterToSend: b.getAttribute('data-enter-to-send') === '1',
            showPreview: b.getAttribute('data-show-preview') !== '0',
            smartLists: b.getAttribute('data-smart-lists') !== '0'
        };
    }
    function draftsEnabled() {
        return document.body.getAttribute('data-drafts') !== '0';
    }
    function serverDraftsEnabled() {
        return draftsEnabled()
            && document.body.getAttribute('data-server-drafts') === '1'
            && document.body.getAttribute('data-user');
    }

    function tokenField(form) {
        var t = form.querySelector('input[name="_token"]');
        return t ? t.value : '';
    }

    function shellPart(form, selector) {
        return form.querySelector(selector);
    }

    function addCleanup(form, cleanup) {
        if (!form._rbComposerCleanups) { form._rbComposerCleanups = []; }
        form._rbComposerCleanups.push(cleanup);
    }

    function listenWithCleanup(form, target, type, listener, options) {
        target.addEventListener(type, listener, options);
        addCleanup(form, function () { target.removeEventListener(type, listener, options); });
    }

    function trackComposerRequest(form, request) {
        if (!form._rbComposerRequests) { form._rbComposerRequests = []; }
        form._rbComposerRequests.push(request);
    }

    function untrackComposerRequest(form, request) {
        var requests = form._rbComposerRequests || [];
        var index = requests.indexOf(request);
        if (index !== -1) { requests.splice(index, 1); }
    }

    function composerFetch(form, input, options) {
        if (form._rbComposerDestroyed) { return Promise.reject(new Error('Composer destroyed.')); }
        var controller = typeof window.AbortController === 'function' ? new AbortController() : null;
        var fetchOptions = options || {};
        if (controller) {
            var copied = {};
            Object.keys(fetchOptions).forEach(function (key) { copied[key] = fetchOptions[key]; });
            copied.signal = controller.signal;
            fetchOptions = copied;
            trackComposerRequest(form, controller);
        }
        return fetch(input, fetchOptions).then(function (response) {
            if (controller) { untrackComposerRequest(form, controller); }
            return response;
        }, function (error) {
            if (controller) { untrackComposerRequest(form, controller); }
            throw error;
        });
    }

    function formsWithin(root) {
        var forms = [];
        if (root && root.matches && root.matches('form.composer')) { forms.push(root); }
        if (root && root.querySelectorAll) {
            root.querySelectorAll('form.composer').forEach(function (form) { forms.push(form); });
        }
        return forms;
    }

    function destroyForm(form) {
        if (!form || form._rbComposerDestroyed || !form.querySelector('.composer-input')) { return; }
        form._rbComposerDestroyed = true;
        var requests = (form._rbComposerRequests || []).slice();
        form._rbComposerRequests = [];
        requests.forEach(function (request) {
            try { if (request && typeof request.abort === 'function') { request.abort(); } } catch (e) {}
        });
        var cleanups = (form._rbComposerCleanups || []).slice().reverse();
        form._rbComposerCleanups = [];
        cleanups.forEach(function (cleanup) {
            try { cleanup(); } catch (e) {}
        });
        var active = form._rbComposerAdapter;
        var fallback = form._rbComposerFallbackAdapter;
        try { if (active && typeof active.destroy === 'function') { active.destroy(); } } catch (e) {}
        try {
            if (fallback && fallback !== active && typeof fallback.destroy === 'function') { fallback.destroy(); }
        } catch (e) {}
        form._rbPreviewController = null;
        form._rbSubmitController = null;
        form._rbExpansion = null;
        form._rbComposerEnhance = null;
    }

    function destroyWithin(root) {
        formsWithin(root).forEach(destroyForm);
    }

    function storageRead(key) {
        try { return window.localStorage.getItem(key); } catch (e) { return null; }
    }

    function storageWrite(key, value) {
        try { window.localStorage.setItem(key, value); } catch (e) {}
    }

    function TextareaComposerAdapter(form, ta) {
        this.form = form;
        this.ta = ta;
        this.changeHandlers = [];
        var self = this;
        this.inputHandler = function () {
            self.changeHandlers.forEach(function (cb) { cb(self.getMarkdown()); });
        };
        ta.addEventListener('input', this.inputHandler);
    }
    TextareaComposerAdapter.prototype.getMarkdown = function () { return this.ta.value; };
    TextareaComposerAdapter.prototype.setMarkdown = function (markdown) {
        this.ta.value = markdown || '';
        this.ta.dispatchEvent(new Event('input', { bubbles: true }));
    };
    TextareaComposerAdapter.prototype.insertMarkdown = function (markdown) {
        this.replaceSelection(markdown);
    };
    TextareaComposerAdapter.prototype.replaceSelection = function (markdown) {
        var ta = this.ta;
        var s = ta.selectionStart || 0;
        var e = ta.selectionEnd || s;
        ta.value = ta.value.slice(0, s) + markdown + ta.value.slice(e);
        ta.selectionStart = ta.selectionEnd = s + markdown.length;
        ta.focus();
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    };
    TextareaComposerAdapter.prototype.rememberSelection = function () {
        return { start: this.ta.selectionStart || 0, end: this.ta.selectionEnd || 0 };
    };
    TextareaComposerAdapter.prototype.replaceRememberedSelection = function (mark, markdown) {
        this.ta.selectionStart = mark.start;
        this.ta.selectionEnd = mark.end;
        this.replaceSelection(markdown);
    };
    TextareaComposerAdapter.prototype.replacePendingUpload = function (token, markdown, options) {
        if (this.form._rbComposerDestroyed || (options && options.signal && options.signal.aborted)) { return Promise.resolve(false); }
        var tokenImage = composerImageReferences(token)[0];
        var src = tokenImage ? tokenImage.src : token;
        var ref = composerImageReferences(this.ta.value).find(function (item) { return item.src === src; });
        if (!ref) { return Promise.resolve(false); }
        this.ta.value = this.ta.value.slice(0, ref.index) + markdown + this.ta.value.slice(ref.index + ref.markdown.length);
        this.ta.dispatchEvent(new Event('input', { bubbles: true }));
        return Promise.resolve(true);
    };
    TextareaComposerAdapter.prototype.focus = function () { this.ta.focus(); };
    TextareaComposerAdapter.prototype.onChange = function (callback) { this.changeHandlers.push(callback); };
    TextareaComposerAdapter.prototype.setDisabled = function (disabled) { this.ta.disabled = !!disabled; };
    TextareaComposerAdapter.prototype.enterShouldSubmit = function () { return textareaEnterShouldSubmit(this.ta); };
    TextareaComposerAdapter.prototype.isSourceMode = function () { return true; };
    TextareaComposerAdapter.prototype.referenceState = function () { return referenceState(this.ta); };
    TextareaComposerAdapter.prototype.replaceReferenceSelection = function (state, item) {
        var markdown = item.markdown || item.token || item.label || '';
        if (state.trigger === '@' && !/^[\s.,;:!?)\]*_~|]/.test(this.ta.value.slice(state.end))) { markdown += ' '; }
        replaceRange(this.ta, state.start, state.end, markdown);
    };
    TextareaComposerAdapter.prototype.destroy = function () {
        this.ta.removeEventListener('input', this.inputHandler);
        this.changeHandlers = [];
    };

    var wysiwygFactory = null;
    var wysiwygResolved = false;
    var wysiwygLoading = false;

    function registerWysiwygAdapter(factory) {
        // All optional loading paths settle once. Controls keep the adapter
        // they were wired against, including after a failed editor import.
        if (wysiwygResolved) { return; }
        wysiwygFactory = typeof factory === 'function' ? factory : null;
        wysiwygResolved = true;
        enhanceWithin(document);
    }

    function loadWysiwygAdapter() {
        if (wysiwygLoading || wysiwygResolved) { return; }
        wysiwygLoading = true;
        var source = document.body.getAttribute('data-wysiwyg-src');
        if (!source) { registerWysiwygAdapter(null); return; }
        // The core owns both imports so a missing entry, rejected dependency,
        // or evaluation error all initialize the normal textarea controls.
        import(/* @vite-ignore */ source).then(function (module) {
            return module.loadWysiwygAdapter();
        }).then(registerWysiwygAdapter, function () {
            registerWysiwygAdapter(null);
        });
    }

    function enhanceWithin(root) {
        var prefs = composingPrefs();
        formsWithin(root).forEach(function (form) { enhance(form, prefs); });
    }

    window.RetroBoardsComposer = {
        registerWysiwygAdapter: registerWysiwygAdapter,
        enhanceWithin: enhanceWithin,
        destroyWithin: destroyWithin
    };

    function shouldUseWysiwyg(form) {
        return document.body.getAttribute('data-wysiwyg-composer') === '1'
            && wysiwygFactory
            && !form.hasAttribute('data-no-wysiwyg');
    }

    function maybeUpgradeWysiwyg(form, ta, fallback) {
        if (!shouldUseWysiwyg(form) || form._rbWysiwygAdapter || form._rbWysiwygAttempted) {
            return form._rbComposerAdapter || fallback;
        }
        form._rbWysiwygAttempted = true;
        try {
            var rich = wysiwygFactory(form, ta, fallback);
            if (rich) {
                form._rbWysiwygAdapter = rich;
                form._rbComposerAdapter = rich;
                if (form._rbPreviewController) { form._rbPreviewController.reconcile(rich); }
                if (form._rbSubmitController) { form._rbSubmitController.attach(rich); }
                return rich;
            }
        } catch (e) {}
        return form._rbComposerAdapter || fallback;
    }

    // ---- Markdown toolbar -------------------------------------------------
    function wrapSelection(ta, before, after) {
        var s = ta.selectionStart, e = ta.selectionEnd;
        var sel = ta.value.slice(s, e) || '';
        ta.value = ta.value.slice(0, s) + before + sel + after + ta.value.slice(e);
        ta.focus();
        ta.selectionStart = s + before.length;
        ta.selectionEnd = s + before.length + sel.length;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    var ACTION_ORDER = [
        'bold', 'italic', 'strike', 'code', 'quote', 'h2',
        'list', 'orderedList', 'codeblock', 'spoiler', 'link'
    ];
    var ACTIONS = {
        bold: { label: 'Bold', icon: 'text-bold', before: '**', after: '**', shortcut: 'b', active: 'inline' },
        italic: { label: 'Italic', icon: 'text-italic', before: '*', after: '*', shortcut: 'i', active: 'inline' },
        strike: { label: 'Strike', icon: 'text-strikethrough', before: '~~', after: '~~', active: 'inline' },
        code: { label: 'Inline code', icon: 'code', before: '`', after: '`', shortcut: 'e', active: 'inline' },
        quote: { label: 'Quote', icon: 'quote', before: '\n> ', after: '', prefix: '> ', active: 'line' },
        h2: { label: 'Heading', icon: 'heading', before: '\n## ', after: '', prefix: '## ', active: 'line' },
        list: { label: 'Bullet list', icon: 'list-bullet', before: '\n- ', after: '', prefix: '- ', active: 'line' },
        orderedList: { label: 'Numbered list', icon: 'list-numbered', before: '\n1. ', after: '', prefix: '1. ', active: 'ordered-line' },
        codeblock: { label: 'Code block', icon: 'code-block', before: '\n```\n', after: '\n```\n', active: 'fence' },
        spoiler: { label: 'Spoiler', icon: 'spoiler', before: '||', after: '||', active: 'inline' },
        link: { label: 'Link', icon: 'link', before: '[', after: '](https://)', shortcut: 'k', active: 'inline' }
    };
    var GROUP_BREAKS = { code: true, spoiler: true };
    var ESSENTIAL_ACTIONS = { bold: true, italic: true, list: true, link: true };
    // The toolbar is built here, so it carries its own copy of the Fluent
    // artwork (ADR 0060): resources/icons/icons.json lists the names under
    // "scripts", and `composer build:icons` writes them between these lines.
    // BEGIN GENERATED ICONS (bin/build-icons.php; edit resources/icons/, not this block)
    var ICONS = {
        'text-bold': {16: [['M4 3.1C4 2.5 4.5 2 5.1 2h3c2.1 0 3.4 1.4 3.4 3.4 0 .9-.3 2-.7 2.6.8.6 1.4 1.2 1.4 2.5 0 2.7-2.1 3.5-3.6 3.5H5.1c-.6 0-1.1-.5-1.1-1.1zM6 9v3h2.4c.7 0 1.5-.5 1.5-1.5S9.1 9 8.4 9zm0-2h2.2c.9 0 1.5-.7 1.5-1.5S9.1 4 8.3 4H6z']], 20: [['M5.5 4.25C5.5 3.56 6.06 3 6.75 3h3.5a4 4 0 0 1 3.17 6.44c.9.7 1.58 1.8 1.58 3.31A4.23 4.23 0 0 1 10.75 17h-4c-.69 0-1.25-.56-1.25-1.25zM8 11v3.5h2.75c.81 0 1.75-.62 1.75-1.75S11.56 11 10.75 11zm0-2.5h2.25a1.5 1.5 0 1 0 0-3H8z']]},
        'text-italic': {16: [['M13 2H7a.5.5 0 0 0 0 1h2.47L5.66 13H3a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1H6.73l3.81-10H13a.5.5 0 0 0 0-1']], 20: [['M16 3a.5.5 0 0 1 0 1h-3.16L8.23 16h3.27a.5.5 0 0 1 0 1H4a.5.5 0 0 1 0-1h3.16l4.61-12H8.5a.5.5 0 0 1 0-1z']]},
        'text-strikethrough': {16: [['M5 5.1q.01-.84.84-1.46C6.39 3.25 7.19 3 8.1 3c1.3 0 2.38.56 2.76 1.24a.5.5 0 0 0 .88-.48C11.12 2.64 9.6 2 8.1 2c-1.09 0-2.1.3-2.84.83A2.8 2.8 0 0 0 4 5.1c0 .72.3 1.37.79 1.9H6.5C5.55 6.6 5 5.83 5 5.1M13.5 8a.5.5 0 0 1 0 1h-2.34c.52.5.84 1.15.84 1.9 0 .9-.51 1.69-1.26 2.23C10 13.67 9 14 7.9 14c-1.62 0-3-.65-3.72-1.72a.5.5 0 0 1 .84-.56C5.5 12.45 6.52 13 7.9 13c.9 0 1.7-.27 2.25-.68.56-.4.85-.92.85-1.42 0-.78-.63-1.53-1.78-1.9H2.5a.5.5 0 0 1 0-1z']], 20: [['M6.53 4.03A6 6 0 0 1 10 3a6.2 6.2 0 0 1 4.9 2.2.5.5 0 0 1-.8.6A5.2 5.2 0 0 0 10 4c-1.15 0-2.18.35-2.9.85C6.36 5.35 6 5.98 6 6.5c0 .9.43 1.48 1.17 1.93q.54.32 1.25.57H6.23A3 3 0 0 1 5 6.5c0-.98.64-1.86 1.53-2.47M16.5 10a.5.5 0 0 1 0 1h-2.73A3 3 0 0 1 15 13.5c0 1.23-.72 2.12-1.68 2.68-.94.56-2.16.82-3.32.82a7 7 0 0 1-2.9-.48 4.6 4.6 0 0 1-2.02-1.74.5.5 0 0 1 .84-.56c.45.68.96 1.11 1.58 1.38.64.28 1.44.4 2.5.4 1.03 0 2.06-.24 2.82-.68.74-.44 1.18-1.05 1.18-1.82 0-.9-.43-1.48-1.17-1.93q-.54-.32-1.25-.57H3.5a.5.5 0 0 1 0-1z']]},
        'code': {16: [['M9.8 3.04c.26.12.37.41.26.66l-4 9a.5.5 0 0 1-.92-.4l4-9a.5.5 0 0 1 .66-.26M4.33 5.38c.2.18.23.5.04.7L2.67 8l1.7 1.92a.5.5 0 1 1-.74.66l-2-2.25a.5.5 0 0 1 0-.66l2-2.25a.5.5 0 0 1 .7-.04m7.34 0a.5.5 0 0 1 .7.04l2 2.25a.5.5 0 0 1 0 .66l-2 2.25a.5.5 0 1 1-.74-.66L13.33 8l-1.7-1.92a.5.5 0 0 1 .04-.7']], 20: [['M12.97 3.68a.5.5 0 0 0-.94-.36l-5 13a.5.5 0 1 0 .94.36zM5.83 6.12c.2.18.23.5.05.7L3.16 10l2.72 3.17a.5.5 0 0 1-.76.66l-3-3.5a.5.5 0 0 1 0-.66l3-3.5a.5.5 0 0 1 .7-.05m8.34 8.26a.5.5 0 0 1-.05-.7l2.72-3.18-2.72-3.17a.5.5 0 1 1 .76-.66l3 3.5a.5.5 0 0 1 0 .66l-3 3.5a.5.5 0 0 1-.7.05']]},
        'quote': {16: [['M11 4a1 1 0 1 1 0 2 1 1 0 0 1 0-2m.89 2.8a7.3 7.3 0 0 1-2.24 4.35.5.5 0 0 0 .7.7C12.47 9.73 13 7.6 13 5a2 2 0 1 0-1.11 1.8M5 4a1 1 0 1 1 0 2 1 1 0 0 1 0-2m.89 2.8a7.3 7.3 0 0 1-2.24 4.35.5.5 0 0 0 .7.7C6.47 9.73 7 7.6 7 5a2 2 0 1 0-1.11 1.8']], 20: [['M7.83 8.62a9 9 0 0 1-.96 2.76 12 12 0 0 1-2.22 2.77.5.5 0 0 0 .7.7h.02c.74-.75 1.66-1.67 2.38-2.98A11 11 0 0 0 9 6.5a2.5 2.5 0 1 0-1.17 2.12M8 6.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m6.83 2.12a9 9 0 0 1-.96 2.76 12 12 0 0 1-2.22 2.77.5.5 0 0 0 .7.7h.02c.74-.75 1.66-1.67 2.38-2.98A11 11 0 0 0 16 6.5a2.5 2.5 0 1 0-1.17 2.12M13.5 8a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3']]},
        'heading': {20: [['M9.5 4c.28 0 .5.22.5.5v11a.5.5 0 0 1-1 0V10H3v5.5a.5.5 0 0 1-1 0v-11a.5.5 0 0 1 1 0V9h6V4.5c0-.28.22-.5.5-.5m5-.5A3.5 3.5 0 0 1 18 7c0 1.04-.45 1.84-1.07 2.51-.6.65-1.4 1.22-2.13 1.77-1.38 1.03-2.57 2.05-2.77 3.72h5.47a.5.5 0 0 1 0 1h-6a.5.5 0 0 1-.5-.5c0-2.52 1.7-3.9 3.2-5.03.77-.57 1.47-1.07 2-1.64.5-.55.8-1.12.8-1.83a2.5 2.5 0 0 0-4.97-.42l-.02.1a.5.5 0 0 1-.96-.26l.06-.3A3.5 3.5 0 0 1 14.5 3.5']]},
        'list-bullet': {16: [['M2 4.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2M2 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2m1 3.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0M5.5 3a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1zM5 8c0-.28.22-.5.5-.5h9a.5.5 0 0 1 0 1h-9A.5.5 0 0 1 5 8m.5 4a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1z']], 20: [['M3 5.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2m3-1c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m0 5c0-.28.22-.5.5-.5h11a.5.5 0 0 1 0 1h-11a.5.5 0 0 1-.5-.5m.5 4.5a.5.5 0 0 0 0 1h11a.5.5 0 0 0 0-1zm-2.5.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0m-1-4a1 1 0 1 0 0-2 1 1 0 0 0 0 2']]},
        'list-numbered': {16: [['M3.68 1.01c.2.04.33.21.33.4v3.3c0 .22-.19.4-.42.4a.4.4 0 0 1-.43-.4V2.58q-.27.24-.67.44a.44.44 0 0 1-.57-.19.4.4 0 0 1 .2-.55A2.5 2.5 0 0 0 3.2 1.23c.1-.17.29-.26.48-.22M2.15 7.06a.4.4 0 0 1 0-.59h.01l.11-.1.28-.17c.24-.13.6-.26 1.03-.26h.01c.32 0 .67.09.95.29q.46.31.48.95c0 .45-.2.76-.48.99-.22.17-.5.3-.72.4l-.1.06q-.4.17-.61.39a1 1 0 0 0-.15.22H4.6c.23 0 .42.18.42.4s-.19.42-.42.42H2.46a.4.4 0 0 1-.43-.41q.02-.76.44-1.19c.26-.27.6-.44.87-.57l.12-.06q.34-.15.53-.3.18-.13.18-.35-.01-.21-.14-.3a1 1 0 0 0-.45-.12 1.3 1.3 0 0 0-.82.3.44.44 0 0 1-.6 0m.94 5.88c0-.23.2-.41.43-.41.3 0 .46-.08.54-.15a.3.3 0 0 0 .1-.25c0-.16-.15-.42-.64-.42-.35 0-.53.08-.62.13l-.07.07v-.02.02a.44.44 0 0 1-.57.16.4.4 0 0 1-.19-.55l.01-.02.09-.12q.09-.11.26-.22.35-.26 1.1-.28c.87 0 1.47.56 1.5 1.22q.01.46-.35.84c.24.23.36.54.34.84C5 14.44 4.4 15 3.52 15q-.74-.02-1.1-.28a1 1 0 0 1-.34-.34v-.01h-.01a.4.4 0 0 1 .2-.56c.2-.1.44-.03.55.16l.08.07c.09.05.27.14.62.14.49 0 .64-.27.65-.43a.3.3 0 0 0-.11-.25c-.08-.07-.25-.15-.54-.15a.4.4 0 0 1-.43-.4M7.5 3a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1zm0 4a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1zm0 4a.5.5 0 0 0 0 1h6a.5.5 0 0 0 0-1z']], 20: [['M5 1.5a.5.5 0 0 0-.39-.49.5.5 0 0 0-.56.27l-.07.12-.25.35c-.22.28-.54.6-.95.8a.5.5 0 1 0 .44.9q.45-.23.78-.53V5.5a.5.5 0 0 0 1 0zM2.65 7.65a.5.5 0 0 0 .7.7l.05-.04.2-.12C3.76 8.09 4 8 4.3 8q.35 0 .53.15.15.1.16.35a.5.5 0 0 1-.21.44q-.22.17-.62.35l-.14.08c-.32.15-.7.36-1 .7q-.51.51-.53 1.43c0 .28.22.5.5.5h2.5a.5.5 0 0 0 0-1H3.59q.06-.16.17-.27a2.4 2.4 0 0 1 .83-.53c.27-.13.59-.29.84-.5.33-.27.57-.65.57-1.2 0-.5-.22-.9-.57-1.15A2 2 0 0 0 4.33 7h-.01a2.5 2.5 0 0 0-1.66.63zm.01-.02-.01.02s.1-.1.01-.02M4.25 15a.5.5 0 1 0 0 1c.34 0 .53.1.63.18q.14.14.13.3c-.01.2-.19.52-.76.52-.41 0-.63-.1-.72-.17l-.1-.07a.5.5 0 0 0-.88.46v.01l.02.02.1.15q.1.12.3.27c.28.18.7.33 1.28.33 1.03 0 1.73-.67 1.76-1.48.01-.37-.12-.74-.4-1.02.28-.28.41-.65.4-1.02-.03-.8-.73-1.48-1.76-1.48-.59 0-1 .15-1.28.33a1.4 1.4 0 0 0-.4.42l-.01.01v.01a.5.5 0 0 0 .87.48l.1-.08c.1-.07.3-.17.72-.17.57 0 .75.33.76.52q0 .16-.13.3c-.1.08-.29.18-.63.18m-.82-.75.01-.02zM8.5 4a.5.5 0 1 0 0 1h8a.5.5 0 0 0 0-1zm0 5a.5.5 0 1 0 0 1h8a.5.5 0 0 0 0-1zM8 14.5c0-.28.22-.5.5-.5h8a.5.5 0 1 1 0 1h-8a.5.5 0 0 1-.5-.5']]},
        'code-block': {16: [['M4.5 2A2.5 2.5 0 0 0 2 4.5v7A2.5 2.5 0 0 0 4.5 14h7a2.5 2.5 0 0 0 2.5-2.5v-7A2.5 2.5 0 0 0 11.5 2zM3 4.5C3 3.67 3.67 3 4.5 3h7c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5zm6.85 1.15a.5.5 0 1 0-.7.7L10.79 8 9.15 9.65a.5.5 0 0 0 .7.7l2-2a.5.5 0 0 0 0-.7zm-3 .7a.5.5 0 0 0-.7-.7l-2 2a.5.5 0 0 0 0 .7l2 2a.5.5 0 0 0 .7-.7L5.21 8z']], 20: [['M6 3a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3zM4 6c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm4.85 1.85a.5.5 0 1 0-.7-.7l-2.5 2.5a.5.5 0 0 0 0 .7l2.5 2.5a.5.5 0 0 0 .7-.7L6.71 10zm3-.7a.5.5 0 0 0-.7.7L13.29 10l-2.14 2.15a.5.5 0 0 0 .7.7l2.5-2.5a.5.5 0 0 0 0-.7z']]},
        'spoiler': {16: [['m10.12 10.83 4.03 4.02a.5.5 0 0 0 .7-.7l-13-13a.5.5 0 1 0-.7.7l3.23 3.23q-.72.52-1.18 1.1a7 7 0 0 0-1.12 1.99l-.05.14-.01.06s-.08.5.35.61a.5.5 0 0 0 .61-.35L3 8.6a3 3 0 0 1 .2-.52c.16-.34.4-.8.78-1.26q.44-.55 1.13-1.02l1.57 1.58a2.5 2.5 0 1 0 3.45 3.45m-.74-.74a1.5 1.5 0 1 1-1.97-1.97zm-3.06-5.9.85.86Q7.57 5 8 5c2.04 0 3.29.91 4.03 1.82A6 6 0 0 1 13 8.6v.02a.5.5 0 0 0 .97-.25v-.02l-.06-.18-.2-.5a7 7 0 0 0-.92-1.49A6 6 0 0 0 8 4a7 7 0 0 0-1.68.2']], 20: [['M2.85 2.15a.5.5 0 1 0-.7.7l3.5 3.5a8 8 0 0 0-3.37 5.05.5.5 0 1 0 .98.2 7 7 0 0 1 3.1-4.53l1.6 1.59a3.5 3.5 0 1 0 4.88 4.89l4.3 4.3a.5.5 0 0 0 .71-.7zm9.27 10.68a2.5 2.5 0 1 1-3.45-3.45zm-2-4.83 3.38 3.38A3.5 3.5 0 0 0 10.12 8M10 6q-.86 0-1.67.21l-.8-.8A8 8 0 0 1 10 5c3.7 0 6.94 2.67 7.72 6.4a.5.5 0 0 1-.98.2A7 7 0 0 0 10 6']]},
        'link': {16: [['M9.5 4h1a3.5 3.5 0 0 1 .2 7H9.5a.5.5 0 0 1-.1-.99h.1l1-.01a2.5 2.5 0 0 0 .16-5H9.5a.5.5 0 0 1-.09-1zh1zm-4 0h1a.5.5 0 0 1 .09 1H5.5a2.5 2.5 0 0 0-.16 5H6.5a.5.5 0 0 1 .09 1H5.5a3.5 3.5 0 0 1-.2-7zh1zm0 3h5a.5.5 0 0 1 .09 1H5.5a.5.5 0 0 1-.09-1z']], 20: [['M8 6a.5.5 0 0 1 .09 1H6a3 3 0 0 0-.2 6H8a.5.5 0 0 1 .09 1H6a4 4 0 0 1-.22-8H8m6 0a4 4 0 0 1 .22 8H12a.5.5 0 0 1-.09-1H14a3 3 0 0 0 .2-6H12a.5.5 0 0 1-.09-1H14M6 9.5h8a.5.5 0 0 1 .09 1H6a.5.5 0 0 1-.09-1zh8z']]},
        'emoji': {16: [['M6.25 7.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5m-.11 1.92a.5.5 0 1 0-.75.66 3.5 3.5 0 0 0 5.22 0 .5.5 0 0 0-.75-.66 2.5 2.5 0 0 1-3.72 0M10.5 7A.75.75 0 1 1 9 7a.75.75 0 0 1 1.5 0M14 8A6 6 0 1 0 2 8a6 6 0 0 0 12 0M3 8a5 5 0 1 1 10 0A5 5 0 0 1 3 8']], 20: [['M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0M3 10a7 7 0 1 1 14 0 7 7 0 0 1-14 0m10.5-1.5a1 1 0 1 0-2 0 1 1 0 0 0 2 0m-5 0a1 1 0 1 0-2 0 1 1 0 0 0 2 0m-1.61 4.01a.5.5 0 1 0-.78.63 5 5 0 0 0 7.78 0 .5.5 0 1 0-.78-.63 4 4 0 0 1-6.22 0']]},
        'attach': {16: [['M2.28 7.98a.5.5 0 0 0 .86.35l4.6-4.6A2.5 2.5 0 0 1 12 5.5a2.5 2.5 0 0 1-.73 1.77l-5.3 5.3a1 1 0 0 1-1.71-.7 1 1 0 0 1 .3-.71l5.3-5.3a.5.5 0 0 0-.7-.7l-5.32 5.29a2 2 0 1 0 2.83 2.83l5.3-5.3A3.49 3.49 0 0 0 9.5 2c-.9 0-1.8.34-2.48 1.02l-4.6 4.6a.5.5 0 0 0-.14.35']], 20: [['m4.83 10.48 5.65-5.65a3 3 0 0 1 4.25 4.24L8 15.8a1.5 1.5 0 0 1-2.12-2.12l6-6.01a.5.5 0 1 0-.7-.71l-6 6.01a2.5 2.5 0 0 0 3.53 3.54l6.71-6.72a4 4 0 1 0-5.65-5.66L4.12 9.78a.5.5 0 0 0 .7.7']]},
        'plus': {16: [['M8 2c.28 0 .5.22.5.5v5h5a.5.5 0 0 1 0 1h-5v5a.5.5 0 0 1-1 0v-5h-5a.5.5 0 0 1 0-1h5v-5c0-.28.22-.5.5-.5']], 20: [['M10 2.5c.28 0 .5.22.5.5v6.5H17a.5.5 0 0 1 0 1h-6.5V17a.5.5 0 0 1-1 0v-6.5H3a.5.5 0 0 1 0-1h6.5V3c0-.28.22-.5.5-.5']]},
        'x': {16: [['m2.59 2.72.06-.07a.5.5 0 0 1 .63-.06l.07.06L8 7.29l4.65-4.64a.5.5 0 0 1 .7.7L8.71 8l4.64 4.65c.18.17.2.44.06.63l-.06.07a.5.5 0 0 1-.63.06l-.07-.06L8 8.71l-4.65 4.64a.5.5 0 0 1-.7-.7L7.29 8 2.65 3.35a.5.5 0 0 1-.06-.63l.06-.07z']], 20: [['m4.09 4.22.06-.07a.5.5 0 0 1 .63-.06l.07.06L10 9.29l5.15-5.14a.5.5 0 0 1 .63-.06l.07.06c.18.17.2.44.06.63l-.06.07L10.71 10l5.14 5.15c.18.17.2.44.06.63l-.06.07a.5.5 0 0 1-.63.06l-.07-.06L10 10.71l-5.15 5.14a.5.5 0 0 1-.63.06l-.07-.06a.5.5 0 0 1-.06-.63l.06-.07L9.29 10 4.15 4.85a.5.5 0 0 1-.06-.63l.06-.07z']]}
    };
    // END GENERATED ICONS

    function applyAction(ta, key) {
        var action = ACTIONS[key];
        if (!action) { return false; }
        wrapSelection(ta, action.before, action.after);
        return true;
    }

    function adapterEventTargets(adapter, ta, method) {
        if (adapter && typeof adapter[method] === 'function') {
            try {
                var targets = adapter[method]();
                if (targets && typeof targets.length === 'number') {
                    var out = [];
                    for (var i = 0; i < targets.length; i++) {
                        if (targets[i] && typeof targets[i].addEventListener === 'function') {
                            out.push(targets[i]);
                        }
                    }
                    if (out.length) { return out; }
                }
            } catch (e) {}
        }
        return [ta];
    }

    function applyActionForAdapter(adapter, ta, key) {
        var action = ACTIONS[key];
        if (!action) { return false; }
        if (adapter && typeof adapter.applyAction === 'function') {
            try {
                if (adapter.applyAction(key, action)) { return true; }
            } catch (e) {}
        }
        return applyAction(ta, key);
    }

    function actionActiveForAdapter(adapter, ta, key, action) {
        if (adapter && typeof adapter.isActionActive === 'function') {
            try {
                var active = adapter.isActionActive(key, action);
                if (active !== null && typeof active !== 'undefined') { return !!active; }
            } catch (e) {}
        }
        return actionActive(ta, action);
    }

    function currentLine(ta) {
        var v = ta.value, pos = ta.selectionStart;
        var lineStart = v.lastIndexOf('\n', pos - 1) + 1;
        var lineEnd = v.indexOf('\n', pos);
        if (lineEnd < 0) { lineEnd = v.length; }
        return v.slice(lineStart, lineEnd);
    }

    function inFence(ta) {
        var before = ta.value.slice(0, ta.selectionStart);
        return ((before.match(/^```/gm) || []).length % 2) === 1;
    }

    function actionActive(ta, action) {
        if (!action.active) { return false; }
        var s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
        if (action.active === 'inline') {
            return s >= action.before.length
                && v.slice(s - action.before.length, s) === action.before
                && v.slice(e, e + action.after.length) === action.after;
        }
        if (action.active === 'line') {
            return currentLine(ta).indexOf(action.prefix || '') === 0;
        }
        if (action.active === 'ordered-line') {
            return /^\s*\d+[.)]\s/.test(currentLine(ta));
        }
        if (action.active === 'fence') {
            return inFence(ta);
        }
        return false;
    }

    // Draws an icon as templates/partials/icon.php does: filled artwork in
    // currentColor, from the 16px artwork for standard icons and the 20px
    // artwork for larger ones (data-icon-size, USER §4.1), or the nearest size
    // an icon is drawn from. An unknown name draws an empty icon.
    function actionIcon(name) {
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', 'icon icon-' + name);
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        var artwork = ICONS[name] || {};
        var want = document.documentElement.getAttribute('data-icon-size') === 'large' ? 20 : 16;
        var size = 0;
        Object.keys(artwork).forEach(function (key) {
            var candidate = Number(key);
            var gap = Math.abs(candidate - want), best = Math.abs(size - want);
            if (!size || gap < best || (gap === best && candidate > size)) { size = candidate; }
        });
        if (!size) { return svg; }
        svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
        artwork[size].forEach(function (shape) {
            var path = document.createElementNS(ns, 'path');
            path.setAttribute('d', shape[0]);
            if (shape[1]) { path.setAttribute('fill-rule', shape[1]); }
            svg.appendChild(path);
        });
        return svg;
    }

    var toolbarSeq = 0;
    function buildToolbar(form, ta) {
        var slot = shellPart(form, '[data-composer-format-slot]');
        if (!slot) { return; }
        var bar = document.createElement('div');
        bar.className = 'composer-toolbar';
        bar.id = 'composer-toolbar-' + (++toolbarSeq);
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', 'Formatting');
        var buttons = [];
        function updateState() {
            if (bar.hidden) { return; }
            var active = form._rbComposerAdapter || form._rbComposerFallbackAdapter;
            buttons.forEach(function (item) {
                item.button.setAttribute(
                    'aria-pressed',
                    actionActiveForAdapter(active, ta, item.key, item.action) ? 'true' : 'false'
                );
            });
        }

        function makeActionButton(key, overflow) {
            var action = ACTIONS[key];
            var b = document.createElement('button');
            b.type = 'button';
            b.className = overflow ? 'composer-overflow-action' : 'composer-toolbar-action';
            if (!overflow && ESSENTIAL_ACTIONS[key]) { b.classList.add('is-essential'); }
            var shortcut = action.shortcut ? 'Ctrl+' + action.shortcut.toUpperCase() : '';
            b.setAttribute('aria-label', action.label + (shortcut ? ' (' + shortcut + ')' : ''));
            if (overflow) {
                b.textContent = action.label;
                b.setAttribute('data-composer-overflow-action', key);
            } else {
                b.appendChild(actionIcon(action.icon));
                b.setAttribute('data-composer-action', key);
                b.setAttribute('data-tip', action.label + (shortcut ? ' · ' + shortcut : ''));
            }
            if (action.shortcut) {
                b.setAttribute('aria-keyshortcuts', 'Control+' + action.shortcut.toUpperCase() + ' Meta+' + action.shortcut.toUpperCase());
            }
            b.setAttribute('aria-pressed', 'false');
            b.addEventListener('click', function () {
                applyActionForAdapter(form._rbComposerAdapter || form._rbComposerFallbackAdapter, ta, key);
                updateState();
            });
            buttons.push({ button: b, key: key, action: action });
            return b;
        }

        ACTION_ORDER.forEach(function (key) {
            var b = makeActionButton(key, false);
            bar.appendChild(b);
            if (GROUP_BREAKS[key]) {
                var sep = document.createElement('span');
                sep.className = 'composer-toolbar-sep';
                sep.setAttribute('aria-hidden', 'true');
                bar.appendChild(sep);
            }
        });

        var moreWrap = document.createElement('span');
        moreWrap.className = 'composer-more-wrap';
        var more = document.createElement('button');
        more.type = 'button';
        more.className = 'composer-more-toggle';
        more.appendChild(actionIcon('plus'));
        more.setAttribute('aria-label', 'More formatting');
        more.setAttribute('aria-expanded', 'false');
        var overflow = document.createElement('div');
        overflow.className = 'composer-format-overflow';
        overflow.id = bar.id + '-overflow';
        overflow.hidden = true;
        overflow.setAttribute('role', 'group');
        overflow.setAttribute('aria-label', 'More formatting');
        more.setAttribute('aria-controls', overflow.id);
        ['strike', 'code', 'quote', 'h2', 'orderedList', 'codeblock', 'spoiler'].forEach(function (key) {
            var b = makeActionButton(key, true);
            b.addEventListener('click', function () {
                overflow.hidden = true;
                more.setAttribute('aria-expanded', 'false');
            });
            overflow.appendChild(b);
        });
        more.addEventListener('click', function () {
            var open = overflow.hidden;
            overflow.hidden = !open;
            more.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        moreWrap.appendChild(more);
        bar.appendChild(moreWrap);

        ['input', 'keyup', 'mouseup', 'select'].forEach(function (evt) {
            listenWithCleanup(form, ta, evt, updateState);
        });
        // Rich adapters own their selection and report only changes for this form.
        // That keeps unrelated document selections from sweeping every toolbar.
        listenWithCleanup(form, form, 'retroboards:composer-statechange', updateState);
        slot.appendChild(bar);
        slot.appendChild(overflow);

        var actionSlot = shellPart(form, '[data-composer-actions-start-slot]');
        if (actionSlot) {
            var formatToggle = document.createElement('button');
            formatToggle.type = 'button';
            formatToggle.className = 'composer-format-toggle';
            formatToggle.textContent = 'Aa';
            formatToggle.setAttribute('aria-controls', bar.id);
            formatToggle.setAttribute('aria-label', 'Formatting');
            function syncFormatToggle(isOpen) {
                formatToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                formatToggle.setAttribute('data-tip', isOpen ? 'Hide formatting toolbar' : 'Show formatting toolbar');
            }
            var stored = storageRead('rb-composer:format-row');
            var phoneReply = form.closest('.thread-dock') && window.matchMedia('(max-width: 768px)').matches;
            var open = stored === 'open' || (stored !== 'closed' && !phoneReply);
            bar.hidden = !open;
            syncFormatToggle(open);
            formatToggle.addEventListener('click', function () {
                var nextOpen = bar.hidden;
                bar.hidden = !nextOpen;
                syncFormatToggle(nextOpen);
                if (nextOpen) { updateState(); }
                storageWrite('rb-composer:format-row', nextOpen ? 'open' : 'closed');
            });
            actionSlot.appendChild(formatToggle);
        }

        listenWithCleanup(form, document, 'click', function (event) {
            if (moreWrap.contains(event.target) || overflow.contains(event.target)) { return; }
            overflow.hidden = true;
            more.setAttribute('aria-expanded', 'false');
        });
        function closeOverflow(restoreFocus) {
            if (overflow.hidden) { return; }
            overflow.hidden = true;
            more.setAttribute('aria-expanded', 'false');
            if (restoreFocus) { more.focus(); }
        }
        // Escape is claimed by an outer handler that collapses the whole composer.
        // Dismissing this menu must consume the key, or one press both closes the
        // menu AND folds the composer away, throwing focus out to the page.
        function handleOverflowEscape(event) {
            if (event.key !== 'Escape' || overflow.hidden) { return; }
            event.preventDefault();
            event.stopPropagation();
            closeOverflow(true);
        }
        overflow.addEventListener('keydown', handleOverflowEscape);
        // The panel is a SIBLING of the toggle, not a descendant, so the handler
        // above never sees Escape pressed while focus is still on the toggle —
        // the menu stayed open with no keyboard way to dismiss it.
        more.addEventListener('keydown', handleOverflowEscape);
        // Tabbing out of the menu left it open and floating over the composer.
        listenWithCleanup(form, document, 'focusin', function (event) {
            if (moreWrap.contains(event.target) || overflow.contains(event.target)) { return; }
            closeOverflow(false);
        });
        updateState();
    }

    // ---- Character counter ------------------------------------------------
    function buildCounter(form, adapter) {
        var ta = adapter.ta;
        var slot = shellPart(form, '[data-composer-counter-slot]');
        if (!slot) { return; }
        var bodyMax = ta.getAttribute('data-body-max') || form.getAttribute('data-body-max') || '';
        var limit = ta.maxLength > 0 ? ta.maxLength : parseInt(bodyMax, 10);
        if (!(limit > 0)) { return; }
        var c = document.createElement('div');
        c.className = 'composer-count';
        c.setAttribute('aria-live', 'polite');
        function update() {
            var active = form._rbComposerAdapter || adapter;
            var markdown = active && typeof active.getMarkdown === 'function' ? active.getMarkdown() : ta.value;
            var n = markdown.length;
            c.textContent = n + ' / ' + limit;
            c.hidden = n < Math.ceil(limit * 0.9);
            c.classList.toggle('over', n > limit);
        }
        ta.addEventListener('input', update);
        update();
        slot.appendChild(c);
    }

    // ---- Live preview (same server pipeline) ------------------------------
    var previewSeq = 0;
    function adapterIsSourceMode(adapter, fallback) {
        if (adapter && typeof adapter.isSourceMode === 'function') {
            try { return !!adapter.isSourceMode(); } catch (e) {}
        }
        return adapter === fallback;
    }
    function buildPreview(form, prefs, adapter, fallback) {
        var actionSlot = shellPart(form, '[data-composer-actions-end-slot]');
        var afterBox = shellPart(form, '[data-composer-after-box]');
        if (!actionSlot || !afterBox) { return; }

        var toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'composer-preview-toggle';
        toggle.textContent = 'Preview';
        toggle.setAttribute('aria-label', 'Preview');
        var pane = document.createElement('div');
        pane.className = 'composer-preview formatted-content';
        pane.id = 'composer-preview-' + (++previewSeq);
        pane.setAttribute('aria-live', 'polite');
        toggle.setAttribute('aria-controls', pane.id);
        actionSlot.appendChild(toggle);
        afterBox.appendChild(pane);

        var timer = null;
        var requestSeq = 0;
        var touched = false;
        var attached = [];
        var stored = storageRead('rb-composer:preview');
        if (stored !== 'open' && stored !== 'closed') { stored = null; }
        var open = stored === 'open' || (stored === null && prefs.showPreview && adapterIsSourceMode(adapter, fallback));

        function activeAdapter() { return form._rbComposerAdapter || adapter; }
        function updatePreviewFocus() {
            // The dock clips this shared wrapper. Give plain previews the same
            // keyboard scroll path as previews containing links or controls.
            if (open && pane.childElementCount) {
                afterBox.setAttribute('tabindex', '0');
                afterBox.setAttribute('role', 'region');
                afterBox.setAttribute('aria-label', 'Preview and draft status');
            } else {
                afterBox.removeAttribute('tabindex');
                afterBox.removeAttribute('role');
                afterBox.removeAttribute('aria-label');
            }
        }
        function renderNow() {
            if (!open) { return; }
            var active = activeAdapter();
            if (!active || typeof active.getMarkdown !== 'function') { return; }
            var seq = ++requestSeq;
            var data = new FormData();
            data.append('_token', tokenField(form));
            data.append('body', active.getMarkdown());
            composerFetch(form, '/composer/preview', { method: 'POST', body: data, headers: { 'X-Requested-With': 'XMLHttpRequest' } })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (j) {
                    if (seq === requestSeq && open && j && j.ok) {
                        pane.innerHTML = j.html;
                        updatePreviewFocus();
                    }
                })
                .catch(function () {});
        }
        function scheduleRender() {
            if (!open) { return; }
            if (timer) { clearTimeout(timer); }
            timer = setTimeout(renderNow, 350);
        }
        function setOpen(nextOpen, persist, fetchOnOpen) {
            open = !!nextOpen;
            pane.hidden = !open;
            updatePreviewFocus();
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (!open) {
                requestSeq++;
                if (timer) { clearTimeout(timer); timer = null; }
            } else if (fetchOnOpen) {
                renderNow();
            }
            if (persist) { storageWrite('rb-composer:preview', open ? 'open' : 'closed'); }
        }
        function attach(nextAdapter) {
            if (!nextAdapter || typeof nextAdapter.onChange !== 'function' || attached.indexOf(nextAdapter) !== -1) { return; }
            attached.push(nextAdapter);
            nextAdapter.onChange(scheduleRender);
        }
        function reconcile(nextAdapter) {
            attach(nextAdapter);
            if (stored !== null || touched) { return; }
            setOpen(prefs.showPreview && adapterIsSourceMode(nextAdapter, fallback), false, false);
        }

        toggle.addEventListener('click', function () {
            touched = true;
            setOpen(!open, true, !open);
        });
        attach(adapter);
        setOpen(open, false, false);
        form._rbPreviewController = { reconcile: reconcile };
        addCleanup(form, function () {
            open = false;
            requestSeq++;
            if (timer) { clearTimeout(timer); timer = null; }
        });
    }

    // ---- Idempotency: stamp a fresh token per composer instance -----------
    function stampIdempotency(form, rotate) {
        var input = form.querySelector('input[name="idempotency_key"]');
        if (input && !rotate) { return; }
        input = input || document.createElement('input');
        input.type = 'hidden';
        input.name = 'idempotency_key';
        input.value = 'c-' + Date.now() + '-' + Math.random().toString(36).slice(2);
        form.appendChild(input);
    }

    // ---- Local draft autosave (per user+context, P3-03) -------------------
    function draftUser() {
        return document.body.getAttribute('data-user') || 'anon';
    }
    function draftContext(form) {
        return form.getAttribute('action') || location.pathname;
    }
    function draftKeyFor(who, context) {
        return 'rb-draft:' + who + ':' + context;
    }
    var draftFieldNames = ['title', 'board_id', 'is_anonymous', 'to', 'tag_ids'];
    function draftStateKey(key) { return key.replace(/^rb-draft:/, 'rb-draft-state:'); }
    function draftControl(form, name) { return name === 'tag_ids' ? form.querySelector('[data-tag-checkboxes]') : form.querySelector('[name="' + name + '"]'); }
    function normalizedTags(values) {
        return Array.from(new Set(values.filter(function (v) { return typeof v === 'string' || Number.isSafeInteger(v); })
            .map(function (v) { return String(v).replace(/^0+/, ''); })
            .filter(function (v) { return /^[1-9][0-9]{0,18}$/.test(v); })))
            .sort(function (a, b) { return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); });
    }
    function selectedTags(form) {
        return normalizedTags(Array.from(form.querySelectorAll('[name="tag_ids[]"]:checked:not(:disabled)'), function (box) { return box.value; }));
    }
    function draftName(target) { return target.name === 'tag_ids[]' ? 'tag_ids' : target.name; }
    function draftSnapshot(form, body) {
        var fields = {};
        draftFieldNames.forEach(function (name) {
            var control = draftControl(form, name);
            if (name === 'tag_ids' && control) { fields[name] = selectedTags(form); return; }
            if (!control || control.disabled || control.closest('[hidden]')) { return; }
            fields[name] = name === 'is_anonymous' ? control.checked
                : name === 'board_id' && control._rbUnavailableDraftBoard ? control._rbUnavailableDraftBoard : control.value;
        });
        return { version: 1, body: body, fields: fields };
    }
    function parseDraftState(raw) {
        try {
            var value = typeof raw === 'string' ? JSON.parse(raw) : raw;
            // PHP's JSON encoder represents an empty permitted-field map as [].
            if (!value || value.version !== 1 || typeof value.body !== 'string' || !value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields) && value.fields.length !== 0) { return null; }
            var fields = {};
            draftFieldNames.forEach(function (name) {
                var v = value.fields[name];
                if (name === 'tag_ids') {
                    if (Array.isArray(v)) { fields[name] = normalizedTags(v); }
                    return;
                }
                if (name === 'is_anonymous' ? typeof v === 'boolean' : typeof v === 'string') { fields[name] = v; }
            });
            return { version: 1, body: value.body, fields: fields };
        } catch (e) { return null; }
    }
    function storedDraft(key) {
        return { body: storageRead(key), state: storageRead(draftStateKey(key)) };
    }
    function decodeLocalDraft(copy) {
        var body = copy.body;
        var state = parseDraftState(copy.state);
        if (state && (sameDraftBody(body, state.body) || (body === null && state.body === ''))) { return state; }
        return body ? { version: 0, body: body, fields: {} } : null;
    }
    function readLocalDraft(key) { return decodeLocalDraft(storedDraft(key)); }
    function draftHasContent(state) {
        return state && (state.body !== '' || !!state.fields.title || !!state.fields.to || state.fields.is_anonymous === true || (state.fields.tag_ids || []).length > 0);
    }
    function removeLocalDraft(key) {
        try { localStorage.removeItem(key); localStorage.removeItem(draftStateKey(key)); } catch (e) {}
    }
    function writeLocalDraft(key, state) {
        try {
            if (!draftHasContent(state)) { removeLocalDraft(key); return; }
            // The body mirror remains plain text for older assets and open tabs.
            localStorage.setItem(draftStateKey(key), JSON.stringify(state));
            state.body ? localStorage.setItem(key, state.body) : localStorage.removeItem(key);
        } catch (e) {}
    }
    function sameDraftState(left, right) {
        if (!left || !right || !sameDraftBody(left.body, right.body)) { return false; }
        return draftFieldNames.every(function (name) {
            // Legacy rows cannot contradict a field they never recorded.
            if (left.version === 0 && !Object.prototype.hasOwnProperty.call(left.fields, name)
                || right.version === 0 && !Object.prototype.hasOwnProperty.call(right.fields, name)) { return true; }
            if (name === 'tag_ids') { return JSON.stringify(left.fields[name] || []) === JSON.stringify(right.fields[name] || []); }
            return left.fields[name] === right.fields[name];
        });
    }
    function serverDraftState(server) {
        var state = server.metadata && server.metadata.state;
        var parsed = state && parseDraftState({ version: state.version, body: server.body || '', fields: state.fields });
        if (parsed) { return parsed; }
        var fields = {};
        if (typeof server.title === 'string') { fields.title = server.title; }
        return { version: 0, body: server.body || '', fields: fields };
    }
    function applyDraftFields(form, state, preserveEarlyEdits) {
        // Board changes update the anonymity gate before its saved choice is read.
        var order = ['board_id', 'to', 'title', 'is_anonymous', 'tag_ids'];
        order.forEach(function (name) {
            if (!Object.prototype.hasOwnProperty.call(state.fields, name)) { return; }
            if (preserveEarlyEdits && form._rbEarlyDraftEdits && form._rbEarlyDraftEdits[name]) { return; }
            var control = draftControl(form, name);
            if (!control || control.disabled) { return; }
            if (name === 'tag_ids') {
                control.querySelectorAll('input').forEach(function (box) { box.checked = state.fields.tag_ids.includes(box.value); });
                return;
            }
            if (name === 'board_id') {
                if (control.tagName !== 'SELECT') { return; } // A board-bound form keeps its declared destination.
                var option = Array.prototype.find.call(control.options, function (o) { return o.value === state.fields[name] && (!o.disabled || o.value === ''); });
                if (!option || option.value === '') {
                    var placeholder = Array.prototype.find.call(control.options, function (o) { return o.value === ''; });
                    if (!placeholder) { placeholder = new Option('Choose a board', ''); placeholder.disabled = true; control.prepend(placeholder); }
                    control.value = ''; control.required = true;
                    control._rbUnavailableDraftBoard = state.fields[name];
                    var note = form.querySelector('[data-draft-board-unavailable]');
                    if (!note) {
                        note = document.createElement('p'); note.className = 'field-hint'; note.setAttribute('role', 'status'); note.setAttribute('data-draft-board-unavailable', '');
                        control.closest('label').after(note);
                    }
                    note.textContent = state.fields[name] ? 'The saved board is unavailable. Choose a board before posting.' : 'The original board was not saved. Choose a board before posting.';
                    control.dispatchEvent(new Event('change', { bubbles: true }));
                    return;
                }
                delete control._rbUnavailableDraftBoard;
                var oldNote = form.querySelector('[data-draft-board-unavailable]');
                if (oldNote) { oldNote.remove(); }
            }
            var groupTitle = name === 'title' && control.closest('[data-dm-group-title]');
            if (groupTitle && state.fields[name] !== '') { groupTitle.hidden = false; }
            if (control.closest('[hidden]')) { return; }
            if (name === 'is_anonymous') { control.checked = state.fields[name]; }
            else { control.value = state.fields[name]; }
            control.dispatchEvent(new Event(name === 'board_id' || name === 'is_anonymous' ? 'change' : 'input', { bubbles: true }));
        });
        form.dispatchEvent(new Event('rb:draft-fields-restored'));
    }
    function applyDraftSnapshot(form, adapter, state, preserveEarlyEdits) {
        form._rbApplyingDraft = true;
        applyDraftFields(form, state, preserveEarlyEdits);
        if (!preserveEarlyEdits || !form._rbEditedBeforeEnhance) { adapter.setMarkdown(state.body); }
        form._rbApplyingDraft = false;
    }
    function sameDraftBody(left, right) {
        return typeof left === 'string' && typeof right === 'string'
            && left.replace(/\r\n?/g, '\n') === right.replace(/\r\n?/g, '\n');
    }
    function rememberHistorySubmission(form, context, restore) {
        var restored = null;
        try {
            var state = history.state || {};
            if (typeof state !== 'object' || Array.isArray(state)) { return; }
            var tokens = state.rbComposerTokens || {};
            var input = form.querySelector('input[name="idempotency_key"]');
            if (!input) { return; }
            if (restore && typeof tokens[context] === 'string') {
                var remembered = tokens[context];
                // Old history entries can outlive the bounded submit journal.
                restored = pendingDraftSubmits().find(function (item) {
                    return item && item.user === draftUser() && item.context === context && item.submission === remembered;
                });
                if (restored) {
                    input.value = remembered;
                }
            }
            tokens[context] = input.value;
            history.replaceState(Object.assign({}, state, { rbComposerTokens: tokens }), '');
        } catch (e) {}
        return restored;
    }
    function submissionContent(form, markdown) {
        var fields = [];
        new FormData(form).forEach(function (value, key) {
            if (['_token', 'idempotency_key', 'draft_revision', 'draft_source', 'body'].indexOf(key) !== -1) { return; }
            fields.push([key, typeof value === 'string' ? value : [value.name, value.size]]);
        });
        return JSON.stringify([markdown, fields]);
    }
    function serverDraftKey(context) {
        var key = encodeURIComponent(context).replace(/%/g, '~');
        if (key.length <= 191) { return key; }
        var hash = 5381;
        for (var i = 0; i < context.length; i++) {
            hash = ((hash << 5) + hash + context.charCodeAt(i)) >>> 0;
        }
        return 'ctx-' + hash.toString(16);
    }
    function serverDraftSource(server) {
        return server && server.id > 0 && server.revision > 0 ? server.id + ':' + server.revision : '';
    }
    function setDraftSource(form, server) {
        var input = form.querySelector('input[name="draft_source"]');
        if (input) { input.value = serverDraftSource(server); }
    }
    function buildDraftSyncPanel(form) {
        var afterBox = shellPart(form, '[data-composer-after-box]');
        if (!afterBox) { return null; }
        var panel = document.createElement('div');
        panel.className = 'composer-draft-sync';
        panel.hidden = true;
        panel.setAttribute('role', 'status');
        panel.setAttribute('aria-live', 'polite');
        afterBox.appendChild(panel);
        return panel;
    }
    function wireServerDrafts(form, adapter, localKey, context, updateDiscard) {
        var apiKey = serverDraftKey(context);
        var panel = buildDraftSyncPanel(form);
        var timer = null, revision = 0, draftId = 0, paused = false, loading = true, writing = false;
        var queued = false, alive = true, editedSinceOpen = false;
        var heldDraft = null, discardRequested = false, savingToken = '';
        var discardKey = 'rb-draft:discard:' + localKey;
        var initial = draftSnapshot(form, adapter.getMarkdown());
        var localAtOpen = readLocalDraft(localKey);
        var conflictServer = null;
        var acceptedServer = null;
        function acceptServer(server) { acceptedServer = server; setDraftSource(form, server); }
        var touchedFields = Object.assign({}, form._rbEarlyDraftEdits || {});
        function rememberFieldEdit(event) {
            if (!form._rbApplyingDraft && draftFieldNames.indexOf(draftName(event.target)) !== -1) { touchedFields[draftName(event.target)] = true; }
        }
        listenWithCleanup(form, form, 'input', rememberFieldEdit);
        listenWithCleanup(form, form, 'change', rememberFieldEdit);
        function current() { return draftSnapshot(form, (form._rbComposerAdapter || adapter).getMarkdown()); }
        function showStatus(text) {
            if (!panel || !alive) { return; }
            panel.classList.remove('is-conflict'); panel.removeAttribute('aria-label');
            panel.setAttribute('role', 'status'); panel.setAttribute('aria-live', 'polite');
            panel.textContent = text;
            panel.hidden = !!heldDraft || text === '';
        }
        function request(method, suffix, data, keepalive) {
            var options = { method: method, headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' };
            if (data) { data.append('_token', tokenField(form)); options.body = data; }
            var url = '/api/drafts/' + apiKey + (suffix || '');
            // A committed discard must survive navigation or composer teardown.
            if (keepalive) { options.keepalive = true; return fetch(url, options); }
            return composerFetch(form, url, options);
        }
        function applicable(name, state) {
            var control = draftControl(form, name);
            if (!control) { return false; }
            if (name === 'tag_ids') { return true; }
            if (name === 'title' && control.closest('[data-dm-group-title]') && !control.disabled) {
                return !!state.fields.title || String(state.fields.to || '').split(/[\s,]+/).filter(Boolean).length > 1;
            }
            if (name === 'is_anonymous') {
                var board = draftControl(form, 'board_id');
                if (board && board.tagName === 'SELECT' && state.fields.board_id) {
                    var option = Array.prototype.find.call(board.options, function (o) { return o.value === state.fields.board_id && !o.disabled; });
                    return !!option && option.getAttribute('data-board-anonymous') === '1';
                }
            }
            return !control.disabled && !control.closest('[hidden]');
        }
        function sameFormState(left, right) {
            var a = {version:left.version,body:left.body,fields:{}}, b = {version:right.version,body:right.body,fields:{}};
            draftFieldNames.forEach(function (name) {
                if (applicable(name, left) || applicable(name, right)) {
                    if (Object.prototype.hasOwnProperty.call(left.fields, name)) { a.fields[name] = left.fields[name]; }
                    if (Object.prototype.hasOwnProperty.call(right.fields, name)) { b.fields[name] = right.fields[name]; }
                }
            });
            return sameDraftState(a, b);
        }
        var labels = { title: 'Title', board_id: 'Board', is_anonymous: 'Anonymous', to: 'To', tag_ids: 'Tags', body: 'Body' };
        function display(name, state) {
            if (name === 'body') { return state.body || '(empty)'; }
            if (!applicable(name, state)) { return 'Not available in this form'; }
            if (!Object.prototype.hasOwnProperty.call(state.fields, name)) { return 'Not stored in this older draft; your current choice is retained'; }
            var value = state.fields[name];
            if (name === 'tag_ids') {
                return value.map(function (id) {
                    var box = form.querySelector('[name="tag_ids[]"][value="' + id + '"]');
                    return box ? box.closest('label').querySelector('strong').textContent : 'Unavailable tag #' + id;
                }).join(', ') || '(none)';
            }
            if (name === 'is_anonymous') { return value ? 'Yes' : 'No'; }
            if (name === 'board_id') {
                var board = draftControl(form, name);
                var option = board && board.options && Array.prototype.find.call(board.options, function (o) { return o.value === value && !o.disabled; });
                return option ? option.textContent.trim() : value === '' ? 'Choose a board' : board && board.value === value ? 'This board' : 'Saved board is unavailable; choose another board';
            }
            return value === '' ? '(empty)' : value;
        }
        function renderConflict(server) {
            acceptServer(null);
            if (!server) { revision = 0; draftId = 0; showStatus('The server copy was removed. Your draft is kept in this browser.'); return; }
            conflictServer = server;
            paused = true;
            revision = parseInt(server.revision, 10) || revision;
            draftId = parseInt(server.id, 10) || draftId;
            if (!panel || !alive || heldDraft) { return; }
            panel.hidden = false;
            var local = current(), remote = serverDraftState(server);
            var names = draftFieldNames.filter(function (name) {
                return !!draftControl(form, name);
            }).concat(['body']);
            var changed = names.filter(function (name) {
                return name === 'body' ? !sameDraftBody(local.body, remote.body)
                    : display(name, local) !== display(name, remote);
            });
            var differenceText = changed.length ? 'Different fields: ' + changed.map(function (name) { return labels[name]; }).join(', ') + '.'
                : 'These copies have the same content. The server revision changed.';
            if (panel.classList.contains('is-conflict') && panel.querySelector('.composer-draft-copies')) {
                panel.querySelector('[data-draft-differences]').textContent = differenceText;
                Array.prototype.forEach.call(panel.querySelectorAll('[data-draft-field]'), function (node) {
                    var value = display(node.getAttribute('data-draft-field'), node.getAttribute('data-draft-side') === 'local' ? local : remote);
                    if (node.textContent !== value) { node.textContent = value; }
                });
                return;
            }
            panel.classList.add('is-conflict');
            panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Draft conflict'); panel.setAttribute('aria-live', 'off'); panel.textContent = '';
            var message = document.createElement('p'); message.textContent = 'Draft conflict detected.';
            message.setAttribute('role', 'status');
            var differences = document.createElement('p'); differences.setAttribute('data-draft-differences', ''); differences.textContent = differenceText;
            panel.appendChild(message); panel.appendChild(differences);
            var copies = document.createElement('div'); copies.className = 'composer-draft-copies';
            [ [local, 'In this browser'], [remote, 'On the server'] ].forEach(function (entry) {
                var section = document.createElement('section'); section.setAttribute('role', 'region'); section.setAttribute('aria-label', entry[1]);
                var heading = document.createElement('h3'); heading.className = 'composer-draft-heading'; heading.textContent = entry[1]; section.appendChild(heading);
                var list = document.createElement('dl');
                names.forEach(function (name) {
                    var dt = document.createElement('dt'); dt.textContent = labels[name];
                    var dd = document.createElement('dd');
                    var valueNode = dd;
                    if (name === 'body') {
                        var pre = document.createElement('pre'); pre.className = 'composer-draft-body'; pre.tabIndex = 0;
                        pre.setAttribute('aria-label', entry[1] + ' body'); pre.textContent = display(name, entry[0]); dd.appendChild(pre); valueNode = pre;
                    } else { dd.textContent = display(name, entry[0]); }
                    valueNode.setAttribute('data-draft-field', name); valueNode.setAttribute('data-draft-side', entry[0] === local ? 'local' : 'server');
                    list.appendChild(dt); list.appendChild(dd);
                });
                section.appendChild(list); copies.appendChild(section);
            });
            panel.appendChild(copies);
            var actions = document.createElement('div'); actions.className = 'composer-draft-sync-actions';
            function choice(label, handler) {
                var button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-secondary btn-small';
                button.textContent = label; button.addEventListener('click', handler); actions.appendChild(button);
            }
            choice('Keep local', function () { paused = true; conflictServer = null; showStatus('Kept local draft in this browser; server draft unchanged.'); });
            choice('Keep server', function () {
                var selected = conflictServer || server;
                var latest = serverDraftState(selected);
                applyDraftSnapshot(form, form._rbComposerAdapter || adapter, latest);
                acceptServer(selected);
                writeLocalDraft(localKey, current());
                if (form._rbDraftDidRestore) { form._rbDraftDidRestore(); }
                paused = false; conflictServer = null; queued = false; updateDiscard(); showStatus('Loaded server draft.');
            });
            choice('Save local as next revision', function () {
                paused = false; conflictServer = null; queued = false;
                if (timer) { clearTimeout(timer); timer = null; }
                saveWithRevision(current());
            });
            panel.appendChild(actions);
        }
        function requestDiscard(id, version, keepalive) {
            var data = new FormData();
            data.append('revision', String(version)); data.append('draft_id', String(id));
            return request('POST', '/discard', data, keepalive);
        }
        function rememberDiscard() {
            var source = serverDraftSource(acceptedServer);
            // A Discard during the initial load has no row or write to name
            // yet. Only then does the held content identify the copy to erase.
            var state = !source && !savingToken ? heldDraft : null;
            if (!source && !savingToken && !state) { return; }
            // A navigation can interrupt the acknowledgement of an autosave or
            // the initial load. The next mount may retry only this row/revision,
            // this exact write, or a server copy identical to the held content.
            try { sessionStorage.setItem(discardKey, JSON.stringify({ source: source, write: savingToken, state: state })); } catch (e) {}
        }
        function forgetDiscard() {
            try { sessionStorage.removeItem(discardKey); } catch (e) {}
        }
        function forgetHeldContentDiscard() {
            // Once this page saves new words, an older content-identified
            // discard must never match an identical later save and erase it.
            try {
                var intent = JSON.parse(sessionStorage.getItem(discardKey));
                if (intent && intent.state) { forgetDiscard(); }
            } catch (e) {}
        }
        function recoveringDiscard(server) {
            try {
                var intent = JSON.parse(sessionStorage.getItem(discardKey));
                if (!intent) { return false; }
                if (server && (intent.source === serverDraftSource(server)
                    || (intent.write && server.metadata && intent.write === server.metadata.save_token)
                    || (intent.state && sameFormState(intent.state, serverDraftState(server))))) { return true; }
                // A different server copy was never discarded here; load it normally.
                if (server || !intent.write) { sessionStorage.removeItem(discardKey); }
            } catch (e) {}
            return false;
        }
        function sendDiscard(explicit) {
            var failure = explicit ? 'Could not discard the server draft. It may still be in Drafts.'
                : 'Your browser copy is kept; server draft sync is unavailable.';
            writing = true;
            return requestDiscard(draftId, revision, explicit).then(function (r) { return r.json().then(function (j) { return {status:r.status, json:j}; }); })
                .then(function (res) {
                    if (res.status === 409) { renderConflict(res.json.server); }
                    else if (res.status >= 200 && res.status < 300) {
                        revision = 0; draftId = 0; acceptServer(null); showStatus('');
                        forgetDiscard();
                    } else { showStatus(failure); }
                }).catch(function () { showStatus(failure); })
                .then(finishWrite);
        }
        function finishWrite() {
            writing = false;
            if (discardRequested) {
                discardRequested = false;
                var discarded = heldDraft;
                heldDraft = null;
                if (acceptedServer && draftId) { sendDiscard(true); return; }
                if (conflictServer && discarded && sameFormState(discarded, serverDraftState(conflictServer))) {
                    // The conflicting row is exactly the copy already held for
                    // discard, so its newer revision is safe to commit against.
                    acceptServer(conflictServer);
                    conflictServer = null;
                    paused = false;
                    sendDiscard(true);
                    return;
                }
                if (conflictServer) { renderConflict(conflictServer); }
                else { showStatus(''); }
            }
            if (alive && queued && !paused && !heldDraft) { queued = false; saveCurrent(); }
        }
        function saveWithRevision(snapshot) {
            if (!alive) { return; }
            if (writing || loading) { queued = true; return; }
            var data = new FormData();
            data.append('draft_id', String(draftId));
            data.append('revision', String(revision)); data.append('title', Object.prototype.hasOwnProperty.call(snapshot.fields, 'title') ? snapshot.fields.title : draftLabel(context));
            data.append('body', snapshot.body);
            var submission = form.querySelector('input[name="idempotency_key"]');
            savingToken = window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID()
                : Date.now() + '-' + Math.random().toString(36).slice(2);
            data.append('metadata', JSON.stringify({ context: context, path: location.pathname, submission: submission ? submission.value : '', save_token: savingToken, state: { version: 1, fields: snapshot.fields } }));
            writing = true;
            return request('POST', '', data).then(function (r) { return r.json().then(function (j) { return {status:r.status, json:j}; }); })
                .then(function (res) {
                    if (res.status === 409) { renderConflict(res.json.server); return; }
                    if (res.status === 422) {
                        var messages = res.json.messages || {}, first = Object.keys(messages)[0];
                        showStatus(first ? messages[first] : 'Your browser copy is kept; server draft sync rejected this change.'); return;
                    }
                    if (res.status >= 200 && res.status < 300 && res.json.draft) {
                        revision = parseInt(res.json.draft.revision, 10) || revision;
                        draftId = parseInt(res.json.draft.id, 10) || draftId;
                        acceptServer(res.json.draft);
                        if (!discardRequested && !heldDraft) { forgetHeldContentDiscard(); }
                        var isCurrent = sameDraftState(snapshot, heldDraft || current());
                        showStatus(isCurrent ? 'Saved to server drafts.' : 'Saved an earlier version; syncing your latest edits.');
                        if (!isCurrent && !heldDraft) { queued = true; }
                    } else { showStatus('Your browser copy is kept; server draft sync is unavailable.'); }
                }).catch(function () { showStatus('Your browser copy is kept; server draft sync is unavailable.'); })
                .then(function () { savingToken = ''; finishWrite(); });
        }
        function saveCurrent() {
            if (paused || form._rbApplyingDraft || form._rbSubmitting || !alive) { return; }
            if (writing || loading) { queued = true; return; }
            if (heldDraft) { return; }
            var snapshot = current();
            if (!draftHasContent(snapshot)) { if (revision) { sendDiscard(false); } return; }
            saveWithRevision(snapshot);
        }
        function scheduleSave() {
            editedSinceOpen = true;
            if (conflictServer) { renderConflict(conflictServer); }
            if (paused || form._rbApplyingDraft) { return; }
            if (timer) { clearTimeout(timer); }
            timer = setTimeout(saveCurrent, 800);
        }
        request('GET', '').then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
            if (!alive && !discardRequested) { return; }
            var server = j && j.draft;
            var retryDiscard = !!j && recoveringDiscard(server);
            if (!server) { acceptServer(null); if (localAtOpen && draftHasContent(current())) { queued = true; } return; }
            revision = parseInt(server.revision, 10) || 0;
            draftId = parseInt(server.id, 10) || 0;
            if (retryDiscard) {
                acceptServer(server);
                discardRequested = true;
                return;
            }
            if (heldDraft) {
                // The load may finish after Discard. Never refill the cleared
                // editor or claim a different server copy as the held draft.
                if (sameFormState(heldDraft, serverDraftState(server))) { acceptServer(server); }
                else { renderConflict(server); }
                return;
            }
            var pending = pendingDraftSubmits();
            if (pending.some(function (item) {
                return item && item.user === draftUser() && item.context === context
                    && (server.metadata && item.submission === server.metadata.submission
                        || item.draft_source && item.draft_source === serverDraftSource(server))
                    && sameDraftBody(item.body, server.body)
                    && (!item.state || sameDraftState(item.state, serverDraftState(server)))
                    && completedSuccessor(item, pending);
            })) {
                // A late autosave may outlive a confirmed send (or a confirmed
                // edited successor). Clear only the row/revision just recognized.
                queued = true;
                return;
            }
            var remote = serverDraftState(server), local = current();
            var prefilledOnly = !localAtOpen && form.querySelector('[data-compose-prefilled-tag]') && !local.body
                && !local.fields.title && !local.fields.is_anonymous;
            var rejected = !!form.closest('[data-compose-rejected]');
            if (!rejected && (!draftHasContent(local) || prefilledOnly) && !editedSinceOpen) {
                applyDraftSnapshot(form, form._rbComposerAdapter || adapter, remote);
            } else if (!rejected && localAtOpen && localAtOpen.version === 0 && sameDraftBody(local.body, remote.body)) {
                var missing = {};
                draftFieldNames.forEach(function (name) {
                    if (!touchedFields[name] && JSON.stringify(local.fields[name]) === JSON.stringify(initial.fields[name]) && Object.prototype.hasOwnProperty.call(remote.fields, name)) { missing[name] = remote.fields[name]; }
                });
                form._rbApplyingDraft = true; applyDraftFields(form, {fields:missing}); form._rbApplyingDraft = false;
            }
            local = current();
            if (!sameFormState(local, remote)) { renderConflict(server); return; }
            acceptServer(server);
            writeLocalDraft(localKey, local);
            if (form._rbDraftDidRestore) { form._rbDraftDidRestore(); }
            updateDiscard(); showStatus('Loaded server draft.');
        }).catch(function () {}).then(function () { loading = false; finishWrite(); });
        function suspend() {
            queued = false;
            if (timer) { clearTimeout(timer); timer = null; }
        }
        addCleanup(form, function () { alive = false; if (timer) { clearTimeout(timer); } });
        return {
            input: scheduleSave,
            prepareSubmission: function () {
                // Acknowledging a row does not make later edits that row's
                // snapshot. Keep completion lineage out of content identity.
                if (acceptedServer) { setDraftSource(form, sameDraftState(current(), serverDraftState(acceptedServer)) ? acceptedServer : null); }
            },
            suspend: suspend,
            holdDiscard: function (snapshot) {
                heldDraft = snapshot;
                suspend();
                if (panel) { panel.hidden = true; }
            },
            undoDiscard: function (snapshot) {
                heldDraft = null;
                if (conflictServer) { renderConflict(conflictServer); }
                else if (panel) { panel.hidden = panel.textContent === ''; }
                if (!acceptedServer || !sameFormState(snapshot, serverDraftState(acceptedServer))) { scheduleSave(); }
            },
            discard: function (departing) {
                discardRequested = true;
                rememberDiscard();
                if (!writing && !loading) { finishWrite(); }
                else if (departing && acceptedServer) {
                    // An in-flight save can advance the revision before this
                    // document goes away. Only the known version may be erased.
                    requestDiscard(acceptedServer.id, acceptedServer.revision, true).catch(function () {});
                }
            }
        };
    }
    var pendingDraftSubmitKey = 'rb-draft:pending-submits';
    function pendingDraftSubmits() {
        try {
            var raw = sessionStorage.getItem(pendingDraftSubmitKey);
            var parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }
    function writePendingDraftSubmits(items) {
        try {
            if (items.length) { sessionStorage.setItem(pendingDraftSubmitKey, JSON.stringify(items)); }
            else { sessionStorage.removeItem(pendingDraftSubmitKey); }
        } catch (e) {}
    }
    function completedSuccessor(item, items) {
        for (var i = 0; item && i <= items.length; i++) {
            if (item.completed) { return true; }
            var next = item.superseded_by;
            if (!next) { return false; }
            item = items.find(function (candidate) {
                return candidate && candidate.user === item.user && candidate.context === item.context && candidate.submission === next;
            });
        }
        return false;
    }
    function rememberPendingDraftSubmit(key, context, submission, body, content, state, source) {
        var items = pendingDraftSubmits().filter(function (item) { return item && item.submission !== submission; });
        items.push({ key: key, context: context, user: draftUser(), submission: submission, body: body, content: content, state: state, draft_source: source || '', at: Date.now() });
        writePendingDraftSubmits(items.slice(-20));
    }
    function clearCompletedDraftSubmits() {
        var receiptNode = document.querySelector('[data-composer-completion]');
        if (!receiptNode) { return; }
        var receipt;
        try { receipt = JSON.parse(receiptNode.getAttribute('data-composer-completion')); } catch (e) { return; }
        if (!receipt || !receipt.context || !receipt.submission) { return; }
        var pending = pendingDraftSubmits();
        var currentUser = draftUser();
        pending.forEach(function (item) {
            if (!item || item.user !== currentUser || item.context !== receipt.context
                || item.submission !== receipt.submission || typeof item.body !== 'string') { return; }
            item.completed = true;
            // Another tab may already have saved a newer draft in this context.
            try {
                var storedState = parseDraftState(storageRead(draftStateKey(item.key)));
                if (storedState && (!item.state || !sameDraftState(storedState, item.state))) { return; }
                if (sameDraftBody(localStorage.getItem(item.key), item.body)) { removeLocalDraft(item.key); }
            } catch (e) {}
        });
        // Keep the receipt in this tab for history-restored composer instances.
        writePendingDraftSubmits(pending);
    }
    function migrateAnonDrafts(who) {
        if (who === 'anon') { return; }
        try {
            var anonPrefix = 'rb-draft:anon:';
            var keys = [];
            for (var n = 0; n < localStorage.length; n++) { keys.push(localStorage.key(n)); }
            for (var i = keys.length - 1; i >= 0; i--) {
                var key = keys[i];
                var statePrefix = 'rb-draft-state:anon:';
                if (!key || key.indexOf(anonPrefix) !== 0 && key.indexOf(statePrefix) !== 0) { continue; }
                var context = key.slice(key.indexOf(anonPrefix) === 0 ? anonPrefix.length : statePrefix.length);
                key = draftKeyFor('anon', context);
                var target = draftKeyFor(who, context);
                if (!readLocalDraft(target)) {
                    var anonymous = readLocalDraft(key);
                    if (anonymous) { writeLocalDraft(target, anonymous); }
                }
                removeLocalDraft(key);
            }
        } catch (e) {}
    }
    function wireDrafts(form, adapter) {
        var ta = adapter.ta;
        var who = draftUser();
        var context = draftContext(form);
        rememberHistorySubmission(form, context, true);
        migrateAnonDrafts(who);
        var key = draftKeyFor(who, context);
        var saved = readLocalDraft(key);
        var earlyEdit = form._rbEditedBeforeEnhance || form._rbEarlyDraftEdits && Object.keys(form._rbEarlyDraftEdits).length > 0;
        // An explicit server Resume must still offer a divergent browser copy,
        // while a 422 re-render keeps its authoritative rejected input intact.
        var restoredLocal = saved && !form.closest('[data-compose-rejected]') && (!adapter.getMarkdown() || earlyEdit || new URLSearchParams(location.search).has('draft'));
        if (restoredLocal) { applyDraftSnapshot(form, adapter, saved, true); }
        // A reload can lose its history token while a lazy rich editor loads.
        // Reuse only the latest unresolved attempt whose complete saved copy
        // was actually restored; a later completed/different attempt wins.
        var attempts = pendingDraftSubmits().filter(function (item) { return item && item.user === who && item.context === context; });
        var latest = attempts[attempts.length - 1];
        if (restoredLocal && latest && !completedSuccessor(latest, attempts)
            && (latest.state && saved.version === 1 ? sameDraftState(saved, latest.state) : !latest.state && sameDraftBody(saved.body, latest.body))) {
            var identity = form.querySelector('input[name="idempotency_key"]');
            if (identity) { identity.value = latest.submission; rememberHistorySubmission(form, context, false); }
        }
        var lastState = draftSnapshot(form, adapter.getMarkdown());
        if (earlyEdit) { writeLocalDraft(key, lastState); }
        var status = shellPart(form, '[data-composer-draft-slot]');
        var message = shellPart(form, '[data-composer-draft-message]');
        var discardSlot = shellPart(form, '[data-composer-discard-slot]');
        var undoSlot = shellPart(form, '[data-composer-undo-slot]');
        var undo = undoSlot && undoSlot.querySelector('button');
        var pendingDiscard = null;
        function updateDiscard() {
            if (!message || !undo || !discardSlot) { return; }
            var hasSaved = !!readLocalDraft(key);
            var hasDraft = hasSaved || draftHasContent(draftSnapshot(form, (form._rbComposerAdapter || adapter).getMarkdown()));
            var text = pendingDiscard ? 'Draft discarded' : hasDraft ? (hasSaved ? 'Draft saved' : 'Unsaved draft') : '';
            if (message.textContent !== text) { message.textContent = text; }
            status.hidden = !text;
            undoSlot.hidden = !pendingDiscard;
            discardSlot.hidden = !!pendingDiscard || !hasDraft;
        }
        function closeDiscardWindow() {
            var pending = pendingDiscard;
            pendingDiscard = null;
            clearTimeout(pending.timer);
            return pending;
        }
        function pauseDiscardWindow() {
            var pending = pendingDiscard;
            if (!pending || pending.timer === null) { return; }
            pending.remaining = Math.max(0, pending.deadline - Date.now());
            clearTimeout(pending.timer);
            pending.timer = null;
        }
        function resumeDiscardWindow() {
            var pending = pendingDiscard;
            if (!pending || pending.hovered || document.activeElement === undo || pending.timer !== null) { return; }
            pending.deadline = Date.now() + pending.remaining;
            pending.timer = setTimeout(function () {
                pending.timer = null;
                commitDiscard(false);
            }, pending.remaining);
        }
        function commitDiscard(departing) {
            if (!pendingDiscard) { return; }
            var pending = closeDiscardWindow();
            var restoreFocus = !departing && document.activeElement === undo;
            // Another tab can replace this browser's saved copy during Undo.
            var stored = storedDraft(key);
            if (pending.local && stored.body === pending.local.body && stored.state === pending.local.state) {
                removeLocalDraft(key);
            }
            if (serverDrafts) { serverDrafts.discard(departing); }
            updateDiscard();
            if (restoreFocus) { (form._rbComposerAdapter || adapter).focus(); }
        }
        form._rbDraftDidRestore = function () { lastState = draftSnapshot(form, (form._rbComposerAdapter || adapter).getMarkdown()); };
        var serverDrafts = serverDraftsEnabled() ? wireServerDrafts(form, adapter, key, context, updateDiscard) : null;
        if (undo && discardSlot) {
            listenWithCleanup(form, undo, 'focus', pauseDiscardWindow);
            listenWithCleanup(form, undo, 'blur', resumeDiscardWindow);
            listenWithCleanup(form, undo, 'pointerenter', function (event) {
                if (event.pointerType === 'touch' || !pendingDiscard) { return; }
                pendingDiscard.hovered = true;
                pauseDiscardWindow();
            });
            listenWithCleanup(form, undo, 'pointerleave', function (event) {
                if (event.pointerType === 'touch' || !pendingDiscard) { return; }
                pendingDiscard.hovered = false;
                resumeDiscardWindow();
            });
            listenWithCleanup(form, discardSlot.querySelector('button'), 'click', function () {
                var active = form._rbComposerAdapter || adapter;
                var snapshot = draftSnapshot(form, active.getMarkdown());
                var stored = storedDraft(key);
                var local = sameDraftState(decodeLocalDraft(stored), snapshot) ? stored : null;
                pendingDiscard = { snapshot: snapshot, local: local, timer: null, remaining: 10000, deadline: 0, hovered: false };
                if (serverDrafts) { serverDrafts.holdDiscard(snapshot); }
                applyDraftSnapshot(form, active, { body: '', fields: {title:'',to:'',is_anonymous:false,tag_ids:[]} });
                lastState = draftSnapshot(form, ta.value);
                updateDiscard();
                undo.focus();
                resumeDiscardWindow();
            });
            listenWithCleanup(form, undo, 'click', function () {
                var pending = closeDiscardWindow();
                var active = form._rbComposerAdapter || adapter;
                applyDraftSnapshot(form, active, pending.snapshot);
                // Milkdown updates the textarea before it replaces its document.
                lastState = draftSnapshot(form, ta.value);
                if (!readLocalDraft(key)) { writeLocalDraft(key, lastState); }
                if (serverDrafts) { serverDrafts.undoDiscard(lastState); }
                updateDiscard();
                requestAnimationFrame(function () {
                    if (!form._rbComposerDestroyed && (document.activeElement === document.body || document.activeElement === undo)) { active.focus(); }
                });
            });
            function discardOnExit() { commitDiscard(true); }
            listenWithCleanup(form, window, 'pagehide', discardOnExit);
            addCleanup(form, discardOnExit);
            updateDiscard();
        }
        // The one-use server Resume URL can become unavailable after a send
        // commits. Once its permitted form is hydrated, keep the same history
        // entry and tokens at the ordinary composer URL so Back/reload can
        // restore an uncertain local attempt even after that row was removed.
        var sourceInput = form.querySelector('input[name="draft_source"]');
        var resumeUrl = new URL(location.href);
        if (sourceInput && resumeUrl.searchParams.get('draft') === sourceInput.value.split(':')[0]) {
            resumeUrl.searchParams.delete('draft');
            try { history.replaceState(history.state, '', resumeUrl.pathname + resumeUrl.search + resumeUrl.hash); } catch (e) {}
        }
        if (serverDrafts && earlyEdit) { serverDrafts.input(); }
        function persistDraft() {
            var active = form._rbComposerAdapter || adapter;
            var markdown = active.getMarkdown();
            // Rich adapters emit again when a programmatic clear settles. Keep
            // another tab's saved text until this form receives a new edit.
            if (form._rbApplyingDraft || form._rbRestoringCompletedDraft || (form._rbCompletedDraftClear && markdown === '')) { updateDiscard(); return; }
            var snapshot = draftSnapshot(form, markdown);
            if (sameDraftState(snapshot, lastState)) { return; }
            commitDiscard(false);
            lastState = snapshot;
            form._rbCompletedDraftClear = false;
            writeLocalDraft(key, snapshot);
            if (serverDrafts) { serverDrafts.input(); }
            updateDiscard();
        }
        adapter.onChange(persistDraft);
        function persistWrapper() {
            if (form._rbApplyingDraft) { return; }
            var board = draftControl(form, 'board_id');
            if (board && board.value) {
                delete board._rbUnavailableDraftBoard;
                var note = form.querySelector('[data-draft-board-unavailable]');
                if (note) { note.remove(); }
            }
            // Let delegated destination/recipient handlers finish their field gates.
            Promise.resolve().then(persistDraft);
        }
        listenWithCleanup(form, form, 'input', persistWrapper);
        listenWithCleanup(form, form, 'change', persistWrapper);
        function rotateEditedSubmission() {
            if (form._rbApplyingDraft || form._rbRestoringCompletedDraft || (form._rbCompletedDraftClear && !(form._rbComposerAdapter || adapter).getMarkdown())) { return; }
            var input = form.querySelector('input[name="idempotency_key"]');
            var active = form._rbComposerAdapter || adapter;
            var pending = pendingDraftSubmits(), changed = false;
            pending.forEach(function (item) {
                if (item && !item.completed && item.user === who && item.context === context && input
                    && item.submission === input.value && item.content
                    && item.content !== submissionContent(form, active.getMarkdown())) {
                    stampIdempotency(form, true);
                    item.superseded_by = input.value;
                    changed = true;
                    rememberHistorySubmission(form, context, false);
                }
            });
            if (changed) {
                writePendingDraftSubmits(pending);
                // Some cancelled native navigations retain this document without
                // pageshow. A deliberate edit has a fresh submission identity;
                // restore its controls while preserving the normal upload gate.
                if (form._rbSubmitting && form._rbSubmitController) { form._rbSubmitController.restore(); }
            }
        }
        adapter.onChange(rotateEditedSubmission);
        listenWithCleanup(form, form, 'input', rotateEditedSubmission);
        listenWithCleanup(form, form, 'change', rotateEditedSubmission);
        function rotateEvictedSubmission() {
            var input = form.querySelector('input[name="idempotency_key"]');
            if (input && input.value === form._rbLastSubmittedToken && !pendingDraftSubmits().some(function (item) {
                return item && item.user === who && item.context === context && item.submission === input.value;
            })) {
                stampIdempotency(form, true);
                rememberHistorySubmission(form, context, false);
            }
        }
        form._rbDraftController = { restore: function () {
            var input = form.querySelector('input[name="idempotency_key"]');
            pendingDraftSubmits().forEach(function (item) {
                if (!item || item.user !== who || item.context !== context || !input || !item.submission) { return; }
                var active = form._rbComposerAdapter || adapter;
                if (!item.completed || item.submission !== input.value) { return; }
                var matches = item.state ? sameDraftState(draftSnapshot(form, active.getMarkdown()), item.state)
                    : sameDraftBody(active.getMarkdown(), item.body) || sameDraftBody(ta.value, item.body);
                if (matches) {
                    form._rbRestoringCompletedDraft = true;
                    form._rbCompletedDraftClear = true;
                    applyDraftSnapshot(form, active, {body:'',fields:{title:'',to:'',is_anonymous:false,tag_ids:[]}});
                    form._rbRestoringCompletedDraft = false;
                    stampIdempotency(form, true);
                } else { stampIdempotency(form, true); }
                rememberHistorySubmission(form, context, false);
            });
            rotateEvictedSubmission();
            rotateEditedSubmission();
            updateDiscard();
        } };
        form.addEventListener('submit', function (event) {
            if (event.defaultPrevented) { return; }
            commitDiscard(false);
            if (serverDrafts) { serverDrafts.prepareSubmission(); serverDrafts.suspend(); }
            rotateEvictedSubmission();
            rotateEditedSubmission();
            var active = form._rbComposerAdapter || adapter;
            var input = form.querySelector('input[name="idempotency_key"]');
            form._rbLastSubmittedToken = input ? input.value : '';
            // Only a matching server receipt may clear this exact submitted body.
            var source = form.querySelector('input[name="draft_source"]');
            rememberPendingDraftSubmit(key, context, input ? input.value : '', active.getMarkdown(), submissionContent(form, active.getMarkdown()), draftSnapshot(form, active.getMarkdown()), source ? source.value : '');
            updateDiscard();
        });
    }

    function draftResumeHref(context, state) {
        var m = context.match(/^\/t\/(\d+)\/reply$/);
        if (m) { return '/t/' + m[1] + '?resume=local#reply'; }
        m = context.match(/^\/messages\/(\d+)$/);
        if (m) { return context + '?resume=local'; }
        if (context === '/messages') { return '/messages/new?resume=local'; }
        if (context === '/threads') { return '/compose?resume=local' + (state && /^\d+$/.test(state.fields.board_id || '') ? '&board_id=' + encodeURIComponent(state.fields.board_id) : ''); }
        return '';
    }
    function draftLabel(context) {
        if (context === '/threads') { return 'New topic'; }
        if (context === '/messages') { return 'New direct message'; }
        if (/^\/messages\/\d+$/.test(context)) { return 'Direct-message reply'; }
        if (/^\/t\/\d+\/reply$/.test(context)) { return 'Thread reply'; }
        if (/^\/posts\/\d+\/edit$/.test(context)) { return 'Post edit'; }
        return 'Saved draft';
    }
    function renderDraftsPage() {
        var host = document.querySelector('[data-local-drafts-list]');
        var embedded = !!host;
        if (!host) {
            host = document.querySelector('[data-drafts-list]');
            if (host && host.hasAttribute('data-server-drafts')) { return; }
        }
        if (!host || !draftsEnabled()) { return; }
        var who = draftUser();
        migrateAnonDrafts(who);
        var prefix = 'rb-draft:' + who + ':';
        var statePrefix = 'rb-draft-state:' + who + ':';
        var drafts = [];
        try {
            var seen = {};
            for (var i = 0; i < localStorage.length; i++) {
                var key = localStorage.key(i);
                if (!key || key.indexOf(prefix) !== 0 && key.indexOf(statePrefix) !== 0) { continue; }
                var context = key.slice(key.indexOf(prefix) === 0 ? prefix.length : statePrefix.length);
                if (seen[context]) { continue; } seen[context] = true;
                key = draftKeyFor(who, context);
                var state = readLocalDraft(key);
                if (!draftHasContent(state)) { continue; }
                drafts.push({ key: key, context: context, body: state.body, state: state });
            }
        } catch (e) {}
        drafts.sort(function (a, b) { return a.context.localeCompare(b.context); });
        host.innerHTML = '';
        if (!drafts.length) {
            var empty = document.createElement('p');
            empty.className = 'muted empty';
            empty.textContent = embedded ? 'No browser-local drafts in this browser.' : 'No saved drafts in this browser.';
            host.appendChild(empty);
            return;
        }
        var list = host;
        if (embedded) {
            list = document.createElement('ul');
            // Slice 17: the /drafts pane's own vocabulary, so a browser-local
            // draft is the same row shape as a server draft. It used to borrow
            // `.report-*` from the moderation queue.
            list.className = 'account-draft-list';
            host.appendChild(list);
        }
        drafts.forEach(function (d) {
            var card = document.createElement(embedded ? 'li' : 'article');
            card.className = embedded ? 'account-draft-row' : 'card';
            card.setAttribute('data-local-draft-row', '1');

            var main = null;
            if (embedded) {
                main = document.createElement('span');
                main.className = 'account-draft-main';
                var dest = document.createElement('span');
                dest.className = 'account-draft-dest';
                dest.textContent = draftLabel(d.context);
                main.appendChild(dest);
            }

            // On /drafts the label is a row title, not a section heading: the
            // server rows opposite it are not headings either, and emitting an
            // <h2> per draft put every draft into the page's heading outline.
            var h = document.createElement(embedded ? 'span' : 'h2');
            if (embedded) { h.className = 'account-draft-title'; }
            h.textContent = d.state.fields.title || draftLabel(d.context);
            var p = null;
            if (!embedded) {
                p = document.createElement('p');
                p.className = 'muted';
                p.textContent = draftLabel(d.context);
            }
            var pre = document.createElement(embedded ? 'p' : 'pre');
            pre.className = embedded ? 'account-draft-snippet' : 'draft-preview';
            pre.textContent = d.body.length > (embedded ? 240 : 500)
                ? d.body.slice(0, embedded ? 240 : 500) + '...'
                : d.body;

            var meta = null;
            if (embedded) {
                meta = document.createElement('span');
                meta.className = 'account-draft-meta';
                var chip = document.createElement('span');
                chip.className = 'account-draft-chip';
                chip.textContent = 'Local';
                meta.appendChild(chip);
            }

            var actions = document.createElement(embedded ? 'span' : 'p');
            actions.className = embedded ? 'account-draft-actions' : 'form-actions';
            var href = draftResumeHref(d.context, d.state);
            if (href) {
                var resume = document.createElement('a');
                resume.className = embedded ? 'btn btn-secondary btn-small' : 'btn btn-small';
                resume.href = href;
                resume.textContent = 'Resume';
                actions.appendChild(resume);
            }
            var discard = document.createElement('button');
            discard.type = 'button';
            discard.className = embedded ? 'linkbtn danger' : 'btn btn-secondary btn-small';
            discard.textContent = embedded ? 'Remove local copy' : 'Discard';
            discard.addEventListener('click', function () {
                removeLocalDraft(d.key);
                card.remove();
                if (!host.querySelector('[data-local-draft-row]')) { renderDraftsPage(); }
            });
            actions.appendChild(discard);

            if (embedded) {
                main.appendChild(h);
                main.appendChild(pre);
                main.appendChild(meta);
                card.appendChild(main);
                card.appendChild(actions);
            } else {
                card.appendChild(h);
                if (p) { card.appendChild(p); }
                card.appendChild(pre);
                card.appendChild(actions);
            }
            list.appendChild(card);
        });
    }

    // ---- Image paste / drag-drop upload (P3-04) ---------------------------
    function insertAtCursor(ta, text) {
        var s = ta.selectionStart;
        ta.value = ta.value.slice(0, s) + text + ta.value.slice(ta.selectionEnd);
        ta.selectionStart = ta.selectionEnd = s + text.length;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function replaceRange(ta, start, end, text) {
        ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
        ta.selectionStart = ta.selectionEnd = start + text.length;
        ta.focus();
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function replaceOnce(ta, from, to) {
        var idx = ta.value.indexOf(from);
        if (idx < 0) { return false; }
        ta.value = ta.value.slice(0, idx) + to + ta.value.slice(idx + from.length);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
    }
    function markdownAlt(alt) {
        // Escape backslash and both brackets in one pass (so inserted escapes
        // are not re-processed) to keep the ![alt](url) image syntax intact.
        return (alt || '').replace(/[\r\n]+/g, ' ').replace(/[\\\[\]]/g, '\\$&');
    }
    function imageMarkdown(url, alt) {
        return '![' + markdownAlt(alt) + '](' + url + ')';
    }
    function uploadPurpose(form) {
        var action = form.getAttribute('action') || '';
        return action.indexOf('/messages') === 0 ? 'dm' : 'post';
    }
    function uploadTray(form) {
        return shellPart(form, '[data-composer-upload-tray]');
    }
    function moveMarkdownSnippet(adapter, moving, anchor, before) {
        if (!moving || !anchor || moving === anchor) { return false; }
        if (!adapter || typeof adapter.getMarkdown !== 'function' || typeof adapter.setMarkdown !== 'function') { return false; }
        var v = adapter.getMarkdown();
        var mi = v.indexOf(moving);
        if (mi < 0 || v.indexOf(anchor) < 0) { return false; }
        v = v.slice(0, mi) + v.slice(mi + moving.length);
        var ai = v.indexOf(anchor);
        if (ai < 0) { return false; }
        var insertAt = before ? ai : ai + anchor.length;
        adapter.setMarkdown(v.slice(0, insertAt) + moving + v.slice(insertAt));
        return true;
    }
    // A scanner for our image references, not a client Markdown renderer. Keep
    // offsets intact while excluding code; the server AST guard is authoritative.
    function composerImageReferences(markdown) {
        function mask(value) { return value.replace(/[^\n]/g, ' '); }
        var fence = null;
        var source = markdown.split('\n').map(function (line) {
            // Recognize code inside quote/list containers without changing the
            // source offsets used for canonical replacement.
            var content = line, quoteDepth = 0, quote;
            while ((quote = content.match(/^ {0,3}>[ \t]?/))) {
                content = content.slice(quote[0].length); quoteDepth++;
            }
            if (fence && (fence.quoteDepth !== quoteDepth
                || (content.trim() && content.match(/^ */)[0].length < fence.indent))) { fence = null; }
            if (fence) {
                if (new RegExp('^ {0,3}' + fence.char + '{' + fence.length + ',}\\s*$').test(content.slice(fence.indent))) { fence = null; }
                return mask(line);
            }
            var list = content.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+/);
            var indent = list ? list[0].length : 0;
            var opening = content.slice(indent).match(/^ {0,3}(`{3,}|~{3,})/);
            if (opening) { fence = { char: opening[1][0], length: opening[1].length, quoteDepth: quoteDepth, indent: indent }; return mask(line); }
            return /^( {4}|\t)/.test(content) ? mask(line) : line;
        }).join('\n').replace(/(`+)([\s\S]*?)\1(?!`)/g, mask);
        var result = [];
        var pattern = /!\[((?:\\.|[^\]\\])*)\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
        var match;
        while ((match = pattern.exec(source))) {
            var slashCount = 0;
            for (var pos = match.index - 1; pos >= 0 && source[pos] === '\\'; pos--) { slashCount++; }
            if (slashCount % 2) { continue; }
            result.push({ src: match[2], markdown: markdown.slice(match.index, pattern.lastIndex), index: match.index,
                alt: match[1].replace(/\\([\\\[\]])/g, '$1') });
        }
        return result;
    }
    function wireUploads(form, adapter) {
        var tray = uploadTray(form);
        if (!tray || form._rbUploadController) { return; }
        var records = [];
        var destroyed = false;
        var pendingChoice = null;
        var maximum = Number(form.getAttribute('data-upload-max-bytes')) || 5242880;
        var summary = shellPart(form, '[data-composer-upload-summary]');
        var hint = shellPart(form, '[data-composer-upload-hint]');
        if (hint) { hint.hidden = false; }
        function active() { return form._rbComposerAdapter || adapter; }
        function references() { return composerImageReferences(active().getMarkdown()); }
        function reference(src) { return references().find(function (item) { return item.src === src; }); }
        function blocking(record) { return record.state !== 'ready' && record.state !== 'removed'; }
        function message() {
            return records.some(function (record) { return record.state === 'failed'; })
                ? 'An image needs attention. Retry, choose another image, or remove it before sending.'
                : 'Wait for attached images to finish, or remove them before sending.';
        }
        function notifyState() {
            var blocked = records.some(blocking);
            if (summary) { summary.textContent = blocked ? message() : ''; summary.hidden = !blocked; }
            form.dispatchEvent(new Event('retroboards:uploads-change'));
        }
        function invalidate(record) {
            record.generation++;
            record.attempt.abort();
            if (record.xhr) { record.xhr.abort(); untrackComposerRequest(form, record.xhr); record.xhr = null; }
            clearTimeout(record.retryTimer);
        }
        function live(record, generation) {
            return !destroyed && !form._rbComposerDestroyed && record.state !== 'removed'
                && record.generation === generation && !record.attempt.signal.aborted;
        }
        function render(record) {
            var ready = record.state === 'ready';
            var failed = record.state === 'failed';
            record.card.classList.toggle('is-complete', ready);
            record.card.classList.toggle('is-failed', failed);
            record.card.classList.toggle('is-uploading', !ready && !failed);
            record.card.dataset.uploadState = record.state;
            record.card._rbMarkdown = record.markdown || '';
            record.status.textContent = record.error || (ready ? 'Uploaded image ' + record.media.width + 'x' + record.media.height + '.'
                : record.state === 'removing' ? 'Removing image…'
                : record.state === 'verifying' ? 'Loading image preview…'
                : record.state === 'inserting' ? 'Adding image…' : 'Uploading ' + record.name + '…');
            record.progress.hidden = ready || failed || record.state === 'removing';
            record.alt.disabled = !record.media || !['ready', 'inserting'].includes(record.state);
            record.up.disabled = record.down.disabled = !ready;
            record.remove.disabled = record.state === 'removing';
            record.remove.setAttribute('aria-label', 'Remove ' + record.name);
            record.recover.hidden = !failed;
            record.recover.textContent = record.recovery === 'choose' ? 'Choose image' : record.recovery === 'remove' ? 'Retry removal' : 'Retry';
            record.recover.setAttribute('aria-label', record.recover.textContent + ' ' + record.name);
            record.recover.disabled = Date.now() < record.retryAt;
            record.recover.setAttribute('aria-describedby', record.status.id);
            if (failed && record.recover.disabled) {
                record.status.textContent += ' Retry available in ' + Math.ceil((record.retryAt - Date.now()) / 1000) + ' seconds.';
                clearTimeout(record.retryTimer);
                record.retryTimer = setTimeout(function () {
                    if (!destroyed && record.state === 'failed') { render(record); }
                }, Math.min(record.retryAt - Date.now(), 2147483647));
            }
            notifyState();
        }
        function fail(record, text, recovery) {
            invalidate(record);
            record.state = 'failed'; record.error = text; record.recovery = recovery || (record.file ? 'retry' : 'choose');
            render(record);
        }
        function node(tag, className, text) {
            var element = document.createElement(tag);
            element.className = className;
            if (text) { element.textContent = text; }
            return element;
        }
        function button(text) {
            var element = node('button', 'btn btn-secondary btn-small', text);
            element.type = 'button'; return element;
        }
        function create(file, restored) {
            var token = restored ? restored.src : 'rbup-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
            var record = { id: token, token: token, marker: restored ? restored.markdown : imageMarkdown(token, 'uploading…'),
                name: file && file.name || 'interrupted image', file: file, state: 'uploading', generation: 0,
                attempt: new AbortController(), xhr: null, media: null, markdown: '', error: '', retryAt: 0,
                recovery: file ? 'retry' : 'choose', edits: Promise.resolve(), altGeneration: 0 };
            record.card = node('div', 'composer-upload-chip composer-upload-card is-uploading');
            record.preview = node('img', 'composer-upload-thumb'); record.preview.alt = ''; record.preview.hidden = true;
            var meta = node('div', 'composer-upload-meta');
            record.label = node('div', 'composer-upload-name', record.name);
            record.status = node('div', 'composer-upload-status'); record.status.id = token + '-status';
            record.progress = document.createElement('progress'); record.progress.max = 100; record.progress.value = 0;
            record.progress.setAttribute('aria-label', 'Upload progress for ' + record.name);
            record.alt = node('input', 'input input-small'); record.alt.type = 'text'; record.alt.placeholder = 'Alt text';
            record.alt.setAttribute('aria-label', 'Image alt text'); record.alt.disabled = true;
            var actions = node('div', 'composer-upload-actions');
            record.up = button('Up'); record.down = button('Down'); record.recover = button('Retry'); record.remove = button('Remove');
            actions.append(record.up, record.down, record.recover, record.remove);
            meta.append(record.label, record.status, record.progress, record.alt, actions);
            record.card.append(record.preview, meta); tray.append(record.card);
            records.push(record);
            record.remove.addEventListener('click', function () { remove(record.id); });
            record.recover.addEventListener('click', function () {
                if (record.recovery === 'choose') { pendingChoice = record; input.multiple = false; input.click(); }
                else { retry(record.id); }
            });
            function move(before) {
                if (record.state !== 'ready') { return; }
                var sibling = before ? record.card.previousElementSibling : record.card.nextElementSibling;
                if (sibling && sibling.dataset.uploadState === 'ready'
                    && moveMarkdownSnippet(active(), record.markdown, sibling._rbMarkdown || '', before)) {
                    if (before) { tray.insertBefore(record.card, sibling); } else { tray.insertBefore(sibling, record.card); }
                }
            }
            record.up.addEventListener('click', function () { move(true); });
            record.down.addEventListener('click', function () { move(false); });
            record.alt.addEventListener('input', function () {
                if (!record.media || !['ready', 'inserting'].includes(record.state)) { return; }
                var value = record.alt.value, revision = ++record.altGeneration, generation = record.generation;
                record.state = 'inserting'; render(record);
                record.edits = record.edits.then(async function () {
                    if (!live(record, generation)) { return; }
                    var current = reference(record.media.url);
                    var markdown = imageMarkdown(record.media.url, value);
                    var replaced = current && await active().replacePendingUpload(current.markdown, markdown, { signal: record.attempt.signal });
                    if (!live(record, generation)) { return; }
                    if (!replaced) { fail(record, 'The image description could not be saved. Retry or remove the image.'); return; }
                    record.markdown = markdown; record.preview.alt = value;
                    if (revision === record.altGeneration) { record.state = 'ready'; render(record); }
                }).catch(function () { if (live(record, generation)) { fail(record, 'The image description could not be saved. Retry or remove the image.'); } });
            });
            render(record);
            return record;
        }
        async function remove(id) {
            var record = records.find(function (item) { return item.id === id; });
            if (!record || record.state === 'removed' || record.state === 'removing') { return; }
            invalidate(record); record.attempt = new AbortController();
            var generation = record.generation;
            record.state = 'removing'; record.error = ''; render(record);
            try {
                var sources = [record.token];
                if (record.media) { sources.push(record.media.url); }
                for (var src of sources) {
                    // Awaiting the adapter also waits for a queued initial insertion.
                    await active().replacePendingUpload(reference(src)?.markdown || imageMarkdown(src, 'uploading…'), '', { signal: record.attempt.signal });
                    if (!live(record, generation)) { return; }
                    if (reference(src)) { fail(record, 'The image could not be removed. Retry removal before sending.', 'remove'); return; }
                }
                record.state = 'removed'; record.card.remove(); notifyState();
                active().focus();
            } catch (error) {
                if (live(record, generation)) { fail(record, 'The image could not be removed. Retry removal before sending.', 'remove'); }
            }
        }
        function loadPreview(record, generation) {
            return new Promise(function (resolve) {
                var preview = record.preview, signal = record.attempt.signal, settled = false;
                // WebKit retains a failed image request when src is assigned the
                // same value. Reset the element so an explicit retry reloads it.
                preview.removeAttribute('src');
                var timer = setTimeout(function () { finish(false); }, 30000);
                function cancelled() { finish(false); }
                function finish(ok) {
                    if (settled) { return; }
                    settled = true; clearTimeout(timer);
                    signal.removeEventListener('abort', cancelled);
                    preview.onload = preview.onerror = null;
                    resolve(ok && live(record, generation));
                }
                signal.addEventListener('abort', cancelled, { once: true });
                preview.onload = function () { finish(preview.naturalWidth > 0 && preview.naturalHeight > 0); };
                preview.onerror = function () { finish(false); };
                preview.hidden = false;
                preview.src = record.media.url;
            });
        }
        async function commit(record, generation) {
            if (!live(record, generation)) { return; }
            // Keep the unfinished marker in every saved draft until the image
            // can load. A reload during a failed/pending preview must recover
            // its attachment intent and continue blocking publication.
            record.state = 'verifying'; render(record);
            var loaded = await loadPreview(record, generation);
            if (!live(record, generation)) { return; }
            if (!loaded) { fail(record, 'The image uploaded, but its preview could not be loaded. Retry or remove it.'); return; }
            record.state = 'inserting'; render(record);
            var markdown = imageMarkdown(record.media.url, record.alt.value);
            var existing = reference(record.media.url);
            var replaced = existing || await active().replacePendingUpload(record.marker, markdown, { signal: record.attempt.signal });
            if (!live(record, generation)) { return; }
            if (!replaced) { fail(record, 'The image uploaded, but could not be added. Retry or remove it.'); return; }
            record.markdown = reference(record.media.url)?.markdown || markdown;
            record.progress.value = 100; record.state = 'ready'; record.error = ''; render(record);
        }
        function validSuccess(json) {
            if (!json || json.ok !== true || !Number.isSafeInteger(json.id) || json.id <= 0
                || !Number.isInteger(json.width) || json.width <= 0 || !Number.isInteger(json.height) || json.height <= 0
                || typeof json.url !== 'string') { return false; }
            try {
                var url = new URL(json.url, window.location.origin);
                return url.origin === window.location.origin && url.pathname === '/media/' + json.id && !url.search && !url.hash;
            } catch (error) { return false; }
        }
        function transfer(record) {
            invalidate(record); record.attempt = new AbortController();
            var generation = record.generation;
            record.error = ''; record.state = 'uploading'; record.retryAt = 0; render(record);
            var file = record.file;
            if (!file) { fail(record, 'This upload was interrupted. Choose the image again or remove it.', 'choose'); return; }
            // Keep the attachment intent in the draft even when local policy
            // rejects the selected file. File bytes themselves are never saved.
            if (!reference(record.token)) { active().insertMarkdown(record.marker); }
            if (file.size > maximum) {
                fail(record, 'Choose an image up to ' + (maximum / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' MiB.', 'choose'); return;
            }
            if (!/^(image\/(png|jpeg|gif|webp))$/i.test(file.type || '') && !/\.(png|jpe?g|gif|webp)$/i.test(file.name || '')) {
                fail(record, 'Choose a JPEG, PNG, GIF, or WebP image. HEIC and AVIF are not supported.', 'choose'); return;
            }
            var data = new FormData();
            data.append('_token', tokenField(form)); data.append('image', file); data.append('purpose', uploadPurpose(form));
            var xhr = record.xhr = new XMLHttpRequest();
            trackComposerRequest(form, xhr);
            xhr.open('POST', '/upload'); xhr.timeout = 120000;
            xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
            xhr.upload.onprogress = function (event) {
                if (!live(record, generation) || !event.lengthComputable) { return; }
                record.progress.value = Math.min(95, event.loaded / event.total * 95);
                if (event.loaded >= event.total) { record.status.textContent = 'Processing image…'; }
            };
            xhr.onload = function () {
                untrackComposerRequest(form, xhr);
                if (!live(record, generation)) { return; }
                record.xhr = null;
                var json = null;
                try { json = JSON.parse(xhr.responseText); } catch (error) {}
                if (xhr.status >= 200 && xhr.status < 300 && validSuccess(json)) {
                    record.media = { id: json.id, url: '/media/' + json.id, width: json.width, height: json.height };
                    commit(record, generation).catch(function () { if (live(record, generation)) { fail(record, 'The image could not be added. Retry or remove it.'); } });
                    return;
                }
                var text = json && typeof json.error === 'string' ? json.error : '';
                if (xhr.status === 429) {
                    var delay = xhr.getResponseHeader('Retry-After') || '';
                    record.retryAt = /^\d+$/.test(delay) ? Date.now() + Number(delay) * 1000 : Date.parse(delay) || 0;
                    text = text || 'Too many uploads. Wait before retrying, or remove this image.';
                } else if (xhr.status === 413) { text = text || 'This image exceeds the server upload limit. Choose a smaller image.'; }
                else if (xhr.status === 401 || xhr.status === 403 || /\/login(?:[?#]|$)/.test(xhr.responseURL || '')) {
                    text = text || 'Your sign-in or form has expired. Keep your draft, then sign in or reload before retrying.';
                }
                var recovery = xhr.status === 413 || (json && json.code === 'upload_rejected') ? 'choose' : null;
                fail(record, text || 'The server could not accept the image. Retry or remove it.', recovery);
            };
            xhr.onerror = xhr.ontimeout = function () {
                if (live(record, generation)) { fail(record, 'Upload interrupted. Check your connection, then retry or remove it.'); }
            };
            xhr.onabort = function () { untrackComposerRequest(form, xhr); };
            xhr.send(data);
        }
        async function retry(id) {
            var record = records.find(function (item) { return item.id === id; });
            if (!record || record.state !== 'failed' || Date.now() < record.retryAt) { return; }
            if (record.recovery === 'remove') { await remove(id); return; }
            if (record.media) {
                invalidate(record); record.attempt = new AbortController(); record.error = '';
                // An explicit retry may reinsert a deleted marker at the current caret.
                if (!reference(record.media.url) && !reference(record.token)) { active().insertMarkdown(record.marker); }
                await commit(record, record.generation);
            } else if (record.file) { transfer(record); }
        }
        function reconcile(markdown) {
            if (destroyed) { return; }
            var refs = composerImageReferences(typeof markdown === 'string' ? markdown : active().getMarkdown());
            refs.forEach(function (ref) {
                if (/^rbup-[a-z0-9]+-[a-z0-9]+$/.test(ref.src)
                    && !records.some(function (record) { return record.state !== 'removed' && record.token === ref.src; })) {
                    fail(create(null, ref), 'This upload was interrupted. Choose the image again or remove it.', 'choose');
                }
            });
            records.forEach(function (record) {
                if (record.state !== 'ready') { return; }
                var ref = refs.find(function (item) { return item.src === record.media.url; });
                if (!ref) {
                    invalidate(record); record.state = 'removed'; record.card.remove(); notifyState();
                } else {
                    record.markdown = ref.markdown; record.card._rbMarkdown = ref.markdown;
                    if (document.activeElement !== record.alt) { record.alt.value = ref.alt; }
                }
            });
        }
        form._rbUploadController = {
            blocksSubmit: function () { return records.some(blocking); }, message: message, remove: remove, retry: retry,
            destroy: function () { destroyed = true; records.forEach(invalidate); }
        };
        addCleanup(form, function () { form._rbUploadController.destroy(); form._rbUploadController = null; });
        adapter.onChange(reconcile);
        reconcile(active().getMarkdown());
        function queue(files) { Array.from(files).forEach(function (file) { transfer(create(file)); }); }
        var ta = adapter.ta;
        adapterEventTargets(adapter, ta, 'uploadTargets').forEach(function (target) {
            listenWithCleanup(form, target, 'paste', function (event) {
                var files = Array.from((event.clipboardData || {}).items || []).filter(function (item) { return item.kind === 'file'; })
                    .map(function (item) { return item.getAsFile(); }).filter(Boolean);
                if (files.length) { event.preventDefault(); queue(files); }
            }, target !== ta);
            listenWithCleanup(form, target, 'dragover', function (event) { event.preventDefault(); }, target !== ta);
            listenWithCleanup(form, target, 'drop', function (event) {
                var files = (event.dataTransfer || {}).files || [];
                if (files.length) { event.preventDefault(); queue(files); }
            }, target !== ta);
        });
        var actionSlot = shellPart(form, '[data-composer-actions-start-slot]');
        var input = document.createElement('input'); input.type = 'file'; input.hidden = true; input.multiple = true;
        input.accept = '.png,.jpg,.jpeg,.webp,.gif'; input.setAttribute('data-composer-upload-input', '');
        var attach = node('button', 'composer-attach-toggle'); attach.type = 'button';
        attach.appendChild(actionIcon('attach'));
        attach.setAttribute('aria-label', 'Attach images'); attach.setAttribute('data-tip', 'Attach images');
        function chooseImages() { pendingChoice = null; input.multiple = true; input.click(); }
        attach.addEventListener('click', chooseImages);
        input.addEventListener('change', function () {
            if (pendingChoice && input.files.length) {
                var record = pendingChoice; record.file = input.files[0]; record.name = record.file.name || 'image';
                record.label.textContent = record.name; transfer(record);
            } else { queue(input.files || []); }
            pendingChoice = null; input.value = ''; input.multiple = true;
        });
        if (actionSlot) {
            actionSlot.prepend(attach, input);
            if (form.closest('.thread-dock') && hint) {
                var options = node('details', 'composer-attachment-options');
                var trigger = node('summary', 'composer-attach-toggle');
                trigger.setAttribute('aria-label', 'Attach images');
                trigger.appendChild(actionIcon('attach'));
                var panel = node('div', 'composer-attachment-panel');
                var choose = button('Choose images');
                choose.addEventListener('click', chooseImages);
                panel.append(node('p', '', 'Choose or paste an image. ' + hint.textContent + '.'), choose);
                options.append(trigger, panel);
                actionSlot.prepend(options);
                input.addEventListener('change', function () { options.open = false; });
            }
        }
    }

    // ---- Slash inserts + GIPHY picker (Phase 4 carryover) ----------------
    var slashConfigPromise = null;
    function loadSlashConfig() {
        if (slashConfigPromise !== null) { return slashConfigPromise; }
        slashConfigPromise = fetch('/composer/giphy-config', {
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'same-origin'
        }).then(function (r) {
            return r.ok ? r.json() : null;
        }).then(function (j) {
            return j && j.ok && j.enabled ? j : null;
        }).catch(function () {
            return null;
        });
        return slashConfigPromise;
    }
    function allowedInsert(config, key) {
        return config && Array.isArray(config.allowed_inserts) && config.allowed_inserts.indexOf(key) !== -1;
    }
    var SLASH_SNIPPETS = {
        table: {
            label: 'table',
            terms: ['table'],
            body: '| Heading | Heading |\n|---|---|\n| Cell | Cell |'
        },
        task_list: {
            label: 'task list',
            terms: ['task', 'tasks', 'todo'],
            body: '- [ ] Task'
        },
        poll: {
            label: 'poll outline',
            terms: ['poll', 'vote'],
            body: 'Poll: Question?\n- Option A\n- Option B'
        },
        custom_emoji: {
            label: 'custom emoji shortcode',
            terms: ['emoji', 'custom emoji'],
            body: ':shortcode:'
        }
    };
    function slashState(ta) {
        if (ta.selectionStart !== ta.selectionEnd) { return null; }
        var pos = ta.selectionStart;
        var lineStart = ta.value.lastIndexOf('\n', pos - 1) + 1;
        var prefix = ta.value.slice(lineStart, pos);
        var match = prefix.match(/(^|\s)\/([A-Za-z0-9_ -]*)$/);
        if (!match) { return null; }
        var query = (match[2] || '').toLowerCase().trim();
        return {
            start: pos - (match[2] || '').length - 1,
            end: pos,
            query: query
        };
    }
    function currentSlashState(adapter, ta) {
        if (adapter && typeof adapter.slashState === 'function') {
            try {
                return adapter.slashState();
            } catch (e) {
                return null;
            }
        }
        return slashState(ta);
    }
    function replaceSlashSelection(adapter, ta, state, markdown) {
        if (adapter && typeof adapter.replaceSlashSelection === 'function') {
            try {
                adapter.replaceSlashSelection(state, markdown);
                return;
            } catch (e) {}
        }
        replaceRange(ta, state.start, state.end, markdown);
    }
    function slashQueryMatches(query, command) {
        if (query === '') { return true; }
        for (var i = 0; i < command.terms.length; i++) {
            if (command.terms[i].indexOf(query) === 0 || query.indexOf(command.terms[i] + ' ') === 0) {
                return true;
            }
        }
        return command.label.indexOf(query) !== -1;
    }
    function slashCommands(config, query) {
        var commands = [];
        Object.keys(SLASH_SNIPPETS).forEach(function (key) {
            if (!allowedInsert(config, key)) { return; }
            var snippet = SLASH_SNIPPETS[key];
            var command = {
                key: key,
                type: 'snippet',
                label: snippet.label,
                terms: snippet.terms,
                body: snippet.body
            };
            if (slashQueryMatches(query, command)) { commands.push(command); }
        });
        if (allowedInsert(config, 'giphy') && config.public_key) {
            var giphy = { key: 'giphy', type: 'giphy', label: 'GIPHY', terms: ['gif', 'giphy'] };
            if (slashQueryMatches(query, giphy)) { commands.push(giphy); }
        }
        return commands;
    }
    function giphySearchTerm(query) {
        return query.replace(/^(gif|giphy)\s*/i, '').trim();
    }
    function giphyResultUrl(item) {
        return item && item.images && item.images.original && item.images.original.url
            ? item.images.original.url
            : '';
    }
    // Suggestion inputs need an accessible name. Give an otherwise unlabelled
    // composer a fallback name without overriding an explicit label.
    function ensureAccessibleName(el) {
        var label = el.getAttribute('aria-label');
        if (label && label.trim() !== '') { return; }
        if (el.getAttribute('aria-labelledby')) { return; }
        var id = el.getAttribute('id');
        if (id) {
            var selector = window.CSS && CSS.escape ? CSS.escape(id) : id;
            try { if (document.querySelector('label[for="' + selector + '"]')) { return; } } catch (e) {}
        }
        if (el.closest && el.closest('label')) { return; }
        var placeholder = (el.getAttribute('placeholder') || '').trim();
        el.setAttribute('aria-label', placeholder !== '' ? placeholder : 'Message composer');
    }

    // Suggestions stay in the form and retain editor focus. On phones only,
    // escape the modal's fixed containing block and the dock's stacking context.
    function wireSuggestionSheet(form, menu, dismiss) {
        var phone = typeof window.matchMedia === 'function'
            ? window.matchMedia('(max-width: 640px)') : null;
        var modal = form.closest('details.composer-details');
        var supported = typeof menu.showPopover === 'function' && typeof menu.hidePopover === 'function';
        function setTopLayer(on) {
            if (!supported) { return; }
            if (on && menu.isConnected) {
                if (!menu.hasAttribute('popover')) { menu.setAttribute('popover', 'manual'); }
                try {
                    if (!menu.matches(':popover-open')) { menu.showPopover(); }
                    return;
                } catch (e) {
                    // A hidden/disconnected mount can make promotion invalid.
                    // Keep the keyboard-aware CSS fallback rather than a UA-hidden menu.
                }
            }
            if (menu.hasAttribute('popover')) {
                try {
                    if (menu.matches(':popover-open')) { menu.hidePopover(); }
                } catch (e) {} finally {
                    menu.removeAttribute('popover');
                }
            }
        }
        function sync() {
            setTopLayer(!!phone && phone.matches && !menu.hidden && !form._rbComposerDestroyed);
        }
        if (supported && phone) { listenWithCleanup(form, phone, 'change', sync); }
        if (modal) {
            listenWithCleanup(form, modal, 'toggle', function () {
                if (!modal.open) { dismiss(); }
            });
        }
        return {
            open: function () {
                if (form._rbComposerDestroyed || (modal && !modal.open)) { dismiss(); return false; }
                menu.hidden = false;
                sync();
                return true;
            },
            close: function () {
                setTopLayer(false);
                menu.hidden = true;
            }
        };
    }

    var slashMenuSeq = 0;
    // Keep the textarea's native multiline textbox semantics. It controls a
    // listbox of suggestions through aria-controls/aria-activedescendant while
    // Arrow/Home/End/Enter/Escape operate the popup without moving input focus.
    function wireSlashMenu(form, adapter) {
        var ta = adapter.ta;
        var box = shellPart(form, '.composer-box');
        if (!box) { return; }
        var targets = adapterEventTargets(adapter, ta, 'slashTargets');
        var menu = document.createElement('div');
        var menuId = 'composer-slash-menu-' + (++slashMenuSeq);
        var optionSeq = 0;
        menu.id = menuId;
        menu.className = 'composer-slash-menu composer-suggestion-popover';
        menu.hidden = true;
        box.appendChild(menu);

        var config = null;
        var ready = false;
        var activeState = null;
        var options = [];
        var activeIndex = -1;
        var lastRenderKey = null;
        var giphySeq = 0;
        var sheet = wireSuggestionSheet(form, menu, hide);

        function ownsPopup() { return ta.getAttribute('aria-controls') === menuId; }
        function openMenu() {
            if (!sheet.open()) { return; }
            if (!ownsPopup()) { ta.removeAttribute('aria-activedescendant'); }
            ta.setAttribute('aria-controls', menuId);
        }
        function hide() {
            giphySeq++;
            activeState = null;
            options = [];
            activeIndex = -1;
            lastRenderKey = null;
            sheet.close();
            menu.innerHTML = '';
            if (ownsPopup()) { ta.removeAttribute('aria-activedescendant'); }
        }
        function highlight(index) {
            if (!options.length) {
                activeIndex = -1;
                if (ownsPopup()) { ta.removeAttribute('aria-activedescendant'); }
                return;
            }
            if (index < 0) { index = options.length - 1; }
            if (index >= options.length) { index = 0; }
            activeIndex = index;
            for (var i = 0; i < options.length; i++) {
                options[i].setAttribute('aria-selected', i === index ? 'true' : 'false');
                options[i].tabIndex = i === index ? 0 : -1;
            }
            var active = options[activeIndex];
            if (ownsPopup()) { ta.setAttribute('aria-activedescendant', active.id); }
            active.scrollIntoView({ block: 'nearest' });
        }
        function collectOptions() {
            options = [];
            var nodes = menu.querySelectorAll('.composer-slash-command, .composer-slash-gif');
            for (var i = 0; i < nodes.length; i++) {
                var node = nodes[i];
                if (node.getAttribute('aria-disabled') === 'true') { continue; }
                if (!node.id) { node.id = menuId + '-opt-' + (++optionSeq); }
                node.setAttribute('role', 'option');
                node.setAttribute('tabindex', '-1');
                node.setAttribute('aria-selected', 'false');
                options.push(node);
            }
            highlight(options.length ? 0 : -1);
        }
        function showStatus(text) {
            // A visible listbox needs at least one option child (aria-required-
            // children); render transient GIPHY status as a single disabled,
            // non-selectable option so the listbox stays valid.
            menu.innerHTML = '';
            var status = document.createElement('div');
            status.className = 'composer-slash-status';
            status.setAttribute('role', 'option');
            status.setAttribute('aria-disabled', 'true');
            status.setAttribute('aria-selected', 'false');
            status.textContent = text;
            menu.appendChild(status);
            options = [];
            activeIndex = -1;
            openMenu();
            ta.removeAttribute('aria-activedescendant');
        }
        function renderButtons(commands) {
            menu.innerHTML = '';
            commands.forEach(function (command) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'composer-slash-command';
                b.textContent = command.type === 'giphy' ? 'Search GIPHY' : 'Insert ' + command.label;
                b.addEventListener('mousedown', function (e) { e.preventDefault(); });
                b.addEventListener('click', function (e) {
                    e.stopPropagation();
                    var state = activeState || currentSlashState(adapter, ta);
                    if (!state) { hide(); return; }
                    if (command.type === 'giphy') {
                        searchGiphy(state, giphySearchTerm(state.query));
                        return;
                    }
                    replaceSlashSelection(adapter, ta, state, command.body);
                    hide();
                });
                menu.appendChild(b);
            });
            openMenu();
            collectOptions();
        }
        function render() {
            if (form._rbComposerDestroyed || !ready || config === null) { return; }
            var state = currentSlashState(adapter, ta);
            if (!state) { hide(); return; }
            activeState = state;
            var commands = slashCommands(config, state.query);
            if (commands.length === 0) { hide(); return; }
            var key = state.query + '|' + commands.map(function (c) { return c.key; }).join(',');
            // Preserve the active option while only the caret moves (Arrow keys
            // also fire keyup); rebuild only when the slash query itself changes.
            if (key === lastRenderKey && !menu.hidden) { return; }
            giphySeq++;
            lastRenderKey = key;
            renderButtons(commands);
        }
        function searchGiphy(state, term) {
            var seq = ++giphySeq;
            lastRenderKey = state.query + '|giphy';
            if (!term) { showStatus('Type a search after /gif.'); return; }
            showStatus('Searching GIPHY...');
            var url = 'https://api.giphy.com/v1/gifs/search'
                + '?api_key=' + encodeURIComponent(config.public_key)
                + '&q=' + encodeURIComponent(term)
                + '&rating=' + encodeURIComponent(config.rating || 'pg')
                + '&limit=6';
            composerFetch(form, url).then(function (r) {
                return r.ok ? r.json() : null;
            }).then(function (j) {
                if (form._rbComposerDestroyed || seq !== giphySeq) { return; }
                var items = j && Array.isArray(j.data) ? j.data : [];
                menu.innerHTML = '';
                if (items.length === 0) { showStatus('No GIFs found.'); return; }
                items.forEach(function (item) {
                    var mediaUrl = giphyResultUrl(item);
                    if (!mediaUrl) { return; }
                    var title = (item.title || 'GIF').trim() || 'GIF';
                    var b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'composer-slash-gif';
                    b.setAttribute('aria-label', 'Insert GIF ' + title);
                    var imgUrl = item.images && item.images.fixed_height_small && item.images.fixed_height_small.url
                        ? item.images.fixed_height_small.url
                        : mediaUrl;
                    var img = document.createElement('img');
                    img.src = imgUrl;
                    img.alt = '';
                    var span = document.createElement('span');
                    span.textContent = title;
                    b.appendChild(img);
                    b.appendChild(span);
                    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
                    b.addEventListener('click', function (e) {
                        e.stopPropagation();
                        replaceSlashSelection(adapter, ta, state, imageMarkdown(mediaUrl, title));
                        hide();
                    });
                    menu.appendChild(b);
                });
                if (!menu.childNodes.length) { showStatus('No GIFs found.'); return; }
                lastRenderKey = state.query + '|giphy';
                openMenu();
                collectOptions();
            }).catch(function () {
                if (form._rbComposerDestroyed || seq !== giphySeq) { return; }
                showStatus('GIPHY search is unavailable.');
            });
        }

        loadSlashConfig().then(function (j) {
            if (form._rbComposerDestroyed) { return; }
            config = j;
            ready = true;
            if (config === null) { return; }
            // Expose suggestions only when the picker is available. Textareas
            // support these relationships, but not combobox or aria-expanded.
            ensureAccessibleName(ta);
            menu.setAttribute('role', 'listbox');
            menu.setAttribute('aria-label', 'Composer insert commands');
            ta.removeAttribute('role');
            ta.removeAttribute('aria-expanded');
            // A delayed config response must not take ownership from an open
            // reference picker. Opening this popup claims its own relationship.
            if (!ta.hasAttribute('aria-controls')) { ta.setAttribute('aria-controls', menuId); }
            ta.setAttribute('aria-haspopup', 'listbox');
            ta.setAttribute('aria-autocomplete', 'list');
            render();
        });
        targets.forEach(function (target) {
            target.addEventListener('input', render);
            target.addEventListener('keyup', function (e) {
                // Navigation/activation keys are handled on keydown; their keyup must
                // not rebuild the menu and reset the active option.
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter'
                    || e.key === 'Home' || e.key === 'End' || e.key === 'Escape') { return; }
                render();
            });
            target.addEventListener('click', render);
            target.addEventListener('keydown', function (e) {
                if (menu.hidden) {
                    if (e.key === 'ArrowDown' && !e.altKey && !e.ctrlKey && !e.metaKey && ready && config !== null) {
                        if (currentSlashState(adapter, ta)) {
                            lastRenderKey = null;
                            render();
                            if (!menu.hidden) { e.preventDefault(); }
                        }
                    }
                    return;
                }
                switch (e.key) {
                    case 'ArrowDown': e.preventDefault(); highlight(activeIndex + 1); break;
                    case 'ArrowUp': e.preventDefault(); highlight(activeIndex - 1); break;
                    case 'Home': if (options.length) { e.preventDefault(); highlight(0); } break;
                    case 'End': if (options.length) { e.preventDefault(); highlight(options.length - 1); } break;
                    case 'Enter':
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        if (activeIndex >= 0 && options.length) {
                            options[activeIndex].click();
                        }
                        break;
                    case 'Escape':
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        hide();
                        break;
                    case 'Tab': hide(); break;
                    default: break;
                }
            }, target !== ta);
        });
        menu.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                hide();
                adapter.focus();
            }
        });
        listenWithCleanup(form, document, 'click', function (e) {
            if (menu.contains(e.target)) { return; }
            for (var i = 0; i < targets.length; i++) {
                if (e.target === targets[i] || (targets[i].contains && targets[i].contains(e.target))) { return; }
            }
            hide();
        });
        addCleanup(form, hide);
    }

    var referenceMenuSeq = 0;
    var referenceCodeCache = new WeakMap();
    function referenceCodeRanges(ta) {
        var cached = referenceCodeCache.get(ta);
        if (cached && cached.text === ta.value) { return cached.ranges; }
        var text = ta.value;
        var ranges = [];
        var fence = null;
        var lists = [];
        var quoteDepth = 0;
        var paragraphStart = null;
        var paragraphEnd = 0;
        var blankBefore = true;
        function flushParagraph() {
            if (paragraphStart === null) { return; }
            var paragraph = text.slice(paragraphStart, paragraphEnd);
            var ticks = /`+/g, run, delimiter = null, start = 0;
            while ((run = ticks.exec(paragraph)) !== null) {
                if (delimiter) {
                    if (run[0] === delimiter) {
                        ranges.push([paragraphStart + start, paragraphStart + ticks.lastIndex]);
                        delimiter = null;
                    }
                } else {
                    var slashes = 0;
                    for (var i = run.index - 1; i >= 0 && paragraph[i] === '\\'; i--) { slashes++; }
                    if (slashes % 2) { continue; }
                    delimiter = run[0]; start = run.index;
                }
            }
            // An unfinished code span suppresses completion only in its own
            // paragraph, never across a blank line or a new Markdown block.
            if (delimiter) { ranges.push([paragraphStart + start, paragraphEnd + 1]); }
            paragraphStart = null;
        }
        var offset = 0;
        text.split('\n').forEach(function (line) {
            var end = offset + line.length;
            var content = line;
            var depth = 0, quote, quoteIndent = 0;
            while ((quote = content.match(/^( {0,3})>[ \t]?/))) {
                quoteIndent += quote[1].length;
                content = content.slice(quote[0].length); depth++;
            }
            if (depth !== quoteDepth) { flushParagraph(); fence = null; lists = []; }
            quoteDepth = depth;
            // Tabs advance to a four-column stop. Only leading whitespace is
            // expanded; painted text continues to use the original offsets.
            content = content.replace(/^[ \t]+/, function (space) {
                var width = 0;
                for (var i = 0; i < space.length; i++) { width += space[i] === '\t' ? 4 - width % 4 : 1; }
                return ' '.repeat(width);
            });
            var indent = (content.match(/^ */) || [''])[0].length;
            var blank = content.trim() === '';
            var marker = content.match(/^( *)(?:[-+*]|\d{1,9}[.)])([ \t]+)/);
            if (fence && (depth !== fence.quote || (!blank && indent < fence.indent)
                || (fence.quoteIndent !== null && quoteIndent < fence.quoteIndent))) { fence = null; }
            if (fence) {
                var closing = content.slice(fence.indent).match(/^ {0,3}(`{3,}|~{3,})\s*$/);
                ranges.push([offset, end + 1]);
                if (closing && closing[1][0] === fence.marker[0] && closing[1].length >= fence.marker.length) { fence = null; }
                blankBefore = blank;
                offset = end + 1;
                return;
            }
            if (blank) {
                flushParagraph(); blankBefore = true; offset = end + 1; return;
            }
            var previousIndent = lists.length ? lists[lists.length - 1] : 0;
            // A list paragraph can continue lazily without indentation. Fences
            // cannot, and after a blank the next line must belong to the list.
            if (marker || blankBefore || paragraphStart === null) {
                while (lists.length && indent < lists[lists.length - 1]) { lists.pop(); }
            }
            var base = lists.length ? lists[lists.length - 1] : 0;
            var newItem = marker && indent - base <= 3;
            if (newItem) {
                flushParagraph();
                base = marker[0].length;
                lists.push(base);
                content = content.slice(base);
                // Multiple list containers may start on one line: - - ```.
                var nested;
                while ((nested = content.match(/^ {0,3}(?:[-+*]|\d{1,9}[.)])[ \t]+/))) {
                    base += nested[0].length; lists.push(base);
                    content = content.slice(nested[0].length);
                }
            } else {
                content = content.slice(Math.min(indent, base));
                if (previousIndent !== base) { flushParagraph(); }
            }
            // Quotes can start inside a list item as well as outside it. Their
            // continuation leaders consume the list indentation on later lines.
            var innerQuotes = 0;
            while ((quote = content.match(/^ {0,3}>[ \t]?/))) {
                content = content.slice(quote[0].length); innerQuotes++;
            }
            if (innerQuotes) { flushParagraph(); depth += innerQuotes; quoteDepth = depth; }
            var opening = content.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
            if (opening && !(opening[1][0] === '`' && opening[2].includes('`'))) {
                flushParagraph();
                fence = { marker: opening[1], quote: depth, indent: innerQuotes ? 0 : base, quoteIndent: innerQuotes ? base : null };
                ranges.push([offset, end + 1]);
            } else if (/^ {4}/.test(content) && paragraphStart === null) {
                ranges.push([offset, end + 1]);
            } else {
                var block = /^ {0,3}(?:#{1,6}(?:\s|$)|(?:\*\s*){3,}$|(?:-\s*){3,}$|(?:_\s*){3,}$)/.test(content);
                if (block) { flushParagraph(); }
                if (paragraphStart === null) { paragraphStart = offset; }
                paragraphEnd = end;
                if (block) { flushParagraph(); }
            }
            blankBefore = false;
            offset = end + 1;
        });
        flushParagraph();
        ranges.sort(function (a, b) { return a[0] - b[0]; });
        referenceCodeCache.set(ta, { text: text, ranges: ranges });
        return ranges;
    }
    function referenceState(ta) {
        if (ta.selectionStart !== ta.selectionEnd) { return null; }
        var pos = ta.selectionStart || 0;
        var before = ta.value.slice(0, pos);
        var m = before.match(/(^|[\s(])([@#:])([A-Za-z0-9_+\-]{0,80})$/);
        if (!m) { return null; }
        var trigger = m[2];
        var query = m[3];
        if (query === '' && trigger !== '@') { return null; }
        var line = before.slice(before.lastIndexOf('\n') + 1);
        if (trigger === '#' && /^\s*#{1,3}\s?$/.test(line)) { return null; }
        if (referenceCodeRanges(ta).some(function (range) { return pos > range[0] && pos < range[1]; })) { return null; }
        return {
            trigger: trigger,
            query: query,
            start: pos - trigger.length - query.length,
            end: pos
        };
    }

    function suggestionUrl(form, state) {
        return '/composer/suggest'
            + '?trigger=' + encodeURIComponent(state.trigger)
            + '&q=' + encodeURIComponent(state.query)
            + '&context=' + encodeURIComponent(form.getAttribute('data-composer-context') || '')
            + '&target_id=' + encodeURIComponent(form.getAttribute('data-composer-target-id') || '0');
    }

    function referenceTargets(adapter, ta) {
        if (typeof adapter.referenceTargets === 'function') {
            try {
                var targets = adapter.referenceTargets();
                if (targets && typeof targets.length === 'number') {
                    var out = [];
                    for (var i = 0; i < targets.length; i++) {
                        if (targets[i] && typeof targets[i].addEventListener === 'function') {
                            out.push(targets[i]);
                        }
                    }
                    if (out.length) { return out; }
                }
            } catch (e) {}
        }
        return [ta];
    }

    function currentReferenceState(adapter, ta) {
        if (typeof adapter.referenceState === 'function') {
            try {
                return adapter.referenceState();
            } catch (e) {
                return null;
            }
        }
        return referenceState(ta);
    }

    function replaceReferenceSelection(adapter, ta, state, item, markdown) {
        if (typeof adapter.replaceReferenceSelection === 'function') {
            try {
                adapter.replaceReferenceSelection(state, item);
                return;
            } catch (e) {}
        }
        if (state.trigger === '@' && !/^[\s.,;:!?)\]*_~|]/.test(ta.value.slice(state.end))) {
            markdown += ' ';
        }
        replaceRange(ta, state.start, state.end, markdown);
    }

    // Paint only names this composer has received from its visibility-gated
    // suggestion endpoint. The textarea remains the editable/submitted draft.
    function wireMentionMirror(form, ta, known) {
        var wrap = ta.closest('.composer-input-wrap');
        var mirror = wrap && wrap.querySelector('.composer-input-mirror');
        if (!mirror) { return function () {}; }
        wrap.classList.add('has-mention-mirror');
        var properties = ['box-sizing', 'font-family', 'font-size', 'font-weight', 'font-style',
            'font-kerning', 'font-feature-settings', 'font-variant-numeric', 'letter-spacing',
            'word-spacing', 'line-height', 'text-transform', 'text-indent', 'text-rendering',
            'tab-size', 'white-space', 'overflow-wrap', 'word-break', 'direction',
            'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
            'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'];
        var frame = null, lastValue = null, lastKnownSize = -1, contentBox = null, lastGeometry = null;

        function scroll() { mirror.scrollTop = ta.scrollTop; mirror.scrollLeft = ta.scrollLeft; }
        function sync() {
            frame = null;
            if (form._rbComposerDestroyed) { return; }
            var rich = ta.classList.contains('is-wysiwyg-source-hidden');
            // Every composer syncs on resize, hidden ones included: skip writes
            // that would not change anything rather than dirtying style again.
            var richState = rich ? 'true' : 'false';
            if (wrap.getAttribute('data-rich-active') !== richState) { wrap.setAttribute('data-rich-active', richState); }
            if (mirror.hidden !== rich) { mirror.hidden = rich; }
            if (rich || !ta.getClientRects().length) { return; }
            var style = window.getComputedStyle(ta);
            var values = properties.map(function (property) { return style.getPropertyValue(property); });
            // clientWidth/clientHeight round to whole pixels, but zoom and fluid
            // columns give the textarea fractional sizes, and half a pixel wraps
            // a line differently. The observed content box is exact and already
            // excludes any scrollbar.
            var innerWidth = contentBox ? contentBox.width + parseFloat(style.paddingLeft || 0) + parseFloat(style.paddingRight || 0) : ta.clientWidth;
            var innerHeight = contentBox ? contentBox.height + parseFloat(style.paddingTop || 0) + parseFloat(style.paddingBottom || 0) : ta.clientHeight;
            values.push((innerWidth + parseFloat(style.borderLeftWidth || 0) + parseFloat(style.borderRightWidth || 0)) + 'px',
                (innerHeight + parseFloat(style.borderTopWidth || 0) + parseFloat(style.borderBottomWidth || 0)) + 'px');
            var geometry = values.join('|');
            if (geometry !== lastGeometry) {
                lastGeometry = geometry;
                properties.forEach(function (property, index) { mirror.style.setProperty(property, values[index]); });
                mirror.style.width = values[properties.length];
                mirror.style.height = values[properties.length + 1];
            }
            if (lastValue === ta.value && lastKnownSize === known.size) { scroll(); return; }
            lastValue = ta.value; lastKnownSize = known.size;
            var fragment = document.createDocumentFragment();
            var painted = false;
            var code = known.size ? referenceCodeRanges(ta) : [];
            var lineOffset = 0, codeIndex = 0;
            (known.size ? ta.value.split(/(\n)/) : []).forEach(function (line) {
                // Match an email as a whole; Markdown emphasis delimiters such
                // as **@alice** are not an email local-part by themselves. The
                // boundary prevents retrying a long local-part at every character.
                var emails = [];
                var emailPattern = /(^|[^A-Za-z0-9.!#$%&'*+/=?^_`{|}~-])([A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+)/g;
                var email;
                while ((email = emailPattern.exec(line)) !== null) { emails.push([email.index + email[1].length, emailPattern.lastIndex]); }
                var mentions = /(^|[^\w@])@([A-Za-z0-9_]{1,32})\b/g;
                var match;
                var offset = 0;
                while ((match = mentions.exec(line)) !== null) {
                    var start = match.index + match[1].length;
                    var finish = start + match[2].length + 1;
                    var absolute = lineOffset + start;
                    while (codeIndex < code.length && code[codeIndex][1] <= absolute) { codeIndex++; }
                    if (!known.has(match[2].toLowerCase())
                        || emails.some(function (range) { return start >= range[0] && start < range[1]; })
                        || (codeIndex < code.length && absolute >= code[codeIndex][0])) { continue; }
                    fragment.appendChild(document.createTextNode(line.slice(offset, start)));
                    var mark = document.createElement('mark');
                    mark.className = 'composer-mention-mark';
                    mark.textContent = line.slice(start, finish);
                    fragment.appendChild(mark);
                    painted = true;
                    offset = finish;
                }
                fragment.appendChild(document.createTextNode(line.slice(offset)));
                lineOffset += line.length;
            });
            // The mirror's text is transparent and only positions highlights.
            // Without one it stays empty instead of copying every keystroke,
            // since each rebuild re-runs style matching across the page.
            if (!painted) {
                if (mirror.firstChild) { mirror.replaceChildren(); }
                return;
            }
            if (/\n$/.test(ta.value)) { fragment.appendChild(document.createTextNode('\u200b')); }
            mirror.replaceChildren(fragment);
            scroll();
        }
        function schedule() {
            if (frame === null) { frame = window.requestAnimationFrame(sync); }
        }
        listenWithCleanup(form, ta, 'input', schedule);
        listenWithCleanup(form, ta, 'scroll', scroll);
        listenWithCleanup(form, form, 'retroboards:composer-statechange', schedule);
        listenWithCleanup(form, window, 'resize', schedule);
        var resize = typeof ResizeObserver === 'function' ? new ResizeObserver(function (entries) {
            contentBox = entries[entries.length - 1].contentRect;
            schedule();
        }) : null;
        if (resize) { resize.observe(ta); }
        var mutation = typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null;
        if (mutation) { mutation.observe(ta, { attributes: true, attributeFilter: ['class', 'style'] }); }
        addCleanup(form, function () {
            if (frame !== null) { window.cancelAnimationFrame(frame); }
            if (resize) { resize.disconnect(); }
            if (mutation) { mutation.disconnect(); }
            wrap.classList.remove('has-mention-mirror');
        });
        schedule();
        return schedule;
    }

    function mentionAvatarPath(value) {
        if (typeof value !== 'string' || !value) { return ''; }
        try {
            var url = new URL(value, window.location.origin);
            if (url.origin !== window.location.origin || !/^https?:$/.test(url.protocol) || url.username || url.password) { return ''; }
            // Keep the checked origin in the assigned src. A pathname starting
            // with // would otherwise be reparsed as a different origin.
            return url.href;
        } catch (e) { return ''; }
    }

    function wireReferencePickers(form, adapter) {
        var ta = adapter.ta;
        var box = shellPart(form, '.composer-box');
        if (!box) { return; }
        var targets = referenceTargets(adapter, ta);
        var menu = document.createElement('div');
        var menuId = 'composer-reference-menu-' + (++referenceMenuSeq);
        var optionSeq = 0;
        var options = [];
        var activeIndex = -1;
        var activeState = null;
        var lastRenderKey = null;
        var requestSeq = 0;
        var accepting = false;
        var acceptedState = null;

        var known = new Set();
        var syncMirror = wireMentionMirror(form, ta, known);
        function rememberPerson(item) {
            if (item.type !== 'user') { return; }
            var handle = String(item.token || item.markdown || item.label || '').match(/^@([A-Za-z0-9_]{1,32})$/);
            if (handle) { known.add(handle[1].toLowerCase()); }
        }

        menu.id = menuId;
        menu.className = 'composer-reference-menu composer-suggestion-popover';
        menu.hidden = true;
        menu.setAttribute('role', 'listbox');
        menu.setAttribute('aria-label', 'Composer references');
        box.appendChild(menu);

        ensureAccessibleName(ta);
        ta.removeAttribute('role');
        ta.removeAttribute('aria-expanded');
        if (!ta.hasAttribute('aria-controls')) { ta.setAttribute('aria-controls', menuId); }
        ta.setAttribute('aria-haspopup', 'listbox');
        ta.setAttribute('aria-autocomplete', 'list');
        var sheet = wireSuggestionSheet(form, menu, hide);

        function ownsReferenceFocus(node) {
            return menu.contains(node) || targets.some(function (target) { return target.contains(node); });
        }
        function dismissOnFocusOut(event) {
            if (activeState && !ownsReferenceFocus(event.relatedTarget)) { hide(); }
        }
        function ownsPopup() { return ta.getAttribute('aria-controls') === menuId; }
        function openMenu() {
            if (!sheet.open()) { return; }
            if (!ownsPopup()) { ta.removeAttribute('aria-activedescendant'); }
            ta.setAttribute('aria-controls', menuId);
        }
        function hide() {
            requestSeq++;
            activeState = null;
            options = [];
            activeIndex = -1;
            lastRenderKey = null;
            sheet.close();
            menu.innerHTML = '';
            if (ownsPopup()) { ta.removeAttribute('aria-activedescendant'); }
        }
        function highlight(index) {
            if (!options.length) {
                activeIndex = -1;
                if (ownsPopup()) { ta.removeAttribute('aria-activedescendant'); }
                return;
            }
            if (index < 0) { index = options.length - 1; }
            if (index >= options.length) { index = 0; }
            activeIndex = index;
            for (var i = 0; i < options.length; i++) {
                options[i].setAttribute('aria-selected', i === index ? 'true' : 'false');
                options[i].tabIndex = i === index ? 0 : -1;
            }
            var active = options[activeIndex];
            if (ownsPopup()) { ta.setAttribute('aria-activedescendant', active.id); }
            active.scrollIntoView({ block: 'nearest' });
        }
        menu.addEventListener('keydown', function (event) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                highlight(activeIndex + (event.key === 'ArrowDown' ? 1 : -1));
                if (options[activeIndex]) { options[activeIndex].focus(); }
            } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                hide();
                adapter.focus();
            }
        });
        function selectItem(item) {
            var state = activeState || currentReferenceState(adapter, ta);
            if (!state) { hide(); return; }
            var markdown = item.markdown || item.token || item.label || '';
            if (markdown === '') { hide(); return; }
            rememberPerson(item);
            accepting = true;
            replaceReferenceSelection(adapter, ta, state, item, markdown);
            acceptedState = currentReferenceState(adapter, ta);
            accepting = false;
            syncMirror();
            hide();
        }
        function renderItems(items, state, key) {
            menu.innerHTML = '';
            options = [];
            if (!items || !items.length) { hide(); return; }
            activeState = state;
            lastRenderKey = key;
            items.forEach(function (item) {
                rememberPerson(item);
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'composer-reference-option';
                if (item.type === 'emoji' || item.type === 'custom_emoji') {
                    b.classList.add('is-emoji');
                    b.setAttribute('aria-label', item.label || item.token || 'Emoji');
                }
                b.setAttribute('role', 'option');
                b.setAttribute('tabindex', '-1');
                b.setAttribute('aria-selected', 'false');
                b.id = menuId + '-opt-' + (++optionSeq);

                var badge = document.createElement('span');
                badge.className = 'badge';
                if (item.type === 'user') {
                    b.classList.add('is-person');
                    if (box.getAttribute('data-composer-avatars') === '0') { b.classList.add('is-avatarless'); }
                    var avatar = mentionAvatarPath(item.avatar);
                    if (avatar) {
                        badge = document.createElement('img');
                        badge.className = 'monogram avatar-img';
                        badge.src = avatar;
                        badge.alt = '';
                    } else {
                        badge.className = 'monogram' + (/^mono-\d+$/.test(item.mono || '') ? ' ' + item.mono : '');
                        badge.textContent = item.initials || '';
                    }
                    badge.setAttribute('aria-hidden', 'true');
                } else if (item.type === 'emoji') {
                    badge.textContent = item.markdown || item.token || '😊';
                } else if (item.type === 'custom_emoji' && emojiImagePath(item.url)) {
                    var emojiImage = document.createElement('img');
                    emojiImage.src = emojiImagePath(item.url);
                    emojiImage.alt = '';
                    emojiImage.setAttribute('aria-hidden', 'true');
                    badge.appendChild(emojiImage);
                } else {
                    badge.textContent = item.type || state.trigger;
                }
                var label = document.createElement('span');
                label.textContent = item.label || item.token || item.url || 'Suggestion';
                var meta = document.createElement('span');
                meta.className = 'composer-reference-meta';
                meta.textContent = item.meta || item.group || item.url || '';

                if (item.type !== 'user' || box.getAttribute('data-composer-avatars') !== '0') { b.appendChild(badge); }
                b.appendChild(label);
                b.appendChild(meta);
                b.addEventListener('mousedown', function (e) { e.preventDefault(); });
                b.addEventListener('click', function (e) {
                    e.stopPropagation();
                    selectItem(item);
                });
                menu.appendChild(b);
                options.push(b);
            });
            syncMirror();
            openMenu();
            highlight(0);
        }
        function render() {
            if (form._rbComposerDestroyed || accepting || !ownsReferenceFocus(document.activeElement)) { return; }
            var state = currentReferenceState(adapter, ta);
            if (state && acceptedState && state.trigger === acceptedState.trigger
                && state.query === acceptedState.query && state.start === acceptedState.start && state.end === acceptedState.end) { return; }
            acceptedState = null;
            if (!state) { hide(); return; }
            if (state.trigger === ':' && state.query.length < 2) { hide(); return; }
            var key = state.trigger + '|' + state.query + '|'
                + (form.getAttribute('data-composer-context') || '') + '|'
                + (form.getAttribute('data-composer-target-id') || '0');
            if (key === lastRenderKey) {
                activeState = state;
                return;
            }
            // Options from the previous query must not replace this new range.
            hide();
            activeState = state;
            lastRenderKey = key;
            var seq = requestSeq;
            composerFetch(form, suggestionUrl(form, state), {
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
                credentials: 'same-origin'
            }).then(function (r) {
                return r.ok ? r.json() : null;
            }).then(function (j) {
                if (seq !== requestSeq) { return; }
                if (!j || !j.ok || !Array.isArray(j.items)) { hide(); return; }
                renderItems(j.items, activeState || state, key);
            }).catch(function () {
                if (seq === requestSeq) { hide(); }
            });
        }

        targets.forEach(function (target) {
            listenWithCleanup(form, target, 'focusout', dismissOnFocusOut);
            target.addEventListener('input', render);
            target.addEventListener('keyup', function (e) {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter'
                    || e.key === 'Tab' || e.key === 'Escape') { return; }
                render();
            });
            target.addEventListener('click', render);
            target.addEventListener('keydown', function (e) {
                if (menu.hidden) {
                    // Escape also invalidates a request that has not painted yet;
                    // wireKeys still owns the normal editor blur in this case.
                    if (e.key === 'Escape') { hide(); }
                    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && currentReferenceState(adapter, ta)) {
                        lastRenderKey = null;
                        render();
                        if (!menu.hidden) { e.preventDefault(); }
                    }
                    return;
                }
                switch (e.key) {
                    case 'ArrowDown': e.preventDefault(); highlight(activeIndex + 1); break;
                    case 'ArrowUp': e.preventDefault(); highlight(activeIndex - 1); break;
                    case 'Enter':
                    case 'Tab':
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        if (activeIndex >= 0 && options.length) { options[activeIndex].click(); }
                        break;
                    case 'Escape':
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        hide();
                        break;
                    default: break;
                }
            }, target !== ta);
        });
        listenWithCleanup(form, menu, 'focusout', dismissOnFocusOut);
        listenWithCleanup(form, document, 'click', function (e) {
            if (!ownsReferenceFocus(e.target)) { hide(); }
        });
        addCleanup(form, hide);
    }

    // ---- Server-backed emoji picker --------------------------------------
    var emojiPickerSeq = 0;
    var EMOJI_RECENTS_KEY = 'rb-composer:emoji-recents';

    function emojiImagePath(value) {
        try {
            var url = new URL(String(value || ''), window.location.origin);
            if (url.origin !== window.location.origin) { return ''; }
            var path = url.pathname;
            return /^\/emoji\/[A-Za-z0-9_.-]+\.(?:png|webp)$/.test(path) || /^\/media\/\d+$/.test(path)
                ? path : '';
        } catch (e) {
            return '';
        }
    }

    function normalizeEmojiItem(item) {
        if (!item || (item.type !== 'emoji' && item.type !== 'custom_emoji')) { return null; }
        var token = String(item.token || '');
        var label = String(item.label || '').trim();
        var markdown = String(item.markdown || '');
        if (!/^:[a-z0-9_+\-]{2,40}:$/.test(token) || label === '' || markdown === '') { return null; }
        var url = item.type === 'custom_emoji' ? emojiImagePath(item.url) : '';
        if (item.type === 'custom_emoji' && url === '') { return null; }
        return {
            type: item.type,
            label: label,
            token: token,
            markdown: markdown,
            url: url,
            group: String(item.group || (item.type === 'custom_emoji' ? 'Custom' : 'Emoji'))
        };
    }

    function readEmojiRecents() {
        var raw = storageRead(EMOJI_RECENTS_KEY);
        if (!raw) { return []; }
        try {
            var parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) { return []; }
            var out = [];
            var seen = {};
            parsed.forEach(function (item) {
                var normalized = normalizeEmojiItem(item);
                if (!normalized || out.length >= 24) { return; }
                var key = normalized.type + ':' + normalized.token;
                if (seen[key]) { return; }
                seen[key] = true;
                out.push(normalized);
            });
            return out;
        } catch (e) {
            return [];
        }
    }

    function rememberEmoji(item) {
        var normalized = normalizeEmojiItem(item);
        if (!normalized) { return; }
        var key = normalized.type + ':' + normalized.token;
        var recents = readEmojiRecents().filter(function (recent) {
            return recent.type + ':' + recent.token !== key;
        });
        recents.unshift(normalized);
        storageWrite(EMOJI_RECENTS_KEY, JSON.stringify(recents.slice(0, 24)));
    }

    function buildEmojiPicker(form, adapter) {
        var actionSlot = shellPart(form, '[data-composer-actions-start-slot]');
        var box = shellPart(form, '.composer-box');
        if (!actionSlot || !box) { return; }
        var modal = form.closest('details.composer-details');

        var id = ++emojiPickerSeq;
        var trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'composer-emoji-toggle';
        // The trigger is chrome, and chrome carries no emoji (PRODUCT.md):
        // Fluent's Emoji face in the toolbar's ink, not a colour glyph.
        trigger.appendChild(actionIcon('emoji'));
        trigger.setAttribute('aria-label', 'Emoji');
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-expanded', 'false');

        var dialog = document.createElement('div');
        dialog.className = 'composer-emoji-dialog';
        dialog.id = 'composer-emoji-dialog-' + id;
        dialog.hidden = true;
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', dialog.id + '-title');
        trigger.setAttribute('aria-controls', dialog.id);

        var header = document.createElement('div');
        header.className = 'composer-emoji-header';
        var title = document.createElement('h2');
        title.className = 'composer-emoji-title';
        title.id = dialog.id + '-title';
        title.textContent = 'Emoji';
        var close = document.createElement('button');
        close.type = 'button';
        close.className = 'composer-emoji-close';
        close.setAttribute('aria-label', 'Close emoji');
        close.appendChild(actionIcon('x'));
        header.appendChild(title);
        header.appendChild(close);

        var searchLabel = document.createElement('label');
        searchLabel.className = 'sr-only';
        searchLabel.setAttribute('for', dialog.id + '-search');
        searchLabel.textContent = 'Search emoji';
        var search = document.createElement('input');
        search.type = 'search';
        search.id = dialog.id + '-search';
        search.className = 'composer-emoji-search';
        search.placeholder = 'Search emoji';

        var status = document.createElement('p');
        status.className = 'composer-emoji-status';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        var groups = document.createElement('div');
        groups.className = 'composer-emoji-groups';

        dialog.appendChild(header);
        dialog.appendChild(searchLabel);
        dialog.appendChild(search);
        dialog.appendChild(status);
        dialog.appendChild(groups);
        box.appendChild(dialog);
        actionSlot.appendChild(trigger);

        var rememberedSelection = null;
        var fullCatalog = null;
        var requestSeq = 0;
        var searchTimer = null;

        function activeAdapter() { return form._rbComposerAdapter || adapter; }
        function clearGroups() {
            while (groups.firstChild) { groups.removeChild(groups.firstChild); }
        }
        function closeDialog(destination) {
            if (searchTimer !== null) {
                window.clearTimeout(searchTimer);
                searchTimer = null;
            }
            requestSeq++;
            dialog.hidden = true;
            setTopLayer(false);
            watchPlacement(false);
            trigger.setAttribute('aria-expanded', 'false');
            if (destination === 'trigger') {
                trigger.focus();
            } else if (destination === 'editor') {
                var active = activeAdapter();
                if (active && typeof active.focus === 'function') { active.focus(); }
            }
        }
        function focusableDialogItems() {
            return Array.prototype.slice.call(dialog.querySelectorAll(
                'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"])'
            )).filter(function (element) { return element.offsetParent !== null; });
        }
        function activate(item) {
            var normalized = normalizeEmojiItem(item);
            if (!normalized || !rememberedSelection) { closeDialog('editor'); return; }
            var active = activeAdapter();
            if (active && typeof active.replaceRememberedSelection === 'function') {
                active.replaceRememberedSelection(rememberedSelection, normalized.markdown);
            } else if (active && typeof active.insertMarkdown === 'function') {
                active.insertMarkdown(normalized.markdown);
            }
            rememberEmoji(normalized);
            closeDialog('editor');
        }
        function moveCell(cell, key) {
            var grid = cell.closest('[role="grid"]');
            if (!grid) { return; }
            var cells = Array.prototype.slice.call(grid.querySelectorAll('[role="gridcell"]'));
            var index = cells.indexOf(cell);
            if (index < 0) { return; }
            var row = cell.parentElement;
            var columns = 1;
            if (row) {
                var template = window.getComputedStyle(row).gridTemplateColumns.trim();
                if (template) { columns = Math.max(1, template.split(/\s+/).length); }
            }
            var next = index;
            if (key === 'ArrowLeft') { next = Math.max(0, index - 1); }
            if (key === 'ArrowRight') { next = Math.min(cells.length - 1, index + 1); }
            if (key === 'ArrowUp') { next = Math.max(0, index - columns); }
            if (key === 'ArrowDown') { next = Math.min(cells.length - 1, index + columns); }
            if (next === index) { return; }
            cells.forEach(function (candidate) { candidate.setAttribute('tabindex', '-1'); });
            cells[next].setAttribute('tabindex', '0');
            cells[next].focus();
        }
        function appendGroup(name, items) {
            if (!items.length) { return; }
            var section = document.createElement('section');
            section.className = 'composer-emoji-group';
            var heading = document.createElement('h3');
            heading.className = 'composer-emoji-group-title';
            heading.id = dialog.id + '-group-' + groups.children.length;
            heading.textContent = name;
            var grid = document.createElement('div');
            grid.className = 'composer-emoji-grid';
            grid.setAttribute('role', 'grid');
            grid.setAttribute('aria-labelledby', heading.id);
            var row = document.createElement('div');
            row.className = 'composer-emoji-grid-cells';
            row.setAttribute('role', 'row');
            items.forEach(function (item, index) {
                var cell = document.createElement('button');
                cell.type = 'button';
                cell.className = 'composer-emoji-cell';
                cell.setAttribute('role', 'gridcell');
                cell.setAttribute('aria-label', item.label);
                cell.setAttribute('title', item.label + ' ' + item.token);
                cell.setAttribute('tabindex', index === 0 ? '0' : '-1');
                if (item.type === 'custom_emoji') {
                    var image = document.createElement('img');
                    image.src = item.url;
                    image.alt = '';
                    image.setAttribute('aria-hidden', 'true');
                    cell.appendChild(image);
                } else {
                    cell.textContent = item.markdown;
                }
                cell.addEventListener('click', function () { activate(item); });
                cell.addEventListener('keydown', function (event) {
                    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
                        event.preventDefault();
                        event.stopPropagation();
                        activate(item);
                        return;
                    }
                    if (/^Arrow(?:Left|Right|Up|Down)$/.test(event.key)) {
                        event.preventDefault();
                        moveCell(cell, event.key);
                    }
                });
                row.appendChild(cell);
            });
            grid.appendChild(row);
            section.appendChild(heading);
            section.appendChild(grid);
            groups.appendChild(section);
        }
        function renderItems(rawItems, includeRecents) {
            clearGroups();
            var items = [];
            (rawItems || []).forEach(function (item) {
                var normalized = normalizeEmojiItem(item);
                if (normalized) { items.push(normalized); }
            });
            if (includeRecents) { appendGroup('Recent', readEmojiRecents()); }
            var names = [];
            var grouped = {};
            items.forEach(function (item) {
                var name = item.group || 'Emoji';
                if (!Object.prototype.hasOwnProperty.call(grouped, name)) {
                    grouped[name] = [];
                    names.push(name);
                }
                grouped[name].push(item);
            });
            names.forEach(function (name) { appendGroup(name, grouped[name]); });
            status.textContent = groups.children.length ? '' : 'No emoji found.';
        }
        function requestItems(query) {
            if (query === '' && fullCatalog !== null) {
                renderItems(fullCatalog, true);
                return;
            }
            var seq = ++requestSeq;
            status.textContent = 'Loading emoji…';
            clearGroups();
            composerFetch(form, suggestionUrl(form, { trigger: ':', query: query }), {
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
                credentials: 'same-origin'
            }).then(function (response) {
                return response.ok ? response.json() : null;
            }).then(function (json) {
                if (seq !== requestSeq || dialog.hidden) { return; }
                if (!json || !json.ok || !Array.isArray(json.items)) {
                    closeDialog('trigger');
                    return;
                }
                if (query === '') { fullCatalog = json.items; }
                renderItems(json.items, query === '');
            }).catch(function () {
                if (seq === requestSeq) { closeDialog('trigger'); }
            });
        }
        // Above the mobile breakpoint the dialog is anchored to the box and rises
        // from its top edge. How much room that leaves depends on the mount — a
        // centred New Topic modal sits far higher up the page than a thread dock
        // — so the side is chosen by available room AND the height is capped to
        // it, otherwise a shell sitting high in the viewport pushes the dialog
        // off the top edge. Below the breakpoint the dialog is a fixed bottom
        // sheet that rests on the software keyboard and sizes itself, so the
        // inline cap is cleared and the sheet moves to the top layer (see
        // setTopLayer).
        function placeDialog() {
            if (dialog.hidden) { return; }
            var anchored = window.innerWidth > 640;
            setTopLayer(!anchored);
            var boxRect = box.getBoundingClientRect();
            var margin = 15;   // the 7px offset plus an 8px viewport gutter
            var roomAbove = boxRect.top - margin;
            var roomBelow = window.innerHeight - boxRect.bottom - margin;
            var below = anchored && roomBelow > roomAbove;
            dialog.classList.toggle('is-below', below);
            dialog.style.maxHeight = anchored
                ? Math.max(160, Math.min(440, window.innerHeight * 0.3, below ? roomBelow : roomAbove)) + 'px'
                : '';
        }
        // A phone sheet positioned against the viewport is still held by its
        // mount: the New Topic modal's transform makes the modal the sheet's
        // containing block, and the reply dock's stacking context leaves the
        // sticky top bar painted over the sheet's header and search once the
        // keyboard lifts it. The open sheet is therefore shown as a manual
        // popover, whose top layer neither reaches. It stays in the form, so
        // focus containment and outside-tap closing are unchanged. The
        // attribute exists only while promoted: the browser's [popover]
        // defaults, such as inset: 0 and margin: auto, apply whenever the
        // attribute is present, shown or not, and would move the anchored
        // dialog. Without the Popover API the sheet stays in its mount.
        var topLayer = typeof dialog.showPopover === 'function';
        function setTopLayer(on) {
            if (!topLayer) { return; }
            if (on) {
                if (!dialog.hasAttribute('popover')) { dialog.setAttribute('popover', 'manual'); }
                if (!dialog.matches(':popover-open')) { dialog.showPopover(); }
            } else if (dialog.hasAttribute('popover')) {
                if (dialog.matches(':popover-open')) { dialog.hidePopover(); }
                dialog.removeAttribute('popover');
            }
        }
        // The shell keeps moving under an open dialog: the New Topic modal is
        // centred, so anything that changes its height — the :has() switch to
        // overflow:visible on open, a debounced preview response landing, an
        // upload chip appearing — shifts the box the dialog is anchored to.
        // Placing once at open would leave it hanging off the viewport edge, so
        // placement follows the shell for as long as the dialog is open. The
        // dialog is out of flow and only its own max-height changes, so this
        // cannot feed back into the observed size.
        var placementObserver = typeof window.ResizeObserver === 'function'
            ? new window.ResizeObserver(function () { placeDialog(); })
            : null;
        function watchPlacement(on) {
            if (placementObserver) {
                if (on) { placementObserver.observe(form); } else { placementObserver.disconnect(); }
            }
            if (on) {
                window.addEventListener('resize', placeDialog);
                window.addEventListener('scroll', placeDialog, true);
            } else {
                window.removeEventListener('resize', placeDialog);
                window.removeEventListener('scroll', placeDialog, true);
            }
        }
        addCleanup(form, function () { watchPlacement(false); });

        function openDialog() {
            var active = activeAdapter();
            rememberedSelection = active && typeof active.rememberSelection === 'function'
                ? active.rememberSelection() : { start: adapter.ta.selectionStart || 0, end: adapter.ta.selectionEnd || 0 };
            // Unhide first: the modal's :has() rule reflows around the open
            // dialog, and placement must measure the position that leaves.
            dialog.hidden = false;
            placeDialog();
            watchPlacement(true);
            trigger.setAttribute('aria-expanded', 'true');
            search.value = '';
            requestItems('');
            search.focus();
        }

        trigger.addEventListener('click', function () {
            if (dialog.hidden) { openDialog(); }
            else { closeDialog('trigger'); }
        });
        close.addEventListener('click', function () { closeDialog('trigger'); });
        search.addEventListener('input', function () {
            if (searchTimer !== null) { window.clearTimeout(searchTimer); }
            searchTimer = window.setTimeout(function () {
                searchTimer = null;
                requestItems(search.value.trim());
            }, 200);
        });
        dialog.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeDialog('trigger');
                return;
            }
            if (event.key !== 'Tab') { return; }
            var focusable = focusableDialogItems();
            if (!focusable.length) { event.preventDefault(); return; }
            var index = focusable.indexOf(document.activeElement);
            var next = event.shiftKey ? index - 1 : index + 1;
            if (index < 0) { next = event.shiftKey ? focusable.length - 1 : 0; }
            if (next < 0) { next = focusable.length - 1; }
            if (next >= focusable.length) { next = 0; }
            event.preventDefault();
            focusable[next].focus();
        });
        listenWithCleanup(form, document, 'mousedown', function (event) {
            if (dialog.hidden || dialog.contains(event.target) || trigger.contains(event.target)) { return; }
            closeDialog('trigger');
        });
        if (modal) {
            listenWithCleanup(form, modal, 'toggle', function () {
                if (!modal.open && !dialog.hidden) { closeDialog(); }
            });
        }
        addCleanup(form, function () {
            requestSeq++;
            if (searchTimer !== null) {
                window.clearTimeout(searchTimer);
                searchTimer = null;
            }
            dialog.hidden = true;
            setTopLayer(false);
        });
    }

    // ---- Context-aware Enter-to-send + block continuation (P3-01) ---------
    function textareaInlineCodeOpen(ta) {
        var pos = ta.selectionStart || 0;
        var lineStart = ta.value.lastIndexOf('\n', pos - 1) + 1;
        var before = ta.value.slice(lineStart, pos);
        if (/^\s*```/.test(before)) { return false; }
        var unescaped = before.replace(/\\./g, '');
        return ((unescaped.match(/`/g) || []).length % 2) === 1;
    }
    function textareaEnterShouldSubmit(ta) {
        var line = currentLine(ta);
        if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line)) { return false; }
        if (/^\s*>\s?/.test(line)) { return false; }
        if (inFence(ta)) { return false; }
        if (textareaInlineCodeOpen(ta)) { return false; }
        return true;
    }

    // Continue or end a Markdown list when Enter is pressed inside one. Returns
    // true when it handled the key (so the caller suppresses the default newline).
    function continueList(ta) {
        if (ta.selectionStart !== ta.selectionEnd) { return false; }
        var v = ta.value, pos = ta.selectionStart;
        var lineStart = v.lastIndexOf('\n', pos - 1) + 1;
        var line = v.slice(lineStart, pos);
        var um = line.match(/^(\s*)([-*+])\s+(\S.*)?$/);          // - item / * item
        var om = line.match(/^(\s*)(\d+)([.)])\s+(\S.*)?$/);      // 1. item / 1) item
        if (!um && !om) { return false; }
        var empty = um ? !um[3] : !om[4];
        if (empty) {
            // Enter on a bare marker ends the list: drop the marker, blank line.
            ta.value = v.slice(0, lineStart) + v.slice(pos);
            ta.selectionStart = ta.selectionEnd = lineStart;
        } else {
            var next = um ? (um[1] + um[2] + ' ')
                          : (om[1] + (parseInt(om[2], 10) + 1) + om[3] + ' ');
            ta.value = v.slice(0, pos) + '\n' + next + v.slice(pos);
            ta.selectionStart = ta.selectionEnd = pos + 1 + next.length;
        }
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
    }
    function continueQuote(ta) {
        if (ta.selectionStart !== ta.selectionEnd) { return false; }
        var v = ta.value, pos = ta.selectionStart;
        var lineStart = v.lastIndexOf('\n', pos - 1) + 1;
        var line = v.slice(lineStart, pos);
        var match = line.match(/^(\s*)>\s?(.*)$/);
        if (!match) { return false; }
        if (!match[2] || !match[2].trim()) {
            ta.value = v.slice(0, lineStart) + v.slice(pos);
            ta.selectionStart = ta.selectionEnd = lineStart;
        } else {
            var next = '\n' + match[1] + '> ';
            ta.value = v.slice(0, pos) + next + v.slice(pos);
            ta.selectionStart = ta.selectionEnd = pos + next.length;
        }
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
    }
    function continueEditorialBlock(ta) {
        return continueList(ta) || continueQuote(ta);
    }
    function coarsePointer() {
        try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; }
    }
    function requestComposerSubmit(form) {
        if (form._rbSubmitting) { return false; }
        if (form._rbUploadController && form._rbUploadController.blocksSubmit()) {
            var status = shellPart(form, '[data-composer-submit-status]');
            if (status) { status.textContent = form._rbUploadController.message(); }
            return false;
        }
        var send = shellPart(form, '.composer-send');
        if (send && send.disabled) { return false; }
        if (typeof form.requestSubmit === 'function') { form.requestSubmit(); }
        else if (send) { send.click(); }
        else { return false; }
        return true;
    }
    function wireKeys(form, adapter, prefs) {
        var ta = adapter.ta;
        var targets = adapterEventTargets(adapter, ta, 'keyTargets');
        function onKeyDown(e, target) {
            if (form._rbSubmitting) { return; }
            if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                var key = e.key.toLowerCase();
                var action = key === 'b' ? 'bold'
                    : key === 'i' ? 'italic'
                    : key === 'k' ? 'link'
                    : key === 'e' ? 'code'
                    : null;
                if (action !== null) {
                    e.preventDefault();
                    applyActionForAdapter(adapter, ta, action);
                    return;
                }
            }
            if (e.key === 'Escape') {
                if (form.closest('.post-native-disclosure[open]')) { return; }
                e.preventDefault();
                e.stopPropagation();
                var focused = document.activeElement;
                if (focused && typeof focused.blur === 'function') { focused.blur(); }
                else if (target && typeof target.blur === 'function') { target.blur(); }
                return;
            }
            if (e.isComposing || e.key !== 'Enter') { return; }
            if (e.shiftKey || e.altKey) { return; }
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                requestComposerSubmit(form);
                return;
            }
            if (coarsePointer() || !prefs.enterToSend) { return; }

            var active = form._rbComposerAdapter || adapter;
            var shouldSubmit = true;
            if (active && typeof active.enterShouldSubmit === 'function') {
                try { shouldSubmit = !!active.enterShouldSubmit(); } catch (error) { shouldSubmit = true; }
            }
            if (!shouldSubmit) {
                if (target === ta && prefs.smartLists && continueEditorialBlock(ta)) { e.preventDefault(); }
                return;
            }
            e.preventDefault();
            requestComposerSubmit(form);
        }
        targets.forEach(function (target) {
            target.addEventListener('keydown', function (e) { onKeyDown(e, target); }, target !== ta);
        });
    }

    function wireSubmitState(form, ta, adapter) {
        var send = shellPart(form, '.composer-send');
        if (!send) { return; }
        var status = shellPart(form, '[data-composer-submit-status]');
        var attached = [];

        function activeAdapter() { return form._rbComposerAdapter || adapter; }
        function markdown() {
            var active = activeAdapter();
            return active && typeof active.getMarkdown === 'function' ? active.getMarkdown() : ta.value;
        }
        function update() {
            send.disabled = !!form._rbSubmitting || markdown().trim() === ''
                || !!(form._rbUploadController && form._rbUploadController.blocksSubmit());
        }
        function attach(nextAdapter) {
            if (!nextAdapter || typeof nextAdapter.onChange !== 'function' || attached.indexOf(nextAdapter) !== -1) {
                update();
                return;
            }
            attached.push(nextAdapter);
            nextAdapter.onChange(update);
            update();
        }

        listenWithCleanup(form, form, 'retroboards:uploads-change', update);
        form.addEventListener('submit', function (event) {
            if (form._rbUploadController && form._rbUploadController.blocksSubmit()) {
                event.preventDefault(); event.stopImmediatePropagation();
                if (status) { status.textContent = form._rbUploadController.message(); }
                update();
                return;
            }
            if (form._rbSubmitting) {
                event.preventDefault();
                event.stopImmediatePropagation();
                return;
            }
            var active = activeAdapter();
            if (active && typeof active.getMarkdown === 'function') { ta.value = active.getMarkdown(); }
            if (ta.value.trim() === '') {
                event.preventDefault();
                event.stopImmediatePropagation();
                update();
                if (active && typeof active.focus === 'function') { active.focus(); }
                return;
            }
            form._rbSubmitting = true;
            send.disabled = true;
            form.setAttribute('aria-busy', 'true');
            form.classList.add('is-submitting');
            if (status) { status.textContent = 'Sending…'; }
        }, true);

        attach(adapter);
        function restoreSubmitState() {
            // Native form restoration can happen after pageshow. Reconcile on the
            // next frame so a failed navigation never leaves a disabled Send.
            requestAnimationFrame(function () {
                form._rbSubmitting = false;
                form.removeAttribute('aria-busy');
                form.classList.remove('is-submitting');
                if (status) { status.textContent = ''; }
                var active = activeAdapter();
                if (active !== form._rbComposerFallbackAdapter && ta.value && !active.getMarkdown()) {
                    active.setMarkdown(ta.value);
                }
                if (form._rbDraftController) { form._rbDraftController.restore(); }
                update();
            });
        }
        listenWithCleanup(form, window, 'pageshow', restoreSubmitState);
        form._rbSubmitController = { attach: attach, restore: restoreSubmitState };
    }

    // ---- Expansion / minimize (the inline reply dock) ---------------------
    // The reply dock rests as a one-line entry surface and opens when a member
    // engages with it. Expansion is deliberately TWO-way, and which way depends
    // on whether there is a draft to protect:
    //
    //   empty  + interest leaves  -> fold back up (nothing is at stake)
    //   filled + interest leaves  -> stay open (auto-folding would hide a draft)
    //   filled + explicit minimize -> fold up, keeping every byte of state
    //
    // Minimizing is NOT cancelling: the only thing that changes is this class.
    // The textarea, the Milkdown document, the local and server drafts, the
    // upload tray, and the editor's rich/source mode are all untouched, so
    // reopening restores the draft exactly as it was left.
    // A Messages conversation's composer is the same bottom dock; it has no
    // minimize control, so only the empty/filled rows above apply to it.
    var DOCK_SELECTOR = '.reply-composer, .dm-composer';
    var dockPointerWatch = false;

    function composerIsEmpty(form) {
        // Canonical Markdown, not the textarea: in rich mode the textarea only
        // catches up on the adapter's next sync, so reading it directly would
        // call a composer with a live Milkdown document "empty" and fold a real
        // draft away.
        var adapter = form._rbComposerAdapter || form._rbComposerFallbackAdapter;
        var markdown = null;
        if (adapter && typeof adapter.getMarkdown === 'function') {
            try { markdown = adapter.getMarkdown(); } catch (e) { markdown = null; }
        }
        if (markdown === null || markdown === undefined) {
            var ta = form.querySelector('.composer-input');
            markdown = ta ? ta.value : '';
        }
        if (String(markdown).trim() !== '') { return false; }
        // An upload in flight is composer state even while the body still reads
        // empty — its Markdown only lands when the request resolves.
        var tray = shellPart(form, '[data-composer-upload-tray]');
        return !tray || tray.children.length === 0;
    }

    var dockPointerActive = false;

    function watchDockPointer() {
        if (dockPointerWatch) { return; }
        dockPointerWatch = true;
        // Non-focusable outside taps must still fold an empty dock. Wait until
        // the click target is settled: shrinking a sticky dock on pointerdown
        // can clamp document scrolling and move the pressed post action before
        // pointerup. Capture keeps an unrelated stopPropagation from hiding it.
        function collapseOutside(target) {
            // Only wireExpansion stamps data-composer-dock, so it alone names a dock.
            var open = document.querySelectorAll('.is-expanded[data-composer-dock="1"]');
            for (var i = 0; i < open.length; i++) {
                var form = open[i];
                if (form.contains(target)) { continue; }
                if (form._rbExpansion) { form._rbExpansion.collapseIfEmpty(); }
            }
        }
        document.addEventListener('pointerdown', function () { dockPointerActive = true; }, true);
        document.addEventListener('click', function (event) {
            dockPointerActive = false;
            collapseOutside(event.target);
        }, true);
        function releasePointer(event) {
            // A drag or cancelled gesture may produce no click. Native click
            // dispatch completes before this task; Quote has then filled its dock.
            window.setTimeout(function () {
                dockPointerActive = false;
                collapseOutside(event.target);
            }, 0);
        }
        document.addEventListener('pointerup', releasePointer, true);
        document.addEventListener('pointercancel', releasePointer, true);
    }

    function wireExpansion(form) {
        if (!form.matches || !form.matches(DOCK_SELECTOR)) { return; }
        var minimize = shellPart(form, '[data-composer-minimize]');
        var dockMedia = typeof window.matchMedia === 'function'
            ? window.matchMedia('(max-width: 860px)')
            : null;
        // CSS already supplies the compact geometry and native focus fallback.
        // This stamp hands expansion to the controller, so explicit minimize
        // can fold even a non-empty draft without the fallback reopening it.
        form.setAttribute('data-composer-dock', '1');
        if (minimize) {
            var syncMinimize = function () { minimize.hidden = !dockMedia || !dockMedia.matches; };
            syncMinimize();
            if (dockMedia) { listenWithCleanup(form, dockMedia, 'change', syncMinimize); }
        }
        watchDockPointer();

        function isExpanded() { return form.classList.contains('is-expanded'); }

        function expand(focusEditor) {
            form.classList.add('is-expanded');
            if (!focusEditor) { return; }
            var adapter = form._rbComposerAdapter || form._rbComposerFallbackAdapter;
            if (adapter && typeof adapter.focus === 'function') {
                try { adapter.focus(); } catch (e) {}
            }
        }

        function minimizeDock() {
            if (!isExpanded()) { return; }
            // Leaving the caret in a clipped one-line dock keeps the soft
            // keyboard up over a composer the member just put away.
            var active = document.activeElement;
            if (active && active !== document.body && form.contains(active) && typeof active.blur === 'function') {
                active.blur();
            }
            form.classList.remove('is-expanded');
        }

        function collapseIfEmpty() {
            // A dock showing a validation error stays open: folded, the error
            // would sit under an empty one-line input with nothing beside it.
            if (form.querySelector('.field-error, [aria-invalid="true"]')) { return; }
            if (isExpanded() && composerIsEmpty(form)) { form.classList.remove('is-expanded'); }
        }

        listenWithCleanup(form, form, 'focusin', function () { expand(false); });
        listenWithCleanup(form, form, 'input', function () { expand(false); });
        listenWithCleanup(form, form, 'click', function (event) {
            if (isExpanded()) { return; }
            // Two controls must never read as "open the dock": the send button
            // submits the draft already in it, and the minimize button has just
            // folded it — this listener runs after the button's own handler, so
            // without the guard a minimize click would immediately reopen.
            if (!event.target.closest) { return; }
            if (event.target.closest('.composer-send, [data-composer-minimize]')) { return; }
            expand(true);
        });
        listenWithCleanup(form, form, 'focusout', function () {
            // Deferred by a tick: during any internal move (editor -> toolbar,
            // Source toggle, emoji dialog, a suggestion option) focusout fires
            // before the new element takes focus, so activeElement is only
            // trustworthy afterwards. Every composer popover mounts inside the
            // form, so one contains() check covers all of them.
            window.setTimeout(function () {
                if (form._rbComposerDestroyed) { return; }
                if (form.contains(document.activeElement) || dockPointerActive) { return; }
                collapseIfEmpty();
            }, 0);
            // Deliberately no document.hasFocus() guard: tabbing past the last
            // control leaves the page for the browser chrome, which reads as
            // "the window lost focus" but IS the member leaving the composer.
            // The cases that guard would have covered are already handled by
            // contains(): opening the attachment picker clicks a hidden input
            // and leaves the trigger button focused inside the form, and a
            // window blur keeps activeElement on the editor.
        });
        if (minimize) {
            listenWithCleanup(form, minimize, 'click', minimizeDock);
        }

        form._rbExpansion = {
            isExpanded: isExpanded,
            expand: expand,
            minimize: minimizeDock,
            collapseIfEmpty: collapseIfEmpty
        };
        // Local draft restoration happens synchronously before this controller
        // is installed, so its input event cannot expand the dock. Derive the
        // initial presentation from the canonical adapter state and preserve
        // focus that entered the native form while enhancement was loading.
        if (!composerIsEmpty(form) || form.contains(document.activeElement)) { expand(false); }
        addCleanup(form, function () {
            form._rbExpansion = null;
            form.removeAttribute('data-composer-dock');
            if (minimize) { minimize.hidden = true; }
        });
    }

    function enhanceComposerTags(form) {
        var native = draftControl(form, 'tag_ids');
        if (!native || native.hidden) { return; }
        var boxes = Array.from(native.querySelectorAll('input'));
        if (!boxes.length) { return; }
        var search = document.createElement('input');
        var list = document.createElement('div');
        var chips = document.createElement('div');
        var board = form.querySelector('[data-compose-board-select]');
        var active = -1;
        var matches = [];
        var listId = 'topic-tag-options-' + (++tagPickerCount);
        search.className = 'input';
        search.type = 'search';
        search.placeholder = 'Search tags';
        search.setAttribute('aria-label', 'Search tags');
        search.setAttribute('role', 'combobox');
        search.setAttribute('aria-autocomplete', 'list');
        search.setAttribute('aria-controls', listId);
        list.id = listId;
        list.setAttribute('role', 'listbox');
        chips.className = 'composer-tag-chips';
        native.before(chips, search, list);
        native.hidden = true;
        function label(box) { return box.closest('label').querySelector('strong').textContent; }
        function open(show) {
            list.hidden = !show;
            search.setAttribute('aria-expanded', String(show));
            if (!show) { active = -1; search.removeAttribute('aria-activedescendant'); }
        }
        function change(box, checked) {
            box.checked = checked;
            box.dispatchEvent(new Event('change', { bubbles: true }));
        }
        function draw(show) {
            var query = search.value.trim().toLowerCase();
            matches = boxes.filter(function (box) { return !box.checked && !box.disabled && box.closest('label').textContent.toLowerCase().includes(query); });
            active = -1;
            search.removeAttribute('aria-activedescendant');
            list.replaceChildren();
            matches.forEach(function (box, i) {
                var option = document.createElement('div');
                option.id = listId + '-' + i;
                option.setAttribute('role', 'option');
                option.className = 'composer-tag-option';
                option.textContent = box.closest('label').textContent.trim();
                option.addEventListener('mousedown', function (event) { event.preventDefault(); });
                option.addEventListener('click', function () { choose(i); });
                list.appendChild(option);
            });
            chips.replaceChildren();
            boxes.filter(function (box) { return box.checked && !box.disabled; }).forEach(function (box) {
                var chip = document.createElement('button');
                chip.type = 'button'; chip.className = 'chip';
                chip.textContent = label(box) + ' ×';
                chip.setAttribute('aria-label', 'Remove ' + label(box));
                chip.addEventListener('click', function () { change(box, false); search.focus(); });
                chips.appendChild(chip);
            });
            open(show && matches.length > 0);
        }
        function choose(i) {
            if (!matches[i]) { return; }
            search.value = '';
            change(matches[i], true);
            search.focus();
            draw(false);
        }
        function boardChanged() {
            var enabled = !board || board.selectedOptions[0]?.dataset.boardTagsEnabled === '1';
            boxes.forEach(function (box) { box.disabled = !enabled; });
            search.disabled = !enabled;
            draw(false);
        }
        search.addEventListener('input', function () { draw(true); });
        search.addEventListener('focus', function () { draw(true); });
        search.addEventListener('blur', function () { open(false); });
        search.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && !list.hidden) { event.preventDefault(); event.stopPropagation(); open(false); return; }
            if (event.key === 'Enter') { event.preventDefault(); if (!list.hidden) { choose(active < 0 ? 0 : active); } return; }
            if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !matches.length) { return; }
            event.preventDefault();
            open(true);
            active = event.key === 'ArrowDown' ? (active + 1) % matches.length : (active <= 0 ? matches.length - 1 : active - 1);
            Array.from(list.children).forEach(function (option, i) { option.setAttribute('aria-selected', String(i === active)); });
            search.setAttribute('aria-activedescendant', list.children[active].id);
            list.children[active].scrollIntoView({ block: 'nearest' });
        });
        native.addEventListener('change', function () { draw(false); });
        if (board) {
            board.addEventListener('change', boardChanged);
            board.addEventListener('input', boardChanged);
        }
        form.addEventListener('rb:draft-fields-restored', boardChanged);
        boardChanged();
    }
    var tagPickerCount = 0;

    function enhance(form, prefs) {
        var ta = form.querySelector('.composer-input');
        if (!ta) { return; }
        if (!ta.hasAttribute('data-rb-enhanced') && !form._rbPendingDraftFields) {
            form._rbEarlyDraftEdits = {};
            form._rbPendingDraftFields = function (event) {
                if (form._rbApplyingDraft) { return; }
                if (draftFieldNames.indexOf(draftName(event.target)) !== -1) { form._rbEarlyDraftEdits[draftName(event.target)] = true; }
            };
            form.addEventListener('input', form._rbPendingDraftFields);
            form.addEventListener('change', form._rbPendingDraftFields);
        }
        // The optional module loads asynchronously. Keep the server textarea
        // usable while it loads, then wire pickers, uploads and keyboard targets
        // once with the resolved adapter. A failed import resolves to null and
        // enhances the textarea instead; later inbox forms use the same result.
        if (document.body.getAttribute('data-wysiwyg-composer') === '1'
            && !form.hasAttribute('data-no-wysiwyg') && !wysiwygResolved) {
            if (!form._rbPendingComposerInput) {
                form._rbPendingComposerInput = function () { form._rbEditedBeforeEnhance = true; };
                ta.addEventListener('input', form._rbPendingComposerInput);
            }
            loadWysiwygAdapter();
            return;
        }
        form._rbComposerEnhance = function () {
            maybeUpgradeWysiwyg(form, ta, form._rbComposerFallbackAdapter || form._rbComposerAdapter);
        };
        if (ta.getAttribute('data-rb-enhanced')) {
            form._rbComposerEnhance();
            return;
        }
        form._rbComposerDestroyed = false;
        form._rbComposerCleanups = [];
        form._rbComposerRequests = [];
        ta.setAttribute('data-rb-enhanced', '1');
        if (form._rbPendingComposerInput) {
            ta.removeEventListener('input', form._rbPendingComposerInput);
            form._rbPendingComposerInput = null;
        }
        if (form._rbPendingDraftFields) {
            form.removeEventListener('input', form._rbPendingDraftFields);
            form.removeEventListener('change', form._rbPendingDraftFields);
            form._rbPendingDraftFields = null;
        }
        enhanceComposerTags(form);
        stampIdempotency(form);
        if (draftsEnabled() && !form.hasAttribute('data-no-draft')) {
            var context = draftContext(form);
            var pending = rememberHistorySubmission(form, context, true);
            var saved = storageRead(draftKeyFor(draftUser(), context));
            // Back may restore an older native textarea before the lazy editor
            // loads. Initialize from the matching unconfirmed submission, but
            // never replace a newer local draft or typing during the import.
            if (pending && !pending.completed && !form._rbEditedBeforeEnhance && sameDraftBody(saved, pending.body)) {
                ta.value = saved;
            }
        }
        var adapter = new TextareaComposerAdapter(form, ta);
        form._rbComposerFallbackAdapter = adapter;
        form._rbComposerAdapter = adapter;
        buildToolbar(form, ta);
        buildCounter(form, adapter);
        adapter = maybeUpgradeWysiwyg(form, ta, adapter);
        buildPreview(form, prefs, adapter, form._rbComposerFallbackAdapter);
        // Wire slash suggestions before wireKeys so their keydown listener runs
        // first: when the menu is open it consumes Enter/Escape (via
        // stopImmediatePropagation) before enter-to-send / list-continuation see it.
        wireSlashMenu(form, adapter);
        wireReferencePickers(form, adapter);
        buildEmojiPicker(form, adapter);
        wireKeys(form, adapter, prefs);
        wireSubmitState(form, ta, adapter);
        // A form may opt out of local draft autosave (data-no-draft). The inline
        // post-edit form does: its textarea is server-pre-filled with the current
        // body, so a saved draft is never restored into it (the !ta.value guard
        // fails) and there is no Drafts-page resume target — autosaving would only
        // leave a misleading, unrecoverable draft that the next load discards.
        if (draftsEnabled() && !form.hasAttribute('data-no-draft')) { wireDrafts(form, adapter); }
        wireUploads(form, adapter);
        // Last: emptiness is read through the active adapter, so the dock must
        // be wired after the WYSIWYG upgrade and the draft restore have settled.
        wireExpansion(form);
        // Lazy rich-editor imports can finish after the initial pageshow event.
        if (form._rbSubmitController) { form._rbSubmitController.restore(); }
    }

    document.addEventListener('DOMContentLoaded', function () {
        clearCompletedDraftSubmits();
        enhanceWithin(document);
        renderDraftsPage();
    });
})();

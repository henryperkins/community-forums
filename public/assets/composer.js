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
        replaceRange(ta, ta.selectionStart, ta.selectionEnd, markdown);
    };
    TextareaComposerAdapter.prototype.rememberSelection = function () {
        return { start: this.ta.selectionStart || 0, end: this.ta.selectionEnd || 0 };
    };
    TextareaComposerAdapter.prototype.activeTextbox = function () { return this.ta; };
    TextareaComposerAdapter.prototype.restoreSelection = function (mark) {
        this.ta.focus();
        this.ta.setSelectionRange(mark.start, mark.end);
    };
    TextareaComposerAdapter.prototype.replaceRememberedSelection = function (mark, markdown) {
        replaceRange(this.ta, mark.start, mark.end, markdown);
    };
    TextareaComposerAdapter.prototype.insertTrigger = function (token) {
        var before = this.ta.value.slice(0, this.ta.selectionStart);
        this.replaceSelection((before && !/[\s(]$/.test(before) ? ' ' : '') + token);
    };
    TextareaComposerAdapter.prototype.selectionLinkContext = function () {
        var ta = this.ta;
        var start = ta.selectionStart, end = ta.selectionEnd;
        // Resolve complete inline links, including escaped brackets and parentheses.
        // A partial/cross-link selection remains exactly the text the author chose.
        var links = /(?<!!)\[((?:\\.|[^\]\\\n])*)\]\((?:<((?:\\.|[^>\\\n])*)>|((?:\\.|[^()\s\\]|\([^()\s]*\))*))\)/g;
        var match;
        while ((match = links.exec(ta.value))) {
            if (start >= match.index && end <= links.lastIndex) {
                return { text: unescapeMarkdown(match[1]), href: unescapeMarkdown(match[2] || match[3] || ''),
                    start: match.index, end: links.lastIndex, isExistingLink: true };
            }
        }
        return { text: ta.value.slice(start, end), href: '', start: start, end: end, isExistingLink: false };
    };
    function unescapeMarkdown(value) { return value.replace(/\\([!-/:-@[-\x60{-~])/g, '$1'); }
    TextareaComposerAdapter.prototype.applyLink = function (input) {
        var label = input.text.replace(/[\\[\]*_~!<>&|\x60]/g, '\\$&');
        var href = input.href.replace(/[\\()&]/g, '\\$&');
        replaceRange(this.ta, input.start, input.end, '[' + label + '](' + href + ')');
        return true;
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
    TextareaComposerAdapter.prototype.slashState = function () { return slashState(this.ta); };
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
        fingerprint: submissionFingerprint,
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
        replaceRange(ta, s, e, before + sel + after);
        ta.selectionStart = s + before.length;
        ta.selectionEnd = s + before.length + sel.length;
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
        task: { label: 'Task list', icon: 'task-list', before: '\n- [ ] ', after: '', prefix: '- [ ] ', active: 'task-line' },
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
        'task-list': {20: [['M5.85 4.35a.5.5 0 1 0-.7-.7L3.5 5.29l-.65-.64a.5.5 0 1 0-.7.7l1 1c.2.2.5.2.7 0zM8.5 5a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1zm0 5a.5.5 0 0 0 0 1h9a.5.5 0 0 0 0-1zM8 15.5c0-.28.22-.5.5-.5h9a.5.5 0 0 1 0 1h-9a.5.5 0 0 1-.5-.5M5.85 9.85a.5.5 0 1 0-.7-.7L3.5 10.79l-.65-.64a.5.5 0 0 0-.7.7l1 1c.2.2.5.2.7 0zm0 4.3c.2.2.2.5 0 .7l-2 2a.5.5 0 0 1-.7 0l-1-1a.5.5 0 0 1 .7-.7l.65.64 1.65-1.64c.2-.2.5-.2.7 0']]},
        'code-block': {16: [['M4.5 2A2.5 2.5 0 0 0 2 4.5v7A2.5 2.5 0 0 0 4.5 14h7a2.5 2.5 0 0 0 2.5-2.5v-7A2.5 2.5 0 0 0 11.5 2zM3 4.5C3 3.67 3.67 3 4.5 3h7c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5zm6.85 1.15a.5.5 0 1 0-.7.7L10.79 8 9.15 9.65a.5.5 0 0 0 .7.7l2-2a.5.5 0 0 0 0-.7zm-3 .7a.5.5 0 0 0-.7-.7l-2 2a.5.5 0 0 0 0 .7l2 2a.5.5 0 0 0 .7-.7L5.21 8z']], 20: [['M6 3a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3zM4 6c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zm4.85 1.85a.5.5 0 1 0-.7-.7l-2.5 2.5a.5.5 0 0 0 0 .7l2.5 2.5a.5.5 0 0 0 .7-.7L6.71 10zm3-.7a.5.5 0 0 0-.7.7L13.29 10l-2.14 2.15a.5.5 0 0 0 .7.7l2.5-2.5a.5.5 0 0 0 0-.7z']]},
        'spoiler': {16: [['m10.12 10.83 4.03 4.02a.5.5 0 0 0 .7-.7l-13-13a.5.5 0 1 0-.7.7l3.23 3.23q-.72.52-1.18 1.1a7 7 0 0 0-1.12 1.99l-.05.14-.01.06s-.08.5.35.61a.5.5 0 0 0 .61-.35L3 8.6a3 3 0 0 1 .2-.52c.16-.34.4-.8.78-1.26q.44-.55 1.13-1.02l1.57 1.58a2.5 2.5 0 1 0 3.45 3.45m-.74-.74a1.5 1.5 0 1 1-1.97-1.97zm-3.06-5.9.85.86Q7.57 5 8 5c2.04 0 3.29.91 4.03 1.82A6 6 0 0 1 13 8.6v.02a.5.5 0 0 0 .97-.25v-.02l-.06-.18-.2-.5a7 7 0 0 0-.92-1.49A6 6 0 0 0 8 4a7 7 0 0 0-1.68.2']], 20: [['M2.85 2.15a.5.5 0 1 0-.7.7l3.5 3.5a8 8 0 0 0-3.37 5.05.5.5 0 1 0 .98.2 7 7 0 0 1 3.1-4.53l1.6 1.59a3.5 3.5 0 1 0 4.88 4.89l4.3 4.3a.5.5 0 0 0 .71-.7zm9.27 10.68a2.5 2.5 0 1 1-3.45-3.45zm-2-4.83 3.38 3.38A3.5 3.5 0 0 0 10.12 8M10 6q-.86 0-1.67.21l-.8-.8A8 8 0 0 1 10 5c3.7 0 6.94 2.67 7.72 6.4a.5.5 0 0 1-.98.2A7 7 0 0 0 10 6']]},
        'link': {16: [['M9.5 4h1a3.5 3.5 0 0 1 .2 7H9.5a.5.5 0 0 1-.1-.99h.1l1-.01a2.5 2.5 0 0 0 .16-5H9.5a.5.5 0 0 1-.09-1zh1zm-4 0h1a.5.5 0 0 1 .09 1H5.5a2.5 2.5 0 0 0-.16 5H6.5a.5.5 0 0 1 .09 1H5.5a3.5 3.5 0 0 1-.2-7zh1zm0 3h5a.5.5 0 0 1 .09 1H5.5a.5.5 0 0 1-.09-1z']], 20: [['M8 6a.5.5 0 0 1 .09 1H6a3 3 0 0 0-.2 6H8a.5.5 0 0 1 .09 1H6a4 4 0 0 1-.22-8H8m6 0a4 4 0 0 1 .22 8H12a.5.5 0 0 1-.09-1H14a3 3 0 0 0 .2-6H12a.5.5 0 0 1-.09-1H14M6 9.5h8a.5.5 0 0 1 .09 1H6a.5.5 0 0 1-.09-1zh8z']]},
        'mention': {16: [['M8 1a7 7 0 0 1 7 7c0 2.13-1.1 3.5-2.5 3.5-.89 0-1.65-.55-2.1-1.49a3.2 3.2 0 0 1-2.65 1.49C5.92 11.5 4.5 9.9 4.5 8s1.42-3.5 3.25-3.5c.89 0 1.67.37 2.25.97V5a.5.5 0 0 1 1 0v3c0 1.87.9 2.5 1.5 2.5S14 9.87 14 8a6 6 0 1 0-3.75 5.56c.2-.08.44-.04.6.11.24.24.18.65-.14.79Q9.45 14.99 8 15A7 7 0 0 1 8 1m-.25 4.5C6.55 5.5 5.5 6.58 5.5 8s1.05 2.5 2.25 2.5S10 9.42 10 8 8.95 5.5 7.75 5.5']], 20: [['M10 2a8 8 0 0 1 8 8c0 2.5-1.38 4-3 4-1.07 0-2.04-.66-2.57-1.82A3.4 3.4 0 0 1 9.5 14c-2 0-3.5-1.87-3.5-4s1.5-4 3.5-4c1 0 1.88.47 2.5 1.2v-.7a.5.5 0 0 1 1 0V10l.01.39c.13 1.87 1.17 2.6 1.99 2.6.88 0 2-.83 2-2.99a7 7 0 1 0-4.71 6.61q.32-.1.56.13c.25.25.17.67-.16.8Q11.42 18 10 18a8 8 0 0 1 0-16m-.5 5C8.19 7 7 8.27 7 10s1.19 3 2.5 3 2.5-1.27 2.5-3-1.19-3-2.5-3']]},
        'number-symbol': {16: [['M7 2.6a.5.5 0 1 0-1-.19L5.55 5H3.5a.5.5 0 0 0 0 1h1.86l-.73 4H2.5a.5.5 0 0 0 0 1h1.95L4 13.41a.5.5 0 0 0 .98.18L5.46 11h3.98l-.43 2.4a.5.5 0 0 0 .98.19l.47-2.59h2.04a.5.5 0 0 0 0-1h-1.86l.73-4h2.13a.5.5 0 1 0 0-1h-1.95L12 2.6a.5.5 0 1 0-.98-.19l-.47 2.6H6.55zM6.36 6h3.99l-.73 4H5.64z']], 20: [['M8.99 2.6a.5.5 0 0 0-.98-.2L7.09 7H3.5a.5.5 0 1 0 0 1h3.39l-.8 4H2.5a.5.5 0 0 0 0 1h3.4L5 17.4a.5.5 0 1 0 .98.2l.92-4.6h5l-.9 4.4a.5.5 0 0 0 .98.2l.95-4.6h3.56a.5.5 0 0 0 0-1h-3.36l.82-4h3.54a.5.5 0 1 0 0-1h-3.33l.9-4.39a.5.5 0 1 0-.98-.2l-.95 4.6H8.11zM7.91 8h5.03l-.82 4h-5z']]},
        'slash-forward': {16: [['M10.44 2.04c.26.1.38.4.27.65l-4.5 11a.5.5 0 0 1-.92-.38l4.5-11a.5.5 0 0 1 .65-.27']], 20: [['M12.66 2.03c.26.08.4.37.31.63l-5 15a.5.5 0 1 1-.94-.32l5-15a.5.5 0 0 1 .63-.31']]},
        'emoji': {16: [['M6.25 7.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5m-.11 1.92a.5.5 0 1 0-.75.66 3.5 3.5 0 0 0 5.22 0 .5.5 0 0 0-.75-.66 2.5 2.5 0 0 1-3.72 0M10.5 7A.75.75 0 1 1 9 7a.75.75 0 0 1 1.5 0M14 8A6 6 0 1 0 2 8a6 6 0 0 0 12 0M3 8a5 5 0 1 1 10 0A5 5 0 0 1 3 8']], 20: [['M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0M3 10a7 7 0 1 1 14 0 7 7 0 0 1-14 0m10.5-1.5a1 1 0 1 0-2 0 1 1 0 0 0 2 0m-5 0a1 1 0 1 0-2 0 1 1 0 0 0 2 0m-1.61 4.01a.5.5 0 1 0-.78.63 5 5 0 0 0 7.78 0 .5.5 0 1 0-.78-.63 4 4 0 0 1-6.22 0']]},
        'attach': {16: [['M2.28 7.98a.5.5 0 0 0 .86.35l4.6-4.6A2.5 2.5 0 0 1 12 5.5a2.5 2.5 0 0 1-.73 1.77l-5.3 5.3a1 1 0 0 1-1.71-.7 1 1 0 0 1 .3-.71l5.3-5.3a.5.5 0 0 0-.7-.7l-5.32 5.29a2 2 0 1 0 2.83 2.83l5.3-5.3A3.49 3.49 0 0 0 9.5 2c-.9 0-1.8.34-2.48 1.02l-4.6 4.6a.5.5 0 0 0-.14.35']], 20: [['m4.83 10.48 5.65-5.65a3 3 0 0 1 4.25 4.24L8 15.8a1.5 1.5 0 0 1-2.12-2.12l6-6.01a.5.5 0 1 0-.7-.71l-6 6.01a2.5 2.5 0 0 0 3.53 3.54l6.71-6.72a4 4 0 1 0-5.65-5.66L4.12 9.78a.5.5 0 0 0 .7.7']]},
        'check': {16: [['M13.86 3.66a.5.5 0 0 1-.02.7l-7.93 7.48a.6.6 0 0 1-.84-.02L2.4 9.1a.5.5 0 0 1 .72-.7l2.4 2.44 7.65-7.2a.5.5 0 0 1 .7.02']], 20: [['M3.37 10.17a.5.5 0 0 0-.74.66l4 4.5c.19.22.52.23.72.02l10.5-10.5a.5.5 0 0 0-.7-.7L7.02 14.27z']]},
        'plus': {16: [['M8 2c.28 0 .5.22.5.5v5h5a.5.5 0 0 1 0 1h-5v5a.5.5 0 0 1-1 0v-5h-5a.5.5 0 0 1 0-1h5v-5c0-.28.22-.5.5-.5']], 20: [['M10 2.5c.28 0 .5.22.5.5v6.5H17a.5.5 0 0 1 0 1h-6.5V17a.5.5 0 0 1-1 0v-6.5H3a.5.5 0 0 1 0-1h6.5V3c0-.28.22-.5.5-.5']]},
        'x': {16: [['m2.59 2.72.06-.07a.5.5 0 0 1 .63-.06l.07.06L8 7.29l4.65-4.64a.5.5 0 0 1 .7.7L8.71 8l4.64 4.65c.18.17.2.44.06.63l-.06.07a.5.5 0 0 1-.63.06l-.07-.06L8 8.71l-4.65 4.64a.5.5 0 0 1-.7-.7L7.29 8 2.65 3.35a.5.5 0 0 1-.06-.63l.06-.07z']], 20: [['m4.09 4.22.06-.07a.5.5 0 0 1 .63-.06l.07.06L10 9.29l5.15-5.14a.5.5 0 0 1 .63-.06l.07.06c.18.17.2.44.06.63l-.06.07L10.71 10l5.14 5.15c.18.17.2.44.06.63l-.06.07a.5.5 0 0 1-.63.06l-.07-.06L10 10.71l-5.15 5.14a.5.5 0 0 1-.63.06l-.07-.06a.5.5 0 0 1-.06-.63l.06-.07L9.29 10 4.15 4.85a.5.5 0 0 1-.06-.63l.06-.07z']]},
        'eye': {16: [['M2.98 8.62a.5.5 0 0 1-.6.36c-.44-.11-.36-.6-.36-.6l.01-.07.05-.14q.06-.2.2-.5c.18-.4.47-.95.92-1.49C4.1 5.08 5.6 4 8 4s3.9 1.09 4.8 2.18a7 7 0 0 1 1.18 2.17v.02a.5.5 0 0 1-.96.26L13 8.6a3 3 0 0 0-.2-.52 6 6 0 0 0-.78-1.26A5 5 0 0 0 8 5c-2.04 0-3.29.91-4.03 1.82A6 6 0 0 0 3 8.6zM8 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6.5 9.5a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0']], 20: [['M3.26 11.6A7 7 0 0 1 10 6c3.2 0 6.06 2.33 6.74 5.6a.5.5 0 0 0 .98-.2A8 8 0 0 0 10 5a8 8 0 0 0-7.72 6.4.5.5 0 0 0 .98.2M10 8a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7m-2.5 3.5a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0']]},
        'chevron-down': {16: [['M3.15 5.65c.2-.2.5-.2.7 0L8 9.79l4.15-4.14a.5.5 0 0 1 .7.7l-4.5 4.5a.5.5 0 0 1-.7 0l-4.5-4.5a.5.5 0 0 1 0-.7']], 20: [['M15.85 7.65c.2.2.2.5 0 .7l-5.46 5.49a.55.55 0 0 1-.78 0L4.15 8.35a.5.5 0 1 1 .7-.7L10 12.8l5.15-5.16c.2-.2.5-.2.7 0']]},
        'search': {16: [['M11.02 11.73a5.5 5.5 0 1 1 .7-.7l3.13 3.12a.5.5 0 0 1-.7.7zM12 7.5a4.5 4.5 0 1 0-9 0 4.5 4.5 0 0 0 9 0']], 20: [['M13.73 14.44a6.5 6.5 0 1 1 .7-.7l3.42 3.4a.5.5 0 0 1-.63.77l-.07-.06zm-.71-.71A5.5 5.5 0 0 0 15 9.5a5.5 5.5 0 1 0-1.98 4.23']]}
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
        if (key === 'link' && ta.form._rbLinkDialog) {
            ta.form._rbLinkDialog.open(adapter);
            return true;
        }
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

    // A task marker is a bullet plus a checkbox. Completed boxes count; an
    // indented marker is not at the line start and stays inactive.
    function taskLine(line) {
        return /^- \[[ xX]\]( |$)/.test(line);
    }

    function actionActive(ta, action) {
        if (!action.active) { return false; }
        var s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
        if (action.active === 'inline') {
            if (s < action.before.length
                || v.slice(s - action.before.length, s) !== action.before
                || v.slice(e, e + action.after.length) !== action.after) { return false; }
            // A star also marks bold, so the stars around **bold** are not
            // italic. Count each run: one star or three is italic.
            if (action.before === '*') {
                var open = 0, close = 0;
                while (open < s && v.charAt(s - open - 1) === '*') { open++; }
                while (e + close < v.length && v.charAt(e + close) === '*') { close++; }
                return Math.min(open, close) % 2 === 1;
            }
            return true;
        }
        if (action.active === 'line') {
            var line = currentLine(ta);
            if ((action.prefix || '') === '- ' && taskLine(line)) { return false; }
            return line.indexOf(action.prefix || '') === 0;
        }
        if (action.active === 'task-line') {
            return taskLine(currentLine(ta));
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
    function discussionForm(form) {
        return /^(?:\/threads|\/t\/\d+\/reply|\/posts\/\d+\/edit)$/.test(form.getAttribute('action') || '');
    }

    function toolButton(label, className) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = className;
        button.textContent = label;
        return button;
    }

    // A Format or Insert menu item reads as the post and account menus do: its
    // Fluent icon (ADR 0060), then its label.
    function toolRow(button, icon, label) {
        var text = document.createElement('span');
        text.className = 'composer-tool-label';
        text.textContent = label;
        button.textContent = '';
        button.append(icon, text);
        return button;
    }

    // The Insert items' icons. Mention, reference and commands draw the
    // character that starts each one as you type: @, # and /.
    var INSERT_ICONS = {
        mention: { icon: 'mention' },
        reference: { icon: 'number-symbol' },
        commands: { icon: 'slash-forward' },
        emoji: { icon: 'emoji' },
        image: { icon: 'attach' }
    };

    function usableLinkDestination(raw) {
        var href = raw.trim();
        if (!href || /[\x00-\x1f\x7f]/.test(raw) || /^[\\/]{2}/.test(href)) { return ''; }
        var scheme = href.match(/^([a-z][a-z\d+.-]*):/i);
        if (scheme && !/^(https?|mailto)$/i.test(scheme[1])) { return ''; }
        if (/^https?:/i.test(href) && !/^https?:\/\/[^/\s]/i.test(href)) { return ''; }
        if (/^mailto:\s*$/i.test(href)) { return ''; }
        try { new URL(href, document.baseURI); } catch (e) { return ''; }
        return href.replace(/[ <>]/g, encodeURIComponent);
    }

    function buildLinkDialog(form, ta, id) {
        var dialog = document.createElement('dialog');
        dialog.className = 'composer-link-dialog';
        dialog.setAttribute('aria-labelledby', id + '-title');
        var title = document.createElement('h2');
        title.id = id + '-title';
        title.textContent = 'Insert link';
        dialog.appendChild(title);
        function field(labelText) {
            var label = document.createElement('label');
            label.textContent = labelText;
            var input = document.createElement('input');
            input.className = 'input';
            input.type = 'text';
            input.autocomplete = 'off';
            label.appendChild(input);
            dialog.appendChild(label);
            return input;
        }
        var label = field('Link text');
        var destination = field('Destination');
        destination.inputMode = 'url';
        var error = document.createElement('p');
        error.className = 'field-error';
        error.id = id + '-error';
        error.setAttribute('role', 'alert');
        destination.setAttribute('aria-describedby', error.id);
        var actions = document.createElement('div');
        actions.className = 'composer-link-actions';
        var cancel = toolButton('Cancel', 'btn btn-secondary');
        var confirm = toolButton('Insert link', 'btn');
        actions.append(cancel, confirm);
        dialog.append(error, actions);
        var owner, selection, context;
        var fieldEdits = 0, redoSteps = 0, sourceBoundary = null;
        dialog.addEventListener('input', function () { fieldEdits++; });
        listenWithCleanup(form, document, 'input', function (event) {
            if (event.isTrusted && event.inputType && event.target !== ta && !dialog.contains(event.target)) {
                // Chromium can undo another live field without a cancellable
                // beforeinput. Source can undo its later edits up to this value.
                sourceBoundary = { body: ta.value, nativeValue: null };
                redoSteps = 0;
            }
        }, true);
        listenWithCleanup(form, ta, 'input', function (event) {
            if (event.inputType === 'historyUndo') { redoSteps++; }
            else if (event.inputType === 'historyRedo') { redoSteps = Math.max(0, redoSteps - 1); }
            else { redoSteps = 0; }
            if (sourceBoundary) {
                // A typed character followed by Backspace can produce the
                // same text at a later undo position. Only a real Undo back
                // to the boundary closes the source's native editing history.
                if (!event.isTrusted || !event.inputType) {
                    sourceBoundary.body = ta.value;
                    sourceBoundary.nativeValue = null;
                } else {
                    sourceBoundary.nativeValue = event.inputType === 'historyUndo' && ta.value === sourceBoundary.body ? null : ta.value;
                }
            }
        });
        listenWithCleanup(form, ta, 'keydown', function (event) {
            if (!fieldEdits || event.defaultPrevented || event.isComposing || event.altKey
                || !(event.ctrlKey || event.metaKey) || !document.queryCommandEnabled || !document.execCommand) { return; }
            var key = event.key.toLowerCase();
            var command = key === 'z' ? (event.shiftKey ? 'redo' : 'undo') : key === 'y' && !event.shiftKey ? 'redo' : '';
            if (!command) { return; }
            if (command === 'undo' && sourceBoundary && sourceBoundary.nativeValue !== ta.value) { event.preventDefault(); return; }
            // WebKit can still enable native Redo after new text has replaced
            // an undone edit. Only replay source edits undone on this branch.
            if (command === 'redo' && !redoSteps) { event.preventDefault(); return; }
            // WebKit keeps detached dialog fields in the document's native
            // undo stack. Skip their silent steps until the first live edit.
            var reachedControl = false, handled = false, remaining = fieldEdits + 1;
            function reached(event) {
                reachedControl = true;
                if (event.type === 'beforeinput' && event.target !== ta) { event.preventDefault(); }
            }
            document.addEventListener('beforeinput', reached, true);
            document.addEventListener('input', reached, true);
            try {
                while (!reachedControl && remaining-- > 0 && document.queryCommandEnabled(command)) {
                    if (!document.execCommand(command)) { break; }
                    handled = true;
                }
            } finally {
                document.removeEventListener('beforeinput', reached, true);
                document.removeEventListener('input', reached, true);
            }
            if (handled || reachedControl) { event.preventDefault(); }
        });
        function close(restore) {
            if (dialog.open) { dialog.close(); }
            // Chromium scopes native undo to the most recently edited control.
            // Detach the finished fields so Ctrl+Z in Source undoes its link.
            dialog.remove();
            form.removeAttribute('data-composer-dialog');
            if (restore && owner) { owner.restoreSelection(selection); }
        }
        function save() {
            var href = usableLinkDestination(destination.value);
            if (!href) {
                error.textContent = 'Enter an http or https address, a mailto link, or a relative path.';
                destination.setAttribute('aria-invalid', 'true');
                destination.focus();
                return;
            }
            // The modal is outside the editing surface. An async draft restore
            // or a programmatic mode change can still invalidate its offsets.
            if (owner !== form._rbComposerAdapter || context.body !== owner.getMarkdown()
                || context.mode !== owner.isSourceMode()) {
                close(false);
                owner.focus();
                return;
            }
            close(false);
            owner.applyLink({ text: label.value || href, href: href, start: context.start, end: context.end });
        }
        confirm.addEventListener('click', save);
        cancel.addEventListener('click', function () { close(true); });
        dialog.addEventListener('cancel', function (event) { event.preventDefault(); close(true); });
        dialog.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && !event.isComposing && (event.target === label || event.target === destination)) {
                event.preventDefault();
                event.stopPropagation();
                save();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close(true);
            }
        });
        form._rbLinkDialog = { open: function (adapter) {
            if (form._rbSuggestions) { form._rbSuggestions.dismiss(); }
            owner = adapter;
            selection = owner.rememberSelection();
            context = owner.selectionLinkContext();
            context.body = owner.getMarkdown();
            context.mode = owner.isSourceMode();
            label.value = context.text;
            destination.value = context.href;
            error.textContent = '';
            destination.removeAttribute('aria-invalid');
            title.textContent = confirm.textContent = context.isExistingLink ? 'Update link' : 'Insert link';
            form.setAttribute('data-composer-dialog', 'link');
            form.appendChild(dialog);
            dialog.showModal();
            if (label.value) { destination.focus(); } else { label.focus(); }
        } };
        addCleanup(form, function () { close(false); });
    }

    function buildDiscussionGroups(form, ta, bar, makeActionButton, updateState) {
        var slot = shellPart(form, '[data-composer-actions-start-slot]');
        var groups = [];
        form.classList.add('composer-discussion-tools');
        buildLinkDialog(form, ta, bar.id + '-link');
        function group(name) {
            var wrap = document.createElement('span');
            wrap.className = 'composer-tool-group';
            var toggle = toolButton(name, 'composer-tool-toggle');
            if (name === 'Format') { toggle.appendChild(actionIcon('chevron-down')); }
            else { toggle.prepend(actionIcon('plus')); }
            var panel = document.createElement('span');
            panel.id = bar.id + '-' + name.toLowerCase();
            panel.className = 'composer-tool-panel';
            panel.setAttribute('role', 'group');
            panel.setAttribute('aria-label', name);
            panel.hidden = true;
            toggle.setAttribute('aria-controls', panel.id);
            toggle.setAttribute('aria-expanded', 'false');
            wrap.append(toggle, panel);
            slot.appendChild(wrap);
            wrap.addEventListener('mousedown', function (event) {
                // WebKit can dismiss the keyboard and move the reply dock
                // before the click. On a second toggle press it can also focus
                // main: that focusin closes the panel, so the click reopens it.
                // Keep focus in place until activation in either case.
                if (event.button !== 0 || !event.target.closest('button')) { return; }
                var closingToggle = !panel.hidden && toggle.contains(event.target);
                if (closingToggle || panel.contains(event.target) || document.documentElement.hasAttribute('data-keyboard-open')) {
                    event.preventDefault();
                }
            });
            // Focus outside the form, or on a menu item about to be hidden.
            // A focused editor stays put: moving focus drops a phone keyboard.
            function focusStranded() {
                var active = document.activeElement;
                return !form.contains(active) || panel.contains(active);
            }
            // On phones, and in the writing view whose action row scrolls
            // sideways, the open menu is pinned over the page. Draft status and
            // preview follow that row, so anchor the menu to this group, not to
            // the keyboard. Every menu stays below what covers the top of the
            // screen: the writing view when it is up, otherwise the sticky
            // header, which an in-page reply sits under. A menu opens upward
            // unless it would not fit there and more room lies below, as under
            // the writing view's header. On a writing page prefer downward,
            // unless opening upward reveals at least one more complete row.
            var cue;
            function scrollCue() {
                if (cue) { cue.hidden = !panel.hasAttribute('data-scrollable') || panel.scrollHeight - panel.scrollTop <= panel.clientHeight + 1; }
            }
            panel.addEventListener('scroll', scrollCue);
            var observer = window.ResizeObserver ? new ResizeObserver(schedulePlace) : null;
            var placing = 0;
            function place() {
                if (panel.hidden) { return; }
                var viewport = window.visualViewport;
                var stage = form.closest('.reply-composer-stage, .post-edit');
                var header = document.querySelector('.forum-bar');
                var edge = wrap.getBoundingClientRect();
                var cover = stage && getComputedStyle(stage).position === 'fixed'
                    ? stage.getBoundingClientRect().top
                    : (header ? header.getBoundingClientRect().bottom : 0);
                var top = Math.max(viewport ? viewport.offsetTop : 0, cover);
                var bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
                var above = Math.floor(edge.top - top - 8);
                var below = Math.floor(bottom - edge.bottom - 8);
                var frame = getComputedStyle(panel);
                // Enlarged type can make Format wider than the space after
                // its button. Keep the menu over the editor on either side.
                var pageMenu = frame.position === 'absolute' && form.dataset.writingLayout === 'page';
                panel.removeAttribute('data-scrollable');
                if (pageMenu) {
                    var column = form.querySelector('.composer-box').getBoundingClientRect();
                    var right = Math.min(column.right, document.documentElement.clientWidth);
                    var left = Math.max(0, column.left);
                    panel.style.setProperty('--tool-room', Math.floor(right - left) + 'px');
                }
                var borderTop = parseFloat(frame.borderTopWidth) || 0;
                var border = borderTop + (parseFloat(frame.borderBottomWidth) || 0);
                var height = panel.scrollHeight + border;
                panel.style.setProperty('--composer-tool-panel-bottom', Math.max(0, window.innerHeight - edge.top) + 'px');
                panel.style.setProperty('--composer-tool-panel-top', Math.max(0, edge.bottom) + 'px');
                panel.toggleAttribute('data-opens-below', height > above && below > above);
                panel.toggleAttribute('data-opens-above', pageMenu && height > below && above - below >= panel.firstElementChild.offsetHeight);
                var opensBelow = panel.getBoundingClientRect().top >= edge.bottom - 1;
                var room = Math.max(44, opensBelow ? below : above);
                panel.style.setProperty('--composer-tool-panel-space', room + 'px');
                if (pageMenu) {
                    if (panel.scrollHeight > panel.clientHeight + 1) {
                        panel.setAttribute('data-scrollable', '');
                        if (!cue) {
                            cue = document.createElement('span');
                            cue.className = 'composer-tool-scroll-cue';
                            cue.setAttribute('aria-hidden', 'true');
                            cue.appendChild(actionIcon('chevron-down'));
                            panel.appendChild(cue);
                        }
                    }
                    var width = panel.getBoundingClientRect().width;
                    var offset = frame.direction === 'rtl'
                        ? Math.max(edge.right - right, Math.min(0, edge.right - left - width))
                        : Math.max(left - edge.left, Math.min(0, right - edge.left - width));
                    panel.style.setProperty('--tool-offset', Math.floor(offset) + 'px');
                }
                scrollCue();
                // Repositioning can happen after scrolling. Measure row edges
                // from the visible panel, so its lower edge stops between rows.
                if (panel.scrollHeight <= panel.clientHeight + 1) { return; }
                var limit = panel.clientHeight;
                var visibleTop = panel.getBoundingClientRect().top + borderTop;
                var rows = [];
                var nodes = panel.children;
                for (var i = 0; i < nodes.length; i++) {
                    var node = nodes[i];
                    if (!node.offsetHeight) { continue; }
                    var box = node.getBoundingClientRect();
                    var rowTop = box.top - visibleTop;
                    var rowBottom = box.bottom - visibleTop;
                    var row = rows[rows.length - 1];
                    if (!row || Math.abs(row.top - rowTop) > 1) { rows.push({ top: rowTop, bottom: rowBottom }); }
                    else if (rowBottom > row.bottom) { row.bottom = rowBottom; }
                }
                var fitted = 0;
                var nextTop = 0;
                for (var r = 0; r < rows.length; r++) {
                    if (rows[r].bottom > limit + 1) { nextTop = rows[r].top; break; }
                    fitted = rows[r].bottom;
                }
                var visible = nextTop > fitted ? nextTop : fitted;
                var snapped = Math.floor(visible + border);
                if (snapped >= 44 && snapped + 1 < room) {
                    panel.style.setProperty('--composer-tool-panel-space', snapped + 'px');
                }
            }
            function schedulePlace() {
                if (panel.hidden || placing) { return; }
                placing = window.requestAnimationFrame(function () { placing = 0; place(); });
            }
            listenWithCleanup(form, window, 'resize', schedulePlace);
            listenWithCleanup(form, document, 'scroll', function (event) {
                if (!panel.contains(event.target)) { schedulePlace(); }
            }, true);
            if (window.visualViewport) {
                listenWithCleanup(form, window.visualViewport, 'resize', schedulePlace);
                listenWithCleanup(form, window.visualViewport, 'scroll', schedulePlace);
            }
            addCleanup(form, function () {
                if (observer) { observer.disconnect(); }
                if (placing) { window.cancelAnimationFrame(placing); }
            });
            function close(restoreToggle) {
                if (panel.hidden) { return; }
                var restore = restoreToggle && focusStranded();
                panel.hidden = true;
                toggle.setAttribute('aria-expanded', 'false');
                if (observer) { observer.disconnect(); }
                if (restore) { toggle.focus(); }
            }
            toggle.addEventListener('click', function () {
                var open = panel.hidden;
                groups.forEach(function (closeGroup) { closeGroup(closeGroup === close); });
                if (open) {
                    // WebKit leaves focus on the page after a pointer activation
                    // of a button. Keep an empty dock engaged around its menu.
                    if (focusStranded()) { toggle.focus({ preventScroll: true }); }
                    if (form._rbSuggestions) { form._rbSuggestions.dismiss(); }
                    panel.hidden = false;
                    toggle.setAttribute('aria-expanded', 'true');
                    updateState();
                    place();
                    if (observer) { observer.observe(form); }
                }
            });
            wrap.addEventListener('keydown', function (event) {
                if (event.key === 'Escape' && !panel.hidden) {
                    event.preventDefault();
                    event.stopPropagation();
                    close(true);
                }
                if (event.key === 'ArrowDown' && event.target === toggle) {
                    event.preventDefault();
                    if (panel.hidden) { toggle.click(); }
                    panel.querySelector('button:not([hidden])').focus();
                }
            });
            listenWithCleanup(form, document, 'focusin', function (event) { if (!wrap.contains(event.target)) { close(false); } });
            listenWithCleanup(form, document, 'click', function (event) { if (!wrap.contains(event.target)) { close(false); } });
            groups.push(close);
            return { panel: panel, toggle: toggle, close: close };
        }
        var format = group('Format');
        var insert = group('Insert');
        // Eleven short formats read in two columns to fit more above a phone keyboard.
        format.panel.classList.add('composer-tool-panel--grid');
        function action(group, key) {
            var button = makeActionButton(key, true);
            button.className = 'composer-tool-action';
            button.setAttribute('data-composer-tool', key);
            toolRow(button, actionIcon(ACTIONS[key].icon), ACTIONS[key].label);
            button.addEventListener('click', function () { group.close(false); });
            group.panel.appendChild(button);
        }
        ACTION_ORDER.concat('task').forEach(function (key) {
            action(key === 'link' ? insert : format, key);
        });
        // A view setting, not a format: its check shows while the row is shown.
        var pin = toolRow(toolButton('', 'composer-tool-action composer-tool-setting'), actionIcon('check'), 'Show formatting row');
        pin.dataset.composerTool = 'format-row';
        pin.setAttribute('aria-controls', bar.id);
        format.panel.appendChild(pin);
        function syncPin() {
            var stored = storageRead('rb-composer:format-row');
            form.dataset.composerFormatRow = stored === 'open' || stored === 'closed' ? stored : 'auto';
            bar.hidden = stored === 'closed';
            pin.setAttribute('aria-pressed', String(!bar.hidden && getComputedStyle(bar).display !== 'none'));
        }
        syncPin();
        format.toggle.addEventListener('click', syncPin);
        pin.addEventListener('click', function () {
            var open = pin.getAttribute('aria-pressed') !== 'true';
            storageWrite('rb-composer:format-row', open ? 'open' : 'closed');
            bar.hidden = !open;
            form.dataset.composerFormatRow = open ? 'open' : 'closed';
            pin.setAttribute('aria-pressed', String(open));
            updateState();
            format.close(true);
        });
        function insertAction(key, name, handler) {
            var button = toolRow(toolButton('', 'composer-tool-action'), actionIcon(INSERT_ICONS[key].icon), name);
            button.dataset.composerTool = key;
            button.addEventListener('click', function () {
                insert.close(false);
                handler();
            });
            insert.panel.appendChild(button);
            return button;
        }
        function trigger(token) {
            var active = form._rbComposerAdapter;
            active.focus();
            active.insertTrigger(token);
            if (form._rbSuggestions) { form._rbSuggestions.refresh(); }
        }
        insertAction('mention', 'Mention a member', function () { trigger('@'); });
        insertAction('reference', 'Reference a board, topic or tag', function () { trigger('#'); });
        form._rbInsertTools = { add: insertAction, opener: insert.toggle };
        form._rbInsertTools.commands = function () {
            if (!insert.panel.querySelector('[data-composer-tool="commands"]')) {
                insertAction('commands', 'Commands', function () { trigger('/'); });
            }
        };
    }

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
            if (bar.hidden && !form._rbInsertTools) { return; }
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

        if (discussionForm(form)) {
            moreWrap.remove();
            overflow.remove();
            bar.appendChild(makeActionButton('task', false));
            buildDiscussionGroups(form, ta, bar, makeActionButton, updateState);
            updateState();
            return;
        }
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
            // The box opens with one row of buttons. The formatting row joins them
            // when it is asked for, and stays from then on.
            var open = storageRead('rb-composer:format-row') === 'open';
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
    function phpTrim(value) {
        return value.replace(/^[ \t\n\r\x00\x0b]+|[ \t\n\r\x00\x0b]+$/g, '');
    }
    function wireLength(value) {
        return Array.from(value.replace(/\r\n?|\n/g, '\r\n')).length;
    }
    function buildCounter(form, adapter) {
        var ta = adapter.ta;
        var slot = shellPart(form, '[data-composer-counter-slot]');
        if (!slot) { return; }
        var limit = Number(ta.dataset.bodyMax || form.dataset.bodyMax || ta.maxLength);
        if (!(limit > 0)) { return; }
        var c = document.createElement('div');
        c.className = 'composer-count';
        slot.appendChild(c);
        var title = form.querySelector('[data-title-max]');
        var titleCounter = form.querySelector('[data-compose-title-count]');
        function display(node, field, n, max) {
            node.textContent = n + ' / ' + max;
            node.setAttribute('aria-label', field + ', ' + n + ' of ' + max + ' characters');
            node.hidden = n < Math.ceil(max * 0.9);
            node.classList.toggle('over', n > max);
        }
        function update() {
            var active = form._rbComposerAdapter || adapter;
            display(c, 'Body', wireLength(active.getMarkdown()), limit);
            if (title && titleCounter) {
                display(titleCounter, 'Title', wireLength(phpTrim(title.value)), Number(title.dataset.titleMax));
            }
        }
        listenWithCleanup(form, form, 'input', update);
        listenWithCleanup(form, form, 'retroboards:composer-modechange', update);
        listenWithCleanup(form, form, 'rb:draft-fields-restored', update);
        update();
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

        var feedback = document.createElement('div');
        feedback.className = 'composer-preview-status';
        var message = document.createElement('span');
        message.setAttribute('role', 'status');
        var retry = toolButton('Retry', 'linkbtn');
        retry.hidden = true;
        feedback.append(message, retry);
        afterBox.insertBefore(feedback, pane);
        var timer = null;
        var requestSeq = 0;
        var lastBody, lastMode, selection;
        var touched = false;
        var attached = [];
        var stored = storageRead('rb-composer:preview');
        if (stored !== 'open' && stored !== 'closed') { stored = null; }
        var open = stored === 'open' || (stored === null && prefs.showPreview && adapterIsSourceMode(adapter, fallback));
        var correction = form.closest('details[data-post-edit-disclosure]');
        // On a phone's writing page the preview takes the text's place. There it
        // opens only when asked and is not remembered, so no page starts without
        // the words; what it does beside the text is kept for elsewhere.
        var phone = window.matchMedia('(max-width: 860px)');
        var onPhonePage = inPlace();
        var openBeside = open;
        if (onPhonePage) { open = false; }
        // The two pages of their own, New topic and Expand, keep room for the
        // preview, so there it says when it has nothing to show.
        function dedicated() {
            return (form.dataset.writingLayout || (form.dataset.composerContext === 'new_thread' ? 'page' : '')) === 'page';
        }
        function inPlace() { return phone.matches && dedicated(); }
        function sayEmpty() { message.textContent = open && dedicated() ? 'Nothing to preview yet.' : ''; }
        function settle() {
            if (inPlace() === onPhonePage) {
                updateLabel();
                if (open && !activeAdapter().getMarkdown()) { sayEmpty(); }
                return;
            }
            onPhonePage = !onPhonePage;
            if (onPhonePage) { openBeside = open; }
            setOpen(!onPhonePage && openBeside, false, true);
        }

        function activeAdapter() { return form._rbComposerAdapter || adapter; }
        function canRender() {
            return open && (!correction || correction.open) && form.isConnected && !form._rbComposerDestroyed;
        }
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
        function cancelRender() {
            requestSeq++;
            clearTimeout(timer);
            pane.replaceChildren();
            retry.hidden = true;
            updatePreviewFocus();
        }
        function changed() {
            var active = activeAdapter();
            var body = active.getMarkdown(), mode = active.isSourceMode();
            if (lastBody === body && lastMode === mode) { return; }
            lastBody = body;
            lastMode = mode;
            cancelRender();
            if (canRender() && body) {
                message.textContent = 'Updating preview…';
                timer = setTimeout(renderNow, 350);
            } else { sayEmpty(); }
        }
        function renderNow(reveal) {
            if (!canRender()) { return; }
            cancelRender();
            var seq = requestSeq, active = activeAdapter();
            var body = lastBody = active.getMarkdown(), mode = lastMode = active.isSourceMode();
            if (!body) { sayEmpty(); return; }
            function current() {
                return seq === requestSeq && canRender()
                    && active === activeAdapter() && body === active.getMarkdown() && mode === active.isSourceMode();
            }
            message.textContent = 'Updating preview…';
            var data = new FormData();
            data.append('_token', tokenField(form));
            data.append('body', body);
            composerFetch(form, '/composer/preview', { method: 'POST', body: data, headers: { 'X-Requested-With': 'XMLHttpRequest' } })
                .then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); })
                .then(function (j) {
                    if (!current()) { return; }
                    if (!j || !j.ok || typeof j.html !== 'string') { throw new Error(); }
                    pane.innerHTML = j.html;
                    message.textContent = '';
                    updatePreviewFocus();
                    if (reveal === true) { pane.scrollIntoView({ block: 'nearest' }); }
                }).catch(function () {
                    if (!current()) { return; }
                    message.textContent = 'Preview unavailable';
                    retry.hidden = false;
                    if (reveal === true) { feedback.scrollIntoView({ block: 'nearest' }); }
                });
        }
        // On a phone's page the preview takes the text's place, so there the
        // button leads back to it. On a computer the text stays beside the
        // preview, and the button only puts the preview away.
        function updateLabel() {
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            toggle.textContent = !open ? 'Preview' : phone.matches ? 'Write' : 'Hide preview';
            toggle.setAttribute('aria-label', toggle.textContent);
            if (form.classList.contains('writing-form')) {
                toggle.prepend(actionIcon('eye'));
                form.toggleAttribute('data-writing-preview-open', open);
            }
        }
        function setOpen(nextOpen, persist, fetchOnOpen) {
            open = !!nextOpen;
            pane.hidden = feedback.hidden = !open;
            updateLabel();
            if (!open) {
                cancelRender();
                message.textContent = '';
            } else if (fetchOnOpen) {
                // Only an explicit Preview action on the dedicated topic form
                // should move the page. Draft restores and edits refresh in place.
                renderNow(persist && form.dataset.composerContext === 'new_thread');
            }
            if (persist) { storageWrite('rb-composer:preview', open ? 'open' : 'closed'); }
        }
        function attach(nextAdapter) {
            if (nextAdapter && attached.indexOf(nextAdapter) === -1) {
                attached.push(nextAdapter);
                nextAdapter.onChange(changed);
            }
        }
        function reconcile(nextAdapter) {
            attach(nextAdapter);
            if (stored === null && !touched) {
                openBeside = prefs.showPreview && adapterIsSourceMode(nextAdapter, fallback);
                if (!onPhonePage) { setOpen(openBeside, false, false); }
            }
            changed();
        }
        toggle.addEventListener('click', function () {
            touched = touched || !onPhonePage;
            var active = activeAdapter();
            if (open) {
                setOpen(false, !onPhonePage, false);
                if (selection && selection.mode === active.isSourceMode()) { active.restoreSelection(selection.mark); }
                else { active.focus(); }
            } else {
                selection = { mode: active.isSourceMode(), mark: active.rememberSelection() };
                setOpen(true, !onPhonePage, true);
            }
        });
        retry.addEventListener('click', renderNow);
        if (correction) {
            // A topic can contain several closed owner forms with published text.
            // Only render a preview after the member opens that correction.
            listenWithCleanup(form, correction, 'toggle', function () {
                if (canRender()) { renderNow(); }
                else { cancelRender(); message.textContent = ''; }
            });
        }
        // The editor remains editable beside Preview. Returning to Write should
        // restore its latest selection, including a range changed while previewing.
        function rememberEditorSelection() {
            var active = activeAdapter();
            if (open && document.activeElement === active.activeTextbox()) {
                selection = { mode: active.isSourceMode(), mark: active.rememberSelection() };
            }
        }
        listenWithCleanup(form, form, 'focusout', function (event) {
            if (open && event.target === activeAdapter().activeTextbox()) {
                selection = { mode: activeAdapter().isSourceMode(), mark: activeAdapter().rememberSelection() };
            }
        });
        listenWithCleanup(form, phone, 'change', updateLabel);
        listenWithCleanup(form, form, 'select', rememberEditorSelection);
        listenWithCleanup(form, form, 'retroboards:composer-modechange', function () { selection = null; changed(); });
        listenWithCleanup(form, form, 'input', changed);
        attach(adapter);
        setOpen(open, false, true);
        form._rbPreviewController = { reconcile: reconcile, settle: settle };
        addCleanup(form, function () { open = false; cancelRender(); });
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
    function draftClearedKey(key) { return key.replace(/^rb-draft:/, 'rb-draft-cleared:'); }
    function draftDiscardKey(key) { return 'rb-draft:discard:' + key; }
    function draftControl(form, name) { return name === 'tag_ids' ? form.querySelector('[data-tag-checkboxes]') : form.querySelector('[name="' + name + '"]'); }
    function hiddenDraftField(form, control) {
        var hidden = control.closest('[hidden]');
        return hidden && form.contains(hidden);
    }
    function normalizedTags(values) {
        return Array.from(new Set(values.filter(function (v) { return typeof v === 'string' || Number.isSafeInteger(v); })
            .map(function (v) { return String(v).replace(/^0+/, ''); })
            .filter(function (v) { return /^[1-9][0-9]{0,18}$/.test(v); })))
            .sort(function (a, b) { return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); });
    }
    function selectedTags(form) {
        return normalizedTags(Array.from(form.querySelectorAll('[name="tag_ids[]"]:checked:not(:disabled)'), function (box) { return box.value; }));
    }
    // Native form navigation cannot wait for an asynchronous digest. SHA-256
    // here operates on the same UTF-8 JSON bytes as SubmissionFingerprint.php.
    function sha256(text) {
        var input = new TextEncoder().encode(text);
        var padded = new Uint8Array(Math.ceil((input.length + 9) / 64) * 64);
        padded.set(input);
        padded[input.length] = 0x80;
        var bytes = new DataView(padded.buffer);
        bytes.setUint32(padded.length - 8, Math.floor(input.length / 0x20000000));
        bytes.setUint32(padded.length - 4, input.length * 8);
        var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        var k = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
            0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
            0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
            0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
            0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
            0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
            0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ];
        function rotate(x, n) { return (x >>> n) | (x << (32 - n)); }
        var words = new Int32Array(64);
        for (var block = 0; block < padded.length; block += 64) {
            for (var t = 0; t < 16; t++) { words[t] = bytes.getInt32(block + t * 4); }
            for (t = 16; t < 64; t++) {
                var x = words[t - 15], y = words[t - 2];
                words[t] = words[t - 16] + (rotate(x, 7) ^ rotate(x, 18) ^ (x >>> 3))
                    + words[t - 7] + (rotate(y, 17) ^ rotate(y, 19) ^ (y >>> 10));
            }
            var [a, b, c, d, e, f, g, last] = h;
            for (t = 0; t < 64; t++) {
                var temp = last + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + k[t] + words[t];
                var majority = (a & b) ^ (a & c) ^ (b & c);
                var next = temp + (rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + majority;
                last = g; g = f; f = e; e = (d + temp) | 0; d = c; c = b; b = a; a = next | 0;
            }
            [a, b, c, d, e, f, g, last].forEach(function (value, i) { h[i] = (h[i] + value) >>> 0; });
        }
        return h.map(function (word) { return word.toString(16).padStart(8, '0'); }).join('');
    }
    function submissionFingerprint(payload) {
        if (!payload || typeof payload.body !== 'string' || typeof TextEncoder === 'undefined') { return null; }
        var target = payload.target;
        if (typeof target !== 'string' && !Number.isSafeInteger(target)) { return null; }
        target = String(target).replace(/^0+/, '');
        if (!/^[1-9][0-9]{0,18}$/.test(target) || (target.length === 19 && target > '9223372036854775807')) { return null; }
        var body = payload.body.replace(/\r\n?/g, '\n');
        var anonymous = [true, 1, '1'].includes(payload.is_anonymous);
        var fields;
        if (payload.operation === 'thread' && typeof payload.title === 'string') {
            var title = payload.title.replace(/\r\n?/g, '\n').replace(/^[ \t\n\v\0]+|[ \t\n\v\0]+$/g, '');
            fields = [title, body, normalizedTags(Array.isArray(payload.tag_ids) ? payload.tag_ids : []), anonymous];
        } else if (payload.operation === 'reply') {
            fields = [body, anonymous];
        } else if (payload.operation === 'post_edit' && typeof payload.edit_base === 'string') {
            fields = [payload.edit_base, body];
        } else { return null; }
        // The target is a JSON integer in PHP. Keep decimal route/field IDs
        // beyond Number.MAX_SAFE_INTEGER intact without converting to Number.
        return sha256('["v1",' + JSON.stringify(payload.operation) + ',' + target + ',' + JSON.stringify(fields).slice(1));
    }
    function discussionContext(context) { return context === '/threads' || /^\/(?:t\/\d+\/reply|posts\/\d+\/edit)$/.test(context); }
    function snapshotFingerprint(context, state) {
        if (!state || state.version !== 1) { return null; }
        if (context === '/threads') {
            return submissionFingerprint(Object.assign({operation:'thread', target:state.fields.board_id, body:state.body}, state.fields));
        }
        var reply = /^\/t\/(\d+)\/reply$/.exec(context);
        return reply ? submissionFingerprint({operation:'reply', target:reply[1], body:state.body, is_anonymous:state.fields.is_anonymous}) : null;
    }
    function draftName(target) { return target.name === 'tag_ids[]' ? 'tag_ids' : target.name; }
    function draftSnapshot(form, body) {
        var fields = {};
        draftFieldNames.forEach(function (name) {
            var control = draftControl(form, name);
            if (name === 'tag_ids' && control) { fields[name] = selectedTags(form); return; }
            if (!control || control.disabled || hiddenDraftField(form, control)) { return; }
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
            var state = { version: 1, body: value.body, fields: fields };
            if (typeof value.account_base === 'string' && /^[1-9]\d*:[1-9]\d*$/.test(value.account_base)) {
                state.account_base = value.account_base;
            }
            if (value.cleared === true) { state.cleared = true; }
            if (typeof value.device_write === 'string' && value.device_write.length <= 64) { state.device_write = value.device_write; }
            if (Number.isSafeInteger(value.device_saved_at) && value.device_saved_at > 0) { state.device_saved_at = value.device_saved_at; }
            return state;
        } catch (e) { return null; }
    }
    function storedDraft(key) {
        try {
            return { body: localStorage.getItem(key), state: localStorage.getItem(draftStateKey(key)), readable: true };
        } catch (e) { return {body:null, state:null, readable:false}; }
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
    function sameLocalRecords(a, b) {
        return a.readable && b.readable && a.body === b.body && a.state === b.state;
    }
    function sameDeviceWrite(a, b) {
        if (sameLocalRecords(a,b)) { return true; }
        if (!a.readable || !b.readable || a.body !== b.body) { return false; }
        try {
            var before = JSON.parse(a.state), after = JSON.parse(b.state);
            if (!before || !after || before.version !== 1 || typeof before.device_write !== 'string'
                || !before.device_write || before.device_write !== after.device_write) { return false; }
            // A save acknowledgement (even in another tab) can add or change
            // the account base of this exact device write without editing it.
            delete before.account_base;
            delete after.account_base;
            return JSON.stringify(before) === JSON.stringify(after);
        } catch (e) { return false; }
    }
    function replaceLocalRecords(key, before, after) {
        var companion = draftStateKey(key);
        if (!sameLocalRecords(storedDraft(key), before)) { return false; }
        function put(name, value) {
            if (value === null) { localStorage.removeItem(name); } else { localStorage.setItem(name, value); }
        }
        try {
            if (before.state !== after.state) { put(companion, after.state); }
            if (before.body !== after.body) { put(key, after.body); }
            if (sameLocalRecords(storedDraft(key), after)) { return true; }
        } catch (e) {}
        // Recover the last complete pair after a quota failure between writes.
        // Check each value before rolling it back in case another tab wrote it.
        [[companion, 'state'], [key, 'body']].forEach(function (entry) {
            var name = entry[0], field = entry[1];
            try {
                if (before[field] !== after[field] && localStorage.getItem(name) === after[field]) { put(name, before[field]); }
            } catch (e) {}
        });
        return false;
    }
    function clearedDeviceWriteEntries(key) {
        try {
            var raw = localStorage.getItem(draftClearedKey(key));
            var parsed = raw ? JSON.parse(raw) : null;
            if (!Array.isArray(parsed)) { return []; }
            return parsed.filter(function (entry) {
                return entry && typeof entry === 'object'
                    && typeof entry.token === 'string' && entry.token.length <= 64
                    && typeof entry.seq === 'string' && entry.seq.length <= 64
                    && (entry.phase === 'start' || entry.phase === 'done');
            });
        } catch (e) { return []; }
    }
    function doneClearedDeviceWriteSeqs(key) {
        return clearedDeviceWriteEntries(key)
            .filter(function (entry) { return entry.phase === 'done'; })
            .map(function (entry) { return entry.seq; });
    }
    function markDeviceWriteClear(key, token, phase, seq) {
        var id = seq || draftWriteToken();
        try {
            var items = clearedDeviceWriteEntries(key).filter(function (entry) { return entry.seq !== id; });
            items.push({ token: token, seq: id, phase: phase, at: Date.now() });
            localStorage.setItem(draftClearedKey(key), JSON.stringify(items.slice(-8)));
            return id;
        } catch (e) { return ''; }
    }
    function removeLocalDraft(key, before) {
        var target = before || storedDraft(key);
        if (!sameLocalRecords(storedDraft(key), target)) { return false; }
        var targetState = parseDraftState(target.state);
        var token = targetState && targetState.device_write ? targetState.device_write : 'legacy';
        var seq = markDeviceWriteClear(key, token, 'start');
        try {
            return replaceLocalRecords(key, target, {readable:true, body:null, state:null});
        } finally {
            if (seq) { markDeviceWriteClear(key, token, 'done', seq); }
        }
    }
    function writeLocalDraft(key, state, base, before, fresh) {
        before = before || storedDraft(key);
        if (!draftHasContent(state) && !state.cleared) {
            return removeLocalDraft(key, before) ? { readable:true, body:null, state:null } : null;
        }
        var value = {version:1, body:state.body, fields:state.fields};
        var previous = parseDraftState(before.state);
        value.device_write = !fresh && previous && previous.device_write && sameDraftState(previous,state) && before.body === (previous.body || null)
            ? previous.device_write : draftWriteToken();
        // Device-only, and tied to the write, not a later account acknowledgement.
        // Keep the date unknown when an older record has none.
        if (key.endsWith(':/threads')) {
            value.device_saved_at = previous && value.device_write === previous.device_write ? previous.device_saved_at : Date.now();
        }
        if (state.cleared) { value.cleared = true; }
        if (base) { value.account_base = base; }
        // Return exactly what this writer stored. A later read could belong to another tab.
        var written = {readable:true, body:state.body || null, state:JSON.stringify(value)};
        return replaceLocalRecords(key, before, written) ? written : null;
    }
    function writeFormDraft(form, key, state, base, before, fresh) {
        var doneBefore = doneClearedDeviceWriteSeqs(key);
        var written = writeLocalDraft(key,state,base,before,fresh);
        if (!written) { return; }
        form._rbLastDeviceWrite = written;
        form._rbClearedDoneBeforeWrite = doneBefore;
        return written;
    }
    function localConfirms(key, snapshot) {
        var records = storedDraft(key);
        var state = parseDraftState(records.state);
        return records.readable && !!state && records.body === (state.body || null) && sameDraftState(state, snapshot);
    }
    function sameDraftState(left, right, allowLegacyFields) {
        if (!left || !right || !sameDraftBody(left.body, right.body)) { return false; }
        if (left.version !== right.version && !allowLegacyFields) { return false; }
        return draftFieldNames.every(function (name) {
            // Missing fields permit a legacy merge. They never confirm a save.
            if (allowLegacyFields && (left.version === 0 && !Object.prototype.hasOwnProperty.call(left.fields, name)
                || right.version === 0 && !Object.prototype.hasOwnProperty.call(right.fields, name))) { return true; }
            if (name === 'tag_ids') { return JSON.stringify(left.fields[name]) === JSON.stringify(right.fields[name]); }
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
            if (hiddenDraftField(form, control)) { return; }
            if (name === 'is_anonymous') { control.checked = state.fields[name]; }
            else { control.value = state.fields[name]; }
            control.dispatchEvent(new Event(name === 'board_id' || name === 'is_anonymous' ? 'change' : 'input', { bubbles: true }));
        });
        form.dispatchEvent(new Event('rb:draft-fields-restored'));
    }
    function applyDraftSnapshot(form, adapter, state, preserveEarlyEdits) {
        form._rbApplyingDraft = true;
        if (Object.hasOwn(state, 'body') && (!preserveEarlyEdits || !form._rbEditedBeforeEnhance)) {
            adapter.setMarkdown(state.body, {silent:true});
        }
        applyDraftFields(form, state, preserveEarlyEdits);
        form._rbApplyingDraft = false;
    }
    function sameDraftBody(left, right) {
        return typeof left === 'string' && typeof right === 'string'
            && left.replace(/\r\n?/g, '\n') === right.replace(/\r\n?/g, '\n');
    }
    function matchesPendingLocal(context, pending, local) {
        if (!pending || pending.completed || !local || !sameDraftBody(local.body, pending.body)) { return false; }
        if (!discussionContext(context)) { return true; }
        return !!pending.fingerprint && pending.fingerprint === snapshotFingerprint(context, local)
            && (!pending.device_write || pending.device_write === local.device_write);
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
    function draftWriteToken() {
        return window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID()
            : Date.now() + '-' + Math.random().toString(36).slice(2);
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
    // Restoring a board can remove the Resume parameters before the account
    // request even starts. Keep the choice for this pair of writes on reload,
    // including after an interrupted request. No draft text goes into history.
    function topicResumeChoice(params, saved) {
        var choice = params.has('draft') ? 'account' : params.get('resume') === 'local' ? 'device' : null;
        if (!saved.account_base) { return choice; }
        var review = history.state?.rbReviewTopic;
        if (!choice) {
            return review && review.source === saved.account_base && review.write === saved.device_write ? review.choice : null;
        }
        review = {source:saved.account_base, write:saved.device_write, choice:choice};
        try { history.replaceState(Object.assign({}, history.state, {rbReviewTopic:review}), ''); } catch (e) {}
        return choice;
    }
    function wireServerDrafts(form, adapter, localKey, context, localAtOpen, topicChoice, updateDiscard, reviewDevice) {
        var apiKey = serverDraftKey(context);
        var panel = buildDraftSyncPanel(form);
        var who = draftUser(), userId = document.body.dataset.userId;
        var timer = null, revision = 0, draftId = 0, paused = false, loading = null, baseKnown = false, writing = false;
        var queued = false, alive = true, editedSinceOpen = false;
        var heldDraft = null, discardRequested = false, discardSource = '', discardWrite = null;
        var activeSave = null;
        var discardKey = draftDiscardKey(localKey);
        var nativeSource = (form.querySelector('[name="draft_source"]') || {}).value;
        var initial = form._rbInitialDraft || draftSnapshot(form, adapter.getMarkdown());
        var conflictServer = null, hiddenDestination = null, collision = null;
        var acceptedServer = null;
        function acceptServer(server) {
            acceptedServer = server;
            form._rbDraftBase = serverDraftSource(server);
            setDraftSource(form, server && sameDraftState(current(),serverDraftState(server)) ? server : null);
        }
        function validServer(server) {
            return server && draftUser() === who && userId && String(server.user_id) === userId
                && server.context_key === apiKey && /^[1-9]\d*$/.test(String(server.id))
                && (typeof server.id === 'string' || Number.isSafeInteger(server.id)) && Number.isSafeInteger(Number(server.revision))
                && /^[1-9]\d*$/.test(String(server.revision)) && typeof server.body === 'string';
        }
        var touchedFields = Object.assign({}, form._rbEarlyDraftEdits || {});
        function rememberFieldEdit(event) {
            if (form._rbApplyingDraft) { return; }
            var name = draftName(event.target);
            if (draftFieldNames.indexOf(name) !== -1) { touchedFields[name] = true; }
            if (name === 'body' || event.target.closest('.ProseMirror')) { touchedFields.body = true; }
        }
        listenWithCleanup(form, form, 'input', rememberFieldEdit);
        listenWithCleanup(form, form, 'change', rememberFieldEdit);
        function current() { return draftSnapshot(form, (form._rbComposerAdapter || adapter).getMarkdown()); }
        function showStatus(text) {
            if (!panel || !alive) { return; }
            var returnToEditor = panel.classList.contains('is-conflict') && panel.querySelector('button:focus-visible');
            panel.classList.remove('is-conflict'); panel.removeAttribute('aria-label');
            panel.setAttribute('role', 'status'); panel.setAttribute('aria-live', 'polite');
            panel.textContent = text;
            panel.hidden = !!heldDraft || text === '';
            updateDiscard();
            // As with Undo, the rich editor can replace the document when its
            // text changes. Wait for that replacement, respecting a new focus.
            if (returnToEditor) {
                requestAnimationFrame(function () {
                    if (alive && document.activeElement === document.body) { (form._rbComposerAdapter || adapter).focus(); }
                });
            }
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
            return !control.disabled && !hiddenDraftField(form, control);
        }
        function sameFormState(left, right) {
            var a = {version:left.version,body:left.body,fields:{}}, b = {version:right.version,body:right.body,fields:{}};
            draftFieldNames.forEach(function (name) {
                if (applicable(name, left) || applicable(name, right)) {
                    if (Object.prototype.hasOwnProperty.call(left.fields, name)) { a.fields[name] = left.fields[name]; }
                    if (Object.prototype.hasOwnProperty.call(right.fields, name)) { b.fields[name] = right.fields[name]; }
                }
            });
            return sameDraftState(a, b, true);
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
                if (hiddenDestination && hiddenDestination.id === value) { return hiddenDestination.name; }
                var board = draftControl(form, name);
                var option = board && board.options && Array.prototype.find.call(board.options, function (o) { return o.value === value && !o.disabled; });
                return option ? option.textContent.trim() : value === '' ? 'Choose a board' : board && board.value === value ? 'This board' : 'Saved board is unavailable; choose another board';
            }
            return value === '' ? '(empty)' : value;
        }
        function renderConflict(server) {
            acceptServer(null);
            if (!server) {
                revision = 0; draftId = 0; paused = true; conflictServer = null;
                showStatus('The account copy was removed.');
                if (panel && alive) {
                    var recreate = document.createElement('button');
                    recreate.type = 'button'; recreate.className = 'btn btn-secondary btn-small'; recreate.textContent = 'Save a new account copy';
                    recreate.addEventListener('click', function () { paused = false; saveWithRevision(current()); });
                    panel.appendChild(recreate);
                }
                return;
            }
            if (!validServer(server)) { baseKnown = false; showStatus('Account drafts unavailable.'); return; }
            if (collision && collision.check(server)) { paused = true; updateDiscard(); return; }
            conflictServer = server;
            paused = true;
            revision = parseInt(server.revision, 10) || revision;
            draftId = String(server.id);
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
            var message = document.createElement('p');
            message.textContent = topicChoice
                ? 'The device copy is open. Choose which draft to keep. Account sync is paused.'
                : 'Draft conflict detected.';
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
                return button;
            }
            var keep = choice('Keep device copy', function () { paused = true; conflictServer = null; showStatus('Account sync paused.'); });
            if (topicChoice === 'device' && !hiddenDestination) { keep.classList.replace('btn-secondary', 'btn-primary'); }
            if (hiddenDestination && hiddenDestination.id === remote.fields.board_id) {
                // The ordinary picker must never list a hidden board. Resume
                // through the server so it rechecks access and fixes the board.
                var resume = document.createElement('a');
                resume.className = 'btn btn-primary btn-small'; resume.textContent = 'Resume account draft';
                resume.href = '/compose?draft=' + server.id;
                actions.appendChild(resume);
            } else {
                var use = choice('Use account copy', function () {
                    var selected = conflictServer || server;
                    var latest = serverDraftState(selected);
                    applyDraftSnapshot(form, form._rbComposerAdapter || adapter, latest);
                    acceptServer(selected);
                    writeFormDraft(form,localKey,current(),form._rbDraftBase,null,true);
                    if (form._rbDraftDidRestore) { form._rbDraftDidRestore(); }
                    paused = false; conflictServer = null; queued = false; updateDiscard(); showStatus('');
                });
                if (topicChoice === 'account') { use.classList.replace('btn-secondary', 'btn-primary'); }
            }
            choice('Overwrite account copy', function () {
                paused = false; conflictServer = null; queued = false;
                if (timer) { clearTimeout(timer); timer = null; }
                saveWithRevision(current());
            }).classList.add('compose-draft-discard');
            panel.appendChild(actions);
        }
        function requestDiscard(id, version, keepalive) {
            var data = new FormData();
            data.append('revision', String(version)); data.append('draft_id', String(id));
            return request('POST', '/discard', data, keepalive);
        }
        function rememberDiscard() {
            if (!discardSource && !discardWrite) { return; }
            // A navigation can interrupt a discard or its preceding autosave.
            // On return only the named row/revision or that exact write qualifies.
            try { sessionStorage.setItem(discardKey, JSON.stringify({ source: discardSource, write: discardWrite })); } catch (e) {}
        }
        function forgetDiscard() {
            try { sessionStorage.removeItem(discardKey); } catch (e) {}
        }
        function matchesDiscardWrite(server, write) {
            return !!(server && write && write.token && server.metadata?.save_token === write.token
                && Number(server.revision) === write.revision && (write.previous_id === '0' || write.previous_id === String(server.id))
                && (!discussionContext(context) || write.fingerprint && write.fingerprint === snapshotFingerprint(context,serverDraftState(server))));
        }
        function recoveringDiscard(server) {
            try {
                var intent = JSON.parse(sessionStorage.getItem(discardKey));
                if (!intent) { return false; }
                if (server && (intent.source === serverDraftSource(server) || matchesDiscardWrite(server,intent.write))) { return true; }
                // A different server copy was never discarded here; load it normally.
                if (server || !intent.write) { sessionStorage.removeItem(discardKey); }
            } catch (e) {}
            return false;
        }
        function sendDiscard(explicit, source) {
            var failure = explicit ? 'Could not discard the server draft. It may still be in Drafts.'
                : 'Account drafts unavailable.';
            var target = source ? source.split(':') : [draftId, revision];
            writing = true;
            return requestDiscard(target[0], target[1], explicit).then(function (r) { return r.json().then(function (j) { return {status:r.status, json:j}; }); })
                .then(function (res) {
                    if (res.status === 409) { forgetDiscard(); renderConflict(res.json.server); }
                    else if (res.status >= 200 && res.status < 300 && res.json.discarded === true) {
                        revision = 0; draftId = 0; acceptServer(null); showStatus('');
                        if (form._rbDraftClearConfirmed) { form._rbDraftClearConfirmed(); }
                        forgetDiscard();
                    } else { showStatus(failure); }
                }).catch(function () { showStatus(failure); })
                .then(finishWrite);
        }
        function finishWrite() {
            writing = false;
            if (discardRequested) {
                discardRequested = false;
                heldDraft = null;
                var source = matchesDiscardWrite(acceptedServer,discardWrite)
                    ? serverDraftSource(acceptedServer) : discardSource;
                if (source) { sendDiscard(true, source); return; }
                if (conflictServer) { renderConflict(conflictServer); }
                else { showStatus(''); }
            }
            if (alive && baseKnown && queued && !paused && !heldDraft) {
                queued = false; clearTimeout(timer); timer = null; saveCurrent();
            }
            if (alive) { updateDiscard(); }
        }
        function saveWithRevision(snapshot) {
            if (!alive || !baseKnown || (collision && collision.blocked())) { return; }
            if (writing || loading) { queued = true; return; }
            var data = new FormData();
            data.append('draft_id', String(draftId));
            data.append('revision', String(revision)); data.append('title', Object.prototype.hasOwnProperty.call(snapshot.fields, 'title') ? snapshot.fields.title : draftLabel(context));
            data.append('body', snapshot.body);
            var submission = form.querySelector('input[name="idempotency_key"]');
            var previousId = draftId, previousRevision = revision, writeToken = draftWriteToken();
            data.append('metadata', JSON.stringify({ context: context, path: location.pathname, submission: submission ? submission.value : '', save_token: writeToken, state: { version: 1, fields: snapshot.fields } }));
            activeSave = {token:writeToken, previous_id:String(previousId), revision:previousRevision + 1,
                submission:submission ? submission.value : '', state:snapshot};
            writing = true;
            return request('POST', '', data).then(function (r) { return r.json().then(function (j) { return {status:r.status, json:j}; }); })
                .then(function (res) {
                    if (!alive && !discardRequested) { return; }
                    if (res.status === 409) { renderConflict(res.json.server); return; }
                    if (res.status === 422) {
                        var messages = res.json.messages || {}, first = Object.keys(messages)[0];
                        showStatus(first ? messages[first] : 'Account drafts rejected this change.'); return;
                    }
                    var row = res.json.draft;
                    if (res.status >= 200 && res.status < 300 && validServer(row)
                        && (!previousId || String(row.id) === String(previousId)) && Number(row.revision) === previousRevision + 1
                        && row.metadata && row.metadata.save_token === writeToken && sameDraftState(snapshot, serverDraftState(row))) {
                        revision = parseInt(res.json.draft.revision, 10) || revision;
                        draftId = String(res.json.draft.id);
                        acceptServer(res.json.draft);
                        var isCurrent = sameDraftState(snapshot, heldDraft || current());
                        // An acknowledgement may update its own lineage. A newer
                        // device snapshot, including one in another tab, wins.
                        var onDevice = storedDraft(localKey);
                        var deviceState = parseDraftState(onDevice.state);
                        if (deviceState && form._rbLastDeviceWrite && sameLocalRecords(onDevice,form._rbLastDeviceWrite)
                            && (sameDraftState(deviceState,snapshot) || sameDraftState(deviceState,current()))) {
                            // Later edits by this writer now have a known account
                            // base, even though only the older snapshot was saved there.
                            writeFormDraft(form,localKey,deviceState,form._rbDraftBase,onDevice,false);
                        }
                        showStatus('');
                        if (!isCurrent && !heldDraft) { queued = true; }
                    } else { showStatus('Account drafts unavailable.'); }
                }).catch(function () { showStatus('Account drafts unavailable.'); })
                .then(function () { activeSave = null; finishWrite(); });
        }
        function saveCurrent() {
            if (paused || !baseKnown || form._rbApplyingDraft || form._rbSubmitting || !alive || (collision && collision.blocked())) { return; }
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
        async function reconcile(server) {
            var remote = serverDraftState(server);
            var source = serverDraftSource(server);
            var prefilledOnly = !localAtOpen && form.querySelector('[data-compose-prefilled-tag]')
                && !initial.body && !initial.fields.title && !initial.fields.is_anonymous;
            var rejected = !!form.closest('[data-compose-rejected]');
            var other = draftForOtherBoard(form, remote);
            var unavailable = false;
            if (other && unlistedDraftBoard(form, other)) {
                // Another device may have saved a directly visited board since
                // the page was rendered. The picker alone cannot tell us if it
                // is still writable. Recheck the live fields after the lookup.
                var name = await lookupDraftBoard(form, other);
                if (!alive) { return; }
                unavailable = name === null;
                if (name) { hiddenDestination = {id:other, name:name}; }
            }
            if (!localAtOpen && other) {
                // A second device can save after the HTML was rendered. The
                // native fields were live even before our listeners existed.
                // Never navigate away from a dirty form or make it inert.
                if (editedSinceOpen || form._rbEditedBeforeEnhance || Object.keys(touchedFields).length
                    || draftHasContent(initial) && !prefilledOnly || !form._rbDraftController.canLeave()) { renderConflict(server); return; }
                if (!unavailable) { askOnOwnForm(form); return; }
            }
            // Ordinary offline edits can sync against their last known revision.
            // Explicit Resume asks to review a copy. A shared base alone cannot
            // authorize replacing the other one, even on a reload.
            if (topicChoice && localAtOpen && localAtOpen.account_base === source && !sameFormState(localAtOpen, remote)) {
                renderConflict(server); return;
            }
            var sharedBase = !!(localAtOpen && localAtOpen.version === 1
                && (localAtOpen.account_base === source || sameFormState(localAtOpen, remote)));
            if (!localAtOpen && !rejected && (!draftHasContent(initial) || prefilledOnly || nativeSource === source)) {
                // Overlay only the fields actually edited since opening the page.
                // A deliberately cleared input carries as much intent as typing.
                var restore = {body:remote.body, fields:Object.assign({}, remote.fields)};
                if (context === '/threads' && !('board_id' in restore.fields)) { restore.fields.board_id = ''; }
                Object.keys(touchedFields).forEach(function (name) { delete restore.fields[name]; });
                // Loading the same words back into a live editor would still
                // reset its undo history and the selection under the cursor.
                if (touchedFields.body || form._rbEditedBeforeEnhance) { delete restore.body; }
                applyDraftSnapshot(form, form._rbComposerAdapter || adapter, restore);
                sharedBase = true;
            } else if (!rejected && localAtOpen && localAtOpen.version === 0 && sameDraftBody(localAtOpen.body, remote.body)) {
                // Old body-only copies have no evidence of their wrapper values.
                var fields = {};
                Object.keys(remote.fields).forEach(function (name) {
                    if (!touchedFields[name]) { fields[name] = remote.fields[name]; }
                });
                form._rbApplyingDraft = true; applyDraftFields(form, {fields:fields}); form._rbApplyingDraft = false;
            }
            var local = current();
            if (!draftHasContent(local) && (editedSinceOpen || localAtOpen && localAtOpen.cleared)) { local.cleared = true; }
            if (!sameFormState(local, remote) && !sharedBase) { renderConflict(server); return; }
            acceptServer(server);
            // An untouched but incomplete historical row can be hydrated without
            // treating hydration as an edit or advancing its revision.
            if (form._rbDraftDidRestore) { form._rbDraftDidRestore(); }
            var records = storedDraft(localKey), onDevice = decodeLocalDraft(records);
            if (!onDevice || !form._rbLastDeviceWrite || sameLocalRecords(records,form._rbLastDeviceWrite)) {
                if (!onDevice || sameDraftState(onDevice,local) || (localAtOpen && sameDraftState(onDevice,localAtOpen,true))) {
                    var written = writeFormDraft(form,localKey,local,source,records,false);
                    if (collision && !onDevice && !editedSinceOpen) { collision.hydrated(records, written); }
                }
            }
            if (!sameDraftState(local, remote) && (editedSinceOpen || sharedBase && localAtOpen && !sameFormState(localAtOpen, remote))) { queued = true; }
            showStatus('');
        }
        function completedSubmission(server) {
            var pending = pendingDraftSubmits();
            return pending.some(function (item) {
                if (!item || item.user !== who || item.context !== context || !sameDraftBody(item.body, server.body)
                    || item.state && !sameDraftState(item.state, serverDraftState(server))) { return false; }
                var sourceMatches = item.draft_source === serverDraftSource(server);
                var keyMatches = server.metadata && item.submission === server.metadata.submission;
                if (!discussionContext(context)) { return (sourceMatches || keyMatches) && completedSuccessor(item, pending); }
                // A successor's receipt says nothing about an earlier draft.
                // Equal words and a reused key alone cannot identify a row.
                if (!item.completed || !item.fingerprint || item.confirmed_fingerprint !== item.fingerprint
                    || item.fingerprint !== snapshotFingerprint(context, serverDraftState(server))) { return false; }
                var write = item.pending_write;
                return sourceMatches || !!(keyMatches && write && write.token && write.token === server.metadata.save_token
                    && write.revision === Number(server.revision) && (write.previous_id === '0' || write.previous_id === String(server.id)));
            });
        }
        function loadAccount() {
            if (loading || writing || !alive) { return; }
            // Undo can put a new generation in the account while the check
            // following Discard is still in flight. Only the current request
            // may update the recovery choices, status or autosave base.
            var lookup = request('GET', '');
            loading = lookup; baseKnown = false; updateDiscard();
            lookup.then(function (r) {
                if (!r.ok) { throw new Error('Draft lookup failed.'); }
                return r.json();
            }).then(function (j) {
                if (loading !== lookup || !alive && !discardRequested) { return; }
                if (!j || !Object.hasOwn(j, 'draft') || draftUser() !== who || String(j.user_id) !== userId
                    || j.context_key !== apiKey || (j.draft !== null && !validServer(j.draft))) {
                    throw new Error('Draft lookup returned a different context.');
                }
                var server = j.draft;
                collision = reviewDevice();
                baseKnown = true;
                revision = server ? Number(server.revision) : 0;
                draftId = server ? String(server.id) : 0;
                // A discard or post can precede the first save acknowledgement.
                // Match the authenticated row before asking about its board.
                var discarded = server && recoveringDiscard(server);
                if (discarded || server && !heldDraft && completedSubmission(server)) {
                    if (collision) { collision.check(null); }
                    acceptServer(server); discardSource = serverDraftSource(server);
                    discardRequested = true;
                    if (!discarded) { queued = draftHasContent(current()); }
                    return;
                }
                if (collision && collision.check(server)) { return; }
                if (!server) {
                    acceptServer(null);
                    if (form._rbDraftClearConfirmed) { form._rbDraftClearConfirmed(); }
                    var identity = form.querySelector('[name=idempotency_key]'), state = current();
                    if (discussionContext(context) && identity && pendingDraftSubmits().some(function (attempt) {
                        return attempt && !attempt.completed && attempt.user === who && attempt.context === context
                            && attempt.submission === identity.value && sameDraftState(attempt.state,state)
                            && attempt.fingerprint && attempt.fingerprint === snapshotFingerprint(context,state);
                    })) {
                        // The submitted row may already have been consumed. An
                        // uncertain retry must not recreate it as a new revision.
                        suspend(); showStatus(''); return;
                    }
                    if (draftHasContent(current()) && (localAtOpen || editedSinceOpen)) {
                        queued = true;
                        if (collision && editedSinceOpen) { writeFormDraft(form,localKey,current(),null,null,true); }
                    }
                    showStatus(''); return;
                }
                if (heldDraft) {
                    if ((localAtOpen && localAtOpen.account_base === serverDraftSource(server) || nativeSource === serverDraftSource(server))
                        && sameFormState(heldDraft, serverDraftState(server))) { acceptServer(server); }
                    else { renderConflict(server); }
                    return;
                }
                return reconcile(server);
            }).catch(function () {
                if (loading !== lookup) { return; }
                baseKnown = false;
                showStatus('Account drafts unavailable.');
                if (panel && alive) {
                    var retry = document.createElement('button');
                    retry.type = 'button'; retry.className = 'linkbtn'; retry.textContent = 'Retry account check';
                    retry.addEventListener('click', loadAccount); panel.append(' ',retry);
                }
            }).then(function () {
                if (loading !== lookup) { return; }
                loading = null; finishWrite();
            });
        }
        function refreshAccount() { loading = null; loadAccount(); }
        loadAccount();
        function suspend() {
            queued = false;
            if (timer) { clearTimeout(timer); timer = null; }
        }
        addCleanup(form, function () { alive = false; if (timer) { clearTimeout(timer); } });
        return {
            input: scheduleSave,
            checking: function () { return !!loading; },
            known: function () { return baseKnown; },
            retryLookup: refreshAccount,
            storageChanged: function () {
                if (!acceptedServer) { return; }
                var observed = readLocalDraft(localKey), source = serverDraftSource(acceptedServer);
                if (!observed || observed.account_base && observed.account_base !== source) {
                    // Revoke the assurance and submission source, while retaining
                    // this editor's original CAS base for a subsequent save or discard.
                    acceptedServer = null; setDraftSource(form,null);
                }
            },
            confirms: function (snapshot) {
                return !!acceptedServer && sameDraftState(snapshot, serverDraftState(acceptedServer));
            },
            retry: function () {
                if (!baseKnown) { loadAccount(); }
                else if (!paused && !writing) { saveCurrent(); }
            },
            resetAfterCollision: function () {
                localAtOpen = readLocalDraft(localKey);
                initial = current(); nativeSource = ''; touchedFields = {};
                acceptServer(null); conflictServer = null; paused = false; queued = false;
                editedSinceOpen = !localAtOpen && !!form._rbReviewDeviceBoard && draftHasContent(initial);
                if (timer) { clearTimeout(timer); timer = null; }
                refreshAccount();
            },
            prepareSubmission: function () {
                // Acknowledging a row does not make later edits that row's
                // snapshot. Keep completion lineage out of content identity.
                if (acceptedServer) { setDraftSource(form, sameDraftState(current(), serverDraftState(acceptedServer)) ? acceptedServer : null); }
                var identity = form.querySelector('[name=idempotency_key]');
                if (activeSave && identity && activeSave.submission === identity.value && sameDraftState(activeSave.state,current())) {
                    return {token:activeSave.token, previous_id:activeSave.previous_id, revision:activeSave.revision};
                }
                return null;
            },
            suspend: suspend,
            holdDiscard: function (snapshot) {
                heldDraft = snapshot;
                // Resume may have opened the device text over the server prefill.
                // Discard applies to that text, not the unchosen account row.
                discardSource = serverDraftSource(acceptedServer) || form._rbDraftBase || (!topicChoice && nativeSource) || '';
                discardWrite = activeSave ? {token:activeSave.token, previous_id:activeSave.previous_id, revision:activeSave.revision,
                    fingerprint:snapshotFingerprint(context,activeSave.state)} : null;
                suspend();
                if (panel) { panel.hidden = true; }
            },
            undoDiscard: function (snapshot) {
                heldDraft = null; discardSource = ''; discardWrite = null;
                if (conflictServer) { renderConflict(conflictServer); }
                else if (panel) { panel.hidden = panel.textContent === ''; }
                if (!acceptedServer || !sameFormState(snapshot, serverDraftState(acceptedServer))) { scheduleSave(); }
            },
            discard: function (departing) {
                discardRequested = true;
                rememberDiscard();
                if (!writing && !loading) { finishWrite(); }
                else if (departing && acceptedServer && discardSource === serverDraftSource(acceptedServer)) {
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
            if (item.completed && (!discussionContext(item.context) || item.fingerprint && item.confirmed_fingerprint === item.fingerprint)) { return true; }
            var next = item.superseded_by;
            if (!next) { return false; }
            item = items.find(function (candidate) {
                return candidate && candidate.user === item.user && candidate.context === item.context && candidate.submission === next;
            });
        }
        return false;
    }
    function rememberPendingDraftSubmit(form, key, context, submission, body, content, state, source, pendingWrite) {
        var who = draftUser();
        var items = pendingDraftSubmits();
        var previous = items.find(function (item) { return item && item.user === who && item.context === context && item.submission === submission; });
        var fingerprint = snapshotFingerprint(context, state), local = form._rbLastDeviceWrite && decodeLocalDraft(form._rbLastDeviceWrite);
        var deviceWrite = local && local.version === 1 && sameDraftState(state, local) ? local.device_write : null;
        if (previous && fingerprint && fingerprint === previous.fingerprint) {
            // A retry reuses the first attempt's draft lineage. A recreated row
            // or identical text written later in another tab is a separate draft.
            source = previous.draft_source; pendingWrite = previous.pending_write; deviceWrite = previous.device_write;
            var sourceInput = form.querySelector('[name=draft_source]');
            if (sourceInput) { sourceInput.value = source || ''; }
        }
        items = items.filter(function (item) { return item && item !== previous; });
        items.push({ key:key, context:context, user:who, submission:submission, body:body, content:content, state:state,
            fingerprint:fingerprint, draft_source:source || '', pending_write:pendingWrite, device_write:deviceWrite, at:Date.now() });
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
            var discussion = discussionContext(item.context);
            if (discussion && (!/^[a-f0-9]{64}$/.test(receipt.fingerprint || '') || receipt.fingerprint !== item.fingerprint
                || item.fingerprint !== snapshotFingerprint(item.context, item.state))) { return; }
            item.completed = true;
            if (discussion) { item.confirmed_fingerprint = receipt.fingerprint; }
            // Another tab may already have saved a newer draft in this context.
            try {
                if (item.key !== draftKeyFor(currentUser, item.context)) { return; }
                var records = storedDraft(item.key), storedState = parseDraftState(records.state);
                if (discussion && (!storedState || !item.device_write || item.device_write !== storedState.device_write
                    || snapshotFingerprint(item.context, storedState) !== receipt.fingerprint)) { return; }
                if (storedState && (!item.state || !sameDraftState(storedState, item.state))) { return; }
                if (sameDraftBody(records.body, item.body)) { removeLocalDraft(item.key, records); }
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
                var targetCopy = readLocalDraft(target), anonymous = readLocalDraft(key);
                if (!anonymous) { continue; }
                if (targetCopy ? !sameDraftState(targetCopy, anonymous) : !writeLocalDraft(target, anonymous)) { continue; }
                removeLocalDraft(key);
            }
        } catch (e) {}
    }
    var draftMessages = {checking:'Checking draft…', account:'Saved to your account', device:'Saved on this device',
        unsaved:'Unsaved in this tab', discarded:'Draft discarded', empty:''};
    // New opens the form for the board it was pressed in, and another board can
    // be chosen there. An unfinished topic for a different board never takes the
    // form's place: the board's own form asks about it (fixedDraftGate). A topic
    // that was saved without a board, or for one no longer writable, still
    // opens and asks for a board: the board's own form could only discard it.
    function unchangedNamedBoard(form) {
        // Choosing a board while drafts load sets the new topic's destination.
        // It does not authorize merging a draft from either board.
        var selected = form.elements.board_id.selectedOptions[0];
        return selected && selected.defaultSelected ? selected.value : null;
    }
    function draftForOtherBoard(form, state) {
        var id = form.dataset.composeNamedBoard && draftHasContent(state) && state.fields.board_id;
        return id && id !== unchangedNamedBoard(form) && /^[1-9]\d{0,18}$/.test(id) ? id : '';
    }
    function unlistedDraftBoard(form, id) {
        return !Array.prototype.some.call(form.elements.board_id.options, function (option) {
            return option.value === id && !option.disabled;
        });
    }
    // Only an explicit, same-member negative result permits recovery in the
    // picker with no destination. A failed check cannot authorize a merge.
    async function lookupDraftBoard(form, id) {
        try {
            var r = await composerFetch(form, '/compose?draft_destination=' + encodeURIComponent(id), {
                credentials:'same-origin', headers:{Accept:'application/json'}
            });
            var answer = await r.json();
            if (!answer || String(answer.user_id) !== document.body.dataset.userId) { return; }
            if (r.status === 404 && answer.board === null) { return null; }
            if (r.ok && answer.board && String(answer.board.id) === id && typeof answer.board.name === 'string' && answer.board.name) {
                return answer.board.name;
            }
        } catch (e) {}
    }
    function lockDraftForm(form, locked) {
        form.inert = locked;
        // The sidebar buttons belong to this form but sit outside its inert subtree.
        Array.from(form.elements).forEach(function (control) {
            if (!control.hasAttribute('data-compose-board-picker')) { return; }
            control.disabled = locked;
            var note = control.querySelector('.board-rail-note');
            if (note) { note.textContent = locked ? 'Posting paused' : 'posting here'; }
        });
    }
    function askOnOwnForm(form) {
        var url = new URL(location.href);
        form._rbLeaving = true;
        lockDraftForm(form, true);
        url.searchParams.set('board', form.closest('[data-compose]').getAttribute('data-compose-selected-board'));
        url.searchParams.set('origin', 'board');
        location.replace(url.href);
    }
    // Show the first differing passage even if the two introductions are long
    // and identical. Call only with drafts whose destinations were verified.
    function draftPassage(body, otherBody, limit) {
        function words(text) { return Array.from(text.trim().replace(/\s+/g, ' ')); }
        var text = words(body), other = words(otherBody);
        var i = 0;
        if (!sameDraftBody(body, otherBody)) {
            while (i < text.length && text[i] === other[i]) { i++; }
            if (i === text.length && i === other.length) { i = 0; }
        }
        var start = Math.max(0, i - 28);
        var space = text.indexOf(' ', start);
        if (start && space >= start && space < i - 6) { start = space + 1; }
        var end = start + (limit || 110);
        if (end < text.length) {
            var boundary = text.lastIndexOf(' ', end);
            if (boundary > Math.max(i, end - 16)) { end = boundary; }
        }
        return (start ? '… ' : '') + text.slice(start, end).join('') + (text.length > end ? '…' : '');
    }
    function draftSavedTime(value) {
        if (!value) { return null; }
        var saved = new Date(typeof value === 'string' ? value.replace(' ', 'T') + 'Z' : value);
        if (!Number.isFinite(saved.getTime())) { return null; }
        var time = document.createElement('time');
        time.dateTime = saved.toISOString();
        time.title = saved.toLocaleString();
        time.textContent = 'Saved ' + saved.toLocaleString(undefined, {month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit'});
        return time;
    }
    function fixedDraftGate(form, key, resolved, retryLookup, restoredAccount) {
        // If the native writer was already used, ask about the device copy
        // here. Navigating to a separate fixed-board page would lose the edits.
        var checkingNotice = form.dataset.composeNamedBoard && !form._rbReviewDeviceBoard && form.dataset.crossBoardBlocked === '1';
        if (!form.dataset.composeFixedBoard && !form._rbReviewDeviceBoard && !checkingNotice) { return null; }
        var board = form.dataset.composeFixedBoard || unchangedNamedBoard(form);
        var surface = form.closest('[data-compose]');
        var slot = surface && surface.querySelector('[data-compose-cross-board-slot]');
        if (!slot) { return null; }
        var native = surface.querySelector('[data-compose-cross-board-draft]');
        var fieldset = form.closest('[data-compose-draft-gate]');
        var labels = Object.create(null);
        try { Object.assign(labels, JSON.parse(form.dataset.composeEligibleBoards || '{}')); } catch (e) {}
        if (form._rbReviewDeviceBoard) {
            Array.from(form.elements.board_id.options).forEach(function (option) {
                if (!option.disabled) { labels[option.value] = option.textContent; }
            });
        }
        var lookedUp = new Set();
        function lookupBoard(id) {
            if (labels[id] || lookedUp.has(id) || !/^[1-9]\d{0,18}$/.test(id)) { return; }
            lookedUp.add(id);
            lookupDraftBoard(form, id).then(function (name) {
                if (!form._rbComposerDestroyed && name) { labels[id] = name; draw(); }
            });
        }
        var server = null, accountKnown = !serverDraftsEnabled(), busy = false;
        var localRecords = null, local = null, undo = null, undoTimer = null, note = '';
        function foreign(state) { return draftHasContent(state) && state.fields.board_id !== board; }
        function blocked() { return !!(local || server || !accountKnown && native || busy); }
        function textNode(tag, value) { var node = document.createElement(tag); node.textContent = value; return node; }
        function action(label, handler) {
            var el = textNode('button', label); el.type = 'button'; el.className = 'btn btn-secondary btn-small';
            el.addEventListener('click', handler); return el;
        }
        function link(label, href, primary) {
            var el = textNode('a', label);
            el.className = primary ? 'btn btn-primary btn-small' : 'btn btn-secondary btn-small';
            el.href = href; return el;
        }
        function readLocal(records) {
            localRecords = records || storedDraft(key);
            var state = decodeLocalDraft(localRecords);
            local = foreign(state) ? state : null;
        }
        function clearUndo() { clearTimeout(undoTimer); undoTimer = null; undo = null; }
        function tagSummary(ids) {
            if (!ids) { return 'Tags not saved'; }
            if (!ids.length) { return 'No tags'; }
            var names = ids.slice(0, 5).map(function (id) {
                var input = form.querySelector('[name="tag_ids[]"][value="' + id + '"]');
                return input && input.closest('[data-tag-name]')?.dataset.tagName;
            });
            return ids.length + (ids.length === 1 ? ' tag' : ' tags') + (names.every(Boolean) ? ' · ' + names.join(', ') : '');
        }
        function choices(actions) {
            var account = server && serverDraftState(server);
            var both = local && account;
            var compare = both && labels[local.fields.board_id] && labels[account.fields.board_id];
            var match = compare && local.version === 1 && local.body === account.body && sameDraftState(local, account);
            var heading = textNode('strong', both && compare ? 'Choose a draft to resume'
                : both ? 'Review your unfinished drafts' : 'You have an unfinished topic');
            heading.className = 'compose-recovery-title';
            slot.appendChild(heading);
            var shared;
            if (match) {
                // Share only the presentation. Each copy keeps its own source,
                // timestamp and explicit recovery path, even for identical text.
                slot.appendChild(textNode('p', 'Both copies have the same text and topic settings.'));
                shared = document.createElement('div');
                shared.id = 'compose-draft-shared';
                shared.className = 'compose-draft-summary compose-draft-shared';
                var topic = document.createElement('p');
                topic.append(textNode('strong', local.fields.title || 'New topic'), ' in #' + labels[local.fields.board_id]);
                shared.appendChild(topic);
                var passage = draftPassage(local.body, '', 76);
                if (passage) { shared.appendChild(textNode('p', passage)); }
                slot.appendChild(shared);
            } else if (compare && local.body !== account.body && local.body.trim().replace(/\s+/g, ' ') === account.body.trim().replace(/\s+/g, ' ')) {
                slot.appendChild(textNode('p', 'The spacing or line breaks differ.'));
            }
            if (compare && JSON.stringify(local.fields.tag_ids) !== JSON.stringify(account.fields.tag_ids)) {
                slot.appendChild(textNode('p', 'The selected tags differ.'));
            }

            function describe(state, origin, href, savedAt, other) {
                var id = state.fields.board_id;
                if (id) { lookupBoard(id); }
                var known = id && labels[id];
                var label = known ? '#' + labels[id] : id ? 'an unavailable board' : 'a board that was not saved';
                var row = document.createElement('div'), summary = document.createElement('div');
                row.className = 'compose-draft-choice';
                summary.id = 'compose-draft-' + origin.toLowerCase();
                summary.className = 'compose-draft-summary';
                var name = shared ? textNode('strong', origin + ' draft') : textNode('p', origin + ' draft for ' + label + '.');
                summary.appendChild(name);
                // No title, timing, excerpt, settings or comparison until the
                // destination check succeeds for the signed-in member.
                if (known) {
                    if (!shared && state.fields.title) { name.append(' ', textNode('strong', state.fields.title)); }
                    var time = draftSavedTime(savedAt);
                    if (time) { summary.appendChild(time); }
                    var settings = [];
                    if (compare && JSON.stringify(state.fields.tag_ids) !== JSON.stringify(other.fields.tag_ids)) {
                        settings.push(tagSummary(state.fields.tag_ids));
                    }
                    if (compare && state.fields.is_anonymous !== other.fields.is_anonymous) {
                        settings.push(state.fields.is_anonymous === undefined ? 'Identity not saved' : state.fields.is_anonymous ? 'Anonymous' : 'Named');
                    }
                    if (settings.length) { summary.appendChild(textNode('span', settings.join(' · '))); }
                    if (!shared && (!compare || state === local || local.body !== account.body)) {
                        var excerpt = draftPassage(state.body, compare ? other.body : '');
                        if (excerpt) { summary.appendChild(textNode('p', excerpt)); }
                    }
                }
                row.appendChild(summary);
                if (!id || known) {
                    var resume = link('Resume ' + origin.toLowerCase() + ' draft', href, true);
                    resume.setAttribute('aria-describedby', shared ? shared.id + ' ' + summary.id : summary.id);
                    if (both) {
                        row.classList.add('compose-cross-board-actions');
                        row.appendChild(resume);
                    } else { actions.appendChild(resume); }
                }
                slot.appendChild(row);
            }
            if (local) { describe(local, 'Device', draftResumeHref('/threads', local), local.device_saved_at, account); }
            if (account) { describe(account, 'Account', '/compose?draft=' + server.id, server.updated_at, local); }
        }
        function draw() {
            var locked = blocked();
            lockDraftForm(form, locked);
            if (fieldset) { fieldset.disabled = locked; }
            if (native) { native.hidden = accountKnown || !!local; }
            if (locked) { form.dataset.crossBoardBlocked = '1'; } else { delete form.dataset.crossBoardBlocked; }
            // Keep the actual button through a background check. Replacing
            // it between focus and activation loses the keystroke or click.
            if (undo && !locked && slot.querySelector('.compose-draft-undo')) { return; }
            var focused = slot.contains(document.activeElement) && document.activeElement.href;
            slot.replaceChildren(); slot.hidden = true;
            if (!local && !server && !undo && !note) { return; }
            slot.className = 'compose-cross-board-notice'; slot.hidden = false;
            slot.setAttribute('role', 'region'); slot.setAttribute('aria-label', 'Topic draft recovery');
            if (undo && !locked) {
                var restore = action('Undo', undoDiscard);
                restore.classList.add('compose-draft-undo');
                slot.append('Previous draft discarded. ', restore);
            } else if (local || server) {
                var actions = document.createElement('div'); actions.className = 'compose-cross-board-actions';
                choices(actions);
                var back = surface.querySelector('[data-compose-cancel]');
                actions.appendChild(link('Go back', back ? back.getAttribute('href') : '/'));
                var discard = action(local && server ? 'Discard both drafts and start here' : 'Discard previous draft and start here', discardOther);
                discard.classList.add('compose-draft-discard');
                discard.disabled = !accountKnown || busy; actions.appendChild(discard);
                if (!accountKnown) { actions.appendChild(action('Retry account check', retryLookup)); }
                slot.appendChild(actions);
            }
            if (note) { var status = textNode('p',note); status.setAttribute('role','status'); slot.appendChild(status); }
            // A late board or account answer can replace the link being read.
            if (focused) { Array.from(slot.querySelectorAll('a')).find(function (a) { return a.href === focused; })?.focus(); }
        }
        function post(suffix, data) {
            data.append('_token', tokenField(form));
            return composerFetch(form, '/api/drafts/' + serverDraftKey('/threads') + suffix, {
                method:'POST', credentials:'same-origin', headers:{'X-Requested-With':'XMLHttpRequest'}, body:data
            }).then(function (r) { return r.json().then(function (json) { return {status:r.status, json:json}; }); });
        }
        function discardOther() {
            if (busy || !accountKnown) { return; }
            var fromKeyboard = slot.contains(document.activeElement);
            var oldLocal = local && localRecords, oldServer = server;
            if (oldLocal && !sameLocalRecords(storedDraft(key), oldLocal)) { readLocal(); note = 'The device draft changed. Review it again.'; draw(); return; }
            busy = true; note = ''; draw();
            var remove = Promise.resolve();
            if (oldServer) {
                var data = new FormData();
                data.append('draft_id', oldServer.id); data.append('revision', oldServer.revision);
                remove = post('/discard', data).then(function (res) {
                    if (res.status !== 200 || res.json.discarded !== true) {
                        if (res.status === 409) { accountKnown = false; retryLookup(); }
                        throw new Error('The account draft changed or could not be discarded. Review it again.');
                    }
                    server = null;
                });
            }
            remove.then(function () {
                if (oldLocal && !removeLocalDraft(key, oldLocal)) { throw new Error('The device draft changed or could not be discarded. Review it again.'); }
                readLocal();
                undo = {local:oldLocal, server:oldServer, after:storedDraft(key)};
                undoTimer = setTimeout(function () { clearUndo(); draw(); }, 10000);
                busy = false; draw(); resolved();
                if (fromKeyboard && document.activeElement === document.body) { slot.querySelector('.compose-draft-undo')?.focus(); }
            }).catch(function (error) { busy = false; readLocal(); note = error.message; draw(); });
        }
        function undoDiscard() {
            if (!undo || busy) { return; }
            var held = undo;
            if ((held.local || held.after.readable) && !sameLocalRecords(storedDraft(key), held.after)) { clearUndo(); note = 'Another device draft has replaced this slot.'; readLocal(); draw(); return; }
            var fromKeyboard = slot.contains(document.activeElement);
            busy = true; clearUndo();
            note = 'Restoring draft…'; draw();
            var restore = Promise.resolve();
            if (held.server) {
                var previous = held.server, data = new FormData();
                var metadata = Object.assign({}, previous.metadata, {save_token:draftWriteToken(), submission:draftWriteToken()});
                data.append('draft_id','0'); data.append('revision','0');
                data.append('title',previous.title || ''); data.append('body',previous.body);
                data.append('metadata',JSON.stringify(metadata));
                restore = post('', data).then(function (res) {
                    var row = res.json.draft;
                    if (res.status !== 200 || !row || String(row.user_id) !== document.body.dataset.userId
                        || row.context_key !== serverDraftKey('/threads') || !serverDraftSource(row)
                        || String(row.id) === String(previous.id) || Number(row.revision) !== 1
                        || row.metadata?.save_token !== metadata.save_token || row.metadata?.submission !== metadata.submission
                        || !sameDraftState(serverDraftState(row), serverDraftState(previous))) {
                        if (res.status === 409) { accountKnown = false; retryLookup(); }
                        throw new Error('The account draft could not be restored. Review the current draft.');
                    }
                    server = row;
                    restoredAccount();
                });
            }
            restore.then(function () {
                if (held.local) {
                    var device = decodeLocalDraft(held.local);
                    // Undo creates a new generation on each restored store. A
                    // divergent device copy still needs a separate account review.
                    var source = held.server && sameDraftState(device,serverDraftState(server)) ? serverDraftSource(server) : '';
                    if (!writeLocalDraft(key,device,source,held.after,true)) { throw new Error('The device slot changed. Its current draft was kept.'); }
                }
                note = 'Previous draft restored.'; readLocal();
            }).catch(function (error) { note = error.message; }).finally(function () {
                busy = false; draw();
                if (fromKeyboard && document.activeElement === document.body) { slot.querySelector('a.btn-primary')?.focus(); }
            });
        }
        addCleanup(form, clearUndo);
        // Form.requestSubmit() can bypass inert's interaction suppression.
        listenWithCleanup(form, form, 'submit', function (event) {
            if (blocked()) { event.preventDefault(); event.stopImmediatePropagation(); }
        }, true);
        return {
            blocked:blocked,
            checkLocal:function (records) { readLocal(records); draw(); },
            check:function (row) {
                // Only keep an unresolved collision. Once accepted, a row is
                // the autosave base even if the writer changes boards later.
                server = row && foreign(serverDraftState(row)) ? row : null;
                accountKnown = true; readLocal();
                if (checkingNotice) {
                    checkingNotice = false;
                    if (local || server) { askOnOwnForm(form); return true; }
                }
                draw(); return blocked();
            },
            hydrated:function (before, written) {
                // Discarding only a device copy can reveal an account draft for
                // this board. Only our own successful restore can advance Undo.
                if (undo && undo.local && !undo.server && written && sameLocalRecords(undo.after, before)) {
                    undo.after = written;
                }
            },
            edit:function () {
                // A deliberate change after recovery can select a new board.
                board = form.dataset.composeNamedBoard || board;
                if (undo || note) { clearUndo(); note = ''; draw(); }
            }
        };
    }
    function setDraftAssurance(form, state) {
        var message = form.querySelector('[data-composer-draft-message]');
        var slot = form.querySelector('[data-composer-draft-slot]');
        if (message && message.textContent !== draftMessages[state]) { message.textContent = draftMessages[state]; }
        if (slot) {
            slot.hidden = state === 'empty';
            slot.toggleAttribute('data-draft-confirmed', state === 'account' || state === 'device');
        }
        if (!form._rbDraftStatus || form._rbDraftStatus.state !== state) {
            form._rbDraftStatus = {state:state, message:draftMessages[state], recoverable:state === 'account' || state === 'device'};
            form.dispatchEvent(new CustomEvent('rb:draft-status', {bubbles:true, detail:form._rbDraftStatus}));
        }
    }
    function wireDrafts(form, adapter, namedRecords) {
        // Messages can render a page and a closed dialog for the same action.
        // A hidden dialog must never hydrate or publish over the active writer.
        var closedDialog = form.closest('[data-dm-compose][hidden]');
        if (closedDialog) {
            var watch = new MutationObserver(function () {
                if (closedDialog.hidden || form._rbComposerDestroyed) { return; }
                watch.disconnect(); wireDrafts(form, adapter);
            });
            watch.observe(closedDialog, {attributes:true, attributeFilter:['hidden']});
            addCleanup(form, function () { watch.disconnect(); });
            return;
        }
        var ta = adapter.ta;
        var who = draftUser();
        var context = draftContext(form);
        var historyAttempt = rememberHistorySubmission(form, context, true);
        if (!namedRecords) { migrateAnonDrafts(who); }
        var key = draftKeyFor(who, context);
        var openingRecords = namedRecords || storedDraft(key), saved = decodeLocalDraft(openingRecords);
        function afterReview() {
            var records = storedDraft(key), available = decodeLocalDraft(records);
            if (available && available.fields.board_id === form.dataset.composeFixedBoard && !draftHasContent(currentState())) {
                applyDraftSnapshot(form, form._rbComposerAdapter || adapter, available);
                form._rbDraftDidRestore();
            }
            // The previous draft owned this slot while the decision was open.
            // Treat words already typed as the first edit of the new draft,
            // just as if they had been typed immediately after the discard.
            if (form._rbReviewDeviceBoard && !available && draftHasContent(currentState())) {
                collision.edit();
                writeFormDraft(form, key, currentState(), null, records, true);
            }
            if (serverDrafts) { serverDrafts.resetAfterCollision(); }
            updateDiscard();
        }
        function retryLookup() { if (serverDrafts) { serverDrafts.retryLookup(); } }
        function restoredAccount() { if (serverDrafts && serverDrafts.checking()) { retryLookup(); } }
        var collision = fixedDraftGate(form, key, afterReview, retryLookup, restoredAccount);
        if (collision) { collision.checkLocal(openingRecords); }
        // Another tab can save after editor startup, while the account request
        // is still outstanding. Check before writing as well as on storage events
        // and use the records we checked for the conditional device write.
        function checkIncomingDraft() {
            if (collision || !form.dataset.composeNamedBoard || !serverDrafts || serverDrafts.known()) { return null; }
            var records = storedDraft(key);
            if (!sameDeviceWrite(records, form._rbLastDeviceWrite || openingRecords)
                && draftForOtherBoard(form, decodeLocalDraft(records))) {
                form._rbReviewDeviceBoard = true;
                collision = fixedDraftGate(form, key, afterReview, retryLookup, restoredAccount);
                if (collision) { collision.checkLocal(records); }
            }
            return records;
        }
        var hydrationPending = !!adapter.whenReady && !adapter.isReady();
        if (hydrationPending) {
            function hydrated() { hydrationPending = false; if (!form._rbComposerDestroyed) { updateDiscard(); } }
            adapter.whenReady().then(hydrated, hydrated);
        }
        var earlyEdit = form._rbEditedBeforeEnhance || form._rbEarlyDraftEdits && Object.keys(form._rbEarlyDraftEdits).length > 0;
        var resumeParams = new URLSearchParams(location.search);
        var topicChoice = context === '/threads' && saved && serverDraftsEnabled() && topicResumeChoice(resumeParams, saved);
        // An explicit server Resume must still offer a divergent browser copy,
        // while a 422 re-render keeps its authoritative rejected input intact.
        var restoredLocal = saved && !(collision && collision.blocked()) && !form.closest('[data-compose-rejected]')
            && (!adapter.getMarkdown() || earlyEdit || matchesPendingLocal(context, historyAttempt, saved) || resumeParams.has('draft'));
        if (restoredLocal) {
            form._rbLastDeviceWrite = openingRecords;
            form._rbClearedDoneBeforeWrite = doneClearedDeviceWriteSeqs(key);
            var restore = saved;
            if (context === '/threads' && !('board_id' in saved.fields)) { restore = {body:saved.body, fields:Object.assign({board_id:''}, saved.fields)}; }
            applyDraftSnapshot(form, adapter, restore, true);
        }
        // A reload can lose its history token while a lazy rich editor loads.
        // Reuse only the latest unresolved attempt whose complete saved copy
        // was actually restored; a later completed/different attempt wins.
        var attempts = pendingDraftSubmits().filter(function (item) { return item && item.user === who && item.context === context; });
        var latest = attempts[attempts.length - 1];
        if (restoredLocal && latest && !completedSuccessor(latest, attempts)
            && (!discussionContext(context) || !latest.device_write || latest.device_write === saved.device_write)
            && (latest.state && saved.version === 1 ? sameDraftState(saved, latest.state) : !latest.state && sameDraftBody(saved.body, latest.body))) {
            var identity = form.querySelector('input[name="idempotency_key"]');
            if (identity) { identity.value = latest.submission; rememberHistorySubmission(form, context, false); }
        }
        var lastState = draftSnapshot(form, adapter.getMarkdown());
        var explicitlyCleared = !!(saved && saved.cleared);
        // Until reconciliation accepts the Resume pair, a fresh local edit
        // cannot inherit the right to replace the account copy on reload.
        form._rbDraftBase = !topicChoice && saved && saved.account_base || '';
        if (earlyEdit && !(collision && collision.blocked()) && !(collision && serverDraftsEnabled())) { writeFormDraft(form,key,lastState,form._rbDraftBase,null,true); }
        var status = shellPart(form, '[data-composer-draft-slot]');
        var message = shellPart(form, '[data-composer-draft-message]');
        var discardSlot = shellPart(form, '[data-composer-discard-slot]');
        var undoSlot = shellPart(form, '[data-composer-undo-slot]');
        var undo = undoSlot && undoSlot.querySelector('button');
        var pendingDiscard = null;
        var recovery = null, copyFeedback = null;
        function currentState() {
            var snapshot = draftSnapshot(form, (form._rbComposerAdapter || adapter).getMarkdown());
            if (explicitlyCleared && !draftHasContent(snapshot)) { snapshot.cleared = true; }
            return snapshot;
        }
        function updateDiscard() {
            if (form._rbComposerDestroyed) { return; }
            var snapshot = currentState();
            var blocked = collision && collision.blocked();
            var state = 'empty';
            if (pendingDiscard) { state = 'discarded'; }
            else if (hydrationPending || serverDrafts && serverDrafts.checking()) { state = 'checking'; }
            else if (!blocked && (draftHasContent(snapshot) || snapshot.cleared)) {
                state = serverDrafts && serverDrafts.confirms(snapshot) ? 'account' : localConfirms(key, snapshot) ? 'device' : 'unsaved';
            }
            setDraftAssurance(form, state);
            if (undoSlot) { undoSlot.hidden = !pendingDiscard; }
            if (discardSlot) { discardSlot.hidden = !!pendingDiscard || blocked || !draftHasContent(snapshot); }
            if (recovery) { recovery.hidden = state !== 'unsaved'; }
        }
        if (status) {
            recovery = document.createElement('span'); recovery.hidden = true;
            function action(label, handler) {
                var button = document.createElement('button'); button.type = 'button'; button.className = 'linkbtn composer-discard';
                button.textContent = label; button.addEventListener('click', handler); recovery.append(' ', button);
            }
            action('Retry', function () {
                if (!(collision && (collision.blocked() || serverDrafts && !serverDrafts.known()))) { writeFormDraft(form,key,currentState(),form._rbDraftBase,null,true); }
                if (serverDrafts) { serverDrafts.retry(); } updateDiscard();
            });
            action('Copy text', function () {
                var value = currentState().body;
                function offerSelection() {
                    var field = document.createElement('textarea'); field.readOnly = true; field.value = value;
                    field.setAttribute('aria-label', 'Draft text to copy'); recovery.appendChild(field); field.focus(); field.select();
                    copyFeedback.textContent = 'Select and copy your text.';
                }
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(value).then(function () { copyFeedback.textContent = 'Text copied.'; }, offerSelection);
                } else { offerSelection(); }
            });
            copyFeedback = document.createElement('span'); copyFeedback.setAttribute('role','status');
            recovery.appendChild(copyFeedback); status.appendChild(recovery);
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
            if (pending.local && sameDeviceWrite(stored, pending.local)) {
                removeLocalDraft(key, stored);
            }
            if (serverDrafts) { serverDrafts.discard(departing); }
            updateDiscard();
            if (restoreFocus) { (form._rbComposerAdapter || adapter).focus(); }
        }
        form._rbDraftDidRestore = function () { lastState = draftSnapshot(form, (form._rbComposerAdapter || adapter).getMarkdown()); };
        form._rbDraftClearConfirmed = function () {
            if (!explicitlyCleared || draftHasContent(currentState())) { return; }
            var records = storedDraft(key), local = parseDraftState(records.state);
            if (local && local.cleared && sameDraftState(currentState(), local)) { removeLocalDraft(key, records); }
            explicitlyCleared = false;
        };
        var serverDrafts = serverDraftsEnabled() ? wireServerDrafts(form, adapter, key, context, saved, topicChoice, updateDiscard, function () {
            checkIncomingDraft();
            return collision;
        }) : null;
        var lastHealedWrite = '', healCount = 0;
        function healDisplacedLocalWrite(event) {
            if (!event || (event.key !== key && event.key !== draftStateKey(key) && event.key !== draftClearedKey(key))) { return; }
            if (form._rbComposerDestroyed || pendingDiscard || form._rbApplyingDraft
                || form._rbRestoringCompletedDraft || form._rbCompletedDraftClear
                || healCount >= 4
                || collision && (collision.blocked() || serverDrafts && !serverDrafts.known())) { return; }
            var own = form._rbLastDeviceWrite && parseDraftState(form._rbLastDeviceWrite.state);
            if (!own || !own.device_write || own.device_write === lastHealedWrite) { return; }
            var snapshot = currentState();
            if (!draftHasContent(snapshot) || !sameDraftState(own, snapshot)) { return; }
            var current = storedDraft(key);
            if (!current.readable) { return; }
            var currentStateValue = parseDraftState(current.state);
            if (currentStateValue && current.body === (currentStateValue.body || null)) { return; }
            var entries = clearedDeviceWriteEntries(key);
            if (entries.some(function (entry) { return entry.token === own.device_write; })) { return; }
            var doneBefore = Array.isArray(form._rbClearedDoneBeforeWrite) ? form._rbClearedDoneBeforeWrite : [];
            var displacedByStaleClear = entries.some(function (entry) {
                return entry.token !== own.device_write && doneBefore.indexOf(entry.seq) === -1;
            });
            if (!displacedByStaleClear) { return; }
            lastHealedWrite = own.device_write;
            healCount++;
            writeFormDraft(form, key, snapshot, form._rbDraftBase, current, true);
        }
        listenWithCleanup(form, window, 'storage', function (event) {
            if (event.storageArea !== localStorage || (event.key !== null && event.key !== key && event.key !== draftStateKey(key) && event.key !== draftClearedKey(key))) { return; }
            healDisplacedLocalWrite(event);
            if (serverDrafts) { serverDrafts.storageChanged(); }
            if (collision) { collision.checkLocal(); } else { checkIncomingDraft(); }
            updateDiscard();
        });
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
                var local = form._rbLastDeviceWrite && sameDeviceWrite(stored, form._rbLastDeviceWrite)
                    && sameDraftState(decodeLocalDraft(stored), snapshot, true) ? stored : null;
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
                if (!readLocalDraft(key)) { writeFormDraft(form,key,lastState,form._rbDraftBase,null,true); }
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
            if (form._rbComposerDestroyed || collision && collision.blocked()) { return; }
            var active = form._rbComposerAdapter || adapter;
            var markdown = active.getMarkdown();
            // Rich adapters emit again when a programmatic clear settles. Keep
            // another tab's saved text until this form receives a new edit.
            if (form._rbApplyingDraft || form._rbRestoringCompletedDraft || (form._rbCompletedDraftClear && markdown === '')) { updateDiscard(); return; }
            var snapshot = draftSnapshot(form, markdown);
            if (sameDraftState(snapshot, lastState)) { return; }
            commitDiscard(false);
            // Committing a pending discard can empty the slot we are about to use.
            var records = checkIncomingDraft();
            if (collision && collision.blocked()) { return; }
            explicitlyCleared = !draftHasContent(snapshot);
            if (explicitlyCleared) { snapshot.cleared = true; }
            lastState = snapshot;
            healCount = 0;
            form._rbCompletedDraftClear = false;
            if (collision) { collision.edit(); }
            if (!(collision && serverDrafts && !serverDrafts.known())) { writeFormDraft(form,key,snapshot,form._rbDraftBase,records,true); }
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
                    && (item.fingerprint ? item.fingerprint !== snapshotFingerprint(context, currentState())
                        : item.content !== submissionContent(form, active.getMarkdown()))) {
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
        form._rbDraftController = { canLeave: function () {
            var snapshot = currentState();
            return !!pendingDiscard || !draftHasContent(snapshot) && !snapshot.cleared || localConfirms(key, snapshot) || !!(serverDrafts && serverDrafts.confirms(snapshot));
        }, restore: function () {
            var input = form.querySelector('input[name="idempotency_key"]');
            pendingDraftSubmits().forEach(function (item) {
                if (!item || item.user !== who || item.context !== context || !input || !item.submission) { return; }
                var active = form._rbComposerAdapter || adapter;
                if (!item.completed || item.submission !== input.value || discussionContext(context)
                    && (!item.fingerprint || item.confirmed_fingerprint !== item.fingerprint)) { return; }
                var matches = item.state ? sameDraftState(draftSnapshot(form, active.getMarkdown()), item.state)
                    : sameDraftBody(active.getMarkdown(), item.body) || sameDraftBody(ta.value, item.body);
                var displayed = form._rbLastDeviceWrite && decodeLocalDraft(form._rbLastDeviceWrite);
                if (discussionContext(context) && displayed && displayed.device_write && displayed.device_write !== item.device_write) { matches = false; }
                if (matches && (!discussionContext(context) || item.confirmed_fingerprint === snapshotFingerprint(context, currentState()))) {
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
            if (event.submitter && event.submitter.getAttribute('formaction') === '/compose/switch-board') { return; }
            if (collision && collision.blocked()) { event.preventDefault(); return; }
            commitDiscard(false);
            rotateEvictedSubmission();
            rotateEditedSubmission();
            var pendingWrite = serverDrafts ? serverDrafts.prepareSubmission() : null;
            if (serverDrafts) { serverDrafts.suspend(); }
            var active = form._rbComposerAdapter || adapter;
            var input = form.querySelector('input[name="idempotency_key"]');
            form._rbLastSubmittedToken = input ? input.value : '';
            // Only a matching server receipt may clear this exact submitted body.
            var source = form.querySelector('input[name="draft_source"]');
            rememberPendingDraftSubmit(form, key, context, input ? input.value : '', active.getMarkdown(), submissionContent(form, active.getMarkdown()), draftSnapshot(form, active.getMarkdown()), source ? source.value : '', pendingWrite);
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
            discard.textContent = embedded ? 'Remove' : 'Discard';
            if (embedded) {
                // A phone only reads out the rest (layout.css, .wide-word).
                var copy = document.createElement('span');
                copy.className = 'wide-word';
                copy.textContent = ' local copy';
                discard.appendChild(copy);
            }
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
        ta.focus();
        ta.setSelectionRange(start, end);
        // A native editing transaction keeps toolbar and picker changes undoable.
        if (document.activeElement === ta && document.execCommand && document.execCommand('insertText', false, text)) { return; }
        ta.setRangeText(text, start, end, 'end');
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
        var uploadsAvailable = form.dataset.composerUploads !== '0';
        var maximum = Number(form.getAttribute('data-upload-max-bytes')) || 5242880;
        var summary = shellPart(form, '[data-composer-upload-summary]');
        var hint = shellPart(form, '[data-composer-upload-hint]');
        if (hint) { hint.hidden = !uploadsAvailable; }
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
            record.recover.hidden = !failed || (!uploadsAvailable && record.recovery !== 'remove');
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
                fail(record, 'Choose an image up to ' + (maximum / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' MB.', 'choose'); return;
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
            reset: function () {
                records.forEach(function (record) { invalidate(record); record.state = 'removed'; record.card.remove(); });
                records = [];
                pendingChoice = null;
                input.value = '';
                notifyState();
            },
            destroy: function () { destroyed = true; records.forEach(invalidate); }
        };
        addCleanup(form, function () { form._rbUploadController.destroy(); form._rbUploadController = null; });
        adapter.onChange(reconcile);
        reconcile(active().getMarkdown());
        function queue(files) { Array.from(files).forEach(function (file) { transfer(create(file)); }); }
        var ta = adapter.ta;
        (uploadsAvailable ? adapterEventTargets(adapter, ta, 'uploadTargets') : []).forEach(function (target) {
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
        if (actionSlot && form._rbInsertTools && uploadsAvailable) {
            actionSlot.appendChild(input);
            var attachAction = form._rbInsertTools.add('image', 'Attach images', chooseImages);
            if (hint) {
                var help = document.createElement('span');
                help.id = ta.id + '-image-limit';
                help.className = 'composer-tool-help';
                help.textContent = hint.textContent;
                attachAction.setAttribute('aria-describedby', help.id);
                attachAction.after(help);
            }
        } else if (actionSlot && uploadsAvailable) {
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
            if (r.status === 404 || r.status === 403) { return null; }
            if (!r.ok) { throw new Error('Commands unavailable'); }
            return r.json();
        }).then(function (j) {
            return j && j.ok && j.enabled ? j : null;
        }).catch(function (error) {
            slashConfigPromise = null;
            throw error;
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
        if (referenceCodeRanges(ta).some(function (range) { return pos > range[0] && pos < range[1]; })) { return null; }
        var query = (match[2] || '').toLowerCase().trim();
        return {
            raw: '/' + match[2],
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
            setTopLayer(!menu.hidden && !form._rbComposerDestroyed && (discussionForm(form) || (phone && phone.matches)));
        }
        if (supported && phone) { listenWithCleanup(form, phone, 'change', sync); }
        return {
            open: function () {
                if (form._rbComposerDestroyed) { dismiss(); return false; }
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

    var suggestionSeq = 0;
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
            raw: trigger + query,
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

    // Mirror the native textarea's line wrapping and scroll to locate its caret.
    // The browser exposes a DOM range directly for the rich editor.
    function textareaCaret(ta) {
        var rect = ta.getBoundingClientRect(), computed = getComputedStyle(ta);
        var mirror = document.createElement('div');
        mirror.setAttribute('aria-hidden', 'true');
        var css = mirror.style;
        css.position = 'fixed';
        css.visibility = 'hidden';
        css.pointerEvents = 'none';
        css.whiteSpace = 'pre-wrap';
        css.overflowWrap = 'break-word';
        css.overflow = 'hidden';
        css.boxSizing = 'border-box';
        css.left = rect.left + 'px';
        css.top = rect.top + 'px';
        css.width = ta.clientWidth + 'px';
        css.height = ta.clientHeight + 'px';
        ['font', 'lineHeight', 'letterSpacing', 'padding', 'direction', 'textAlign', 'tabSize'].forEach(function (name) {
            css[name] = computed[name];
        });
        mirror.append(document.createTextNode(ta.value.slice(0, ta.selectionEnd)));
        var marker = document.createElement('span');
        marker.textContent = '\u200b';
        mirror.append(marker, document.createTextNode(ta.value.slice(ta.selectionEnd)));
        document.body.appendChild(mirror);
        mirror.scrollTop = ta.scrollTop;
        mirror.scrollLeft = ta.scrollLeft;
        var caret = marker.getBoundingClientRect();
        mirror.remove();
        return caret;
    }

    function wireSuggestions(form, adapter) {
        var ta = adapter.ta, box = form.querySelector('.composer-box');
        if (!box) { return; }
        var id = ++suggestionSeq;
        var current = null, dismissed = '', accepting = false, announcementTimer;
        var config, configError = false;
        var known = new Set(), syncMirror = wireMentionMirror(form, ta, known);
        var announce = document.createElement('span');
        announce.className = 'sr-only';
        announce.setAttribute('role', 'status');
        box.appendChild(announce);
        function say(message, pending) {
            clearTimeout(announcementTimer);
            function update() { if (announce.textContent !== message) { announce.textContent = message; } }
            // A quick sequence of queries needs one result announcement, while
            // a slow provider should still announce that it is loading.
            if (pending) { announcementTimer = setTimeout(update, 250); } else { update(); }
        }
        function surface(name, label) {
            var menu = document.createElement('div');
            menu.id = 'composer-' + name + '-menu-' + id;
            menu.className = 'composer-' + name + '-menu composer-suggestion-popover';
            menu.setAttribute('role', 'listbox');
            menu.setAttribute('aria-label', label);
            // A standalone scrollable region also has a direct keyboard focus
            // target. The editor still owns ordinary arrow, acceptance and Tab.
            menu.tabIndex = 0;
            menu.hidden = true;
            box.appendChild(menu);
            return { menu: menu, sheet: wireSuggestionSheet(form, menu, dismiss) };
        }
        var references = surface('reference', 'Composer references'), commands = surface('slash', 'Composer insert commands');
        function textbox() { return adapter.activeTextbox(); }
        function candidate() {
            var control = textbox();
            if (!form.isConnected || form._rbComposerDestroyed || form._rbComposing || form.hasAttribute('data-composer-dialog')
                || (document.activeElement !== control && !(current && current.surface.menu.contains(document.activeElement)))) { return null; }
            var state = currentReferenceState(adapter, ta);
            if (state && state.trigger === ':' && state.query.length < 2) { state = null; }
            if (!state && config !== null) {
                state = currentSlashState(adapter, ta);
                if (state) { state.trigger = '/'; }
            }
            if (!state) { return null; }
            var key = JSON.stringify([adapter.isSourceMode(), state.trigger, state.raw || state.query, state.start, state.end]);
            return { key: key, state: state, control: control };
        }
        function clear(replacing) {
            if (!current) { return; }
            var ticket = current;
            current = null;
            ticket.surface.sheet.close();
            ticket.surface.menu.replaceChildren();
            ['aria-controls', 'aria-activedescendant', 'aria-haspopup', 'aria-autocomplete'].forEach(function (name) {
                ticket.control.removeAttribute(name);
            });
            form.removeAttribute('data-composer-suggesting');
            clearTimeout(announcementTimer);
            if (!replacing) {
                say('');
                // The words have their room back. The next list measures again and
                // brings the line back into view, also when it needs the same room.
                form.querySelector('.composer-input-wrap')?.style.removeProperty('--writing-words');
            }
        }
        function dismiss() {
            dismissed = current ? current.key : '';
            clear();
        }
        function live(ticket) {
            if (ticket !== current) { return false; }
            var next = candidate();
            return !!next && next.control === ticket.control && next.key === ticket.key;
        }
        // On a phone's writing page the list stands at the foot, over the tools.
        // The words end above it, so the line being written stays in view.
        function standAtFoot(menu) {
            var words = form.querySelector('.composer-input-wrap'), field = textbox();
            var line = parseFloat(getComputedStyle(field).lineHeight) || 24, first = menu.querySelector('[role="option"]');
            // The least that helps is one whole entry under the line being written.
            var entry = (first ? first.offsetHeight : 32) + 12;
            var writing = Math.max(2.5 * line + 8, (parseFloat(getComputedStyle(words).minBlockSize) || 0) + 4);
            var foot = menu.getBoundingClientRect().bottom, top = words.getBoundingClientRect().top;
            // Enlarged text above a keyboard leaves no place for both and the lines over them.
            if (foot - top < writing + entry) {
                words.scrollIntoView({ block: 'start' });
                top = words.getBoundingClientRect().top;
            }
            menu.style.setProperty('--composer-suggest-max-height', Math.round(Math.max(entry, foot - top - writing)) + 'px');
            var room = Math.round(menu.getBoundingClientRect().top - top - 4) + 'px';
            if (words.style.getPropertyValue('--writing-words') === room) { return; }
            words.style.setProperty('--writing-words', room);
            var caret = (adapter.selectionCoords && adapter.selectionCoords()) || textareaCaret(ta);
            var hidden = caret.bottom + 4 - field.getBoundingClientRect().bottom;
            if (hidden > 0) { field.scrollTop += hidden; }
        }
        function position() {
            if (!current) { return; }
            var phonePage = form.dataset.writingLayout === 'page' && window.matchMedia('(max-width: 860px)').matches;
            if (phonePage && window.matchMedia('(max-width: 640px)').matches) { standAtFoot(current.surface.menu); return; }
            if (!phonePage && form.matches('.reply-composer') && document.documentElement.hasAttribute('data-compact-writing') && window.matchMedia('(max-width: 860px)').matches) {
                var actions = form.querySelector('.composer-actions-bar').getBoundingClientRect();
                current.surface.menu.style.setProperty('--writing-list-bottom', Math.round(innerHeight - actions.top) + 'px');
                return;
            }
            if (window.matchMedia('(max-width: 640px)').matches) { return; }
            var rect = (adapter.selectionCoords && adapter.selectionCoords()) || textareaCaret(ta);
            var menu = current.surface.menu;
            var viewport = window.visualViewport;
            var left = viewport ? viewport.offsetLeft : 0, top = viewport ? viewport.offsetTop : 0;
            var w = viewport ? viewport.width : innerWidth, h = viewport ? viewport.height : innerHeight;
            var above = rect.top - top - 8, below = top + h - rect.bottom - 8;
            var up = below < Math.min(menu.scrollHeight, 220) && above > below;
            var available = Math.max(44, (up ? above : below) - 6);
            menu.style.setProperty('--composer-suggest-max-height', available + 'px');
            var height = Math.min(menu.getBoundingClientRect().height, available);
            var x = Math.max(left + 8, Math.min(rect.left, left + w - menu.offsetWidth - 8));
            var y = up ? Math.max(top + 8, rect.top - height - 6) : rect.bottom + 6;
            menu.style.setProperty('--composer-suggest-left', Math.round(x) + 'px');
            menu.style.setProperty('--composer-suggest-top', Math.round(y) + 'px');
        }
        function highlight(ticket, index) {
            var options = ticket.options;
            if (!options.length) { ticket.control.removeAttribute('aria-activedescendant'); return; }
            ticket.index = (index + options.length) % options.length;
            options.forEach(function (option, i) { option.setAttribute('aria-selected', String(i === ticket.index)); });
            var chosen = options[ticket.index];
            ticket.control.setAttribute('aria-activedescendant', chosen.id);
            var menu = ticket.surface.menu, itemRect = chosen.getBoundingClientRect(), menuRect = menu.getBoundingClientRect();
            if (itemRect.bottom > menuRect.bottom) { menu.scrollTop += itemRect.bottom - menuRect.bottom; }
            else if (itemRect.top < menuRect.top) { menu.scrollTop -= menuRect.top - itemRect.top; }
        }
        function resetOptions(ticket) {
            ticket.options = [];
            ticket.index = -1;
            ticket.control.removeAttribute('aria-activedescendant');
            ticket.surface.menu.replaceChildren();
        }
        function option(ticket, className, label, activate) {
            var button = toolButton(label, className);
            button.setAttribute('role', 'option');
            button.setAttribute('aria-selected', 'false');
            button.id = ticket.surface.menu.id + '-option-' + ticket.options.length;
            button.tabIndex = -1;
            button.addEventListener('mousedown', function (event) { event.preventDefault(); });
            button.addEventListener('click', function (event) {
                event.stopPropagation();
                if (live(ticket)) { activate(); } else { refresh(); }
            });
            ticket.options.push(button);
            ticket.surface.menu.appendChild(button);
            return button;
        }
        function status(ticket, text, retry) {
            resetOptions(ticket);
            var item = document.createElement('div');
            item.className = 'composer-suggestion-status composer-slash-status';
            item.setAttribute('role', 'option');
            item.setAttribute('aria-disabled', 'true');
            item.setAttribute('aria-selected', 'false');
            item.textContent = text;
            ticket.surface.menu.appendChild(item);
            if (retry) {
                option(ticket, 'composer-reference-option', 'Retry', retry);
                highlight(ticket, 0);
            }
            say(text, /…$/.test(text));
            position();
        }
        function ready(ticket) {
            var n = ticket.options.length;
            say(n + (n === 1 ? ' suggestion.' : ' suggestions.'));
            position();
            highlight(ticket, 0);
        }
        function insert(ticket, apply) {
            if (!live(ticket)) { refresh(); return; }
            accepting = true;
            clear();
            try {
                apply();
                adapter.focus();
                var next = candidate();
                dismissed = next ? next.key : '';
            } finally { accepting = false; }
            syncMirror();
        }
        function referenceOption(ticket, item) {
            var label = item.label || item.token || item.url || 'Suggestion';
            var button = option(ticket, 'composer-reference-option', '', function () {
                insert(ticket, function () {
                    replaceReferenceSelection(adapter, ta, ticket.state, item, item.markdown || item.token || label);
                });
            });
            var badge = document.createElement('span');
            badge.className = 'badge';
            badge.setAttribute('aria-hidden', 'true');
            if (item.type === 'user') {
                var handle = String(item.token || item.markdown || item.label || '').match(/^@([A-Za-z0-9_]{1,32})$/);
                if (handle) { known.add(handle[1].toLowerCase()); }
                button.classList.add('is-person');
                button.classList.toggle('is-avatarless', box.dataset.composerAvatars === '0');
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
            } else if (item.type === 'emoji' || item.type === 'custom_emoji') {
                button.classList.add('is-emoji');
                button.setAttribute('aria-label', label);
                if (item.type === 'emoji') { badge.textContent = item.markdown || item.token; }
                else if (emojiImagePath(item.url)) {
                    var image = document.createElement('img');
                    image.src = emojiImagePath(item.url);
                    image.alt = '';
                    badge.appendChild(image);
                }
            } else { badge.textContent = item.type || ticket.state.trigger; }
            var name = document.createElement('span'), meta = document.createElement('span');
            name.textContent = label;
            meta.className = 'composer-reference-meta';
            meta.textContent = item.meta || item.group || item.url || '';
            if (item.type !== 'user' || box.dataset.composerAvatars !== '0') { button.appendChild(badge); }
            button.append(name, meta);
        }
        function requestReferences(ticket) {
            status(ticket, 'Loading suggestions…');
            composerFetch(form, suggestionUrl(form, ticket.state), {
                headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin'
            }).then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); }).then(function (j) {
                if (!live(ticket)) { return; }
                if (!j || !j.ok || !Array.isArray(j.items)) { throw new Error(); }
                if (!j.items.length) { status(ticket, 'No suggestions found.'); return; }
                resetOptions(ticket);
                j.items.forEach(function (item) { referenceOption(ticket, item); });
                syncMirror();
                ready(ticket);
            }).catch(function () {
                if (live(ticket)) { status(ticket, 'Suggestions unavailable.', function () { requestReferences(ticket); }); }
            });
        }
        function gifs(ticket) {
            var term = giphySearchTerm(ticket.state.query);
            if (!term) { status(ticket, 'Type a search after /gif.'); return; }
            status(ticket, 'Searching GIPHY…');
            var url = 'https://api.giphy.com/v1/gifs/search?' + new URLSearchParams({
                api_key: config.public_key, q: term, rating: config.rating || 'pg', limit: '6'
            });
            composerFetch(form, url).then(function (r) { if (!r.ok) { throw new Error(); } return r.json(); }).then(function (j) {
                if (!live(ticket)) { return; }
                if (!j || !Array.isArray(j.data)) { throw new Error(); }
                resetOptions(ticket);
                j.data.forEach(function (item) {
                    var mediaUrl = giphyResultUrl(item);
                    if (!mediaUrl) { return; }
                    var title = (item.title || 'GIF').trim() || 'GIF';
                    var b = option(ticket, 'composer-slash-gif', title, function () {
                        insert(ticket, function () { replaceSlashSelection(adapter, ta, ticket.state, imageMarkdown(mediaUrl, title)); });
                    });
                    b.setAttribute('aria-label', 'Insert GIF ' + title);
                    var img = document.createElement('img');
                    img.alt = '';
                    img.src = item.images.fixed_height_small && item.images.fixed_height_small.url || mediaUrl;
                    b.prepend(img);
                });
                if (ticket.options.length) { ready(ticket); } else { status(ticket, 'No GIFs found.'); }
            }).catch(function () {
                if (live(ticket)) { status(ticket, 'GIPHY search is unavailable.', function () { gifs(ticket); }); }
            });
        }
        function showCommands(ticket) {
            if (config === undefined) {
                status(ticket, configError ? 'Commands unavailable.' : 'Checking commands…', configError ? getConfig : null);
                return;
            }
            var items = slashCommands(config, ticket.state.query);
            if (!items.length) { status(ticket, 'No matching commands.'); return; }
            resetOptions(ticket);
            items.forEach(function (cmd) {
                option(ticket, 'composer-slash-command', cmd.type === 'giphy' ? 'Search GIPHY' : 'Insert ' + cmd.label, function () {
                    if (cmd.type === 'giphy') { gifs(ticket); return; }
                    insert(ticket, function () { replaceSlashSelection(adapter, ta, ticket.state, cmd.body); });
                });
            });
            ready(ticket);
        }
        function refresh() {
            if (accepting) { return; }
            var next = candidate();
            if (!next) { dismissed = ''; clear(); return; }
            if (dismissed === next.key || (current && current.key === next.key && current.control === next.control)) { return; }
            dismissed = '';
            clear(true);
            var ticket = next;
            var slash = ticket.state.trigger === '/';
            ticket.surface = slash ? commands : references;
            current = ticket;
            if (!ticket.surface.sheet.open()) { clear(); return; }
            ensureAccessibleName(ticket.control);
            ticket.control.setAttribute('aria-controls', ticket.surface.menu.id);
            ticket.control.setAttribute('aria-haspopup', 'listbox');
            ticket.control.setAttribute('aria-autocomplete', 'list');
            form.setAttribute('data-composer-suggesting', ticket.state.trigger);
            if (slash) { showCommands(ticket); } else { requestReferences(ticket); }
        }
        function getConfig() {
            configError = false;
            if (current && current.surface === commands) { showCommands(current); }
            loadSlashConfig().then(function (value) {
                if (form._rbComposerDestroyed) { return; }
                config = value;
                if (value && slashCommands(value, '').length && form._rbInsertTools) { form._rbInsertTools.commands(); }
                if (current && current.surface === commands && config) { showCommands(current); }
                else { refresh(); }
            }).catch(function () {
                configError = true;
                if (current && current.surface === commands) { showCommands(current); }
            });
        }
        function keydown(event) {
            var fromList = current && current.surface.menu.contains(event.target);
            if (event.isComposing || event.keyCode === 229 || form._rbComposing || (event.target !== textbox() && !fromList)) { return; }
            if (!current && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                dismissed = '';
                refresh();
            }
            if (!current) { return; }
            var ticket = current;
            if (!live(ticket)) { refresh(); return; }
            if (event.key === 'Tab' && (ticket.surface === commands || !ticket.options.length || event.shiftKey)) {
                dismiss();
                return;
            }
            switch (event.key) {
                case 'ArrowDown': highlight(ticket, ticket.index + 1); break;
                case 'ArrowUp': highlight(ticket, ticket.index - 1); break;
                case 'Home': if (ticket.surface !== commands) { return; } highlight(ticket, 0); break;
                case 'End': if (ticket.surface !== commands) { return; } highlight(ticket, ticket.options.length - 1); break;
                case 'PageUp': case 'PageDown': {
                    var row = ticket.options[ticket.index];
                    if (!row) { return; }
                    var rows = Math.max(1, Math.floor(ticket.surface.menu.clientHeight / Math.max(1, row.offsetHeight)));
                    highlight(ticket, Math.max(0, Math.min(ticket.options.length - 1, ticket.index + (event.key === 'PageUp' ? -rows : rows))));
                    break;
                }
                case 'Escape': dismiss(); if (fromList) { adapter.focus(); } break;
                case 'Enter': case 'Tab':
                    if (ticket.index >= 0) { ticket.options[ticket.index].click(); }
                    break;
                default: return;
            }
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        // Capture before ProseMirror or enter-to-send can handle acceptance.
        listenWithCleanup(form, form, 'keydown', keydown, true);
        listenWithCleanup(form, form, 'input', refresh);
        listenWithCleanup(form, form, 'click', function (event) {
            if (textbox().contains(event.target)) { refresh(); }
        });
        listenWithCleanup(form, form, 'keyup', function (event) {
            if (!['Escape', 'Enter', 'Tab', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { refresh(); }
        });
        listenWithCleanup(form, document, 'selectionchange', function () { if (document.activeElement === textbox()) { refresh(); } });
        listenWithCleanup(form, form, 'retroboards:composer-statechange', refresh);
        listenWithCleanup(form, form, 'retroboards:composer-modechange', function () { clear(); dismissed = ''; });
        listenWithCleanup(form, form, 'focusout', function (event) {
            if (current && (event.target === current.control || current.surface.menu.contains(event.target))
                && event.relatedTarget !== current.control && !current.surface.menu.contains(event.relatedTarget)) { dismiss(); }
        });
        listenWithCleanup(form, form, 'compositionstart', function () { form._rbComposing = true; dismiss(); });
        listenWithCleanup(form, form, 'compositionend', function () { form._rbComposing = false; refresh(); });
        listenWithCleanup(form, window, 'resize', position);
        listenWithCleanup(form, window, 'scroll', function (event) {
            if (current && !current.surface.menu.contains(event.target)) { position(); }
        }, true);
        if (window.visualViewport) { listenWithCleanup(form, window.visualViewport, 'resize', position); }
        form._rbSuggestions = { dismiss: dismiss, refresh: refresh, isOpen: function () { return !!current; } };
        getConfig();
        addCleanup(form, clear);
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
        var id = ++emojiPickerSeq;
        var grouped = form._rbInsertTools;
        var trigger = grouped ? grouped.add('emoji', 'Emoji', openDialog) : document.createElement('button');
        trigger.type = 'button';
        if (!grouped) { trigger.className = 'composer-emoji-toggle'; }
        // The trigger is chrome, and chrome carries no emoji (PRODUCT.md):
        // Fluent's Emoji face in the toolbar's ink, not a colour glyph.
        if (!grouped) { trigger.appendChild(actionIcon('emoji')); }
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
        var retry = toolButton('Retry', 'linkbtn');
        retry.hidden = true;
        retry.addEventListener('click', function () { requestItems(search.value.trim()); search.focus(); });
        dialog.append(retry, groups);
        box.appendChild(dialog);
        if (!grouped) { actionSlot.appendChild(trigger); }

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
            form.removeAttribute('data-composer-dialog');
            setTopLayer(false);
            watchPlacement(false);
            trigger.setAttribute('aria-expanded', 'false');
            if (destination === 'trigger') {
                (grouped ? grouped.opener : trigger).focus();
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
            // Release modal focus containment before the native editing transaction.
            closeDialog();
            if (active && typeof active.replaceRememberedSelection === 'function') {
                active.replaceRememberedSelection(rememberedSelection, normalized.markdown);
            } else if (active && typeof active.insertMarkdown === 'function') {
                active.insertMarkdown(normalized.markdown);
            }
            rememberEmoji(normalized);
            active.focus();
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
            status.textContent = groups.children.length ? items.length + ' emoji available.' : 'No emoji found.';
        }
        function requestItems(query) {
            var seq = ++requestSeq;
            retry.hidden = true;
            if (query === '' && fullCatalog !== null) {
                renderItems(fullCatalog, true);
                return;
            }
            status.textContent = 'Loading emoji…';
            clearGroups();
            composerFetch(form, suggestionUrl(form, { trigger: ':', query: query }), {
                headers: { 'X-Requested-With': 'XMLHttpRequest' },
                credentials: 'same-origin'
            }).then(function (response) {
                return response.ok ? response.json() : null;
            }).then(function (json) {
                if (seq !== requestSeq || dialog.hidden) { return; }
                if (!json || !json.ok || !Array.isArray(json.items)) { throw new Error(); }
                if (query === '') { fullCatalog = json.items; }
                renderItems(json.items, query === '');
            }).catch(function () {
                if (seq === requestSeq && !dialog.hidden) {
                    status.textContent = 'Emoji unavailable.';
                    retry.hidden = false;
                }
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
            // On a computer's page to write on, the box is all that is left of
            // the window and starts with the tools: the dialog opens under
            // those, over the words.
            var tools = form.dataset.writingLayout === 'page' && form.querySelector('[data-composer-format-slot]').getBoundingClientRect();
            var inside = anchored && !!tools && tools.height > 0;
            var roomAbove = boxRect.top - margin;
            var roomBelow = window.innerHeight - (inside ? tools.bottom : boxRect.bottom) - margin;
            var below = inside || (anchored && roomBelow > roomAbove);
            dialog.classList.toggle('is-below', below);
            dialog.style.top = inside ? tools.bottom - boxRect.top + 'px' : '';
            dialog.style.maxHeight = anchored
                ? Math.max(160, Math.min(440, inside ? roomBelow : window.innerHeight * 0.3, below ? roomBelow : roomAbove)) + 'px'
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
            if (form._rbSuggestions) { form._rbSuggestions.dismiss(); }
            form.setAttribute('data-composer-dialog', 'emoji');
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

        if (!grouped) {
            trigger.addEventListener('click', function () {
                if (dialog.hidden) { openDialog(); }
                else { closeDialog('trigger'); }
            });
        }
        close.addEventListener('click', function () { closeDialog('trigger'); });
        search.addEventListener('input', function () {
            requestSeq++;
            clearGroups();
            retry.hidden = true;
            status.textContent = 'Loading emoji…';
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
            if (event.key === 'Enter' && event.target === search) { event.preventDefault(); return; }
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
        listenWithCleanup(form, document, 'focusin', function (event) {
            if (!dialog.hidden && !dialog.contains(event.target)) { search.focus(); }
        });
        listenWithCleanup(form, document, 'click', function (event) {
            if (dialog.hidden || dialog.contains(event.target) || trigger.contains(event.target)) { return; }
            event.preventDefault();
            event.stopImmediatePropagation();
            closeDialog('trigger');
        }, true);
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
    function textareaEnterShouldSubmit(ta) {
        var line = currentLine(ta);
        if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line) || /^\s*>\s?/.test(line)) { return false; }
        return !sourceCodeAtCaret(ta);
    }
    function sourceCodeAtCaret(ta) {
        var pos = ta.selectionStart;
        return referenceCodeRanges(ta).some(function (range) { return pos >= range[0] && pos < range[1]; });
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
        var send = form.querySelector('.composer-send');
        if (!send || (form._rbSubmitController && !form._rbSubmitController.canSubmit(true))) { return false; }
        if (typeof form.requestSubmit === 'function') { form.requestSubmit(send); }
        else { send.click(); }
        return true;
    }
    function wireKeys(form, adapter, prefs) {
        var ta = adapter.ta;
        var targets = adapterEventTargets(adapter, ta, 'keyTargets');
        var cue = form.querySelector('[data-composer-send-cue]'), send = form.querySelector('.composer-send');
        function shortcut(keys) {
            var key = document.createElement('kbd');
            key.textContent = keys;
            return key;
        }
        function updateCue() {
            if (!cue || !send) { return; }
            var label = send.getAttribute('aria-label');
            var touch = coarsePointer();
            cue.hidden = false;
            if (touch) { cue.textContent = 'Enter adds a line'; }
            else if (prefs.enterToSend) { cue.replaceChildren(shortcut('Enter'), ' sends · ', shortcut('Shift+Enter'), ' adds a line'); }
            else { cue.replaceChildren(shortcut('Ctrl/⌘+Enter'), ' sends'); }
            send.title = touch ? label : label + (prefs.enterToSend ? ' (Enter)' : ' (Ctrl/⌘+Enter)');
        }
        updateCue();
        if (window.matchMedia) { listenWithCleanup(form, window.matchMedia('(pointer: coarse)'), 'change', updateCue); }
        function onKeyDown(e, target) {
            if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || form._rbComposing
                || form._rbSubmitting || form.hasAttribute('data-composer-dialog')) { return; }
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
                if (form.closest('.post-native-disclosure[open]') || form.closest('[data-reply-stage]')?.querySelector('[data-reply-expand-disclosure][open]')) { return; }
                // The New message window closes from its message box as from its other fields.
                if (form.closest('.dm-dialog')) { return; }
                e.preventDefault();
                e.stopPropagation();
                // Where the dock offers Minimize (the reply box), Escape also puts
                // the box away, draft and all, as Minimize does (thread-view audit
                // U4). Elsewhere, Messages included, it only leaves the editor.
                if (form._rbExpansion && shellPart(form, '[data-composer-minimize]')) { form._rbExpansion.minimize(); }
                // After a bare blur WebKit can restart Tab at the top of the
                // document. Leave a desktop topic at the visible save message,
                // before Discard, without adding a stop to normal Tab navigation.
                var status = form.dataset.composerContext === 'new_thread' && window.matchMedia('(width > 860px)').matches &&
                    shellPart(form, '[data-writing-status] [data-composer-draft-message]');
                if (status && status.getClientRects().length) {
                    status.tabIndex = -1;
                    status.focus();
                    return;
                }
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
                if (target === ta && prefs.smartLists && !sourceCodeAtCaret(ta) && continueEditorialBlock(ta)) { e.preventDefault(); }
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
        var discussion = discussionForm(form);
        var title = discussion && form.querySelector('[data-title-max]');
        var board = discussion && form.querySelector('select[name="board_id"]');
        function problem() {
            if (form._rbUploadController && form._rbUploadController.blocksSubmit()) {
                return { message: form._rbUploadController.message() };
            }
            if (title) {
                var titleLength = wireLength(phpTrim(title.value)), titleLimit = Number(title.dataset.titleMax);
                if (titleLength < 3 || titleLength > titleLimit) {
                    return { field: title, message: 'Use 3 to ' + titleLimit + ' characters for the title.' };
                }
            }
            if (board && !board.value) { return { field: board, message: 'Choose a board.' }; }
            var body = markdown(), limit = Number(form.dataset.bodyMax);
            if (phpTrim(body) === '') { return { field: activeAdapter().activeTextbox(), message: 'Write something before sending.' }; }
            if (discussion && limit > 0 && wireLength(body) > limit) {
                return { field: activeAdapter().activeTextbox(), message: 'Use at most ' + limit + ' characters for the body.' };
            }
            return null;
        }
        function canSubmit(report) {
            if (form._rbSubmitting || form._rbComposing || form.hasAttribute('data-composer-dialog')
                || (form._rbSuggestions && form._rbSuggestions.isOpen())) { return false; }
            var issue = problem();
            if (report && issue) {
                if (status) { status.textContent = issue.message; }
                if (issue.field) {
                    // A field in a closed panel can't take the focus.
                    var closed = issue.field.closest('details:not([open])');
                    if (closed) { closed.open = true; }
                    issue.field.focus();
                }
            }
            return !issue;
        }
        function update() { send.disabled = !!form._rbSubmitting || !!problem(); }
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
        listenWithCleanup(form, form, 'input', update);
        listenWithCleanup(form, form, 'change', update);
        listenWithCleanup(form, form, 'rb:draft-fields-restored', update);
        form.addEventListener('submit', function (event) {
            if (event.submitter && event.submitter.getAttribute('formaction') === '/compose/switch-board') {
                ta.value = markdown();
                return;
            }
            if (!canSubmit(true)) {
                event.preventDefault();
                event.stopImmediatePropagation();
                update();
                return;
            }
            ta.value = markdown();
            form._rbSubmitting = true;
            send.disabled = true;
            form.setAttribute('aria-busy', 'true');
            form.classList.add('is-submitting');
            if (status) { status.textContent = 'Sending…'; }
            // A context-specific draft collision can still cancel this event.
            queueMicrotask(function () {
                if (event.defaultPrevented) {
                    form._rbSubmitting = false;
                    form.removeAttribute('aria-busy');
                    form.classList.remove('is-submitting');
                    if (status) { status.textContent = ''; }
                    update();
                }
            });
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
        form._rbSubmitController = { attach: attach, restore: restoreSubmitState, canSubmit: canSubmit };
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
    // A Messages conversation's composer is the same bottom dock, and so is the
    // box on the New message page; they have no minimize control, so only the
    // empty/filled rows above apply to them.
    var DOCK_SELECTOR = '.reply-composer, .dm-composer, .dm-letter';
    var dockPointerWatch = false;

    // New message asks who it is for in the same form, above its box. Those
    // fields are not the dock: using them neither opens the box nor keeps an
    // empty one open.
    function inDock(form, node) {
        return form.contains(node) && !node.closest('[data-dm-picker], [data-dm-group-title]');
    }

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
        var pressedDock = null, tapSettles = 0;
        function collapseOutside(target, origin) {
            // Only wireExpansion stamps data-composer-dock, so it alone names a dock.
            var open = document.querySelectorAll('.is-expanded[data-composer-dock="1"]');
            for (var i = 0; i < open.length; i++) {
                var form = open[i];
                if (form === origin || inDock(form, target)) { continue; }
                if (form._rbExpansion) { form._rbExpansion.collapseIfEmpty(); }
            }
        }
        document.addEventListener('pointerdown', function (event) {
            window.clearTimeout(tapSettles);
            dockPointerActive = true;
            // Focusing the resting editor can expand it under the pointer before release.
            pressedDock = event.target.closest('[data-composer-dock]');
            if (pressedDock && !inDock(pressedDock, event.target)) { pressedDock = null; }
        }, true);
        document.addEventListener('click', function (event) {
            window.clearTimeout(tapSettles);
            dockPointerActive = false;
            collapseOutside(event.target, event.detail ? pressedDock : null);
            pressedDock = null;
        }, true);
        function releasePointer(event) {
            var origin = pressedDock;
            if (event.type === 'pointercancel') { pressedDock = null; }
            function settle() {
                dockPointerActive = false;
                collapseOutside(event.target, origin);
            }
            // A finger's click comes after the finger has lifted, in a task of
            // its own. Folding before it would put something else under the tap,
            // so the click settles the dock; this is for a tap that brings none.
            if (event.type === 'pointerup' && (event.pointerType === 'touch' || event.pointerType === 'pen')) {
                tapSettles = window.setTimeout(settle, 400);
                return;
            }
            // A drag or cancelled gesture may produce no click. Let a real
            // click cancel this fallback too, or a second outside check can
            // fold the empty reply just reopened by Back to topic.
            tapSettles = window.setTimeout(settle, 0);
        }
        document.addEventListener('pointerup', releasePointer, true);
        document.addEventListener('pointercancel', releasePointer, true);
    }

    function wireReplyPresentation(form, engage) {
        var stage = form.closest('[data-reply-stage], [data-post-edit-disclosure]');
        var disclosure = stage && stage.querySelector('[data-reply-expand-disclosure], .writing-edit-view');
        if (!disclosure) { return; }
        var toggle = disclosure.querySelector('summary');
        var scrollPositions = [];
        var inertSiblings = [];
        var header = document.querySelector('body > .forum-bar');
        var headerWasInert = header && header.inert;
        // A computer keeps the header in use over the page. A phone, and a window
        // too low to pin it, lay the page over the header too.
        var covered = window.matchMedia('(max-width: 860px), (max-height: 480px)');
        var fromEditor = false;
        var mark = null;
        var opened = false;
        var captured = false;
        function adapter() { return form._rbComposerAdapter || form._rbComposerFallbackAdapter; }
        function textbox() {
            var editor = adapter();
            return editor && editor.activeTextbox ? editor.activeTextbox() : form.elements.body;
        }
        function capture() {
            if (disclosure.open) { return; }
            captured = true;
            fromEditor = textbox() === document.activeElement || textbox().contains(document.activeElement);
            var editor = adapter();
            mark = editor && editor.rememberSelection();
            if (stage.hasAttribute('data-reply-stage')) {
                stage.parentElement.style.setProperty('--reply-inline-size', stage.offsetHeight + 'px');
            }
            scrollPositions = [];
            for (var node = stage.parentElement; node; node = node.parentElement) {
                if (node === document.scrollingElement || /auto|scroll/.test(getComputedStyle(node).overflowY)) {
                    scrollPositions.push({ node: node, top: node.scrollTop, left: node.scrollLeft });
                }
            }
        }
        function restorePage() {
            if (header) { header.inert = headerWasInert; }
            inertSiblings.forEach(function (node) { node.inert = false; });
            inertSiblings = [];
            scrollPositions.forEach(function (position) {
                position.node.scrollTo({ top: position.top, left: position.left, behavior: 'instant' });
            });
        }
        // A smaller inline editor can inherit the full page's scroll offset.
        // Keep the insertion point visible by scrolling only the editor.
        function revealInlineCaret() {
            if (opened || !stage.isConnected || form._rbComposerDestroyed) { return; }
            var field = textbox();
            if (!field || field !== document.activeElement || field.scrollHeight <= field.clientHeight) { return; }
            var plain = field.tagName === 'TEXTAREA';
            if (plain ? field.selectionStart !== field.selectionEnd : !window.getSelection()?.isCollapsed) { return; }
            var caret = plain ? textareaCaret(field) : adapter()?.selectionCoords?.();
            if (!caret) { return; }
            var box = field.getBoundingClientRect();
            if (caret.bottom > box.bottom) { field.scrollTop += caret.bottom - box.bottom + 4; }
            else if (caret.top < box.top) { field.scrollTop -= box.top - caret.top + 4; }
        }
        listenWithCleanup(form, toggle, 'pointerdown', capture);
        listenWithCleanup(form, toggle, 'click', function () { if (!captured) { capture(); } });
        listenWithCleanup(form, toggle, 'keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') { capture(); }
        });
        listenWithCleanup(form, disclosure, 'toggle', function () {
            if (form._rbComposerDestroyed || disclosure.open === opened) { return; }
            opened = disclosure.open;
            captured = false;
            if (opened) {
                engage(false);
                // The expanded writing view occupies the visible page. Exclude
                // only siblings on its ancestor chain, preserving existing inertness.
                for (var branch = stage; branch && branch !== document.body; branch = branch.parentElement) {
                    Array.from(branch.parentElement.children).forEach(function (node) {
                        if (node !== branch && node !== header && !node.inert && !/^(SCRIPT|LINK|STYLE)$/.test(node.tagName)) {
                            node.inert = true;
                            inertSiblings.push(node);
                        }
                    });
                }
                if (header) { header.inert = headerWasInert || covered.matches; }
                if (fromEditor && mark && adapter().restoreSelection) { adapter().restoreSelection(mark); }
                else { toggle.focus({ preventScroll: true }); }
            } else {
                restorePage();
                if (fromEditor) { textbox().focus({ preventScroll: true }); }
                else { toggle.focus({ preventScroll: true }); }
                restorePage();
                requestAnimationFrame(function () {
                    if (opened || !stage.isConnected) { return; }
                    restorePage();
                    // The dock takes its final height after the page is back in place.
                    if (fromEditor && window.matchMedia('(width > 860px)').matches) { requestAnimationFrame(revealInlineCaret); }
                });
            }
        });
        listenWithCleanup(form, covered, 'change', function () {
            if (opened && header) { header.inert = headerWasInert || covered.matches; }
        });
        if (stage.hasAttribute('data-post-edit-disclosure')) {
            listenWithCleanup(form, stage, 'toggle', function () {
                if (!stage.open) { disclosure.open = false; }
            });
        }
        addCleanup(form, function () { if (opened) { restorePage(); } });
    }

    // Each action and field has one owner throughout the writing session.
    // Move the controls between the slots of a computer, a phone and a form in
    // the page, keeping the editor, selection, native form and draft controller
    // mounted in place.
    function wireWritingLayout(form) {
        if (!form.classList.contains('writing-form')) { return; }
        var find = function (selector) { return form.querySelector(selector); };
        var stage = form.closest('[data-reply-stage]');
        var expand = stage ? stage.querySelector('[data-reply-expand-disclosure]') : find('.writing-edit-view');
        var phone = window.matchMedia('(max-width: 860px)');
        var narrow = window.matchMedia('(max-width: 360px)');
        var topic = form.dataset.composerContext === 'new_thread';
        var bar = find('.composer-toolbar');
        var formatSlot = find('[data-composer-format-slot]');
        var start = find('.composer-actions-start');
        var end = find('.composer-actions-end');
        var tools = find('[data-composer-actions-start-slot]');
        var source = find('[data-composer-mode-slot]');
        var minimize = find('[data-composer-minimize]');
        var preview = find('.composer-preview-toggle');
        var aside = find('.composer-format-aside');
        var line = find('.writing-context-line');
        var who = find('[data-writing-who]');
        var headerSubmit = find('[data-writing-header-submit]');
        var identity = find('.writing-identity');
        var send = find('.composer-send');
        var cancel = find('.composer-cancel');
        var cue = find('[data-composer-send-cue]');
        var draft = find('[data-composer-draft-slot]');
        var discard = find('[data-composer-discard-slot]');
        var meta = find('.composer-meta-row');
        var details = find('[data-compose-details]');
        var formatMenu = find('.composer-tool-panel[aria-label="Format"]');
        var reference = find('.writing-reference');
        // The stylesheet reserves space only when a second column is readable.
        // Crossing that boundary must not rebuild the editor or move its caret.
        var beside = false;
        function placeReference(reset) {
            if (!reference || !stage) { return; }
            var column = form.dataset.writingLayout === 'page' && !!getComputedStyle(stage).getPropertyValue('--writing-beside');
            if (!reset && column === beside) { return; }
            beside = column;
            if (!column && reference.open && reference.contains(document.activeElement)) {
                reference.querySelector('summary').focus({ preventScroll: true });
            }
            reference.open = column;
        }
        var actions = find('.composer-actions-bar');
        var statusLine = find('[data-writing-status]');
        var counter = find('[data-composer-counter-slot]');
        var after = find('[data-composer-after-box]');
        var tags = details && details.querySelector('[data-composer-tags]');
        var unsaved = find('[data-edit-lifetime-notice]');
        var detailsAnchor = placeOf(details);
        var tagsAnchor = placeOf(tags);
        var afterAnchor = placeOf(after);
        var unsavedAnchor = placeOf(unsaved);
        // Where the server put a part that only some arrangements move.
        function placeOf(node) {
            var place = node && document.createComment('');
            if (node) { node.before(place); }
            return place;
        }
        function move(node, parent, before) {
            if (node && parent && node.parentNode !== parent) { parent.insertBefore(node, before || null); }
        }
        // Within one parent only the order changes. A part that is in its place
        // is left there: moving it would take the focus from a button inside.
        function precede(node, next) {
            if (node.nextElementSibling !== next) { next.before(node); }
        }
        function inside(node, parent) { return node && node.parentNode === parent ? node : null; }
        function layout() {
            var dedicated = topic || !!(expand && expand.open);
            var widePage = dedicated && !phone.matches;
            var phonePage = dedicated && phone.matches;
            form.dataset.writingLayout = dedicated ? 'page' : 'inline';
            placeReference(true);
            if (details) {
                move(details, line, who);
                // A phone keeps the tags in the board's panel. On a computer they
                // are a line of the page, after the title.
                if (tags) { move(tags, phone.matches ? tagsAnchor.parentNode : form, (phone.matches ? tagsAnchor : detailsAnchor).nextSibling); }
                // Keep the prefill marker for draft reconciliation, but only open
                // the phone disclosure for a prefill usable on the selected board.
                var boardSelect = details.querySelector('[data-compose-board-select]');
                var usablePrefill = !!find('[data-compose-prefilled-tag]') &&
                    (!boardSelect || boardSelect.selectedOptions[0]?.dataset.boardTagsEnabled === '1');
                details.open = !phone.matches || !!details.querySelector('[aria-invalid="true"], .field-error') ||
                    !!details.querySelector('option:checked[value=""]') || usablePrefill;
            }
            move(identity, phone.matches || dedicated ? who : find('[data-writing-footer-identity]'));
            move(minimize, phone.matches ? line : aside, phone.matches ? find('.writing-inline-label') : null);
            // What the page does ends the line of its name. Elsewhere it ends the form.
            var acts = widePage ? headerSubmit : end;
            move(send, dedicated ? headerSubmit : end);
            move(cancel, acts, inside(send, acts));
            move(preview, widePage ? headerSubmit : find('[data-composer-actions-end-slot]'), widePage ? headerSubmit.firstChild : null);
            move(tools, widePage ? formatSlot : start, widePage ? aside : null);
            move(bar, phonePage ? start : formatSlot, phonePage ? start.firstChild : formatSlot.firstChild);
            if (widePage) { precede(bar, tools); }
            // The tools are the last line of a phone's page. What comes and goes
            // stands above them, so nothing that appears there moves them.
            if (dedicated) { precede(statusLine, actions); precede(after, statusLine); }
            else { precede(actions, statusLine); move(after, afterAnchor.parentNode, afterAnchor.nextSibling); }
            var status = dedicated ? statusLine : meta;
            // On a phone Source is one of the Format menu's rows, so it never
            // keeps a line of the form to itself.
            var compactMenu = narrow.matches && formatMenu;
            var sourceMenu = phone.matches && formatMenu;
            move(source, sourceMenu || (widePage ? aside : status), widePage ? aside.firstChild : null);
            if (unsaved) { move(unsaved, widePage ? statusLine : unsavedAnchor.parentNode, widePage ? statusLine.firstChild : unsavedAnchor.nextSibling); }
            move(draft, status);
            move(discard, compactMenu || status);
            move(counter, status, phonePage && compactMenu ? null : inside(discard, status));
            move(cue, widePage ? statusLine : meta, inside(counter, widePage ? statusLine : meta));
            form._rbPreviewController?.settle();
        }
        layout();
        // A rejected tag set is the one composer error without an input of its
        // own. If native autofocus did not land elsewhere in the form, put focus
        // on its now-visible correction after opening the phone disclosure.
        if (details && details.open && !form.contains(document.activeElement)) {
            var tagError = find('#err-tag_ids');
            if (tagError) { tagError.focus({ preventScroll: true }); }
        }
        listenWithCleanup(form, phone, 'change', layout);
        listenWithCleanup(form, narrow, 'change', layout);
        if (expand) { listenWithCleanup(form, expand, 'toggle', layout); }
        if (formatMenu) {
            listenWithCleanup(form, formatMenu, 'click', function (event) {
                if (event.target.closest('.wysiwyg-source-toggle, .composer-discard')) {
                    var toggle = formatMenu.previousElementSibling;
                    if (toggle.getAttribute('aria-expanded') === 'true') { toggle.click(); }
                }
            });
        }
        if (reference) {
            if (window.ResizeObserver) {
                var referenceSize = new ResizeObserver(function () { placeReference(false); });
                referenceSize.observe(reference);
                referenceSize.observe(stage);
                addCleanup(form, function () { referenceSize.disconnect(); });
            }
            listenWithCleanup(form, window, 'resize', function () { placeReference(false); });
            var back = reference.querySelector('[data-writing-return]');
            back.hidden = false;
            listenWithCleanup(form, back, 'click', function () { expand.open = false; });
        }
        if (identity && identity.tagName === 'DETAILS') {
            listenWithCleanup(form, identity, 'change', function (event) {
                if (identity.open && event.isTrusted && event.target.matches('[name="is_anonymous"]')) {
                    identity.open = false;
                    identity.querySelector('summary').focus({ preventScroll: true });
                }
            });
            closeLikeMenu(identity, function () { return true; });
        }
        // A phone's page lays these two over the text as well. A computer keeps
        // the board in its line, and the topic beside the reply where it has room.
        if (details) { closeLikeMenu(details, function () { return phone.matches; }, unanswered); }
        if (reference) { closeLikeMenu(reference, function () { return !beside; }); }
        // A refused choice counts until it is changed. The search field's own
        // change event says nothing about the choice.
        var refused = !!details && !!details.querySelector('[aria-invalid="true"], .field-error');
        if (refused) {
            listenWithCleanup(form, details, 'change', function (event) {
                if (event.target.matches('select, [type="checkbox"]')) { refused = false; }
            });
        }
        /** Topic details still says what Create topic waits for: a board, or fewer tags. */
        function unanswered() {
            return refused || !!details.querySelector('option:checked[value=""]')
                || details.querySelectorAll('[data-tag-checkboxes] input:checked:not(:disabled)').length > 5;
        }
        // A press outside leaves a panel open while it is needed. Its own line and
        // Escape are the member's choice and always close it.
        function closeLikeMenu(panel, applies, needed) {
            // A tag taken away inside the panel has left the page by now, so the
            // press is judged by the way it came.
            listenWithCleanup(form, document, 'click', function (event) {
                if (panel.open && applies() && !event.composedPath().includes(panel) && !(needed && needed())) { panel.open = false; }
            });
            listenWithCleanup(form, panel, 'keydown', function (event) {
                if (event.key === 'Escape' && panel.open && applies()) {
                    event.stopPropagation();
                    panel.open = false;
                    panel.querySelector('summary').focus();
                }
            });
        }
        if (expand && !stage) { wireReplyPresentation(form, function () {}); }
        var fold = find('.writing-quote-toggle');
        if (fold) { wireQuoteDisclosure(form, fold); }
    }

    function wireQuoteDisclosure(form, button) {
        var small = window.matchMedia('(max-width: 360px)');
        var current = null;
        var attribution = '';
        function show(open) {
            button.setAttribute('aria-expanded', String(open));
            form.toggleAttribute('data-writing-fold-quote', !open);
        }
        function sync() {
            var quote = form.querySelector('.wysiwyg-composer:not([hidden]) .ProseMirror > blockquote:first-child');
            var link = quote && quote.querySelector('p:first-child > a:only-child');
            var eligible = small.matches && !form._rbComposerAdapter.isSourceMode() && link
                && /^\/posts\/\d+$/.test(link.getAttribute('href')) && quote.nextElementSibling;
            button.hidden = !eligible;
            if (!eligible) { current = null; attribution = ''; show(true); return; }
            var label = link.textContent.replace(/^Quoted from /, 'Quote from ');
            current = quote;
            if (attribution !== link.getAttribute('href')) {
                attribution = link.getAttribute('href');
                show(quote.contains(window.getSelection().anchorNode));
            }
            if (button.querySelector('span').textContent !== label) { button.querySelector('span').textContent = label; }
        }
        var observer = new MutationObserver(sync);
        observer.observe(form.querySelector('.composer-input-wrap'), { childList: true, characterData: true, subtree: true });
        addCleanup(form, function () { observer.disconnect(); });
        listenWithCleanup(form, small, 'change', sync);
        listenWithCleanup(form, form, 'retroboards:composer-modechange', sync);
        listenWithCleanup(form, button, 'mousedown', function (event) {
            if (event.button === 0 && form.querySelector('.ProseMirror:focus')) { event.preventDefault(); }
        });
        listenWithCleanup(form, button, 'click', function () { show(button.getAttribute('aria-expanded') !== 'true'); });
        listenWithCleanup(form, document, 'selectionchange', function () {
            if (current && current.contains(window.getSelection().anchorNode)) { show(true); }
        });
        sync();
    }

    function wireExpansion(form) {
        if (!form.matches || !form.matches(DOCK_SELECTOR)) { return; }
        var minimize = shellPart(form, '[data-composer-minimize]');
        // CSS already supplies the compact geometry and native focus fallback.
        // This stamp hands expansion to the controller, so explicit minimize
        // can fold even a non-empty draft without the fallback reopening it.
        form.setAttribute('data-composer-dock', '1');
        // Minimize shows wherever the dock does: a long draft covers a wide
        // window's topic as surely as a phone's (thread-view audit U4).
        if (minimize) { minimize.hidden = false; }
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

        wireReplyPresentation(form, expand);

        var foldedByMember = false;
        function minimizeDock() {
            foldedByMember = true;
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
            if (Array.prototype.some.call(form.querySelectorAll('.field-error, [aria-invalid="true"]'), function (el) { return inDock(form, el); })) { return; }
            if (form.closest('[data-reply-stage]')?.querySelector('[data-reply-expand-disclosure][open]')) { return; }
            if (isExpanded() && composerIsEmpty(form)) { form.classList.remove('is-expanded'); }
        }

        var tappedPrompt = false;
        listenWithCleanup(form, form, 'pointerdown', function (event) {
            tappedPrompt = !isExpanded() && !event.target.closest('button, a, input, select, summary');
        });
        listenWithCleanup(form, form, 'focusin', function (event) {
            if (!inDock(form, event.target)) { return; }
            foldedByMember = false;
            expand(false);
        });
        listenWithCleanup(form, form, 'input', function (event) {
            if (!inDock(form, event.target)) { return; }
            // A delayed canonical sync belongs to the editor that was just
            // minimized. Only a new writing interaction should reopen it.
            if (!foldedByMember || event.isTrusted || form.contains(document.activeElement)) { expand(false); }
        });
        listenWithCleanup(form, form, 'click', function (event) {
            var prompt = tappedPrompt;
            tappedPrompt = false;
            var emptyChrome = event.target.matches('.composer-box, .composer-format-slot, .composer-input-wrap');
            if (isExpanded() && !prompt && !emptyChrome) { return; }
            // Two controls must never read as "open the dock": the send button
            // submits the draft already in it, and the minimize button has just
            // folded it — this listener runs after the button's own handler, so
            // without the guard a minimize click would immediately reopen.
            if (!event.target.closest) { return; }
            if (event.target.closest('.composer-send, [data-composer-minimize]') || !inDock(form, event.target)) { return; }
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
                if (inDock(form, document.activeElement) || dockPointerActive) { return; }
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
        if (!composerIsEmpty(form) || inDock(form, document.activeElement)) { expand(false); }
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
        // [data-tag-checkboxes] stays the only tag state: every control below
        // changes a native box and redraws from the boxes. The tag limit never
        // disables a native box; boardChanged() alone owns that.
        var search = document.createElement('input');
        var list = document.createElement('div');
        var chips = document.createElement('div');
        var limit = document.createElement('p');
        var empty = document.createElement('p');
        var wrap = document.createElement('div');
        var picker = native.parentElement;
        var hint = picker.querySelector('.composer-tags-hint');
        var board = form.querySelector('[data-compose-board-select]');
        var summary = form.querySelector('[data-compose-details-tags]');
        var active = -1;
        var matches = [];
        var quiet = false;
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
        // Touching or scrolling the list moves focus inside the picker, so the
        // focusout check below keeps it open.
        list.tabIndex = -1;
        chips.className = 'composer-tag-chips';
        limit.className = 'composer-tag-limit';
        limit.id = listId + '-count';
        limit.setAttribute('role', 'status');
        limit.setAttribute('aria-live', 'polite');
        var describedBy = [limit.id];
        var tagError = picker.querySelector('#err-tag_ids');
        if (tagError) {
            describedBy.push(tagError.id);
            search.setAttribute('aria-invalid', 'true');
        }
        search.setAttribute('aria-describedby', describedBy.join(' '));
        empty.className = 'composer-tag-empty';
        empty.setAttribute('role', 'status');
        empty.hidden = true;
        wrap.className = 'composer-tag-search';
        wrap.append(actionIcon('search'), search, list, empty);
        function choice(box) { return box.closest('label'); }
        function label(box) { return choice(box).querySelector('strong').textContent; }
        function text(box) { return choice(box).textContent.replace(/\s+/g, ' ').trim(); }
        function primary(box) { return choice(box).dataset.tagKind === 'primary'; }
        function dot() {
            var span = document.createElement('span');
            span.className = 'primary-tag-dot';
            span.setAttribute('aria-hidden', 'true');
            return span;
        }
        function tone(node, box) {
            node.dataset.tagKind = 'primary';
            node.dataset.tagTone = choice(box).dataset.tagTone || 'neutral';
        }
        function selected() { return boxes.filter(function (box) { return box.checked && !box.disabled; }); }
        function change(box, checked) {
            box.checked = checked;
            box.dispatchEvent(new Event('change', { bubbles: true }));
        }
        // The first eight Primary choices, built once and updated in place, so a
        // quick-pick keeps keyboard focus while Space or Enter toggles it.
        var quick = boxes.filter(primary).slice(0, 8).map(function (box) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'composer-tag-quickpick';
            tone(button, box);
            button.append(dot(), document.createTextNode(label(box)));
            listenWithCleanup(form, button, 'click', function () { change(box, !box.checked); });
            return { box: box, button: button };
        });
        var controls = [chips, limit, wrap];
        if (quick.length) {
            var picks = document.createElement('div');
            picks.className = 'composer-tag-quickpicks';
            picks.setAttribute('role', 'group');
            picks.setAttribute('aria-label', 'Primary tags');
            quick.forEach(function (pick) { picks.appendChild(pick.button); });
            controls.unshift(picks);
        }
        native.before.apply(native, controls);
        native.hidden = true;
        if (hint) { hint.hidden = true; }
        function open(show) {
            list.hidden = !show;
            search.setAttribute('aria-expanded', String(show));
            if (!show) { active = -1; search.removeAttribute('aria-activedescendant'); }
        }
        function close() { open(false); empty.hidden = true; }
        function match(box, query) {
            var row = choice(box);
            var small = row.querySelector('small');
            var fields = [row.dataset.tagName || label(box), row.dataset.tagSlug || '', small ? small.textContent : ''];
            if (fields.some(function (field) { return field.toLowerCase().includes(query); })) { return { box: box, alias: '' }; }
            if (query === '') { return null; }
            var alias = (row.dataset.tagAliases || '').split(/\s+/).filter(Boolean).find(function (slug) { return slug.toLowerCase().includes(query); });
            return alias ? { box: box, alias: alias } : null;
        }
        // Three parts: a computer's page draws only the one in the middle, at the
        // end of the tags' line, and reads out the whole sentence.
        function countText(count) {
            if (count === 0) { return ['Optional · choose ', 'up to 5', ' tags.']; }
            if (count < 5) { return ['', count + ' of 5', ' tags selected.']; }
            if (count === 5) { return ['', '5 of 5 tags selected — remove a tag to choose another.', '']; }
            return ['', count + ' of 5 tags selected — remove ' + (count - 5) + ' to create this topic.', ''];
        }
        function render(show) {
            var enabled = !search.disabled;
            var chosen = selected();
            var full = chosen.length >= 5;
            quick.forEach(function (pick) {
                var on = pick.box.checked && !pick.box.disabled;
                pick.button.setAttribute('aria-pressed', String(on));
                pick.button.disabled = !enabled || (!on && full);
            });
            chips.replaceChildren();
            chosen.forEach(function (box) {
                var chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'chip';
                chip.dataset.box = String(boxes.indexOf(box));
                chip.toggleAttribute('data-repeats-pick', quick.some(function (pick) { return pick.box === box; }));
                if (primary(box)) { tone(chip, box); chip.appendChild(dot()); }
                chip.appendChild(document.createTextNode(label(box)));
                chip.appendChild(actionIcon('x'));
                chip.setAttribute('aria-label', 'Remove ' + label(box));
                chips.appendChild(chip);
            });
            limit.replaceChildren.apply(limit, countText(chosen.length).map(function (words, i) {
                var part = document.createElement('span');
                part.className = i === 1 ? 'composer-tag-count' : 'composer-tag-count-words';
                part.textContent = words;
                return part;
            }));
            limit.classList.toggle('is-full', full);
            if (summary) {
                summary.textContent = !enabled ? '' : ' · ' + (chosen.length === 0 ? 'Add tags' : chosen.length + (chosen.length === 1 ? ' tag' : ' tags'));
            }
            var raw = search.value.trim();
            var query = raw.toLowerCase();
            var allMatches = boxes.filter(function (box) { return !box.disabled; })
                .map(function (box) { return match(box, query); })
                .filter(Boolean);
            matches = allMatches.filter(function (found) { return !found.box.checked; });
            active = -1;
            search.removeAttribute('aria-activedescendant');
            list.replaceChildren();
            matches.forEach(function (found, i) {
                var option = document.createElement('div');
                option.id = listId + '-' + i;
                option.dataset.index = String(i);
                option.setAttribute('role', 'option');
                option.className = 'composer-tag-option';
                if (primary(found.box)) { tone(option, found.box); option.appendChild(dot()); }
                option.appendChild(document.createTextNode(text(found.box) + (found.alias ? ' (matches “' + found.alias + '”)' : '')));
                if (full) { option.setAttribute('aria-disabled', 'true'); }
                list.appendChild(option);
            });
            var miss = show && enabled && query !== '' && matches.length === 0;
            empty.hidden = !miss;
            if (miss) {
                empty.textContent = allMatches.length
                    ? 'All matching tags are already selected.'
                    : 'No existing tag matches “' + raw + '”. Tags are curated by staff — try another search or continue without another tag.';
            }
            open(show && enabled && matches.length > 0);
        }
        function choose(i) {
            var found = matches[i];
            if (!found || selected().length >= 5) { return; }
            search.value = '';
            change(found.box, true);
            search.focus();
            render(false);
        }
        function boardChanged() {
            var enabled = !board || board.selectedOptions[0]?.dataset.boardTagsEnabled === '1';
            boxes.forEach(function (box) { box.disabled = !enabled; });
            search.disabled = !enabled;
            render(false);
        }
        listenWithCleanup(form, search, 'input', function () { render(true); });
        listenWithCleanup(form, search, 'focus', function () { if (!quiet) { render(true); } });
        listenWithCleanup(form, search, 'keydown', function (event) {
            if (event.key === 'Enter') { event.preventDefault(); if (!list.hidden) { choose(active < 0 ? 0 : active); } return; }
            if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !matches.length) { return; }
            event.preventDefault();
            open(true);
            active = event.key === 'ArrowDown' ? (active + 1) % matches.length : (active <= 0 ? matches.length - 1 : active - 1);
            Array.from(list.children).forEach(function (option, i) { option.setAttribute('aria-selected', String(i === active)); });
            search.setAttribute('aria-activedescendant', list.children[active].id);
            list.children[active].scrollIntoView({ block: 'nearest' });
        });
        // Escape closes from anywhere in the picker, including the focused list,
        // and returns focus to the search box without reopening the list.
        listenWithCleanup(form, picker, 'keydown', function (event) {
            if (!inside(event.target) || event.key !== 'Escape' || (list.hidden && empty.hidden)) { return; }
            event.preventDefault();
            event.stopPropagation();
            close();
            if (document.activeElement !== search) { quiet = true; search.focus(); quiet = false; }
        });
        // The quick-picks and chips count as inside the picker. Closing the list
        // on a press there would shrink a page the arrow keys had scrolled, so
        // the chip would move before the click landed.
        // WebKit does not focus a pressed button, so focus leaves the search box
        // for nothing; a press that started inside the picker keeps it open
        // until the pointer is released.
        var pressing = false;
        function inside(node) {
            return !!node && controls.some(function (control) { return control.contains(node); });
        }
        listenWithCleanup(form, picker, 'focusout', function (event) {
            if (inside(event.target) && !pressing && !inside(event.relatedTarget)) { close(); }
        });
        listenWithCleanup(form, document, 'pointerdown', function (event) {
            pressing = inside(event.target);
            if (!pressing) { close(); }
        });
        listenWithCleanup(form, document, 'pointerup', function () { pressing = false; });
        listenWithCleanup(form, document, 'pointercancel', function () { pressing = false; });
        // A mouse press on an option keeps focus in the search box.
        listenWithCleanup(form, list, 'mousedown', function (event) {
            if (event.target.closest('[role="option"]')) { event.preventDefault(); }
        });
        listenWithCleanup(form, list, 'click', function (event) {
            var option = event.target.closest('[role="option"]');
            if (option && option.getAttribute('aria-disabled') !== 'true') { choose(Number(option.dataset.index)); }
        });
        listenWithCleanup(form, chips, 'click', function (event) {
            var chip = event.target.closest('button[data-box]');
            if (!chip) { return; }
            change(boxes[Number(chip.dataset.box)], false);
            search.focus();
        });
        listenWithCleanup(form, native, 'change', function () { render(false); });
        if (board) {
            listenWithCleanup(form, board, 'change', boardChanged);
            listenWithCleanup(form, board, 'input', boardChanged);
        }
        listenWithCleanup(form, form, 'rb:draft-fields-restored', boardChanged);
        boardChanged();
    }
    var tagPickerCount = 0;

    function enhance(form, prefs, destination) {
        var ta = form.querySelector('.composer-input');
        if (!ta || form._rbLeaving) { return; }
        if (!ta.hasAttribute('data-rb-enhanced') && !form._rbPendingDraftFields) {
            form._rbEarlyDraftEdits = {};
            if (form.dataset.composeNamedBoard && draftsEnabled() && !form.hasAttribute('data-no-draft')) {
                // The plain form appears after one second even on a slow
                // connection. Compare against the server values, not a snapshot
                // taken when this script eventually arrived.
                if (ta.value !== ta.defaultValue) { form._rbEditedBeforeEnhance = true; }
                if (form.elements.title.value !== form.elements.title.defaultValue) { form._rbEarlyDraftEdits.title = true; }
                var selected = form.elements.board_id.selectedOptions[0];
                if (selected && !selected.defaultSelected) { form._rbEarlyDraftEdits.board_id = true; }
                form.querySelectorAll('[name="is_anonymous"], [name="tag_ids[]"]').forEach(function (box) {
                    if (box.checked !== box.defaultChecked) { form._rbEarlyDraftEdits[draftName(box)] = true; }
                });
            }
            form._rbInitialDraft = draftSnapshot(form, ta.value);
            if (draftsEnabled() && !form.hasAttribute('data-no-draft')) { setDraftAssurance(form, 'checking'); }
            // Native input is already live while the optional editor downloads.
            // Gate a known off-board device copy even before enhancement is ready.
            if (form.hasAttribute('data-compose-fixed-board') && draftsEnabled()) {
                var localGateCopy = readLocalDraft(draftKeyFor(draftUser(), draftContext(form)));
                if (localGateCopy && localGateCopy.fields.board_id !== form.dataset.composeFixedBoard || form.dataset.crossBoardBlocked === '1') {
                    lockDraftForm(form, true);
                }
            }
            form._rbPendingDraftFields = function (event) {
                if (form._rbApplyingDraft) { return; }
                if (event.target === ta) { form._rbEditedBeforeEnhance = true; }
                if (draftFieldNames.indexOf(draftName(event.target)) !== -1) { form._rbEarlyDraftEdits[draftName(event.target)] = true; }
            };
            form.addEventListener('input', form._rbPendingDraftFields);
            form.addEventListener('change', form._rbPendingDraftFields);
        }
        // Check before the optional import and again when it settles. Another
        // tab can save in between. History and hydration use this same copy.
        var namedRecords;
        if (!ta.hasAttribute('data-rb-enhanced') && form.dataset.composeNamedBoard && draftsEnabled() && !form.hasAttribute('data-no-draft')) {
            if (form._rbLookingUpBoard) { return; }
            migrateAnonDrafts(draftUser());
            namedRecords = storedDraft(draftKeyFor(draftUser(), draftContext(form)));
            var local = decodeLocalDraft(namedRecords);
            var other = draftForOtherBoard(form, local);
            var nativeGate = form.closest('[data-compose-draft-gate]');
            var dirty = form._rbEditedBeforeEnhance || Object.keys(form._rbEarlyDraftEdits).length;
            if (other && !nativeGate && !dirty && other !== destination?.id && unlistedDraftBoard(form, other)) {
                form._rbLookingUpBoard = true;
                lockDraftForm(form, true);
                lookupDraftBoard(form, other).then(function (name) {
                    form._rbLookingUpBoard = false;
                    lockDraftForm(form, false);
                    if (!form._rbComposerDestroyed) { enhance(form, prefs, {id:other, available:name !== null}); }
                });
                return;
            }
            // A device copy already moved here may predate its account autosave.
            // With only a native notice, leave the gate closed until loadAccount
            // can check the exact write against a discard or posting receipt.
            var movedHere = local && local.fields.board_id === form.dataset.composeNamedBoard;
            var unavailable = other && other === destination?.id && !destination.available;
            if ((nativeGate && !movedHere && (local || dirty)) || (other && (dirty || !unavailable))) {
                if (!dirty) { askOnOwnForm(form); return; }
                form._rbReviewDeviceBoard = true;
                lockDraftForm(form, true);
            } else if (form._rbReviewDeviceBoard) {
                delete form._rbReviewDeviceBoard;
                lockDraftForm(form, false);
            }
            if (nativeGate && movedHere) {
                nativeGate.disabled = false;
                form.closest('[data-compose]').querySelector('[data-compose-cross-board-draft]').hidden = true;
                delete form.dataset.crossBoardBlocked;
            }
        }
        // Keep the native fields usable while the optional module loads. A
        // failed import resolves to null and enhances the textarea instead.
        if (document.body.getAttribute('data-wysiwyg-composer') === '1'
            && !form.hasAttribute('data-no-wysiwyg') && !wysiwygResolved) {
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
            var saved = namedRecords ? decodeLocalDraft(namedRecords) : readLocalDraft(draftKeyFor(draftUser(), context));
            // Back may restore an older native textarea before the lazy editor
            // loads. Initialize from the matching unconfirmed submission, but
            // never replace a newer local draft or typing during the import.
            if (matchesPendingLocal(context, pending, saved) && !form.hasAttribute('data-compose-fixed-board')
                && !form._rbReviewDeviceBoard && !form._rbEditedBeforeEnhance) {
                ta.value = saved.body;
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
        wireSuggestions(form, adapter);
        buildEmojiPicker(form, adapter);
        wireKeys(form, adapter, prefs);
        wireSubmitState(form, ta, adapter);
        // A form may opt out of local draft autosave (data-no-draft). The inline
        // post-edit form does: its textarea is server-pre-filled with the current
        // body, so a saved draft is never restored into it (the !ta.value guard
        // fails) and there is no Drafts-page resume target — autosaving would only
        // leave a misleading, unrecoverable draft that the next load discards.
        if (draftsEnabled() && !form.hasAttribute('data-no-draft')) { wireDrafts(form, adapter, namedRecords); }
        wireUploads(form, adapter);
        wireWritingLayout(form);
        // Last: emptiness is read through the active adapter, so the dock must
        // be wired after the WYSIWYG upgrade and the draft restore have settled.
        wireExpansion(form);
        // Lazy rich-editor imports can finish after the initial pageshow event.
        if (form._rbSubmitController) { form._rbSubmitController.restore(); }
    }

    // "Skip to reply" (thread-view audit U6) is a fragment link to the reply
    // box's textarea, which a browser focuses without help. Once the dock is
    // enhanced it opens the dock and focuses whichever editor is in use, as a
    // click on the resting dock does.
    document.addEventListener('click', function (event) {
        var link = event.target && event.target.closest ? event.target.closest('a[data-skip-to-reply]') : null;
        if (!link) { return; }
        var target = document.getElementById((link.getAttribute('href') || '').replace(/^#/, ''));
        var form = target && target.closest ? target.closest('form') : null;
        if (!form || !form._rbExpansion) { return; }
        event.preventDefault();
        form._rbExpansion.expand(true);
    });

    document.addEventListener('DOMContentLoaded', function () {
        clearCompletedDraftSubmits();
        enhanceWithin(document);
        renderDraftsPage();
    });
})();

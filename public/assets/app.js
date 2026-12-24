// RetroBoards — progressive enhancement only. Every flow works without this
// file; it just adds small conveniences on top of the server-rendered HTML.
(function () {
    'use strict';

    // Signal that JS is active so CSS can enable JS-only affordances (e.g. the
    // off-canvas nav drawer) without ever trapping no-JS users behind them.
    document.documentElement.classList.add('has-js');

    // Enlarged phone text can add a primary-route line. Measure the content
    // height for the drawer and pane offsets; CSS owns an independent minimum
    // so a later reduction in text size can shrink the bar again.
    // On desktop the bar keeps one row while it fits. Where the row would run
    // past the window even after the name and search have yielded, as at 200%
    // text, the bar is marked stacked and CSS gives the primary routes their
    // own row, as on a phone (ADR 0071). Each check lays the single row out
    // first, so the bar returns to one row when the text shrinks or the window
    // widens. A desktop bar taller than the stylesheet's height sets the token
    // for the sticky offsets; the standard bar leaves the stylesheet's value.
    var memberBar = document.querySelector('.forum-bar');
    var syncBoardObserver, syncTopicsHeight, placeMemberRoutes;
    if (memberBar) {
        var compactMemberBar = window.matchMedia('(max-width: 860px)');
        var stackMemberBar = function () {
            var wasStacked = memberBar.hasAttribute('data-bar-stacked');
            if (wasStacked) { memberBar.removeAttribute('data-bar-stacked'); }
            var stacked = !compactMemberBar.matches && memberBar.scrollWidth > memberBar.clientWidth + 1;
            if (stacked) { memberBar.setAttribute('data-bar-stacked', ''); }
            if (stacked !== wasStacked && placeMemberRoutes) { placeMemberRoutes(); }
        };
        var syncMemberBarHeight = function () {
            var root = document.documentElement;
            var height = Math.ceil(memberBar.getBoundingClientRect().height) + 'px';
            var inline = root.style.getPropertyValue('--topbar-h');
            // The token sits on the root, so each write restyles the whole
            // page: it changes only when the bar's height has.
            if (inline !== height) {
                if (!compactMemberBar.matches) {
                    if (inline) { root.style.removeProperty('--topbar-h'); }
                    if (getComputedStyle(root).getPropertyValue('--topbar-h').trim() === height) { height = ''; }
                }
                if (height) { root.style.setProperty('--topbar-h', height); }
            }
            if (syncTopicsHeight) { syncTopicsHeight(); }
            if (syncBoardObserver) { syncBoardObserver(); }
        };
        var syncMemberBar = function () {
            stackMemberBar();
            syncMemberBarHeight();
        };
        syncMemberBar();
        window.addEventListener('resize', syncMemberBar);
        if (window.ResizeObserver) {
            // The bar and its parts resize when text, a count or a name
            // changes. Restacking resizes them again, so it waits for the next
            // frame instead of resizing what the observer is reporting.
            var restackFrame = 0;
            var memberBarObserver = new ResizeObserver(function () {
                syncMemberBarHeight();
                if (!restackFrame && !compactMemberBar.matches) {
                    restackFrame = window.requestAnimationFrame(function () {
                        restackFrame = 0;
                        syncMemberBar();
                    });
                }
            });
            memberBarObserver.observe(memberBar);
            Array.prototype.forEach.call(memberBar.children, function (part) { memberBarObserver.observe(part); });
        }
    }

    // On a phone the header's first row scrolls away and returns for a keyboard
    // reader (phone.css). A tap withdraws the mark, so focus that a script
    // restores after one, as when the drawer closes, does not hold the row.
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Tab') { document.documentElement.setAttribute('data-tab-used', ''); }
    }, true);
    document.addEventListener('pointerdown', function () {
        document.documentElement.removeAttribute('data-tab-used');
    }, true);

    // Older browsers still need an input handler to grow composer textareas.
    if (!window.CSS || !CSS.supports('field-sizing', 'content')) {
        document.addEventListener('input', function (event) {
            var field = event.target;
            if (!field.matches || !field.matches('textarea.composer-input:not(.is-wysiwyg-source-hidden)')) { return; }
            field.style.height = 'auto';
            field.style.height = field.scrollHeight + 'px';
        });
    }

    // Chips and picker buttons share one CSRF-protected form. The clicked
    // submitter carries the post's action and the only emoji to send.
    var reactionTipSequence = 0;
    function reactionButtons(post, emoji) {
        return Array.prototype.filter.call(post.querySelectorAll('button.reaction[name=emoji]'), function (button) {
            return button.value === emoji;
        });
    }
    // The page prints its reactions once, in a template (thread-view audit
    // U17); each post's picker and phone menu hold only a link to the post's
    // reaction page. Opening one copies the palette in, with the post's action
    // and the state of the post's own buttons for each reaction: pressed when
    // the reader has it, pending while a toggle for it is on its way.
    var reactionPalette = document.querySelector('template[data-reaction-palette]');
    function fillReactionPalette(container) {
        if (!reactionPalette || !container || container.hasAttribute('data-reaction-filled')) { return; }
        var post = container.closest('article.post');
        var postId = container.getAttribute('data-reaction-post');
        if (!post || !postId) { return; }
        var palette = reactionPalette.content.cloneNode(true);
        Array.prototype.forEach.call(palette.querySelectorAll('button.reaction'), function (button) {
            button.setAttribute('formaction', '/posts/' + postId + '/react');
            var source = reactionButtons(post, button.value)[0];
            if (!source) { return; }
            var on = source.getAttribute('aria-pressed') === 'true';
            button.classList.toggle('reaction-on', on);
            button.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (source.hasAttribute('data-reaction-pending')) {
                button.setAttribute('data-reaction-pending', '');
                button.setAttribute('aria-disabled', 'true');
            }
        });
        container.textContent = '';
        container.appendChild(palette);
        container.setAttribute('data-reaction-filled', '');
    }
    function reactionPaletteFor(disclosure) {
        if (!disclosure || !disclosure.matches) { return null; }
        if (disclosure.matches('[data-reaction-picker]')) { return disclosure.querySelector('.reaction-menu[data-reaction-post]'); }
        if (disclosure.matches('[data-post-menu]')) { return disclosure.querySelector('.post-menu-reactions[data-reaction-post]'); }
        return null;
    }
    if (reactionPalette) {
        // A click, Enter or Space on the summary fills before the browser
        // opens the disclosure, so focus and the first paint find the
        // reactions; a disclosure opened any other way fills on its toggle.
        document.addEventListener('click', function (event) {
            var summary = event.target && event.target.closest && event.target.closest('summary');
            if (summary && summary.parentElement && !summary.parentElement.open) {
                fillReactionPalette(reactionPaletteFor(summary.parentElement));
            }
        }, true);
        document.addEventListener('toggle', function (event) {
            if (event.target.open) { fillReactionPalette(reactionPaletteFor(event.target)); }
        }, true);
    }
    function reactionNames(reactors, mine, count) {
        var names = (Array.isArray(reactors) ? reactors : []).map(function (name) { return '@' + name; });
        if (mine) { names.unshift('You'); }
        names = names.slice(0, Math.max(0, Math.min(6, count)));
        if (!names.length) { return ''; }
        var others = Math.max(0, count - names.length);
        if (others) { return names.join(', ') + ' and ' + others + (others === 1 ? ' other' : ' others'); }
        var last = names.pop();
        return names.length ? names.join(', ') + ' and ' + last : last;
    }
    function positionReactionTip(btn) {
        var tip = btn.querySelector('.reaction-tip');
        if (!tip) { return; }
        // Hidden tips have no box (and cannot widen the document). Measure only
        // while positioning, before the hovered/focused tip is painted.
        tip.classList.add('is-measuring');
        var box = btn.getBoundingClientRect();
        var width = tip.getBoundingClientRect().width;
        var left = box.left + box.width / 2 - width / 2;
        var rightEdge = document.documentElement.clientWidth - 16;
        var shift = Math.max(16 - left, Math.min(0, rightEdge - left - width));
        tip.style.setProperty('--reaction-tip-shift', shift + 'px');
        tip.classList.remove('is-measuring');
    }
    ['pointerover', 'focusin'].forEach(function (eventName) {
        document.addEventListener(eventName, function (e) {
            var btn = e.target.closest && e.target.closest('button.reaction[data-label]');
            if (btn) { positionReactionTip(btn); }
        });
    });
    window.addEventListener('resize', function () {
        document.querySelectorAll('button.reaction:is(:hover, :focus-visible)[data-label]').forEach(positionReactionTip);
    });
    function updateReactionTip(btn, reactors, on, count, postId) {
        var label = btn.getAttribute('data-label') || '';
        var copy = reactionNames(reactors, on, count);
        var tip = btn.querySelector('.reaction-tip');
        if (!copy) {
            if (tip) { tip.remove(); }
            btn.removeAttribute('aria-describedby');
            btn.title = on ? 'Remove your ' + label : label;
            return;
        }
        if (!tip) {
            tip = document.createElement('span');
            tip.className = 'reaction-tip';
            do { tip.id = 'reaction-tip-' + postId + '-added-' + reactionTipSequence++; }
            while (document.getElementById(tip.id));
            tip.setAttribute('aria-hidden', 'true');
            var heading = document.createElement('span');
            heading.className = 'reaction-tip-label';
            heading.textContent = label;
            tip.appendChild(heading);
            tip.appendChild(document.createElement('span'));
            btn.appendChild(tip);
        }
        tip.lastElementChild.textContent = copy;
        btn.setAttribute('aria-describedby', tip.id);
        btn.removeAttribute('title');
        positionReactionTip(btn);
    }
    // A stalled response must not leave every copy of the chip locked; use the
    // Inbox preview's bound. The toggle may still commit, so offer Reload.
    var REACTION_TIMEOUT_MS = 15000;
    var reactionAnnounceTimer = null;
    function announceReaction(message) {
        var announcer = document.querySelector('[data-reaction-announcer]');
        if (!announcer) { return; }
        // The region exists before any failure. Clear it first so an identical
        // second failure is still a change a screen reader announces.
        window.clearTimeout(reactionAnnounceTimer);
        announcer.textContent = '';
        if (message) {
            reactionAnnounceTimer = window.setTimeout(function () { announcer.textContent = message; }, 50);
        }
    }
    function reactionFailure(tray, error) {
        var status = document.createElement('span');
        status.className = 'muted reaction-status';
        if (error) { status.textContent = error; }
        else {
            status.appendChild(document.createTextNode('Could not confirm the reaction. '));
            var reload = document.createElement('a');
            // A failed reply/edit may be rendered at a POST-only URL. Use the
            // thread's GET destination, without a fragment that would only scroll.
            reload.href = tray.getAttribute('data-reaction-return');
            reload.textContent = 'Reload to check its state.';
            status.appendChild(reload);
        }
        tray.appendChild(status);
        announceReaction(status.textContent);
    }
    function reactionResponse(response) {
        // A definite refusal has not toggled anything. Keep its server reason,
        // including kernel-rendered HTML for authorization/CSRF/not-found errors.
        if (!response.ok && response.status >= 400 && response.status < 500) {
            if ((response.headers.get('Content-Type') || '').includes('application/json')) {
                return response.json();
            }
            return response.text().then(function (html) {
                var page = new DOMParser().parseFromString(html, 'text/html');
                var message = page.querySelector('.error-card > p, body > p');
                return { ok: false, error: message && message.textContent.trim()
                    || 'The reaction was refused (HTTP ' + response.status + ').' };
            });
        }
        if (!response.ok) { throw new Error('Reaction response uncertain'); }
        return response.json();
    }
    document.addEventListener('submit', function (e) {
        var form = e.target;
        var initiatingButton = e.submitter;
        if (form.id !== 'thread-reactions' || !initiatingButton || !window.fetch || !window.FormData) { return; }
        var post = initiatingButton.closest('article.post');
        var tray = post && post.querySelector('.reactions');
        if (!post || !tray) { return; }
        var emoji = initiatingButton.value;
        var related = reactionButtons(post, emoji);
        var pending = related.some(function (candidate) { return candidate.hasAttribute('data-reaction-pending'); });
        if (pending) { e.preventDefault(); return; }
        e.preventDefault();
        var status = tray.querySelector('.reaction-status');
        if (status) { status.remove(); }
        announceReaction('');
        var restoreReactionFocus = document.activeElement === initiatingButton;
        function reactionFocusMoved(event) {
            if (event.target !== initiatingButton) { restoreReactionFocus = false; }
        }
        function canRestoreReactionFocus() {
            return restoreReactionFocus && document.hasFocus()
                && (document.activeElement === document.body || document.activeElement === initiatingButton);
        }
        document.addEventListener('focusin', reactionFocusMoved);
        var pickerFocus = null;
        // Keep the focused chip in the focus order while blocking duplicate
        // submits in every picker copy. Native disabled drops focus to body.
        related.forEach(function (candidate) {
            candidate.setAttribute('data-reaction-pending', '');
            candidate.setAttribute('aria-disabled', 'true');
        });
        var body = new FormData(form);
        body.append('emoji', emoji);
        body.append('format', 'json');
        var request = window.AbortController ? new window.AbortController() : null;
        var deadline = null;
        // Racing the deadline also releases the lock where fetch cannot abort.
        var stalled = new Promise(function (resolve, reject) {
            deadline = window.setTimeout(function () {
                if (request) { request.abort(); }
                reject(new Error('Reaction response timed out'));
            }, REACTION_TIMEOUT_MS);
        });
        var options = {
            method: 'POST',
            body: body,
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'same-origin'
        };
        if (request) { options.signal = request.signal; }
        Promise.race([fetch(initiatingButton.formAction, options).then(reactionResponse), stalled]).then(function (data) {
            if (!data || !data.ok) { reactionFailure(tray, data && data.error); return; }
            var n = Number((data.counts && data.counts[emoji]) || 0);
            var on = data.state === 'added';
            var chip = related.filter(function (candidate) { return candidate.parentNode === tray; })[0];
            var existing = !!chip;
            if (n === 0) {
                if (chip) {
                    var focused = canRestoreReactionFocus() && chip === initiatingButton;
                    chip.remove();
                    if (focused) {
                        var add = post.querySelector('.reaction-add');
                        var menu = post.querySelector(add && window.getComputedStyle(add).display !== 'none'
                            ? '.reaction-add > summary' : '.post-menu > summary');
                        if (menu) { menu.focus({ preventScroll: true }); }
                    }
                }
            } else {
                if (!chip) {
                    chip = initiatingButton.cloneNode(true);
                    chip.removeAttribute('data-reaction-pending');
                    // A picker labels every option; a chip the server draws
                    // speaks the name of a built-in reaction without showing it.
                    var cloneName = chip.querySelector('.reaction-name');
                    if (cloneName && chip.querySelector('.reaction-mark:not(.reaction-mark-compact)')) {
                        cloneName.classList.add('sr-only');
                    }
                    var countCell = document.createElement('span');
                    countCell.className = 'reaction-n';
                    var countValue = document.createElement('span');
                    countValue.className = 'reaction-n-val';
                    countCell.appendChild(countValue);
                    chip.appendChild(countCell);
                    tray.appendChild(chip);
                }
                var btn = chip;
                btn.removeAttribute('aria-disabled');
                btn.classList.toggle('reaction-on', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
                var val = btn.querySelector('.reaction-n-val');
                var old = Number(val.textContent);
                val.classList.remove('is-up', 'is-down', 'is-bump');
                val.textContent = n;
                if (existing && n !== old) {
                    void val.offsetWidth;
                    val.classList.add(n > old ? 'is-up' : 'is-down');
                }
                updateReactionTip(btn, data.reactors, on, n, tray.getAttribute('data-post'));
            }
            reactionButtons(post, emoji).forEach(function (btn) {
                btn.classList.toggle('reaction-on', on);
                btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            // The same words the page says beside the post without JavaScript
            // (thread-view audit U7).
            announceReaction(on ? 'Reaction added.' : 'Reaction removed.');
            var postMenu = initiatingButton.closest('[data-post-menu]');
            if (postMenu) { closePostMenu(postMenu, canRestoreReactionFocus()); }
            // The desktop picker closes after a pick and hands focus to the chip
            // it changed, or to Add a reaction when that chip is gone (D4).
            var picker = initiatingButton.closest('[data-reaction-picker]');
            if (picker) {
                var focusFollows = picker.contains(document.activeElement) || document.activeElement === document.body;
                picker.open = false;
                if (focusFollows) {
                    var chipButton = chip && chip.isConnected ? chip : null;
                    pickerFocus = chipButton || picker.querySelector(':scope > summary');
                }
            }
        }).catch(function () {
            // A lost response may follow a committed toggle. Reposting here
            // could undo it, so let the reader reload to confirm the state.
            reactionFailure(tray);
        }).then(function () {
            window.clearTimeout(deadline);
            // Asked again, not `related`: a picker filled while this was on its
            // way copied the pending state and is released here too.
            reactionButtons(post, emoji).forEach(function (candidate) {
                candidate.removeAttribute('data-reaction-pending');
                candidate.removeAttribute('aria-disabled');
            });
            document.removeEventListener('focusin', reactionFocusMoved);
            if (pickerFocus) {
                pickerFocus.focus({ preventScroll: true });
                var landed = pickerFocus.getBoundingClientRect();
                if (landed.top < 0 || landed.bottom > window.innerHeight) { pickerFocus.scrollIntoView({ block: 'nearest' }); }
            } else if (initiatingButton.isConnected && canRestoreReactionFocus()) { initiatingButton.focus({ preventScroll: true }); }
        });
    });

    // The topic head's Star flips where it stands (thread-view audit U1). It is
    // the same form post with an explicit desired state, so when the answer is
    // lost or refused the form is submitted natively instead: repeating it
    // cannot undo a star, and a refusal shows the server's own page.
    var topicHeadAnnounceTimer = null;
    function announceTopicHead(root, message) {
        var status = root && root.querySelector('[data-thread-head-status]');
        if (!status) { return; }
        // Clear first, so the same message twice is still a change to announce.
        window.clearTimeout(topicHeadAnnounceTimer);
        status.textContent = '';
        topicHeadAnnounceTimer = window.setTimeout(function () { status.textContent = message; }, 50);
    }
    function showTopicStar(form, starred) {
        var button = form.querySelector('button[type="submit"]');
        var other = form.querySelector('template[data-star-alt]');
        if (starred !== (button.getAttribute('aria-pressed') === 'true')) {
            // Outline and filled are different drawings (ADR 0060); the
            // template holds whichever one is not showing.
            var shown = button.querySelector('svg');
            var next = other.content.querySelector('svg');
            if (shown && next) {
                button.replaceChild(next, shown);
                other.content.appendChild(shown);
            }
        }
        button.setAttribute('aria-pressed', starred ? 'true' : 'false');
        button.classList.toggle('star-on', starred);
        var label = button.querySelector('span');
        if (label) { label.textContent = starred ? 'Starred' : 'Star'; }
        form.elements.starred.value = starred ? '0' : '1';
    }
    document.addEventListener('submit', function (event) {
        var form = event.target;
        if (!form.matches || !form.matches('form[data-star-in-place]')) { return; }
        var button = form.querySelector('button[type="submit"]');
        if (!window.fetch || !window.FormData || !button || !form.elements.starred
            || !form.querySelector('template[data-star-alt]')) { return; }
        event.preventDefault();
        if (button.getAttribute('aria-disabled') === 'true') { return; }
        // aria-disabled keeps the focused button in the focus order while the
        // request is out; native disabled would drop focus to the body.
        button.setAttribute('aria-disabled', 'true');
        var root = form.closest('[data-thread-study]');
        var request = window.AbortController ? new window.AbortController() : null;
        var deadline = null;
        var stalled = new Promise(function (resolve, reject) {
            deadline = window.setTimeout(function () {
                if (request) { request.abort(); }
                reject(new Error('Star response timed out'));
            }, REACTION_TIMEOUT_MS);
        });
        var options = {
            method: 'POST',
            body: new FormData(form),
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
            credentials: 'same-origin'
        };
        if (request) { options.signal = request.signal; }
        Promise.race([fetch(form.action, options).then(function (response) {
            if (!response.ok) { throw new Error('Star response refused'); }
            return response.json();
        }), stalled]).then(function (data) {
            if (!data || !data.ok) { throw new Error('Star response refused'); }
            window.clearTimeout(deadline);
            var starred = !!data.starred;
            showTopicStar(form, starred);
            // A message left beside the head by an earlier action no longer
            // describes the page, as it would not after a navigation.
            var stale = root && root.querySelector('.thread-head > [data-thread-feedback]');
            if (stale) { stale.remove(); }
            announceTopicHead(root, starred ? 'Topic starred.' : 'Star removed.');
            button.removeAttribute('aria-disabled');
        }).catch(function () {
            window.clearTimeout(deadline);
            form.submit();
        });
    });

    /**
     * Shared short-poll lifecycle for the bell and the presence roster
     * (DECISIONS §2: short-polling, no WebSockets).
     *
     * Both pollers used to be a bare setInterval that ran forever: a tab left
     * open in a background window kept asking for data nobody could see, and a
     * route that had started 404ing — because an operator rolled the feature
     * back mid-session — was asked again every interval until the tab closed.
     *
     *   · Pauses on visibilitychange and fetches once immediately on return, so
     *     a resumed tab is correct at once rather than up to a minute stale.
     *   · Backs off exponentially on failure, and resets on the next success.
     *   · 404 stops it permanently. It is the one status that means "gone" and
     *     not "later" — the feature is off, and no amount of waiting fixes it.
     */
    function shortPoll(url, interval, apply, options) {
        if (!window.fetch) { return; }
        var timer = null, backoff = 0, stopped = false, busy = false, resume = false, nextDelay = interval, retryAt = 0;
        function untilRetry() { return Math.max(0, retryAt - Date.now()); }
        function retryDelay(response) {
            var header = parseInt(response.headers.get('Retry-After') || '', 10);
            if (Number.isFinite(header) && header > 0) { return Math.min(header * 1000, 15 * 60000); }
            return response.json().then(function (body) {
                var fromBody = body && Number(body.retry_after);
                if (Number.isFinite(fromBody) && fromBody > 0) { return Math.min(fromBody * 1000, 15 * 60000); }
                return 0;
            }, function () { return 0; });
        }
        function clear() {
            if (timer !== null) { window.clearTimeout(timer); timer = null; }
        }
        function schedule(delay) {
            if (!stopped && !document.hidden && timer === null) { timer = window.setTimeout(run, delay); }
        }
        function run() {
            clear();
            if (stopped || document.hidden) { return; }
            if (busy) { resume = true; return; }
            busy = true;
            nextDelay = interval;
            var init = options ? options() : {};
            init.credentials = 'same-origin';
            init.headers = Object.assign({ 'X-Requested-With': 'XMLHttpRequest' }, init.headers || {});
            fetch(typeof url === 'function' ? url() : url, init).then(function (r) {
                if (r.status === 404) { stopped = true; return null; }
                if (r.status === 429) {
                    return Promise.resolve(retryDelay(r)).then(function (wait) {
                        if (wait > 0) { backoff = wait; retryAt = Date.now() + wait; }
                        else { backoff = backoff === 0 ? interval : Math.min(backoff * 2, 15 * 60000); }
                        return null;
                    });
                }
                if (!r.ok) { throw new Error('poll failed'); }
                return r.json();
            }).then(function (data) {
                if (data) { backoff = 0; retryAt = 0; }
                if (!stopped && !document.hidden && data) {
                    var verdict = apply(data);
                    if (verdict === false) { stopped = true; }
                    else if (typeof verdict === 'number' && verdict >= 0) { nextDelay = verdict; }
                }
            }).catch(function () {
                backoff = backoff === 0 ? interval : Math.min(backoff * 2, 15 * 60000);
            }).finally(function () {
                busy = false;
                var delay = backoff > 0 ? backoff : nextDelay;
                // Visibility changes during an in-flight request must also obey 429.
                if (resume) { resume = false; schedule(untilRetry()); }
                else { schedule(delay); }
            });
        }
        document.addEventListener('visibilitychange', function () {
            clear();
            if (document.hidden) { return; }
            var wait = untilRetry();
            if (wait > 0) { schedule(wait); } else { run(); }
        });
        run();
    }

    // A count's words live on its link (data-count-name), as the bell's do: the
    // link reads "Messages, 3 unread conversations" and the digits stay
    // aria-hidden. With nothing to count the link is named by its label alone.
    function nameCountedLink(node, noun, count) {
        var link = node.closest ? node.closest('[data-count-name]') : null;
        if (!link) { return; }
        if (count > 0) {
            link.setAttribute('aria-label', link.getAttribute('data-count-name') + ', ' + count + ' unread ' + noun + (count === 1 ? '' : 's'));
        } else {
            link.removeAttribute('aria-label');
        }
    }

    function updateDmCount(value) {
        var count = Math.max(0, Number(value) || 0);
        document.querySelectorAll('[data-dm-unread-count]').forEach(function (node) {
            node.textContent = count > 99 ? '99+' : String(count);
            node.hidden = count === 0;
            nameCountedLink(node, 'conversation', count);
        });
    }

    // Notification bell. The bell is a plain link without JS, so this only decorates.
    var bell = document.querySelector('[data-bell]');
    if (bell) {
        shortPoll('/notifications/bell?format=json', 60000, function (data) {
            if (typeof data.dm_unread === 'number') { updateDmCount(data.dm_unread); }
            var unread = Math.max(0, Number(data.unread) || 0);
            document.querySelectorAll('[data-notification-count]').forEach(function (node) {
                node.textContent = unread > 99 ? '99+' : String(unread);
                node.hidden = unread === 0;
            });
            document.querySelectorAll('[data-notification-link], [data-notification-heading]').forEach(function (node) {
                node.setAttribute('aria-label', unread === 0 ? 'Notifications' : 'Notifications, ' + unread + ' unread');
            });
        });
    }

    // Presence roster (P2-11, ADR 0031). The server owns the whole visibility
    // ladder — feature flag, banned, show_presence, profile_visibility, the
    // window, blocks both ways — so the client only renders what it is handed.
    //
    // Two rules this used to break. It rendered TWENTY rows where the server
    // rendered six, so the rail silently reflowed from 264px to 595px about a
    // second after load; the cap is now the server's own, read off the element.
    // And it replaced the list's innerHTML wholesale every cycle inside an
    // aria-live region, so a screen reader re-read the entire roster once a
    // minute whether or not anything had changed; rows now carry a signature and
    // an unchanged row is left alone, with a short summary as the only live text.
    var presence = document.querySelector('[data-presence]');
    if (presence) {
        var pList = presence.querySelector('[data-presence-list]');
        var pCount = presence.querySelector('[data-presence-count]');
        var pSummary = presence.querySelector('[data-presence-summary]');
        var pEmpty = presence.querySelector('[data-presence-empty]');
        var pMore = presence.querySelector('[data-presence-more]');
        // The side menu says the same in one line on a phone (ADR 0077).
        var pWords = document.querySelector('[data-presence-words]');
        var pFaces = document.querySelector('[data-presence-faces]');
        var pLimit = parseInt(presence.getAttribute('data-presence-limit'), 10) || 5;

        function presenceRow(u) {
            var state = u.state === 'away' ? 'away' : 'online';
            var name = u.display_name || u.username;

            var li = document.createElement('li');
            li.className = 'presence-row';
            li.setAttribute('data-presence-row', u.username);
            li.setAttribute(
                'data-presence-sig',
                u.username + ':' + state + ':' + (u.is_staff ? 's' : '-') + ':' + (u.is_self ? 'y' : '-')
            );

            var a = document.createElement('a');
            a.className = 'presence-person';
            a.href = '/u/' + encodeURIComponent(u.username);
            a.setAttribute('data-presence-state', state);
            if (u.is_self) { a.setAttribute('data-presence-self', '1'); }

            var dot = document.createElement('span');
            dot.setAttribute('aria-hidden', 'true');
            // Mirror presence_person.php: with the reader's "Show avatars" off
            // the dot stands alone, exactly as the server drew the row.
            var lead = dot;
            if (presence.getAttribute('data-presence-avatars') === '0') {
                dot.className = 'presence-dot presence-dot-bare' + (state === 'away' ? ' is-away' : '');
            } else {
                dot.className = 'presence-dot' + (state === 'away' ? ' is-away' : '');
                var mono;
                if (typeof u.avatar_path === 'string' && u.avatar_path !== '') {
                    // An uploaded avatar, drawn as partials/monogram.php draws it.
                    mono = document.createElement('img');
                    mono.className = 'monogram avatar-img';
                    mono.src = u.avatar_path;
                    mono.alt = '';
                    mono.loading = 'lazy';
                    mono.decoding = 'async';
                } else {
                    mono = document.createElement('span');
                    // monogram_class()/monogram_initials() are server-side; the poll
                    // cannot reproduce the palette hash, so a refreshed row uses the
                    // neutral variant rather than guessing at a different colour.
                    mono.className = 'monogram';
                    // Mirror Str::initials(): up to two initials, splitting on the same
                    // separators, one CODE POINT each (Array.from, so an astral first
                    // character is not sliced into half a surrogate pair). The palette
                    // class is a server-side md5 hash and genuinely cannot be reproduced
                    // here, so a row rebuilt by the poll is the neutral variant — that
                    // half is a recorded deferral; the initials had no such excuse.
                    mono.textContent = (function (raw) {
                        var parts = raw.trim().split(/[\s_\-.]+/);
                        var letters = [];
                        for (var p = 0; p < parts.length && letters.length < 2; p++) {
                            var first = Array.from(parts[p])[0];
                            if (first) { letters.push(first); }
                        }
                        return letters.length ? letters.join('').toUpperCase() : '?';
                    })(name);
                }
                mono.setAttribute('aria-hidden', 'true');
                var wrap = document.createElement('span');
                wrap.className = 'avatar-wrap';
                wrap.appendChild(mono);
                wrap.appendChild(dot);
                lead = wrap;
            }

            var id = document.createElement('span');
            id.className = 'presence-person-id';
            var nameEl = document.createElement('span');
            nameEl.className = 'presence-name';
            // Mirror partials/presence_person.php: the name sits in its own
            // span so a long name truncates while the You/Staff tags stay whole.
            var nameText = document.createElement('span');
            nameText.className = 'presence-name-text';
            nameText.textContent = name;
            nameEl.appendChild(nameText);
            if (u.is_self) {
                var you = document.createElement('span');
                you.className = 'presence-you';
                you.textContent = 'You';
                nameEl.appendChild(you);
            }
            if (u.is_staff) {
                var staff = document.createElement('span');
                staff.className = 'presence-staff';
                staff.textContent = 'Staff';
                nameEl.appendChild(staff);
            }
            var sub = document.createElement('span');
            sub.className = 'presence-sub';
            sub.textContent = '@' + u.username + ' · ' + (state === 'away' ? 'Away' : 'Here now');
            id.appendChild(nameEl);
            id.appendChild(sub);

            a.appendChild(lead);
            a.appendChild(id);
            li.appendChild(a);
            return li;
        }

        shortPoll('/presence?format=json', 60000, function (data) {
            if (!pList) { return; }
            var members = (data.online || []).slice(0, pLimit);
            var here = typeof data.here === 'number' ? data.here : (data.count || 0);
            var total = typeof data.total === 'number' ? data.total : members.length;
            var suffix = data.capped ? '+' : '';

            // Reconcile by signature: an unchanged row keeps its node, so the
            // server-rendered monogram palette survives and nothing reflows.
            // Object.create(null) because "constructor", "toString" and
            // "valueOf" are all legal usernames.
            var existing = Object.create(null);
            var i;
            var rows = pList.querySelectorAll('[data-presence-row]');
            for (i = 0; i < rows.length; i++) {
                existing[rows[i].getAttribute('data-presence-row')] = rows[i];
            }
            var wanted = [];
            for (i = 0; i < members.length; i++) {
                var m = members[i];
                var sig = m.username + ':' + (m.state === 'away' ? 'away' : 'online')
                    + ':' + (m.is_staff ? 's' : '-') + ':' + (m.is_self ? 'y' : '-');
                var node = existing[m.username];
                if (node && node.getAttribute('data-presence-sig') === sig) {
                    delete existing[m.username];
                } else {
                    // The superseded node has to leave the DOM, not just the map.
                    // The removal loop below only visits what is still in
                    // `existing`, and insertBefore puts the fresh node BESIDE the
                    // stale one rather than replacing it — so merely deleting the
                    // map entry left both in the list, and the rail grew by one
                    // row per changed member per poll, forever.
                    if (node) { node.remove(); delete existing[m.username]; }
                    node = presenceRow(m);
                }
                wanted.push(node);
            }
            for (var gone in existing) { existing[gone].remove(); }
            for (i = 0; i < wanted.length; i++) {
                if (pList.children[i] !== wanted[i]) {
                    pList.insertBefore(wanted[i], pList.children[i] || null);
                }
            }
            // Belt and braces: nothing should be left past the wanted list, and
            // an unbounded list is the one failure mode worth spending three
            // lines to make structurally impossible.
            // A second, independent guard against the same failure: nothing may
            // survive past the wanted list. Either this or the node.remove()
            // above is sufficient on its own (verified by reverting each), and
            // both are kept deliberately — an unbounded, compounding list is the
            // one failure mode here worth making structurally impossible.
            while (pList.children.length > wanted.length) {
                pList.removeChild(pList.lastChild);
            }

            if (pCount) { pCount.textContent = here + suffix; }
            if (pSummary) {
                pSummary.textContent = here + ' member' + (here === 1 ? '' : 's') + ' here now'
                    + (total > here ? ', ' + (total - here) + ' away' : '') + '.';
            }
            if (pEmpty) { pEmpty.hidden = total !== 0; }
            if (pMore) {
                var more = Math.max(0, total - members.length);
                pMore.textContent = more > 0 ? '+' + more + ' more' : '';
                pMore.hidden = more === 0;
            }
            if (pWords) { pWords.textContent = (here === 0 ? 'No one' : here + suffix) + ' online'; }
            if (pFaces) {
                // The pictures the rows above already have, so their colors stay.
                pFaces.textContent = '';
                pList.querySelectorAll('[data-presence-state="online"] .monogram').forEach(function (face) {
                    pFaces.appendChild(face.cloneNode(true));
                });
            }
            // Deliberately NOT hidden when empty: this widget carries the shell's
            // only link to /users-online, and with JS off it is never hidden, so
            // hiding it here would be a progressive-enhancement divergence.
        });
    }

    // Operator branding preview (P3-07). The saved /brand.css remains the source
    // of truth; this only previews unsaved form values inside the admin card.
    var brandForm = document.querySelector('[data-brand-form]');
    var brandPreview = document.querySelector('[data-brand-preview]');
    if (brandForm && brandPreview) {
        var brandName = brandForm.querySelector('[data-brand-name]');
        var brandPrimary = brandForm.querySelector('[data-brand-primary]');
        var brandAccent = brandForm.querySelector('[data-brand-accent]');
        var brandTheme = brandForm.querySelector('[data-brand-theme]');
        var brandPreset = brandForm.querySelector('[data-brand-preset]');
        var previewName = brandPreview.querySelector('[data-brand-preview-name]');
        var previewTheme = brandPreview.querySelector('[data-brand-preview-theme]');
        var previewLogoSlot = brandPreview.querySelector('[data-brand-preview-logo-slot]');
        var contrastAck = brandForm.querySelector('[name="contrast_ack"]');
        // Per-mode overrides (ADR 0054): a mode's own field, else the shared one.
        var modeInputs = {};
        Array.prototype.forEach.call(brandForm.querySelectorAll('[data-brand-mode-colour]'), function (input) {
            modeInputs[input.getAttribute('data-brand-mode-colour')] = input;
        });
        var stateStrips = document.querySelectorAll('[data-brand-states]');
        var appliedStateTokens = [];
        var contrastChanged = brandForm.querySelector('[data-brand-contrast-changed]');
        var darkPreference = window.matchMedia('(prefers-color-scheme: dark)');
        var palettes = {};
        var savedLogos = {};
        try { palettes = JSON.parse(brandForm.getAttribute('data-brand-palettes') || '{}'); } catch (e) { /* Keep the server-rendered preview. */ }
        try { savedLogos = JSON.parse(brandPreview.getAttribute('data-brand-logos') || '{}'); } catch (e) { /* No saved logo preview. */ }
        var draftLogos = Object.assign({}, savedLogos);
        var brandAssets = [];
        var previewMaxBytes = Number(brandForm.getAttribute('data-brand-upload-max-bytes')) || 5242880;
        var updateAssetPreviews = function () {
            brandAssets.forEach(function (asset) {
                var file = asset.input.files && asset.input.files[0];
                var removing = asset.removal && asset.removal.checked;
                var source = removing ? '' : (file ? asset.draft : asset.saved);
                var status = file ? 'Selected: ' + file.name : (asset.saved ? 'Saved image' : 'No image saved.');
                if (file && file.size > previewMaxBytes) { status += ' — exceeds the size limit shown above.'; }
                if (removing) { status = file ? 'A removal and replacement are selected. Choose one before saving.' : 'Will be removed on save.'; }
                if (asset.status && asset.status.textContent !== status) { asset.status.textContent = status; }
                if (asset.clear) { asset.clear.hidden = !file; }
                if (asset.image) {
                    asset.image.hidden = !source;
                    if (source) { asset.image.src = source; }
                    else { asset.image.removeAttribute('src'); }
                }
            });
        };
        var candidateLogo = function (variant) {
            var field = variant === 'base' ? 'logo' : 'logo_' + variant;
            var removal = brandForm.querySelector('[name="remove_' + field + '"]');
            return removal && removal.checked ? '' : (draftLogos[variant] || '');
        };
        var appliedPreviewTokens = [];
        var hex = function (v) { return /^#[0-9a-fA-F]{6}$/.test((v || '').trim()); };
        var rgb = function (v) {
            v = v.replace('#', '');
            return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
        };
        var lum = function (v) {
            return rgb(v).map(function (n) {
                n = n / 255;
                return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
            }).reduce(function (sum, n, i) {
                return sum + n * [0.2126, 0.7152, 0.0722][i];
            }, 0);
        };
        var contrast = function (a, b) {
            var l1 = lum(a), l2 = lum(b), hi = Math.max(l1, l2), lo = Math.min(l1, l2);
            return (hi + 0.05) / (lo + 0.05);
        };
        var contrastToken = function (v) {
            var ink = contrast(v, '#ffffff') >= contrast(v, '#0f1218') ? '#ffffff' : '#0f1218';
            return contrast(v, ink) >= 4.5 ? ink : '#000000';
        };
        // Keep the deterministic sRGB recipes in step with BrandPalette.php.
        // Browser regressions compare every PHP/JS token, including cleared drafts.
        var mixBrandColour = function (colour, ground, weight) {
            var a = rgb(colour), b = rgb(ground);
            return '#' + a.map(function (channel, i) {
                return Math.round(channel * weight + b[i] * (1 - weight)).toString(16).padStart(2, '0');
            }).join('');
        };
        var brandActionShade = function (colour, weight) {
            var ink = contrastToken(colour);
            for (var step = Math.round(weight * 100); step <= 100; step++) {
                var shade = mixBrandColour(colour, '#000000', step / 100);
                if (contrast(shade, ink) >= 4.5) { return shade; }
            }
            return colour.toLowerCase();
        };
        var readableBrandTone = function (colour, surface) {
            var target = contrastToken(surface);
            for (var step = 0; step <= 100; step++) {
                var tone = mixBrandColour(colour, target, 1 - step / 100);
                if (contrast(tone, surface) >= 4.5) { return tone; }
            }
            return target;
        };
        var resolveBrandColours = function (base, primary, accent) {
            var resolved = Object.assign({}, base);
            var surface = resolved['--surface-raised'] || '#faf6ec';
            if (primary) {
                resolved['--accent'] = resolved['--brand'] = resolved['--brand-primary'] = primary.toLowerCase();
                resolved['--accent-contrast'] = resolved['--brand-contrast'] = contrastToken(primary);
                resolved['--brand-subtle'] = mixBrandColour(primary, surface, .14);
                resolved['--on-brand-subtle'] = readableBrandTone(primary, resolved['--brand-subtle']);
                ['hover', 'press'].forEach(function (state, i) {
                    var fill = brandActionShade(primary, i === 0 ? .82 : .68);
                    resolved['--brand-' + state] = resolved['--brand-primary-' + state] = fill;
                    resolved['--brand-' + state + '-contrast'] = resolved['--brand-primary-' + state + '-contrast'] = contrastToken(fill);
                });
                resolved['--focus-ring'] = primary.toLowerCase();
            }
            if (accent) {
                resolved['--accent-2'] = resolved['--brand-accent'] = resolved['--gold'] = resolved['--rule-gold'] = accent.toLowerCase();
                resolved['--gold-soft'] = mixBrandColour(accent, surface, .14);
                resolved['--gold-ink'] = readableBrandTone(accent, resolved['--gold-soft']);
                resolved['--brand-accent-hover'] = brandActionShade(accent, .82);
                resolved['--brand-accent-hover-contrast'] = contrastToken(resolved['--brand-accent-hover']);
            }
            resolved['--brand-accent-contrast'] = contrastToken(resolved['--accent-2']);
            return resolved;
        };
        var updateColourHelp = function (field, input, colour, mode) {
            var help = brandForm.querySelector('[data-brand-colour-help="' + field + '"]');
            if (!help || !input || !colour) { return; }
            var inherited = input.value.trim() === '';
            var description = help.querySelector('[data-brand-colour-description]');
            if (description) {
                description.textContent = (inherited ? 'Using theme default: ' : 'Theme default: ')
                    + colour + ' (' + (mode === 'dark' ? 'Dark' : 'Light') + ').'
                    + (inherited ? '' : ' Clear this field to use it.');
            }
            var swatch = help.querySelector('[data-brand-colour-swatch]');
            if (swatch) {
                swatch.style.backgroundColor = colour;
                swatch.hidden = false;
            }
        };
        var colourFor = function (role, mode) {
            var own = modeInputs['color_' + role + '_' + mode];
            if (own && hex(own.value)) { return own.value.trim(); }
            var shared = role === 'primary' ? brandPrimary : brandAccent;
            return shared && hex(shared.value) ? shared.value.trim() : '';
        };
        var updateStateStrips = function (preset) {
            appliedStateTokens.forEach(function (entry) { entry[0].style.removeProperty(entry[1]); });
            appliedStateTokens = [];
            Array.prototype.forEach.call(stateStrips, function (strip) {
                var stripMode = strip.getAttribute('data-brand-theme') === 'dark' ? 'dark' : 'light';
                strip.setAttribute('data-brand-preset', preset);
                var base = palettes[preset] && palettes[preset][stripMode];
                if (!base) { return; }
                var resolved = resolveBrandColours(base, colourFor('primary', stripMode), colourFor('accent', stripMode));
                Object.keys(resolved).forEach(function (key) {
                    if (key.indexOf('--') !== 0) { return; }
                    strip.style.setProperty(key, resolved[key]);
                    appliedStateTokens.push([strip, key]);
                });
            });
        };
        // Curated style (ADR 0054): the sample takes each override, else the
        // preset's part; with a package in this session an axis without an
        // override follows the package, as it does publicly.
        var styleFieldset = brandForm.querySelector('[data-brand-style-presets]');
        var parseJson = function (text) {
            try { return JSON.parse(text || '{}') || {}; } catch (error) { return {}; }
        };
        var stylePresets = styleFieldset ? parseJson(styleFieldset.getAttribute('data-brand-style-presets')) : {};
        var stylePackage = !!(styleFieldset && styleFieldset.hasAttribute('data-brand-package-active'));
        var styleSelects = styleFieldset ? styleFieldset.querySelectorAll('[data-brand-style]') : [];
        var styleAttributes = { rail: 'data-rail', type: 'data-type-pairing', corners: 'data-corners' };
        var updateStylePreview = function (preset) {
            var presetStyle = stylePresets[preset] || stylePresets.classic || {};
            Array.prototype.forEach.call(styleSelects, function (select) {
                var axis = select.getAttribute('data-brand-style');
                var labels = parseJson(select.getAttribute('data-brand-style-labels'));
                var presetOption = select.querySelector('[data-brand-style-preset-option]');
                if (presetOption && labels[presetStyle[axis]]) {
                    presetOption.textContent = 'Preset — ' + labels[presetStyle[axis]];
                }
                var value = select.value || (stylePackage ? '' : (presetStyle[axis] || ''));
                if (value && styleAttributes[axis]) {
                    brandPreview.setAttribute(styleAttributes[axis], value);
                } else if (styleAttributes[axis]) {
                    brandPreview.removeAttribute(styleAttributes[axis]);
                }
            });
        };
        var updateBrandPreview = function () {
            var theme = brandTheme ? brandTheme.value : 'system';
            var mode = theme === 'system' ? (darkPreference.matches ? 'dark' : 'light') : theme;
            var preset = brandPreset ? brandPreset.value : 'classic';
            var tokens = palettes[preset] && palettes[preset][mode];
            if (tokens) {
                updateColourHelp('primary', brandPrimary, tokens['--accent'], mode);
                updateColourHelp('accent', brandAccent, tokens['--accent-2'], mode);
            }
            brandPreview.setAttribute('data-brand-theme', theme);
            brandPreview.setAttribute('data-brand-preset', preset);
            updateStylePreview(preset);
            appliedPreviewTokens.forEach(function (key) { brandPreview.style.removeProperty(key); });
            appliedPreviewTokens = [];
            var primary = colourFor('primary', mode);
            var accent = colourFor('accent', mode);
            updateStateStrips(preset);
            if (tokens) {
                var resolved = resolveBrandColours(tokens, primary, accent);
                Object.keys(resolved).forEach(function (key) {
                    if (key.indexOf('--') !== 0) { return; }
                    brandPreview.style.setProperty(key, resolved[key]);
                    appliedPreviewTokens.push(key);
                });
                ['accent', 'accent-contrast', 'accent-2'].forEach(function (key) {
                    brandPreview.style.setProperty('--preview-' + key, resolved['--' + key]);
                });
                brandPreview.style.setProperty('--preview-accent-2-contrast', resolved['--brand-accent-contrast']);
            }
            if (previewName && brandName) { previewName.textContent = brandName.value || 'Community'; }
            if (previewTheme) {
                previewTheme.textContent = (brandForm.getAttribute('data-brand-package-active') === '1' ? 'Package · ' : (preset === 'retro' ? 'Retro · ' : ''))
                    + (theme === 'system' ? 'System · ' : '') + (mode === 'dark' ? 'Dark' : 'Light');
            }
            if (previewLogoSlot) {
                // Match BrandLogo::plan: each mode uses its own variant, then the
                // base logo. System follows the device, so the server's
                // <picture> becomes one image for the mode now shown.
                var logo = candidateLogo(mode) || candidateLogo('base');
                var previewLogo = previewLogoSlot.querySelector('img[data-brand-preview-logo]');
                if (!logo) {
                    previewLogoSlot.textContent = '';
                } else {
                    if (!previewLogo || previewLogoSlot.childNodes.length !== 1) {
                        previewLogoSlot.textContent = '';
                        previewLogo = document.createElement('img');
                        previewLogo.className = 'brand-preview-logo';
                        previewLogo.alt = '';
                        previewLogo.setAttribute('data-brand-preview-logo', '');
                        previewLogoSlot.appendChild(previewLogo);
                    }
                    if (previewLogo.getAttribute('src') !== logo) { previewLogo.src = logo; }
                }
            }
            updateAssetPreviews();
        };
        var onBrandChange = function (event) {
            var colourFields = [brandPrimary, brandAccent, brandTheme, brandPreset].concat(Object.keys(modeInputs).map(function (key) { return modeInputs[key]; }));
            if (contrastAck && colourFields.indexOf(event.target) !== -1) {
                contrastAck.checked = false;
                contrastAck.disabled = true;
                if (contrastChanged) { contrastChanged.hidden = false; }
            }
            updateBrandPreview();
        };
        brandForm.addEventListener('input', onBrandChange);
        brandForm.addEventListener('change', onBrandChange);
        [['logo', 'base'], ['logo_light', 'light'], ['logo_dark', 'dark'], ['favicon', null]].forEach(function (entry) {
            var input = brandForm.querySelector('[name="' + entry[0] + '"]');
            if (!input) { return; }
            var row = input.closest('[data-brand-asset]');
            var asset = {
                input: input,
                removal: brandForm.querySelector('[name="remove_' + entry[0] + '"]'),
                saved: row ? row.getAttribute('data-brand-saved-asset') || '' : savedLogos[entry[1]] || '',
                draft: '',
                image: row && row.querySelector('[data-brand-asset-image]'),
                status: row && row.querySelector('[data-brand-asset-status]'),
                clear: row && row.querySelector('[data-brand-file-clear]')
            };
            brandAssets.push(asset);
            if (asset.clear) {
                asset.clear.addEventListener('click', function () {
                    input.value = '';
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    input.focus();
                });
            }
            input.addEventListener('change', function () {
                var file = input.files && input.files[0];
                asset.draft = '';
                if (entry[1]) { draftLogos[entry[1]] = savedLogos[entry[1]] || ''; }
                updateBrandPreview();
                if (!file || file.size > previewMaxBytes || !/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { return; }
                var reader = new FileReader();
                reader.addEventListener('load', function () {
                    if (input.files && input.files[0] === file && typeof reader.result === 'string') {
                        asset.draft = reader.result;
                        if (entry[1]) { draftLogos[entry[1]] = reader.result; }
                        updateBrandPreview();
                    }
                });
                reader.readAsDataURL(file);
            });
        });
        // Suggestions are offered, never applied: "Use suggestion" fills the
        // mode's field and the preview and contrast review follow it.
        Array.prototype.forEach.call(brandForm.querySelectorAll('[data-brand-suggest]'), function (button) {
            var target = modeInputs[button.getAttribute('data-brand-suggest')];
            if (!target) { return; }
            button.hidden = false;
            button.addEventListener('click', function () {
                target.value = button.getAttribute('data-brand-suggest-value') || '';
                target.dispatchEvent(new Event('input', { bubbles: true }));
                target.focus();
            });
        });
        darkPreference.addEventListener('change', updateBrandPreview);
        updateBrandPreview();
    }

    // Site announcement banner (ADMIN §7.4): a dismissible operator notice. With
    // JS off the server-rendered banner simply stays visible; this only remembers
    // a per-version dismissal in localStorage and hides the bar on later loads.
    var announcement = document.querySelector('[data-announcement]');
    if (announcement && announcement.getAttribute('data-dismissible') === '1') {
        var annVersion = announcement.getAttribute('data-announcement-version') || '0';
        var annKey = 'rb-announcement-dismissed';
        var annDismissed = null;
        try { annDismissed = window.localStorage.getItem(annKey); } catch (e) { annDismissed = null; }
        if (annDismissed === annVersion) {
            announcement.hidden = true;
        } else {
            var annBtn = announcement.querySelector('[data-announcement-dismiss]');
            if (annBtn) {
                annBtn.addEventListener('click', function () {
                    announcement.hidden = true;
                    try { window.localStorage.setItem(annKey, annVersion); } catch (e) { /* ignore */ }
                });
            }
        }
    }

    // Announcement publishing remains a normal server-rendered POST. This small
    // decoration mirrors the design's live counter; the server renders its
    // initial value, so the count does not disappear when JavaScript is off.
    var announcementForm = document.querySelector('[data-announcement-form]');
    if (announcementForm) {
        var announcementMessage = announcementForm.querySelector('[data-announcement-message]');
        var announcementCount = announcementForm.querySelector('[data-announcement-count]');
        var updateAnnouncementForm = function () {
            if (announcementMessage && announcementCount) {
                // Array.from counts Unicode code points, matching PHP mb_strlen()
                // rather than JavaScript's UTF-16 code-unit String.length.
                announcementCount.textContent = Array.from(announcementMessage.value).length + ' / 500';
            }
        };
        if (announcementMessage) { announcementMessage.addEventListener('input', updateAnnouncementForm); }
        updateAnnouncementForm();
    }

    // The Study thread view keeps every control usable as server-rendered HTML,
    // then promotes its quiet drawer, modal, and post toolbar once JavaScript is
    // active. Initialization only reveals hooks; all behavior is delegated so
    // topics fetched into the Community Inbox do not accumulate listeners.
    function enhanceThreadViews(scope) {
        if (!scope) { return; }
        var roots = [];
        if (scope.matches && scope.matches('[data-thread-study]')) { roots.push(scope); }
        if (scope.querySelectorAll) {
            var descendants = scope.querySelectorAll('[data-thread-study]');
            for (var d = 0; d < descendants.length; d++) { roots.push(descendants[d]); }
        }
        for (var i = 0; i < roots.length; i++) {
            var root = roots[i];
            if (root.getAttribute('data-thread-enhanced') === '1') { continue; }
            var tools = root.querySelector('[data-topic-tools]');
            var openers = root.querySelectorAll('[data-topic-tools-open]');
            var errorSection = tools && tools.getAttribute('data-topic-tools-error');
            var fallbackClose = tools && tools.querySelector('[data-topic-tools-fallback-close]');
            var dismissed = fallbackClose && window.location.hash === fallbackClose.hash;
            var targetedTools = tools && (window.location.hash === '#' + tools.id || (errorSection && !dismissed));
            var previousFocus = document.activeElement;
            var nativeSection = tools && tools.contains(previousFocus) && previousFocus.closest('details[data-topic-tools-section]');
            var restructure = root.querySelector('[data-thread-restructure][open]');
            root.setAttribute('data-thread-enhanced', '1');
            if (tools && openers.length) {
                tools.hidden = true;
                for (var k = 0; k < openers.length; k++) { openers[k].hidden = false; }
                var close = tools.querySelector('[data-topic-tools-close]');
                if (close) { close.hidden = false; }
                // Adopt a native drawer opened while the bundle was loading.
                // Only consume this drawer's fragment; post deep links survive.
                if ((targetedTools || nativeSection) && !restructure) {
                    var section = nativeSection
                        ? (nativeSection.open ? nativeSection.getAttribute('data-topic-tools-section') : null)
                        : errorSection;
                    setTopicTools(root, true, section, openers[0]);
                    clearDrawerFragment(tools.id);
                    if (tools.contains(previousFocus) && visible(previousFocus)) { previousFocus.focus(); }
                } else if (previousFocus && previousFocus.matches('[data-topic-tools-fallback]')) {
                    openers[0].focus();
                }
            }
            var enhancedOnly = root.querySelectorAll('[data-post-disclosure-open], [data-post-disclosure-close], [data-post-delete-keep], [data-post-confirm-keep], [data-edit-copy-correction], [data-thread-restructure-open], [data-thread-restructure-close]');
            for (var j = 0; j < enhancedOnly.length; j++) { enhancedOnly[j].hidden = false; }
            if (restructure) {
                setThreadRestructure(root, true);
                if (restructure.contains(previousFocus) && visible(previousFocus)) { previousFocus.focus(); }
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                var copyLabels = root.querySelectorAll('[data-post-copy-label]');
                for (var l = 0; l < copyLabels.length; l++) { copyLabels[l].textContent = 'Copy link'; }
            }
            if (root.querySelector('#reply textarea[name="body"]')) {
                var quoteButtons = root.querySelectorAll('[data-quote-post]');
                for (var q = 0; q < quoteButtons.length; q++) { quoteButtons[q].hidden = false; }
            }
            var feedback = root.querySelector('[data-thread-feedback]');
            if (feedback && visible(feedback) && exposedByDetails(feedback)
                && (previousFocus === document.body || previousFocus === feedback || !visible(previousFocus))) {
                focusThreadFeedback(feedback);
            }
        }
    }

    function focusThreadFeedback(feedback) {
        feedback.focus();
        // Native fragment navigation can run after the deferred bundle and
        // reset focus. Restore it after load if another control hasn't claimed it.
        function afterNavigation() {
            window.requestAnimationFrame(function () {
                var active = document.activeElement;
                if (feedback.isConnected && active && active.contains(feedback)) { feedback.focus(); }
            });
        }
        if (document.readyState === 'complete') { afterNavigation(); }
        else { window.addEventListener('load', afterNavigation, { once: true }); }
    }

    // "Mark unread from here" answers in the topic's row of the list it returns
    // to (thread-view audit U9). The return's fragment scrolls to the row's
    // title and focuses it, which also keeps autofocus from running. Once that
    // has happened, hand the message focus where the title has it, as a topic
    // page does its own messages, without moving the scroll the title chose.
    var rowFeedback = document.querySelector(':is(.thread-row-main, .discussion-subject) > [data-thread-feedback]');
    if (rowFeedback && visible(rowFeedback)) {
        var feedbackRow = rowFeedback.closest('li');
        var claimRowFeedback = function () {
            var active = document.activeElement;
            if (!rowFeedback.isConnected) { return; }
            if (!active || active === document.body || (feedbackRow && feedbackRow.contains(active))) {
                rowFeedback.focus({ preventScroll: true });
            }
        };
        claimRowFeedback();
        if (document.readyState === 'complete') { window.requestAnimationFrame(claimRowFeedback); }
        else { window.addEventListener('load', function () { window.requestAnimationFrame(claimRowFeedback); }, { once: true }); }
    }

    // On a wide full-topic header the facepile is already in view. The same
    // roster is a native, initially closed disclosure in the phone layout.
    var participantDetails = document.querySelector('.thread-study-head details.thread-participants-rule');
    if (participantDetails) {
        var wideTopic = window.matchMedia('(min-width: 861px)');
        var sizeParticipants = function () { participantDetails.open = wideTopic.matches; };
        sizeParticipants();
        wideTopic.addEventListener('change', sizeParticipants);
    }

    var topicToolsFocus = new WeakMap();
    var restructureFocus = new WeakMap();
    var disclosureFocus = new WeakMap();
    var disclosureOpeners = new WeakMap();

    function clearDrawerFragment(id) {
        if (window.location.hash !== '#' + id) { return; }
        try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); } catch (error) { /* Native fragment remains harmless after enhancement. */ }
    }

    function visible(element) {
        return !!element && element.getClientRects().length > 0;
    }

    function exposedByDetails(element) {
        var closed = element.closest('details:not([open])');
        // A nested summary is hidden when any outer disclosure is closed.
        while (closed) {
            if (element !== closed.querySelector(':scope > summary')) { return false; }
            closed = closed.parentElement ? closed.parentElement.closest('details:not([open])') : null;
        }
        return true;
    }

    function accordTopicTools(tools, section) {
        if (!section) { return; }
        var sections = tools.querySelectorAll('details[data-topic-tools-section]');
        for (var i = 0; i < sections.length; i++) {
            sections[i].open = sections[i].getAttribute('data-topic-tools-section') === section;
        }
    }

    function setTopicTools(root, open, section, invoker) {
        if (!root) { return; }
        var tools = root.querySelector('[data-topic-tools]');
        var openers = root.querySelectorAll('[data-topic-tools-open]');
        if (!tools || !openers.length) { return; }
        if (open) {
            var alreadyOpen = document.querySelectorAll('[data-topic-tools]:not([hidden])');
            for (var i = 0; i < alreadyOpen.length; i++) {
                var otherRoot = alreadyOpen[i].closest('[data-thread-study]');
                if (otherRoot && otherRoot !== root) { setTopicTools(otherRoot, false); }
            }
            topicToolsFocus.set(root, invoker || document.activeElement);
            accordTopicTools(tools, section);
            tools.hidden = false;
            tools.setAttribute('role', 'dialog');
            tools.setAttribute('aria-modal', 'true');
            for (var oi = 0; oi < openers.length; oi++) { openers[oi].setAttribute('aria-expanded', 'true'); }
            var scrim = root.querySelector('[data-topic-tools-scrim]');
            if (scrim) { scrim.hidden = false; }
            document.body.classList.add('topic-tools-visible');
            var first = tools.querySelector('[data-topic-tools-close]');
            if (first) { first.focus(); }
        } else {
            tools.hidden = true;
            tools.removeAttribute('role');
            tools.removeAttribute('aria-modal');
            for (var ci = 0; ci < openers.length; ci++) { openers[ci].setAttribute('aria-expanded', 'false'); }
            var closeScrim = root.querySelector('[data-topic-tools-scrim]');
            if (closeScrim) { closeScrim.hidden = true; }
            if (!document.querySelector('[data-topic-tools]:not([hidden])')) { document.body.classList.remove('topic-tools-visible'); }
            var restore = topicToolsFocus.get(root);
            if (restore && document.documentElement.contains(restore)) { restore.focus(); }
            topicToolsFocus.delete(root);
        }
    }

    function setThreadRestructure(root, open) {
        if (!root) { return; }
        var details = root.querySelector('[data-thread-restructure]');
        var dialog = details ? details.querySelector('.thread-restructure-dialog') : null;
        var scrim = root.querySelector('[data-thread-restructure-scrim]');
        if (!details || !dialog) { return; }
        if (open) {
            setTopicTools(root, false);
            restructureFocus.set(root, root.querySelector('[data-topic-tools-open]') || document.activeElement);
            details.open = true;
            dialog.setAttribute('role', 'dialog');
            dialog.setAttribute('aria-modal', 'true');
            if (scrim) { scrim.hidden = false; }
            document.body.classList.add('thread-restructure-open');
            var first = dialog.querySelector('[data-thread-restructure-close], input, button, select, textarea');
            if (first) { first.focus(); }
        } else {
            details.open = false;
            dialog.removeAttribute('role');
            dialog.removeAttribute('aria-modal');
            if (scrim) { scrim.hidden = true; }
            if (!document.querySelector('[data-thread-restructure][open]')) { document.body.classList.remove('thread-restructure-open'); }
            var restore = restructureFocus.get(root);
            if (restore && document.documentElement.contains(restore)) { restore.focus(); }
            restructureFocus.delete(root);
        }
    }

    function closePostMenus(except) {
        var menus = document.querySelectorAll('[data-post-menu][open]');
        for (var i = 0; i < menus.length; i++) {
            if (menus[i] !== except) { menus[i].open = false; }
        }
    }

    function closeReactionPickers(except) {
        var pickers = document.querySelectorAll('[data-reaction-picker][open]');
        for (var i = 0; i < pickers.length; i++) {
            if (pickers[i] !== except) { pickers[i].open = false; }
        }
    }

    // A native disclosure whose panel floats over the page dismisses the way
    // the menus do: the topic head's Watch (U1) and, on a phone, what a board
    // says about itself (ADR 0077). In the page's flow it stays as it is.
    function openFloatingPanels() {
        return Array.prototype.filter.call(document.querySelectorAll('[data-thread-watch][open], [data-board-details][open]'), function (details) {
            return getComputedStyle(details.lastElementChild).position === 'absolute';
        });
    }

    function closeFloatingPanels(except) {
        openFloatingPanels().forEach(function (details) {
            if (details !== except) { details.open = false; }
        });
    }

    function closePostMenu(menu, restoreFocus) {
        if (!menu) { return; }
        menu.open = false;
        var opener = menu.querySelector(':scope > summary');
        if (restoreFocus && opener) { opener.focus({ preventScroll: true }); }
    }

    function focusPostDisclosure(disclosure, state) {
        if (!disclosure.open) { return; }
        if (state.form && state.form._rbComposerAdapter && typeof state.form._rbComposerAdapter.focus === 'function') {
            state.form._rbComposerAdapter.focus();
        } else if (state.target && document.documentElement.contains(state.target)) {
            state.target.focus();
        }
    }

    function editMarkdown(form) {
        var adapter = form._rbComposerAdapter;
        return adapter ? adapter.getMarkdown() : form.elements.body.value;
    }

    function dirtyCorrection(form) {
        return editMarkdown(form).replace(/\r\n?/g, '\n') !== form.dataset.editPublishedBody.replace(/\r\n?/g, '\n')
            || !!(form._rbUploadController && form._rbUploadController.blocksSubmit());
    }

    function updateEditNotice(event) {
        var form = event.target.closest('form[data-edit-published-body]');
        if (form) { form.toggleAttribute('data-edit-dirty', dirtyCorrection(form)); }
    }
    document.addEventListener('input', updateEditNotice);
    document.addEventListener('retroboards:uploads-change', updateEditNotice);

    function confirmEditExit(disclosure) {
        var form = disclosure && disclosure.querySelector('[data-edit-published-body]');
        if (!form || !dirtyCorrection(form)) { return false; }
        var prompt = disclosure.querySelector('[data-edit-dirty-confirm]');
        prompt.hidden = false;
        prompt.querySelector('[data-edit-keep-editing]').focus();
        return true;
    }

    function focusCorrection(form) {
        var reconcile = form.closest('[data-edit-reconcile]');
        if (reconcile) { reconcile.open = true; }
        if (form._rbComposerAdapter) { form._rbComposerAdapter.focus(); }
        else { form.elements.body.focus(); }
    }

    function copyCorrection(disclosure, button) {
        var form = disclosure.querySelector('[data-edit-published-body]');
        var text = editMarkdown(form);
        var status = button.parentElement.querySelector('[data-edit-copy-status]');
        function selectForCopy() {
            // A selected, read-only field also works on insecure origins.
            var copy = document.createElement('textarea');
            copy.readOnly = true;
            copy.setAttribute('aria-label', 'Copy my correction');
            copy.value = text;
            button.after(copy);
            copy.focus();
            copy.select();
            status.textContent = 'Use your device’s Copy command.';
            copy.addEventListener('blur', function () { copy.remove(); }, { once: true });
        }
        if (!navigator.clipboard || !navigator.clipboard.writeText) { selectForCopy(); return; }
        navigator.clipboard.writeText(text).then(function () { status.textContent = 'Correction copied.'; }, selectForCopy);
    }

    // A native navigation can destroy multiple ordinary corrections. Exempt only
    // the form whose uncancelled Save is navigating, including after history Back.
    var leavingForm = null;
    window.addEventListener('submit', function (event) {
        if (!event.defaultPrevented) { leavingForm = event.target; }
    });
    window.addEventListener('pageshow', function () { leavingForm = null; });
    window.addEventListener('beforeunload', function (event) {
        var dirty = Array.from(document.querySelectorAll('[data-edit-published-body]')).some(function (form) {
            return form !== leavingForm && dirtyCorrection(form);
        });
        var topic = document.querySelector('[data-compose] form.composer');
        if (!dirty && topic && topic !== leavingForm && topic._rbDraftController) {
            dirty = !topic._rbDraftController.canLeave();
        }
        if (dirty) {
            event.preventDefault();
            event.returnValue = '';
        }
        leavingForm = null;
    });

    function closePostDisclosure(disclosure) {
        if (!disclosure) { return; }
        disclosure.open = false;
        disclosureFocus.delete(disclosure);
        var post = disclosure.closest('[data-post]');
        var restore = disclosureOpeners.get(disclosure) || (post && post.querySelector('[data-post-menu] > summary'));
        if (restore && document.documentElement.contains(restore)) { restore.focus(); }
        disclosureOpeners.delete(disclosure);
    }

    // Quote (thread-view audit D3) puts the quoted author's own words under
    // their name: the reader's selection when it lies inside that post's body,
    // otherwise the body without the passages it quotes from others, cut at a
    // sentence or word boundary. Markdown is escaped only where Markdown would
    // read it, so the plain editor shows no stray backslashes.
    var QUOTE_EXCERPT_LIMIT = 200;
    var QUOTE_SELECTION_LIMIT = 600;
    var quoteSelection = null;

    function escapeQuoteMarkdown(text) {
        return text.replace(/[\\`*_[\]<~]/g, '\\$&');
    }

    function escapeQuoteLine(text) {
        var line = escapeQuoteMarkdown(text);
        // What Markdown reads at the start of a line: a heading, a quote, a
        // list item or a rule.
        if (/^(#{1,6}|>|[-+]|\d{1,9}[.)])(\s|$)/.test(line) || /^([-=])\1{2,}$/.test(line)) {
            line = line.replace(/^(\d{1,9})([.)])/, '$1\\$2').replace(/^([#>+=-])/, '\\$1');
        }
        return line;
    }

    function quoteParagraphs(root) {
        // A copy without the passages this post quotes from others, with each
        // block's end marked so paragraphs survive textContent.
        var copy = root.cloneNode(true);
        Array.prototype.forEach.call(copy.querySelectorAll('blockquote'), function (quoted) { quoted.remove(); });
        Array.prototype.forEach.call(copy.querySelectorAll('br'), function (lineBreak) {
            lineBreak.replaceWith(document.createTextNode(' '));
        });
        Array.prototype.forEach.call(copy.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, pre, tr, dt, dd'), function (block) {
            block.appendChild(document.createTextNode('\n\n'));
        });
        return copy.textContent.split(/\n\s*\n/).map(function (part) {
            return part.replace(/\s+/g, ' ').trim();
        }).filter(Boolean);
    }

    function quoteExcerpt(paragraphs, characterLimit) {
        var text = paragraphs.join('\n\n');
        var budget = characterLimit || QUOTE_EXCERPT_LIMIT;
        var characters = Array.from(text);
        if (characters.length <= budget) { return text; }
        var limit = characters.slice(0, budget).join('').length;
        var ellipsisLimit = characters.slice(0, budget - 1).join('').length;
        // The last sentence or paragraph that ends inside the budget, when it
        // keeps a fair share of it; otherwise the last whole word.
        var best = -1;
        var ends = /[.!?\u2026]['"\u201d\u2019)\]]*(?=\s)|\n\n/g;
        var match;
        while ((match = ends.exec(text)) !== null && match.index < limit) {
            var paragraphBreak = match[0] === '\n\n';
            var end = paragraphBreak ? match.index : match.index + match[0].length;
            if (end <= (paragraphBreak ? ellipsisLimit : limit)) { best = end; }
        }
        var cut;
        // best stays -1 without an end; slice(0, -1) would keep nearly everything.
        if (best > 0 && Array.from(text.slice(0, best)).length >= budget * 0.4) {
            cut = text.slice(0, best).trim();
            return /[.!?\u2026]['"\u201d\u2019)\]]*$/.test(cut) ? cut : cut + '\u2026';
        }
        var at = /\s/.test(text.charAt(ellipsisLimit))
            ? ellipsisLimit
            : text.slice(0, ellipsisLimit).search(/\s+\S*$/);
        if (at <= 0) { at = ellipsisLimit; }
        return text.slice(0, at).replace(/[\s,;:\u2014\u2013-]+$/, '') + '\u2026';
    }

    function quotedSelection(body) {
        var selection = window.getSelection ? window.getSelection() : null;
        if (selection && !selection.isCollapsed && selection.rangeCount) {
            var live = selection.getRangeAt(0);
            if (body.contains(live.commonAncestorContainer)) { return live; }
        }
        return quoteSelection && quoteSelection.body === body ? quoteSelection.range : null;
    }

    // Opening a post's menu, or pressing the pill's Quote, can clear the
    // reader's selection before the click lands (a tap does), so note it first.
    document.addEventListener('pointerdown', function (event) {
        var target = event.target;
        if (!target || !target.closest || !target.closest('[data-post-menu] > summary, .post-toolbar > [data-quote-post]')) { return; }
        quoteSelection = null;
        var selection = window.getSelection ? window.getSelection() : null;
        if (!selection || selection.isCollapsed || !selection.rangeCount) { return; }
        var range = selection.getRangeAt(0);
        var container = range.commonAncestorContainer;
        var element = container.nodeType === 1 ? container : container.parentElement;
        var body = element && element.closest('.post-body');
        if (body) { quoteSelection = { body: body, range: range.cloneRange() }; }
    }, true);

    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) { return; }
        var clickedMenu = target.closest('[data-post-menu]');
        closePostMenus(clickedMenu);
        // The desktop reaction picker dismisses like the menu (D4).
        closeReactionPickers(target.closest('[data-reaction-picker]'));
        closeFloatingPanels(target.closest('[data-thread-watch], [data-board-details]'));

        // Keep it cancels a delete, and Keep current answer a change of the
        // accepted answer: the confirmation and its menu close, and focus goes
        // back to the menu's own button (D1, U3).
        var keep = target.closest('[data-post-delete-keep], [data-post-confirm-keep]');
        if (keep) {
            var keepConfirm = keep.closest('[data-post-delete], [data-post-confirm]');
            if (keepConfirm) { keepConfirm.open = false; }
            closePostMenu(clickedMenu, true);
            return;
        }

        var copy = target.closest('[data-copy-post], [data-copy-link]');
        if (copy && navigator.clipboard && navigator.clipboard.writeText) {
            event.preventDefault();
            var fallback = function () { window.location.href = copy.href; };
            try {
                navigator.clipboard.writeText(copy.href).then(function () {
                    if (copy.hasAttribute('data-copy-link')) {
                        // The label says what happened, then goes back to naming
                        // the action. The status is cleared first so a second copy
                        // is a change a screen reader announces again.
                        var label = copy.querySelector('span');
                        if (label) {
                            var action = copy.getAttribute('data-copy-label') || label.textContent;
                            copy.setAttribute('data-copy-label', action);
                            label.textContent = 'Copied';
                            window.clearTimeout(copy.rbCopiedTimer);
                            copy.rbCopiedTimer = window.setTimeout(function () { label.textContent = action; }, 2000);
                        }
                        var scope = copy.closest('.profile-actions') || document;
                        var status = scope.querySelector('[data-copy-status]');
                        if (status) {
                            status.textContent = '';
                            window.setTimeout(function () { status.textContent = 'Link copied.'; }, 50);
                        }
                        return;
                    }
                    var post = copy.closest('article.post');
                    var copyStatus = post && post.querySelector('[data-post-copy-status]');
                    var revealCopyStatus = clickedMenu && clickedMenu.open;
                    closePostMenu(clickedMenu, document.activeElement === copy || clickedMenu && clickedMenu.contains(document.activeElement));
                    if (copyStatus) {
                        window.clearTimeout(copyStatus.rbCopiedTimer);
                        copyStatus.textContent = '';
                        window.setTimeout(function () {
                            copyStatus.textContent = 'Link copied.';
                            if (revealCopyStatus) { copyStatus.scrollIntoView({ block: 'nearest' }); }
                        }, 30);
                        copyStatus.rbCopiedTimer = window.setTimeout(function () { copyStatus.textContent = ''; }, 4000);
                    }
                }).catch(fallback);
            } catch (error) {
                fallback();
            }
            return;
        }

        var opener = target.closest('[data-topic-tools-open]');
        if (opener) {
            var openRoot = opener.closest('[data-thread-study]');
            if (openRoot) { setTopicTools(openRoot, true, opener.getAttribute('data-topic-tools-open') || '', opener); }
            return;
        }
        var closer = target.closest('[data-topic-tools-close], [data-topic-tools-scrim]');
        if (closer) {
            var closeRoot = closer.closest('[data-thread-study]');
            if (closeRoot) { setTopicTools(closeRoot, false); }
            // The link to a brief's curator tools leads into a disclosure that a
            // phone keeps closed, and not every browser opens one for a link.
            var destination = closer.hash ? document.getElementById(closer.hash.slice(1)) : null;
            var closedAround = destination && destination.closest('details:not([open])');
            if (closedAround) { closedAround.open = true; }
            return;
        }

        var root = target.closest('[data-thread-study]');
        if (!root) { return; }
        if (target.closest('[data-thread-answer-tools]')) {
            event.preventDefault();
            setThreadRestructure(root, false);
            setTopicTools(root, true, 'management', root.querySelector('[data-topic-tools-open]'));
            var clearAnswer = root.querySelector('[data-clear-answer] > summary');
            if (clearAnswer) { clearAnswer.focus(); }
            return;
        }
        if (target.closest('[data-thread-restructure-open]')) {
            setThreadRestructure(root, true);
            return;
        }
        if (target.closest('[data-thread-restructure-close], [data-thread-restructure-scrim]')) {
            setThreadRestructure(root, false);
            return;
        }
        var editDisclosure = target.closest('[data-post-edit-disclosure]');
        if (editDisclosure) {
            var editForm = editDisclosure.querySelector('[data-edit-published-body]');
            var editPrompt = editDisclosure.querySelector('[data-edit-dirty-confirm]');
            var copyButton = target.closest('[data-edit-copy-correction]');
            if (copyButton) { copyCorrection(editDisclosure, copyButton); return; }
            if (target.closest('[data-edit-keep-editing]')) {
                editPrompt.hidden = true;
                focusCorrection(editForm);
                return;
            }
            if (target.closest('[data-edit-discard-changes]')) {
                if (editForm._rbUploadController) { editForm._rbUploadController.reset(); }
                if (editForm._rbComposerAdapter) { editForm._rbComposerAdapter.setMarkdown(editForm.dataset.editPublishedBody); }
                else { editForm.elements.body.value = editForm.dataset.editPublishedBody; }
                editForm.elements.edit_base.value = editForm.dataset.editPublishedBase;
                editForm.dataset.editConflictMode = '0';
                var conflict = editDisclosure.querySelector('[data-edit-conflict]');
                if (conflict) {
                    conflict.before(editForm);
                    conflict.remove();
                    editDisclosure.removeAttribute('data-edit-has-conflict');
                }
                editPrompt.hidden = true;
                closePostDisclosure(editDisclosure);
                return;
            }
            if (editDisclosure.open && target.closest('summary') === editDisclosure.firstElementChild
                && confirmEditExit(editDisclosure)) { event.preventDefault(); return; }
        }
        var disclosureClose = target.closest('[data-post-disclosure-close]');
        if (disclosureClose) {
            var toClose = disclosureClose.closest('.post-native-disclosure');
            if (!confirmEditExit(toClose)) { closePostDisclosure(toClose); }
            return;
        }
        var disclosureOpen = target.closest('[data-post-disclosure-open]');
        if (disclosureOpen) {
            var disclosure = document.getElementById(disclosureOpen.getAttribute('data-post-disclosure-open'));
            if (disclosure && root.contains(disclosure)) {
                var disclosureForm = disclosure.querySelector('form.composer');
                var disclosureTarget = disclosure.querySelector('textarea, input:not([type="hidden"]), select') || disclosure.querySelector('button');
                var disclosureState = { form: disclosureForm, target: disclosureTarget };
                var disclosureRestore = clickedMenu ? clickedMenu.querySelector(':scope > summary') : disclosureOpen;
                disclosureOpeners.set(disclosure, disclosureRestore);
                closePostMenu(clickedMenu, false);
                if (disclosure.open) {
                    focusPostDisclosure(disclosure, disclosureState);
                } else {
                    disclosureFocus.set(disclosure, disclosureState);
                    disclosure.open = true;
                }
            }
            return;
        }
        var quote = target.closest('[data-quote-post]');
        if (quote) {
            var post = quote.closest('article[data-post]');
            var reply = root.querySelector('[data-reply-stage] > form#reply[data-composer-context="reply"]');
            if (!reply || reply.closest('[data-thread-study]') !== root
                || reply.dataset.composerTargetId !== root.dataset.threadId) { return; }
            var textarea = reply.querySelector('textarea[name="body"]');
            if (post && textarea) {
                var body = post.querySelector('.post-body');
                var chosen = body && quotedSelection(body);
                var selected = chosen && chosen.commonAncestorContainer;
                var selectedElement = selected && (selected.nodeType === 1 ? selected : selected.parentElement);
                // cloneContents may omit a blockquote that contains the entire range.
                var excerpt = selectedElement && !selectedElement.closest('blockquote')
                    ? quoteExcerpt(quoteParagraphs(chosen.cloneContents()), QUOTE_SELECTION_LIMIT) : '';
                if (!excerpt && body) { excerpt = quoteExcerpt(quoteParagraphs(body)); }
                quoteSelection = null;
                var author = escapeQuoteMarkdown(post.getAttribute('data-quote-author') || 'this post');
                var quoteLines = ['> [Quoted from ' + author + '](' + post.getAttribute('data-quote-url') + ')'];
                excerpt.split('\n\n').forEach(function (paragraph) {
                    if (paragraph) { quoteLines.push('>', '> ' + escapeQuoteLine(paragraph)); }
                });
                var replyForm = textarea.closest('form.composer');
                var adapter = replyForm && replyForm._rbComposerAdapter;
                var existing = adapter && typeof adapter.getMarkdown === 'function' ? adapter.getMarkdown() : textarea.value;
                var markdown = (existing ? '\n\n' : '') + quoteLines.join('\n') + '\n\n';
                closePostMenu(clickedMenu, false);
                root.querySelectorAll('[data-post-edit-disclosure][open]').forEach(function (edit) {
                    edit.setAttribute('data-edit-show-reply', '');
                });
                if (replyForm._rbExpansion) { replyForm._rbExpansion.expand(false); }
                if (adapter && typeof adapter.insertMarkdown === 'function') {
                    adapter.insertMarkdown(markdown);
                    if (typeof adapter.focus === 'function') { adapter.focus(); }
                } else {
                    textarea.value += markdown;
                    textarea.dispatchEvent(new Event('input', { bubbles: true }));
                    textarea.focus();
                }
            }
            return;
        }
    });

    document.addEventListener('toggle', function (event) {
        var opened = event.target;
        if (opened.matches && opened.matches('[data-post-edit-disclosure]:not([open])')) {
            opened.removeAttribute('data-edit-show-reply');
        }
        if (opened.matches && opened.matches('[data-post-menu]:not([open])')) {
            // A menu that closes for any reason forgets a half-made delete or
            // a half-made change of the accepted answer.
            var pendingConfirms = opened.querySelectorAll('[data-post-delete], [data-post-confirm]');
            for (var c = 0; c < pendingConfirms.length; c++) { pendingConfirms[c].open = false; }
        }
        if (opened.matches && opened.matches('[data-post-delete][open], [data-post-confirm][open]')) {
            // One question at a time: opening a confirmation closes the other.
            var menuOfConfirm = opened.closest('[data-post-menu]');
            var otherConfirms = menuOfConfirm ? menuOfConfirm.querySelectorAll('[data-post-delete][open], [data-post-confirm][open]') : [];
            for (var o = 0; o < otherConfirms.length; o++) {
                if (otherConfirms[o] !== opened) { otherConfirms[o].open = false; }
            }
            var confirmPanel = opened.querySelector('.post-delete-panel, .post-confirm-panel');
            if (confirmPanel) { confirmPanel.scrollIntoView({ block: 'nearest' }); }
        }
        if (opened.matches && opened.matches('[data-thread-watch][open]')) {
            var watchPanel = opened.querySelector('.thread-watch-panel');
            if (watchPanel) { watchPanel.scrollIntoView({ block: 'nearest' }); }
        }
        var pendingDisclosure = disclosureFocus.get(opened);
        if (pendingDisclosure) {
            disclosureFocus.delete(opened);
            focusPostDisclosure(opened, pendingDisclosure);
        }
        if (!opened.matches || !opened.matches('[data-topic-tools-section][open]')) { return; }
        var siblings = opened.parentElement.querySelectorAll('[data-topic-tools-section][open]');
        for (var i = 0; i < siblings.length; i++) {
            if (siblings[i] !== opened) { siblings[i].open = false; }
        }
    }, true);

    function activeThreadDialog() {
        var dialogs = document.querySelectorAll('.thread-restructure-dialog[aria-modal="true"], [data-topic-tools][aria-modal="true"]');
        for (var i = dialogs.length - 1; i >= 0; i--) {
            if (visible(dialogs[i])) { return dialogs[i]; }
        }
        return null;
    }

    document.addEventListener('keydown', function (event) {
        if (event.defaultPrevented || (event.key !== 'Escape' && event.key !== 'Tab')) { return; }
        var dialog = activeThreadDialog();
        if (event.key === 'Escape') {
            // The modal owns Escape even while a post editor is open behind it.
            if (dialog) {
                var root = dialog.closest('[data-thread-study]');
                if (dialog.matches('[data-topic-tools]')) { setTopicTools(root, false); }
                else { setThreadRestructure(root, false); }
                event.preventDefault();
                return;
            }
            var watches = openFloatingPanels();
            for (var wi = watches.length - 1; wi >= 0; wi--) {
                if (!visible(watches[wi])) { continue; }
                var watchTrigger = watches[wi].querySelector(':scope > summary');
                watches[wi].open = false;
                if (watchTrigger) { watchTrigger.focus(); }
                event.preventDefault();
                return;
            }
            var pickers = document.querySelectorAll('[data-reaction-picker][open]');
            for (var pi = pickers.length - 1; pi >= 0; pi--) {
                if (!visible(pickers[pi])) { continue; }
                var pickerTrigger = pickers[pi].querySelector(':scope > summary');
                pickers[pi].open = false;
                if (pickerTrigger) { pickerTrigger.focus(); }
                event.preventDefault();
                return;
            }
            var menus = document.querySelectorAll('[data-post-menu][open]');
            for (var mi = menus.length - 1; mi >= 0; mi--) {
                if (!visible(menus[mi])) { continue; }
                var menuTrigger = menus[mi].querySelector('summary');
                menus[mi].open = false;
                if (menuTrigger) { menuTrigger.focus(); }
                event.preventDefault();
                return;
            }
            var disclosures = document.querySelectorAll('[data-thread-study] .post-native-disclosure[open]');
            for (var di = disclosures.length - 1; di >= 0; di--) {
                if (!visible(disclosures[di])) { continue; }
                if (!confirmEditExit(disclosures[di])) { closePostDisclosure(disclosures[di]); }
                event.preventDefault();
                return;
            }
            return;
        }
        if (!dialog) { return; }
        var candidates = dialog.querySelectorAll('a[href], button:not([disabled]), summary, input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        var focusable = Array.prototype.filter.call(candidates, function (item) {
            return visible(item) && !item.closest('[hidden]')
                && exposedByDetails(item)
                && item.getAttribute('tabindex') !== '-1'
                && !item.matches(':disabled') && item.getAttribute('aria-disabled') !== 'true';
        });
        if (!focusable.length) { event.preventDefault(); return; }
        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (!dialog.contains(document.activeElement) ||
            (event.shiftKey && (document.activeElement.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING))) {
            (event.shiftKey ? last : first).focus();
            event.preventDefault();
        } else if (event.shiftKey && document.activeElement === first) {
            last.focus();
            event.preventDefault();
        } else if (!event.shiftKey && document.activeElement === last) {
            first.focus();
            event.preventDefault();
        }
    });

    var keyboardViewport = window.visualViewport;
    function readKeyboardViewport() {
        var height = keyboardViewport ? keyboardViewport.height : window.innerHeight;
        var top = keyboardViewport ? keyboardViewport.offsetTop : 0;
        var heightLoss = window.innerHeight - height;
        var unzoomed = !keyboardViewport || Math.abs(1 - keyboardViewport.scale) < 0.01;
        var closed = unzoomed && heightLoss < 50;
        // Safari can leave offsetTop positive after dismissal. Rebase to zero
        // while keeping the bottom edge within the layout viewport.
        if (closed && top > 0) {
            height = Math.min(window.innerHeight, top + height);
            top = 0;
        }
        return {
            height: height,
            top: top,
            keyboardOpen: unzoomed && heightLoss > 100,
            unzoomed: unzoomed,
            closed: closed
        };
    }

    function watchComposerKeyboard() {
        var position = null;
        var restoreTimer = 0;
        function forgetPosition() {
            window.clearTimeout(restoreTimer);
            position = null;
        }
        function composerField(target) {
            return target.closest && target.closest('form.composer') && (target.isContentEditable ||
                (target.matches('input, textarea') && !target.readOnly && target.inputMode !== 'none' &&
                    /^(text|search|email|url|tel|password|number|textarea)$/.test(target.type)));
        }
        function restoreWhenClosed(bounds) {
            if (!position) { return; }
            window.clearTimeout(restoreTimer);
            if (!bounds.unzoomed || window.innerWidth !== position.width) { forgetPosition(); return; }
            position.raised = position.raised || bounds.keyboardOpen;
            if (!bounds.closed || document.activeElement !== document.body) { return; }
            // Wait for viewport events to settle. The accessory arrows move
            // focus to another field without ending this keyboard session.
            restoreTimer = window.setTimeout(function () {
                var saved = position;
                forgetPosition();
                if (!saved || !saved.raised || !readKeyboardViewport().closed || document.activeElement !== document.body) { return; }
                if (window.scrollY !== saved.top || window.scrollX !== saved.left || keyboardViewport.offsetTop > 0) {
                    window.scrollTo({ top: saved.top, left: saved.left, behavior: 'instant' });
                }
            }, 100);
        }
        document.addEventListener('focusin', function (event) {
            if (!composerField(event.target)) { forgetPosition(); return; }
            window.clearTimeout(restoreTimer);
            if (!position && readKeyboardViewport().closed) {
                position = { top: window.scrollY, left: window.scrollX, width: window.innerWidth, raised: false };
            }
        });
        document.addEventListener('focusout', function () {
            if (!position) { return; }
            window.requestAnimationFrame(function () { restoreWhenClosed(readKeyboardViewport()); });
        });
        document.addEventListener('pointerdown', function (event) {
            if (position && !composerField(event.target)) { forgetPosition(); }
        }, { passive: true, capture: true });
        document.addEventListener('touchmove', forgetPosition, { passive: true });
        document.addEventListener('wheel', forgetPosition, { passive: true });
        window.addEventListener('pagehide', forgetPosition);
        return restoreWhenClosed;
    }

    var syncKeyboardScroll = keyboardViewport && window.matchMedia('(any-pointer: coarse)').matches
        ? watchComposerKeyboard() : null;
    function syncKeyboardInset() {
        var bounds = readKeyboardViewport();
        var inset = Math.max(0, window.innerHeight - bounds.height - bounds.top);
        var root = document.documentElement;
        root.style.setProperty('--keyboard-inset', inset + 'px');
        root.style.setProperty('--visual-viewport-top', bounds.top + 'px');
        // Zoom also shrinks visualViewport. Only the unzoomed soft-keyboard
        // reduction should switch the dock into the compact writing layout.
        root.toggleAttribute('data-keyboard-open', bounds.keyboardOpen);
        root.toggleAttribute('data-compact-writing', root.hasAttribute('data-keyboard-open') ||
            (window.innerHeight <= 480 && window.innerWidth <= 860 && matchMedia('(pointer: coarse)').matches));
        // What stays visible above the keyboard: phone bottom sheets fit it.
        root.style.setProperty('--visual-viewport-height', bounds.height + 'px');
        if (syncKeyboardScroll) { syncKeyboardScroll(bounds); }
    }
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncKeyboardInset);
        window.visualViewport.addEventListener('scroll', syncKeyboardInset);
    }
    syncKeyboardInset();
    window.addEventListener('resize', syncKeyboardInset);

    enhanceThreadViews(document);

    // Native focus scrolling must leave room for the sticky reply dock, including
    // expanded drafts and the software keyboard. Scroll padding changes no layout.
    var threadDock = document.querySelector('body[data-route="thread"] .thread-dock');
    if (threadDock) {
        var syncThreadDockHeight = function () {
            document.documentElement.style.setProperty('--thread-dock-height', Math.ceil(threadDock.getBoundingClientRect().height) + 'px');
            var bounds = readKeyboardViewport();
            var bottom = bounds.top + bounds.height;
            var bar = document.querySelector('.forum-bar');
            var top = Math.max(bounds.top, bar ? bar.getBoundingClientRect().bottom : 0);
            document.documentElement.style.setProperty('--thread-dock-available-height', Math.max(0, Math.floor(bottom - top - 8)) + 'px');
        };
        syncThreadDockHeight();
        var dockFrame = 0;
        function scheduleDockHeight() {
            if (dockFrame) { return; }
            dockFrame = window.requestAnimationFrame(function () { dockFrame = 0; syncThreadDockHeight(); });
        }
        window.addEventListener('scroll', scheduleDockHeight, { passive: true });
        document.addEventListener('toggle', scheduleDockHeight, true);
        window.addEventListener('resize', syncThreadDockHeight);
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', syncThreadDockHeight);
            window.visualViewport.addEventListener('scroll', syncThreadDockHeight);
        }
        if (window.ResizeObserver) { new ResizeObserver(syncThreadDockHeight).observe(threadDock, { box: 'border-box' }); }
        var threadHeaderBar = document.querySelector('.forum-bar');
        if (window.ResizeObserver && threadHeaderBar) { new ResizeObserver(syncThreadDockHeight).observe(threadHeaderBar); }
    }

    // Member-surface panels. The POST forms remain canonical; JavaScript applies
    // the state immediately and saves the same fields in the background. The
    // keyboard contract is suppressed in editors so writing never toggles chrome.
    var panelForms = {};
    var editableTarget = function (target) {
        return !!(target && target.closest && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
    };
    // Controls that act on Enter themselves. A page shortcut on Enter has to
    // yield to them, or the key never reaches the link or button with focus.
    var activationTarget = function (target) {
        return !!(target && target.closest && target.closest('a[href], button, summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="switch"], [role="option"]'));
    };

    // Discussions and tag pages. A reader returning to #discussion-{id} gets that
    // row's title focused; the browser's own fragment scroll stands. Inside the
    // list, j and k step between topic titles from the row that holds focus,
    // stopping at both ends. As in the Inbox, nothing fires with a modifier held,
    // from a field, or from inside an open menu or dialog.
    var discussionList = document.querySelector('.discussion-list');
    if (discussionList) {
        var returningTitle = /^#discussion-\d+$/.test(window.location.hash)
            ? document.getElementById(window.location.hash.slice(1))
            : null;
        if (returningTitle && discussionList.contains(returningTitle)) {
            returningTitle.focus({ preventScroll: true });
        }
        discussionList.addEventListener('keydown', function (event) {
            if ((event.key !== 'j' && event.key !== 'k') || event.ctrlKey || event.metaKey || event.altKey || editableTarget(event.target)) { return; }
            if (!event.target.closest || event.target.closest('details[open], [role="dialog"], dialog[open]')) { return; }
            var row = event.target.closest('.discussion-row');
            var titles = Array.prototype.slice.call(discussionList.querySelectorAll('.discussion-row .discussion-title'));
            var index = row ? titles.indexOf(row.querySelector('.discussion-title')) : -1;
            if (index < 0) { return; }
            event.preventDefault();
            titles[event.key === 'j' ? Math.min(titles.length - 1, index + 1) : Math.max(0, index - 1)].focus();
        });
    }
    var panelField = function (kind) { return kind === 'reading' ? 'inbox_reading_open' : 'rail_open'; };
    var panelIsOpen = function (kind) { return document.body.classList.contains(kind === 'reading' ? 'is-reading-open' : 'is-rail-open'); };
    var renderPanelState = function (kind, open) {
        var openClass = kind === 'reading' ? 'is-reading-open' : 'is-rail-open';
        var closedClass = kind === 'reading' ? 'is-reading-closed' : 'is-rail-closed';
        var attribute = kind === 'reading' ? 'data-inbox-reading-open' : 'data-rail-open';
        var form = panelForms[kind];
        var button = form && form.querySelector('button[type="submit"]');
        var pane = !open && button && document.getElementById(button.getAttribute('aria-controls'));
        var restoreFocus = pane && pane.contains(document.activeElement);
        document.body.classList.toggle(openClass, open);
        document.body.classList.toggle(closedClass, !open);
        document.body.setAttribute(attribute, open ? '1' : '0');
        if (!form) { return; }
        var field = form.querySelector('input[name="' + panelField(kind) + '"]');
        if (field) { field.value = open ? '0' : '1'; }
        if (button) {
            // The design's toggle: `.is-on` fills the glyph's band while the pane
            // is shown. Its name is fixed; aria-pressed alone carries the state.
            button.classList.toggle('is-on', open);
            button.setAttribute('aria-pressed', open ? 'true' : 'false');
        }
        if (restoreFocus) {
            var preview = kind === 'reading' && pane.querySelector('[data-inbox-preview]');
            var link = preview && rowForId && linkIn(rowForId(preview.getAttribute('data-inbox-preview')));
            if (link) { link.focus(); }
            if (!link || document.activeElement !== link) { button.focus(); }
        }
    };
    // A shortcut acts only while its toggle is drawn: behind the phone drawer
    // (rail) or below the inbox's 1280px column (reading pane) the persisted
    // state has nothing to show, and flipping it unseen would surprise later.
    var panelAvailable = function (kind) {
        var form = panelForms[kind];
        return !!form && form.getClientRects().length > 0;
    };
    var persistPanelState = function (kind, open) {
        var form = panelForms[kind];
        if (!form || !window.fetch || !window.FormData) { return; }
        var fieldName = panelField(kind);
        var data = new FormData(form);
        data.set(fieldName, open ? '1' : '0');
        fetch(form.action, {
            method: 'POST', body: data, credentials: 'same-origin',
            headers: { 'X-Requested-With': 'XMLHttpRequest' }
        }).then(function (response) {
            if (response.ok) { return; }
            var field = form.querySelector('input[name="' + fieldName + '"]');
            if (field) { field.value = open ? '1' : '0'; }
            form.submit();
        }).catch(function () {
            var field = form.querySelector('input[name="' + fieldName + '"]');
            if (field) { field.value = open ? '1' : '0'; }
            form.submit();
        });
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-panel-form]'), function (form) {
        var kind = form.getAttribute('data-panel-form');
        if (kind !== 'rail' && kind !== 'reading') { return; }
        panelForms[kind] = form;
        form.addEventListener('submit', function (event) {
            if (!window.fetch || !window.FormData) { return; }
            event.preventDefault();
            var desired = !panelIsOpen(kind);
            renderPanelState(kind, desired);
            persistPanelState(kind, desired);
        });
    });
    // The shortcuts' hints. The server claims none, because nothing answers
    // ⌘K without this script; here each control named by data-shortcut gets
    // aria-keyshortcuts and a hint in the platform's own modifier: ⌘ on Apple
    // devices, Ctrl elsewhere. The handler below takes either everywhere.
    var applePlatform = /Mac|iPhone|iPad|iPod/i.test((navigator.userAgentData && navigator.userAgentData.platform)
        || navigator.platform || navigator.userAgent || '');
    Array.prototype.forEach.call(document.querySelectorAll('[data-shortcut]'), function (control) {
        var key = String(control.getAttribute('data-shortcut') || '').toUpperCase();
        if (!key) { return; }
        control.setAttribute('aria-keyshortcuts', (applePlatform ? 'Meta+' : 'Control+') + key);
        var hint = control.querySelector('[data-shortcut-hint]');
        if (hint) {
            hint.textContent = applePlatform ? '\u2318' + key : 'Ctrl ' + key;
            hint.hidden = false;
        }
        if (control.title) { control.title += ' (' + (applePlatform ? '\u2318' : 'Ctrl+') + key + ')'; }
    });
    document.addEventListener('keydown', function (event) {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || editableTarget(event.target)) { return; }
        var key = String(event.key || '').toLowerCase();
        if (key === 'b' && panelAvailable('rail')) {
            event.preventDefault();
            var railOpen = !panelIsOpen('rail');
            renderPanelState('rail', railOpen);
            persistPanelState('rail', railOpen);
        } else if (key === 'j' && panelAvailable('reading')) {
            event.preventDefault();
            var readingOpen = !panelIsOpen('reading');
            renderPanelState('reading', readingOpen);
            persistPanelState('reading', readingOpen);
        } else if (key === 'k') {
            event.preventDefault();
            var search = document.querySelector('.search-query-well');
            if (search) { search.focus(); search.select(); }
            else { window.location.href = '/search'; }
        }
    });

    // The directory controls remain native POST forms. With JavaScript they save
    // through the same endpoint, follow its canonical redirect, then print again
    // only the boards and the phone's sheet, so changing the view does not add a
    // document navigation to the member's history. The pane and the sheet keep
    // their own elements: the sheet carries its behavior, and an open sheet has
    // made the pane inert and has to be able to give it back.
    var directoryPane = document.querySelector('[data-directory-pane]');
    if (directoryPane && window.fetch && window.FormData && window.history) {
        var directoryRequest = null;
        document.addEventListener('submit', function (event) {
            var form = event.target && event.target.closest
                ? event.target.closest('[data-directory-pane] form[action="/settings/member-surfaces"], [data-directory-view-sheet] form[action="/settings/member-surfaces"]')
                : null;
            if (!form || (!form.querySelector('input[name="directory_sort"]') && !form.querySelector('input[name="directory_peek"]'))) { return; }
            event.preventDefault();
            if (directoryRequest && typeof directoryRequest.abort === 'function') { directoryRequest.abort(); }
            var request = window.AbortController ? new window.AbortController() : null;
            directoryRequest = request;
            directoryPane.setAttribute('aria-busy', 'true');
            var options = {
                method: 'POST',
                body: new FormData(form),
                credentials: 'same-origin',
                headers: { 'X-Requested-With': 'XMLHttpRequest' }
            };
            if (request) { options.signal = request.signal; }
            // A choice made in the sheet closes it, which gives the page back.
            var choiceSheet = form.closest('[data-directory-view-sheet]');
            if (choiceSheet) { choiceSheet.open = false; }
            fetch(form.action, options).then(function (response) {
                if (!response.ok) { throw new Error('Directory preference save failed.'); }
                return response.text().then(function (html) { return { html: html, url: response.url }; });
            }).then(function (result) {
                if (directoryRequest !== request) { return; }
                var probe = document.createElement('template');
                probe.innerHTML = result.html;
                if (!probe.content.querySelector('[data-directory-pane]')) { throw new Error('Directory response did not contain the board pane.'); }
                // Focus stays on the choice it was on, which is about to be printed again.
                var focused = document.activeElement;
                var focusedBar = focused && focused.closest ? focused.closest('[data-viewbar]') : null;
                var focusedAxis = focusedBar && ['sort', 'peek'].filter(function (axis) { return focused.hasAttribute('data-directory-' + axis + '-option'); })[0];
                var focusedChoice = focusedAxis ? '[data-viewbar="' + focusedBar.getAttribute('data-viewbar') + '"] [data-directory-' + focusedAxis + '-option="' + focused.getAttribute('data-directory-' + focusedAxis + '-option') + '"]' : null;
                ['[data-directory-pane]', '[data-directory-view-sheet] > summary', '.directory-viewbar-mobile-panel'].forEach(function (selector) {
                    var part = document.querySelector(selector);
                    var nextPart = probe.content.querySelector(selector);
                    if (part && nextPart) { part.innerHTML = nextPart.innerHTML; }
                });
                directoryPane.removeAttribute('aria-busy');
                var sameChoice = focusedChoice ? document.querySelector(focusedChoice) : null;
                if (sameChoice) { sameChoice.focus({ preventScroll: true }); }
                var nextUrl = new URL(result.url, window.location.href);
                history.replaceState(history.state, '', nextUrl.pathname + nextUrl.search + nextUrl.hash);
                directoryRequest = null;
            }).catch(function (error) {
                if (error && error.name === 'AbortError') { return; }
                directoryRequest = null;
                form.submit();
            });
        });
    }

    var subheader = document.querySelector('[data-subheader]');
    if (subheader && window.ResizeObserver) {
        var measureSubheader = function () {
            subheader.parentElement.style.setProperty('--subheader-h', subheader.getBoundingClientRect().height + 'px');
        };
        measureSubheader();
        new ResizeObserver(measureSubheader).observe(subheader);
    }

    // Shared native disclosures: the inbox and subheader use one dismissal
    // and viewport-positioning path. Their links remain the no-JS baseline.
    var inboxMenuSelector = '[data-inbox-menu], [data-inbox-row-menu], [data-create-menu]';
    var openInboxMenuSelector = '[data-inbox-menu][open], [data-inbox-row-menu][open], [data-create-menu][open]';
    var inboxMenuPanelSelector = '.inbox-menu-panel, .thread-row-menu-panel, .create-menu-panel, [data-menu-panel]';
    var clearInboxMenuPosition = function (menu) {
        var panel = menu.querySelector(inboxMenuPanelSelector);
        menu.removeAttribute('data-inbox-menu-positioned');
        if (!panel) { return; }
        panel.style.removeProperty('left');
        panel.style.removeProperty('top');
        panel.style.removeProperty('max-width');
        panel.style.removeProperty('max-height');
    };
    var positionInboxMenu = function (menu) {
        if (!menu) { return; }
        var trigger = menu.querySelector(':scope > summary');
        var panel = menu.querySelector(inboxMenuPanelSelector);
        if (!menu || !menu.open || !trigger || !panel) { clearInboxMenuPosition(menu); return; }
        var margin = 8;
        var gap = 8;
        panel.style.maxWidth = Math.max(0, document.documentElement.clientWidth - margin * 2) + 'px';
        var triggerRect = trigger.getBoundingClientRect();
        // The settings sections fill a phone, so they scroll in the room under
        // their control rather than cover it, unless that is only a sliver.
        if (panel.hasAttribute('data-menu-panel')) {
            panel.style.maxHeight = Math.max(240, window.innerHeight - triggerRect.bottom - gap - margin) + 'px';
        }
        var panelRect = panel.getBoundingClientRect();
        var alignEnd = menu.matches('[data-inbox-row-menu], [data-inbox-menu-align="end"]');
        var left = alignEnd ? triggerRect.right - panelRect.width : triggerRect.left;
        var top = triggerRect.bottom + gap;
        left = Math.max(margin, Math.min(left, document.documentElement.clientWidth - panelRect.width - margin));
        if (top + panelRect.height > window.innerHeight - margin) {
            top = triggerRect.top - panelRect.height - gap;
        }
        top = Math.max(margin, Math.min(top, window.innerHeight - panelRect.height - margin));
        panel.style.left = Math.round(left) + 'px';
        panel.style.top = Math.round(top) + 'px';
        menu.setAttribute('data-inbox-menu-positioned', '1');
    };
    var closeInboxMenus = function (restoreFocus) {
        Array.prototype.forEach.call(document.querySelectorAll(openInboxMenuSelector), function (menu) {
            menu.removeAttribute('open');
            clearInboxMenuPosition(menu);
            if (restoreFocus) {
                var summary = menu.querySelector(':scope > summary');
                if (summary) { summary.focus(); }
            }
        });
    };

    document.addEventListener('toggle', function (event) {
        var menu = event.target;
        if (!menu.matches) { return; }
        if (menu.matches('.inbox-help')) {
            positionInboxMenu(menu.closest('[data-inbox-menu]'));
            return;
        }
        if (!menu.matches(inboxMenuSelector)) { return; }
        if (!menu.open) { clearInboxMenuPosition(menu); return; }
        Array.prototype.forEach.call(document.querySelectorAll(openInboxMenuSelector), function (other) {
            if (other !== menu) {
                other.removeAttribute('open');
                clearInboxMenuPosition(other);
            }
        });
        positionInboxMenu(menu);
    }, true);
    window.addEventListener('resize', function () {
        var openMenu = document.querySelector(openInboxMenuSelector);
        if (openMenu && !openMenu.getClientRects().length) { closeInboxMenus(false); }
        else if (openMenu) { positionInboxMenu(openMenu); }
    });
    document.addEventListener('click', function (event) {
        if (!event.target.closest || !event.target.closest(inboxMenuSelector)) { closeInboxMenus(false); }
    });
    document.addEventListener('keydown', function (event) {
        // Native toggle is asynchronous. A quick Enter then Tab must see the
        // revealed panel before the browser chooses its next focus target.
        if (event.key === 'Tab' && event.target.closest) {
            var focusedMenu = event.target.closest(openInboxMenuSelector);
            if (focusedMenu && !focusedMenu.hasAttribute('data-inbox-menu-positioned')) {
                positionInboxMenu(focusedMenu);
            }
        }
        if (event.key !== 'Escape' || !document.querySelector(openInboxMenuSelector)) { return; }
        event.preventDefault();
        closeInboxMenus(true);
    });
    document.addEventListener('scroll', function (event) {
        if (event.target.closest && event.target.closest(inboxMenuSelector)) { return; }
        closeInboxMenus(false);
    }, { capture: true, passive: true });
    // A phone opens the settings sections over the page, as one of these menus.
    // On a wider window they open in the page, where scrolling and clicking must
    // not close them, so there the chooser does not carry the menus' hook.
    var settingsChooser = document.querySelector('[data-settings-mobile-nav]');
    if (settingsChooser) {
        var phoneSettings = window.matchMedia('(max-width: 860px)');
        var placeSettingsChooser = function () {
            settingsChooser.toggleAttribute('data-inbox-menu', phoneSettings.matches);
            if (phoneSettings.matches) { positionInboxMenu(settingsChooser); } else { clearInboxMenuPosition(settingsChooser); }
        };
        placeSettingsChooser();
        phoneSettings.addEventListener('change', placeSettingsChooser);
    }
    // A phone keeps your photo to one line. The button that sends a picture, and
    // the note on what that saves, follow once a file is chosen. Until this has
    // run they are folded too, and they unfold by themselves when it never does.
    var photoPanel = document.querySelector('[data-photo-panel]');
    var photoInput = photoPanel && photoPanel.querySelector('input[type="file"]');
    var photoFile = photoPanel && photoPanel.querySelector('[data-photo-file]');
    if (photoInput && photoFile) {
        var photoKinds = photoFile.textContent;
        var showPhotoChoice = function () {
            var file = photoInput.files && photoInput.files[0];
            photoFile.textContent = file ? file.name : photoKinds;
            photoPanel.setAttribute('data-photo', file ? 'chosen' : 'ready');
        };
        showPhotoChoice();
        photoInput.addEventListener('change', showPhotoChoice);
    }

    // Help is a separate, nonmodal reading panel. Unsupported browsers and
    // no-JS requests retain the complete native disclosure in page actions.
    var helpFallback = document.querySelector('.inbox-help');
    var helpOpen = document.querySelector('[data-inbox-help-open]');
    if (helpFallback && helpOpen && window.HTMLDialogElement && typeof HTMLDialogElement.prototype.show === 'function') {
        var helpContent = helpFallback.querySelector('[data-inbox-help-content]');
        var helpDialog = document.createElement('dialog');
        helpDialog.className = 'inbox-help-dialog';
        helpDialog.setAttribute('data-inbox-help-dialog', '');
        helpDialog.setAttribute('aria-labelledby', 'inbox-help-heading');
        helpDialog.setAttribute('role', 'dialog');
        helpDialog.appendChild(helpContent);
        document.body.appendChild(helpDialog);
        helpFallback.hidden = true;
        helpOpen.hidden = false;
        var helpClose = helpDialog.querySelector('[data-inbox-help-close]');
        var helpReturn = helpOpen.closest('.inbox-actions').querySelector(':scope > summary');
        helpClose.hidden = false;
        helpOpen.addEventListener('click', function () {
            closeInboxMenus(false);
            if (!helpDialog.open) { helpDialog.show(); }
            helpClose.focus();
        });
        var dismissHelp = function () {
            helpDialog.close();
            // WebKit may restore the main skip destination when the menu that
            // opened Help is already closed. Return to its visible summary.
            helpReturn.focus();
        };
        helpClose.addEventListener('click', dismissHelp);
        helpDialog.addEventListener('close', function () {
            // The close event is queued: preserve focus if the user has already
            // moved to another control before it arrives.
            var focused = document.activeElement;
            if (!focused || focused === document.body || focused === document.documentElement || focused === helpOpen || helpDialog.contains(focused)) {
                helpReturn.focus();
            }
        });
        helpDialog.addEventListener('keydown', function (event) {
            if (event.key === 'Escape') { event.preventDefault(); dismissHelp(); }
        });
    }

    // Community Inbox — the bounded preview endpoint decorates canonical topic
    // links. Selection, cursor movement and actions all resolve back to native
    // forms/links, so the queue remains fully usable without this block.
    var inbox = document.querySelector('[data-inbox]');
    if (inbox && window.fetch && window.history) {
        var reading = inbox.querySelector('[data-inbox-reading]');
        var readingContent = inbox.querySelector('[data-inbox-reading-content]');
        var inboxList = inbox.querySelector('[data-inbox-list]');
        var threadList = inbox.querySelector('[data-inbox-thread-list]');
        var inboxBack = inbox.querySelector('[data-inbox-back]');
        var emptyHtml;
        var selectedLink = null;
        var cursorRow = null;
        var inboxRequest = null;
        var inboxRequestGeneration = 0;
        var inboxRequestTimer = null;
        var failedPreview = null;
        var inboxFeedback = inbox.querySelector('[data-inbox-feedback]');
        var inboxStatus = inbox.querySelector('[data-inbox-status]');
        var inboxRecovery = inbox.querySelector('[data-inbox-recovery]');
        var inboxRetry = inbox.querySelector('[data-inbox-retry]');
        var inboxFullTopic = inbox.querySelector('[data-inbox-full-topic]');
        var inboxReturnPreview = inbox.querySelector('[data-inbox-return-preview]');
        var idOf = function (href) { var match = href && href.match(/\/t\/(\d+)/); return match ? match[1] : null; };
        var setInboxFeedback = function (message, recover, announceOnly) {
            if (inboxFeedback) { inboxFeedback.classList.toggle('is-active', !!message && !announceOnly); }
            if (inboxStatus) {
                inboxStatus.classList.toggle('sr-only', !!announceOnly);
                inboxStatus.textContent = message || '';
            }
            if (inboxRecovery) { inboxRecovery.hidden = !recover; }
            if (inboxReturnPreview) { inboxReturnPreview.hidden = !recover || !readingContent || !readingContent.querySelector('[data-inbox-preview]'); }
        };
        var cancelInboxRequest = function () {
            inboxRequestGeneration++;
            window.clearTimeout(inboxRequestTimer);
            inboxRequestTimer = null;
            if (inboxRequest && typeof inboxRequest.abort === 'function') { inboxRequest.abort(); }
            inboxRequest = null;
            failedPreview = null;
            if (reading) { reading.removeAttribute('aria-busy'); }
            setInboxFeedback('');
            return inboxRequestGeneration;
        };
        var clearInboxRequest = function (generation, request) {
            if (generation === inboxRequestGeneration && inboxRequest === request) {
                window.clearTimeout(inboxRequestTimer);
                inboxRequestTimer = null;
                inboxRequest = null;
            }
        };
        var allRows = function () { return inboxList.querySelectorAll('[data-inbox-row]'); };
        var linkIn = function (row) { return row ? row.querySelector('[data-inbox-preview-url]') : null; };
        var rowForId = function (id) { return /^\d+$/.test(String(id || '')) ? inboxList.querySelector('[data-thread-id="' + id + '"]') : null; };
        var markActive = function (link) {
            Array.prototype.forEach.call(allRows(), function (row) {
                row.classList.toggle('is-active', !!link && linkIn(row) === link);
            });
        };
        var setCursor = function (row) {
            Array.prototype.forEach.call(allRows(), function (candidate) {
                candidate.classList.toggle('is-cursor', candidate === row);
            });
            cursorRow = row;
            if (!row) { return; }
            var link = linkIn(row);
            if (link) { selectedLink = link; }
            row.scrollIntoView({ block: 'nearest' });
        };
        // On a phone the page scrolls the queue, or the topic in its place. Each
        // keeps its own place on the page, and a new topic opens at its start.
        var phoneInbox = window.matchMedia('(max-width: 860px)');
        var places = { queue: 0, topic: 0 };
        var setMobileReading = function (open, isNew) {
            var wasOpen = reading.classList.contains('is-open');
            var place = window.scrollY;
            inboxList.classList.toggle('is-hidden', open);
            reading.classList.toggle('is-open', open);
            if (open && !panelIsOpen('reading')) { renderPanelState('reading', true); }
            if (!phoneInbox.matches) { return; }
            if (open !== wasOpen) {
                places[open ? 'queue' : 'topic'] = place;
                if (!isNew) { window.scrollTo(0, places[open ? 'topic' : 'queue']); }
            }
            if (isNew) {
                // Its start stands under whatever part of the header stays.
                var header = document.querySelector('body > .forum-bar');
                var covered = Math.max(0, header ? header.getBoundingClientRect().bottom : 0) - reading.getBoundingClientRect().top;
                if (covered > 0) { window.scrollBy(0, -covered); }
            }
        };
        function canReplaceReply() {
            var form = readingContent.querySelector('[data-reply-stage] form');
            if (!form) { return true; }
            var pending = form._rbUploadController && form._rbUploadController.blocksSubmit();
            var canLeave = form._rbDraftController ? form._rbDraftController.canLeave()
                : !(form.elements.body && form.elements.body.value);
            if (!pending && canLeave) { return true; }
            setMobileReading(true);
            // After a refused Back the browser still moves the page to where the
            // list was. The topic is what stays, so it is put back before it is drawn.
            var place = window.scrollY;
            window.requestAnimationFrame(function () { window.scrollTo(0, place); });
            setInboxFeedback(pending ? 'Finish or remove the pending image before leaving this reply.'
                : 'Unsaved in this tab. Keep writing, copy the text, or discard this reply before opening another topic.');
            var shown = readingContent.querySelector('[data-inbox-preview]');
            if (shown) {
                var url = new URL(window.location.href);
                url.searchParams.set('t', shown.dataset.inboxPreview);
                history.replaceState(history.state, '', url.toString());
            }
            return false;
        }
        var showEmpty = function (restoreFocus) {
            if (!canReplaceReply()) { return; }
            cancelInboxRequest();
            if (window.RetroBoardsComposer && typeof window.RetroBoardsComposer.destroyWithin === 'function') {
                window.RetroBoardsComposer.destroyWithin(readingContent);
            }
            readingContent.innerHTML = emptyHtml;
            reading.removeAttribute('aria-busy');
            reading.scrollTop = 0;
            markActive(null);
            setMobileReading(false);
            if (restoreFocus && selectedLink && document.documentElement.contains(selectedLink)) { selectedLink.focus(); }
            else if (restoreFocus) { (inboxList.querySelector('[data-inbox-empty-state]') || inboxList).focus(); }
        };
        var canonicalFallback = function (href) { window.location.href = href; };
        var showPreviewFailure = function (attempt, message) {
            failedPreview = attempt;
            reading.removeAttribute('aria-busy');
            // Leave the previous preview and any reply draft untouched. On a
            // phone, reveal the queue where the recovery commands live.
            setMobileReading(false);
            if (inboxFullTopic) { inboxFullTopic.setAttribute('href', attempt.canonical); }
            setInboxFeedback(message, true);
            // A retry briefly hides its own control while loading. Restore it
            // only if focus has not since moved to another usable control.
            if (attempt.restoreRetryFocus && inboxRetry && (document.activeElement === document.body || document.activeElement === document.documentElement)) { inboxRetry.focus(); }
        };
        var decrementUnreadBadge = function (badge, attribute, capped) {
            var count = parseInt(badge.getAttribute(attribute) || '', 10);
            if (isNaN(count) || count < 1) { return; }
            count--;
            nameCountedLink(badge, 'topic', count);
            if (count === 0) { badge.remove(); return; }
            var label = count + ' unread topic' + (count === 1 ? '' : 's');
            badge.setAttribute(attribute, String(count));
            badge.textContent = capped ? (count > 99 ? '99+' : String(count)) : count + ' unread';
            if (badge.hasAttribute('aria-label')) { badge.setAttribute('aria-label', label); }
            if (badge.hasAttribute('title')) { badge.setAttribute('title', label); }
        };
        var reconcileReadRow = function (sourceLink) {
            var row = sourceLink && sourceLink.closest ? sourceLink.closest('[data-inbox-row]') : null;
            if (!row || !row.classList.contains('thread-unread')) { return; }
            var queueUnread = row.getAttribute('data-inbox-unread') === '1';
            row.setAttribute('data-inbox-unread', '0');
            row.classList.remove('thread-unread');
            var readForm = row.querySelector('[data-inbox-action="read"]');
            if (readForm) {
                readForm.querySelector('input[name="state"]').value = 'unread';
                var readButton = readForm.querySelector('button[type="submit"]');
                var readLabel = readButton.querySelector('[data-read-label]');
                if (readLabel) {
                    // The toggle carries both states' marks (ADR 0072): show
                    // the one its new label names, as the server renders it.
                    readLabel.textContent = 'Mark unread';
                    Array.prototype.forEach.call(readButton.querySelectorAll('[data-read-mark]'), function (mark) {
                        mark.hidden = mark.getAttribute('data-read-mark') !== 'unread';
                    });
                } else {
                    readButton.textContent = 'Mark unread';
                }
            }
            var dot = row.querySelector('.unread-dot');
            if (dot) { dot.remove(); }
            if (queueUnread) {
                Array.prototype.forEach.call(document.querySelectorAll('[data-inbox-scope-count="unread"]'), function (count) {
                    var left = Math.max(0, (parseInt(count.textContent || '', 10) || 0) - 1);
                    count.textContent = String(left);
                    // An emptied scope recedes as the server renders one.
                    var choice = count.closest ? count.closest('a') : null;
                    if (choice && !choice.classList.contains('is-active')) { choice.classList.toggle('is-empty', left === 0); }
                });
                Array.prototype.forEach.call(document.querySelectorAll('[data-inbox-unread-count]'), function (badge) {
                    decrementUnreadBadge(badge, 'data-inbox-unread-count', badge.classList.contains('forum-bar-count'));
                });
                // The rail and topbar count the same queue. Keep both in step
                // after a preview marks a topic read, including accessible names.
                Array.prototype.forEach.call(document.querySelectorAll('.board-rail-item[data-board-slug]'), function (board) {
                    if (board.getAttribute('data-board-slug') !== row.getAttribute('data-board-slug')) { return; }
                    var badge = board.querySelector('[data-board-unread-count]');
                    if (badge) { decrementUnreadBadge(badge, 'data-board-unread-count', true); }
                });
            }
            if (queueUnread && inbox.getAttribute('data-inbox-scope') === 'unread') {
                var scopeCount = document.querySelector('[data-subheader] [data-inbox-current-count]');
                var remaining = scopeCount ? parseInt(scopeCount.textContent || '', 10) : NaN;
                if (!isNaN(remaining)) {
                    remaining = Math.max(0, remaining - 1);
                    Array.prototype.forEach.call(document.querySelectorAll('[data-subheader] [data-inbox-current-count]'), function (count) { count.textContent = String(remaining); });
                    Array.prototype.forEach.call(document.querySelectorAll('[data-subheader] [data-inbox-count-label]'), function (label) { label.textContent = remaining === 1 ? 'topic' : 'topics'; });
                    Array.prototype.forEach.call(document.querySelectorAll('.inbox-view-bar summary[aria-label^="Show:"]'), function (summary) {
                        summary.setAttribute('aria-label', summary.getAttribute('aria-label').replace(/, \d+ topics?/, ', ' + remaining + (remaining === 1 ? ' topic' : ' topics')));
                    });
                }
                var readPageForm = document.querySelector('[data-subheader] .inbox-mark-all');
                if (readPageForm) {
                    Array.prototype.forEach.call(readPageForm.querySelectorAll('input[name="thread_ids[]"]'), function (field) {
                        if (field.value === row.getAttribute('data-thread-id')) { field.remove(); }
                    });
                    if (!readPageForm.querySelector('input[name="thread_ids[]"]')) { readPageForm.remove(); }
                }
                row.remove();
                if (selectionAnchor && !selectionAnchor.isConnected) { selectionAnchor = null; }
                selections = selections.filter(function (box) { return box.isConnected; });
                syncSelection();
                var shownCount = inbox.querySelector('.inbox-shown-count');
                if (shownCount) { shownCount.textContent = 'Showing ' + allRows().length + ' of ' + remaining + ' topics'; }
                if (cursorRow === row) { cursorRow = null; }
                if (!allRows().length) {
                    if (threadList) { threadList.hidden = true; }
                    if (selectAll) { selectAll.closest('label').hidden = true; }
                    if (sweep) { sweep.hidden = true; }
                    if (shownCount) { shownCount.hidden = true; }
                    var emptyTemplate = inbox.querySelector(remaining === 0 ? '[data-inbox-empty-template]' : '[data-inbox-page-read-template]');
                    if (emptyTemplate) { inboxList.appendChild(emptyTemplate.content.cloneNode(true)); }
                }
            }
        };
        var loadThread = function (link, push, focus, historyTarget) {
            if (!canReplaceReply()) { return; }
            var canonical = link ? link.getAttribute('href') : historyTarget && historyTarget.href;
            var endpoint = link ? link.getAttribute('data-inbox-preview-url') : historyTarget && historyTarget.endpoint;
            if (!canonical || !endpoint) { canonicalFallback(canonical || '/inbox'); return; }
            var focusOrigin = document.activeElement;
            var restoreRetryFocus = document.activeElement === inboxRetry;
            var generation = cancelInboxRequest();
            var request = window.AbortController ? new window.AbortController() : null;
            inboxRequest = request;
            var attempt = { link: link, push: push, focus: focus, historyTarget: historyTarget, canonical: canonical, restoreRetryFocus: restoreRetryFocus };
            reading.setAttribute('aria-busy', 'true');
            setInboxFeedback('Loading topic…');
            inboxRequestTimer = window.setTimeout(function () {
                if (generation !== inboxRequestGeneration) { return; }
                cancelInboxRequest();
                showPreviewFailure(attempt, 'This topic is taking longer than expected. Try again, or open the full topic.');
            }, 15000);
            var options = { headers: { 'X-Requested-With': 'XMLHttpRequest' }, credentials: 'same-origin' };
            if (request) { options.signal = request.signal; }
            fetch(endpoint, options).then(function (response) {
                if (generation !== inboxRequestGeneration) { return null; }
                if (response.redirected || response.status === 401 || response.status === 403 || response.status === 404) {
                    cancelInboxRequest();
                    canonicalFallback(canonical);
                    return null;
                }
                if (!response.ok) {
                    clearInboxRequest(generation, request);
                    showPreviewFailure(attempt, response.status === 429 ? 'Too many requests. Wait a moment, then try again.' : "Couldn't load this topic. Try again, or open the full topic.");
                    return null;
                }
                return response.text();
            }).then(function (html) {
                if (generation !== inboxRequestGeneration || html === null) { return; }
                var probe = document.createElement('template');
                probe.innerHTML = html;
                var preview = probe.content.querySelector('[data-inbox-preview]');
                if (!preview || preview.getAttribute('data-inbox-preview') !== idOf(canonical)) {
                    clearInboxRequest(generation, request);
                    showPreviewFailure(attempt, "Couldn't load this topic. Try again, or open the full topic.");
                    return;
                }
                // A keyboard-initiated replacement keeps its place. A member
                // who moved to another control while loading keeps that focus.
                if (!canReplaceReply()) {
                    clearInboxRequest(generation, request);
                    reading.removeAttribute('aria-busy');
                    return;
                }
                var restoreFocus = focus && document.activeElement === focusOrigin;
                if (window.RetroBoardsComposer && typeof window.RetroBoardsComposer.destroyWithin === 'function') {
                    window.RetroBoardsComposer.destroyWithin(readingContent);
                }
                readingContent.innerHTML = html;
                if (window.RetroBoardsComposer && typeof window.RetroBoardsComposer.enhanceWithin === 'function') {
                    window.RetroBoardsComposer.enhanceWithin(readingContent);
                }
                // The queue's entry in the history keeps the page where it is now.
                if (push) {
                    var id = idOf(canonical);
                    var url = new URL(window.location.href);
                    if (id) { url.searchParams.set('t', id); }
                    try { history.pushState({ rbInboxTopic: true, href: canonical, endpoint: endpoint }, '', url.toString()); }
                    catch (error) { /* The preview remains usable when history is unavailable. */ }
                }
                selectedLink = link || null;
                reconcileReadRow(link);
                markActive(link);
                setMobileReading(true, true);
                reading.removeAttribute('aria-busy');
                reading.scrollTop = 0;
                if (restoreFocus) {
                    var heading = readingContent.querySelector('h2, h1');
                    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus(); }
                    else { reading.focus(); }
                }
                clearInboxRequest(generation, request);
                var emptyState = inboxList.querySelector('[data-inbox-empty-state] .inbox-empty-title');
                setInboxFeedback(emptyState ? emptyState.textContent : 'Topic loaded.', false, true);
            }).catch(function (error) {
                if (generation !== inboxRequestGeneration || (error && error.name === 'AbortError')) { return; }
                clearInboxRequest(generation, request);
                showPreviewFailure(attempt, navigator.onLine === false ? "You're offline. Reconnect and try again." : "Couldn't load this topic. Try again, or open the full topic.");
            });
        };

        if (reading && readingContent && inboxList) {
            var keyboardHelp = document.querySelector('[data-inbox-keyboard-help]');
            if (keyboardHelp) { keyboardHelp.hidden = false; }
            // Enhanced forms decide whether to navigate in their submit handlers.
            // Only native submissions own the next page and invalidate previews
            // before an access error can trigger a competing canonical fallback.
            document.addEventListener('submit', function (event) {
                if (!event.defaultPrevented) { cancelInboxRequest(); }
            });
            window.addEventListener('pagehide', cancelInboxRequest);
            if (inboxRetry) {
                inboxRetry.addEventListener('click', function () {
                    var attempt = failedPreview;
                    if (attempt) { loadThread(attempt.link, attempt.push, attempt.focus, attempt.historyTarget); }
                });
            }
            if (inboxReturnPreview) {
                inboxReturnPreview.addEventListener('click', function () {
                    var preview = readingContent.querySelector('[data-inbox-preview]');
                    if (!preview) { return; }
                    cancelInboxRequest();
                    var id = preview.getAttribute('data-inbox-preview');
                    var row = rowForId(id);
                    var link = linkIn(row);
                    selectedLink = link;
                    setCursor(row);
                    markActive(link);
                    // Retain the same composer and DOM, even if reading removed
                    // its originating Unread row from the queue.
                    setMobileReading(true);
                    var url = new URL(window.location.href);
                    if (url.searchParams.get('t') !== id) {
                        var canonical = preview.querySelector('.inbox-preview-open');
                        url.searchParams.set('t', id);
                        try {
                            history.replaceState({ rbInboxTopic: true, href: canonical ? canonical.getAttribute('href') : '/t/' + id, endpoint: '/inbox/preview/' + id }, '', url.toString());
                        } catch (error) { /* The retained draft remains usable without history. */ }
                    }
                    var heading = preview.querySelector('h2, h1');
                    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus(); }
                    else { reading.focus(); }
                    setInboxFeedback('Previous topic restored.', false, true);
                });
            }
            var initialUrl = new URL(window.location.href);
            // Validation re-renders at the POST route. Preview history still
            // belongs to the server's canonical Inbox view and page.
            if (initialUrl.pathname !== '/inbox' && inbox.getAttribute('data-inbox-url')) {
                initialUrl = new URL(inbox.getAttribute('data-inbox-url'), window.location.href);
            }
            try { history.replaceState(initialUrl.searchParams.has('t') ? { rbInboxDirect: true } : { rbInboxList: true }, '', initialUrl.toString()); }
            catch (error) { /* History can be unavailable in privacy modes. */ }

            document.addEventListener('keydown', function (event) {
                if (event.ctrlKey || event.metaKey || event.altKey || editableTarget(event.target)) { return; }
                // Nothing fires from inside an open menu or dialog — the account
                // menu included — where e or s would mark or star a topic out of sight.
                if (event.target.closest && event.target.closest('details[open], [role="dialog"], dialog[open]')) { return; }
                // Only the focused topic link or preview/navigation surface owns
                // these keys. Buttons, content links and member chrome do not.
                var focusedRow = event.target.closest ? event.target.closest('[data-inbox-row]') : null;
                var topicFocus = focusedRow && inboxList.contains(focusedRow) && linkIn(focusedRow) === event.target;
                var preview = readingContent.querySelector('[data-inbox-preview]');
                var previewFocus = event.target === reading || (preview && event.target === preview.querySelector('h2, h1'));
                if (!topicFocus && !previewFocus && event.target !== inboxList) { return; }
                var activeRow = topicFocus ? focusedRow : previewFocus && preview ? rowForId(preview.getAttribute('data-inbox-preview')) : null;
                var rows = Array.prototype.slice.call(allRows());
                if (!rows.length) { return; }
                if (event.key === 'j' || event.key === 'k') {
                    event.preventDefault();
                    var index = rows.indexOf(inboxRequest && previewFocus ? cursorRow : activeRow);
                    index = event.key === 'j' ? Math.min(rows.length - 1, index + 1) : Math.max(0, index < 0 ? 0 : index - 1);
                    setCursor(rows[index]);
                    var nextLink = linkIn(rows[index]);
                    if (topicFocus || event.target === inboxList) { nextLink.focus(); }
                    loadThread(nextLink, false, true);
                    return;
                }
                // Reading can remove its Unread row. Never redirect a topic
                // action to an unrelated row left behind in the queue.
                if (!activeRow) { return; }
                var activeLink = linkIn(activeRow);
                if (event.key === 'Enter' || event.key.toLowerCase() === 'o') {
                    // Enter on a focused control is that control's: the cursor is not
                    // focus, and taking it opened the cursor topic instead of Log out,
                    // a rail link or the skip link. A row's own topic link still opens
                    // in the pane — its native click reaches the list's click handler.
                    if (event.key === 'Enter' && activationTarget(event.target)) { return; }
                    event.preventDefault();
                    setCursor(activeRow);
                    loadThread(activeLink, true, true);
                } else if (event.key.toLowerCase() === 'e') {
                    var readForm = activeRow.querySelector('[data-inbox-action="read"]');
                    if (readForm) { event.preventDefault(); readForm.requestSubmit(); }
                } else if (event.key.toLowerCase() === 's') {
                    var starForm = activeRow.querySelector('[data-inbox-action="star"]');
                    if (starForm) { event.preventDefault(); starForm.requestSubmit(); }
                } else if (event.key === '#') {
                    var snoozeForm = activeRow.querySelector('[data-inbox-action="snooze"][data-inbox-snooze="tomorrow"]');
                    if (snoozeForm) { event.preventDefault(); snoozeForm.requestSubmit(); }
                }
            });

            inboxList.addEventListener('click', function (event) {
                if (!event.target.closest) { return; }
                var link = event.target.closest('[data-inbox-preview-url]');
                if (!link) {
                    // The whole row reads its topic, as a mail client's does: the
                    // excerpt, the meta line and the row's empty space open the
                    // preview its title opens. Controls keep their own clicks, and
                    // selecting a phrase of the excerpt is not a request to open it.
                    // The title stays the one link, for keyboards and readers alike.
                    var row = event.target.closest('[data-inbox-row]');
                    if (!row || event.target.closest('a[href], button, input, label, select, textarea, summary, details, form')) { return; }
                    if (window.getSelection && String(window.getSelection()) !== '') { return; }
                    link = linkIn(row);
                }
                if (!link || !inboxList.contains(link)) { return; }
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
                event.preventDefault();
                setCursor(link.closest('[data-inbox-row]'));
                loadThread(link, true, true);
            });

            var selections = Array.prototype.slice.call(inbox.querySelectorAll('[data-inbox-select]'));
            var selectAll = inbox.querySelector('[data-inbox-select-all]');
            var sweep = inbox.querySelector('[data-inbox-sweep]');
            var selectionLabel = inbox.querySelector('[data-inbox-selection-label]');
            var clearSelection = inbox.querySelector('[data-inbox-clear-selection]');
            var selectionAnchor = null;
            var syncSelection = function () {
                var count = selections.filter(function (box) { return box.checked; }).length;
                if (sweep) { sweep.classList.toggle('is-active', count > 0); }
                if (selectionLabel) { selectionLabel.textContent = count ? count + ' selected' : 'Selected topics'; }
                if (selectAll) {
                    selectAll.checked = selections.length > 0 && count === selections.length;
                    selectAll.indeterminate = count > 0 && count < selections.length;
                }
            };
            selections.forEach(function (box) {
                box.addEventListener('click', function (event) {
                    var index = selections.indexOf(box);
                    var anchorIndex = selections.indexOf(selectionAnchor);
                    if (event.shiftKey && index >= 0 && anchorIndex >= 0) {
                        var start = Math.min(index, anchorIndex);
                        var end = Math.max(index, anchorIndex);
                        for (var offset = start; offset <= end; offset++) { selections[offset].checked = box.checked; }
                    }
                    selectionAnchor = box;
                    syncSelection();
                });
                box.addEventListener('change', syncSelection);
            });
            if (selectAll) {
                selectAll.addEventListener('change', function () {
                    selections.forEach(function (box) { box.checked = selectAll.checked; });
                    syncSelection();
                });
            }
            // A phone shows the checkboxes while Select is on. Leaving it drops the
            // selection, so no topic stays selected out of sight.
            var selectMode = document.querySelector('[data-inbox-select-mode]');
            if (selectMode) {
                selectMode.addEventListener('change', function () {
                    if (selectMode.checked) { return; }
                    selections.forEach(function (box) { box.checked = false; });
                    syncSelection();
                });
            }
            if (clearSelection) {
                clearSelection.hidden = false;
                clearSelection.addEventListener('click', function () {
                    selections.forEach(function (box) { box.checked = false; });
                    closeInboxMenus(false);
                    syncSelection();
                    if (selectAll) { selectAll.focus(); }
                });
            }
            syncSelection();

            if (inboxBack) {
                inboxBack.addEventListener('click', function () {
                    if (history.state && history.state.rbInboxTopic) { cancelInboxRequest(); history.back(); return; }
                    var url = new URL(window.location.href);
                    url.searchParams.delete('t');
                    try { history.replaceState({ rbInboxList: true }, '', url.toString()); } catch (error) { /* ignore */ }
                    showEmpty(true);
                });
            }
            window.addEventListener('popstate', function () {
                var id = new URL(window.location.href).searchParams.get('t');
                if (!id) { showEmpty(true); return; }
                var row = rowForId(id);
                var link = linkIn(row);
                if (link) { setCursor(row); loadThread(link, false, true); }
                else {
                    var state = history.state || {};
                    if (
                        state.rbInboxTopic
                        && typeof state.href === 'string'
                        && typeof state.endpoint === 'string'
                    ) {
                        loadThread(null, false, true, state);
                    } else {
                        canonicalFallback('/t/' + encodeURIComponent(id));
                    }
                }
            });
            var previewPrompt = readingContent.querySelector('[data-inbox-preview-prompt]');
            if (previewPrompt) { previewPrompt.textContent = previewPrompt.getAttribute('data-inbox-preview-prompt'); }
            emptyHtml = readingContent.innerHTML;

            var initialId = initialUrl.searchParams.get('t');
            if (initialId) {
                var initialRow = rowForId(initialId);
                var initialLink = linkIn(initialRow);
                if (initialLink) { setCursor(initialRow); loadThread(initialLink, false, true); }
                else { canonicalFallback('/t/' + encodeURIComponent(initialId)); }
            }
        }
    }

    // Enhance the native board-change POST in place so the live draft follows the picker.
    var composeSurface = document.querySelector('[data-compose]');
    if (composeSurface && window.history) {
        var composeSelect = composeSurface.querySelector('[data-compose-board-select]');
        var composeForm = composeSurface.querySelector('[data-composer-context="new_thread"]');
        // The native body is usable before the optional editor finishes loading.
        // Resolve the active editor at the keypress so an upgrade keeps working too.
        var composeTitle = composeForm && composeForm.querySelector('[data-compose-title]');
        if (composeTitle) {
            composeTitle.addEventListener('keydown', function (event) {
                // Safari ends a composition before it reports the Return that
                // accepted the word. Only the key code still says so.
                if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) { return; }
                event.preventDefault();
                if (composeForm.hasAttribute('data-writing-preview-open') && window.matchMedia('(max-width: 860px)').matches) {
                    composeForm.querySelector('.composer-preview-toggle').click();
                } else if (composeForm._rbComposerAdapter) {
                    composeForm._rbComposerAdapter.focus();
                } else {
                    composeForm.elements.body.focus();
                }
            });
        }
        var composeReturn = composeForm && composeForm.querySelector('input[name="return"]');
        var composeName = composeSurface.querySelector('[data-compose-board-name]');
        var composeDestination = composeSurface.querySelector('[data-compose-details-dest]');
        var composeMark = composeSurface.querySelector('[data-compose-details-mark]');
        var composeHelper = composeSurface.querySelector('[data-compose-board-helper]');
        // The server's canonical, alias-resolved tag prefill (tag=… or tags=…),
        // kept in the address when the board changes so a reload keeps it.
        var composeTagQuery = composeSurface.getAttribute('data-compose-tag-query') || '';
        var composePickers = document.querySelectorAll('[data-compose-board-picker]');
        var optionBySlug = function (slug) {
            if (!composeSelect) { return null; }
            for (var i = 0; i < composeSelect.options.length; i++) {
                if (composeSelect.options[i].getAttribute('data-board-slug') === slug) { return composeSelect.options[i]; }
            }
            return null;
        };
        var syncCompose = function (option, replaceUrl) {
            if (!option || option.disabled && option.value !== '') { return; }
            var slug = option.getAttribute('data-board-slug') || '';
            var name = option.getAttribute('data-board-name') || option.textContent || '';
            composeSelect.value = option.value;
            composeSurface.setAttribute('data-compose-selected-board', slug);
            if (composeForm) { composeForm.setAttribute('data-composer-target-id', option.value); }
            if (composeDestination) { composeDestination.textContent = option.value ? name : 'Choose a board'; }
            if (composeMark) { composeMark.textContent = option.value ? '#' : ''; }
            if (composeName) { composeName.textContent = option.value ? 'Posting to ' + name : 'Choose a board'; }
            if (composeHelper) {
                var helperText = option.getAttribute('data-board-helper') || '';
                composeHelper.textContent = helperText;
                composeHelper.hidden = option.value === '' || helperText === '';
            }
            Array.prototype.forEach.call(composePickers, function (picker) {
                var active = picker.getAttribute('data-compose-board-picker') === slug;
                picker.classList.toggle('is-active', active);
                picker.setAttribute('aria-pressed', active ? 'true' : 'false');
                // Keep the destination note beside the board that receives the
                // topic after either the select or the rail changes it.
                var note = picker.querySelector('.board-rail-note');
                if (active && !note) {
                    note = document.createElement('span');
                    note.className = 'board-rail-note';
                    note.textContent = 'posting here';
                    picker.appendChild(note);
                } else if (!active && note) {
                    note.remove();
                }
            });
            var anonymousAllowed = option.getAttribute('data-board-anonymous') === '1';
            Array.prototype.forEach.call(composeSurface.querySelectorAll('[data-compose-anonymous]'), function (control) {
                control.hidden = !anonymousAllowed;
                var checkbox = control.querySelector('input[type="checkbox"]');
                if (checkbox) { checkbox.disabled = !anonymousAllowed; if (!anonymousAllowed) { checkbox.checked = false; } }
            });
            if (replaceUrl && slug) {
                var url = '/compose?board=' + encodeURIComponent(slug);
                if (composeReturn) { url += '&return=' + encodeURIComponent(composeReturn.value); }
                if (composeTagQuery !== '') { url += '&' + composeTagQuery; }
                history.replaceState(history.state, '', url);
            }
            // A restore/initial render is never a member edit.
            if (replaceUrl) { composeSelect.dispatchEvent(new Event('input', { bubbles: true })); }
        };
        if (composeSelect) {
            composeSurface.querySelector('[data-compose-board-switch-native]').hidden = true;
            composeForm.addEventListener('rb:draft-fields-restored', function () {
                syncCompose(composeSelect.options[composeSelect.selectedIndex], false);
            });
            composeSelect.addEventListener('change', function () { syncCompose(composeSelect.options[composeSelect.selectedIndex], true); });
            syncCompose(composeSelect.options[composeSelect.selectedIndex], false);
        }
        Array.prototype.forEach.call(composePickers, function (picker) {
            picker.addEventListener('click', function (event) {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
                var option = optionBySlug(picker.getAttribute('data-compose-board-picker'));
                if (!option || option.disabled) { return; }
                event.preventDefault();
                composeSelect.value = option.value;
                composeSelect.dispatchEvent(new Event('change', { bubbles: true }));
            });
        });
    }

    // The reply dock's expand/minimize state lives in composer.js: deciding
    // whether an expanded dock may fold back up needs the active adapter's
    // canonical Markdown (the hidden textarea lags behind the Milkdown document),
    // which only the composer enhancement owns. The Community Inbox already
    // re-enhances injected topics through RetroBoardsComposer.enhanceWithin.

    // Mobile navigation drawer (Phase 4): the sidebar rail slides in over a scrim
    // on small screens. Without JS the rail simply stacks above the content (the
    // server-rendered nav stays reachable). With scripting enabled CSS already
    // supplies the drawer and fragment links. Enhancement owns focus while the
    // main page is covered, and gives it back before the drawer becomes hidden.
    var navToggle = document.querySelector('[data-nav-toggle]');
    var navScrim = document.querySelector('[data-nav-scrim]');
    var sidebar = document.querySelector('[data-sidebar]');
    var identityMenu = document.querySelector('details.identity-menu');
    var identitySeat = identityMenu && identityMenu.querySelector(':scope > summary');
    if (navToggle && sidebar) {
        var navViewport = window.matchMedia('(max-width: 860px)');
        var navMain = document.getElementById('main');
        var navMainWasInert = false;
        var navOpenWidth, navOpenTop;
        var restoreNavFocus = function () {
            // The opener scrolls away in short landscape. Keep the reader
            // in the visible content instead of focusing a hidden control.
            // A pinned header brings the opener's row back for a keyboard
            // reader (phone.css), so there it can always take focus.
            var rect = navToggle.getBoundingClientRect();
            var pinned = memberBar && getComputedStyle(memberBar).position === 'sticky';
            var target = rect.height && (pinned || (rect.top >= 0 && rect.bottom <= window.innerHeight)) ? navToggle : navMain;
            if (target) { target.focus({ preventScroll: true }); }
            // After a tap that row stays away. The sections beside it are on
            // screen, and from there the next Tab leaves the page where it is.
            if (target === navToggle && navToggle.getBoundingClientRect().bottom < 1) {
                var section = memberBar.querySelector('.forum-bar-surface.is-active') || memberBar.querySelector('.forum-bar-surface');
                if (section) { section.focus({ preventScroll: true }); }
            }
        };
        window.addEventListener('resize', function () {
            // Some mobile browsers reset the document to the top on rotation.
            // Recover only that reset while the drawer still covers the page.
            if (!navViewport.matches || !document.body.classList.contains('nav-open') || navOpenWidth === window.innerWidth) { return; }
            if (navOpenTop > 0 && window.scrollY === 0) {
                window.scrollTo({ top: navOpenTop, behavior: 'instant' });
            }
            navOpenWidth = window.innerWidth;
            navOpenTop = window.scrollY;
            nameInMenu();
        });
        var navLastFocused = document.activeElement;
        document.addEventListener('focusin', function (e) {
            if (e.target !== document.body) { navLastFocused = e.target; }
        });
        var navName = sidebar.querySelector('.nav-drawer-name');
        var headerName = document.querySelector('.forum-bar-wordmark');
        var headerMark = document.querySelector('.forum-bar-mark');
        // The header right above the menu names the forum. The menu does it only
        // where the header cuts the name short, or has room for the mark alone.
        var nameInMenu = function () {
            if (!navName || !headerName) { return; }
            var shown = headerName.getClientRects().length > 0;
            var markAlone = !shown && !!headerMark && headerMark.getClientRects().length > 0;
            navName.hidden = !markAlone && headerName.scrollWidth <= headerName.clientWidth;
        };
        var nativeNavOpen = window.location.hash === '#' + sidebar.id;
        var navFallbackFocused = document.activeElement && document.activeElement.matches('[data-nav-fallback], [data-nav-close]');
        var setNav = function (open, restoreFocus) {
            open = !!open && navViewport.matches;
            var wasOpen = document.body.classList.contains('nav-open');
            if (open && identityMenu) { identityMenu.open = false; }
            if (navMain && open && !wasOpen) {
                navMainWasInert = navMain.inert;
                navMain.inert = true;
            } else if (navMain && !open && wasOpen) {
                navMain.inert = navMainWasInert;
            }
            document.body.classList.toggle('nav-open', open);
            navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            navToggle.setAttribute('aria-label', open ? 'Close board rail' : 'Open board rail');
            if (navScrim) { navScrim.hidden = !open; }
            if (open && !wasOpen) {
                nameInMenu();
                navOpenWidth = window.innerWidth;
                navOpenTop = window.scrollY;
                var stops = overlayTabStops(sidebar);
                // Keep a usable native drawer control focused when a delayed
                // bundle adopts the fragment fallback that is already open.
                if (stops.indexOf(document.activeElement) === -1) { (stops[0] || sidebar).focus(); }
            } else if (!open && wasOpen && restoreFocus !== false) {
                restoreNavFocus();
            }
        };
        navToggle.addEventListener('click', function () {
            setNav(!document.body.classList.contains('nav-open'));
        });
        if (identitySeat) {
            identitySeat.addEventListener('click', function () {
                if (!identityMenu.open && navViewport.matches) {
                    // Release the drawer's Tab trap before the native summary opens.
                    setNav(false, false);
                    identitySeat.focus({ preventScroll: true });
                }
            });
        }
        if (navScrim) { navScrim.addEventListener('click', function () { setNav(false); }); }
        document.addEventListener('keydown', function (e) {
            if (!document.body.classList.contains('nav-open')) { return; }
            if (e.key === 'Escape') { e.preventDefault(); setNav(false); }
            if (e.key === 'Tab') { wrapOverlayTab(e, sidebar, true); }
        });
        // Closing the drawer after following a rail link keeps the next page clean.
        if (sidebar) {
            sidebar.addEventListener('click', function (e) {
                var close = e.target.closest && e.target.closest('[data-nav-close]');
                if (close) { e.preventDefault(); }
                if (e.target.closest && e.target.closest('a')) { setNav(false, !!close); }
            });
        }
        document.body.setAttribute('data-nav-ready', '1');
        navToggle.hidden = false;
        setNav(!!nativeNavOpen);
        if (nativeNavOpen) { clearDrawerFragment(sidebar.id); }
        if (navFallbackFocused && !document.body.classList.contains('nav-open')) { restoreNavFocus(); }
        navViewport.addEventListener('change', function () {
            // Some engines blur a CSS-hidden control before firing this change.
            var focused = document.activeElement === document.body ? navLastFocused : document.activeElement;
            var focusedInRail = sidebar.contains(focused);
            var focusedOnOpener = focused === navToggle;
            setNav(false, false);
            if (navViewport.matches && focusedInRail) {
                restoreNavFocus();
            } else if (!navViewport.matches && (focusedOnOpener
                || (focusedInRail && getComputedStyle(sidebar).display === 'none')
                // The drawer's close control has no desktop counterpart.
                || (focusedInRail && focused.getClientRects().length === 0))) {
                var stops = overlayTabStops(sidebar);
                if (getComputedStyle(sidebar).display !== 'none') {
                    (stops[0] || sidebar).focus({ preventScroll: true });
                } else if (navMain) {
                    navMain.setAttribute('tabindex', '-1');
                    navMain.focus({ preventScroll: true });
                }
            }
        });
    }

    // Board view choices are native forms/links. On a phone, enhance the
    // disclosure as a modal sheet while keeping its summary as the close path.
    var directorySheet = document.querySelector('[data-directory-view-sheet]');
    if (directorySheet) {
        var directoryShell = directorySheet.closest('[data-directory-view-shell]');
        var directorySummary = directorySheet.querySelector(':scope > summary');
        var directoryPanel = directorySheet.querySelector('.directory-viewbar-mobile-panel');
        var directoryViewport = window.matchMedia('(max-width: 860px)');
        var directorySheetOpen = false;
        var directoryInert = [];
        var directoryLastFocus = document.activeElement;

        var positionDirectorySheet = function () {
            if (!directorySheetOpen) { return; }
            directorySheet.style.setProperty('--directory-view-summary-height', Math.ceil(directorySummary.getBoundingClientRect().height) + 'px');
            directorySheet.style.setProperty('--directory-view-panel-height', Math.ceil(directoryPanel.getBoundingClientRect().height) + 'px');
        };
        var setDirectorySheet = function (open, restoreFocus) {
            open = !!open && directoryViewport.matches;
            directorySheet.open = open;
            if (open === directorySheetOpen) { return; }
            directorySheetOpen = open;
            document.body.classList.toggle('directory-view-open', open);
            if (open) {
                // Inert only siblings of the dialog's ancestor chain. Inerting
                // main itself would also disable the sheet it contains.
                var branch = directoryShell;
                while (branch.parentElement && branch !== document.body) {
                    Array.prototype.forEach.call(branch.parentElement.children, function (sibling) {
                        if (sibling !== branch && !sibling.inert) {
                            directoryInert.push(sibling);
                            sibling.inert = true;
                        }
                    });
                    branch = branch.parentElement;
                }
                directoryShell.setAttribute('role', 'dialog');
                directoryShell.setAttribute('aria-modal', 'true');
                directoryShell.setAttribute('aria-label', 'Board view');
                positionDirectorySheet();
                var current = directorySheet.querySelector('.directory-viewbar__choices [aria-pressed="true"], .directory-viewbar__choices [aria-current="true"]');
                (current || directorySummary).focus();
            } else {
                directoryInert.forEach(function (element) { element.inert = false; });
                directoryInert = [];
                directoryShell.removeAttribute('role');
                directoryShell.removeAttribute('aria-modal');
                directoryShell.removeAttribute('aria-label');
                if (restoreFocus !== false && visible(directorySummary)) { directorySummary.focus(); }
            }
        };
        directorySummary.addEventListener('click', function (event) {
            if (!directoryViewport.matches) { return; }
            event.preventDefault();
            // Native toggle is asynchronous; act now so a quick Enter/Tab sees
            // the revealed controls and their focus boundary in the same task.
            setDirectorySheet(!directorySheet.open);
        });
        directorySheet.addEventListener('toggle', function () { setDirectorySheet(directorySheet.open); });
        directorySheet.addEventListener('click', function (event) {
            if (directorySheetOpen && event.target === directorySheet) { setDirectorySheet(false); }
        });
        document.addEventListener('focusin', function (event) { directoryLastFocus = event.target; });
        document.addEventListener('keydown', function (event) {
            if (!directorySheetOpen) { return; }
            if (event.key === 'Escape') {
                event.preventDefault();
                setDirectorySheet(false);
            } else if (event.key === 'Tab') {
                wrapOverlayTab(event, directoryShell, true);
            }
        });
        directoryViewport.addEventListener('change', function () {
            // A browser may blur the newly hidden controls before this event.
            var active = document.activeElement === document.body ? directoryLastFocus : document.activeElement;
            var fromSheet = directoryShell.contains(active);
            // Printed again with every choice, so it is looked up when needed.
            var directoryWideBar = document.querySelector('.directory-viewbar');
            var fromWideBar = directoryWideBar && directoryWideBar.contains(active);
            var sort = active && active.getAttribute('data-directory-sort-option');
            var peek = active && active.getAttribute('data-directory-peek-option');
            setDirectorySheet(false, false);
            if (directoryViewport.matches && fromWideBar) {
                directorySummary.focus();
            } else if (!directoryViewport.matches && fromSheet && directoryWideBar) {
                var equivalent = sort !== null
                    ? directoryWideBar.querySelector('[data-directory-sort-option="' + sort + '"]')
                    : peek !== null
                        ? directoryWideBar.querySelector('[data-directory-peek-option="' + peek + '"]')
                        : directoryWideBar.querySelector('[aria-pressed="true"], [aria-current="true"]');
                if (equivalent) { equivalent.focus(); }
            }
        });
        window.addEventListener('resize', positionDirectorySheet);
        if (window.ResizeObserver) {
            var directoryObserver = new ResizeObserver(positionDirectorySheet);
            directoryObserver.observe(directorySummary);
            directoryObserver.observe(directoryPanel);
        }
        directorySummary.setAttribute('aria-haspopup', 'dialog');
        directorySheet.setAttribute('data-directory-view-ready', '1');
        setDirectorySheet(directorySheet.open, false);
    }

    // The phone bar gives the primary routes their own row under the lockup and
    // the account controls (ADR 0042), and CSS draws that row last. The reading
    // and focus order follow it here, so Tab and a screen reader's swipe move
    // row by row instead of dropping from the lockup to the routes and climbing
    // back to search. A desktop bar stacked for enlarged text draws the same
    // second row and takes the same order. Otherwise, above the drawer
    // breakpoint, the routes return beside the lockup, where the desktop bar
    // draws them. Without JavaScript the order stays the desktop one, which is
    // still complete.
    var forumBar = document.querySelector('.forum-bar');
    var barRoutes = forumBar && forumBar.querySelector(':scope > .forum-bar-surfaces');
    var barLockup = forumBar && forumBar.querySelector(':scope > .forum-bar-lockup');
    if (barRoutes && barLockup) {
        var phoneBar = window.matchMedia('(max-width: 860px)');
        var placeRoutes = function () {
            var focused = barRoutes.contains(document.activeElement) ? document.activeElement : null;
            var routesLast = phoneBar.matches || forumBar.hasAttribute('data-bar-stacked');
            if (routesLast && forumBar.lastElementChild !== barRoutes) {
                forumBar.appendChild(barRoutes);
            } else if (!routesLast && barLockup.nextElementSibling !== barRoutes) {
                barLockup.after(barRoutes);
            }
            if (focused && document.activeElement !== focused) { focused.focus(); }
        };
        placeMemberRoutes = placeRoutes;
        placeRoutes();
        phoneBar.addEventListener('change', placeRoutes);
    }

    // The admin console has no navigation JavaScript. Its area tier scrolls
    // horizontally on desktop; a native disclosure names the current area on
    // narrow screens. Section tabs wrap, so the console nav behaves
    // identically with scripting disabled (ADMIN.md §9.4, amended by ADR 0024).
    // The former grouped-rail drawer, its scrim and its focus trap were removed
    // with the rail itself rather than left as dead chrome.

    // The recent-activity table keeps its semantic scroll region. On narrow
    // screens this removes the directional cue and edge fade at the true end.
    Array.prototype.forEach.call(document.querySelectorAll('[data-overflow-cue]'), function (shell) {
        var region = shell.querySelector('[data-overflow-region]');
        if (!region) { return; }
        var updateOverflowCue = function () {
            var max = Math.max(0, region.scrollWidth - region.clientWidth);
            shell.classList.toggle('is-unneeded', max <= 1);
            shell.classList.toggle('is-at-end', max > 1 && region.scrollLeft >= max - 2);
        };
        region.addEventListener('scroll', updateOverflowCue, { passive: true });
        window.addEventListener('resize', updateOverflowCue);
        window.requestAnimationFrame(updateOverflowCue);
    });

    // Board identity condenses into a sticky bar once the slab scrolls under the
    // topbar. The Topics heading can gain a line as its controls wrap.
    var boardView = document.querySelector('.board-view');
    var boardSlab = document.querySelector('[data-board-identity]');
    var boardTopicsHeading = boardView && boardView.querySelector('.board-topics-heading');
    if (boardTopicsHeading && window.ResizeObserver) {
        syncTopicsHeight = function () {
            // At the bottom, Topics sticks only as far as its section ends.
            // Leave a 44px control clear above the space below pagination,
            // or let Topics scroll away under the compact board bar.
            var height = Math.ceil(boardTopicsHeading.getBoundingClientRect().height);
            var inset = parseFloat(getComputedStyle(boardTopicsHeading).top);
            var end = boardTopicsHeading.parentElement.getBoundingClientRect().bottom + window.scrollY;
            var afterList = Math.max(0, document.documentElement.scrollHeight - end);
            var scrolls = inset + height + 44 + afterList > window.innerHeight;
            boardTopicsHeading.toggleAttribute('data-scrolls-with-list', scrolls);
            boardView.style.setProperty('--board-topics-h', (scrolls ? 0 : height) + 'px');
        };
        syncTopicsHeight();
        new ResizeObserver(syncTopicsHeight).observe(boardTopicsHeading);
    }
    if (boardView && boardSlab && typeof window.IntersectionObserver === 'function') {
        var condensedTrigger = boardView.querySelector('[data-board-new-topic-sticky]');
        var boardSticky = boardView.querySelector('.board-identity-sticky');
        var boardObserver, boardOffset;
        var showCondensedBoard = function (condensed) {
            boardView.classList.toggle('is-condensed', condensed);
            // Keyboard order stays the slab's; the duplicate is pointer-only, and
            // staying [hidden] while the slab is on screen keeps it out of the
            // accessibility tree entirely.
            if (condensedTrigger) { condensedTrigger.hidden = !condensed; }
        };
        // An observer's root margin is immutable. Rebind only when the
        // sticky inset changes, including orientation and route wrapping.
        syncBoardObserver = function () {
            var offset = memberBar && getComputedStyle(memberBar).position === 'sticky'
                ? getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim() : '';
            if (offset === boardOffset) { return; }
            boardOffset = offset;
            if (boardObserver) { boardObserver.disconnect(); }
            if (!offset) { showCondensedBoard(false); return; }
            var inset = parseFloat(offset);
            boardObserver = new window.IntersectionObserver(function (_entries, observer) {
                if (observer === boardObserver && boardOffset) {
                    // A long breadcrumb can put the slab entirely below the
                    // viewport. Hand off only after it passes above the bar.
                    showCondensedBoard(boardSlab.getBoundingClientRect().bottom < inset);
                }
            }, { rootMargin: '-' + offset + ' 0px 0px 0px' });
            boardObserver.observe(boardSlab);
            // A jump can skip the entire slab without changing whether it
            // intersects. Its sticky wrapper enters/leaves the viewport then.
            if (boardSticky) { boardObserver.observe(boardSticky); }
        };
        syncBoardObserver();
    }

    // Following a board is a full round-trip; acknowledge the click while it runs.
    var followBoard = document.querySelector('[data-follow-board]');
    if (followBoard && followBoard.form) {
        followBoard.form.addEventListener('submit', function () {
            followBoard.setAttribute('aria-busy', 'true');
        });
    }


    // Messages timestamps share exact UTC instants; only their visible labels
    // and day boundaries change to the reader's local timezone.
    function dmDayKey(date) {
        return date.getFullYear() + '-' + (date.getMonth() + 1) + '-' + date.getDate();
    }
    var dmHour12 = null;
    function dmTimeLabel(iso, mode, now) {
        var date = new Date(iso);
        now = now || new Date();
        if (!Number.isFinite(date.getTime())) { return ''; }
        var days = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) / 86400000);
        var dayLabel = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
        if (mode === 'day') { return dayLabel; }
        // A 12-hour clock drops the leading zero ("5:40 PM"); a 24-hour one
        // keeps it ("05:40"), matching the server's UTC fallback.
        if (mode === 'clock') {
            if (dmHour12 === null) { dmHour12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 !== false; }
            return date.toLocaleTimeString(undefined, { hour: dmHour12 ? 'numeric' : '2-digit', minute: '2-digit' });
        }
        var age = Math.max(0, now - date), n;
        // Both forms change units at the same moments, so what a phone's row
        // draws is the time a screen reader is read beside it (ADR 0072). Hours
        // last 24, or to the end of the 25-hour day when the clocks go back.
        var inHours = age < 86400000 || days === 0;
        if (mode === 'short') {
            if (age < 60000) { return 'now'; }
            if (age < 3600000) { return Math.floor(age / 60000) + 'm'; }
            if (inHours) { return Math.floor(age / 3600000) + 'h'; }
            return days < 7 ? days + 'd' : dayLabel;
        }
        if (age < 60000) { return 'just now'; }
        if (age < 3600000) { n = Math.floor(age / 60000); return n + ' minute' + (n === 1 ? '' : 's') + ' ago'; }
        if (inHours) { n = Math.floor(age / 3600000); return n + ' hour' + (n === 1 ? '' : 's') + ' ago'; }
        if (days === 1) { return 'yesterday'; }
        if (days < 7) { return days + ' days ago'; }
        return dayLabel;
    }
    // The exact instant stays in UTC and names its zone once, the same string
    // the server puts in each <time title> ("2026-09-21 22:30:00 UTC").
    function dmExactTitle(iso) {
        var date = new Date(iso);
        return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 19).replace('T', ' ') + ' UTC' : '';
    }
    function localiseDmTimes(root) {
        // One instant for every label in the pass, so the two times on a row
        // change units together.
        var now = new Date();
        root.querySelectorAll('time[data-dm-time]').forEach(function (time) {
            time.textContent = dmTimeLabel(time.dateTime, time.dataset.dmTime, now);
        });
    }
    localiseDmTimes(document);

    // Only following a different Messages row offers the calm entry transition.
    // Its target and short lifetime prevent an abandoned click from animating a
    // later visit, and the blocking head script consumes it before first paint.
    var dmSwitchKey = 'rb:dm-switch';
    // Only a conversation page loads the head script that reads the signal, so
    // any other page load consumes an abandoned one before it can replay later.
    if (!/^\/messages\/[0-9]+$/.test(location.pathname)) {
        try { sessionStorage.removeItem(dmSwitchKey); } catch (error) {}
    }
    function finishDmSwitch() {
        document.documentElement.removeAttribute('data-dm-switch');
    }
    document.addEventListener('click', function (event) {
        var row = event.target.closest && event.target.closest('a.dm-row.dm-link');
        if (!row || event.defaultPrevented || event.button !== 0
            || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
            || row.hasAttribute('download') || (row.target && row.target !== '_self')
            || document.documentElement.hasAttribute('data-reduced-motion')
            || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }
        var target = new URL(row.href, location.href);
        if (target.origin !== location.origin || !/^\/messages\/[0-9]+$/.test(target.pathname)
            || target.pathname === location.pathname) { return; }
        try { sessionStorage.setItem(dmSwitchKey, JSON.stringify({ path: target.pathname, at: Date.now() })); } catch (error) {}
    });
    if (document.documentElement.hasAttribute('data-dm-switch')) {
        var switchedMessages = document.querySelector('.dm-shell[data-dm-conversation] [data-dm-messages]');
        if (switchedMessages) {
            var dmSwitchTimer = setTimeout(finishDmSwitch, 1000);
            switchedMessages.addEventListener('animationend', function (event) {
                if (event.target === switchedMessages && event.animationName === 'dm-switch-rise') {
                    clearTimeout(dmSwitchTimer);
                    finishDmSwitch();
                }
            });
        } else { finishDmSwitch(); }
    }
    window.addEventListener('pageshow', function (event) {
        if (!event.persisted) { return; }
        finishDmSwitch();
        try { sessionStorage.removeItem(dmSwitchKey); } catch (error) {}
    });

    var dmShell = document.querySelector('.dm-shell');
    // On a phone only the header's sections stay on screen. A conversation and
    // New message are as tall as what is under them, so they open there, one
    // header row down. A fragment or an earlier position keeps its own place.
    var dmOpenedAt = 0;
    if (dmShell && dmShell.classList.contains('reading') && !location.hash && window.scrollY === 0) {
        var dmHeader = document.querySelector('body > .forum-bar');
        var dmHeaderAway = dmHeader ? -parseFloat(window.getComputedStyle(dmHeader).top) : 0;
        if (dmHeaderAway > 0) {
            window.scrollTo(0, dmHeaderAway);
            dmOpenedAt = window.scrollY;
        }
    }
    // A message's choices open under its mark, which can be under the box.
    document.addEventListener('toggle', function (event) {
        if (!event.target.open || !event.target.matches || !event.target.matches('details.dm-report')) { return; }
        var choices = event.target.querySelector('.dm-report-form');
        if (choices) { choices.scrollIntoView({ block: 'nearest' }); }
    }, true);
    var dmStream = document.querySelector('[data-dm-messages]');
    var dmScroller = document.querySelector('[data-dm-scroll]');
    if (dmStream && dmScroller && dmShell) {
        var dmPill = document.querySelector('[data-dm-newpill]');
        var dmStatus = document.querySelector('[data-dm-update-status]');
        var lastId = 0, pendingMessages = 0, stickToEnd = false, dmFollowTop = 0, dmBurst = 0;
        dmStream.querySelectorAll('[data-message-id]').forEach(function (line) { lastId = Math.max(lastId, Number(line.dataset.messageId)); });
        function atDmEnd() { return dmScroller.scrollHeight - dmScroller.scrollTop - dmScroller.clientHeight < 90; }
        function followingDmEnd() {
            // A font promise or resize callback can beat delivery of the scroll
            // event. Notice an upward move now, while allowing the offset to
            // clamp when the pane grows and to stay put when fonts grow text.
            var clampedTop = Math.min(dmFollowTop, Math.max(0, dmScroller.scrollHeight - dmScroller.clientHeight));
            if (stickToEnd && !atDmEnd() && dmScroller.scrollTop < clampedTop - 1) { stickToEnd = false; }
            return stickToEnd && dmPill.hidden;
        }
        function moveDmReceipt() {
            var receipt = document.querySelector('[data-dm-receipt]');
            var own = dmStream.querySelectorAll('.dm-group.mine .dm-line');
            if (!receipt || !own.length || dmShell.dataset.dmGroup === '1' || dmShell.dataset.dmLatest !== '1') { return; }
            var lastOwn = own[own.length - 1];
            if (!receipt.querySelector('.dm-receipt')) {
                var label = document.createElement('span'); label.className = 'dm-receipt'; label.textContent = 'Delivered'; receipt.appendChild(label);
            }
            receipt.dataset.dmReceipt = lastOwn.dataset.messageId;
            receipt.hidden = false;
            var after = lastOwn.nextElementSibling;
            if (after && after.classList.contains('reference-cards')) { after.after(receipt); }
            else { lastOwn.after(receipt); }
        }
        function arrangeDmRuns() {
            var focused = document.activeElement;
            var receipt = document.querySelector('[data-dm-receipt]');
            if (receipt && dmStream.contains(receipt)) { dmStream.after(receipt); }
            var runs = Array.from(dmStream.querySelectorAll('.dm-group'));
            if (!runs.length) { return; }
            var fragment = document.createDocumentFragment(), group = null, messagesBox = null, author = null, day = null;
            runs.forEach(function (run) {
                var lines = Array.from(run.querySelectorAll('.dm-line'));
                lines.forEach(function (line) {
                    var nextDay = dmDayKey(new Date(line.dataset.createdAt));
                    if (nextDay !== day) {
                        var divider = document.createElement('div'); divider.className = 'dm-day'; divider.dataset.dmDay = nextDay;
                        var time = document.createElement('time'); time.dateTime = line.dataset.createdAt; time.dataset.dmTime = 'day';
                        time.title = dmExactTitle(line.dataset.createdAt); time.textContent = dmTimeLabel(time.dateTime, 'day');
                        divider.appendChild(time); fragment.appendChild(divider);
                    }
                    if (author !== run.dataset.dmAuthor || day !== nextDay) {
                        group = run.cloneNode(false);
                        group.dataset.dmDate = nextDay;
                        var mono = run.querySelector('.dm-mono-col');
                        if (mono) { group.appendChild(mono.cloneNode(true)); }
                        messagesBox = document.createElement('div'); messagesBox.className = 'dm-msgs';
                        var head = run.querySelector('.dm-ghead').cloneNode(true);
                        var clock = head.querySelector('time'); clock.dateTime = line.dataset.createdAt; clock.title = dmExactTitle(line.dataset.createdAt);
                        messagesBox.appendChild(head); group.appendChild(messagesBox); fragment.appendChild(group);
                    }
                    var cards = line.nextElementSibling;
                    messagesBox.appendChild(line);
                    if (cards && cards.classList.contains('reference-cards')) { messagesBox.appendChild(cards); }
                    author = run.dataset.dmAuthor; day = nextDay;
                });
            });
            dmStream.replaceChildren(fragment);
            localiseDmTimes(dmStream);
            moveDmReceipt();
            if (focused && focused !== document.body && focused.isConnected) { focused.focus({ preventScroll: true }); }
        }
        function bottomDm() {
            dmScroller.scrollTop = dmScroller.scrollHeight;
            pendingMessages = 0; dmPill.hidden = true;
            stickToEnd = true;
            dmFollowTop = dmScroller.scrollTop;
        }
        arrangeDmRuns();
        var dmPaneHeight = dmScroller.clientHeight;
        dmPill.addEventListener('click', bottomDm);
        dmScroller.addEventListener('scroll', function () {
            // Resizing the dock can snap the offset before ResizeObserver runs.
            // Keep the same reading pin for resize, fonts and incoming pages.
            if (dmScroller.clientHeight === dmPaneHeight) { stickToEnd = atDmEnd(); }
            if (stickToEnd) { dmFollowTop = dmScroller.scrollTop; pendingMessages = 0; dmPill.hidden = true; }
        });
        if (dmShell.dataset.dmLatest === '1' && !location.hash.match(/^#m[0-9]+$/)) {
            bottomDm();
            if (document.fonts) {
                document.fonts.ready.then(function () {
                    if (followingDmEnd()) { bottomDm(); }
                });
            }
        }
        // The letters change height without scrolling: the dock opens from one row
        // on phones, grows with a draft, and the soft keyboard takes its share. A
        // reader at the newest letter keeps it in view through all of them. A scroll
        // event the resize itself causes (offset snapping) must not unpin it.
        if (window.ResizeObserver) {
            new ResizeObserver(function () {
                dmPaneHeight = dmScroller.clientHeight;
                if (followingDmEnd()) { bottomDm(); }
            }).observe(dmScroller);
        }
        // A picture takes its height when it arrives, after the words around it.
        ['load', 'error'].forEach(function (settled) {
            dmStream.addEventListener(settled, function (event) {
                if (event.target.tagName === 'IMG' && followingDmEnd()) { bottomDm(); }
            }, true);
        });
        // On a short screen the page scrolls, and the dock opening from one row
        // can push Send and most of the input below the fold. Once the expanded
        // geometry has applied, bring the whole form into view (nearest, so a
        // form already in view does not move).
        var dmDock = dmShell.querySelector('.dm-composer');
        if (dmDock) {
            var dmDockPointers = new Set();
            var dmDockRevealPending = false;
            var dmDockRevealFrame = null;
            var revealDmDock = function () {
                dmDockRevealPending = true;
                if (dmDockRevealFrame !== null) { return; }
                dmDockRevealFrame = window.requestAnimationFrame(function () {
                    dmDockRevealFrame = null;
                    if (!dmDock.isConnected || dmDock._rbComposerDestroyed) {
                        dmDockRevealPending = false;
                        return;
                    }
                    // Focusing Send can reveal the dock before pointerup. Moving
                    // it then changes the release target and loses the click.
                    if (dmDockPointers.size) { return; }
                    dmDockRevealPending = false;
                    var box = dmDock.getBoundingClientRect();
                    if (box.bottom > window.innerHeight || box.top < 0) { dmDock.scrollIntoView({ block: 'nearest' }); }
                });
            };
            dmDock.addEventListener('pointerdown', function (event) {
                dmDockPointers.add(event.pointerId);
            }, true);
            var releaseDmDockPointer = function (event) {
                if (!dmDockPointers.delete(event.pointerId)) { return; }
                // Native click dispatch finishes before this task. A cancelled
                // pointer also releases deferred keyboard/focus visibility.
                window.setTimeout(function () {
                    if (!dmDockPointers.size && dmDockRevealPending) { revealDmDock(); }
                }, 0);
            };
            document.addEventListener('pointerup', releaseDmDockPointer, true);
            document.addEventListener('pointercancel', releaseDmDockPointer, true);
            dmDock.addEventListener('focusin', revealDmDock);
            // The shared row can make the readable-floor room grow even with
            // the dock folded. Keep Send in view on that initial latest-letter
            // visit, using the same document-scroll path as focus expansion.
            // A fragment, parked reader or previous page scroll keeps its place.
            var revealInitialDmDock = function () {
                if (dmShell.dataset.dmLatest === '1' && !location.hash && window.scrollY === dmOpenedAt && followingDmEnd()) { revealDmDock(); }
            };
            if (document.fonts) { document.fonts.ready.then(revealInitialDmDock); }
            else { revealInitialDmDock(); }
        }
        if (dmShell.dataset.dmLatest === '1') {
            shortPoll('/messages/' + dmShell.dataset.dmConversation + '/poll', 20000, function (data) {
                var follow = followingDmEnd(), previousId = lastId, oldTop = dmScroller.scrollTop;
                if (data.html) {
                    var template = document.createElement('template'); template.innerHTML = data.html;
                    template.content.querySelectorAll('[data-message-id]').forEach(function (line) {
                        if (document.getElementById('m' + line.dataset.messageId)) { line.remove(); }
                        else { pendingMessages++; }
                    });
                    var incoming = template.content.querySelectorAll('[data-message-id]').length;
                    if (incoming) {
                        dmStream.appendChild(template.content); arrangeDmRuns(); enhanceDmCopy(dmStream);
                        if (follow) { bottomDm(); }
                        else {
                            dmScroller.scrollTop = oldTop; dmPill.hidden = false;
                            dmPill.querySelector('span').textContent = pendingMessages + ' new message' + (pendingMessages === 1 ? '' : 's');
                        }
                        dmStatus.textContent = incoming + ' new message' + (incoming === 1 ? '' : 's') + ' received.';
                    }
                }
                lastId = Math.max(lastId, Number(data.last_id) || 0);
                var receipt = document.querySelector('[data-dm-receipt]');
                if (receipt && receipt.dataset.dmReceipt) {
                    receipt.querySelector('.dm-receipt').textContent = Number(data.other_last_read_message_id) >= Number(receipt.dataset.dmReceipt) ? 'Read' : 'Delivered';
                }
                document.querySelectorAll('[data-dm-presence]').forEach(function (node) {
                    var state = data.presence && data.presence[node.dataset.dmPresence] || 'offline';
                    node.hidden = state === 'offline';
                    node.classList.toggle('is-online', state === 'online'); node.classList.toggle('is-away', state === 'away');
                    node.querySelector('[data-dm-presence-label]').textContent = state === 'online' ? 'Here now' : state === 'away' ? 'Away' : '';
                });
                var groupPresence = document.querySelector('[data-dm-group-presence]');
                if (groupPresence) {
                    var here = Object.values(data.presence || {}).filter(function (state) { return state === 'online'; }).length;
                    groupPresence.textContent = here ? ' · ' + here + ' here now' : '';
                }
                updateDmCount(data.dm_unread);
                localiseDmTimes(document);
                // Bound catch-up work even if messages arrive faster than we read.
                if (data.has_more === true && lastId > previousId && dmBurst < 20) {
                    dmBurst += 1;
                    return 0;
                }
                dmBurst = 0;
            }, function () {
                var token = dmShell.querySelector('input[name="_token"]');
                return { method: 'POST', body: new URLSearchParams({ after: String(lastId), _token: token ? token.value : '' }) };
            });
        }
    }

    // The canonical comma-separated field remains the entire no-JS contract.
    // Enhanced chips and suggestions maintain it synchronously before any send.
    document.querySelectorAll('[data-dm-picker]').forEach(function (picker) {
        if (!window.fetch) { return; }
        // The compose mounts name the canonical field "to"; the group rail's
        // Add member tool names its single-recipient field "username". Both
        // keep the same no-JS contract: one plain input the server reads.
        var canonical = picker.querySelector('input[name="to"], input[name="username"]'), form = picker.closest('form');
        var chipTemplate = picker.querySelector('[data-dm-chip-template]');
        if (!canonical || !chipTemplate || !form) { return; }
        var groupTitle = form.querySelector('[data-dm-group-title]');
        var allowGroups = picker.dataset.dmAllowGroups === '1';
        var selected = [], matches = [], active = -1, sequence = 0, timer = null, request = null;
        var field = document.createElement('div'); field.className = 'dm-to-field input input-engraved';
        var chips = document.createElement('span'); chips.className = 'dm-to-chips'; field.appendChild(chips);
        var input = document.createElement('input'); input.type = 'text'; input.className = 'dm-to-input';
        input.autocomplete = 'off'; input.placeholder = 'Name or @username'; input.maxLength = 255;
        input.id = canonical.id; canonical.id += '-value';
        ['aria-describedby', 'aria-invalid', 'aria-label', 'data-error-focus'].forEach(function (key) {
            if (canonical.hasAttribute(key)) { input.setAttribute(key, canonical.getAttribute(key)); }
        });
        var takeFocus = canonical.hasAttribute('autofocus') || canonical.hasAttribute('data-error-focus');
        canonical.removeAttribute('autofocus');
        if (takeFocus) { input.setAttribute('autofocus', ''); }
        input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
        var list = document.createElement('ul'); list.className = 'dm-suggest'; list.id = input.id + '-suggestions'; list.setAttribute('role', 'listbox'); list.hidden = true;
        input.setAttribute('aria-controls', list.id);
        field.appendChild(input); field.appendChild(list);
        canonical.type = 'hidden'; canonical.required = false;
        canonical.after(field);
        if (takeFocus) {
            var details = input.closest('details');
            if (!details || details.open) { input.focus(); }
        }
        picker.classList.add('dm-to-field-wrap');
        var status = document.createElement('span'); status.className = 'sr-only'; status.setAttribute('role', 'status'); picker.appendChild(status);

        function sync() {
            var previous = canonical.value;
            var raw = input.value.trim();
            canonical.value = selected.map(function (p) { return p.username; }).concat(raw ? [raw] : []).join(', ');
            if (groupTitle) { groupTitle.hidden = selected.length < 2 && !groupTitle.querySelector('input').value && !groupTitle.querySelector('[aria-invalid]'); }
            if (canonical.value !== previous) { canonical.dispatchEvent(new Event('change', { bubbles: true })); }
        }
        function close() {
            list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant');
        }
        function dismiss() {
            sequence++;
            clearTimeout(timer); timer = null;
            if (request) { request.abort(); request = null; }
            close();
        }
        function renderChips() {
            chips.replaceChildren();
            selected.forEach(function (person, index) {
                var chip = chipTemplate.content.firstElementChild.cloneNode(true);
                chip.querySelector('[data-chip-name]').textContent = person.name;
                var mono = chip.querySelector('.monogram');
                if (mono) { mono.textContent = person.name.split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join('').toUpperCase(); }
                var remove = chip.querySelector('button'); remove.setAttribute('aria-label', 'Remove ' + person.name);
                remove.addEventListener('click', function () { selected.splice(index, 1); renderChips(); sync(); input.focus(); });
                chips.appendChild(chip);
            });
        }
        function add(username, name) {
            username = username.trim().replace(/^@/, '');
            if (!username) { return; }
            if (selected.some(function (p) { return p.username.toLowerCase() === username.toLowerCase(); })) { return; }
            selected.push({ username: username, name: name || username });
        }
        function restoreCanonical() {
            var value = canonical.value;
            selected = []; input.value = '';
            value.split(/[\s,]+/).forEach(function (name) { add(name, name.replace(/^@/, '')); });
            dismiss(); renderChips(); sync();
        }
        canonical.addEventListener('input', restoreCanonical);
        form.addEventListener('rb:draft-fields-restored', sync);
        restoreCanonical();
        function choose(index) {
            var item = matches[index]; if (!item) { return; }
            add(item.token, item.meta || item.label.replace(/^@/, ''));
            input.value = ''; dismiss(); renderChips(); sync(); input.focus();
        }
        function highlight(index) {
            active = index;
            list.querySelectorAll('[role="option"]').forEach(function (option, i) {
                option.classList.toggle('is-active', i === active); option.setAttribute('aria-selected', i === active ? 'true' : 'false');
            });
            if (list.children[active]) { input.setAttribute('aria-activedescendant', list.children[active].id); }
        }
        input.addEventListener('input', function () {
            sync(); dismiss(); var version = sequence;
            var query = input.value.trim().replace(/^@/, '');
            if (!query || (!allowGroups && selected.length)) { return; }
            timer = setTimeout(function () {
                timer = null;
                request = new AbortController();
                fetch('/composer/suggest?' + new URLSearchParams({ trigger: '@', q: query, context: 'dm-recipient' }), { credentials: 'same-origin', signal: request.signal })
                    .then(function (r) { if (!r.ok) { throw new Error('suggestions unavailable'); } return r.json(); })
                    .then(function (data) {
                        if (version !== sequence) { return; }
                        matches = (data.items || []).filter(function (item) { return !selected.some(function (p) { return '@' + p.username.toLowerCase() === item.token.toLowerCase(); }); });
                        list.replaceChildren();
                        matches.forEach(function (item, index) {
                            var row = document.createElement('li'); row.className = 'dm-suggest-row'; row.id = list.id + '-' + index; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', 'false');
                            var mono = document.createElement('span'); mono.className = 'monogram'; mono.setAttribute('aria-hidden', 'true'); mono.textContent = (item.meta || item.label.slice(1)).slice(0, 2).toUpperCase();
                            var identity = document.createElement('span'); identity.className = 'dm-suggest-id';
                            var name = document.createElement('span'); name.className = 'dm-suggest-name'; name.textContent = item.meta || item.label;
                            var handle = document.createElement('span'); handle.className = 'dm-suggest-sub'; handle.textContent = item.label;
                            identity.append(name, handle);
                            if (picker.dataset.dmAvatars !== '0') { row.appendChild(mono); }
                            row.appendChild(identity);
                            // Keep To focused through mousedown, including a
                            // tap's compatibility events. Cancelling pointerdown
                            // suppresses WebKit's click before it can commit.
                            row.addEventListener('mousedown', function (e) { e.preventDefault(); });
                            row.addEventListener('click', function () { choose(index); });
                            list.appendChild(row);
                        });
                        list.hidden = !matches.length; input.setAttribute('aria-expanded', matches.length ? 'true' : 'false');
                        status.textContent = matches.length ? matches.length + ' members found.' : 'No matching members. You can enter a username.';
                        if (matches.length) { highlight(0); }
                    }).catch(function (error) {
                        if (error.name !== 'AbortError' && version === sequence) { status.textContent = 'Suggestions unavailable. Enter a username to continue.'; }
                    });
            }, 200);
        });
        input.addEventListener('focus', function () { field.classList.add('is-focus'); });
        input.addEventListener('blur', function () { field.classList.remove('is-focus'); dismiss(); });
        input.addEventListener('keydown', function (e) {
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.hidden) {
                e.preventDefault(); highlight((active + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
            } else if (e.key === 'Escape') {
                // An open list owns Escape; with it closed, Escape reaches the compose dialog.
                if (!list.hidden) { e.stopPropagation(); }
                dismiss();
            }
            else if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault();
                if (!list.hidden && active >= 0) { choose(active); }
                else {
                    // A delayed prefix match must not reopen a committed field.
                    dismiss();
                    input.value.split(/[\s,]+/).forEach(function (name) { add(name); });
                    input.value = ''; renderChips(); sync();
                }
            } else if (e.key === 'Backspace' && input.value === '' && selected.length) { selected.pop(); renderChips(); sync(); }
        });
        document.addEventListener('click', function (e) { if (!picker.contains(e.target)) { dismiss(); } });
        form.addEventListener('submit', sync, true);
    });

    // Tab wraps at the ends of a Messages surface that JS presents as modal
    // (the rail drawer, the compose dialog). With pullIn, focus that has left
    // the container, or fallen to <body> after the composer's Escape blur, is
    // brought back to its first or last control.
    function overlayTabStops(container) {
        return Array.from(container.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]')).filter(function (n) {
            return n.tabIndex >= 0 && !n.matches(':disabled') && !n.closest('[inert]') && n.getClientRects().length > 0
                && getComputedStyle(n).visibility !== 'hidden'
                && exposedByDetails(n);
        });
    }
    function wrapOverlayTab(e, container, pullIn) {
        if (e.defaultPrevented) { return; }
        var nodes = overlayTabStops(container);
        if (!nodes.length) { return; }
        var first = nodes[0], last = nodes[nodes.length - 1], active = document.activeElement;
        if (!container.contains(active)) {
            if (pullIn) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
        } else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    }

    // The anchor is the no-JS fallback at every width; enhancement remembers
    // an explicit choice and keeps aria state, focus and the drawer in sync.
    var railToggle = document.querySelector('[data-rail-toggle]');
    var dmShell = document.querySelector('.dm-shell');
    var dmRail = document.getElementById('dm-rail');
    if (railToggle && dmShell && dmRail) {
        var RAIL_KEY = 'rb-dm-rail-collapsed';
        var railIsOpen = function () { return dmShell.classList.contains('rail-open') || location.hash === '#dm-rail'; };
        // Ask the stylesheet rather than copy its breakpoints: an open rail is
        // an overlay wherever it is position: fixed (below 1400px, and to 1699px
        // beside the open board rail). The probe adds and removes the class in
        // one task, so nothing paints and a hidden rail starts no transition.
        var railIsOverlay = function () {
            var probe = !dmShell.classList.contains('rail-open');
            if (probe) { dmShell.classList.add('rail-open'); }
            var overlay = getComputedStyle(dmRail).position === 'fixed';
            if (probe) { dmShell.classList.remove('rail-open'); }
            return overlay;
        };
        var railOverlay = railIsOverlay();
        var railChoiceMade = false;
        var setRail = function (open, persist, restoreFocus) {
            dmShell.classList.toggle('rail-open', open);
            if (!open && location.hash === '#dm-rail') { location.replace(location.pathname + location.search); }
            railToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
            railToggle.classList.toggle('is-active', open);
            // The saved choice is the column's. A drawer or phone overlay is a
            // passing look, so opening or closing one never changes what the
            // next page restores as a column.
            if (persist) {
                railChoiceMade = true;
                railOverlay = railIsOverlay();
                if (!railOverlay) { try { localStorage.setItem(RAIL_KEY, open ? '0' : '1'); } catch (e) {} }
            }
            if (restoreFocus) {
                var close = dmRail.querySelector('[data-rail-close]');
                (open ? close : railToggle).focus();
            }
        };
        var stored = null;
        try { stored = localStorage.getItem(RAIL_KEY); } catch (e) {}
        // A rail the server rendered open (a failed owner tool re-rendered at
        // 422 on its own field) is an explicit request too, like #dm-rail.
        var serverRailOpen = dmShell.classList.contains('rail-open');
        // #dm-rail is an explicit request at any width; a remembered choice
        // only reopens a column, so an overlay always starts closed. WebKit can
        // run this deferred script before the stylesheets are ready: keep the
        // default closed until their position rules can classify the rail.
        setRail(location.hash === '#dm-rail' || serverRailOpen, false, false);
        var restoreRailChoice = function () {
            railOverlay = railIsOverlay();
            // A choice made while resources loaded takes precedence over the
            // saved one, including an explicitly opened overlay.
            if (!railChoiceMade) {
                setRail(location.hash === '#dm-rail' || serverRailOpen || (stored === '0' && !railOverlay), false, false);
            }
        };
        var railStylesPending = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).some(function (link) {
            return !link.disabled && !link.sheet;
        });
        if (document.readyState === 'complete' || !railStylesPending) { restoreRailChoice(); }
        else { window.addEventListener('load', restoreRailChoice, { once: true }); }
        // A column that turns into an overlay (resize, rotation, the board rail
        // opening beside it) would cover the conversation, and on a phone the
        // back control, so it closes; the saved column choice stays as it was.
        if (window.ResizeObserver) {
            // The rail's breakpoints are viewport widths, and the shell is
            // capped, so its own width can stay put across them; the board rail
            // opening beside it changes the shell's width but not the window's.
            // Both are watched, and only a change in either width re-probes
            // (a phone's URL bar only changes the height). The first report is
            // the layout the page loaded with.
            var railWidths = null;
            var railWatch = new ResizeObserver(function () {
                var widths = window.innerWidth + ':' + dmShell.clientWidth, first = railWidths === null;
                if (widths === railWidths) { return; }
                railWidths = widths;
                if (first) { return; }
                var wasOverlay = railOverlay;
                railOverlay = railIsOverlay();
                // A rail held open by a pasted #dm-rail URL is left alone:
                // clearing that fragment reloads the page, and a resize must not.
                if (!wasOverlay && railOverlay && location.hash !== '#dm-rail' && railIsOpen()) { setRail(false, false, dmRail.contains(document.activeElement)); }
            });
            railWatch.observe(document.documentElement);
            railWatch.observe(dmShell);
        }
        // With JS the anchor is a disclosure button: aria-expanded carries the
        // state (the .is-active fill shows it), and Space works as on a <button>.
        railToggle.setAttribute('role', 'button');
        railToggle.addEventListener('keydown', function (e) {
            if (e.key !== ' ') { return; }
            e.preventDefault();
            if (!e.repeat) { railToggle.click(); }
        });
        railToggle.addEventListener('click', function (e) { e.preventDefault(); setRail(!railIsOpen(), true, true); });
        document.querySelectorAll('[data-rail-close], [data-rail-scrim]').forEach(function (close) {
            close.addEventListener('click', function (e) { e.preventDefault(); setRail(false, true, true); });
        });
        document.querySelectorAll('[data-dm-rail-open]').forEach(function (opener) {
            opener.addEventListener('click', function (e) {
                e.preventDefault(); var menu = opener.closest('details'); if (menu) { menu.open = false; }
                setRail(true, true, true);
            });
        });
        window.addEventListener('hashchange', function () { setRail(location.hash === '#dm-rail', false, false); });
        document.addEventListener('keydown', function (e) {
            if (!railIsOpen() || document.querySelector('.dm-compose-panel:not([hidden]), details.dm-menu[open], details.dm-report[open], details.dm-confirm[open]')) { return; }
            if (e.key === 'Escape') { setRail(false, true, true); }
            if (e.key === 'Tab' && getComputedStyle(dmRail).position === 'fixed') { wrapOverlayTab(e, dmRail, false); }
        });
    }

    // The account menu (the topbar seat) is a native <details>, so it opens and
    // closes with no JS. This adds the dismissal the DM menus below have: Escape
    // closes it and hands focus back to the seat, a click outside closes it, and
    // so does Tab-ing past its last item, so it never sits open over the page.
    if (identityMenu) {
        document.addEventListener('click', function (e) {
            if (identityMenu.open && !identityMenu.contains(e.target)) { identityMenu.open = false; }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' || !identityMenu.open) { return; }
            var hadFocus = identityMenu.contains(document.activeElement);
            identityMenu.open = false;
            if (hadFocus && identitySeat) { identitySeat.focus(); }
        });
        identityMenu.addEventListener('focusout', function (e) {
            // No relatedTarget means focus left the window or landed on nothing
            // focusable (a click on the panel's padding): not a departure.
            if (identityMenu.open && e.relatedTarget && !identityMenu.contains(e.relatedTarget)) { identityMenu.open = false; }
        });
    }

    // ··· menus (the header overflow + each message's hover-revealed report
    // control) are native <details> so they work with no JS; this only adds
    // outside-click and Escape dismissal, matching the composer-details modal.
    var dmMenus = document.querySelectorAll('details.dm-menu, details.dm-report');
    if (dmMenus.length) {
        document.addEventListener('click', function (e) {
            dmMenus = document.querySelectorAll('details.dm-menu, details.dm-report');
            for (var mi = 0; mi < dmMenus.length; mi++) {
                if (dmMenus[mi].open && !dmMenus[mi].contains(e.target)) { dmMenus[mi].open = false; }
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') { return; }
            // The compose dialog sits above the menus — let its handler take this one.
            if (document.querySelector('.dm-compose-panel:not([hidden])')) { return; }
            dmMenus = document.querySelectorAll('details.dm-menu, details.dm-report');
            for (var ei = 0; ei < dmMenus.length; ei++) {
                if (dmMenus[ei].open) {
                    var menuTrigger = dmMenus[ei].querySelector('summary');
                    dmMenus[ei].open = false;
                    if (menuTrigger) { menuTrigger.focus(); }
                }
            }
        });
    }

    // A step nested inside a menu (the profile's Block confirmation) folds away
    // whenever its menu closes, by any route, so the menu never reopens on a
    // destructive step. toggle does not bubble, hence the capture phase.
    document.addEventListener('toggle', function (e) {
        var menu = e.target;
        if (!menu || !menu.matches || !menu.matches('details.dm-menu') || menu.open) { return; }
        var nested = menu.querySelectorAll('details[open]');
        for (var ni = 0; ni < nested.length; ni++) { nested[ni].open = false; }
    }, true);

    // Destructive steps (Leave group, Remove, Make owner, Block) are native
    // <details> so they work without script; this only adds the dismissal a
    // menu has: Escape or a click elsewhere folds the step back to its first
    // level, returning focus to its summary when focus was inside it.
    document.addEventListener('click', function (e) {
        document.querySelectorAll('details.dm-confirm[open]').forEach(function (step) {
            if (!step.contains(e.target)) { step.open = false; }
        });
    });
    document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') { return; }
        document.querySelectorAll('details.dm-confirm[open]').forEach(function (step) {
            var hadFocus = step.contains(document.activeElement);
            step.open = false;
            if (hadFocus) { var summary = step.querySelector('summary'); if (summary) { summary.focus(); } }
        });
    });

    // One-shot forms (the confirmation steps, the owner tools) post once: a
    // second submit is dropped and the button reads as spent without leaving
    // the focus order, the reaction forms' pattern. The server actions are
    // idempotent as well; this keeps the duplicate request from being made.
    document.addEventListener('submit', function (e) {
        var form = e.target;
        if (!form.matches || !form.matches('[data-submit-once]')) { return; }
        if (form.dataset.submitted === '1') { e.preventDefault(); return; }
        form.dataset.submitted = '1';
        var submitter = form.querySelector('button[type="submit"], button:not([type])');
        if (submitter) { submitter.setAttribute('aria-disabled', 'true'); }
    });

    // The shared New message link decorates its canonical destination only
    // while this page has a compose panel. Server validation can also reveal
    // the panel, preserving origin=dialog drafts without JavaScript.
    var dmCompose = document.querySelector('[data-dm-compose]');
    if (dmCompose) {
        var dmDialogEl = dmCompose.querySelector('.dm-dialog');
        if (dmDialogEl) { dmDialogEl.setAttribute('role', 'dialog'); }
        var markComposeModal = function () {
            if (!dmDialogEl) { return; }
            if (!dmCompose.hidden) { dmDialogEl.setAttribute('aria-modal', 'true'); }
            else { dmDialogEl.removeAttribute('aria-modal'); }
        };
        markComposeModal();
        var closeCompose = function (event) {
            if (event) { event.preventDefault(); }
            if (dmCompose.hidden) { return; }
            dmCompose.hidden = true;
            markComposeModal();
            // Validation may have loaded a new document, or the viewport may
            // have crossed the drawer breakpoint while the dialog was open.
            var trigger = Array.from(document.querySelectorAll('[data-create-trigger]')).find(function (el) {
                return el.getClientRects().length > 0;
            });
            if (trigger) { trigger.focus(); }
        };
        document.addEventListener('click', function (event) {
            var link = event.target.closest ? event.target.closest('[data-new-message]') : null;
            if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) { return; }
            // A phone has no room for a window over the page. The link leads to
            // the page itself, which has the whole screen to write on.
            if (window.matchMedia('(max-width: 860px)').matches) { return; }
            event.preventDefault();
            closeInboxMenus(false);
            dmCompose.hidden = false;
            markComposeModal();
            var toField = dmCompose.querySelector('.dm-to-input') || dmCompose.querySelector('input[name="to"]');
            if (toField) { toField.focus(); }
        });
        dmCompose.addEventListener('click', function (event) {
            if (event.target === dmCompose) { closeCompose(); }
        });
        document.addEventListener('keydown', function (event) {
            if (dmCompose.hidden) { return; }
            if (event.key === 'Tab' && dmDialogEl) { wrapOverlayTab(event, dmDialogEl, true); return; }
            if (event.key !== 'Escape') { return; }
            // The focused recipient picker consumes its own first Escape.
            // Composer popovers retain their nested dismissal path.
            if (dmDialogEl && dmDialogEl.querySelector('.composer-slash-menu:not([hidden]), .composer-reference-menu:not([hidden]), [role="dialog"]:not([hidden])')) { return; }
            closeCompose();
        });
        var dmComposeClosers = dmCompose.querySelectorAll('[data-close-compose]');
        for (var cci = 0; cci < dmComposeClosers.length; cci++) {
            dmComposeClosers[cci].addEventListener('click', closeCompose);
        }
    }

    // Messages list instant filter (Phase 3): narrows the already-rendered rows
    // as you type. The input stays a real GET form field (name="q") — Enter or
    // no-JS submits to the server, which applies the same filter authoritatively.
    // When the server already applied a ?q= filter the rendered rows are a
    // subset, so narrowing them further client-side would fake empty results —
    // in that state Enter/submit stays the one (authoritative) path.
    var dmSearchInput = document.querySelector('.dm-search input[name="q"]');
    var dmListEl = document.querySelector('.dm-list');
    if (dmSearchInput && dmListEl && dmSearchInput.value.trim() === '') {
        var dmSearchEmpty = document.querySelector('[data-search-empty]');
        var dmListRows = dmListEl.querySelectorAll('li');
        // Match what the server's LIKE matches — the name and the preview —
        // not incidental row text like timestamps or the unread label. The
        // preview shows the letter's words; data-dm-search-text keeps the raw
        // letter's opening (link URLs, Markdown) that the LIKE also reads.
        var dmRowText = function (li) {
            var name = li.querySelector('.dm-other');
            var preview = li.querySelector('.dm-preview');
            return ((name ? name.textContent : '') + ' ' + (preview ? preview.textContent : '') + ' ' + (li.dataset.dmSearchText || '')).toLowerCase();
        };
        var dmRowTexts = [];
        for (var rt = 0; rt < dmListRows.length; rt++) { dmRowTexts.push(dmRowText(dmListRows[rt])); }
        dmSearchInput.addEventListener('input', function () {
            var needle = dmSearchInput.value.trim().toLowerCase();
            var visible = 0;
            for (var ri2 = 0; ri2 < dmListRows.length; ri2++) {
                var hit = needle === '' || dmRowTexts[ri2].indexOf(needle) !== -1;
                dmListRows[ri2].classList.toggle('is-filtered', !hit);
                if (hit) { visible++; }
            }
            if (dmSearchEmpty) { dmSearchEmpty.hidden = visible !== 0; }
        });
    }

    // Enter-to-send is deliberately NOT wired here: composer.js already owns it
    // as the user's enter_to_send preference, ordered after its suggestion-menu
    // handlers so picking an @mention with Enter never fires a submit. A second
    // handler in this file would register earlier and defeat both.

    // A flash on the reading room renders as a floating toast (CSS :has) — let
    // it take its bow after a moment instead of lingering over the composer.
    // Only when it really floats (:has support) and never for an error plate,
    // so an in-flow flash in an older browser is never yanked mid-read.
    var dmFlash = document.querySelector('.main > .flash');
    if (dmFlash && dmFlash.nextElementSibling && dmFlash.nextElementSibling.classList.contains('dm-shell')
        && !dmFlash.classList.contains('flash-error')
        && window.CSS && CSS.supports && CSS.supports('selector(:has(*))')) {
        window.setTimeout(function () { dmFlash.hidden = true; }, 4000);
    }

    // Copy a letter's text from its ··· menu. The clipboard only exists with
    // JS, so the control ships hidden and is revealed here — and only when the
    // API is actually available.
    function enhanceDmCopy(root) {
    var dmCopyButtons = root.querySelectorAll('[data-copy-message]:not([data-copy-ready])');
    if (dmCopyButtons.length && navigator.clipboard && navigator.clipboard.writeText) {
        for (var cpi = 0; cpi < dmCopyButtons.length; cpi++) {
            (function (copyBtn) {
                copyBtn.hidden = false;
                copyBtn.dataset.copyReady = '1';
                copyBtn.addEventListener('click', function () {
                    var line = copyBtn.closest('.dm-line');
                    var bodyEl = line ? line.querySelector('.dm-body') : null;
                    var text = bodyEl ? bodyEl.textContent.trim() : '';
                    navigator.clipboard.writeText(text).then(function () {
                        var pop = copyBtn.closest('details');
                        if (pop) { pop.open = false; }
                    }).catch(function () { /* menu stays open; nothing to undo */ });
                });
            })(dmCopyButtons[cpi]);
        }
    }
    }
    enhanceDmCopy(document);
})();

// --- Admin member directory: bulk selection enhancement ---------------------
// The form and its checked-count fallback are server-rendered. JavaScript only
// mirrors the design's live count and makes the page-level checkbox convenient.
(function () {
    'use strict';
    Array.prototype.forEach.call(document.querySelectorAll('[data-member-bulk-form]'), function (form) {
        var toggle = form.querySelector('[data-bulk-toggle]');
        var counter = form.querySelector('[data-bulk-selected-count]');
        var boxes = form.querySelectorAll('input[type="checkbox"][name="selected[]"]');
        var preserved = form.querySelectorAll('input[type="hidden"][name="selected[]"]').length;
        var toggleLabel = form.querySelector('[data-bulk-toggle-label]');

        var update = function () {
            var visibleSelected = form.querySelectorAll('input[type="checkbox"][name="selected[]"]:checked').length;
            var selected = preserved + visibleSelected;
            if (counter) {
                counter.textContent = selected === 0
                    ? 'None selected'
                    : selected + ' ' + (selected === 1 ? 'member' : 'members') + ' selected';
            }
            if (toggle) {
                toggle.checked = boxes.length > 0 && visibleSelected === boxes.length;
                toggle.indeterminate = visibleSelected > 0 && visibleSelected < boxes.length;
            }
        };

        form.addEventListener('change', function (e) {
            var target = e.target;
            if (!target || !target.matches) { return; }
            if (target.matches('[data-bulk-toggle]')) {
                Array.prototype.forEach.call(boxes, function (box) {
                    box.checked = target.checked;
                });
            }
            if (target.matches('[data-bulk-toggle], input[name="selected[]"]')) {
                update();
            }
        });

        update();
        if (toggleLabel && boxes.length > 0) { toggleLabel.hidden = false; }
    });
})();

// Admin roles: mirror the design's selected-capability count as progressive
// enhancement on the create form only. JavaScript creates the counter, so it
// is absent (not an empty styled placeholder) from the no-JS document;
// capability submission remains a normal POST.
(function () {
    'use strict';
    Array.prototype.forEach.call(document.querySelectorAll('[data-role-capability-form]'), function (form) {
        var footer = form.querySelector('.role-create-footer');
        if (!footer) { return; }
        var counter = document.createElement('span');
        counter.className = 'role-capability-count';
        counter.setAttribute('data-role-capability-count', '');
        counter.setAttribute('aria-live', 'polite');
        footer.appendChild(counter);
        var update = function () {
            var count = form.querySelectorAll('input[name="capabilities[]"]:checked:not(:disabled)').length;
            counter.textContent = count + ' ' + (count === 1 ? 'capability' : 'capabilities') + ' selected';
        };
        form.addEventListener('change', function (e) {
            if (e.target && e.target.matches && e.target.matches('input[name="capabilities[]"]')) { update(); }
        });
        update();
    });
})();

// Profile tabs scroll as a strip on a narrow window. A focused tab at the
// end can sit half off the edge; pull it fully into the strip.
(function () {
    'use strict';
    var strips = document.querySelectorAll('.profile-tabs');
    for (var i = 0; i < strips.length; i++) {
        strips[i].addEventListener('focusin', function (event) {
            var tab = event.target;
            if (!tab || !tab.classList || !tab.classList.contains('profile-tab')) { return; }
            var scroller = tab.parentElement;
            if (!scroller) { return; }
            var pad = 12;
            var tabRect = tab.getBoundingClientRect();
            var scrollerRect = scroller.getBoundingClientRect();
            if (tabRect.left < scrollerRect.left + pad) {
                scroller.scrollLeft -= (scrollerRect.left + pad) - tabRect.left;
            } else if (tabRect.right > scrollerRect.right - pad) {
                scroller.scrollLeft += tabRect.right - (scrollerRect.right - pad);
            }
        });
    }
})();

// Profile activity disclosures enhance the server's linked, filtered list.
(function () {
    document.querySelectorAll('[data-activity-toggle]').forEach(function (button) {
        var detail = document.getElementById(button.getAttribute('aria-controls'));
        if (!detail) { return; }
        button.addEventListener('click', function () {
            var expanded = button.getAttribute('aria-expanded') !== 'true';
            detail.hidden = !expanded;
            button.setAttribute('aria-expanded', String(expanded));
            button.setAttribute('aria-label', (expanded ? 'Hide' : 'Show') + ' details: ' + button.getAttribute('data-activity-title'));
            button.querySelector('path').setAttribute('d', expanded ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6');
        });
        button.hidden = false;
    });
})();

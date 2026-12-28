// ==UserScript==
// @name         Syncro Tickets - My Ticket Timers
// @namespace    https://texomans.com/
// @version      1.0.1
// @description  Pin Syncro's existing timer dropdown and resume or pause its tickets.
// @match        https://*.syncromsp.com/*
// @updateURL    https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20My%20Ticket%20Timers.user.js
// @downloadURL  https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20My%20Ticket%20Timers.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const activePath = '/tickets/active_timers';
    const menuSelector = '.dropdown-menu, [role="menu"], .f-dropdown';
    const timerMarker = '.ticket-timer, [data-timer-id], [data-ticket-timer-id]';
    const pinKey = 'tns-my-ticket-timers-pinned';
    const styleId = 'tns-native-timer-style';
    const openInterval = 20_000;

    if (window.top !== window.self || document.getElementById(styleId)) return;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
        [data-tns-native-timer-menu] { translate: var(--tns-timer-menu-shift, none); }
        [data-tns-timer-pin-wrap], [data-tns-timer-action-wrap] {
            /* Keep injected content out of the native dropdown's intrinsic width. */
            display: block;
            contain: inline-size;
            min-width: 0;
        }
        [data-tns-timer-pinned] {
            display: block !important;
            visibility: visible !important;
            opacity: 1 !important;
            pointer-events: auto !important;
        }
        [data-tns-timer-pin-wrap] { padding: 4px 8px; text-align: end; }
        button[data-tns-timer-pin], button[data-tns-timer-action] {
            font: inherit; line-height: 1.2; color: inherit; background: transparent;
            border: 1px solid currentColor; border-radius: 4px; padding: 3px 7px;
            cursor: pointer;
        }
        [data-tns-native-timer-menu] button[data-tns-timer-action] {
            display: inline-flex !important; align-items: center; justify-content: center;
            gap: 6px; margin: 4px 8px 4px 6px; padding: 5px 10px !important;
            box-sizing: border-box; width: fit-content !important;
            min-width: 0 !important; max-width: calc(100% - 14px) !important;
            min-height: 32px; border: 1px solid #9bcafa !important;
            border-radius: 5px; background: #284b70 !important;
            color: #f6faff !important; font-size: 13px !important;
            font-weight: 600 !important; line-height: 1.2;
        }
        [data-tns-native-timer-menu] button[data-tns-timer-action]:hover:enabled {
            background: #365f8a !important;
        }
        button[data-tns-timer-action]:disabled { opacity: .55; cursor: default; }
        button[data-tns-timer-pin]:focus-visible, button[data-tns-timer-action]:focus-visible {
            outline: 2px solid currentColor; outline-offset: 2px;
        }
        [data-tns-timer-status] {
            display: block; margin-top: 4px; font-size: .85em;
            white-space: normal; overflow-wrap: anywhere;
        }
    `;
    document.head.append(style);

    let pinned = localStorage.getItem(pinKey) === 'true';
    let menu;
    let status;
    let refreshTask;
    let lastRefresh = 0;
    let openPreviously = false;
    let scheduled = false;
    let ticketTimers = new Map();
    const pending = new Set();

    function getNativeMenu() {
        const links = document.querySelectorAll(
            ':is(#user-menu-partial, #section_header, .syncro-top-nav-container) a[href*="/tickets/active_timers"]'
        );
        let hiddenMenu = null;
        for (const link of links) {
            if (link.origin !== location.origin || link.pathname.replace(/\/$/, '') !== activePath ||
                !/^all active timers$/i.test(link.textContent.trim().replace(/\s+/g, ' '))) continue;
            const dropdown = link.closest(menuSelector);
            if (!dropdown || !getTicketLinks(dropdown).length) continue;
            const hasOtherNavigation = [...dropdown.querySelectorAll('a[href]')].some(anchor =>
                anchor.closest(menuSelector) === dropdown && anchor.origin === location.origin &&
                !anchor.getAttribute('href').startsWith('#') &&
                anchor.pathname.replace(/\/$/, '') !== activePath && !getTicketId(anchor)
            );
            if (hasOtherNavigation) continue;
            if (isOpen(dropdown)) return dropdown;
            hiddenMenu ??= dropdown;
        }
        return hiddenMenu;
    }

    function getTicketId(link) {
        if (link.origin !== location.origin) return null;
        return /^\/tickets\/(\d+)\/?$/.exec(link.pathname)?.[1] ?? null;
    }

    function getTimerRow(link, dropdown, ticketId) {
        let row = link;
        for (let parent = link.parentElement; parent && parent !== dropdown; parent = parent.parentElement) {
            const hasOtherLinks = [...parent.querySelectorAll('a[href]')].some(anchor =>
                anchor.origin === location.origin && anchor.pathname !== link.pathname &&
                getTicketId(anchor) !== ticketId
            );
            if (hasOtherLinks) break;
            row = parent;
        }
        return row;
    }

    function getTicketLinks(dropdown) {
        const seen = new Set();
        return [...dropdown.querySelectorAll('a[href]')].flatMap(link => {
            const ticketId = getTicketId(link);
            if (!ticketId || link.closest(menuSelector) !== dropdown || seen.has(ticketId)) return [];
            const row = getTimerRow(link, dropdown, ticketId);
            const hasTimer = row.matches(timerMarker) || row.querySelector(timerMarker) ||
                /\b\d+:\d{2}(?::\d{2})?\b/.test(row.textContent);
            if (!hasTimer) return [];
            seen.add(ticketId);
            return [{ link, row, ticketId }];
        });
    }

    function getInlineTimerId(link, row) {
        const selector = '[data-timer-id], [data-ticket-timer-id]';
        for (let parent = link; parent; parent = parent.parentElement) {
            const nodes = [parent, ...parent.querySelectorAll(selector)];
            const ids = new Set(nodes.map(node => node.dataset.timerId || node.dataset.ticketTimerId)
                .filter(value => value && /^\d+$/.test(value)));
            if (ids.size === 1) return [...ids][0];
            if (parent === row) break;
        }
        return null;
    }

    function setStatus(message) {
        if (status && status.textContent !== message) status.textContent = message;
    }

    function setPinned(dropdown, button) {
        dropdown.toggleAttribute('data-tns-timer-pinned', pinned);
        button.setAttribute('aria-pressed', String(pinned));
        button.setAttribute('aria-label', pinned ? 'Unpin timer menu' : 'Pin timer menu');
        button.textContent = pinned ? 'Unpin' : 'Pin';
    }

    function mount(dropdown) {
        dropdown.dataset.tnsNativeTimerMenu = '';
        const group = document.createElement(/^(UL|OL)$/.test(dropdown.tagName) ? 'li' : 'div');
        group.dataset.tnsTimerPinWrap = '';
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.dataset.tnsTimerPin = '';
        status = document.createElement('span');
        status.setAttribute('role', 'status');
        status.dataset.tnsTimerStatus = '';
        pin.addEventListener('click', event => {
            event.stopPropagation();
            pinned = !pinned;
            localStorage.setItem(pinKey, String(pinned));
            setPinned(dropdown, pin);
        });
        group.append(pin, status);
        dropdown.prepend(group);
        setPinned(dropdown, pin);
    }

    function unmount() {
        if (!menu) return;
        menu.removeAttribute('data-tns-timer-pinned');
        menu.removeAttribute('data-tns-native-timer-menu');
        menu.style.removeProperty('--tns-timer-menu-shift');
        for (const node of menu.querySelectorAll('[data-tns-timer-pin-wrap], [data-tns-timer-action-wrap]')) {
            node.remove();
        }
        status = null;
        ticketTimers.clear();
    }

    function isOpen(dropdown) {
        return dropdown.getClientRects().length > 0 && getComputedStyle(dropdown).visibility === 'visible';
    }

    function keepMenuInViewport(dropdown) {
        const { left, right, width } = dropdown.getBoundingClientRect();
        if (!width) return;

        const property = '--tns-timer-menu-shift';
        const current = Number.parseFloat(dropdown.style.getPropertyValue(property)) || 0;
        const edge = 8;
        const viewport = document.documentElement.clientWidth;
        const leftCorrection = Math.ceil(edge - (left - current));
        const rightCorrection = Math.floor(viewport - edge - (right - current));
        const shift = Math.max(leftCorrection, Math.min(0, rightCorrection));
        if (shift === current) return;
        if (shift) dropdown.style.setProperty(property, `${shift}px`);
        else dropdown.style.removeProperty(property);
    }

    async function get(path, accept) {
        const response = await fetch(path, {
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(8000),
            headers: accept === 'application/json'
                ? { Accept: accept, 'X-Requested-With': 'XMLHttpRequest' }
                : { Accept: accept }
        });
        if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}`);
        return response;
    }

    async function resolveTimers(dropdown, durations) {
        const result = new Map();
        const links = getTicketLinks(dropdown);
        const needsLookup = new Set();
        for (const { link, row, ticketId } of links) {
            const id = getInlineTimerId(link, row) || ticketTimers.get(ticketId)?.id;
            if (id && Object.hasOwn(durations, id)) result.set(ticketId, { id, ...durations[id] });
            else needsLookup.add(ticketId);
        }

        if (needsLookup.size) {
            const response = await get(activePath, 'text/html');
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            const candidates = new Map();
            for (const row of doc.querySelectorAll('tr[data-ticket-id]')) {
                const ticketId = row.dataset.ticketId;
                const id = row.querySelector('.ticket-timer[data-timer-id]')?.dataset.timerId;
                if (!needsLookup.has(ticketId) || !id || !Object.hasOwn(durations, id)) continue;
                if (!candidates.has(ticketId)) candidates.set(ticketId, new Set());
                candidates.get(ticketId).add(id);
            }
            for (const [ticketId, ids] of candidates) {
                if (ids.size !== 1) continue;
                const [id] = ids;
                result.set(ticketId, { id, ...durations[id] });
            }
        }
        return result;
    }

    function draw(dropdown) {
        const links = getTicketLinks(dropdown);
        const liveControls = new Set();
        for (const { link, ticketId } of links) {
            const timer = ticketTimers.get(ticketId);
            if (!timer || (!timer.running && !timer.paused)) continue;
            let control = link.nextElementSibling;
            let button = control?.dataset.tnsTimerActionWrap === ticketId
                ? control.querySelector('button[data-tns-timer-action]') : null;
            if (!button) {
                control = document.createElement('span');
                control.dataset.tnsTimerActionWrap = ticketId;
                button = document.createElement('button');
                button.type = 'button';
                button.dataset.tnsTimerAction = ticketId;
                button.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    void changeTimer(ticketId);
                });
                control.append(button);
                link.after(control);
            }
            liveControls.add(control);
            const action = timer.running ? 'Pause' : 'Resume';
            const busy = pending.has(ticketId);
            const label = `${action} ${link.textContent.trim() || 'ticket timer'}`;
            const text = busy ? 'Working…' : timer.running ? '❚❚ Pause' : '▶ Resume';
            button.setAttribute('aria-label', label);
            button.disabled = busy;
            if (button.textContent !== text) button.textContent = text;
        }
        for (const old of dropdown.querySelectorAll('[data-tns-timer-action-wrap]')) {
            if (!liveControls.has(old)) old.remove();
        }
        if (isOpen(dropdown)) keepMenuInViewport(dropdown);
        return liveControls.size;
    }

    function refresh() {
        if (refreshTask) return refreshTask;
        const dropdown = menu;
        if (!dropdown?.isConnected || !isOpen(dropdown) || document.hidden) return Promise.resolve(false);
        const statusNode = status;
        const isCurrent = () => status === statusNode && menu === dropdown &&
            isOpen(dropdown) && getNativeMenu() === dropdown;
        lastRefresh = Date.now();
        refreshTask = (async () => {
            try {
                const response = await get('/tickets/timer_durations', 'application/json');
                const durations = await response.json();
                if (!durations || typeof durations !== 'object' || Array.isArray(durations)) {
                    throw new Error('Unexpected timer data');
                }
                if (!isCurrent()) return false;
                const timers = await resolveTimers(dropdown, durations);
                if (!isCurrent()) return false;
                ticketTimers = timers;
                const controls = draw(dropdown);
                setStatus(controls < getTicketLinks(dropdown).length ?
                    'Some timers could not be matched. Open All Active Timers for those controls.' : '');
                return true;
            } catch {
                if (isCurrent()) {
                    ticketTimers = new Map();
                    draw(dropdown);
                    setStatus('Could not load timer controls. Open All Active Timers.');
                }
                return false;
            } finally {
                refreshTask = null;
            }
        })();
        return refreshTask;
    }

    async function sendTimerAction(ticketId, shouldPause) {
        const action = shouldPause ? 'Pause' : 'Resume';
        const endpoint = shouldPause ? 'multi_pause' : 'multi_start';
        const csrf = document.querySelector('meta[name="csrf-token"]')?.content;
        if (!csrf) throw new Error('Syncro’s request token is missing. Reload the page and try again.');
        const response = await fetch(`/tickets/${ticketId}/ticket_timers/${endpoint}`, {
            method: shouldPause ? 'GET' : 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(8000),
            headers: {
                Accept: 'text/html, */*; q=0.01',
                'X-CSRF-Token': csrf,
                'X-Requested-With': 'XMLHttpRequest'
            }
        });
        if (!response.ok) throw new Error(`Syncro rejected ${action} (HTTP ${response.status}).`);
    }

    async function changeTimer(ticketId) {
        if (pending.has(ticketId)) return;
        const initial = ticketTimers.get(ticketId);
        if (!initial) return;
        const actionStatus = status;
        const shouldPause = initial.running === true;
        pending.add(ticketId);
        draw(menu);
        let message = '';
        try {
            if (!await refresh()) return;
            const current = ticketTimers.get(ticketId);
            if (!current || current.id !== initial.id || current.running !== shouldPause) return;
            await sendTimerAction(ticketId, shouldPause);
            let updated;
            for (const delay of [350, 850, 1600]) {
                await new Promise(resolve => setTimeout(resolve, delay));
                const response = await get('/tickets/timer_durations', 'application/json');
                updated = (await response.json())?.[current.id];
                if (shouldPause ? updated?.paused === true : updated?.running === true) {
                    sync();
                    if (menu?.isConnected) await refresh();
                    return;
                }
                sync();
                if (menu?.isConnected) {
                    await refresh();
                    const timer = ticketTimers.get(ticketId);
                    if (shouldPause ? timer?.paused === true : timer?.running === true) return;
                }
            }
            message = `Syncro still reports this timer as ${updated?.running ? 'running' : updated?.paused ? 'paused' : 'unavailable'}.`;
        } catch (error) {
            message = error instanceof Error && /^Syncro[’ ]/.test(error.message) ?
                error.message : 'Could not confirm the timer change. Open All Active Timers.';
        } finally {
            pending.delete(ticketId);
            if (menu?.isConnected) draw(menu);
            if (message && status === actionStatus) setStatus(message);
        }
    }

    function sync() {
        const dropdown = getNativeMenu();
        if (dropdown !== menu) {
            unmount();
            menu = dropdown;
            openPreviously = false;
            lastRefresh = 0;
        }
        if (!menu) return;
        const pin = menu.querySelector('[data-tns-timer-pin]');
        if (!pin && (pinned || isOpen(menu))) {
            mount(menu);
            openPreviously = false;
        }
        const open = isOpen(menu);
        if (open) keepMenuInViewport(menu);
        if (open && !document.hidden && (!openPreviously || Date.now() - lastRefresh >= openInterval)) {
            void refresh();
        }
        openPreviously = open;
    }

    function scheduleSync() {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            sync();
        });
    }

    // Let Syncro handle opens and closes. The interval picks up native navbar replacements.
    document.addEventListener('click', scheduleSync, true);
    document.addEventListener('visibilitychange', scheduleSync);
    window.addEventListener('resize', scheduleSync);
    setInterval(scheduleSync, 1000);
    sync();
})();

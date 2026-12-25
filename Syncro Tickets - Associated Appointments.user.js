// ==UserScript==
// @name         Syncro Tickets - Associated Appointments
// @namespace    https://texomans.com/
// @version      1.0.3
// @description  Displays linked ticket appointments using your signed-in Syncro session.
// @match        https://*.syncromsp.com/tickets*
// @updateURL    https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Appointments.user.js
// @downloadURL  https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Appointments.user.js
// @noframes
// @run-at       document-idle
// @sandbox      raw
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  // Editable defaults. The Tampermonkey menu can override these colors per tenant.
  const DEFAULT_COLORS = { upcoming: '#1765AD', today: '#F2C94C', soon: '#B4232B' };
  const URGENT_MINUTES = 120;
  const DEFAULT_LOOKAHEAD_DAYS = 90;
  const REFRESH_SECONDS = 15;
  // Syncro's displayed wall clock is interpreted in the browser's time zone.
  const COLOR_PREF = 'syncro-ticket-appointments-colors:' + location.origin;
  const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dateTimeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const dateOnlyFormat = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' });

  let colors = GM_getValue(COLOR_PREF, null) || DEFAULT_COLORS;
  let rendered = new WeakMap();
  const OWN = 'data-syncro-ticket-appointments';
  const OWN_SELECTOR = '[' + OWN + ']';
  const FIELD = 'syncro_userscript_appointments';
  const CELL_SELECTOR = '[role="gridcell"][data-field="' + FIELD + '"]';
  const WRAPPER_SELECTOR = '[' + OWN + '="content"]';
  const PREF = 'syncro-ticket-appointments-enabled:' + location.origin;
  const POSITION_PREF = 'syncro-ticket-appointments-position:' + location.origin;
  const LIST_PATH = /^\/tickets\/?$/;
  const registrations = new WeakMap();
  let currentGrid = null;
  let currentApi = null;
  let lastApiWarning = 0;
  let enabled = GM_getValue(PREF, true) !== false;
  let columnPosition = validatedPosition(GM_getValue(POSITION_PREF, null));
  const settingsLists = new WeakSet();
  let draggingAppointments = false;
  let dropMarker = null;
  let scanTimer = 0;
  let popup = null;

  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const normalize = value => clean(value).toLowerCase();
  const isList = () => LIST_PATH.test(location.pathname);

  function make(tag, kind) {
    const el = document.createElement(tag);
    el.setAttribute(OWN, kind);
    return el;
  }

  const CALENDAR_PATH = '/field_jobs/events.json';
  const TICKET_PATH = /^\/tickets\/(\d+)\/?$/;
  const REFRESH_MS = REFRESH_SECONDS * 1000;
  const ERROR_RETRY_MS = 90 * 1000;
  const MIN_REQUEST_GAP = 3 * 1000;
  const LOOKAHEAD_PREF = 'syncro-ticket-appointments-lookahead:' + location.origin;
  const observed = new Set();
  let lookaheadDays = GM_getValue(LOOKAHEAD_PREF, DEFAULT_LOOKAHEAD_DAYS);
  if (!validLookahead(lookaheadDays)) lookaheadDays = DEFAULT_LOOKAHEAD_DAYS;
  let appointmentsByTicket = null;
  let loadError = '';
  let activeRequest = null;
  let refreshAfter = 0;
  let nextRequestAt = 0;
  let pausedUntil = 0;

  function matchingPath(href, pattern) {
    if (typeof href !== 'string' || !href) return '';
    try {
      const url = new URL(href, location.origin);
      if (url.origin === location.origin) return url.pathname.match(pattern)?.[1] || '';
    } catch (_) {}
    return '';
  }

  function explicitDay(timestamp) {
    const match = typeof timestamp === 'string' && timestamp.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/);
    return match ? match[0] : '';
  }

  function calendarDay(timestamp) {
    const date = new Date(timestamp);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0')).join('-');
  }

  function shiftCalendarDay(now, days) {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    return calendarDay(date);
  }

  function validLookahead(days) {
    return Number.isSafeInteger(days) && days >= 1 && /^\d{4}-\d{2}-\d{2}$/.test(shiftCalendarDay(Date.now(), days + 1));
  }

  function calendarUrl(now, days) {
    const url = new URL(CALENDAR_PATH, location.origin);
    url.searchParams.set('location_id', '');
    url.searchParams.set('start', shiftCalendarDay(now, -7));
    // Calendar requests use an exclusive end date.
    url.searchParams.set('end', shiftCalendarDay(now, days + 1));
    return url;
  }

  function retryDelay(value) {
    if (/^\d+$/.test(value || '')) return Math.max(1000, Number(value) * 1000);
    const until = Date.parse(value);
    return Number.isFinite(until) ? Math.max(1000, until - Date.now()) : 60000;
  }

  async function readCalendar(now, days, signal) {
    const url = calendarUrl(now, days);
    const response = await fetch(url, {
      method: 'GET', credentials: 'same-origin', redirect: 'error', cache: 'no-cache',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)])
    });
    if (!response.ok) {
      const error = new Error('Syncro Calendar returned HTTP ' + response.status + '.');
      if (response.status === 429) error.retryAfterMs = retryDelay(response.headers.get('retry-after'));
      throw error;
    }
    const received = new URL(response.url);
    if (received.origin !== url.origin || received.pathname !== url.pathname ||
        !/^application\/json\b/i.test(response.headers.get('content-type') || '')) {
      throw new Error('Unexpected Syncro Calendar response. Check your sign-in.');
    }
    return parseCalendarEvents(await response.json());
  }

  function pumpRequests() {
    const now = Date.now();
    if (!enabled || !isList() || document.hidden || activeRequest || !observed.size ||
        now < Math.max(refreshAfter, nextRequestAt, pausedUntil)) return;
    const controller = new AbortController();
    activeRequest = controller;
    nextRequestAt = now + MIN_REQUEST_GAP;

    readCalendar(now, lookaheadDays, controller.signal).then(appointments => {
      if (activeRequest !== controller) return;
      appointmentsByTicket = appointments;
      loadError = '';
      refreshAfter = Date.now() + REFRESH_MS;
    }).catch(error => {
      if (activeRequest !== controller) return;
      loadError = error.message || 'Could not load Syncro Calendar.';
      if (error.retryAfterMs) pausedUntil = Math.max(pausedUntil, Date.now() + error.retryAfterMs);
      refreshAfter = Math.max(pausedUntil, Date.now() + ERROR_RETRY_MS);
    }).finally(() => {
      if (activeRequest !== controller) return;
      activeRequest = null;
      scheduleScan();
    });
  }

  function stopRequests() {
    const request = activeRequest;
    activeRequest = null;
    request?.abort();
  }

  function refreshNow() {
    if (!enabled || !isList()) return;
    refreshAfter = 0;
    scheduleScan();
  }

  function editLookahead() {
    const value = window.prompt('Days ahead to check for appointments. Leave blank to restore the default.', String(lookaheadDays));
    if (value === null) return;
    const next = value.trim() ? Number(value.trim()) : DEFAULT_LOOKAHEAD_DAYS;
    if (!validLookahead(next)) {
      window.alert('Enter a positive whole number of days.');
      return;
    }
    if (next === lookaheadDays) return;
    lookaheadDays = next;
    GM_setValue(LOOKAHEAD_PREF, next);
    stopRequests();
    appointmentsByTicket = null;
    loadError = '';
    refreshNow();
  }

  function parseCalendarEvents(events) {
    if (!Array.isArray(events)) throw new Error('Unexpected Syncro Calendar response.');
    const byTicket = new Map();
    const seen = new Set();
    for (const event of events) {
      const ticketId = matchingPath(event?.url, TICKET_PATH);
      if (!ticketId) continue;
      const id = String(event.appointment_id ?? '');
      if (!/^\d+$/.test(id)) continue;
      const start = Date.parse(event.start);
      const end = Date.parse(event.end);
      if (!Number.isFinite(start)) continue;
      const key = ticketId + '/' + id;
      if (seen.has(key)) continue;
      seen.add(key);

      // All-day events belong to the calendar date, even if the browser is in another zone.
      const allDay = event.allDay === true;
      const startDay = allDay ? explicitDay(event.start) : calendarDay(start);
      if (!startDay) continue;
      const endDay = allDay ? explicitDay(event.end) : '';
      const endAtMidnight = typeof event.end === 'string' &&
        /^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.0+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(event.end);
      const lastDay = endDay > startDay && endAtMidnight
        ? shiftCalendarDay(new Date(endDay + 'T12:00:00').getTime(), -1)
        : endDay > startDay ? endDay : startDay;
      const item = {
        id,
        summary: clean(event.title).replace(/^\[[A-Z]\]\s+/, '') || 'Appointment',
        startDay,
        endDay: lastDay,
        start,
        end: Number.isFinite(end) && end >= start ? end : start,
        allDay
      };
      if (!byTicket.has(ticketId)) byTicket.set(ticketId, []);
      byTicket.get(ticketId).push(item);
    }
    for (const items of byTicket.values()) items.sort((a, b) => a.start - b.start);
    return byTicket;
  }

  function appointmentLabel(item, now, today) {
    if (item.allDay) {
      if (item.endDay < today) return null;
      if (item.startDay <= today) return { level: 'today', text: 'Today · All day' };
      return { level: 'upcoming', text: dateOnlyFormat.format(Date.parse(item.startDay + 'T00:00:00Z')) + ' · All day' };
    }
    const remaining = item.start - now;
    if (remaining < 0 && item.end <= now) return null;
    if (remaining < 0) return { level: 'soon', text: 'In progress · ' + timeFormat.format(item.start) };
    if (remaining <= URGENT_MINUTES * 60000) {
      const time = item.startDay === today ? timeFormat.format(item.start) : dateTimeFormat.format(item.start);
      return { level: 'soon', text: 'Soon · ' + time };
    }
    if (item.startDay === today) return { level: 'today', text: 'Today · ' + timeFormat.format(item.start) };
    return { level: 'upcoming', text: dateTimeFormat.format(item.start) };
  }

  function setColors() {
    const result = window.prompt(
      'Appointment badge colors as three hex values: Upcoming, Today, Soon. Leave blank for defaults.',
      [colors.upcoming, colors.today, colors.soon].join(', ')
    );
    if (result === null) return;
    const values = result.split(',').map(value => value.trim());
    if (result.trim() && (values.length !== 3 || values.some(value => !/^#[\da-f]{6}$/i.test(value)))) {
      window.alert('Enter three colors in #RRGGBB format.');
      return;
    }
    colors = result.trim() ? { upcoming: values[0], today: values[1], soon: values[2] } : DEFAULT_COLORS;
    GM_setValue(COLOR_PREF, result.trim() ? colors : null);
    rendered = new WeakMap();
    scheduleScan();
  }

  function badgeTextColor(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
      const s = parseInt(pair, 16) / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722 > 0.179 ? '#000' : '#fff';
  }

  function closePopup(restoreFocus = false) {
    if (!popup) return;
    const { panel, button } = popup;
    popup = null;
    panel.remove();
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus && button.isConnected) button.focus();
  }

  function solidBackground(el) {
    for (let node = el; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (color && color !== 'transparent' && color !== 'rgba(0, 0, 0, 0)') return color;
    }
    return getComputedStyle(el).color === 'rgb(0, 0, 0)' ? '#fff' : 'Canvas';
  }

  function openPopup(button, ticketId, items) {
    if (popup?.button === button) { closePopup(true); return; }
    closePopup();
    const panel = make('div', 'popup');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Ticket appointments');
    panel.id = 'syncro-ticket-appointments-popup';
    const cell = button.closest('[role="gridcell"]');
    panel.style.backgroundColor = solidBackground(cell);
    panel.style.color = getComputedStyle(cell).color;
    const heading = document.createElement('div');
    heading.className = 'syncro-appt-popup-heading';
    heading.textContent = 'Appointments (' + items.length + ')';
    panel.appendChild(heading);
    const list = document.createElement('ul');
    for (const { item, label } of items) {
      const entry = document.createElement('li');
      const appointmentLink = document.createElement('a');
      appointmentLink.href = '/appointments/' + item.id;
      appointmentLink.target = '_blank';
      appointmentLink.rel = 'noopener noreferrer';
      appointmentLink.textContent = label.text + ' · ' + item.summary;
      if (label.note) appointmentLink.title = label.note;
      entry.appendChild(appointmentLink);
      list.appendChild(entry);
    }
    panel.appendChild(list);
    const link = document.createElement('a');
    link.href = '/tickets/' + ticketId;
    link.textContent = 'Open ticket';
    panel.appendChild(link);
    document.body.appendChild(panel);
    const box = button.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    panel.style.left = Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8)) + 'px';
    panel.style.top = (box.bottom + height + 8 < window.innerHeight ? box.bottom + 4 : Math.max(8, box.top - height - 4)) + 'px';
    button.setAttribute('aria-expanded', 'true');
    popup = { panel, button };
    list.querySelector('a')?.focus();
  }

  function popupButton(text, title, className, ticketId, items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = text;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', event => {
      event.stopPropagation();
      openPopup(button, ticketId, items);
    });
    return button;
  }

  function render(cell, now, today) {
    const ticketId = cell.dataset.appointmentTicketId;
    const items = [];
    for (const item of appointmentsByTicket?.get(ticketId) ?? []) {
      const label = appointmentLabel(item, now, today);
      if (label) items.push({ item, label });
    }
    let status = '';
    let detail = '';
    if (!appointmentsByTicket) {
      status = loadError ? 'Unavailable' : '…';
      detail = loadError || 'Loading Syncro Calendar';
    } else if (!items.length) {
      status = '—';
      detail = loadError || 'No active or upcoming appointments within ' + lookaheadDays + ' days';
    }

    // Avoid disturbing focus or an open popup when there is no visible change.
    const key = JSON.stringify([status, detail, loadError, items]);
    if (rendered.get(cell) === key && cell.childNodes.length) return;
    if (popup?.button.closest(WRAPPER_SELECTOR) === cell) closePopup(true);
    rendered.set(cell, key);
    cell.replaceChildren();
    cell.removeAttribute('title');
    if (status) {
      cell.textContent = status;
      cell.title = detail;
      return;
    }

    const content = document.createElement('div');
    content.className = 'syncro-appt-content';
    const { item, label } = items[0];
    const badgeTitle = [label.text, item.summary, loadError && 'Showing last successful calendar result'].filter(Boolean).join(' · ');
    const badge = popupButton(label.text, badgeTitle, 'syncro-appt-first', ticketId, items);
    const color = colors[label.level];
    badge.style.setProperty('background-color', color, 'important');
    badge.style.setProperty('color', badgeTextColor(color), 'important');
    content.appendChild(badge);
    if (items.length > 1) {
      content.appendChild(popupButton('+' + (items.length - 1), 'Show all ' + items.length + ' ticket appointments',
        'syncro-appt-count', ticketId, items));
    }
    cell.appendChild(content);
  }

  function removeWrapper(wrapper) {
    if (popup?.button.closest(WRAPPER_SELECTOR) === wrapper) closePopup();
    observed.delete(wrapper);
    wrapper.remove();
  }

  function gridApi(grid) {
    function candidate(value) {
      try {
        const api = value?.current || value;
        return typeof api?.getAllColumns === 'function' &&
          typeof api?.getRow === 'function' &&
          typeof api?.updateColumns === 'function' ? api : null;
      } catch (_) { return null; }
    }
    try {
      const key = Object.keys(grid).find(k => k.startsWith('__reactFiber$'));
      let fiber = key ? grid[key] : null;
      for (let depth = 0; fiber && depth < 80; depth++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        let api = candidate(props?.apiRef) || candidate(props?.value) || candidate(props?.privateApiRef);
        if (api) return api;
        let hook = fiber.memoizedState;
        for (let i = 0; hook && i < 60; i++, hook = hook.next) {
          api = candidate(hook.memoizedState);
          if (api) return api;
        }
      }
    } catch (_) { /* React ownership is an implementation detail. */ }
    return null;
  }

  function ticketColumns(api) {
    try {
      const columns = api.getAllColumns();
      const fields = new Set(columns.map(col => col.field));
      return fields.has('number') && fields.has('subject') &&
        fields.has('actions') && fields.has('customer_business_then_name') ? columns : null;
    } catch (_) { return null; }
  }

  function findTicketGrid() {
    const pageDocument = typeof unsafeWindow !== 'undefined' ? unsafeWindow.document : document;
    for (const grid of pageDocument.querySelectorAll('[role="treegrid"],[role="grid"]')) {
      const api = grid === currentGrid && currentApi && ticketColumns(currentApi)
        ? currentApi : gridApi(grid);
      if (api && ticketColumns(api)) return { grid, api };
    }
    return null;
  }

  function nativeAppointmentColumn(columns) {
    return columns.some(col => col.field !== FIELD &&
      /^(?:(?:associated|upcoming|next) )?appointments?$/i.test(clean(col.headerName || col.field)));
  }

  function findRegistration(api) {
    if (!registrations.has(api)) registrations.set(api, { lastAttempt: 0, attempts: [] });
    return registrations.get(api);
  }

  function registerColumn(api, columns) {
    if (nativeAppointmentColumn(columns)) return false;
    if (columns.some(col => col.field === FIELD)) return true;
    const registration = findRegistration(api);
    const now = Date.now();
    registration.attempts = registration.attempts.filter(time => now - time < 30000);
    // Some host implementations regenerate their controlled columns. Reapply
    // after a normal rerender, but avoid a loop if the host rejects the field.
    if (now - registration.lastAttempt < 1000 || registration.attempts.length >= 4) return false;
    registration.lastAttempt = now;
    registration.attempts.push(now);
    try {
      api.updateColumns([{
        field: FIELD,
        headerName: 'Appointments',
        description: 'Associated appointments (displayed by Tampermonkey)',
        type: 'string',
        width: 236,
        minWidth: 145,
        maxWidth: 350,
        sortable: false,
        filterable: false,
        editable: false,
        groupable: false,
        aggregable: false,
        pinnable: false,
        disableReorder: false,
        disableExport: true,
        hideable: true,
        // MUI creates and positions the actual column and empty gridcells.
        // The userscript supplies DOM content inside these cells without
        // importing or constructing React elements from another runtime.
        renderCell: () => null
      }]);
      // Syncro's actions column is pinned right; appending this new
      // unpinned column naturally places it before that gear visually.
      // Saved position is applied separately to our column only.
      return true;
    } catch (error) {
      console.warn('[Syncro Associated Appointments] Could not register Appointments column:', error?.message || error);
      return false;
    }
  }

  function setColumnVisibility(api, show) {
    try {
      if (typeof api.setColumnVisibility === 'function' &&
          ticketColumns(api)?.some(col => col.field === FIELD)) {
        api.setColumnVisibility(FIELD, show);
      }
    } catch (error) {
      console.warn('[Syncro Associated Appointments] Unable to change column visibility:', error?.message || error);
    }
  }

  // Syncro's Adjust Table Columns modal is a react-beautiful-dnd list. Its
  // native draggable registry is Syncro-owned: never insert a fake registered
  // draggable, edit the native column config, or intercept someone else's drag.
  const NATIVE_HANDLE = '[data-rbd-drag-handle-draggable-id]';
  const NATIVE_DRAGGABLE = '[data-rbd-draggable-id]';
  const NATIVE_LIST = '[data-rbd-droppable-id]';
  const MENU_ROW = '[' + OWN + '="settings-row"]';
  const MENU_MIME = 'application/x-syncro-ticket-appointments';
  const KNOWN_FIELDS = {
    customer: 'customer_business_then_name', contact: 'contact_fullname',
    issue: 'problem_type', subject: 'subject', tech: 'user_id',
    status: 'status', type: 'ticket_type_name', priority: 'priority',
    'last updated': 'updated_at', 'due date': 'due_date',
    created: 'created_at', sla: 'sla_name', contract: 'contract_name',
    'site/address': 'address_id', creator: 'creator_name_or_email',
    invoiced: 'Invoiced', charges: 'Charges', timer: 'Timer',
    'billing status': 'billing_status', 'billable time': 'total_formatted_billable_time',
    'ticket tags': 'tag_list', 'response time': 'response_time',
    'resolution time': 'resolution_time', 'customer tags': 'customer_tag_list',
    parent: 'parent'
  };

  function validatedPosition(value) {
    if (!value || typeof value.field !== 'string' || !value.field ||
        value.field === FIELD || !['before', 'after'].includes(value.side)) return null;
    return { field: value.field, side: value.side };
  }

  function resolveMenuField(label, columns) {
    const name = normalize(label);
    // Use the observed native IDs for standard/custom columns, then fall back
    // to an unambiguous exact header/field match for future Syncro additions.
    const custom = name.startsWith('custom:') ? clean(label.slice(label.indexOf(':') + 1)) : null;
    const expected = custom != null ? 'properties_' + custom : KNOWN_FIELDS[name];
    if (expected && columns.some(col => col.field === expected)) return expected;
    const matches = columns.filter(col => col.field !== FIELD &&
      (normalize(col.headerName) === name || normalize(col.field) === name));
    return matches.length === 1 ? matches[0].field : '';
  }

  function desiredColumnIndex(columns, position) {
    if (!position || !columns.some(col => col.field === FIELD)) return -1;
    const others = columns.filter(col => col.field !== FIELD);
    const anchor = others.findIndex(col => col.field === position.field);
    return anchor < 0 ? -1 : anchor + (position.side === 'after' ? 1 : 0);
  }

  function applySavedPosition(api, force = false) {
    if (!columnPosition || typeof api?.setColumnIndex !== 'function') return;
    const columns = ticketColumns(api);
    if (!columns) return;
    const index = desiredColumnIndex(columns, columnPosition);
    if (index < 0 || columns.findIndex(col => col.field === FIELD) === index) return;
    const registration = findRegistration(api);
    const now = Date.now();
    registration.positionAttempts = (registration.positionAttempts || []).filter(time => now - time < 30000);
    // Controlled native layouts may re-render; avoid a retry loop if the host
    // refuses a position. A new user drop is allowed immediately.
    if (!force && (now - (registration.lastPositionAttempt || 0) < 1500 ||
        registration.positionAttempts.length >= 4)) return;
    registration.lastPositionAttempt = now;
    registration.positionAttempts.push(now);
    try {
      // Only move our field using the public grid API. Never save/reorder
      // the native column list directly or manipulate React's state.
      api.setColumnIndex(FIELD, index);
    } catch (error) {
      console.warn('[Syncro Associated Appointments] Unable to move Appointments column:', error?.message || error);
    }
  }

  function savePosition(field, side) {
    const position = validatedPosition({ field, side });
    if (!position) return;
    columnPosition = position;
    GM_setValue(POSITION_PREF, position);
    if (currentApi) applySavedPosition(currentApi, true);
    syncColumnSettings();
    scheduleScan();
  }

  function directChild(list, el) {
    while (el && el.parentElement !== list) el = el.parentElement;
    return el;
  }

  function getNativeRows(list, columns) {
    const rows = [];
    const seen = new Set();
    for (const handle of list.querySelectorAll(NATIVE_HANDLE)) {
      const label = handle.getAttribute('data-rbd-drag-handle-draggable-id');
      const wrapper = handle.closest(NATIVE_DRAGGABLE) || handle.parentElement;
      const row = directChild(list, wrapper);
      if (!row || seen.has(row)) continue;
      seen.add(row);
      rows.push({ row, label, field: resolveMenuField(label, columns), handle });
    }
    return rows;
  }

  function findColumnSettings(columns) {
    for (const list of document.querySelectorAll(NATIVE_LIST)) {
      if (!list.getClientRects().length) continue;
      const rows = getNativeRows(list, columns);
      const names = new Set(rows.map(item => normalize(item.label)));
      // Only target Syncro's ticket-column panel, not other RBD lists.
      if (names.has('customer') && names.has('subject') &&
          names.has('status') && (names.has('contact') || names.has('issue'))) {
        return { list, rows };
      }
    }
    return null;
  }

  function clearDropMarker() {
    if (!dropMarker) return;
    dropMarker.row.classList.remove('syncro-appt-drop-before', 'syncro-appt-drop-after');
    dropMarker = null;
  }

  function moveMenuRow(row, list, rows) {
    const anchor = columnPosition && rows.find(item => item.field === columnPosition.field);
    const next = anchor ? (columnPosition.side === 'before'
      ? anchor.row : anchor.row.nextElementSibling) : null;
    if (next === row) return;
    if (row.parentElement !== list || row.nextElementSibling !== next) list.insertBefore(row, next);
  }

  function keyboardMove(row, key) {
    const list = row.parentElement;
    const columns = currentApi && ticketColumns(currentApi);
    if (!list || !columns) return;
    const rows = getNativeRows(list, columns).filter(item => item.field);
    if (!rows.length) return;
    if (key === 'Home') return savePosition(rows[0].field, 'before');
    if (key === 'End') return savePosition(rows[rows.length - 1].field, 'after');
    const siblings = [...list.children];
    const index = siblings.indexOf(row);
    if (key === 'ArrowUp') {
      const previous = rows.filter(item => siblings.indexOf(item.row) < index).pop();
      if (previous) savePosition(previous.field, 'before');
    } else if (key === 'ArrowDown') {
      const next = rows.find(item => siblings.indexOf(item.row) > index);
      if (next) savePosition(next.field, 'after');
    }
  }

  function createSettingsRow(sample) {
    const row = make('div', 'settings-row');
    row.className = 'syncro-appt-settings-row';
    // Match the measured native item height and inherit the site's theme.
    const height = sample?.getBoundingClientRect().height;
    if (height >= 16 && height <= 50) row.style.minHeight = height + 'px';
    const checkbox = document.createElement('button');
    checkbox.type = 'button';
    checkbox.className = 'syncro-appt-settings-check';
    checkbox.setAttribute('role', 'checkbox');
    checkbox.title = 'Show or hide the Associated Appointments column';
    const checkIcon = document.createElement('i');
    checkIcon.setAttribute('aria-hidden', 'true');
    checkbox.append(checkIcon, document.createTextNode('Appointments'));
    checkbox.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      setEnabled(!enabled);
    });

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'syncro-appt-settings-handle';
    handle.draggable = true;
    handle.setAttribute('aria-label', 'Move Appointments column; drag or use arrow, Home and End keys');
    handle.title = 'Drag to move Appointments (or focus and use ↑ / ↓)';
    const bars = document.createElement('i');
    bars.className = 'far fa-fw fa-bars grey-icon';
    bars.setAttribute('aria-hidden', 'true');
    handle.appendChild(bars);
    handle.addEventListener('dragstart', event => {
      if (!event.dataTransfer) return;
      draggingAppointments = true;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(MENU_MIME, 'appointments');
      // Firefox requires a text item for HTML5 drag initiation.
      event.dataTransfer.setData('text/plain', 'Appointments');
      row.classList.add('syncro-appt-settings-dragging');
      event.stopPropagation();
    });
    handle.addEventListener('dragend', () => {
      draggingAppointments = false;
      row.classList.remove('syncro-appt-settings-dragging');
      clearDropMarker();
      scheduleScan();
    });
    handle.addEventListener('keydown', event => {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      keyboardMove(row, event.key);
      handle.focus();
    });
    row.append(checkbox, handle);
    return row;
  }

  function ownDragTarget(event, list) {
    const columns = currentApi && ticketColumns(currentApi);
    if (!columns || !draggingAppointments) return null;
    const target = event.target.nodeType === 1 ? event.target : event.target.parentElement;
    if (!target || target.closest(MENU_ROW)) return null;
    const rows = getNativeRows(list, columns).filter(item => item.field);
    const wrapper = target.closest(NATIVE_DRAGGABLE);
    const entry = rows.find(item => item.row === directChild(list, wrapper || target));
    if (!entry) return null;
    const rect = entry.row.getBoundingClientRect();
    return { row: entry.row, field: entry.field, side: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' };
  }

  function installListHandlers(list) {
    if (settingsLists.has(list)) return;
    settingsLists.add(list);
    list.addEventListener('dragover', event => {
      if (!draggingAppointments) return;
      const target = ownDragTarget(event, list);
      if (!target) { clearDropMarker(); return; }
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      if (dropMarker?.row !== target.row || dropMarker?.side !== target.side) {
        clearDropMarker();
        target.row.classList.add('syncro-appt-drop-' + target.side);
        dropMarker = target;
      }
    }, true);
    list.addEventListener('drop', event => {
      if (!draggingAppointments) return;
      const target = ownDragTarget(event, list);
      event.preventDefault();
      event.stopPropagation();
      draggingAppointments = false;
      clearDropMarker();
      list.querySelector(MENU_ROW)?.classList.remove('syncro-appt-settings-dragging');
      if (target) savePosition(target.field, target.side);
    }, true);
    list.addEventListener('dragleave', event => {
      if (draggingAppointments && !list.contains(event.relatedTarget)) clearDropMarker();
    });
  }

  function removeSettingsRows() {
    for (const row of document.querySelectorAll(MENU_ROW)) row.remove();
    draggingAppointments = false;
    clearDropMarker();
  }

  function syncColumnSettings() {
    const columns = currentApi && ticketColumns(currentApi);
    if (!columns || nativeAppointmentColumn(columns) || !isList()) {
      removeSettingsRows();
      return;
    }
    const match = findColumnSettings(columns);
    if (!match) { removeSettingsRows(); return; }
    const { list, rows } = match;
    for (const duplicate of document.querySelectorAll(MENU_ROW)) {
      if (duplicate.parentElement !== list) duplicate.remove();
    }
    let row = list.querySelector(MENU_ROW);
    if (!row) row = createSettingsRow(rows[0]?.row);
    const checkbox = row.querySelector('[role="checkbox"]');
    checkbox.setAttribute('aria-checked', String(enabled));
    checkbox.querySelector('i').className = enabled ? 'far fa-square-check' : 'far fa-square';
    installListHandlers(list);
    if (!draggingAppointments) moveMenuRow(row, list, rows);
  }

  function setEnabled(show) {
    enabled = Boolean(show);
    GM_setValue(PREF, enabled);
    if (!enabled) {
      closePopup();
      if (currentApi) setColumnVisibility(currentApi, false);
      stopRequests();
    } else {
      const match = findTicketGrid();
      if (match) setColumnVisibility(match.api, true);
    }
    scan();
  }

  function ticketIdForCell(cell, api) {
    const rowEl = cell.closest('.MuiDataGrid-row[data-id],[role="row"][data-id]');
    const id = rowEl?.getAttribute('data-id') || '';
    if (!/^\d+$/.test(id)) return '';
    try {
      const row = api.getRow(Number(id)) || api.getRow(id);
      if (!row || String(row.id) !== id || row.number == null || !/^\d+$/.test(String(row.number))) return '';
      return id;
    } catch (_) { return ''; }
  }

  function prepareGrid(grid, api) {
    const now = Date.now();
    const today = calendarDay(now);
    const used = new Set();
    for (const cell of grid.querySelectorAll(CELL_SELECTOR)) {
      const id = ticketIdForCell(cell, api);
      if (!id) {
        const obsolete = cell.querySelector(WRAPPER_SELECTOR);
        if (obsolete) removeWrapper(obsolete);
        continue;
      }
      let wrapper = cell.querySelector(WRAPPER_SELECTOR);
      if (wrapper && wrapper.dataset.appointmentTicketId !== id) {
        removeWrapper(wrapper);
        wrapper = null;
      }
      if (!wrapper) {
        wrapper = make('div', 'content');
        wrapper.dataset.appointmentTicketId = id;
        cell.appendChild(wrapper);
      }
      used.add(wrapper);
      observed.add(wrapper);
      render(wrapper, now, today);
    }
    for (const wrapper of observed) {
      if (!used.has(wrapper)) removeWrapper(wrapper);
    }
  }

  function scan() {
    scanTimer = 0;
    const match = isList() ? findTicketGrid() : null;
    currentGrid = match?.grid ?? null;
    currentApi = match?.api ?? null;
    if (!match) {
      stopRequests();
      removeSettingsRows();
      for (const wrapper of observed) removeWrapper(wrapper);
      if (isList() && document.querySelector('[role="treegrid"],[role="grid"]') &&
          Date.now() - lastApiWarning > 30000) {
        lastApiWarning = Date.now();
        console.warn('[Syncro Associated Appointments] Ticket grid API unavailable.');
      }
      return;
    }
    const columns = ticketColumns(currentApi);
    if (enabled && columns && registerColumn(currentApi, columns)) {
      applySavedPosition(currentApi);
      prepareGrid(currentGrid, currentApi);
      pumpRequests();
    } else {
      stopRequests();
      for (const wrapper of observed) removeWrapper(wrapper);
    }
    syncColumnSettings();
    if (popup && !popup.button.isConnected) closePopup();
  }

  function scheduleScan() {
    if (!scanTimer) scanTimer = setTimeout(scan, 120);
  }

  const style = make('style', 'style');
  style.dataset.scriptVersion = '1.0.3';
  style.textContent = `
    [data-field="${FIELD}"][role="gridcell"] { display: flex; align-items: center; }
    [${OWN}="content"] { min-width: 0; max-width: 100%; width: 100%; white-space: nowrap; overflow: hidden; }
    .syncro-appt-content { display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
    .syncro-appt-first { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; max-width: 100%; font: inherit; font-size: .9em; line-height: 1.45; border: 0; border-radius: 999px; padding: 1px 8px; cursor: pointer; }
    .syncro-appt-count { font: inherit; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: 4px; padding: 0 5px; line-height: 1.45; cursor: pointer; flex: 0 0 auto; }
    .syncro-appt-count:hover,.syncro-appt-first:hover { text-decoration: underline; }
    [${OWN}="popup"] { position: fixed; z-index: 2147483000; min-width: min(200px, calc(100vw - 16px)); max-width: min(420px, calc(100vw - 16px)); max-height: min(320px, calc(100vh - 16px)); overflow: auto; padding: 9px 12px; border: 1px solid currentColor; border-radius: 5px; box-shadow: 0 4px 14px #0004; }
    [${OWN}="popup"] a { display: block; padding: 5px 0; overflow-wrap: anywhere; }
    [${OWN}="popup"] ul { margin: 5px 0; padding-inline-start: 18px; }
    .syncro-appt-popup-heading { font-weight: 600; padding-bottom: 5px; border-bottom: 1px solid currentColor; margin-bottom: 3px; }
    .syncro-appt-settings-row { display: flex; align-items: center; justify-content: space-between; padding: 0; min-height: 22px; }
    .syncro-appt-settings-check,.syncro-appt-settings-handle { font: inherit; color: inherit; background: transparent; border: 0; padding: 0; margin: 0; line-height: inherit; cursor: pointer; }
    .syncro-appt-settings-check { text-align: left; display: inline-flex; align-items: center; gap: 2px; }
    .syncro-appt-settings-handle { cursor: grab; display: inline-flex; align-items: center; }
    .syncro-appt-settings-handle:active { cursor: grabbing; }
    .syncro-appt-settings-dragging { opacity: .55; }
    .syncro-appt-drop-before { box-shadow: inset 0 2px #5799e3 !important; }
    .syncro-appt-drop-after { box-shadow: inset 0 -2px #5799e3 !important; }
  `;
  document.head.appendChild(style);

  GM_registerMenuCommand('Toggle Associated Appointments column', () => setEnabled(!enabled));
  GM_registerMenuCommand('Reset Associated Appointments column position', () => {
    columnPosition = null;
    GM_setValue(POSITION_PREF, null);
    // With no anchor, return to the final unpinned position before the
    // pinned actions gear. Move only our own column.
    if (currentApi && typeof currentApi.setColumnIndex === 'function') {
      const columns = ticketColumns(currentApi);
      if (columns?.some(col => col.field === FIELD)) {
        try { currentApi.setColumnIndex(FIELD, columns.length - 1); } catch (_) {}
      }
    }
    syncColumnSettings();
    scheduleScan();
  });
  GM_registerMenuCommand('Refresh Appointments', refreshNow);
  GM_registerMenuCommand('Edit Appointments colors', setColors);
  GM_registerMenuCommand('Edit Appointments lookahead', editLookahead);

  document.addEventListener('click', event => {
    if (popup && !popup.panel.contains(event.target) && !popup.button.contains(event.target)) closePopup();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && popup) { event.stopPropagation(); closePopup(true); }
  });
  document.addEventListener('scroll', event => {
    if (popup && !popup.panel.contains(event.target)) closePopup();
  }, true);
  window.addEventListener('resize', () => closePopup());
  window.addEventListener('popstate', scheduleScan);
  window.addEventListener('pageshow', scheduleScan);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleScan(); });

  const observer = new MutationObserver(records => {
    const relevant = records.some(record => {
      if (record.target.nodeType === 1 && record.target.closest(OWN_SELECTOR)) return false;
      if (record.type === 'attributes') return true;
      if ([...record.removedNodes].some(node => node.nodeType === 1 && node.matches(WRAPPER_SELECTOR + ',' + MENU_ROW))) return true;
      const nodes = [...record.addedNodes, ...record.removedNodes];
      return nodes.some(node => node.nodeType !== 1 || !node.hasAttribute(OWN));
    });
    if (relevant) scheduleScan();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-id', 'data-field', 'aria-colindex', 'data-rbd-draggable-id', 'data-rbd-droppable-id'] });
  setInterval(() => { if (!document.hidden) scheduleScan(); }, 3000);
  scan();
})();

// ==UserScript==
// @name         Syncro Tickets - Associated Assets
// @namespace    https://texomans.com/
// @version      1.0.2
// @description  Displays linked assets in the Tickets list with a compact expandable asset count.
// @match        https://*.syncromsp.com/tickets*
// @updateURL    https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Assets.user.js
// @downloadURL  https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Associated%20Assets.user.js
// @run-at       document-idle
// @sandbox      raw
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  const OWN = 'data-tns-ticket-assets';
  const OWN_SELECTOR = '[' + OWN + ']';
  const FIELD = 'tns_associated_assets';
  const CELL_SELECTOR = '[role="gridcell"][data-field="' + FIELD + '"]';
  const WRAPPER_SELECTOR = '[' + OWN + '="content"]';
  const PREF = 'tns-ticket-assets-enabled:' + location.origin;
  const POSITION_PREF = 'tns-ticket-assets-position:' + location.origin;
  const TTL = 5 * 60 * 1000;
  const MAX_CACHE = 300;
  const MAX_CONCURRENT = 3;
  const REQUEST_GAP = 125;
  const TICKET_JSON_PATH = /^\/tickets\/(\d+)\.json\/?$/;
  const LIST_PATH = /^\/tickets\/?$/;
  const cache = new Map();
  const active = new Map();
  const visible = new Set();
  const observed = new Set();
  const registrations = new WeakMap();
  let currentGrid = null;
  let currentApi = null;
  let lastApiWarning = 0;
  const rendered = new WeakMap();
  let enabled = GM_getValue(PREF, true) !== false;
  let columnPosition = validatedPosition(GM_getValue(POSITION_PREF, null));
  const settingsLists = new WeakSet();
  let draggingAssets = false;
  let dropMarker = null;
  let scanTimer = 0;
  let pumpTimer = 0;
  let nextRequestAt = 0;
  let pauseUntil = 0;
  let generation = 0;
  let popup = null;

  const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const normalize = value => clean(value).toLowerCase();
  const isList = () => LIST_PATH.test(location.pathname);

  function make(tag, kind) {
    const el = document.createElement(tag);
    el.setAttribute(OWN, kind);
    return el;
  }

  function sameOriginId(href, pattern) {
    try {
      const url = new URL(href, location.origin);
      return url.origin === location.origin ? (url.pathname.match(pattern)?.[1] || '') : '';
    } catch (_) {
      return '';
    }
  }

  // Syncro's authenticated ticket JSON representation includes the explicit
  // assets array with { id, asset_name, asset_serial }. Keep only ID and name;
  // never scrape HTML, ticket comments, or unrelated customer inventory.
  function parseTicketAssets(data, ticketId) {
    const ticket = data?.ticket || data;
    if (!ticket || typeof ticket !== 'object' || String(ticket.id) !== String(ticketId)) {
      throw new Error('Unexpected or mismatched ticket response.');
    }
    if (!Array.isArray(ticket.assets)) {
      throw new Error('Ticket response does not contain an assets array.');
    }
    const assets = new Map();
    for (const record of ticket.assets) {
      const id = String(record?.id ?? '');
      const name = typeof record?.asset_name === 'string' ? clean(record.asset_name) : '';
      if (!/^\d+$/.test(id) || !name) throw new Error('Invalid associated asset record.');
      if (!assets.has(id)) assets.set(id, { id, name });
    }
    return [...assets.values()];
  }

  function retryDelay(header) {
    if (header != null && /^\d+$/.test(header.trim())) {
      return Math.max(1000, Number(header.trim()) * 1000);
    }
    const timestamp = header ? Date.parse(header) : NaN;
    return Number.isFinite(timestamp) ? Math.max(1000, timestamp - Date.now()) : 60000;
  }

  async function fetchAssets(id, controller) {
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/tickets/' + id + '.json', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: controller.signal,
        cache: 'no-cache'
      });
      if (!response.ok) {
        const error = new Error('HTTP ' + response.status);
        if (response.status === 429) error.retryAfterMs = retryDelay(response.headers.get('retry-after'));
        throw error;
      }
      if (sameOriginId(response.url, TICKET_JSON_PATH) !== id) {
        throw new Error('Unexpected ticket response or sign-in redirect.');
      }
      const contentType = response.headers.get('content-type') || '';
      if (!/application\/(?:[a-z0-9.+-]*\+)?json\b/i.test(contentType)) {
        throw new Error('Unexpected response type.');
      }
      return parseTicketAssets(await response.json(), id);
    } finally {
      clearTimeout(timeout);
    }
  }

  function keepCache(id, entry) {
    cache.delete(id);
    cache.set(id, entry);
    while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  }

  function assetAnchor(asset) {
    const link = document.createElement('a');
    link.href = '/customer_assets/' + asset.id;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = asset.name;
    link.title = asset.name;
    link.addEventListener('click', event => event.stopPropagation());
    return link;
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

  function openPopup(button, assets) {
    if (popup?.button === button) { closePopup(true); return; }
    closePopup();
    const panel = make('div', 'popup');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Associated assets');
    panel.id = 'tns-ticket-assets-popup';
    panel.style.backgroundColor = solidBackground(button.closest('[role="gridcell"]'));
    panel.style.color = getComputedStyle(button.closest('[role="gridcell"]')).color;
    const heading = document.createElement('div');
    heading.className = 'tns-ta-popup-heading';
    heading.textContent = 'Associated assets (' + assets.length + ')';
    panel.appendChild(heading);
    for (const asset of assets) panel.appendChild(assetAnchor(asset));
    document.body.appendChild(panel);
    const box = button.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const left = Math.max(8, Math.min(box.right - width, window.innerWidth - width - 8));
    const top = box.bottom + height + 8 < window.innerHeight
      ? box.bottom + 4 : Math.max(8, box.top - height - 4);
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
    button.setAttribute('aria-expanded', 'true');
    popup = { panel, button };
    panel.querySelector('a')?.focus();
  }

  function render(cell, entry) {
    if (rendered.get(cell) === entry && cell.childNodes.length) return;
    if (popup?.button.closest(WRAPPER_SELECTOR) === cell) closePopup();
    rendered.set(cell, entry);
    cell.replaceChildren();
    cell.removeAttribute('title');
    const id = cell.dataset.tnsTicketId;
    if (!id) return;
    if (entry === 'loading') {
      cell.textContent = '…';
      cell.title = 'Loading associated assets';
    } else if (entry?.error) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'tns-ta-retry';
      retry.textContent = 'Retry';
      retry.title = 'Could not retrieve assets: ' + entry.error;
      retry.addEventListener('click', event => {
        event.stopPropagation();
        if (active.has(id)) return;
        cache.delete(id);
        visible.add(cell);
        updateVisible();
      });
      cell.appendChild(retry);
    } else if (entry?.assets?.length === 0) {
      cell.textContent = '—';
      cell.title = 'No associated assets';
    } else if (entry?.assets?.length) {
      const content = document.createElement('div');
      content.className = 'tns-ta-content';
      const link = assetAnchor(entry.assets[0]);
      link.className = 'tns-ta-first';
      content.appendChild(link);
      if (entry.assets.length > 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tns-ta-count';
        button.textContent = '+' + (entry.assets.length - 1);
        button.title = 'Show all ' + entry.assets.length + ' associated assets';
        button.setAttribute('aria-label', button.title);
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('click', event => {
          event.stopPropagation();
          openPopup(button, entry.assets);
        });
        content.appendChild(button);
      }
      cell.appendChild(content);
    } else {
      cell.textContent = '…';
      cell.title = 'Waiting to load associated assets';
    }
  }

  function updateVisible() {
    if (!enabled || !isList()) return;
    for (const cell of visible) {
      if (!cell.isConnected || !cell.dataset.tnsTicketId) { visible.delete(cell); continue; }
      render(cell, cache.get(cell.dataset.tnsTicketId) || 'loading');
    }
    pump();
  }

  function pump() {
    if (!enabled || !isList() || document.hidden || active.size >= MAX_CONCURRENT || Date.now() < pauseUntil) return;
    const now = Date.now();
    const id = [...visible].filter(cell => cell.isConnected).map(cell => cell.dataset.tnsTicketId)
      .find(id => id && !active.has(id) && (!cache.has(id) || cache.get(id).expires <= now));
    if (!id) return;
    if (now < nextRequestAt) {
      if (!pumpTimer) pumpTimer = setTimeout(() => { pumpTimer = 0; pump(); }, nextRequestAt - now);
      return;
    }
    nextRequestAt = now + REQUEST_GAP;
    const controller = new AbortController();
    const requestGeneration = generation;
    active.set(id, controller);
    fetchAssets(id, controller)
      .then(assets => {
        if (generation === requestGeneration) keepCache(id, { assets, expires: Date.now() + TTL });
      })
      .catch(error => {
        if (generation === requestGeneration) {
          if (error.retryAfterMs) pauseUntil = Math.max(pauseUntil, Date.now() + error.retryAfterMs);
          // Errors remain explicit and can be retried by clicking Retry or
          // choosing Refresh in the menu. Do not repeatedly hammer failures.
          keepCache(id, { error: error.message || 'Request failed', expires: Infinity });
        }
      })
      .finally(() => {
        if (active.get(id) === controller) active.delete(id);
        updateVisible();
      });
    pump();
  }

  const intersection = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && observed.has(entry.target)) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    updateVisible();
  }, { rootMargin: '200px 0px' });

  function unobserve(cell) {
    if (observed.has(cell)) intersection.unobserve(cell);
    observed.delete(cell);
    visible.delete(cell);
  }

  function removeWrapper(wrapper) {
    if (popup?.button.closest(WRAPPER_SELECTOR) === wrapper) closePopup();
    unobserve(wrapper);
    wrapper.remove();
  }

  // The MUI DataGrid is not exposed globally by Syncro. Locate its API on
  // the React ancestors of this particular grid, then use only its column
  // and row APIs. Never modify React state, hooks, or Syncro ticket records.
  // If the host implementation changes, fail closed rather than alter DOM
  // column geometry or guess an API from another component.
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

  function nativeAssetColumn(columns) {
    return columns.some(col => col.field !== FIELD &&
      /^(?:assets?|associated assets|relevant assets)$/i.test(clean(col.headerName || col.field)));
  }

  function findRegistration(api) {
    if (!registrations.has(api)) registrations.set(api, { lastAttempt: 0, attempts: [] });
    return registrations.get(api);
  }

  function registerColumn(api, columns) {
    if (nativeAssetColumn(columns)) return false;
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
        headerName: 'Assets',
        description: 'Associated assets (displayed by Tampermonkey)',
        type: 'string',
        width: 210,
        minWidth: 120,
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
      console.warn('[TNS Associated Assets] Could not register Assets column:', error?.message || error);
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
      console.warn('[TNS Associated Assets] Unable to change column visibility:', error?.message || error);
    }
  }

  // Syncro's Adjust Table Columns modal is a react-beautiful-dnd list. Its
  // native draggable registry is Syncro-owned: never insert a fake registered
  // draggable, edit the native column config, or intercept someone else's drag.
  const NATIVE_HANDLE = '[data-rbd-drag-handle-draggable-id]';
  const NATIVE_DRAGGABLE = '[data-rbd-draggable-id]';
  const NATIVE_LIST = '[data-rbd-droppable-id]';
  const MENU_ROW = '[' + OWN + '="settings-row"]';
  const MENU_MIME = 'application/x-tns-associated-assets';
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
      console.warn('[TNS Associated Assets] Unable to move Assets column:', error?.message || error);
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
    dropMarker.row.classList.remove('tns-ta-drop-before', 'tns-ta-drop-after');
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
    row.className = 'tns-ta-settings-row';
    // Match the measured native item height and inherit the site's theme.
    const height = sample?.getBoundingClientRect().height;
    if (height >= 16 && height <= 50) row.style.minHeight = height + 'px';
    const checkbox = document.createElement('button');
    checkbox.type = 'button';
    checkbox.className = 'tns-ta-settings-check';
    checkbox.setAttribute('role', 'checkbox');
    checkbox.title = 'Show or hide the Associated Assets column';
    const checkIcon = document.createElement('i');
    checkIcon.setAttribute('aria-hidden', 'true');
    checkbox.append(checkIcon, document.createTextNode('Assets'));
    checkbox.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      setEnabled(!enabled);
    });

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'tns-ta-settings-handle';
    handle.draggable = true;
    handle.setAttribute('aria-label', 'Move Assets column; drag or use arrow, Home and End keys');
    handle.title = 'Drag to move Assets (or focus and use ↑ / ↓)';
    const bars = document.createElement('i');
    bars.className = 'far fa-fw fa-bars grey-icon';
    bars.setAttribute('aria-hidden', 'true');
    handle.appendChild(bars);
    handle.addEventListener('dragstart', event => {
      if (!event.dataTransfer) return;
      draggingAssets = true;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(MENU_MIME, 'assets');
      // Firefox requires a text item for HTML5 drag initiation.
      event.dataTransfer.setData('text/plain', 'Assets');
      row.classList.add('tns-ta-settings-dragging');
      event.stopPropagation();
    });
    handle.addEventListener('dragend', () => {
      draggingAssets = false;
      row.classList.remove('tns-ta-settings-dragging');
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
    if (!columns || !draggingAssets) return null;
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
      if (!draggingAssets) return;
      const target = ownDragTarget(event, list);
      if (!target) { clearDropMarker(); return; }
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      if (dropMarker?.row !== target.row || dropMarker?.side !== target.side) {
        clearDropMarker();
        target.row.classList.add('tns-ta-drop-' + target.side);
        dropMarker = target;
      }
    }, true);
    list.addEventListener('drop', event => {
      if (!draggingAssets) return;
      const target = ownDragTarget(event, list);
      event.preventDefault();
      event.stopPropagation();
      draggingAssets = false;
      clearDropMarker();
      list.querySelector(MENU_ROW)?.classList.remove('tns-ta-settings-dragging');
      if (target) savePosition(target.field, target.side);
    }, true);
    list.addEventListener('dragleave', event => {
      if (draggingAssets && !list.contains(event.relatedTarget)) clearDropMarker();
    });
  }

  function removeSettingsRows() {
    for (const row of document.querySelectorAll(MENU_ROW)) row.remove();
    draggingAssets = false;
    clearDropMarker();
  }

  function syncColumnSettings() {
    const columns = currentApi && ticketColumns(currentApi);
    if (!columns || nativeAssetColumn(columns) || !isList()) {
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
    if (!draggingAssets) moveMenuRow(row, list, rows);
  }

  function setEnabled(show) {
    enabled = Boolean(show);
    GM_setValue(PREF, enabled);
    if (!enabled) {
      closePopup();
      if (currentApi) setColumnVisibility(currentApi, false);
      clearCache();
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

  function prepareGrid(grid, api, used) {
    for (const cell of grid.querySelectorAll(CELL_SELECTOR)) {
      const id = ticketIdForCell(cell, api);
      if (!id) continue; // Ignore synthetic group and placeholder rows.
      let wrapper = cell.querySelector(WRAPPER_SELECTOR);
      if (wrapper && wrapper.dataset.tnsTicketId !== id) {
        removeWrapper(wrapper);
        wrapper = null;
      }
      if (!wrapper) {
        wrapper = make('div', 'content');
        wrapper.dataset.tnsTicketId = id;
        cell.appendChild(wrapper);
      }
      used.add(wrapper);
      if (!observed.has(wrapper)) {
        render(wrapper, cache.get(id) || 'loading');
        observed.add(wrapper);
        intersection.observe(wrapper);
      }
    }
  }

  function cleanup(used = new Set()) {
    for (const wrapper of observed) {
      if (!wrapper.isConnected || !used.has(wrapper)) unobserve(wrapper);
    }
    for (const wrapper of document.querySelectorAll(WRAPPER_SELECTOR)) {
      if (!used.has(wrapper)) removeWrapper(wrapper);
    }
    if (popup && !popup.button.isConnected) closePopup();
  }

  function scan() {
    scanTimer = 0;
    const used = new Set();
    if (!isList()) {
      currentGrid = null;
      currentApi = null;
      removeSettingsRows();
      cleanup(used);
      return;
    }
    // Locate the grid even while hidden so the gear checkbox can re-enable
    // the custom column without fetching any ticket data.
    const match = findTicketGrid();
    if (match) {
      currentGrid = match.grid;
      currentApi = match.api;
      const columns = ticketColumns(currentApi);
      if (enabled && columns && registerColumn(currentApi, columns)) {
        applySavedPosition(currentApi);
        prepareGrid(currentGrid, currentApi, used);
      }
      syncColumnSettings();
    } else {
      currentGrid = null;
      currentApi = null;
      removeSettingsRows();
      if (document.querySelector('[role="treegrid"],[role="grid"]') && Date.now() - lastApiWarning > 30000) {
        lastApiWarning = Date.now();
        console.warn('[TNS Associated Assets] Ticket grid API unavailable; no columns were changed.');
      }
    }
    cleanup(used);
    updateVisible();
  }

  function scheduleScan() {
    if (!scanTimer) scanTimer = setTimeout(scan, 120);
  }

  function clearCache() {
    generation++;
    cache.clear();
    for (const controller of active.values()) controller.abort();
    active.clear();
    if (pumpTimer) { clearTimeout(pumpTimer); pumpTimer = 0; }
    updateVisible();
  }

  const style = make('style', 'style');
  style.dataset.tnsVersion = '1.0.1-beta.1';
  style.textContent = `
    [data-field="${FIELD}"][role="gridcell"] { display: flex; align-items: center; }
    [${OWN}="content"] { min-width: 0; max-width: 100%; width: 100%; white-space: nowrap; overflow: hidden; }
    .tns-ta-content { display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%; }
    .tns-ta-first { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; max-width: 100%; }
    .tns-ta-count,.tns-ta-retry { font: inherit; color: inherit; background: transparent; border: 1px solid currentColor; border-radius: 4px; padding: 0 5px; line-height: 1.45; cursor: pointer; flex: 0 0 auto; }
    .tns-ta-count:hover,.tns-ta-retry:hover { text-decoration: underline; }
    [${OWN}="popup"] { position: fixed; z-index: 2147483000; min-width: 180px; max-width: min(320px, calc(100vw - 16px)); max-height: min(320px, calc(100vh - 16px)); overflow: auto; padding: 9px 12px; border: 1px solid currentColor; border-radius: 5px; box-shadow: 0 4px 14px #0004; }
    [${OWN}="popup"] a { display: block; padding: 5px 0; overflow-wrap: anywhere; }
    .tns-ta-popup-heading { font-weight: 600; padding-bottom: 5px; border-bottom: 1px solid currentColor; margin-bottom: 3px; }
    .tns-ta-settings-row { display: flex; align-items: center; justify-content: space-between; padding: 0; min-height: 22px; }
    .tns-ta-settings-check,.tns-ta-settings-handle { font: inherit; color: inherit; background: transparent; border: 0; padding: 0; margin: 0; line-height: inherit; cursor: pointer; }
    .tns-ta-settings-check { text-align: left; display: inline-flex; align-items: center; gap: 2px; }
    .tns-ta-settings-handle { cursor: grab; display: inline-flex; align-items: center; }
    .tns-ta-settings-handle:active { cursor: grabbing; }
    .tns-ta-settings-dragging { opacity: .55; }
    .tns-ta-drop-before { box-shadow: inset 0 2px #5799e3 !important; }
    .tns-ta-drop-after { box-shadow: inset 0 -2px #5799e3 !important; }
  `;
  document.head.appendChild(style);

  GM_registerMenuCommand('Toggle Associated Assets column', () => setEnabled(!enabled));
  GM_registerMenuCommand('Reset Associated Assets column position', () => {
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
  GM_registerMenuCommand('Refresh Associated Assets', () => { if (enabled) { clearCache(); scan(); } });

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

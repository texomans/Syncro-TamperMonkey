
// ==UserScript==
// @name         Syncro Registry Editor Scroll Fix
// @namespace    https://texomans.com/
// @version      1.2.5
// @description  Restores independent scrolling in Syncro Live's registry tree and values panes.
// @match        https://*.syncromsp.com/registry-editor*
// @updateURL    https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Registry%20Editor%20Scroll%20Fix.user.js
// @downloadURL  https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Registry%20Editor%20Scroll%20Fix.user.js
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const DEBUG = false;
  const BOTTOM_GAP = 8;
  const MIN_PANE_HEIGHT = 100;

  const PREFIX = '[Registry Scroll Fix v1.2.4]';

  let scheduled = false;
  let cachedRegistry = null;
  let lastStatus = '';

  function log(status, details = {}) {
    if (!DEBUG || status === lastStatus) return;
    lastStatus = status;
    console.info(PREFIX, status, details);
  }

  function isScrollable(element) {
    if (!(element instanceof HTMLElement)) return false;

    return ['auto', 'scroll'].includes(
      getComputedStyle(element).overflowY
    );
  }

  function setImportant(element, property, value) {
    if (
      element.style.getPropertyValue(property) !== value ||
      element.style.getPropertyPriority(property) !== 'important'
    ) {
      element.style.setProperty(property, value, 'important');
    }
  }

  function getRegistryLayout(element) {
    if (!(element instanceof HTMLElement)) return null;

    const style = getComputedStyle(element);

    if (!['grid', 'inline-grid', 'flex', 'inline-flex'].includes(
      style.display
    )) {
      return null;
    }

    const panes = [...element.children]
      .filter(isScrollable)
      .filter(child => {
        const rect = child.getBoundingClientRect();
        return rect.width >= 100 && rect.height >= 50;
      })
      .sort((a, b) =>
        a.getBoundingClientRect().left -
        b.getBoundingClientRect().left
      );

    if (panes.length !== 2) return null;

    const [leftPane, rightPane] = panes;

    const left = leftPane.getBoundingClientRect();
    const right = rightPane.getBoundingClientRect();

    // Identify horizontally aligned registry panes.
    // Do not require an exact left pane width.
    if (
      right.left < left.right - 24 ||
      Math.abs(left.top - right.top) > 40
    ) {
      return null;
    }

    return {
      layout: element,
      leftPane,
      rightPane
    };
  }

  function findRegistryLayout() {
    if (!location.pathname.startsWith('/registry-editor')) {
      return null;
    }

    if (
      cachedRegistry &&
      cachedRegistry.layout.isConnected
    ) {
      const match = getRegistryLayout(cachedRegistry.layout);

      if (match) return match;
    }

    const pathInput = document.querySelector(
      'input[placeholder*="registry location" i]'
    );

    if (!pathInput) {
      log('Waiting for registry interface');
      return null;
    }

    const candidates = [];

    // Find candidate layouts from their scrollable children.
    // This avoids relying on generated React class names.
    const parents = new Set();

    for (const element of document.querySelectorAll('div')) {
      if (isScrollable(element) && element.parentElement) {
        parents.add(element.parentElement);
      }
    }

    for (const parent of parents) {
      const match = getRegistryLayout(parent);

      if (!match) continue;

      const rect = parent.getBoundingClientRect();

      candidates.push({
        ...match,
        height: rect.height
      });
    }

    if (!candidates.length) {
      log('Registry panes not detected');
      cachedRegistry = null;
      return null;
    }

    // Prefer the layout exhibiting the excessive-height issue.
    candidates.sort((a, b) => b.height - a.height);

    cachedRegistry = candidates[0];

    return cachedRegistry;
  }

  function findViewportHost(layout) {
    let parent = layout.parentElement;

    while (parent && parent !== document.body) {
      const rect = parent.getBoundingClientRect();

      // Ignore expanded containers and locate the
      // actual viewport-sized scrolling ancestor.
      if (
        isScrollable(parent) &&
        parent.clientHeight >= MIN_PANE_HEIGHT &&
        rect.height <= window.innerHeight + 32
      ) {
        return parent;
      }

      parent = parent.parentElement;
    }

    return null;
  }

  function getAvailableHeight(layout, viewportHost) {
    const rect = layout.getBoundingClientRect();

    if (!viewportHost) {
      return Math.floor(
        window.innerHeight - Math.max(0, rect.top) - BOTTOM_GAP
      );
    }

    const hostRect = viewportHost.getBoundingClientRect();

    const topWithinHost =
      rect.top -
      hostRect.top -
      viewportHost.clientTop +
      viewportHost.scrollTop;

    const viewportBottom = Math.min(
      window.innerHeight,
      hostRect.top +
      viewportHost.clientTop +
      viewportHost.clientHeight
    );

    const layoutTopAtRest =
      rect.top + viewportHost.scrollTop;

    return Math.floor(
      Math.min(
        viewportHost.clientHeight - Math.max(0, topWithinHost),
        viewportBottom - Math.max(0, layoutTopAtRest)
      ) - BOTTOM_GAP
    );
  }

  function constrainPane(pane, height) {
    setImportant(pane, 'height', height);
    setImportant(pane, 'max-height', height);
    setImportant(pane, 'min-height', '0');
    setImportant(pane, 'min-width', '0');
    setImportant(pane, 'overflow-y', 'auto');
    setImportant(pane, 'overscroll-behavior-y', 'contain');
    setImportant(pane, 'box-sizing', 'border-box');
  }

  function applyFix() {
    const registry = findRegistryLayout();

    if (!registry) return;

    const { layout, leftPane, rightPane } = registry;
    const viewportHost = findViewportHost(layout);

    const availableHeight = getAvailableHeight(
      layout,
      viewportHost
    );

    if (
      !Number.isFinite(availableHeight) ||
      availableHeight < MIN_PANE_HEIGHT
    ) {
      log('Invalid available height', {
        availableHeight,
        windowHeight: window.innerHeight,
        layoutTop: layout.getBoundingClientRect().top,
        viewportHeight: viewportHost?.clientHeight,
        viewportScrollTop: viewportHost?.scrollTop
      });

      return;
    }

    const height = `${availableHeight}px`;

    // Constrain the registry's shared layout.
    setImportant(layout, 'height', height);
    setImportant(layout, 'max-height', height);
    setImportant(layout, 'min-height', '0');
    setImportant(layout, 'overflow', 'hidden');
    setImportant(layout, 'box-sizing', 'border-box');

    // Prevent CSS Grid from expanding its row
    // to the full height of the registry contents.
    if (getComputedStyle(layout).display.includes('grid')) {
      setImportant(layout, 'grid-template-rows', 'minmax(0, 1fr)');
    }

    // Explicit pixel heights remove ambiguity in nested grids.
    constrainPane(leftPane, height);
    constrainPane(rightPane, height);

    // Allow surrounding wrappers to shrink naturally.
    let parent = layout.parentElement;

    while (
      parent &&
      parent !== document.body &&
      parent !== viewportHost
    ) {
      setImportant(parent, 'min-height', '0');
      parent = parent.parentElement;
    }

    log('Fix applied successfully', {
      availableHeight,
      viewportHeight: viewportHost?.clientHeight,
      leftPaneHeight: leftPane.clientHeight,
      rightPaneHeight: rightPane.clientHeight
    });
  }

  function scheduleFix() {
    if (scheduled) return;

    scheduled = true;

    requestAnimationFrame(() => {
      scheduled = false;
      applyFix();
    });
  }

  if (DEBUG) {
    console.info(PREFIX, 'Script loaded');
  }

  scheduleFix();

  window.addEventListener('load', scheduleFix);
  window.addEventListener('resize', scheduleFix);

  // Detect React re-renders and CSS changes.
  const observer = new MutationObserver(records => {
    const relevant = records.some(record => {
      if (record.type === 'childList') return true;

      if (!cachedRegistry) return true;

      return (
        record.target === cachedRegistry.layout ||
        record.target === cachedRegistry.leftPane ||
        record.target === cachedRegistry.rightPane ||
        record.target.contains(cachedRegistry.layout)
      );
    });

    if (relevant) scheduleFix();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style']
  });

  // Additional startup attempts for asynchronous rendering.
  [500, 1500, 3000, 5000].forEach(delay => {
    setTimeout(scheduleFix, delay);
  });
})();

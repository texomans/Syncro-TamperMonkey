// ==UserScript==
// @name         Syncro - Pendo Privacy Guard
// @namespace    https://texomans.com/
// @version      1.0.0
// @description  Suppress Pendo analytics and replay on Syncro while keeping the Help / Resource Center available.
// @match        https://*.syncromsp.com/*
// @updateURL    https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20Pendo%20Privacy%20Guard.user.js
// @downloadURL  https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20-%20Pendo%20Privacy%20Guard.user.js
// @run-at       document-start
// @sandbox      raw
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const DEBUG = false; // Set to true for console diagnostics and TNSPendoPrivacyGuard.status().
    const PREFIX = '[Pendo Privacy Guard]';
    const CHECK_MS = 500;
    const marker = Symbol.for('texomans.syncro.pendoPrivacyGuard');
    if (window[marker]) return;
    Object.defineProperty(window, marker, { value: true });

    // Diagnostics are per document. Never log SDK objects, URLs, exceptions or request bodies.
    const blocked = { image: 0, fetch: 0, xhr: 0, beacon: 0 };
    const warnings = new Set();
    const state = { initCalls: 0, analyticsStops: 0, replayStops: 0, preventedRestarts: 0 };
    const log = (...items) => { if (DEBUG) console.info(PREFIX, ...items); };
    function warnOnce(label) {
        if (warnings.has(label)) return;
        warnings.add(label);
        console.warn(PREFIX, label);
    }

    function attempt(label, action) {
        try { return action(); }
        catch { warnOnce(label); }
    }

    // Keep the CDN, guide content and JSONP requests intact. The same data host
    // serves both the Resource Center guide list and the /data/ptm.gif pixel.
    // This is page-level filtering. It cannot inspect traffic from separate workers.
    // The observed /data/ptm.gif path is unambiguous even when fetched by GET.
    // Other writes to the Pendo data hosts are suppressed except guide requests.
    const dataHost = /^(?:(?:us1\.)?data\.pendo\.io|data\.(?:eu|jpn|au)\.pendo\.io)\.?$/i;
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

    function drop(kind, input, method) {
        let url;
        try {
            const raw = input instanceof Request ? input.url : String(input);
            if (!/pendo\.io/i.test(raw)) return false;
            url = new URL(raw, document.baseURI);
        } catch { return false; }
        if (!dataHost.test(url.hostname) || !/^https?:$/.test(url.protocol)) return false;

        // Keep read requests for guides, including future guide query strings.
        const telemetry = /^\/data\/ptm\.gif(?:\/|$)/i.test(url.pathname);
        const upload = /^(POST|PUT|PATCH)$/i.test(method);
        if (!telemetry && kind !== 'image' && kind !== 'beacon' && !upload) return false;
        if (!telemetry && /^\/(?:data\/)?guides?(?:\/|$)/i.test(url.pathname)) return false;

        const count = ++blocked[kind];
        if (count <= 3 || count % 25 === 0) log('Blocked', kind, 'total:', count);
        return true;
    }

    // Local completions keep Pendo from queuing retries. Pass other calls through
    // unchanged, including their receiver, headers, arguments and return value.
    function wrap(owner, name, handler) {
        const original = owner[name];
        if (typeof original !== 'function') return;
        owner[name] = new Proxy(original, { apply: handler });
    }

    attempt('Fetch guard unavailable', () => {
        wrap(window, 'fetch', (original, receiver, args) => {
            const [request, options] = args;
            const method = options?.method ?? (request instanceof Request ? request.method : 'GET');
            if (drop('fetch', request, method)) return Promise.resolve(new Response(null, { status: 204 }));
            return Reflect.apply(original, receiver, args);
        });
    });

    attempt('Beacon guard unavailable', () => {
        wrap(Navigator.prototype, 'sendBeacon', (original, receiver, args) => {
            if (drop('beacon', args[0], 'POST')) return true;
            return Reflect.apply(original, receiver, args);
        });
    });

    attempt('XHR guard unavailable', () => {
        const local = new WeakSet();
        wrap(XMLHttpRequest.prototype, 'open', (original, xhr, args) => {
            local.delete(xhr);
            if (drop('xhr', args[1], args[0])) {
                local.add(xhr);
                return Reflect.apply(original, xhr, ['GET', 'data:text/plain,', args[2] !== false]);
            }
            return Reflect.apply(original, xhr, args);
        });
        wrap(XMLHttpRequest.prototype, 'send', (original, xhr, args) =>
            Reflect.apply(original, xhr, local.has(xhr) ? [] : args));
    });

    attempt('Image src guard unavailable', () => {
        const proto = HTMLImageElement.prototype;
        const src = Object.getOwnPropertyDescriptor(proto, 'src');
        Object.defineProperty(proto, 'src', {
            ...src,
            set(value) { src.set.call(this, drop('image', value, 'GET') ? pixel : value); }
        });
    });

    attempt('Image attribute guard unavailable', () => {
        wrap(Element.prototype, 'setAttribute', (original, element, args) => {
            if (element instanceof HTMLImageElement && /^src$/i.test(args[0]) && drop('image', args[1], 'GET')) {
                args[1] = pixel;
            }
            return Reflect.apply(original, element, args);
        });
    });

    // Set options before the loader queues initialize(). Preserve identity and
    // guide targeting. Do not clear storage, rewrite consent or modify guide APIs.
    const exclusions = ['load', 'click', 'focus', 'change', 'submit', 'track', 'identify', 'meta'];
    function privateOptions(config) {
        const analytics = config.analytics || {};
        const prior = Array.isArray(analytics.excludeEvents) ? analytics.excludeEvents : [];
        return {
            ...config,
            excludeAllText: true,
            allowedText: [],
            excludeNonGuideAnalytics: true,
            analytics: {
                ...analytics, localStorageUnload: false,
                excludeEvents: [...new Set([...prior, ...exclusions])]
            },
            recording: { ...config.recording, enabled: false, autoStart: false }
        };
    }

    const wrapped = new WeakSet();
    function protectInit(fn) {
        if (typeof fn !== 'function' || wrapped.has(fn)) return fn;
        const guarded = new Proxy(fn, {
            apply(original, receiver, args) {
                if (args[0] && typeof args[0] === 'object') {
                    const options = attempt('Could not adjust initialization options', () => privateOptions(args[0]));
                    if (options) {
                        args[0] = options;
                        state.initCalls++;
                        log('Applied privacy options before initialization');
                    }
                }
                try { return Reflect.apply(original, receiver, args); }
                finally { queueMicrotask(check); }
            }
        });
        wrapped.add(guarded);
        return guarded;
    }

    // Pendo assigns an empty stub and then its methods in the same script task.
    // Watch ordinary assignments only. Leave vendor-defined accessors alone.
    const observed = new WeakSet();
    function observeProperty(owner, name, transform) {
        const descriptor = Object.getOwnPropertyDescriptor(owner, name);
        if (descriptor && (!descriptor.configurable || !descriptor.writable)) return;
        let value = transform(owner[name]);
        Object.defineProperty(owner, name, {
            configurable: true, enumerable: descriptor?.enumerable ?? true,
            get() { return value; },
            set(next) { value = transform(next); }
        });
    }

    function observeSDK(sdk) {
        if (!sdk || !['object', 'function'].includes(typeof sdk) || observed.has(sdk)) return sdk;
        observed.add(sdk);
        attempt('Early initialize hook unavailable', () => observeProperty(sdk, 'initialize', protectInit));
        log('Detected Pendo instance');
        return sdk;
    }

    // The SDK can replace its stub, initialize late or resume after navigation.
    // Keep the watchdog separate from the network guards and independent of Help.
    let lastSDK, lastStop, lastReport;
    function preventRestart(owner, name) {
        if (typeof owner?.[name] !== 'function' || wrapped.has(owner[name])) return;
        const guard = new Proxy(owner[name], {
            apply() {
                state.preventedRestarts++;
                log('Suppressed restart:', name);
            }
        });
        owner[name] = guard;
        wrapped.add(guard);
    }

    function status() {
        const sdk = window.pendo;
        const sending = attempt('Event state unavailable', () => sdk?.isSendingEvents?.());
        return {
            ...state, blocked: { ...blocked }, warnings: [...warnings],
            ready: attempt('Ready check unavailable', () => sdk?.isReady?.()) === true,
            sending: typeof sending === 'boolean' ? sending : 'unknown',
            replayStopAvailable: typeof sdk?.recording?.stop === 'function'
        };
    }

    function check() {
        const sdk = observeSDK(window.pendo);
        if (!sdk || typeof sdk.stopSendingEvents !== 'function') return;
        if (typeof sdk.isReady === 'function' && !attempt('Ready check unavailable', () => sdk.isReady())) return;
        const changed = sdk !== lastSDK;
        lastSDK = sdk;

        attempt('Analytics stop failed', () => {
            const sending = typeof sdk.isSendingEvents === 'function' ? sdk.isSendingEvents() : changed;
            if (sending) {
                sdk.stopSendingEvents();
                state.analyticsStops++;
                if (state.analyticsStops <= 3 || state.analyticsStops % 25 === 0) {
                    log('Requested analytics stop. Total:', state.analyticsStops);
                }
            }
        });
        attempt('Analytics restart guard unavailable', () => preventRestart(sdk, 'startSendingEvents'));
        attempt('Replay guard unavailable', () => {
            const api = sdk.recording;
            if (typeof api?.stop === 'function' && (changed || api.stop !== lastStop)) {
                api.stop();
                lastStop = api.stop;
                state.replayStops++;
                log('Requested replay stop');
            }
            preventRestart(api, 'start');
        });
        if (DEBUG) {
            const snapshot = status();
            const report = JSON.stringify([snapshot.ready, snapshot.sending, snapshot.replayStopAvailable]);
            if (lastReport !== report || changed) log('SDK state', snapshot);
            lastReport = report;
        }
    }

    if (DEBUG) attempt('Status helper unavailable', () => {
        Object.defineProperty(window, 'TNSPendoPrivacyGuard', {
            value: Object.freeze({ status }), configurable: true
        });
    });
    log('Document-start guard installed');
    attempt('Early Pendo hook unavailable', () => observeProperty(window, 'pendo', observeSDK));
    check();
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    setInterval(check, CHECK_MS);
})();

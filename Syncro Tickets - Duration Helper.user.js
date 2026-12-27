// ==UserScript==
// @name         Syncro Tickets - Duration Helper
// @namespace    https://texomans.com/
// @version      2.0.1
// @description  Bidirectional labor duration presets, custom durations, date rollover and Undo for Syncro tickets.
// @author       Texoma Network Solutions
// @updateURL    https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Duration%20Helper.user.js
// @downloadURL  https://raw.githubusercontent.com/texomans/Syncro-TamperMonkey/main/Syncro%20Tickets%20-%20Duration%20Helper.user.js
// @match        https://*.syncromsp.com/tickets/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// ==/UserScript==

// Inspired by Nick F's original Duration Helper functionality.
// Independently designed and implemented by Texoma Network Solutions.

(() => {
    'use strict';

    const PREFIX = 'tns-dh2';
    const KEY = PREFIX + ':' + location.origin;
    const DEFAULTS = {presets:[15,30,45,60,90,120], adjustments:true, custom:true, undo:true, debug:false};
    const MAX_DURATION = 1439; // A single-date form cannot unambiguously represent 24h or more.
    const state = new Map();
    const cloneDefaults = () => ({...DEFAULTS, presets:[...DEFAULTS.presets]});
    const validDuration = n => Number.isInteger(n) && n > 0 && n <= MAX_DURATION;
    function readConfig() {
        const raw = GM_getValue(KEY, {});
        const result = cloneDefaults();
        if (raw && typeof raw === 'object') {
            if (Array.isArray(raw.presets) && raw.presets.length >= 1 && raw.presets.length <= 12 &&
                raw.presets.every(validDuration)) result.presets = [...new Set(raw.presets)];
            for (const key of ['adjustments','custom','undo','debug']) {
                if (typeof raw[key] === 'boolean') result[key] = raw[key];
            }
        }
        return result;
    }
    let config = readConfig();
    function debug(...args) { if (config.debug) console.debug('[TNS Duration Helper]', ...args); }

    // Pure time functions -- no browser or framework assumptions.
    function parseTime(value) {
        const s = String(value ?? '').trim();
        let m = /^([1-9]|0[1-9]|1[0-2]):([0-5]\d)\s*([AP]M)$/i.exec(s);
        if (m) return (Number(m[1]) % 12 + (m[3].toUpperCase()==='PM' ? 12 : 0))*60 + Number(m[2]);
        m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s);
        return m ? Number(m[1])*60 + Number(m[2]) : null;
    }
    function formatTime(minutes, meridian, paddedHour=false) {
        const n = ((minutes % 1440) + 1440) % 1440, h = Math.floor(n/60), m = String(n%60).padStart(2,'0');
        return meridian ? String(h%12 || 12).padStart(paddedHour?2:1,'0')+':'+m+' '+(h>=12?'PM':'AM') : String(h).padStart(2,'0')+':'+m;
    }
    function durationLabel(n) {
        if (n < 60) return n+'m';
        if (n%60===0 || n%60===30) return (n/60)+'h';
        return Math.floor(n/60)+'h '+n%60+'m';
    }
    function calculate(anchor, duration, direction='start') {
        if (anchor===null || !Number.isInteger(anchor) || anchor<0 || anchor>=1440 || !validDuration(duration)) return null;
        if (direction!=='start' && direction!=='end') return null;
        const raw=anchor+(direction==='start'?duration:-duration);
        return {time:(raw+1440)%1440, dayOffset:raw<0?-1:raw>=1440?1:0};
    }
    function chooseAnchor(startValue,endValue,preferred='start') {
        const start=String(startValue??'').trim(),end=String(endValue??'').trim();
        if (start&&!end)return 'start';
        if (end&&!start)return 'end';
        return preferred==='end'?'end':'start';
    }

    function getDuration(startValue,endValue) {
        const s=parseTime(startValue), e=parseTime(endValue);
        if (s===null || e===null || s===e) return null;
        return {minutes:(e-s+1440)%1440, overnight:e<s};
    }
    // Calendar arithmetic uses UTC only as a civil-date representation,
    // not as the timezone of a labor entry. Syncro owns the local time semantics.
    function civilDate(y,m,d) {
        if(!Number.isInteger(y)||y<1000||y>9999||m<1||m>12||d<1||d>31)return null;
        const date=new Date(Date.UTC(y,m-1,d));
        return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d?date:null;
    }
    function parseDate(value) {
        const text=String(value??'').trim();
        let m=/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(text);
        if(m)return civilDate(+m[3],+m[1],+m[2]);
        m=/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text);
        return m?civilDate(+m[1],+m[2],+m[3]):null;
    }
    function formatDate(date,separator='-') {
        return String(date.getUTCMonth()+1).padStart(2,'0')+separator+
            String(date.getUTCDate()).padStart(2,'0')+separator+date.getUTCFullYear();
    }
    function sameDate(a,b) {
        const x=parseDate(a),y=parseDate(b);
        return !!x&&!!y&&x.getTime()===y.getTime();
    }
    function startDateOffset(startValue,endValue,direction,result) {
        if(direction==='start')return 0;
        const oldStart=parseTime(startValue),oldEnd=parseTime(endValue);
        // The visible date is the start date. If both original times were
        // valid and crossed midnight, their actual end date is the next day.
        // With only an end time, the selected date is treated as its date.
        const originalEndOffset=oldStart!==null&&oldEnd!==null&&oldEnd<oldStart?1:0;
        return originalEndOffset+result.dayOffset;
    }
    function shiftDate(date,offset) {
        const shifted=new Date(date.getTime());
        shifted.setUTCDate(shifted.getUTCDate()+offset);
        return shifted;
    }
    function visible(el) { return !!el && el.isConnected && el.getClientRects().length>0; }
    function unique(root, selector) {
        const matches = [...root.querySelectorAll(selector)];
        return matches.length === 1 ? matches[0] : null;
    }
    function findForms() {
        const forms=[];
        const start=document.getElementById('comment_start_at');
        const end=document.getElementById('comment_end_at');
        const date=document.getElementById('comment_date_label');
        const row=start?.closest('.row');
        if (visible(start) && visible(end) && visible(date) && row?.contains(end)) {
            forms.push({kind:'comment', key:row, anchor:row, start,end,date});
        }
        for (const form of document.querySelectorAll('form')) {
            if (!visible(form)) continue;
            const start=unique(form,'input[placeholder="From"]');
            const end=unique(form,'input[placeholder="To"]');
            const date=unique(form,'input[placeholder="MM/DD/YYYY"]');
            const grid=start?.closest('.MuiGrid-container');
            if (!visible(start) || !visible(end) || !visible(date) || !grid ||
                grid.parentElement!==form || !grid.contains(end) || !grid.contains(date)) continue;
            const heading=[...form.parentElement.querySelectorAll('span')].some(el=>
                el.children.length===0 && el.textContent.trim()==='Labor Log' && visible(el));
            if (heading) forms.push({kind:'labor',key:form,anchor:grid,start,end,date});
        }
        return forms;
    }
    function picker(el) {
        const jq=typeof unsafeWindow!=='undefined' ? unsafeWindow.jQuery : window.jQuery;
        if (typeof jq!=='function') return null;
        const wrapped=jq(el);
        return typeof wrapped.timepicker==='function' && wrapped.data('timepicker') ? wrapped : null;
    }
    function meridian(f, target, anchorValue) {
        if (f.kind==='comment') return picker(target)?.data('timepicker')?.showMeridian !== false;
        const sample=target.value.trim() || anchorValue.trim();
        return /[AP]M\s*$/i.test(sample) || !/^\d{1,2}:\d{2}$/.test(sample);
    }
    function writeTime(f, field, value) {
        const el=f[field];
        if (!visible(el) || el.disabled || el.readOnly) throw new Error((field==='start'?'Start':'End')+' time is unavailable.');
        const view=el.ownerDocument.defaultView;
        if (f.kind==='comment') {
            const wrapped=picker(el);
            if (!wrapped) throw new Error('Native timepicker is not ready.');
            if (value==='') {
                if(typeof wrapped.data('timepicker')?.clear!=='function') throw new Error('Native timepicker does not support clearing.');
                wrapped.timepicker('clear');
                el.dispatchEvent(new view.Event('input',{bubbles:true}));
                el.dispatchEvent(new view.Event('change',{bubbles:true}));
            } else wrapped.timepicker('setTime',value);
        } else {
            const setter=Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype,'value')?.set;
            if (!setter) throw new Error('Native input setter is unavailable.');
            const parsed=parseTime(value);
            const normalized=parsed!==null?formatTime(parsed,/[AP]M\s*$/i.test(value),true):value;
            setter.call(el,normalized);
            el.dispatchEvent(new view.Event('input',{bubbles:true}));
            el.dispatchEvent(new view.Event('change',{bubbles:true}));
        }
    }
    function hiddenDate(f) {
        return f.kind==='comment'?document.getElementById('comment_timer_date'):null;
    }
    function snapshot(f) {
        return {start:f.start.value,end:f.end.value,date:f.date.value,hidden:hiddenDate(f)?.value??null};
    }
    function dateMatches(f,snap) {
        if(!sameDate(f.date.value,snap.date))return false;
        if(f.kind==='comment') {
            const hidden=hiddenDate(f);
            return !!hidden&&sameDate(hidden.value,snap.date)&&sameDate(hidden.value,snap.hidden);
        }
        return true;
    }
    function writeDate(f,date) {
        const el=f.date;
        if(!visible(el)||el.disabled||el.readOnly)throw new Error('Labor date is unavailable.');
        const next=formatDate(date,f.kind==='comment'?'-':'/');
        const view=el.ownerDocument.defaultView;
        if(f.kind==='comment') {
            const jq=typeof unsafeWindow!=='undefined'?unsafeWindow.jQuery:window.jQuery;
            const wrapped=typeof jq==='function'?jq(el):null;
            if(typeof wrapped?.datepicker!=='function'||!hiddenDate(f))throw new Error('Native datepicker is not ready.');
            // Local noon avoids UTC/local timezone date drift.
            const local=new view.Date(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),12);
            wrapped.datepicker('setDate',local);
        } else {
            const setter=Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype,'value')?.set;
            if(!setter)throw new Error('Native date input setter is unavailable.');
            setter.call(el,next);
            el.dispatchEvent(new view.Event('input',{bubbles:true}));
            el.dispatchEvent(new view.Event('change',{bubbles:true}));
        }

    }
    function equalTime(a,b) {
        if(a===b)return true;
        if(!String(a).trim()&&!String(b).trim())return true;
        const x=parseTime(a),y=parseTime(b);
        return x!==null&&y!==null&&x===y;
    }
    function matches(f,snap) {
        return dateMatches(f,snap)&&equalTime(f.start.value,snap.start)&&equalTime(f.end.value,snap.end);
    }
    function ensureActive(s) {
        if(s.interrupted)throw new Error('A native field was edited during the update. Review the current values.');
        if(!s.root.isConnected||![s.f.start,s.f.end,s.f.date].every(visible))
            throw new Error('The labor form is no longer available.');
    }
    async function settle(s) {
        // Native React start-time changes can asynchronously move the end time.
        // This is a bounded wait following a user action, not a polling loop.
        if(s.f.kind==='labor')await new Promise(resolve=>setTimeout(resolve,500));
        ensureActive(s);
    }
    function fieldMatches(f,field,value) {
        return equalTime(f[field].value,value)&&
            (!String(value).trim()||f[field].getAttribute('aria-invalid')!=='true');
    }
    function nativeTimeError(f,desired) {
        if(f.kind!=='labor')return '';
        // MUI can display a native validation message even if the input's
        // aria-invalid attribute has not changed. Only inspect date/time grids.
        for(const field of ['date','start','end']) {
            if(!String(desired[field]??'').trim())continue;
            const el=f[field];
            const grid=el.closest('.MuiGrid-root')||el.closest('.MuiFormControl-root');
            if(!grid)continue;
            const message=[...grid.querySelectorAll('.MuiFormHelperText-root,.Mui-error,[role="alert"]')]
                .find(node=>node.children.length===0&&/invalid (?:to|from|start|end|date)|must be after|must be before|cannot be blank/i.test(node.textContent));
            if(message) {
                // Undo can intentionally restore an empty time and its native error.
                if((!desired.start||!desired.end)&&/cannot be blank/i.test(message.textContent))continue;
                return message.textContent.trim();
            }
        }
        return '';
    }
    function addButton(f) {
        return f.kind==='labor'?[...f.key.querySelectorAll('button')].find(el=>el.textContent.trim()==='Add'):null;
    }
    function nativeAddReady(f) {
        const button=addButton(f);
        return button? !button.disabled&&button.getAttribute('aria-disabled')!=='true':null;
    }
    async function writeSnapshot(s,desired,{requireAdd=false}={}) {
        const f=s.f;
        ensureActive(s);
        async function updateTime(field) {
            ensureActive(s);
            if(!fieldMatches(f,field,desired[field])) {
                writeTime(f,field,desired[field]);
                await settle(s);
            }
        }
        async function updateDate() {
            if(dateMatches(f,desired)&&f.date.getAttribute('aria-invalid')!=='true')return;
            const date=parseDate(desired.date);
            if(!date)throw new Error('The requested labor date is invalid.');
            writeDate(f,date);
            await settle(s);
            if(!dateMatches(f,desired)||f.date.getAttribute('aria-invalid')==='true')
                throw new Error('Syncro did not accept the requested labor date.');
        }
        const currentStart=parseTime(f.start.value);
        const currentDuration=getDuration(f.start.value,f.end.value);
        const desiredDuration=getDuration(desired.start,desired.end);
        const startChanges=!equalTime(f.start.value,desired.start);
        if(f.kind==='labor'&&startChanges&&currentStart!==null&&currentDuration&&desiredDuration) {
            // Set the requested duration while the current start is still
            // untouched. Syncro's native start update then moves both times
            // together, preserving that duration and the internal end day.
            const temporaryEnd=calculate(currentStart,desiredDuration.minutes,'start');
            const meridianMode=/[AP]M\s*$/i.test(f.end.value||f.start.value);
            const stagedEnd=formatTime(temporaryEnd.time,meridianMode,true);
            if(!fieldMatches(f,'end',stagedEnd)) {
                writeTime(f,'end',stagedEnd);
                await settle(s);
            }
            // Date first while the original start clock time is unchanged.
            // Moving the start afterward lets the native handler preserve
            // the staged duration across midnight.
            await updateDate();
            await updateTime('start');
            // Do not rewrite a matching endpoint: its native calendar day
            // is produced by Syncro's own duration-preserving shift.
            await updateTime('end');
        } else {
            await updateDate();
            await updateTime('start');
            await updateTime('end');
        }
        if(!matches(f,desired)||!fieldMatches(f,'start',desired.start)||
            !fieldMatches(f,'end',desired.end)||f.date.getAttribute('aria-invalid')==='true')
            throw new Error('Syncro did not accept the requested date or times.');
        const error=nativeTimeError(f,desired);
        if(error)throw new Error('Syncro validation: '+error+'.');
        if(requireAdd&&desired.start.trim()&&desired.end.trim()&&nativeAddReady(f)===false)
            throw new Error('Syncro has not enabled Add for the calculated entry.');
    }
    function beginUpdate(s) {
        s.writing=true;s.interrupted=false;
        s.root.setAttribute('aria-busy','true');
        for(const b of s.root.querySelectorAll('button'))b.disabled=true;
        setStatus(s,'Updating native labor times…');
    }
    function finishUpdate(s) {
        s.writing=false;s.root.removeAttribute('aria-busy');
        if(!s.root.isConnected)return;
        for(const b of s.root.querySelectorAll('button'))b.disabled=false;
        refresh(s,false);
        syncCustom(s);
    }
    function make(tag, text, attrs={}) {
        const el=document.createElement(tag);
        if (text!==null) el.textContent=text;
        for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,String(v));
        return el;
    }
    function button(label, action, title=label) {
        const b=make('button',label,{type:'button',title});
        b.addEventListener('click',e=>{e.preventDefault();action();});
        return b;
    }
    function setStatus(s,text,error=false,notice=false) {
        if (s.status.textContent!==text) s.status.textContent=text;
        s.status.dataset.error=String(error);
        s.status.dataset.notice=String(notice);
    }
    function refresh(s, syncInputs=true) {
        const f=s.f, d=getDuration(f.start.value,f.end.value);
        s.anchor=chooseAnchor(f.start.value,f.end.value,s.anchor);
        for(const [direction,b] of s.directions) {
            b.setAttribute('aria-pressed',String(direction===s.anchor));
            b.disabled=parseTime(f[direction].value)===null;
        }
        for (const [n,b] of s.presets) {
            const active=!!d&&d.minutes===n;
            b.setAttribute('aria-pressed',String(active));
        }
        if (syncInputs && s.hours && s.minutes && !s.root.contains(document.activeElement)) {
            s.hours.value=d?String(Math.floor(d.minutes/60)):'';
            s.minutes.value=d?String(d.minutes%60):'';
        }
        for (const [delta,b] of s.adjustments) {
            b.disabled=!d||!validDuration(d.minutes+delta);
        }
        if(s.previous&&!matches(f,s.previous.after))s.previous=null;
        if (s.undo) s.undo.disabled=!s.previous;
        if (d?.overnight) setStatus(s,'Overnight: '+durationLabel(d.minutes)+' · Ends the next day.',false,true);
        else if (d) setStatus(s,'Current duration: '+durationLabel(d.minutes)+' · '+(s.anchor==='start'?'Keeping start time':'Keeping end time'));
        else setStatus(s,'Enter a start or end time, then choose a duration.');
    }
    function syncCustom(s) {
        if(!s.hours)return;
        const d=getDuration(s.f.start.value,s.f.end.value);
        s.hours.value=d?String(Math.floor(d.minutes/60)):'';
        s.minutes.value=d?String(d.minutes%60):'';
    }
    async function apply(s,n) {
        if(s.writing)return;
        const f=s.f, before=snapshot(f);
        if(!validDuration(n))return setStatus(s,'Enter a duration of 1–1439 minutes.',true);
        if(!before.start.trim()&&!before.end.trim())return setStatus(s,'Enter either a start or an end time first.',true);
        s.anchor=chooseAnchor(before.start,before.end,s.anchor);
        const target=s.anchor==='start'?'end':'start';
        const anchor=parseTime(before[s.anchor]),result=calculate(anchor,n,s.anchor);
        if(!result)return setStatus(s,'Enter a valid '+s.anchor+' time first.',true);
        if(before[target].trim()&&parseTime(before[target])===null)return setStatus(s,'Correct or clear the invalid '+target+' time first.',true);
        const date=parseDate(before.date);
        if(!date||!dateMatches(f,before))return setStatus(s,'Enter a valid labor date before calculating duration.',true);
        const offset=startDateOffset(before.start,before.end,s.anchor,result);
        const nextDate=shiftDate(date,offset);
        if(nextDate.getUTCFullYear()<1000||nextDate.getUTCFullYear()>9999)
            return setStatus(s,'The calculated date is out of range.',true);
        const next=formatTime(result.time,meridian(f,f[target],before[s.anchor]),f.kind==='labor');
        if(parseTime(before[target])===result.time&&offset===0)return setStatus(s,'Duration already equals '+durationLabel(n)+'.');
        const requireAdd=nativeAddReady(f)===true;
        const desired={...before,[target]:next,date:formatDate(nextDate),
            hidden:f.kind==='comment'?formatDate(nextDate):null};
        beginUpdate(s);
        let message='',error=false,notice=false;
        try {
            await writeSnapshot(s,desired,{requireAdd});
            const d=getDuration(f.start.value,f.end.value);
            if(!d||d.minutes!==n)throw new Error('The native duration does not match the selected duration.');
            s.previous={before,after:snapshot(f),field:target,anchor:s.anchor,requireAdd};
            message='Applied '+durationLabel(n)+' · '+(target==='start'?'Start':'End')+' time '+f[target].value+
                (offset!==0?' · Start date changed to '+f.date.value+'.':d.overnight?' · Ends the next day.':'.');
            notice=offset!==0||d.overnight;
        } catch(err) {
            debug(err);error=true;
            let restored=false;
            if(!s.interrupted&&s.root.isConnected) {
                try {await writeSnapshot(s,before,{requireAdd});restored=true;}
                catch(rollbackError){debug(rollbackError);}
            }
            message=(err.message||'Unable to update native time.')+
                (restored?' Original values restored.':' Check the native date and time fields before saving.');
        } finally {
            finishUpdate(s);
            if(s.root.isConnected)setStatus(s,message,error,notice);
        }
    }
    async function undo(s) {
        if(s.writing||!s.previous)return;
        const p=s.previous;
        if(!matches(s.f,p.after)) {
            s.previous=null;refresh(s);return setStatus(s,'Undo unavailable because a native date or time changed.',true);
        }
        beginUpdate(s);
        let message='',error=false,notice=false;
        try {
            await writeSnapshot(s,p.before,{requireAdd:p.requireAdd});
            s.anchor=p.anchor;s.previous=null;
            message='Previous date and times restored.';
            notice=!sameDate(p.before.date,p.after.date);
        } catch(err) {
            debug(err);error=true;
            let restored=false;
            if(!s.interrupted&&s.root.isConnected) {
                try {await writeSnapshot(s,p.after);restored=true;}
                catch(rollbackError){debug(rollbackError);}
            }
            message=(err.message||'Undo failed.')+
                (restored?' Last applied values retained.':' Check the native date and time fields before saving.');
        } finally {
            finishUpdate(s);
            if(s.root.isConnected)setStatus(s,message,error,notice);
        }
    }
    function mount(f) {
        const root=make('div',null,{class:PREFIX,role:'group','aria-label':'Duration Helper','data-kind':f.kind});
        const s={f,root,presets:[],adjustments:[],directions:[],anchor:'start',previous:null,writing:false};
        const directionGroup=make('div',null,{class:PREFIX+'-row '+PREFIX+'-direction',role:'group','aria-label':'Calculation direction'});
        for(const [direction,label,title] of [
            ['start','Keep start','Keep start time; calculate end time'],
            ['end','Keep end','Keep end time; calculate start time']
        ]) {
            const b=button(label,()=>{s.anchor=direction;refresh(s,false);},title);
            b.setAttribute('aria-pressed','false');s.directions.push([direction,b]);directionGroup.append(b);
        }
        root.append(directionGroup);
        const primary=make('div',null,{class:PREFIX+'-row'});
        primary.setAttribute('role','group');
        primary.setAttribute('aria-label','Quick duration presets');
        for (const n of config.presets) {
            const b=button(durationLabel(n),()=>apply(s,n),'Set duration to '+durationLabel(n));
            b.setAttribute('aria-pressed','false');s.presets.push([n,b]);primary.append(b);
        }
        root.append(primary);
        const secondary=make('div',null,{class:PREFIX+'-row '+PREFIX+'-adjustments',role:'group','aria-label':'Adjust duration'});
        if(config.adjustments) for(const delta of [-15,-5,5,15]) {
            const b=button((delta>0?'+':'−')+Math.abs(delta)+'m',()=>{
                const d=getDuration(f.start.value,f.end.value);if(d)apply(s,d.minutes+delta);
            });
            s.adjustments.push([delta,b]);secondary.append(b);
        }
        if(secondary.childElementCount)root.append(secondary);
        const customGroup=make('div',null,{class:PREFIX+'-row '+PREFIX+'-custom',role:'group','aria-label':'Custom duration'});
        if(config.custom) {
            s.hours=make('input',null,{type:'text',inputmode:'numeric',maxlength:2,placeholder:'0','aria-label':'Custom hours'});
            s.minutes=make('input',null,{type:'text',inputmode:'numeric',maxlength:2,placeholder:'0','aria-label':'Custom minutes'});
            const custom=()=> {
                const h=s.hours.value.trim(),m=s.minutes.value.trim();
                const hn=h===''?0:Number(h),mn=m===''?0:Number(m);
                if((h!==''&&!/^\d+$/.test(h))||(m!==''&&!/^\d+$/.test(m))||!Number.isInteger(hn)||!Number.isInteger(mn)||hn<0||hn>23||mn<0||mn>59)
                    return setStatus(s,'Use whole hours (0–23) and minutes (0–59).',true);
                apply(s,hn*60+mn);
            };
            customGroup.append(s.hours,make('span','h'),s.minutes,make('span','m'),button('Apply',custom,'Apply custom duration'));
            for(const input of [s.hours,s.minutes]) input.addEventListener('keydown',e=>{
                if(e.key==='Enter'){e.preventDefault();e.stopPropagation();custom();}
            });
        }
        if(config.undo) {s.undo=button('Undo',()=>undo(s),'Restore previous date and times');customGroup.append(s.undo);}
        if(customGroup.childElementCount)root.append(customGroup);
        s.status=make('div',null,{class:PREFIX+'-status',role:'status','aria-live':'polite'});
        root.append(s.status);
        f.anchor.after(root);
        state.set(f.key,s);
        refresh(s);
        debug('Attached',f.kind);
    }
    function scan() {
        if (!/^\/tickets(?:\/|$)/.test(location.pathname)) {
            for (const s of state.values()) s.root.remove();
            state.clear();return;
        }
        const forms=findForms(), keys=new Set(forms.map(f=>f.key));
        for(const [key,s] of state) {
            const updated=forms.find(f=>f.key===key);
            if(!keys.has(key)||!s.root.isConnected||updated.start!==s.f.start||updated.end!==s.f.end||updated.date!==s.f.date){
                s.root.remove();state.delete(key);
            }
        }
        for(const f of forms)if(!state.has(f.key))mount(f);
    }
    let queued=false;
    function schedule() {
        if(queued)return;
        queued=true;
        requestAnimationFrame(()=>{queued=false;scan();});
    }
    function nativeChanged(event) {
        for(const s of state.values()) if([s.f.start,s.f.end,s.f.date].includes(event.target)) {
            // During our own atomic updates, wait until the complete native state is available.
            if(s.writing){if(event.isTrusted&&(event.type==='input'||event.type==='change'))s.interrupted=true;}
            else refresh(s);
        }
    }
    document.addEventListener('input',nativeChanged,true);
    document.addEventListener('change',nativeChanged,true);
    document.addEventListener('focusout',nativeChanged,true);
    // Bootstrap may emit jQuery events that never reach DOM listeners.
    const jq=typeof unsafeWindow!=='undefined'?unsafeWindow.jQuery:window.jQuery;
    if(typeof jq==='function') jq(document).on('changeTime.timepicker.tnsDH2 change.tnsDH2',
        '#comment_start_at,#comment_end_at,#comment_date_label',nativeChanged);
    const observer=new MutationObserver(records=>{
        if(records.some(r=>!r.target.closest?.('.'+PREFIX) &&
            (r.type==='attributes' || [...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1))))schedule();
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','style','class','aria-hidden']});
    window.addEventListener('popstate',schedule);
    const style=make('style',null);
    style.textContent=`
        .${PREFIX}{
            --dh-border:color-mix(in srgb,currentColor 30%,transparent);
            --dh-bg:color-mix(in srgb,currentColor 6%,transparent);
            --dh-hover:color-mix(in srgb,currentColor 12%,transparent);
            --dh-active:color-mix(in srgb,currentColor 18%,transparent);
            color:inherit;font:inherit;box-sizing:border-box;margin:10px 0 12px;
            padding:0;display:flex;flex-wrap:wrap;align-items:center;
            gap:9px 18px;max-width:100%;min-width:0;position:relative
        }
        .${PREFIX}[data-kind=labor]{margin:15px 0 16px}
        .${PREFIX}-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0;max-width:100%}
        .${PREFIX}-adjustments,.${PREFIX}-custom{column-gap:6px}
        .${PREFIX}-direction button{min-width:78px}
        .${PREFIX}-direction{gap:3px}
        .${PREFIX}[data-kind=comment] .${PREFIX}-direction{flex-basis:100%}
        .${PREFIX} button,.${PREFIX} input{
            box-sizing:border-box;color:inherit;background:var(--dh-bg);
            border:1px solid var(--dh-border);border-radius:4px;font:inherit;
            font-size:12px;line-height:1.25;padding:5px 8px;height:30px;
            min-height:30px;margin:0;box-shadow:none;vertical-align:middle
        }
        .${PREFIX} button{cursor:pointer;white-space:nowrap;font-weight:500;min-width:34px}
        .${PREFIX} button:hover:not(:disabled){background:var(--dh-hover)}
        .${PREFIX} button[aria-pressed=true]{
            background:var(--dh-active);border-color:currentColor;
            box-shadow:inset 0 -2px currentColor;position:relative
        }
        .${PREFIX} button[aria-pressed=true]::after{
            content:"✓";position:absolute;right:2px;top:0;font-size:8px;line-height:9px;
            pointer-events:none
        }
        .${PREFIX} button:disabled{opacity:.4;cursor:default}
        .${PREFIX} input{width:36px;padding:4px 5px;text-align:center;background:transparent}
        .${PREFIX}-custom>span{font-size:12px;opacity:.78}
        .${PREFIX} button:focus-visible,.${PREFIX} input:focus-visible{outline:2px solid currentColor;outline-offset:2px}
        .${PREFIX} button:focus:not(:focus-visible){outline:none}
        .${PREFIX}-status{box-sizing:border-box;font-size:12px;line-height:1.35}
        .${PREFIX}-status[data-error=false][data-notice=false]{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
        .${PREFIX}[data-kind=labor] .${PREFIX}-status{
            flex-basis:100%;min-height:17px;line-height:17px
        }
        .${PREFIX}[data-kind=labor] .${PREFIX}-status[data-error=false],
        .${PREFIX}-status[data-notice=true]{
            position:static;width:auto;height:auto;overflow:visible;clip-path:none;
            white-space:normal;opacity:.85;padding-left:9px;flex-basis:100%
        }
        .${PREFIX}-status[data-error=true]{flex-basis:100%;font-weight:500;border-left:2px solid var(--dh-border);padding-left:7px}
    `;
    document.head.append(style);
    function saveConfig(next) {
        config=next;GM_setValue(KEY,next);
        for(const s of state.values())s.root.remove();
        state.clear();scan();
    }
    GM_registerMenuCommand('Duration Helper: Edit presets',()=>{
        const raw=prompt('Comma-separated duration presets in minutes (1–1439, up to 12).',config.presets.join(', '));
        if(raw===null)return;
        const tokens=raw.split(',').map(x=>x.trim()), nums=tokens.map(Number);
        if(tokens.length>12||tokens.some(x=>!/^\d+$/.test(x))||!nums.every(validDuration))return alert('Enter 1–12 valid durations in whole minutes.');
        saveConfig({...config,presets:[...new Set(nums)]});
    });
    for(const [key,label] of [['adjustments','increment buttons'],['custom','custom inputs'],['undo','Undo'],['debug','debug logging']]) {
        GM_registerMenuCommand('Duration Helper: Toggle '+label,()=>{
            saveConfig({...config,[key]:!config[key]});alert(label+' '+(config[key]?'enabled':'disabled')+'.');
        });
    }
    GM_registerMenuCommand('Duration Helper: Reset defaults',()=>{
        if(confirm('Restore Duration Helper defaults for this Syncro site?'))saveConfig(cloneDefaults());
    });
    scan();
})();

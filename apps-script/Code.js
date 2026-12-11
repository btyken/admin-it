/* Admin-It backend: Apps Script web app bound to the "Admin-It" Google Sheet.

   Pushed together with Data.js and Core.js (copies of ../js/data.js and
   ../js/core.js), so the form rules, SLA and approval logic are the same code
   the browser runs.

   First time: run setup() once from the script editor and accept the
   permissions. It creates the sheets, the Drive folder for attachments, the
   hourly timer and a fresh team passcode (shown in the execution log). */

const SHEET = { req: 'Requests', set: 'Settings', mail: 'Email log' };
const REQ_HEAD = ['Reference', 'Category', 'Subcategory', 'Status', 'Priority', 'Submitted', 'Date needed', 'Requester', 'Department', 'Email', 'Assigned to', 'Updated', 'Data (do not edit)'];
const MAIL_HEAD = ['When', 'To', 'Subject', 'Message', 'Reference', 'Result'];
const MAX_FILES = 8;
const DEFAULT_SITE = 'https://btyken.github.io/admin-it/'; // used for email links until Settings has a site address

/* ---------- web app entry ---------- */
function doGet() { return json({ ok: true, name: 'Admin-It API' }); }
function doPost(e) {
  let out;
  try { out = handle(JSON.parse(e.postData.contents)); }
  catch (err) {
    out = { error: err && err.userMessage ? err.message : 'Something went wrong on the server. Please try again.' };
    if (!(err && err.userMessage)) console.error(err && err.stack ? err.stack : err);
  }
  return json(out);
}
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail(msg) { const e = new Error(msg); e.userMessage = true; throw e; }
function db() { return globalThis.__DB || (globalThis.__DB = sheetDB()); }

function handle(q) {
  const D = db();
  S = { settings: D.settings(), requests: [], outbox: [], counters: {} };
  MAILQ = [];
  if (!S.settings) fail('The help desk is not set up yet. Run setup in the script editor.');
  const fn = ACTIONS[q && q.action];
  if (!fn) fail('Unknown action.');
  const res = fn(q, D);
  flushMail(D);
  return res;
}

/* ---------- helpers ---------- */
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 4000);
const clone = (o) => JSON.parse(JSON.stringify(o));
function maskEmail(e) { const p = String(e).split('@'); return p.length < 2 ? '' : p[0].slice(0, 1) + '***@' + p[1]; }
/* What someone holding only the reference number may see. */
function pub(r) { const c = clone(r); c.requester.email = maskEmail(c.requester.email); return c; }
function publicSettings(s) {
  return { cats: s.cats, departments: s.departments, sla: s.sla, routes: s.routes, maxFileMB: s.maxFileMB, autoCloseDays: s.autoCloseDays,
    vehicles: s.vehicles.map(() => ['', '']), drivers: [], users: s.users.map((u) => ({ id: u.id, name: u.name, role: u.role })) };
}
function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
/* Dashboard sign-in: a listed user plus the team passcode. Wrong tries are throttled. */
function auth(q) {
  const cache = CacheService.getScriptCache();
  const bad = Number(cache.get('badpass') || 0);
  if (bad >= 20) fail('Too many wrong passcode attempts. Try again in 10 minutes.');
  const u = S.settings.users.find((x) => x.id === q.user);
  if (!u || !q.pass || q.pass !== S.settings.passcode) { cache.put('badpass', String(bad + 1), 600); fail('Wrong passcode.'); }
  return u;
}
function flushMail(D) {
  const site = S.settings.siteUrl || DEFAULT_SITE;
  MAILQ.splice(0).forEach((m) => {
    if (!m.to) return;
    const body = (m.body || '') + (site && m.ref ? '\n\nTrack this request: ' + site + '#/track/' + m.ref : '') + '\n\nAdmin-It! Office Administration Department, Spartan BTY Inc.';
    D.logMail(m, D.sendMail(m.to, m.subject, body));
  });
}
function checkFile(f) {
  const type = str(f && f.type, 100), data = f && typeof f.data === 'string' ? f.data : '';
  if (!data) fail('An attachment arrived empty. Please attach it again.');
  if (!(type.indexOf('image/') === 0 || type === 'application/pdf')) fail('Only images and PDFs can be attached.');
  if (data.length * 0.75 > S.settings.maxFileMB * 1048576) fail(str(f.name, 120) + ' is larger than ' + S.settings.maxFileMB + ' MB.');
  return { name: str(f.name, 120) || 'file', type, data };
}

/* ---------- actions ---------- */
const ACTIONS = {
  config() { return { settings: publicSettings(S.settings) }; },

  availability(q, D) {
    if (!q.departAt || !q.returnAt) fail('Give the departure and return.');
    S.requests = D.all();
    return { free: freeVehicles(q.departAt, q.returnAt).length, total: S.settings.vehicles.length };
  },

  submit(q, D) {
    const d = q.request || {}, c = d.cat, st = S.settings;
    if (!st.cats[c]) fail('Choose a category.');
    const sub = str(d.sub, 200);
    if (!st.cats[c].subs.some((s) => s[0] === sub)) fail('Choose a subcategory.');
    const rq = d.requester || {};
    const requester = { name: str(rq.name, 200), empId: str(rq.empId, 60), dept: str(rq.dept, 200), email: str(rq.email, 200) };
    if (!requester.name || !requester.empId || !requester.dept) fail('Your name, employee ID and department are required.');
    if (!/^\S+@\S+\.\S+$/.test(requester.email)) fail('Enter a valid email address.');
    const priority = ['Low', 'Normal', 'Urgent'].indexOf(d.priority) >= 0 ? d.priority : 'Normal';
    const urgentReason = priority === 'Urgent' ? str(d.urgentReason) : '';
    if (priority === 'Urgent' && !urgentReason) fail('A reason is required for urgent requests.');
    const description = str(d.description);
    if (!description) fail('The description is required.');
    const fields = {};
    visibleFields(c, sub).forEach((f) => {
      fields[f.key] = str((d.fields || {})[f.key]);
      if (f.required && !fields[f.key]) fail('"' + f.label + '" is required.');
    });
    if (c === 'HUSR' && fields.frequency === 'Recurring' && !fields.recurSchedule) fail('Give the schedule for a recurring request.');
    if (c === 'VTR' && new Date(fields.returnAt) <= new Date(fields.departAt)) fail('The return must be after the departure.');
    const dateNeeded = c === 'VTR' ? fields.departAt.slice(0, 10) : str(d.dateNeeded, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateNeeded)) fail('The date needed is required.');
    let items = [];
    if (c === 'PR') {
      items = (Array.isArray(d.items) ? d.items : []).slice(0, 100).map((i) => ({ desc: str(i.desc, 500), qty: Number(i.qty) || 0, unit: str(i.unit, 40), cost: Math.max(0, Number(i.cost) || 0) }));
      if (!items.length || items.some((i) => !i.desc || !(i.qty > 0))) fail('List at least one item. Every item needs a description and a quantity.');
    }
    const files = (Array.isArray(q.files) ? q.files : []).slice(0, MAX_FILES).map((f) => Object.assign(checkFile(f), { kind: f.kind === 'proof' ? 'proof' : 'support' }));
    if (!files.some((f) => f.kind === 'proof')) fail('Attach the proof of Department Head approval. The request cannot be submitted without it.');

    return withLock(() => {
      const now = new Date();
      S.counters = D.counters();
      const ref = nextRef(c, now);
      const attachments = files.map((f) => ({ id: D.saveFile(ref + ' ' + f.kind + ' ' + f.name, f.type, f.data), name: f.name, type: f.type, size: Math.round(f.data.length * 0.75), kind: f.kind }));
      const r = { ref, cat: c, sub, status: 'Submitted', priority, urgentReason, submittedAt: now.toISOString(), dateNeeded, description, requester, fields, items,
        attachments, approvals: [], assignee: null, admin: {}, custody: [], audit: [], infoRequests: [], rating: null, rev: 0 };
      audit(r, requester.name, 'Submitted', attachments.length + ' attachment' + (attachments.length === 1 ? '' : 's'));
      r.status = 'For Approval';
      audit(r, 'System', 'Routed for approval', STEPS[route(r)[0]].label);
      D.put(r); D.saveCounters(S.counters);
      notifyRequester(r, 'Request received', 'Your ' + cat(c).name + ' was received. Track it any time with reference number ' + r.ref + '.');
      notify(st.deskEmail, '[' + r.ref + '] New request waiting for approval check', requester.name + ' (' + requester.dept + ') submitted a ' + cat(c).name + ': ' + sub + '.', r.ref);
      if (priority === 'Urgent') notifyRole('supervisor', r, 'Urgent request', 'Marked urgent: ' + urgentReason);
      return { request: pub(r) };
    });
  },

  track(q, D) {
    const r = D.get(str(q.ref, 40).toUpperCase());
    if (!r) fail('No request found with that reference number.');
    return { request: pub(r) };
  },

  /* Cancel, reply to a question, or confirm and rate. The requester proves it is theirs with their email. */
  requesterAct(q, D) {
    return withLock(() => {
      const r = D.get(str(q.ref, 40).toUpperCase());
      if (!r) fail('No request found with that reference number.');
      if (str(q.email, 200).toLowerCase() !== r.requester.email.toLowerCase()) fail('That email does not match this request.');
      const who = r.requester.name;
      if (q.act === 'cancel') {
        if (['Submitted', 'For Approval'].indexOf(r.status) < 0) fail('This request can no longer be cancelled.');
        r.status = 'Cancelled'; audit(r, who, 'Cancelled', 'Cancelled by the requester');
        notify(S.settings.deskEmail, '[' + r.ref + '] Cancelled by the requester', '', r.ref);
      } else if (q.act === 'reply') {
        const answer = str(q.answer);
        if (!answer) fail('Write your reply.');
        r.infoRequests.filter((x) => !x.answer).forEach((x) => { x.answer = answer; x.answeredAt = nowISO(); });
        audit(r, who, 'Information provided', answer);
        notify((userById(r.assignee) || {}).email || S.settings.deskEmail, '[' + r.ref + '] Requester replied', answer, r.ref);
      } else if (q.act === 'confirm') {
        const stars = Number(q.stars);
        if (r.status !== 'Completed') fail('This request is not waiting for confirmation.');
        if (!(stars >= 1 && stars <= 5)) fail('Choose a rating.');
        r.rating = { stars: Math.round(stars), comment: str(q.comment), at: nowISO() };
        r.status = 'Closed'; r.closedAt = nowISO();
        audit(r, who, 'Closed', 'Confirmed by the requester, rated ' + r.rating.stars + ' of 5');
      } else fail('Unknown action.');
      D.put(r);
      return { request: pub(r) };
    });
  },

  file(q, D) {
    const r = D.get(str(q.ref, 40).toUpperCase());
    const a = r && r.attachments.find((x) => x.id === q.id);
    if (!a) fail('That file is not part of this request.');
    return D.readFile(a.id);
  },

  /* ----- dashboard ----- */
  state(q, D) {
    auth(q);
    return { settings: S.settings, requests: D.all(), outbox: D.mails(150) };
  },

  /* Saves one request as edited in the dashboard. rev stops two people overwriting each other. */
  put(q, D) {
    auth(q);
    const r = q.request;
    if (!r || !r.ref) fail('Nothing to save.');
    return withLock(() => {
      const cur = D.get(r.ref);
      if (!cur) fail('That request no longer exists.');
      if ((cur.rev || 0) !== (r.rev || 0)) return { conflict: true, request: cur };
      if (!S.settings.cats[r.cat]) fail('Unknown category.');
      r.ref = cur.ref; r.submittedAt = cur.submittedAt; r.attachments = cur.attachments; // never changed from the dashboard form
      D.put(r);
      (Array.isArray(q.mails) ? q.mails : []).slice(0, 20).forEach((m) => notify(str(m.to, 200), str(m.subject, 300), str(m.body), r.ref));
      return { request: r };
    });
  },

  attach(q, D) {
    const u = auth(q), f = checkFile(q.file);
    return withLock(() => {
      const r = D.get(str(q.ref, 40));
      if (!r) fail('That request no longer exists.');
      r.attachments.push({ id: D.saveFile(r.ref + ' admin ' + f.name, f.type, f.data), name: f.name, type: f.type, size: Math.round(f.data.length * 0.75), kind: 'admin' });
      audit(r, u.name, 'File attached', f.name);
      D.put(r);
      return { request: r };
    });
  },

  saveSettings(q, D) {
    const u = auth(q), n = q.settings || {};
    if (u.role !== 'supervisor' && u.role !== 'sysadmin') fail('Only the Admin Head or System Administrator can change settings.');
    if (!Array.isArray(n.users) || !n.users.some((x) => x.role === 'sysadmin')) fail('Keep at least one System Administrator.');
    if (!str(n.passcode)) fail('The team passcode cannot be empty.');
    for (let i = 0; i < CAT_ORDER.length; i++) {
      const c = CAT_ORDER[i];
      if (!n.cats || !n.cats[c] || !n.cats[c].subs.length || !n.sla || !n.sla[c] || !n.routes || !n.routes[c]) fail('Settings for ' + c + ' are incomplete.');
    }
    n.siteUrl = str(n.siteUrl, 300).replace(/#.*$/, '');
    D.saveSettings(n);
    return { settings: n };
  },
};

/* ---------- hourly timer: auto-close, approval reminders, overdue alerts ---------- */
function hourly() {
  const D = db();
  S = { settings: D.settings(), requests: D.all(), outbox: [], counters: {} };
  MAILQ = [];
  const before = {};
  S.requests.forEach((r) => { before[r.ref] = JSON.stringify(r); });
  housekeeping();
  withLock(() => S.requests.forEach((r) => { if (before[r.ref] !== JSON.stringify(r)) D.put(r); }));
  flushMail(D);
}

/* ---------- one-time setup ---------- */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ensure = (name, head) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (head && sh.getLastRow() === 0) { sh.appendRow(head); sh.setFrozenRows(1); sh.getRange(1, 1, 1, head.length).setFontWeight('bold'); }
    return sh;
  };
  ensure(SHEET.req, REQ_HEAD); ensure(SHEET.mail, MAIL_HEAD);
  const set = ensure(SHEET.set);
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('FOLDER_ID')) props.setProperty('FOLDER_ID', DriveApp.createFolder('Admin-It attachments').getId());
  if (!set.getRange('B1').getValue()) {
    const s = defaultSettings();
    s.passcode = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    s.siteUrl = '';
    set.getRange('A1:B3').setValues([['settings', JSON.stringify(s)], ['counters', '{}'], ['note', 'Managed by the app. Change settings from Admin > Settings, not here.']]);
    console.log('Team passcode for the dashboard: ' + s.passcode + '  (change it in Admin > Settings)');
  }
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'hourly').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
  console.log('Setup finished.');
}
/* Run from the editor after the site has an address, so emails can link to the tracking page. */
function setSiteUrl(url) {
  const D = db(), s = D.settings();
  s.siteUrl = String(url || '').replace(/#.*$/, '');
  D.saveSettings(s);
}

/* ---------- Google Sheets + Drive storage ---------- */
function sheetDB() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = (n) => ss.getSheetByName(n);
  const cell = (a1) => sh(SHEET.set).getRange(a1);
  const rowOf = (r) => [r.ref, r.cat, r.sub, r.status, r.priority, new Date(r.submittedAt), r.dateNeeded, r.requester.name, r.requester.dept, r.requester.email,
    r.assignee ? userName(r.assignee) : '', new Date(), JSON.stringify(r)];
  const findRow = (ref) => {
    const hit = sh(SHEET.req).getRange('A:A').createTextFinder(ref).matchEntireCell(true).findNext();
    return hit ? hit.getRow() : 0;
  };
  const folder = () => DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  return {
    settings() { const v = cell('B1').getValue(); return v ? JSON.parse(v) : null; },
    saveSettings(s) { cell('B1').setValue(JSON.stringify(s)); },
    counters() { return JSON.parse(cell('B2').getValue() || '{}'); },
    saveCounters(c) { cell('B2').setValue(JSON.stringify(c)); },
    all() {
      const s = sh(SHEET.req), n = s.getLastRow() - 1;
      if (n < 1) return [];
      return s.getRange(2, REQ_HEAD.length, n, 1).getValues().map((v) => v[0]).filter(Boolean).map((v) => JSON.parse(v));
    },
    get(ref) { const row = ref ? findRow(ref) : 0; return row > 1 ? JSON.parse(sh(SHEET.req).getRange(row, REQ_HEAD.length).getValue()) : null; },
    put(r) {
      r.rev = (r.rev || 0) + 1;
      const s = sh(SHEET.req), row = findRow(r.ref), vals = [rowOf(r)];
      if (vals[0][REQ_HEAD.length - 1].length > 49000) fail('This request holds too much text to save. Shorten the last entry.');
      s.getRange(row > 1 ? row : s.getLastRow() + 1, 1, 1, REQ_HEAD.length).setValues(vals);
    },
    sendMail(to, subject, body) {
      if (/@example\.com$/i.test(to)) return 'Skipped (placeholder address)';
      try { MailApp.sendEmail(to, subject, body, { name: 'Admin-It! Help Desk' }); return 'Sent'; }
      catch (e) { return 'Failed: ' + e.message; }
    },
    logMail(m, result) { sh(SHEET.mail).appendRow([new Date(), m.to, m.subject, m.body, m.ref || '', result]); },
    mails(limit) {
      const s = sh(SHEET.mail), n = s.getLastRow() - 1;
      if (n < 1) return [];
      const take = Math.min(n, limit);
      return s.getRange(n - take + 2, 1, take, MAIL_HEAD.length).getValues().reverse()
        .map((v) => ({ at: new Date(v[0]).toISOString(), to: v[1], subject: v[2], body: v[3], ref: v[4], result: v[5] }));
    },
    saveFile(name, type, b64) { return folder().createFile(Utilities.newBlob(Utilities.base64Decode(b64), type, name)).getId(); },
    readFile(id) { const b = DriveApp.getFileById(id).getBlob(); return { name: b.getName(), type: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) }; },
  };
}

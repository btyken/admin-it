/* Admin-It storage. Two modes:
   - API mode (API_URL set in config.js): Google Sheets backend through the
     Apps Script web app. Drive holds the attachments, emails are really sent.
   - Local mode (API_URL empty): everything stays in this browser, with sample
     data. Used for demos and offline review. */

const API = (typeof API_URL === 'string' && API_URL !== 'local' && API_URL) || '';
const LS_KEY = 'adminit.v1';

/* ---------- API mode ---------- */
let snap = {};        // ref -> JSON last known to the server
let lastPull = 0;
let saveChain = Promise.resolve();

async function api(action, data) {
  let res;
  try { res = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ action }, data || {})) }); }
  catch (e) { throw new Error('Cannot reach the help desk server. Check your connection and try again.'); }
  let j;
  try { j = await res.json(); } catch (e) { throw new Error('The help desk server gave an unexpected reply. Try again.'); }
  if (j.error) throw new Error(j.error);
  return j;
}
const cred = () => ({ user: sessionStorage.getItem('adminit.me'), pass: sessionStorage.getItem('adminit.pass') });
function signOutLocal() { sessionStorage.removeItem('adminit.me'); sessionStorage.removeItem('adminit.pass'); }
function upsert(r) {
  const i = S.requests.findIndex((x) => x.ref === r.ref);
  if (i < 0) S.requests.push(r); else S.requests[i] = r;
  snap[r.ref] = JSON.stringify(r);
  return r;
}
async function pullState() {
  const j = await api('state', cred());
  S.settings = j.settings; S.requests = []; snap = {};
  j.requests.forEach(upsert);
  S.outbox = j.outbox; lastPull = Date.now();
}
async function boot() {
  if (!API) return load();
  const j = await api('config');
  S = { settings: j.settings, requests: [], outbox: [], counters: {} };
  if (cred().user) { try { await pullState(); } catch (e) { signOutLocal(); } }
}
/* Sends every request that changed since the server last saw it, one at a time. */
async function pushDirty() {
  const mails = MAILQ.splice(0);
  for (const r of S.requests.slice()) {
    const now = JSON.stringify(r);
    if (snap[r.ref] === now) continue;
    snap[r.ref] = now;
    try {
      const j = await api('put', Object.assign(cred(), { request: r, mails: mails.filter((m) => m.ref === r.ref) }));
      if (j.conflict) { upsert(j.request); toast('Someone else updated ' + r.ref + ' first. Your change was not saved.'); render(); }
      else { r.rev = j.request.rev; snap[r.ref] = JSON.stringify(r); }
    } catch (e) {
      toast('Not saved: ' + e.message);
      try { await pullState(); } catch (e2) { /* keep what is on screen */ }
      render();
    }
  }
}

/* ---------- both modes ---------- */
function save() {
  if (API) { saveChain = saveChain.then(pushDirty); return; }
  MAILQ.length = 0;
  localStorage.setItem(LS_KEY, JSON.stringify(S));
}

/* ---------- local mode ---------- */
function load() {
  try { S = JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { S = null; }
  if (!S || !S.settings) { S = { settings: defaultSettings(), requests: [], outbox: [], counters: {} }; seed(); save(); }
  if (housekeeping()) save();
}
function resetDemo() { localStorage.removeItem(LS_KEY); filesClear(); load(); }

/* ---------- attachment files (IndexedDB) ---------- */
let dbP = null;
function db() {
  if (!dbP) dbP = new Promise((res, rej) => {
    const q = indexedDB.open('adminit-files', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('files');
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return dbP;
}
async function filePut(id, blob) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction('files', 'readwrite'); t.objectStore('files').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
async function fileGet(id) {
  const d = await db();
  return new Promise((res, rej) => { const q = d.transaction('files').objectStore('files').get(id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function filesClear() { try { const d = await db(); d.transaction('files', 'readwrite').objectStore('files').clear(); } catch (e) { /* nothing stored yet */ } }


/* ---------- sample data ---------- */
function seed() {
  const ago = (days, hours) => new Date(Date.now() - days * DAY - (hours || 0) * HOUR);
  const ahead = (days, h) => { const d = new Date(Date.now() + days * DAY); d.setHours(h || 9, 0, 0, 0); return d; };
  const iso = (d) => d.toISOString();
  const dstr = (d) => d.toISOString().slice(0, 10);
  const who = [
    ['Sample Employee 1', 'E-1001', 'Marketing'], ['Sample Employee 2', 'E-1002', 'Finance & Accounting'],
    ['Sample Employee 3', 'E-1003', 'Operations'], ['Sample Employee 4', 'E-1004', 'Human Resources'],
    ['Sample Employee 5', 'E-1005', 'Creatives'], ['Sample Employee 6', 'E-1006', 'Sales'],
  ];
  const make = (code, sub, w, daysAgo, o) => {
    const at = ago(daysAgo, 2);
    const r = {
      ref: nextRef(code, at), cat: code, sub, status: 'For Approval', priority: o.priority || 'Normal', urgentReason: o.urgentReason || '',
      submittedAt: iso(at), dateNeeded: o.dateNeeded || dstr(ahead(3)), description: o.desc,
      requester: { name: who[w][0], empId: who[w][1], dept: who[w][2], email: 'employee' + (w + 1) + '@example.com' },
      fields: o.fields || {}, items: o.items || [],
      attachments: [{ id: uid(), name: 'dept-head-approval.png', type: 'image/png', size: 184000, kind: 'proof', sample: true }],
      approvals: [], assignee: null, admin: o.admin || {}, custody: o.custody || [], audit: [], infoRequests: [], rating: null,
    };
    r.audit.push({ at: iso(at), by: r.requester.name, action: 'Submitted', detail: '' });
    r.audit.push({ at: iso(at), by: 'System', action: 'Routed for approval', detail: STEPS[route(r)[0]].label });
    const stage = o.stage || 'For Approval';
    let t = at.getTime();
    const step = (by, action, detail, gapH) => { t = Math.min(t + (gapH || 3) * HOUR, Date.now() - 60000); r.audit.push({ at: new Date(t).toISOString(), by, action, detail: detail || '' }); return new Date(t).toISOString(); };
    if (stage === 'Rejected') {
      r.status = 'Rejected'; r.rejectReason = o.rejectReason; step('Admin Staff A (sample)', 'Rejected', o.rejectReason);
    } else if (stage === 'Cancelled') {
      r.status = 'Cancelled'; step(r.requester.name, 'Cancelled', 'Cancelled by the requester');
    } else if (stage !== 'For Approval') {
      const reviewers = { dh: 'Admin Staff A (sample)', mgmt: 'Finance Reviewer (sample)', proc: 'Admin Staff B (sample)' };
      const done = o.steps == null ? route(r).length : o.steps;
      route(r).slice(0, done).forEach((s) => { const a = step(reviewers[s], 'Approval step cleared', STEPS[s].label, 2); r.approvals.push({ step: s, by: reviewers[s], at: a, remarks: '' }); });
      if (done === route(r).length) {
        r.status = 'Approved'; r.approvedAt = step('System', 'Approved', 'All approval steps cleared', 0.1);
        r.assignee = o.assignee || 'u1'; step('Admin Head (sample)', 'Assigned', userName(r.assignee), 1);
        if (['In Progress', 'On Hold', 'Completed', 'Closed'].includes(stage)) { r.status = 'In Progress'; r.startedAt = step(userName(r.assignee), 'Work started', '', 4); }
        if (stage === 'On Hold') { r.status = 'On Hold'; r.holdReason = o.holdReason; step(userName(r.assignee), 'Put on hold', o.holdReason, 5); }
        if (['Completed', 'Closed'].includes(stage)) { r.status = 'Completed'; r.completedAt = step(userName(r.assignee), 'Completed', '', o.workH || 20); }
        if (stage === 'Closed') { r.status = 'Closed'; r.closedAt = step(r.requester.name, 'Closed', 'Confirmed by the requester', 3); r.rating = { stars: o.stars || 5, comment: o.comment || '', at: r.closedAt }; }
      }
    }
    S.requests.push(r);
    return r;
  };

  make('PR', 'Office Supplies', 0, 9, { stage: 'Closed', desc: 'Monthly supplies for the Marketing team.', stars: 5, comment: 'Complete and on time.', workH: 60,
    items: [{ desc: 'Bond paper, A4, 80gsm', qty: 10, unit: 'ream', cost: 245 }, { desc: 'Ballpen, black', qty: 24, unit: 'pc', cost: 12 }],
    fields: { supplier: '', delivery: 'Taguig office, 2nd floor' }, admin: { poNumber: 'PO-SAMPLE-014', supplier: 'Sample Supplier', dateOrdered: dstr(ago(7)), dateReceived: dstr(ago(6)) } });
  make('PR', 'Office Equipment', 1, 2, { stage: 'Mid', steps: 1, desc: 'Replacement monitor for the accounting workstation.',
    items: [{ desc: '24-inch monitor', qty: 1, unit: 'unit', cost: 8500 }], fields: { supplier: 'Sample Computer Store', delivery: 'Taguig office, Finance room' } });
  make('PR', 'Furniture & Fixtures', 3, 1, { desc: 'Two ergonomic chairs for new hires starting next week.', priority: 'Urgent', urgentReason: 'New hires start on Monday.',
    items: [{ desc: 'Ergonomic office chair', qty: 2, unit: 'pc', cost: 6200 }], fields: { supplier: '', delivery: 'Imus office' } });
  make('PR', 'IT & Communication Accessories', 4, 14, { stage: 'Rejected', rejectReason: 'The attached screenshot does not show the Department Head. Please resubmit with both names visible.', desc: 'HDMI cables and adapters for the studio.',
    items: [{ desc: 'HDMI cable, 3m', qty: 4, unit: 'pc', cost: 350 }], fields: { supplier: '', delivery: 'Taguig office, Studio' } });
  make('RR', 'Air Conditioning & Ventilation', 2, 8, { stage: 'In Progress', desc: 'The AC in the Operations room is dripping water and not cooling.', assignee: 'u2',
    fields: { location: 'Taguig office, 3rd floor, Operations room', asset: 'Split-type AC, unit 2', started: 'Monday morning', hazard: 'No', schedule: 'Weekdays after 3 PM', contact: 'Sample Employee 3' }, admin: { technician: 'Sample Aircon Services' } });
  make('RR', 'Electrical Systems', 5, 1, { stage: 'Approved', priority: 'Urgent', urgentReason: 'The outlet sparks when used. Safety hazard.', desc: 'Wall outlet near the Sales pantry sparks when anything is plugged in.',
    fields: { location: 'Taguig office, 2nd floor, pantry', asset: 'Wall outlet beside the fridge', started: 'Today', hazard: 'Yes', schedule: 'Any time', contact: 'Sample Employee 6' } });
  make('RR', 'Office Equipment', 3, 12, { stage: 'Closed', stars: 4, comment: 'Fixed, took a bit longer than expected.', workH: 70, desc: 'HR printer shows a paper jam error even when empty.',
    fields: { location: 'Taguig office, HR room', asset: 'Laser printer (sample tag P-07)', started: 'Last week', hazard: 'No', schedule: '', contact: 'Sample Employee 4' }, admin: { technician: 'Sample Printer Repair', findings: 'Worn pick-up roller', materials: 'Pick-up roller', cost: 1200, dateCompleted: dstr(ago(8)) } });
  const local = (d) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16); };
  const tripL = (dOff, hFrom, hTo) => ({ departAt: local(ahead(dOff, hFrom)), returnAt: local(ahead(dOff, hTo)) });
  make('VTR', 'Government & Agency Transactions', 1, 2, { stage: 'Approved', desc: 'Filing at the BIR district office.',
    fields: Object.assign({ route: 'Taguig office to BIR district office and back', paxCount: 2, paxNames: 'Sample Employee 2, Liaison Officer', pickup: 'Taguig office lobby', cargo: 'Document envelope' }, tripL(2, 9, 13)),
    admin: { vehicle: 'XYZ 5678', driver: 'Driver 1 (sample)', tripTicket: 'TT-SAMPLE-031' } });
  make('VTR', 'Inter-Office Transportation', 4, 1, { desc: 'Bringing shoot equipment to the Imus office.',
    fields: Object.assign({ route: 'Taguig office to Imus office and back', paxCount: 3, paxNames: 'Sample Employee 5 and two crew', pickup: 'Taguig office loading area', cargo: 'Lights, tripods, backdrop' }, tripL(3, 8, 17)) });
  make('VTR', 'Supplier & Procurement Trip', 0, 6, { stage: 'Closed', stars: 5, workH: 30, desc: 'Canvassing packaging suppliers.',
    fields: Object.assign({ route: 'Taguig office to supplier showroom and back', paxCount: 2, paxNames: 'Sample Employee 1, Sample Employee 6', pickup: 'Taguig office lobby', cargo: '' }, tripL(-4, 10, 15)),
    admin: { vehicle: 'ABC 1234', driver: 'Driver 2 (sample)', tripTicket: 'TT-SAMPLE-029', odoStart: 45210, odoEnd: 45262, fuel: 6 } });
  make('DTR', 'Document Transmittal', 1, 3, { stage: 'In Progress', desc: 'Signed vouchers going to the Imus office.', assignee: 'u2',
    fields: { docTitle: 'Signed payment vouchers', docType: 'Vouchers', copies: '1 set, 14 pages', classification: 'Confidential', senderName: 'Sample Employee 2', senderOffice: 'Finance, Taguig', recipName: 'Imus Admin', recipOffice: 'Imus office', mode: 'Hand-carry', ack: 'Yes' },
    admin: { courier: 'Company messenger', dateSent: dstr(ago(1)) },
    custody: [{ at: iso(ago(2)), who: 'Admin Staff B (sample)', where: 'Admin desk, Taguig', note: 'Received sealed envelope from Finance' }, { at: iso(ago(1)), who: 'Company messenger', where: 'In transit to Imus', note: 'Picked up for hand-carry' }] });
  make('DTR', 'Document Scanning & Digitization', 3, 0, { desc: 'Scan signed 201 file updates for five employees.', dateNeeded: dstr(ahead(1)),
    fields: { docTitle: '201 file updates', docType: 'HR records', copies: '5 sets', classification: 'Confidential', senderName: 'Sample Employee 4', senderOffice: 'HR', recipName: 'Sample Employee 4', recipOffice: 'HR', mode: 'Email', ack: 'No' } });
  make('HUSR', 'General Office Cleaning', 5, 4, { stage: 'Completed', workH: 6, desc: 'Deep clean of the Sales meeting room before a client visit.',
    fields: { location: 'Taguig office', area: '2nd floor, Sales meeting room', preferredAt: local(ago(3)), frequency: 'One-time', instructions: 'Please wipe the glass wall.' }, admin: { personnel: 'Utility staff (sample)', remarks: 'Done before 8 AM' } });
  make('HUSR', 'Garbage Collection & Disposal', 2, 0, { desc: 'Old cartons stacked beside the stock room need hauling.', priority: 'Urgent', urgentReason: 'Cartons block the fire exit path.',
    fields: { location: 'Taguig office', area: 'Ground floor, stock room corridor', preferredAt: local(ahead(0, 15)), frequency: 'One-time', instructions: '' } });
  make('GASR', 'Event & Activity Preparation', 3, 5, { stage: 'On Hold', holdReason: 'Waiting for the final headcount from HR.', desc: 'Setup for the monthly fellowship.',
    fields: { neededAt: '15:00', eventName: 'Monthly fellowship', eventAt: local(ahead(4, 16)), venue: 'Taguig office, main hall', attendees: 60, setup: '60 chairs, 4 tables, sound system with 2 microphones, projector' } });
  make('GASR', 'CCTV Review', 2, 3, { stage: 'Closed', stars: 5, workH: 10, desc: 'Check who received a delivery left at the lobby.',
    fields: { cctvFrom: local(ago(5)), cctvTo: local(ago(5, -2)), cctvCamera: 'Lobby camera', cctvReason: 'A delivered parcel is unaccounted for.' }, admin: { actionTaken: 'Footage reviewed with the requester. Parcel was received by the guard and logged.', dateCompleted: dstr(ago(2)) } });
  make('GASR', 'Liaison Officer Assistance', 1, 20, { stage: 'Cancelled', desc: 'Pick up a certificate from city hall.', fields: {} });

  S.requests.forEach((r) => {
    notifyRequester(r, 'Request received', 'Your ' + cat(r.cat).name + ' was received. Track it with reference number ' + r.ref + '.');
  });
  S.outbox.sort((a, b) => (a.at < b.at ? 1 : -1));
}

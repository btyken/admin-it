/* Admin-It rules shared by the browser and the Apps Script backend:
   lookups, reference numbers, SLA, audit trail, approvals, vehicle bookings,
   timed rules. No storage and no browser or Google calls in this file. */

let S = null;      // { settings, requests, outbox, counters }
let MAILQ = [];    // notifications raised since the last flush

const DAY = 86400000, HOUR = 3600000;
const uid = () => Math.random().toString(36).slice(2, 10);
const nowISO = () => new Date().toISOString();
const visibleFields = (code, sub) => REQ_FIELDS[code].filter((f) => !f.showIf || f.showIf(sub));

/* ---------- lookups ---------- */
const cat = (code) => S.settings.cats[code];
const findReq = (ref) => S.requests.find((r) => r.ref === String(ref || '').trim().toUpperCase());
const userById = (id) => S.settings.users.find((u) => u.id === id);
const userName = (id) => (userById(id) || {}).name || 'Unassigned';

function nextRef(code, date) {
  const key = code + '-' + date.getFullYear(); // sequence restarts each year
  S.counters[key] = (S.counters[key] || 0) + 1;
  return key + '-' + String(S.counters[key]).padStart(4, '0');
}

/* ---------- SLA ---------- */
function addWorkingDays(from, n) {
  const d = new Date(from);
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) n--; }
  d.setHours(23, 59, 0, 0); // due by the end of that day
  return d;
}
function dueAt(r) {
  const rule = S.settings.sla[r.cat][r.priority === 'Urgent' ? 'urgent' : 'normal'];
  const start = new Date(r.submittedAt);
  if (rule.u === 'h') return new Date(start.getTime() + rule.n * HOUR);
  if (rule.u === 'bt') { const dep = r.fields.departAt ? new Date(r.fields.departAt) : start; return new Date(dep.getTime() - rule.n * DAY); }
  return addWorkingDays(start, rule.n);
}
function slaText(code, kind) {
  const x = S.settings.sla[code][kind];
  if (x.u === 'bt') return 'Confirmed ' + x.n + ' day' + (x.n === 1 ? '' : 's') + ' before trip';
  if (x.u === 'h') return x.n + ' hours';
  if (x.n === 0) return 'Same day';
  return x.n + ' working day' + (x.n === 1 ? '' : 's');
}
const isOpen = (r) => OPEN_STATUSES.includes(r.status);
const isOverdue = (r) => isOpen(r) && Date.now() > dueAt(r).getTime();

/* ---------- audit trail + notifications ---------- */
function audit(r, by, action, detail) { r.audit.push({ at: nowISO(), by, action, detail: detail || '' }); }

/* Prototype: nothing is really sent. Each email is logged in the Email log. */
function notify(to, subject, body, ref) {
  if (!to) return;
  const m = { at: nowISO(), to, subject, body, ref };
  S.outbox.unshift(m); MAILQ.push(m);
  if (S.outbox.length > 300) S.outbox.length = 300;
}
function notifyRequester(r, subject, body) { notify(r.requester.email, '[' + r.ref + '] ' + subject, body, r.ref); }
function notifyRole(role, r, subject, body) {
  S.settings.users.filter((u) => u.role === role).forEach((u) => notify(u.email, '[' + r.ref + '] ' + subject, body, r.ref));
}

/* ---------- approvals ---------- */
const route = (r) => S.settings.routes[r.cat] || ['dh'];
const nextStep = (r) => (r.status === 'For Approval' ? route(r)[r.approvals.length] || null : null);

/* ---------- vehicle bookings ---------- */
const tripLive = (r) => r.cat === 'VTR' && !['Rejected', 'Cancelled'].includes(r.status) && r.fields.departAt && r.fields.returnAt;
function overlaps(aStart, aEnd, bStart, bEnd) { return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd); }
/* Returns the request that already holds this vehicle or driver in the same window. */
function bookingClash(r, field, value) {
  if (!value) return null;
  return S.requests.find((o) => o.ref !== r.ref && tripLive(o) && o.admin[field] === value &&
    overlaps(r.fields.departAt, r.fields.returnAt, o.fields.departAt, o.fields.returnAt)) || null;
}
function freeVehicles(departAt, returnAt) {
  return S.settings.vehicles.filter(([plate]) => !S.requests.some((o) => tripLive(o) && o.admin.vehicle === plate &&
    overlaps(departAt, returnAt, o.fields.departAt, o.fields.returnAt)));
}

/* ---------- timed rules, run on every load ---------- */
function housekeeping() {
  const now = Date.now();
  let changed = false;
  S.requests.forEach((r) => {
    if (r.status === 'Completed' && now - new Date(r.completedAt).getTime() > S.settings.autoCloseDays * DAY) {
      r.status = 'Closed'; r.closedAt = nowISO();
      audit(r, 'System', 'Closed', 'No response from the requester after ' + S.settings.autoCloseDays + ' days');
      changed = true;
    }
    if (r.status === 'For Approval' && !r.reminded && now - new Date(r.submittedAt).getTime() > S.settings.reminderHours * HOUR) {
      r.reminded = true; changed = true;
      const step = STEPS[nextStep(r)];
      (step ? step.roles.slice(0, 1) : ['processor']).forEach((role) => notifyRole(role, r, 'Reminder: waiting for approval action', r.ref + ' has been waiting for "' + (step ? step.label : 'approval') + '" for more than ' + S.settings.reminderHours + ' hours.'));
    }
    if (isOverdue(r) && !r.overdueNotified) {
      r.overdueNotified = true; changed = true;
      notifyRole('supervisor', r, 'Overdue', r.ref + ' (' + cat(r.cat).name + ') is past its target turnaround.');
    }
  });
  return changed;
}


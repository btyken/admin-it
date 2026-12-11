/* Admin-It screens. Plain JS, hash routes, no build step. */

const $ = (s, el) => (el || document).querySelector(s);
const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
const h = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app'), dlg = $('#dlg');

const fmtDT = (v) => (v ? new Date(v).toLocaleString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const fmtD = (v) => (v ? new Date(v.length === 10 ? v + 'T00:00' : v).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const peso = (n) => 'PHP ' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pill = (s) => '<span class="pill pill--' + s.replace(/\s/g, '') + '">' + h(s) + '</span>';
const prTotal = (r) => (r.items || []).reduce((t, i) => t + (Number(i.qty) || 0) * (Number(i.cost) || 0), 0);
const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

let me = null;      // signed-in dashboard user
let draft = null;   // request form in progress
let flt = { q: '', cat: '', status: 'open', priority: '', assignee: '' };

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); }
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

/* Reads every named input under root into a plain object. */
function collect(root) {
  const o = {};
  $$('input[name],select[name],textarea[name]', root).forEach((el) => {
    if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; else if (!(el.name in o)) o[el.name] = ''; }
    else if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type !== 'file') o[el.name] = el.value.trim();
  });
  return o;
}

/* ---------- shared pieces ---------- */
function field(def, val, err, ns) {
  const name = ns + '.' + def.key, id = 'f_' + name.replace(/\W/g, '_');
  const req = def.required ? ' class="req"' : '';
  let lab = '<label for="' + id + '"' + req + '>' + h(def.label) + '</label>', c;
  const opts = (list) => '<option value="">Select…</option>' + list.map((o) => '<option' + (o === val ? ' selected' : '') + '>' + h(o) + '</option>').join('');
  if (def.type === 'textarea') c = '<textarea id="' + id + '" name="' + name + '">' + h(val) + '</textarea>';
  else if (def.type === 'select') c = '<select id="' + id + '" name="' + name + '">' + opts(def.options) + '</select>';
  else if (def.type === 'vehicle') c = '<select id="' + id + '" name="' + name + '"><option value="">Not assigned</option>' + S.settings.vehicles.map(([p, d]) => '<option value="' + h(p) + '"' + (p === val ? ' selected' : '') + '>' + h(p + ' · ' + d) + '</option>').join('') + '</select>';
  else if (def.type === 'driver') c = '<select id="' + id + '" name="' + name + '"><option value="">Not assigned</option>' + S.settings.drivers.map((d) => '<option' + (d === val ? ' selected' : '') + '>' + h(d) + '</option>').join('') + '</select>';
  else if (def.type === 'yesno') {
    lab = '<span class="lbl' + (def.required ? ' req' : '') + '" id="' + id + '">' + h(def.label) + '</span>';
    c = '<div class="seg" role="radiogroup" aria-labelledby="' + id + '">' + ['Yes', 'No'].map((o) => '<label><input type="radio" name="' + name + '" value="' + o + '"' + (val === o ? ' checked' : '') + '><span>' + o + '</span></label>').join('') + '</div>';
  } else {
    const t = { datetime: 'datetime-local', date: 'date', time: 'time', number: 'number', email: 'email' }[def.type] || 'text';
    c = '<input id="' + id + '" name="' + name + '" type="' + t + '"' + (t === 'number' ? ' min="0" step="any"' : '') + ' value="' + h(val) + '">';
  }
  return '<div class="field' + (def.type === 'textarea' ? ' full' : '') + (err ? ' bad' : '') + '">' + lab + c +
    (def.hint ? '<p class="hint">' + h(def.hint) + '</p>' : '') + (err ? '<p class="err">' + h(err) + '</p>' : '') + '</div>';
}
const showVal = (def, v) => (v === '' || v == null ? '' : def.type === 'datetime' ? fmtDT(v) : def.type === 'date' ? fmtD(v) : String(v));

function fileList(atts) {
  if (!atts.length) return '<p class="mute small">None.</p>';
  return '<ul class="files">' + atts.map((a) => '<li><span>' + h(a.name) + ' <span class="mute">(' + fmtSize(a.size) + ')</span></span><button class="btn btn--ghost btn--sm no-print" data-act="file" data-id="' + a.id + '"' + (a.sample ? ' data-sample="1"' : '') + '>Open</button></li>').join('') + '</ul>';
}

function guideTable() {
  return '<div class="tablewrap"><table><thead><tr><th>Situation</th><th>Correct category</th></tr></thead><tbody>' +
    GUIDE.map(([s, c, n]) => '<tr><td>' + h(s) + '</td><td><a href="#/new/' + c + '"><b>' + c + '</b></a> ' + h(cat(c).name) + (n ? ' <span class="mute">(' + h(n) + ')</span>' : '') + '</td></tr>').join('') +
    '</tbody></table></div>';
}

function flowBar(r) {
  if (r.status === 'Rejected' || r.status === 'Cancelled') {
    return '<ol class="flow"><li class="done">Submitted</li><li class="stop">' + r.status + '</li></ol>';
  }
  const steps = STATUS_FLOW.filter((s) => s !== 'On Hold' || r.status === 'On Hold');
  const at = steps.indexOf(r.status);
  return '<ol class="flow">' + steps.map((s, i) => '<li class="' + (i < at ? 'done' : i === at ? 'now' : '') + '"' + (i === at ? ' aria-current="step"' : '') + '>' + s + '</li>').join('') + '</ol>';
}

/* Request content, used on the tracking page and the admin detail page. */
function detailCards(r, forAdmin) {
  const L = COMMON_LABELS[r.cat];
  const rows = [['Category', r.cat + ' · ' + cat(r.cat).name], ['Subcategory', r.sub], ['Priority', r.priority + (r.urgentReason ? ' (' + r.urgentReason + ')' : '')]];
  if (L.date) rows.push([L.date, fmtD(r.dateNeeded)]);
  rows.push([L.desc, r.description]);
  visibleFields(r.cat, r.sub).forEach((f) => { const v = showVal(f, r.fields[f.key]); if (v) rows.push([f.label, v]); });
  let items = '';
  if (r.cat === 'PR' && r.items.length) {
    items = '<div class="tablewrap" style="margin-top:14px"><table><thead><tr><th>Item</th><th class="num">Qty</th><th>Unit</th><th class="num">Est. unit cost</th><th class="num">Total</th></tr></thead><tbody>' +
      r.items.map((i) => '<tr><td>' + h(i.desc) + '</td><td class="num">' + h(i.qty) + '</td><td>' + h(i.unit) + '</td><td class="num">' + peso(i.cost) + '</td><td class="num">' + peso(i.qty * i.cost) + '</td></tr>').join('') +
      '<tr><td colspan="4" class="num"><b>Estimated total</b></td><td class="num"><b>' + peso(prTotal(r)) + '</b></td></tr></tbody></table></div>';
  }
  const kv = (list) => '<dl class="kv">' + list.map(([k, v]) => '<dt>' + h(k) + '</dt><dd>' + h(v) + '</dd>').join('') + '</dl>';
  const q = r.requester;
  const proof = r.attachments.filter((a) => a.kind === 'proof'), sup = r.attachments.filter((a) => a.kind === 'support'), adm = r.attachments.filter((a) => a.kind === 'admin');
  return '<div class="card stack"><h3>Request details</h3>' + kv(rows) + items + '</div>' +
    '<div class="card stack"><h3>Requester</h3>' + kv([['Name', q.name], ['Employee ID', q.empId], ['Department or unit', q.dept], ['Email', q.email], ['Submitted', fmtDT(r.submittedAt)]]) + '</div>' +
    '<div class="card stack"><h3>Attachments</h3><div><p class="lbl">Proof of Department Head approval</p>' + fileList(proof) + '</div>' +
    '<div><p class="lbl">Supporting files</p>' + fileList(sup) + '</div>' +
    (adm.length || forAdmin ? '<div><p class="lbl">Added by Admin (proof of delivery, receipts)</p>' + fileList(adm) + '</div>' : '') + '</div>';
}

function custodyCard(r, forAdmin) {
  if (r.cat !== 'DTR') return '';
  return '<div class="card stack"><div class="row spread"><h3>Chain of custody</h3>' + (forAdmin ? '<button class="btn btn--ghost btn--sm no-print" data-act="custody">Add entry</button>' : '') + '</div>' +
    (r.custody.length ? '<ul class="timeline">' + r.custody.map((c) => '<li><b>' + h(c.who) + '</b> · ' + h(c.where) + '<br><span class="mute small">' + fmtDT(c.at) + (c.note ? ' · ' + h(c.note) : '') + '</span></li>').join('') + '</ul>' : '<p class="mute small">No custody entries yet.</p>') + '</div>';
}

function trail(r) {
  return '<ul class="timeline">' + r.audit.slice().reverse().map((a) => '<li><b>' + h(a.action) + '</b>' + (a.detail ? ': ' + h(a.detail) : '') + '<br><span class="mute small">' + fmtDT(a.at) + ' · ' + h(a.by) + '</span></li>').join('') + '</ul>';
}

/* ---------- header ---------- */
function header(route) {
  const inAdmin = route === 'admin';
  const link = (href, label, key) => '<a href="' + href + '"' + (route === key ? ' aria-current="page"' : '') + '>' + label + '</a>';
  $('#hdr').innerHTML = '<div class="hdr__bar"><a class="brand" href="#/"><img src="assets/Spartan_logo.svg" alt=""><span><b>Admin-It!</b><small>Spartan BTY Inc.</small></span></a><nav class="nav" aria-label="Main">' +
    (inAdmin && me
      ? link('#/', 'Employee site', '') + '<button class="btn btn--ghost btn--sm" data-act="signout">Sign out</button>'
      : link('#/new', 'New request', 'new') + link('#/track', 'Track a request', 'track') + link('#/guide', 'Which category?', 'guide') + link('#/admin', 'Admin', 'admin')) +
    '</nav></div>';
}

/* ---------- employee: home ---------- */
function vHome() {
  app.innerHTML = '<div class="wrap stack-l">' +
    '<section class="hero"><p class="eyebrow" style="color:#BDBDBD">Office Administration Department</p><h1>ADMIN-IT!</h1><p class="hero__tag">Submit It. Admin It. Done.</p>' +
    '<p class="hero__sub">One place for every admin request: purchases, repairs, vehicle trips, documents, housekeeping, and general admin services. No login needed. You get a reference number and can follow your request until it is done.</p>' +
    '<div class="hero__cta row"><a class="btn btn--light" href="#/new">Submit a request</a>' +
    '<form class="row" data-form="track" style="flex:1;min-width:260px;max-width:420px"><input name="ref" aria-label="Reference number" placeholder="Reference number, e.g. PR-2026-0001" style="flex:1"><button class="btn btn--ghost" style="color:#fff;border-color:#595959">Track</button></form></div></section>' +
    '<section class="stack"><p class="eyebrow">Step 1</p><h2>What do you need?</h2><div class="grid grid--3">' +
    CAT_ORDER.map((c) => '<a class="card catcard" href="#/new/' + c + '"><span class="code">' + c + '</span><h3>' + h(cat(c).name) + '</h3><p class="mute small">' + h(cat(c).coverage) + '</p></a>').join('') + '</div></section>' +
    '<section class="grid grid--2"><div class="stack"><h2>Not sure which category?</h2><p class="mute">Some requests look like they belong to two categories. If you still pick the wrong one, Admin can move it for you. You will not need to resubmit.</p>' + guideTable() + '</div>' +
    '<div class="stack"><h2>Before you submit</h2><div class="note"><b>Department Head approval is required.</b> Attach a screenshot of the Messenger conversation or email where your Department Head approves the request. Both your name and the Department Head\'s must be visible. The form cannot be submitted without it.</div>' +
    '<h3>Target turnaround</h3>' + slaTable() + '</div></section></div>';
}
function slaTable() {
  return '<div class="tablewrap"><table><thead><tr><th>Category</th><th>Normal</th><th>Urgent</th></tr></thead><tbody>' +
    CAT_ORDER.map((c) => '<tr><td><b>' + c + '</b></td><td>' + slaText(c, 'normal') + '</td><td>' + slaText(c, 'urgent') + '</td></tr>').join('') + '</tbody></table></div>';
}
function vGuide() {
  app.innerHTML = '<div class="wrap narrow section stack-l"><div class="stack"><p class="eyebrow">Routing guide</p><h1>Which category is it?</h1><p class="mute">Pick by what you need done, not by the object involved.</p>' + guideTable() + '</div>' +
    '<div class="note">DTR covers document handling and movement. If someone has to go to an agency to process a transaction, use <b>GASR, Liaison Officer Assistance</b>, or <b>VTR</b> if a company vehicle is needed.</div>' +
    '<div class="stack"><h2>All categories</h2>' + CAT_ORDER.map((c) => '<details class="card"><summary><span class="code">' + c + '</span> <b>' + h(cat(c).name) + '</b></summary><div class="tablewrap" style="margin-top:14px"><table><thead><tr><th>Subcategory</th><th>Coverage / examples</th></tr></thead><tbody>' +
      cat(c).subs.map(([n, d]) => '<tr><td><b>' + h(n) + '</b></td><td>' + h(d) + '</td></tr>').join('') + '</tbody></table></div><p style="margin-top:14px"><a class="btn btn--sm" href="#/new/' + c + '">Start a ' + c + '</a></p></details>').join('') + '</div></div>';
}

/* ---------- employee: request form ---------- */
function newDraft() { return { cat: '', sub: '', v: { 'c.priority': 'Normal' }, items: [{ desc: '', qty: '', unit: '', cost: '' }], proof: [], support: [], errors: {} }; }
function saveDraft() {
  if (!draft || !$('#reqForm')) return;
  const v = collect($('#reqForm'));
  draft.items = $$('#items tbody tr').map((tr) => ({ desc: $('[data-i=desc]', tr).value.trim(), qty: $('[data-i=qty]', tr).value, unit: $('[data-i=unit]', tr).value.trim(), cost: $('[data-i=cost]', tr).value }));
  Object.keys(v).forEach((k) => { if (!k.startsWith('i.')) draft.v[k] = v[k]; });
}
function vNew(code) {
  if (!draft) draft = newDraft();
  if (code && S.settings.cats[code] && draft.cat !== code) { draft.cat = code; draft.sub = ''; draft.errors = {}; }
  const d = draft, e = d.errors, v = d.v, c = d.cat;
  const val = (k) => (v[k] == null ? '' : v[k]);
  let out = '<div class="wrap narrow section"><form id="reqForm" class="stack-l" novalidate><div class="stack"><p class="eyebrow">New request</p><h1>Submit a request</h1><p class="mute">Fields marked <span style="color:var(--red)">*</span> are required.</p></div>';

  out += '<fieldset><legend><span class="stepnum">1</span>Category</legend><div class="grid grid--3">' +
    CAT_ORDER.map((k) => '<button type="button" class="card catcard" data-act="pickcat" data-cat="' + k + '" aria-pressed="' + (c === k) + '"><span class="code">' + k + '</span><b>' + h(cat(k).name) + '</b><span class="mute small">' + h(cat(k).coverage) + '</span></button>').join('') + '</div>' +
    (e.cat ? '<p class="err">' + e.cat + '</p>' : '') +
    '<details style="margin-top:14px"><summary><b>Not sure which category?</b></summary><div style="margin-top:12px">' + guideTable() + '</div></details></fieldset>';

  if (c) {
    const subDesc = (cat(c).subs.find((s) => s[0] === d.sub) || [])[1];
    out += '<fieldset><legend><span class="stepnum">2</span>' + h(cat(c).name) + '</legend><div class="fgrid">' +
      '<div class="field full' + (e.sub ? ' bad' : '') + '"><label for="sub" class="req">Subcategory</label><select id="sub" name="sub"><option value="">Select…</option>' +
      cat(c).subs.map(([n]) => '<option' + (n === d.sub ? ' selected' : '') + '>' + h(n) + '</option>').join('') + '</select>' +
      (subDesc ? '<p class="hint">' + h(subDesc) + '</p>' : '') + (e.sub ? '<p class="err">' + e.sub + '</p>' : '') + '</div>';
    if (c === 'DTR') out += '<div class="note full">DTR is for document handling and movement. If someone must go to an agency to process a transaction, use GASR (Liaison Officer Assistance), or VTR if a company vehicle is needed.</div>';
    out += field({ key: 'description', label: COMMON_LABELS[c].desc, type: 'textarea', required: true }, val('c.description'), e['c.description'], 'c');
    if (c === 'PR') {
      out += '<div class="field full' + (e.items ? ' bad' : '') + '"><span class="lbl req">Items</span><div class="tablewrap" style="border:0"><table class="items" id="items"><thead><tr><th style="min-width:200px">Description or specifications</th><th style="width:80px">Qty</th><th style="width:90px">Unit</th><th style="width:130px">Est. unit cost</th><th style="width:120px" class="num">Total</th><th></th></tr></thead><tbody>' +
        d.items.map((it, i) => '<tr><td><input data-i="desc" name="i.d' + i + '" aria-label="Item description" value="' + h(it.desc) + '"></td><td><input data-i="qty" name="i.q' + i + '" aria-label="Quantity" type="number" min="0" step="any" value="' + h(it.qty) + '"></td><td><input data-i="unit" name="i.u' + i + '" aria-label="Unit" placeholder="pc" value="' + h(it.unit) + '"></td><td><input data-i="cost" name="i.c' + i + '" aria-label="Estimated unit cost" type="number" min="0" step="any" value="' + h(it.cost) + '"></td><td class="num" data-rowtotal style="vertical-align:middle"></td><td>' + (d.items.length > 1 ? '<button type="button" class="link small" data-act="delitem" data-idx="' + i + '">Remove</button>' : '') + '</td></tr>').join('') +
        '</tbody></table></div><div class="row spread" style="margin-top:8px"><button type="button" class="btn btn--ghost btn--sm" data-act="additem">Add item</button><b id="grand"></b></div>' + (e.items ? '<p class="err">' + e.items + '</p>' : '') + '</div>';
    }
    visibleFields(c, d.sub).forEach((f) => { out += field(f, val('x.' + f.key), e['x.' + f.key], 'x'); });
    if (c === 'VTR') out += '<div class="note full" id="vtrAvail" hidden></div>';
    if (COMMON_LABELS[c].date) out += field({ key: 'dateNeeded', label: COMMON_LABELS[c].date, type: 'date', required: true }, val('c.dateNeeded'), e['c.dateNeeded'], 'c');
    out += '<div class="field full"><span class="lbl req" id="prioL">Priority</span><div class="seg" role="radiogroup" aria-labelledby="prioL">' +
      ['Low', 'Normal', 'Urgent'].map((p) => '<label><input type="radio" name="c.priority" value="' + p + '"' + (val('c.priority') === p ? ' checked' : '') + '><span>' + p + '</span></label>').join('') + '</div>' +
      '<p class="hint">Target: ' + slaText(c, 'normal') + ' (normal), ' + slaText(c, 'urgent').toLowerCase() + ' (urgent).</p></div>' +
      '<div id="urgentBox" class="full"' + (val('c.priority') === 'Urgent' ? '' : ' hidden') + '>' + field({ key: 'urgentReason', label: 'Why is it urgent?', type: 'textarea', required: true }, val('c.urgentReason'), e['c.urgentReason'], 'c') + '</div></div></fieldset>';

    out += '<fieldset><legend><span class="stepnum">3</span>About you</legend><div class="fgrid">' +
      field({ key: 'name', label: 'Full name', type: 'text', required: true }, val('q.name'), e['q.name'], 'q') +
      field({ key: 'empId', label: 'Employee ID', type: 'text', required: true }, val('q.empId'), e['q.empId'], 'q') +
      field({ key: 'dept', label: 'Department or unit', type: 'select', options: S.settings.departments, required: true }, val('q.dept'), e['q.dept'], 'q') +
      field({ key: 'email', label: 'Email', type: 'email', required: true, hint: 'Updates about this request go here.' }, val('q.email'), e['q.email'], 'q') + '</div></fieldset>';

    const cctv = c === 'GASR' && d.sub === 'CCTV Review';
    out += '<fieldset><legend><span class="stepnum">4</span>Attachments</legend><div class="stack">' +
      '<div class="field' + (e.proof ? ' bad' : '') + '"><span class="lbl req">Proof of Department Head approval</span><div class="drop"><p class="small">A screenshot of the Messenger conversation or email where your Department Head approves this request. <b>Both the Department Head and you must be visible.</b>' + (cctv ? ' A CCTV Review cannot be submitted without it.' : '') + '</p>' +
      '<p style="margin-top:10px"><input type="file" data-files="proof" aria-label="Proof of Department Head approval" accept="image/*,application/pdf" multiple></p><div id="list-proof"></div></div>' + (e.proof ? '<p class="err">' + e.proof + '</p>' : '') + '</div>' +
      '<div class="field"><span class="lbl">Supporting files</span><div class="drop"><p class="small">' + ({ PR: 'Quotations, product photos, memos.', RR: 'A photo of the problem helps the technician.', DTR: 'A copy or photo of the document, if allowed.' }[c] || 'Photos, memos, or other supporting documents.') + '</p>' +
      '<p style="margin-top:10px"><input type="file" data-files="support" aria-label="Supporting files" accept="image/*,application/pdf" multiple></p><div id="list-support"></div></div></div>' +
      '<p class="hint">Images and PDFs only, up to ' + S.settings.maxFileMB + ' MB each.</p></div></fieldset>';

    out += '<div class="stack">' + (Object.keys(e).length ? '<div class="note note--bad" role="alert">Some required details are missing. Please check the fields marked in red.</div>' : '') +
      '<div id="submitErr" class="note note--bad" role="alert" hidden></div><div class="row"><button class="btn" type="submit">Submit request</button><button type="button" class="btn btn--ghost" data-act="cleardraft">Clear form</button></div></div>';
  }
  app.innerHTML = out + '</form></div>';
  paintFiles(); paintTotals(); paintAvail();
  const bad = $('.field.bad'); if (bad) bad.scrollIntoView({ block: 'center' });
}
function paintFiles() {
  ['proof', 'support'].forEach((k) => {
    const el = $('#list-' + k); if (!el) return;
    el.innerHTML = draft[k].length ? '<ul class="files">' + draft[k].map((f, i) => '<li><span>' + h(f.name) + ' <span class="mute">(' + fmtSize(f.size) + ')</span></span><button type="button" class="link small" data-act="delfile" data-kind="' + k + '" data-idx="' + i + '">Remove</button></li>').join('') + '</ul>' : '';
  });
}
function paintTotals() {
  if (!$('#items')) return;
  let g = 0;
  $$('#items tbody tr').forEach((tr) => { const t = (Number($('[data-i=qty]', tr).value) || 0) * (Number($('[data-i=cost]', tr).value) || 0); g += t; $('[data-rowtotal]', tr).textContent = t ? peso(t) : ''; });
  $('#grand').textContent = 'Estimated total: ' + peso(g);
}
function paintAvail() {
  const box = $('#vtrAvail'); if (!box) return;
  const a = ($('[name="x.departAt"]') || {}).value, b = ($('[name="x.returnAt"]') || {}).value;
  if (!a || !b || new Date(b) <= new Date(a)) { box.hidden = true; return; }
  const show = (free, total) => { paintAvailBox(box, free, total); };
  if (API) { api('availability', { departAt: a, returnAt: b }).then((j) => show(j.free, j.total)).catch(() => { box.hidden = true; }); return; }
  show(freeVehicles(a, b).length, S.settings.vehicles.length);
}
function paintAvailBox(box, free, total) {
  box.hidden = false;
  box.className = 'note full ' + (free ? 'note--ok' : 'note--warn');
  box.textContent = free ? free + ' of ' + total + ' company vehicles are free for this time. Admin confirms the vehicle and driver after approval.'
    : 'All company vehicles are already booked for this time. You can still submit, but Admin may ask you to move the trip.';
}
function addFiles(kind, list) {
  const max = S.settings.maxFileMB * 1048576;
  Array.from(list).forEach((f) => {
    if (!(f.type.startsWith('image/') || f.type === 'application/pdf')) return toast(f.name + ' was skipped. Only images and PDFs are accepted.');
    if (f.size > max) return toast(f.name + ' is larger than ' + S.settings.maxFileMB + ' MB.');
    draft[kind].push(f);
  });
  paintFiles();
}
async function submitRequest() {
  saveDraft();
  const d = draft, v = d.v, e = {}, c = d.cat;
  const need = (k, msg) => { if (!v[k]) e[k] = msg || 'Required.'; };
  if (!c) e.cat = 'Choose a category.';
  if (!d.sub) e.sub = 'Choose a subcategory.';
  need('c.description'); need('q.name'); need('q.empId'); need('q.dept');
  if (!/^\S+@\S+\.\S+$/.test(v['q.email'] || '')) e['q.email'] = 'Enter a valid email address.';
  if (COMMON_LABELS[c] && COMMON_LABELS[c].date) need('c.dateNeeded');
  if (v['c.priority'] === 'Urgent') need('c.urgentReason', 'A reason is required for urgent requests.');
  if (c) visibleFields(c, d.sub).forEach((f) => { if (f.required) need('x.' + f.key); });
  if (c === 'HUSR' && v['x.frequency'] === 'Recurring' && !v['x.recurSchedule']) e['x.recurSchedule'] = 'Give the schedule for a recurring request.';
  if (c === 'VTR' && v['x.departAt'] && v['x.returnAt'] && new Date(v['x.returnAt']) <= new Date(v['x.departAt'])) e['x.returnAt'] = 'The return must be after the departure.';
  if (c === 'GASR' && v['x.cctvFrom'] && v['x.cctvTo'] && new Date(v['x.cctvTo']) <= new Date(v['x.cctvFrom'])) e['x.cctvTo'] = 'The end must be after the start.';
  const items = d.items.filter((i) => i.desc || i.qty || i.cost);
  if (c === 'PR' && (!items.length || items.some((i) => !i.desc || !(Number(i.qty) > 0)))) e.items = 'List at least one item. Every item needs a description and a quantity.';
  if (!d.proof.length) e.proof = 'Attach the proof of Department Head approval. The request cannot be submitted without it.';
  d.errors = e;
  if (Object.keys(e).length) return vNew();
  if (API) return submitRemote(d, items);

  const now = new Date();
  const fields = {};
  visibleFields(c, d.sub).forEach((f) => { fields[f.key] = v['x.' + f.key] || ''; });
  const atts = [];
  for (const kind of ['proof', 'support']) for (const f of d[kind]) { const id = uid(); await filePut(id, f); atts.push({ id, name: f.name, type: f.type, size: f.size, kind }); }
  const r = {
    ref: nextRef(c, now), cat: c, sub: d.sub, status: 'Submitted', priority: v['c.priority'] || 'Normal', urgentReason: v['c.priority'] === 'Urgent' ? v['c.urgentReason'] : '',
    submittedAt: now.toISOString(), dateNeeded: c === 'VTR' ? v['x.departAt'].slice(0, 10) : v['c.dateNeeded'], description: v['c.description'],
    requester: { name: v['q.name'], empId: v['q.empId'], dept: v['q.dept'], email: v['q.email'] },
    fields, items: c === 'PR' ? items.map((i) => ({ desc: i.desc, qty: Number(i.qty), unit: i.unit, cost: Number(i.cost) || 0 })) : [],
    attachments: atts, approvals: [], assignee: null, admin: {}, custody: [], audit: [], infoRequests: [], rating: null,
  };
  audit(r, r.requester.name, 'Submitted', atts.length + ' attachment' + (atts.length === 1 ? '' : 's'));
  r.status = 'For Approval';
  audit(r, 'System', 'Routed for approval', STEPS[route(r)[0]].label);
  S.requests.push(r);
  notifyRequester(r, 'Request received', 'Your ' + cat(c).name + ' was received. Track it any time with reference number ' + r.ref + '.');
  notify(S.settings.deskEmail, '[' + r.ref + '] New request waiting for approval check', r.requester.name + ' (' + r.requester.dept + ') submitted a ' + cat(c).name + ': ' + r.sub + '.', r.ref);
  if (r.priority === 'Urgent') notifyRole('supervisor', r, 'Urgent request', 'Marked urgent: ' + r.urgentReason);
  save();
  draft = null;
  go('#/track/' + r.ref + '/new');
}

const toB64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => rej(new Error('Could not read ' + file.name + '.')); fr.readAsDataURL(file); });
function b64Blob(data, type) { const bin = atob(data), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type }); }
async function submitRemote(d, items) {
  const v = d.v, c = d.cat, btn = $('#reqForm button[type=submit]'), box = $('#submitErr');
  btn.disabled = true; btn.textContent = 'Submitting…'; box.hidden = true;
  try {
    const fields = {};
    visibleFields(c, d.sub).forEach((f) => { fields[f.key] = v['x.' + f.key] || ''; });
    const files = [];
    for (const kind of ['proof', 'support']) for (const f of d[kind]) files.push({ name: f.name, type: f.type, kind, data: await toB64(f) });
    const j = await api('submit', { files, request: { cat: c, sub: d.sub, priority: v['c.priority'], urgentReason: v['c.urgentReason'], dateNeeded: v['c.dateNeeded'], description: v['c.description'],
      requester: { name: v['q.name'], empId: v['q.empId'], dept: v['q.dept'], email: v['q.email'] }, fields, items } });
    upsert(j.request); trackAt[j.request.ref] = Date.now();
    draft = null;
    go('#/track/' + j.request.ref + '/new');
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Submit request';
    box.textContent = 'Not submitted: ' + err.message; box.hidden = false;
  }
}

/* ---------- employee: tracking ---------- */
function vTrack(ref, isNew) {
  const r = ref ? findReq(ref) : null;
  let out = '<div class="wrap narrow section stack-l"><div class="stack"><p class="eyebrow">Track a request</p><h1>' + (r ? h(r.ref) : 'Where is my request?') + '</h1>' +
    '<form class="row" data-form="track"><input name="ref" aria-label="Reference number" placeholder="Reference number, e.g. PR-2026-0001" value="' + h(r ? '' : ref || '') + '" style="flex:1;min-width:220px"><button class="btn">Track</button></form>' +
    (ref && !r ? '<div class="note note--bad" role="alert">No request found with reference number <b>' + h(ref) + '</b>. Check the number and try again.</div>' : '') + '</div>';
  if (r) {
    if (isNew) out += '<div class="note note--ok" role="status"><b>Request submitted.</b> Your reference number is <b class="mono">' + h(r.ref) + '</b>. Save it: this is how you track the request. A copy was sent to ' + h(r.requester.email) + '.</div>';
    out += '<div class="card stack"><div class="row spread"><div class="row">' + pill(r.status) + (r.priority === 'Urgent' ? pill('Urgent') : '') + '</div><span class="mute small">' + h(cat(r.cat).name) + ' · ' + h(r.sub) + '</span></div>' + flowBar(r) + statusLine(r) + '</div>';
    const open = r.infoRequests.filter((q) => !q.answer);
    if (open.length) out += '<div class="note note--warn stack"><b>Admin needs more information</b>' + open.map((q) => '<p>' + h(q.question) + ' <span class="mute small">(' + h(q.by) + ', ' + fmtDT(q.at) + ')</span></p>').join('') + '<p><button class="btn btn--sm" data-act="q-reply">Reply</button></p></div>';
    if (r.status === 'Completed') out += '<div class="note stack"><b>Is the work done?</b><p>Confirm and rate the service to close this request. If there is no reply it closes by itself after ' + S.settings.autoCloseDays + ' days.</p><p><button class="btn btn--sm" data-act="q-confirm">Confirm and rate</button></p></div>';
    if (r.rating) out += '<div class="card"><h3>Your rating</h3><p class="stars" aria-label="' + r.rating.stars + ' out of 5">' + '★'.repeat(r.rating.stars) + '<span style="color:var(--line2)">' + '★'.repeat(5 - r.rating.stars) + '</span></p>' + (r.rating.comment ? '<p>' + h(r.rating.comment) + '</p>' : '') + '</div>';
    out += detailCards(r, false) + custodyCard(r, false) + '<div class="card stack"><h3>History</h3>' + trail(r) + '</div>';
    out += '<div class="row no-print"><button class="btn btn--ghost" data-act="print">Print or save as PDF</button>' + (['Submitted', 'For Approval'].includes(r.status) ? '<button class="btn btn--danger" data-act="q-cancel">Cancel this request</button>' : '') + '</div>';
  }
  app.innerHTML = out + '</div>';
  app.dataset.ref = r ? r.ref : '';
}
function statusLine(r) {
  const s = r.status, step = STEPS[nextStep(r)];
  const t = s === 'For Approval' ? 'Waiting for: ' + (step ? step.label : 'approval') + '. Target completion: ' + fmtDT(dueAt(r)) + '.'
    : s === 'Approved' ? 'Approved. Waiting for Admin staff to start the work. Target completion: ' + fmtDT(dueAt(r)) + '.'
    : s === 'In Progress' ? 'Being worked on by ' + userName(r.assignee) + '. Target completion: ' + fmtDT(dueAt(r)) + '.'
    : s === 'On Hold' ? 'On hold: ' + (r.holdReason || '')
    : s === 'Rejected' ? 'Rejected: ' + (r.rejectReason || '')
    : s === 'Completed' ? 'Completed on ' + fmtDT(r.completedAt) + '. Waiting for your confirmation.'
    : s === 'Closed' ? 'Closed on ' + fmtDT(r.closedAt) + '.' : 'Cancelled.';
  return '<p>' + h(t) + '</p>';
}
const emailField = '<div class="field"><label for="dEmail" class="req">Your email on this request</label><input id="dEmail" name="email" type="email"><p class="hint">Used to confirm that the request is yours.</p></div>';
const emailOk = (r, v) => (v.email || '').toLowerCase() === r.requester.email.toLowerCase();
const remoteAct = (r, act, v) => api('requesterAct', { ref: r.ref, act, email: v.email, answer: v.answer, stars: v.stars, comment: v.comment }).then((j) => { upsert(j.request); });
function requesterAct(name) {
  const r = findReq(app.dataset.ref); if (!r) return;
  const wrong = 'That email does not match this request.';
  if (name === 'q-cancel') ask('Cancel ' + r.ref + '?', '<p>A request can be cancelled until it is approved. This cannot be undone.</p>' + emailField, 'Cancel request', (v) => {
    if (API) return remoteAct(r, 'cancel', v); if (!emailOk(r, v)) return wrong;
    r.status = 'Cancelled'; audit(r, r.requester.name, 'Cancelled', 'Cancelled by the requester');
    notify(S.settings.deskEmail, '[' + r.ref + '] Cancelled by the requester', '', r.ref);
  });
  if (name === 'q-reply') ask('Reply to Admin', '<div class="field"><label for="dAns" class="req">Your reply</label><textarea id="dAns" name="answer"></textarea></div>' + emailField, 'Send reply', (v) => {
    if (!v.answer) return 'Write your reply.'; if (API) return remoteAct(r, 'reply', v); if (!emailOk(r, v)) return wrong;
    r.infoRequests.filter((q) => !q.answer).forEach((q) => { q.answer = v.answer; q.answeredAt = nowISO(); });
    audit(r, r.requester.name, 'Information provided', v.answer);
    notify((userById(r.assignee) || {}).email || S.settings.deskEmail, '[' + r.ref + '] Requester replied', v.answer, r.ref);
  });
  if (name === 'q-confirm') ask('Confirm and rate', '<div class="field"><span class="lbl req" id="dStar">How was the service?</span><div class="seg" role="radiogroup" aria-labelledby="dStar">' + [1, 2, 3, 4, 5].map((n) => '<label><input type="radio" name="stars" value="' + n + '"><span>' + n + ' ★</span></label>').join('') + '</div><p class="hint">1 is poor, 5 is excellent.</p></div><div class="field"><label for="dCom">Comment</label><textarea id="dCom" name="comment"></textarea></div>' + emailField, 'Confirm and close', (v) => {
    if (!v.stars) return 'Choose a rating.'; if (API) return remoteAct(r, 'confirm', v); if (!emailOk(r, v)) return wrong;
    r.rating = { stars: Number(v.stars), comment: v.comment, at: nowISO() };
    r.status = 'Closed'; r.closedAt = nowISO();
    audit(r, r.requester.name, 'Closed', 'Confirmed by the requester, rated ' + v.stars + ' of 5');
  });
}

/* ---------- dialog ---------- */
function ask(title, body, okLabel, onOk, after) {
  dlg.innerHTML = '<form class="stack" novalidate><h2>' + h(title) + '</h2>' + body + '<p class="err" id="dlgErr" role="alert" hidden></p><div class="row" style="justify-content:flex-end"><button type="button" class="btn btn--ghost" data-act="dlg-close">Back</button><button class="btn" type="submit">' + h(okLabel) + '</button></div></form>';
  $('form', dlg).onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = $('button[type=submit]', dlg);
    btn.disabled = true;
    let err;
    try { err = await onOk(collect(dlg)); } catch (e) { err = e.message; }
    btn.disabled = false;
    if (err) { const p = $('#dlgErr'); p.textContent = err; p.hidden = false; return; }
    dlg.close(); save(); render(); if (after) after();
  };
  dlg.showModal();
}

/* ---------- admin: shell ---------- */
const canProcess = () => me && me.role !== 'budget';
const canManage = () => me && (me.role === 'supervisor' || me.role === 'sysadmin');
function vLogin() {
  app.innerHTML = '<div class="wrap section" style="max-width:460px"><form class="card stack" data-form="login"><p class="eyebrow">Admin dashboard</p><h1 style="font-size:28px">Sign in</h1>' +
    '<div class="field"><label for="lu">Your name</label><select id="lu" name="user">' + S.settings.users.map((u) => '<option value="' + u.id + '">' + h(u.name) + ' · ' + ROLES[u.role] + '</option>').join('') + '</select></div>' +
    '<div class="field"><label for="lp">Team passcode</label><input id="lp" name="pass" type="password" autocomplete="off"></div><p class="err" id="loginErr" role="alert" hidden></p>' +
    '<button class="btn">Sign in</button>' + (API ? '' : '<p class="hint">Prototype: the demo passcode is in the README file of this project.</p>') + '</form></div>';
}
function shell(page, body) {
  const pending = S.requests.filter((r) => r.status === 'For Approval').length;
  const link = (key, label, extra) => '<a href="#/admin/' + key + '"' + (page === key ? ' aria-current="page"' : '') + '>' + label + (extra || '') + '</a>';
  app.innerHTML = '<div class="admin"><nav class="side no-print" aria-label="Admin">' + link('dashboard', 'Dashboard') + link('requests', 'Requests', pending ? '<span class="count">' + pending + '</span>' : '') +
    link('vehicles', 'Vehicles') + link('emails', 'Email log') + (canManage() ? link('settings', 'Settings') : '') +
    '<div class="who"><b>' + h(me.name) + '</b><br>' + ROLES[me.role] + '</div></nav><div class="stack-l" style="min-width:0">' + body + '</div></div>';
}

/* ---------- admin: dashboard ---------- */
function vDash() {
  const R = S.requests, open = R.filter(isOpen), od = open.filter(isOverdue), urg = open.filter((r) => r.priority === 'Urgent');
  const stat = (n, label, alert, href) => '<a class="stat' + (alert && n ? ' stat--alert' : '') + '" href="' + href + '" style="text-decoration:none"><b>' + n + '</b><span>' + label + '</span></a>';
  const cols = ['For Approval', 'Approved', 'In Progress', 'On Hold', 'Completed', 'Closed', 'Rejected', 'Cancelled'];
  const matrix = '<div class="tablewrap"><table><thead><tr><th>Category</th>' + cols.map((c) => '<th class="num">' + c + '</th>').join('') + '<th class="num">Total</th></tr></thead><tbody>' +
    CAT_ORDER.map((c) => { const rs = R.filter((r) => r.cat === c); return '<tr><td><b>' + c + '</b> <span class="mute">' + h(cat(c).name) + '</span></td>' + cols.map((s) => '<td class="num">' + (rs.filter((r) => r.status === s).length || '<span class="mute">0</span>') + '</td>').join('') + '<td class="num"><b>' + rs.length + '</b></td></tr>'; }).join('') + '</tbody></table></div>';
  const bars = (rows, fmt) => { const max = Math.max(1, ...rows.map((x) => x[1])); return rows.length ? '<div class="bars">' + rows.map(([l, n]) => '<div class="bar"><span>' + h(l) + '</span><span class="track"><i style="width:' + (n / max * 100) + '%"></i></span><b>' + fmt(n) + '</b></div>').join('') + '</div>' : '<p class="mute small">No data yet.</p>'; };
  const avg = CAT_ORDER.map((c) => { const d = R.filter((r) => r.cat === c && r.completedAt).map((r) => (new Date(r.completedAt) - new Date(r.submittedAt)) / DAY); return d.length ? [c, d.reduce((a, b) => a + b, 0) / d.length] : null; }).filter(Boolean);
  const load = S.settings.users.filter((u) => u.role === 'processor' || u.role === 'supervisor').map((u) => [u.name, open.filter((r) => r.assignee === u.id).length]).concat([['Unassigned', open.filter((r) => !r.assignee).length]]);
  const byDept = {}; R.filter((r) => r.cat === 'PR' && !['Rejected', 'Cancelled'].includes(r.status)).forEach((r) => { byDept[r.requester.dept] = (byDept[r.requester.dept] || 0) + prTotal(r); });
  const rated = R.filter((r) => r.rating), avgStar = rated.length ? rated.reduce((a, r) => a + r.rating.stars, 0) / rated.length : 0;
  const stars = [5, 4, 3, 2, 1].map((n) => [n + ' ★', rated.filter((r) => r.rating.stars === n).length]);
  const attention = od.concat(urg.filter((r) => !od.includes(r))).slice(0, 8);
  shell('dashboard', '<div class="row spread"><div><p class="eyebrow">Dashboard</p><h1>Admin workload</h1></div><div class="row no-print"><button class="btn btn--ghost btn--sm" data-act="csv-all">Export to Excel (CSV)</button><button class="btn btn--ghost btn--sm" data-act="print">Print or save as PDF</button></div></div>' +
    '<div class="grid grid--4">' + stat(open.length, 'Open requests', false, '#/admin/requests') + stat(R.filter((r) => r.status === 'For Approval').length, 'Waiting for approval', false, '#/admin/requests') + stat(od.length, 'Overdue', true, '#/admin/requests') + stat(urg.length, 'Urgent and open', true, '#/admin/requests') + '</div>' +
    (attention.length ? '<div class="stack"><h2>Needs attention</h2>' + reqTable(attention) + '</div>' : '') +
    '<div class="stack"><h2>Requests per category and status</h2>' + matrix + '</div>' +
    '<div class="grid grid--2"><div class="card stack"><h3>Average processing time</h3><p class="mute small">Days from submission to completion.</p>' + bars(avg, (n) => n.toFixed(1) + ' d') + '</div>' +
    '<div class="card stack"><h3>Workload per Admin staff</h3><p class="mute small">Open requests assigned.</p>' + bars(load, (n) => n) + '</div>' +
    '<div class="card stack"><h3>Purchase request totals per department</h3><p class="mute small">Estimated cost, excluding rejected and cancelled.</p>' + bars(Object.entries(byDept).sort((a, b) => b[1] - a[1]), peso) + '</div>' +
    '<div class="card stack"><h3>Service satisfaction</h3><p><b style="font-family:var(--head);font-size:34px">' + (rated.length ? avgStar.toFixed(1) : 'n/a') + '</b> <span class="mute">of 5, from ' + rated.length + ' rating' + (rated.length === 1 ? '' : 's') + '</span></p>' + bars(stars, (n) => n) + '</div></div>');
}

/* ---------- admin: request list ---------- */
function reqTable(list) {
  if (!list.length) return '<div class="card card--soft"><p class="mute">No requests match.</p></div>';
  return '<div class="tablewrap"><table><thead><tr><th>Reference</th><th>Request</th><th>Requester</th><th>Status</th><th>Due</th><th>Assigned</th></tr></thead><tbody>' +
    list.map((r) => '<tr class="clickable" data-act="open" data-ref="' + r.ref + '"><td><a href="#/admin/r/' + r.ref + '" class="mono"><b>' + r.ref + '</b></a></td><td>' + h(r.sub) + '<br><span class="mute small">' + h(r.description.slice(0, 70)) + (r.description.length > 70 ? '…' : '') + '</span></td><td>' + h(r.requester.name) + '<br><span class="mute small">' + h(r.requester.dept) + '</span></td><td>' + pill(r.status) + (r.priority === 'Urgent' ? ' ' + pill('Urgent') : '') + (isOverdue(r) ? ' ' + pill('Overdue') : '') + '</td><td class="small">' + (isOpen(r) ? fmtDT(dueAt(r)) : '<span class="mute">n/a</span>') + '</td><td class="small">' + h(userName(r.assignee)) + '</td></tr>').join('') + '</tbody></table></div>';
}
function filtered() {
  const q = flt.q.toLowerCase();
  return S.requests.filter((r) => (!flt.cat || r.cat === flt.cat) && (!flt.priority || r.priority === flt.priority) &&
    (!flt.assignee || (flt.assignee === 'none' ? !r.assignee : r.assignee === flt.assignee)) &&
    (flt.status === '' || (flt.status === 'open' ? isOpen(r) : flt.status === 'overdue' ? isOverdue(r) : r.status === flt.status)) &&
    (!q || [r.ref, r.sub, r.description, r.requester.name, r.requester.dept, r.requester.empId].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
}
function vRequests() {
  const sel = (name, label, opts) => '<div><label for="fl_' + name + '">' + label + '</label><select id="fl_' + name + '" data-flt="' + name + '">' + opts.map(([v, t]) => '<option value="' + v + '"' + (flt[name] === v ? ' selected' : '') + '>' + h(t) + '</option>').join('') + '</select></div>';
  shell('requests', '<div class="row spread"><div><p class="eyebrow">Requests</p><h1>All requests</h1></div><button class="btn btn--ghost btn--sm no-print" data-act="csv">Export this list (CSV)</button></div>' +
    '<div class="filters no-print"><div><label for="fl_q">Search</label><input id="fl_q" data-flt="q" value="' + h(flt.q) + '" placeholder="Reference, name, keyword"></div>' +
    sel('status', 'Status', [['open', 'All open'], ['', 'Everything'], ['overdue', 'Overdue']].concat(STATUS_FLOW.slice(1).concat(['Rejected', 'Cancelled']).map((s) => [s, s]))) +
    sel('cat', 'Category', [['', 'All categories']].concat(CAT_ORDER.map((c) => [c, c + ' · ' + cat(c).name]))) +
    sel('priority', 'Priority', [['', 'Any'], ['Urgent', 'Urgent'], ['Normal', 'Normal'], ['Low', 'Low']]) +
    sel('assignee', 'Assigned to', [['', 'Anyone'], ['none', 'Unassigned']].concat(S.settings.users.map((u) => [u.id, u.name]))) + '</div><div id="rows"></div>');
  paintRows();
}
function paintRows() { const l = filtered(); $('#rows').innerHTML = '<p class="mute small" style="margin-bottom:8px">' + l.length + ' request' + (l.length === 1 ? '' : 's') + '</p>' + reqTable(l); }
function exportCSV(list, name) {
  const head = ['Reference', 'Category', 'Subcategory', 'Status', 'Priority', 'Submitted', 'Date needed', 'Target due', 'Overdue', 'Requester', 'Employee ID', 'Department', 'Email', 'Assigned to', 'Description', 'PR estimated total', 'Completed', 'Closed', 'Rating'];
  const rows = list.map((r) => [r.ref, cat(r.cat).name, r.sub, r.status, r.priority, fmtDT(r.submittedAt), r.dateNeeded, fmtDT(dueAt(r)), isOverdue(r) ? 'Yes' : 'No', r.requester.name, r.requester.empId, r.requester.dept, r.requester.email, r.assignee ? userName(r.assignee) : '', r.description, r.cat === 'PR' ? prTotal(r).toFixed(2) : '', fmtDT(r.completedAt), fmtDT(r.closedAt), r.rating ? r.rating.stars : '']);
  const csv = [head].concat(rows).map((row) => row.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = name; a.click();
  toast(list.length + ' requests exported.');
}

/* ---------- admin: one request ---------- */
function vDetail(ref) {
  const r = findReq(ref);
  if (!r) return shell('requests', '<div class="note note--bad">No request with reference ' + h(ref) + '.</div>');
  app.dataset.ref = r.ref;
  const s = r.status, step = nextStep(r), stepOk = step && STEPS[step].roles.includes(me.role), P = canProcess();
  const b = (act, label, cls) => '<button class="btn btn--sm ' + (cls || '') + '" data-act="' + act + '">' + label + '</button>';
  let acts = '';
  if (s === 'For Approval') acts += (stepOk ? b('a-approve', 'Clear step: ' + STEPS[step].label) + b('a-reject', 'Reject', 'btn--danger') : '');
  if (P && s === 'Approved') acts += b('a-start', 'Start work');
  if (P && s === 'In Progress') acts += b('a-complete', 'Mark completed') + b('a-hold', 'Put on hold', 'btn--ghost');
  if (P && s === 'On Hold') acts += b('a-resume', 'Resume work');
  if (canManage() && s === 'Completed') acts += b('a-close', 'Close now', 'btn--ghost');
  if (P && isOpen(r)) acts += b('a-assign', r.assignee ? 'Reassign' : 'Assign', 'btn--ghost') + b('a-info', 'Ask for more information', 'btn--ghost') + b('a-recat', 'Re-categorize', 'btn--ghost') + b('a-edit', 'Edit details', 'btn--ghost');
  const routeHTML = '<ol class="timeline">' + route(r).map((k, i) => { const a = r.approvals[i]; return '<li' + (a ? '' : ' style="opacity:' + (k === step ? 1 : 0.5) + '"') + '><b>' + STEPS[k].label + '</b><br><span class="mute small">' + (a ? 'Cleared by ' + h(a.by) + ', ' + fmtDT(a.at) + (a.remarks ? ' · ' + h(a.remarks) : '') : k === step ? 'Waiting' : s === 'Rejected' ? 'Not reached' : 'Up next') + '</span></li>'; }).join('') + '</ol>';
  const locked = !['Approved', 'In Progress', 'On Hold', 'Completed'].includes(s) || !P;
  const adminForm = '<form class="card stack" data-form="adminfields"><div class="row spread"><h3>Admin fills in</h3>' + (s === 'For Approval' ? '<span class="mute small">Opens once the request is Approved</span>' : '') + '</div><fieldset' + (locked ? ' disabled' : '') + '><div class="fgrid">' +
    ADMIN_FIELDS[r.cat].map((f) => field(f, r.admin[f.key] == null ? '' : r.admin[f.key], '', 'a')).join('') + '</div>' +
    '<div class="row no-print" style="margin-top:16px"><button class="btn btn--sm">Save</button><label class="btn btn--ghost btn--sm" style="margin:0">Attach file<input type="file" data-files="admin" accept="image/*,application/pdf" hidden></label></div></fieldset><p class="err" id="adminErr" role="alert" hidden></p></form>';
  const info = r.infoRequests.length ? '<div class="card stack"><h3>Questions to the requester</h3>' + r.infoRequests.map((q) => '<div><p><b>' + h(q.question) + '</b> <span class="mute small">' + h(q.by) + ', ' + fmtDT(q.at) + '</span></p><p>' + (q.answer ? h(q.answer) + ' <span class="mute small">' + fmtDT(q.answeredAt) + '</span>' : '<span class="mute">No reply yet.</span>') + '</p></div>').join('') + '</div>' : '';
  shell('requests', '<div class="stack"><p class="small no-print"><a href="#/admin/requests">← All requests</a></p><div class="row spread"><div><p class="eyebrow">' + h(cat(r.cat).name) + '</p><h1 class="mono">' + r.ref + '</h1></div><div class="row">' + pill(s) + (r.priority === 'Urgent' ? pill('Urgent') : '') + (isOverdue(r) ? pill('Overdue') : '') + '</div></div>' + flowBar(r) +
    '<p class="mute">' + (isOpen(r) ? 'Target: ' + fmtDT(dueAt(r)) + ' (' + slaText(r.cat, r.priority === 'Urgent' ? 'urgent' : 'normal') + '). ' : '') + 'Assigned to: <b>' + h(userName(r.assignee)) + '</b>.' + (s === 'On Hold' ? ' On hold: ' + h(r.holdReason) : '') + (s === 'Rejected' ? ' Rejected: ' + h(r.rejectReason) : '') + '</p>' +
    (acts ? '<div class="row no-print">' + acts + '</div>' : '') +
    (s === 'For Approval' && step === 'dh' ? '<div class="note">Open the proof of Department Head approval below. Clear this step only if both the Department Head and the requester are visible in the screenshot. Work can start only after the request is Approved.</div>' : '') + '</div>' +
    '<div class="grid grid--2" style="align-items:start"><div class="stack">' + detailCards(r, true) + '</div><div class="stack"><div class="card stack"><h3>Approval route</h3>' + routeHTML + '</div>' + adminForm + custodyCard(r, true) + info +
    (r.rating ? '<div class="card"><h3>Requester rating</h3><p class="stars">' + '★'.repeat(r.rating.stars) + '<span style="color:var(--line2)">' + '★'.repeat(5 - r.rating.stars) + '</span></p><p>' + h(r.rating.comment) + '</p></div>' : '') +
    '<div class="card stack"><div class="row spread"><h3>Audit trail</h3><button class="btn btn--ghost btn--sm no-print" data-act="print">Print</button></div>' + trail(r) + '</div></div></div>');
}

function adminAct(name) {
  const r = findReq(app.dataset.ref); if (!r) return;
  const who = me.name, ta = (n, label, req) => '<div class="field"><label for="d_' + n + '"' + (req ? ' class="req"' : '') + '>' + label + '</label><textarea id="d_' + n + '" name="' + n + '"></textarea></div>';
  if (name === 'a-approve') {
    const k = nextStep(r), dh = k === 'dh';
    ask('Clear step: ' + STEPS[k].label, (dh ? '<label style="font-weight:500"><input type="checkbox" name="seen"> I opened the proof. Both the Department Head and the requester are visible, and the approval is for this request.</label>' : '') + ta('remarks', 'Remarks'), 'Clear step', (v) => {
      if (dh && !v.seen) return 'Confirm that you checked the proof of approval.';
      r.approvals.push({ step: k, by: who, at: nowISO(), remarks: v.remarks });
      audit(r, who, 'Approval step cleared', STEPS[k].label + (v.remarks ? '. ' + v.remarks : ''));
      settleApproval(r);
    });
  }
  if (name === 'a-reject') ask('Reject ' + r.ref, ta('reason', 'Reason (the requester will see this)', true), 'Reject request', (v) => {
    if (!v.reason) return 'A reason is required.';
    r.status = 'Rejected'; r.rejectReason = v.reason; audit(r, who, 'Rejected', v.reason);
    notifyRequester(r, 'Request rejected', 'Reason: ' + v.reason);
  });
  if (name === 'a-info') ask('Ask for more information', ta('question', 'What do you need from the requester?', true), 'Send question', (v) => {
    if (!v.question) return 'Write your question.';
    r.infoRequests.push({ at: nowISO(), by: who, question: v.question }); audit(r, who, 'More information requested', v.question);
    notifyRequester(r, 'More information needed', v.question + ' Reply from the tracking page.');
  });
  if (name === 'a-assign') ask('Assign ' + r.ref, '<div class="field"><label for="d_u">Admin staff</label><select id="d_u" name="user">' + S.settings.users.filter((u) => u.role === 'processor' || u.role === 'supervisor').map((u) => '<option value="' + u.id + '"' + (u.id === r.assignee ? ' selected' : '') + '>' + h(u.name) + '</option>').join('') + '</select></div>', 'Assign', (v) => {
    r.assignee = v.user; audit(r, who, 'Assigned', userName(v.user));
    notify(userById(v.user).email, '[' + r.ref + '] Assigned to you', cat(r.cat).name + ': ' + r.sub, r.ref);
  });
  if (name === 'a-start') {
    if (r.status !== 'Approved') return toast('Work can start only on Approved requests.');
    if (!r.assignee) { r.assignee = me.id; audit(r, who, 'Assigned', who); }
    r.status = 'In Progress'; r.startedAt = nowISO(); audit(r, who, 'Work started', '');
    notifyRequester(r, 'Work has started', userName(r.assignee) + ' is now working on your request.');
    save(); render();
  }
  if (name === 'a-hold') ask('Put on hold', ta('reason', 'Reason', true), 'Put on hold', (v) => {
    if (!v.reason) return 'A reason is required.';
    r.status = 'On Hold'; r.holdReason = v.reason; audit(r, who, 'Put on hold', v.reason);
    notifyRequester(r, 'Request on hold', v.reason);
  });
  if (name === 'a-resume') { r.status = 'In Progress'; r.holdReason = ''; audit(r, who, 'Work resumed', ''); save(); render(); }
  if (name === 'a-complete') ask('Mark ' + r.ref + ' completed', '<p>Save the completion details in "Admin fills in" first. The requester will be asked to confirm and rate the service.</p>' + ta('remarks', 'Completion remarks'), 'Mark completed', (v) => {
    r.status = 'Completed'; r.completedAt = nowISO(); audit(r, who, 'Completed', v.remarks);
    notifyRequester(r, 'Request completed', 'Please confirm and rate the service from the tracking page. ' + (v.remarks || ''));
  });
  if (name === 'a-close') { r.status = 'Closed'; r.closedAt = nowISO(); audit(r, who, 'Closed', 'Closed by ' + ROLES[me.role]); save(); render(); }
  if (name === 'custody') ask('Add custody entry', '<div class="field"><label for="d_w" class="req">Who holds the document</label><input id="d_w" name="who" value="' + h(who) + '"></div><div class="field"><label for="d_wh" class="req">Where</label><input id="d_wh" name="where"></div><div class="field"><label for="d_n">Note</label><input id="d_n" name="note"></div>', 'Add entry', (v) => {
    if (!v.who || !v.where) return 'Say who holds the document and where.';
    r.custody.push({ at: nowISO(), who: v.who, where: v.where, note: v.note }); audit(r, who, 'Custody updated', v.who + ' · ' + v.where);
  });
  if (name === 'a-recat') {
    const subOpts = (c, cur) => cat(c).subs.map(([n]) => '<option' + (n === cur ? ' selected' : '') + '>' + h(n) + '</option>').join('');
    ask('Re-categorize ' + r.ref, '<p class="small mute">The reference number stays the same and the requester does not resubmit. The change is logged.</p><div class="field"><label for="d_c">Category</label><select id="d_c" name="cat">' + CAT_ORDER.map((c) => '<option value="' + c + '"' + (c === r.cat ? ' selected' : '') + '>' + c + ' · ' + h(cat(c).name) + '</option>').join('') + '</select></div><div class="field"><label for="d_s">Subcategory</label><select id="d_s" name="sub">' + subOpts(r.cat, r.sub) + '</select></div>' + ta('reason', 'Reason', true), 'Re-categorize', (v) => {
      if (!v.reason) return 'A reason is required.';
      if (v.cat === r.cat && v.sub === r.sub) return 'Choose a different category or subcategory.';
      const from = r.cat + ' / ' + r.sub;
      r.cat = v.cat; r.sub = v.sub;
      audit(r, who, 'Re-categorized', from + ' → ' + r.cat + ' / ' + r.sub + '. ' + v.reason);
      notifyRequester(r, 'Request re-categorized', 'Admin moved your request to ' + cat(r.cat).name + ' (' + r.sub + '). Your reference number is unchanged.');
      if (r.status === 'For Approval') settleApproval(r);
    });
    $('#d_c').onchange = (ev) => { $('#d_s').innerHTML = subOpts(ev.target.value, ''); };
  }
  if (name === 'a-edit') {
    const L = COMMON_LABELS[r.cat];
    const defs = [{ key: 'description', label: L.desc, type: 'textarea' }].concat(L.date ? [{ key: 'dateNeeded', label: L.date, type: 'date' }] : [], [{ key: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Normal', 'Urgent'] }]);
    const fdefs = visibleFields(r.cat, r.sub);
    ask('Edit details of ' + r.ref, '<div class="stack" style="max-height:55vh;overflow:auto;padding:2px">' + defs.map((f) => field(f, r[f.key], '', 'c')).join('') + fdefs.map((f) => field(f, r.fields[f.key] == null ? '' : r.fields[f.key], '', 'x')).join('') + '</div>', 'Save changes', (v) => {
      const changed = [];
      defs.forEach((f) => { const n = v['c.' + f.key]; if (n !== undefined && n !== '' && String(r[f.key]) !== n) { changed.push(f.label); r[f.key] = n; } });
      fdefs.forEach((f) => { const n = v['x.' + f.key]; if (n !== undefined && String(r.fields[f.key] == null ? '' : r.fields[f.key]) !== n) { changed.push(f.label); r.fields[f.key] = n; } });
      if (!changed.length) return 'Nothing was changed.';
      audit(r, who, 'Edited', changed.join(', '));
    });
  }
}
/* After a step is cleared or the route changed: move on, or mark Approved. */
function settleApproval(r) {
  const k = route(r)[r.approvals.length];
  if (k) {
    audit(r, 'System', 'Routed for approval', STEPS[k].label);
    STEPS[k].roles.slice(0, 1).forEach((role) => notifyRole(role, r, 'Waiting for your action', STEPS[k].label + ' for ' + cat(r.cat).name + ' from ' + r.requester.name + '.'));
    return;
  }
  r.status = 'Approved'; r.approvedAt = nowISO(); audit(r, 'System', 'Approved', 'All approval steps cleared');
  notifyRequester(r, 'Request approved', 'Your request was approved and is now with Admin staff.');
  if (r.assignee) notify(userById(r.assignee).email, '[' + r.ref + '] Approved and assigned to you', cat(r.cat).name + ': ' + r.sub, r.ref);
  else notifyRole('processor', r, 'Approved, ready to be worked on', cat(r.cat).name + ': ' + r.sub);
}
function saveAdminFields(form) {
  const r = findReq(app.dataset.ref), v = collect(form), err = $('#adminErr');
  err.hidden = true;
  if (r.cat === 'VTR') for (const k of ['vehicle', 'driver']) {
    const clash = bookingClash(r, k, v['a.' + k]);
    if (clash) { err.textContent = 'Double booking blocked: ' + v['a.' + k] + ' is already assigned to ' + clash.ref + ' (' + fmtDT(clash.fields.departAt) + ' to ' + fmtDT(clash.fields.returnAt) + ').'; err.hidden = false; return; }
  }
  const changed = [];
  ADMIN_FIELDS[r.cat].forEach((f) => { const n = v['a.' + f.key] || ''; if (String(r.admin[f.key] == null ? '' : r.admin[f.key]) !== n) { changed.push(f.label + ': ' + (n || 'cleared')); r.admin[f.key] = n; } });
  if (!changed.length) return toast('Nothing to save.');
  audit(r, me.name, 'Processing details updated', changed.join('; '));
  save(); render(); toast('Saved.');
}

/* ---------- admin: vehicles ---------- */
function vVehicles() {
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; });
  const trips = S.requests.filter(tripLive);
  const onDay = (t, d) => overlaps(t.fields.departAt, t.fields.returnAt, d, new Date(d.getTime() + DAY));
  const cellRow = (label, pick, cls) => '<div class="v">' + label + '</div>' + days.map((d) => { const t = trips.filter((x) => pick(x) && onDay(x, d)); return t.length ? '<a class="' + cls + '" href="#/admin/r/' + t[0].ref + '" title="' + t.map((x) => x.ref).join(', ') + '">' + (t.length > 1 ? t.length + ' trips' : t[0].ref.slice(-4)) + '</a>' : '<div class="free">Free</div>'; }).join('');
  const cal = '<div style="overflow-x:auto"><div class="cal" style="grid-template-columns:170px repeat(14,1fr)"><div></div>' + days.map((d) => '<div class="h">' + d.toLocaleDateString('en-PH', { weekday: 'short' }) + '<br>' + d.getDate() + '</div>').join('') +
    S.settings.vehicles.map(([p, n]) => cellRow('<b>' + h(p) + '</b><br><span class="mute">' + h(n) + '</span>', (x) => x.admin.vehicle === p, 'busy')).join('') +
    cellRow('<b>No vehicle yet</b><br><span class="mute">needs assignment</span>', (x) => !x.admin.vehicle && isOpen(x), 'busy wait') + '</div></div>';
  const usage = S.settings.vehicles.map(([p, n]) => { const t = S.requests.filter((r) => r.cat === 'VTR' && r.admin.vehicle === p); const km = t.reduce((a, r) => a + Math.max(0, (Number(r.admin.odoEnd) || 0) - (Number(r.admin.odoStart) || 0)), 0); const fuel = t.reduce((a, r) => a + (Number(r.admin.fuel) || 0), 0); return '<tr><td><b>' + h(p) + '</b> <span class="mute">' + h(n) + '</span></td><td class="num">' + t.length + '</td><td class="num">' + km + '</td><td class="num">' + fuel + '</td></tr>'; }).join('');
  const upcoming = trips.filter((t) => new Date(t.fields.returnAt) > new Date() && isOpen(t)).sort((a, b) => (a.fields.departAt > b.fields.departAt ? 1 : -1));
  shell('vehicles', '<div><p class="eyebrow">Vehicles</p><h1>Usage and availability</h1></div><div class="card stack"><h3>Next 14 days</h3><p class="mute small">Black: booked. Amber: an open trip request with no vehicle yet. The system blocks assigning a vehicle or driver that is already booked for the same time.</p>' + cal + '</div>' +
    '<div class="stack"><h2>Upcoming trips</h2>' + (upcoming.length ? '<div class="tablewrap"><table><thead><tr><th>Reference</th><th>Departure</th><th>Return</th><th>Route</th><th>Vehicle</th><th>Driver</th><th>Status</th></tr></thead><tbody>' + upcoming.map((t) => '<tr class="clickable" data-act="open" data-ref="' + t.ref + '"><td><a class="mono" href="#/admin/r/' + t.ref + '"><b>' + t.ref + '</b></a></td><td>' + fmtDT(t.fields.departAt) + '</td><td>' + fmtDT(t.fields.returnAt) + '</td><td>' + h(t.fields.route) + '</td><td>' + h(t.admin.vehicle || 'Not assigned') + '</td><td>' + h(t.admin.driver || 'Not assigned') + '</td><td>' + pill(t.status) + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="mute">No upcoming trips.</p>') + '</div>' +
    '<div class="stack"><h2>Usage per vehicle</h2><div class="tablewrap"><table><thead><tr><th>Vehicle</th><th class="num">Trips</th><th class="num">Distance (km)</th><th class="num">Fuel (L)</th></tr></thead><tbody>' + usage + '</tbody></table></div></div>');
}

/* ---------- admin: email log ---------- */
function vEmails() {
  shell('emails', '<div><p class="eyebrow">Notifications</p><h1>Email log</h1><p class="mute">' + (API ? 'The latest emails sent by the system.' : 'Prototype: these are the emails the system would send. Nothing leaves this browser.') + '</p></div>' +
    '<div class="tablewrap"><table><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Message</th>' + (API ? '<th>Result</th>' : '') + '</tr></thead><tbody>' + S.outbox.slice(0, 150).map((m) => '<tr><td class="small" style="white-space:nowrap">' + fmtDT(m.at) + '</td><td class="small">' + h(m.to) + '</td><td><a href="#/admin/r/' + h(m.ref) + '">' + h(m.subject) + '</a></td><td class="small">' + h(m.body) + '</td>' + (API ? '<td class="small">' + h(m.result || 'Queued') + '</td>' : '') + '</tr>').join('') + '</tbody></table></div>');
}

/* ---------- admin: settings ---------- */
function vSettings() {
  if (!canManage()) return go('#/admin/dashboard');
  const st = S.settings, num = (k, label, hint) => '<div class="field"><label for="s_' + k + '">' + label + '</label><input id="s_' + k + '" name="' + k + '" type="number" min="0" value="' + h(st[k]) + '">' + (hint ? '<p class="hint">' + hint + '</p>' : '') + '</div>';
  const area = (name, label, val, hint, rows) => '<div class="field"><label for="s_' + name + '">' + label + '</label><textarea id="s_' + name + '" name="' + name + '" style="min-height:' + (rows || 120) + 'px">' + h(val) + '</textarea><p class="hint">' + hint + '</p></div>';
  const slaCell = (c, k) => '<td><div class="row" style="flex-wrap:nowrap"><input name="sla.' + c + '.' + k + '.n" aria-label="' + c + ' ' + k + ' value" type="number" min="0" style="width:80px" value="' + st.sla[c][k].n + '"><select name="sla.' + c + '.' + k + '.u" aria-label="' + c + ' ' + k + ' unit">' + Object.entries(SLA_UNITS).filter(([u]) => u !== 'bt' || c === 'VTR').map(([u, t]) => '<option value="' + u + '"' + (st.sla[c][k].u === u ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></div></td>';
  shell('settings', '<div><p class="eyebrow">Settings</p><h1>Lists, approvers and SLA</h1><p class="mute">Changes apply as soon as you save. No developer needed.</p></div><form data-form="settings" class="stack-l">' +
    '<div class="card stack"><h3>General</h3><div class="fgrid">' + num('autoCloseDays', 'Auto-close after (days)', 'A Completed request closes by itself after this many days with no reply.') + num('reminderHours', 'Approval reminder after (hours)') + num('maxFileMB', 'Attachment size limit (MB)') + num('retentionYears', 'Keep records for (years)') +
    '<div class="field"><label for="s_desk">Admin desk email</label><input id="s_desk" name="deskEmail" type="email" value="' + h(st.deskEmail) + '"></div><div class="field"><label for="s_site">Site address</label><input id="s_site" name="siteUrl" type="url" value="' + h(st.siteUrl || '') + '" placeholder="https://btyken.github.io/admin-it/"><p class="hint">Used for the tracking link in emails.</p></div><div class="field"><label for="s_pass">Team passcode</label><input id="s_pass" name="passcode" type="text" value="' + h(st.passcode) + '"></div></div></div>' +
    '<div class="card stack"><h3>Target turnaround (SLA)</h3><p class="hint">"0 working days" means the same day.</p><div class="tablewrap"><table><thead><tr><th>Category</th><th>Normal</th><th>Urgent</th></tr></thead><tbody>' + CAT_ORDER.map((c) => '<tr><td><b>' + c + '</b></td>' + slaCell(c, 'normal') + slaCell(c, 'urgent') + '</tr>').join('') + '</tbody></table></div></div>' +
    '<div class="card stack"><h3>Approval routes</h3><p class="hint">Department Head approval (proof check) is always first.</p>' + CAT_ORDER.map((c) => '<div class="row"><b style="width:56px">' + c + '</b><span>Department Head</span>' + ['mgmt', 'proc'].map((k) => '<label style="margin:0;font-weight:500"><input type="checkbox" name="route.' + c + '.' + k + '"' + (st.routes[c].includes(k) ? ' checked' : '') + '> then ' + STEPS[k].label + '</label>').join('') + '</div>').join('') + '</div>' +
    '<div class="card stack"><h3>Dashboard users</h3><div class="tablewrap"><table><thead><tr><th>Name</th><th>Role</th><th>Email</th><th></th></tr></thead><tbody id="userRows">' + st.users.map(userRow).join('') + '</tbody></table></div><p><button type="button" class="btn btn--ghost btn--sm" data-act="adduser">Add user</button></p></div>' +
    '<div class="card stack"><h3>Dropdown lists</h3><div class="fgrid">' + area('departments', 'Departments or units', st.departments.join('\n'), 'One per line.', 200) + area('vehicles', 'Vehicles', st.vehicles.map((v) => v.join(' | ')).join('\n'), 'One per line: plate number | description.') + area('drivers', 'Drivers', st.drivers.join('\n'), 'One per line.') + '</div>' +
    CAT_ORDER.map((c) => '<details><summary><b>' + c + ' subcategories</b></summary><div style="margin-top:10px">' + area('subs.' + c, h(cat(c).name), cat(c).subs.map((s) => s.join(' | ')).join('\n'), 'One per line: subcategory | coverage or examples.', 190) + '</div></details>').join('') + '</div>' +
    '<p class="err" id="setErr" role="alert" hidden></p><div class="row"><button class="btn">Save settings</button>' + (me.role === 'sysadmin' && !API ? '<button type="button" class="btn btn--danger" data-act="reset">Reset sample data</button>' : '') + '</div></form>');
}
function userRow(u) {
  return '<tr data-uid="' + u.id + '"><td><input data-u="name" aria-label="Name" value="' + h(u.name) + '"></td><td><select data-u="role" aria-label="Role">' + Object.entries(ROLES).map(([k, t]) => '<option value="' + k + '"' + (u.role === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></td><td><input data-u="email" aria-label="Email" type="email" value="' + h(u.email) + '"></td><td>' + (me && u.id === me.id ? '<span class="mute small">You</span>' : '<button type="button" class="link small" data-act="deluser">Remove</button>') + '</td></tr>';
}
function saveSettings(form) {
  const v = collect(form), st = S.settings, err = $('#setErr'), lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean), pairs = (t) => lines(t).map((l) => { const i = l.indexOf('|'); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; });
  const users = $$('#userRows tr').map((tr) => ({ id: tr.dataset.uid, name: $('[data-u=name]', tr).value.trim(), role: $('[data-u=role]', tr).value, email: $('[data-u=email]', tr).value.trim() }));
  const fail = (m) => { err.textContent = m; err.hidden = false; };
  if (users.some((u) => !u.name)) return fail('Every dashboard user needs a name.');
  if (!users.some((u) => u.role === 'sysadmin')) return fail('Keep at least one System Administrator.');
  if (!v.passcode) return fail('The team passcode cannot be empty.');
  if (!lines(v.departments).length) return fail('List at least one department.');
  for (const c of CAT_ORDER) if (!pairs(v['subs.' + c]).length) return fail(c + ' needs at least one subcategory.');
  ['autoCloseDays', 'reminderHours', 'maxFileMB', 'retentionYears'].forEach((k) => { st[k] = Math.max(0, Number(v[k]) || 0); });
  st.deskEmail = v.deskEmail; st.passcode = v.passcode; st.siteUrl = v.siteUrl || ''; st.users = users;
  st.departments = lines(v.departments); st.vehicles = pairs(v.vehicles); st.drivers = lines(v.drivers);
  CAT_ORDER.forEach((c) => {
    st.cats[c].subs = pairs(v['subs.' + c]);
    st.routes[c] = ['dh'].concat(['mgmt', 'proc'].filter((k) => v['route.' + c + '.' + k]));
    ['normal', 'urgent'].forEach((k) => { st.sla[c][k] = { n: Math.max(0, Number(v['sla.' + c + '.' + k + '.n']) || 0), u: v['sla.' + c + '.' + k + '.u'] }; });
  });
  me = st.users.find((u) => u.id === me.id) || me;
  if (API) {
    api('saveSettings', Object.assign(cred(), { settings: st })).then((j) => { S.settings = j.settings; sessionStorage.setItem('adminit.pass', j.settings.passcode); render(); toast('Settings saved.'); })
      .catch(async (e) => { fail('Not saved: ' + e.message); try { await pullState(); } catch (e2) { /* keep screen */ } });
    return;
  }
  save(); render(); toast('Settings saved.');
}

/* ---------- router ---------- */
const LOADING = '<div class="wrap section"><p class="mute" role="status">Loading…</p></div>';
const trackAt = {};
let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  const p = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent), top = p[0] || '';
  if (top !== 'new') saveDraft();
  if (API) {
    const ref = (p[1] || '').toUpperCase();
    if (top === 'track' && ref && !cred().user && Date.now() - (trackAt[ref] || 0) > 15000) {
      if (!findReq(ref)) { header(top); app.innerHTML = LOADING; }
      try { upsert((await api('track', { ref })).request); trackAt[ref] = Date.now(); } catch (e) { /* shown as not found */ }
    }
    if (top === 'admin' && cred().user && Date.now() - lastPull > 20000) {
      if (!S.requests.length) { header(top); app.innerHTML = LOADING; }
      await saveChain;
      try { await pullState(); } catch (e) { signOutLocal(); }
    }
    if (seq !== renderSeq) return;
  }
  me = S.settings.users.find((u) => u.id === sessionStorage.getItem('adminit.me')) || null;
  header(top);
  if (top === '') vHome();
  else if (top === 'new') vNew(p[1]);
  else if (top === 'track') vTrack(p[1], p[2] === 'new');
  else if (top === 'guide') vGuide();
  else if (top === 'admin') {
    if (!me) vLogin();
    else if (p[1] === 'requests') vRequests();
    else if (p[1] === 'r') vDetail(p[2]);
    else if (p[1] === 'vehicles') vVehicles();
    else if (p[1] === 'emails') vEmails();
    else if (p[1] === 'settings') vSettings();
    else vDash();
  } else vHome();
  document.title = (top === 'admin' ? 'Admin dashboard' : top === 'new' ? 'New request' : top === 'track' ? 'Track a request' : top === 'guide' ? 'Which category?' : 'Admin-It!') + ' | Admin-It! Spartan BTY Inc.';
}
let lastHash = null;
window.addEventListener('hashchange', () => { if (location.hash !== lastHash) window.scrollTo(0, 0); lastHash = location.hash; render(); });

/* ---------- events ---------- */
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act;
  if (a === 'open') { if (!ev.target.closest('a')) go('#/admin/r/' + t.dataset.ref); return; }
  if (a === 'pickcat') { saveDraft(); draft.errors = {}; go('#/new/' + t.dataset.cat); }
  else if (a === 'additem') { saveDraft(); draft.items.push({ desc: '', qty: '', unit: '', cost: '' }); vNew(); }
  else if (a === 'delitem') { saveDraft(); draft.items.splice(Number(t.dataset.idx), 1); vNew(); }
  else if (a === 'delfile') { draft[t.dataset.kind].splice(Number(t.dataset.idx), 1); paintFiles(); }
  else if (a === 'cleardraft') { draft = null; go('#/new'); }
  else if (a === 'file') {
    if (t.dataset.sample) return toast('Sample data has no real file attached.');
    const w = window.open('', '_blank');
    let blob = null;
    try {
      if (API) { const j = await api('file', { ref: app.dataset.ref, id: t.dataset.id }); blob = b64Blob(j.data, j.type); }
      else blob = await fileGet(t.dataset.id);
    } catch (e) { if (w) w.close(); return toast(e.message); }
    if (!blob) { if (w) w.close(); return toast('This file is not stored in this browser.'); }
    const url = URL.createObjectURL(blob);
    if (w) w.location = url; else toast('Allow pop-ups for this site to open files.');
  }
  else if (a === 'print') window.print();
  else if (a === 'dlg-close') dlg.close();
  else if (a === 'signout') { signOutLocal(); lastPull = 0; if (API) { S.requests = []; S.outbox = []; } go('#/admin'); }
  else if (a === 'csv') exportCSV(filtered(), 'admin-it-requests.csv');
  else if (a === 'csv-all') exportCSV(S.requests, 'admin-it-all-requests.csv');
  else if (a === 'adduser') $('#userRows').insertAdjacentHTML('beforeend', userRow({ id: 'u' + uid(), name: '', role: 'processor', email: '' }));
  else if (a === 'deluser') t.closest('tr').remove();
  else if (a === 'reset') ask('Reset sample data?', '<p>This deletes every request, attachment and setting stored in this browser and loads the sample data again.</p>', 'Reset', () => { resetDemo(); });
  else if (a.startsWith('q-')) requesterAct(a);
  else if (a.startsWith('a-') || a === 'custody') adminAct(a);
});
document.addEventListener('submit', (ev) => {
  const f = ev.target;
  if (f.id === 'reqForm') { ev.preventDefault(); submitRequest(); }
  else if (f.dataset.form === 'track') { ev.preventDefault(); const ref = collect(f).ref.toUpperCase(); if (ref) go('#/track/' + encodeURIComponent(ref)); }
  else if (f.dataset.form === 'login') {
    ev.preventDefault(); const v = collect(f);
    if (API) {
      const e = $('#loginErr'), btn = $('button', f);
      sessionStorage.setItem('adminit.me', v.user); sessionStorage.setItem('adminit.pass', v.pass);
      btn.disabled = true; e.hidden = true;
      pullState().then(() => go('#/admin/dashboard')).catch((err) => { signOutLocal(); btn.disabled = false; e.textContent = err.message; e.hidden = false; });
      return;
    }
    if (v.pass !== S.settings.passcode) { const e = $('#loginErr'); e.textContent = 'Wrong passcode.'; e.hidden = false; return; }
    sessionStorage.setItem('adminit.me', v.user); go('#/admin/dashboard');
  }
  else if (f.dataset.form === 'adminfields') { ev.preventDefault(); saveAdminFields(f); }
  else if (f.dataset.form === 'settings') { ev.preventDefault(); saveSettings(f); }
});
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.id === 'sub') { saveDraft(); draft.sub = t.value; draft.errors = {}; vNew(); $('#sub').focus(); }
  else if (t.name === 'c.priority' && $('#urgentBox')) $('#urgentBox').hidden = t.value !== 'Urgent';
  else if (t.name === 'x.departAt' || t.name === 'x.returnAt') paintAvail();
  else if (t.dataset.files === 'admin') {
    const r = findReq(app.dataset.ref), f = t.files[0]; if (!f) return;
    if (!(f.type.startsWith('image/') || f.type === 'application/pdf')) return toast('Only images and PDFs are accepted.');
    if (f.size > S.settings.maxFileMB * 1048576) return toast('That file is larger than ' + S.settings.maxFileMB + ' MB.');
    if (API) {
      try { await saveChain; upsert((await api('attach', Object.assign(cred(), { ref: r.ref, file: { name: f.name, type: f.type, data: await toB64(f) } }))).request); render(); toast('File attached.'); }
      catch (e) { toast('Not attached: ' + e.message); }
      return;
    }
    const id = uid(); await filePut(id, f);
    r.attachments.push({ id, name: f.name, type: f.type, size: f.size, kind: 'admin' });
    audit(r, me.name, 'File attached', f.name); save(); render();
  }
  else if (t.dataset.files) { addFiles(t.dataset.files, t.files); t.value = ''; }
  else if (t.dataset.flt && t.dataset.flt !== 'q') { flt[t.dataset.flt] = t.value; paintRows(); }
});
document.addEventListener('input', (ev) => {
  if (ev.target.dataset.flt === 'q') { flt.q = ev.target.value; paintRows(); }
  else if (ev.target.dataset.i) paintTotals();
});

lastHash = location.hash;
header((location.hash.replace(/^#\/?/, '').split('/')[0]) || '');
app.innerHTML = LOADING;
Promise.resolve().then(boot).then(() => {
  if (API) $('.ftr__note').textContent = 'Requests are stored in the Office Administration Google Sheet.';
  render();
}).catch((e) => {
  app.innerHTML = '<div class="wrap section"><div class="note note--bad" role="alert"><b>The help desk could not load.</b> ' + h(e.message) + '</div><p style="margin-top:16px"><button class="btn" onclick="location.reload()">Try again</button></p></div>';
});

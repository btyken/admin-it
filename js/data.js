/* Admin-It: everything that comes straight from the OFAD proposal PDF.
   Lists here are only the starting values. Once the app has run, the live
   copies sit in Settings and can be edited there without a developer. */

const CAT_ORDER = ['PR', 'RR', 'VTR', 'DTR', 'HUSR', 'GASR'];

const DEFAULT_CATS = {
  PR: {
    name: 'Purchase Request', tag: 'Procurement',
    coverage: 'Office supplies, equipment, furniture, materials, and other purchases',
    subs: [
      ['Office Supplies', 'Bond paper, pens, folders, printer ink, and stationery'],
      ['Office Equipment', 'Printers, computers, monitors, projectors'],
      ['Furniture & Fixtures', 'Office chairs, tables, cabinets, shelves'],
      ['Electrical & Lighting Supplies', 'Bulbs, extension cords, switches, electrical materials'],
      ['IT & Communication Accessories', 'Cables, adapters, routers, computer accessories'],
      ['Safety & Security Supplies', 'First aid supplies, safety signs, locks, security materials'],
      ['Other Purchases', 'Items not covered by the above categories'],
    ],
  },
  RR: {
    name: 'Repair and Maintenance Request', tag: 'Technical and maintenance',
    coverage: 'Plumbing, electrical, AC, facility, equipment, and network repairs',
    subs: [
      ['Plumbing & Water Systems', 'Leaks, clogged drains, faucets, water lines'],
      ['Electrical Systems', 'Faulty outlets, wiring, circuit breakers'],
      ['Air Conditioning & Ventilation', 'AC cleaning, troubleshooting, repair'],
      ['Building & Structural', 'Ceiling, walls, flooring, doors, windows'],
      ['Furniture & Fixtures', 'Damaged chairs, tables, cabinets'],
      ['Office Equipment', 'Printer, photocopier, appliances, equipment repair'],
      ['IT & Network Equipment', 'Internet connectivity, routers, LAN, network devices'],
      ['Other Repairs', 'Other repair concerns not classified above'],
    ],
  },
  VTR: {
    name: 'Vehicle Trip Request', tag: 'Fleet and transportation',
    coverage: 'Company vehicle reservations, official trips, and transportation requirements',
    subs: [
      ['Official Business Trip', 'Meetings, site visits, company-related appointments'],
      ['Inter-Office Transportation', 'Travel between company branches or offices'],
      ['Government & Agency Transactions', 'Trips to BIR, SEC, LGU, LTO, and other agencies'],
      ['Document Delivery & Pick-up', 'Delivery or collection of company documents'],
      ['Personnel Transportation', 'Authorized employee transportation'],
      ['Supplier & Procurement Trip', 'Supplier visits, canvassing, and item collection'],
      ['Banking & Financial Transactions', 'Bank deposits, withdrawals, and other authorized transactions'],
      ['Other Official Trips', 'Other approved company-related travel'],
    ],
  },
  DTR: {
    name: 'Document Transmittal Request', tag: 'Document control',
    coverage: 'Document submission, transfer, retrieval, and tracking',
    subs: [
      ['Document Submission', 'Submission of documents to internal or external recipients'],
      ['Document Transmittal', 'Transfer of physical documents between departments or offices'],
      ['Document Retrieval', 'Requesting the release or retrieval of existing documents'],
      ['Document Pick-up & Collection', 'Collection of documents from external offices or agencies'],
      ['Document Filing & Archiving', 'Filing and proper storage of company records'],
      ['Document Scanning & Digitization', 'Scanning and converting physical documents into digital files'],
      ['Document Copying & Reproduction', 'Photocopying, printing, and reproduction of records'],
      ['Document Binding & Preparation', 'Binding, collating, labeling, and document preparation'],
      ['Other Document Requests', 'Other document-related requests'],
    ],
  },
  HUSR: {
    name: 'Housekeeping & Utility Service Request', tag: 'Housekeeping and utility',
    coverage: 'Office cleaning, garbage collection, and other utility assistance',
    subs: [
      ['General Office Cleaning', 'Workstations, offices, meeting rooms, common areas'],
      ['Garbage Collection & Disposal', 'Waste collection, segregation, disposal'],
      ['Other Housekeeping & Utility Services', 'Other sanitation and utility-related assistance'],
    ],
  },
  GASR: {
    name: 'General Administrative Service Request', tag: 'General administrative operations',
    coverage: 'Liaison and banking assistance, office setup and relocation, event preparation, CCTV review, and other Admin services',
    subs: [
      ['Liaison Officer Assistance', 'Requesting the Liaison Officer for external transactions'],
      ['Banking & Financial Assistance', 'Bank coordination and authorized financial transactions'],
      ['Office Setup & Arrangement', 'Workstation setup, furniture arrangement, office transfers, and moving or relocating office equipment, furniture, and administrative materials'],
      ['Event & Activity Preparation', 'Meetings, fellowship, Bible Study, company activities'],
      ['CCTV Review', 'Review of CCTV footage for incidents, security concerns, or verification. Requires an attached approval from the Department Head.'],
      ['Printing & Administrative Assistance', 'General office assistance not specifically covered by DTR'],
      ['Other Administrative Services', 'Other requests requiring Office Admin intervention'],
    ],
  },
};

/* Section 7: routing guide. */
const GUIDE = [
  ['Buying a new chair', 'PR', ''],
  ['Moving or rearranging chairs', 'GASR', ''],
  ['Repairing a broken chair', 'RR', ''],
  ['Using a company vehicle', 'VTR', ''],
  ['Cleaning an event venue afterwards', 'HUSR', ''],
  ['Setting up an event', 'GASR', ''],
  ['Sending personnel to an agency to process a transaction', 'GASR', 'Liaison Officer Assistance'],
  ['Going to an agency using a company vehicle', 'VTR', ''],
  ['Scanning, copying, or filing documents', 'DTR', ''],
];

/* What the common "description" and "date needed" fields are called per category. */
const COMMON_LABELS = {
  PR: { desc: 'Purpose or justification', date: 'Date needed' },
  RR: { desc: 'Problem description', date: 'Needed fixed by' },
  VTR: { desc: 'Purpose of the trip', date: null }, // taken from the departure date
  DTR: { desc: 'Description or purpose', date: 'Date to be received' },
  HUSR: { desc: 'Description of the work', date: 'Date needed' },
  GASR: { desc: 'Details of request', date: 'Date needed' },
};

/* Section 6, "Requester fills in". showIf gets the chosen subcategory. */
const isSub = (name) => (sub) => sub === name;
const REQ_FIELDS = {
  PR: [
    { key: 'supplier', label: 'Suggested supplier', type: 'text', hint: 'Optional. Attach the quotation below if you have one.' },
    { key: 'delivery', label: 'Delivery location', type: 'text', required: true },
  ],
  RR: [
    { key: 'location', label: 'Exact location', type: 'text', required: true, hint: 'Building, floor, room' },
    { key: 'asset', label: 'Asset or equipment name, or property tag', type: 'text', required: true },
    { key: 'started', label: 'When did the problem start?', type: 'text', required: true },
    { key: 'hazard', label: 'Is it a safety hazard, or does it stop operations?', type: 'yesno', required: true },
    { key: 'schedule', label: 'Preferred schedule or access time', type: 'text' },
    { key: 'contact', label: 'On-site contact person', type: 'text', required: true },
  ],
  VTR: [
    { key: 'route', label: 'Destination(s) and route', type: 'textarea', required: true },
    { key: 'departAt', label: 'Departure date and time', type: 'datetime', required: true },
    { key: 'returnAt', label: 'Expected return', type: 'datetime', required: true },
    { key: 'paxCount', label: 'Number of passengers', type: 'number', required: true },
    { key: 'paxNames', label: 'Passenger names', type: 'textarea', required: true },
    { key: 'pickup', label: 'Pick-up point', type: 'text', required: true },
    { key: 'cargo', label: 'Cargo or items to be carried', type: 'text', hint: 'If any' },
  ],
  DTR: [
    { key: 'docTitle', label: 'Document title', type: 'text', required: true },
    { key: 'docType', label: 'Document type', type: 'text', required: true },
    { key: 'copies', label: 'Number of copies or pages', type: 'text', required: true },
    { key: 'classification', label: 'Classification', type: 'select', options: ['Regular', 'Confidential'], required: true },
    { key: 'senderName', label: 'Sender name', type: 'text', required: true },
    { key: 'senderOffice', label: 'Sender office or company', type: 'text', required: true },
    { key: 'senderAddress', label: 'Sender address', type: 'text' },
    { key: 'senderContact', label: 'Sender contact number', type: 'text' },
    { key: 'recipName', label: 'Recipient name', type: 'text', required: true },
    { key: 'recipOffice', label: 'Recipient office or company', type: 'text', required: true },
    { key: 'recipAddress', label: 'Recipient address', type: 'text' },
    { key: 'recipContact', label: 'Recipient contact number', type: 'text' },
    { key: 'mode', label: 'Mode', type: 'select', options: ['Hand-carry', 'Courier', 'Email', 'Registered mail'], required: true },
    { key: 'ack', label: 'Acknowledgment receipt needed?', type: 'yesno', required: true },
    { key: 'retrDoc', label: 'Document to be retrieved', type: 'text', required: true, showIf: isSub('Document Retrieval') },
    { key: 'retrWhere', label: 'Where it is filed or held', type: 'text', required: true, showIf: isSub('Document Retrieval') },
    { key: 'retrAuth', label: 'Authorization', type: 'text', required: true, showIf: isSub('Document Retrieval'), hint: 'Who authorized the release' },
  ],
  HUSR: [
    { key: 'location', label: 'Location', type: 'text', required: true },
    { key: 'area', label: 'Area or floor', type: 'text', required: true },
    { key: 'preferredAt', label: 'Preferred date and time', type: 'datetime', required: true },
    { key: 'frequency', label: 'Frequency', type: 'select', options: ['One-time', 'Recurring'], required: true },
    { key: 'recurSchedule', label: 'Recurring schedule', type: 'text', hint: 'For example: every Friday, 5 PM' },
    { key: 'instructions', label: 'Special instructions', type: 'textarea' },
  ],
  GASR: [
    { key: 'neededAt', label: 'Time needed', type: 'time' },
    { key: 'eventName', label: 'Event name', type: 'text', required: true, showIf: isSub('Event & Activity Preparation') },
    { key: 'eventAt', label: 'Event date and time', type: 'datetime', required: true, showIf: isSub('Event & Activity Preparation') },
    { key: 'venue', label: 'Venue', type: 'text', required: true, showIf: isSub('Event & Activity Preparation') },
    { key: 'attendees', label: 'Number of attendees', type: 'number', required: true, showIf: isSub('Event & Activity Preparation') },
    { key: 'setup', label: 'Setup needed', type: 'textarea', required: true, showIf: isSub('Event & Activity Preparation'), hint: 'Tables, chairs, sound system, etc.' },
    { key: 'fromLoc', label: 'From location', type: 'text', required: true, showIf: isSub('Office Setup & Arrangement') },
    { key: 'toLoc', label: 'To location', type: 'text', required: true, showIf: isSub('Office Setup & Arrangement') },
    { key: 'itemCount', label: 'Number of items', type: 'number', required: true, showIf: isSub('Office Setup & Arrangement') },
    { key: 'cctvFrom', label: 'Footage from', type: 'datetime', required: true, showIf: isSub('CCTV Review') },
    { key: 'cctvTo', label: 'Footage until', type: 'datetime', required: true, showIf: isSub('CCTV Review') },
    { key: 'cctvCamera', label: 'Camera or area', type: 'text', required: true, showIf: isSub('CCTV Review') },
    { key: 'cctvReason', label: 'Reason for the review', type: 'textarea', required: true, showIf: isSub('CCTV Review') },
  ],
};

/* Section 6, "Admin fills in". */
const ADMIN_FIELDS = {
  PR: [
    { key: 'poNumber', label: 'PO number', type: 'text' },
    { key: 'supplier', label: 'Supplier', type: 'text' },
    { key: 'dateOrdered', label: 'Date ordered', type: 'date' },
    { key: 'dateReceived', label: 'Date received', type: 'date' },
  ],
  RR: [
    { key: 'technician', label: 'Assigned technician or vendor', type: 'text' },
    { key: 'findings', label: 'Findings', type: 'textarea' },
    { key: 'materials', label: 'Materials used', type: 'textarea' },
    { key: 'cost', label: 'Cost (PHP)', type: 'number' },
    { key: 'dateCompleted', label: 'Date completed', type: 'date' },
  ],
  VTR: [
    { key: 'vehicle', label: 'Assigned vehicle (plate number)', type: 'vehicle' },
    { key: 'driver', label: 'Driver', type: 'driver' },
    { key: 'tripTicket', label: 'Trip ticket number', type: 'text' },
    { key: 'odoStart', label: 'Odometer start', type: 'number' },
    { key: 'odoEnd', label: 'Odometer end', type: 'number' },
    { key: 'fuel', label: 'Fuel used (liters)', type: 'number' },
  ],
  DTR: [
    { key: 'tracking', label: 'Tracking number', type: 'text' },
    { key: 'courier', label: 'Messenger or courier', type: 'text' },
    { key: 'dateSent', label: 'Date sent', type: 'date' },
    { key: 'dateReceived', label: 'Date received', type: 'date' },
    { key: 'receiverName', label: 'Receiver name', type: 'text' },
  ],
  HUSR: [
    { key: 'personnel', label: 'Assigned personnel', type: 'text' },
    { key: 'timeStarted', label: 'Time started', type: 'datetime' },
    { key: 'timeFinished', label: 'Time finished', type: 'datetime' },
    { key: 'remarks', label: 'Remarks', type: 'textarea' },
  ],
  GASR: [
    { key: 'actionTaken', label: 'Action taken', type: 'textarea' },
    { key: 'dateCompleted', label: 'Date completed', type: 'date' },
  ],
};

const STATUS_FLOW = ['Submitted', 'For Approval', 'Approved', 'In Progress', 'On Hold', 'Completed', 'Closed'];
const OPEN_STATUSES = ['Submitted', 'For Approval', 'Approved', 'In Progress', 'On Hold'];

const ROLES = {
  processor: 'Admin staff / Processor',
  supervisor: 'Admin Head / Supervisor',
  budget: 'Budget / Finance reviewer',
  sysadmin: 'System Administrator',
};

/* Approval steps. All are recorded in the dashboard: department heads do not log in. */
const STEPS = {
  dh: { label: 'Department Head approval', verb: 'Proof of approval checked', roles: ['processor', 'supervisor', 'sysadmin'] },
  mgmt: { label: 'Management (budget review)', verb: 'Budget reviewed', roles: ['budget', 'supervisor', 'sysadmin'] },
  proc: { label: 'Procurement', verb: 'Procurement cleared', roles: ['processor', 'supervisor', 'sysadmin'] },
};

const SLA_UNITS = { wd: 'working days', h: 'hours', bt: 'days before the trip' };

function defaultSettings() {
  return {
    passcode: 'adminit-demo',
    deskEmail: 'admin.desk@example.com',
    autoCloseDays: 3,
    maxFileMB: 10,
    retentionYears: 5,
    reminderHours: 24,
    departments: ['Office Administration', 'Human Resources', 'Finance & Accounting', 'Marketing', 'Sales', 'Operations', 'Creatives', 'Customer Service', 'IT', 'Warehouse & Logistics'],
    vehicles: [['ABC 1234', 'Van (sample)'], ['XYZ 5678', 'Sedan (sample)'], ['MOTO 01', 'Motorcycle (sample)']],
    drivers: ['Driver 1 (sample)', 'Driver 2 (sample)'],
    users: [
      { id: 'u1', name: 'Admin Staff A (sample)', role: 'processor', email: 'staff.a@example.com' },
      { id: 'u2', name: 'Admin Staff B (sample)', role: 'processor', email: 'staff.b@example.com' },
      { id: 'u3', name: 'Admin Head (sample)', role: 'supervisor', email: 'admin.head@example.com' },
      { id: 'u4', name: 'Finance Reviewer (sample)', role: 'budget', email: 'finance@example.com' },
      { id: 'u5', name: 'System Administrator', role: 'sysadmin', email: 'sysadmin@example.com' },
    ],
    cats: JSON.parse(JSON.stringify(DEFAULT_CATS)),
    routes: { PR: ['dh', 'mgmt', 'proc'], RR: ['dh'], VTR: ['dh'], DTR: ['dh'], HUSR: ['dh'], GASR: ['dh'] },
    sla: {
      PR: { normal: { n: 5, u: 'wd' }, urgent: { n: 2, u: 'wd' } },
      RR: { normal: { n: 5, u: 'wd' }, urgent: { n: 24, u: 'h' } },
      VTR: { normal: { n: 1, u: 'bt' }, urgent: { n: 0, u: 'wd' } },
      DTR: { normal: { n: 1, u: 'wd' }, urgent: { n: 0, u: 'wd' } },
      HUSR: { normal: { n: 1, u: 'wd' }, urgent: { n: 4, u: 'h' } },
      GASR: { normal: { n: 3, u: 'wd' }, urgent: { n: 1, u: 'wd' } },
    },
  };
}

/* Local stand-in for the Apps Script web app, for testing without Google.
   Runs the real apps-script/Code.js with js/data.js and js/core.js, but keeps
   the data in memory instead of a Sheet. Usage: node tools/mock-api.mjs [port]
   Then in the browser console: localStorage.setItem('adminit.api', 'http://127.0.0.1:4851/') */
import http from 'node:http';
import vm from 'node:vm';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => fs.readFileSync(root + p, 'utf8');
const mem = { settings: null, counters: {}, rows: new Map(), mails: [], files: new Map(), cache: {} };
const ctx = vm.createContext({
  console,
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: (k) => mem.cache[k] || null, put: (k, v) => { mem.cache[k] = v; } }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
});
ctx.__DB = {
  settings: () => (mem.settings ? JSON.parse(mem.settings) : null),
  saveSettings: (s) => { mem.settings = JSON.stringify(s); },
  counters: () => JSON.parse(JSON.stringify(mem.counters)),
  saveCounters: (c) => { mem.counters = JSON.parse(JSON.stringify(c)); },
  all: () => [...mem.rows.values()].map((v) => JSON.parse(v)),
  get: (ref) => (mem.rows.has(ref) ? JSON.parse(mem.rows.get(ref)) : null),
  put: (r) => { r.rev = (r.rev || 0) + 1; mem.rows.set(r.ref, JSON.stringify(r)); },
  sendMail: (to) => (/@example\.com$/i.test(to) ? 'Skipped (placeholder address)' : 'Sent (mock)'),
  logMail: (m, result) => { mem.mails.push({ at: new Date().toISOString(), to: m.to, subject: m.subject, body: m.body, ref: m.ref, result }); },
  mails: (n) => mem.mails.slice(-n).reverse(),
  saveFile: (name, type, data) => { const id = 'f' + (mem.files.size + 1); mem.files.set(id, { name, type, data }); return id; },
  readFile: (id) => mem.files.get(id),
};
vm.runInContext(read('js/data.js') + '\n' + read('js/core.js') + '\n' + read('apps-script/Code.js') +
  '\n;globalThis.__mockSetup = () => { const s = defaultSettings(); s.siteUrl = ""; __DB.saveSettings(s); };', ctx, { filename: 'admin-it-backend.js' });
ctx.__mockSetup();

const port = Number(process.argv[2]) || 4851;
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') { res.setHeader('Access-Control-Allow-Headers', '*'); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const out = req.method === 'POST' ? ctx.doPost({ postData: { contents: body } }) : ctx.doGet();
    res.setHeader('Content-Type', 'application/json'); res.end(out.text);
  });
}).listen(port, '127.0.0.1', () => console.log('Admin-It mock API on http://127.0.0.1:' + port + '/  (hourly timer: POST {"action":"__hourly"} is not exposed; data resets on restart)'));

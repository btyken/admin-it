# Admin-It! (prototype)

Centralized Administrative Help Desk of Spartan BTY Inc., for the Office Administration Department.
Built from the OFAD proposal "Admin-It (Centralized Admin Help Desk)".

## Run it

Any static file server works. From this folder:

    python3 -m http.server 4850

Then open http://127.0.0.1:4850

## Admin dashboard sign-in

Pick any name on the sign-in screen. Demo team passcode: `adminit-demo`
(change it in Settings).

## Two modes

`js/config.js` decides where data lives.

- **Local demo** (API_URL empty): data stays in this browser, sample requests are loaded, emails are only listed in Admin > Email log. Settings > Reset sample data restores the samples.
- **Google Sheets** (API_URL = the Apps Script web app URL ending in `/exec`): requests are rows in the "Admin-It" Google Sheet, attachments go to the Drive folder "Admin-It attachments", emails are sent from the Google account that owns the script, and an hourly timer handles auto-close, approval reminders and overdue alerts.

## Google Sheets backend (apps-script/)

1. Create the sheet and script once: `npx @google/clasp create --type sheets --title "Admin-It" --rootDir apps-script`
2. `npm run script:push` (copies `js/data.js` and `js/core.js` in as `Data.js` and `Core.js`, then pushes)
3. In the script editor run `setup` once and accept the permissions. The execution log shows the new team passcode.
4. Deploy as a web app (execute as me, anyone can access) and put the `/exec` URL in `js/config.js`.
5. After the site has an address, run `setSiteUrl("https://...")` so emails link to the tracking page.

Re-run `npm run script:push` whenever `js/data.js`, `js/core.js` or `apps-script/Code.js` changes, then deploy a new version.

Test without Google: `npm run mock-api`, then in the browser console
`localStorage.setItem('adminit.api', 'http://127.0.0.1:4851/')` and reload. Remove the key to go back.

Placeholders to replace in Admin > Settings: departments, vehicles, drivers, dashboard users and their emails (addresses ending in example.com are never emailed).

## Files

- `js/data.js`  categories, subcategories, form fields, routing guide, SLA defaults (from the PDF)
- `js/core.js`  rules shared with the backend: reference numbers, SLA, approvals, vehicle bookings, timed rules
- `js/store.js` storage for both modes, and the sample data
- `apps-script/Code.js` the Google Sheets backend
- `tools/mock-api.mjs` local stand-in for the backend
- `js/app.js`   screens
- `css/app.css` styling, taken from spartanbty.com

// Runs community-reports.js against firestore.rules in the Firestore emulator:
//   npx firebase-tools emulators:exec --only firestore --project demo-tecnav "node tests/reports.test.js"
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PROJECT = 'demo-tecnav';
const EMULATOR = 'http://' + (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8765');
const source = fs.readFileSync(path.join(__dirname, '..', 'community-reports.js'), 'utf8');

function token(uid) {
  const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  return enc({ alg: 'none' }) + '.' + enc({ sub: uid, user_id: uid, aud: PROJECT,
    iss: 'https://securetoken.google.com/' + PROJECT, iat: now, exp: now + 3600 }) + '.';
}

// A phone: the real script with a minimal fake page around it.
function phone(uid) {
  const elements = [];
  const element = () => {
    const el = { style: {}, children: [], listeners: {}, textContent: '',
      appendChild(c) { this.children.push(c); }, setAttribute() {},
      addEventListener(name, fn) { this.listeners[name] = fn; } };
    elements.push(el);
    return el;
  };
  const markers = [];
  const mapwrap = element();
  const storage = { tec_firebase_reports_session: JSON.stringify(
    { access_token: token(uid), expires_at: Math.floor(Date.now() / 1000) + 3000, user: { id: uid } }) };
  const context = {
    TEC_REPORTS_CONFIG: { firebaseApiKey: 'fake-api-key-for-tests', firebaseProjectId: PROJECT },
    localStorage: { getItem: k => storage[k] || null, setItem: (k, v) => { storage[k] = String(v); } },
    document: { createElement: element, body: element(),
      getElementById: id => id === 'mapwrap' ? mapwrap : null },
    map: { on() {}, getBounds: () => ({ getSouth: () => 50, getNorth: () => 51, getWest: () => 4, getEast: () => 5 }) },
    nav: {}, spd: { last: { lat: 50.5, lon: 4.5, t: Date.now() } },
    L: { layerGroup: () => ({ addTo() { return this; }, clearLayers() { markers.length = 0; } }),
      divIcon: o => o,
      marker: ll => ({ bindTooltip() {}, addTo() { markers.push(ll); } }) },
    startNav() {}, crypto: require('crypto').webcrypto, URLSearchParams, setInterval: () => 1,
    fetch: (url, options) => fetch(url.replace('https://firestore.googleapis.com', EMULATOR), options)
  };
  context.window = context;
  vm.runInNewContext(source, context);
  context.startNav();
  const button = text => elements.find(e => e.textContent.includes(text) && e.listeners.click);
  const status = () => elements.map(e => e.textContent).find(t => /signalement|Envoi/.test(t) && !/^Choisissez/.test(t)) || '';
  return {
    markers, status,
    async report(label) {
      mapwrap.children[0].listeners.click();
      await button(label).listeners.click();
      await settle();
    }
  };
}
const settle = () => new Promise(r => setTimeout(r, 1000));

(async () => {
  const a = phone('alice');
  await settle();
  await a.report('Radar mobile');
  assert.match(a.status(), /a été partagé|ont été actualisés/, a.status());

  const b = phone('bob');
  await settle();
  assert.strictEqual(b.markers.length, 1, 'another phone sees the report: ' + b.status());

  await a.report('Accident');
  assert.match(a.status(), /un seul signalement par minute/, a.status());

  const docs = await (await fetch(EMULATOR + '/v1/projects/' + PROJECT + '/databases/(default)/documents/road_reports',
    { headers: { Authorization: 'Bearer owner' } })).json();
  assert.strictEqual(docs.documents.length, 1);
  assert.deepStrictEqual(Object.keys(docs.documents[0].fields).sort(), ['expires_at', 'kind', 'lat', 'lon']);
  console.log('community reports: OK');
})().catch(e => { console.error(e); process.exit(1); });

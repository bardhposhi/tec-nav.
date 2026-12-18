# patchD.py - GPX routes: put .gpx files in the gpx/ folder of the repo, the app lists them next to the lines
import pathlib
missing = 0

def edit(path, pairs):
    global missing
    p = pathlib.Path(path)
    s = p.read_text(encoding='utf-8')
    for old, new in pairs:
        if old in s:
            s = s.replace(old, new)
        else:
            missing += 1
            print('!! NON TROUVE dans', path, ':', old[:70])
    p.write_text(s, encoding='utf-8')

A = 'app/src/main/assets/'

edit(A + 'index.html', [
    ('>v6.8<', '>v6.9<'),
    ('<script src="ux8.js"></script>', '<script src="ux8.js"></script>\n<script src="ux9.js"></script>'),
])
edit(A + 'app.js', [
    ("d.querySelector('.s').textContent = (AGENCIES[r.agency] ? 'TEC ' + AGENCIES[r.agency] + ' · ' : '') + r.id;",
     "d.querySelector('.s').textContent = r.agency === 'GPX' ? 'Itinéraire GPX · ' + r.file : (AGENCIES[r.agency] ? 'TEC ' + AGENCIES[r.agency] + ' · ' : '') + r.id;"),
])
edit(A + 'rt.js', [
    ('function start(line, pattern) {\n    stop();',
     "function start(line, pattern) {\n    stop();\n    if (line.agency === 'GPX') { const g = document.getElementById('rtVeh'), h = document.getElementById('rtEta'); if (g) g.textContent = ''; if (h) h.textContent = ''; return; }"),
])

UX9 = r'''// ux9.js - GPX routes from the gpx/ folder of the GitHub repo
const GPX_BASE = 'https://raw.githubusercontent.com/bardhposhi/tec-nav./main/gpx/';
const GPX_API = 'https://api.github.com/repos/bardhposhi/tec-nav./contents/gpx';
AGENCIES.GPX = 'Mes itinéraires (GPX)';

function hs(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
function rdpLL(pts, eps) {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const k = Math.cos(pts[0][0] * Math.PI / 180), xy = pts.map(function (p) { return [p[1] * 111320 * k, p[0] * 110540]; });
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const ab = stack.pop(), a = ab[0], b = ab[1];
    if (b <= a + 1) continue;
    const dx = xy[b][0] - xy[a][0], dy = xy[b][1] - xy[a][1], L = Math.hypot(dx, dy);
    let best = -1, bd = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L === 0 ? Math.hypot(xy[i][0] - xy[a][0], xy[i][1] - xy[a][1]) : Math.abs(dx * (xy[i][1] - xy[a][1]) - dy * (xy[i][0] - xy[a][0])) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (bd > eps) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter(function (p, i) { return keep[i]; });
}
function parseGpx(text, file) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('XML invalide');
  const all = function (t) { return Array.prototype.slice.call(doc.getElementsByTagName(t)); };
  let pts = all('trkpt'); if (!pts.length) pts = all('rtept');
  const shape = pts.map(function (p) { return [+p.getAttribute('lat'), +p.getAttribute('lon')]; }).filter(function (p) { return isFinite(p[0]) && isFinite(p[1]); });
  if (shape.length < 2) throw new Error('aucun point de trace');
  const ne = doc.querySelector('metadata > name') || doc.querySelector('trk > name') || doc.querySelector('rte > name');
  const wpts = all('wpt').map(function (w) {
    const n = w.getElementsByTagName('name')[0];
    return { lat: +w.getAttribute('lat'), lon: +w.getAttribute('lon'), name: n ? n.textContent.trim() : '' };
  });
  return { name: ne && ne.textContent.trim() ? ne.textContent.trim() : file.replace(/\.gpx$/i, ''), shape: shape, wpts: wpts };
}
function gpxToLine(g, file) {
  const shape = rdpLL(g.shape, 4).map(function (p) { return [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]; });
  const tmp = buildRoute({ shape: shape, stops: [] }), found = [];
  g.wpts.forEach(function (w, i) {
    if (!isFinite(w.lat) || !isFinite(w.lon)) return;
    const pr = project(tmp, w.lat, w.lon, null);
    if (pr && pr.dist <= 80) found.push({ al: pr.along, s: ['gpx' + i, w.name || ('Point ' + (i + 1)), w.lat, w.lon] });
  });
  found.sort(function (a, b) { return a.al - b.al; });
  const pattern = { dir: 0, n: 1, k: 'g' + hs(file + shape.length), shape: shape, stops: found.map(function (x) { return x.s; }) };
  return { id: 'gpx:' + file, short: 'GPX', long: g.name, agency: 'GPX', file: file, patterns: [pattern] };
}
function gpxList() {
  return fetch(GPX_BASE + 'index.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('no index'); return r.json(); })
    .catch(function () {
      return fetch(GPX_API, { cache: 'no-cache' }).then(function (r) { return r.json(); })
        .then(function (a) { return a.filter(function (f) { return /\.gpx$/i.test(f.name); }).map(function (f) { return f.name; }); });
    });
}
function loadGpx() {
  gpxList().then(function (files) {
    return Promise.all(files.map(function (f) {
      return fetch(GPX_BASE + encodeURIComponent(f), { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(function (t) { return gpxToLine(parseGpx(t, f), f); })
        .catch(function () { return null; });
    }));
  }).then(function (lines) {
    lines = lines.filter(Boolean);
    DATA = DATA.filter(function (r) { return r.agency !== 'GPX'; });
    lines.forEach(function (l) { DATA.unshift(l); });
    if (lines.length) { renderChips(); renderList(); }
  }).catch(function () {});
}
const _sdi9 = showDataInfo;
showDataInfo = function (d) { _sdi9(d); loadGpx(); };
if (DATA.length) loadGpx();

const _initTT9 = initTT;
initTT = function (line, pattern) {
  if (line.agency === 'GPX') { tt = { pattern: pattern, data: null, state: 'idle', trips: [], sel: null, manual: false, map: [] }; ttRow().textContent = ''; return; }
  _initTT9(line, pattern);
};
const _startNav9 = startNav;
startNav = function (line, pattern) {
  _startNav9.apply(this, arguments);
  if (line.agency === 'GPX') $('navTitle').textContent = '📍 ' + line.long;
};
const _onFix9 = onFix;
onFix = function () {
  _onFix9.apply(this, arguments);
  if (curLine && curLine.agency === 'GPX' && route && !route.stops.length) { $('stopTxt').textContent = 'Itinéraire GPX'; $('stopSub').textContent = 'pas de points d’arrêt dans le fichier'; }
};
window.__ux9Loaded = true;
// END ux9.js
'''
pathlib.Path(A + 'ux9.js').write_text(UX9, encoding='utf-8')
print('patchD termine, motifs manquants :', missing)

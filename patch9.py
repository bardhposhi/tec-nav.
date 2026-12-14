# patch9.py - compact panel (map >= half of the screen) + speed limits from OpenStreetMap with speed alerts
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

COMPACT = '''<style>
#mapwrap{min-height:50vh}
#panel{padding:6px 12px calc(6px + env(safe-area-inset-bottom));max-height:46vh;overflow-y:auto}
.ico{width:34px;height:34px;font-size:20px;border-radius:9px}
.row{gap:10px;margin-bottom:4px}
.row>div:last-child{min-width:0;flex:1}
.big{font-size:17px;line-height:1.12}
.small{font-size:12px}
#manTxt,#stopTxt,#rtVeh,#rtEta,#ttRow,#devNote,#status,#say,#manSub,#stopSub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rtRow{font-size:12px !important;margin:0 0 4px !important}
#rtRow.open div{white-space:normal}
#ttRow{font-size:13px !important;margin:0 0 4px !important}
#devNote{font-size:12px !important;margin:0 0 4px !important}
#status{font-size:12px;margin:0 0 5px}
.btns{gap:6px}
.btns button{padding:8px 2px;font-size:12px}
#say{font-size:11px;margin-top:3px;min-height:0}
#top{padding:calc(4px + env(safe-area-inset-top)) 8px 4px}
#top .ttl{-webkit-line-clamp:1;font-size:14px}
#top .back{font-size:20px;padding:2px 8px}
</style></head>'''

edit(A + 'index.html', [
    ('>v6.4<', '>v6.5<'),
    ('</head>', COMPACT),
    ('<script src="ux5.js"></script>', '<script src="ux5.js"></script>\n<script src="ux6.js"></script>'),
])

edit(A + 'app.js', [
    ('p => { if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },',
     'p => { window.__gpsSpeed = p.coords.speed; if (!simTimer) onFix(p.coords.latitude, p.coords.longitude, p.coords.accuracy); },'),
])

edit(A + 'ux2.js', [
    ("""'<div style="color:#9aa3b2;margin-top:22px">Données en direct (internet mobile)</div>' +""",
     """'<div style="color:#9aa3b2;margin-top:22px">Alerte vocale de vitesse</div>' +
    '<button id="spdOn" style="' + bs + '">Activée</button><button id="spdOff" style="' + bs + '">Désactivée</button>' +
    '<div style="color:#9aa3b2;margin-top:22px">Données en direct (internet mobile)</div>' +"""),
])

UX6 = r'''// ux6.js - speed limits (OpenStreetMap via Overpass) and speed alerts
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let lim = { state: 'idle', ranges: [] };
let spd = { kmh: null, last: null, lastAlert: 0, on: true };
try { spd.on = localStorage.getItem('tec_spd') !== 'off'; } catch (e) {}

function parseMax(v) {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (/^\d+$/.test(s)) return +s;
  const m = /^(\d+)\s*km\/h$/.exec(s);
  if (m) return +m[1];
  if (s === 'be:urban') return 50;
  if (s === 'be:motorway') return 120;
  return null;
}
function ovFetch(q, i) {
  i = i || 0;
  const c = new AbortController(), t = setTimeout(function () { c.abort(); }, 45000);
  return fetch(OVERPASS[i], { method: 'POST', signal: c.signal, body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
    .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .catch(function (e) { clearTimeout(t); return i + 1 < OVERPASS.length ? ovFetch(q, i + 1) : Promise.reject(e); });
}
function computeLimits(ways) {
  const CELL = 0.002, grid = {};
  ways.forEach(function (w) {
    const v = parseMax(w.tags && w.tags.maxspeed);
    if (v == null || !w.geometry) return;
    for (let i = 0; i < w.geometry.length - 1; i++) {
      const a = w.geometry[i], b = w.geometry[i + 1], sg = { a: [a.lat, a.lon], b: [b.lat, b.lon], v: v };
      const x0 = Math.floor(Math.min(a.lat, b.lat) / CELL), x1 = Math.floor(Math.max(a.lat, b.lat) / CELL);
      const y0 = Math.floor(Math.min(a.lon, b.lon) / CELL), y1 = Math.floor(Math.max(a.lon, b.lon) / CELL);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) (grid[x + ':' + y] = grid[x + ':' + y] || []).push(sg);
    }
  });
  const runs = [];
  for (let s = 0; s <= route.total; s += 25) {
    const p = posAt(route, s), cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL);
    let best = null, bd = 30;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      (grid[(cx + dx) + ':' + (cy + dy)] || []).forEach(function (sg) {
        const d = projSeg([sg.a, sg.b], 0, p[0], p[1]).dist;
        if (d < bd) { bd = d; best = sg.v; }
      });
    }
    const last = runs[runs.length - 1];
    if (last && last.v === best) last.to = s + 25; else runs.push({ v: best, from: s, to: s + 25 });
  }
  for (let i = 1; i < runs.length - 1; i++) if (runs[i].to - runs[i].from < 75) runs[i].v = runs[i - 1].v;   // noise
  const out = [];
  runs.forEach(function (r) {
    const l = out[out.length - 1];
    if (l && l[2] === r.v) l[1] = r.to; else out.push([r.from, r.to, r.v]);
  });
  return out;
}
function limitAt(al) {
  const r = lim.ranges;
  for (let i = 0; i < r.length; i++) if (al >= r[i][0] && al < r[i][1]) return r[i][2];
  return null;
}
function initLimits(pattern) {
  const my = lim = { state: 'loading', ranges: [] };
  const key = 'tec_lim|' + (pattern.k || pattern.stops.length) + '|' + route.pts.length + '|' + Math.round(route.total);
  try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c) { my.ranges = c; my.state = 'ok'; return; } } catch (e) {}
  const pts = []; for (let s = 0; s <= route.total; s += 60) pts.push(posAt(route, s)); pts.push(posAt(route, route.total));
  const chunks = []; for (let i = 0; i < pts.length - 1; i += 90) chunks.push(pts.slice(i, i + 91));
  const ways = {};
  chunks.reduce(function (p, ch) {
    return p.then(function () {
      const coords = ch.map(function (q) { return q[0].toFixed(5) + ',' + q[1].toFixed(5); }).join(',');
      return ovFetch('[out:json][timeout:60];way(around:25,' + coords + ')["highway"]["maxspeed"];out tags geom;');
    }).then(function (j) { (j.elements || []).forEach(function (e) { ways[e.id] = e; }); });
  }, Promise.resolve()).then(function () {
    if (lim !== my) return;
    my.ranges = computeLimits(Object.keys(ways).map(function (k) { return ways[k]; }));
    my.state = 'ok';
    try { localStorage.setItem(key, JSON.stringify(my.ranges)); } catch (e) {}
  }).catch(function () { if (lim === my) my.state = 'err'; });
}

function spdWidget() {
  let w = document.getElementById('spdW');
  if (!w) {
    w = document.createElement('div'); w.id = 'spdW';
    w.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:1200;display:flex;flex-direction:column;align-items:center;gap:4px;pointer-events:none';
    w.innerHTML = '<div id="spdSign" style="width:58px;height:58px;border-radius:50%;background:#fff;border:6px solid #d32f2f;color:#111;font:700 24px/46px system-ui,sans-serif;text-align:center;box-sizing:border-box">–</div>' +
      '<div id="spdNow" style="background:rgba(15,17,21,.88);color:#fff;border-radius:8px;padding:3px 8px;font:600 15px system-ui,sans-serif">– km/h</div>';
    document.getElementById('mapwrap').appendChild(w);
  }
  return w;
}
function onSpeed(lat, lon) {
  spdWidget();
  const now = Date.now();
  let v = null;
  if (typeof simTimer !== 'undefined' && simTimer) v = null; else if (window.__gpsSpeed != null && !isNaN(window.__gpsSpeed)) v = window.__gpsSpeed * 3.6;
  if (v == null && spd.last) { const dt = (now - spd.last.t) / 1000; if (dt > 0.3 && dt < 10) v = hav(spd.last.lat, spd.last.lon, lat, lon) / dt * 3.6; }
  spd.last = { lat: lat, lon: lon, t: now };
  if (v != null) spd.kmh = spd.kmh == null ? v : spd.kmh * 0.5 + v * 0.5;
  const al = nav && nav.along != null ? nav.along : null;
  const limit = lim.state === 'ok' && al != null ? limitAt(al) : null;
  document.getElementById('spdSign').textContent = lim.state === 'loading' ? '…' : (limit != null ? limit : '–');
  const k = spd.kmh == null ? null : Math.round(spd.kmh), el = document.getElementById('spdNow');
  el.textContent = (k == null ? '–' : k) + ' km/h';
  const over = limit != null && k != null && k > limit + 3 && !(nav && nav.offCount >= 3);
  el.style.background = over ? '#d32f2f' : 'rgba(15,17,21,.88)';
  if (over && spd.on && now - spd.lastAlert > 15000) { spd.lastAlert = now; speak('Attention, vitesse limitée à ' + limit); }
}
function setSpd(on) {
  spd.on = on;
  try { localStorage.setItem('tec_spd', on ? 'on' : 'off'); } catch (e) {}
  const a = document.getElementById('spdOn'), b = document.getElementById('spdOff');
  if (a) a.classList.toggle('on', on);
  if (b) b.classList.toggle('on', !on);
}
const _startNav6 = startNav;
startNav = function (line, pattern) {
  _startNav6.apply(this, arguments);
  spd.kmh = null; spd.last = null; spdWidget();
  initLimits(curPattern);
};
const _onFix6 = onFix;
onFix = function (lat, lon) { _onFix6.apply(this, arguments); onSpeed(lat, lon); };
document.addEventListener('click', function (e) { const r = e.target.closest && e.target.closest('#rtRow'); if (r) r.classList.toggle('open'); });
(function () {
  const a = document.getElementById('spdOn'), b = document.getElementById('spdOff');
  if (a) a.onclick = function () { setSpd(true); };
  if (b) b.onclick = function () { setSpd(false); };
  setSpd(spd.on);
})();
window.__ux6Loaded = true;
// END ux6.js
'''
pathlib.Path(A + 'ux6.js').write_text(UX6, encoding='utf-8')
print('patch9 termine, motifs manquants :', missing)

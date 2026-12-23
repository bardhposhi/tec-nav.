// speed.js - speed limits, speed cameras and speed alerts.
// The data (roads.json) is made from OpenStreetMap while the APK is built (osm_data.py): no server is needed.
const LIM_CELL = 0.002;
let lim = { state: 'idle', ranges: [], cams: [] };
let spd = { kmh: null, last: null, lastAlert: 0, on: true };
let camSaid = {};
try { spd.on = localStorage.getItem('tec_spd') !== 'off'; } catch (e) {}

function decodePts(d) {
  const out = [];
  let la = 0, lo = 0;
  for (let i = 0; i < d.length; i += 2) { la += d[i]; lo += d[i + 1]; out.push([la / 1e5, lo / 1e5]); }
  return out;
}

// Spatial index of road segments and roundabout ways.
function indexRoads(data) {
  const grid = new Map();
  data.roads.forEach(function (r) {
    const pts = decodePts(r[2]);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], sg = { pts: [a, b], f: r[0], b: r[1], h: bearing(a[0], a[1], b[0], b[1]) };
      for (let x = Math.floor(Math.min(a[0], b[0]) / LIM_CELL); x <= Math.floor(Math.max(a[0], b[0]) / LIM_CELL); x++) {
        for (let y = Math.floor(Math.min(a[1], b[1]) / LIM_CELL); y <= Math.floor(Math.max(a[1], b[1]) / LIM_CELL); y++) {
          const k = x + ':' + y;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(sg);
        }
      }
    }
  });
  const rings = data.rings.map(function (w) {
    return { nodes: w[0], geometry: decodePts(w[1]).map(p => ({ lat: p[0], lon: p[1] })), tags: w[2] };
  });
  return { grid: grid, cams: data.cams, rings: rings };
}

// Limit of the road the route follows at point p heading h: a number, 0 (not mapped) or null (no road).
function roadLimit(index, p, h) {
  const cx = Math.floor(p[0] / LIM_CELL), cy = Math.floor(p[1] / LIM_CELL);
  let best = null, score = Infinity;
  for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
    (index.grid.get(x + ':' + y) || []).forEach(function (sg) {
      const d = projSeg(sg.pts, 0, p[0], p[1]).dist;
      if (d > 30) return;
      const diff = Math.abs(((sg.h - h + 540) % 360) - 180);
      const along = diff <= 90, off = along ? diff : 180 - diff;
      if (off > 40) return;                       // crossing street
      const s = d + off * 0.2;
      if (s < score) { score = s; best = along ? sg.f : sg.b; }
    });
  }
  return best;
}

// [[from, to, limit or null], ...] in metres along the route.
function limitRanges(route, index) {
  const STEP = 20, runs = [];
  for (let s = 0; s < route.total; s += STEP) {
    const a = posAt(route, s), b = posAt(route, s + STEP);
    const v = roadLimit(index, posAt(route, s + STEP / 2), bearing(a[0], a[1], b[0], b[1])) || null;
    const last = runs[runs.length - 1];
    if (last && last[2] === v) last[1] = s + STEP; else runs.push([s, s + STEP, v]);
  }
  // bridge tiny gaps (junctions) and drop 20-40 m blips
  for (let i = 1; i < runs.length - 1; i++) {
    const len = runs[i][1] - runs[i][0];
    if (len <= 40 || (runs[i][2] == null && len <= 100 && runs[i - 1][2] === runs[i + 1][2])) runs[i][2] = runs[i - 1][2];
  }
  const out = [];
  runs.forEach(function (r) {
    const l = out[out.length - 1];
    if (l && l[2] === r[2]) l[1] = r[1]; else out.push(r);
  });
  return out;
}

function routeCameras(route, index) {
  return index.cams.map(function (c) {
    const pr = project(route, c[0] / 1e5, c[1] / 1e5, null);
    return pr && pr.dist <= 30 ? { along: pr.along, max: c[2] || null } : null;
  }).filter(Boolean);
}

function limitAt(al) {
  const r = lim.ranges.find(x => al >= x[0] && al < x[1]);
  return r ? r[2] : null;
}

let roadData = null;
function loadRoadData() {
  if (!roadData) {
    roadData = fetch('roads.json').then(function (r) {
      if (!r.ok) throw new Error('roads.json ' + r.status);
      return r.json();
    }).then(indexRoads);
    roadData.catch(function () { roadData = null; });
  }
  return roadData;
}

function initLimits() {
  const target = route;
  const my = lim = { state: 'loading', ranges: [], cams: [] };
  camSaid = {};
  loadRoadData().then(function (index) {
    if (lim !== my || route !== target) return;
    my.ranges = limitRanges(target, index);
    my.cams = routeCameras(target, index);
    my.state = 'ok';
  }).catch(function (e) {
    if (lim === my) my.state = 'err';
    console.warn('Speed limits unavailable:', e && e.message);
  });
}

function spdWidget() {
  let w = document.getElementById('spdW');
  if (!w) {
    const box = 'border-radius:8px;padding:3px 8px;font:700 14px system-ui,sans-serif';
    w = document.createElement('div'); w.id = 'spdW';
    w.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:1200;display:flex;flex-direction:column;align-items:flex-start;gap:4px;pointer-events:none';
    w.innerHTML = '<div id="spdSign" style="width:58px;height:58px;border-radius:50%;background:#fff;border:6px solid #d32f2f;color:#111;font:700 22px/46px system-ui,sans-serif;text-align:center;box-sizing:border-box">–</div>' +
      '<div id="spdNow" style="background:rgba(15,17,21,.88);color:#fff;' + box + '">– km/h</div>' +
      '<div id="spdCam" style="display:none;background:#ff9f0a;color:#111;' + box + '"></div>';
    document.getElementById('mapwrap').appendChild(w);
  }
  return w;
}

function onSpeed(lat, lon) {
  spdWidget();
  const now = Date.now(), sim = typeof simTimer !== 'undefined' && !!simTimer, gps = window.__gpsSpeed;
  let v = null;
  if (sim) v = 12 * SIM_SPEEDS[simMode] * 3.6;
  else if (gps != null && gps >= 0 && gps < 75) v = gps * 3.6;
  if (v == null && spd.last) {
    const dt = (now - spd.last.t) / 1000;
    if (dt > 0.3 && dt < 10) { v = hav(spd.last.lat, spd.last.lon, lat, lon) / dt * 3.6; if (v > 250) v = null; }
  }
  spd.last = { lat: lat, lon: lon, t: now };
  if (v != null && (spd.kmh == null || Math.abs(v - spd.kmh) < 45)) spd.kmh = spd.kmh == null ? v : spd.kmh * 0.5 + v * 0.5;
  const off = nav && nav.offCount >= 3, al = nav && nav.along != null && !off ? nav.along : null;
  const limit = al != null ? limitAt(al) : null;
  document.getElementById('spdSign').textContent = lim.state === 'loading' ? '…' : (lim.state === 'err' ? '!' : (limit || '–'));
  const k = spd.kmh == null ? null : Math.round(spd.kmh), el = document.getElementById('spdNow');
  el.textContent = (k == null ? '–' : k) + ' km/h';
  const over = limit != null && k != null && k > limit + 3;
  el.style.background = over ? '#d32f2f' : 'rgba(15,17,21,.88)';
  if (over && spd.on && now - spd.lastAlert > 15000) { spd.lastAlert = now; speak('Attention, vitesse limitée à ' + limit); }
  let near = null;
  if (al != null) lim.cams.forEach(function (c, i) {
    const d = c.along - al;
    if (d > -20 && d < 600 && (!near || d < near.d)) near = { d: d, i: i, max: c.max };
  });
  const cam = document.getElementById('spdCam');
  cam.style.display = near ? 'block' : 'none';
  if (!near) return;
  cam.textContent = '📷 radar ' + Math.max(0, Math.round(near.d / 10) * 10) + ' m' + (near.max ? ' · ' + near.max : '');
  if (near.d >= 0 && near.d <= 400 && !camSaid[near.i] && spd.on) { camSaid[near.i] = 1; speak('Radar fixe dans ' + (Math.round(near.d / 50) * 50) + ' mètres'); }
}

function setSpd(on) {
  spd.on = on;
  try { localStorage.setItem('tec_spd', on ? 'on' : 'off'); } catch (e) {}
  const a = document.getElementById('spdOn'), b = document.getElementById('spdOff');
  if (a) a.classList.toggle('on', on);
  if (b) b.classList.toggle('on', !on);
}

if (typeof window !== 'undefined') {
  const _startNavSpd = startNav;
  startNav = function () {
    _startNavSpd.apply(this, arguments);
    spd.kmh = null; spd.last = null; spdWidget();
    initLimits();
  };
  const _onFixSpd = onFix;
  onFix = function (lat, lon) { _onFixSpd.apply(this, arguments); onSpeed(lat, lon); };
  document.addEventListener('click', function (e) { const r = e.target.closest && e.target.closest('#rtRow'); if (r) r.classList.toggle('open'); });
  const a = document.getElementById('spdOn'), b = document.getElementById('spdOff');
  if (a) a.onclick = function () { setSpd(true); };
  if (b) b.onclick = function () { setSpd(false); };
  setSpd(spd.on);
}

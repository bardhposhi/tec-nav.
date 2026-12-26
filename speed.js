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
  // roundabout arcs cross the direction of the bus line, so roads.json lists them apart
  const arcs = data.rings.filter(w => w[2].junction).map(w => [0, 0, w[1]]);
  data.roads.concat(arcs).forEach(function (r) {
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

// Roads within 30 m of p running in direction h (either way).
function candidates(index, p, h) {
  const cx = Math.floor(p[0] / LIM_CELL), cy = Math.floor(p[1] / LIM_CELL), found = new Map();
  for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
    (index.grid.get(x + ':' + y) || []).forEach(function (sg) {
      if (found.has(sg)) return;
      const pr = projSeg(sg.pts, 0, p[0], p[1]);
      if (pr.dist > 30) return;
      const diff = Math.abs(((sg.h - h + 540) % 360) - 180);
      const off = Math.min(diff, 180 - diff);
      if (off > 50) return;                       // crossing street
      found.set(sg, { sg: sg, cost: pr.dist + off * 0.2, v: diff <= 90 ? sg.f : sg.b,
        at: [sg.pts[0][0] + pr.t * (sg.pts[1][0] - sg.pts[0][0]), sg.pts[0][1] + pr.t * (sg.pts[1][1] - sg.pts[0][1])] });
    });
  }
  return Array.from(found.values()).sort((a, b) => a.cost - b.cost).slice(0, 6);
}

const nodeKey = p => Math.round(p[0] * 1e5) * 1e7 + Math.round(p[1] * 1e5);

// Road nodes to pass to get from segment a to segment b, or null when they are not connected nearby.
function roadPath(index, a, b) {
  if (a === b) return [];
  const goal = new Set(b.pts.map(nodeKey)), seen = new Set();
  const queue = a.pts.map(p => ({ p: p, len: 0, path: [p] }));
  while (queue.length) {
    const q = queue.shift(), k = nodeKey(q.p);
    if (goal.has(k)) return q.path;
    if (seen.has(k)) continue;
    seen.add(k);
    // every segment touching a node is listed in that node's grid cell
    (index.grid.get(Math.floor(q.p[0] / LIM_CELL) + ':' + Math.floor(q.p[1] / LIM_CELL)) || []).forEach(function (sg) {
      const end = nodeKey(sg.pts[0]) === k ? 1 : (nodeKey(sg.pts[1]) === k ? 0 : -1);
      if (end < 0) return;
      const next = sg.pts[end];
      const len = q.len + hav(q.p[0], q.p[1], next[0], next[1]);
      if (len <= 60 || goal.has(nodeKey(next))) queue.push({ p: next, len: len, path: q.path.concat([next]) });
    });
  }
  return null;
}

// Attach a line to the road network: the whole line is matched at once (Viterbi), so a parallel
// or crossing road cannot capture single points (side road next to a motorway).
// Returns the line drawn on the roads and, for each sample, the limit of the road followed.
function matchLine(line, index) {
  const STEP = 15, cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + hav(line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]));
  const route = { pts: line, cum: cum, total: cum[cum.length - 1] };
  const steps = [];
  let prev = [];
  for (let s = 0, last = false; !last; s += STEP) {
    last = s >= route.total;
    const at = Math.min(s, route.total);
    const p = posAt(route, at), a = posAt(route, Math.max(0, at - 10)), b = posAt(route, Math.min(route.total, at + 10));
    const cands = candidates(index, p, bearing(a[0], a[1], b[0], b[1]));
    cands.forEach(function (c) {
      let best = prev.length ? Infinity : 0;
      prev.forEach(function (o) {
        const same = c.sg === o.sg || c.sg.pts.some(x => o.sg.pts.some(y => nodeKey(x) === nodeKey(y)));
        const path = same ? null : roadPath(index, o.sg, c.sg);
        const total = o.total + (same || path ? 0 : 25);
        if (total < best) { best = total; c.from = o; c.path = path; }
      });
      c.total = best + c.cost;
    });
    steps.push({ s: s, p: p, cands: cands });
    prev = cands;
  }
  let pick = null;
  for (let i = steps.length - 1; i >= 0; i--) {
    const st = steps[i];
    st.pick = pick || st.cands.reduce((m, c) => (!m || c.total < m.total ? c : m), null);
    pick = st.pick && st.pick.from;
  }
  const pts = [], limits = [];
  const add = p => { const l = pts[pts.length - 1]; if (!l || hav(l[0], l[1], p[0], p[1]) > 1) pts.push(p); };
  let before = null, v = 0;
  steps.forEach(function (st, i) {
    const c = st.pick;
    let joined = null;
    if (c && before && c.sg !== before.sg) joined = c.path || before.sg.pts.filter(x => c.sg.pts.some(y => nodeKey(x) === nodeKey(y))).slice(0, 1);
    if (joined) joined.forEach(add);
    if (c) add(c.at);
    else if (!i || i === steps.length - 1 || !steps[i - 1].pick) add(st.p);
    v = c ? c.v : 0;
    limits.push({ at: c ? c.at : st.p, v: v || null });
    before = c;
  });
  return { pts: despike(pts, line), limits: limits };
}

// Joining road segments can overshoot a junction and come back: remove those little
// back-and-forth spurs, except where the bus line itself turns back.
function despike(pts, line) {
  const back = (a, b, c) => Math.abs(((bearing(b[0], b[1], c[0], c[1]) - bearing(a[0], a[1], b[0], b[1]) + 540) % 360) - 180) > 110;
  const turns = [];
  for (let i = 1; i < line.length - 1; i++) if (back(line[i - 1], line[i], line[i + 1])) turns.push(line[i]);
  const out = [];
  pts.forEach(function (c) {
    while (out.length > 1) {
      const a = out[out.length - 2], b = out[out.length - 1];
      if (!back(a, b, c) || Math.min(hav(a[0], a[1], b[0], b[1]), hav(b[0], b[1], c[0], c[1])) > 80 ||
          turns.some(t => hav(t[0], t[1], b[0], b[1]) < 40)) break;
      out.pop();
    }
    const last = out[out.length - 1];
    if (!last || hav(last[0], last[1], c[0], c[1]) > 1) out.push(c);
  });
  return out;
}

// [[from, to, limit or null], ...] in metres along the route.
function limitRanges(route, index) {
  const runs = [];
  let from = 0, hint = 0;
  matchLine(route.pts, index).limits.forEach(function (m) {
    const near = scanRoute(route, m.at[0], m.at[1], hint - 30, hint + 80, 0);
    const to = near && near.dist < 40 ? Math.max(from, near.along) : from + 15;
    hint = to;
    if (to <= from) return;
    const last = runs[runs.length - 1];
    if (last && last[2] === m.v) last[1] = to; else runs.push([from, to, m.v]);
    from = to;
  });
  if (runs.length) runs[runs.length - 1][1] = route.total;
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

let roadData = null, roadIndex = null;
let snapOn = true;
try { snapOn = localStorage.getItem('tec_snap') !== 'off'; } catch (e) {}
function loadRoadData() {
  if (!roadData) {
    roadData = fetch('roads.json').then(function (r) {
      if (!r.ok) throw new Error('roads.json ' + r.status);
      return r.json();
    }).then(function (j) { return (roadIndex = indexRoads(j)); });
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

// The route attached to the roads. Turns still come from the original line: the many points
// of real road geometry would turn every bend into an instruction.
function snapRoute(build, pattern, index) {
  const plain = build(pattern);
  const snapped = build(Object.assign({}, pattern, { shape: matchLine(pattern.shape, index).pts }));
  let hint = 0;
  snapped.mans = plain.mans.map(function (m) {
    const p = posAt(plain, m.along), pr = scanRoute(snapped, p[0], p[1], hint - 50, hint + 2000 + m.along - hint, 0);
    hint = pr ? pr.along : m.along;
    return Object.assign({}, m, { along: hint });
  });
  return snapped;
}

function setSnap(on) {
  snapOn = on;
  try { localStorage.setItem('tec_snap', on ? 'on' : 'off'); } catch (e) {}
  document.getElementById('snapOn').classList.toggle('on', on);
  document.getElementById('snapOff').classList.toggle('on', !on);
}

if (typeof window !== 'undefined') {
  const _buildRoute = buildRoute;
  buildRoute = function (pattern) {
    return snapOn && roadIndex ? snapRoute(_buildRoute, pattern, roadIndex) : _buildRoute(pattern);
  };
  loadRoadData().catch(function (e) { console.warn('Road data unavailable:', e && e.message); });

  const anchor = document.getElementById('spdOff');
  if (anchor) {
    const style = anchor.getAttribute('style');
    anchor.insertAdjacentHTML('afterend', '<div style="color:#9aa3b2;margin-top:22px">Coller le tracé à la route (dès la prochaine ligne ouverte)</div>' +
      '<button id="snapOn" style="' + style + '">Oui</button><button id="snapOff" style="' + style + '">Non</button>');
    document.getElementById('snapOn').onclick = function () { setSnap(true); };
    document.getElementById('snapOff').onclick = function () { setSnap(false); };
    setSnap(snapOn);
  }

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

# patchB.py - speed limits v2: robust loading, more OSM tags, retry by tapping, fixed speed cameras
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
    ('>v6.6<', '>v6.7<'),
    ('<script src="ux6.js"></script>', '<script src="ux6.js"></script>\n<script src="ux7.js"></script>'),
])

UX7 = r'''// ux7.js - speed limits v2 (overrides ux6): robust loading, more OSM tags, tap to retry, fixed speed cameras
const MAXTYPE = { 'be:urban': 50, 'be-wal:urban': 50, 'be-vlg:urban': 50, 'be-bru:urban': 30, 'be-wal:rural': 90, 'be-vlg:rural': 70,
  'be:motorway': 120, 'be:living_street': 20, 'be:zone30': 30, 'be-bru:zone30': 30 };
let camSaid = {};

function parseMax(v) {
  if (v == null) return null;
  const s = String(v).trim().toLowerCase();
  if (/^\d+$/.test(s)) return +s;
  let m = /^(\d+)\s*km\/h$/.exec(s);
  if (m) return +m[1];
  if (MAXTYPE[s] != null) return MAXTYPE[s];
  m = /^[a-z-]+:(\d+)$/.exec(s);
  if (m && +m[1] <= 130) return +m[1];
  return null;
}
function limitOf(t) {
  if (!t) return null;
  const keys = ['maxspeed', 'maxspeed:forward', 'zone:maxspeed', 'maxspeed:type'];
  for (let i = 0; i < keys.length; i++) { const v = parseMax(t[keys[i]]); if (v != null) return v; }
  return null;
}
function ovFetch(q, i) {
  i = i || 0;
  const c = new AbortController(), t = setTimeout(function () { c.abort(); }, 30000);
  return fetch(OVERPASS[i], { method: 'POST', signal: c.signal, body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
    .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (j) {
      if (j.remark && /error|timed out|too many|rate/i.test(j.remark)) throw new Error('Overpass : ' + String(j.remark).slice(0, 50));
      return j;
    })
    .catch(function (e) { clearTimeout(t); return i + 1 < OVERPASS.length ? ovFetch(q, i + 1) : Promise.reject(e); });
}
function computeLimits(ways) {
  const CELL = 0.002, grid = {};
  ways.forEach(function (w) {
    const v = limitOf(w.tags);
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
    let best = null, bd = 45;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      (grid[(cx + dx) + ':' + (cy + dy)] || []).forEach(function (sg) {
        const d = projSeg([sg.a, sg.b], 0, p[0], p[1]).dist;
        if (d < bd) { bd = d; best = sg.v; }
      });
    }
    const last = runs[runs.length - 1];
    if (last && last.v === best) last.to = s + 25; else runs.push({ v: best, from: s, to: s + 25 });
  }
  for (let i = 1; i < runs.length - 1; i++) if (runs[i].to - runs[i].from < 75) runs[i].v = runs[i - 1].v;
  const out = [];
  runs.forEach(function (r) {
    const l = out[out.length - 1];
    if (l && l[2] === r.v) l[1] = r.to; else out.push([r.from, r.to, r.v]);
  });
  return out;
}
function ovQuery(ch) {
  const c = ch.map(function (q) { return q[0].toFixed(5) + ',' + q[1].toFixed(5); }).join(',');
  return '[out:json][timeout:60];(way(around:25,' + c + ')["highway"][~"^(maxspeed|zone:maxspeed|maxspeed:type|maxspeed:forward)$"~"."];' +
    'node(around:40,' + c + ')["highway"="speed_camera"];);out tags geom;';
}
function initLimits(pattern) {
  camSaid = {};
  const key = 'tec_lim2|' + (pattern.k || pattern.stops.length) + '|' + route.pts.length + '|' + Math.round(route.total);
  const my = lim = { state: 'loading', ranges: [], cams: [], msg: 'limites…', key: key };
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    if (c && c.r) { my.ranges = c.r; my.cams = c.c || []; my.state = 'ok'; my.msg = ''; return; }
  } catch (e) {}
  const pts = []; for (let s = 0; s <= route.total; s += 60) pts.push(posAt(route, s)); pts.push(posAt(route, route.total));
  const chunks = []; for (let i = 0; i < pts.length - 1; i += 150) chunks.push(pts.slice(i, i + 151));
  const ways = {}, cams = {}; let fails = 0, lastErr = '';
  chunks.reduce(function (p, ch) {
    return p.then(function () {
      return ovFetch(ovQuery(ch)).then(function (j) {
        (j.elements || []).forEach(function (e) { if (e.type === 'node') cams[e.id] = e; else ways[e.id] = e; });
      }).catch(function (e) { fails++; lastErr = String((e && e.message) || e); });
    });
  }, Promise.resolve()).then(function () {
    if (lim !== my) return;
    my.ranges = computeLimits(Object.keys(ways).map(function (k) { return ways[k]; }));
    my.cams = Object.keys(cams).map(function (k) {
      const n = cams[k], pr = project(route, n.lat, n.lon, null);
      return pr && pr.dist <= 40 ? { along: pr.along, max: parseMax(n.tags && n.tags.maxspeed) } : null;
    }).filter(Boolean);
    const known = my.ranges.some(function (r) { return r[2] != null; });
    if (fails) { my.state = known ? 'ok' : 'err'; my.msg = 'limites incomplètes : ' + lastErr + ' · touchez pour réessayer'; return; }
    my.state = 'ok';
    my.msg = known ? '' : 'aucune limite dans OSM ici';
    if (known) { try { localStorage.setItem(key, JSON.stringify({ r: my.ranges, c: my.cams })); } catch (e) {} }
  });
}

function spdWidget() {
  let w = document.getElementById('spdW');
  if (!w) {
    w = document.createElement('div'); w.id = 'spdW';
    w.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:1200;display:flex;flex-direction:column;align-items:flex-start;gap:4px;max-width:70%';
    w.innerHTML = '<div id="spdSign" style="width:58px;height:58px;border-radius:50%;background:#fff;border:6px solid #d32f2f;color:#111;font:700 24px/46px system-ui,sans-serif;text-align:center;box-sizing:border-box">–</div>' +
      '<div id="spdNow" style="background:rgba(15,17,21,.88);color:#fff;border-radius:8px;padding:3px 8px;font:600 15px system-ui,sans-serif">– km/h</div>' +
      '<div id="spdCam" style="display:none;background:#ff9f0a;color:#111;border-radius:8px;padding:3px 8px;font:700 14px system-ui,sans-serif"></div>' +
      '<div id="spdMsg" style="display:none;background:rgba(15,17,21,.88);color:#ffd60a;border-radius:6px;padding:2px 6px;font:11px system-ui,sans-serif"></div>';
    w.onclick = function () {
      if (!curPattern || !route) return;
      try { localStorage.removeItem(lim.key); } catch (e) {}
      initLimits(curPattern);
    };
    document.getElementById('mapwrap').appendChild(w);
  }
  return w;
}
function onSpeed(lat, lon) {
  spdWidget();
  const now = Date.now(), sim = typeof simTimer !== 'undefined' && !!simTimer;
  let v = null;
  if (sim) v = 12 * SIM_SPEEDS[simMode] * 3.6;
  else if (window.__gpsSpeed != null && !isNaN(window.__gpsSpeed) && window.__gpsSpeed >= 0 && window.__gpsSpeed < 75) {
    v = window.__gpsSpeed * 3.6;
  }
  if (v == null && spd.last) {
    const dt = (now - spd.last.t) / 1000;
    if (dt > 0.3 && dt < 10) { v = hav(spd.last.lat, spd.last.lon, lat, lon) / dt * 3.6; if (v > 250) v = null; }
  }
  spd.last = { lat: lat, lon: lon, t: now };
  if (v != null) {
    if (spd.kmh == null || Math.abs(v - spd.kmh) < 45) spd.kmh = spd.kmh == null ? v : spd.kmh * 0.7 + v * 0.3;
  }
  const off = nav && nav.offCount >= 3, al = nav && nav.along != null ? nav.along : null;
  const limit = lim.state !== 'loading' && al != null && !off ? limitAt(al) : null;
  document.getElementById('spdSign').textContent = lim.state === 'loading' ? '…' : (limit != null ? limit : (lim.state === 'err' ? '!' : '–'));
  const k = spd.kmh == null ? null : Math.round(spd.kmh), el = document.getElementById('spdNow');
  el.textContent = (k == null ? '–' : k) + ' km/h';
  const over = limit != null && k != null && k > limit + 3;
  el.style.background = over ? '#d32f2f' : 'rgba(15,17,21,.88)';
  if (over && spd.on && now - spd.lastAlert > 15000) { spd.lastAlert = now; speak('Attention, vitesse limitée à ' + limit); }
  const msg = document.getElementById('spdMsg');
  msg.style.display = lim.msg ? 'block' : 'none'; msg.textContent = lim.msg || '';
  let nc = null;
  if (!off && al != null) (lim.cams || []).forEach(function (c, i) {
    const d = c.along - al;
    if (d > -20 && d < 600 && (!nc || d < nc.d)) nc = { d: d, i: i, c: c };
  });
  const cam = document.getElementById('spdCam');
  if (nc) {
    cam.style.display = 'block'; cam.textContent = '📷 radar ' + Math.max(0, Math.round(nc.d / 10) * 10) + ' m' + (nc.c.max ? ' · ' + nc.c.max : '');
    if (nc.d <= 400 && nc.d >= 0 && !camSaid[nc.i] && spd.on) { camSaid[nc.i] = 1; speak('Radar fixe dans ' + (Math.round(nc.d / 50) * 50) + ' mètres'); }
  } else cam.style.display = 'none';
}
window.__ux7Loaded = true;
// END ux7.js
'''
pathlib.Path(A + 'ux7.js').write_text(UX7, encoding='utf-8')
print('patchB termine, motifs manquants :', missing)

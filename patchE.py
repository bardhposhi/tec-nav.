# patchE.py - speed limits v3 (simple bbox queries, clear errors), auto-zoom, minimal panel with pop-up, GPX menu, quota-friendly live data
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
    ('>v6.9<', '>v7.0<'),
    ('</head>', '<style>#panel.min #rtRow,#panel.min #ttRow,#panel.min #devNote,#panel.min #status,#panel.min .btns,#panel.min #say{display:none !important} '
                '.btns button{height:32px;padding:0 2px;font-size:12px;white-space:nowrap;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:4px}</style></head>'),
    ('<script src="ux9.js"></script>', '<script src="ux9.js"></script>\n<script src="ux10.js"></script>'),
])
edit(A + 'app.js', [
    ('if (moved > 35) map.panTo(projected, { animate: false });',
     'const z = window.__navZoom || Math.max(map.getZoom(), 16); '
     'if (z !== map.getZoom() || moved > 35) map.setView(projected, z, { animate: false });'),
])
edit(A + 'rt.js', [
    ("throw new Error('HTTP ' + r.status + hint);",
     "let bm = ''; try { bm = (await r.text()).replace(/\\s+/g, ' ').slice(0, 90); } catch (e) {}\n      throw new Error('HTTP ' + r.status + hint + (bm ? ' : ' + bm : ''));"),
    ('Date.now() - (window.__lastVp || 0) < DL.vp - 500) { render(); return; }',
     'Date.now() - (window.__lastVp || 0) < DL.vp - 500 || (window.__idle && window.__idle())) { render(); return; }'),
    ("if (!live) { a.textContent = '📡 Direct désactivé'; return; }",
     "if (!live) { a.textContent = '📡 Direct désactivé'; return; }\n    if (window.__idle && window.__idle()) { a.textContent = '📡 Direct en pause (inactif) · touchez l’écran'; return; }"),
])
edit(A + 'ux9.js', [
    ("AGENCIES.GPX = 'Mes itinéraires (GPX)';",
     "(function () { const old = Object.assign({}, AGENCIES); Object.keys(AGENCIES).forEach(function (k) { delete AGENCIES[k]; }); AGENCIES.GPX = 'Mes GPX'; Object.assign(AGENCIES, old); })();"),
])
edit(A + 'ux2.js', [
    ("""'<button id="setDev" style="' + bs + ';margin-top:18px">🚧 Déviations (liste / ajouter)</button>' +""",
     """'<button id="setGpx" style="' + bs + ';margin-top:18px">📍 Mes itinéraires GPX</button>' +
    '<button id="setDev" style="' + bs + ';margin-top:18px">🚧 Déviations (liste / ajouter)</button>' +"""),
    ("""'<div style="color:#9aa3b2;margin-top:22px">Fond de carte</div>' +""",
     """'<div style="color:#9aa3b2;margin-top:22px">Zoom automatique</div>' +
    '<button id="azOn" style="' + bs + '">Activé</button><button id="azOff" style="' + bs + '">Désactivé</button>' +
    '<div style="color:#9aa3b2;margin-top:22px">Fond de carte</div>' +"""),
])

UX10 = r'''// ux10.js - speed limits v3, auto-zoom, minimal panel with pop-up, GPX menu, idle pause
// ---------- speed limits v3: simple bbox queries, clear error messages ----------
function hostOf(i) { return OVERPASS[i].replace(/^https?:\/\//, '').split('/')[0]; }
function parseOverpassBody(txt) {
  const body = txt.replace(/^\uFEFF/, '').trim();
  if (body.charAt(0) === '{') return JSON.parse(body);
  if (body.charAt(0) !== '<') throw new Error('réponse Overpass invalide');
  const xml = new DOMParser().parseFromString(body, 'application/xml');
  if (xml.getElementsByTagName('parsererror').length) throw new Error('réponse XML Overpass invalide');
  const remark = xml.getElementsByTagName('remark')[0];
  if (remark && remark.textContent.trim()) throw new Error(remark.textContent.trim().slice(0, 100));
  const elements = [];
  Array.prototype.forEach.call(xml.getElementsByTagName('*'), function (el) {
    const type = el.tagName.toLowerCase();
    if (type !== 'node' && type !== 'way') return;
    const item = { type: type, id: el.getAttribute('id'), tags: {} };
    if (type === 'node') {
      item.lat = Number(el.getAttribute('lat'));
      item.lon = Number(el.getAttribute('lon'));
    } else {
      item.geometry = [];
    }
    Array.prototype.forEach.call(el.children, function (child) {
      const name = child.tagName.toLowerCase();
      if (name === 'tag') item.tags[child.getAttribute('k')] = child.getAttribute('v');
      if (type === 'way' && name === 'nd' && child.hasAttribute('lat') && child.hasAttribute('lon')) {
        item.geometry.push({ lat: Number(child.getAttribute('lat')), lon: Number(child.getAttribute('lon')) });
      }
    });
    elements.push(item);
  });
  return { elements: elements };
}
function ovGet(q, errs, i) {
  i = i || 0;
  const c = new AbortController(), t = setTimeout(function () { c.abort(); }, 25000);
  return fetch(OVERPASS[i] + '?data=' + encodeURIComponent(q), { signal: c.signal })
    .then(function (r) { clearTimeout(t); return r.text().then(function (txt) { return { r: r, txt: txt.trim() }; }); })
    .then(function (o) {
      if (!o.r.ok) throw new Error(hostOf(i) + ' HTTP ' + o.r.status + ' ' + o.txt.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 60));
      const j = parseOverpassBody(o.txt);
      if (j.remark && /error|timed out|too many|rate/i.test(j.remark)) throw new Error(hostOf(i) + ' ' + String(j.remark).slice(0, 50));
      if (i > 0) OVERPASS.unshift(OVERPASS.splice(i, 1)[0]);
      return j;
    })
    .catch(function (e) {
      clearTimeout(t); errs.push(String((e && e.name === 'AbortError') ? hostOf(i) + ' délai dépassé' : ((e && e.message) || e)));
      return i + 1 < OVERPASS.length ? ovGet(q, errs, i + 1) : Promise.reject(new Error(errs.slice(-2).join(' | ')));
    });
}
function tileQuery(b) {
  return '[out:json][timeout:25][bbox:' + b.map(function (x) { return x.toFixed(4); }).join(',') + '];' +
    '(way["highway"]["maxspeed"];way["highway"]["zone:maxspeed"];way["highway"]["maxspeed:type"];node["highway"="speed_camera"];);out tags geom;';
}
function routeFingerprint() {
  let hash = 2166136261;
  route.pts.forEach(function (p) {
    const point = p[0].toFixed(5) + ',' + p[1].toFixed(5) + ';';
    for (let i = 0; i < point.length; i++) {
      hash ^= point.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  });
  return (hash >>> 0).toString(36);
}
function initLimits(pattern) {
  camSaid = {};
  const key = 'tec_lim3|' + routeFingerprint();
  const my = lim = { state: 'loading', ranges: [], cams: [], msg: 'limites…', key: key };
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    if (c && c.r) { my.ranges = c.r; my.cams = c.c || []; my.state = 'ok'; my.msg = ''; return; }
  } catch (e) {}
  const TLAT = 0.025, TLON = 0.04, seen = {}, tiles = [];
  for (let s = 0; s <= route.total; s += 150) {
    const p = posAt(route, s), ty = Math.floor(p[0] / TLAT), tx = Math.floor(p[1] / TLON), k = ty + ':' + tx;
    if (!seen[k]) { seen[k] = 1; tiles.push([ty * TLAT - 0.0004, tx * TLON - 0.0006, (ty + 1) * TLAT + 0.0004, (tx + 1) * TLON + 0.0006]); }
  }
  const ways = {}, cams = {}, errs = []; let fails = 0, lastErr = '', done = 0;
  tiles.slice(0, 40).reduce(function (p, b) {
    return p.then(function () {
      my.msg = 'limites… ' + (++done) + '/' + Math.min(tiles.length, 40);
      return ovGet(tileQuery(b), errs).then(function (j) {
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
    if (fails) {
      my.state = known ? 'ok' : 'err';
      my.msg = 'limites indisponibles · touchez pour réessayer';
      console.warn('Overpass speed-limit query failed:', lastErr);
      return;
    }
    my.state = 'ok';
    my.msg = known ? '' : 'aucune limite dans OSM ici';
    if (known) { try { localStorage.setItem(key, JSON.stringify({ r: my.ranges, c: my.cams })); } catch (e) {} }
  });
}

// ---------- auto-zoom like Google Maps / Waze ----------
let autoZoom = true, zoomAt = 0;
try { autoZoom = localStorage.getItem('tec_az') !== 'off'; } catch (e) {}
function wantZoom() {
  const v = spd.kmh == null ? 0 : spd.kmh;
  let z = v < 20 ? 18 : (v < 45 ? 17 : (v < 75 ? 16 : 15));
  if (route && route.mans && nav && nav.along != null) {
    const m = route.mans.find(function (x) { return x.along > nav.along - 10; });
    if (m && m.along - nav.along < 160) z = Math.min(19, z + 1);
  }
  return z;
}
function setAz(on) {
  autoZoom = on;
  try { localStorage.setItem('tec_az', on ? 'on' : 'off'); } catch (e) {}
  const a = document.getElementById('azOn'), b = document.getElementById('azOff');
  if (a) a.classList.toggle('on', on);
  if (b) b.classList.toggle('on', !on);
  if (!on) window.__navZoom = 0;
}

// ---------- minimal panel: maneuver + next stop, details pop up on tap or when off the line ----------
let panelTimer = null, wasOff = false;
function openPanel(keep) {
  const p = document.getElementById('panel');
  p.classList.remove('min'); clearTimeout(panelTimer);
  if (!keep) panelTimer = setTimeout(function () { if (!(nav && nav.offCount >= 3)) p.classList.add('min'); }, 10000);
}
function closePanel() { clearTimeout(panelTimer); document.getElementById('panel').classList.add('min'); }

// ---------- late / early chip on the map ----------
function syncChip() {
  let c = document.getElementById('lateChip');
  if (!c) {
    c = document.createElement('div'); c.id = 'lateChip';
    c.style.cssText = 'position:absolute;right:8px;top:54px;z-index:1200;display:none;background:rgba(15,17,21,.88);border-radius:8px;padding:3px 8px;font:700 14px system-ui,sans-serif';
    document.getElementById('mapwrap').appendChild(c);
  }
  const t = document.getElementById('ttRow'), s = t && t.firstElementChild;
  if (s && /heure|retard|avance/.test(s.textContent)) { c.textContent = s.textContent; c.style.color = s.style.color; c.style.display = 'block'; }
  else c.style.display = 'none';
}

// ---------- GPX list from the settings menu ----------
function openGpxList() {
  document.getElementById('setOv').style.display = 'none';
  if (!document.getElementById('s-nav').classList.contains('hidden')) document.getElementById('navBack').onclick();
  show('s-list'); agencyFilter = 'GPX'; renderChips(); renderList();
  if (!DATA.some(function (r) { return r.agency === 'GPX'; })) {
    document.getElementById('items').innerHTML = '<div class="msg">Aucun fichier GPX trouvé. Ajoutez des fichiers .gpx dans le dossier gpx/ du dépôt GitHub, puis rouvrez l’application.</div>';
  }
}

// ---------- idle pause (saves the daily call quota of the live API) ----------
window.__touch = Date.now();
['touchstart', 'click'].forEach(function (ev) { document.addEventListener(ev, function () { window.__touch = Date.now(); }, true); });
window.__idle = function () { return Date.now() - window.__touch > 600000 && (spd.kmh == null || spd.kmh < 3); };

const _startNav10 = startNav;
startNav = function () { _startNav10.apply(this, arguments); window.__navZoom = autoZoom ? 17 : 0; wasOff = false; closePanel(); syncChip(); };
const _onFix10 = onFix;
onFix = function () {
  _onFix10.apply(this, arguments);
  if (autoZoom && follow && !window.__devEdit && Date.now() - zoomAt > 3500) {
    const z = wantZoom();
    if (z !== window.__navZoom) { window.__navZoom = z; zoomAt = Date.now(); }
  }
  const off = !!(nav && nav.offCount >= 3);
  if (off && !wasOff) openPanel(true);
  if (!off && wasOff) openPanel();
  wasOff = off;
};
(function () {
  document.querySelectorAll('#panel .row').forEach(function (r) {
    r.addEventListener('click', function () { if (document.getElementById('panel').classList.contains('min')) openPanel(); else closePanel(); });
  });
  document.getElementById('panel').addEventListener('click', function (e) {
    if (!e.target.closest('.row') && !document.getElementById('panel').classList.contains('min') && !(nav && nav.offCount >= 3)) openPanel();
  });
  const g = document.getElementById('setGpx'); if (g) g.onclick = openGpxList;
  const a = document.getElementById('azOn'), b = document.getElementById('azOff');
  if (a) a.onclick = function () { setAz(true); };
  if (b) b.onclick = function () { setAz(false); };
  setAz(autoZoom);
  setInterval(syncChip, 1500);
  const hb = window.handleBack;
  window.handleBack = function () { return hb ? hb() : false; };
})();
window.__ux10Loaded = true;
// END ux10.js
'''
pathlib.Path(A + 'ux10.js').write_text(UX10, encoding='utf-8')
print('patchE termine, motifs manquants :', missing)

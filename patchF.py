# patchF.py - navigate to an address: search (Photon / Nominatim), route (OSRM), automatic re-routing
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
    ('>v7.0<', '>v7.1<'),
    ('<script src="ux10.js"></script>', '<script src="ux10.js"></script>\n<script src="ux11.js"></script>'),
])
edit(A + 'rt.js', [
    ("if (line.agency === 'GPX') { const g = document.getElementById('rtVeh')",
     "if (line.agency === 'GPX' || line.agency === 'ADDR') { const g = document.getElementById('rtVeh')"),
])
edit(A + 'ux2.js', [
    ("""'<button id="setGpx" style="' + bs + ';margin-top:18px">📍 Mes itinéraires GPX</button>' +""",
     """'<button id="setAddr" style="' + bs + ';margin-top:18px">🔎 Naviguer vers une adresse</button>' +
    '<button id="setGpx" style="' + bs + ';margin-top:18px">📍 Mes itinéraires GPX</button>' +"""),
])

UX11 = r'''// ux11.js - navigate to an address
const PHOTON = 'https://photon.komoot.io/api/';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const ROUTERS = ['https://routing.openstreetmap.de/routed-car/route/v1/driving/', 'https://router.project-osrm.org/route/v1/driving/'];
let addrDest = null, lastReroute = 0, addrTimer = null, addrSeq = 0;

function ctxBias() { return spd.last ? [spd.last.lat, spd.last.lon] : [50.7, 4.6]; }
function labelOf(p) {
  const street = p.street ? p.street + (p.housenumber ? ' ' + p.housenumber : '') : '';
  const parts = [p.name && p.name !== p.street ? p.name : '', street, [p.postcode, p.city || p.town || p.village].filter(Boolean).join(' '), p.country];
  return parts.filter(Boolean).join(', ');
}
function searchAddr(q) {
  const b = ctxBias();
  return fetch(PHOTON + '?q=' + encodeURIComponent(q) + '&limit=7&lang=fr&lat=' + b[0].toFixed(4) + '&lon=' + b[1].toFixed(4))
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (j) {
      return (j.features || []).map(function (f) { return { label: labelOf(f.properties || {}), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }; }).filter(function (x) { return x.label; });
    })
    .catch(function () {
      return fetch(NOMINATIM + '?format=jsonv2&limit=7&accept-language=fr&q=' + encodeURIComponent(q))
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (a) { return a.map(function (x) { return { label: x.display_name, lat: +x.lat, lon: +x.lon }; }); });
    });
}
function getOrigin() {
  if (spd.last && Date.now() - spd.last.t < 60000) return Promise.resolve([spd.last.lat, spd.last.lon]);
  return new Promise(function (ok, ko) {
    if (!navigator.geolocation) return ko(new Error('GPS indisponible'));
    navigator.geolocation.getCurrentPosition(function (p) { ok([p.coords.latitude, p.coords.longitude]); },
      function () { ko(new Error('position GPS indisponible')); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 20000 });
  });
}
function osrmRoute(o, d, i) {
  i = i || 0;
  const url = ROUTERS[i] + o[1].toFixed(5) + ',' + o[0].toFixed(5) + ';' + d.lon.toFixed(5) + ',' + d.lat.toFixed(5) + '?overview=full&geometries=geojson';
  return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (j) { if (!j.routes || !j.routes[0]) throw new Error('aucun itinéraire'); return j.routes[0]; })
    .catch(function (e) { return i + 1 < ROUTERS.length ? osrmRoute(o, d, i + 1) : Promise.reject(e); });
}
function addrLine(r, d) {
  const pts = rdpLL(r.geometry.coordinates.map(function (c) { return [c[1], c[0]]; }), 4).map(function (p) { return [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]; });
  const pat = { dir: 0, n: 1, k: 'a' + hs(d.label + pts.length), shape: pts, stops: [['dest', d.label, d.lat, d.lon]] };
  return { id: 'addr:' + hs(d.label), short: '📍', long: d.label, agency: 'ADDR', file: d.label, patterns: [pat] };
}
function goTo(d) {
  const msg = document.getElementById('addrMsg');
  msg.textContent = 'Calcul de l’itinéraire…';
  return getOrigin().then(function (o) { return osrmRoute(o, d); }).then(function (r) {
    addrDest = d; lastReroute = Date.now();
    try {
      const rec = (JSON.parse(localStorage.getItem('tec_addr') || '[]')).filter(function (x) { return x.label !== d.label; });
      rec.unshift(d); localStorage.setItem('tec_addr', JSON.stringify(rec.slice(0, 6)));
    } catch (e) {}
    document.getElementById('addrOv').style.display = 'none';
    pickLine(addrLine(r, d));
  }).catch(function (e) { msg.textContent = 'Impossible : ' + ((e && e.message) || e); });
}
function rerouteAddr() {
  if (!addrDest || !spd.last) return;
  lastReroute = Date.now();
  speak('Recalcul de l’itinéraire');
  osrmRoute([spd.last.lat, spd.last.lon], addrDest).then(function (r) { pickLine(addrLine(r, addrDest)); }).catch(function () {});
}

function showResults(list) {
  const el = document.getElementById('addrRes');
  el.innerHTML = '';
  list.forEach(function (d) {
    const b = document.createElement('button');
    b.style.cssText = 'display:block;width:100%;text-align:left;padding:12px;margin:0 0 8px;border-radius:10px;border:1px solid #2a2f3a;background:#1a1d24;color:#fff;font-size:15px';
    b.textContent = d.label; b.onclick = function () { goTo(d); };
    el.appendChild(b);
  });
}
function recents() { try { return JSON.parse(localStorage.getItem('tec_addr') || '[]'); } catch (e) { return []; } }
function openAddr() {
  const so = document.getElementById('setOv'); if (so) so.style.display = 'none';
  let ov = document.getElementById('addrOv');
  if (!ov) {
    ov = document.createElement('div'); ov.id = 'addrOv';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99995;background:#0f1115;color:#fff;padding:16px;overflow:auto;font-family:system-ui,sans-serif';
    ov.innerHTML = '<h1 style="font-size:22px;margin:0 0 12px">🔎 Naviguer vers une adresse</h1>' +
      '<input id="addrIn" type="search" autocomplete="off" placeholder="Rue, numéro, ville…" style="width:100%;padding:12px;border-radius:12px;border:1px solid #2a2f3a;background:#1a1d24;color:#fff;font-size:17px">' +
      '<div id="addrMsg" style="color:#ff9f0a;font-size:13px;margin:8px 0;min-height:16px"></div><div id="addrRes"></div>' +
      '<button id="addrClose" style="padding:12px 16px;border-radius:10px;border:1px solid #2a2f3a;background:#1a1d24;color:#fff;font-size:15px;margin-top:8px">Fermer</button>';
    document.body.appendChild(ov);
    document.getElementById('addrClose').onclick = function () { ov.style.display = 'none'; };
    document.getElementById('addrIn').addEventListener('input', function () {
      clearTimeout(addrTimer);
      const q = this.value.trim(), seq = ++addrSeq;
      if (q.length < 3) { document.getElementById('addrMsg').textContent = ''; showResults(recents()); return; }
      addrTimer = setTimeout(function () {
        document.getElementById('addrMsg').textContent = 'Recherche…';
        searchAddr(q).then(function (l) {
          if (seq !== addrSeq) return;
          document.getElementById('addrMsg').textContent = l.length ? '' : 'Adresse introuvable.';
          showResults(l);
        }).catch(function (e) { if (seq === addrSeq) document.getElementById('addrMsg').textContent = 'Recherche impossible : ' + ((e && e.message) || e); });
      }, 600);
    });
  }
  document.getElementById('addrMsg').textContent = '';
  showResults(recents());
  ov.style.display = 'block';
  document.getElementById('addrIn').focus();
}

const _renderChips11 = renderChips;
renderChips = function () {
  _renderChips11();
  const c = document.createElement('div');
  c.className = 'chip'; c.textContent = '📍 Adresse'; c.onclick = openAddr;
  document.getElementById('chips').insertBefore(c, document.getElementById('chips').firstChild);
};
renderChips();
const _initTT11 = initTT;
initTT = function (line, pattern) {
  if (line.agency === 'ADDR') { tt = { pattern: pattern, data: null, state: 'idle', trips: [], sel: null, manual: false, map: [] }; ttRow().textContent = ''; return; }
  _initTT11(line, pattern);
};
const _startNav11 = startNav;
startNav = function (line, pattern) {
  _startNav11.apply(this, arguments);
  if (line.agency === 'ADDR') $('navTitle').textContent = '📍 ' + line.long;
};
const _onFix11 = onFix;
onFix = function () {
  _onFix11.apply(this, arguments);
  if (curLine && curLine.agency === 'ADDR' && nav && nav.offCount >= 5 && Date.now() - lastReroute > 30000 && !(typeof simTimer !== 'undefined' && simTimer)) rerouteAddr();
};
(function () {
  const b = document.getElementById('setAddr'); if (b) b.onclick = openAddr;
  const hb = window.handleBack;
  window.handleBack = function () {
    const ov = document.getElementById('addrOv');
    if (ov && ov.style.display === 'block') { ov.style.display = 'none'; return true; }
    return hb ? hb() : false;
  };
})();
window.__ux11Loaded = true;
// END ux11.js
'''
pathlib.Path(A + 'ux11.js').write_text(UX11, encoding='utf-8')
print('patchF termine, motifs manquants :', missing)

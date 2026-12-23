# patchE.py - auto-zoom, minimal panel with pop-up, GPX menu, quota-friendly live data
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
     'if (z !== map.getZoom() || moved > 3) map.setView(projected, z, { animate: false });'),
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

UX10 = r'''// ux10.js - auto-zoom, minimal panel with pop-up, GPX menu, idle pause
// ---------- auto-zoom like Google Maps / Waze ----------
let autoZoom = true, zoomAt = 0;
try { autoZoom = localStorage.getItem('tec_az') !== 'off'; } catch (e) {}
function wantZoom() {
  const v = spd.kmh == null ? 0 : spd.kmh;
  let z = v < 20 ? 18 : (v < 45 ? 17 : (v < 75 ? 16 : 15));
  if (route && route.mans && nav && nav.along != null) {
    // close-up for turns, roundabouts (until their exit) and junctions
    const m = route.mans.find(function (x) { return (x.end || x.along) > nav.along - 10; });
    if (m && m.along - nav.along < Math.max(150, v * 4)) z = Math.min(19, Math.max(18, z + 2));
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

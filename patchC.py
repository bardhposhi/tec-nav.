# patchC.py - cleaner panel (short live row, deviations moved to the settings menu), day/night map, sturdier speed-limit loading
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
    ('>v6.7<', '>v6.8<'),
    ('</head>', '<style>#panel .btns + .btns{display:none} #rtRow.open #rtVeh::after{content:attr(data-d);color:#9aa3b2} '
                '#map.night .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.92) contrast(.9)}</style></head>'),
    ('<script src="ux7.js"></script>', '<script src="ux7.js"></script>\n<script src="ux8.js"></script>'),
])

edit(A + 'rt.js', [
    ("' bus sur la ligne (sur ' + vehicles.length + ')' + (lv.mode === 'pos' ? ' (selon la position)' : '') +\n"
     "        ' · ' + FMT.name + ' ' + sizes.vp + ' Ko' + FMT.wire('vp') + (sizes.tu ? ' + ' + sizes.tu + ' Ko (' + trips.length + ' trajets)' + FMT.wire('tu') : '');",
     "' bus sur la ligne' + (lv.mode === 'pos' ? ' ≈' : '');\n"
     "      a.setAttribute('data-d', ' · sur ' + vehicles.length + ' · ' + FMT.name + ' ' + sizes.vp + ' Ko' + FMT.wire('vp') + (sizes.tu ? ' + ' + sizes.tu + ' Ko (' + trips.length + ' trajets)' + FMT.wire('tu') : ''));"),
    ("a.style.color = ''; b.textContent = '';", "a.style.color = ''; b.textContent = ''; a.removeAttribute('data-d');"),
])

edit(A + 'ux3.js', [
    ("""let h = '<h1 style="font-size:22px;margin:0 0 12px">🚧 Déviations</h1>';""",
     """let h = '<h1 style="font-size:22px;margin:0 0 12px">🚧 Déviations</h1>' +
    '<button id="devAdd" style="padding:12px 14px;margin:0 0 8px;border-radius:10px;border:1px solid #2d7ff9;background:#2d7ff9;color:#fff;font-size:15px">＋ Ajouter une déviation</button>' +
    '<div id="devAddMsg" style="color:#ff9f0a;font-size:13px;margin-bottom:8px"></div>';"""),
    ('ov.innerHTML = h;',
     "ov.innerHTML = h;\n"
     "  document.getElementById('devAdd').onclick = function () {\n"
     "    if (!curLine || typeof map === 'undefined' || !map) { document.getElementById('devAddMsg').textContent = 'Ouvrez d’abord une ligne (avec la carte), puis revenez ici.'; return; }\n"
     "    ov.style.display = 'none'; startEdit();\n"
     "  };"),
])

edit(A + 'ux2.js', [
    ("""'<div style="color:#9aa3b2;margin-top:22px">Alerte vocale de vitesse</div>' +""",
     """'<button id="setDev" style="' + bs + ';margin-top:18px">🚧 Déviations (liste / ajouter)</button>' +
    '<div style="color:#9aa3b2;margin-top:22px">Alerte vocale de vitesse</div>' +"""),
    ("""'<button id="oriHead" style="' + bs + '">Cap en haut</button><button id="oriNorth" style="' + bs + '">Nord en haut</button>' +""",
     """'<button id="oriHead" style="' + bs + '">Cap en haut</button><button id="oriNorth" style="' + bs + '">Nord en haut</button>' +
    '<div style="color:#9aa3b2;margin-top:22px">Fond de carte</div>' +
    '<button id="mapAuto" style="' + bs + '">Auto</button><button id="mapDay" style="' + bs + '">Jour</button><button id="mapNight" style="' + bs + '">Nuit</button>' +"""),
    ("document.getElementById('setClose').onclick = function () { ov.style.display = 'none'; };",
     "document.getElementById('setClose').onclick = function () { ov.style.display = 'none'; };\n"
     "  document.getElementById('setDev').onclick = function () { ov.style.display = 'none'; openDevList(); };"),
])

edit(A + 'ux6.js', [
    ("const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];",
     "const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];"),
])
edit(A + 'ux7.js', [
    ('c.abort(); }, 30000);', 'c.abort(); }, 20000);'),
    ('return ovFetch(ovQuery(ch)).then(function (j) {',
     "my.msg = 'limites… ' + (chunks.indexOf(ch) + 1) + '/' + chunks.length;\n      return ovFetch(ovQuery(ch)).then(function (j) {"),
])

UX8 = r'''// ux8.js - day / night map
let mapMode = 'auto';
try { mapMode = localStorage.getItem('tec_map') || 'auto'; } catch (e) {}

function isNightAt(lat, lon, d) {
  const rad = Math.PI / 180, n = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  const g = 2 * Math.PI / 365 * (n - 1 + (d.getUTCHours() - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = Math.cos(93.5 * rad) / (Math.cos(lat * rad) * Math.cos(dec)) - Math.tan(lat * rad) * Math.tan(dec);
  if (c > 1) return true;            // polar night
  if (c < -1) return false;          // midnight sun
  const ha = Math.acos(c) / rad, md = function (x) { return ((x % 1440) + 1440) % 1440; };
  const rise = md(720 - 4 * (lon + ha) - eq), set = md(720 - 4 * (lon - ha) - eq);
  const t = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
  const day = rise <= set ? (t >= rise && t < set) : (t >= rise || t < set);
  return !day;
}
function applyMapMode() {
  const el = document.getElementById('map');
  if (!el) return;
  let night = mapMode === 'night';
  if (mapMode === 'auto') {
    const p = (typeof route !== 'undefined' && route && route.pts && route.pts.length) ? route.pts[0] : [50.85, 4.35];
    night = isNightAt(p[0], p[1], new Date());
  }
  el.classList.toggle('night', night);
}
function setMapMode(m) {
  mapMode = m;
  try { localStorage.setItem('tec_map', m); } catch (e) {}
  [['mapAuto', 'auto'], ['mapDay', 'day'], ['mapNight', 'night']].forEach(function (x) {
    const b = document.getElementById(x[0]); if (b) b.classList.toggle('on', x[1] === m);
  });
  applyMapMode();
}
(function () {
  const w = { mapAuto: 'auto', mapDay: 'day', mapNight: 'night' };
  Object.keys(w).forEach(function (id) { const b = document.getElementById(id); if (b) b.onclick = function () { setMapMode(w[id]); }; });
  setMapMode(mapMode);
  setInterval(applyMapMode, 60000);
})();
const _startNav8 = startNav;
startNav = function () { _startNav8.apply(this, arguments); applyMapMode(); };
window.__ux8Loaded = true;
// END ux8.js
'''
pathlib.Path(A + 'ux8.js').write_text(UX8, encoding='utf-8')
print('patchC termine, motifs manquants :', missing)

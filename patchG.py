# patchG.py - map buttons: compass (north / heading), 3D-2D tilt, zoom + / -, my location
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
    ('>v7.1<', '>v7.2<'),
    ('</head>', '<style>.mbtn{width:42px;height:42px;border-radius:50%;border:0;background:rgba(255,255,255,.92);color:#333;font:700 15px system-ui,sans-serif;'
                'box-shadow:0 1px 4px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:0;flex:none}'
                '.mbtn.on{background:#2d7ff9;color:#fff}</style></head>'),
    ('<script src="ux11.js"></script>', '<script src="ux11.js"></script>\n<script src="ux12.js"></script>'),
])
edit(A + 'ux10.js', [
    ('if (autoZoom && follow && !window.__devEdit && Date.now() - zoomAt > 3500) {',
     'if (autoZoom && follow && !window.__devEdit && Date.now() - zoomAt > 3500 && Date.now() > (window.__azPause || 0)) {'),
])

UX12 = r'''// ux12.js - map buttons: compass, 3D / 2D, zoom + / -, my location
let tilt3d = false;
try { tilt3d = localStorage.getItem('tec_3d') === 'on'; } catch (e) {}

function mapBtn(id, html, css, fn) {
  const b = document.createElement('button');
  b.id = id; b.className = 'mbtn'; b.innerHTML = html;
  if (css) b.style.cssText += ';' + css;
  b.onclick = function (e) { e.stopPropagation(); fn(); };
  return b;
}
function applyTilt() {
  const m = document.getElementById('map');
  if (!m) return;
  const cur = m.style.transform.replace(/^perspective\([^)]*\)\s*rotateX\([^)]*\)\s*/, '') || 'rotate(0deg)';
  m.style.transform = (tilt3d && !window.__devEdit ? 'perspective(1600px) rotateX(40deg) ' : '') + cur;
  const b = document.getElementById('b3d'); if (b) { b.textContent = tilt3d ? '2D' : '3D'; b.classList.toggle('on', tilt3d); }
}
function setTilt(on) {
  tilt3d = on;
  try { localStorage.setItem('tec_3d', on ? 'on' : 'off'); } catch (e) {}
  layoutMap(); applyTilt();
}
function zoomBy(d) {
  if (typeof map === 'undefined' || !map) return;
  const z = Math.max(3, Math.min(19, map.getZoom() + d));
  window.__navZoom = z; window.__azPause = Date.now() + 20000;
  map.setZoom(z);
}
function goMe() {
  follow = true;
  const f = document.getElementById('bFollow'); if (f) f.classList.add('on');
  if (typeof map !== 'undefined' && map && userMarker && map.hasLayer(userMarker)) map.setView(userMarker.getLatLng(), window.__navZoom || Math.max(map.getZoom(), 16), { animate: false });
  window.__azPause = 0;
}
(function () {
  const wrap = document.getElementById('mapwrap');
  const cmp = mapBtn('bCmp', '<span style="font-size:9px;line-height:9px;color:#d32f2f">▲</span><b style="font-size:14px;line-height:14px">N</b>',
    'position:absolute;left:8px;top:54px;z-index:1200;flex-direction:column', function () { setOrient(!headUp); syncCmp(); });
  const col = document.createElement('div');
  col.style.cssText = 'position:absolute;right:8px;bottom:58px;z-index:1200;display:flex;flex-direction:column;gap:8px';
  col.appendChild(mapBtn('b3d', '3D', '', function () { setTilt(!tilt3d); }));
  col.appendChild(mapBtn('bZin', '+', 'font-size:24px', function () { zoomBy(1); }));
  col.appendChild(mapBtn('bZout', '−', 'font-size:24px', function () { zoomBy(-1); }));
  col.appendChild(mapBtn('bLoc', '◎', 'font-size:24px', goMe));
  wrap.appendChild(cmp); wrap.appendChild(col);
})();
function syncCmp() {
  const b = document.getElementById('bCmp'); if (!b) return;
  b.style.transform = 'rotate(' + Math.round(headUp ? -rot : 0) + 'deg)';
  const l = document.getElementById('bLoc'); if (l) l.classList.toggle('on', !!follow);
}
const _rotMap12 = rotMap;
rotMap = function (d) { _rotMap12(d); applyTilt(); syncCmp(); };
const _layoutMap12 = layoutMap;
layoutMap = function () {
  _layoutMap12();
  const m = document.getElementById('map');
  if (!tilt3d || !m || !m.style.width || window.__devEdit) return;
  const R0 = parseFloat(m.style.width) / 2, cx = parseFloat(m.style.left) + R0, cy = parseFloat(m.style.top) + R0;
  // how far along the tilted plane the top edge of the screen lies (perspective 1600px, 40 degrees)
  const d = 1600, c = Math.cos(40 * Math.PI / 180), s = Math.sin(40 * Math.PI / 180);
  const far = cy * d / (d * c - cy * s), half = cx * (d + far * s) / d;
  const R = Math.ceil(Math.max(R0, Math.hypot(far, half))) + 20;
  m.style.width = (2 * R) + 'px'; m.style.height = (2 * R) + 'px'; m.style.left = (cx - R) + 'px'; m.style.top = (cy - R) + 'px';
  if (typeof map !== 'undefined' && map) map.invalidateSize();
};
const _startNav12 = startNav;
startNav = function () { _startNav12.apply(this, arguments); layoutMap(); applyTilt(); syncCmp(); };
setInterval(syncCmp, 700);
applyTilt();
window.__ux12Loaded = true;
// END ux12.js
'''
pathlib.Path(A + 'ux12.js').write_text(UX12, encoding='utf-8')
print('patchG termine, motifs manquants :', missing)

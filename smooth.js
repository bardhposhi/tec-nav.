// smooth.js - gliding camera and arrow, stable auto-zoom, wide two-colour route line
(function () {
  // keep more tiles around the screen and load them while moving (no grey flashes);
  // Leaflet may load after this script, so set it when the map is about to be created
  const _ensureMap = ensureMap;
  ensureMap = function () {
    if (window.L) L.GridLayer.mergeOptions({ updateWhenIdle: false, keepBuffer: 4 });
    return _ensureMap.apply(this, arguments);
  };
  const st = document.createElement('style');
  st.textContent = '#mapwrap #map, #uarrow { transition: transform .8s linear !important; }';
  document.head.appendChild(st);

  const ZOOM_MS = 900;
  let raf = 0, a = null, aFrom = 0, aTo = 0, t0 = 0, dur = 900, lastT = 0, off = [0, 0];
  let zFrom = 0, zTo = null, zt0 = 0, moving = false, zoomed = false;
  let line = null, drawnAlong = -1, drawnAt = 0, place = null;

  // ---------- route line ----------
  function split(along) {
    const c = route.cum;
    let i = 0;
    while (i < route.pts.length - 2 && c[i + 1] <= along) i++;
    const p = posAt(route, along);
    return [route.pts.slice(0, i + 1).concat([p]), [p].concat(route.pts.slice(i + 1))];
  }
  function paintLine(along, force) {
    if (!line || !route || (!force && (Math.abs(along - drawnAlong) < 2 || Date.now() - drawnAt < 150))) return;
    const s = split(along);
    line.done.setLatLngs(s[0]); line.todo.setLatLngs(s[1]);
    drawnAlong = along; drawnAt = Date.now();
  }
  function makeLine() {
    routeLayer.getLayers().forEach(function (l) {
      if (l instanceof L.Polyline && !(l instanceof L.Polygon)) routeLayer.removeLayer(l);
    });
    const add = function (color, weight) {
      return L.polyline(route.pts, { color: color, weight: weight, opacity: 1, interactive: false }).addTo(routeLayer);
    };
    line = { edge: add('#0d47a1', 15), done: add('#a7adb5', 10), todo: add('#2d8cff', 10) };
    line.done.setLatLngs([]);
    line.todo.bringToBack(); line.done.bringToBack(); line.edge.bringToBack();
    drawnAlong = -1;
  }

  // ---------- camera ----------
  function cancel() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; zTo = null;
    if (moving && map) { moving = false; map._moveEnd(zoomed); }
  }
  function run() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0;
    if (!map || !route || a == null) return;
    const now = performance.now(), k = Math.min(1, (now - t0) / dur);
    a = aFrom + (aTo - aFrom) * k;
    const p = posAt(route, a);
    if (userMarker) place(p);

    const busy = map._animatingZoom || (map.touchZoom && map.touchZoom._zooming);
    let zk = 1;
    if (follow && !busy) {
      let z = map.getZoom(), flying = false;
      if (zTo != null) {
        zk = Math.min(1, (now - zt0) / ZOOM_MS);
        z = zk < 1 ? zFrom + (zTo - zFrom) * zk * zk * (3 - 2 * zk) : zTo;
        flying = zk < 1;                  // the last step reloads the tiles at the new level
        if (!flying) zTo = null;
        zoomed = true;
      }
      if (!moving) { moving = true; map._moveStart(zoomed, false); }
      const c = L.latLng(p[0] + off[0] * (1 - k), p[1] + off[1] * (1 - k));
      if (z !== map.getZoom()) map._move(c, z, flying ? { flyTo: true } : undefined);
      else {                              // same level: pan, so markers and lines stay attached
        const d = map.latLngToContainerPoint(c).subtract(map.getSize().divideBy(2)).round();
        if (d.x || d.y) { map._rawPanBy(d); map.fire('move'); }
      }
    }
    if (zTo == null) paintLine(a);
    if (k < 1 || (follow && zTo != null)) { run(); return; }
    if (moving) { moving = false; map._moveEnd(zoomed); zoomed = false; }
    paintLine(a, true);
  }
  function glideTo(along) {
    const now = performance.now(), jump = a == null || Math.abs(along - a) > 300;
    dur = Math.max(300, Math.min(1500, now - lastT));
    lastT = now;
    aFrom = jump ? along : a; aTo = along; a = aFrom; t0 = now;
    const p = posAt(route, aFrom), c = map.getCenter();
    off = jump || !follow || hav(c.lat, c.lng, p[0], p[1]) > 500 ? [0, 0] : [c.lat - p[0], c.lng - p[1]];
    if (jump) { place(p); paintLine(along, true); }
    run();
  }

  function hookMap() {
    if (map.__smooth) return;
    map.__smooth = true;
    const setView = map.setView;
    map.setView = function (center, z, o) {
      // the app recentres with animate:false at every GPS fix: turn that into a glide
      if (o && o.animate === false && follow && a != null && Math.abs(z - this.getZoom()) <= 2.5) {
        if (z !== zTo && z !== this.getZoom()) { zFrom = this.getZoom(); zTo = z; zt0 = performance.now(); }
        run();
        return this;
      }
      cancel();
      return setView.apply(this, arguments);
    };
  }

  const _drawMap = drawMap;
  drawMap = function () {
    cancel(); a = null; line = null;
    _drawMap.apply(this, arguments);
    if (!map || !route || !userMarker) return;
    hookMap();
    makeLine();
    const marker = userMarker, set = marker.setLatLng;
    place = function (p) { set.call(marker, p); };
    marker.setLatLng = function (ll) {
      if (nav && nav.along != null) glideTo(nav.along); else set.call(marker, ll);
      return marker;
    };
  };
  const _stopAll = stopAll;
  stopAll = function () { cancel(); _stopAll.apply(this, arguments); };

  // zoom in at once for a manoeuvre, zoom out only when that stays true for a while
  const _wantZoom = wantZoom;
  let lowSince = 0;
  wantZoom = function () {
    const z = _wantZoom(), cur = window.__navZoom;
    if (!cur || z >= cur) { lowSince = 0; return z; }
    if (!lowSince) lowSince = Date.now();
    return Date.now() - lowSince > 6000 ? z : cur;
  };
})();
window.__smoothLoaded = true;
// END smooth.js

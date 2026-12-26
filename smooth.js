// smooth.js - gliding camera and arrow, stable auto-zoom, wide two-colour route line
(function () {
  // keep more tiles around the screen and load them while moving (no grey flashes);
  // Leaflet may load after this script, so set it when the map is about to be created
  const _ensureMap = ensureMap;
  ensureMap = function () {
    if (window.L) L.GridLayer.mergeOptions({ updateWhenIdle: false, keepBuffer: 4 });
    const r = _ensureMap.apply(this, arguments);
    // coarse tiles underneath: the far part of the 3D view is blurry instead of black while loading
    if (map && !map.__under) {
      map.__under = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxNativeZoom: 14, maxZoom: 19, zIndex: 0, keepBuffer: 2 }).addTo(map);
    }
    return r;
  };
  const st = document.createElement('style');
  st.textContent = '#mapwrap #map, #uarrow { transition: transform .8s linear !important; }';
  document.head.appendChild(st);

  let raf = 0, a = null, aFrom = 0, aTo = 0, t0 = 0, dur = 900, lastT = 0, coff = [0, 0];
  let raw = null, g = null, gFrom = null, gTo = null;     // real GPS position, shown when off the line
  let wantZ = null, moving = false, setView0 = null;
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
    raf = 0; wantZ = null;
    if (moving && map) { moving = false; map._moveEnd(false); }
  }
  function run() { if (!raf) raf = requestAnimationFrame(frame); }
  function shown() { return g || posAt(route, a); }
  function frame() {
    raf = 0;
    if (!map || !route || a == null) return;
    const k = Math.min(1, (performance.now() - t0) / dur);
    a = aFrom + (aTo - aFrom) * k;
    if (gTo) g = [gFrom[0] + (gTo[0] - gFrom[0]) * k, gFrom[1] + (gTo[1] - gFrom[1]) * k];
    // Leaflet animates zooms itself; moving layers meanwhile would draw them twice or offset
    if (map._animatingZoom || (map.touchZoom && map.touchZoom._zooming)) { run(); return; }
    const p = shown();
    if (userMarker) place(p);
    paintLine(a, k === 1);
    if (follow) {
      if (wantZ != null && wantZ !== map.getZoom()) {
        if (moving) { moving = false; map._moveEnd(false); }
        const z = wantZ;
        wantZ = null; coff = [0, 0];
        setView0.call(map, L.latLng(p[0], p[1]), z, { animate: true });
        run();
        return;
      }
      wantZ = null;
      const c = L.latLng(p[0] + coff[0] * (1 - k), p[1] + coff[1] * (1 - k));
      // pan without resetting the layers, so markers and lines stay attached
      const d = map.latLngToContainerPoint(c).subtract(map.getSize().divideBy(2)).round();
      if (d.x || d.y) {
        if (!moving) { moving = true; map._moveStart(false, false); }
        map._rawPanBy(d); map.fire('move');
      }
    }
    if (k < 1) { run(); return; }
    if (moving) { moving = false; map._moveEnd(false); }
  }
  function glideTo(along) {
    const now = performance.now();
    const off = !!(nav && nav.offCount >= 3 && raw);
    let jump = a == null || Math.abs(along - a) > 300;
    dur = Math.max(300, Math.min(1500, now - lastT));
    lastT = now;
    if (off) {
      const from = a == null ? raw : shown();
      jump = a == null || hav(from[0], from[1], raw[0], raw[1]) > 300;
      gFrom = jump ? raw : from; gTo = raw; g = gFrom;
      a = aFrom = aTo = along;
    } else {
      if (g) { jump = true; g = gFrom = gTo = null; }
      aFrom = jump ? along : a; aTo = along; a = aFrom;
    }
    t0 = now;
    const p = shown(), c = map.getCenter();
    coff = !follow || hav(c.lat, c.lng, p[0], p[1]) > 500 ? [0, 0] : [c.lat - p[0], c.lng - p[1]];
    if (jump && !map._animatingZoom) { place(p); paintLine(along, true); }
    run();
  }

  function hookMap() {
    if (map.__smooth) return;
    map.__smooth = true;
    const setView = setView0 = map.setView;
    map.setView = function (center, z, o) {
      // the app recentres with animate:false at every GPS fix: turn that into a glide
      if (o && o.animate === false && follow && a != null && Math.abs(z - this.getZoom()) <= 2.5) {
        wantZ = z;
        run();
        return this;
      }
      cancel();
      return setView.apply(this, arguments);
    };
  }

  const _drawMap = drawMap;
  drawMap = function () {
    cancel(); a = null; line = null; raw = g = gFrom = gTo = null;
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
  const _onFix = onFix;
  onFix = function (lat, lon) { raw = [lat, lon]; return _onFix.apply(this, arguments); };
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

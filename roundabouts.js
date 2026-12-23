// roundabouts.js - announce roundabouts and their exit number (OpenStreetMap data)
const RB_SKIP = /^(footway|cycleway|path|pedestrian|steps|track|service|bridleway|corridor|platform|construction|proposed)$/;

// Join the OSM ways of each roundabout and list the roads that can be taken out of it.
function rbGroups(ways) {
  const isRing = w => w.tags && /^(roundabout|circular)$/.test(w.tags.junction);
  const groups = [];
  ways.filter(w => isRing(w) && w.nodes && w.geometry).forEach(function (w) {
    const g = { ids: new Set(w.nodes), ways: [w], exits: {} };
    for (let i = groups.length - 1; i >= 0; i--) {
      if (!w.nodes.some(n => groups[i].ids.has(n))) continue;
      groups[i].ids.forEach(n => g.ids.add(n));
      g.ways = g.ways.concat(groups[i].ways);
      groups.splice(i, 1);
    }
    groups.push(g);
  });
  groups.forEach(function (g) {
    const pts = {};
    g.ways.forEach(w => w.nodes.forEach((n, i) => { pts[n] = [w.geometry[i].lat, w.geometry[i].lon]; }));
    const all = Object.keys(pts).map(k => pts[k]);
    g.c = [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length];
    g.r = all.reduce((s, p) => s + hav(g.c[0], g.c[1], p[0], p[1]), 0) / all.length;
    ways.forEach(function (w) {
      const t = w.tags || {};
      if (isRing(w) || !t.highway || RB_SKIP.test(t.highway) || !w.nodes || !w.geometry) return;
      if ((t.access === 'private' || t.access === 'no') && !/^(yes|designated)$/.test(t.bus || t.psv || '')) return;
      w.nodes.forEach(function (n, i) {
        if (!g.ids.has(n)) return;
        const out = [];   // neighbours reachable when leaving the ring at this node
        if (t.oneway !== '-1' && i + 1 < w.nodes.length) out.push(w.geometry[i + 1]);
        if (!/^(yes|true|1)$/.test(t.oneway) && i > 0) out.push(w.geometry[i - 1]);
        if (out.length) g.exits[n] = { at: pts[n], next: (g.exits[n] ? g.exits[n].next : []).concat(out.map(p => [p.lat, p.lon])) };
      });
    });
  });
  return groups;
}

// One manoeuvre per roundabout the route drives through: { along, end, delta, exit }.
function findRoundabouts(route, ways) {
  const res = [];
  rbGroups(ways).forEach(function (g) {
    const reach = g.r + 8;
    const passes = [];
    let cur = null;
    for (let s = 0; s <= route.total; s += 4) {
      const p = posAt(route, s), d = hav(g.c[0], g.c[1], p[0], p[1]);
      if (d <= reach) {
        if (!cur) passes.push(cur = { from: s, to: s, near: Infinity });
        cur.to = s;
        cur.near = Math.min(cur.near, Math.abs(d - g.r));
      } else cur = null;
    }
    passes.forEach(function (x) {
      if (x.near > 8 || x.to - x.from < g.r * 0.8) return;
      const angle = p => Math.atan2(p[0] - g.c[0], (p[1] - g.c[1]) * Math.cos(g.c[0] * RAD)) / RAD;
      const turned = p => (angle(p) - angle(posAt(route, x.from)) + 720) % 360;   // anticlockwise from the entry
      // the exit taken is the road whose first segment lies closest to the route after the ring
      let best = null, bd = 20;
      Object.keys(g.exits).forEach(function (n) {
        g.exits[n].next.forEach(function (q) {
          const at = g.exits[n].at, len = hav(at[0], at[1], q[0], q[1]) || 1, t = Math.min(1, 12 / len);
          const probe = [at[0] + (q[0] - at[0]) * t, at[1] + (q[1] - at[1]) * t];
          const near = scanRoute(route, probe[0], probe[1], x.from + g.r * 0.8, x.to + 60, 0);
          if (near && near.dist < bd) { bd = near.dist; best = n; }
        });
      });
      let exit = 0;
      if (best != null) {
        let total = turned(g.exits[best].at);
        if (total < 20) total = 360;
        exit = 1 + Object.keys(g.exits).filter(n => { const a = turned(g.exits[n].at); return n !== best && a > 10 && a < total - 5; }).length;
      }
      const a0 = posAt(route, x.from - 25), a1 = posAt(route, x.from), b0 = posAt(route, x.to), b1 = posAt(route, x.to + 25);
      const turn = x.from > 5 && x.to < route.total - 5
        ? ((bearing(b0[0], b0[1], b1[0], b1[1]) - bearing(a0[0], a0[1], a1[0], a1[1]) + 540) % 360) - 180 : 0;
      res.push({ along: x.from, end: x.to, delta: turn, exit: exit });
    });
  });
  return res.sort((a, b) => a.along - b.along);
}

// Roundabouts replace the left/right turns that the shape of the ring would otherwise produce.
function mergeRoundabouts(mans, rbs) {
  return mans.filter(m => m.exit !== undefined || !rbs.some(r => m.along > r.along - 35 && m.along < r.end + 35))
    .concat(rbs).sort((a, b) => a.along - b.along);
}

// Only the ways around the route (roads.json holds those of the whole network).
function ringsNear(route, ways) {
  const CELL = 0.005, cells = new Set();
  for (let s = 0; s <= route.total; s += 100) {
    const p = posAt(route, s), x = Math.floor(p[0] / CELL), y = Math.floor(p[1] / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add((x + i) + ':' + (y + j));
  }
  return ways.filter(w => w.geometry.some(p => cells.has(Math.floor(p.lat / CELL) + ':' + Math.floor(p.lon / CELL))));
}

function loadRoundabouts() {
  const target = route;
  loadRoadData().then(function (data) {
    if (route !== target) return;
    const rbs = findRoundabouts(target, ringsNear(target, data.rings));
    if (!rbs.length) return;
    target.mans = mergeRoundabouts(target.mans, rbs);
    if (nav) nav.spoken.forEach(k => { if (k.charAt(0) === 'm') nav.spoken.delete(k); });   // indices moved
  }).catch(e => console.warn('Roundabouts unavailable:', e && e.message));
}

if (typeof window !== 'undefined') {
  const _startNavRb = startNav;
  startNav = function () { _startNavRb.apply(this, arguments); loadRoundabouts(); };
}

// node tests/speed.test.js - the limit comes from the road the bus follows.
const fs = require('fs'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const core = read('core.js').replace('window.__coreLoaded = true;', '');
const api = new Function(core + read('speed.js') + 'return { indexRoads, limitRanges, matchLine, despike };')();

const road = (f, b, a, z) => [f, b, [a[0] * 1e5, a[1] * 1e5, (z[0] - a[0]) * 1e5, (z[1] - a[1]) * 1e5].map(Math.round)];
const data = {
  roads: [
    road(70, 50, [50, 4], [50.005, 4]),                       // followed northwards
    road(30, 30, [50.0025, 3.999], [50.0025, 4.001]),         // crossing street
    road(90, 90, [50.01, 4], [50.005, 4])                     // mapped southwards
  ],
  cams: [], rings: []
};
function route(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + 111195 * Math.abs(pts[i][0] - pts[i - 1][0]));
  return { pts, cum, total: cum[cum.length - 1] };
}
const index = api.indexRoads(data);
const speeds = pts => api.limitRanges(route(pts), index).map(r => r[2]);
assert.deepStrictEqual(speeds([[50, 4.00005], [50.01, 4.00005]]), [70, 90]);
assert.deepStrictEqual(speeds([[50.005, 4], [50, 4]]), [50]);        // other direction of the road
assert.deepStrictEqual(speeds([[50, 4.01], [50.005, 4.01]]), [null]); // no road: nothing invented

// motorway (120) with a side road (50) 20 m beside it: a line drifting towards the side road stays on the motorway
const two = api.indexRoads({
  roads: [[120, 120, [5000000, 400000, 200, 0, 200, 0, 200, 0]], [50, 50, [5000000, 400028, 200, 0, 200, 0, 200, 0]]],
  cams: [], rings: []
});
const drift = [[50, 4], [50.002, 4.00001], [50.003, 4.00018], [50.004, 4.00001], [50.006, 4]];
const matched = api.matchLine(drift, two);
assert.deepStrictEqual([...new Set(matched.limits.map(l => l.v))], [120]);
assert.ok(matched.pts.every(p => Math.abs(p[1] - 4) < 1e-6), 'drawn on the road');
// a junction overshoot is removed, a place where the bus line itself turns back is kept
const tip = [[50, 4], [50.002, 4], [50.0023, 4], [50.002, 4], [50.002, 4.002]];
assert.strictEqual(api.despike(tip, [tip[0], tip[1], tip[4]]).length, 3);
assert.strictEqual(api.despike(tip, tip).length, 5);
console.log('OK speed');

// node tests/speed.test.js - the limit comes from the road the bus follows.
const fs = require('fs'), path = require('path'), assert = require('assert');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const core = read('core.js').replace('window.__coreLoaded = true;', '');
const api = new Function(core + read('speed.js') + 'return { indexRoads, limitRanges };')();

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
console.log('OK speed');

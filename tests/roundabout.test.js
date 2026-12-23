// Roundabout exit numbering: node tests/roundabout.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = vm.createContext({ window: {}, startNav() {} });
for (const f of ['core.js', 'roundabouts.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);

// metres east/north of a point in Belgium
const at = (e, n) => [50.5 + n / 111195, 4.5 + e / (111195 * Math.cos(50.5 * Math.PI / 180))];
const geo = pts => pts.map(p => ({ lat: p[0], lon: p[1] }));
// 20 m ring, anticlockwise from the south: nodes 0=S 9=E 18=N 27=W
const ringPt = i => { const a = (i * 10 - 90) * Math.PI / 180; return at(20 * Math.cos(a), 20 * Math.sin(a)); };
const ring = (from, to) => ({ tags: { highway: 'primary', junction: 'roundabout' },
  nodes: Array.from({ length: to - from + 1 }, (_, k) => (from + k) % 36),
  geometry: geo(Array.from({ length: to - from + 1 }, (_, k) => ringPt(from + k))) });
const arm = (node, e, n, tags) => ({ tags: Object.assign({ highway: 'primary' }, tags), nodes: [node, 100 + node],
  geometry: geo([ringPt(node), at(e, n)]) });
const ways = [ring(0, 18), ring(18, 36), arm(0, 0, -150), arm(9, 150, 0), arm(18, 0, 150), arm(27, -150, 0),
  arm(4, 100, -100, { highway: 'service' }), arm(13, 100, 100, { oneway: '-1' })];

function run(lastRingNode, end) {
  const shape = [at(0, -150)];
  for (let i = 0; i <= lastRingNode; i++) shape.push(ringPt(i));
  shape.push(end);
  const route = ctx.buildRoute({ shape, stops: [] });
  const rbs = ctx.findRoundabouts(route, ways);
  assert.strictEqual(rbs.length, 1);
  return { route, rb: rbs[0] };
}

assert.strictEqual(run(9, at(150, 0)).rb.exit, 1);
assert.strictEqual(run(18, at(0, 150)).rb.exit, 2);
assert.strictEqual(run(27, at(-150, 0)).rb.exit, 3);
assert.strictEqual(run(36, at(0, -150)).rb.exit, 4);   // U-turn

const { route, rb } = run(18, at(0, 150));
assert.ok(Math.abs(rb.delta) < 15, 'straight on');
const mans = ctx.mergeRoundabouts(route.mans, [rb]);
assert.deepStrictEqual(Array.from(mans, m => m.exit), [2], 'ring turns are replaced by one manoeuvre');
assert.strictEqual(ctx.manKind(rb.delta, rb.exit).sq, 'Rond-point : 2e sortie');
console.log('roundabout tests passed');

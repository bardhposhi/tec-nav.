// node tests/home.test.js - "Ma position" lists the lines passing nearby, closest first.
const fs = require('fs'), path = require('path'), assert = require('assert');
const linesNear = new Function(fs.readFileSync(path.join(__dirname, '..', 'home.js'), 'utf8') + 'return linesNear;')();
const line = (id, ...shapes) => ({ id, patterns: shapes.map(shape => ({ shape })) });
const data = [
  line('far', [[50.02, 4], [50.02, 4.01]]),
  line('second', [[50.003, 3.99], [50.003, 4.01]]),                           // passes between two points
  line('first', [[51, 4], [51, 4.1]], [[50.001, 3.99], [50.001, 4.01]])      // only one variant is close
];
const near = linesNear(data, 50, 4, 500);
assert.deepStrictEqual(near.map(n => n.line.id), ['first', 'second']);
assert.ok(Math.abs(near[0].dist - 111) < 2);
console.log('OK home');

'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Sim = require('../sim.js'), Cli = require('../cli.js'), { runCheck } = require('../campus.js'), D = require('../designer.js'), Mi = require('../missions.js');
const bad = (net, checks) => checks.map(c => [c, runCheck(net, c)]).filter(([, r]) => !r.ok).map(([c, r]) => `${c.label}: ${r.why}`);

const { campusChecks } = require('../campus.js');
const failsFirst = net => campusChecks().some(c => !runCheck(net, c).ok);
for (const F of Mi.FAULTS) test('on-call fault shows up for every desk: ' + F.cause, () => {
  for (const k of Mi.DESK) assert.ok(failsFirst(Mi.camp(n => { F.f(n, k); })()), k[0]);
});

test('a shift code always gives the same calls, with four different answers each', () => {
  const pick = c => Mi.shift(c).map(x => [x.text, x.cause[1]]);
  assert.deepEqual(pick('ABC'), pick('ABC')); assert.notDeepEqual(pick('ABC'), pick('XYZ'));
  for (let i = 0; i < 40; i++) for (const c of Mi.shift('T' + i)) assert.equal(new Set(c.cause[1]).size, 4);
});

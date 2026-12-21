'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Sim = require('../sim.js'), Cli = require('../cli.js'), { runCheck } = require('../campus.js'), D = require('../designer.js'), Mi = require('../missions.js');
const bad = (net, checks) => checks.map(c => [c, runCheck(net, c)]).filter(([, r]) => !r.ok).map(([c, r]) => `${c.label}: ${r.why}`);

test('the designer produces working, isolated networks across many briefs', () => {
  for (const redundant of [false, true]) for (const [staff, guests, servers, devices] of [[2, 0, 0, 1], [5, 10, 0, 2], [15, 5, 2, 0], [40, 20, 3, 6], [80, 30, 5, 10], [60, 0, 0, 40]]) for (const growth of [0, 25]) {
    const b = { kind: 'office', staff, guests, servers, devices, growth, redundant }, d = D.design(b); if (!d.net) { assert.ok(d.nAcc > 6); continue; }
    assert.deepEqual(bad(d.net, D.designChecks(d)), [], JSON.stringify(b));
    const v = d.vlans.slice().sort((a, c) => a.net - c.net); for (let i = 1; i < v.length; i++) assert.ok(v[i].net > v[i - 1].net + v[i - 1].usable, 'subnets overlap');
  }
});

'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Sim = require('../sim.js'), Cli = require('../cli.js'), { runCheck } = require('../campus.js'), D = require('../designer.js'), Mi = require('../missions.js');
const bad = (net, checks) => checks.map(c => [c, runCheck(net, c)]).filter(([, r]) => !r.ok).map(([c, r]) => `${c.label}: ${r.why}`);

for (const make of [Mi.HOUSE, () => Mi.SHOP({}), Mi.OFFICE]) test('healthy small site: ' + make().site, () => {
  const m = Mi.MISSIONS.find(x => x.lvl === { house: 1, coffee: 2, office: 3 }[make().site] && x.make && !x.checks().some(c => c.t === 'fn' || /MKT/.test(c.label)));
  assert.deepEqual(bad(make(), m.checks()), []); });

for (const m of Mi.MISSIONS) test(`mission ${m.id}: starts broken, the reference fix passes`, () => {
  assert.equal(m.hints.length, 3); assert.ok(m.cause[1][m.cause[2]]); assert.ok(m.learn);
  if (m.mode === 'cloud') { const c = m.start(); assert.ok(m.checks().some(k => !k.run(c).ok)); m.solve(c); assert.deepEqual(m.checks().filter(k => !k.run(c).ok).map(k => k.label), []); return; }
  if (m.mode === 'design') { assert.ok(m.checks().some(k => !k.run(D.design(m.start)).ok)); const d = D.design(m.solve); assert.deepEqual(m.checks().map(k => [k.label, k.run(d)]).filter(x => !x[1].ok), []); return; }
  if (m.mode === 'template') { const all = t => m.sites.flatMap(s => Mi.templateTest(t, s)).filter(r => !r.ok).map(r => r.label + ' ' + r.why); assert.ok(all(m.tpl).length); assert.deepEqual(all(m.solve(m.tpl)), []); return; }
  const net = m.make(); assert.ok(bad(net, m.checks()).length, 'nothing is broken at the start');
  const e = m.fix(net); if (Array.isArray(e)) assert.deepEqual(e, []); assert.deepEqual(bad(net, m.checks()), []);
});

test('opening everything up does not count as a fix', () => {
  const by = id => Mi.MISSIONS.find(m => m.id === id); let net = by('s3').make();
  Cli.script(net, 'DIST-B2', 'ip access-list extended GUEST-B-IN\n1 permit ip any any'); assert.match(bad(net, by('s3').checks()).join(), /kept out/);
  net = by('o3').make(); Cli.script(net, 'OFF-SW1', 'interface f0/20\nno switchport port-security\nshutdown\nno shutdown'); assert.match(bad(net, by('o3').checks()).join(), /Port security/);
});


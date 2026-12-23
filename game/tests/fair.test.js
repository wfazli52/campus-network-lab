'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Sim = require('../sim.js'), D = require('../designer.js'), I = require('../interview.js'), Mi = require('../missions.js'), { runCheck } = require('../campus.js'); require('../places.js');
const designs = Mi.MISSIONS.flatMap(m => m.stages ? m.stages.filter(s => s.mode === 'design') : m.mode === 'design' ? [m] : []);
const text = b => Object.fromEntries(D.plan(b).map(v => [v.id, `${Sim.n2ip(v.net)}/${v.len}`]));
const why = (b, o) => D.checkPlan(b, Object.assign(text(b), o)).rows.filter(r => !r.ok).map(r => r.why).join();

test('the example address plan passes in every design job, and so does another order', () => {
  assert.ok(designs.length >= 5);
  for (const m of designs) { const p = D.checkPlan(m.solve, text(m.solve)); assert.ok(p.vlans, JSON.stringify(p.rows));
    let at = Sim.ip2n('10.20.64.0'); const own = {}; for (const v of D.plan(m.solve)) { const size = 2 ** (32 - v.len); at = Math.ceil(at / size) * size; own[v.id] = `${Sim.n2ip(at)} ${Sim.n2ip(v.mask)}`; at += size; }
    const q = D.checkPlan(m.solve, own); assert.ok(q.vlans, JSON.stringify(q.rows)); const d = D.design(m.solve, q.vlans);
    assert.deepEqual(D.designChecks(d).map(c => [c.label, runCheck(d.net, c)]).filter(x => !x[1].ok), []); }
});
test('a wrong address plan is refused, with a reason that does not give the answer away', () => {
  const b = { kind: 'office', staff: 40, guests: 20, servers: 3, devices: 6, growth: 25, redundant: true };
  assert.match(why(b, { 10: '' }), /write a network/); assert.match(why(b, { 10: '10.20.0.0/27' }), /too small/); assert.match(why(b, { 10: '10.20.8.0/24' }), /bigger than/);
  assert.match(why(b, { 10: '10.20.8.10/26' }), /not the first address/); assert.match(why(b, { 10: '192.168.0.0/26' }), /stay between/); assert.match(why(b, { 20: text(b)[10].replace('/26', '/27') }), /overlaps/); assert.match(why(b, { 10: '10.20.999.0/26' }), /write a network/);
});
test('ticket notes: your own words count, empty or unrelated ones do not', () => {
  const a = 'A wrong next hop, and a NAT access list that left out Building B', ok = { cause: 'The next hop was wrong and the NAT list missed building B', fix: 'Corrected the default route on EDGE-R1', proof: 'Pinged the Internet from both buildings' };
  assert.deepEqual(I.noteCheck(a, ['EDGE-R1'], ok), [true, true, true]);
  assert.deepEqual(I.noteCheck(a, ['EDGE-R1'], { cause: '', fix: '', proof: '' }), [false, false, false]);
  assert.deepEqual(I.noteCheck(a, ['EDGE-R1'], { cause: 'I have no idea honestly', fix: 'I changed some setting', proof: 'it is fine now' }), [false, false, false]);
  for (const m of Mi.MISSIONS) assert.ok(I.noteCheck(m.cause[1][m.cause[2]], [], { cause: m.cause[1][m.cause[2]] + ' was the reason', fix: '', proof: '' })[0], m.id);
});

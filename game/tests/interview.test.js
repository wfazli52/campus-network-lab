'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Mi = require('../missions.js'); require('../places.js');
const I = require('../interview.js'), { runCheck } = require('../campus.js');

test('every job says how urgent it is and how it happens in real life', () => { for (const m of Mi.MISSIONS) { const r = I.REAL[m.id]; assert.ok(r && r[0] >= 1 && r[0] <= 4 && r[1], m.id); } });

test('a strong answer covers every point the interviewer wants to hear', () => {
  for (const q of [...I.RECRUITER.map(([q, points, say]) => ({ q, points, say })), ...I.TECH]) { const s = I.spotted(q.points, q.say); q.points.forEach(([p], i) => assert.ok(s[i], `${q.q} misses: ${p}`)); assert.ok(!I.spotted(q.points, '').some(Boolean)); }
});

for (const role of I.ROLES) test(`interview for ${role.name}: questions and a hands-on test that is really broken`, () => {
  for (let i = 0; i < 8; i++) {
    const qs = I.questions(role, 'T' + i); assert.equal(qs.length, 6); assert.equal(new Set(qs.map(q => q.q)).size, 6);
    const m = I.practical(role, 'T' + i), net = m.make(); assert.ok(m.checks().some(c => !runCheck(net, c).ok), m.text);
    assert.equal(new Set(m.cause[1]).size, 4); assert.equal(I.practical(role, 'T' + i).text, m.text, 'same code, same test');
  }
});

test('the resume lists only finished work and always calls it simulated', () => {
  assert.equal(I.resume({}).lines.length, 0);
  const r = I.resume({ h1: { score: 90 }, c6: { score: 80 } }); assert.deepEqual(r.skills, ['Cabling', 'DNS']); assert.match(r.title + r.intro, /simulated/);
  const all = I.resume(Object.fromEntries(Mi.MISSIONS.map(m => [m.id, { score: 90 }]))); assert.equal(all.lines.length, Object.keys(I.RESUME).length);
  for (const m of Mi.MISSIONS) { const s = I.story(m, { score: 90 }); assert.equal(s.length, 5); assert.match(s[0][1], /simulated/); }
});

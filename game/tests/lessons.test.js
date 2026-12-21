'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Mi = require('../missions.js'); require('../places.js');
const { LESSONS, lessonsFor, runExample } = require('../lessons.js'), { runCheck } = require('../campus.js');

test('every job has a lesson for each skill it needs', () => {
  for (const m of Mi.MISSIONS) { const l = lessonsFor(m); assert.ok(l.length && l.every(Boolean), m.id); }
  assert.equal(new Set(LESSONS.map(l => l.id)).size, LESSONS.length);
});

for (const L of LESSONS) test(`lesson ${L.id}: video, reading, example and quiz hold together`, () => {
  assert.ok(L.video.length >= 4 && L.read.length >= 3 && L.quiz.length >= 2 && L.terms.length >= 3);
  assert.ok(L.seconds < 120, `video is short (${L.seconds} s)`);
  let n = '', l = ''; // every link and packet must refer to something on screen
  for (const s of L.video) {
    assert.ok(s.s && s.t); if (s.n !== undefined) n = s.n; if (s.l !== undefined) l = s.l;
    const ids = new Set(n.split('|').filter(Boolean).map(x => x.split(':')[0])), pairs = new Set(l.split('|').filter(Boolean).map(x => x.replace('!', '').split('-').sort().join()));
    for (const x of l.split('|').filter(Boolean)) for (const i of x.replace('!', '').split('-')) assert.ok(ids.has(i), `${L.id} "${s.t}": link ${x}`);
    for (const k of ['p', 'x']) if (s[k]) { const w = s[k].split('-'); w.forEach((i, j) => { assert.ok(ids.has(i), `${L.id} "${s.t}": ${i}`); if (j) assert.ok(pairs.has([w[j - 1], i].sort().join()), `${L.id} "${s.t}": no link for ${s[k]}`); }); }
  }
  for (const [q, o, why] of L.quiz) { assert.ok(q && why); assert.equal(new Set(o).size, 3); }
  const r = runExample(L.ex);
  for (const s of r.steps) { assert.ok(!s.bad, s.text); assert.ok(!s.empty, `${s.dev}: the filter hides everything`); assert.ok(s.note); }
  if (L.ex.make && L.ex.check) { assert.ok(!runCheck(L.ex.make(), L.ex.check).ok, 'starts broken'); assert.ok(runCheck(r.net, L.ex.check).ok, 'ends fixed'); }
});

test('every lesson has one recorded clip per scene, and no clip is left over', () => {
  const fs = require('node:fs'), path = require('node:path');
  const dir = path.join(__dirname, '..', 'voice'), want = LESSONS.flatMap(l => l.video.map((s, i) => `${l.id}-${i + 1}.mp3`));
  assert.deepEqual(fs.readdirSync(dir).sort(), want.sort());
  for (const l of LESSONS) l.video.forEach((s, i) => {
    const f = path.join(__dirname, '..', 'voice', `${l.id}-${i + 1}.mp3`);
    assert.ok(fs.existsSync(f) && fs.statSync(f).size > 5000, `${path.basename(f)} is missing or empty`);
  });
});

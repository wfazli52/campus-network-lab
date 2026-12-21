/* Academy, interview practice and resume pages. ui.js hands over its helpers and starts the jobs. */
window.Pages = function (X) {
'use strict';
const { app, $, $$, save, store, header, SND, modal, close, start, go, download, stars, snd } = X, { esc } = Art, { LEVELS, MISSIONS } = Missions, { LESSONS, lessonsFor, runExample } = Lessons, I = Interview;
const mix = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]), today = () => new Date().toLocaleDateString('en-CA');
const studied = L => !!save.lessons[L.id];
async function copy(btn, el) { try { await navigator.clipboard.writeText(el.value || el.textContent); btn.textContent = 'Copied'; } catch (e) { if (el.select) el.select(); else getSelection().selectAllChildren(el); btn.textContent = 'Selected, press Ctrl+C'; } }

// ---------- academy ----------
// lessons borrow the photos of the places in their level
const photoFor = L => { const ps = Places.PLACES.filter(p => p.lvl === L.lvl); return ps[LESSONS.filter(x => x.lvl === L.lvl).indexOf(L) % ps.length].id; };
function academy() {
  const n = LESSONS.filter(studied).length;
  app.innerHTML = `<div class="page"><div class="lead"><h1>Academy</h1><p>One short lesson for each skill: watch, read, follow a worked example, then answer a few questions. The jobs need exactly these skills.</p><p class="dim">${n} of ${LESSONS.length} lessons finished</p></div>${LEVELS.map((l, i) => { const ls = LESSONS.filter(x => x.lvl === i + 1); return ls.length ? `<h2 class="sec">${esc(l.place)}</h2><div class="lessons">${ls.map(L => `<a class="lesson ${studied(L) ? 'done' : ''}" href="#learn/${L.id}"><span class="thumb" style="background:${Art.back(photoFor(L), '--veil2')}">${Academy.stage(L.video, 0).svg.replace('0 0 800 470', '50 50 700 330')}</span><strong>${esc(L.title)}</strong><span>${esc(L.goal)}</span><small>${studied(L) ? 'Finished' : `${esc(L.skill)}, about ${L.minutes} minutes`}</small></a>`).join('')}</div>` : ''; }).join('')}</div>`;
  $$('.thumb svg').forEach(s => { s.setAttribute('aria-hidden', 'true'); s.removeAttribute('role'); });
}
function lesson(id, back) {
  const L = LESSONS.find(x => x.id === id); if (!L) return go('#learn'); const job = MISSIONS.find(m => m.id === back), ex = runExample(L.ex); let shown = 1, right = 0;
  app.innerHTML = `<div class="page learn"><div class="lead"><p class="dim"><a href="#learn">Academy</a>, ${esc(L.skill)}</p><h1>${esc(L.title)}</h1><p>${esc(L.goal)}</p></div>
  <section class="video" aria-label="Lesson video"></section>
  <section><h2>Read</h2><div class="read">${L.read.map(([h, t]) => `<div><h3>${esc(h)}</h3><p>${esc(t)}</p></div>`).join('')}</div><h3>Words to know</h3><dl>${L.terms.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></section>
  <section><h2>A simple example</h2><p>${esc(L.ex.text)}${L.ex.make ? ' The output below comes from the simulator.' : ''}</p><ol class="steps"></ol><button id="more">Next step</button></section>
  <section><h2>Check yourself</h2><div class="quiz">${L.quiz.map(([q, o, why], i) => `<fieldset data-q="${i}"><legend>${esc(q)}</legend>${mix(o.map((t, k) => [t, k])).map(([t, k]) => `<button class="opt" data-k="${k}">${esc(t)}</button>`).join('')}<p class="why" hidden>${esc(why)}</p></fieldset>`).join('')}</div><div id="fin" aria-live="polite"></div></section></div>`;
  Academy.player($('.video'), L, () => {}, snd); $('.stage').style.background = Art.back(photoFor(L), '--veil2');
  const steps = () => { $('.steps').innerHTML = ex.steps.slice(0, shown).map(s => `<li>${s.plain ? `<div class="plain"><b>${esc(s.dev)}</b> ${esc(s.cmd)}</div>` : `<pre class="code">${esc(s.text.trimEnd())}</pre>`}<p>${esc(s.note)}</p></li>`).join(''); $('#more').hidden = shown >= ex.steps.length; };
  steps(); $('#more').onclick = () => { shown++; steps(); $('.steps').lastElementChild.scrollIntoView({ block: 'nearest' }); };
  const fin = () => { $('#fin').innerHTML = `<div class="end"><p>Lesson finished.</p>${job ? `<button class="go" id="tojob">Go to the job: ${esc(job.title)}</button>` : ''}<button class="${job ? 'ghost' : 'go'}" id="toac">${job ? 'More lessons' : 'Choose a job'}</button></div>`; if (job) $('#tojob').onclick = () => go('#mission/' + job.id); $('#toac').onclick = () => go(job ? '#learn' : '#'); };
  $$('.quiz .opt').forEach(b => b.onclick = () => { const f = b.closest('fieldset'); if (b.dataset.k !== '0') { b.disabled = true; b.classList.add('no'); SND.bad(); return; } b.classList.add('yes'); $$('button', f).forEach(x => { x.disabled = true; }); $('.why', f).hidden = false; right++; SND.ok(); if (right === L.quiz.length) { if (!studied(L)) { save.lessons[L.id] = today(); store(); header(); } fin(); } });
}
// offered once per visit before a job whose lesson was not studied yet
const asked = new Set();
function offer(m) {
  const open = [...(studied(LESSONS[0]) || Object.keys(save.done).length ? [] : [LESSONS[0]]), ...lessonsFor(m)].filter(L => !studied(L)); if (!open.length || asked.has(m.id)) return; asked.add(m.id);
  modal(`<h2>Study first?</h2><p>${open.length === 1 ? 'This job uses a skill you have not studied here yet.' : 'This job uses skills you have not studied here yet.'} The clock does not run while you learn.</p><div class="stack">${open.map(L => `<button class="opt" data-l="${L.id}">${esc(L.title)}<small>${esc(L.skill)}, about ${L.minutes} minutes</small></button>`).join('')}</div><div class="end"><button class="ghost" id="skip">Skip, start the job</button></div>`);
  $$('.opt', $('#dlg')).forEach(b => b.onclick = () => { close(); go(`#learn/${b.dataset.l}/${m.id}`); }); $('#skip').onclick = close;
}

// ---------- interviews ----------
let iv = null;
function interview() {
  iv = null; const best = r => Math.max(0, ...save.interviews.filter(x => x.role === r).map(x => x.s));
  app.innerHTML = `<div class="page"><div class="lead"><h1>Interview practice</h1><p>Two recruiter questions, four technical questions, then a hands-on test: a broken network, no hints. It takes about 20 minutes.</p></div><div class="roles">${I.ROLES.map(r => `<div class="panel role"><h3>${esc(r.name)}</h3><p>${esc(r.about)}</p><p class="dim">${best(r.id) ? `Your best: ${best(r.id)} of 100` : 'Not tried yet'}</p><button class="go" data-r="${r.id}">Start this interview</button></div>`).join('')}</div>
  <h2 class="sec">Question bank</h2><p>Practice single questions. Answer out loud first, then open the example. These were written for this game; no company’s real questions are used.</p><div class="bank">${[['Recruiter questions', I.RECRUITER.map(([q, p, say]) => ({ q, say }))], ...I.ROLES.map(r => [r.name, I.TECH.filter(t => t.tier === r.tier)])].map(([h, qs]) => `<div><h3>${esc(h)}</h3>${qs.map(q => `<details><summary>${esc(q.q)}</summary><p>${esc(q.say)}</p></details>`).join('')}</div>`).join('')}</div></div>`;
  $$('[data-r]').forEach(b => b.onclick = () => { const role = I.ROLES.find(r => r.id === b.dataset.r), code = Math.random().toString(36).slice(2, 8); iv = { role, code, qs: I.questions(role, code), i: 0, got: [], missed: [] }; ask(); });
}
function ask() {
  const q = iv.qs[iv.i];
  app.innerHTML = `<div class="page ivq"><p class="dim">${esc(iv.role.name)}. ${esc(q.round)}, question ${iv.i + 1} of ${iv.qs.length}</p><h1>${esc(q.q)}</h1><label for="ans">Your answer. Say it out loud, or write it down.</label><textarea id="ans" rows="6"></textarea><div class="row"><button class="go" id="cmp">Compare my answer</button><button class="ghost" id="quit">End interview</button></div><div id="fb"></div></div>`;
  scrollTo(0, 0); $('#ans').focus(); $('#quit').onclick = interview;
  $('#cmp').onclick = () => { $('#cmp').disabled = true; const hit = I.spotted(q.points, $('#ans').value);
    $('#fb').innerHTML = `<div class="panel"><h3>What they want to hear</h3><p>Tick what you really said. The first ticks come from a simple word check, so correct them.</p>${q.points.map(([p], i) => `<label class="tick"><input type="checkbox" ${hit[i] ? 'checked' : ''}> ${esc(p)}</label>`).join('')}<h3>A strong answer</h3><p>${esc(q.say)}</p>${q.round === 'Recruiter call' ? '<p class="dim">Use your own facts. An interviewer will ask for details, so never copy a story that is not yours.</p>' : ''}<button class="go" id="nq">${iv.i < iv.qs.length - 1 ? 'Next question' : 'Start the hands-on test'}</button></div>`;
    $('#nq').onclick = () => { const t = $$('.tick input').map(x => x.checked); iv.got.push(t.filter(Boolean).length / t.length); if (t.filter(Boolean).length < t.length * .7) iv.missed.push(q); iv.i++; if (iv.i < iv.qs.length) ask(); else start(I.practical(iv.role, iv.code), 'ticket', { exam: { done: verdict, leave: interview } }); }; $('#nq').scrollIntoView({ block: 'nearest' }); };
}
function verdict(p) {
  const q = Math.round(iv.got.reduce((a, b) => a + b, 0) / iv.got.length * 100), s = Math.round((q + p) / 2), weak = [...new Set(iv.missed.map(x => x.skill).filter(Boolean))].map(k => Lessons.forSkill(k)).filter(Boolean);
  save.interviews.push({ role: iv.role.id, q, p, s, on: today() }); save.interviews = save.interviews.slice(-60); store();
  app.innerHTML = `<div class="page"><div class="lead"><p class="dim">${esc(iv.role.name)}</p><h1>${s >= 80 ? 'Well prepared' : s >= 60 ? 'Close. A few gaps left' : 'Good practice. Study, then try again'}</h1><p><span class="score">${s}</span> of 100</p></div><div class="panel"><p>Questions: ${q} of 100, based on your own ticks. Hands-on test: ${p} of 100.</p>${iv.missed.length ? `<h3>Practice these again</h3><ul>${iv.missed.map(x => `<li>${esc(x.q)}</li>`).join('')}</ul>` : ''}${weak.length ? `<h3>Lessons that help</h3><ul>${weak.map(L => `<li><a href="#learn/${L.id}">${esc(L.title)}</a></li>`).join('')}</ul>` : ''}<p class="dim">This is practice. A real interviewer also listens to how you think and talk, which a game cannot score.</p><div class="end"><button class="go" id="again">Choose an interview</button></div></div></div>`;
  $('#again').onclick = interview; scrollTo(0, 0);
}

// ---------- resume ----------
function resume() {
  const r = I.resume(save.done), done = MISSIONS.filter(m => save.done[m.id]), passed = save.interviews.length;
  const text = `${r.title}\n${r.intro}\n${r.lines.map(l => '- ' + l).join('\n')}`;
  app.innerHTML = `<div class="page"><div class="lead"><h1>Your resume</h1><p>Finished jobs become resume lines and interview stories. Only what you really solved shows up here.</p></div>${r.jobs ? `<div class="split wide"><div><div class="panel"><h3>For your resume</h3><p>Put this under Projects or Training. It is simulated practice, so do not list it as paid work: an honest line holds up when they ask about it.</p><textarea id="rt" class="paper" rows="${Math.min(26, 6 + r.lines.length * 2)}" spellcheck="true" aria-label="Resume text"></textarea><div class="row"><button class="go" id="cp">Copy</button><button class="ghost" id="dl">Download as text</button></div></div></div><div class="panel"><h3>Before you send it</h3><ul><li>Delete every line you could not explain for two minutes.</li><li>Add a link to your own lab or notes, if you have one.</li><li>Say "in a simulated lab" when they ask where.</li></ul><p>${passed ? `You practiced ${passed} interview${passed > 1 ? 's' : ''}.` : 'You have not practiced an interview yet.'} <a href="#interview">Practice an interview</a></p></div></div><h2 class="sec">Stories for "tell me about a problem you solved"</h2><p>Each one follows the order interviewers like: situation, task, action, result. Retell it in your own words, and add what you typed and why.</p><div class="bank one">${done.map(m => `<details><summary>${esc(m.title)} <span class="dim">${esc(m.final ? 'Final job' : m.skill)}</span></summary>${I.story(m, save.done[m.id]).map(([h, t]) => `<p><b>${h}.</b> ${esc(t)}</p>`).join('')}</details>`).join('')}</div>` : '<div class="panel"><h3>Nothing here yet</h3><p>Finish your first job, and the first line appears.</p><button class="go" id="first">Go to the jobs</button></div>'}</div>`;
  if (!r.jobs) { $('#first').onclick = () => go('#'); return; }
  $('#rt').value = text; $('#cp').onclick = () => copy($('#cp'), $('#rt')); $('#dl').onclick = () => download('network-practice.txt', $('#rt').value, 'text/plain');
}
return { academy, lesson, offer, interview, resume, studied };
};

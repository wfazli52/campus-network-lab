/* The lesson video player: draws the scenes from lessons.js and reads the narration
   aloud. Lessons with voice: true play recorded clips from voice/. The others, or a clip that
   will not play, use a voice installed on the computer, so no text is sent to an online speech
   service. Captions are always shown. */
(function (root) {
'use strict';
const { esc, C } = root.Art, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SP = root.speechSynthesis; if (SP) SP.getVoices();
function voice() { if (!SP) return null; const v = SP.getVoices().filter(x => /^en/i.test(x.lang) && x.localService); return v.find(x => /natural|aria|jenny|samantha|zira/i.test(x.name)) || v.find(x => /en-US/i.test(x.lang)) || v[0] || null; }

const cut = (s, f) => (s || '').split('|').filter(Boolean).map(f);
function stage(scenes, i) { // the picture for scene i, including what earlier scenes left on screen
  const S = { n: '', l: '', z: '' }; for (let k = 0; k <= i; k++) for (const f of ['n', 'l', 'z']) if (scenes[k][f] !== undefined) S[f] = scenes[k][f];
  const s = scenes[i], N = {}; cut(S.n, x => { const [id, kind, a, b, label, mood] = x.split(':'); N[id] = { kind, x: +a, y: +b, label, mood }; });
  const cli = s.c && s.c.length, dense = cli && Object.keys(N).length;
  const net = `${cut(S.z, x => { const [a, b, w, h, label, ...c] = x.split(':'); return root.Art.zone(+a, +b, +w, +h, label, c.join(':')); }).join('')}${cut(S.l, x => { const down = x.endsWith('!'), [a, b] = x.replace('!', '').split('-').map(k => N[k]); return `<path class="lk ${down ? 'down' : 'flow'}" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`; }).join('')}${Object.values(N).map(d => `<g transform="translate(${d.x} ${d.y}) scale(1.35)">${root.Art.device({ kind: d.kind, name: d.label.toUpperCase(), on: true }, d.mood)}<text y="42" text-anchor="middle" font-size="14" font-weight="600" fill="${C.ink}" stroke="var(--halo)" stroke-width="4" stroke-linejoin="round" paint-order="stroke" font-family="Segoe UI,sans-serif">${esc(d.label)}</text></g>`).join('')}<g class="fx"></g>`;
  const h = cli ? Math.min(230, 34 + s.c.length * 27) : 0;
  const box = cli ? `<g transform="translate(${dense ? 40 : 110} ${dense ? 448 - h : 150})"><rect width="${dense ? 720 : 580}" height="${h}" rx="5" fill="#12191f"/>${s.c.map((t, k) => `<text class="type" style="animation-delay:${calm ? 0 : .25 + k * .55}s" x="20" y="${36 + k * 27}" font-family="Cascadia Mono,Consolas,monospace" font-size="19" xml:space="preserve" fill="${/!|outage|never|wrong|closed|disabled|no answer/i.test(t) ? '#ffd08a' : '#c9f2de'}">${esc(t)}</text>`).join('')}</g>` : '';
  return { N, svg: `<svg viewBox="0 0 800 470" role="img" aria-label="${esc(s.t)}"><text x="40" y="44" font-family="Segoe UI,sans-serif" font-size="29" font-weight="600" fill="${C.ink}" stroke="var(--halo)" stroke-width="6" stroke-linejoin="round" paint-order="stroke">${esc(s.t)}</text><g ${dense ? 'transform="translate(110 40) scale(.72)"' : 'transform="translate(0 24)"'}>${net}</g>${box}</svg>` };
}
function player(el, lesson, done, snd) { // snd: the game's one sound setting
  const V = lesson.video; let clip = null; const hush = () => { if (SP) SP.cancel(); if (clip) { clip.pause(); clip = null; } };
  let i = 0, playing = false, run = 0, seen = false, clock = 0;
  el.innerHTML = `<div class="stage"></div><p class="cap" aria-live="off"></p><div class="ctl"><button class="go" id="vplay">Play</button><div class="seg" role="group" aria-label="Scenes">${V.map((s, k) => `<button data-k="${k}" aria-label="Scene ${k + 1}: ${esc(s.t)}" title="${esc(s.t)}"><i></i></button>`).join('')}</div><span class="time"></span><button class="ghost" id="vsnd"></button></div>`;
  const q = s => el.querySelector(s), segs = [...el.querySelectorAll('.seg button')], secs = s => s.s.split(/\s+/).length / 2.5 + 1.2;
  const ui = () => { q('#vplay').textContent = playing ? 'Pause' : seen && i === V.length - 1 ? 'Watch again' : i || clock ? 'Continue' : 'Play'; q('#vsnd').textContent = `Sound: ${snd.on() ? 'on' : 'off'}`; segs.forEach((b, k) => { b.classList.toggle('past', k < i || (seen && !playing)); b.classList.toggle('now', k === i); }); q('.time').textContent = `${i + 1} of ${V.length}`; };
  function packets(N, s, my) {
    const fx = q('.fx'), route = s.x || s.p; if (!fx || !route) return; const go = (path, bad, next) => { const pts = path.split('-').map(k => N[k]); if (bad) { const [a, b] = pts.slice(-2); pts[pts.length - 1] = { x: a.x + (b.x - a.x) * .62, y: a.y + (b.y - a.y) * .62 }; }
      const last = pts[pts.length - 1], X = bad ? `<g transform="translate(${last.x} ${last.y})"><circle r="19" fill="${C.bad}"/><path d="M-7-7L7 7M7-7L-7 7" stroke="#fff" stroke-width="5" stroke-linecap="round"/></g>` : ''; if (calm) { fx.innerHTML = X; return; }
      fx.innerHTML = `<g><circle r="17" fill="${bad ? C.warn : C.ok}" opacity=".25"/><rect x="-13" y="-9" width="26" height="18" rx="3" fill="${bad ? C.warn : C.ok}"/><path d="M-12-7L0 3 12-7" stroke="#fff" stroke-width="2.4" fill="none"/></g>`; const g = fx.firstChild, per = 620; let t0 = null;
      requestAnimationFrame(function f(t) { if (my !== run || !g.isConnected) return; if (t0 === null) t0 = t; const p = (t - t0) / per, k = Math.floor(p); if (k >= pts.length - 1) { fx.innerHTML = X; setTimeout(() => { if (my === run) next(); }, 1100); return; } const a = pts[k], b = pts[k + 1], u = p - k; g.setAttribute('transform', `translate(${a.x + (b.x - a.x) * u} ${a.y + (b.y - a.y) * u})`); requestAnimationFrame(f); }); };
    const loop = () => { if (s.p && s.x) go(s.p, false, () => go(s.x, true, loop)); else go(route, !!s.x, loop); }; loop();
  }
  function show() { const my = ++run; hush(); const s = V[i], st = stage(V, i); q('.stage').innerHTML = st.svg; q('.cap').textContent = s.s; q('.stage').classList.toggle('still', !playing); if (!playing) { ui(); return; }
    packets(st.N, s, my); ui(); let len = secs(s); const bar = segs[i].firstChild; let over = false; const from = performance.now(); clock = 1;
    const next = () => { if (over || my !== run) return; over = true; if (i < V.length - 1) { i++; show(); } else { playing = false; run++; ui(); segs.forEach(b => { b.firstChild.style.width = '100%'; }); if (!seen) { seen = true; ui(); done(); } } };
    let spoken = true;
    const speak = () => { const v = voice(); if (!v) { spoken = true; return; } spoken = false; const u = new SpeechSynthesisUtterance(s.s); u.voice = v; u.lang = v.lang; u.rate = .95; u.onend = u.onerror = () => { spoken = true; }; SP.speak(u); };
    if (snd.on() && lesson.voice) {
      spoken = false; const a = clip = new Audio(`voice/${lesson.id}-${i + 1}.mp3`); let failed = false; const fail = () => { if (!failed && my === run) { failed = true; speak(); } };
      a.onloadedmetadata = () => { if (isFinite(a.duration)) len = a.duration + .7; }; a.onended = () => { spoken = true; }; a.onerror = fail; a.play().catch(fail);
    } else if (snd.on()) speak();
    const tick = () => { if (my !== run) return; if (!el.isConnected) { stop(); return; } const t = (performance.now() - from) / 1000; bar.style.width = Math.min(spoken ? 100 : 97, t / len * 100) + '%'; if ((t >= len && spoken) || t > len * 2.2 + 4) return next(); setTimeout(tick, 120); }; tick(); }
  function stop() { playing = false; run++; hush(); }
  q('#vplay').onclick = () => { if (playing) { stop(); ui(); return; } if (i === V.length - 1 && seen) { i = 0; segs.forEach(b => { b.firstChild.style.width = 0; }); } playing = true; show(); };
  q('#vsnd').onclick = snd.toggle; document.addEventListener('sound', function f() { if (!el.isConnected) document.removeEventListener('sound', f); else if (playing) show(); else ui(); });
  segs.forEach((b, k) => b.onclick = () => { i = k; segs.forEach((x, j) => { x.firstChild.style.width = j < k ? '100%' : 0; }); playing = true; show(); });
  show(); return { stop };
}
root.Academy = { player, stage };
})(window);

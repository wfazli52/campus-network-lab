/* Drawings (all SVG strings): hologram buildings, site blueprints and device pictures. */
(function (root) {
'use strict';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, f, r = 0, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${r}" ${e}/>`;
const C = { sig: '#3fd7ff', ok: '#4df0a0', warn: '#ffbe55', bad: '#ff5a67', dim: '#5d8299', ink: '#e6f3f9', bg: '#08121c', body: '#0f2434', edge: '#2f6d8c' };

// ---------- isometric holograms: x to the right, y to the left, z up ----------
const at = (x, y, z) => `${((x - y) * .866).toFixed(1)} ${((x + y) * .5 - z).toFixed(1)}`;
const face = (pts, c, a) => `<path d="M${pts.map(p => at(...p)).join('L')}z" fill="${c}" fill-opacity="${a}" stroke="${c}" stroke-width="1.4" stroke-linejoin="round"/>`;
function box(x, y, z, w, d, h, c = C.sig, win = 0) {
  let o = face([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], c, .16) + face([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], c, .08) + face([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], c, .26);
  for (let k = 0; k < win; k++) { const t = z + (k + .3) * h / win, u = t + h / win * .42; for (let i = 0; i < 3; i++) { const a = x + w * (.12 + i * .29), b = y + d * (.12 + i * .29), on = (k * 5 + i * 3 + win) % 4; o += `<path d="M${at(a, y + d, t)}L${at(a + w * .18, y + d, t)}L${at(a + w * .18, y + d, u)}L${at(a, y + d, u)}z" fill="${on ? C.warn : c}" opacity="${on ? .85 : .25}"/><path d="M${at(x + w, b, t)}L${at(x + w, b + d * .18, t)}L${at(x + w, b + d * .18, u)}L${at(x + w, b, u)}z" fill="${on === 1 ? C.warn : c}" opacity="${on === 1 ? .6 : .2}"/>`; } }
  return o;
}
const roof = (x, y, z, w, d, h, c) => face([[x, y, z], [x, y + d, z], [x + w / 2, y + d, z + h], [x + w / 2, y, z + h]], c, .12) + face([[x, y + d, z], [x + w, y + d, z], [x + w / 2, y + d, z + h]], c, .16) + face([[x + w, y, z], [x + w, y + d, z], [x + w / 2, y + d, z + h], [x + w / 2, y, z + h]], c, .3);
const mast = (x, y, z, h, c = C.sig) => `<path d="M${at(x, y, z)}L${at(x, y, z + h)}" stroke="${c}" stroke-width="2"/><circle class="blink" cx="${at(x, y, z + h).split(' ')[0]}" cy="${at(x, y, z + h).split(' ')[1]}" r="3.4" fill="${c}"/>`;
const disc = (z, rx, c, a, e = '') => `<ellipse cy="${-z}" rx="${rx}" ry="${rx * .5}" fill="${c}" fill-opacity="${a}" stroke="${c}" stroke-width="1.4" ${e}/>`;
const rack = (x, y) => box(x, y, 0, 20, 20, 58, C.sig) + [12, 24, 36, 48].map(z => `<path d="M${at(x + 3, y + 20, z)}L${at(x + 14, y + 20, z)}" stroke="${z === 24 ? C.warn : C.ok}" stroke-width="3"/>`).join('');
const BUILD = {
  flat: () => box(-24, -24, 0, 48, 48, 34, C.sig, 1) + mast(-10, -10, 34, 16),
  family: () => box(-32, -26, 0, 64, 52, 32, C.sig, 1) + roof(-36, -28, 32, 72, 56, 30, C.warn),
  smart: () => box(10, -44, 0, 34, 40, 22, C.sig, 1) + box(-34, -20, 0, 56, 52, 30, C.sig, 1) + box(-34, -20, 30, 40, 34, 24, C.sig, 1) + mast(-16, -4, 54, 18, C.ok) + mast(38, -30, 22, 14, C.warn),
  truck: () => box(-42, -16, 8, 62, 32, 34, C.sig, 1) + box(22, -16, 8, 18, 32, 20, C.warn) + [-28, 4, 30].map(x => { const [a, b] = at(x, 16, 6).split(' '); return `<circle cx="${a}" cy="${b}" r="7" fill="${C.bg}" stroke="${C.sig}" stroke-width="2"/>`; }).join(''),
  corner: () => box(-32, -32, 0, 64, 64, 34, C.sig, 1) + face([[-32, 32, 26], [32, 32, 26], [32, 48, 16], [-32, 48, 16]], C.bad, .4) + mast(-20, -20, 34, 14, C.warn),
  bakery: () => box(-34, -28, 0, 68, 56, 54, C.sig, 2) + face([[-34, 28, 22], [34, 28, 22], [34, 42, 13], [-34, 42, 13]], C.warn, .4) + box(-28, -22, 54, 12, 12, 22, C.warn),
  startup: () => box(-34, -28, 0, 68, 56, 44, C.sig, 2) + box(-14, -14, 44, 28, 26, 14, C.ok),
  office: () => box(-34, -34, 0, 68, 68, 84, C.sig, 4) + mast(-12, -12, 84, 18),
  tower: () => box(-38, -38, 0, 76, 76, 26, C.sig, 1) + box(-26, -26, 26, 52, 52, 116, C.sig, 6) + mast(0, 0, 142, 20, C.warn),
  warehouse: () => box(-54, -40, 0, 108, 80, 26, C.sig) + [-54, -18, 18].map(x => roof(x, -40, 26, 36, 80, 14, C.warn)).join(''),
  campus: () => box(-14, -72, 0, 48, 48, 74, C.sig, 4) + box(-64, 4, 0, 74, 54, 30, C.warn, 1) + `<path d="M${at(10, -24, 0)}L${at(10, 4, 0)}" stroke="${C.ok}" stroke-width="3" stroke-dasharray="4 5"/>`,
  hospital: () => box(-52, -20, 0, 104, 40, 52, C.sig, 3) + box(-20, -52, 0, 40, 104, 52, C.sig, 3) + `<path transform="translate(0 -52)" d="M-13 0h26M0-8v16" stroke="${C.bad}" stroke-width="7"/>`,
  airport: () => box(-66, -18, 0, 110, 42, 24, C.sig, 1) + box(50, -44, 0, 16, 16, 78, C.sig) + box(42, -52, 78, 32, 32, 16, C.warn) + mast(58, -36, 94, 12),
  badday: () => box(-14, -72, 0, 48, 48, 74, C.bad, 4) + box(-64, 4, 0, 74, 54, 30, C.bad, 1) + `<path class="blink" d="M34-128l-16 30h13l-6 24 20-32h-13l8-22z" fill="${C.warn}"/>`,
  stadium: () => disc(0, 84, C.sig, .1) + disc(26, 90, C.sig, .14) + disc(26, 58, C.bg, .9) + disc(10, 48, C.ok, .3) + [[-74, 0], [74, 0], [-26, -40], [26, 40]].map(([x, y]) => `<path d="M${x} ${y - 24}v-34" stroke="${C.sig}" stroke-width="2"/><rect x="${x - 9}" y="${y - 68}" width="18" height="10" fill="${C.warn}"/>`).join(''),
  board: () => face([[-52, -40, 4], [52, -40, 4], [52, 40, 4], [-52, 40, 4]], C.sig, .14) + [-26, 0, 26].map(v => `<path d="M${at(v, -40, 4)}L${at(v, 40, 4)}M${at(-52, v, 4)}L${at(52, v, 4)}" stroke="${C.sig}" stroke-opacity=".35"/>`).join('') + box(-18, -12, 4, 30, 26, 18, C.warn) + roof(-20, -14, 22, 34, 30, 14, C.warn),
  project: () => box(-60, -52, 0, 44, 44, 60, C.sig, 3) + box(14, -52, 0, 40, 40, 36, C.sig, 2) + box(-52, 14, 0, 40, 40, 26, C.warn, 1) + box(14, 14, 0, 40, 40, 26, C.warn, 1),
  cloud: () => `<path d="M-54-62a28 28 0 0 1 6-54 40 40 0 0 1 74-8 32 32 0 0 1 18 62z" fill="${C.sig}" fill-opacity=".14" stroke="${C.sig}" stroke-width="1.6"/><path d="M-20-62v30M0-62v34M20-62v30" stroke="${C.ok}" stroke-width="2" stroke-dasharray="3 5"/>` + rack(-34, -10) + rack(-10, -10) + rack(14, -10),
  final: () => disc(0, 62, C.warn, .1) + disc(0, 40, C.warn, .12) + `<path d="M0-104l34 14v30q0 30-34 46-34-16-34-46v-30z" fill="${C.warn}" fill-opacity=".18" stroke="${C.warn}" stroke-width="2"/><path d="M-14-62l11 12 19-24" stroke="${C.warn}" stroke-width="5" fill="none"/>`,
};
const pad = (r, c, on) => face([[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]], c, on ? .16 : .05) + face([[-r - 8, -r - 8, -6], [r + 8, -r - 8, -6], [r + 8, r + 8, -6], [-r - 8, r + 8, -6]], c, .03);
const SIZE = { flat: [38, 72], family: [48, 86], smart: [54, 88], truck: [50, 76], corner: [50, 82], bakery: [50, 100], startup: [52, 92], office: [54, 142], tower: [58, 190], warehouse: [66, 86], campus: [76, 128], hospital: [64, 104], airport: [76, 160], badday: [76, 140], stadium: [72, 104], board: [58, 66], project: [68, 132], cloud: [50, 146], final: [62, 118] }; // ground plate, height
const holo = (id, big) => { const [r, h] = SIZE[id] || [60, 120], w = (r + 8) * 1.74; return `<svg viewBox="${-w} ${-h} ${w * 2} ${h + r + 18}" aria-hidden="true" class="holo">${big ? pad(r, C.sig, true) : ''}${BUILD[id] ? BUILD[id]() : ''}</svg>`; };

const HERO = ['family', 'corner', 'office', 'campus', 'stadium', 'cloud'];
function street(levels, open, sel, prog) {
  const X = i => 112 + i * 213, Y = i => 268 - (i % 2) * 34;
  const wire = levels.map((l, i) => i ? `<path d="M${X(i - 1)} ${Y(i - 1) + 6}L${X(i)} ${Y(i) + 6}" class="fibre ${i + 1 <= open ? 'on' : ''}"/>` : '').join('');
  return `<svg viewBox="0 40 1290 366" role="group" aria-label="Career map">${wire}${levels.map((l, i) => { const lock = i + 1 > open; return `<g class="plot ${lock ? 'lock' : ''} ${i + 1 === sel ? 'sel' : ''}" data-l="${i + 1}" tabindex="0" role="button" aria-label="Level ${i + 1}: ${esc(l.place)}${lock ? ', locked' : ''}" transform="translate(${X(i)} ${Y(i)})"><rect x="-104" y="-210" width="208" height="${350 - (Y(i) - 268)}" fill="transparent"/><g class="house">${pad(51, lock ? C.dim : C.sig, i + 1 === sel)}<g>${BUILD[HERO[i]]()}</g></g><g transform="translate(0 ${352 - Y(i)})"><rect class="hl" x="-100" y="-24" width="200" height="66" rx="3" fill="#0f2a3d" stroke="${C.sig}"/><text y="0" text-anchor="middle" fill="${C.ink}" font-family="Bahnschrift,Segoe UI,sans-serif" font-size="19" font-weight="600">${esc(l.rank)}</text><text y="25" text-anchor="middle" fill="#9fc0d1" font-family="Segoe UI,sans-serif" font-size="15">${lock ? 'Locked' : prog[i]}</text></g></g>`; }).join('')}</svg>`;
}

// ---------- site blueprints behind the network map ----------
const zone = (x, y, w, h, label, c = C.sig, out = 0) => // out: label above the box, 1 left, 2 right
   `<g class="zone">${R(x, y, w, h, c, 4, `fill-opacity=".05" stroke="${c}" stroke-opacity=".5" stroke-width="1.5"`)}<path d="M${x} ${y + 22}V${y}h22M${x + w - 22} ${y}h22v22M${x + w} ${y + h - 22}v22h-22M${x + 22} ${y + h}h-22v-22" fill="none" stroke="${c}" stroke-width="3.5"/><text x="${out === 2 ? x + w - 4 : x + (out ? 4 : 16)}" y="${out ? y - 9 : y + 27}" text-anchor="${out === 2 ? 'end' : 'start'}" font-family="Bahnschrift,Segoe UI,sans-serif" font-size="17" fill="${c}">${esc(label)}</text></g>`;
const gable = (x, y, w, h, t, label) => `<path d="M${x} ${y + h}V${y + 100}L${x + w / 2} ${y}l${w / 2} 100v${h - 100}z" fill="${C.sig}" fill-opacity=".05" stroke="${C.sig}" stroke-opacity=".6" stroke-width="1.8"/><path d="M${x - 24} ${y + 112}L${x + w / 2} ${y - 8}l${w / 2 + 24} 120" fill="none" stroke="${C.warn}" stroke-width="4"/><text x="${x + w / 2}" y="${y + h + 22}" text-anchor="middle" font-family="Bahnschrift,Segoe UI,sans-serif" font-size="17" fill="${C.sig}">${label}</text>`;
const awning = (x, y, w, h, label) => zone(x, y + 34, w, h - 34, label) + Array.from({ length: Math.round(w / 58) }, (_, i) => `<path d="M${x + i * 58} ${y}h29v26a14.5 8 0 0 1-29 0z" fill="${C.warn}" fill-opacity=".75"/>`).join('') + `<path d="M${x} ${y}h${w}" stroke="${C.warn}" stroke-width="3"/>`;
const SCENE = {
  campus: () => zone(20, 272, 605, 350, 'Building A, headquarters', C.sig, 1) + zone(722, 272, 460, 350, 'Building B, production', C.warn, 2) + zone(420, 176, 360, 84, 'Core room', C.ok, 1),
  flat: () => zone(330, 142, 540, 462, 'Studio flat'), house: () => gable(270, 126, 660, 476, 0, 'House'), smart: () => gable(230, 126, 760, 476, 0, 'Smart home'),
  truck: () => zone(330, 142, 540, 440, 'Food truck', C.warn) + [440, 760].map(x => `<circle cx="${x}" cy="586" r="28" fill="${C.bg}" stroke="${C.warn}" stroke-width="4"/>`).join(''),
  coffee: () => awning(250, 128, 712, 480, 'Coffee shop'), bakery: () => zone(170, 210, 480, 390, 'Ground floor') + zone(680, 210, 320, 390, 'Upstairs', C.warn),
  startup: () => zone(60, 112, 1080, 500, 'Start-up'), office: () => zone(110, 112, 1050, 500, 'Office'), tower: () => zone(30, 212, 1140, 400, 'Law firm tower'), warehouse: () => zone(30, 212, 1140, 400, 'Warehouse'), hospital: () => zone(30, 212, 1140, 400, 'Hospital', C.ok), airport: () => zone(30, 212, 1140, 400, 'Airport'), stadium: () => zone(30, 212, 1140, 400, 'Stadium', C.warn), plant: () => zone(30, 112, 1140, 500, 'Factory', C.warn),
};
const scene = s => SCENE[s] ? SCENE[s]() : '';

// ---------- devices, centred on 0,0 ----------
function device(d, mood) {
  const on = d.on !== false, led = (x, y, c = C.ok) => `<circle class="${on ? 'led' : ''}" cx="${x}" cy="${y}" r="2.4" fill="${on ? c : '#445'}"/>`;
  if (d.kind === 'cloud') return `<path d="M-34 14a17 17 0 0 1 3-33 26 26 0 0 1 49-5 20 20 0 0 1 12 38z" fill="${C.body}" stroke="${mood === 'bad' ? C.bad : C.sig}" stroke-width="2.4"/><path d="M-14-2h28M0-14v24M-9-12q-8 10 0 20M9-12q8 10 0 20" stroke="${C.sig}" stroke-width="1.5" fill="none" opacity=".7"/>`;
  if (d.kind === 'db') return `<path d="M-24-20v40q24 14 48 0v-40" fill="${C.body}" stroke="${mood === 'bad' ? C.bad : C.sig}" stroke-width="2.2"/><ellipse cy="-20" rx="24" ry="9" fill="#17415a" stroke="${mood === 'bad' ? C.bad : C.sig}" stroke-width="2.2"/><path d="M-24 0q24 14 48 0" stroke="${C.sig}" stroke-width="1.5" fill="none" opacity=".6"/>`;
  if (d.kind === 'router') return `<path d="M-35-7v18a35 13 0 0 0 70 0v-18" fill="${C.body}" stroke="${C.sig}" stroke-width="2"/><ellipse cy="-7" rx="35" ry="13" fill="#14506b" stroke="${C.sig}" stroke-width="2"/><path d="M-21-7h13m-4-4l5 4-5 4M21-7H8m4-4l-5 4 5 4M0-17v6m-3-3l3 4 3-4M0 3v-6m-3 3l3-4 3 4" stroke="#fff" stroke-width="2.2" fill="none"/>${led(-10, 15)}${led(0, 16.4, C.warn)}${led(10, 15)}`;
  if (d.kind === 'l3' || d.kind === 'l2') { const w = d.kind === 'l3' ? 80 : 72, c = d.kind === 'l3' ? C.ok : C.sig; return `<path d="M${-w / 2}-12l9-10h${w - 18}l9 10z" fill="#17415a" stroke="${c}" stroke-width="1.6"/>${R(-w / 2, -12, w, 28, C.body, 2, `stroke="${c}" stroke-width="2"`)}${[0, 1, 2, 3, 4, 5].map(i => R(-w / 2 + 7 + i * 8, 1, 6, 8, C.bg, 1, `stroke="${c}" stroke-width=".8"`)).join('')}${led(w / 2 - 9, -4)}${led(w / 2 - 9, 6, C.warn)}${d.kind === 'l3' ? '<path d="M-28-5h14m-4-3l4 3-4 3M-8-5H6m-10-3l-4 3 4 3" stroke="#fff" stroke-width="1.8" fill="none"/>' : ''}`; }
  const c = mood === 'ok' ? C.ok : mood === 'bad' ? C.bad : C.sig;
  if (d.kind === 'server') return `${R(-21, -36, 42, 62, C.body, 3, `stroke="${c}" stroke-width="2.2"`)}${[0, 1, 2, 3].map(i => R(-16, -30 + i * 14, 32, 10, '#17415a', 1) + `<path d="M-12 ${-25 + i * 14}h14" stroke="${C.dim}" stroke-width="2"/>` + led(10, -25 + i * 14, mood === 'bad' ? C.bad : C.ok)).join('')}`;
  const n = d.name || '', sign = mood === 'bad' ? `<path d="M-6-20l12 12m0-12l-12 12" stroke="${C.bad}" stroke-width="4" stroke-linecap="round"/>` : `<path d="M-8-14l6 6 11-12" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  if (/^(CAMERA|DEVICE)/.test(n)) return `${R(-24, -30, 40, 24, C.body, 4, `stroke="${c}" stroke-width="2.2"`)}<path d="M16-24l12-6v24l-12-6z" fill="#17415a" stroke="${c}" stroke-width="2"/><circle cx="-8" cy="-18" r="7" fill="${C.bg}" stroke="${c}" stroke-width="2"/><circle cx="-8" cy="-18" r="2.6" fill="${c}"/><path d="M-4-6v16M-18 12h28" stroke="${c}" stroke-width="3"/>`;
  if (/^DOORBELL/.test(n)) return `${R(-14, -36, 28, 56, C.body, 8, `stroke="${c}" stroke-width="2.2"`)}<circle cy="-22" r="7" fill="${C.bg}" stroke="${c}" stroke-width="2"/><circle cy="4" r="8" fill="none" stroke="${c}" stroke-width="3"/>`;
  if (/^(TILL|OVEN|CONSOLE)/.test(n)) return `${R(-24, -36, 48, 28, C.body, 3, `stroke="${c}" stroke-width="2.2"`)}<g transform="translate(0 -8)">${sign}</g><path d="M-30 14l6-20h48l6 20z" fill="#17415a" stroke="${c}" stroke-width="2"/><path d="M-16 0h32M-18 7h36" stroke="${c}" stroke-width="2" stroke-dasharray="4 4"/>`;
  const wide = /^TV/.test(n) ? 6 : 0;
  return `${R(-29 - wide, -38, 58 + wide * 2, 42, C.body, 4, `stroke="${c}" stroke-width="2.2"`)}${R(-25 - wide, -34, 50 + wide * 2, 34, c, 2, 'fill-opacity=".13"')}${sign}<path d="M-5 4v8h10v-8M-17 14h34" stroke="${c}" stroke-width="3" fill="none"/>${/^(GUEST|LAPTOP-|STRANGER)/.test(n) ? `<circle cx="${25 + wide}" cy="-36" r="8" fill="${C.warn}"/><path d="M${25 + wide}-40v5m0 2.5v.5" stroke="#111" stroke-width="2.6" stroke-linecap="round"/>` : ''}`;
}
root.Art = { street, scene, device, esc, holo, zone, C };
})(window);

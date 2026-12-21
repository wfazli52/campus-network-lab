/* Pictures: photographs of places and devices, and the floor areas drawn on the network map. */
(function (root) {
'use strict';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, f, r = 0, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${r}" ${e}/>`;
const C = { sig: '#1b6394', ok: '#1d7a4b', warn: '#b87410', bad: '#bf3429', dim: '#8496a1', ink: 'var(--ink)', bg: 'var(--panel)' };
const Z = { sig: 'var(--sig)', ok: 'var(--ok)', warn: 'var(--zwarn)' }; // drawn on the map, so they follow the theme

// ---------- photographs (generated pictures, stored in img/) ----------
const HERO = ['family', 'corner', 'office', 'campus', 'stadium', 'cloud'];
const SITE = { campus: 'campus', flat: 'flat', house: 'family', smart: 'smart', truck: 'truck', coffee: 'corner', bakery: 'bakery', startup: 'startup', office: 'office', tower: 'tower', warehouse: 'warehouse', hospital: 'hospital', airport: 'airport', stadium: 'stadium', plant: 'warehouse' }; // map backdrop
const photo = id => `<img class="photo" src="img/places/${id}.jpg" alt="" width="1120" height="630">`;
const back = (id, veil = '--veil') => `linear-gradient(var(${veil}),var(${veil})),url(img/places/${id}.jpg) center/cover`; // photo behind a drawing
function street(levels, open, sel, prog) {
  return `<div class="levels" role="group" aria-label="Career levels">${levels.map((l, i) => { const lock = i + 1 > open; return `<button class="plot ${lock ? 'lock' : ''} ${i + 1 === sel ? 'sel' : ''}" data-l="${i + 1}" aria-pressed="${i + 1 === sel}" aria-label="Level ${i + 1}: ${esc(l.place)}${lock ? ', locked' : ''}"><img src="img/places/${HERO[i]}.jpg" alt=""><b>${esc(l.rank)}</b><span>${lock ? 'Locked' : prog[i]}</span></button>`; }).join('')}</div>`;
}

// ---------- site blueprints behind the network map ----------
const zone = (x, y, w, h, label, c = Z.sig, out = 0) => // out: label above the box, 1 left, 2 right
   `<g class="zone">${R(x, y, w, h, 'var(--zone)', 10, `fill-opacity=".74" stroke="${c}" stroke-opacity=".7" stroke-width="2"`)}<text x="${out === 2 ? x + w - 4 : x + (out ? 4 : 16)}" y="${out ? y - 9 : y + 27}" text-anchor="${out === 2 ? 'end' : 'start'}" font-family="Segoe UI,sans-serif" font-size="17" font-weight="600" stroke="var(--halo)" stroke-width="4" stroke-linejoin="round" paint-order="stroke" fill="${c}">${esc(label)}</text></g>`;
const gable = (x, y, w, h, t, label) => `<path d="M${x} ${y + h}V${y + 100}L${x + w / 2} ${y}l${w / 2} 100v${h - 100}z" fill="var(--zone)" fill-opacity=".74" stroke="${Z.sig}" stroke-opacity=".7" stroke-width="1.8"/><path d="M${x - 24} ${y + 112}L${x + w / 2} ${y - 8}l${w / 2 + 24} 120" fill="none" stroke="${Z.warn}" stroke-width="4"/><text x="${x + w / 2}" y="${y + h + 22}" text-anchor="middle" font-family="Segoe UI,sans-serif" font-size="17" font-weight="600" stroke="var(--halo)" stroke-width="4" stroke-linejoin="round" paint-order="stroke" fill="${Z.sig}">${label}</text>`;
const awning = (x, y, w, h, label) => zone(x, y + 34, w, h - 34, label) + Array.from({ length: Math.round(w / 58) }, (_, i) => `<path d="M${x + i * 58} ${y}h29v26a14.5 8 0 0 1-29 0z" fill="${Z.warn}" fill-opacity=".75"/>`).join('') + `<path d="M${x} ${y}h${w}" stroke="${Z.warn}" stroke-width="3"/>`;
const SCENE = {
  campus: () => zone(20, 272, 605, 350, 'Building A, headquarters', Z.sig, 1) + zone(722, 272, 460, 350, 'Building B, production', Z.warn, 2) + zone(420, 176, 360, 84, 'Core room', Z.ok, 1),
  flat: () => zone(330, 142, 540, 462, 'Studio flat'), house: () => gable(270, 126, 660, 476, 0, 'House'), smart: () => gable(230, 126, 760, 476, 0, 'Smart home'),
  truck: () => zone(330, 142, 540, 440, 'Food truck', Z.warn) + [440, 760].map(x => `<circle cx="${x}" cy="586" r="28" fill="${C.bg}" stroke="${Z.warn}" stroke-width="4"/>`).join(''),
  coffee: () => awning(250, 128, 712, 480, 'Coffee shop'), bakery: () => zone(170, 210, 480, 390, 'Ground floor') + zone(680, 210, 320, 390, 'Upstairs', Z.warn),
  startup: () => zone(60, 112, 1080, 500, 'Start-up'), office: () => zone(110, 112, 1050, 500, 'Office'), tower: () => zone(30, 212, 1140, 400, 'Law firm tower'), warehouse: () => zone(30, 212, 1140, 400, 'Warehouse'), hospital: () => zone(30, 212, 1140, 400, 'Hospital', Z.ok), airport: () => zone(30, 212, 1140, 400, 'Airport'), stadium: () => zone(30, 212, 1140, 400, 'Stadium', Z.warn), plant: () => zone(30, 112, 1140, 500, 'Factory', Z.warn),
};
const scene = s => SCENE[s] ? SCENE[s]() : '';

// ---------- devices, centred on 0,0 ----------
const SHAPE = { router: [80, 0], l2: [108, 0], l3: [112, 0], server: [29, -12], camera: [29, -12], doorbell: [19, -11], till: [60, -12], tv: [78, -12], laptop: [64, -12], pc: [60, -12] }; // width, centre height
const FILE = { l2: 'switch', l3: 'core' }, RATIO = { camera: 1.819, doorbell: 2.944, l2: 0.175, l3: 0.175, laptop: 0.806, pc: 0.887, router: 0.35, server: 2.419, till: 0.844, tv: 0.613 }; // picture height / width
function device(d, mood) {
  const badge = (x, y, c, p) => `<circle cx="${x}" cy="${y}" r="9.5" fill="${c}" stroke="#fff" stroke-width="2"/><path d="${p}" transform="translate(${x} ${y})" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const state = (x, y) => mood === 'bad' ? badge(x, y, C.bad, 'M-3.4-3.4l6.8 6.8m0-6.8l-6.8 6.8') : mood === 'ok' ? badge(x, y, C.ok, 'M-4 .4l2.8 3 5-6') : '';
  if (d.kind === 'cloud') return `<path d="M-34 14a17 17 0 0 1 3-33 26 26 0 0 1 49-5 20 20 0 0 1 12 38z" fill="#fff" stroke="#7f929e" stroke-width="2.2"/><path d="M-37 7a17 17 0 0 0 4 5h58a19 19 0 0 0 15-8q-8 5-19 4h-44q-9 1-14-1z" fill="#d5dee4"/>${state(36, -24)}`;
  if (d.kind === 'db') return `<path d="M-24-20v40q24 14 48 0v-40" fill="#8a99a3"/><path d="M-24-20v40q8 5 17 6v-40z" fill="#a9b6be"/><ellipse cy="-20" rx="24" ry="9" fill="#cdd6db"/><path d="M-24-6q24 14 48 0M-24 8q24 14 48 0" stroke="#5f6e78" stroke-width="1.6" fill="none"/>${state(26, -26)}`;
  const n = d.name || '', k = SHAPE[d.kind] && d.kind !== 'pc' ? d.kind : /^(CAMERA|DEVICE)/.test(n) ? 'camera' : /^DOORBELL/.test(n) ? 'doorbell' : /^(TILL|OVEN|TABLET)/.test(n) ? 'till' : /^(TV|CONSOLE)/.test(n) ? 'tv' : /^(GUEST|LAPTOP|STRANGER)/.test(n) ? 'laptop' : 'pc';
  const [w, cy] = SHAPE[k], h = w * (RATIO[k] || 1), warn = /^(GUEST|LAPTOP-|STRANGER)/.test(n);
  return `<image href="img/devices/${FILE[k] || k}.png" x="${-w / 2}" y="${(cy - h / 2).toFixed(1)}" width="${w}" height="${h.toFixed(1)}"/>${state(w / 2 - 1, cy - h / 2 + 3)}${warn ? badge(-w / 2 + 1, cy - h / 2 + 3, '#c47a0c', 'M0-4.5v5M0 4v.2') : ''}`;
}
root.Art = { street, scene, device, esc, photo, back, zone, C, HERO, SITE };
})(window);

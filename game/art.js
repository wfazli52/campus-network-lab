/* Drawings: the career street, site backdrops and device pictures (all SVG strings). */
(function (root) {
'use strict';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const R = (x, y, w, h, f, r = 0, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" rx="${r}" ${e}/>`;
const grid = (x, y, c, r, w, h, gx, gy, f) => { let o = ''; for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) o += R(x + i * gx, y + j * gy, w, h, (i * 7 + j * 5) % 4 ? f : '#8fb7b4', 1); return o; };

const PLACES = [
  // each drawn standing on y = 380 inside its own 200-wide plot
  () => `<path d="M34 380V276l66-52 66 52v104z" fill="#f4dcb0"/><path d="M100 224l66 52v104h-34V268z" fill="#dfbd86"/><path d="M20 284l80-64 80 64-9 11-71-56-71 56z" fill="#a83c22"/>${R(138, 226, 15, 34, '#8c3420')}${R(86, 322, 32, 58, '#1b5a60', 2)}${R(48, 300, 28, 26, '#ffd36e', 2)}${R(128, 300, 26, 26, '#ffd36e', 2)}<circle cx="111" cy="352" r="2.6" fill="#ffd9a0"/>`,
  () => `${R(20, 262, 164, 118, '#c96a45')}${R(140, 262, 44, 118, '#a95234')}${R(34, 308, 82, 50, '#ffe0a0', 3)}${R(134, 306, 36, 74, '#3b2a22', 2)}<path d="M14 290h176l-12-28H26z" fill="#fff4dd"/><path d="M36 290l6-28h22l-4 28zM84 290l2-28h22v28zM132 290l-2-28h22l6 28z" fill="#e2492b"/><path d="M60 330h26v10a10 10 0 0 1-10 10h-6a10 10 0 0 1-10-10zM86 333h5a5 5 0 0 1 0 11h-6" fill="#fff" stroke="#7a3d25" stroke-width="2"/><path d="M68 325q-4-6 0-11m9 11q-4-6 0-11" stroke="#7a3d25" stroke-width="2.4" fill="none"/>`,
  () => `${R(36, 176, 122, 204, '#e8f1ef')}${R(122, 176, 36, 204, '#b7cfcc')}${grid(48, 192, 3, 7, 17, 15, 23, 25, '#ffd98a')}${R(82, 346, 30, 34, '#1b5a60', 1)}${R(56, 164, 40, 12, '#93b3b0')}`,
  () => `${R(4, 220, 96, 160, '#efe5cd')}${R(76, 220, 24, 160, '#d1c29d')}${grid(14, 236, 3, 5, 14, 14, 20, 26, '#ffd98a')}${R(110, 296, 98, 84, '#8b9c8f')}<path d="M110 296l0-26 32 26v-26l32 26v-26l34 26z" fill="#6d8074"/>${R(182, 222, 14, 60, '#a95234')}${R(122, 316, 22, 18, '#ffd98a')}${R(154, 316, 22, 18, '#ffd98a')}${R(136, 346, 40, 34, '#3d5a55')}<path d="M100 356h10" stroke="#0a2b2f" stroke-width="5"/>`,
  () => `${R(4, 206, 96, 174, '#b9c4b9')}${R(76, 206, 24, 174, '#93a196')}${grid(14, 222, 3, 5, 14, 14, 20, 28, '#e2492b')}${R(110, 290, 94, 90, '#6c7d74')}<path d="M110 290v-26l32 26v-26l32 26v-26l30 26z" fill="#52635b"/>${R(136, 340, 40, 40, '#2b4340')}<path d="M52 196V170M40 186l-12-14M64 186l12-14" stroke="#ffb648" stroke-width="6" stroke-linecap="round"/><path d="M148 246l22-40-8 26h16l-24 38 8-24z" fill="#ffcf5e"/>`,
  () => `<path d="M42 292a40 40 0 0 1 8-78 54 54 0 0 1 102-8 42 42 0 0 1 10 86z" fill="#fff"/><path d="M42 292a40 40 0 0 1-26-20c50 12 130 10 184-24a42 42 0 0 1-38 44z" fill="#c4dcd9"/>${[62, 90, 118].map(x => R(x, 232, 20, 44, '#1b5a60', 3) + R(x + 4, 238, 12, 4, '#ffb648') + R(x + 4, 247, 12, 4, '#7fd0b8') + R(x + 4, 256, 12, 4, '#7fd0b8')).join('')}<path d="M100 292v88" stroke="#fff" stroke-width="5" stroke-dasharray="3 11" stroke-linecap="round"/>${R(76, 358, 48, 22, '#1b5a60', 3)}${R(82, 364, 22, 5, '#ffb648')}`,
];
function street(levels, open, sel, prog) {
  return `<svg viewBox="0 140 1290 326" preserveAspectRatio="xMidYMax slice" role="group" aria-label="Career street"><circle cx="1010" cy="170" r="32" fill="#ffe7b8" opacity=".9"/><path d="M0 330q180-90 360-30t340-40 330 30 260-50v240H0z" fill="#3f8380" opacity=".55"/><path d="M0 356q240-60 480-14t420-22 390 0v160H0z" fill="#235f63" opacity=".8"/>${R(0, 380, 1290, 90, '#0f3d42')}${R(0, 380, 1290, 12, '#c9b98d')}${R(0, 424, 1290, 4, '#ffd9a0', 0, 'opacity=".0"')}${levels.map((l, i) => `<g class="plot ${i + 1 > open ? 'lock' : ''} ${i + 1 === sel ? 'sel' : ''}" data-l="${i + 1}" tabindex="0" role="button" aria-label="Level ${i + 1}: ${esc(l.place)}${i + 1 > open ? ', locked' : ''}" transform="translate(${20 + i * 212} 0)"><rect class="hl" x="-4" y="394" width="208" height="70" rx="6" fill="#1b5a60"/><g class="house">${PLACES[i]()}</g><text x="100" y="418" text-anchor="middle" fill="#fff" font-family="Bahnschrift,Segoe UI,sans-serif" font-size="20" font-weight="600">${esc(l.rank)}</text><text x="100" y="444" text-anchor="middle" fill="#cfe6e2" font-family="Segoe UI,sans-serif" font-size="15">${i + 1 > open ? 'Locked' : prog[i]}</text></g>`).join('')}</svg>`;
}

const room = (x, y, w, h, roof, label, floorY) => `${R(x, y, w, h, '#f7fbfa', 4)}<path d="M${x - 12} ${y + 4}h${w + 24}v-12h-${w + 24}z" fill="${roof}"/>${R(x, floorY, w, 7, '#b9d3d0')}<text x="${x + 12}" y="${y + 26}" font-family="Bahnschrift,Segoe UI,sans-serif" font-size="17" fill="#5d7c7c">${label}</text>`;
const SCENE = {
  campus: () => room(20, 272, 605, 350, '#a83c22', 'Building A, headquarters', 590) + room(722, 272, 460, 350, '#566d62', 'Building B, production', 590) + `${R(420, 176, 360, 84, '#eaf4f2', 8)}<text x="432" y="196" font-family="Bahnschrift,Segoe UI,sans-serif" font-size="15" fill="#5d7c7c">Core room</text>`,
  house: () => `<path d="M250 610V240l350-120 350 120v370z" fill="#fbf4e2"/><path d="M226 252l374-130 374 130-8 20-366-126-366 126z" fill="#a83c22"/>${R(250, 552, 700, 8, '#e0cfa4')}`,
  coffee: () => `${R(260, 150, 690, 460, '#fbf1e4', 4)}<path d="M244 176h722l-18-40H262z" fill="#fff"/>${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${262 + i * 118} 176l6-40h52l-2 40z" fill="#e2492b"/>`).join('')}${R(260, 552, 690, 8, '#dcc5a6')}`,
  office: () => room(110, 112, 1050, 500, '#1b5a60', 'Office', 562),
};
const scene = s => SCENE[s] ? SCENE[s]() : ['house', 'plant'].includes(s) ? SCENE.office() : '';

const SKIN = ['#8d5a3b', '#d9a57c', '#f0c9a4', '#6b4430', '#b97f56'], HAIR = ['#2c1d17', '#5a3420', '#1a1a1e', '#a4602c', '#6e6e74'], TOP = ['#e2492b', '#1b7a86', '#d79a1e', '#5a6fa8', '#8c4a72'];
const hash = s => [...s].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 7);
function device(d, mood) { // centred on 0,0
  const led = (x, y, c = '#54d8a4') => `<circle cx="${x}" cy="${y}" r="2.2" fill="${d.on ? c : '#666'}"/>`;
  if (d.kind === 'router') return `<ellipse cx="0" cy="13" rx="35" ry="13" fill="#0a2b2f"/><path d="M-35-7v20h70V-7z" fill="#0a2b2f"/><ellipse cx="0" cy="-7" rx="35" ry="13" fill="#1b7a86"/><path d="M-21-7h13m-4-4l5 4-5 4M21-7H8m4-4l-5 4 5 4M0-17v6m-3-3l3 4 3-4M0 3v-6m-3 3l3-4 3 4" stroke="#fff" stroke-width="2.2" fill="none"/>`;
  if (d.kind === 'l3' || d.kind === 'l2') { const w = d.kind === 'l3' ? 78 : 70; return `<path d="M${-w / 2}-12l9-9h${w - 18}l9 9z" fill="${d.kind === 'l3' ? '#3f8f97' : '#5f8784'}"/>${R(-w / 2, -12, w, 28, d.kind === 'l3' ? '#14505a' : '#33595a', 3)}${[0, 1, 2, 3, 4, 5].map(i => R(-w / 2 + 6 + i * 8, 2, 6, 7, '#071e21', 1)).join('')}${led(w / 2 - 8, -4)}${led(w / 2 - 8, 6, '#ffcf5e')}${d.kind === 'l3' ? '<path d="M-28-5h14m-4-3l4 3-4 3M-8-5H6m-10-3l-4 3 4 3" stroke="#fff" stroke-width="1.8" fill="none"/>' : ''}`; }
  const scr = mood === 'ok' ? '#7fdcc0' : mood === 'bad' ? '#e2492b' : '#8aa5a3', face = mood === 'bad' ? '<path d="M-5-32q5-5 10 0" stroke="#3a1d14" stroke-width="1.8" fill="none"/>' : '<path d="M-5-35q5 5 10 0" stroke="#3a1d14" stroke-width="1.8" fill="none"/>';
  if (d.kind === 'server') return `${R(-21, -34, 42, 60, '#0a2b2f', 3)}${R(14, -34, 7, 60, '#061d20', 2)}${[0, 1, 2, 3].map(i => R(-16, -28 + i * 13, 27, 9, '#1b5a60', 1) + `<circle cx="6" cy="${-23.5 + i * 13}" r="2.2" fill="${mood === 'bad' ? '#e2492b' : '#54d8a4'}"/>`).join('')}`;
  const h = hash(d.name);
  if (/^TV/.test(d.name)) return `${R(-34, -34, 68, 44, '#0a2b2f', 3)}${R(-30, -30, 60, 36, scr, 1)}${mood === 'bad' ? '<path d="M-9-21l18 18m0-18l-18 18" stroke="#fff" stroke-width="4"/>' : '<path d="M-7-22l16 10-16 10z" fill="#0f3d42"/>'}${R(-14, 10, 28, 5, '#0a2b2f')}`;
  return `<path d="M-19 8q0-24 19-24t19 24z" fill="${TOP[h % 5]}"/><circle cx="0" cy="-33" r="13" fill="${SKIN[(h >>> 3) % 5]}"/><path d="M-13-34q0-14 13-14t13 14q-6-7-13-7t-13 7z" fill="${HAIR[(h >>> 6) % 5]}"/><circle cx="-4.5" cy="-35" r="1.5" fill="#1a1110"/><circle cx="4.5" cy="-35" r="1.5" fill="#1a1110"/>${face}${R(-17, -18, 34, 24, '#0a2b2f', 2)}${R(-14, -15, 28, 18, scr, 1)}<path d="M${mood === 'bad' ? '-4-11l8 9m0-9l-8 9' : '-5-6l4 4 7-8'}" stroke="#0a2b2f" stroke-width="2.6" fill="none"/>${R(-31, 10, 62, 6, '#b98a56', 2)}${R(-27, 16, 4, 14, '#8f6740')}${R(23, 16, 4, 14, '#8f6740')}`;
}
root.Art = { street, scene, device, esc };
})(window);

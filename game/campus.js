/* The Ridgeline campus: cabling and end devices from docs/build-guide.md,
   device configuration from ../configs (bundled in configs.js). */
(function (root) {
'use strict';
const node = typeof module !== 'undefined';
const Sim = node ? require('./sim.js') : root.Sim, Cli = node ? require('./cli.js') : root.Cli, CONFIGS = node ? require('./configs.js') : root.CONFIGS;

const DEVS = [ // name, kind, x, y on a 1200 x 640 map
  ['ISP-R1', 'router', 600, 44], ['EDGE-R1', 'router', 600, 132], ['CORE-SW1', 'l3', 500, 222], ['CORE-SW2', 'l3', 700, 222],
  ['DIST-A1', 'l3', 190, 316], ['DIST-A2', 'l3', 390, 316], ['DIST-B1', 'l3', 810, 316], ['DIST-B2', 'l3', 1010, 316],
  ['ACC-A1', 'l2', 170, 430], ['ACC-A2', 'l2', 410, 430], ['ACC-B1', 'l2', 830, 430], ['ACC-B2', 'l2', 1030, 430],
];
const HOSTS = [ // name, kind, x, y, switch, port, static address, extra
  ['INET-PC', 'pc', 860, 60, 'ISP-R1', 'g0/0/1', ['192.0.2.10', '255.255.255.0', '192.0.2.1', ''], { who: 'Someone on the Internet' }],
  ['PC-A-STAFF', 'pc', 70, 560, 'ACC-A1', 'f0/1', null, { who: 'Maya, office staff', vlan: 10 }],
  ['PC-A-FIN', 'pc', 170, 560, 'ACC-A1', 'f0/13', null, { who: 'Omar, finance', vlan: 20 }],
  ['PC-A-STAFF2', 'pc', 265, 560, 'ACC-A2', 'f0/15', null, { who: 'Lena, office staff', vlan: 10 }],
  ['LAPTOP-A-GUEST', 'pc', 355, 560, 'ACC-A2', 'f0/5', null, { who: 'Visitor in reception', vlan: 30, guest: true }],
  ['SRV-01', 'server', 440, 560, 'ACC-A2', 'f0/1', ['10.10.50.10', '255.255.255.224', '10.10.50.1', '10.10.50.10'], { services: ['dns', 'syslog'], who: 'DNS and log server' }],
  ['SRV-WEB', 'server', 510, 560, 'ACC-A2', 'f0/2', ['10.10.50.20', '255.255.255.224', '10.10.50.1', '10.10.50.10'], { services: ['http'], who: 'Company website' }],
  ['IT-ADMIN', 'pc', 585, 560, 'ACC-A2', 'f0/3', ['10.10.50.25', '255.255.255.224', '10.10.50.1', '10.10.50.10'], { who: 'Your own desk' }],
  ['PC-B-STAFF', 'pc', 770, 560, 'ACC-B1', 'f0/1', null, { who: 'Priya, plant office', vlan: 110 }],
  ['PC-B-PROD', 'pc', 880, 560, 'ACC-B1', 'f0/13', null, { who: 'Production line terminal', vlan: 120 }],
  ['LAPTOP-B-GUEST', 'pc', 1000, 560, 'ACC-B2', 'f0/1', null, { who: 'Visiting supplier', vlan: 130, guest: true }],
  ['PC-B-STAFF2', 'pc', 1110, 560, 'ACC-B2', 'f0/11', null, { who: 'Tom, warehouse office', vlan: 110 }],
];
const LINKS = `ISP-R1 g0/0/0 EDGE-R1 g0/0/0
EDGE-R1 g0/0/1 CORE-SW1 g1/0/1
EDGE-R1 g0/0/2 CORE-SW2 g1/0/1
CORE-SW1 g1/0/2 CORE-SW2 g1/0/2
CORE-SW1 g1/0/3 DIST-A1 g1/0/1
CORE-SW1 g1/0/4 DIST-A2 g1/0/1
CORE-SW1 g1/0/5 DIST-B1 g1/0/1
CORE-SW1 g1/0/6 DIST-B2 g1/0/1
CORE-SW2 g1/0/3 DIST-A1 g1/0/2
CORE-SW2 g1/0/4 DIST-A2 g1/0/2
CORE-SW2 g1/0/5 DIST-B1 g1/0/2
CORE-SW2 g1/0/6 DIST-B2 g1/0/2
DIST-A1 g1/0/23 DIST-A2 g1/0/23
DIST-A1 g1/0/24 DIST-A2 g1/0/24
DIST-B1 g1/0/23 DIST-B2 g1/0/23
DIST-B1 g1/0/24 DIST-B2 g1/0/24
DIST-A1 g1/0/3 ACC-A1 g0/1
DIST-A1 g1/0/4 ACC-A2 g0/1
DIST-A2 g1/0/3 ACC-A1 g0/2
DIST-A2 g1/0/4 ACC-A2 g0/2
DIST-B1 g1/0/3 ACC-B1 g0/1
DIST-B1 g1/0/4 ACC-B2 g0/1
DIST-B2 g1/0/3 ACC-B1 g0/2
DIST-B2 g1/0/4 ACC-B2 g0/2`;

function campus() {
  const net = Sim.newNet(); net.site = 'campus';
  for (const [n, k, x, y] of DEVS) net.devs[n] = Sim.newDevice(n, k, { x, y });
  for (const [n, k, x, y, sw, port, st, extra] of HOSTS) {
    net.devs[n] = Sim.newDevice(n, k, Object.assign({ x, y }, extra, { host: st ? { dhcp: false, ip: st[0], mask: st[1], gw: st[2], dns: st[3] } : { dhcp: true } }));
    Sim.addLink(net, [sw, Sim.parseIf(port)], [n, 'eth0']);
  }
  for (const l of LINKS.split('\n')) { const [a, ap, b, bp] = l.split(' '); Sim.addLink(net, [a, Sim.parseIf(ap)], [b, Sim.parseIf(bp)]); }
  for (const [n] of DEVS) Cli.load(net, net.devs[n], CONFIGS[n]);
  net.devs['ISP-R1'].locked = true;
  net.dns = { 'www.ridgeline.lab': '10.10.50.20', 'srv-01.ridgeline.lab': '10.10.50.10', 'internet.example': '198.51.100.1' };
  return Sim.solve(net);
}

// Promises the campus must always keep. Every campus ticket is checked against
// all of them, so a "fix" that opens a security hole does not pass.
const users = HOSTS.filter(h => h[7].vlan);
function campusChecks() {
  const c = [];
  for (const [n, , , , , , , x] of users) {
    c.push({ t: 'subnet', from: n, net: `10.10.${x.vlan}.0`, label: `${n} has an address in VLAN ${x.vlan}` });
    c.push({ t: 'ping', from: n, to: '198.51.100.1', label: `${n} reaches the Internet` });
    c.push({ t: 'dns', from: n, to: 'internet.example', label: `${n} can look up names` });
    if (x.guest) c.push({ t: 'noping', from: n, to: '10.10.50.20', label: `${n} is kept out of the server network` }, { t: 'noping', from: n, to: '10.10.50.25', label: `${n} is kept away from the IT desk` });
    else c.push({ t: 'web', from: n, to: 'www.ridgeline.lab', label: `${n} opens the company website` });
  }
  c.push({ t: 'web', from: 'INET-PC', to: '203.0.113.5', label: 'Customers on the Internet can open the website' });
  for (const [n, ip] of [['EDGE-R1', '10.10.254.1'], ['CORE-SW1', '10.10.254.2'], ['CORE-SW2', '10.10.254.3'], ['DIST-A1', '10.10.254.11'], ['DIST-A2', '10.10.254.12'], ['DIST-B1', '10.10.254.21'], ['DIST-B2', '10.10.254.22'], ['ACC-A1', '10.10.99.11'], ['ACC-A2', '10.10.99.12'], ['ACC-B1', '10.10.199.11'], ['ACC-B2', '10.10.199.12']])
    c.push({ t: 'ssh', from: 'IT-ADMIN', to: ip, label: `IT can manage ${n}` });
  c.push({ t: 'nossh', from: 'PC-A-STAFF', to: '10.10.254.11', label: 'Office staff cannot log in to network gear' });
  c.push({ t: 'links', label: 'Every backup path is up' }, backup(c));
  return c;
}

// Gateways work in pairs, so a repair counts only when each of them can do the whole
// job alone. Every gateway is switched off in turn (on a copy) and the users are tested.
const backup = list => ({ t: 'backup', label: 'Users stay online, and guests stay out, if any one gateway switch fails', list: list.filter(c => ['subnet', 'ping', 'dns', 'web', 'noping', 'noweb'].includes(c.t)) });
function survives(net, list) {
  for (const n of new Set(Object.values(net.S.hsrp).map(h => h.dev))) {
    const copy = Sim.clone(net); copy.devs[n].on = false; Sim.solve(copy);
    for (const c of list) { const r = runCheck(copy, c); if (!r.ok) return { ok: false, why: `With ${n} switched off, this fails: ${c.label}` }; }
  }
  return { ok: true };
}

function runCheck(net, c) {
  const f = c.from && net.devs[c.from], ip = s => Sim.ip2n(s); if (c.from && !f) return { ok: false, why: `${c.from} is not on the map` };
  const target = () => ip(c.to) !== null ? ip(c.to) : net.devs[c.to] && Sim.hostIp(net.devs[c.to]) ? Sim.hostIp(net.devs[c.to]).ip : null;
  switch (c.t) {
    case 'subnet': { const h = Sim.hostIp(f); if (!h) return { ok: false, why: f.rt.why }; return { ok: Sim.and(h.ip, h.mask) === ip(c.net), why: `it has ${Sim.n2ip(h.ip)}` }; }
    case 'ping': case 'noping': { const t = target(); if (t === null) return { ok: false, why: `${c.to} has no address` }; const r = Sim.flow(net, c.from, t); return c.t === 'ping' ? r : { ok: !r.ok && Sim.hostIp(f) !== null, why: r.ok ? 'the ping got through' : 'it has no address to test with', path: r.path }; }
    case 'dns': { const r = Sim.resolve(net, c.from, c.to); return { ok: !r.err, why: r.err }; }
    case 'web': { const t = target(); return Sim.browse(net, c.from, t === null ? c.to : Sim.n2ip(t)); }
    case 'noweb': { const t = target(); const r = Sim.browse(net, c.from, t === null ? c.to : Sim.n2ip(t)); return { ok: !r.ok, why: 'the page opened' }; }
    case 'ssh': { const r = Sim.flow(net, c.from, target(), { proto: 'tcp', dport: 22 }); if (!r.ok) return r; const t = net.S.t[r.at]; // the port answers, but can anybody get in?
      return t.vty.login === 'local' && Object.values(t.users).some(u => u.type !== 'none') ? r : { ok: false, why: `${r.at} has no user account that can log in with SSH` }; }
    case 'nossh': { for (const [dport, name] of [[22, 'SSH'], [23, 'Telnet']]) if (Sim.flow(net, c.from, target(), { proto: 'tcp', dport }).ok) return { ok: false, why: `${name} answered with a login prompt` }; return { ok: true }; }
    case 'backup': return survives(net, c.list);
    case 'links': { const bad = net.links.filter(l => !l.up); return { ok: !bad.length, why: bad.map(l => `${l.a[0]} to ${l.b[0]}`).join(', ') + ' is down' }; }
    case 'fn': { const r = c.fn(net, Sim); return typeof r === 'string' ? { ok: false, why: r } : { ok: !!r, why: c.miss || 'not done yet' }; }
  }
}
const api = { campus, campusChecks, runCheck, backup };
if (node) module.exports = api; root.Campus = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* Automatic network design: a short brief in, a working network out.
   Produces the VLSM plan, device configs, a parts list and a live simulated network. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined';
const Sim = node ? require('./sim.js') : root.Sim, Cli = node ? require('./cli.js') : root.Cli;
const { n2ip, ip2n, len2mask, inv } = Sim;

// The outside world used by every small site: an ISP router, a public web/DNS server and a stranger.
function world(net, x = 600, y = 50) {
  const I = net.devs.INTERNET = Sim.newDevice('INTERNET', 'router', { x, y, locked: true });
  net.devs['WEB-WORLD'] = Sim.newDevice('WEB-WORLD', 'server', { x: x - 230, y, who: 'Websites and public DNS', services: ['dns', 'http'], locked: true, host: { dhcp: false, ip: '192.0.2.10', mask: '255.255.255.0', gw: '192.0.2.1', dns: '192.0.2.10' } });
  net.devs.STRANGER = Sim.newDevice('STRANGER', 'pc', { x: x + 230, y, who: 'A stranger on the Internet', host: { dhcp: false, ip: '198.18.0.66', mask: '255.255.255.0', gw: '198.18.0.1', dns: '192.0.2.10' } });
  Cli.script(net2(net), 'INTERNET', `interface lo0
ip address 198.51.100.1 255.255.255.255
interface g0/0/0
ip address 203.0.113.1 255.255.255.248
no shutdown
interface g0/0/1
ip address 192.0.2.1 255.255.255.0
no shutdown
interface g0/0/2
ip address 198.18.0.1 255.255.255.0
no shutdown`);
  Sim.addLink(net, ['INTERNET', 'GigabitEthernet0/0/1'], ['WEB-WORLD', 'eth0']); Sim.addLink(net, ['INTERNET', 'GigabitEthernet0/0/2'], ['STRANGER', 'eth0']);
  net.dns = { 'internet.example': '192.0.2.10' }; I.startup = JSON.stringify(I.cfg); I.dirty = false;
}
const net2 = net => { Sim.solve(net); return net; };

// a personal account, a domain name and an RSA key: without all three, SSH does not work
const LOGIN = 'ip domain-name lab.example\nusername admin privilege 15 secret LabOnly-Change-Me\nip ssh version 2\ncrypto key generate rsa modulus 2048';

// spec: {devs:[[name,kind,x,y,extra]], links:['A g0/0/0 B f0/1'], cfg:{NAME:'commands'}}
function site(spec) {
  const net = Sim.newNet(); net.site = spec.site; world(net, spec.wx, spec.wy);
  for (const [n, k, x, y, e] of spec.devs) net.devs[n] = Sim.newDevice(n, k, Object.assign({ x, y }, e));
  for (const l of spec.links || []) { const [a, ap, b, bp] = l.split(' '); Sim.addLink(net, [a, Sim.parseIf(ap) || ap], [b, Sim.parseIf(bp) || bp]); }
  Sim.solve(net); net.batch = true; // recalculate once at the end, not after every line
  for (const n in spec.cfg || {}) { const e = Cli.script(net, n, spec.cfg[n]); if (e.length) throw new Error(e.join('\n')); net.devs[n].startup = JSON.stringify(net.devs[n].cfg); net.devs[n].dirty = false; }
  delete net.batch; settle(net); for (const n in spec.cfg || {}) net.devs[n].startup = JSON.stringify(net.devs[n].cfg); return net;
}
function settle(net) { for (const d of Object.values(net.devs)) { d.rt.log = []; d.rt.nat = []; if (!Sim.isHost(d)) d.dirty = false; } Sim.solve(net); }

// ---------- the automatic designer ----------
const PRICE = { router: 900, l3: 2600, l2: 700 }; // example prices, for comparing designs only
const KINDS = { house: 'House', coffee: 'Coffee shop', office: 'Office', plant: 'Factory or warehouse' };
function plan(b) {
  const g = 1 + (b.growth || 0) / 100, v = [];
  const add = (id, name, hosts, who) => hosts > 0 && v.push({ id, name, hosts, need: Math.ceil(hosts * g) + 3, who });
  add(10, 'STAFF', b.staff, 'staff computers'); add(20, 'GUEST', b.guests, 'visitors, Internet only'); add(30, 'SERVERS', b.servers, 'servers'); add(40, 'DEVICES', b.devices, 'cameras, tills and machines'); v.push({ id: 99, name: 'MGMT', hosts: 4, need: 12, who: 'network gear and the IT desk' });
  let at = ip2n('10.20.0.0');
  for (const x of v.sort((p, q) => q.need - p.need || p.id - q.id)) { let l = 30; while (2 ** (32 - l) - 2 < x.need) l--; const size = 2 ** (32 - l); at = Math.ceil(at / size) * size; Object.assign(x, { len: l, net: at, mask: len2mask(l), usable: size - 2 }); at += size; }
  return v.sort((a, c) => a.id - c.id);
}
// the player's own address plan: { vlan id: '10.20.0.0/26' or '10.20.0.0 255.255.255.192' }
function readNet(s) { const m = /^\s*(\d+(?:\.\d+){3})\s*(?:\/\s*(\d+)|\s+(\d+(?:\.\d+){3}))\s*$/.exec(s || ''); if (!m || m[1].split('.').some(x => +x > 255)) return null; const len = m[2] !== undefined ? +m[2] : Array.from({ length: 31 }, (_, i) => i).find(i => n2ip(len2mask(i)) === m[3]); return len >= 8 && len <= 30 ? { net: ip2n(m[1]), len } : null; }
function checkPlan(b, given) {
  const lo = ip2n('10.20.0.0'), hi = ip2n('10.20.253.255'), want = plan(b).map(x => ({ x, r: readNet(given[x.id]) })), end = r => r.net + 2 ** (32 - r.len) - 1;
  const rows = want.map(({ x, r }) => { const no = why => ({ id: x.id, name: x.name, ok: false, why }); if (!r) return no('write a network and its size, like 10.20.30.0/24');
    if (r.net % 2 ** (32 - r.len)) return no(`${n2ip(r.net)} is not the first address of a /${r.len} network`);
    if (r.net < lo || end(r) > hi) return no('stay between 10.20.0.0 and 10.20.253.255');
    if (r.len > x.len) return no('too small for these devices, the growth and the gateways');
    if (r.len < x.len) return no('bigger than it needs to be: a smaller network also fits');
    const o = want.find(w => w.x !== x && w.r && r.net <= end(w.r) && w.r.net <= end(r)); return o ? no(`overlaps with ${o.x.name}`) : { id: x.id, name: x.name, ok: true }; });
  return { rows, vlans: rows.every(r => r.ok) ? want.map(({ x, r }) => Object.assign(x, { net: r.net })) : null };
}
function design(b, own) {
  const v = own || plan(b), wired = b.staff + b.guests + b.servers + b.devices + 1, nAcc = Math.max(1, Math.ceil(wired * (1 + (b.growth || 0) / 100) / 24));
  const ha = !!b.redundant, big = ha || nAcc > 1, cores = ha ? 2 : big ? 1 : 0;
  const bom = [{ item: 'Edge router', kind: 'router', qty: 1 }, { item: 'Core switch (Layer 3)', kind: 'l3', qty: cores }, { item: 'Access switch, 24 ports', kind: 'l2', qty: nAcc }].filter(x => x.qty).map(x => Object.assign(x, { each: PRICE[x.kind], cost: x.qty * PRICE[x.kind] }));
  const out = { brief: b, vlans: v, bom, cost: bom.reduce((a, x) => a + x.cost, 0), nAcc, cores, notes: [] };
  if (nAcc > 6) { out.notes.push('This needs more than 6 access switches. Split it into several closets with a distribution layer, like the campus.'); return out; }
  const M = v.find(x => x.id === 99), ids = v.map(x => x.id).join(','), first = x => n2ip(x.net + 1), cfg = {}, links = [], devs = [];
  const aclGuest = `ip access-list extended GUEST-IN\nremark DHCP requests, and relayed replies between the cores\npermit udp any eq bootpc host 255.255.255.255 eq bootps\npermit udp host 10.20.254.1 eq bootps any eq bootps\nremark Internet only: no private networks\ndeny ip any 10.0.0.0 0.255.255.255\ndeny ip any 172.16.0.0 0.15.255.255\ndeny ip any 192.168.0.0 0.0.255.255\npermit ip any any\nexit`;
  const mgmt = `ip access-list standard SSH-MGMT\npermit ${n2ip(M.net)} ${n2ip(inv(M.mask))}\ndeny any log\nline vty 0 15\naccess-class SSH-MGMT in\nlogin local\ntransport input ssh\nexit\n${LOGIN}\nservice password-encryption`;
  const vl = v.map(x => `vlan ${x.id}\nname ${x.name}`).join('\n') + '\nvlan 666\nname PARKING\nvlan 999\nname NATIVE';
  const trunk = `switchport trunk native vlan 999\nswitchport trunk allowed vlan ${ids},999\nswitchport mode trunk\nswitchport nonegotiate`;
  devs.push(['EDGE', 'router', 600, 150]); links.push('INTERNET g0/0/0 EDGE g0/0/0');
  let e = `interface lo0\nip address 10.20.254.1 255.255.255.255\ninterface g0/0/0\ndescription TO INTERNET\nip address 203.0.113.2 255.255.255.248\nip nat outside\nno shutdown\nip route 0.0.0.0 0.0.0.0 203.0.113.1\nip access-list standard INSIDE\npermit 10.20.0.0 0.0.255.255\nexit\nip nat inside source list INSIDE interface g0/0/0 overload\n`;
  for (const x of v) if (![30, 99].includes(x.id)) e += `ip dhcp excluded-address ${first(x)} ${n2ip(x.net + 3)}\nip dhcp pool ${x.name}\nnetwork ${n2ip(x.net)} ${n2ip(x.mask)}\ndefault-router ${first(x)}\ndns-server 192.0.2.10\nexit\n`;
  const C = Array.from({ length: cores }, (_, i) => 'CORE-' + (i + 1)), A = Array.from({ length: nAcc }, (_, i) => 'ACCESS-' + (i + 1));
  if (cores) {
    C.forEach((c, i) => {
      devs.push([c, 'l3', ha ? 430 + i * 340 : 600, 260]); links.push(`EDGE g0/0/${i + 1} ${c} g1/0/1`);
      const p = ip2n('10.20.255.0') + i * 4;
      e += `interface g0/0/${i + 1}\ndescription TO ${c}\nip address ${n2ip(p + 1)} 255.255.255.252\nip nat inside\nno shutdown\n`;
      cfg[c] = `${vl}\nip routing\nspanning-tree vlan ${ids},999 priority ${i ? 28672 : 24576}\n${aclGuest}\ninterface g1/0/1\ndescription TO EDGE\nno switchport\nip address ${n2ip(p + 2)} 255.255.255.252\n` +
        A.map((a, j) => `interface g1/0/${j + 3}\ndescription TO ${a}\n${trunk}\nspanning-tree guard root\n`).join('') + `interface range g1/0/${A.length + 3} - 22\nswitchport access vlan 666\nshutdown\ninterface range g1/1/1 - 4\nshutdown\n` +
        (ha ? `interface range g1/0/23 - 24\ndescription TO ${C[1 - i]}\n${trunk}\nchannel-group 1 mode active\n` : 'interface range g1/0/23 - 24\nswitchport access vlan 666\nshutdown\n') + 'interface g1/0/2\nswitchport access vlan 666\nshutdown\n' +
        v.map(x => `interface vlan ${x.id}\ndescription ${x.name}\nip address ${n2ip(x.net + (ha ? 2 + i : 1))} ${n2ip(x.mask)}\n${![30, 99].includes(x.id) ? 'ip helper-address 10.20.254.1\n' : ''}${x.id === 20 ? 'ip access-group GUEST-IN in\n' : ''}${ha ? `standby ${x.id} ip ${first(x)}\nstandby ${x.id} priority ${i ? 100 : 110}\nstandby ${x.id} preempt\n` : ''}no shutdown\n`).join('') +
        `router ospf 1\nrouter-id 10.20.254.${i + 2}\npassive-interface default\nno passive-interface g1/0/1\nnetwork 10.20.0.0 0.0.255.255 area 0\nexit\n${mgmt}`;
    });
    if (ha) links.push('CORE-1 g1/0/23 CORE-2 g1/0/23', 'CORE-1 g1/0/24 CORE-2 g1/0/24');
    e += `router ospf 1\nrouter-id 10.20.254.1\npassive-interface g0/0/0\nnetwork 10.20.0.0 0.0.255.255 area 0\ndefault-information originate\nexit\n`;
  } else {
    links.push('EDGE g0/0/1 ACCESS-1 g0/1'); e += aclGuest + '\ninterface g0/0/1\nno shutdown\n';
    for (const x of v) e += `interface g0/0/1.${x.id}\nencapsulation dot1q ${x.id}\ndescription ${x.name}\nip address ${first(x)} ${n2ip(x.mask)}\nip nat inside\n${x.id === 20 ? 'ip access-group GUEST-IN in\n' : ''}`;
  }
  cfg.EDGE = e + mgmt;
  // spread the people over the access switches, one stand-in computer per VLAN and switch
  const pool = []; for (const x of [M, ...v.filter(x => x !== M)]) for (let i = 0; i < (x.id === 99 ? 1 : x.hosts); i++) pool.push(x);
  const per = A.map(() => []); pool.forEach((x, i) => per[x.id === 99 ? 0 : i % A.length].push(x));
  const total = per.reduce((a, p) => a + new Set(p).size, 0); let k = 0, srvNo = 0;
  A.forEach((a, i) => {
    const w = 1060 / A.length, cx = 70 + w * (i + 0.5); devs.push([a, 'l2', cx, 390]);
    if (cores) C.forEach((c, j) => links.push(`${c} g1/0/${i + 3} ${a} g0/${j + 1}`));
    let port = 1, t = `${vl}\nspanning-tree portfast default\n`; const groups = [...new Set(per[i])].sort((p, q) => p.id - q.id);
    groups.forEach(x => {
      const n = Math.min(per[i].filter(y => y === x).length, 25 - port), last = port + Math.max(1, n) - 1;
      if (port > 24) return;
      t += `interface range f0/${port} - ${last}\ndescription ${x.name}\nswitchport access vlan ${x.id}\nswitchport mode access\nswitchport port-security\nswitchport port-security maximum 2\nswitchport port-security violation restrict\nswitchport port-security mac-address sticky\nspanning-tree portfast\nspanning-tree bpduguard enable\n`;
      const st = x.id === 30 || x.id === 99, nm = (x.id === 99 ? 'IT-DESK' : { 10: 'STAFF-', 20: 'GUEST-', 30: 'SERVER-', 40: 'DEVICE-' }[x.id] + (i + 1));
      devs.push([nm, x.id === 30 ? 'server' : 'pc', 60 + (k + 0.5) * 1080 / total, 530, { who: x.who, vlan: x.id, guest: x.id === 20, services: x.id === 30 ? ['http'] : [], host: st ? { dhcp: false, ip: n2ip(x.net + (x.id === 99 ? x.usable - 1 : 4 + srvNo++)), mask: n2ip(x.mask), gw: first(x), dns: '192.0.2.10' } : { dhcp: true } }]); k++;
      links.push(`${a} f0/${port} ${nm} eth0`); port = last + 1;
    });
    if (port <= 24) t += `interface range f0/${port} - 24\ndescription UNUSED\nswitchport access vlan 666\nswitchport mode access\nshutdown\n`;
    t += `interface ${ha ? 'range g0/1 - 2' : 'g0/1'}\ndescription UPLINK\n${trunk}\n` + (ha ? '' : 'interface g0/2\nswitchport access vlan 666\nshutdown\n') + `interface vlan 99\nip address ${n2ip(M.net + 4 + i)} ${n2ip(M.mask)}\nno shutdown\nip default-gateway ${first(M)}\n${mgmt}`;
    cfg[a] = t;
  });
  out.net = site({ site: b.kind, devs, links, cfg, wy: 50 }); out.configs = cfg;
  return out;
}
// the tests every generated design has to pass before it is handed over
function designChecks(d) {
  const c = [], H = Object.values(d.net.devs).filter(x => x.vlan), srv = H.find(x => x.vlan === 30), staff = H.find(x => x.vlan === 10), M = d.vlans.find(x => x.id === 99);
  for (const h of H) { c.push({ t: 'ping', from: h.name, to: '192.0.2.10', label: `${h.name} reaches the Internet` });
    if (h.guest) { if (staff) c.push({ t: 'noping', from: h.name, to: staff.name, label: `${h.name} cannot reach staff computers` }); if (srv) c.push({ t: 'noweb', from: h.name, to: srv.name, label: `${h.name} cannot open the server` }); }
    else if (srv && h !== srv) c.push({ t: 'web', from: h.name, to: srv.name, label: `${h.name} opens the server` }); }
  c.push({ t: 'ssh', from: 'IT-DESK', to: n2ip(M.net + 4), label: 'IT can manage the switches' }); if (staff) c.push({ t: 'nossh', from: staff.name, to: n2ip(M.net + 4), label: 'Staff cannot log in to the switches' });
  c.push({ t: 'nossh', from: 'STRANGER', to: '203.0.113.2', label: 'Strangers cannot log in to the router' }, { t: 'links', label: 'Every cable is up' });
  if (d.cores === 2) c.push({ t: 'backup', label: 'Users stay online, and guests stay out, if either core switch fails', list: c.filter(x => ['ping', 'web', 'noping', 'noweb'].includes(x.t)) });
  return c;
}

// ---------- config templates ----------
const render = (tpl, vars) => tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => { if (!(k in vars)) throw new Error(`Unknown variable {{${k}}}`); return vars[k]; });

const api = { LOGIN, site, world, settle, plan, checkPlan, design, designChecks, render, KINDS, PRICE };
if (node) module.exports = api; root.Designer = api;
})(typeof window !== 'undefined' ? window : globalThis);

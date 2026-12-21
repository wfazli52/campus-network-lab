'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Sim = require('../sim.js'), Cli = require('../cli.js'), { campus, campusChecks, runCheck } = require('../campus.js');

const failures = net => campusChecks().map(c => [c, runCheck(net, c)]).filter(([, r]) => !r.ok).map(([c, r]) => `${c.label}: ${r.why}`);
const run = (net, dev, ...cmds) => { const s = Cli.newSession(dev); let r; for (const c of cmds) r = Cli.exec(net, s, c); return r; };

test('the shipped campus configs work end to end', () => assert.deepEqual(failures(campus()), []));

test('HSRP active and STP root follow the design', () => {
  const net = campus(); const act = {};
  for (const h of Object.values(net.S.hsrp)) if (h.state === 'Active') act[h.g.g] = h.dev;
  assert.deepEqual(act, { 10: 'DIST-A1', 20: 'DIST-A2', 30: 'DIST-A2', 50: 'DIST-A1', 99: 'DIST-A1', 110: 'DIST-B1', 120: 'DIST-B2', 130: 'DIST-B2', 199: 'DIST-B1' });
  for (const v in act) assert.equal(net.S.stpOf(+v).root[act[v]], act[v]);
});

test('no VLAN has a forwarding loop', () => {
  const net = campus();
  for (const v of [10, 20, 30, 50, 99, 110, 120, 130, 199, 999]) { const s = net.S.stpOf(v), on = s.nodes.filter(n => s.edges.some(e => e.a === n || e.b === n)); if (on.length) assert.equal(s.edges.filter(e => e.fwd).length, on.length - new Set(on.map(n => s.root[n])).size, 'vlan ' + v); }
});

test('losing any single core, distribution switch or cable keeps users online', () => {
  const users = ['PC-A-STAFF', 'PC-A-FIN', 'PC-B-STAFF', 'PC-B-PROD', 'LAPTOP-A-GUEST'];
  const ok = (net, what) => users.forEach(u => { const r = Sim.flow(net, u, Sim.ip2n('198.51.100.1')); assert.ok(r.ok, `${u} with ${what} down: ${r.why}`); });
  for (const n of ['CORE-SW1', 'CORE-SW2', 'DIST-A1', 'DIST-A2', 'DIST-B1', 'DIST-B2']) { const net = campus(); net.devs[n].on = false; Sim.solve(net); ok(net, n); }
  campus().links.forEach((l, i) => { if (/ISP|PC|LAPTOP|SRV|IT-/.test(l.a[0] + l.b[0])) return; const net = campus(); net.links[i].cut = true; Sim.solve(net); ok(net, l.a.join(' ')); });
});

test('CLI: abbreviations, modes, errors', () => {
  const net = campus();
  assert.match(run(net, 'ACC-A1', 'sh ip int br').out, /Vlan99 +10\.10\.99\.11/);
  assert.match(run(net, 'ACC-A1', 'conf t', 'int fa0/1', 'sw acc vl 20', 'do sh run int f0/1').out, /switchport access vlan 20/);
  assert.match(run(net, 'ACC-A1', 'show ip').out, /Incomplete/);
  assert.match(run(net, 'ACC-A1', 'sh flurb').out, /Invalid input/);
  assert.match(run(net, 'ACC-A1', 'vlan 10').out, /configuration mode/);
  const s = Cli.newSession('DIST-A1'); Cli.exec(net, s, 'conf t'); assert.equal(Cli.promptOf(net, s), 'DIST-A1(config)# ');
  Cli.exec(net, s, 'interface range gi1/0/5 - 7'); assert.equal(s.ifs.length, 3); assert.equal(Cli.complete(net, s, 'swi'), 'switchport ');
  assert.match(Cli.help(net, s, 'switchport trunk '), /allowed/);
});

test('every show command answers on every device', () => {
  const net = campus();
  for (const d of Object.values(net.devs)) if (!Sim.isHost(d)) for (const p of Cli.GRAMMAR.exec.filter(x => x.startsWith('show'))) {
    const c = p.replace('<if>', Sim.MODELS[d.kind].ports[0]).replace('<n>', '10').replace('<ip>', '198.51.100.1').replace('<w>', 'SSH-MGMT'); const r = run(net, d.name, c);
    assert.ok(typeof r.out === 'string' && !/undefined|\bNaN\b|Not available/.test(r.out), `${d.name}: ${c}\n${r.out}`); }
});

test('faults behave like the real thing', () => {
  let net = campus(); run(net, 'EDGE-R1', 'conf t', 'int g0/0/2', 'no ip nat inside'); // some flows hash through CORE-SW2
  const lost = [...Array(20)].filter((_, i) => { const p = Sim.send(net, 'CORE-SW2', { src: Sim.ip2n('10.10.10.' + (20 + i)), dst: Sim.ip2n('198.51.100.1'), proto: 'icmp', sport: 1, dport: 0 }, []); return p.p.src === Sim.ip2n('10.10.10.' + (20 + i)); });
  assert.ok(lost.length, 'untranslated packets leave');
  net = campus(); net.devs['SRV-WEB'].mac = '0050.dead.beef'; Sim.solve(net); assert.equal(net.devs['ACC-A2'].rt.err['FastEthernet0/2'], 'psecure-violation');
  run(net, 'ACC-A2', 'conf t', 'int f0/2', 'no shutdown'); assert.ok(net.devs['ACC-A2'].rt.err['FastEthernet0/2'], 'no shutdown alone does not recover');
  run(net, 'ACC-A2', 'clear port-security sticky interface f0/2'); run(net, 'ACC-A2', 'conf t', 'int f0/2', 'shutdown', 'no shutdown'); assert.deepEqual(failures(net), []);
  net = campus(); run(net, 'ACC-B1', 'conf t', 'spanning-tree vlan 110 priority 0'); assert.match(run(net, 'DIST-B1', 'show spanning-tree inconsistentports').out, /Root Inconsistent/);
  net = campus(); run(net, 'ACC-A1', 'conf t', 'int g0/1', 'switchport trunk native vlan 10'); assert.match(run(net, 'ACC-A1', 'show spanning-tree vlan 10').out, /PVID_Inc/);
  net = campus(); run(net, 'DIST-A1', 'conf t', 'int range g1/0/23-24', 'channel-group 1 mode on'); assert.match(run(net, 'DIST-A1', 'show etherchannel summary').out, /Po1\(SD\)/);
});

test('ACL editing by sequence number, saving and reload', () => {
  const net = campus();
  run(net, 'DIST-A2', 'conf t', 'ip access-list extended GUEST-A-IN', 'no 40', '15 permit icmp any any');
  const o = run(net, 'DIST-A2', 'show access-lists GUEST-A-IN').out; assert.match(o, /15 permit icmp any any/); assert.doesNotMatch(o, /eq domain/);
  run(net, 'DIST-A2', 'reload'); assert.match(run(net, 'DIST-A2', 'show access-lists GUEST-A-IN').out, /eq domain/);
});

test('router on a stick with local DHCP and NAT works from a blank bench', () => {
  const net = Sim.newNet(); net.dns = {};
  for (const [n, k] of [['R1', 'router'], ['SW1', 'l2'], ['A', 'pc'], ['B', 'pc']]) net.devs[n] = Sim.newDevice(n, k);
  Sim.addLink(net, ['R1', 'GigabitEthernet0/0/0'], ['SW1', 'GigabitEthernet0/1']); Sim.addLink(net, ['SW1', 'FastEthernet0/1'], ['A', 'eth0']); Sim.addLink(net, ['SW1', 'FastEthernet0/2'], ['B', 'eth0']); Sim.solve(net);
  const e = [...Cli.script(net, 'SW1', 'vlan 10\nvlan 20\nint f0/1\nsw mode acc\nsw acc vlan 10\nint f0/2\nsw mode acc\nsw acc vlan 20\nint g0/1\nsw mode trunk'),
    ...Cli.script(net, 'R1', 'int g0/0/0\nno shut\nint g0/0/0.10\nencap dot1q 10\nip address 192.168.10.1 255.255.255.0\nint g0/0/0.20\nencap dot1q 20\nip address 192.168.20.1 255.255.255.0\nip dhcp pool A\nnetwork 192.168.10.0 255.255.255.0\ndefault-router 192.168.10.1\nip dhcp pool B\nnetwork 192.168.20.0 255.255.255.0\ndefault-router 192.168.20.1')];
  assert.deepEqual(e, []); assert.ok(Sim.flow(net, 'A', Sim.hostIp(net.devs.B).ip).ok);
});

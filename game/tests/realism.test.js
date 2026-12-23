'use strict';
// The things a real job depends on: repairs that are complete, and commands that behave like the real ones.
const test = require('node:test'), assert = require('node:assert/strict');
const Sim = require('../sim.js'), Cli = require('../cli.js'), Mi = require('../missions.js'); require('../places.js');
const { campus, runCheck } = require('../campus.js');
const job = id => Mi.MISSIONS.find(m => m.id === id);
const failed = (id, ...steps) => { const m = job(id), net = m.make(); for (const [d, t] of steps) assert.deepEqual(Cli.script(net, d, t), []); return m.checks().map(c => [c, runCheck(net, c)]).filter(([, r]) => !r.ok).map(([c, r]) => c.label + ': ' + r.why).join('\n'); };
const type = (net, dev, ...cmds) => { const s = Cli.newSession(dev, true); let out = ''; for (const c of cmds) out += Cli.promptOf(net, s) + c + '\n' + Cli.exec(net, s, c).out + '\n'; return { out, s, prompt: Cli.promptOf(net, s) }; };
const relay = 'interface vlan 120\nip helper-address 10.10.254.1';

test('repairing one gateway of a pair is not enough', () => {
  assert.match(failed('k1', ['DIST-B1', relay]), /With DIST-B1 switched off/); assert.match(failed('k1', ['DIST-B2', relay]), /With DIST-B2 switched off/);
  assert.match(failed('k1', ['DIST-B1', relay], ['DIST-B2', 'interface vlan 120\nshutdown']), /With DIST-B1 switched off/);
  assert.equal(failed('k1', ['DIST-B1', relay], ['DIST-B2', relay]), ''); });
test('switching off a gateway is not a security fix', () => assert.match(failed('k3', ['DIST-A2', 'interface vlan 30\nshutdown']), /With DIST-A1 switched off/));

test('gadgets must be kept away from the whole home network, not from one computer', () => assert.match(failed('h6', ['HOME-RTR', 'ip access-list extended ONE\ndeny ip any host 192.168.10.21\npermit ip any any\ninterface g0/0/1.20\nip access-group ONE in']), /cannot reach the TV/));

test('a console starts at ">" and "en" works', () => {
  const net = campus(); let r = type(net, 'DIST-A1', 'show ip interface brief', 'show running-config', 'configure terminal'); assert.match(r.out, /10\.10\./); assert.equal(r.prompt, 'DIST-A1> '); assert.equal((r.out.match(/Invalid input/g) || []).length, 2);
  r = type(net, 'DIST-A1', 'en', 'conf t'); assert.equal(r.prompt, 'DIST-A1(config)# '); });
test('passwords and keys never show in the running configuration', () => { const o = type(campus(), 'DIST-A1', 'en', 'sh run').out; assert.match(o, /enable secret \d \$/); assert.match(o, /username netadmin privilege 15 secret \d \$/); assert.doesNotMatch(o, /LabOnly|crypto key/); });
test('reload asks first, and can be cancelled', () => { const net = campus(); let r = type(net, 'DIST-A1', 'en', 'conf t', 'hostname X', 'end', 'reload', 'n'); assert.equal(r.prompt, 'X# '); r = type(net, 'DIST-A1', 'en', 'reload', ''); assert.equal(r.prompt, 'DIST-A1> '); });

test('ipconfig hides the DNS server until /all, as on Windows', () => {
  const net = Mi.HOUSE(), a = type(net, 'LAPTOP', 'ipconfig').out, b = type(net, 'LAPTOP', 'ipconfig /all').out; assert.doesNotMatch(a, /DNS Servers|Physical/); assert.match(b, /DNS Servers[ .]+: 192\.0\.2\.10/); assert.match(b, /Physical Address[ .]+: ([0-9A-F]{2}-){5}[0-9A-F]{2}/);
  type(net, 'LAPTOP', 'ipconfig /release'); assert.equal(Sim.hostIp(net.devs.LAPTOP), null); type(net, 'LAPTOP', 'ipconfig /renew'); assert.ok(Sim.hostIp(net.devs.LAPTOP));
  type(net, 'LAPTOP', 'netsh interface ip set address "Ethernet" static 192.168.1.9 255.255.255.0 192.168.1.1'); assert.equal(Sim.n2ip(Sim.hostIp(net.devs.LAPTOP).ip), '192.168.1.9'); });

test('SSH needs an account, a key and login local', () => {
  const net = Mi.HOUSE(), ssh = u => type(net, 'LAPTOP', `ssh ${u}@192.168.1.1`), can = () => runCheck(net, { t: 'ssh', from: 'LAPTOP', to: '192.168.1.1' }).ok;
  assert.equal(ssh('admin').prompt, 'HOME-RTR# '); assert.match(ssh('nobody').out, /Permission denied/); assert.ok(can());
  Cli.script(net, 'HOME-RTR', 'line vty 0 4\nlogin'); assert.match(ssh('admin').out, /denied/); assert.ok(!can()); Cli.script(net, 'HOME-RTR', 'line vty 0 4\nlogin local\nexit\ncrypto key zeroize rsa'); assert.match(ssh('admin').out, /refused/); assert.ok(!can()); });
test('an open Telnet port counts as a way in, even without SSH', () => { const net = Mi.HOUSE(); Cli.script(net, 'HOME-RTR', 'crypto key zeroize rsa\nline vty 0 4\nno access-class MGMT in\ntransport input telnet'); assert.match(runCheck(net, { t: 'nossh', from: 'STRANGER', to: '203.0.113.2' }).why, /Telnet/); });

test('the account job: half measures do not pass', () => {
  const base = 'ip domain-name office.example\ncrypto key generate rsa modulus 2048\nip ssh version 2\nusername sam privilege 15 secret Lab-Only-1\nline vty 0 4\nlogin local\nno password\ntransport input ssh', go = (a, b) => failed('o10', ['OFF-SW1', base.replace(a, b)]);
  assert.equal(go('x', 'x'), ''); assert.match(go('2048', '1024'), /only 1024 bits/); assert.match(go('15 secret', '15 password'), /use "secret"/); assert.match(go('input ssh', 'input all'), /Telnet/); assert.match(go('login local\n', ''), /no user account that can log in/); assert.match(go('no password\n', ''), /still on the vty/);
  assert.match(failed('o10', ['OFF-SW1', base + '\nno access-class MGMT in']), /Sales cannot log in/);
  const net = job('o10').make(); assert.match(type(net, 'IT-PC', 'telnet 172.16.99.11').prompt, /OFF-SW1> /); // the problem can be seen
  const r = type(net, 'OFF-SW1', 'en', 'conf t', 'crypto key generate rsa', 'ip domain-name office.example', 'crypto key generate rsa', '2048', 'username sam priv 15 sec Lab-Only-1'); assert.match(r.out, /define a domain-name first[\s\S]*How many bits[\s\S]*2048 bit RSA/); assert.equal(net.S.t['OFF-SW1'].users.sam.type, 'secret'); });

test('DHCP snooping blocks answers from untrusted ports', () => {
  const net = Mi.OFFICE(), up = () => !!Sim.hostIp(net.devs['SALES-1']); assert.ok(up()); Cli.script(net, 'OFF-SW1', 'ip dhcp snooping\nip dhcp snooping vlan 10'); assert.ok(!up()); assert.match(net.devs['SALES-1'].rt.why, /not a trusted port/);
  Cli.script(net, 'OFF-SW1', 'interface g0/1\nip dhcp snooping trust'); assert.ok(up()); assert.match(type(net, 'OFF-SW1', 'show ip dhcp snooping binding').out, /172\.16\.10\.\d+ .*FastEthernet0\/1/); });
test('access lists understand established and echo-reply', () => {
  const net = Mi.HOUSE(), ok = k => k === 'web' ? Sim.browse(net, 'LAPTOP', '192.0.2.10').ok : Sim.flow(net, 'LAPTOP', Sim.ip2n('192.0.2.10')).ok;
  Cli.script(net, 'HOME-RTR', 'access-list 101 permit tcp any any established\ninterface g0/0/0\nip access-group 101 in'); assert.ok(ok('web')); assert.ok(!ok('ping')); Cli.script(net, 'HOME-RTR', 'access-list 101 permit icmp any any echo-reply'); assert.ok(ok('ping')); assert.ok(!Sim.flow(net, 'STRANGER', Sim.ip2n('203.0.113.2')).ok); });
test('voice VLAN shows where a real switch shows it', () => { const net = Mi.OFFICE(); assert.deepEqual(Cli.script(net, 'OFF-SW2', 'vlan 30\nname VOICE\ninterface f0/1\nswitchport voice vlan 30'), []); const o = type(net, 'OFF-SW2', 'show interfaces f0/1 switchport', 'show vlan brief').out; assert.match(o, /Voice VLAN: 30 \(VOICE\)/); assert.match(o, /30 +VOICE +active +Fa0\/1/); });
test('OSPF debug names a timer mismatch', () => { const net = campus(); Cli.script(net, 'DIST-A1', 'interface g1/0/1\nip ospf hello-interval 30'); assert.match(type(net, 'DIST-A1', 'en', 'debug ip ospf hello').out, /Mismatched hello parameters[\s\S]*Hello R 10 C 30/); });

test('everyday commands are understood', () => {
  const net = campus(), s = Cli.newSession('DIST-A1');
  for (const c of `en|sh mac address-table vlan 10|sh mac add int g1/0/3|sh ip ospf|sh ip ospf int g1/0/1|sh standby|sh span root|sh span summary|sh span int g1/0/3|sh cdp nei det|sh lldp nei|sh inv|sh env|sh proc cpu|sh ip dhcp server stat|sh ip dhcp conf|sh int counters err|sh int status err|clear counters|clear mac address-table dynamic|clear arp|clear ip dhcp binding *|sh ip access-lists SSH-MGMT|sh tech|sh priv|sh users|sh ip ssh|sh flash|sh ip int vlan 10|term len 0|term mon|ping 10.10.50.10 repeat 20|ping 10.10.50.10 source vlan 10|debug ip icmp|debug ip packet|sh debug|undebug all|u all|dir|telnet 10.10.254.12|wr|copy run start`.split('|')) { const r = Cli.exec(net, s, c); assert.ok(!r.bad, c + '\n' + r.out); assert.doesNotMatch(r.out, /undefined|NaN|Not available/, c); }
  Cli.exec(net, s, 'conf t'); for (const c of `ip name-server 10.10.50.10|snmp-server community lab-only ro|access-list 10 permit any|errdisable recovery cause all|lldp run|line vty 0 15|exec-timeout 5|int g1/0/5|duplex full|speed 100|no cdp enable|end`.split('|')) { const r = Cli.exec(net, s, c); assert.ok(!r.bad, c + '\n' + r.out); } });

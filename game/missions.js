/* Career missions, easy to hard. A mission = a network with a fault (or a job to
   build), checks that must pass, hints, a root-cause question and a debrief.
   `fix` is a reference solution, used only by the automated tests. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined';
const Sim = node ? require('./sim.js') : root.Sim, Cli = node ? require('./cli.js') : root.Cli;
const { LOGIN, site, settle, design, designChecks, render } = node ? require('./designer.js') : root.Designer;
const { campus, campusChecks } = node ? require('./campus.js') : root.Campus;

const LEVELS = [
  { n: 1, rank: 'Trainee', place: 'Homes', about: 'From a one-room flat to a house full of smart gadgets.' },
  { n: 2, rank: 'Installer', place: 'Shops', about: 'Keep the till running and the guests away from it.' },
  { n: 3, rank: 'Support technician', place: 'Offices', about: 'VLANs, trunks and locking down switch ports.' },
  { n: 4, rank: 'Network engineer', place: 'Large sites', about: 'Routing, DHCP relay, NAT and redundancy.' },
  { n: 5, rank: 'Senior engineer', place: 'Critical sites', about: 'Faults that hide, security findings and several failures at once.' },
  { n: 6, rank: 'Architect', place: 'Design, automation and cloud', about: 'Design from a brief, configure many sites at once, secure a cloud network.' },
];
const typ = (net, n) => Sim.typed(net.devs[n]);
const sh = (n, t) => net => Cli.script(net, n, t);
const both = (...f) => net => f.flatMap(x => x(net) || []);
const cutLink = (net, a, b) => net.links.find(l => (l.a[0] === a && l.b[0] === b) || (l.a[0] === b && l.b[0] === a));

// ---------- small sites ----------
const wan = `interface g0/0/0
description TO INTERNET
ip address 203.0.113.2 255.255.255.248
ip nat outside
no shutdown
ip route 0.0.0.0 0.0.0.0 203.0.113.1
`;
const lockVty = lan => `ip access-list standard MGMT
permit ${lan} 0.0.0.255
deny any log
line vty 0 4
access-class MGMT in
login local
transport input ssh
exit
${LOGIN}
`;
const homeRtr = wan + `interface g0/0/1
description HOME NETWORK
ip address 192.168.1.1 255.255.255.0
ip nat inside
no shutdown
ip access-list standard HOME
permit 192.168.1.0 0.0.0.255
exit
ip nat inside source list HOME interface g0/0/0 overload
ip dhcp excluded-address 192.168.1.1 192.168.1.20
ip dhcp pool HOME
network 192.168.1.0 255.255.255.0
default-router 192.168.1.1
dns-server 192.0.2.10
exit
` + lockVty('192.168.1.0');
const HOUSE = () => site({ site: 'house', wy: 60,
  devs: [['HOME-RTR', 'router', 600, 210], ['HOME-SW', 'l2', 600, 350], ['LAPTOP', 'pc', 400, 520, { who: 'Sam, working from home' }], ['TV', 'pc', 600, 520, { who: 'Living room TV' }], ['TABLET', 'pc', 800, 520, { who: "Sam's tablet dock" }]],
  links: ['INTERNET g0/0/0 HOME-RTR g0/0/0', 'HOME-RTR g0/0/1 HOME-SW g0/1', 'HOME-SW f0/1 LAPTOP eth0', 'HOME-SW f0/2 TV eth0', 'HOME-SW f0/3 TABLET eth0'],
  cfg: { 'HOME-RTR': homeRtr } });
const online = (...n) => n.map(x => ({ t: 'web', from: x, to: 'internet.example', label: `${x} opens a website` }));
const houseChecks = () => [...online('LAPTOP', 'TV', 'TABLET'), { t: 'nossh', from: 'STRANGER', to: '203.0.113.2', label: 'Strangers cannot log in to the router' }];

const shopRtr = acl => wan + `interface g0/0/1
description TO SHOP-SW
no shutdown
interface g0/0/1.10
description TILL AND OFFICE
encapsulation dot1q 10
ip address 192.168.10.1 255.255.255.0
ip nat inside
interface g0/0/1.20
description GUESTS
encapsulation dot1q 20
ip address 192.168.20.1 255.255.255.0
ip nat inside
ip access-list standard INSIDE
permit 192.168.0.0 0.0.255.255
exit
ip nat inside source list INSIDE interface g0/0/0 overload
ip dhcp excluded-address 192.168.10.1 192.168.10.20
ip dhcp excluded-address 192.168.20.1 192.168.20.20
ip dhcp pool SHOP
network 192.168.10.0 255.255.255.0
default-router 192.168.10.1
dns-server 192.0.2.10
ip dhcp pool GUEST
network 192.168.20.0 255.255.255.0
default-router 192.168.20.1
dns-server 192.0.2.10
exit
` + (acl ? `ip access-list extended GUEST-IN
remark Guests get the Internet, not the shop
deny ip any 192.168.10.0 0.0.0.255
permit ip any any
interface g0/0/1.20
ip access-group GUEST-IN in
` : '') + lockVty('192.168.10.0');
const shopSw = `vlan 10
name SHOP
vlan 20
name GUEST
interface range f0/1 - 4
description SHOP DEVICES
switchport access vlan 10
switchport mode access
spanning-tree portfast
interface range f0/5 - 24
description GUEST SEATS
switchport access vlan 20
switchport mode access
spanning-tree portfast
interface g0/1
description TO SHOP-RTR
switchport trunk allowed vlan 10,20
switchport mode trunk`;
const SHOP = o => site({ site: 'coffee', wy: 60,
  devs: [['SHOP-RTR', 'router', 600, 210], ['SHOP-SW', 'l2', 600, 350], ['TILL', 'pc', 360, 520, { who: 'The card till' }], ['OFFICE-PC', 'pc', 520, 520, { who: 'Ana, shop owner' }], ['GUEST-1', 'pc', 690, 520, { who: 'Customer by the window' }], ['GUEST-2', 'pc', 850, 520, { who: 'Customer at the bar' }]],
  links: o.bare ? [] : ['INTERNET g0/0/0 SHOP-RTR g0/0/0', 'SHOP-RTR g0/0/1 SHOP-SW g0/1', 'SHOP-SW f0/1 TILL eth0', 'SHOP-SW f0/2 OFFICE-PC eth0', 'SHOP-SW f0/5 GUEST-1 eth0', 'SHOP-SW f0/6 GUEST-2 eth0'],
  cfg: { 'SHOP-RTR': shopRtr(o.acl !== false), 'SHOP-SW': shopSw } });
const shopChecks = () => [...online('TILL', 'OFFICE-PC', 'GUEST-1', 'GUEST-2'),
  { t: 'subnet', from: 'TILL', net: '192.168.10.0', label: 'The till is on the shop network' },
  ...['GUEST-1', 'GUEST-2'].flatMap(g => [{ t: 'subnet', from: g, net: '192.168.20.0', label: `${g} is on the guest network` }, { t: 'noping', from: g, to: 'TILL', label: `${g} cannot reach the till` }]),
  { t: 'nossh', from: 'STRANGER', to: '203.0.113.2', label: 'Strangers cannot log in to the router' }];

const OFFICE = () => site({ site: 'office', wy: 50,
  devs: [['OFF-RTR', 'router', 600, 150], ['OFF-CORE', 'l3', 600, 260], ['OFF-SW1', 'l2', 340, 380], ['OFF-SW2', 'l2', 860, 380],
    ['SALES-1', 'pc', 200, 530, { who: 'Nadia, sales' }], ['HR-1', 'pc', 330, 530, { who: 'Kofi, HR' }], ['FILES', 'server', 460, 530, { who: 'File server', services: ['http'], host: { dhcp: false, ip: '172.16.50.10', mask: '255.255.255.0', gw: '172.16.50.1', dns: '192.0.2.10' } }],
    ['SALES-2', 'pc', 740, 530, { who: 'Ben, sales' }], ['HR-2', 'pc', 870, 530, { who: 'Ines, HR' }], ['IT-PC', 'pc', 1000, 530, { who: 'Your desk', host: { dhcp: false, ip: '172.16.99.50', mask: '255.255.255.0', gw: '172.16.99.1', dns: '192.0.2.10' } }]],
  links: ['INTERNET g0/0/0 OFF-RTR g0/0/0', 'OFF-RTR g0/0/1 OFF-CORE g1/0/1', 'OFF-CORE g1/0/2 OFF-SW1 g0/1', 'OFF-CORE g1/0/3 OFF-SW2 g0/1', 'OFF-SW1 f0/1 SALES-1 eth0', 'OFF-SW1 f0/11 HR-1 eth0', 'OFF-SW1 f0/20 FILES eth0', 'OFF-SW2 f0/1 SALES-2 eth0', 'OFF-SW2 f0/11 HR-2 eth0', 'OFF-SW2 f0/24 IT-PC eth0'],
  cfg: { 'OFF-RTR': wan + `interface g0/0/1
description TO OFF-CORE
ip address 172.16.0.1 255.255.255.252
ip nat inside
no shutdown
ip route 172.16.0.0 255.255.0.0 172.16.0.2
ip access-list standard INSIDE
permit 172.16.0.0 0.0.255.255
exit
ip nat inside source list INSIDE interface g0/0/0 overload
` + lockVty('172.16.99.0'),
  'OFF-CORE': offVlans() + `
ip routing
interface g1/0/1
description TO OFF-RTR
no switchport
ip address 172.16.0.2 255.255.255.252
interface range g1/0/2 - 3
description TRUNK TO ACCESS SWITCH
switchport trunk allowed vlan 10,20,50,99
switchport mode trunk
interface vlan 10
ip address 172.16.10.1 255.255.255.0
no shutdown
interface vlan 20
ip address 172.16.20.1 255.255.255.0
no shutdown
interface vlan 50
ip address 172.16.50.1 255.255.255.0
no shutdown
interface vlan 99
ip address 172.16.99.1 255.255.255.0
no shutdown
ip route 0.0.0.0 0.0.0.0 172.16.0.1
ip dhcp excluded-address 172.16.10.1 172.16.10.20
ip dhcp excluded-address 172.16.20.1 172.16.20.20
ip dhcp pool SALES
network 172.16.10.0 255.255.255.0
default-router 172.16.10.1
dns-server 192.0.2.10
ip dhcp pool HR
network 172.16.20.0 255.255.255.0
default-router 172.16.20.1
dns-server 192.0.2.10
exit
` + lockVty('172.16.99.0'), 'OFF-SW1': offSw(11), 'OFF-SW2': offSw(12) } });
function offVlans() { return 'vlan 10\nname SALES\nvlan 20\nname HR\nvlan 50\nname SERVERS\nvlan 99\nname MGMT'; }
function offSw(h) { return offVlans() + `
interface range f0/1 - 10
description SALES
switchport access vlan 10
switchport mode access
spanning-tree portfast
interface range f0/11 - 19
description HR
switchport access vlan 20
switchport mode access
spanning-tree portfast
interface range f0/20 - 22
description SERVERS
switchport access vlan 50
switchport mode access
switchport port-security
switchport port-security maximum 1
switchport port-security violation shutdown
switchport port-security mac-address sticky
spanning-tree portfast
interface range f0/23 - 24
description IT ONLY
switchport access vlan 99
switchport mode access
spanning-tree portfast
interface g0/1
description TRUNK TO OFF-CORE
switchport trunk allowed vlan 10,20,50,99
switchport mode trunk
interface vlan 99
ip address 172.16.99.${h} 255.255.255.0
no shutdown
ip default-gateway 172.16.99.1
` + lockVty('172.16.99.0'); }
const officeChecks = () => [...['SALES-1', 'SALES-2'].map(n => ({ t: 'subnet', from: n, net: '172.16.10.0', label: `${n} is on the Sales network` })), ...['HR-1', 'HR-2'].map(n => ({ t: 'subnet', from: n, net: '172.16.20.0', label: `${n} is on the HR network` })),
  ...online('SALES-1', 'SALES-2', 'HR-1', 'HR-2'), ...['SALES-1', 'HR-1', 'HR-2'].map(n => ({ t: 'web', from: n, to: 'FILES', label: `${n} opens the file server` })),
  ...['172.16.99.1', '172.16.99.11', '172.16.99.12'].map((ip, i) => ({ t: 'ssh', from: 'IT-PC', to: ip, label: `IT can manage ${['OFF-CORE', 'OFF-SW1', 'OFF-SW2'][i]}` })), { t: 'nossh', from: 'SALES-1', to: '172.16.99.11', label: 'Sales cannot log in to the switches' }];

// ---------- cloud model (vendor-neutral, simplified) ----------
const cidrHas = (c, ip) => { const [a, l] = c.split('/'); const m = Sim.len2mask(+l); return Sim.and(Sim.ip2n(a), m) === Sim.and(Sim.ip2n(ip), m); };
const CLOUD = { ports: { 443: 'HTTPS (443)', 22: 'SSH (22)', 5432: 'Database (5432)' }, sources: { '0.0.0.0/0': 'Anyone on the Internet', '203.0.113.2/32': 'Our office address', 'sg-web': 'The web servers', '10.50.0.0/16': 'Everything in this cloud network' }, targets: { none: 'No Internet route', igw: 'Internet gateway', nat: 'NAT gateway (outbound only)' } };
function cloudFlow(c, from, to, port) { // from: 'internet' | 'office' | 'web' | 'db'
  const rt = s => c.routes[c.subnets[s]], ip = { internet: '198.18.0.66', office: '203.0.113.2', web: '10.50.1.10', db: '10.50.2.10' };
  if (to === 'internet') { const t = rt(from); return t === 'none' ? 'the subnet has no route to the Internet' : t === 'nat' && rt('nat') !== 'igw' ? 'the NAT gateway itself has no way out' : ''; }
  const outside = from === 'internet' || from === 'office';
  if (outside && rt(to) !== 'igw') return `the ${to} subnet has no route to an Internet gateway`;
  return c.sg[to].some(r => +r.port === port && (r.src === 'sg-web' ? from === 'web' : cidrHas(r.src, ip[from]))) ? '' : `the ${to} firewall group has no rule that allows it`;
}
const cc = (label, from, to, port, want = true) => ({ t: 'cloud', label, run: c => { const e = cloudFlow(c, from, to, port); return want ? { ok: !e, why: e } : { ok: !!e, why: 'it is reachable' }; } });
const cloudBase = () => [cc('Customers can open the website', 'internet', 'web', 443), cc('Web servers can use the database', 'web', 'db', 5432), cc('The database can download updates', 'db', 'internet'), cc('The office can manage the web servers', 'office', 'web', 22),
  cc('Strangers cannot reach the database', 'internet', 'db', 5432, false), cc('Strangers cannot try to log in to the web servers', 'internet', 'web', 22, false),
  { t: 'cloud', label: 'The database subnet has no direct Internet route', run: c => ({ ok: c.routes[c.subnets.db] !== 'igw', why: 'it is attached to an Internet gateway' }) }];

// ---------- missions ----------
const camp = (f) => () => { const n = campus(); settle(n); f(n); for (const d of Object.values(n.devs)) if (!Sim.isHost(d)) { d.dirty = false; d.startup = JSON.stringify(d.cfg); } Sim.solve(n); return n; };
const brk = (make, f) => () => { const n = make(); f(n); for (const d of Object.values(n.devs)) if (!Sim.isHost(d)) { d.dirty = false; d.startup = JSON.stringify(d.cfg); } Sim.solve(n); return n; };

const M = [
  // ----- 1: house
  { id: 'h1', lvl: 1, title: 'The laptop is offline', skill: 'Cabling', budget: 15, from: 'Sam, at home', text: "My laptop lost the Internet after I moved the desk. The TV still works. I have a video call soon, please help!",
    make: brk(HOUSE, n => { cutLink(n, 'HOME-SW', 'LAPTOP').cut = true; }), checks: houseChecks,
    hints: ['Start with the simplest question: does the laptop have a link at all? Open its console and type ipconfig.', '"Media disconnected" means nothing is on the wire. Look at the cable on the map.', 'Click the red cable between HOME-SW and LAPTOP, then choose Replace cable.'],
    cause: ['What was the root cause?', ['A damaged cable', 'The router lost its Internet connection', 'The laptop had a wrong address'], 0],
    learn: 'Work from the bottom up: power, cable, link light, address, then everything else. If another device on the same switch works, the router and the Internet line are fine.',
    fix: n => { cutLink(n, 'HOME-SW', 'LAPTOP').cut = false; Sim.solve(n); } },
  { id: 'h2', lvl: 1, title: 'Movie night is cancelled', skill: 'Switch ports', budget: 15, from: 'Sam, at home', text: 'The new cable is fine, thanks. But now the TV says "no network". I may have clicked something in the switch settings.',
    make: brk(HOUSE, sh('HOME-SW', 'interface f0/2\nshutdown')), checks: houseChecks,
    hints: ['The cable is good this time. Open the console on HOME-SW and look at its ports: show interfaces status', '"disabled" means somebody turned the port off in the settings.', 'configure terminal, then interface fa0/2, then no shutdown.'],
    cause: ['What was the root cause?', ['The switch port was shut down in its settings', 'The TV needed a fixed address', 'The switch lost power'], 0],
    learn: '"notconnect" points at a cable or the far device. "disabled" means a person shut the port. "err-disabled" means the switch shut it to protect itself.',
    fix: sh('HOME-SW', 'interface f0/2\nno shutdown') },
  { id: 'h3', lvl: 1, title: 'Someone is knocking', skill: 'Security', sec: true, budget: 20, from: 'Your team lead', text: "Sam's router log shows login attempts from another country. Make sure nobody on the Internet can log in to the router, but Sam still can from home. Only encrypted logins (SSH), please.",
    make: brk(HOUSE, sh('HOME-RTR', 'line vty 0 4\nno access-class MGMT in\ntransport input all')), checks: () => [...houseChecks(), { t: 'ssh', from: 'LAPTOP', to: '192.168.1.1', label: 'Sam can still log in from home' }, { t: 'fn', label: 'Logins are encrypted (SSH only)', fn: n => typ(n, 'HOME-RTR').vty.tr === 'ssh' || 'Telnet is still allowed, and it sends passwords in the clear' }],
    hints: ['Remote logins are controlled on the "vty" lines. Try: show running-config | section line', 'There is already an access list called MGMT that lists the home network. It is just not being used.', 'configure terminal, line vty 0 4, access-class MGMT in, transport input ssh'],
    cause: ['Why could strangers try to log in?', ['The remote-login lines had no access list, and Telnet was on', 'The Wi-Fi password was weak', 'NAT was turned off'], 0],
    learn: 'Never leave a management login open to the Internet. Limit who can connect (access-class), and use SSH because Telnet sends passwords as readable text.',
    fix: sh('HOME-RTR', 'line vty 0 4\naccess-class MGMT in\ntransport input ssh') },
  // ----- 2: coffee shop
  { id: 'c1', lvl: 2, title: 'Opening day', skill: 'Cabling', build: true, budget: 25, from: 'Ana, shop owner', text: 'We open tomorrow! The boxes are on the counter, already configured, but nothing is plugged in. Shop devices go in switch ports Fa0/1 to Fa0/4, guest seats in Fa0/5 and up.',
    make: () => SHOP({ bare: true }), checks: shopChecks,
    hints: ['Use the Connect tool: click one device, then the other, and pick the ports.', 'The router port facing the Internet is Gi0/0/0. Port Gi0/0/1 goes to the switch port Gi0/1. Check: show interfaces description', 'INTERNET Gi0/0/0 to SHOP-RTR Gi0/0/0, SHOP-RTR Gi0/0/1 to SHOP-SW Gi0/1, TILL to Fa0/1, OFFICE-PC to Fa0/2, guests to Fa0/5 and Fa0/6.'],
    cause: ['Why does it matter which switch port a device uses?', ['Each port is assigned to a network, so the port decides what a device can reach', 'Some ports are faster', 'It does not matter'], 0],
    learn: 'Read the port descriptions before you plug anything in, and write them when you configure. The next person on site will thank you.',
    fix: n => { for (const l of ['INTERNET g0/0/0 SHOP-RTR g0/0/0', 'SHOP-RTR g0/0/1 SHOP-SW g0/1', 'SHOP-SW f0/1 TILL eth0', 'SHOP-SW f0/2 OFFICE-PC eth0', 'SHOP-SW f0/5 GUEST-1 eth0', 'SHOP-SW f0/6 GUEST-2 eth0']) { const [a, p, b, q] = l.split(' '); Sim.addLink(n, [a, Sim.parseIf(p)], [b, Sim.parseIf(q) || q]); } Sim.solve(n); } },
  { id: 'c2', lvl: 2, title: 'A customer can see the till', skill: 'VLANs', sec: true, budget: 20, from: 'Ana, shop owner', text: 'A customer by the window says the till showed up on their laptop. They were nice about it, but that is where the card payments go! The customer at the bar does not see it.',
    make: brk(() => SHOP({}), sh('SHOP-SW', 'interface f0/5\nswitchport access vlan 10')), checks: shopChecks,
    hints: ['Compare the two guests. Run ipconfig on GUEST-1 and GUEST-2.', 'GUEST-1 has a shop address (192.168.10.x). Its switch port is in the wrong VLAN: show vlan brief on SHOP-SW.', 'configure terminal, interface fa0/5, switchport access vlan 20'],
    cause: ['What was the root cause?', ['The seat’s switch port was in the shop VLAN', 'The router had no firewall', 'The till had a wrong address'], 0],
    learn: 'A VLAN is a wall between networks, and one port on the wrong side is a hole in it. Payment devices belong on their own network.',
    fix: sh('SHOP-SW', 'interface f0/5\nswitchport access vlan 20') },
  { id: 'c3', lvl: 2, title: 'The wall has a door', skill: 'Access lists', sec: true, budget: 30, from: 'Card payment auditor', text: 'Your guest network is separate, good. But your router happily passes traffic from guests to the till network. Guests should reach the Internet and nothing in the shop. Fix it to pass the audit.',
    make: () => SHOP({ acl: false }), checks: shopChecks,
    hints: ['Routers connect VLANs by default. You need an access list on the guest interface, Gi0/0/1.20.', 'Order matters: first deny traffic to 192.168.10.0 0.0.0.255, then permit everything else. Without the permit, guests lose the Internet.', 'ip access-list extended GUEST-IN / deny ip any 192.168.10.0 0.0.0.255 / permit ip any any / interface gi0/0/1.20 / ip access-group GUEST-IN in'],
    cause: ['Why could guests reach the till even with VLANs?', ['The router routes between VLANs unless a rule stops it', 'VLANs do not work on small switches', 'The guests knew the till password'], 0],
    learn: 'Segmentation needs both halves: VLANs to separate, and a filter where they meet. Every access list ends with an invisible "deny everything".',
    fix: sh('SHOP-RTR', 'ip access-list extended GUEST-IN\ndeny ip any 192.168.10.0 0.0.0.255\npermit ip any any\ninterface g0/0/1.20\nip access-group GUEST-IN in') },
  { id: 'c4', lvl: 2, title: 'The Wi-Fi is "full"', skill: 'DHCP', budget: 25, from: 'Ana, shop owner', text: 'No customer can get online this morning. The till is fine. My nephew "cleaned up the addresses" last night.',
    make: brk(() => SHOP({}), sh('SHOP-RTR', 'no ip dhcp excluded-address 192.168.20.1 192.168.20.20\nip dhcp excluded-address 192.168.20.1 192.168.20.254')), checks: shopChecks,
    hints: ['ipconfig on a guest shows a 169.254 address: it asked for an address and got no answer.', 'On SHOP-RTR, compare the pools: show ip dhcp pool', 'Every guest address is excluded. Remove that line with "no ip dhcp excluded-address 192.168.20.1 192.168.20.254" and exclude only .1 to .20.'],
    cause: ['What was the root cause?', ['The excluded range covered the whole guest pool', 'Too many customers', 'The guest VLAN was missing'], 0],
    learn: '169.254.x.x always means "I asked for an address and nobody answered". Check the pool, the relay and the path to the DHCP server, in that order.',
    fix: sh('SHOP-RTR', 'no ip dhcp excluded-address 192.168.20.1 192.168.20.254\nip dhcp excluded-address 192.168.20.1 192.168.20.20') },
  // ----- 3: office
  { id: 'o1', lvl: 3, title: 'New desk, wrong network', skill: 'VLANs', budget: 25, from: 'Ines, HR', text: "I moved desks yesterday. The Internet works, but the HR payroll app says my computer is on an untrusted network.",
    make: brk(OFFICE, sh('OFF-SW2', 'interface f0/11\nswitchport access vlan 10')), checks: officeChecks,
    hints: ["Check HR-2's address. Which network is it on, and which should HR be on?", 'HR is VLAN 20 (172.16.20.x). Find the port: show mac address-table, or show interfaces status on OFF-SW2.', 'On OFF-SW2: interface fa0/11, switchport access vlan 20'],
    cause: ['What was the root cause?', ['The desk port was in the Sales VLAN', 'HR has no DHCP pool', 'The payroll app was down'], 0], learn: '"The Internet works but one app does not" often means right cable, wrong network. The address tells you the VLAN.',
    fix: sh('OFF-SW2', 'interface f0/11\nswitchport access vlan 20') },
  { id: 'o2', lvl: 3, title: 'Half of HR is missing', skill: 'Trunks', budget: 25, from: 'HR manager', text: 'Everyone in HR on the east side is offline since the maintenance window. The west side is fine, and so is Sales everywhere.',
    make: brk(OFFICE, sh('OFF-CORE', 'interface g1/0/3\nswitchport trunk allowed vlan 10,50,99')), checks: officeChecks,
    hints: ['One VLAN, one switch. Sales on the same switch works, so the cable is fine. What carries VLANs between switches?', 'Compare both ends of the trunk: show interfaces trunk on OFF-SW2 and on OFF-CORE.', 'On OFF-CORE: interface gi1/0/3, switchport trunk allowed vlan add 20. Do not forget the word "add"!'],
    cause: ['What was the root cause?', ['VLAN 20 was not allowed on the trunk to OFF-SW2', 'The HR DHCP pool was deleted', 'OFF-SW2 was unplugged'], 0], learn: 'Typing "switchport trunk allowed vlan 20" without "add" replaces the whole list. It is one of the most famous outages in networking.',
    fix: sh('OFF-CORE', 'interface g1/0/3\nswitchport trunk allowed vlan add 20') },
  { id: 'o3', lvl: 3, title: 'The file server went dark', skill: 'Port security', sec: true, budget: 30, from: 'Office manager', text: 'The file server got a new network card this morning (that was planned, ticket approved). Since then nobody can open files. Security says the port protection must stay on.',
    make: brk(OFFICE, n => { n.devs.FILES.mac = '0050.beef.0a0a'; Sim.solve(n); }), checks: () => [...officeChecks(), { t: 'fn', label: 'Port security is still on for the server', fn: n => { const p = typ(n, 'OFF-SW1').ifs['FastEthernet0/20'].psec; return (p && p.max === 1 && p.viol === 'shutdown') || 'the protection was weakened'; } }],
    hints: ['show interfaces status on OFF-SW1: what state is Fa0/20 in?', 'err-disabled: the switch saw an unknown hardware address and closed the port. See show port-security interface fa0/20', 'clear port-security sticky interface fa0/20, then on the port: shutdown, then no shutdown.'],
    cause: ['Why did the port close?', ['The new card has a different MAC address from the one the switch remembered', 'The server had a virus', 'The cable was too long'], 0], learn: 'Port security did its job. Confirm the change was approved before you clear it: the same alarm is what a stranger plugging in would look like.',
    fix: n => { const s = Cli.newSession('OFF-SW1'); Cli.exec(n, s, 'clear port-security sticky interface f0/20'); return Cli.script(n, 'OFF-SW1', 'interface f0/20\nshutdown\nno shutdown'); } },
  { id: 'o4', lvl: 3, title: 'A new team moves in', skill: 'VLANs', budget: 45, from: 'Your team lead', text: 'Marketing starts today. Give them their own network: VLAN 30, 172.16.30.0/24, gateway .1, automatic addresses, DNS 192.0.2.10. Their first computer is already plugged into OFF-SW2 port Fa0/12.',
    make: brk(OFFICE, n => { n.devs['MKT-1'] = Sim.newDevice('MKT-1', 'pc', { x: 1110, y: 460, who: 'Zoe, marketing' }); Sim.addLink(n, ['OFF-SW2', 'FastEthernet0/12'], ['MKT-1', 'eth0']); }), checks: () => [{ t: 'subnet', from: 'MKT-1', net: '172.16.30.0', label: 'MKT-1 gets a Marketing address' }, ...online('MKT-1'), { t: 'web', from: 'MKT-1', to: 'FILES', label: 'MKT-1 opens the file server' }, ...officeChecks()],
    hints: ['Five pieces: the VLAN on both switches, the desk port, the trunk, a gateway on OFF-CORE, and a DHCP pool on OFF-CORE.', 'On both OFF-CORE and OFF-SW2: vlan 30. Both trunk ends: switchport trunk allowed vlan add 30. Copy how VLAN 20 is done: show running-config', 'OFF-CORE: interface vlan 30, ip address 172.16.30.1 255.255.255.0, no shutdown. ip dhcp pool MARKETING, network 172.16.30.0 255.255.255.0, default-router 172.16.30.1, dns-server 192.0.2.10. OFF-SW2 fa0/12: switchport access vlan 30.'],
    cause: ['Which piece lets VLAN 30 cross between the switches?', ['Allowing it on both ends of the trunk', 'The DHCP pool', 'The access port'], 0], learn: 'A new network is a checklist: VLAN, ports, trunks, gateway, DHCP, routing, filters. Missing one step is the usual reason a new team cannot work on day one.',
    fix: both(sh('OFF-CORE', 'vlan 30\nname MARKETING\ninterface g1/0/3\nswitchport trunk allowed vlan add 30\ninterface vlan 30\nip address 172.16.30.1 255.255.255.0\nno shutdown\nip dhcp excluded-address 172.16.30.1 172.16.30.20\nip dhcp pool MARKETING\nnetwork 172.16.30.0 255.255.255.0\ndefault-router 172.16.30.1\ndns-server 192.0.2.10'), sh('OFF-SW2', 'vlan 30\nname MARKETING\ninterface g0/1\nswitchport trunk allowed vlan add 30\ninterface f0/12\nswitchport access vlan 30')) },
  { id: 'o5', lvl: 3, title: 'Lock the empty ports', skill: 'Security', sec: true, budget: 40, from: 'Security audit', text: 'We plugged a laptop into an empty wall socket and got straight onto the Sales network. On OFF-SW2: shut down every unused port, and protect the ports in use against someone attaching a switch (BPDU Guard).',
    make: OFFICE, checks: () => [{ t: 'fn', label: 'Every unused port on OFF-SW2 is shut down', fn: n => { const f = typ(n, 'OFF-SW2').ifs, used = new Set(n.links.flatMap(l => [l.a, l.b]).filter(x => x[0] === 'OFF-SW2').map(x => x[1])), bad = Object.values(f).filter(x => x.sw && !used.has(x.name) && !x.shut); return !bad.length || `${bad.length} unused ports are still open`; } },
      { t: 'fn', label: 'Desk ports in use have BPDU Guard', fn: n => { const f = typ(n, 'OFF-SW2').ifs, bad = ['1', '11', '24'].filter(p => !f['FastEthernet0/' + p].bpduguard); return !bad.length || `missing on Fa0/${bad.join(', Fa0/')}`; } }, { t: 'fn', label: 'The uplink does not have BPDU Guard', fn: n => !typ(n, 'OFF-SW2').ifs['GigabitEthernet0/1'].bpduguard || 'that would cut the switch off' }, ...officeChecks()],
    hints: ['Which ports are in use? show interfaces status. You can change many at once with interface range.', 'In use: Fa0/1, Fa0/11, Fa0/24 and the uplink Gi0/1. Everything else should be shut down, including Gi0/2.', 'interface range fa0/2 - 10 , shutdown. Repeat for fa0/12 - 23 and gi0/2. Then on fa0/1, fa0/11 and fa0/24: spanning-tree bpduguard enable'],
    cause: ['What does BPDU Guard protect against?', ['Someone plugging a switch into a desk port and causing a loop or takeover', 'Weak passwords', 'Slow Internet'], 0], learn: 'An open wall socket is an open door. Shut what you do not use, and make the ports you do use refuse anything that is not a normal computer.',
    fix: sh('OFF-SW2', 'interface range f0/2 - 10\nshutdown\ninterface range f0/12 - 23\nshutdown\ninterface g0/2\nshutdown\ninterface range f0/1 , f0/11 , f0/24\nspanning-tree bpduguard enable') },
  // ----- 4: campus
  { id: 'k1', lvl: 4, title: 'The production line has no addresses', skill: 'DHCP', budget: 30, from: 'Shift supervisor, Building B', text: 'After last night’s restart, no terminal on the production floor connects. The offices next door are fine. We are losing output every minute.',
    make: camp(n => ['DIST-B1', 'DIST-B2'].forEach(d => Cli.script(n, d, 'interface vlan 120\nno ip helper-address 10.10.254.1'))), checks: campusChecks,
    hints: ['PC-B-PROD has a 169.254 address. The DHCP server is EDGE-R1, two buildings away. How do requests get there?', 'DHCP requests are broadcasts and stop at the gateway unless it relays them. Compare interface Vlan110 and Vlan120: show running-config interface vlan 120', 'On DIST-B1 and DIST-B2: interface vlan 120, ip helper-address 10.10.254.1'],
    cause: ['What was the root cause?', ['The DHCP relay was missing on the VLAN 120 gateways', 'The DHCP pool was full', 'VLAN 120 was not on the trunk'], 0], learn: 'Why did it only break after a restart? The terminals still had old leases until then. Problems often appear long after the change that caused them.',
    fix: both(sh('DIST-B1', 'interface vlan 120\nip helper-address 10.10.254.1'), sh('DIST-B2', 'interface vlan 120\nip helper-address 10.10.254.1')) },
  { id: 'k2', lvl: 4, title: 'Building B fell off the map', skill: 'OSPF', budget: 40, from: 'Monitoring system', text: 'CRITICAL: nothing in Building B answers. All cables show green. A "routing hardening" change was made on DIST-B1 and DIST-B2 at 07:50.',
    make: camp(n => ['DIST-B1', 'DIST-B2'].forEach(d => Cli.script(n, d, 'router ospf 1\npassive-interface g1/0/1\npassive-interface g1/0/2'))), checks: campusChecks,
    hints: ['Cables are fine, so think routing. On CORE-SW1: show ip ospf neighbor. Who is missing?', 'On DIST-B1: show ip protocols. Look at the passive interfaces.', 'On both DIST-B switches: router ospf 1, no passive-interface gi1/0/1, no passive-interface gi1/0/2'],
    cause: ['What was the root cause?', ['OSPF was set to passive on the uplinks, so no neighbors formed', 'The core switches had crashed', 'The router IDs were duplicated'], 0], learn: 'Passive is right for user networks and wrong for links to other routers. After any routing change, check your neighbors before you leave.',
    fix: both(...['DIST-B1', 'DIST-B2'].map(d => sh(d, 'router ospf 1\nno passive-interface g1/0/1\nno passive-interface g1/0/2'))) },
  { id: 'k3', lvl: 4, title: 'A visitor found the finance share', skill: 'Access lists', sec: true, budget: 30, from: 'Security officer', text: 'A visitor in Building A reception could open our internal servers. Guests must only reach the Internet. Find out why and close it. Do not break guest Internet: we have a customer event at noon.',
    make: camp(sh('DIST-A2', 'interface vlan 30\nno ip access-group GUEST-A-IN in')), checks: campusChecks,
    hints: ['Guests in Building A are VLAN 30. Which switch is their active gateway? show standby brief', 'The access list still exists (show access-lists), but is it applied? show running-config interface vlan 30 on DIST-A2', 'On DIST-A2: interface vlan 30, ip access-group GUEST-A-IN in'],
    cause: ['What was the root cause?', ['The guest access list existed but was not applied on the active gateway', 'Guests used a staff password', 'The servers had no firewall'], 0], learn: 'A rule that is written but not applied protects nothing. Check both gateways: a hole in the standby one opens on the day it takes over.',
    fix: sh('DIST-A2', 'interface vlan 30\nip access-group GUEST-A-IN in') },
  { id: 'k4', lvl: 4, title: 'Customers cannot open the website', skill: 'NAT', budget: 30, from: 'Marketing', text: 'Our website works for everyone in the office, but customers get nothing. The campaign went live an hour ago!',
    make: camp(sh('EDGE-R1', 'no ip nat inside source static 10.10.50.20 203.0.113.5\nip nat inside source static 10.10.50.2 203.0.113.5')), checks: campusChecks,
    hints: ['Inside works, outside fails: look at the border. Try "browse 203.0.113.5" on INET-PC.', 'On EDGE-R1: show ip nat translations. Which inside address does 203.0.113.5 point to? What is the address of SRV-WEB?', 'no ip nat inside source static 10.10.50.2 203.0.113.5, then ip nat inside source static 10.10.50.20 203.0.113.5'],
    cause: ['What was the root cause?', ['The public address was mapped to the wrong inside address', 'The web server was down', 'The Internet provider had an outage'], 0], learn: 'When inside works and outside does not, test from outside. One missing digit in a NAT rule looks exactly like a dead server.',
    fix: sh('EDGE-R1', 'no ip nat inside source static 10.10.50.2 203.0.113.5\nip nat inside source static 10.10.50.20 203.0.113.5') },
  { id: 'k5', lvl: 4, title: 'The backup that was not there', skill: 'Redundancy', budget: 45, from: 'Warehouse, Building B', text: 'A forklift hit a cable tray and the whole warehouse office is down. I thought every switch had two uplinks?',
    make: camp(n => { Cli.script(n, 'ACC-B2', 'interface g0/2\nshutdown'); cutLink(n, 'DIST-B1', 'ACC-B2').cut = true; }), checks: campusChecks,
    hints: ['One uplink is the damaged cable. Why did the second one not take over? show interfaces status on ACC-B2', 'Gi0/2 is "disabled": somebody shut it months ago and nobody noticed. Bring it up first, since that is the quick win.', 'ACC-B2: interface gi0/2, no shutdown. Then replace the cable from DIST-B1 so there are two paths again.'],
    cause: ['Why did one broken cable cause an outage?', ['The second uplink had already been shut down, so there was no backup left', 'Spanning tree does not support backups', 'The forklift hit both cables'], 0], learn: 'Redundancy fails silently. Monitor your backup links, and restore both paths before you close the ticket.',
    fix: n => { cutLink(n, 'DIST-B1', 'ACC-B2').cut = false; return Cli.script(n, 'ACC-B2', 'interface g0/2\nno shutdown'); } },
  // ----- 5: senior
  { id: 's1', lvl: 5, title: 'It only happens to some people', skill: 'NAT', budget: 45, from: 'Help desk', text: 'We have reports from both buildings that some computers have no Internet while the next desk is fine. Restarting does not help. Everything inside works for everybody.',
    make: camp(sh('EDGE-R1', 'interface g0/0/2\nno ip nat inside')), checks: () => [...campusChecks(), { t: 'fn', label: 'Every path to the Internet translates addresses', fn: n => ['GigabitEthernet0/0/1', 'GigabitEthernet0/0/2'].every(i => typ(n, 'EDGE-R1').ifs[i].nat === 'inside') || 'one path still sends private addresses out' }],
    hints: ['Some work, some do not, and it is stable per computer. There are two equal paths to EDGE-R1. Traceroute from a working and a failing computer.', 'Failing traffic arrives through CORE-SW2. On EDGE-R1: show ip nat statistics. Are both inside interfaces listed?', 'EDGE-R1: interface gi0/0/2, ip nat inside'],
    cause: ['Why were only some computers affected?', ['Traffic is shared over two paths, and one path was not being translated', 'Some computers had old network cards', 'The provider blocks some addresses'], 0], learn: '"Random" failures that stay with the same computer usually mean load sharing with one bad path. Find what the failing ones have in common.',
    fix: sh('EDGE-R1', 'interface g0/0/2\nip nat inside') },
  { id: 's2', lvl: 5, title: 'The switch that wanted to be king', skill: 'Spanning tree', budget: 45, from: 'Plant office, Building B', text: 'Nobody in the plant office near the line can work, but the warehouse office on the same network is fine. A colleague was "tuning" ACC-B1 this morning.',
    make: camp(sh('ACC-B1', 'spanning-tree vlan 110 priority 0')), checks: () => [...campusChecks(), { t: 'fn', label: 'DIST-B1 is the root for VLAN 110 again', fn: n => n.S.stpOf(110).root['ACC-B1'] === 'DIST-B1' || 'the wrong switch is still root' }],
    hints: ['Same VLAN, one switch affected. Check the logs on DIST-B1: show logging', 'Root guard blocked the ports to ACC-B1. See show spanning-tree inconsistentports, and show spanning-tree vlan 110 on ACC-B1.', 'ACC-B1: no spanning-tree vlan 110 priority 0'],
    cause: ['What was the root cause?', ['An access switch was given the best spanning-tree priority, and root guard isolated it', 'A cable loop', 'VLAN 110 was deleted'], 0], learn: 'Root guard turned a possible building-wide outage into a one-switch outage. Fix the switch that is misbehaving; do not remove the guard.',
    fix: sh('ACC-B1', 'no spanning-tree vlan 110 priority 0') },
  { id: 's3', lvl: 5, title: 'Connected, but no websites', skill: 'Access lists', sec: true, budget: 45, from: 'Reception, Building B', text: 'Guests in Building B have an address, and one technical visitor says they can ping the Internet. But no website opens by name. The guest rules were "reorganized" yesterday.',
    make: camp(sh('DIST-B2', 'ip access-list extended GUEST-B-IN\nno permit udp 10.10.130.0 0.0.0.63 host 10.10.50.10 eq domain\npermit udp 10.10.130.0 0.0.0.63 host 10.10.50.10 eq domain')), checks: campusChecks,
    hints: ['Ping by number works, names do not: that is DNS. Try nslookup internet.example on LAPTOP-B-GUEST.', 'On DIST-B2: show access-lists GUEST-B-IN. The rule for DNS (domain) is there. Which rule does the traffic hit first?', 'Remove the DNS line and add it back above the denies with a lower number: no permit udp ... eq domain, then 35 permit udp 10.10.130.0 0.0.0.63 host 10.10.50.10 eq domain'],
    cause: ['What was the root cause?', ['The DNS rule was placed below a deny that matched first', 'The DNS server was down', 'The visitor used a wrong DNS server'], 0], learn: 'Access lists are read from the top and stop at the first match. Use sequence numbers to put a rule where it belongs, and never "fix" this with permit ip any any.',
    fix: sh('DIST-B2', 'ip access-list extended GUEST-B-IN\nno permit udp 10.10.130.0 0.0.0.63 host 10.10.50.10 eq domain\n35 permit udp 10.10.130.0 0.0.0.63 host 10.10.50.10 eq domain') },
  { id: 's4', lvl: 5, title: 'The tester got in', skill: 'Security', sec: true, budget: 45, from: 'Penetration test report', text: 'Finding 1: from an office PC we reached the login of a core switch. Finding 2: it also accepted Telnet. Only the IT desk (10.10.50.25) and the management networks should connect, using SSH. Find the switch and fix both.',
    make: camp(sh('CORE-SW2', 'ip access-list standard SSH-MGMT\nno deny any log\npermit any\nline vty 0 15\ntransport input all')), checks: () => [...campusChecks(), ...['10.10.254.2', '10.10.254.3', '10.10.254.1', '10.10.99.11'].map(ip => ({ t: 'nossh', from: 'PC-A-STAFF', to: ip, label: `Office staff cannot log in to ${ip}` })), { t: 'fn', label: 'No device accepts Telnet', fn: n => { const b = Object.values(n.devs).filter(d => !Sim.isHost(d) && typ(n, d.name).vty.tr !== 'ssh').map(d => d.name); return !b.length || b.join(', ') + ' still does'; } }],
    hints: ['Test like the tester: from PC-A-STAFF, ssh to 10.10.254.2 and 10.10.254.3. Which one answers?', 'CORE-SW2: show access-lists SSH-MGMT, and show running-config | section line vty', 'ip access-list standard SSH-MGMT, no permit any, deny any log. Then line vty 0 15, transport input ssh'],
    cause: ['What let the tester in?', ['Someone added "permit any" to the management access list and enabled Telnet', 'A weak password', 'A bug in the switch software'], 0], learn: '"permit any" is often added during an emergency and then forgotten. Put an expiry date on temporary rules, and check for them automatically: this repo’s config linter flags Telnet.',
    fix: sh('CORE-SW2', 'ip access-list standard SSH-MGMT\nno permit any\ndeny any log\nline vty 0 15\ntransport input ssh') },
  { id: 's5', lvl: 5, title: 'The morning after the change window', skill: 'Routing', budget: 60, from: 'Everybody', text: 'Nobody has Internet and the phones will not stop ringing. The night shift changed EDGE-R1 and went home. Be careful: when you fix one thing, check whether everyone is really back.',
    make: camp(sh('EDGE-R1', 'no ip route 0.0.0.0 0.0.0.0 203.0.113.1\nip route 0.0.0.0 0.0.0.0 203.0.113.6\nip access-list standard NAT-INSIDE\nno permit 10.10.0.0 0.0.255.255\npermit 10.10.0.0 0.0.63.255')), checks: campusChecks,
    hints: ['Start at the border. On EDGE-R1: ping 198.51.100.1, then show ip route. Who is the next hop, and does it answer?', 'The provider is 203.0.113.1. Fix the default route, then test from Building B too.', 'Building B still fails: show access-lists NAT-INSIDE. The mask 0.0.63.255 covers only 10.10.0 to 10.10.63. Replace it with 10.10.0.0 0.0.255.255.'],
    cause: ['What were the root causes?', ['A wrong next hop, and a NAT access list that left out Building B', 'A provider outage and a broken cable', 'A wrong next hop only'], 0], learn: 'Two faults hide each other. After every fix, test from more than one place, and do not close the ticket on the first green light.',
    fix: sh('EDGE-R1', 'no ip route 0.0.0.0 0.0.0.0 203.0.113.6\nip route 0.0.0.0 0.0.0.0 203.0.113.1\nip access-list standard NAT-INSIDE\nno permit 10.10.0.0 0.0.63.255\npermit 10.10.0.0 0.0.255.255') },
  // ----- 6: architect
  { id: 'a1', lvl: 6, mode: 'design', title: 'Design a new office', skill: 'Design', budget: 30, from: 'Customer brief', text: 'We are opening an office for 40 staff with up to 20 visitors, 3 servers and 6 cameras. Leave at least 25% room to grow. If a core switch dies, people must keep working. Budget: 11,000.',
    start: { kind: 'office', staff: 20, guests: 0, servers: 0, devices: 0, growth: 0, redundant: false },
    checks: () => briefChecks({ staff: 40, guests: 20, servers: 3, devices: 6, growth: 25, ha: true, max: 11000 }),
    hints: ['Fill in the numbers from the brief, then press Generate and read the failed checks.', '"If a core switch dies" means two core switches. Turn on redundancy.', '40 staff, 20 guests, 3 servers, 6 devices, 25% growth, redundancy on. More growth costs another switch and breaks the budget.'],
    cause: ['Why does the staff network get a /26 and not a /24?', ['50 people plus gateways fit in 62 addresses, and smaller networks are easier to control', 'A /24 costs more', 'Offices may not use /24 networks'], 0], learn: 'Good design starts with questions: how many people, how much growth, what may fail, what may it cost? The configuration comes last, and most of it can be generated.',
    solve: { kind: 'office', staff: 40, guests: 20, servers: 3, devices: 6, growth: 25, redundant: true } },
  { id: 'a2', lvl: 6, mode: 'design', title: 'Do not over-build it', skill: 'Design', budget: 30, from: 'Customer brief', text: 'A small coffee shop: 4 staff devices, 12 guest seats, 2 tills. They can live with an hour of downtime. They have 1,800 to spend and guests must stay away from the tills.',
    start: { kind: 'coffee', staff: 4, guests: 12, servers: 1, devices: 2, growth: 50, redundant: true },
    checks: () => briefChecks({ staff: 4, guests: 12, servers: 0, devices: 2, growth: 0, max: 1800 }),
    hints: ['The first design has two core switches for a coffee shop. What does the customer really need?', 'An hour of downtime is acceptable, so redundancy is not needed.', 'Turn redundancy off, no servers, and growth of 25% or less so that one switch is enough.'],
    cause: ['Why not add redundancy anyway?', ['The customer accepts downtime, so it would add cost and complexity without a need', 'Redundancy never works in small shops', 'Coffee shops cannot use two switches'], 0], learn: 'The best design is the simplest one that meets the need. Notice what stayed in even on a tiny budget: separate guests, locked ports, restricted logins.',
    solve: { kind: 'coffee', staff: 4, guests: 12, servers: 0, devices: 2, growth: 20, redundant: false } },
  { id: 'a3', lvl: 6, mode: 'template', title: 'Three shops, one template', skill: 'Automation', sec: true, budget: 30, from: 'Your team lead', text: 'The coffee chain opens three shops. Do not type three configs: fix this template so it produces the right one for each shop. Each shop {{n}} uses 192.168.{{n}}0.0/24 for the till and 192.168.{{n}}1.0/24 for guests.',
    sites: [{ shop: 'DOCKSIDE', n: 1 }, { shop: 'STATION', n: 2 }, { shop: 'MARKET', n: 3 }],
    tpl: `hostname {{shop}}-RTR
interface g0/0/0
 ip address 203.0.113.2 255.255.255.248
 ip nat outside
 no shutdown
interface g0/0/1
 no shutdown
interface g0/0/1.10
 encapsulation dot1q 10
 ip address 192.168.{{n}}0.1 255.255.255.0
 ip nat inside
interface g0/0/1.20
 encapsulation dot1q 20
 ip address 192.168.11.1 255.255.255.0
 ip nat inside
 ip access-group GUEST-IN in
ip route 0.0.0.0 0.0.0.0 203.0.113.1
ip access-list standard INSIDE
 permit 192.168.0.0 0.0.255.255
ip nat inside source list INSIDE interface g0/0/0 overload
ip access-list extended GUEST-IN
 deny ip any 192.168.10.0 0.0.0.255
 permit ip any any
ip dhcp pool TILL
 network 192.168.{{n}}0.0 255.255.255.0
 default-router 192.168.{{n}}0.1
 dns-server 192.0.2.10
ip dhcp pool GUEST
 network 192.168.{{n}}1.0 255.255.255.0
 default-router 192.168.{{n}}1.1
 dns-server 192.0.2.10`,
    hints: ['Press Test on all shops. Shop 1 works and the others do not: something in the template is typed for shop 1 only.', 'Search for 192.168.1 in the template. Two lines have a fixed number instead of {{n}}.', 'Guest interface: ip address 192.168.{{n}}1.1. Guest access list: deny ip any 192.168.{{n}}0.0 0.0.0.255'],
    checks: () => [], cause: ['Why was the fixed number in the access list the more dangerous mistake?', ['Shops 2 and 3 would look fine while guests could reach the till', 'It would slow the router down', 'It would stop the template from loading'], 0],
    learn: 'Automation repeats your mistakes as faithfully as your good work. Test the output for every site, and test what must be blocked as well as what must work.',
    solve: t => t.replace('192.168.11.1', '192.168.{{n}}1.1').replace('deny ip any 192.168.10.0', 'deny ip any 192.168.{{n}}0.0') },
  { id: 'a4', lvl: 6, mode: 'cloud', title: 'The cloud website will not load', skill: 'Cloud', budget: 30, from: 'Web team', text: 'We moved the website to the cloud. The servers run, but customers cannot open it, and the database cannot download security updates.',
    start: () => ({ subnets: { web: 'public', db: 'private', nat: 'public' }, routes: { public: 'none', private: 'none' }, sg: { web: [{ port: 22, src: '203.0.113.2/32' }], db: [{ port: 5432, src: 'sg-web' }] } }), checks: cloudBase,
    hints: ['A cloud network needs two things for traffic: a route, and a firewall rule.', 'The public route table should point to the Internet gateway. The private one should use the NAT gateway, which lets traffic out but not in.', 'Public route: Internet gateway. Private route: NAT gateway. Web firewall group: add HTTPS (443) from anyone.'],
    cause: ['Why does the database use a NAT gateway and not an Internet gateway?', ['It can download updates, but nobody can start a connection to it from outside', 'It is faster', 'Databases do not support Internet gateways'], 0], learn: 'Cloud networks have the same ideas under new names: subnets, routes, NAT and access lists. "Public" is only a name until a route makes it true.',
    solve: c => { c.routes.public = 'igw'; c.routes.private = 'nat'; c.sg.web.push({ port: 443, src: '0.0.0.0/0' }); } },
  { id: 'a5', lvl: 6, mode: 'cloud', title: 'The database is on the Internet', skill: 'Cloud', sec: true, budget: 30, from: 'Security alert', text: 'A scanner found our customer database open to the whole world. SSH on the web servers is open too. Close everything that should not be open, without taking the website down.',
    start: () => ({ subnets: { web: 'public', db: 'public', nat: 'public' }, routes: { public: 'igw', private: 'nat' }, sg: { web: [{ port: 443, src: '0.0.0.0/0' }, { port: 22, src: '0.0.0.0/0' }], db: [{ port: 5432, src: '0.0.0.0/0' }] } }), checks: cloudBase,
    hints: ['Look for "Anyone on the Internet". Only one rule in this network should say that.', 'Database rule: allow only the web servers. SSH rule: allow only the office address.', 'Also move the database subnet to the private route table, so that a future rule mistake cannot expose it.'],
    cause: ['Why move the subnet as well as fixing the rule?', ['Two layers: if one is misconfigured later, the other still protects the data', 'It saves money', 'The rule does not work otherwise'], 0], learn: 'Open databases are one of the most common causes of real data leaks. Allow by role, not by address range, and never rely on a single layer.',
    solve: c => { c.subnets.db = 'private'; c.sg.db = [{ port: 5432, src: 'sg-web' }]; c.sg.web[1].src = '203.0.113.2/32'; } },
];

function briefChecks(r) {
  const n = (k, label) => ({ t: 'design', label: `Room for ${r[k]} ${label}`, run: d => ({ ok: d.brief[k] >= r[k], why: `planned for ${d.brief[k]}` }) });
  return [n('staff', 'staff'), n('guests', 'guests'), ...(r.servers ? [n('servers', 'servers')] : []), n('devices', 'cameras, tills or machines'),
    ...(r.growth ? [{ t: 'design', label: `At least ${r.growth}% room to grow`, run: d => ({ ok: d.brief.growth >= r.growth, why: `planned ${d.brief.growth}%` }) }] : []),
    { t: 'design', label: `Costs no more than ${r.max.toLocaleString('en-US')}`, run: d => ({ ok: d.cost <= r.max, why: `it costs ${d.cost.toLocaleString('en-US')}` }) },
    ...(r.ha ? [{ t: 'design', label: 'Survives losing a core switch', run: d => { if (d.cores < 2) return { ok: false, why: 'there is only one core switch' }; for (const c of ['CORE-1', 'CORE-2']) { const n = Sim.clone(d.net); n.devs[c].on = false; Sim.solve(n); const bad = Object.values(n.devs).find(h => h.vlan && !Sim.flow(n, h.name, Sim.ip2n('192.0.2.10')).ok); if (bad) return { ok: false, why: `${bad.name} loses the Internet when ${c} dies` }; } return { ok: true }; } }] : []),
    { t: 'design', label: 'The generated network passes every connection and security test', run: d => { if (!d.net) return { ok: false, why: d.notes[0] }; const { runCheck } = node ? require('./campus.js') : root.Campus; for (const c of designChecks(d)) { const x = runCheck(d.net, c); if (!x.ok) return { ok: false, why: c.label }; } return { ok: true }; } }];
}

// build and test one shop from a template
function templateTest(tpl, vars) {
  const { runCheck } = node ? require('./campus.js') : root.Campus; let text; try { text = render(tpl, vars); } catch (e) { return [{ label: vars.shop, ok: false, why: e.message }]; }
  const net = site({ site: 'coffee', devs: [['RTR', 'router', 600, 200], ['SW', 'l2', 600, 330], ['TILL', 'pc', 450, 480], ['GUEST', 'pc', 750, 480]], links: ['INTERNET g0/0/0 RTR g0/0/0', 'RTR g0/0/1 SW g0/1', 'SW f0/1 TILL eth0', 'SW f0/5 GUEST eth0'], cfg: { SW: shopSw } });
  const err = Cli.script(net, 'RTR', text); if (err.length) return [{ label: vars.shop, ok: false, why: err[0].split('->')[0].replace('RTR: ', 'line not understood: ') }]; Sim.solve(net);
  return [{ t: 'subnet', from: 'TILL', net: `192.168.${vars.n}0.0`, label: 'till has the right address' }, { t: 'ping', from: 'TILL', to: '192.0.2.10', label: 'till reaches the Internet' }, { t: 'subnet', from: 'GUEST', net: `192.168.${vars.n}1.0`, label: 'guests have the right address' }, { t: 'ping', from: 'GUEST', to: '192.0.2.10', label: 'guests reach the Internet' }, { t: 'noping', from: 'GUEST', to: 'TILL', label: 'guests cannot reach the till' }]
    .map(c => { const r = runCheck(net, c); return { label: `${vars.shop}: ${c.label}`, ok: r.ok, why: r.why }; });
}

// ---------- endless on-call shift: random campus faults from a shift code ----------
function rng(seed) { let a = 0; for (const c of String(seed)) a = (a * 31 + c.charCodeAt(0)) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const DESK = [['PC-A-STAFF', 'ACC-A1', 'f0/1', 10, 'DIST-A'], ['PC-A-FIN', 'ACC-A1', 'f0/13', 20, 'DIST-A'], ['PC-A-STAFF2', 'ACC-A2', 'f0/15', 10, 'DIST-A'], ['PC-B-STAFF', 'ACC-B1', 'f0/1', 110, 'DIST-B'], ['PC-B-PROD', 'ACC-B1', 'f0/13', 120, 'DIST-B'], ['PC-B-STAFF2', 'ACC-B2', 'f0/11', 110, 'DIST-B']];
const FAULTS = [
  { skill: 'Switch ports', cause: 'A switch port was shut down', f: (n, k) => Cli.script(n, k[1], `interface ${k[2]}\nshutdown`), say: k => `${k[0]} says "no network" since this morning. The neighbors are fine.`, learn: 'show interfaces status tells you in one screen whether a port is disabled, err-disabled or just unplugged.' },
  { skill: 'Cabling', cause: 'A cable was damaged', f: (n, k) => { cutLink(n, k[0], k[1]).cut = true; }, say: k => `${k[0]} went offline after the cleaners were in.`, learn: 'Media disconnected with the port enabled on the switch means: check the cable.' },
  { skill: 'VLANs', cause: 'A desk port was in the wrong VLAN', f: (n, k) => Cli.script(n, k[1], `interface ${k[2]}\nswitchport access vlan ${k[1][4] === 'A' ? 99 : 199}`), say: k => `${k[0]} cannot reach anything after a desk move.`, learn: 'Compare the port with the documentation: the description says which VLAN it should be in.' },
  { skill: 'DHCP', cause: 'The DHCP relay was removed from a gateway VLAN', f: (n, k) => { for (const i of [1, 2]) Cli.script(n, k[4] + i, `interface vlan ${k[3]}\nno ip helper-address 10.10.254.1`); }, say: k => `Everyone in VLAN ${k[3]} has a 169.254 address.`, learn: 'A whole VLAN without addresses: check the relay on both gateways.' },
  { skill: 'DHCP', cause: 'A DHCP pool handed out the wrong gateway', f: (n, k) => Cli.script(n, 'EDGE-R1', `ip dhcp pool ${{ 10: 'A-STAFF', 20: 'A-FINANCE', 110: 'B-STAFF', 120: 'B-PRODUCTION' }[k[3]]}\ndefault-router 10.10.${k[3]}.9`), say: k => `VLAN ${k[3]} gets addresses, but nobody there can leave their own network.`, learn: 'An address is not enough. Check the gateway the client received against the real one.' },
  { skill: 'Trunks', cause: 'A VLAN was removed from the trunks', f: (n, k) => { for (const i of [1, 2]) Cli.script(n, k[1], `interface g0/${i}\nswitchport trunk allowed vlan remove ${k[3]}`); }, say: k => `VLAN ${k[3]} is dead on ${k[1]}, but works on other switches or VLANs.`, learn: 'show interfaces trunk on both ends. The two lists should match.' },
  { skill: 'NAT', cause: 'NAT did not cover one network', f: (n, k) => Cli.script(n, 'EDGE-R1', `ip access-list standard NAT-INSIDE\n5 deny 10.10.${k[3]}.0 0.0.0.255`), say: k => `VLAN ${k[3]} reaches everything inside, but not the Internet.`, learn: 'Inside works, outside does not, for one network only: check who is allowed to be translated.' },
  { skill: 'Routing', cause: 'A static route sent traffic into a black hole', f: (n, k) => Cli.script(n, 'EDGE-R1', `ip route 10.10.${k[3]}.0 ${{ 10: '255.255.255.0', 20: '255.255.255.192', 110: '255.255.255.128', 120: '255.255.255.192' }[k[3]]} 203.0.113.1`), say: k => `VLAN ${k[3]} lost its addresses and Internet after routing work at the border.`, learn: 'A static route beats OSPF. show ip route tells you which protocol won.' },
  { skill: 'Security', sec: true, cause: 'The guest access list was not applied', f: (n, k) => Cli.script(n, k[4] + '2', `interface vlan ${k[4] === 'DIST-A' ? 30 : 130}\nno ip access-group GUEST-${k[4].slice(-1)}-IN in`), say: k => `Security alert: a guest laptop in Building ${k[4].slice(-1)} is talking to internal servers.`, learn: 'Check that a rule is applied, not only that it exists.' },
  { skill: 'Security', sec: true, cause: 'Remote logins were opened to everybody', f: (n, k) => Cli.script(n, 'DIST-A1', 'line vty 0 15\nno access-class SSH-MGMT in\ntransport input all'), say: () => 'Audit: an office PC could open a login prompt on a distribution switch in Building A.', learn: 'Every device needs the same protection on its remote-login lines. One forgotten box is enough.' },
];
function shift(code, count = 5) { const r = rng(code), left = FAULTS.slice(), out = []; for (let i = 0; i < count; i++) { const F = left.splice(Math.floor(r() * left.length), 1)[0], k = DESK[Math.floor(r() * DESK.length)]; const others = FAULTS.map(x => x.cause).filter(c => c !== F.cause); const wrong = []; while (wrong.length < 3) wrong.push(others.splice(Math.floor(r() * others.length), 1)[0]);
  out.push({ id: `shift-${code}-${i + 1}`, title: `Call ${i + 1} of ${count}`, skill: F.skill, sec: F.sec, budget: 35, from: 'On-call phone', text: F.say(k), breakIt: n => F.f(n, k), make: camp(n => { F.f(n, k); }), checks: campusChecks, hints: [`Start from ${k[0]}: does it have a link, an address, a gateway? Work outward from there.`, `This one is about: ${F.skill.toLowerCase()}.`, F.cause + '.'], cause: ['What was the root cause?', [F.cause, ...wrong], 0], learn: F.learn }); } return out; }

const api = { LEVELS, MISSIONS: M, FAULTS, DESK, camp, CLOUD, cloudFlow, templateTest, shift, HOUSE, SHOP, OFFICE, officeChecks, rng,
  kit: { typ, sh, both, brk, cutLink, wan, lockVty, homeRtr, shopRtr, shopSw, online, briefChecks } };
if (node) module.exports = api; root.Missions = api;
})(typeof window !== 'undefined' ? window : globalThis);

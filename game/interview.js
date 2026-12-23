/* Interview practice and the real-life side of each job.
   Questions are written for this game from common entry-level to senior topics. They are
   practice material, not questions taken from any company. */
(function (root) {
'use strict';
const node = typeof module !== 'undefined';
const Sim = node ? require('./sim.js') : root.Sim, Mi = node ? require('./missions.js') : root.Missions, Pl = node ? require('./places.js') : root.Places;
const { sh, brk, cutLink } = Mi.kit;

const ROLES = [
  { id: 'helpdesk', tier: 1, name: 'Help desk or NOC technician', about: 'First job in networking. They test method, basics and how you talk to users.' },
  { id: 'junior', tier: 2, name: 'Junior network engineer', about: 'CCNA level. VLANs, trunks, addressing, DHCP, DNS and simple security.' },
  { id: 'engineer', tier: 3, name: 'Network engineer', about: 'Routing, NAT, redundancy, and a fault on the campus network.' },
  { id: 'senior', tier: 4, name: 'Senior or cloud network engineer', about: 'Design decisions, security, automation, cloud, and two faults at once.' },
];

// [question, what they want to hear (each with words that show it was said), a strong answer]
const RECRUITER = [
  ['Tell me about yourself.', [['Who you are now, in one sentence', /\b(i am|i'm|currently|student|technician|engineer|studying)\b/i], ['One project or job that proves it', /project|lab|built|worked|job|intern|campus|portfolio/i], ['Why this role is the next step', /because|next|role|want|looking|excited|goal/i]], 'I am a networking student preparing for the CCNA. Over the last months I built and documented a two-building campus network with VLANs, OSPF, redundancy and guest isolation, and I practice troubleshooting on it. I am looking for a role where I can do that every day with experienced engineers.'],
  ['Tell me about a difficult problem you solved.', [['The situation, briefly', /when|once|situation|was|had/i], ['What you did, step by step', /first|then|checked|tested|compared|step/i], ['The result', /result|fixed|worked|solved|back online|finally|tested that/i], ['What you learned or changed after it', /learn|since then|now i|next time|document/i]], 'Guests in my lab sometimes got no address. First I checked the pool, which was fine. Then I followed the reply and saw that it came back through the second switch, where the guest access list dropped it. I added one narrow rule, tested that guests were still kept out of the servers, and wrote it down. I learned to always think about the return path.'],
  ['A manager is shouting because the Internet is down. What do you do?', [['Stay calm and show you understand', /calm|understand|listen|sorry|apolog/i], ['Ask who is affected and since when', /who|how many|affected|since when|when did|scope|ask/i], ['Say what happens next and when they hear from you', /update|minutes|keep.*inform|let.*know|next/i], ['Escalate when needed', /escalat|senior|team|help/i]], 'I stay calm and tell them I understand the impact. I ask two questions: who is affected, and what changed. Then I say what I am checking now and that I will update them in fifteen minutes, even if it is not fixed yet. If I am stuck, I escalate early with what I have already ruled out.'],
  ['How do you explain DNS to somebody who is not technical?', [['A simple picture', /phone ?book|contacts|address book|map|like/i], ['Names become numbers', /name|number|address/i], ['What the person notices when it fails', /website|page|open|fail|slow/i]], 'DNS is like the contacts in your phone. You tap a name, and the phone finds the number. If the contacts are missing, the phone still works, but you cannot call anyone by name. That is why websites do not open although the Internet is fine.'],
  ['Why do you want to work in networking?', [['A real reason of your own', /because|enjoy|like|love|fascinat|interest/i], ['Something you did about it', /lab|built|study|studied|ccna|practice|home|project/i], ['How it helps the company', /team|company|users|help|learn|grow/i]], 'I like finding out why things break. I noticed that I enjoy following a packet through a lab more than most hobbies, so I built a campus network at home and keep breaking it on purpose. I want to use that patience for real users.'],
  ['What do you do when you do not know the answer?', [['Say so honestly', /honest|don't know|do not know|admit|say so/i], ['Describe how you would find out', /look|documentation|docs|search|test|lab|try|manual/i], ['Ask or escalate in time', /ask|escalat|colleague|senior|team/i]], 'I say that I do not know, and then how I would find out: read the documentation, test it in a lab, or ask a colleague with a clear question. I would rather ask after twenty minutes than guess on a live network.'],
  ['You made a change and it broke something. What now?', [['Go back to the last working state', /roll|undo|back|revert|restore/i], ['Tell people right away', /tell|inform|communicat|manager|team|report/i], ['Find the cause and prevent it next time', /cause|learn|document|review|prevent|test/i]], 'First I undo the change, because users come first. At the same moment I tell my team what happened, without excuses. Then I find out why, write it down, and add a test so that it cannot happen the same way again.'],
];
const TECH = [
  { skill: 'First steps', tier: 1, q: 'A user says "the Internet is down". Walk me through what you check.', points: [['Ask questions first: who, since when, what changed', /who|since|when|change|ask|only/i], ['Physical link and cable', /cable|link|plug|light|physical/i], ['IP address and gateway', /ip|address|gateway|ipconfig|dhcp/i], ['Ping by number, then DNS', /ping|dns|name|nslookup/i]], say: 'I ask whether it is only this user and what changed. Then I go from the bottom up: link lights and cable, then ipconfig for the address and gateway. I ping the gateway, then a public number, and finally test a name. The first step that fails tells me where the problem is.' },
  { skill: 'First steps', tier: 1, q: 'What is the difference between a switch and a router?', points: [['A switch connects devices inside one network', /switch.*(same|local|inside|lan|within)|(lan|local)/i], ['It uses MAC addresses (layer 2)', /mac|layer ?2|l2/i], ['A router connects different networks', /router.*(different|between|networks|internet)|between networks/i], ['It uses IP addresses (layer 3)', /\bip\b|layer ?3|l3/i]], say: 'A switch connects devices within one network and forwards frames by MAC address, which is layer 2. A router connects different networks and forwards packets by IP address, which is layer 3. A layer 3 switch does both.' },
  { skill: 'DHCP', tier: 1, q: 'A computer has the address 169.254.12.8. What does that tell you?', points: [['It could not reach a DHCP server', /dhcp|no answer|server/i], ['It gave itself that address (APIPA, link-local)', /itself|apipa|self|link.?local|automatic/i], ['Next: check cable, VLAN, pool and relay', /cable|vlan|pool|relay|scope|port/i]], say: 'That is an APIPA address. The computer asked for an address, nobody answered, and it gave itself one. I would check the link and the VLAN of the port, then whether the pool has free addresses, and whether the gateway has a relay if the server is in another network.' },
  { skill: 'DHCP', tier: 1, q: 'Explain the four steps of DHCP.', points: [['Discover', /discover/i], ['Offer', /offer/i], ['Request', /request/i], ['Acknowledge', /ack/i]], say: 'Discover, Offer, Request, Acknowledge, or DORA. The client broadcasts a discover, a server offers an address, the client requests that offer, and the server confirms it with an acknowledge, including mask, gateway and DNS.' },
  { skill: 'DNS', tier: 1, q: 'You can ping 8.8.8.8 but no website opens. What is wrong?', points: [['The network path works', /network|connect|path|works|fine|internet/i], ['DNS is the likely cause', /dns|name/i], ['Test with nslookup and check the DNS server setting', /nslookup|dig|setting|server|ipconfig/i]], say: 'The ping proves cable, address and routing. So I suspect DNS. I run nslookup, check which DNS server the client received, and compare with a computer that works. If names do resolve, I look at a proxy or a firewall that blocks web traffic.' },
  { skill: 'Switch ports', tier: 1, q: 'What is the difference between "notconnect", "disabled" and "err-disabled"?', points: [['notconnect: cable or far device', /cable|unplug|device|nothing/i], ['disabled: a person shut it down', /shutdown|admin|person|manual|shut/i], ['err-disabled: the switch closed it because of a violation', /violation|security|bpdu|protect|error/i]], say: 'Notconnect means there is no signal, so cable or device. Disabled means somebody typed shutdown. Err-disabled means the switch closed the port itself, for example because of port security or BPDU guard, and I must find that reason before I reopen it.' },
  { skill: 'Cabling', tier: 1, q: 'One user is offline and the colleague next to them is fine. What does that rule out?', points: [['The Internet line and router', /internet|router|line|provider/i], ['The switch itself', /switch/i], ['What is left: device, cable, port', /cable|port|device|computer|nic/i]], say: 'It rules out the provider, the router and most likely the switch, because the colleague uses all of them. What is left is this computer, its cable and its port, including the VLAN of that port.' },
  { skill: 'VLANs', tier: 2, q: 'What is a VLAN, and why would you use one?', points: [['A separate network (broadcast domain) on the same switch', /separate|broadcast|logical|virtual/i], ['Security: keep groups apart', /secur|guest|apart|isolat/i], ['Less broadcast traffic, easier to manage', /broadcast|traffic|manage|perform/i], ['Traffic between VLANs needs routing', /rout|layer ?3|gateway/i]], say: 'A VLAN splits one switch into separate broadcast domains. I use it to keep guests, staff and servers apart, and to keep broadcasts small. Traffic between VLANs has to go through a router or layer 3 switch, and that is where I can filter it.' },
  { skill: 'Trunks', tier: 2, q: 'Access port or trunk: what is the difference?', points: [['Access port: one VLAN, for an end device', /one|single|end|computer/i], ['Trunk: several VLANs between switches', /multiple|several|many|between/i], ['Trunk frames carry a tag (802.1Q)', /tag|802|dot1q/i], ['Native VLAN is untagged', /native|untagged/i]], say: 'An access port belongs to one VLAN and connects an end device. A trunk carries several VLANs between network devices and marks each frame with an 802.1Q tag. Only the native VLAN is untagged, so it should match on both ends and not be used for users.' },
  { skill: 'Trunks', tier: 2, q: 'One VLAN works on switch A but not on switch B. What do you check?', points: [['Does the VLAN exist on both switches', /exist|created|vlan brief|database/i], ['Allowed list on both ends of the trunk', /allowed|trunk/i], ['Spanning tree state', /spanning|stp|blocked/i]], say: 'I check that the VLAN exists on switch B, then the allowed VLANs on both ends of the trunk with show interfaces trunk, and whether spanning tree forwards that VLAN. Other VLANs work, so the cable itself is fine.' },
  { skill: 'Access lists', tier: 2, q: 'How does a router read an access list?', points: [['From top to bottom', /top|order|sequence|bottom/i], ['Stops at the first match', /first|stop/i], ['Invisible deny at the end', /implicit|deny|end/i], ['It must be applied to an interface', /appl|interface|direction|in|out/i]], say: 'From the top down, and it stops at the first line that matches. If nothing matches, the implicit deny at the end drops the traffic. And a list does nothing until it is applied to an interface in the right direction.' },
  { skill: 'Access lists', tier: 2, q: 'Standard or extended access list: what is the difference, and where do you place each?', points: [['Standard: source address only', /source/i], ['Extended: source, destination, protocol, port', /destination|port|protocol/i], ['Extended close to the source, standard close to the destination', /close|near/i]], say: 'A standard list looks only at the source, so I place it close to the destination. An extended list can match source, destination, protocol and port, so I place it close to the source and drop unwanted traffic early.' },
  { skill: 'Design', tier: 2, q: 'How many usable addresses are in a /26, and what is its mask?', points: [['62 usable addresses', /62/], ['255.255.255.192', /192/], ['Because network and broadcast address are not usable', /network|broadcast|two|2/i]], say: 'A /26 has 64 addresses, and 62 are usable, because the network and broadcast addresses are taken. The mask is 255.255.255.192.' },
  { skill: 'Port security', tier: 2, q: 'A port shut down because of port security. What do you do?', points: [['Find out which device caused it', /which|mac|device|who|cause|last source/i], ['Check if it was approved', /approv|ticket|planned|allowed|ask/i], ['Clear the old address, shutdown and no shutdown', /clear|shut/i], ['Leave the protection on', /leave|keep|on|not disable/i]], say: 'I look at the last source address and ask whether that change was approved. If not, it is a security incident. If yes, I clear the old address, do a shutdown and no shutdown, and leave port security on.' },
  { skill: 'Security', tier: 2, q: 'How do you secure remote access to a switch?', points: [['SSH only, no Telnet', /ssh|telnet/i], ['Limit who may connect (access-class)', /access|acl|limit|restrict|management/i], ['Personal accounts and strong secrets', /account|user|password|secret|aaa|tacacs|radius|mfa/i], ['Log and time out idle sessions', /log|timeout|exec/i]], say: 'SSH only, reachable only from the management network with an access-class, personal accounts through a central server if there is one, an idle timeout, and logging of logins. Unused ports are shut down.' },
  { skill: 'OSPF', tier: 3, q: 'Two routers do not become OSPF neighbors. What do you check?', points: [['Link and ping between them', /link|ping|reach|up/i], ['Same subnet and mask', /subnet|mask|network/i], ['Same area and timers', /area|timer|hello|dead/i], ['Not passive, and different router IDs', /passive|router.?id/i]], say: 'First whether they can ping each other. Then what must match: subnet and mask, area, hello and dead timers, and authentication if used. Then that the interface is not passive, that OSPF is active on it, and that the router IDs are different. An MTU mismatch shows up as stuck in exstart.' },
  { skill: 'Routing', tier: 3, q: 'A router has several routes that could match. Which one does it use?', points: [['Longest prefix match first', /long|specific|prefix/i], ['Then lowest administrative distance', /administrative|distance|\bad\b/i], ['Then lowest metric', /metric|cost/i]], say: 'The most specific route wins, so longest prefix match. If two sources offer the same prefix, the lower administrative distance wins: connected, then static, then OSPF. Within one protocol the lower metric wins, and equal costs are shared.' },
  { skill: 'NAT', tier: 3, q: 'Explain NAT, and the difference between static NAT and PAT.', points: [['Private addresses are changed to public ones', /private|public|translat/i], ['Static: one to one, for servers', /static|one.to.one|server/i], ['PAT: many share one address by port number', /port|many|overload|share/i]], say: 'NAT replaces private addresses with public ones at the border. Static NAT is a fixed one to one mapping, used to publish a server. PAT lets many users share one public address, and the router tells them apart by port number.' },
  { skill: 'NAT', tier: 3, q: 'The website works in the office, but customers cannot open it. Where do you look?', points: [['Test from outside', /outside|external|phone|internet/i], ['Static NAT entry', /nat|translat|mapping/i], ['Firewall or access list for port 443 or 80', /firewall|acl|access|port|443|80/i], ['Public DNS record', /dns|record/i]], say: 'I test from outside, for example with a phone on mobile data. Then I follow that path: does the public DNS name point to the right address, is the static NAT entry correct, and does the firewall allow the web ports?' },
  { skill: 'Redundancy', tier: 3, q: 'What is HSRP and which problem does it solve?', points: [['Two routers share one virtual gateway address', /virtual|share|gateway|vip/i], ['One is active, one is standby', /active|standby/i], ['Users keep their gateway when one fails', /fail|user|client|keep/i], ['Preempt or tracking', /preempt|track|priority/i]], say: 'Computers know only one gateway. HSRP lets two devices share a virtual gateway address, one active and one standby. If the active one fails, the standby takes over and nobody changes a setting. I also set priority, preempt and tracking of the uplink.' },
  { skill: 'Spanning tree', tier: 3, q: 'Why do we need spanning tree, and how is the root chosen?', points: [['It prevents loops in redundant layer 2 links', /loop|storm/i], ['It blocks some links and opens them after a failure', /block|backup|redundan/i], ['Root: lowest bridge ID, so priority, then MAC', /lowest|priority|mac|bridge/i], ['Set the root on purpose', /set|manual|core|distribution|choose/i]], say: 'Redundant switch links form loops, and broadcasts would circle until the network collapses. Spanning tree blocks some links and opens them when others fail. The root is the switch with the lowest bridge ID: priority first, then MAC address. I set it on purpose on a strong switch and use root guard.' },
  { skill: 'Routing', tier: 3, q: 'Only some users have no Internet, and it is always the same ones. What could it be?', points: [['Look for what they have in common', /common|same|pattern|share/i], ['Load sharing with one bad path', /load|path|ecmp|two|balanc/i], ['VLAN, NAT list or filter for some networks', /vlan|nat|acl|filter|subnet/i], ['Compare a working and a failing traceroute', /trace|compare/i]], say: 'I look for what they share: VLAN, switch, address range. If they are mixed, I think of load sharing over two paths with one of them broken. A traceroute from a working and a failing computer shows where they differ.' },
  { skill: 'Security', tier: 4, q: 'A guest device was found talking to an internal server. What do you do?', points: [['Contain: isolate the device or port', /isolat|contain|block|disconnect|quarantin/i], ['Keep the evidence and logs', /log|evidence|preserv|record/i], ['Find how: rule missing or not applied', /rule|acl|applied|how|cause/i], ['Report it and check other sites', /report|inform|security team|other|everywhere/i]], say: 'I contain it by isolating that device, without wiping anything, because we need the evidence. I inform the security team. Then I find the cause, usually a rule that is missing or not applied on one gateway, close it, and check every other device for the same mistake.' },
  { skill: 'Redundancy', tier: 4, q: 'How do you plan a change on a live core switch?', points: [['Risk and rollback plan', /rollback|back.?out|risk|undo/i], ['Test in a lab first, and get it reviewed', /lab|test|review|peer/i], ['Maintenance window and communication', /window|inform|communicat|announce|approv/i], ['Checks before and after', /before|after|verify|baseline/i]], say: 'I write the exact commands and the rollback, test them in a lab and have a colleague review them. I agree on a window and tell the users. I record the state before, change one side of the redundant pair first, verify, and only then the other. If a check fails, I roll back at the agreed time.' },
  { skill: 'Automation', tier: 4, q: 'You must change the same setting on 200 switches. How?', points: [['A tool such as Ansible or Python', /ansible|python|script|netmiko|nornir|automat/i], ['Templates and variables in version control', /template|variable|git|version/i], ['Dry run, then a small group first', /dry|small|pilot|batch|few|canary/i], ['Verify, and be able to go back', /verif|check|rollback|backup/i]], say: 'With automation, for example Ansible with templates and variables in Git. I back up the configurations, do a dry run, change a few unimportant switches first, verify automatically, and then continue in groups. Every step can be rolled back.' },
  { skill: 'Cloud', tier: 4, q: 'What is the difference between a public and a private subnet in the cloud?', points: [['Public: route to an Internet gateway', /internet gateway|igw|route/i], ['Private: no way in from the Internet', /private|no direct|not reachable|inside/i], ['Private uses a NAT gateway for outbound traffic', /nat/i], ['Rules (security groups) still apply', /security group|firewall|rule/i]], say: 'The route table makes the difference. A public subnet has a route to an Internet gateway. A private one does not, and uses a NAT gateway if it needs updates. In both, security groups decide who may talk to a server, so I use both layers.' },
  { skill: 'Design', tier: 4, q: 'A small company asks for a new network. What do you ask before you design anything?', points: [['People, devices and growth', /people|user|devices|growth|how many/i], ['Which downtime is acceptable', /downtime|availab|outage|redundan|without/i], ['What must be protected or kept apart', /secur|protect|guest|separate|data/i], ['Budget and who runs it later', /budget|cost|money|manage|support/i]], say: 'How many people and devices, and how much growth. How long they can work without a network. What data must be protected and who the visitors are. What it may cost, and who will look after it. After that the design is mostly arithmetic.' },
];

// ---------- hands-on test: one unseen fault, no hints ----------
const pick = (r, a) => a[Math.floor(r() * a.length)];
const others = (r, all, right, n = 3) => { const l = all.filter(x => x !== right), o = []; while (o.length < n) o.push(l.splice(Math.floor(r() * l.length), 1)[0]); return o; };
const SMALL = [
  ['A cable was damaged', 'The TV shows "no network". The other devices are fine.', n => { cutLink(n, 'HOME-SW', 'TV').cut = true; }],
  ['A switch port was closed in the settings', 'The tablet went offline after somebody opened the switch menu.', sh('HOME-SW', 'interface f0/3\nshutdown')],
  ['The router handed out a wrong DNS server', 'All devices are connected, but no website opens.', sh('HOME-RTR', 'ip dhcp pool HOME\ndns-server 192.0.2.44')],
  ['The router handed out a wrong gateway', 'Every device has an address, and nothing reaches the Internet.', sh('HOME-RTR', 'ip dhcp pool HOME\ndefault-router 192.168.1.200')],
  ['The router port to the Internet was closed', 'The whole house is offline. The provider sees no problem.', sh('HOME-RTR', 'interface g0/0/0\nshutdown')],
];
const OFFICE = [
  ['A desk port was in the wrong VLAN', 'HR-1 can browse the web, but the payroll system rejects its address.', sh('OFF-SW1', 'interface f0/11\nswitchport access vlan 10')],
  ['A VLAN was missing on a trunk', 'Sales on the east side is offline. HR on the same switch works.', sh('OFF-CORE', 'interface g1/0/3\nswitchport trunk allowed vlan 20,50,99')],
  ['A DHCP pool gave out a wrong gateway', 'Everybody in HR has an address, but they cannot leave their own network.', sh('OFF-CORE', 'ip dhcp pool HR\ndefault-router 172.16.20.99')],
  ['The switch uplink was closed', 'The whole east side went dark at the same moment.', sh('OFF-SW2', 'interface g0/1\nshutdown')],
  ['The Internet router had lost its route back to the offices', 'Files open normally, and nobody has Internet since the router was replaced.', sh('OFF-RTR', 'no ip route 172.16.0.0 255.255.0.0 172.16.0.2')],
  ['The login lines were open to everybody', 'The audit says that a Sales computer could log in to OFF-SW1.', sh('OFF-SW1', 'line vty 0 4\nno access-class MGMT in')],
];
function practical(role, code) {
  const r = Mi.rng('iv' + code), base = { id: 'interview', title: 'Hands-on test', skill: 'Hands-on test', from: 'Technical interviewer', hints: [], exam: true };
  if (role.tier <= 2) { const S = role.tier === 1 ? SMALL : OFFICE, [cause, text, f] = pick(r, S); return Object.assign(base, { budget: role.tier === 1 ? 20 : 30, text, make: brk(role.tier === 1 ? Mi.HOUSE : Mi.OFFICE, f), checks: Mi.MISSIONS.find(m => m.id === (role.tier === 1 ? 'h1' : 'o1')).checks, cause: ['What was the root cause?', [cause, ...others(r, S.map(x => x[0]), cause)], 0], learn: 'In a hands-on test, think out loud. Interviewers score your method more than your speed: say what you check, why, and what each result rules out.' }); }
  const calls = Mi.shift('IV' + code, role.tier === 3 ? 1 : 2), causes = Mi.FAULTS.map(f => f.cause), right = calls.map(c => c.cause[1][0]);
  if (calls.length === 1) return Object.assign(base, { budget: 35, text: calls[0].text, make: calls[0].make, checks: calls[0].checks, cause: calls[0].cause, learn: calls[0].learn });
  const wrong = []; while (wrong.length < 3) { const p = others(r, causes, right[wrong.length % 2], 2).join('; and: '); if (!wrong.includes(p) && !right.every(c => p.includes(c))) wrong.push(p); }
  return Object.assign(base, { budget: 60, text: calls.map((c, i) => `${i + 1}. ${c.text}`).join(' '), make: Mi.camp(n => calls.forEach(c => c.breakIt(n))), checks: calls[0].checks, cause: ['Which two causes did you find?', [right.join('; and: '), ...wrong], 0], learn: 'Two faults at once are a favorite in senior interviews. Separate them by what each group of users has in common, and do not stop after the first green light.' });
}
function questions(role, code) {
  const r = Mi.rng('q' + code), take = (a, n) => { const l = a.slice(), o = []; while (o.length < n && l.length) o.push(l.splice(Math.floor(r() * l.length), 1)[0]); return o; };
  const own = TECH.filter(q => q.tier === role.tier), below = TECH.filter(q => q.tier === role.tier - 1);
  return [...take(RECRUITER, 2).map(([q, points, say]) => ({ round: 'Recruiter call', q, points, say })), ...take(below, role.tier > 1 ? 1 : 0).concat(take(own, role.tier > 1 ? 3 : 4)).map(q => Object.assign({ round: 'Technical questions' }, q))];
}
const spotted = (points, text) => points.map(([, re]) => text.trim().length > 3 && re.test(text));

// ---------- the real-life side of each job: priority, and how it happens at work ----------
const REAL = {
  h4: [4, 'Every new office, shop and home starts like this. Technicians who label the cables on day one are remembered for it.'],
  h5: [2, 'Happens when someone tests settings on a router and does not undo them. It looks exactly like a provider outage, so people wait for hours on the wrong hotline.'],
  h1: [3, 'One of the most frequent tickets there is. Chairs, cleaning machines and moved desks damage cables every week.'],
  h2: [3, 'Somebody closes the wrong port, or a port was closed for security and nobody told the user.'],
  h3: [1, 'Routers with an open login are found by scanners all the time. Remote logins that anyone can reach are a standard finding in security reviews.'],
  h6: [2, 'The same idea is used in offices for printers, cameras and door systems: they are rarely updated, so they get a network of their own.'],
  h7: [3, 'Users change several things and mention one. Ask "what else did you touch?" in a friendly way.'],
  c5: [2, 'Till suppliers often ask for a fixed address. It goes wrong when nobody reserves one that fits the network.'],
  c6: [2, 'Users say "the Internet is down", and it is DNS. You will hear this many times.'],
  c1: [3, 'Shops are often installed by one person in one evening. Clear port descriptions make that possible.'],
  c2: [1, 'Card payment rules require the payment network to be kept apart. One port in the wrong VLAN is enough to fail.'],
  c3: [1, 'Many small shops have VLANs and no rules between them. Everyone assumes that VLANs alone are a wall.'],
  c4: [2, 'Pools also run out by themselves, when a small guest network meets a busy Saturday.'],
  c7: [2, 'Usually after somebody added a new VLAN and forgot the switch in the other room.'],
  c8: [1, 'A "permit any" added during an outage at night, and never removed. Auditors look for it first.'],
  f1: [1, 'Taking over after other people worked on a network is normal. Check everything, not only what the customer reports.'],
  f2: [1, 'Projects that were abandoned halfway are common. The deadline is real, and so is the auditor.'],
  o6: [2, 'Typical after a move or a "small clean-up" of the cabinet.'],
  o7: [1, 'Cleaning, building work and furniture cause outages again and again. A locked cabinet prevents most of them.'],
  o1: [3, 'Every office move creates a handful of these.'],
  o2: [1, 'Leaving out the word "add" is a classic. Many engineers have done it once, and only once.'],
  o3: [2, 'Port security closes ports after approved hardware changes too, because nobody told the network team.'],
  o4: [3, 'A normal service request. Good teams use a checklist or a template for it.'],
  o5: [2, 'A standard audit finding, and a standard task for juniors.'],
  o10: [2, 'Spare devices go in at night with whatever settings they have. A shared login is one of the first things an auditor writes down.'],
  o8: [2, 'Clean-ups of "unused" VLANs hit the ones that are used rarely, but matter.'],
  o9: [1, 'A visitor network that can see client files is a reportable incident in many professions.'],
  f3: [1, 'The week before an audit looks like this in many companies. Doing your own audit every quarter makes it boring.'],
  k6: [1, 'Relay lines get lost when a switch is replaced and the old configuration is copied by hand.'],
  k7: [1, 'Lines that look unnecessary often do something invisible. Ask what a line does before you delete it.'],
  k1: [1, 'The fault was made at night and noticed in the morning, because old leases kept working until then.'],
  k2: [1, 'Security templates applied to the wrong interfaces are a common cause of routing outages.'],
  k3: [1, 'Found by a visitor and not by monitoring, which is the uncomfortable part.'],
  k4: [1, 'Happens when a server gets a new address and nobody remembers the rule at the border.'],
  k5: [1, 'The first failure was months ago. Only the second one was noticed.'],
  k8: [1, 'Failover that was never tested is one of the most expensive surprises in networking.'],
  k9: [1, 'Security changes made in a hurry block the wrong people. In a hospital that is a safety issue, so test with a user before you leave.'],
  f4: [1, 'On-call engineers meet several problems at once because people try things before they call.'],
  s6: [2, 'Static routes added for a test, and forgotten.'],
  s7: [1, 'Timers are tuned for faster failover, but on one side only.'],
  s1: [2, 'These tickets bounce between teams for days, because each person who tests it is on the good path.'],
  s2: [1, 'A switch from a lab or another site is plugged in with its old settings, and tries to take over.'],
  s3: [2, 'Rules get "sorted" to look tidy, and the order was the point.'],
  s4: [1, 'Penetration testers write exactly this kind of finding. You get a deadline to fix it.'],
  s5: [1, 'Change windows end with tired people. A test list prevents most of it.'],
  s8: [1, 'Large events really do have a network team on site, with this kind of pressure.'],
  s9: [1, 'Red teams combine small weaknesses. Each one alone looked harmless.'],
  f5: [1, 'Several contractors, no change record: the usual story behind the worst evenings.'],
  a6: [4, 'Small customers describe their day, not their network. Turning one into the other is the skill.'],
  a2: [4, 'Selling too much is a common complaint about IT companies. A fitting design brings customers back.'],
  a1: [4, 'A normal request for a proposal. The customer compares three offers, and yours has to explain itself.'],
  a7: [4, 'Factories know what an hour of downtime costs. Ask for that number and use it.'],
  a3: [3, 'Chains, schools and branch offices are configured this way. Reviewing templates is daily work for network automation teams.'],
  a4: [1, 'The first cloud project of many network engineers: servers that run, and that nobody can reach.'],
  a5: [1, 'Databases open to the Internet are found by scanners quickly, and are behind many data leaks.'],
  a8: [1, 'Automatic hardening without tests locks out its owners. It happens to experienced teams too.'],
  f6: [2, 'Architects rarely do one thing. The same customer has an office, branches and a cloud, and expects one idea behind all of them.'],
};
const ticketNo = id => 'INC' + String(1004200 + [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 5800, 7)).padStart(7, '0');
const PRIO = ['', 'Critical: act now', 'High: a group is affected', 'Medium: one user is affected', 'Low: planned work'];
const ask = skill => TECH.find(q => q.skill === skill);

// ticket notes: does the player's own text name the same things as the example?
const SKIP = new Set('that this with from they them their there were have when only into because which what where while than then your also does some more other every would could should about after before same very'.split(' '));
const stems = s => new Set((s.toLowerCase().match(/[a-z]{4,}|\d+/g) || []).filter(w => !SKIP.has(w)).map(w => w.slice(0, 5)));
const sameIdea = (answer, said) => { const a = stems(answer), b = stems(said), n = [...a].filter(x => b.has(x)).length; return a.size > 0 && n >= Math.min(a.size, Math.max(2, Math.ceil(a.size * .3))); };
const wrote = s => s.trim().split(/\s+/).filter(w => /[a-z0-9]/i.test(w)).length >= 3;
function noteCheck(answer, changed, note) {
  const names = changed.some(n => note.fix.toLowerCase().includes(n.toLowerCase()));
  return [wrote(note.cause) && sameIdea(answer, note.cause), wrote(note.fix) && (names || !changed.length), wrote(note.proof) && /ping|trac|test|check|open|brows|reach|log ?in|ssh|show|work|try|tried/i.test(note.proof)];
}

// ---------- what a player can honestly put on a resume: only finished jobs, always named as simulation ----------
const RESUME = {
  Cabling: 'Traced physical faults from link state to the damaged cable, and cabled small sites from port descriptions',
  'Switch ports': 'Diagnosed port states (notconnect, disabled, err-disabled) and restored service on switches and routers',
  Security: 'Restricted management access with access-class and SSH only, closed unused ports, and enabled BPDU Guard',
  'Access lists': 'Wrote, ordered and applied standard and extended ACLs to isolate guest, device and server networks',
  DHCP: 'Repaired DHCP pools, exclusions, gateways and relay (ip helper-address) for access networks',
  DNS: 'Separated name resolution faults from connectivity faults and corrected DNS settings',
  VLANs: 'Segmented networks with VLANs and provisioned a new department end to end',
  Trunks: 'Troubleshot 802.1Q trunks and allowed VLAN lists, including redundant uplinks',
  'Port security': 'Recovered ports after port security violations without weakening the protection',
  OSPF: 'Restored OSPF adjacencies (passive interfaces, timers) and default route advertisement',
  NAT: 'Diagnosed PAT and static NAT faults, and published an internal web server',
  Redundancy: 'Verified and repaired failover paths across HSRP pairs, uplinks and routing',
  'Spanning tree': 'Resolved a root bridge takeover contained by root guard',
  Routing: 'Analyzed routing tables, administrative distance and return paths to remove faulty static routes',
  Design: 'Turned customer briefs into VLSM address plans, parts lists and costed, redundant designs',
  Automation: 'Corrected configuration templates for several sites and tested the generated result per site',
  Cloud: 'Secured a simulated cloud network with public and private subnets, NAT gateway and least-privilege rules',
};
function resume(done) {
  const M = Mi.MISSIONS.filter(m => done[m.id]), skills = [...new Set(M.flatMap(m => m.final ? m.uses : [m.skill]))].filter(s => RESUME[s]);
  return { jobs: M.length, skills, title: 'Network Troubleshooting Practice, self-study in a simulated lab', intro: `Resolved ${M.length} simulated network ticket${M.length === 1 ? '' : 's'} with Cisco IOS-style commands, each verified by connection and security tests`, lines: skills.map(s => RESUME[s]) };
}
function story(m, d) {
  const p = Pl.PLACES.find(x => x.id === m.place), where = p ? p.name.toLowerCase() : 'full site with several faults', cause = m.cause[1][m.cause[2]];
  return [['Situation', `In a simulated ${where}, the ticket said: "${m.text}"`], ['Task', `${PRIO[(REAL[m.id] || [3])[0]].split(':')[0]} priority. I had to find the cause, fix it, and keep everything that must stay blocked, blocked.`], ['Action', `What I practiced here: ${m.teach.charAt(0).toLowerCase() + m.teach.slice(1)}. ${/^(What (was|were) the root cause)/.test(m.cause[0]) ? 'The cause: ' + cause.charAt(0).toLowerCase() + cause.slice(1) + '.' : 'The key insight: ' + cause.charAt(0).toLowerCase() + cause.slice(1) + '.'}`], ['Result', `Every connection and security test passed, with ${d.score} of 100 points.`], ['What I learned', m.learn], ...(d.note ? [['My ticket note', `${d.note.cause} ${d.note.fix} ${d.note.proof}`]] : [])];
}

const api = { noteCheck, wrote, ROLES, RECRUITER, TECH, practical, questions, spotted, REAL, PRIO, ticketNo, ask, resume, story, RESUME };
if (node) module.exports = api; root.Interview = api;
})(typeof window !== 'undefined' ? window : globalThis);

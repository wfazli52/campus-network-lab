/* IOS-style command line on top of sim.js. One grammar table drives parsing,
   abbreviations, "?" help and Tab completion. */
(function (root) {
'use strict';
const S = typeof module !== 'undefined' ? require('./sim.js') : root.Sim;
const { ip2n, n2ip, and, inv, len2mask, mask2len, parseIf, short, parseList, fmtList, ifSort, isHost, isSw } = S;
const pad = (s, n) => String(s === undefined ? '' : s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

// <if> interface, <n> number, <ip> address, <vl> vlan list, <w> word, <...> rest of line
const SHOW = `show running-config
show running-config interface <if>
show startup-config
show ip interface brief
show interfaces
show interfaces <if>
show interfaces <if> switchport
show interfaces status
show interfaces trunk
show interfaces description
show vlan brief
show vlan
show spanning-tree
show spanning-tree vlan <n>
show spanning-tree inconsistentports
show etherchannel summary
show mac address-table
show mac address-table dynamic
show mac address-table vlan <n>
show mac address-table address <w>
show mac address-table interface <if>
show port-security
show port-security interface <if>
show ip route
show ip route <ip>
show ip protocols
show ip ospf
show ip ospf neighbor
show ip ospf interface
show ip ospf interface <if>
show ip ospf interface brief
show standby
show standby brief
show access-lists
show access-lists <w>
show ip access-lists
show ip access-lists <w>
show ip nat translations
show ip nat statistics
show ip dhcp binding
show ip dhcp pool
show ip dhcp server statistics
show ip dhcp conflict
show ip dhcp snooping
show ip dhcp snooping binding
show ip interface
show ip interface <if>
show ip ssh
show ssh
show users
show privilege
show debugging
show inventory
show environment
show processes cpu
show flash
show tech-support
show interfaces counters errors
show interfaces status err-disabled
show spanning-tree root
show spanning-tree summary
show spanning-tree interface <if>
show cdp neighbors detail
show lldp neighbors
show crypto key mypubkey rsa
show ip arp
show arp
show cdp neighbors
show logging
show clock
show version
show history`.split('\n');
const EXEC = [...SHOW, 'enable', 'disable', 'configure terminal', 'ping <w>', 'ping <w> source <if>', 'ping <w> repeat <n>', 'ping <w> repeat <n> source <if>', 'telnet <w>', 'telnet <w> <n>', 'traceroute <w>', 'write memory', 'write',
  'copy running-config startup-config', 'reload', 'write erase', 'erase startup-config', 'dir', 'terminal length <n>', 'terminal monitor', 'terminal no monitor',
  'debug ip icmp', 'debug ip packet', 'debug ip ospf hello', 'debug ip dhcp server events', 'undebug all', 'no debug all', 'clear counters', 'clear counters <if>', 'clear mac address-table dynamic', 'clear arp-cache', 'clear ip dhcp binding *', 'clear ip dhcp conflict *', 'clear access-list counters', 'clear port-security sticky', 'clear port-security sticky interface <if>', 'clear ip nat translation *', 'clear ip ospf process', 'clear logging', 'ssh -l <w> <ip>', 'exit', 'logout'];
// commands that need the "#" prompt; everything else also works at ">"
const PRIV = /^(configure|write|copy|erase|reload|clear|debug|undebug|no|dir|show (running-config|startup-config|tech-support|crypto|access-lists|ip access-lists|port-security))\b/;
const GLOBAL = `hostname <w>
interface <if>
interface range <...>
vlan <vl>
ip routing
ip route <ip> <ip> <ip>
ip route <ip> <ip> <ip> <n>
ip default-gateway <ip>
ip access-list standard <w>
ip access-list extended <w>
ip dhcp pool <w>
ip dhcp excluded-address <ip>
ip dhcp excluded-address <ip> <ip>
ip nat inside source list <w> interface <if> overload
ip nat inside source static <ip> <ip>
ip domain-name <w>
ip domain-lookup
ip ssh version <n>
ip ssh time-out <n>
ip ssh authentication-retries <n>
ip name-server <ip>
ip dhcp snooping
ip dhcp snooping vlan <vl>
crypto key generate rsa
crypto key generate rsa modulus <n>
crypto key generate rsa general-keys modulus <n>
crypto key zeroize rsa
access-list <n> <...>
login block-for <n> attempts <n> within <n>
lldp run
cdp run
snmp-server community <w> <...>
errdisable recovery cause <w>
errdisable recovery interval <n>
logging buffered <n>
logging trap <w>
router ospf <n>
spanning-tree mode <w>
spanning-tree vlan <vl> priority <n>
spanning-tree vlan <vl> root primary
spanning-tree vlan <vl> root secondary
spanning-tree portfast default
line console <n>
line vty <n> <n>
logging host <ip>
ntp server <ip>
enable secret <...>
username <w> <...>
service password-encryption
banner motd <...>`.split('\n');
const IF = `description <...>
shutdown
duplex <w>
speed <w>
cdp enable
ip dhcp snooping trust
ip dhcp snooping limit rate <n>
ip address <ip> <ip>
ip helper-address <ip>
ip access-group <w> in
ip access-group <w> out
ip nat inside
ip nat outside
ip ospf cost <n>
ip ospf hello-interval <n>
encapsulation dot1q <n>
encapsulation dot1q <n> native
switchport
switchport mode access
switchport mode trunk
switchport access vlan <n>
switchport voice vlan <n>
switchport trunk native vlan <n>
switchport trunk allowed vlan <vl>
switchport trunk allowed vlan all
switchport trunk allowed vlan none
switchport trunk allowed vlan add <vl>
switchport trunk allowed vlan remove <vl>
switchport nonegotiate
switchport port-security
switchport port-security maximum <n>
switchport port-security violation shutdown
switchport port-security violation restrict
switchport port-security violation protect
switchport port-security mac-address sticky
switchport port-security mac-address sticky <w>
spanning-tree portfast
spanning-tree bpduguard enable
spanning-tree guard root
channel-protocol lacp
channel-group <n> mode active
channel-group <n> mode passive
channel-group <n> mode on
standby version <n>
standby <n> ip <ip>
standby <n> priority <n>
standby <n> preempt`.split('\n');
const G = {
  exec: EXEC, conf: GLOBAL, if: IF, vlan: ['name <w>'],
  router: ['router-id <ip>', 'network <ip> <ip> area <n>', 'passive-interface default', 'passive-interface <if>', 'auto-cost reference-bandwidth <n>', 'default-information originate', 'default-information originate always'],
  dhcp: ['network <ip> <ip>', 'default-router <ip>', 'dns-server <ip>', 'domain-name <w>'],
  acl: ['permit <...>', 'deny <...>', 'remark <...>', '<n> permit <...>', '<n> deny <...>'],
  line: ['access-class <w> in', 'transport input ssh', 'transport input telnet', 'transport input all', 'transport input none', 'login local', 'login', 'exec-timeout <n>', 'exec-timeout <n> <n>', 'logging synchronous', 'password <w>'],
};
const PAT = {}; for (const m in G) PAT[m] = G[m].map(p => p.split(' '));

// settings where a new value replaces the old one: number of leading words that identify it
const KEYS = [[/^description /, 1], [/^ip address /, 2], [/^switchport mode /, 2], [/^switchport access vlan /, 3], [/^switchport voice vlan /, 3], [/^duplex /, 1], [/^speed /, 1], [/^ip dhcp snooping limit /, 4], [/^username /, 2], [/^crypto key /, 2], [/^login( local)?$/, 1], [/^ip ssh (version|time-out|authentication-retries) /, 3], [/^logging (buffered|trap) /, 2], [/^errdisable recovery interval /, 3], [/^switchport trunk native vlan /, 4], [/^switchport trunk allowed vlan /, 4],
  [/^switchport port-security (maximum|violation) /, 3], [/^ip nat (inside|outside)$/, 2], [/^ip ospf (cost|hello-interval) /, 3], [/^encapsulation /, 1], [/^channel-group /, 1], [/^standby version /, 2], [/^standby \d+ (ip|priority) /, 3],
  [/^name /, 1], [/^router-id /, 1], [/^auto-cost /, 1], [/^default-information /, 1], [/^hostname /, 1], [/^ip default-gateway /, 2], [/^spanning-tree mode /, 2], [/^enable secret /, 2],
  [/^default-router /, 1], [/^dns-server /, 1], [/^domain-name /, 1], [/^transport input /, 2], [/^access-class /, 1], [/^exec-timeout /, 1], [/^ip domain-name /, 2]];
const keyLen = l => { if (/^ip access-group /.test(l)) return 0; const k = KEYS.find(([r]) => r.test(l)); return k ? k[1] : 99; };

const okParam = (p, tok) => p === '<...>' || p === '<w>' ? true : p === '<n>' ? /^\d+$/.test(tok) : p === '<vl>' ? /^\d+([,-]\d+)*,?$/.test(tok) : p === '<ip>' ? ip2n(tok) !== null : p === '<if>' ? parseIf(tok) !== null : false;
function tokenize(line) { // joins "gi 1/0/1", "vlan 10" (after "interface") into one word
  const t = line.trim().split(/\s+/).filter(Boolean), o = [];
  for (let i = 0; i < t.length; i++) { const prev = (o[o.length - 1] || '').toLowerCase();
    const afterIf = prev.length >= 3 && ('interfaces'.startsWith(prev) || 'passive-interface'.startsWith(prev) || prev === 'source');
    if (t[i + 1] && /^\d[\d/.]*$/.test(t[i + 1]) && /^[a-z-]+$/i.test(t[i]) && (afterIf || t[i + 1].includes('/')) && parseIf(t[i] + t[i + 1])) { o.push(t[i] + t[i + 1]); i++; } else o.push(t[i]); }
  return o; }
// returns {pat, words} | {err, pos} ; partial allows unfinished patterns (used by "no")
function match(mode, toks, partial) {
  let live = PAT[mode].map(p => p); const words = [];
  for (let i = 0; i < toks.length; i++) {
    const rest = live.filter(p => p[i] === '<...>'), tk = toks[i].toLowerCase();
    let kw = [...new Set(live.map(p => p[i]).filter(x => x && x[0] !== '<' && x.toLowerCase().startsWith(tk)))];
    if (kw.includes(tk)) kw = [tk];
    if (kw.length > 1) return { err: 'ambiguous', pos: i };
    if (kw.length === 1 && !(rest.length && !live.some(p => p[i] === kw[0]))) { words.push(kw[0]); live = live.filter(p => p[i] === kw[0]); continue; }
    if (rest.length) { const w = [...words, ...toks.slice(i)]; return { pat: rest[0], words: w }; }
    const pr = live.filter(p => p[i] && p[i][0] === '<' && okParam(p[i], toks[i]));
    if (!pr.length) return { err: 'invalid', pos: i };
    const best = pr.some(p => p[i] !== '<w>') ? pr.filter(p => p[i] !== '<w>') : pr;
    words.push(best[0][i] === '<if>' ? parseIf(toks[i]) : toks[i]); live = best;
  }
  const full = live.find(p => p.length === toks.length);
  if (full) return { pat: full, words }; if (partial && live.length) return { pat: live[0], words, part: true };
  return { err: 'incomplete' };
}
function options(mode, line, user) { // candidates for the word being typed
  const ends = /\s$/.test(line) || !line.trim(); const toks = tokenize(line), cur = ends ? '' : toks.pop().toLowerCase();
  let live = PAT[mode].filter(p => !user || !PRIV.test(p.join(' '))); if (toks[0] && mode !== 'exec') { if (toks[0] === 'no') toks.shift(); else if (toks[0] === 'do') { toks.shift(); live = PAT.exec.slice(); } }
  toks.forEach((t, i) => { const tk = t.toLowerCase(); const ex = live.filter(p => p[i] === tk); live = ex.length ? ex : live.filter(p => p[i] && (p[i][0] === '<' ? okParam(p[i], t) : p[i].startsWith(tk))); });
  const i = toks.length, set = new Set(); let cr = false;
  for (const p of live) { if (p.length === i) cr = true; else if (p[i] && (p[i][0] === '<' ? !cur || okParam(p[i], cur) : p[i].startsWith(cur))) set.add(p[i]); }
  return { list: [...set].sort(), cr: cr && !cur, cur };
}

// ---------- configuration changes ----------
const starts = (l, k) => l === k || l.startsWith(k + ' ');
function setLine(arr, line) { const n = keyLen(line);
  let k = n === 99 ? line : line.split(' ').slice(0, n).join(' ');
  if (/^ip nat (inside|outside)$/.test(line)) { for (let i = arr.length; i--;) if (/^ip nat (inside|outside)$/.test(arr[i].line)) arr.splice(i, 1); }
  if (/^ip access-group /.test(line)) { const dir = line.split(' ')[3]; for (let i = arr.length; i--;) if (arr[i].line.startsWith('ip access-group ') && arr[i].line.endsWith(' ' + dir)) arr.splice(i, 1); }
  const at = arr.findIndex(x => !x.kids && (x.line === line || (n && n < 99 && starts(x.line, k)))); if (at >= 0) arr[at] = { line }; else arr.push({ line }); }
function unset(arr, key) { let hit = false; const ex = arr.findIndex(x => x.line === key); if (ex >= 0) { arr.splice(ex, 1); return true; }
  for (let i = arr.length; i--;) if (starts(arr[i].line, key)) { arr.splice(i, 1); hit = true; } return hit; }
function section(d, header) { let s = d.cfg.find(c => c.line === header); if (!s) { s = { line: header, kids: [] }; d.cfg.push(s); } s.kids = s.kids || []; return s; }
const isPhys = (d, n) => S.MODELS[d.kind].ports.includes(n);

function ifRange(d, text) { const out = []; let pre = '';
  for (const part of text.replace(/\s*-\s*/g, '-').split(/\s*,\s*/)) { const m = /^([a-z-]*[a-z])?\s*((?:\d+\/)*)(\d+)(?:-(?:[a-z]*[\d/]*\/)?(\d+))?$/i.exec(part); if (!m) return null;
    if (m[1]) pre = m[1]; for (let i = +m[3]; i <= +(m[4] || m[3]); i++) { const n = parseIf(pre + m[2] + i); if (!n) return null; if (isPhys(d, n) || /^(Vlan|Port|Loop)/.test(n)) out.push(n); else return null; } }
  return out.length ? out : null; }

function normAce(txt) { return txt.replace(/\s+/g, ' ').trim().replace(/^(p[a-z]*)\b/i, 'permit').replace(/^(d[a-z]*)\b/i, 'deny')
  .replace(/\beq 53\b/g, 'eq domain').replace(/\beq 80\b/g, 'eq www').replace(/\beq 67\b/g, 'eq bootps').replace(/\beq 68\b/g, 'eq bootpc').replace(/\beq 23\b/g, 'eq telnet').replace(/\beq (http)\b/g, 'eq www').replace(/\beq dns\b/g, 'eq domain').replace(/ 0\.0\.0\.0 255\.255\.255\.255/g, ' any'); }

const NOEFFECT = /^(duplex|speed|snmp-server|errdisable|ip name-server|logging (buffered|trap)|login block-for|ip ssh (time-out|authentication))\b/;
// RSA keys: SSH does not work without one. The modulus is asked for when it is not given.
function crypto(net, d, ses, line, no, loading) {
  const drop = () => { for (let i = d.cfg.length; i--;) if (/^crypto key/.test(d.cfg[i].line)) d.cfg.splice(i, 1); };
  if (/zeroize/.test(line) || no) { drop(); return ''; }
  const t = S.typed(d), host = t.hostname || d.name, m = /modulus (\d+)/.exec(line);
  if (!loading) { if (/^(router|switch)$/i.test(host)) return '% Please define a hostname other than ' + host + '.'; if (!t.domain) return '% Please define a domain-name first.'; }
  if (!m) { const text = 'How many bits in the modulus [1024]: '; ses.ask = { text, fn: v => { const r = exec(net, ses, 'crypto key generate rsa modulus ' + (v || 1024)); return Object.assign(r, { out: r.out.replace(/^The name for the keys.*\n+/, '') }); } };
    ses.note = `The name for the keys will be: ${host}.${t.domain}\nChoose the size of the key modulus in the range of 512 to 4096 for your\n  General Purpose Keys. Choosing a key modulus greater than 512 may take\n  a few minutes.\n`; return ''; }
  if (+m[1] < 512 || +m[1] > 4096) return '% A decimal number between 512 and 4096.';
  drop(); d.cfg.push({ line }); if (loading) return '';
  ses.note = `${ses.note || `The name for the keys will be: ${host}.${t.domain}`}\n\n% The key modulus size is ${m[1]} bits\n% Generating ${m[1]} bit RSA keys, keys will be non-exportable...\n[OK]`; if (net.log && +m[1] >= 768) net.log(d, `%SSH-5-ENABLED: SSH ${t.sshVer === 2 ? '2.0' : '1.99'} has been enabled`); return ''; }

// one configuration line inside ses.mode; returns error text or ''
function conf(net, d, ses, raw, loading) {
  let toks = tokenize(raw); if (!toks.length || raw.trim()[0] === '!') return '';
  let no = false; if (toks[0].toLowerCase() === 'no' && toks[1]) { no = true; toks = toks.slice(1); }
  let mode = ses.mode, m = match(mode, toks, no);
  if (mode === 'acl' && !loading && no && /^\d+$/.test(toks[0] || '') && toks.length === 1) { const k = ses.kids[0], x = numbered(k).find(a => a.seq === +toks[0]); if (!x) return '% Entry not found'; k.splice(k.indexOf(x.node), 1); return ''; }
  if (m.err && mode !== 'conf') { const g = match('conf', toks, no); if (!g.err) { mode = 'conf'; ses.mode = 'conf'; m = g; } }
  if (m.err) { if (loading) return 'raw'; return m.err === 'incomplete' ? '% Incomplete command.' : m.err === 'ambiguous' ? `% Ambiguous command:  "${raw.trim()}"` : caret(raw, toks, m.pos + (no ? 1 : 0), ses); }
  const w = m.words, line = w.join(' ').replace(/^(username \S+)(?: pr\w* (\d+))? (s|p)(?!r)\w* (?=\S)/, (x, a, p, t) => `${a}${p ? ' privilege ' + p : ''} ${t === 's' ? 'secret' : 'password'} `);
  if (mode === 'conf') {
    if (w[0] === 'interface') {
      const names = w[1] === 'range' ? ifRange(d, w.slice(2).join(' ')) : [w[1]]; if (!names) return '% Invalid interface range';
      for (const n of names) { const base = n.split('.')[0], virt = /^(Vlan|Port-channel|Loopback)/.test(n);
        if (!(isPhys(d, base) && (base === n || d.kind === 'router')) && !(virt && (d.kind !== 'router' || /^Loop/.test(n)))) return '% Invalid interface: this device has no ' + n;
        if (no) { if (isPhys(d, n)) return '% Removal of physical interfaces is not permitted'; unset(d.cfg, 'interface ' + n); } else section(d, 'interface ' + n); }
      if (!no) { ses.mode = 'if'; ses.ifs = names; ses.kids = names.map(n => section(d, 'interface ' + n).kids); } return ''; }
    if (w[0] === 'vlan') { if (!isSw(d)) return '% VLANs are configured on switches'; for (const v of parseList(w[1])) { if (no) unset(d.cfg, 'vlan ' + v); else section(d, 'vlan ' + v); } if (!no) { ses.mode = 'vlan'; ses.kids = [...parseList(w[1])].map(v => section(d, 'vlan ' + v).kids); } return ''; }
    const sec = [['router ospf', 'router', 3], ['ip access-list', 'acl', 4], ['ip dhcp pool', 'dhcp', 4], ['line', 'line', 9]].find(([p]) => starts(line, p));
    if (sec) { if (sec[1] === 'router' && d.kind === 'l2') return '% This switch does not support OSPF'; const h = line; if (no) { unset(d.cfg, h); return ''; } ses.mode = sec[1]; ses.kids = [section(d, h).kids]; ses.std = / standard /.test(h); return ''; }
    if (line === 'ip routing' && d.kind === 'l2') return '% This switch cannot route';
    if (w[0] === 'access-list') { // numbered lists: same thing as a named list, older way of typing it
      const n = +w[1], ext = (n >= 100 && n <= 199) || (n >= 2000 && n <= 2699), std = (n >= 1 && n <= 99) || (n >= 1300 && n <= 1999); if (!ext && !std) return '% Invalid access list number';
      const h = `ip access-list ${ext ? 'extended' : 'standard'} ${n}`; if (no) { unset(d.cfg, h); return ''; } return conf(net, d, { mode: 'acl', kids: [section(d, h).kids], std }, w.slice(2).join(' '), loading); }
    if (w[0] === 'crypto') return crypto(net, d, ses, line, no, loading);
    if (w[0] === 'username' && !no && !/^username \S+( privilege \d+)?( (secret|password) .+)?$/.test(line)) return '% Invalid input: use  username NAME privilege 15 secret PASSWORD';
    if (/^ip ssh version/.test(line) && !no && !loading && !S.typed(d).sshKey) ses.note = 'Please create RSA keys (of at least 768 bits size) to enable SSH v2.';
    let l = line.replace(/^(spanning-tree vlan \S+) root primary$/, '$1 priority 24576').replace(/^(spanning-tree vlan \S+) root secondary$/, '$1 priority 28672');
    const sp = /^spanning-tree vlan (\S+)(?: priority (\d+))?/.exec(l);
    if (sp) { if (!no && +sp[2] % 4096) return '% Bridge Priority must be in increments of 4096.'; const vs = parseList(sp[1]);
      for (let i = d.cfg.length; i--;) { const o = /^spanning-tree vlan (\S+) priority (\d+)/.exec(d.cfg[i].line); if (!o) continue; const left = new Set([...parseList(o[1])].filter(v => !vs.has(v))); if (!left.size) d.cfg.splice(i, 1); else d.cfg[i] = { line: `spanning-tree vlan ${fmtList(left)} priority ${o[2]}` }; }
      if (!no) d.cfg.push({ line: `spanning-tree vlan ${fmtList(vs)} priority ${sp[2]}` }); return ''; }
    if (/^ip route /.test(l) && !no && mask2len(ip2n(w[3])) < 0) return '% Inconsistent address and mask';
    if (!loading && !no && NOEFFECT.test(l)) ses.note = '(Saved in the configuration. This simulator does not act on it.)';
    if (l === 'cdp run') { unset(d.cfg, 'no cdp run'); if (no) d.cfg.push({ line: 'no cdp run' }); return ''; }
    if (no) { if (!unset(d.cfg, l) && !loading) return /^ip (domain-lookup)/.test(l) ? '' : '% No matching configuration to remove'; } else setLine(d.cfg, l);
    return '';
  }
  for (let i = 0; i < ses.kids.length; i++) {
    const k = ses.kids[i], ifn = ses.ifs && ses.ifs[i]; let l = line;
    if (mode === 'if') {
      const phys = isPhys(d, ifn), sw = isSw(d) && (phys || /^Port/.test(ifn));
      if (w[0] === 'switchport' && !sw) return '% Command rejected: not a switching interface';
      if (l === 'shutdown') { if (no) { unset(k, 'shutdown'); } else { setLine(k, 'shutdown'); if (d.rt.err[ifn]) { delete d.rt.err[ifn]; delete d.rt.viol[ifn + 'm']; } } continue; }
      if (l === 'cdp enable') { unset(k, 'no cdp enable'); if (no) k.push({ line: 'no cdp enable' }); continue; }
      if (/^duplex /.test(l) && !no && !/^(auto|full|half)$/.test(w[1])) return '% Invalid input: use auto, full or half'; if (/^speed /.test(l) && !no && !/^(auto|10|100|1000)$/.test(w[1])) return '% Invalid input: use auto, 10, 100 or 1000';
      if (!loading && !no && NOEFFECT.test(l)) ses.note = '(Saved in the configuration. This simulator does not act on it.)';
      if (l === 'switchport') { if (d.kind === 'l2' && no) return '% This switch only has Layer 2 ports'; unset(k, 'no switchport'); if (no) k.push({ line: 'no switchport' }); else unset(k, 'ip address'); continue; }
      if (starts(l, 'ip address') && !no) { if (sw && !k.some(x => x.line === 'no switchport')) return '% IP addresses may not be configured on L2 links.'; const mk = mask2len(ip2n(w[3])), a = ip2n(w[2]); if (mk < 0) return '% Bad mask';
        if (mk < 31 && (and(a, inv(ip2n(w[3]))) === 0 || and(a, inv(ip2n(w[3]))) === inv(ip2n(w[3])))) return `% Bad mask /${mk} for address ${w[2]}`;
        if (ifn.includes('.') && !k.some(x => x.line.startsWith('encapsulation'))) return '% Configuring IP routing on a LAN subinterface is only allowed if that subinterface is already configured as part of an IEEE 802.1Q VLAN.';
        const t = S.typed(d); for (const f of Object.values(t.ifs)) if (!loading && f.name !== ifn && f.ip !== undefined && (and(f.ip, f.mask) === and(a, f.mask) || and(a, ip2n(w[3])) === and(f.ip, ip2n(w[3])))) return `% ${n2ip(and(a, ip2n(w[3])))} overlaps with ${f.name}`; }
      const al = /^switchport trunk allowed vlan (add|remove) (\S+)/.exec(l);
      if (al) { const cur = k.find(x => x.line.startsWith('switchport trunk allowed vlan')), c = cur && cur.line.split(' ')[4]; const set = !cur || c === 'all' ? parseList('1-4094') : c === 'none' ? new Set() : parseList(c); for (const v of parseList(al[2])) al[1] === 'add' ? set.add(v) : set.delete(v); l = 'switchport trunk allowed vlan ' + (set.size === 4094 ? 'all' : fmtList(set) || 'none'); }
      if (starts(l, 'switchport port-security mac-address sticky') && w.length === 5) { const list = d.rt.mac[ifn] = d.rt.mac[ifn] || []; if (no) d.rt.mac[ifn] = list.filter(x => x !== w[4]); else if (!list.includes(w[4])) list.push(w[4]); continue; }
      const av = /^switchport access vlan (\d+)/.exec(l); if (av && !no && !loading && !S.typed(d).vlans[av[1]]) { section(d, 'vlan ' + av[1]).kids.push({ line: 'name VLAN' + av[1].padStart(4, '0') }); ses.note = `% Access VLAN does not exist. Creating vlan ${av[1]}`; }
      const cg = /^channel-group (\d+)/.exec(l); if (cg && !no && !d.cfg.some(c => c.line === 'interface Port-channel' + cg[1])) section(d, 'interface Port-channel' + cg[1]).kids.push(...k.filter(x => /^switchport/.test(x.line)).map(x => ({ line: x.line })));
      if (/^Port/.test(ifn) && !loading && /^switchport/.test(l)) for (const c of d.cfg) if (c.kids && c.kids.some(x => starts(x.line, 'channel-group ' + ifn.slice(12)))) no ? unset(c.kids, l) : setLine(c.kids, l); // members inherit
    }
    if (mode === 'line' && /^login/.test(l)) { for (let j = k.length; j--;) if (/^(no )?login( local)?$/.test(k[j].line)) k.splice(j, 1); k.push({ line: no ? 'no login' : l }); continue; }
    if (mode === 'router' && starts(l, 'passive-interface') && w[1] !== 'default') { const def = k.some(x => x.line === 'passive-interface default'); unset(k, l); unset(k, 'no ' + l); if (no && def) k.push({ line: 'no ' + l }); if (!no && !def) k.push({ line: l }); continue; }
    if (mode === 'router' && l === 'passive-interface default') { for (let j = k.length; j--;) if (/passive-interface/.test(k[j].line)) k.splice(j, 1); if (!no) k.push({ line: l }); continue; }
    if (mode === 'acl' && w[0] !== 'remark') { let sq = null; if (/^\d+$/.test(w[0])) { sq = +w[0]; l = w.slice(1).join(' '); } l = normAce(l); const e = S.parseAce(l); if (!e || (ses.std && e.ext)) return '% Invalid input: check the access list entry';
      if (no) { if (!unset(k, l)) return '% Entry not found'; continue; } if (k.some(x => x.line === l)) return '% Duplicate entry'; if (sq !== null) { const nx = numbered(k); if (nx.some(a => a.seq === sq)) return '% Duplicate sequence number'; } const node = { line: l }; if (sq !== null) node.seq = sq; insertAce(k, node); continue; }
    if (no) unset(k, l); else setLine(k, l);
  }
  return '';
}
function numbered(k) { let s = 0; return k.filter(x => !x.line.startsWith('remark')).map(node => { s = node.seq || (Math.floor(s / 10) + 1) * 10; return { seq: s, node }; }); }
function insertAce(k, node) { if (node.seq) { const list = numbered(k); list.forEach(a => { a.node.seq = a.seq; }); const nx = list.find(a => a.seq > node.seq); if (nx) k.splice(k.indexOf(nx.node), 0, node); else k.push(node); } else k.push(node); }
function caret(raw, toks, pos, ses) { let at = 0; const parts = raw.trim().split(/\s+/); for (let i = 0; i < Math.min(pos, parts.length); i++) at = raw.indexOf(parts[i], at) + parts[i].length; while (raw[at] === ' ') at++; return ' '.repeat((ses.prompt || '').length + at) + "^\n% Invalid input detected at '^' marker."; }

function load(net, d, text) { // feed a saved config file through the same parser
  const ses = { mode: 'conf' }; let ban = null, parent = null;
  for (const raw of text.split(/\r?\n/)) {
    if (ban) { ban.line += '\n' + raw; if (raw.includes('^C')) ban = null; continue; }
    if (!raw.trim() || raw[0] === '!' || raw.trim() === 'end') continue;
    if (raw.startsWith('banner motd')) { ban = { line: raw }; d.cfg.push(ban); continue; }
    if (raw[0] !== ' ') { ses.mode = 'conf'; parent = null; }
    if (raw[0] === ' ' && parent) { parent.kids.push({ line: raw.trim() }); continue; }
    const e = conf(net, d, ses, raw, true);
    if (e === 'raw') { const line = raw.trim(); if (raw[0] === ' ') ses.kids.forEach(k => k.push({ line })); else { parent = { line, kids: [] }; d.cfg.push(parent); } }
    else if (e) throw new Error(`${d.name}: ${raw}: ${e}`);
  }
  d.startup = JSON.stringify(d.cfg);
}

// ---------- show commands ----------
const scramble = (s, n) => { let a = 7, o = ''; for (let i = 0; i < n; i++) { a = (a * 31 + s.charCodeAt(i % s.length) * (i + 3)) >>> 0; o += './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'[(a >>> 5) % 64]; } return o; };
function hide(d, line) { const m = /^(enable secret|username \S+(?: privilege \d+)? secret) (?!\d )(.+)$/.exec(line); return m ? `${m[1]} ${d.kind === 'l2' ? '5 $1$' + scramble(m[2], 4) + '$' + scramble(m[2] + 'x', 22) : '9 $9$' + scramble(m[2], 14) + '$' + scramble(m[2] + 'x', 43)}` : line; }
function runCfg(d, only) {
  const o = [], vis = c => { if (/^crypto key/.test(c.line)) return; o.push(hide(d, c.line)); if (c.line.startsWith('interface ')) { const n = c.line.slice(10); (c.kids || []).forEach(k => o.push(' ' + k.line)); const f = (c.kids || []).some(k => k.line === 'switchport port-security mac-address sticky'); if (f) (d.rt.mac[n] || []).forEach(m => o.push(' switchport port-security mac-address sticky ' + m)); } else (c.kids || []).forEach(k => o.push(' ' + k.line)); if (c.kids && c.kids.length || c.line.startsWith('interface')) o.push('!'); };
  if (only) { const c = d.cfg.find(c => c.line === 'interface ' + only); if (c) vis(c); return ['Building configuration...', '', ...o, 'end'].join('\n'); }
  const rank = l => /^hostname/.test(l) ? 0 : /^ip dhcp/.test(l) ? 2 : /^(vlan|spanning)/.test(l) ? 3 : /^interface/.test(l) ? 4 : /^router/.test(l) ? 5 : /^(ip route|ip default|ip nat)/.test(l) ? 6 : /^ip access-list/.test(l) ? 7 : /^(logging|ntp)/.test(l) ? 8 : /^banner/.test(l) ? 9 : /^line/.test(l) ? 10 : 1;
  d.cfg.map((c, i) => [rank(c.line), c.line.startsWith('interface') ? 0 : i, c]).sort((a, b) => a[0] - b[0] || (a[0] === 4 ? ifSort(a[2].line.slice(10), b[2].line.slice(10)) : a[1] - b[1])).forEach(x => vis(x[2]));
  return ['Building configuration...', '', 'Current configuration:', '!', ...o, 'end'].join('\n');
}
const clock = m => { const t = 8 * 60 + m; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const vl4 = v => 'VLAN' + String(v).padStart(4, '0');
function ifState(net, d, n) { const f = net.S.t[d.name].ifs[n]; if (d.rt.err[n]) return ['down', 'down (err-disabled)']; if (f.shut) return ['administratively down', 'down']; return net.S.ifUp(d.name, n) || (/^Port/.test(n) && net.S.lports[d.name][n] && net.S.lports[d.name][n].up) ? ['up', 'up'] : /^Vlan/.test(n) ? ['up', 'down'] : ['down', 'down']; }

const cdpOk = (net, l) => { const [n, i] = l.peer, t = net.S.t[n]; if (!t || !t.cdp || (t.ifs[i] && t.ifs[i].noCdp)) return false; const me = net.S.link[n + '|' + i].peer, m = net.S.t[me[0]]; return !(m && m.ifs[me[1]] && m.ifs[me[1]].noCdp); };
const vmac = (g, v2) => v2 ? '0000.0c9f.f' + g.toString(16).padStart(3, '0') : '0000.0c07.ac' + g.toString(16).padStart(2, '0');
const isV2 = (d, ifn) => (S.kidsOf(d, 'interface ' + ifn) || []).some(k => k.line === 'standby version 2');

// the less common show commands; returns null when it is not one of them
function more(net, d, w, c) {
  const st = net.S, n = d.name, t = st.t[n], out = [], P = (...a) => out.push(...a), end = () => out.join('\n'), sw = isSw(d), model = S.MODELS[d.kind];
  const ifs = Object.values(t.ifs).sort((a, b) => ifSort(a.name, b.name)), phys = ifs.filter(f => /^(Fast|Gig|Ten)/.test(f.name) && !f.name.includes('.'));
  const near = () => Object.entries(st.link).filter(([k, l]) => k.startsWith(n + '|') && l.up && !isHost(net.devs[l.peer[0]])).map(([k, l]) => ({ my: k.split('|')[1], l, p: net.devs[l.peer[0]], port: l.peer[1] }));
  const only = '% This router has no switching information to show';
  const ipOf = x => { const f = Object.values(st.t[x.name].ifs).find(f => f.ip !== undefined && /^Loop/.test(f.name)) || Object.values(st.t[x.name].ifs).find(f => f.ip !== undefined); return f ? n2ip(f.ip) : ''; };
  switch (c) {
    case 'ip ospf': { const o = t.ospf; if (!o) return ''; const areas = {}; for (const [i, x] of Object.entries(st.oIf[n] || {})) (areas[x.area] = areas[x.area] || []).push(i);
      P(` Routing Process "ospf ${o.pid}" with ID ${o.rid === undefined ? '0.0.0.0' : n2ip(o.rid)}`, ` Reference bandwidth unit is ${o.ref} mbps`); if (o.dflt) P(' It is an autonomous system boundary router', ' Originate Default Route'); for (const a in areas) P(`    Area ${+a ? a : 'BACKBONE(0)'}`, `        Number of interfaces in this area is ${areas[a].length}`); return end(); }
    case 'standby': { for (const h of Object.values(st.hsrp)) { if (h.dev !== n) continue; const v2 = isV2(d, h.if), f = x => !x ? 'unknown' : x.dev === n ? 'local' : `${n2ip(x.f.ip)}, priority ${x.g.prio}`;
      P(`${h.if} - Group ${h.g.g}${v2 ? ' (version 2)' : ''}`, `  State is ${h.state}`, `  Virtual IP address is ${n2ip(h.g.ip)}`, `  Active virtual MAC address is ${h.active ? vmac(h.g.g, v2) : 'unknown'}`, '  Hello time 3 sec, hold time 10 sec', `  Preemption ${h.g.preempt ? 'enabled' : 'disabled'}`, `  Active router is ${f(h.active)}`, `  Standby router is ${f(h.standby)}`, `  Priority ${h.g.prio} (${h.g.prio === 100 ? 'default 100' : 'configured ' + h.g.prio})`); } return end(); }
    case 'ip dhcp server statistics': { const L = st.leases.filter(l => l.srv === n).length; return [`Address pools        ${t.pools.length}`, `Automatic bindings   ${L}`, 'Manual bindings      0', 'Expired bindings     0', '', 'Message              Received', `DHCPDISCOVER         ${L}`, `DHCPREQUEST          ${L}`, '', 'Message              Sent', `DHCPOFFER            ${L}`, `DHCPACK              ${L}`].join('\n'); }
    case 'ip dhcp conflict': return 'IP address        Detection method   Detection time          VRF';
    case 'ip dhcp snooping': { if (!sw) return only; P(`Switch DHCP snooping is ${t.snoop.on ? 'enabled' : 'disabled'}`, 'DHCP snooping is configured on following VLANs:', fmtList(t.snoop.vlans) || 'none', '', 'Interface                  Trusted    Rate limit (pps)', '-----------------------    -------    ----------------'); for (const f of ifs) if (f.trust || f.rate) P(pad(f.name, 27) + pad(f.trust ? 'yes' : 'no', 11) + (f.rate || 'unlimited')); return end(); }
    case 'ip dhcp snooping binding': { if (!sw) return only; P('MacAddress          IpAddress        Lease(sec)  Type           VLAN  Interface', '------------------  ---------------  ----------  -------------  ----  --------------------'); let k = 0; if (t.snoop.on) for (const l of st.leases) { const k2 = st.link[l.host + '|eth0']; if (!k2 || k2.peer[0] !== n) continue; const f = t.ifs[k2.peer[1]]; if (!t.snoop.vlans.has(f.avlan) || f.trust) continue; k++; P(pad(l.mac.replace(/\./g, '').match(/../g).join(':').toUpperCase(), 20) + pad(n2ip(l.ip), 17) + pad(86400, 12) + pad('dhcp-snooping', 15) + pad(f.avlan, 6) + f.name); } P('Total number of bindings: ' + k); return end(); }
    case 'ip ssh': case 'ssh': if (w[1] === 'ssh') return '%No SSHv2 server connections running.\n%No SSHv1 server connections running.'; return t.sshKey ? `SSH Enabled - version ${t.sshVer === 2 ? '2.0' : t.sshVer === 1 ? '1.5' : '1.99'}\nAuthentication timeout: 120 secs; Authentication retries: 3` : `SSH Disabled - version ${t.sshVer === 2 ? '2.0' : '1.99'}\n%Please create RSA keys to enable SSH (and of atleast 768 bits for SSH v2).\nAuthentication timeout: 120 secs; Authentication retries: 3`;
    case 'crypto key mypubkey rsa': return t.sshKey ? `% Key pair was generated\nKey name: ${t.hostname || n}.${t.domain || ''}\nKey type: RSA KEYS\n Storage Device: not specified\n Usage: General Purpose Key\n Key is not exportable.\n (${t.sshKey} bits; the key data is not shown in this simulator)` : '';
    case 'users': return '    Line       User       Host(s)              Idle       Location\n*  0 con 0                idle                 00:00:00';
    case 'debugging': { const x = Object.keys(d.rt.debug || {}); return x.map(k => DEBUG[k]).join('\n'); }
    case 'inventory': return `NAME: "${sw ? '1' : 'Chassis'}", DESCR: "${model.model}"\nPID: ${model.model}, VID: V01, SN: SIM${d.mac.replace(/\./g, '').slice(-8).toUpperCase()}`;
    case 'environment': return sw ? 'SYSTEM FAN is OK\nSYSTEM TEMPERATURE is OK\nPOWER SUPPLY is OK' : 'Number of Critical alarms:  0\nNumber of Major alarms:     0\nNumber of Minor alarms:     0';
    case 'processes cpu': return 'CPU utilization for five seconds: 3%/0%; one minute: 4%; five minutes: 4%';
    case 'flash': return `Directory of flash:/\n\n    1  -rw-   simulated-image.bin\n\n(${model.model}: this simulator does not hold real files)`;
    case 'tech-support': return ['version', 'running-config', 'interfaces', 'logging'].map(x => `------------------ show ${x} ------------------\n\n${show(net, d, ['show', ...x.split(' ')])}\n`).join('\n');
    case 'interfaces counters errors': if (!sw) return only; return ['Port        Align-Err    FCS-Err   Xmit-Err    Rcv-Err  UnderSize  OutDiscards', ...phys.map(f => pad(short(f.name), 12) + [9, 11, 11, 11, 11, 13].map(x => lpad(0, x)).join(''))].join('\n');
    case 'interfaces status err-disabled': { if (!sw) return only; const b = phys.filter(f => d.rt.err[f.name]); return b.length ? ['Port      Name               Status       Reason               Err-disabled Vlans', ...b.map(f => pad(short(f.name), 10) + pad(f.desc.slice(0, 18), 19) + pad('err-disabled', 13) + d.rt.err[f.name])].join('\n') : ''; }
    case 'spanning-tree root': { if (!sw) return only; P('                                        Root    Hello Max Fwd', 'Vlan                   Root ID          Cost    Time  Age Dly  Root Port', '---------------- -------------------- --------- ----- --- ---  ------------'); for (const v of Object.keys(t.vlans).map(Number)) { const s = st.stpOf(v), r = s.root[n]; if (!r || !Object.keys(s.ports).some(k => k.startsWith(n + '|'))) continue; P(pad(vl4(v), 17) + pad(lpad(st.prio(r, v), 5) + ' ' + net.devs[r].mac, 21) + lpad(r === n ? 0 : s.dist[n], 9) + '    2   20  15  ' + (s.rp[n] ? short(s.rp[n].port) : '')); } return end(); }
    case 'spanning-tree summary': { if (!sw) return only; P('Switch is in rapid-pvst mode', 'Root bridge for: ' + (Object.keys(t.vlans).map(Number).filter(v => st.stpOf(v).root[n] === n && Object.keys(st.stpOf(v).ports).some(k => k.startsWith(n + '|'))).map(vl4).join(', ') || 'none'), '', 'Name                   Blocking Listening Learning Forwarding STP Active', '---------------------- -------- --------- -------- ---------- ----------'); for (const v of Object.keys(t.vlans).map(Number)) { const p = Object.entries(st.stpOf(v).ports).filter(([k]) => k.startsWith(n + '|')).map(x => x[1]); if (!p.length) continue; const f = p.filter(x => x.state === 'FWD').length; P(pad(vl4(v), 23) + lpad(p.length - f, 8) + lpad(0, 10) + lpad(0, 9) + lpad(f, 11) + lpad(p.length, 11)); } return end(); }
    case 'cdp neighbors detail': if (!t.cdp) return '% CDP is not enabled'; for (const x of near()) if (cdpOk(net, x.l)) P('-------------------------', 'Device ID: ' + x.p.name, 'Entry address(es): ', '  IP address: ' + ipOf(x.p), `Platform: cisco ${S.MODELS[x.p.kind].model},  Capabilities: ${x.p.kind === 'router' ? 'Router' : x.p.kind === 'l3' ? 'Router Switch IGMP' : 'Switch IGMP'}`, `Interface: ${x.my},  Port ID (outgoing port): ${x.port}`, 'Holdtime : 150 sec', ''); return end();
    case 'lldp neighbors': if (!t.lldp) return '% LLDP is not enabled'; P('Capability codes:', '    (R) Router, (B) Bridge', '', 'Device ID           Local Intf     Hold-time  Capability      Port ID'); for (const x of near()) if (st.t[x.p.name].lldp) P(pad(x.p.name, 20) + pad(short(x.my), 15) + pad(120, 11) + pad(x.p.kind === 'router' ? 'R' : x.p.kind === 'l3' ? 'B,R' : 'B', 16) + short(x.port)); return end();
  }
  if (/^ip interface\b/.test(c) && c !== 'ip interface brief') { const one = w[3] ? [t.ifs[w[3]]] : ifs; if (!one[0]) return '% Invalid interface';
    for (const f of one) { const s = ifState(net, d, f.name); P(`${f.name} is ${s[0]}, line protocol is ${s[1]}`); if (f.ip === undefined) { P('  Internet protocol processing disabled'); continue; } P(`  Internet address is ${n2ip(f.ip)}/${mask2len(f.mask)}`, '  Broadcast address is 255.255.255.255', '  MTU is 1500 bytes', f.helpers.length ? `  Helper address${f.helpers.length > 1 ? 'es are' : ' is'} ${f.helpers.map(n2ip).join(', ')}` : '  Helper address is not set', `  Outgoing access list is ${f.aclout || 'not set'}`, `  Inbound  access list is ${f.aclin || 'not set'}`); } return end(); }
  if (/^ip ospf interface\b/.test(c) && c !== 'ip ospf interface brief') { const o = st.oIf[n] || {}; for (const [i, x] of Object.entries(o)) { if (w[4] && i !== w[4]) continue; const lo = /^Loop/.test(i), h = x.f.hello || 10, a = st.adj[n].filter(y => y.if === i);
      P(`${i} is up, line protocol is up`, `  Internet Address ${n2ip(x.f.ip)}/${mask2len(x.f.mask)}, Area ${x.area}`, `  Process ID ${t.ospf.pid}, Router ID ${n2ip(t.ospf.rid)}, Network Type ${lo ? 'LOOPBACK' : 'BROADCAST'}, Cost: ${lo ? 1 : x.cost}`); if (!lo) P(`  Timer intervals configured, Hello ${h}, Dead ${h * 4}, Wait ${h * 4}, Retransmit 5`, x.passive ? '    No Hellos (Passive interface)' : '    Hello due in 00:00:03', `  Neighbor Count is ${a.length}, Adjacent neighbor count is ${a.length}`); } return end() || (w[4] ? `%OSPF: OSPF not enabled on ${w[4]}` : ''); }
  if (c.startsWith('spanning-tree interface')) { if (!sw) return only; const f = t.ifs[w[3]]; if (!f) return '% Invalid interface'; const id = f.ch ? 'Port-channel' + f.ch.g : f.name; P('Vlan                Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- --------------------------------'); for (const v of Object.keys(t.vlans).map(Number)) { const p = st.stpOf(v).ports[n + '|' + id]; if (p) P(pad(vl4(v), 20) + pad(p.role, 5) + pad(p.state, 4) + pad(p.cost, 10) + pad('128.1', 9) + 'P2p ' + (p.p.f.portfast ? 'Edge ' : '') + (p.note || '')); } return out.length > 2 ? end() : `no spanning tree info available for ${w[3]}`; }
  return null;
}

function show(net, d, w) {
  const st = net.S, t = st.t[d.name], n = d.name, c = w.slice(1).join(' '), ifs = Object.values(t.ifs).sort((a, b) => ifSort(a.name, b.name)), out = []; const P = (...a) => out.push(...a);
  const swOnly = () => isSw(d) ? '' : '% This router has no switching information to show';
  if (c === 'running-config') return runCfg(d);
  if (c.startsWith('running-config interface')) return t.ifs[w[3]] ? runCfg(d, w[3]) : '% Invalid interface';
  if (c === 'startup-config') return runCfg({ cfg: JSON.parse(d.startup), rt: { mac: {} } });
  if (c === 'ip interface brief') { P('Interface              IP-Address      OK? Method Status                Protocol'); for (const f of ifs) { const s = ifState(net, d, f.name); P(pad(f.name, 23) + pad(f.ip === undefined ? 'unassigned' : n2ip(f.ip), 16) + 'YES ' + pad(f.ip === undefined ? 'unset' : 'manual', 7) + pad(s[0], 22) + s[1]); } return out.join('\n'); }
  if (c === 'interfaces description') { P('Interface                      Status         Protocol Description'); for (const f of ifs) { const s = ifState(net, d, f.name); P(pad(short(f.name), 31) + pad(s[0].replace('istratively', ''), 15) + pad(s[1].split(' ')[0], 9) + f.desc); } return out.join('\n'); }
  if (c === 'interfaces status') { if (!isSw(d)) return swOnly(); P('Port      Name               Status       Vlan       Duplex  Speed Type'); for (const f of ifs) { if (/^(Vlan|Loop)/.test(f.name)) continue; const l = st.link[n + '|' + f.name], p = st.lports[n][f.name] || (f.ch && st.lports[n]['Port-channel' + f.ch.g]), s = d.rt.err[f.name] ? 'err-disabled' : f.shut ? 'disabled' : (l && l.up) || (p && p.up) ? 'connected' : 'notconnect'; P(pad(short(f.name), 10) + pad(f.desc.slice(0, 18), 19) + pad(s, 13) + pad(!f.sw ? 'routed' : (p ? p.trunk : f.mode === 'trunk') ? 'trunk' : f.avlan, 11) + (s === 'connected' ? (/^Fast/.test(f.name) ? 'a-full  a-100  ' : 'a-full  a-1000 ') : 'auto    auto   ') + (/^Fast/.test(f.name) ? '10/100BaseTX' : '10/100/1000BaseTX')); } return out.join('\n'); }
  if (c === 'interfaces trunk') { if (!isSw(d)) return swOnly(); const tr = Object.values(st.lports[n]).filter(p => p.trunk && p.up); if (!tr.length) return '(no trunks are up)'; const li = p => p.f.allowed ? fmtList(p.f.allowed) || 'none' : '1-4094', act = p => Object.keys(t.vlans).map(Number).filter(v => st.carries(p, v));
    P('Port        Mode         Encapsulation  Status        Native vlan', ...tr.map(p => pad(short(p.id), 12) + pad(p.f.mode === 'trunk' ? 'on' : 'auto', 13) + '802.1q         ' + 'trunking      ' + p.f.native), '', 'Port        Vlans allowed on trunk', ...tr.map(p => pad(short(p.id), 12) + li(p)), '', 'Port        Vlans allowed and active in management domain', ...tr.map(p => pad(short(p.id), 12) + (fmtList(new Set(act(p))) || 'none')), '', 'Port        Vlans in spanning tree forwarding state and not pruned', ...tr.map(p => pad(short(p.id), 12) + (fmtList(new Set(act(p).filter(v => (st.stpOf(v).ports[n + '|' + p.id] || {}).state === 'FWD'))) || 'none'))); return out.join('\n'); }
  const extra = more(net, d, w, c); if (extra !== null) return extra;
  if (w[1] === 'interfaces') { const one = w[2] ? [t.ifs[w[2]]] : ifs; if (!one[0]) return '% Invalid interface';
    if (w[3]) { const f = one[0], p = st.lports[n] && st.lports[n][f.name]; if (!isSw(d)) return swOnly(); return [`Name: ${short(f.name)}`, `Switchport: ${f.sw ? 'Enabled' : 'Disabled'}`, `Administrative Mode: ${f.mode === 'access' ? 'static access' : f.mode === 'dynamic' ? 'dynamic auto' : f.mode}`, `Operational Mode: ${!p || !p.up ? 'down' : p.trunk ? 'trunk' : 'static access'}`, `Negotiation of Trunking: ${f.noneg ? 'Off' : 'On'}`, `Access Mode VLAN: ${f.avlan} (${t.vlans[f.avlan] || 'Inactive'})`, `Voice VLAN: ${f.voice ? `${f.voice} (${t.vlans[f.voice] || 'Inactive'})` : 'none'}`, `Trunking Native Mode VLAN: ${f.native} (${t.vlans[f.native] || 'Inactive'})`, `Trunking VLANs Enabled: ${f.allowed ? fmtList(f.allowed) || 'NONE' : 'ALL'}`].join('\n'); }
    for (const f of one) { const s = ifState(net, d, f.name); P(`${f.name} is ${s[0]}, line protocol is ${s[1]}`); if (f.desc) P('  Description: ' + f.desc); if (f.ip !== undefined) P(`  Internet address is ${n2ip(f.ip)}/${mask2len(f.mask)}`); const bw = S.BW(f.name), phys = /^(Fast|Gig|Ten)/.test(f.name) && !f.name.includes('.');
      P(`  MTU 1500 bytes, BW ${bw * 1000} Kbit/sec, DLY ${bw >= 1000 ? 10 : 100} usec,`, '     reliability 255/255, txload 1/255, rxload 1/255', '  Encapsulation ' + (/^Loop/.test(f.name) ? 'LOOPBACK' : f.dot1q ? `802.1Q Virtual LAN, Vlan ID  ${f.dot1q}.` : 'ARPA') + ', loopback not set');
      if (phys) P(s[1] === 'up' ? `  Full-duplex, ${bw}Mb/s, media type is ${bw === 100 ? '10/100BaseTX' : '10/100/1000BaseTX'}` : '  Auto-duplex, Auto-speed', '     0 input errors, 0 CRC, 0 frame, 0 overrun, 0 ignored', '     0 output errors, 0 collisions, 0 interface resets'); } return out.join('\n'); }
  if (c === 'vlan brief' || c === 'vlan') { if (!isSw(d)) return swOnly(); P('VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------'); for (const v of Object.keys(t.vlans).map(Number)) { const ps = ifs.filter(f => f.sw && !/^Port/.test(f.name) && (f.avlan === v || f.voice === v) && !f.ch && !(st.lports[n][f.name] ? st.lports[n][f.name].trunk : f.mode === 'trunk')).map(f => short(f.name)); const rows = []; for (let i = 0; i < Math.max(1, ps.length); i += 4) rows.push(ps.slice(i, i + 4).join(', ')); P(pad(v, 5) + pad(t.vlans[v], 33) + pad('active', 10) + rows[0], ...rows.slice(1).map(r => ' '.repeat(48) + r)); } return out.join('\n'); }
  if (c === 'spanning-tree inconsistentports') { if (!isSw(d)) return swOnly(); P('Name                 Interface              Inconsistency', '-------------------- ---------------------- ------------------'); let k = 0; for (const v of Object.keys(t.vlans).map(Number)) for (const [id, p] of Object.entries(st.stpOf(v).ports)) if (id.startsWith(n + '|') && p.note) { k++; P(pad(vl4(v), 21) + pad(id.split('|')[1], 23) + (p.note === '*ROOT_Inc' ? 'Root Inconsistent' : 'Port VLAN ID Mismatch')); } P('', 'Number of inconsistent ports (segments) in the system : ' + k); return out.join('\n'); }
  if (w[1] === 'spanning-tree') { if (!isSw(d)) return swOnly(); const list = w[3] ? [+w[3]] : Object.keys(t.vlans).map(Number); for (const v of list) { if (!t.vlans[v]) { P(`Spanning tree instance(s) for vlan ${v} does not exist.`); continue; } const s = st.stpOf(v), r = s.root[n], me = Object.entries(s.ports).filter(([k]) => k.startsWith(n + '|')); if (!me.length && !w[3]) continue;
      P('', vl4(v), '  Spanning tree enabled protocol rstp', `  Root ID    Priority    ${st.prio(r, v)}`, `             Address     ${net.devs[r].mac}`); if (r === n) P('             This bridge is the root'); else P(`             Cost        ${s.dist[n]}`, `             Port        ${s.rp[n] ? short(s.rp[n].port) : ''}`);
      P('', `  Bridge ID  Priority    ${st.prio(n, v)}  (priority ${st.prio(n, v) - v} sys-id-ext ${v})`, `             Address     ${d.mac}`, '', 'Interface           Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- --------------------------------'); me.sort((a, b) => ifSort(a[0].split('|')[1], b[0].split('|')[1])).forEach(([k, p], i) => P(pad(short(k.split('|')[1]), 20) + pad(p.role, 5) + pad(p.state, 4) + pad(p.cost, 10) + pad('128.' + (i + 1), 9) + 'P2p ' + (p.p.f.portfast ? 'Edge ' : '') + (p.note || ''))); } return out.join('\n') || 'No spanning tree instance exists.'; }
  if (c === 'etherchannel summary') { if (!isSw(d)) return swOnly(); const b = st.bundle[n]; P('Flags:  D - down        P - bundled in port-channel', '        I - stand-alone s - suspended', '        S - Layer2      U - in use', '', 'Group  Port-channel  Protocol    Ports', '------+-------------+-----------+-----------------------------------------------'); for (const g in b) { const up = (st.lports[n]['Port-channel' + g] || {}).up; P(pad(g, 7) + pad(`Po${g}(S${up ? 'U' : 'D'})`, 14) + pad(b[g][0].f.ch.mode === 'on' ? '-' : 'LACP', 12) + b[g].map(m => short(m.f.name) + (m.good ? '(P)' : m.up ? '(s)' : '(D)')).join('  ')); } return out.join('\n'); }
  if (c.startsWith('mac address-table')) { if (!isSw(d)) return swOnly(); P('          Mac Address Table', '-------------------------------------------', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----'); for (const h of Object.values(net.devs)) if (isHost(h)) { const s = st.segment(h.name, 'eth0'), l = st.link[h.name + '|eth0']; if (!l || !l.up || !isSw(net.devs[l.peer[0]])) continue; const v = st.t[l.peer[0]].ifs[l.peer[1]].avlan; if (l.peer[0] === n) { if (!st.blockedPort[n + '|' + l.peer[1]]) P(pad(lpad(v, 4), 8) + pad(h.mac, 18) + pad(t.ifs[l.peer[1]].psec ? 'STATIC' : 'DYNAMIC', 12) + short(l.peer[1])); continue; }
      const e = s.find(e => e.path.includes(n)); if (e) { const prev = e.path[e.path.indexOf(n) - 1], p = Object.values(st.lports[n]).find(p => p.up && p.peer[0] === prev && (st.stpOf(v).ports[n + '|' + p.id] || {}).state === 'FWD'); if (p) P(pad(lpad(v, 4), 8) + pad(h.mac, 18) + pad('DYNAMIC', 12) + short(p.id)); } }
    const keep = r => { const x = r.trim().split(/\s+/); return w[3] === 'vlan' ? x[0] === w[4] : w[3] === 'address' ? x[1] === w[4].toLowerCase() : w[3] === 'interface' ? x[3] === short(w[4]) : w[3] === 'dynamic' ? x[2] === 'DYNAMIC' : true; }, rows = out.slice(4).filter(keep);
    return [...out.slice(0, 4), ...rows, 'Total Mac Addresses for this criterion: ' + rows.length].join('\n'); }
  if (c === 'port-security') { if (!isSw(d)) return swOnly(); P('Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action', '---------------------------------------------------------------------------'); for (const f of ifs) if (f.psec) P(pad(short(f.name), 13) + pad(f.psec.max, 15) + pad((d.rt.mac[f.name] || []).length, 13) + pad(d.rt.viol[f.name] || 0, 19) + f.psec.viol[0].toUpperCase() + f.psec.viol.slice(1)); return out.join('\n'); }
  if (c.startsWith('port-security interface')) { const f = t.ifs[w[3]]; if (!f) return '% Invalid interface'; const a = d.rt.mac[f.name] || [], er = d.rt.err[f.name]; return [`Port Security              : ${f.psec ? 'Enabled' : 'Disabled'}`, `Port Status                : ${er ? 'Secure-shutdown' : (st.link[n + '|' + f.name] || {}).up ? 'Secure-up' : 'Secure-down'}`, `Violation Mode             : ${f.psec ? f.psec.viol[0].toUpperCase() + f.psec.viol.slice(1) : '-'}`, `Maximum MAC Addresses      : ${f.psec ? f.psec.max : '-'}`, `Total MAC Addresses        : ${a.length}`, `Sticky MAC Addresses       : ${f.psec && f.psec.sticky ? a.length + ' (' + a.join(', ') + ')' : 0}`, `Last Source Address:Vlan   : ${d.rt.viol[f.name + 'm'] || a[0] || '0000.0000.0000'}:${f.avlan}`, `Security Violation Count   : ${d.rt.viol[f.name] || 0}`].join('\n'); }
  if (c.startsWith('ip route')) { const rib = st.rib[n] || []; if (w[3]) { const r = S.lookup(rib, ip2n(w[3])); return r ? `Routing entry for ${n2ip(r.p)}/${r.l}\n  Known via "${r.code[0] === 'O' ? 'ospf ' + t.ospf.pid : r.code === 'S' ? 'static' : 'connected'}", distance ${r.ad}, metric ${r.m}\n  ` + r.nh.map(h => `* ${h.ip ? n2ip(h.ip) + ', ' : 'directly connected, '}via ${h.if}`).join('\n  ') : '% Network not in table'; }
    if (!t.routing) return t.gw ? `Default gateway is ${n2ip(t.gw)}` : 'Default gateway is not set'; const df = rib.find(r => r.l === 0); P('Codes: L - local, C - connected, S - static, O - OSPF, E2 - OSPF external type 2', '       * - candidate default', '', df && df.nh[0].ip ? `Gateway of last resort is ${n2ip(df.nh[0].ip)} to network 0.0.0.0` : 'Gateway of last resort is not set', ''); for (const r of rib) { const code = pad(r.code === 'S' && r.l === 0 ? 'S*' : r.code, 9), net4 = `${n2ip(r.p)}/${r.l}`; if (r.code === 'C') { P(code + net4 + ` is directly connected, ${r.nh[0].if}`); if (r.l < 32) P(pad('L', 9) + n2ip(t.ifs[r.nh[0].if].ip) + `/32 is directly connected, ${r.nh[0].if}`); } else r.nh.forEach((h, i) => P((i ? ' '.repeat(9 + net4.length) : code + net4) + ` [${r.ad}/${r.m}] via ${n2ip(h.ip)}, ${h.if}`)); } return out.join('\n'); }
  if (c === 'ip protocols') { const o = t.ospf; if (!o) return 'No routing protocol is configured.'; const oi = st.oIf[n] || {}; return [`Routing Protocol is "ospf ${o.pid}"`, `  Router ID ${o.rid === undefined ? '0.0.0.0' : n2ip(o.rid)}`, '  Routing for Networks:', ...o.nets.map(x => `    ${n2ip(x[0])} ${n2ip(x[1])} area ${x[2]}`), '  Passive Interface(s):', ...ifs.filter(f => f.ip !== undefined && (o.passDef ? !o.active.has(f.name) : o.pass.has(f.name))).map(f => '    ' + f.name), '  Distance: (default is 110)'].join('\n') + (Object.keys(oi).length ? '' : '\n  (no interfaces match a network statement)'); }
  if (c === 'ip ospf neighbor') { const a = st.adj[n]; if (!a) return t.ospf ? '' : '% OSPF: no process is running'; P('Neighbor ID     Pri   State           Dead Time   Address         Interface', ...a.map(x => pad(n2ip(x.rid), 16) + '  1   ' + pad('FULL/' + (x.rid > t.ospf.rid ? 'DR' : 'BDR'), 16) + '00:00:3' + (x.rid % 9) + '    ' + pad(n2ip(x.ip), 16) + x.if)); return out.join('\n'); }
  if (c === 'ip ospf interface brief') { P('Interface    PID   Area            IP Address/Mask    Cost  State  Nbrs', ...Object.entries(st.oIf[n] || {}).map(([i, x]) => pad(short(i), 13) + pad(t.ospf.pid, 6) + pad(x.area, 16) + pad(n2ip(x.f.ip) + '/' + mask2len(x.f.mask), 19) + pad(/^Loop/.test(i) ? 1 : x.cost, 6) + pad(/^Loop/.test(i) ? 'LOOP' : x.passive ? 'PASV' : 'DR', 7) + st.adj[n].filter(a => a.if === i).length)); return out.join('\n'); }
  if (c === 'standby brief') { P('                     P indicates configured to preempt.', '                     |', 'Interface   Grp  Pri P State   Active          Standby         Virtual IP'); for (const [k, h] of Object.entries(st.hsrp)) if (h.dev === n) P(pad(short(h.if), 12) + pad(h.g.g, 5) + pad(h.g.prio, 4) + (h.g.preempt ? 'P ' : '  ') + pad(h.state, 8) + pad(!h.active ? 'unknown' : h.active.dev === n ? 'local' : n2ip(h.active.f.ip), 16) + pad(!h.standby ? 'unknown' : h.standby.dev === n ? 'local' : n2ip(h.standby.f.ip), 16) + n2ip(h.g.ip)); return out.join('\n'); }
  if (/^(ip )?access-lists/.test(c)) { const want = w[1] === 'access-lists' ? w[2] : w[3]; for (const a of Object.values(t.acls)) { if (want && a.name !== want) continue; P(`${a.ext ? 'Extended' : 'Standard'} IP access list ${a.name}`); for (const x of numbered(a.node.kids)) P(`    ${x.seq} ${x.node.line}` + (x.node.hits ? ` (${x.node.hits} matches)` : '')); } return out.join('\n'); }
  if (c === 'ip nat translations') { P('Pro Inside global         Inside local          Outside local         Outside global'); for (const s of t.natStatic) P('--- ' + pad(n2ip(s.g), 22) + pad(n2ip(s.l), 22) + pad('---', 22) + '---'); for (const x of d.rt.nat) P(pad(x.proto, 4) + pad(n2ip(x.g) + ':' + x.port, 22) + pad(n2ip(x.l) + ':' + x.port, 22) + pad(n2ip(x.r), 22) + n2ip(x.r)); return out.join('\n'); }
  if (c === 'ip nat statistics') return [`Total active translations: ${t.natStatic.length + d.rt.nat.length} (${t.natStatic.length} static, ${d.rt.nat.length} dynamic; ${d.rt.nat.length} extended)`, 'Outside interfaces:', '  ' + ifs.filter(f => f.nat === 'outside').map(f => f.name).join(', '), 'Inside interfaces:', '  ' + ifs.filter(f => f.nat === 'inside').map(f => f.name).join(', '), 'Dynamic mappings:', ...t.natList.map(l => `  access-list ${l.acl} interface ${l.ifn}`)].join('\n');
  if (c === 'ip dhcp binding') { P('IP address       Client-ID/Hardware address   Lease expiration        Type', ...st.leases.filter(l => l.srv === n).map(l => pad(n2ip(l.ip), 17) + pad(l.mac, 29) + pad('in 24 hours', 24) + 'Automatic')); return out.join('\n'); }
  if (c === 'ip dhcp pool') { for (const p of t.pools) { const size = inv(p.mask) - 1; P(`Pool ${p.name} :`, ` Network                        : ${n2ip(p.net)} ${n2ip(p.mask)}`, ` Total addresses                : ${size}`, ` Leased addresses               : ${st.leases.filter(l => l.srv === n && l.pool === p.name).length}`, ` Excluded addresses             : ${t.excluded.reduce((a, [lo, hi]) => a + Math.max(0, Math.min(hi, p.net + inv(p.mask) - 1) - Math.max(lo, p.net + 1) + 1), 0)}`, ` Default router                 : ${p.gw === undefined ? 'not set' : n2ip(p.gw)}`, ` DNS server                     : ${p.dns ? n2ip(p.dns) : 'not set'}`); } return out.join('\n') || 'No DHCP pools are configured.'; }
  if (c === 'ip arp' || c === 'arp') { P('Protocol  Address          Age (min)  Hardware Addr   Type   Interface'); for (const f of ifs) if (f.ip !== undefined && st.ifUp(n, f.name) && !/^Loop/.test(f.name)) { P('Internet  ' + pad(n2ip(f.ip), 17) + pad('-', 11) + pad(d.mac, 16) + 'ARPA   ' + f.name); for (const e of st.segment(n, f.name)) { const x = net.devs[e.dev], ip = isHost(x) ? (S.hostIp(x) || {}).ip : st.t[e.dev].ifs[e.if].ip; if (ip !== undefined) P('Internet  ' + pad(n2ip(ip), 17) + pad('4', 11) + pad(x.mac, 16) + 'ARPA   ' + f.name); } } return out.join('\n'); }
  if (c === 'cdp neighbors') { if (!t.cdp) return '% CDP is not enabled'; P('Device ID        Local Intrfce     Holdtme    Capability  Platform         Port ID'); for (const k in st.link) { const [a, i] = k.split('|'), l = st.link[k], p = net.devs[l.peer[0]]; if (a !== n || !l.up || isHost(p) || !cdpOk(net, l)) continue; P(pad(p.name, 17) + pad(short(i), 18) + pad(150, 11) + pad(p.kind === 'router' ? 'R' : p.kind === 'l3' ? 'R S' : 'S', 12) + pad(S.MODELS[p.kind].model, 17) + short(l.peer[1])); } return out.join('\n'); }
  if (c === 'logging') return ['Syslog logging: enabled', `    Trap logging: level informational`, '', 'Log Buffer (4096 bytes):', '', ...d.rt.log.map(([m, x]) => `*Dec 20 ${clock(m)}:00: ${x}`)].join('\n');
  if (c === 'clock') return `*${clock(net.clock)}:00.000 UTC`;
  if (c === 'version') return `Simulated IOS-style software, version ${S.MODELS[d.kind].os}\n${n} platform: ${S.MODELS[d.kind].model}\n(This is a training simulator, not Cisco software.)`;
  return '% Not available in this simulator';
}

// ---------- sessions ----------
// a console window starts at the ">" prompt and asks questions like a real device;
// scripts, lessons and tests start at "#" and do not
const newSession = (name, console) => ({ dev: name, mode: 'exec', hist: [], user: !!console, tty: !!console });
const promptOf = (net, s) => { if (s.ask) return s.ask.text; const d = net.devs[s.dev]; if (isHost(d)) return `${d.name}> `; const h = (d.cfg.find(c => c.line.startsWith('hostname ')) || { line: 'hostname ' + d.name }).line.slice(9);
  return h + { exec: s.user ? '>' : '#', conf: '(config)#', if: s.ifs && s.ifs.length > 1 ? '(config-if-range)#' : '(config-if)#', vlan: '(config-vlan)#', router: '(config-router)#', dhcp: '(dhcp-config)#', acl: s.std ? '(config-std-nacl)#' : '(config-ext-nacl)#', line: '(config-line)#' }[s.mode] + ' '; };

const pingOut = (net, from, r, ip, n = 5) => { const ok = r.ok, show = Math.min(n, 70); return `Type escape sequence to abort.\nSending ${n}, 100-byte ICMP Echos to ${n2ip(ip)}, timeout is 2 seconds:\n${ok ? '!'.repeat(show) : /noroute|acl|nat/.test(r.code || '') && r.at !== from && r.leg === 'out' ? 'U.'.repeat(show).slice(0, show) : '.'.repeat(show)}\nSuccess rate is ${ok ? 100 : 0} percent (${ok ? n : 0}/${n})${ok ? ', round-trip min/avg/max = 1/1/1 ms' : ''}`; };

// returns {out, cost (minutes), flow?, changed?, clear?}
function exec(net, ses, raw) {
  if (ses.ask) { const a = ses.ask; ses.ask = null; return Object.assign({ out: '', cost: 0 }, a.fn(raw.trim())); }
  const d = net.devs[ses.dev]; let line = raw.trim(); ses.prompt = promptOf(net, ses);
  if (!line) return { out: '', cost: 0 };
  ses.hist.push(line); if (!d.on) return { out: '(no response: the device has no power)', cost: 0 };
  if (isHost(d)) return hostCmd(net, ses, d, line);
  let filt = null; const bar = /\s\|\s*(\w+)\s+(.+)$/.exec(line); if (bar && /^(do\s+)?sh/.test(line)) { filt = [bar[1].toLowerCase(), bar[2]]; line = line.slice(0, bar.index).trim(); }
  let mode = ses.mode;
  if (mode !== 'exec') {
    if (/^(end|\^z)$/i.test(line)) { ses.mode = 'exec'; return { out: '', cost: 0 }; }
    if (/^ex(it?)?$/i.test(line)) { ses.mode = mode === 'conf' ? 'exec' : 'conf'; return { out: '', cost: 0 }; }
    if (/^do\s/i.test(line)) { line = line.slice(3).trim(); mode = 'exec'; }
    else { const before = JSON.stringify(d.cfg), m0 = JSON.stringify(d.rt.err) + JSON.stringify(d.rt.mac); ses.note = ''; const out = conf(net, d, ses, line, false);
      const changed = JSON.stringify(d.cfg) !== before || JSON.stringify(d.rt.err) + JSON.stringify(d.rt.mac) !== m0; if (changed) { d.dirty = true; if (!net.batch) S.solve(net); } return { out: [ses.note, out].filter(Boolean).join('\n'), cost: changed ? 1 : 0, changed, bad: /^%|\n%/.test(out) }; }
  }
  if (/^end$/i.test(line)) return { out: '', cost: 0 };
  const toks = tokenize(line), m = match('exec', toks);
  if (m.err) return { out: m.err === 'incomplete' ? '% Incomplete command.' : m.err === 'ambiguous' ? `% Ambiguous command:  "${line}"` : match('conf', toks).err ? (match('if', toks).err ? caret(line, toks, m.pos, ses) : "% That command belongs in interface mode: 'configure terminal', then 'interface ...'") : "% That command belongs in configuration mode: type 'configure terminal' first", cost: 0, bad: true };
  const w = m.words; if (ses.user && PRIV.test(w.join(' '))) return { out: caret(line, toks, w[0] === 'show' ? 1 : 0, ses) + '\n(Tip: the ">" prompt is user mode. Type enable to get the "#" prompt.)', cost: 0, bad: true };
  if (w.join(' ') === 'show privilege') return { out: `Current privilege level is ${ses.user ? 1 : 15}`, cost: 0 };
  if (w[0] === 'show') { if (w[1] === 'history') return { out: ses.hist.slice(-15).map(h => '  ' + h).join('\n'), cost: 0 }; let out = show(net, d, w);
    if (filt) { const L = out.split('\n'), re = new RegExp(filt[1].replace(/[.*+?^${}()|[\]\\]/g, x => x === '|' ? '|' : '\\' + x), 'i'); if ('include'.startsWith(filt[0])) out = L.filter(x => re.test(x)).join('\n'); else if ('exclude'.startsWith(filt[0])) out = L.filter(x => !re.test(x)).join('\n'); else if ('begin'.startsWith(filt[0])) { const i = L.findIndex(x => re.test(x)); out = i < 0 ? '' : L.slice(i).join('\n'); } else if ('section'.startsWith(filt[0])) { let on = false; out = L.filter(x => { if (x[0] !== ' ') on = re.test(x); return on; }).join('\n'); } }
    return { out, cost: 1 }; }
  if (w[0] === 'enable') { const ask = ses.user && net.S.t[d.name].enable; ses.user = false; return { out: ask ? 'Password: ********   (filled in for you)' : '', cost: 0 }; } if (w[0] === 'disable') { ses.user = true; return { out: '', cost: 0 }; }
  if (w[0] === 'configure') { ses.mode = 'conf'; return { out: 'Enter configuration commands, one per line.  End with CNTL/Z.', cost: 0 }; }
  if ((w[0] === 'write' && w[1] === 'erase') || w[0] === 'erase') return confirm(ses, 'Erasing the nvram filesystem will remove all configuration files! Continue? [confirm]', () => { d.startup = JSON.stringify([{ line: 'hostname ' + (d.kind === 'router' ? 'Router' : 'Switch') }, ...blank(d)]); d.dirty = true; return { out: '[OK]\nErase of nvram: complete', cost: 1 }; });
  if (w[0] === 'write' || w[0] === 'copy') { d.startup = JSON.stringify(d.cfg); d.dirty = false; return { out: 'Building configuration...\n[OK]', cost: 1 }; }
  if (w[0] === 'reload') return confirm(ses, (d.dirty ? 'The configuration has been modified and not saved. ' : '') + 'Proceed with reload? [confirm]', () => { d.cfg = JSON.parse(d.startup); d.rt.err = {}; d.rt.mac = {}; d.rt.viol = {}; d.rt.nat = []; d.rt.log = []; d.dirty = false; ses.mode = 'exec'; ses.user = !!ses.tty; S.solve(net); return { out: `${d.name} restarted with its saved configuration. Anything you had not saved is gone.`, cost: 8, changed: true, outage: true }; });
  if (w[0] === 'debug' || w[0] === 'undebug' || w[0] === 'no') return debug(net, d, w);
  if (w[0] === 'terminal') return { out: '', cost: 0 };
  if (w[0] === 'dir') return { out: show(net, d, ['show', 'flash']), cost: 0 };
  if (w[0] === 'telnet') { const ip = target(net, w[1]); return ip === null ? { out: `Translating "${w[1]}"\n% Unknown command or computer name, or unable to find computer address`, cost: 0, bad: true } : telnet(net, ses, ip, +(w[2] || 23)); }
  if (w[0] === 'clear') { if (w[1] === 'port-security') { if (w[4]) { d.rt.mac[w[4]] = []; } else d.rt.mac = {}; S.solve(net); } if (w[1] === 'logging') d.rt.log = []; if (w[1] === 'access-list') for (const c of d.cfg) for (const k of c.kids || []) delete k.hits; if (w[1] === 'counters' && ses.tty) return confirm(ses, `Clear "show interface" counters on ${w[2] ? 'this interface' : 'all interfaces'} [confirm]`, () => ({ out: '', cost: 1 })); if (w[2] === 'nat') d.rt.nat = []; return { out: '', cost: 1, changed: true }; }
  if (w[0] === 'ping' || w[0] === 'traceroute') { let ip = ip2n(w[1]); if (ip === null && net.dns[w[1].toLowerCase()]) ip = ip2n(net.dns[w[1].toLowerCase()]); if (ip === null) return { out: '% Unrecognized host or address.', cost: 0 };
    const src = w.indexOf('source') > 0 ? w[w.indexOf('source') + 1] : '', times = w[2] === 'repeat' ? Math.max(1, +w[3]) : 5;
    const f = src && net.S.t[d.name].ifs[src]; if (src && (!f || f.ip === undefined)) return { out: '% Invalid source interface', cost: 0 }; const r = S.flow(net, d.name, ip, { src: f ? f.ip : undefined });
    const dbg = watch(net, d.name, r, ip); return { out: (w[0] === 'ping' ? pingOut(net, d.name, r, ip, times) : trOut(net, r, ip)) + (dbg.length ? '\n' + dbg.join('\n') : ''), cost: 1, flow: r }; }
  if (w[0] === 'ssh') return sshOut(net, ses, w[2], ip2n(w[3]));
  if (w[0] === 'exit' || w[0] === 'logout') { if (ses.stack && ses.stack.length) return leave(net, ses); ses.user = !!ses.tty; return { out: ses.tty ? `${d.name} con0 is now available\n\nPress RETURN to get started.` : '', cost: 0 }; }
  return { out: '', cost: 1 };
}
function trOut(net, r, ip) { const o = [`Tracing the route to ${n2ip(ip)}`]; (r.hops || []).forEach((h, i) => o.push(`  ${i + 1} ${h.ip ? n2ip(h.ip) : h.dev} 1 msec 1 msec 1 msec`)); if (r.ok && (!r.hops.length || r.hops[r.hops.length - 1].dev !== r.at)) o.push(`  ${r.hops.length + 1} ${n2ip(ip)} 1 msec 1 msec 1 msec`); if (!r.ok) o.push(`  ${(r.hops || []).length + 1} *  *  *`); return o.join('\n'); }
const target = (net, x) => ip2n(x) !== null ? ip2n(x) : net.dns && net.dns[x.toLowerCase()] ? ip2n(net.dns[x.toLowerCase()]) : null;
const confirm = (ses, text, fn) => { if (!ses.tty) return fn(); ses.ask = { text, fn: v => /^y?(es)?$/i.test(v) ? fn() : { out: '(cancelled)' } }; return { out: '', cost: 0 }; };
const blank = d => { const x = S.newDevice(d.name, d.kind); return x.cfg.slice(1); };

// ---------- debug: a few that people really use ----------
const DEBUG = { 'ip icmp': 'ICMP packet debugging is on', 'ip packet': 'IP packet debugging is on', 'ip ospf hello': 'OSPF hello debugging is on', 'ip dhcp server events': 'DHCP server event debugging is on.' };
function debug(net, d, w) {
  if (w[0] !== 'debug') { d.rt.debug = {}; return { out: 'All possible debugging has been turned off', cost: 0 }; }
  const k = w.slice(1).join(' '), t = net.S.t[d.name]; d.rt.debug = Object.assign({}, d.rt.debug, { [k]: true }); const L = [];
  if (k === 'ip ospf hello') for (const [i, x] of Object.entries(net.S.oIf[d.name] || {})) { if (x.passive || /^Loop/.test(i)) continue; const h = x.f.hello || 10; L.push(`OSPF-${t.ospf.pid} HELLO ${short(i)}: Send hello to 224.0.0.5 area ${x.area} from ${n2ip(x.f.ip)}`);
    for (const e of net.S.segment(d.name, i)) { const y = net.S.oIf[e.dev] && net.S.oIf[e.dev][e.if]; if (!y || y.passive) continue; const r = y.f.hello || 10; L.push(`OSPF-${t.ospf.pid} HELLO ${short(i)}: Rcv hello from ${n2ip(net.S.t[e.dev].ospf.rid)} area ${y.area} ${n2ip(y.f.ip)}`);
      if (r !== h) L.push(`OSPF-${t.ospf.pid} HELLO ${short(i)}: Mismatched hello parameters from ${n2ip(y.f.ip)}`, `OSPF-${t.ospf.pid} HELLO ${short(i)}: Dead R ${r * 4} C ${h * 4}, Hello R ${r} C ${h}`); } }
  if (k === 'ip dhcp server events') for (const l of net.S.leases.filter(l => l.srv === d.name)) L.push(`DHCPD: assigned IP address ${n2ip(l.ip)} to client ${l.mac}.`);
  return { out: [DEBUG[k], ...L].join('\n') + '\n(Turn it off again with: undebug all)', cost: 1 };
}
// write what the debugging devices saw of a ping to their log; returns the lines for this device
function watch(net, me, r, ip) {
  const mine = [], src = r.p ? r.p.src : undefined; if (!r.path) return mine;
  for (const n of new Set(r.path)) { const d = net.devs[n], b = d && !isHost(d) && d.rt.debug; if (!b) continue; const L = [];
    if (b['ip packet']) L.push(`IP: s=${src === undefined ? n2ip(ownIp(net, me)) : n2ip(src)}, d=${n2ip(ip)}, len 100, ${n === r.at && !r.ok && r.leg === 'out' ? (r.code === 'acl' ? 'access denied' : r.code === 'noroute' ? 'unroutable' : 'dropped') : n === r.at ? 'rcvd' : 'forward'}`);
    if (b['ip icmp'] && r.ok && n === r.at && n !== me) L.push(`ICMP: echo reply sent, src ${n2ip(ip)}`); if (b['ip icmp'] && r.ok && n === me && !isHost(d)) L.push(`ICMP: echo reply rcvd, src ${n2ip(ip)}`);
    for (const x of L) if (net.log) net.log(d, x); if (n === me) mine.push(...L); }
  return mine;
}
const ownIp = (net, n) => { const d = net.devs[n]; if (isHost(d)) return (S.hostIp(d) || { ip: 0 }).ip; const f = Object.values(net.S.t[n].ifs).find(f => f.ip !== undefined); return f ? f.ip : 0; };

// ---------- remote logins ----------
function enter(net, ses, to, user) { const priv = user ? user.priv : 1; ses.stack = [...(ses.stack || []), { dev: ses.dev, mode: ses.mode, user: ses.user }]; ses.dev = to; ses.mode = 'exec'; ses.user = priv < 15; }
function leave(net, ses) { const from = ses.dev; Object.assign(ses, ses.stack.pop()); return { out: isHost(net.devs[ses.dev]) ? `Connection to ${from} closed.` : `[Connection to ${from} closed by foreign host]`, cost: 0 }; }
const FILLED = '********   (filled in for you)';
function sshOut(net, ses, user, ip) {
  const pc = isHost(net.devs[ses.dev]), r = S.flow(net, ses.dev, ip, { proto: 'tcp', dport: 22 }), at = n2ip(ip), done = out => ({ out, cost: 1, flow: r });
  if (!r.ok) { const refused = r.code === 'vty' || r.code === 'closed'; return done(pc ? `ssh: connect to host ${at} port 22: Connection ${refused ? 'refused' : 'timed out'}` : refused ? '% Connection refused by remote host' : '% Connection timed out; remote host not responding'); }
  const t = net.S.t[r.at], u = t.users[user], ask = pc ? `${user}@${at}'s password: ` : 'Password: ';
  if (!u || u.type === 'none' || t.vty.login !== 'local' || net.devs[r.at].locked) return Object.assign(done(`${ask}\n${pc ? 'Permission denied, please try again.' : '% Authentication failed.'}`), { denied: true });
  enter(net, ses, r.at, u); return done(ask + FILLED + `\n(You are on ${r.at} now. Type exit to come back.)`);
}
function telnet(net, ses, ip, port) {
  const pc = isHost(net.devs[ses.dev]), r = S.flow(net, ses.dev, ip, { proto: 'tcp', dport: port }), at = n2ip(ip), done = out => ({ out, cost: 1, flow: r });
  if (!r.ok) return done(pc ? `Connecting To ${at}...Could not open connection to the host, on port ${port}: Connect failed` : `Trying ${at}${port === 23 ? '' : ', ' + port} ... \n% Connection ${r.code === 'vty' || r.code === 'closed' ? 'refused by' : 'timed out; '}${r.code === 'vty' || r.code === 'closed' ? ' remote host' : 'remote host not responding'}`);
  const open = pc ? '' : `Trying ${at}${port === 23 ? '' : ', ' + port} ... Open\n`; if (port !== 23) return done(open + `(Port ${port} is open.)`);
  const d = net.devs[r.at], t = net.S.t[r.at], v = t.vty, head = open + '\nUser Access Verification\n\n'; if (d.locked) return done(head + 'Username:\n% Login invalid');
  if (v.login === 'none') { enter(net, ses, r.at); return done(open + `(No password was asked. You are on ${r.at} now. Type exit to come back.)`); }
  if (v.login === 'line') { if (!v.pw) return done(open + '\nPassword required, but none set\n[Connection closed by foreign host]'); enter(net, ses, r.at); return done(head + `Password: ${FILLED}\n(You are on ${r.at} now, and that password crossed the network as readable text. Type exit to come back.)`); }
  ses.ask = { text: 'Username: ', fn: name => { const u = t.users[name]; if (!u || u.type === 'none') return { out: 'Password:\n% Login invalid' }; enter(net, ses, r.at, u); return { out: `Password: ${FILLED}\n(You are on ${r.at} now, and that password crossed the network as readable text. Type exit to come back.)` }; } };
  return done(head);
}

// ---------- the computers: Windows commands ----------
const HOSTHELP = `Real Windows commands:
ipconfig                      address, mask and gateway
ipconfig /all                 the same, plus DNS server, DHCP and hardware address
ipconfig /release             give the address back
ipconfig /renew               ask DHCP for an address again
ping HOST    tracert HOST    nslookup NAME    arp -a    hostname    getmac
ssh NAME@ADDRESS              log in to a router or switch (the account is netadmin
                              on the campus, admin on other sites)
telnet ADDRESS [PORT]         old login without encryption, or test a port
netsh interface ip set address "Ethernet" static ADDRESS MASK GATEWAY
netsh interface ip set address "Ethernet" dhcp
netsh interface ip set dns "Ethernet" static ADDRESS

Made for this game:
browse NAME                   open a website`;
const winMac = m => m.replace(/\./g, '').match(/../g).join('-').toUpperCase(), row = (k, v) => { let o = k; for (let i = k.length; i < 34; i++) o += i % 2 || (k.length === 30 && i === 30) ? ' ' : '.'; return `   ${o}: ${v}`; };
function adapter(net, d, all) {
  const n = S.hostIp(d), up = net.S.ifUp(d.name, 'eth0'), L = ['', 'Windows IP Configuration', '']; if (all) L.push(row('Host Name', d.name), row('IP Routing Enabled', 'No'), '');
  L.push('Ethernet adapter Ethernet:', ''); if (!up) L.push(row('Media State', 'Media disconnected')); L.push(row('Connection-specific DNS Suffix', ''));
  if (all) L.push(row('Description', 'Simulated Ethernet Adapter'), row('Physical Address', winMac(d.mac)), row('DHCP Enabled', d.host.dhcp ? 'Yes' : 'No'), row('Autoconfiguration Enabled', 'Yes'));
  if (up) { const tag = all ? '(Preferred)' : ''; if (n) L.push(row('IPv4 Address', n2ip(n.ip) + tag), row('Subnet Mask', n2ip(n.mask))); else if (d.host.released) L.push(row('Default Gateway', '')); else L.push(row('Autoconfiguration IPv4 Address', `169.254.${parseInt(d.mac.slice(-2), 16)}.17${tag}`), row('Subnet Mask', '255.255.0.0'));
    if (!d.host.released || n) L.push(row('Default Gateway', n && n.gw ? n2ip(n.gw) : ''));
    if (all && n) { if (d.host.dhcp && n.srv) { const s = Object.values(net.S.t[n.srv].ifs).find(f => f.ip !== undefined && and(f.ip, n.mask) === and(n.ip, n.mask)) || Object.values(net.S.t[n.srv].ifs).find(f => f.ip !== undefined); L.push(row('DHCP Server', n2ip(s.ip))); } L.push(row('DNS Servers', n.dns ? n2ip(n.dns) : '')); } }
  return L.join('\n');
}
function netsh(net, d, w) {
  const x = w.slice(1).join(' ').replace(/"[^"]*"/, 'NIC').replace(/\b(name|source|addr|address|mask|gateway)=/gi, ''), m = /^(?:interface|int) (?:ip|ipv4) set (address|dns|dnsservers) (\S+) (static|dhcp)(?: (\S+))?(?: (\S+))?(?: (\S+))?/i.exec(x), use = { out: 'Usage:\nnetsh interface ip set address "Ethernet" static 192.168.1.10 255.255.255.0 192.168.1.1\nnetsh interface ip set address "Ethernet" dhcp\nnetsh interface ip set dns "Ethernet" static 192.168.1.1', cost: 0, bad: true };
  if (!m) return use; const isDns = /^dns/i.test(m[1]), st = /static/i.test(m[3]); const h = d.host;
  if (!isDns && st) { if (ip2n(m[4]) === null || ip2n(m[5]) === null || mask2len(ip2n(m[5])) < 0) return use; Object.assign(h, { dhcp: false, ip: m[4], mask: m[5], gw: ip2n(m[6]) === null ? '' : m[6] }); }
  else if (!isDns) { h.dhcp = true; delete h.released; }
  else if (st) { if (ip2n(m[4]) === null) return use; if (h.dhcp) return { out: '(This simulator only sets a DNS server on a computer with a fixed address.)', cost: 0, bad: true }; h.dns = m[4]; }
  else if (!h.dhcp) return { out: '(Set the address to dhcp first.)', cost: 0, bad: true };
  S.solve(net); return { out: !isDns && !st ? '(Here this also takes the DNS server from DHCP. On a real PC, set dns to dhcp as well.)' : '', cost: 1, changed: true };
}
function hostCmd(net, ses, d, line) {
  const w = line.split(/\s+/), c = w[0].toLowerCase().replace(/\.exe$/, ''), h = S.hostIp(d), unknown = { out: `'${w[0]}' is not recognized as an internal or external command,\noperable program or batch file.\n(Type help to see what this computer can do.)`, cost: 0, bad: true };
  if (c === '?' || c === 'help') return { out: HOSTHELP, cost: 0 }; if (c === 'cls') return { out: '', cost: 0, clear: true }; if (c === 'hostname') return { out: d.name, cost: 0 };
  if (c === 'exit') return { out: '', cost: 0 };
  if (c === 'getmac') return { out: `Physical Address    Transport Name\n=================== ==========================\n${winMac(d.mac)}   ${net.S.ifUp(d.name, 'eth0') ? 'Ethernet' : 'Media disconnected'}`, cost: 0 };
  if (c === 'netsh') return netsh(net, d, w);
  if (c === 'ipconfig') { const a = (w[1] || '').toLowerCase().replace(/^-/, '/');
    if (a === '/static') return netsh(net, d, ['netsh', 'interface', 'ip', 'set', 'address', 'NIC', 'static', ...w.slice(2)]); if (a === '/dhcp') return netsh(net, d, ['netsh', 'interface', 'ip', 'set', 'address', 'NIC', 'dhcp']); // short forms from earlier versions of the game
    if (a === '/flushdns') return { out: '\nWindows IP Configuration\n\nSuccessfully flushed the DNS Resolver Cache.', cost: 0 };
    if (a === '/release' || a === '/renew') { if (!d.host.dhcp) return { out: '\nWindows IP Configuration\n\nThe operation failed as no adapter is in the state permissible for\nthis operation.', cost: 0 }; if (a === '/release') d.host.released = true; else delete d.host.released; S.solve(net);
      if (a === '/renew' && !S.hostIp(d)) return { out: '\nWindows IP Configuration\n\n' + (net.S.ifUp(d.name, 'eth0') ? 'An error occurred while renewing interface Ethernet : unable to contact your DHCP server. Request has timed out.' : 'No operation can be performed on Ethernet while it has its media disconnected.'), cost: 1, changed: true }; return { out: adapter(net, d), cost: 1, changed: true }; }
    if (a && a !== '/all') return { out: `Error: unrecognized or incomplete command line.\n\nUse ipconfig, ipconfig /all, /release, /renew or /flushdns`, cost: 0, bad: true };
    return { out: adapter(net, d, a === '/all'), cost: 1 }; }
  if (c === 'arp') { if (!h) return { out: 'No ARP Entries Found.', cost: 1 }; const o = net.S.segment(d.name, 'eth0').map(e => { const x = net.devs[e.dev], ip = isHost(x) ? (S.hostIp(x) || {}).ip : net.S.t[e.dev].ifs[e.if].ip; return ip === undefined ? null : [ip, x.mac]; }).filter(Boolean);
    const vip = Object.values(net.S.hsrp).find(x => x.g.ip === h.gw && x.state === 'Active'); if (vip && !o.some(x => x[0] === h.gw)) o.unshift([h.gw, vmac(vip.g.g, isV2(net.devs[vip.dev], vip.if))]);
    return { out: ['', `Interface: ${n2ip(h.ip)} --- 0x4`, '  Internet Address      Physical Address      Type', ...o.map(([ip, m]) => '  ' + pad(n2ip(ip), 22) + pad(winMac(m).toLowerCase(), 22) + 'dynamic')].join('\n'), cost: 1 }; }
  if (!['ping', 'tracert', 'nslookup', 'browse', 'curl', 'ssh', 'telnet'].includes(c)) return unknown;
  if (!w[1]) return { out: c === 'ssh' ? 'usage: ssh NAME@ADDRESS' : `Usage: ${c} NAME-OR-ADDRESS`, cost: 0, bad: true };
  if (c === 'nslookup') { const r = S.resolve(net, d.name, w[1]), s = h && h.dns ? `Server:  UnKnown\nAddress:  ${n2ip(h.dns)}\n\n` : ''; if (!r.err) return { out: `${s}Name:    ${w[1]}\nAddress:  ${n2ip(r.ip)}`, cost: 1, flow: r.f };
    return { out: r.err === 'name not found' ? `${s}*** UnKnown can't find ${w[1]}: Non-existent domain` : h && h.dns ? `DNS request timed out.\n    timeout was 2 seconds.\n${s}*** Request to UnKnown timed-out` : `*** Default servers are not available (${r.err})`, cost: 1, flow: r.f }; }
  if (c === 'browse' || c === 'curl') { const r = S.browse(net, d.name, w[1].replace(/^https?:\/\//, '').replace(/\/.*$/, '')); return { out: r.ok ? `HTTP/1.1 200 OK   (${w[1]} loaded)` : r.code === 'dns' ? `Can't open ${w[1]}: ${r.why}` : `Can't open ${w[1]}: connection timed out`, cost: 1, flow: r }; }
  if (c === 'ssh') { const i = w.indexOf('-l'), u = i > 0 ? w[i + 1] : /@/.test(line) ? w.find(x => x.includes('@')).split('@')[0] : 'user', a = w.slice(1).filter((x, j) => x[0] !== '-' && w[j] !== '-l').pop() || '', ip = target(net, a.replace(/^.*@/, '')); return ip === null ? { out: `ssh: Could not resolve hostname ${a.replace(/^.*@/, '')}: No such host is known.`, cost: 0, bad: true } : sshOut(net, ses, u, ip); }
  if (c === 'telnet') { const ip = target(net, w[1]); return ip === null ? { out: `Connecting To ${w[1]}...Could not open connection to the host, on port ${w[2] || 23}: Connect failed`, cost: 0, bad: true } : telnet(net, ses, ip, +(w[2] || 23)); }
  const name = w.slice(1).find(x => x[0] !== '-' && !/^\d+$/.test(x)) || w[1], q = S.resolve(net, d.name, name);
  if (q.err) return { out: ip2n(name) === null ? c === 'ping' ? `Ping request could not find host ${name}. Please check the name and try again.` : `Unable to resolve target system name ${name}.` : q.err, cost: 1, flow: q.f || { ok: false, path: [d.name], at: d.name, why: q.err } };
  const r = S.flow(net, d.name, q.ip), ip = n2ip(q.ip), label = ip2n(name) === null ? `${name} [${ip}]` : ip; watch(net, d.name, r, q.ip);
  if (c === 'tracert') { const L = ['', `Tracing route to ${label}`, 'over a maximum of 30 hops:', ''], hop = (i, x) => `${lpad(i, 3)}    <1 ms    <1 ms    <1 ms  ${x}`, H = (r.hops || []).filter((x, i, a) => r.ok || i < a.length - (r.leg === 'out' && r.code === 'acl' ? 1 : 0)); H.forEach((x, i) => L.push(hop(i + 1, x.ip && !(r.ok && x.dev === r.at) ? n2ip(x.ip) : r.ok && x.dev === r.at ? ip : x.dev))); if (r.ok && (!H.length || H[H.length - 1].dev !== r.at)) L.push(hop(H.length + 1, ip)); if (r.ok) L.push('', 'Trace complete.'); else L.push(`${lpad(H.length + 1, 3)}     *        *        *     Request timed out.`, '(stopped here: the rest would look the same)'); return { out: L.join('\n'), cost: 1, flow: r }; }
  const miss = r.leg === 'out' && r.code === 'acl' ? `Reply from ${n2ip((r.hops[r.hops.length - 1] || {}).ip || h.gw)}: Destination net unreachable.` : r.leg === 'out' && r.code === 'noroute' && r.hops.length ? `Reply from ${n2ip(r.hops[r.hops.length - 1].ip)}: Destination host unreachable.` : r.leg === 'out' && r.code === 'arp' && r.at === d.name && h ? `Reply from ${n2ip(h.ip)}: Destination host unreachable.` : r.code === 'noip' || r.code === 'link' || r.code === 'nogw' ? 'PING: transmit failed. General failure.' : 'Request timed out.';
  const far = net.devs[r.at], ttl = far && !isHost(far) ? 255 - Math.max(0, r.hops.length - 1) : 128 - (r.hops || []).length, got = r.ok || /^Reply/.test(miss) ? 4 : 0;
  return { out: ['', `Pinging ${label} with 32 bytes of data:`, ...Array(4).fill(r.ok ? `Reply from ${ip}: bytes=32 time<1ms TTL=${ttl}` : miss), '', `Ping statistics for ${ip}:`, `    Packets: Sent = 4, Received = ${got}, Lost = ${4 - got} (${got ? 0 : 100}% loss)${r.ok ? ',\nApproximate round trip times in milli-seconds:\n    Minimum = 0ms, Maximum = 0ms, Average = 0ms' : ''}`].join('\n'), cost: 1, flow: r };
}
function help(net, ses, line) { const d = net.devs[ses.dev]; if (isHost(d)) return HOSTHELP; if (ses.ask) return ''; const o = options(ses.mode, line, ses.user); const names = { '<if>': 'interface, for example gi1/0/1', '<n>': 'number', '<ip>': 'A.B.C.D', '<w>': 'WORD', '<vl>': 'VLAN list, for example 10,20', '<...>': 'LINE' }; return o.list.map(x => '  ' + (names[x] || x)).concat(o.cr ? ['  <cr>'] : []).join('\n') || '% Unrecognized command'; }
function complete(net, ses, line) { if (ses.ask || isHost(net.devs[ses.dev])) return line; const o = options(ses.mode, line, ses.user), kw = o.list.filter(x => x[0] !== '<'); if (!o.cur || kw.length !== 1) return line; return line.slice(0, line.length - o.cur.length) + kw[0] + ' '; }
// type several commands at once (missions, tests, the designer)
function script(net, name, text) { const s = newSession(name), errs = []; if (!isHost(net.devs[name])) { s.mode = 'conf'; } for (const l of text.trim().split('\n')) { const r = exec(net, s, l.trim()); if (r.bad) errs.push(`${name}: ${l.trim()} -> ${r.out}`); } return errs; }

const api = { exec, load, newSession, promptOf, help, complete, script, runCfg, clock, GRAMMAR: G };
if (typeof module !== 'undefined') module.exports = api; root.Cli = api;
})(typeof window !== 'undefined' ? window : globalThis);

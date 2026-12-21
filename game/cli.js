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
show port-security
show port-security interface <if>
show ip route
show ip route <ip>
show ip protocols
show ip ospf neighbor
show ip ospf interface brief
show standby brief
show access-lists
show access-lists <w>
show ip access-lists
show ip nat translations
show ip nat statistics
show ip dhcp binding
show ip dhcp pool
show ip arp
show arp
show cdp neighbors
show logging
show clock
show version
show history`.split('\n');
const EXEC = [...SHOW, 'enable', 'disable', 'configure terminal', 'ping <w>', 'ping <w> source <if>', 'traceroute <w>', 'write memory', 'write',
  'copy running-config startup-config', 'reload', 'clear port-security sticky', 'clear port-security sticky interface <if>', 'clear ip nat translation *', 'clear ip ospf process', 'clear logging', 'ssh -l <w> <ip>', 'exit', 'end', 'logout'];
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
  line: ['access-class <w> in', 'transport input ssh', 'transport input telnet', 'transport input all', 'transport input none', 'login local', 'login', 'exec-timeout <n> <n>', 'logging synchronous', 'password <w>'],
};
const PAT = {}; for (const m in G) PAT[m] = G[m].map(p => p.split(' '));

// settings where a new value replaces the old one: number of leading words that identify it
const KEYS = [[/^description /, 1], [/^ip address /, 2], [/^switchport mode /, 2], [/^switchport access vlan /, 3], [/^switchport trunk native vlan /, 4], [/^switchport trunk allowed vlan /, 4],
  [/^switchport port-security (maximum|violation) /, 3], [/^ip nat (inside|outside)$/, 2], [/^ip ospf (cost|hello-interval) /, 3], [/^encapsulation /, 1], [/^channel-group /, 1], [/^standby version /, 2], [/^standby \d+ (ip|priority) /, 3],
  [/^name /, 1], [/^router-id /, 1], [/^auto-cost /, 1], [/^default-information /, 1], [/^hostname /, 1], [/^ip default-gateway /, 2], [/^spanning-tree mode /, 2], [/^enable secret /, 2],
  [/^default-router /, 1], [/^dns-server /, 1], [/^domain-name /, 1], [/^transport input /, 2], [/^access-class /, 1], [/^exec-timeout /, 1], [/^ip domain-name /, 2]];
const keyLen = l => { if (/^ip access-group /.test(l)) return 0; const k = KEYS.find(([r]) => r.test(l)); return k ? k[1] : 99; };

const okParam = (p, tok) => p === '<...>' || p === '<w>' ? true : p === '<n>' ? /^\d+$/.test(tok) : p === '<vl>' ? /^\d+([,-]\d+)*,?$/.test(tok) : p === '<ip>' ? ip2n(tok) !== null : p === '<if>' ? parseIf(tok) !== null : false;
function tokenize(line) { // joins "gi 1/0/1", "vlan 10" (after "interface") into one word
  const t = line.trim().split(/\s+/).filter(Boolean), o = [];
  for (let i = 0; i < t.length; i++) { const prev = (o[o.length - 1] || '').toLowerCase();
    const afterIf = prev.length >= 3 && ('interfaces'.startsWith(prev) || 'passive-interface'.startsWith(prev));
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
function options(mode, line) { // candidates for the word being typed
  const ends = /\s$/.test(line) || !line.trim(); const toks = tokenize(line), cur = ends ? '' : toks.pop().toLowerCase();
  let live = PAT[mode].slice(); if (toks[0] && mode !== 'exec') { if (toks[0] === 'no') toks.shift(); else if (toks[0] === 'do') { toks.shift(); live = PAT.exec.slice(); } }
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

// one configuration line inside ses.mode; returns error text or ''
function conf(net, d, ses, raw, loading) {
  let toks = tokenize(raw); if (!toks.length || raw.trim()[0] === '!') return '';
  let no = false; if (toks[0].toLowerCase() === 'no') { no = true; toks = toks.slice(1); }
  let mode = ses.mode, m = match(mode, toks, no);
  if (mode === 'acl' && !loading && no && /^\d+$/.test(toks[0] || '') && toks.length === 1) { const k = ses.kids[0], x = numbered(k).find(a => a.seq === +toks[0]); if (!x) return '% Entry not found'; k.splice(k.indexOf(x.node), 1); return ''; }
  if (m.err && mode !== 'conf') { const g = match('conf', toks, no); if (!g.err) { mode = 'conf'; ses.mode = 'conf'; m = g; } }
  if (m.err) { if (loading) return 'raw'; return m.err === 'incomplete' ? '% Incomplete command.' : m.err === 'ambiguous' ? `% Ambiguous command:  "${raw.trim()}"` : caret(raw, toks, m.pos + (no ? 1 : 0), ses); }
  const w = m.words, line = w.join(' ');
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
    let l = line.replace(/^(spanning-tree vlan \S+) root primary$/, '$1 priority 24576').replace(/^(spanning-tree vlan \S+) root secondary$/, '$1 priority 28672');
    const sp = /^spanning-tree vlan (\S+)(?: priority (\d+))?/.exec(l);
    if (sp) { if (!no && +sp[2] % 4096) return '% Bridge Priority must be in increments of 4096.'; const vs = parseList(sp[1]);
      for (let i = d.cfg.length; i--;) { const o = /^spanning-tree vlan (\S+) priority (\d+)/.exec(d.cfg[i].line); if (!o) continue; const left = new Set([...parseList(o[1])].filter(v => !vs.has(v))); if (!left.size) d.cfg.splice(i, 1); else d.cfg[i] = { line: `spanning-tree vlan ${fmtList(left)} priority ${o[2]}` }; }
      if (!no) d.cfg.push({ line: `spanning-tree vlan ${fmtList(vs)} priority ${sp[2]}` }); return ''; }
    if (/^ip route /.test(l) && !no && mask2len(ip2n(w[3])) < 0) return '% Inconsistent address and mask';
    if (no) { if (!unset(d.cfg, l) && !loading) return /^ip (domain-lookup)/.test(l) ? '' : '% No matching configuration to remove'; } else setLine(d.cfg, l);
    return '';
  }
  for (let i = 0; i < ses.kids.length; i++) {
    const k = ses.kids[i], ifn = ses.ifs && ses.ifs[i]; let l = line;
    if (mode === 'if') {
      const phys = isPhys(d, ifn), sw = isSw(d) && (phys || /^Port/.test(ifn));
      if (w[0] === 'switchport' && !sw) return '% Command rejected: not a switching interface';
      if (l === 'shutdown') { if (no) { unset(k, 'shutdown'); } else { setLine(k, 'shutdown'); if (d.rt.err[ifn]) { delete d.rt.err[ifn]; delete d.rt.viol[ifn + 'm']; } } continue; }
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
function runCfg(d, only) {
  const o = [], vis = c => { o.push(c.line); if (c.line.startsWith('interface ')) { const n = c.line.slice(10); (c.kids || []).forEach(k => o.push(' ' + k.line)); const f = (c.kids || []).some(k => k.line === 'switchport port-security mac-address sticky'); if (f) (d.rt.mac[n] || []).forEach(m => o.push(' switchport port-security mac-address sticky ' + m)); } else (c.kids || []).forEach(k => o.push(' ' + k.line)); if (c.kids && c.kids.length || c.line.startsWith('interface')) o.push('!'); };
  if (only) { const c = d.cfg.find(c => c.line === 'interface ' + only); if (c) vis(c); return ['Building configuration...', '', ...o, 'end'].join('\n'); }
  const rank = l => /^hostname/.test(l) ? 0 : /^ip dhcp/.test(l) ? 2 : /^(vlan|spanning)/.test(l) ? 3 : /^interface/.test(l) ? 4 : /^router/.test(l) ? 5 : /^(ip route|ip default|ip nat)/.test(l) ? 6 : /^ip access-list/.test(l) ? 7 : /^(logging|ntp)/.test(l) ? 8 : /^banner/.test(l) ? 9 : /^line/.test(l) ? 10 : 1;
  d.cfg.map((c, i) => [rank(c.line), c.line.startsWith('interface') ? 0 : i, c]).sort((a, b) => a[0] - b[0] || (a[0] === 4 ? ifSort(a[2].line.slice(10), b[2].line.slice(10)) : a[1] - b[1])).forEach(x => vis(x[2]));
  return ['Building configuration...', '', 'Current configuration:', '!', ...o, 'end'].join('\n');
}
const clock = m => { const t = 8 * 60 + m; return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const vl4 = v => 'VLAN' + String(v).padStart(4, '0');
function ifState(net, d, n) { const f = net.S.t[d.name].ifs[n]; if (d.rt.err[n]) return ['down', 'down (err-disabled)']; if (f.shut) return ['administratively down', 'down']; return net.S.ifUp(d.name, n) || (/^Port/.test(n) && net.S.lports[d.name][n] && net.S.lports[d.name][n].up) ? ['up', 'up'] : /^Vlan/.test(n) ? ['up', 'down'] : ['down', 'down']; }

function show(net, d, w) {
  const st = net.S, t = st.t[d.name], n = d.name, c = w.slice(1).join(' '), ifs = Object.values(t.ifs).sort((a, b) => ifSort(a.name, b.name)), out = []; const P = (...a) => out.push(...a);
  const swOnly = () => isSw(d) ? '' : '% This router has no switching information to show';
  if (c === 'running-config') return runCfg(d);
  if (c.startsWith('running-config interface')) return t.ifs[w[3]] ? runCfg(d, w[3]) : '% Invalid interface';
  if (c === 'startup-config') return runCfg({ cfg: JSON.parse(d.startup), rt: { mac: {} } });
  if (c === 'ip interface brief') { P('Interface              IP-Address      OK? Method Status                Protocol'); for (const f of ifs) { const s = ifState(net, d, f.name); P(pad(f.name, 23) + pad(f.ip === undefined ? 'unassigned' : n2ip(f.ip), 16) + 'YES ' + pad(f.ip === undefined ? 'unset' : 'manual', 7) + pad(s[0], 22) + s[1]); } return out.join('\n'); }
  if (c === 'interfaces description') { P('Interface                      Status         Protocol Description'); for (const f of ifs) { const s = ifState(net, d, f.name); P(pad(short(f.name), 31) + pad(s[0].replace('istratively', ''), 15) + pad(s[1].split(' ')[0], 9) + f.desc); } return out.join('\n'); }
  if (c === 'interfaces status') { if (!isSw(d)) return swOnly(); P('Port      Name               Status       Vlan       Duplex  Speed Type'); for (const f of ifs) { if (/^(Vlan|Loop)/.test(f.name)) continue; const l = st.link[n + '|' + f.name], p = st.lports[n][f.name] || (f.ch && st.lports[n]['Port-channel' + f.ch.g]), s = d.rt.err[f.name] ? 'err-disabled' : f.shut ? 'disabled' : (l && l.up) || (p && p.up) ? 'connected' : 'notconnect'; P(pad(short(f.name), 10) + pad(f.desc.slice(0, 18), 19) + pad(s, 13) + pad(!f.sw ? 'routed' : (p ? p.trunk : f.mode === 'trunk') ? 'trunk' : f.avlan, 11) + (s === 'connected' ? 'a-full  a-1000 ' : 'auto    auto   ') + '10/100/1000BaseTX'); } return out.join('\n'); }
  if (c === 'interfaces trunk') { if (!isSw(d)) return swOnly(); const tr = Object.values(st.lports[n]).filter(p => p.trunk && p.up); if (!tr.length) return '(no trunks are up)'; const li = p => p.f.allowed ? fmtList(p.f.allowed) || 'none' : '1-4094', act = p => Object.keys(t.vlans).map(Number).filter(v => st.carries(p, v));
    P('Port        Mode         Encapsulation  Status        Native vlan', ...tr.map(p => pad(short(p.id), 12) + pad(p.f.mode === 'trunk' ? 'on' : 'auto', 13) + '802.1q         ' + 'trunking      ' + p.f.native), '', 'Port        Vlans allowed on trunk', ...tr.map(p => pad(short(p.id), 12) + li(p)), '', 'Port        Vlans allowed and active in management domain', ...tr.map(p => pad(short(p.id), 12) + (fmtList(new Set(act(p))) || 'none')), '', 'Port        Vlans in spanning tree forwarding state and not pruned', ...tr.map(p => pad(short(p.id), 12) + (fmtList(new Set(act(p).filter(v => (st.stpOf(v).ports[n + '|' + p.id] || {}).state === 'FWD'))) || 'none'))); return out.join('\n'); }
  if (w[1] === 'interfaces') { const one = w[2] ? [t.ifs[w[2]]] : ifs; if (!one[0]) return '% Invalid interface';
    if (w[3]) { const f = one[0], p = st.lports[n] && st.lports[n][f.name]; if (!isSw(d)) return swOnly(); return [`Name: ${short(f.name)}`, `Switchport: ${f.sw ? 'Enabled' : 'Disabled'}`, `Administrative Mode: ${f.mode === 'access' ? 'static access' : f.mode === 'dynamic' ? 'dynamic auto' : f.mode}`, `Operational Mode: ${!p || !p.up ? 'down' : p.trunk ? 'trunk' : 'static access'}`, `Negotiation of Trunking: ${f.noneg ? 'Off' : 'On'}`, `Access Mode VLAN: ${f.avlan} (${t.vlans[f.avlan] || 'Inactive'})`, `Trunking Native Mode VLAN: ${f.native} (${t.vlans[f.native] || 'Inactive'})`, `Trunking VLANs Enabled: ${f.allowed ? fmtList(f.allowed) || 'NONE' : 'ALL'}`].join('\n'); }
    for (const f of one) { const s = ifState(net, d, f.name); P(`${f.name} is ${s[0]}, line protocol is ${s[1]}`); if (f.desc) P('  Description: ' + f.desc); if (f.ip !== undefined) P(`  Internet address is ${n2ip(f.ip)}/${mask2len(f.mask)}`); P(`  MTU 1500 bytes, BW ${S.BW(f.name) * 1000} Kbit/sec`, `  Input errors 0, CRC 0, output errors 0`); } return out.join('\n'); }
  if (c === 'vlan brief' || c === 'vlan') { if (!isSw(d)) return swOnly(); P('VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------'); for (const v of Object.keys(t.vlans).map(Number)) { const ps = ifs.filter(f => f.sw && !/^Port/.test(f.name) && f.avlan === v && !f.ch && !(st.lports[n][f.name] ? st.lports[n][f.name].trunk : f.mode === 'trunk')).map(f => short(f.name)); const rows = []; for (let i = 0; i < Math.max(1, ps.length); i += 4) rows.push(ps.slice(i, i + 4).join(', ')); P(pad(v, 5) + pad(t.vlans[v], 33) + pad('active', 10) + rows[0], ...rows.slice(1).map(r => ' '.repeat(48) + r)); } return out.join('\n'); }
  if (c === 'spanning-tree inconsistentports') { if (!isSw(d)) return swOnly(); P('Name                 Interface              Inconsistency', '-------------------- ---------------------- ------------------'); let k = 0; for (const v of Object.keys(t.vlans).map(Number)) for (const [id, p] of Object.entries(st.stpOf(v).ports)) if (id.startsWith(n + '|') && p.note) { k++; P(pad(vl4(v), 21) + pad(id.split('|')[1], 23) + (p.note === '*ROOT_Inc' ? 'Root Inconsistent' : 'Port VLAN ID Mismatch')); } P('', 'Number of inconsistent ports (segments) in the system : ' + k); return out.join('\n'); }
  if (w[1] === 'spanning-tree') { if (!isSw(d)) return swOnly(); const list = w[3] ? [+w[3]] : Object.keys(t.vlans).map(Number); for (const v of list) { if (!t.vlans[v]) { P(`Spanning tree instance(s) for vlan ${v} does not exist.`); continue; } const s = st.stpOf(v), r = s.root[n], me = Object.entries(s.ports).filter(([k]) => k.startsWith(n + '|')); if (!me.length && !w[3]) continue;
      P('', vl4(v), '  Spanning tree enabled protocol rstp', `  Root ID    Priority    ${st.prio(r, v)}`, `             Address     ${net.devs[r].mac}`); if (r === n) P('             This bridge is the root'); else P(`             Cost        ${s.dist[n]}`, `             Port        ${s.rp[n] ? short(s.rp[n].port) : ''}`);
      P('', `  Bridge ID  Priority    ${st.prio(n, v)}  (priority ${st.prio(n, v) - v} sys-id-ext ${v})`, `             Address     ${d.mac}`, '', 'Interface           Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- --------------------------------'); me.sort((a, b) => ifSort(a[0].split('|')[1], b[0].split('|')[1])).forEach(([k, p], i) => P(pad(short(k.split('|')[1]), 20) + pad(p.role, 5) + pad(p.state, 4) + pad(p.cost, 10) + pad('128.' + (i + 1), 9) + 'P2p ' + (p.p.f.portfast ? 'Edge ' : '') + (p.note || ''))); } return out.join('\n') || 'No spanning tree instance exists.'; }
  if (c === 'etherchannel summary') { if (!isSw(d)) return swOnly(); const b = st.bundle[n]; P('Flags:  D - down        P - bundled in port-channel', '        I - stand-alone s - suspended', '        S - Layer2      U - in use', '', 'Group  Port-channel  Protocol    Ports', '------+-------------+-----------+-----------------------------------------------'); for (const g in b) { const up = (st.lports[n]['Port-channel' + g] || {}).up; P(pad(g, 7) + pad(`Po${g}(S${up ? 'U' : 'D'})`, 14) + pad(b[g][0].f.ch.mode === 'on' ? '-' : 'LACP', 12) + b[g].map(m => short(m.f.name) + (m.good ? '(P)' : m.up ? '(s)' : '(D)')).join('  ')); } return out.join('\n'); }
  if (c === 'mac address-table') { if (!isSw(d)) return swOnly(); P('          Mac Address Table', '-------------------------------------------', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----'); for (const h of Object.values(net.devs)) if (isHost(h)) { const s = st.segment(h.name, 'eth0'), l = st.link[h.name + '|eth0']; if (!l || !l.up || !isSw(net.devs[l.peer[0]])) continue; const v = st.t[l.peer[0]].ifs[l.peer[1]].avlan; if (l.peer[0] === n) { if (!st.blockedPort[n + '|' + l.peer[1]]) P(pad(lpad(v, 4), 8) + pad(h.mac, 18) + pad(t.ifs[l.peer[1]].psec ? 'STATIC' : 'DYNAMIC', 12) + short(l.peer[1])); continue; }
      const e = s.find(e => e.path.includes(n)); if (e) { const prev = e.path[e.path.indexOf(n) - 1], p = Object.values(st.lports[n]).find(p => p.up && p.peer[0] === prev && (st.stpOf(v).ports[n + '|' + p.id] || {}).state === 'FWD'); if (p) P(pad(lpad(v, 4), 8) + pad(h.mac, 18) + pad('DYNAMIC', 12) + short(p.id)); } } return out.join('\n'); }
  if (c === 'port-security') { if (!isSw(d)) return swOnly(); P('Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action', '---------------------------------------------------------------------------'); for (const f of ifs) if (f.psec) P(pad(short(f.name), 13) + pad(f.psec.max, 15) + pad((d.rt.mac[f.name] || []).length, 13) + pad(d.rt.viol[f.name] || 0, 19) + f.psec.viol[0].toUpperCase() + f.psec.viol.slice(1)); return out.join('\n'); }
  if (c.startsWith('port-security interface')) { const f = t.ifs[w[3]]; if (!f) return '% Invalid interface'; const a = d.rt.mac[f.name] || [], er = d.rt.err[f.name]; return [`Port Security              : ${f.psec ? 'Enabled' : 'Disabled'}`, `Port Status                : ${er ? 'Secure-shutdown' : (st.link[n + '|' + f.name] || {}).up ? 'Secure-up' : 'Secure-down'}`, `Violation Mode             : ${f.psec ? f.psec.viol[0].toUpperCase() + f.psec.viol.slice(1) : '-'}`, `Maximum MAC Addresses      : ${f.psec ? f.psec.max : '-'}`, `Total MAC Addresses        : ${a.length}`, `Sticky MAC Addresses       : ${f.psec && f.psec.sticky ? a.length + ' (' + a.join(', ') + ')' : 0}`, `Last Source Address:Vlan   : ${d.rt.viol[f.name + 'm'] || a[0] || '0000.0000.0000'}:${f.avlan}`, `Security Violation Count   : ${d.rt.viol[f.name] || 0}`].join('\n'); }
  if (c.startsWith('ip route')) { const rib = st.rib[n] || []; if (w[3]) { const r = S.lookup(rib, ip2n(w[3])); return r ? `Routing entry for ${n2ip(r.p)}/${r.l}\n  Known via "${r.code[0] === 'O' ? 'ospf ' + t.ospf.pid : r.code === 'S' ? 'static' : 'connected'}", distance ${r.ad}, metric ${r.m}\n  ` + r.nh.map(h => `* ${h.ip ? n2ip(h.ip) + ', ' : 'directly connected, '}via ${h.if}`).join('\n  ') : '% Network not in table'; }
    if (!t.routing) return t.gw ? `Default gateway is ${n2ip(t.gw)}` : 'Default gateway is not set'; const df = rib.find(r => r.l === 0); P('Codes: L - local, C - connected, S - static, O - OSPF, E2 - OSPF external type 2', '       * - candidate default', '', df && df.nh[0].ip ? `Gateway of last resort is ${n2ip(df.nh[0].ip)} to network 0.0.0.0` : 'Gateway of last resort is not set', ''); for (const r of rib) { const code = pad(r.code === 'S' && r.l === 0 ? 'S*' : r.code, 9), net4 = `${n2ip(r.p)}/${r.l}`; if (r.code === 'C') { P(code + net4 + ` is directly connected, ${r.nh[0].if}`); if (r.l < 32) P(pad('L', 9) + n2ip(t.ifs[r.nh[0].if].ip) + `/32 is directly connected, ${r.nh[0].if}`); } else r.nh.forEach((h, i) => P((i ? ' '.repeat(9 + net4.length) : code + net4) + ` [${r.ad}/${r.m}] via ${n2ip(h.ip)}, ${h.if}`)); } return out.join('\n'); }
  if (c === 'ip protocols') { const o = t.ospf; if (!o) return 'No routing protocol is configured.'; const oi = st.oIf[n] || {}; return [`Routing Protocol is "ospf ${o.pid}"`, `  Router ID ${o.rid === undefined ? '0.0.0.0' : n2ip(o.rid)}`, '  Routing for Networks:', ...o.nets.map(x => `    ${n2ip(x[0])} ${n2ip(x[1])} area ${x[2]}`), '  Passive Interface(s):', ...ifs.filter(f => f.ip !== undefined && (o.passDef ? !o.active.has(f.name) : o.pass.has(f.name))).map(f => '    ' + f.name), '  Distance: (default is 110)'].join('\n') + (Object.keys(oi).length ? '' : '\n  (no interfaces match a network statement)'); }
  if (c === 'ip ospf neighbor') { const a = st.adj[n]; if (!a) return t.ospf ? '' : '% OSPF: no process is running'; P('Neighbor ID     Pri   State           Dead Time   Address         Interface', ...a.map(x => pad(n2ip(x.rid), 16) + '  1   ' + pad('FULL/' + (x.rid > t.ospf.rid ? 'DR' : 'BDR'), 16) + '00:00:3' + (x.rid % 9) + '    ' + pad(n2ip(x.ip), 16) + x.if)); return out.join('\n'); }
  if (c === 'ip ospf interface brief') { P('Interface    PID   Area            IP Address/Mask    Cost  State  Nbrs', ...Object.entries(st.oIf[n] || {}).map(([i, x]) => pad(short(i), 13) + pad(t.ospf.pid, 6) + pad(x.area, 16) + pad(n2ip(x.f.ip) + '/' + mask2len(x.f.mask), 19) + pad(/^Loop/.test(i) ? 1 : x.cost, 6) + pad(/^Loop/.test(i) ? 'LOOP' : x.passive ? 'PASV' : 'DR', 7) + st.adj[n].filter(a => a.if === i).length)); return out.join('\n'); }
  if (c === 'standby brief') { P('                     P indicates configured to preempt.', '                     |', 'Interface   Grp  Pri P State   Active          Standby         Virtual IP'); for (const [k, h] of Object.entries(st.hsrp)) if (h.dev === n) P(pad(short(h.if), 12) + pad(h.g.g, 5) + pad(h.g.prio, 4) + (h.g.preempt ? 'P ' : '  ') + pad(h.state, 8) + pad(!h.active ? 'unknown' : h.active.dev === n ? 'local' : n2ip(h.active.f.ip), 16) + pad(!h.standby ? 'unknown' : h.standby.dev === n ? 'local' : n2ip(h.standby.f.ip), 16) + n2ip(h.g.ip)); return out.join('\n'); }
  if (/^(ip )?access-lists/.test(c)) { const want = w[1] === 'access-lists' && w[2]; for (const a of Object.values(t.acls)) { if (want && a.name !== want) continue; P(`${a.ext ? 'Extended' : 'Standard'} IP access list ${a.name}`); for (const x of numbered(a.node.kids)) P(`    ${x.seq} ${x.node.line}` + (x.node.hits ? ` (${x.node.hits} matches)` : '')); } return out.join('\n'); }
  if (c === 'ip nat translations') { P('Pro Inside global         Inside local          Outside local         Outside global'); for (const s of t.natStatic) P('--- ' + pad(n2ip(s.g), 22) + pad(n2ip(s.l), 22) + pad('---', 22) + '---'); for (const x of d.rt.nat) P(pad(x.proto, 4) + pad(n2ip(x.g) + ':' + x.port, 22) + pad(n2ip(x.l) + ':' + x.port, 22) + pad(n2ip(x.r), 22) + n2ip(x.r)); return out.join('\n'); }
  if (c === 'ip nat statistics') return [`Total active translations: ${t.natStatic.length + d.rt.nat.length} (${t.natStatic.length} static, ${d.rt.nat.length} dynamic; ${d.rt.nat.length} extended)`, 'Outside interfaces:', '  ' + ifs.filter(f => f.nat === 'outside').map(f => f.name).join(', '), 'Inside interfaces:', '  ' + ifs.filter(f => f.nat === 'inside').map(f => f.name).join(', '), 'Dynamic mappings:', ...t.natList.map(l => `  access-list ${l.acl} interface ${l.ifn}`)].join('\n');
  if (c === 'ip dhcp binding') { P('IP address       Client-ID/Hardware address   Lease expiration        Type', ...st.leases.filter(l => l.srv === n).map(l => pad(n2ip(l.ip), 17) + pad(l.mac, 29) + pad('in 24 hours', 24) + 'Automatic')); return out.join('\n'); }
  if (c === 'ip dhcp pool') { for (const p of t.pools) { const size = inv(p.mask) - 1; P(`Pool ${p.name} :`, ` Network                        : ${n2ip(p.net)} ${n2ip(p.mask)}`, ` Total addresses                : ${size}`, ` Leased addresses               : ${st.leases.filter(l => l.srv === n && l.pool === p.name).length}`, ` Excluded addresses             : ${t.excluded.reduce((a, [lo, hi]) => a + Math.max(0, Math.min(hi, p.net + inv(p.mask) - 1) - Math.max(lo, p.net + 1) + 1), 0)}`, ` Default router                 : ${p.gw === undefined ? 'not set' : n2ip(p.gw)}`, ` DNS server                     : ${p.dns ? n2ip(p.dns) : 'not set'}`); } return out.join('\n') || 'No DHCP pools are configured.'; }
  if (c === 'ip arp' || c === 'arp') { P('Protocol  Address          Age (min)  Hardware Addr   Type   Interface'); for (const f of ifs) if (f.ip !== undefined && st.ifUp(n, f.name) && !/^Loop/.test(f.name)) { P('Internet  ' + pad(n2ip(f.ip), 17) + pad('-', 11) + pad(d.mac, 16) + 'ARPA   ' + f.name); for (const e of st.segment(n, f.name)) { const x = net.devs[e.dev], ip = isHost(x) ? (S.hostIp(x) || {}).ip : st.t[e.dev].ifs[e.if].ip; if (ip !== undefined) P('Internet  ' + pad(n2ip(ip), 17) + pad('4', 11) + pad(x.mac, 16) + 'ARPA   ' + f.name); } } return out.join('\n'); }
  if (c === 'cdp neighbors') { P('Device ID        Local Intrfce     Holdtme    Capability  Platform         Port ID'); for (const k in st.link) { const [a, i] = k.split('|'), l = st.link[k], p = net.devs[l.peer[0]]; if (a !== n || !l.up || isHost(p)) continue; P(pad(p.name, 17) + pad(short(i), 18) + pad(150, 11) + pad(p.kind === 'router' ? 'R' : p.kind === 'l3' ? 'R S' : 'S', 12) + pad(S.MODELS[p.kind].model, 17) + short(l.peer[1])); } return out.join('\n'); }
  if (c === 'logging') return ['Syslog logging: enabled', `    Trap logging: level informational`, '', 'Log Buffer (4096 bytes):', '', ...d.rt.log.map(([m, x]) => `*Dec 20 ${clock(m)}:00: ${x}`)].join('\n');
  if (c === 'clock') return `*${clock(net.clock)}:00.000 UTC`;
  if (c === 'version') return `Simulated IOS-style software, version ${S.MODELS[d.kind].os}\n${n} platform: ${S.MODELS[d.kind].model}\n(This is a training simulator, not Cisco software.)`;
  return '% Not available in this simulator';
}

// ---------- sessions ----------
const newSession = name => ({ dev: name, mode: 'exec', hist: [] });
const promptOf = (net, s) => { const d = net.devs[s.dev]; if (isHost(d)) return `${d.name}> `; const h = (d.cfg.find(c => c.line.startsWith('hostname ')) || { line: 'hostname ' + d.name }).line.slice(9);
  return h + { exec: s.user ? '>' : '#', conf: '(config)#', if: s.ifs && s.ifs.length > 1 ? '(config-if-range)#' : '(config-if)#', vlan: '(config-vlan)#', router: '(config-router)#', dhcp: '(dhcp-config)#', acl: s.std ? '(config-std-nacl)#' : '(config-ext-nacl)#', line: '(config-line)#' }[s.mode] + ' '; };

const pingOut = (net, from, r, ip) => { const ok = r.ok; return `Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ${n2ip(ip)}, timeout is 2 seconds:\n${ok ? '!!!!!' : /noroute|acl|nat/.test(r.code || '') && r.at !== from && r.leg === 'out' ? 'U.U.U' : '.....'}\nSuccess rate is ${ok ? 100 : 0} percent (${ok ? 5 : 0}/5)`; };

// returns {out, cost (minutes), flow?, changed?, clear?}
function exec(net, ses, raw) {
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
  const toks = tokenize(line), m = match('exec', toks);
  if (m.err) return { out: m.err === 'incomplete' ? '% Incomplete command.' : m.err === 'ambiguous' ? `% Ambiguous command:  "${line}"` : match('conf', toks).err ? (match('if', toks).err ? caret(line, toks, m.pos, ses) : "% That command belongs in interface mode: 'configure terminal', then 'interface ...'") : "% That command belongs in configuration mode: type 'configure terminal' first", cost: 0, bad: true };
  const w = m.words;
  if (w[0] === 'show') { if (w[1] === 'history') return { out: ses.hist.slice(-15).map(h => '  ' + h).join('\n'), cost: 0 }; let out = show(net, d, w);
    if (filt) { const L = out.split('\n'), re = new RegExp(filt[1].replace(/[.*+?^${}()|[\]\\]/g, x => x === '|' ? '|' : '\\' + x), 'i'); if ('include'.startsWith(filt[0])) out = L.filter(x => re.test(x)).join('\n'); else if ('exclude'.startsWith(filt[0])) out = L.filter(x => !re.test(x)).join('\n'); else if ('begin'.startsWith(filt[0])) { const i = L.findIndex(x => re.test(x)); out = i < 0 ? '' : L.slice(i).join('\n'); } else if ('section'.startsWith(filt[0])) { let on = false; out = L.filter(x => { if (x[0] !== ' ') on = re.test(x); return on; }).join('\n'); } }
    return { out, cost: 1 }; }
  if (w[0] === 'enable') { ses.user = false; return { out: '', cost: 0 }; } if (w[0] === 'disable') { ses.user = true; return { out: '', cost: 0 }; }
  if (w[0] === 'configure') { ses.mode = 'conf'; return { out: 'Enter configuration commands, one per line.  End with CNTL/Z.', cost: 0 }; }
  if (w[0] === 'write' || w[0] === 'copy') { d.startup = JSON.stringify(d.cfg); d.dirty = false; return { out: 'Building configuration...\n[OK]', cost: 1 }; }
  if (w[0] === 'reload') { d.cfg = JSON.parse(d.startup); d.rt.err = {}; d.rt.mac = {}; d.rt.viol = {}; d.rt.nat = []; d.rt.log = []; d.dirty = false; ses.mode = 'exec'; S.solve(net); return { out: `${d.name} restarted with its saved configuration. Anything you had not saved is gone.`, cost: 8, changed: true, outage: true }; }
  if (w[0] === 'clear') { if (w[1] === 'port-security') { if (w[4]) { d.rt.mac[w[4]] = []; } else d.rt.mac = {}; S.solve(net); } if (w[1] === 'logging') d.rt.log = []; if (w[2] === 'nat') d.rt.nat = []; return { out: '', cost: 1, changed: true }; }
  if (w[0] === 'ping' || w[0] === 'traceroute') { let ip = ip2n(w[1]); if (ip === null && net.dns[w[1].toLowerCase()]) ip = ip2n(net.dns[w[1].toLowerCase()]); if (ip === null) return { out: '% Unrecognized host or address.', cost: 0 };
    const f = w[3] && net.S.t[d.name].ifs[w[3]]; if (w[3] && (!f || f.ip === undefined)) return { out: '% Invalid source interface', cost: 0 }; const r = S.flow(net, d.name, ip, { src: f ? f.ip : undefined });
    return { out: w[0] === 'ping' ? pingOut(net, d.name, r, ip) : trOut(net, r, ip), cost: 1, flow: r }; }
  if (w[0] === 'ssh') return sshOut(net, d.name, ip2n(w[3]));
  if (w[0] === 'exit' || w[0] === 'logout' || w[0] === 'end') return { out: '', cost: 0 };
  return { out: '', cost: 1 };
}
function trOut(net, r, ip) { const o = [`Tracing the route to ${n2ip(ip)}`]; (r.hops || []).forEach((h, i) => o.push(`  ${i + 1} ${h.ip ? n2ip(h.ip) : h.dev} 1 msec 1 msec 1 msec`)); if (r.ok && (!r.hops.length || r.hops[r.hops.length - 1].dev !== r.at)) o.push(`  ${r.hops.length + 1} ${n2ip(ip)} 1 msec 1 msec 1 msec`); if (!r.ok) o.push(`  ${(r.hops || []).length + 1} *  *  *`); return o.join('\n'); }
function sshOut(net, from, ip) { const r = S.flow(net, from, ip, { proto: 'tcp', dport: 22 }); return { out: r.ok ? `Connected to ${r.at}. Password accepted. (Session test only: click the device to open its console.)` : r.code === 'vty' || r.code === 'closed' ? '% Connection refused by remote host' : '% Connection timed out; remote host not responding', cost: 1, flow: r }; }

const HOSTHELP = `ipconfig                      show this computer's address
ipconfig /renew               ask DHCP for an address again
ipconfig /static IP MASK GW DNS   set a fixed address (GW and DNS optional)
ipconfig /dhcp                go back to automatic addressing
ping HOST        tracert HOST        nslookup NAME
browse NAME      ssh ADDRESS         arp -a`;
function hostCmd(net, ses, d, line) {
  const w = line.split(/\s+/), c = w[0].toLowerCase(), h = S.hostIp(d);
  if (c === '?' || c === 'help') return { out: HOSTHELP, cost: 0 };
  if (c === 'ipconfig' || c === 'ip') { const a = (w[1] || '').toLowerCase();
    if (a === '/static') { if (ip2n(w[2]) === null || ip2n(w[3]) === null || mask2len(ip2n(w[3])) < 0) return { out: 'Usage: ipconfig /static 192.168.1.10 255.255.255.0 192.168.1.1 192.168.1.1', cost: 0 }; Object.assign(d.host, { dhcp: false, ip: w[2], mask: w[3], gw: ip2n(w[4]) === null ? '' : w[4], dns: ip2n(w[5]) === null ? '' : w[5] }); S.solve(net); return Object.assign(hostCmd(net, ses, d, 'ipconfig'), { changed: true }); }
    if (a === '/dhcp') { d.host.dhcp = true; S.solve(net); return Object.assign(hostCmd(net, ses, d, 'ipconfig'), { changed: true }); }
    if (a === '/renew') S.solve(net); const n = S.hostIp(d);
    if (!net.S.ifUp(d.name, 'eth0')) return { out: 'Ethernet adapter:\n   Media State . . . . . . . : Media disconnected', cost: 1 };
    return { out: ['Ethernet adapter:', `   Physical Address. . . . . : ${d.mac}`, `   DHCP Enabled. . . . . . . : ${d.host.dhcp ? 'Yes' : 'No'}`, `   IPv4 Address. . . . . . . : ${n ? n2ip(n.ip) : '169.254.' + (parseInt(d.mac.slice(-2), 16)) + '.17   (self-assigned: no DHCP answer)'}`, `   Subnet Mask . . . . . . . : ${n ? n2ip(n.mask) : '255.255.0.0'}`, `   Default Gateway . . . . . : ${n && n.gw ? n2ip(n.gw) : ''}`, `   DNS Server. . . . . . . . : ${n && n.dns ? n2ip(n.dns) : ''}`].join('\n'), cost: 1 }; }
  if (c === 'arp') { const o = net.S.segment(d.name, 'eth0').map(e => { const x = net.devs[e.dev], ip = isHost(x) ? (S.hostIp(x) || {}).ip : net.S.t[e.dev].ifs[e.if].ip; return ip === undefined ? null : '  ' + pad(n2ip(ip), 18) + x.mac + '   dynamic'; }).filter(Boolean); return { out: ['  Internet Address  Physical Address', ...o].join('\n'), cost: 1 }; }
  if (!w[1]) return { out: ['ping', 'tracert', 'nslookup', 'browse', 'ssh'].includes(c) ? `Usage: ${c} NAME-OR-ADDRESS` : `'${w[0]}' is not recognized. Type help to see what this computer can do.`, cost: 0, bad: true };
  if (c === 'nslookup') { const r = S.resolve(net, d.name, w[1]); return { out: r.err ? `*** Request failed: ${r.err}` : `Server:  ${n2ip(h.dns)}\nName:    ${w[1]}\nAddress: ${n2ip(r.ip)}`, cost: 1, flow: r.f }; }
  if (c === 'browse' || c === 'curl' || c === 'http') { const r = S.browse(net, d.name, w[1].replace(/^https?:\/\//, '').replace(/\/.*$/, '')); return { out: r.ok ? `HTTP/1.1 200 OK   (${w[1]} loaded)` : r.code === 'dns' ? `Can't open ${w[1]}: ${r.why}` : `Can't open ${w[1]}: connection timed out`, cost: 1, flow: r }; }
  if (c === 'ping' || c === 'tracert' || c === 'traceroute') { const q = S.resolve(net, d.name, w[1]); if (q.err) return { out: ip2n(w[1]) === null ? `Ping request could not find host ${w[1]}. ${q.err}.` : q.err, cost: 1, flow: q.f || { ok: false, path: [d.name], at: d.name, why: q.err } }; const r = S.flow(net, d.name, q.ip);
    if (c !== 'ping') return { out: trOut(net, r, q.ip), cost: 1, flow: r }; const miss = r.leg === 'out' && ['noroute', 'nogw'].includes(r.code) ? 'Destination host unreachable.' : r.code === 'noip' || r.code === 'link' ? 'PING: transmit failed. General failure.' : 'Request timed out.';
    return { out: [`Pinging ${n2ip(q.ip)} with 32 bytes of data:`, ...Array(4).fill(r.ok ? `Reply from ${n2ip(q.ip)}: bytes=32 time<1ms TTL=${128 - r.hops.length}` : miss), '', `Packets: Sent = 4, Received = ${r.ok ? 4 : 0}, Lost = ${r.ok ? 0 : 4} (${r.ok ? 0 : 100}% loss)`].join('\n'), cost: 1, flow: r }; }
  if (c === 'ssh') { const ip = ip2n(w[1].replace(/^.*@/, '')); return ip === null ? { out: 'Usage: ssh 10.0.0.1', cost: 0 } : sshOut(net, d.name, ip); }
  return { out: `'${w[0]}' is not recognized. Type help to see what this computer can do.`, cost: 0, bad: true };
}
function help(net, ses, line) { const d = net.devs[ses.dev]; if (isHost(d)) return HOSTHELP; const o = options(ses.mode, line); const names = { '<if>': 'interface, for example gi1/0/1', '<n>': 'number', '<ip>': 'A.B.C.D', '<w>': 'WORD', '<vl>': 'VLAN list, for example 10,20', '<...>': 'LINE' }; return o.list.map(x => '  ' + (names[x] || x)).concat(o.cr ? ['  <cr>'] : []).join('\n') || '% Unrecognized command'; }
function complete(net, ses, line) { if (isHost(net.devs[ses.dev])) return line; const o = options(ses.mode, line), kw = o.list.filter(x => x[0] !== '<'); if (!o.cur || kw.length !== 1) return line; return line.slice(0, line.length - o.cur.length) + kw[0] + ' '; }
// type several commands at once (missions, tests, the designer)
function script(net, name, text) { const s = newSession(name), errs = []; if (!isHost(net.devs[name])) { s.mode = 'conf'; } for (const l of text.trim().split('\n')) { const r = exec(net, s, l.trim()); if (r.bad) errs.push(`${name}: ${l.trim()} -> ${r.out}`); } return errs; }

const api = { exec, load, newSession, promptOf, help, complete, script, runCfg, clock, GRAMMAR: G };
if (typeof module !== 'undefined') module.exports = api; root.Cli = api;
})(typeof window !== 'undefined' ? window : globalThis);

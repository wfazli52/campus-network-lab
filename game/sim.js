/* Network simulator: turns device configs + cabling into live state.
   Everything is recomputed from the configuration by solve(), so any fix that
   would work on real gear works here; there are no scripted answers. */
(function (root) {
'use strict';

// ---------- IPv4 helpers ----------
const ip2n = s => { const p = String(s).split('.'); if (p.length !== 4) return null; let n = 0;
  for (const x of p) { if (!/^\d{1,3}$/.test(x) || +x > 255) return null; n = n * 256 + +x; } return n; };
const n2ip = n => [24, 16, 8, 0].map(b => Math.floor(n / 2 ** b) % 256).join('.');
const and = (a, b) => (a & b) >>> 0;
const inv = m => (~m) >>> 0;
const len2mask = l => l === 0 ? 0 : (0xffffffff << (32 - l)) >>> 0;
const mask2len = m => { let l = 0; while (l < 32 && (m & (1 << (31 - l)))) l++; return len2mask(l) === m ? l : -1; };
const wcMatch = (addr, base, wild) => and(addr, inv(wild)) === and(base, inv(wild));
const PORTS = { domain: 53, www: 80, bootps: 67, bootpc: 68, telnet: 23, ftp: 21, ntp: 123, syslog: 514, tftp: 69, smtp: 25, snmp: 161 };

// ---------- names ----------
const IFTYPES = [['FastEthernet', 'Fa', 1], ['GigabitEthernet', 'Gi', 1], ['TenGigabitEthernet', 'Te', 1],
  ['Port-channel', 'Po', 2], ['Loopback', 'Lo', 1], ['Vlan', 'Vl', 1]];
function parseIf(s) {
  const m = /^([a-z-]+)\s*(\d+(?:\/\d+)*(?:\.\d+)?)$/i.exec(s.trim()); if (!m) return null;
  const t = IFTYPES.find(([n, , min]) => m[1].length >= min && n.toLowerCase().startsWith(m[1].toLowerCase()));
  return t ? t[0] + m[2] : null;
}
const short = n => { for (const [l, s] of IFTYPES) if (n.startsWith(l)) return s + n.slice(l.length); return n; };
const parseList = s => { const r = new Set(); for (const p of String(s).split(',')) { const [a, b] = p.split('-').map(Number);
  if (!a) continue; for (let i = a; i <= (b || a) && i <= 4094; i++) r.add(i); } return r; };
const fmtList = set => { const a = [...set].sort((x, y) => x - y), o = []; for (let i = 0; i < a.length; i++) {
  let j = i; while (a[j + 1] === a[j] + 1) j++; o.push(j > i + 1 ? a[i] + '-' + a[j] : a.slice(i, j + 1).join(',')); i = j; } return o.join(','); };
const ifSort = (a, b) => { const k = n => [IFTYPES.findIndex(t => n.startsWith(t[0])), ...n.replace(/^[^\d]+/, '').split(/[/.]/).map(Number)];
  const x = k(a), y = k(b); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

// ---------- hardware ----------
const seq = (p, a, b) => Array.from({ length: b - a + 1 }, (_, i) => p + (a + i));
const MODELS = {
  router: { model: 'ISR4331', os: '16.9', ports: seq('GigabitEthernet0/0/', 0, 2) },
  l3: { model: 'WS-C3650-24PS', os: '16.3', ports: [...seq('GigabitEthernet1/0/', 1, 24), ...seq('GigabitEthernet1/1/', 1, 4)] },
  l2: { model: 'WS-C2960-24TT-L', os: '15.0', ports: [...seq('FastEthernet0/', 1, 24), ...seq('GigabitEthernet0/', 1, 2)] },
  pc: { model: 'PC', ports: ['eth0'] }, server: { model: 'Server', ports: ['eth0'] },
};
const isHost = d => d.kind === 'pc' || d.kind === 'server';
const isSw = d => d.kind === 'l2' || d.kind === 'l3';
let macSeed = 0;
const macOf = n => { const h = (0x1000 + n * 0x9e5b) & 0xffff, g = (n * 0x3c6f + 0x51) & 0xffff;
  return '00' + (0x50 + n % 40).toString(16) + '.' + h.toString(16).padStart(4, '0') + '.' + g.toString(16).padStart(4, '0'); };

function newDevice(name, kind, extra) {
  const d = Object.assign({ name, kind, on: true, x: 0, y: 0, mac: macOf(++macSeed) }, extra);
  d.rt = { err: {}, mac: {}, viol: {}, log: [], nat: [], hits: {} };
  if (isHost(d)) d.host = Object.assign({ dhcp: d.kind === 'pc', ip: '', mask: '', gw: '', dns: '' }, d.host);
  else {
    d.cfg = [{ line: 'hostname ' + name }];
    for (const p of MODELS[kind].ports) d.cfg.push({ line: 'interface ' + p, kids: kind === 'router' ? [{ line: 'shutdown' }] : [] });
    if (isSw(d)) d.cfg.push({ line: 'interface Vlan1', kids: [{ line: 'shutdown' }] });
    d.startup = JSON.stringify(d.cfg);
  }
  return d;
}
const newNet = () => ({ devs: {}, links: [], clock: 0 });
const kidsOf = (d, header) => { const s = d.cfg.find(c => c.line === header); return s && s.kids; };

// ---------- config -> typed settings ----------
function parseAce(text) { // returns {act,proto,s,sw,sp,d,dw,dp,log} or null
  const t = text.trim().split(/\s+/); let i = 0;
  const act = t[i++]; if (act !== 'permit' && act !== 'deny') return null;
  const e = { act, proto: 'ip', est: false, it: null, s: 0, sw: 0xffffffff, d: 0, dw: 0xffffffff, sp: null, dp: null, log: false };
  const addr = std => { if (t[i] === 'any') { i++; return [0, 0xffffffff]; }
    if (t[i] === 'host') { const a = ip2n(t[i + 1]); i += 2; return a === null ? null : [a, 0]; }
    const a = ip2n(t[i]); if (a === null) return null; i++;
    const w = ip2n(t[i]); if (w === null) return std ? [a, 0] : null; i++; return [a, w]; };
  const port = () => { if (t[i] !== 'eq') return null; const v = PORTS[t[i + 1]] || +t[i + 1]; i += 2; return v || NaN; };
  e.ext = /^(ip|tcp|udp|icmp|ospf)$/.test(t[i]);
  if (e.ext) e.proto = t[i++];
  const s = addr(!e.ext); if (!s) return null; [e.s, e.sw] = s;
  if (e.ext) { e.sp = port(); const d = addr(); if (!d) return null; [e.d, e.dw] = d; e.dp = port();
    if (Number.isNaN(e.sp) || Number.isNaN(e.dp)) return null; }
  for (; i < t.length; i++) {
    if (t[i] === 'log') e.log = true;
    else if (t[i] === 'established' && e.proto === 'tcp') e.est = true;
    else if (e.proto === 'icmp' && !e.it && /^(echo|echo-reply|unreachable|time-exceeded)$/.test(t[i])) e.it = t[i];
    else return null; }
  return i === t.length ? e : null;
}

function typed(d) {
  const s = { ifs: {}, vlans: { 1: 'default' }, stp: {}, acls: {}, pools: [], excluded: [], statics: [], natList: [], natStatic: [], ospf: null, vty: { login: 'line' }, users: {}, sshKey: 0, snoop: { on: false, vlans: new Set() }, lldp: false, cdp: true };
  s.routing = d.kind === 'router';
  for (const c of d.cfg) {
    const L = c.line, t = L.split(' '), kids = c.kids || [];
    if (t[0] === 'hostname') s.hostname = t[1];
    else if (L === 'ip routing') s.routing = true;
    else if (/^username /.test(L)) { const u = /^username (\S+)(?: privilege (\d+))?(?: (secret|password) (.+))?$/.exec(L); if (u) s.users[u[1]] = { priv: +(u[2] || 1), type: u[3] || 'none', pw: u[4] || '' }; }
    else if (/^crypto key generate rsa/.test(L)) s.sshKey = +(/modulus (\d+)/.exec(L) || [0, 1024])[1];
    else if (/^ip domain-name /.test(L)) s.domain = t[2];
    else if (/^ip ssh version /.test(L)) s.sshVer = +t[3];
    else if (/^enable secret /.test(L)) s.enable = true;
    else if (L === 'ip dhcp snooping') s.snoop.on = true;
    else if (/^ip dhcp snooping vlan /.test(L)) { for (const v of parseList(t[4])) s.snoop.vlans.add(v); }
    else if (L === 'lldp run') s.lldp = true;
    else if (L === 'no cdp run') s.cdp = false;
    else if (/^vlan \d/.test(L)) { for (const v of parseList(t[1])) s.vlans[v] = (kids.find(k => k.line.startsWith('name ')) || { line: 'name VLAN' + String(v).padStart(4, '0') }).line.slice(5); }
    else if (/^spanning-tree vlan \S+ priority/.test(L)) { for (const v of parseList(t[2])) s.stp[v] = +t[4]; }
    else if (t[0] === 'interface') {
      const name = t[1], f = { name, shut: false, desc: '', sw: isSw(d) && /^(Fast|Gig|Ten|Port)/.test(name), mode: 'dynamic', avlan: 1, native: 1, allowed: null, helpers: [], hsrp: {}, psec: null };
      let ps = { max: 1, viol: 'shutdown', sticky: false }, pson = false;
      for (const k of kids) {
        const l = k.line, w = l.split(' ');
        if (l === 'shutdown') f.shut = true;
        else if (w[0] === 'description') f.desc = l.slice(12);
        else if (l === 'no switchport') f.sw = false;
        else if (l.startsWith('switchport mode ')) f.mode = w[2];
        else if (l.startsWith('switchport access vlan ')) f.avlan = +w[3];
        else if (l.startsWith('switchport trunk native vlan ')) f.native = +w[4];
        else if (l.startsWith('switchport trunk allowed vlan ')) f.allowed = w[4] === 'all' ? null : w[4] === 'none' ? new Set() : parseList(w[4]);
        else if (l === 'switchport nonegotiate') f.noneg = true;
        else if (l === 'switchport port-security') pson = true;
        else if (l.startsWith('switchport port-security maximum ')) ps.max = +w[3];
        else if (l.startsWith('switchport port-security violation ')) ps.viol = w[3];
        else if (l === 'switchport port-security mac-address sticky') ps.sticky = true;
        else if (l.startsWith('ip address ')) { f.ip = ip2n(w[2]); f.mask = ip2n(w[3]); }
        else if (l.startsWith('ip helper-address ')) f.helpers.push(ip2n(w[2]));
        else if (l.startsWith('ip access-group ')) f['acl' + w[3]] = w[2];
        else if (/^ip nat (inside|outside)$/.test(l)) f.nat = w[2];
        else if (/^ip ospf cost /.test(l)) f.cost = +w[3];
        else if (/^ip ospf hello-interval /.test(l)) f.hello = +w[3];
        else if (/^standby \d+ /.test(l)) { const g = f.hsrp[w[1]] = f.hsrp[w[1]] || { g: +w[1], prio: 100 };
          if (w[2] === 'ip') g.ip = ip2n(w[3]); if (w[2] === 'priority') g.prio = +w[3]; if (w[2] === 'preempt') g.preempt = true; }
        else if (l.startsWith('encapsulation dot1q ')) { f.dot1q = +w[2]; f.isNative = w[3] === 'native'; }
        else if (l.startsWith('channel-group ')) f.ch = { g: +w[1], mode: w[3] };
        else if (l === 'spanning-tree guard root') f.rootGuard = true;
        else if (l === 'ip dhcp snooping trust') f.trust = true;
        else if (/^ip dhcp snooping limit rate /.test(l)) f.rate = +w[5];
        else if (/^switchport voice vlan /.test(l)) f.voice = +w[3];
        else if (l === 'no cdp enable') f.noCdp = true;
        else if (/^duplex /.test(l)) f.duplex = w[1];
        else if (/^speed /.test(l)) f.speed = w[1];
        else if (l === 'spanning-tree portfast') f.portfast = true;
        else if (l === 'spanning-tree bpduguard enable') f.bpduguard = true;
      }
      if (pson) f.psec = ps;
      s.ifs[name] = f;
    }
    else if (/^router ospf /.test(L)) {
      const o = s.ospf = { pid: +t[2], nets: [], passDef: false, pass: new Set(), active: new Set(), ref: 100 };
      for (const k of kids) { const w = k.line.split(' ');
        if (w[0] === 'router-id') o.rid = ip2n(w[1]);
        else if (w[0] === 'network') o.nets.push([ip2n(w[1]), ip2n(w[2]), w[4]]);
        else if (k.line === 'passive-interface default') o.passDef = true;
        else if (w[0] === 'passive-interface') o.pass.add(w[1]);
        else if (k.line.startsWith('no passive-interface')) o.active.add(w[2]);
        else if (w[0] === 'auto-cost') o.ref = +w[2];
        else if (w[0] === 'default-information') { o.dflt = true; o.always = w[2] === 'always'; } }
    }
    else if (/^ip access-list /.test(L)) s.acls[t[3]] = { ext: t[2] === 'extended', name: t[3], node: c, aces: kids.filter(k => !k.line.startsWith('remark')).map(k => Object.assign(parseAce(k.line) || { act: 'deny' }, { node: k, line: k.line })) };
    else if (/^ip dhcp pool /.test(L)) { const p = { name: t[3], dns: null }; for (const k of kids) { const w = k.line.split(' ');
        if (w[0] === 'network') { p.net = ip2n(w[1]); p.mask = ip2n(w[2]); } else if (w[0] === 'default-router') p.gw = ip2n(w[1]); else if (w[0] === 'dns-server') p.dns = ip2n(w[1]); }
      if (p.net !== undefined) s.pools.push(p); }
    else if (/^ip dhcp excluded-address /.test(L)) s.excluded.push([ip2n(t[3]), ip2n(t[4] || t[3])]);
    else if (/^ip route /.test(L)) s.statics.push({ p: ip2n(t[2]), m: ip2n(t[3]), nh: ip2n(t[4]), ad: +(t[5] || 1) });
    else if (/^ip default-gateway /.test(L)) s.gw = ip2n(t[2]);
    else if (/^ip nat inside source list /.test(L)) s.natList.push({ acl: t[5], ifn: t[7] });
    else if (/^ip nat inside source static /.test(L)) s.natStatic.push({ l: ip2n(t[5]), g: ip2n(t[6]) });
    else if (/^line vty/.test(L)) for (const k of kids) { const w = k.line.split(' '); if (w[0] === 'access-class') s.vty.acl = w[1]; if (w[0] === 'transport') s.vty.tr = k.line.slice(16); if (w[0] === 'login') s.vty.login = w[1] || 'line'; if (k.line === 'no login') s.vty.login = 'none'; if (w[0] === 'password') s.vty.pw = w.slice(1).join(' '); }
  }
  return s;
}
const BW = n => /^Fast/.test(n) ? 100 : /^Ten/.test(n) ? 10000 : /^Loop/.test(n) ? 8000 : 1000;

// ---------- solve ----------
function solve(net) {
  const S = net.S = { t: {}, link: {}, lports: {}, stp: {}, seg: {}, hsrp: {}, adj: {}, rib: {}, up: {} };
  const devs = Object.values(net.devs);
  const log = (d, m) => { d.rt.log.push([net.clock, m]); if (d.rt.log.length > 60) d.rt.log.shift(); };
  net.log = log;
  for (const d of devs) S.t[d.name] = isHost(d) ? null : typed(d);
  const T = n => S.t[n];
  const endOk = ([n, i]) => { const d = net.devs[n]; if (!d || !d.on) return false; if (isHost(d)) return true; const f = T(n).ifs[i]; return !!f && !f.shut && !d.rt.err[i]; };
  const wire = () => { S.link = {}; for (const l of net.links) { l.up = !l.cut && endOk(l.a) && endOk(l.b);
    S.link[l.a.join('|')] = { up: l.up, peer: l.b, l }; S.link[l.b.join('|')] = { up: l.up, peer: l.a, l }; } };
  wire();
  // protections that shut ports
  let hit = false; S.blockedPort = {};
  for (const d of devs) if (isSw(d) && d.on) for (const f of Object.values(T(d.name).ifs)) {
    const lk = S.link[d.name + '|' + f.name]; if (!lk || !lk.up || !f.sw) continue;
    const p = net.devs[lk.peer[0]];
    if (f.bpduguard && isSw(p)) { d.rt.err[f.name] = 'bpduguard'; hit = true;
      log(d, `%SPANTREE-2-BLOCK_BPDUGUARD: Received BPDU on port ${short(f.name)} with BPDU Guard enabled. Disabling port.`);
      log(d, `%PM-4-ERR_DISABLE: bpduguard error detected on ${short(f.name)}, putting ${short(f.name)} in err-disable state`); }
    if (f.psec && f.mode === 'access' && isHost(p)) {
      const known = d.rt.mac[f.name] = d.rt.mac[f.name] || [];
      if (!known.includes(p.mac)) {
        if (known.length < f.psec.max) known.push(p.mac);
        else { const isNew = d.rt.viol[f.name + 'm'] !== p.mac; d.rt.viol[f.name + 'm'] = p.mac;
          if (isNew) { d.rt.viol[f.name] = (d.rt.viol[f.name] || 0) + 1;
            log(d, `%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address ${p.mac} on port ${f.name}.`); }
          if (f.psec.viol === 'shutdown') { d.rt.err[f.name] = 'psecure-violation'; hit = true;
            log(d, `%PM-4-ERR_DISABLE: psecure-violation error detected on ${short(f.name)}, putting ${short(f.name)} in err-disable state`); }
          else S.blockedPort[d.name + '|' + f.name] = true; } }
    }
  }
  if (hit) wire();
  // logical switch ports
  for (const d of devs) if (isSw(d)) {
    const t = T(d.name), ports = S.lports[d.name] = {}, bundles = {};
    for (const f of Object.values(t.ifs)) {
      const lk = S.link[d.name + '|' + f.name];
      if (f.ch) { const b = bundles[f.ch.g] = bundles[f.ch.g] || []; const pf = lk && !isHost(net.devs[lk.peer[0]]) && T(lk.peer[0]).ifs[lk.peer[1]];
        const pc = pf && pf.ch, modes = pc ? [f.ch.mode, pc.mode].sort().join() : '';
        const good = !!lk && lk.up && ['active,active', 'active,passive', 'on,on', 'auto,desirable', 'desirable,desirable'].includes(modes);
        b.push({ f, good, up: !!lk && lk.up, peer: good ? [lk.peer[0], 'Port-channel' + pc.g] : null }); continue; }
      if (!f.sw || !lk || /^Port/.test(f.name)) continue;
      ports[f.name] = { id: f.name, f, up: lk.up && d.on, peer: lk.peer, cost: BW(f.name) === 100 ? 19 : 4 };
    }
    S.bundle = S.bundle || {}; S.bundle[d.name] = bundles;
    for (const g in bundles) { const po = 'Port-channel' + g, f = t.ifs[po]; if (!f) continue; const ok = bundles[g].filter(m => m.good);
      ports[po] = { id: po, f, up: d.on && !f.shut && ok.length > 0, peer: ok[0] && ok[0].peer, cost: ok.length > 1 ? 3 : 4, n: ok.length, po: true }; }
  }
  for (const n in S.lports) for (const p of Object.values(S.lports[n])) {
    if (p.po && p.up) { const q = S.lports[p.peer[0]][p.peer[1]], pf = T(p.peer[0]).ifs[p.peer[1]]; if (!pf || pf.shut || (q && q.up === false)) p.up = false; }
    const pf = p.peer && T(p.peer[0]) && T(p.peer[0]).ifs[p.peer[1]];
    p.trunk = p.f.mode === 'trunk' || (p.f.mode === 'dynamic' && !!pf && pf.mode === 'trunk' && !pf.noneg);
  }
  S.vlanOk = (n, v) => !!T(n).vlans[v];
  S.carries = (p, v) => p.trunk ? !p.f.allowed || p.f.allowed.has(v) : p.f.avlan === v;
  S.untag = (p, v) => p.trunk ? p.f.native === v : true;
  S.prio = (n, v) => (T(n).stp[v] === undefined ? 32768 : T(n).stp[v]) + v;
  const bid = (n, v) => String(S.prio(n, v)).padStart(6, '0') + net.devs[n].mac;

  S.stpOf = v => {
    if (S.stp[v]) return S.stp[v];
    const nodes = Object.keys(S.lports).filter(n => net.devs[n].on && S.vlanOk(n, v)), edges = [], ports = {};
    for (const n of nodes) for (const p of Object.values(S.lports[n])) {
      if (!p.up || !S.carries(p, v)) continue;
      const pd = net.devs[p.peer[0]]; ports[n + '|' + p.id] = { role: 'Desg', state: 'FWD', cost: p.cost, p };
      if (!isSw(pd)) continue;
      const q = S.lports[p.peer[0]] && S.lports[p.peer[0]][p.peer[1]];
      if (!q || !q.up || !nodes.includes(p.peer[0]) || !S.carries(q, v)) continue;
      if (S.untag(p, v) !== S.untag(q, v)) { ports[n + '|' + p.id] = { role: 'Desg', state: 'BKN', note: '*PVID_Inc', cost: p.cost, p }; continue; }
      if (n < p.peer[0]) edges.push({ a: n, ap: p, b: p.peer[0], bp: q });
    }
    const guard = new Set(); let root, dist, rp;
    for (let pass = 0; pass < 12; pass++) {
      const live = edges.filter(e => !guard.has(e)); root = {}; dist = {}; rp = {};
      const order = nodes.slice().sort((x, y) => bid(x, v) < bid(y, v) ? -1 : 1);
      for (const r of order) if (!root[r]) { // each connected component elects its own root
        root[r] = r; dist[r] = 0; const q = [r]; const done = new Set();
        while (q.length) { q.sort((x, y) => dist[x] - dist[y] || (bid(x, v) < bid(y, v) ? -1 : 1)); const n = q.shift(); if (done.has(n)) continue; done.add(n);
          for (const e of live) { const side = e.a === n ? ['b', 'bp'] : e.b === n ? ['a', 'ap'] : null; if (!side) continue;
            const m = e[side[0]], c = dist[n] + e[side[1]].cost;
            if (m !== r && (dist[m] === undefined || c < dist[m] || (c === dist[m] && !done.has(m) && rp[m] && bid(n, v) < bid(rp[m].from, v)))) { dist[m] = c; root[m] = r; rp[m] = { port: e[side[1]].id, from: n, e }; q.push(m); } } }
      }
      let bad = null;
      for (const e of live) for (const [n, p, o] of [[e.a, e.ap, e.b], [e.b, e.bp, e.a]])
        if (p.f.rootGuard && root[n] !== n && root[o] === root[n] && (dist[o] < dist[n] || (dist[o] === dist[n] && bid(o, v) < bid(n, v))) && !viaSelf(o, n, rp)) bad = bad || [e, n, p];
      if (!bad) break; guard.add(bad[0]); ports[bad[1] + '|' + bad[2].id].inc = '*ROOT_Inc';
    }
    for (const e of edges) {
      const A = ports[e.a + '|' + e.ap.id], B = ports[e.b + '|' + e.bp.id];
      if (guard.has(e)) { for (const x of [A, B]) if (x.inc) { x.state = 'BKN'; x.note = x.inc; } e.fwd = false; continue; }
      const aDes = dist[e.a] < dist[e.b] || (dist[e.a] === dist[e.b] && bid(e.a, v) < bid(e.b, v));
      const [dn, X] = aDes ? [e.b, B] : [e.a, A];
      if (rp[dn] && rp[dn].e === e) X.role = 'Root'; else { X.role = 'Altn'; X.state = 'BLK'; e.fwd = false; }
      if (e.fwd === undefined) e.fwd = true;
    }
    return S.stp[v] = { root, dist, rp, ports, edges, nodes };
  };
  function viaSelf(o, n, rp) { for (let c = o, i = 0; rp[c] && i < 20; i++) { c = rp[c].from; if (c === n) return true; } return false; }

  // interface line protocol
  S.ifUp = (n, i) => { const d = net.devs[n]; if (!d || !d.on) return false; if (isHost(d)) { const l = S.link[n + '|eth0']; return !!l && l.up; }
    const f = T(n).ifs[i]; if (!f || f.shut) return false;
    if (/^Loop/.test(i)) return true;
    if (/^Vlan/.test(i)) { const v = +i.slice(4); return S.vlanOk(n, v) && Object.keys(S.stpOf(v).ports).some(k => k.startsWith(n + '|') && S.stpOf(v).ports[k].state === 'FWD'); }
    if (i.includes('.')) return S.ifUp(n, i.split('.')[0]);
    const l = S.link[n + '|' + i]; return !!l && l.up; };

  // who shares a wire/VLAN with this interface, and the device path to them
  S.segment = (n, i) => {
    const key = n + '|' + i; if (S.seg[key]) return S.seg[key]; const out = []; S.seg[key] = out;
    if (!S.ifUp(n, i)) return out;
    const visit = (sw, v, path, from) => {
      if (!S.vlanOk(sw, v)) return;
      const q = [[sw, path, from]], seen = new Set([sw]);
      while (q.length) { const [s, pth, fromPort] = q.shift(); const svi = 'Vlan' + v;
        if (T(s).ifs[svi] && S.ifUp(s, svi) && !(s === n && i === svi)) out.push({ dev: s, if: svi, path: pth });
        const st = S.stpOf(v);
        for (const p of Object.values(S.lports[s])) { if (p.id === fromPort) continue; const x = st.ports[s + '|' + p.id]; if (!x || x.state !== 'FWD') continue;
          const [pn, pi] = p.peer, pd = net.devs[pn];
          if (isSw(pd)) { const e = st.edges.find(e => (e.a === s && e.ap === p) || (e.b === s && e.bp === p));
            if (e) { if (e.fwd && !seen.has(pn)) { seen.add(pn); q.push([pn, [...pth, pn], e.a === s ? e.bp.id : e.ap.id]); } }
            else if (T(pn).ifs[pi] && !T(pn).ifs[pi].sw && S.untag(p, v)) add(pn, pi, [...pth, pn]); }
          else if (isHost(pd)) { if (S.untag(p, v) && !S.blockedPort[s + '|' + p.id] && !(pn === n)) out.push({ dev: pn, if: 'eth0', path: [...pth, pn] }); }
          else { if (S.untag(p, v)) add(pn, pi, [...pth, pn]);
            if (p.trunk && !S.untag(p, v)) for (const f of Object.values(T(pn).ifs)) if (f.dot1q === v && f.name.startsWith(pi + '.')) add(pn, f.name, [...pth, pn]);
            if (p.trunk && S.untag(p, v)) for (const f of Object.values(T(pn).ifs)) if (f.dot1q === v && f.isNative && f.name.startsWith(pi + '.')) add(pn, f.name, [...pth, pn]); }
        } } };
    const add = (dn, di, path) => { if (!(dn === n && di === i) && S.ifUp(dn, di)) out.push({ dev: dn, if: di, path }); };
    if (/^Vlan/.test(i)) { visit(n, +i.slice(4), [n], null); return out; }
    if (/^Loop/.test(i)) return out;
    const phys = i.split('.')[0], lk = S.link[n + '|' + phys]; if (!lk || !lk.up) return out;
    const [pn, pi] = lk.peer, pd = net.devs[pn], tag = i.includes('.') ? (T(n).ifs[i].isNative ? 0 : T(n).ifs[i].dot1q) : 0;
    if (isHost(pd)) { if (!tag) out.push({ dev: pn, if: 'eth0', path: [n, pn] }); return out; }
    const pf = T(pn).ifs[pi];
    if (pf.sw) { const p = S.lports[pn][pi]; if (!p || S.blockedPort[pn + '|' + pi]) return out;
      const v = tag || (p.trunk ? p.f.native : p.f.avlan); if (tag && !p.trunk) return out; if (!S.carries(p, v)) return out; visit(pn, v, [n, pn], pi); }
    else if (tag) { for (const f of Object.values(T(pn).ifs)) if (f.dot1q === tag && f.name.startsWith(pi + '.')) add(pn, f.name, [n, pn]); }
    else add(pn, pi, [n, pn]);
    return out;
  };

  // HSRP
  for (const d of devs) if (!isHost(d)) for (const f of Object.values(T(d.name).ifs)) for (const g of Object.values(f.hsrp)) {
    if (!g.ip) continue; const key = d.name + '|' + f.name + '|' + g.g, r = S.hsrp[key] = { dev: d.name, if: f.name, g, state: 'Init', active: null, standby: null };
    if (!S.ifUp(d.name, f.name) || f.ip === undefined) continue;
    const peers = [{ dev: d.name, f, g }]; for (const e of S.segment(d.name, f.name)) { if (isHost(net.devs[e.dev])) continue; const pf = T(e.dev).ifs[e.if], pg = pf.hsrp[g.g]; if (pg && pg.ip === g.ip && pf.ip !== undefined) peers.push({ dev: e.dev, f: pf, g: pg }); }
    peers.sort((a, b) => b.g.prio - a.g.prio || b.f.ip - a.f.ip);
    r.state = peers[0].dev === d.name ? 'Active' : peers[1].dev === d.name ? 'Standby' : 'Listen'; r.active = peers[0]; r.standby = peers[1] || null;
  }

  // OSPF
  const routers = devs.filter(d => !isHost(d) && d.on);
  const L3 = n => Object.values(T(n).ifs).filter(f => f.ip !== undefined && S.ifUp(n, f.name));
  const oIf = {};
  for (const d of routers) { const t = T(d.name), o = t.ospf; if (!o || !t.routing) continue; oIf[d.name] = {};
    const l3 = L3(d.name); if (o.rid === undefined) { const lo = l3.filter(f => /^Loop/.test(f.name)); o.rid = Math.max(0, ...(lo.length ? lo : l3).map(f => f.ip)); }
    for (const f of l3) { const m = o.nets.find(([a, w]) => wcMatch(f.ip, a, w)); if (!m) continue;
      const passive = o.passDef ? !o.active.has(f.name) : o.pass.has(f.name);
      oIf[d.name][f.name] = { f, area: m[2], passive, cost: f.cost || Math.max(1, Math.floor(o.ref / BW(f.name))) }; } }
  S.oIf = oIf;
  for (const n in oIf) { S.adj[n] = []; for (const [i, x] of Object.entries(oIf[n])) { if (x.passive || /^Loop/.test(i)) continue;
    for (const e of S.segment(n, i)) { const y = oIf[e.dev] && oIf[e.dev][e.if]; if (!y || y.passive || y.area !== x.area || y.f.mask !== x.f.mask) continue;
      if (and(y.f.ip, y.f.mask) !== and(x.f.ip, x.f.mask) || (x.f.hello || 10) !== (y.f.hello || 10) || T(e.dev).ospf.rid === T(n).ospf.rid) continue;
      S.adj[n].push({ dev: e.dev, if: i, ip: y.f.ip, cost: x.cost, rid: T(e.dev).ospf.rid, prio: 1 }); } } }
  // connected + static
  for (const d of routers) { const t = T(d.name), rib = S.rib[d.name] = [];
    if (!t.routing) { for (const f of L3(d.name)) rib.push({ p: and(f.ip, f.mask), l: mask2len(f.mask), code: 'C', ad: 0, m: 0, nh: [{ if: f.name }] }); if (t.gw) { const c = rib.find(r => and(t.gw, len2mask(r.l)) === r.p); if (c) rib.push({ p: 0, l: 0, code: 'S', ad: 1, m: 0, nh: [{ if: c.nh[0].if, ip: t.gw }] }); } continue; }
    for (const f of L3(d.name)) rib.push({ p: and(f.ip, f.mask), l: mask2len(f.mask), code: 'C', ad: 0, m: 0, nh: [{ if: f.name }] });
    for (const s of t.statics) { const c = rib.find(r => r.code === 'C' && r.l < 32 && and(s.nh, len2mask(r.l)) === r.p); if (c) install(rib, { p: s.p, l: mask2len(s.m), code: 'S', ad: s.ad, m: 0, nh: [{ if: c.nh[0].if, ip: s.nh }] }); } }
  function install(rib, r) { const o = rib.find(x => x.p === r.p && x.l === r.l); if (!o) return rib.push(r); if (r.ad < o.ad || (r.ad === o.ad && r.m < o.m)) rib[rib.indexOf(o)] = r;
    else if (r.ad === o.ad && r.m === o.m && r.code === o.code) for (const h of r.nh) if (!o.nh.some(k => k.ip === h.ip && k.if === h.if)) o.nh.push(h); }
  const hasDef = n => { const o = T(n).ospf; return o.dflt && (o.always || S.rib[n].some(r => r.l === 0 && r.code === 'S')); };
  const defs = Object.keys(oIf).filter(hasDef);
  for (const n in oIf) { const dist = { [n]: 0 }, first = { [n]: [] }, done = new Set(), q = [n];
    while (q.length) { q.sort((a, b) => dist[a] - dist[b]); const c = q.shift(); if (done.has(c)) continue; done.add(c);
      for (const a of S.adj[c]) { const nd = dist[c] + a.cost, h = c === n ? [{ if: a.if, ip: a.ip }] : first[c];
        if (dist[a.dev] === undefined || nd < dist[a.dev]) { dist[a.dev] = nd; first[a.dev] = h.slice(); q.push(a.dev); }
        else if (nd === dist[a.dev]) for (const x of h) if (!first[a.dev].some(y => y.ip === x.ip)) first[a.dev].push(x); } }
    for (const m of done) { if (m === n) continue;
      for (const x of Object.values(oIf[m])) { const lo = /^Loop/.test(x.f.name); install(S.rib[n], { p: lo ? x.f.ip : and(x.f.ip, x.f.mask), l: lo ? 32 : mask2len(x.f.mask), code: 'O', ad: 110, m: dist[m] + (lo ? 1 : x.cost), nh: first[m].slice() }); }
      if (defs.includes(m) && !hasDef(n)) install(S.rib[n], { p: 0, l: 0, code: 'O*E2', ad: 110, m: 1, nh: first[m].slice(), }); } }
  for (const n in S.rib) S.rib[n].sort((a, b) => a.p - b.p || a.l - b.l);

  // DHCP
  for (const d of devs) if (isHost(d)) { d.rt.why = null; if (d.host.dhcp) d.rt.ip = null; }
  S.leases = [];
  const taken = new Set(); for (const d of devs) if (isHost(d) && !d.host.dhcp && d.host.ip) taken.add(ip2n(d.host.ip)); else if (!isHost(d)) for (const f of L3safe(d)) taken.add(f.ip);
  function L3safe(d) { return Object.values(T(d.name).ifs).filter(f => f.ip !== undefined); }
  for (const d of devs) if (isHost(d) && d.host.dhcp) {
    if (!S.ifUp(d.name, 'eth0')) { d.rt.why = 'the network cable is unplugged or the switch port is down'; continue; }
    d.rt.why = 'no DHCP server answered';
    if (d.host.released) { d.rt.why = 'the address was released (ipconfig /release)'; continue; }
    for (const e of S.segment(d.name, 'eth0')) { if (isHost(net.devs[e.dev])) continue; const t = T(e.dev), f = t.ifs[e.if]; if (f.ip === undefined) continue;
      const drop = snooped(e.path); if (drop) { d.rt.why = drop; continue; }
      if (f.aclin && !aclCheck(net, e.dev, f.aclin, { src: 0, dst: 0xffffffff, proto: 'udp', sport: 68, dport: 67 }, true).ok) { d.rt.why = `an access list on ${e.dev} dropped the DHCP request`; continue; }
      let srv = t.pools.some(p => and(f.ip, p.mask) === and(p.net, p.mask)) ? e.dev : null;
      if (!srv) for (const h of f.helpers) { const s = send(net, e.dev, { src: f.ip, dst: h, proto: 'udp', sport: 67, dport: 67 }, []); if (!s.ok || isHost(net.devs[s.at])) continue;
        if (!send(net, s.at, { src: h, dst: f.ip, proto: 'udp', sport: 67, dport: 67 }, []).ok) continue; srv = s.at; break; }
      if (!srv) continue;
      const st = T(srv), p = st.pools.find(p => and(f.ip, p.mask) === and(p.net, p.mask)); if (!p) { d.rt.why = `the DHCP server has no pool for ${n2ip(and(f.ip, f.mask))}`; continue; }
      let a = null; for (let x = and(p.net, p.mask) + 1; x < and(p.net, p.mask) + inv(p.mask); x++) if (!taken.has(x) && !st.excluded.some(([lo, hi]) => x >= lo && x <= hi)) { a = x; break; }
      if (a === null) { d.rt.why = `the DHCP pool ${p.name} has no free addresses`; continue; }
      taken.add(a); d.rt.ip = { ip: a, mask: p.mask, gw: p.gw, dns: p.dns, srv }; d.rt.why = null; S.leases.push({ ip: a, mac: d.mac, srv, host: d.name, pool: p.name }); break; } }

  // DHCP snooping: a server's answer may only enter a switch through a trusted port
  function snooped(path) { const sw = path[1]; if (!sw || isHost(net.devs[sw]) || !isSw(net.devs[sw])) return ''; const v = T(sw).ifs[S.link[path[0] + '|eth0'].peer[1]].avlan;
    for (let i = 1; i < path.length - 1; i++) { const n = path[i]; if (!isSw(net.devs[n]) || !T(n).snoop.on || !T(n).snoop.vlans.has(v)) continue;
      const p = Object.values(S.lports[n]).find(p => p.up && p.peer[0] === path[i + 1] && (S.stpOf(v).ports[n + '|' + p.id] || {}).state === 'FWD'); if (p && !p.f.trust) return `DHCP snooping on ${n} dropped the server's answer: ${short(p.id)} is not a trusted port`; }
    return ''; }

  // syslog on state changes
  const snap = {}; for (const k in S.link) snap['L' + k] = S.link[k].up; for (const n in S.adj) for (const a of S.adj[n]) snap['O' + n + '|' + n2ip(a.rid) + '|' + a.if] = true;
  for (const k in S.hsrp) snap['H' + k] = S.hsrp[k].state;
  for (const v of new Set(routers.filter(isSw).flatMap(d => Object.keys(T(d.name).vlans).map(Number)))) { const st = S.stpOf(v); for (const k in st.ports) if (st.ports[k].note) snap['I' + k + '|' + v + '|' + st.ports[k].note] = true; }
  const old = net.snap; net.snap = snap;
  if (old) for (const k of new Set([...Object.keys(old), ...Object.keys(snap)])) { if (old[k] === snap[k]) continue; const [n, i, x, y] = k.slice(1).split('|'), d = net.devs[n]; if (!d || !d.on || isHost(d)) continue;
    if (k[0] === 'L') { log(d, `%LINK-3-UPDOWN: Interface ${i}, changed state to ${snap[k] ? 'up' : 'down'}`); }
    if (k[0] === 'O') log(d, `%OSPF-5-ADJCHG: Process ${T(n).ospf ? T(n).ospf.pid : 1}, Nbr ${i} on ${x} from ${snap[k] ? 'LOADING to FULL, Loading Done' : 'FULL to DOWN, Neighbor Down: Dead timer expired'}`);
    if (k[0] === 'H' && snap[k]) log(d, `%HSRP-5-STATECHANGE: ${i} Grp ${x} state ${old[k] || 'Init'} -> ${snap[k]}`);
    if (k[0] === 'I' && snap[k]) log(d, y === '*ROOT_Inc' ? `%SPANTREE-2-ROOTGUARD_BLOCK: Root guard blocking port ${i} on VLAN${String(x).padStart(4, '0')}.` : `%SPANTREE-2-BLOCK_PVID_LOCAL: Blocking ${i} on VLAN${String(x).padStart(4, '0')}. Inconsistent local vlan.`); }
  return net;
}

// ---------- packets ----------
function aclCheck(net, n, name, p, quiet) {
  const a = net.S.t[n].acls[name]; if (!a || !a.aces.length) return { ok: true };
  for (const e of a.aces) { if (e.s === undefined) continue; if (e.proto !== 'ip' && e.proto !== p.proto) continue; if (!wcMatch(p.src, e.s, e.sw)) continue;
    if (e.ext && !wcMatch(p.dst, e.d, e.dw)) continue; if (e.sp && e.sp !== p.sport) continue; if (e.dp && e.dp !== p.dport) continue; if ((e.est && !p.est) || (e.it && e.it !== p.it)) continue;
    if (!quiet) e.node.hits = (e.node.hits || 0) + 1; return { ok: e.act === 'permit', line: e.line }; }
  return { ok: false, line: '(implicit deny at the end)' };
}
function hostIp(d) { if (d.host.dhcp) return d.rt.ip; const ip = ip2n(d.host.ip); return ip === null ? null : { ip, mask: ip2n(d.host.mask), gw: ip2n(d.host.gw), dns: ip2n(d.host.dns) }; }
function ownsIp(net, n, ip) { const d = net.devs[n]; if (isHost(d)) { const h = hostIp(d); return !!h && h.ip === ip; }
  return Object.values(net.S.t[n].ifs).some(f => net.S.ifUp(n, f.name) && (f.ip === ip || Object.values(f.hsrp).some(g => g.ip === ip && (net.S.hsrp[n + '|' + f.name + '|' + g.g] || {}).state === 'Active'))); }
function lookup(rib, ip) { let b = null; for (const r of rib || []) if (and(ip, len2mask(r.l)) === r.p && (!b || r.l > b.l)) b = r; return b; }

// sends one packet; sess collects NAT sessions so replies can be translated back
function send(net, from, p, sess) {
  const S = net.S; let n = from, inIf = null; const path = [n], hops = []; p = Object.assign({}, p);
  const fail = (code, why) => ({ ok: false, code, why, at: n, path, hops, p });
  for (let ttl = 0; ttl < 30; ttl++) {
    const d = net.devs[n]; if (!d.on) return fail('off', `${n} has no power`);
    if (isHost(d)) {
      const h = hostIp(d);
      if (inIf) return h && h.ip === p.dst ? { ok: true, at: n, path, hops, p } : fail('nothost', `${n} is not the destination`);
      if (!S.ifUp(n, 'eth0')) return fail('link', `${n} has no link: cable unplugged or switch port down`);
      if (!h) return fail('noip', `${n} has no IP address: ${d.rt.why || 'nothing configured'}`);
      if (p.src === undefined) p.src = h.ip; if (h.ip === p.dst) return { ok: true, at: n, path, hops, p };
      const local = and(p.dst, h.mask) === and(h.ip, h.mask); if (!local && !h.gw) return fail('nogw', `${n} has no default gateway`);
      const nh = local ? p.dst : h.gw, e = arp(net, n, 'eth0', nh); if (!e) return fail('arp', `nobody answers ARP for ${n2ip(nh)} on ${n}'s network`);
      path.push(...e.path.slice(1)); n = e.dev; inIf = e.if; continue;
    }
    const t = S.t[n];
    if (inIf) { const f = t.ifs[inIf]; hops.push({ dev: n, ip: f.ip });
      if (f.aclin) { const r = aclCheck(net, n, f.aclin, p); if (!r.ok) return fail('acl', `access list ${f.aclin} on ${n} ${short(inIf)} matched "${r.line}"`); }
      if (f.nat === 'outside') { const st = t.natStatic.find(x => x.g === p.dst), se = sess.find(x => x.dev === n && x.g === p.dst && x.r === p.src && x.port === p.dport);
        if (st) p.dst = st.l; else if (se) p.dst = se.l; } }
    if (ownsIp(net, n, p.dst)) { if (p.src === undefined) p.src = p.dst; return { ok: true, at: n, path, hops, p }; }
    if (inIf && !t.routing) return fail('noroute', `${n} is not a router`);
    const r = lookup(S.rib[n], p.dst); if (!r) return fail('noroute', `${n} has no route to ${n2ip(p.dst)}`);
    const h = r.nh[((p.src || 0) + p.dst) % r.nh.length], of = t.ifs[h.if];
    if (p.src === undefined) p.src = of.ip;
    if (inIf && of.aclout) { const a = aclCheck(net, n, of.aclout, p); if (!a.ok) return fail('acl', `access list ${of.aclout} on ${n} ${short(h.if)} matched "${a.line}"`); }
    if (of.nat === 'outside' && inIf && t.ifs[inIf].nat === 'inside') { const st = t.natStatic.find(x => x.l === p.src);
      if (st) p.src = st.g; else for (const l of t.natList) if (l.acl && t.acls[l.acl] && aclCheck(net, n, l.acl, { src: p.src, dst: 0, proto: 'ip' }).ok && t.ifs[l.ifn] && t.ifs[l.ifn].ip !== undefined) {
        const g = t.ifs[l.ifn].ip, x = { dev: n, l: p.src, g, r: p.dst, port: p.sport, proto: p.proto }; sess.push(x); d.rt.nat = [x, ...d.rt.nat.filter(y => !(y.l === x.l && y.r === x.r && y.proto === x.proto))].slice(0, 20); p.src = g; break; } }
    const nh = h.ip || p.dst, e = arp(net, n, h.if, nh); if (!e) return fail('arp', `${n} gets no ARP reply for ${n2ip(nh)} on ${short(h.if)}`);
    path.push(...e.path.slice(1)); n = e.dev; inIf = e.if;
  }
  return fail('loop', 'the packet looped until its TTL expired');
}
function arp(net, n, i, ip) { return net.S.segment(n, i).find(e => ownsIpOn(net, e.dev, e.if, ip)); }
function ownsIpOn(net, n, i, ip) { const d = net.devs[n]; if (isHost(d)) return ownsIp(net, n, ip); const f = net.S.t[n].ifs[i];
  return f.ip === ip || (f.nat === 'outside' && net.S.t[n].natStatic.some(x => x.g === ip)) || Object.values(f.hsrp).some(g => g.ip === ip && (net.S.hsrp[n + '|' + i + '|' + g.g] || {}).state === 'Active'); }

// request + reply. Returns {ok, path, back, why, code, at, leg}
let eph = 20000;
function flow(net, from, dst, o = {}) {
  const proto = o.proto || 'icmp', sport = ++eph % 40000 + 20000, sess = [];
  const a = send(net, from, { src: o.src, dst, proto, sport, dport: o.dport || 0, it: 'echo' }, sess);
  if (!a.ok) return Object.assign(a, { leg: 'out' });
  const t = net.devs[a.at];
  if (proto !== 'icmp') { // is something listening?
    const sv = (t.services || []); let open;
    if (isHost(t)) open = (o.dport === 80 && sv.includes('http')) || (o.dport === 53 && sv.includes('dns'));
    else if (o.dport === 22 || o.dport === 23) { const v = net.S.t[a.at].vty; // SSH only answers once the device has an RSA key
      open = o.dport === 22 ? (!v.tr || /ssh|all/.test(v.tr)) && net.S.t[a.at].sshKey >= 768 : !v.tr || /telnet|all/.test(v.tr);
      if (open && v.acl) { const r = aclCheck(net, a.at, v.acl, { src: a.p.src, dst: 0, proto: 'ip' }); if (!r.ok) return Object.assign(a, { ok: false, code: 'vty', leg: 'out', why: `the VTY access-class ${v.acl} on ${a.at} refused ${n2ip(a.p.src)}` }); } }
    if (!open) return Object.assign(a, { ok: false, code: 'closed', leg: 'out', why: `${a.at} is not offering that service` });
  }
  const b = send(net, a.at, { src: a.p.dst, dst: a.p.src, proto, sport: o.dport || 0, dport: sport, it: 'echo-reply', est: proto === 'tcp' }, sess);
  if (!b.ok) return { ok: false, leg: 'back', path: a.path, back: b.path, why: 'the reply was lost: ' + b.why, code: b.code, at: b.at, hops: a.hops };
  if (b.at !== from) return { ok: false, leg: 'back', path: a.path, back: b.path, code: 'nat', at: b.at, why: `the reply ended at ${b.at} because the source address was never translated back`, hops: a.hops };
  return { ok: true, path: a.path, back: b.path, at: a.at, hops: a.hops };
}
function resolve(net, from, name) {
  if (ip2n(name) !== null) return { ip: ip2n(name) };
  const d = net.devs[from], h = isHost(d) && hostIp(d); if (!h) return { err: 'no IP address' }; if (!h.dns) return { err: 'no DNS server set' };
  const f = flow(net, from, h.dns, { proto: 'udp', dport: 53 }); if (!f.ok) return { err: 'DNS server ' + n2ip(h.dns) + ' did not answer', f };
  const rec = (net.dns || {})[name.toLowerCase()]; return rec ? { ip: ip2n(rec), f } : { err: 'name not found', f };
}
function browse(net, from, name) { const r = resolve(net, from, name); if (r.err) return { ok: false, code: 'dns', why: r.err, path: r.f ? r.f.path : [from], at: r.f ? r.f.at : from }; return flow(net, from, r.ip, { proto: 'tcp', dport: 80 }); }

function addLink(net, a, b) { net.links.push({ a, b, up: false }); }
const clone = net => { const c = JSON.parse(JSON.stringify(net, (k, v) => k === 'S' ? undefined : v)); return c; };

const api = { ip2n, n2ip, and, inv, len2mask, mask2len, parseIf, short, parseList, fmtList, ifSort, MODELS, isHost, isSw, newDevice, newNet, kidsOf, parseAce, typed, solve, send, flow, resolve, browse, hostIp, lookup, addLink, clone, aclCheck, macOf, BW };
if (typeof module !== 'undefined') module.exports = api; root.Sim = api;
})(typeof window !== 'undefined' ? window : globalThis);

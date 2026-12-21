# Enterprise Campus Network Lab (CCNA)

A complete three-tier campus network (core, distribution and access) for a
fictional manufacturer with two buildings and an Internet edge. It covers the
main CCNA routing, switching and security topics in one connected design. The
repo holds the device configurations, the addressing plan, a Packet Tracer
build guide, a verification and troubleshooting runbook, and a small Python
linter that checks the configs for common security mistakes.

> **Scope and honesty.** This is a **lab design built for learning and
> portfolio purposes**. It is not a production network and does not represent
> work experience at a company. "Ridgeline Manufacturing" is fictional, and all
> addresses are private or documentation ranges. The configs are written in
> standard Cisco IOS syntax and are meant to be rebuilt in Cisco Packet Tracer
> (see [the build guide](docs/build-guide.md)).

## Play it: First Shift

[`game/`](game/) is a browser game built on this lab. You start as a trainee
fixing a home network and work up through shops, offices and this campus to
cloud, automation and design: 56 jobs, 18 short video lessons and practice
interviews. The campus jobs load the real files in `configs/` into a small
network simulator, so you fix them with IOS commands.
Open `game/index.html` in a browser. Nothing to install. See
[game/README.md](game/README.md).

## Project status

- [x] Design, addressing plan and VLAN plan
- [x] Full configuration for all 12 network devices, passing the included linter
- [x] Build guide, verification runbook and five troubleshooting scenarios
- [x] Python config linter with 36 unit tests
- [x] Full design runs in the included simulator (`game/sim.js`), including every
      single core switch, distribution switch and backbone cable failure
- [ ] Built and tested end to end in Packet Tracer, with sample output in
      `docs/verification.md` replaced by real captures and screenshots

## Topology

```mermaid
flowchart TB
    INET(("Simulated Internet<br/>198.51.100.1"))
    INETPC["INET-PC<br/>192.0.2.10"]
    ISP["ISP-R1 · ISR4331<br/>(simulated ISP)"]
    EDGE["EDGE-R1 · ISR4331<br/>NAT/PAT · DHCP server · NTP"]

    INET --- ISP
    INETPC --- ISP
    ISP ---|"203.0.113.0/29<br/>2001:db8:face::/64"| EDGE

    subgraph CORE["Core · routed /30 links · OSPFv2 + OSPFv3 · IPv6 dual-stack"]
        C1["CORE-SW1 · 3650"]
        C2["CORE-SW2 · 3650"]
        C1 --- C2
    end

    EDGE --- C1
    EDGE --- C2

    subgraph BA["Building A · Headquarters · VLANs 10/20/30/50/99"]
        DA1["DIST-A1 · 3650<br/>root + HSRP active: 10, 50, 99"]
        DA2["DIST-A2 · 3650<br/>root + HSRP active: 20, 30"]
        AA1["ACC-A1 · 2960<br/>staff, finance"]
        AA2["ACC-A2 · 2960<br/>servers, guest, staff"]
        DA1 ===|"Po1 LACP"| DA2
        DA1 --- AA1
        DA1 --- AA2
        DA2 --- AA1
        DA2 --- AA2
    end

    subgraph BB["Building B · Production · VLANs 110/120/130/199"]
        DB1["DIST-B1 · 3650<br/>root + HSRP active: 110, 199"]
        DB2["DIST-B2 · 3650<br/>root + HSRP active: 120, 130"]
        AB1["ACC-B1 · 2960<br/>staff, production"]
        AB2["ACC-B2 · 2960<br/>guest, staff"]
        DB1 ===|"Po1 LACP"| DB2
        DB1 --- AB1
        DB1 --- AB2
        DB2 --- AB1
        DB2 --- AB2
    end

    C1 --- DA1 & DA2 & DB1 & DB2
    C2 --- DA1 & DA2 & DB1 & DB2
```

An editable version with port labels and subnets is in
[`docs/topology.drawio`](docs/topology.drawio). Open it at
[app.diagrams.net](https://app.diagrams.net) or in the draw.io desktop app.

## Design at a glance

| Topic | How it is used in this design | Where |
|---|---|---|
| VLANs and 802.1Q trunks | Per-building VLANs, VTP transparent, native VLAN 999 on every trunk, pruned allowed lists | ACC-\*, DIST-\* |
| Inter-VLAN routing | SVIs on the distribution switches (Layer 3 boundary at distribution) | DIST-\* |
| Rapid PVST+ | Root bridge set per VLAN by priority (24576 / 28672), PortFast + BPDU Guard on edge ports, Root Guard on downlinks | DIST-\*, ACC-\* |
| EtherChannel | LACP (`mode active`) Layer 2 trunk between each distribution pair | DIST-\* Po1 |
| HSRP | HSRPv2, `.1` virtual gateway, active router aligned with the STP root for each VLAN | DIST-\* |
| OSPFv2 | Single area 0, loopback router IDs, `passive-interface default`, reference bandwidth 10 Gbps, ECMP through both cores, default route from the edge | all L3 devices |
| DHCP | IOS DHCP server on EDGE-R1 (6 pools), relayed by `ip helper-address` on both distribution switches | EDGE-R1, DIST-\* |
| Standard ACLs | `SSH-MGMT` on every VTY (jump host + management subnets only), `NAT-INSIDE` for PAT | all devices, EDGE-R1 |
| Extended ACLs | `GUEST-A-IN` / `GUEST-B-IN`: guests get DHCP, internal DNS and the Internet, and nothing else internal | DIST-\* |
| NAT/PAT | PAT for `10.10.0.0/16` on the WAN interface, static NAT to publish the web server | EDGE-R1 |
| Port security | Sticky MACs, max 2 with `restrict` on user ports, max 1 with `shutdown` on server ports | ACC-\* |
| Secure management | SSH v2 only, local users with `secret`, `service password-encryption`, `login block-for`, exec timeouts, HTTP server off, MOTD banner | all devices |
| NTP | ISP-R1 (stratum 2) → EDGE-R1 → every internal device, sourced from loopbacks | all devices |
| Syslog | Every campus device logs at `informational` to SRV-01 (10.10.50.10) | all campus devices |
| IPv6 | Dual-stack core and WAN, OSPFv3 area 0, default route originated by the edge, no IPv6 NAT | EDGE-R1, CORE-SW1/2, ISP-R1 |

Full details: [Addressing plan and VLAN table](docs/addressing-plan.md).

## Skills demonstrated

- **Network design:** hierarchical campus design, redundancy at every layer,
  failure domains kept inside each building, and deterministic STP and HSRP
  placement.
- **IP addressing:** VLSM subnetting from host counts, /30 point-to-point
  links, /32 loopbacks, IPv6 global and link-local addressing.
- **Switching:** VLANs, 802.1Q trunks, native VLAN hardening, VLAN pruning,
  Rapid PVST+ tuning, LACP EtherChannel, PortFast, BPDU Guard and Root Guard.
- **Routing:** inter-VLAN routing with SVIs, OSPFv2 and OSPFv3 single-area,
  equal-cost multipath, default route origination, static routes.
- **Services:** DHCP server and relay, NAT/PAT and static NAT, NTP hierarchy,
  centralized syslog, DNS.
- **Security:** standard and extended ACLs, management-plane hardening,
  SSH-only access, port security, guest isolation.
- **Operations:** written verification runbook, structured troubleshooting
  (symptom → diagnosis → root cause → fix), and documentation a help desk can
  follow.
- **Automation:** a Python linter (standard library only) with unit tests and
  a CI workflow, used to check configs before they are deployed.

## Repository layout

```text
campus-network-lab/
├── README.md                  this file
├── LINKEDIN.md                LinkedIn project entry and resume bullets
├── configs/                   one IOS config per device (12 files)
│   ├── ISP-R1.cfg  EDGE-R1.cfg
│   ├── CORE-SW1.cfg  CORE-SW2.cfg
│   ├── DIST-A1.cfg  DIST-A2.cfg  DIST-B1.cfg  DIST-B2.cfg
│   └── ACC-A1.cfg  ACC-A2.cfg  ACC-B1.cfg  ACC-B2.cfg
├── docs/
│   ├── addressing-plan.md     VLSM table, VLAN table, links, loopbacks, IPv6
│   ├── build-guide.md         step-by-step Packet Tracer rebuild
│   ├── verification.md        show commands, expected output, test plan, 5 troubleshooting scenarios
│   └── topology.drawio        editable diagram
├── tools/
│   └── ios_lint.py            config linter (Python standard library only)
├── game/                      First Shift: training game and network simulator (JavaScript, no dependencies)
├── tests/
│   ├── test_ios_lint.py       unit tests
│   └── fixtures/insecure-switch.cfg   a deliberately bad config
└── .github/workflows/ci.yml   runs the tests and the linter on every push
```

## The config linter

`tools/ios_lint.py` reads IOS config files and reports common mistakes. It
has 16 rules in four groups:

| Group | Examples |
|---|---|
| Security (`SEC`) | missing `service password-encryption`, `enable password` instead of `enable secret`, Telnet allowed on VTY lines, no `access-class` on VTY lines, `ip ssh version 2` missing, sessions that never time out, HTTP server on |
| Operations (`OPS`) | no NTP source, no syslog host, no log timestamps |
| VLANs (`VLAN`) | VLAN defined but never used, port using a VLAN that is not defined |
| Layer 2 (`L2`) | trunk on native VLAN 1, active access port without port security or BPDU Guard |

Requires Python 3.10 or newer (CI tests 3.10 and 3.13). No packages to install.

```powershell
python tools/ios_lint.py configs/
```

```powershell
python tools/ios_lint.py tests/fixtures/insecure-switch.cfg
```

```powershell
python tools/ios_lint.py --list-rules
```

```powershell
python -m unittest discover -s tests -v
```

Example output against the deliberately insecure fixture (shortened):

```text
tests/fixtures/insecure-switch.cfg: HIGH   SEC001  Type 7 obfuscation is off: line and user passwords are stored in clear text. Add 'service password-encryption'.
tests/fixtures/insecure-switch.cfg:7: HIGH   SEC002  'enable password' uses weak or no hashing. Use 'enable secret' instead.
tests/fixtures/insecure-switch.cfg:45: HIGH   SEC003  'line vty 5 15' allows Telnet ('transport input telnet ssh'). Use 'transport input ssh'.
tests/fixtures/insecure-switch.cfg:34: MEDIUM L2-001  'interface GigabitEthernet0/1' is a trunk on native VLAN 1. Set an unused native VLAN (VLAN hopping / double-tagging mitigation).
tests/fixtures/insecure-switch.cfg:17: LOW    VLAN001 VLAN 20 is defined but not assigned to any access port, SVI or trunk native VLAN. Remove it or prune it from trunks.
...
1 file(s) checked, 22 finding(s).
```

Options: `--format json` for machine-readable output, `--fail-on high` to fail
only on high-severity findings (useful in CI). To skip a rule for one file,
add a comment such as `! lint-ignore: OPS002 reason` to that file. ISP-R1 does
this because the simulated ISP has no route to the campus syslog server.

The linter checks text patterns. It does not run IOS or know platform
defaults, so it complements testing in Packet Tracer rather than replacing it.

## Key design decisions

- **Layer 3 at distribution.** VLANs end at each building's distribution
  pair, and the core is fully routed. A broadcast storm or STP problem in one
  building cannot reach the other, and the core converges with OSPF instead of
  STP.
- **STP root = HSRP active, split per VLAN.** Each distribution switch is root
  and gateway for about half of the VLANs. Both access uplinks carry traffic,
  and frames never cross the inter-distribution link just to reach the gateway.
- **VTP transparent.** Every switch defines only the VLANs it carries, so a
  stray VTP update with a higher revision number cannot wipe the VLAN database.
- **Native VLAN 999, unused ports in VLAN 666 and shut down.** Both are
  standard hardening steps against VLAN hopping and rogue devices.
- **DHCP on the edge router.** This was chosen to practice IOS DHCP pools and
  relay. In a real network, DHCP usually runs on dedicated servers (for
  example Windows Server or ISC Kea), and I would move it there.
- **Guest ACL inbound on the guest SVI.** The extended ACL sits as close to
  the source as possible and lists exactly what guests may reach, with a final
  `deny ... log`.
- **The ISP has no route to `10.10.0.0/16`.** Just like a real provider. If NAT
  breaks, Internet access breaks, which makes NAT faults easy to see (see
  troubleshooting scenario 5).

## Limitations and next steps

- Not yet built and captured in Packet Tracer (see Project status).
- IPv6 stops at the core. Next step: extend it to the distribution layer and
  user VLANs with SLAAC or DHCPv6 and HSRP for IPv6.
- Possible additions: DHCP snooping and Dynamic ARP Inspection on the access
  layer, OSPF authentication, NTP authentication, voice VLANs, wireless
  (WLC + lightweight APs), and SNMPv3.
- Passwords in the configs are lab placeholders in clear text so the files can
  be pasted. Never reuse them anywhere real.

## Build it yourself

1. Read the [build guide](docs/build-guide.md): device models, cabling table,
   server setup and paste order.
2. Use the [verification runbook](docs/verification.md) to prove each feature
   works.
3. Break it with the five troubleshooting scenarios and fix it again.

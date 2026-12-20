# LinkedIn and Resume Text

Ready-to-paste text for this project. Everything here describes a **lab
project**, so it stays accurate in an interview. Before posting, build the lab
in Packet Tracer and add a screenshot of the topology and a few show commands
to the LinkedIn entry as media.

---

## LinkedIn → Add profile section → Projects

**Project name**

```text
Enterprise Campus Network Lab (CCNA)
```

**Description** (about 1,300 characters; LinkedIn allows 2,000)

```text
Designed and documented a three-tier enterprise campus network (core, distribution and access) for a fictional two-building company, built as a hands-on CCNA lab in Cisco Packet Tracer.

What the design includes:
• 12 Cisco devices (ISR4331 routers, Catalyst 3650 and 2960 switches) with a complete IOS configuration for each
• VLSM addressing plan, per-building VLANs, 802.1Q trunks with a hardened native VLAN
• Rapid PVST+ with planned root bridges, LACP EtherChannel, and HSRP gateways aligned with the STP root for load sharing
• OSPFv2 single-area routing with equal-cost paths through a redundant core, plus an IPv6 dual-stack core running OSPFv3
• DHCP server and relay, NAT/PAT with static NAT for a public web server
• Standard and extended ACLs (SSH-only management, guest isolation), port security, NTP and centralized syslog

I also wrote a step-by-step build guide, a verification runbook with expected show-command output, and five troubleshooting scenarios (native VLAN mismatch, missing DHCP relay, passive OSPF interface, port-security violation, and partial NAT).

To check the configs, I wrote a Python linter (standard library only, 36 unit tests, runs in GitHub Actions) that flags issues such as Telnet on VTY lines, missing password encryption, trunks on native VLAN 1, and unused VLANs.

This is a lab project for learning, not production experience.
```

**Skills** (pick up to 5 for the project)

```text
Cisco IOS · Network Design · OSPF · VLAN · Network Security
```

Other good matches: Subnetting, Spanning Tree Protocol, EtherChannel, HSRP,
NAT, Access Control Lists, IPv6, Cisco Packet Tracer, Python, Troubleshooting.

**Project URL**: link the GitHub repository once it is published.

---

## Resume bullets

Use under a **Projects** heading (not under work experience).

**Enterprise Campus Network Lab (CCNA)** | Cisco Packet Tracer, Cisco IOS, Python

- Designed a redundant three-tier campus network for a fictional two-building company: 12 Cisco devices, 9 VLANs on a VLSM addressing plan, Rapid PVST+ root placement aligned with HSRP gateways, LACP EtherChannel, and single-area OSPFv2 with an IPv6 (OSPFv3) dual-stack core.
- Secured and documented the network with standard and extended ACLs, SSH-only management, port security, NAT/PAT, DHCP relay, NTP and syslog; wrote a build guide and a verification runbook with five troubleshooting scenarios.
- Wrote a Python config linter with 16 rules (for example Telnet on VTY lines, native VLAN 1, unused VLANs) and 36 unit tests, run automatically in GitHub Actions to check every config change.

---

## Interview talking points

Be ready to explain these, because they are the "why" behind the design:

1. **Why put Layer 3 at the distribution layer?** It keeps each building's
   VLANs, broadcasts and Spanning Tree inside that building. The core is
   routed and converges with OSPF instead of STP.
2. **Why should the STP root and the HSRP active router be the same switch?**
   Otherwise traffic goes up to the root, across the distribution link to the
   gateway, and back. Aligning them also lets both uplinks carry traffic,
   because each switch owns half the VLANs.
3. **What does scenario 5 teach?** With equal-cost paths, a config mistake on
   one path makes the fault look intermittent. You find it by comparing the
   paths, not by repeating the same ping.
4. **What would you change for production?** Move DHCP to dedicated servers,
   add DHCP snooping and Dynamic ARP Inspection, authenticate OSPF and NTP,
   use SNMPv3 monitoring, and take IPv6 all the way to the user VLANs.

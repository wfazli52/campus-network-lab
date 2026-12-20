# Addressing Plan and VLAN Table

Ridgeline Manufacturing is a **fictional** company used for this lab. All
addresses are private (RFC 1918) or documentation ranges (RFC 5737 /
RFC 3849), so nothing here collides with a real network.

| Block | Purpose |
|---|---|
| `10.10.0.0/16` | Whole campus (IPv4) |
| `10.10.254.0/24` | Loopbacks (`/32` each): router IDs, management, NTP/syslog source |
| `10.10.255.0/24` | Routed point-to-point links (`/30` each) |
| `203.0.113.0/29` | WAN between EDGE-R1 and the simulated ISP (RFC 5737 TEST-NET-3) |
| `198.51.100.0/24` | "The Internet" host on ISP-R1 Loopback0 (RFC 5737 TEST-NET-2) |
| `192.0.2.0/24` | "Internet" LAN behind ISP-R1 with INET-PC for outside-in tests (RFC 5737 TEST-NET-1) |
| `2001:db8:acad::/48` | Campus IPv6 (RFC 3849 documentation prefix) |
| `2001:db8:face::/64` | IPv6 WAN link to ISP |

**Readability rule:** for user VLANs the third octet equals the VLAN ID
(VLAN 120 is `10.10.120.0/x`). Anyone on the help desk can read a client's
VLAN straight from its IP address.

---

## VLAN table

VTP runs in **transparent** mode on every switch, so each switch defines only
the VLANs it actually carries. VLANs are local to a building: they stop at the
distribution layer, which is the Layer 3 boundary. No VLAN spans the core.

| VLAN | Name | Building | Purpose | Gateway (HSRP VIP) | STP root / HSRP active | DHCP |
|---:|---|---|---|---|---|---|
| 10 | A-STAFF | A | Office staff | 10.10.10.1 | DIST-A1 | Relayed to EDGE-R1 |
| 20 | A-FINANCE | A | Finance team | 10.10.20.1 | DIST-A2 | Relayed to EDGE-R1 |
| 30 | A-GUEST | A | Guest/visitor ports, Internet only (ACL `GUEST-A-IN`) | 10.10.30.1 | DIST-A2 | Relayed to EDGE-R1 |
| 50 | A-SERVERS | A | Syslog/DNS server, web server, IT jump host | 10.10.50.1 | DIST-A1 | Static |
| 99 | A-MGMT | A | Switch management SVIs | 10.10.99.1 | DIST-A1 | Static |
| 110 | B-STAFF | B | Office staff | 10.10.110.1 | DIST-B1 | Relayed to EDGE-R1 |
| 120 | B-PRODUCTION | B | Production-floor PCs and terminals | 10.10.120.1 | DIST-B2 | Relayed to EDGE-R1 |
| 130 | B-GUEST | B | Guest/visitor ports, Internet only (ACL `GUEST-B-IN`) | 10.10.130.1 | DIST-B2 | Relayed to EDGE-R1 |
| 199 | B-MGMT | B | Switch management SVIs | 10.10.199.1 | DIST-B1 | Static |
| 666 | PARKING-UNUSED | A + B | Every unused port is placed here **and** shut down | — | — | — |
| 999 | NATIVE-UNUSED | A + B | Native VLAN on all 802.1Q trunks; carries no user traffic | — | DIST-x1 | — |

VLAN 1 is not used for anything: no access ports, not the native VLAN, and
its SVI is shut down on the access switches.

### STP and HSRP load sharing

The two distribution switches in each building split the VLANs between them.
For each VLAN, the same switch is **both** the Rapid PVST+ root bridge
(priority 24576) and the HSRP active gateway (priority 110). The other switch is
the backup root (28672) and the HSRP standby. Keeping the two aligned means
traffic never crosses the inter-distribution EtherChannel just to reach its
gateway.

| Building | DIST-x1 is root + active for | DIST-x2 is root + active for |
|---|---|---|
| A | 10, 50, 99, 999 | 20, 30 |
| B | 110, 199, 999 | 120, 130 |

---

## VLSM table (IPv4)

Subnets were sized from the expected host count, largest first, and each was
given the smallest prefix that fits it with room to grow. The
`.1` is always the HSRP virtual gateway, `.2` is DIST-x1 and `.3` is DIST-x2.
DHCP excludes `.1` to `.10` in every client pool.

| VLAN | Name | Hosts needed | Prefix | Network | Mask | Usable range | Broadcast | Usable hosts |
|---:|---|---:|---|---|---|---|---|---:|
| 10 | A-STAFF | 180 | /24 | 10.10.10.0 | 255.255.255.0 | 10.10.10.1 – .254 | 10.10.10.255 | 254 |
| 110 | B-STAFF | 90 | /25 | 10.10.110.0 | 255.255.255.128 | 10.10.110.1 – .126 | 10.10.110.127 | 126 |
| 30 | A-GUEST | 80 | /25 | 10.10.30.0 | 255.255.255.128 | 10.10.30.1 – .126 | 10.10.30.127 | 126 |
| 20 | A-FINANCE | 40 | /26 | 10.10.20.0 | 255.255.255.192 | 10.10.20.1 – .62 | 10.10.20.63 | 62 |
| 120 | B-PRODUCTION | 45 | /26 | 10.10.120.0 | 255.255.255.192 | 10.10.120.1 – .62 | 10.10.120.63 | 62 |
| 130 | B-GUEST | 30 | /26 | 10.10.130.0 | 255.255.255.192 | 10.10.130.1 – .62 | 10.10.130.63 | 62 |
| 50 | A-SERVERS | 12 | /27 | 10.10.50.0 | 255.255.255.224 | 10.10.50.1 – .30 | 10.10.50.31 | 30 |
| 99 | A-MGMT | 6 | /28 | 10.10.99.0 | 255.255.255.240 | 10.10.99.1 – .14 | 10.10.99.15 | 14 |
| 199 | B-MGMT | 6 | /28 | 10.10.199.0 | 255.255.255.240 | 10.10.199.1 – .14 | 10.10.199.15 | 14 |
| — | P2P links (×11) | 2 each | /30 | 10.10.255.0 – .40 | 255.255.255.252 | see below | | 2 each |
| — | Loopbacks (×7) | 1 each | /32 | 10.10.254.x | 255.255.255.255 | see below | | 1 each |
| — | WAN | 3 | /29 | 203.0.113.0 | 255.255.255.248 | 203.0.113.1 – .6 | 203.0.113.7 | 6 |

The WAN is a `/29` rather than a `/30` because it needs a third public address,
`203.0.113.5`, for the static NAT of the web server.

### Fixed addresses

| Address | Device | Notes |
|---|---|---|
| 10.10.50.10 | SRV-01 (Packet Tracer Server) | Syslog + DNS server |
| 10.10.50.20 | SRV-WEB (Packet Tracer Server) | Web server, published as `203.0.113.5` by static NAT |
| 10.10.50.25 | IT-ADMIN (Packet Tracer PC) | Jump host; the only non-management host allowed to SSH to network devices |
| 10.10.99.2 / .3 | DIST-A1 / DIST-A2 VLAN 99 SVIs | |
| 10.10.99.11 / .12 | ACC-A1 / ACC-A2 management SVIs | Default gateway 10.10.99.1 |
| 10.10.199.2 / .3 | DIST-B1 / DIST-B2 VLAN 199 SVIs | |
| 10.10.199.11 / .12 | ACC-B1 / ACC-B2 management SVIs | Default gateway 10.10.199.1 |

### Loopbacks (router IDs)

| Device | Loopback0 (IPv4) | Loopback0 (IPv6) | OSPF router ID |
|---|---|---|---|
| EDGE-R1 | 10.10.254.1/32 | 2001:db8:acad:fffe::1/128 | 10.10.254.1 |
| CORE-SW1 | 10.10.254.2/32 | 2001:db8:acad:fffe::2/128 | 10.10.254.2 |
| CORE-SW2 | 10.10.254.3/32 | 2001:db8:acad:fffe::3/128 | 10.10.254.3 |
| DIST-A1 | 10.10.254.11/32 | — | 10.10.254.11 |
| DIST-A2 | 10.10.254.12/32 | — | 10.10.254.12 |
| DIST-B1 | 10.10.254.21/32 | — | 10.10.254.21 |
| DIST-B2 | 10.10.254.22/32 | — | 10.10.254.22 |
| ISP-R1 | 198.51.100.1/32 | 2001:db8:beef::1/128 | (no OSPF) |

### Point-to-point links (`/30`)

| Subnet | Side A | IP | Side B | IP |
|---|---|---|---|---|
| 10.10.255.0/30 | EDGE-R1 G0/0/1 | .1 | CORE-SW1 G1/0/1 | .2 |
| 10.10.255.4/30 | EDGE-R1 G0/0/2 | .5 | CORE-SW2 G1/0/1 | .6 |
| 10.10.255.8/30 | CORE-SW1 G1/0/2 | .9 | CORE-SW2 G1/0/2 | .10 |
| 10.10.255.12/30 | CORE-SW1 G1/0/3 | .13 | DIST-A1 G1/0/1 | .14 |
| 10.10.255.16/30 | CORE-SW1 G1/0/4 | .17 | DIST-A2 G1/0/1 | .18 |
| 10.10.255.20/30 | CORE-SW1 G1/0/5 | .21 | DIST-B1 G1/0/1 | .22 |
| 10.10.255.24/30 | CORE-SW1 G1/0/6 | .25 | DIST-B2 G1/0/1 | .26 |
| 10.10.255.28/30 | CORE-SW2 G1/0/3 | .29 | DIST-A1 G1/0/2 | .30 |
| 10.10.255.32/30 | CORE-SW2 G1/0/4 | .33 | DIST-A2 G1/0/2 | .34 |
| 10.10.255.36/30 | CORE-SW2 G1/0/5 | .37 | DIST-B1 G1/0/2 | .38 |
| 10.10.255.40/30 | CORE-SW2 G1/0/6 | .41 | DIST-B2 G1/0/2 | .42 |
| 203.0.113.0/29 | ISP-R1 G0/0/0 | .1 | EDGE-R1 G0/0/0 | .2 (static NAT uses .5) |
| 192.0.2.0/24 | ISP-R1 G0/0/1 | .1 | INET-PC | .10 (gateway 192.0.2.1) |

---

## IPv6 (dual-stack core)

IPv6 runs on the core layer (EDGE-R1, CORE-SW1, CORE-SW2) and the WAN, routed
with **OSPFv3 area 0**. EDGE-R1 originates `::/0` into OSPFv3. There is no NAT
for IPv6: the ISP routes the whole `/48` back to EDGE-R1. Link-local addresses
are set by hand (`FE80::<device number>`) so neighbor tables and next hops are
easy to read.

| Link / interface | Prefix | Side A | Side B |
|---|---|---|---|
| ISP-R1 ↔ EDGE-R1 | 2001:db8:face::/64 | ISP-R1 `::1` (FE80::2) | EDGE-R1 `::2` (FE80::1) |
| EDGE-R1 ↔ CORE-SW1 | 2001:db8:acad:ff00::/64 | EDGE-R1 `::1` (FE80::1) | CORE-SW1 `::2` (FE80::2) |
| EDGE-R1 ↔ CORE-SW2 | 2001:db8:acad:ff01::/64 | EDGE-R1 `::1` (FE80::1) | CORE-SW2 `::2` (FE80::3) |
| CORE-SW1 ↔ CORE-SW2 | 2001:db8:acad:ff02::/64 | CORE-SW1 `::1` (FE80::2) | CORE-SW2 `::2` (FE80::3) |
| Loopbacks | 2001:db8:acad:fffe::/64 | `::1` EDGE, `::2` CORE-SW1, `::3` CORE-SW2 (each `/128`) | |

Extending IPv6 to the distribution layer and user VLANs (with SLAAC or DHCPv6
and HSRP for IPv6) is listed as a next step in the README.

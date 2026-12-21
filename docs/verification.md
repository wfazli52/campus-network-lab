# Verification and Troubleshooting

This page lists the show commands that prove each feature works, what the
output should look like, and an end-to-end test plan. After that come five
troubleshooting scenarios: break something on purpose, read the symptoms, find
the cause, and fix it.

> **About the sample output.** The output blocks below show what the design
> should produce. They were written from the design and the device configs, not
> captured from a running lab. Your MAC addresses, timers, counters, interface
> IDs and OSPF DR/BDR roles (which depend on boot order) will differ. After you
> build the lab, replace these samples with your own captures or screenshots;
> that is the evidence a reviewer will look for.

## Quick checklist

| # | Feature | Command (device) | Pass when |
|---|---|---|---|
| 1 | VLANs | `show vlan brief` (ACC-A1) | VLANs 10, 20, 99, 666, 999 exist; user ports in 10/20; unused ports in 666 |
| 2 | Trunks | `show interfaces trunk` (ACC-A1) | Gi0/1 and Gi0/2 trunking, native 999, allowed 10,20,99,999 |
| 3 | Rapid PVST+ | `show spanning-tree vlan 10` (DIST-A1) | "This bridge is the root", mode `rstp` |
| 4 | EtherChannel | `show etherchannel summary` (DIST-A1) | `Po1(SU)` LACP with Gi1/0/23(P) Gi1/0/24(P) |
| 5 | HSRP | `show standby brief` (DIST-A1) | Active for 10, 50, 99; Standby for 20, 30 |
| 6 | OSPFv2 | `show ip ospf neighbor` (CORE-SW1) | 6 neighbors in FULL |
| 7 | Routing | `show ip route ospf` (DIST-A1) | Building B subnets via both cores (ECMP), `O*E2` default |
| 8 | IPv6 / OSPFv3 | `show ipv6 ospf neighbor`, `show ipv6 route` (CORE-SW1) | 2 neighbors in FULL, `OE2 ::/0` |
| 9 | DHCP | `show ip dhcp binding` (EDGE-R1) | One lease per DHCP client |
| 10 | NAT/PAT | `show ip nat translations` (EDGE-R1) | PAT entries on 203.0.113.2, static 203.0.113.5 ↔ 10.10.50.20 |
| 11 | ACLs | `show access-lists` (DIST-A2) | `GUEST-A-IN` deny entries have matches after the guest tests |
| 12 | Port security | `show port-security` (ACC-A1) | Fa0/1-18 secured, violation counts 0 |
| 13 | SSH | `show ip ssh` (any) | `SSH Enabled - version 2.0` |
| 14 | NTP | `show ntp status` (any internal device) | `Clock is synchronized`, reference 10.10.254.1 |
| 15 | Syslog | Services → SYSLOG on SRV-01 | Messages from every device |

---

## Layer 2

### VLANs: `show vlan brief` on ACC-A1

```text
VLAN Name                             Status    Ports
---- -------------------------------- --------- -------------------------------
1    default                          active
10   A-STAFF                          active    Fa0/1, Fa0/2, Fa0/3, Fa0/4
                                                Fa0/5, Fa0/6, Fa0/7, Fa0/8
                                                Fa0/9, Fa0/10, Fa0/11, Fa0/12
20   A-FINANCE                        active    Fa0/13, Fa0/14, Fa0/15, Fa0/16
                                                Fa0/17, Fa0/18
99   A-MGMT                           active
666  PARKING-UNUSED                   active    Fa0/19, Fa0/20, Fa0/21, Fa0/22
                                                Fa0/23, Fa0/24
999  NATIVE-UNUSED                    active
1002 fddi-default                     act/unsup
1003 token-ring-default               act/unsup
1004 fddinet-default                  act/unsup
1005 trnet-default                    act/unsup
```

What to check: VLAN 1 has **no** ports, and trunk ports (Gi0/1, Gi0/2) do not
appear here, which is normal.

### Trunks: `show interfaces trunk` on ACC-A1

```text
Port        Mode         Encapsulation  Status        Native vlan
Gi0/1       on           802.1q         trunking      999
Gi0/2       on           802.1q         trunking      999

Port        Vlans allowed on trunk
Gi0/1       10,20,99,999
Gi0/2       10,20,99,999

Port        Vlans allowed and active in management domain
Gi0/1       10,20,99,999
Gi0/2       10,20,99,999

Port        Vlans in spanning tree forwarding state and not pruned
Gi0/1       10,99,999
Gi0/2       20
```

The last section shows Rapid PVST+ load sharing at work. DIST-A1 is root for
VLANs 10, 99 and 999, so ACC-A1 forwards those on Gi0/1 (towards DIST-A1).
DIST-A2 is root for VLAN 20, so VLAN 20 forwards on Gi0/2. Each uplink
carries traffic and neither sits idle.

### Rapid PVST+: `show spanning-tree vlan 10` on DIST-A1

```text
VLAN0010
  Spanning tree enabled protocol rstp
  Root ID    Priority    24586
             Address     00d0.97a1.0a01
             This bridge is the root
             Hello Time  2 sec  Max Age 20 sec  Forward Delay 15 sec

  Bridge ID  Priority    24586  (priority 24576 sys-id-ext 10)
             Address     00d0.97a1.0a01
             Hello Time  2 sec  Max Age 20 sec  Forward Delay 15 sec
             Aging Time  300 sec

Interface           Role Sts Cost      Prio.Nbr Type
------------------- ---- --- --------- -------- --------------------------------
Gi1/0/3             Desg FWD 4         128.3    P2p
Gi1/0/4             Desg FWD 4         128.4    P2p
Po1                 Desg FWD 3         128.27   P2p
```

### Same VLAN from the access side: `show spanning-tree vlan 10` on ACC-A1

```text
VLAN0010
  Spanning tree enabled protocol rstp
  Root ID    Priority    24586
             Address     00d0.97a1.0a01
             Cost        4
             Port        25(GigabitEthernet0/1)
...
Interface           Role Sts Cost      Prio.Nbr Type
------------------- ---- --- --------- -------- --------------------------------
Fa0/1               Desg FWD 19        128.1    P2p Edge
Gi0/1               Root FWD 4         128.25   P2p
Gi0/2               Altn BLK 4         128.26   P2p
```

`Altn BLK` on Gi0/2 is correct: it is the redundant path to the root and
Rapid PVST+ will unblock it within about a second if Gi0/1 fails. `Edge` on
Fa0/1 shows PortFast is active on the user port.

Also check `show spanning-tree vlan 20` on ACC-A1: the roles swap
(Gi0/2 Root, Gi0/1 Altn).

### EtherChannel: `show etherchannel summary` on DIST-A1

```text
Flags:  D - down        P - bundled in port-channel
        I - stand-alone s - suspended
        H - Hot-standby (LACP only)
        R - Layer3      S - Layer2
        U - in use      f - failed to allocate aggregator
...
Number of channel-groups in use: 1
Number of aggregators:           1

Group  Port-channel  Protocol    Ports
------+-------------+-----------+-----------------------------------------------
1      Po1(SU)         LACP      Gi1/0/23(P) Gi1/0/24(P)
```

`SU` = Layer 2, in use. `(P)` = bundled. If you see `(I)` or `(s)`, check
that both ends use `mode active` (or one active, one passive) and have
identical trunk settings.

### Port security: `show port-security` on ACC-A1

```text
Secure Port MaxSecureAddr CurrentAddr SecurityViolation Security Action
               (Count)       (Count)        (Count)
--------------------------------------------------------------------
        Fa0/1        2          1                 0         Restrict
        Fa0/2        2          0                 0         Restrict
...
       Fa0/13        2          1                 0         Restrict
...
       Fa0/18        2          0                 0         Restrict
----------------------------------------------------------------------
```

`show port-security address` lists the sticky MAC learned on Fa0/1 (PC-A-STAFF).
Sticky MACs are written into the running config, so `write memory` keeps them
across a reload.

---

## Layer 3

### HSRP: `show standby brief` on DIST-A1

```text
                     P indicates configured to preempt.
                     |
Interface   Grp  Pri P State   Active          Standby         Virtual IP
Vl10        10   110 P Active  local           10.10.10.3      10.10.10.1
Vl20        20   100 P Standby 10.10.20.3      local           10.10.20.1
Vl30        30   100 P Standby 10.10.30.3      local           10.10.30.1
Vl50        50   110 P Active  local           10.10.50.3      10.10.50.1
Vl99        99   110 P Active  local           10.10.99.3      10.10.99.1
```

Compare with `show spanning-tree root` on the same switch: the VLANs where it is
HSRP Active are the VLANs where it is the STP root.

### OSPFv2 neighbors: `show ip ospf neighbor` on CORE-SW1

```text
Neighbor ID     Pri   State           Dead Time   Address         Interface
10.10.254.1       1   FULL/BDR        00:00:33    10.10.255.1     GigabitEthernet1/0/1
10.10.254.3       1   FULL/DR         00:00:35    10.10.255.10    GigabitEthernet1/0/2
10.10.254.11      1   FULL/DR         00:00:31    10.10.255.14    GigabitEthernet1/0/3
10.10.254.12      1   FULL/DR         00:00:38    10.10.255.18    GigabitEthernet1/0/4
10.10.254.21      1   FULL/DR         00:00:32    10.10.255.22    GigabitEthernet1/0/5
10.10.254.22      1   FULL/DR         00:00:36    10.10.255.26    GigabitEthernet1/0/6
```

CORE-SW1 should have **6** neighbors and CORE-SW2 should have **6**. Each
distribution switch has **2** (one per core). EDGE-R1 has **2**.

### Routing table: `show ip route ospf` on DIST-A1

```text
Gateway of last resort is 10.10.255.13 to network 0.0.0.0

O*E2  0.0.0.0/0 [110/1] via 10.10.255.13, 00:12:40, GigabitEthernet1/0/1
                [110/1] via 10.10.255.29, 00:12:40, GigabitEthernet1/0/2
      10.0.0.0/8 is variably subnetted, 31 subnets, 7 masks
O        10.10.110.0/25 [110/30] via 10.10.255.13, 00:12:40, GigabitEthernet1/0/1
                        [110/30] via 10.10.255.29, 00:12:40, GigabitEthernet1/0/2
O        10.10.120.0/26 [110/30] via 10.10.255.13, 00:12:40, GigabitEthernet1/0/1
                        [110/30] via 10.10.255.29, 00:12:40, GigabitEthernet1/0/2
O        10.10.130.0/26 [110/30] via 10.10.255.13, ...
O        10.10.199.0/28 [110/30] via 10.10.255.13, ...
O        10.10.254.1/32 [110/21] via 10.10.255.13, ...
                        [110/21] via 10.10.255.29, ...
O        10.10.254.2/32 [110/11] via 10.10.255.13, 00:12:40, GigabitEthernet1/0/1
O        10.10.254.3/32 [110/11] via 10.10.255.29, 00:12:40, GigabitEthernet1/0/2
...
```

What to check:

- `O*E2 0.0.0.0/0` is the default route that EDGE-R1 originates
  (`default-information originate`).
- Building B subnets have **two** equal-cost next hops, one through each core.
- Costs follow `auto-cost reference-bandwidth 10000`: a 1 Gbps link costs 10.
  Building B is 10 (to the core) + 10 (core to DIST-B) + 10 (the SVI) = 30.

### IPv6 / OSPFv3 on CORE-SW1

`show ipv6 ospf neighbor`:

```text
Neighbor ID     Pri   State           Dead Time   Interface ID    Interface
10.10.254.1       1   FULL/BDR        00:00:37    6               GigabitEthernet1/0/1
10.10.254.3       1   FULL/DR         00:00:31    2               GigabitEthernet1/0/2
```

`show ipv6 route ospf`:

```text
OE2 ::/0 [110/1]
     via FE80::1, GigabitEthernet1/0/1
O   2001:DB8:ACAD:FF01::/64 [110/20]
     via FE80::1, GigabitEthernet1/0/1
     via FE80::3, GigabitEthernet1/0/2
O   2001:DB8:ACAD:FFFE::1/128 [110/11]
     via FE80::1, GigabitEthernet1/0/1
O   2001:DB8:ACAD:FFFE::3/128 [110/11]
     via FE80::3, GigabitEthernet1/0/2
```

The next hops are the hand-set link-local addresses (FE80::1 = EDGE-R1,
FE80::3 = CORE-SW2), which makes them easy to read. End-to-end test:

```text
CORE-SW1# ping 2001:DB8:BEEF::1 source Loopback0
!!!!!
Success rate is 100 percent (5/5)
```

### DHCP: `show ip dhcp binding` on EDGE-R1

```text
IP address       Client-ID/              Lease expiration        Type
                 Hardware address
10.10.10.11      0060.5C2B.1A01          --                      Automatic
10.10.20.11      0060.5C2B.1A02          --                      Automatic
10.10.30.11      0060.5C2B.1A03          --                      Automatic
10.10.10.12      0060.5C2B.1A04          --                      Automatic
10.10.110.11     0060.5C2B.1B01          --                      Automatic
10.10.120.11     0060.5C2B.1B02          --                      Automatic
10.10.130.11     0060.5C2B.1B03          --                      Automatic
10.10.110.12     0060.5C2B.1B04          --                      Automatic
```

Every lease starts at `.11` because `.1` to `.10` are excluded. Also check
`show ip interface vlan 10 | include Helper` on a DIST switch:
`Helper address is 10.10.254.1`.

### NAT/PAT: `show ip nat translations` on EDGE-R1

Run a ping from PC-A-STAFF to `198.51.100.1` first.

```text
Pro  Inside global      Inside local       Outside local      Outside global
icmp 203.0.113.2:1      10.10.10.11:1      198.51.100.1:1     198.51.100.1:1
icmp 203.0.113.2:2      10.10.10.11:2      198.51.100.1:2     198.51.100.1:2
---  203.0.113.5        10.10.50.20        ---                ---
```

- Lines with `203.0.113.2:<port>` are **PAT** (many inside hosts share the WAN
  address).
- The `---` line is the **static NAT** that publishes SRV-WEB. From INET-PC,
  open a browser to `http://203.0.113.5`: the SRV-WEB page should load.
- `show ip nat statistics` should list **both** G0/0/1 and G0/0/2 as inside
  interfaces (see troubleshooting scenario 5).

### ACLs: `show access-lists` on DIST-A2

Run the guest tests in the end-to-end plan first, so the counters move.

```text
Standard IP access list SSH-MGMT
    10 permit host 10.10.50.25
    20 permit 10.10.99.0, wildcard bits 0.0.0.15
    30 permit 10.10.199.0, wildcard bits 0.0.0.15
    40 deny   any log
Extended IP access list GUEST-A-IN
    10 permit udp host 0.0.0.0 eq bootpc host 255.255.255.255 eq bootps (4 match(es))
    20 permit udp 10.10.30.0 0.0.0.127 eq bootpc host 10.10.254.1 eq bootps
    30 permit udp host 10.10.254.1 eq bootps 10.10.30.0 0.0.0.3 eq bootps
    40 permit udp 10.10.30.0 0.0.0.127 host 10.10.50.10 eq domain (2 match(es))
    50 deny ip any 10.0.0.0 0.255.255.255 (8 match(es))
    60 deny ip any 172.16.0.0 0.15.255.255
    70 deny ip any 192.168.0.0 0.0.255.255
    80 permit ip 10.10.30.0 0.0.0.127 any (8 match(es))
    90 deny ip any any log
```

Entry 30 is for DHCP replies to the relay address of the other distribution
switch. The core can send that reply through either switch, so it may cross
VLAN 30 and arrive on this interface. Without the entry, the ACL drops it.

DIST-A2 is the HSRP active gateway for VLAN 30, so guest traffic is routed (and
counted) there. DIST-A1 has the same ACL with near-zero counters.

---

## Management plane

| Command | Device | Expected |
|---|---|---|
| `show ip ssh` | any | `SSH Enabled - version 2.0` |
| `ssh -l netadmin 10.10.99.11` | IT-ADMIN (Command Prompt) | Password prompt, then the ACC-A1 banner and prompt |
| `telnet 10.10.99.11` | IT-ADMIN | `Connection refused`: VTY lines accept SSH only |
| `ssh -l netadmin 10.10.99.11` | PC-A-STAFF | Connection refused: `SSH-MGMT` permits only the jump host and management subnets |
| `show ntp status` | CORE-SW1 | `Clock is synchronized, stratum 4, reference is 10.10.254.1` |
| `show ntp associations` | EDGE-R1 | `*~203.0.113.1` (synchronized to ISP-R1, stratum 2) |
| `show logging` | any | `Logging to 10.10.50.10` and `Trap logging: level informational` |
| SRV-01 → Services → SYSLOG | — | Entries from all 11 campus devices, e.g. `%LINK-3-UPDOWN`, `%OSPF-5-ADJCHG` |

---

## End-to-end test plan

| # | From | To | Command | Expected | Proves |
|---|---|---|---|---|---|
| 1 | PC-A-STAFF | 10.10.10.1 | `ping` | Success | HSRP gateway |
| 2 | PC-A-STAFF | PC-A-FIN | `ping` | Success | Inter-VLAN routing (SVIs) |
| 3 | PC-A-STAFF | PC-B-PROD | `ping` | Success | OSPF across the core |
| 4 | PC-B-STAFF | 198.51.100.1 | `ping` | Success | Default route + PAT |
| 5 | PC-B-STAFF | web.ridgeline.lab | browser | SRV-WEB page | DNS on SRV-01 |
| 6 | INET-PC | http://203.0.113.5 | browser | SRV-WEB page | Static NAT |
| 7 | LAPTOP-A-GUEST | 198.51.100.1 | `ping` | Success | Guest Internet access |
| 8 | LAPTOP-A-GUEST | PC-A-STAFF | `ping` | **Fails** | `GUEST-A-IN` blocks internal access |
| 9 | LAPTOP-B-GUEST | 10.10.50.20 | `ping` | **Fails** | `GUEST-B-IN` blocks internal access |
| 10 | LAPTOP-B-GUEST | web.ridgeline.lab | browser | Name resolves, page does **not** load | DNS allowed, HTTP to internal blocked |
| 11 | PC-A-STAFF | 10.10.10.1 | `ping -t`, then shut down DIST-A1 | A few lost replies, then success | HSRP failover |
| 12 | PC-A-STAFF | 10.10.110.11 | `ping -t`, then `shutdown` G1/0/1 on DIST-A1 | At most a few losses | OSPF reroute through CORE-SW2 |
| 13 | CORE-SW1 | 2001:DB8:BEEF::1 | `ping ... source Loopback0` | Success | IPv6 dual-stack core |

---

## Troubleshooting scenarios

Each scenario introduces one realistic fault. Try to find the cause from the
symptoms and show commands before you read the fix.

### Scenario 1: Native VLAN mismatch on an access uplink

**Break it** (on ACC-A1):

```text
interface GigabitEthernet0/1
 switchport trunk native vlan 1
```

**Symptoms**

- Both switches log `%CDP-4-NATIVE_VLAN_MISMATCH: Native VLAN mismatch
  discovered on GigabitEthernet0/1 (1), with DIST-A1 GigabitEthernet1/0/3 (999)`.
- Spanning Tree can put the link in a *PVID-inconsistent* blocking state, so
  ACC-A1 loses its primary uplink and everything shifts to Gi0/2. Users may only
  notice a short outage, but redundancy for the whole switch is gone.

**Diagnose**

```text
ACC-A1# show interfaces trunk                  ! Native vlan column: 1 vs 999
DIST-A1# show interfaces trunk                 ! Gi1/0/3 shows 999
ACC-A1# show spanning-tree inconsistentports
ACC-A1# show cdp neighbors detail              ! Native VLAN of the neighbor
```

**Root cause:** the two ends of an 802.1Q trunk disagree on which VLAN is
untagged. Untagged frames leak between VLAN 1 and VLAN 999, which is also the
basis of VLAN-hopping attacks.

**Fix**

```text
ACC-A1(config)# interface GigabitEthernet0/1
ACC-A1(config-if)# switchport trunk native vlan 999
```

**Lesson:** set the native VLAN on **both** ends, every time. The linter's
`L2-001` rule flags trunks still on native VLAN 1.

### Scenario 2: New VLAN has no DHCP relay

**Break it**: remove the relay from VLAN 20 on **both** distribution switches.
(Removing it from just one is not enough: both switches see the broadcast and
either one can relay it. That redundancy is by design.)

```text
DIST-A1(config)# interface Vlan20
DIST-A1(config-if)# no ip helper-address 10.10.254.1
DIST-A2(config)# interface Vlan20
DIST-A2(config-if)# no ip helper-address 10.10.254.1
```

Then on PC-A-FIN, set IP Configuration to Static and back to DHCP.

**Symptoms**

- PC-A-FIN shows `DHCP request failed` and an APIPA address (`169.254.x.x`).
- Every other VLAN still gets addresses, so the DHCP server is fine.

**Diagnose**

```text
DIST-A2# show ip interface Vlan20 | include Helper   ! "Helper address is not set"
EDGE-R1# show ip dhcp pool A-FINANCE                 ! Leased addresses does not increase
EDGE-R1# show ip dhcp binding                        ! No 10.10.20.x entries
```

**Root cause:** a DHCP DISCOVER is a broadcast. Routers do not forward
broadcasts, so without `ip helper-address` the request never leaves VLAN 20.

**Fix:** put `ip helper-address 10.10.254.1` back on `interface Vlan20` on both
switches.

**Lesson:** whenever you add a client VLAN, add the helper on **every** gateway
for that VLAN, and add the DHCP pool. Make both part of the change checklist.

### Scenario 3: OSPF uplink left passive

**Break it** (on DIST-B1):

```text
router ospf 1
 passive-interface GigabitEthernet1/0/1
```

**Symptoms**

- CORE-SW1 logs `%OSPF-5-ADJCHG: Process 1, Nbr 10.10.254.21 on
  GigabitEthernet1/0/5 from FULL to DOWN`.
- **Users notice nothing.** Traffic still flows through CORE-SW2, so this
  fault hides behind the redundancy until the second uplink fails too.

**Diagnose**

```text
CORE-SW1# show ip ospf neighbor          ! 5 neighbors instead of 6
DIST-B1# show ip ospf neighbor           ! only 10.10.254.3 (CORE-SW2)
DIST-B1# show ip protocols               ! Gi1/0/1 listed under "Passive Interface(s)"
DIST-B1# show ip ospf interface brief    ! Gi1/0/1 with "Nbrs F/C 0/0"
```

**Root cause:** a passive interface stops sending Hellos, so no adjacency can
form on it, even though its subnet is still advertised.

**Fix**

```text
DIST-B1(config)# router ospf 1
DIST-B1(config-router)# no passive-interface GigabitEthernet1/0/1
```

**Lesson:** redundancy hides faults. Check neighbor counts as well as
reachability, and alert on `%OSPF-5-ADJCHG` messages in syslog.

### Scenario 4: Port security shuts down a server port

**Break it**: on ACC-A2, unplug SRV-WEB from Fa0/2 and plug a laptop into
Fa0/2 instead. Server ports allow **one** sticky MAC with violation mode
`shutdown`.

**Symptoms**

- The link LED on Fa0/2 goes red; the laptop gets no connectivity.
- ACC-A2 logs `%PORT_SECURITY-2-PSECURE_VIOLATION` and
  `%PM-4-ERR_DISABLE: psecure-violation error detected on Fa0/2`.
- Plugging SRV-WEB back in does **not** fix it: the port is err-disabled.

**Diagnose**

```text
ACC-A2# show interfaces status err-disabled
ACC-A2# show port-security interface FastEthernet0/2   ! Port Status: Secure-shutdown, Violation Count: 1
ACC-A2# show port-security address                     ! the sticky MAC of the server
```

**Root cause:** port security worked as designed: an unknown MAC appeared on a
port locked to one server.

**Fix** (only after you confirm the new device is allowed there):

```text
ACC-A2(config)# interface FastEthernet0/2
ACC-A2(config-if)# no switchport port-security mac-address sticky <old-MAC>
ACC-A2(config-if)# shutdown
ACC-A2(config-if)# no shutdown
```

(On real IOS, `clear port-security sticky interface Fa0/2` does the first step
in one command.) If the server simply goes back on the port, `shutdown` /
`no shutdown` alone is enough. `errdisable recovery` would also re-enable the
port after 300 seconds, but if the cause is still there it will shut down
again.

**Lesson:** `restrict` (user ports) drops and counts; `shutdown` (server ports)
disables the port. Choose per port role, and document the unlock procedure for
the help desk.

### Scenario 5: NAT missing on one inside interface

**Break it** (on EDGE-R1):

```text
interface GigabitEthernet0/0/2
 no ip nat inside
```

**Symptoms**

- Internet access works for **some** destinations or hosts and fails for others,
  or fails on and off. Internal traffic is unaffected.
- This is the hardest kind of fault to report: "the Internet is flaky".

**Diagnose**

```text
EDGE-R1# show ip nat statistics      ! Inside interfaces: only GigabitEthernet0/0/1
EDGE-R1# show ip nat translations    ! no entries for the affected hosts
EDGE-R1# show ip route 10.10.110.0   ! two equal-cost paths: via CORE-SW1 and CORE-SW2
EDGE-R1# debug ip nat                ! translations only for packets arriving on G0/0/1
```

**Root cause:** OSPF load-shares between the two cores, so some flows enter
EDGE-R1 on G0/0/2. Those packets are not translated and leave with a
`10.10.x.x` source. ISP-R1 has no route back to RFC 1918 space (by design, like
a real ISP), so the replies never arrive.

**Fix**

```text
EDGE-R1(config)# interface GigabitEthernet0/0/2
EDGE-R1(config-if)# ip nat inside
```

**Lesson:** with redundant paths, every inside-facing interface needs
`ip nat inside`. When a fault looks intermittent, look for equal-cost paths
that behave differently.

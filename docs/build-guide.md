# Build Guide: Rebuilding the Lab in Cisco Packet Tracer

This guide rebuilds the whole Ridgeline Manufacturing campus in **Cisco
Packet Tracer** from an empty workspace. Plan on two to three hours the first
time.

> **About accuracy.** The configs in [`configs/`](../configs) are written in
> standard Cisco IOS syntax. Packet Tracer only implements part of IOS, so a
> few lines may be rejected with `% Invalid input`. The commands most likely to
> cause trouble, and what to do about each, are listed in
> [Packet Tracer quirks](#packet-tracer-quirks). If you find another one, note
> it in that table.

## 1. Get Packet Tracer

1. Create a free account at [netacad.com](https://www.netacad.com) and enroll in
   the free *Getting Started with Cisco Packet Tracer* course. The download link
   is in that course and in the Resources menu.
2. Install **Packet Tracer 8.2.x** or newer. Older versions do not have the
   ISR4331 or Catalyst 3650 models used here.

## 2. Bill of materials

| Qty | Hostname(s) | Packet Tracer model | Where to find it in the device picker |
|---:|---|---|---|
| 2 | ISP-R1, EDGE-R1 | **4331** (ISR4331) | Network Devices → Routers |
| 6 | CORE-SW1, CORE-SW2, DIST-A1, DIST-A2, DIST-B1, DIST-B2 | **3650-24PS** (Catalyst 3650) | Network Devices → Switches |
| 4 | ACC-A1, ACC-A2, ACC-B1, ACC-B2 | **2960-24TT** (Catalyst 2960) | Network Devices → Switches |
| 2 | SRV-01, SRV-WEB | **Server-PT** | End Devices |
| 8 | IT-ADMIN, INET-PC, PC-A-STAFF, PC-A-FIN, PC-A-STAFF2, PC-B-STAFF, PC-B-PROD, PC-B-STAFF2 | **PC-PT** | End Devices |
| 2 | LAPTOP-A-GUEST, LAPTOP-B-GUEST | **Laptop-PT** | End Devices |

> **Important (3650 power):** a new 3650-24PS has **no power supply** fitted, so
> it stays dark and its ports stay down. For each of the six 3650s, open the
> device, go to the **Physical** tab, and drag an **AC-POWER-SUPPLY** module
> into the empty power slot at the back of the chassis. The switch boots once
> the module is in.

Tip: lay the devices out in tiers like the diagram in the README (ISP at the
top, then EDGE-R1, then the core, then the distribution pairs, then access
switches and hosts). Use **Options → Preferences → Always Show Port Labels**
so you can check the cabling.

## 3. Cabling

Use **Copper Straight-Through** for every link. Modern Catalyst ports
auto-MDIX, so you do not need crossover cables.

### Infrastructure links

| From | Port | To | Port | Link type |
|---|---|---|---|---|
| ISP-R1 | G0/0/0 | EDGE-R1 | G0/0/0 | WAN (`203.0.113.0/29`) |
| ISP-R1 | G0/0/1 | INET-PC | Fa0 | Simulated Internet LAN |
| EDGE-R1 | G0/0/1 | CORE-SW1 | G1/0/1 | Routed /30 |
| EDGE-R1 | G0/0/2 | CORE-SW2 | G1/0/1 | Routed /30 |
| CORE-SW1 | G1/0/2 | CORE-SW2 | G1/0/2 | Routed /30 |
| CORE-SW1 | G1/0/3 | DIST-A1 | G1/0/1 | Routed /30 |
| CORE-SW1 | G1/0/4 | DIST-A2 | G1/0/1 | Routed /30 |
| CORE-SW1 | G1/0/5 | DIST-B1 | G1/0/1 | Routed /30 |
| CORE-SW1 | G1/0/6 | DIST-B2 | G1/0/1 | Routed /30 |
| CORE-SW2 | G1/0/3 | DIST-A1 | G1/0/2 | Routed /30 |
| CORE-SW2 | G1/0/4 | DIST-A2 | G1/0/2 | Routed /30 |
| CORE-SW2 | G1/0/5 | DIST-B1 | G1/0/2 | Routed /30 |
| CORE-SW2 | G1/0/6 | DIST-B2 | G1/0/2 | Routed /30 |
| DIST-A1 | G1/0/23 | DIST-A2 | G1/0/23 | LACP Po1 member |
| DIST-A1 | G1/0/24 | DIST-A2 | G1/0/24 | LACP Po1 member |
| DIST-B1 | G1/0/23 | DIST-B2 | G1/0/23 | LACP Po1 member |
| DIST-B1 | G1/0/24 | DIST-B2 | G1/0/24 | LACP Po1 member |
| DIST-A1 | G1/0/3 | ACC-A1 | G0/1 | 802.1Q trunk |
| DIST-A1 | G1/0/4 | ACC-A2 | G0/1 | 802.1Q trunk |
| DIST-A2 | G1/0/3 | ACC-A1 | G0/2 | 802.1Q trunk |
| DIST-A2 | G1/0/4 | ACC-A2 | G0/2 | 802.1Q trunk |
| DIST-B1 | G1/0/3 | ACC-B1 | G0/1 | 802.1Q trunk |
| DIST-B1 | G1/0/4 | ACC-B2 | G0/1 | 802.1Q trunk |
| DIST-B2 | G1/0/3 | ACC-B1 | G0/2 | 802.1Q trunk |
| DIST-B2 | G1/0/4 | ACC-B2 | G0/2 | 802.1Q trunk |

### End hosts

| Host | Connects to | Port | VLAN | IP settings |
|---|---|---|---|---|
| SRV-01 | ACC-A2 | Fa0/1 | 50 | Static 10.10.50.10/27, GW 10.10.50.1, DNS 10.10.50.10 |
| SRV-WEB | ACC-A2 | Fa0/2 | 50 | Static 10.10.50.20/27, GW 10.10.50.1, DNS 10.10.50.10 |
| IT-ADMIN | ACC-A2 | Fa0/3 | 50 | Static 10.10.50.25/27, GW 10.10.50.1, DNS 10.10.50.10 |
| PC-A-STAFF | ACC-A1 | Fa0/1 | 10 | DHCP |
| PC-A-FIN | ACC-A1 | Fa0/13 | 20 | DHCP |
| LAPTOP-A-GUEST | ACC-A2 | Fa0/5 | 30 | DHCP |
| PC-A-STAFF2 | ACC-A2 | Fa0/15 | 10 | DHCP |
| PC-B-STAFF | ACC-B1 | Fa0/1 | 110 | DHCP |
| PC-B-PROD | ACC-B1 | Fa0/13 | 120 | DHCP |
| LAPTOP-B-GUEST | ACC-B2 | Fa0/1 | 130 | DHCP |
| PC-B-STAFF2 | ACC-B2 | Fa0/11 | 110 | DHCP |
| INET-PC | ISP-R1 | G0/0/1 | — | Static 192.0.2.10/24, GW 192.0.2.1 |

## 4. Set up the servers

On **SRV-01** (Services tab):

1. **SYSLOG**: turn the service **On**. Device logs appear here once the
   network is up.
2. **DNS**: turn the service **On** and add these A records:
   - `web.ridgeline.lab` → `10.10.50.20`
   - `srv-01.ridgeline.lab` → `10.10.50.10`
3. Turn **DHCP** **Off**. EDGE-R1 hands out addresses, and a second DHCP
   server in VLAN 50 would only cause confusion.

On **SRV-WEB**: leave **HTTP** on. Optionally edit `index.html` to say
"Ridgeline public web server" so you can tell it apart in tests.

## 5. Load the configurations

Configure the devices **from the top down** (ISP-R1, EDGE-R1, CORE-SW1/2,
the DIST switches, then the ACC switches). That way each device has a working
upstream neighbor by the time you reach it.

For each device:

1. Open the device → **CLI** tab. Answer `no` to the initial configuration
   dialog and press Enter.
2. Type `enable`, then `configure terminal`.
3. Open the matching file in `configs/` (for example `configs/DIST-A1.cfg`),
   copy it, and paste it into the CLI. Lines that start with `!` are comments
   and are ignored.
   - The Packet Tracer CLI can drop characters from very long pastes. Paste
     one section at a time (between the `!` separators) if you see garbled
     lines.
4. Watch for `% Invalid input detected` lines and compare them against
   [Packet Tracer quirks](#packet-tracer-quirks).
5. Type `end`, then `copy running-config startup-config` (or `write memory`).

After the last device, click **Fast Forward Time** (bottom bar) a few times so
that Spanning Tree, LACP, HSRP and OSPF converge.

Then set every DHCP host to **DHCP** on its Desktop → IP Configuration page.
Each one should get an address in its VLAN's subnet within a few seconds.

## 6. Verify

Work through [`verification.md`](verification.md). It lists every show command
with its expected output and an end-to-end test plan. Then try the
[troubleshooting scenarios](verification.md#troubleshooting-scenarios): break
something on purpose, find it from the symptoms, and fix it.

## 7. Save your work

Use **File → Save As** and keep the `.pkt` file next to this repo (for example
`packet-tracer/campus-network-lab.pkt`). Take screenshots of the topology and
of a few key show commands for your portfolio. They are your evidence that the
lab was really built and tested.

---

## Packet Tracer quirks

Packet Tracer implements a subset of IOS, and support differs between
versions and device models. If a line is rejected, it is usually one of these.

| Command (device) | What can happen in Packet Tracer | What to do |
|---|---|---|
| *(any 3650)* power | Switch is dark, every port is down | Add the **AC-POWER-SUPPLY** module (see section 2). |
| `switchport mode trunk` (3650) | `Command rejected: An interface whose trunk encapsulation is "Auto" can not be configured to "trunk" mode.` | Enter `switchport trunk encapsulation dot1q` first, then repeat `switchport mode trunk`. Real Catalyst 3650s only support 802.1Q, which is why the configs leave this line out. |
| `crypto key generate rsa general-keys modulus 2048` | Some versions do not accept the inline keywords | Enter `crypto key generate rsa`, then answer `2048` at the prompt. `hostname` and `ip domain-name` must already be set. |
| `version 16.x`, `version 15.0` | Rejected or ignored | Harmless. The line only records the IOS version and is set by the device. |
| `no ip http secure-server`, `ip ssh time-out`, `ip ssh authentication-retries`, `login block-for` | May be missing on some models | Harmless. These are hardening extras; the lab works without them. |
| `logging source-interface`, `ntp source` | May be missing on some models | Harmless. Logs and NTP still work, sourced from the outgoing interface. |
| `ntp master 2` (ISP-R1) | Not available on some router models | Turn on the **NTP** service on SRV-01 and, on EDGE-R1, replace `ntp server 203.0.113.1` with `ntp server 10.10.50.10`. |
| `errdisable recovery cause psecure-violation` (2960) | Some causes are not available | Harmless. Recover an err-disabled port by hand with `shutdown` / `no shutdown`. |
| `channel-protocol lacp` (3650) | May be rejected | Harmless. `channel-group 1 mode active` already selects LACP. |
| `auto-cost reference-bandwidth 10000` | Accepted, but warns that it must match on every router | Expected. It is set on every OSPF router in this lab. |
| `deny ... log` in ACLs | The `log` keyword may be ignored | Harmless. Matches still show in `show access-lists`. |
| IPv6 on the 3650 (`ipv6 unicast-routing`, `ipv6 address`) | Rejected on some versions | Enter `sdm prefer dual-ipv4-and-ipv6 default`, save, then `reload`. The switch comes back with IPv6 routing enabled. |

## Lint the configs before you paste

The repo includes a small linter that catches common mistakes (such as Telnet
on the VTY lines, a missing `service password-encryption`, or a VLAN that is
defined but never used). Run it after editing any config:

```powershell
python tools/ios_lint.py configs/
```

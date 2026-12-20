"""Tests for tools/ios_lint.py. Run with:  python -m unittest discover -s tests -v"""
import contextlib
import io
import json
import sys
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))

import ios_lint  # noqa: E402

FIXTURES = REPO / "tests" / "fixtures"

# A minimal config that satisfies every rule. Tests add or remove lines from it.
GOOD = """\
service timestamps log datetime msec
service password-encryption
hostname GOOD
enable secret x
username admin privilege 15 secret x
ip ssh version 2
no ip http server
vtp mode transparent
vlan 10
 name USERS
vlan 999
 name NATIVE
interface FastEthernet0/1
 switchport access vlan 10
 switchport mode access
 switchport port-security
 spanning-tree bpduguard enable
interface GigabitEthernet0/1
 switchport trunk native vlan 999
 switchport trunk allowed vlan 10,999
 switchport mode trunk
logging host 10.0.0.10
ntp server 10.0.0.1
line con 0
 exec-timeout 10 0
 login local
line vty 0 15
 access-class MGMT in
 exec-timeout 10 0
 login local
 transport input ssh
end
"""


def rules_hit(text):
    return sorted({f.rule for f in ios_lint.lint_text(text)})


class ParserTests(unittest.TestCase):
    def test_blocks_and_children(self):
        cfg = ios_lint.parse_config("hostname R1\ninterface Gi0/0\n ip address 10.0.0.1 255.0.0.0\n shutdown\n")
        self.assertEqual([b.text for b in cfg.blocks], ["hostname R1", "interface Gi0/0"])
        self.assertEqual(cfg.blocks[1].children, ["ip address 10.0.0.1 255.0.0.0", "shutdown"])
        self.assertEqual(cfg.blocks[1].lineno, 2)

    def test_banner_body_is_skipped(self):
        text = "banner motd ^C\ninterface Fa0/9\n switchport mode trunk\n^C\nhostname X\n"
        cfg = ios_lint.parse_config(text)
        self.assertEqual([b.text for b in cfg.blocks], ["banner motd ^C", "hostname X"])

    def test_single_line_banner(self):
        cfg = ios_lint.parse_config("banner motd #Keep out#\nhostname X\n")
        self.assertEqual([b.text for b in cfg.blocks], ["banner motd #Keep out#", "hostname X"])

    def test_comment_ends_block(self):
        cfg = ios_lint.parse_config("interface Gi0/0\n shutdown\n!\nhostname X\n")
        self.assertEqual(cfg.blocks[0].children, ["shutdown"])

    def test_vlan_list(self):
        self.assertEqual(ios_lint.parse_vlan_list("10,20,30-32"), {10, 20, 30, 31, 32})
        self.assertEqual(ios_lint.parse_vlan_list("all"), set())

    def test_lint_ignore_directive(self):
        cfg = ios_lint.parse_config("! lint-ignore: OPS002, SEC004 no syslog server in this lab\nhostname X\n")
        self.assertEqual(cfg.ignored_rules, {"OPS002", "SEC004"})


class RuleTests(unittest.TestCase):
    def test_good_config_is_clean(self):
        self.assertEqual(ios_lint.lint_text(GOOD), [])

    def test_sec001_missing_password_encryption(self):
        self.assertEqual(rules_hit(GOOD.replace("service password-encryption\n", "")), ["SEC001"])

    def test_sec002_enable_password(self):
        self.assertEqual(rules_hit(GOOD.replace("enable secret x", "enable password x")), ["SEC002"])

    def test_sec003_telnet_on_vty(self):
        self.assertEqual(rules_hit(GOOD.replace("transport input ssh", "transport input telnet ssh")), ["SEC003"])
        self.assertEqual(rules_hit(GOOD.replace("transport input ssh", "transport input all")), ["SEC003"])

    def test_sec003_missing_transport_input(self):
        hit = rules_hit(GOOD.replace(" transport input ssh\n", ""))
        self.assertIn("SEC003", hit)

    def test_sec004_no_access_class(self):
        self.assertEqual(rules_hit(GOOD.replace(" access-class MGMT in\n", "")), ["SEC004"])

    def test_sec005_username_password(self):
        bad = GOOD.replace("username admin privilege 15 secret x", "username admin privilege 15 password x")
        self.assertEqual(rules_hit(bad), ["SEC005"])

    def test_sec006_ssh_v2(self):
        self.assertEqual(rules_hit(GOOD.replace("ip ssh version 2\n", "")), ["SEC006"])

    def test_sec007_exec_timeout(self):
        self.assertEqual(rules_hit(GOOD.replace(" exec-timeout 10 0\n login local\nline vty",
                                                " exec-timeout 0 0\n login local\nline vty")), ["SEC007"])

    def test_sec008_http_server(self):
        self.assertEqual(rules_hit(GOOD.replace("no ip http server", "ip http server")), ["SEC008"])

    def test_ops_rules(self):
        self.assertEqual(rules_hit(GOOD.replace("ntp server 10.0.0.1\n", "")), ["OPS001"])
        self.assertEqual(rules_hit(GOOD.replace("ntp server 10.0.0.1\n", "ntp master 3\n")), [])
        self.assertEqual(rules_hit(GOOD.replace("logging host 10.0.0.10\n", "")), ["OPS002"])
        self.assertEqual(rules_hit(GOOD.replace("logging host 10.0.0.10\n", "logging 10.0.0.10\n")), [])
        self.assertEqual(rules_hit(GOOD.replace("service timestamps log datetime msec\n", "")), ["OPS003"])

    def test_vlan001_unused_vlan(self):
        findings = ios_lint.lint_text(GOOD.replace("vlan 999\n name NATIVE", "vlan 50\n name SPARE\nvlan 999\n name NATIVE"))
        self.assertEqual([f.rule for f in findings], ["VLAN001"])
        self.assertIn("VLAN 50", findings[0].message)

    def test_vlan001_svi_counts_as_use(self):
        text = GOOD.replace("vlan 999\n name NATIVE", "vlan 50\n name MGMT\nvlan 999\n name NATIVE") + "interface Vlan50\n ip address 10.5.5.1 255.255.255.0\n"
        self.assertEqual(rules_hit(text), [])

    def test_vlan002_undefined_vlan(self):
        self.assertEqual(rules_hit(GOOD.replace("switchport access vlan 10", "switchport access vlan 77")),
                         ["VLAN001", "VLAN002"])  # 77 undefined, and 10 is now unused
        self.assertEqual(rules_hit(GOOD.replace("allowed vlan 10,999", "allowed vlan 10,40,999")), ["VLAN002"])

    def test_vlan002_skipped_without_local_vlan_database(self):
        text = "\n".join(l for l in GOOD.splitlines() if not l.startswith("vlan") and not l.startswith(" name"))
        self.assertNotIn("VLAN002", rules_hit(text))

    def test_l2_001_native_vlan_1(self):
        self.assertEqual(rules_hit(GOOD.replace(" switchport trunk native vlan 999\n", "")), ["L2-001", "VLAN001"])

    def test_l2_002_port_security(self):
        self.assertEqual(rules_hit(GOOD.replace(" switchport port-security\n", "")), ["L2-002"])

    def test_l2_002_ignores_shutdown_ports(self):
        text = GOOD.replace(" switchport port-security\n spanning-tree bpduguard enable\n", " shutdown\n")
        self.assertEqual(rules_hit(text), [])

    def test_l2_003_bpduguard(self):
        self.assertEqual(rules_hit(GOOD.replace(" spanning-tree bpduguard enable\n", "")), ["L2-003"])
        global_default = GOOD.replace(" spanning-tree bpduguard enable\n", "") + "spanning-tree portfast bpduguard default\n"
        self.assertEqual(rules_hit(global_default), [])

    def test_suppression(self):
        text = "! lint-ignore: OPS002 test\n" + GOOD.replace("logging host 10.0.0.10\n", "")
        self.assertEqual(rules_hit(text), [])


class FixtureTests(unittest.TestCase):
    def test_insecure_fixture_reports_expected_rules(self):
        text = (FIXTURES / "insecure-switch.cfg").read_text(encoding="utf-8")
        hit = set(rules_hit(text))
        expected = {"SEC001", "SEC002", "SEC003", "SEC004", "SEC005", "SEC006", "SEC007", "SEC008",
                    "OPS001", "OPS002", "OPS003", "VLAN001", "VLAN002", "L2-001", "L2-002", "L2-003"}
        self.assertEqual(hit, expected)

    def test_banner_in_fixture_is_not_an_interface(self):
        cfg = ios_lint.parse_config((FIXTURES / "insecure-switch.cfg").read_text(encoding="utf-8"))
        self.assertNotIn("interface FastEthernet0/9", [b.text.split("  ")[0] for b in cfg.blocks])


class ShippedConfigTests(unittest.TestCase):
    """The lab's own configs must pass their own linter."""

    def test_all_device_configs_are_clean(self):
        files = sorted((REPO / "configs").glob("*.cfg"))
        self.assertEqual(len(files), 12)
        for path in files:
            with self.subTest(device=path.stem):
                findings = ios_lint.lint_text(path.read_text(encoding="utf-8"), path.name)
                self.assertEqual([f"{f.rule}: {f.message}" for f in findings], [])

    def test_hostname_matches_filename(self):
        for path in sorted((REPO / "configs").glob("*.cfg")):
            cfg = ios_lint.parse_config(path.read_text(encoding="utf-8"))
            with self.subTest(device=path.stem):
                self.assertEqual(cfg.top("hostname")[0].text, f"hostname {path.stem}")


class CliTests(unittest.TestCase):
    def run_cli(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            code = ios_lint.main(list(args))
        return code, out.getvalue()

    def test_clean_configs_exit_zero(self):
        code, out = self.run_cli(str(REPO / "configs"))
        self.assertEqual(code, 0)
        self.assertIn("12 file(s) checked, 0 finding(s)", out)

    def test_bad_config_exit_one(self):
        code, out = self.run_cli(str(FIXTURES / "insecure-switch.cfg"))
        self.assertEqual(code, 1)
        self.assertIn("SEC003", out)

    def test_fail_on_threshold(self):
        bad = FIXTURES / "insecure-switch.cfg"
        self.assertEqual(self.run_cli(str(bad), "--fail-on", "high")[0], 1)

    def test_json_output(self):
        code, out = self.run_cli(str(FIXTURES / "insecure-switch.cfg"), "--format", "json")
        data = json.loads(out)
        findings = next(iter(data.values()))
        self.assertTrue(all({"rule", "severity", "message", "line"} <= set(f) for f in findings))

    def test_missing_path_exit_two(self):
        self.assertEqual(self.run_cli("does-not-exist.cfg")[0], 2)

    def test_list_rules(self):
        code, out = self.run_cli("--list-rules")
        self.assertEqual(code, 0)
        self.assertEqual(len(out.strip().splitlines()), len(ios_lint.RULES))


if __name__ == "__main__":
    unittest.main()

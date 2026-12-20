#!/usr/bin/env python3
"""ios_lint - a small, dependency-free linter for Cisco IOS configuration files.

It catches the baseline mistakes that most often slip into lab and small-site
configs: no password encryption, Telnet on the VTY lines, unused VLANs,
trunks left on native VLAN 1, access ports without port security, and so on.

It is a text-based checker, not an IOS parser: it reads the indentation
hierarchy of a config file and applies simple rules to it. It does not know
platform defaults, so a rule only fires on what is (or is not) written.

Usage:
    python tools/ios_lint.py configs/
    python tools/ios_lint.py configs/ACC-A1.cfg --format json
    python tools/ios_lint.py configs/ --fail-on high
    python tools/ios_lint.py --list-rules

Suppress a rule for one file with a comment line anywhere in that file:
    ! lint-ignore: OPS002 reason the rule does not apply here

Exit codes: 0 = no findings at or above --fail-on, 1 = findings, 2 = usage error.
Standard library only (Python 3.10+).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Set

SEVERITIES = ("low", "medium", "high")
SEVERITY_RANK = {name: rank for rank, name in enumerate(SEVERITIES)}
CONFIG_SUFFIXES = {".cfg", ".conf", ".txt", ".ios"}


# --------------------------------------------------------------------------
# Parsing
# --------------------------------------------------------------------------
@dataclass
class Block:
    """One top-level command and the indented sub-commands under it."""

    text: str
    lineno: int
    children: List[str] = field(default_factory=list)

    def has(self, prefix: str) -> bool:
        return any(c == prefix or c.startswith(prefix + " ") for c in self.children)

    def find(self, prefix: str) -> List[str]:
        return [c for c in self.children if c == prefix or c.startswith(prefix + " ")]


@dataclass
class Config:
    path: str
    blocks: List[Block]
    ignored_rules: Set[str]

    def top(self, prefix: str) -> List[Block]:
        return [b for b in self.blocks if b.text == prefix or b.text.startswith(prefix + " ")]

    def has_top(self, prefix: str) -> bool:
        return bool(self.top(prefix))

    def interfaces(self) -> List[Block]:
        return self.top("interface")


IGNORE_RE = re.compile(r"^!\s*lint-ignore:\s*(.*)$", re.IGNORECASE)
RULE_ID_RE = re.compile(r"^[A-Z]+-?\d+$")


def parse_config(text: str, path: str = "<string>") -> Config:
    """Split a config into top-level blocks, skipping comments and banners."""
    blocks: List[Block] = []
    ignored: Set[str] = set()
    current: Optional[Block] = None
    banner_delim: Optional[str] = None

    for lineno, raw in enumerate(text.splitlines(), start=1):
        line = raw.rstrip()

        if banner_delim is not None:  # inside a multi-line banner
            if banner_delim in line:
                banner_delim = None
            continue

        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("!"):
            match = IGNORE_RE.match(stripped)
            if match:
                # Leading rule IDs ("OPS002, SEC004 ...") up to the free-text reason.
                for token in re.split(r"[,\s]+", match.group(1).strip()):
                    if not RULE_ID_RE.match(token.upper()):
                        break
                    ignored.add(token.upper())
            if not line.startswith(" "):
                current = None
            continue

        if line[0] in " \t":
            if current is not None:
                current.children.append(stripped)
            continue

        if stripped.startswith("banner "):
            delim = _banner_delimiter(stripped)
            blocks.append(Block(stripped, lineno))
            current = None
            # The banner ends on this same line if the delimiter appears twice.
            if delim and stripped.count(delim) < 2:
                banner_delim = delim
            continue

        current = Block(stripped, lineno)
        blocks.append(current)

    return Config(path=path, blocks=blocks, ignored_rules=ignored)


def _banner_delimiter(line: str) -> Optional[str]:
    parts = line.split(None, 2)  # ['banner', 'motd', '^C...']
    if len(parts) < 3:
        return None
    body = parts[2]
    if body.startswith("^C"):
        return "^C"
    return body[0]


def parse_vlan_list(spec: str) -> Set[int]:
    """'10,20,30-32' -> {10, 20, 30, 31, 32}. Keywords like 'all' give an empty set."""
    vlans: Set[int] = set()
    for part in spec.replace(" ", "").split(","):
        if not part:
            continue
        if "-" in part:
            lo, _, hi = part.partition("-")
            if lo.isdigit() and hi.isdigit():
                vlans.update(range(int(lo), int(hi) + 1))
        elif part.isdigit():
            vlans.add(int(part))
    return vlans


# --------------------------------------------------------------------------
# Findings and rules
# --------------------------------------------------------------------------
@dataclass
class Finding:
    rule: str
    severity: str
    message: str
    path: str
    line: Optional[int] = None


@dataclass
class Rule:
    rule_id: str
    severity: str
    summary: str
    check: Callable[[Config], Iterable[tuple]]


RULES: List[Rule] = []


def rule(rule_id: str, severity: str, summary: str):
    def register(func: Callable[[Config], Iterable[tuple]]):
        RULES.append(Rule(rule_id, severity, summary, func))
        return func

    return register


def _is_shutdown(block: Block) -> bool:
    return "shutdown" in block.children  # exact match; "no shutdown" is a different string


def _is_access_port(block: Block) -> bool:
    return "switchport mode access" in block.children


def _is_trunk(block: Block) -> bool:
    return "switchport mode trunk" in block.children


def _lines(cfg: Config, kind: str) -> List[Block]:
    return [b for b in cfg.top("line") if b.text.split()[1:2] == [kind]]


@rule("SEC001", "high", "'service password-encryption' is missing")
def check_password_encryption(cfg: Config):
    if not cfg.has_top("service password-encryption"):
        yield (None, "Type 7 obfuscation is off: line and user passwords are stored in clear text. "
                     "Add 'service password-encryption'.")


@rule("SEC002", "high", "Privileged EXEC uses 'enable password' or has no 'enable secret'")
def check_enable_secret(cfg: Config):
    for block in cfg.top("enable password"):
        yield (block.lineno, "'enable password' uses weak or no hashing. Use 'enable secret' instead.")
    if not cfg.has_top("enable secret"):
        yield (None, "No 'enable secret' is configured.")


@rule("SEC003", "high", "VTY lines allow Telnet or do not restrict the transport")
def check_vty_transport(cfg: Config):
    for block in _lines(cfg, "vty"):
        transports = block.find("transport input")
        if not transports:
            yield (block.lineno, f"'{block.text}' has no 'transport input' line, so the platform default "
                                 "(often Telnet) applies. Add 'transport input ssh'.")
            continue
        protocols = set(transports[-1].split()[2:])
        if protocols & {"telnet", "all"}:
            yield (block.lineno, f"'{block.text}' allows Telnet ('{transports[-1]}'). Use 'transport input ssh'.")


@rule("SEC004", "medium", "VTY lines have no access-class (any source may try to log in)")
def check_vty_access_class(cfg: Config):
    for block in _lines(cfg, "vty"):
        if block.find("transport input") and block.find("transport input")[-1] == "transport input none":
            continue
        if not block.find("access-class"):
            yield (block.lineno, f"'{block.text}' has no 'access-class <acl> in' to limit management sources.")


@rule("SEC005", "medium", "Local user account uses a reversible 'password' instead of 'secret'")
def check_username_secret(cfg: Config):
    for block in cfg.top("username"):
        tokens = block.text.split()
        if "password" in tokens and "secret" not in tokens:
            yield (block.lineno, f"User '{tokens[1]}' uses 'password'. Use 'username {tokens[1]} ... secret ...'.")


@rule("SEC006", "medium", "SSH is used but 'ip ssh version 2' is not set")
def check_ssh_v2(cfg: Config):
    uses_ssh = any(
        "ssh" in t.split()[2:] for b in _lines(cfg, "vty") for t in b.find("transport input")
    )
    if uses_ssh and not cfg.has_top("ip ssh version 2"):
        yield (None, "VTY lines accept SSH but SSH version 1 is not disabled. Add 'ip ssh version 2'.")


@rule("SEC007", "low", "Console/VTY session has no idle timeout")
def check_exec_timeout(cfg: Config):
    for block in _lines(cfg, "con") + _lines(cfg, "vty"):
        timeouts = block.find("exec-timeout")
        if not timeouts:
            yield (block.lineno, f"'{block.text}' has no 'exec-timeout' (IOS default is 10 minutes; set it explicitly).")
        elif timeouts[-1].split()[1:] in (["0"], ["0", "0"]):
            yield (block.lineno, f"'{block.text}' never times out ('{timeouts[-1]}').")


@rule("SEC008", "medium", "HTTP management server is enabled")
def check_http_server(cfg: Config):
    for block in cfg.top("ip http server"):
        yield (block.lineno, "'ip http server' exposes an unencrypted web UI. Use 'no ip http server'.")


@rule("OPS001", "low", "No NTP time source configured")
def check_ntp(cfg: Config):
    if not (cfg.has_top("ntp server") or cfg.has_top("ntp master") or cfg.has_top("ntp peer")):
        yield (None, "No 'ntp server' (or 'ntp master'): log timestamps will not line up across devices.")


@rule("OPS002", "low", "No remote syslog server configured")
def check_syslog(cfg: Config):
    if not cfg.has_top("logging host") and not any(
        re.match(r"^logging \d+\.\d+\.\d+\.\d+$", b.text) for b in cfg.blocks
    ):
        yield (None, "No 'logging host <ip>': logs are lost when the device reloads.")


@rule("OPS003", "low", "Log messages have no date/time stamps")
def check_timestamps(cfg: Config):
    if not cfg.has_top("service timestamps log datetime"):
        yield (None, "Add 'service timestamps log datetime msec' so syslog entries carry real time.")


def _defined_vlans(cfg: Config) -> Dict[int, int]:
    defined: Dict[int, int] = {}
    for block in cfg.top("vlan"):
        spec = block.text.split(None, 1)[1] if " " in block.text else ""
        if spec and spec[0].isdigit():
            for vid in parse_vlan_list(spec):
                defined.setdefault(vid, block.lineno)
    return defined


@rule("VLAN001", "low", "VLAN is defined but no port, SVI or native VLAN uses it")
def check_unused_vlans(cfg: Config):
    defined = _defined_vlans(cfg)
    used: Set[int] = set()
    for block in cfg.interfaces():
        name = block.text.split(None, 1)[1].replace(" ", "")
        svi = re.fullmatch(r"(?i)vlan(\d+)", name)
        if svi:
            used.add(int(svi.group(1)))
        for child in block.children:
            m = re.match(r"switchport (?:access|voice) vlan (\d+)$", child) or \
                re.match(r"switchport trunk native vlan (\d+)$", child)
            if m:
                used.add(int(m.group(1)))
    for vid in sorted(set(defined) - used - {1}):
        yield (defined[vid], f"VLAN {vid} is defined but not assigned to any access port, SVI or trunk native VLAN. "
                             "Remove it or prune it from trunks.")


@rule("VLAN002", "medium", "Port references a VLAN that is not defined on this switch")
def check_undefined_vlans(cfg: Config):
    defined = _defined_vlans(cfg)
    if not defined:  # VTP client/server switches learn VLANs dynamically; nothing to compare against
        return
    defined.setdefault(1, 0)
    for block in cfg.interfaces():
        for child in block.children:
            m = re.match(r"switchport (?:access|voice) vlan (\d+)$", child) or \
                re.match(r"switchport trunk native vlan (\d+)$", child)
            refs = {int(m.group(1))} if m else set()
            m2 = re.match(r"switchport trunk allowed vlan (?:add )?([\d,\- ]+)$", child)
            if m2:
                refs |= parse_vlan_list(m2.group(1))
            for vid in sorted(refs - set(defined)):
                yield (block.lineno, f"'{block.text}' uses VLAN {vid}, which has no 'vlan {vid}' definition.")


@rule("L2-001", "medium", "Trunk uses the default native VLAN 1")
def check_native_vlan(cfg: Config):
    for block in cfg.interfaces():
        if _is_trunk(block) and not block.find("switchport trunk native vlan"):
            yield (block.lineno, f"'{block.text}' is a trunk on native VLAN 1. Set an unused native VLAN "
                                 "(VLAN hopping / double-tagging mitigation).")


@rule("L2-002", "low", "Active access port has no port security")
def check_port_security(cfg: Config):
    for block in cfg.interfaces():
        if _is_access_port(block) and not _is_shutdown(block) and "switchport port-security" not in block.children:
            yield (block.lineno, f"'{block.text}' is an active access port without 'switchport port-security'.")


@rule("L2-003", "low", "Active access port has no BPDU Guard")
def check_bpduguard(cfg: Config):
    if cfg.has_top("spanning-tree portfast bpduguard default"):
        return
    for block in cfg.interfaces():
        if _is_access_port(block) and not _is_shutdown(block) and "spanning-tree bpduguard enable" not in block.children:
            yield (block.lineno, f"'{block.text}' is an edge port without 'spanning-tree bpduguard enable'.")


# --------------------------------------------------------------------------
# Running the rules
# --------------------------------------------------------------------------
def lint_config(cfg: Config, rules: Optional[List[Rule]] = None) -> List[Finding]:
    findings: List[Finding] = []
    for r in rules if rules is not None else RULES:
        if r.rule_id in cfg.ignored_rules:
            continue
        for lineno, message in r.check(cfg):
            findings.append(Finding(r.rule_id, r.severity, message, cfg.path, lineno))
    return findings


def lint_text(text: str, path: str = "<string>") -> List[Finding]:
    return lint_config(parse_config(text, path))


def collect_files(targets: List[str]) -> List[Path]:
    files: List[Path] = []
    for target in targets:
        p = Path(target)
        if p.is_dir():
            files.extend(sorted(f for f in p.iterdir() if f.is_file() and f.suffix.lower() in CONFIG_SUFFIXES))
        elif p.is_file():
            files.append(p)
        else:
            raise FileNotFoundError(target)
    return files


def format_text(results: Dict[str, List[Finding]]) -> str:
    out: List[str] = []
    total = 0
    for path, findings in results.items():
        if not findings:
            out.append(f"{path}: OK")
            continue
        for f in sorted(findings, key=lambda f: (-SEVERITY_RANK[f.severity], f.line or 0)):
            where = f"{path}:{f.line}" if f.line else path
            out.append(f"{where}: {f.severity.upper():<6} {f.rule:<7} {f.message}")
        total += len(findings)
    out.append("")
    out.append(f"{len(results)} file(s) checked, {total} finding(s).")
    return "\n".join(out)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Lint Cisco IOS configuration files.")
    parser.add_argument("targets", nargs="*", help="config files or directories (default: configs/)")
    parser.add_argument("--format", choices=("text", "json"), default="text")
    parser.add_argument("--fail-on", choices=SEVERITIES, default="low",
                        help="lowest severity that makes the exit code 1 (default: low)")
    parser.add_argument("--list-rules", action="store_true", help="print the rules and exit")
    args = parser.parse_args(argv)

    if args.list_rules:
        for r in RULES:
            print(f"{r.rule_id:<8} {r.severity:<7} {r.summary}")
        return 0

    try:
        files = collect_files(args.targets or ["configs"])
    except FileNotFoundError as exc:
        print(f"error: no such file or directory: {exc}", file=sys.stderr)
        return 2
    if not files:
        print("error: no config files found", file=sys.stderr)
        return 2

    results: Dict[str, List[Finding]] = {}
    for f in files:
        results[f.as_posix()] = lint_text(f.read_text(encoding="utf-8", errors="replace"), f.as_posix())

    if args.format == "json":
        print(json.dumps({path: [asdict(x) for x in fs] for path, fs in results.items()}, indent=2))
    else:
        print(format_text(results))

    threshold = SEVERITY_RANK[args.fail_on]
    failing = any(SEVERITY_RANK[x.severity] >= threshold for fs in results.values() for x in fs)
    return 1 if failing else 0


if __name__ == "__main__":
    sys.exit(main())

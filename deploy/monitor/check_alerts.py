"""Plays outages and ordinary days through the rules in alerts.json.

Usage: python3 check_alerts.py <promtool>

Each case says how the gauges of collect.py run, minute by minute, and which alerts are
active when. Besides the outages, the ordinary days count: a release or a quiet night on
GitHub that raises an alert teaches everyone to ignore the next one.
"""

import json
import pathlib
import subprocess
import sys
import tempfile

RULES = json.loads(pathlib.Path(__file__).with_name("alerts.json").read_text())
MINUTES = 90
SENT = 'pow_requests_5m{route="shares",method="POST",status="%s"}'
ASKED = 'pow_requests_5m{route="%s",method="GET",status="%s"}'
SLOWEST = 'pow_duration_p95_ms_5m{route="%s"}'
NOW = [60 * m for m in range(MINUTES)]


def steady(value):
    return [value] * MINUTES


def until(minute, before, after):
    """`before` up to that minute, then `after`; both are lists or single values."""
    pick = lambda v, m: v[m] if isinstance(v, list) else v
    return [pick(before if m < minute else after, m) for m in range(MINUTES)]


# A busy ordinary day. The numbers of blocks and the speed of the leaderboard are the highest
# measured on the public server from 25 to 29 December 2026.
ORDINARY = {
    "pow_collected_seconds": NOW, "pow_logs_ok": steady(1), "pow_workflow_ok": steady(1),
    "pow_browser_ok": steady(1), "pow_browser_started_seconds": NOW,
    "pow_report_seconds": NOW, "pow_database_readable": steady(1), "pow_free_bytes": steady(50_000_000),
    "pow_round_available": steady(1), "pow_refresh_seconds": NOW,
    "pow_write_errors_5m": steady(0), "pow_sqlite_errors_5m": steady(0), "pow_accepted_5m": steady(46),
    SENT % "200": steady(46), SENT % "409": steady(17), ASKED % ("challenge", "200"): steady(200),
    ASKED % ("challenge", "400"): steady(20), ASKED % ("miner", "404"): steady(6),
    SLOWEST % "leaderboard": steady(118), SLOWEST % "shares": steady(57), SLOWEST % "miner": steady(850),
}
START = 10  # The minute in which each fault begins.

# name: (gauges that differ, {minute: alerts active then}). Between these minutes nothing is claimed.
CASES = {
    "an ordinary day": ({}, {m: [] for m in range(5, MINUTES, 5)}),
    "a release: the new server has no round for up to three readings": (
        {"pow_round_available": until(START, 1, until(START + 3, 0, 1)),
         "pow_refresh_seconds": until(START, NOW, until(START + 3, 0, NOW))},
        {m: [] for m in range(START, START + 12)}),
    "a night in which GitHub starts the probe late": (
        {"pow_browser_started_seconds": until(START, NOW, until(START + 55, 60 * START, NOW))},
        {m: [] for m in range(START, START + 60)}),
    "a few refusals, as from an old tab": ({SENT % "410": until(START, 0, 4)}, {START + 5: []}),

    "the new server never gets a round": (
        {"pow_round_available": until(START, 1, 0), "pow_refresh_seconds": until(START, NOW, 0)},
        {START + 5: ["pow-rounds"]}),
    "both sources of rounds stop": (
        {"pow_refresh_seconds": until(START, NOW, 60 * START)}, {START + 5: [], START + 11: ["pow-rounds"]}),
    "blocks cannot be stored": ({"pow_write_errors_5m": until(START, 0, 1)}, {START: ["pow-storage"]}),
    "the database fails": (
        {"pow_sqlite_errors_5m": until(START, 0, 1), ASKED % ("leaderboard", "500"): until(START, 0, 1)},
        {START: ["pow-storage"]}),
    "the database cannot be read": ({"pow_database_readable": until(START, 1, 0)}, {START: ["pow-storage"]}),
    "the disk fills up": ({"pow_free_bytes": until(START, 50_000_000, 8_000_000)}, {START + 3: ["pow-space"]}),
    "the free space is unknown": ({"pow_free_bytes": until(START, 50_000_000, -1)}, {START + 3: ["pow-space"]}),
    "the server refuses the blocks of the website": (
        {SENT % "422": until(START, 0, 12), SENT % "200": until(START, 46, 0), "pow_accepted_5m": until(START, 46, 0)},
        {START: ["pow-refused"]}),
    "a class meets the limit of its address": ({ASKED % ("challenge", "429"): until(START, 0, 80)}, {START: ["pow-refused"]}),
    "only profiles fail": ({ASKED % ("miner", "500"): until(START, 0, 1)}, {START: ["pow-errors"]}),
    "every request waits for the leaderboard": (
        {SLOWEST % "leaderboard": until(START, 118, 1900)}, {START + 2: [], START + 4: ["pow-slow"]}),
    "the page does not start": ({"pow_browser_ok": until(START, 1, 0)}, {START: ["pow-browser"]}),
    "GitHub no longer starts the probe": (
        {"pow_browser_started_seconds": until(START, NOW, 60 * START)}, {START + 65: ["pow-monitor"]}),
    "the collector stops": ({"pow_collected_seconds": until(START, NOW, 60 * START)}, {START + 10: ["pow-monitor"]}),
    "the server no longer reports": ({"pow_report_seconds": until(START, NOW, 60 * START)}, {START + 9: ["pow-monitor"]}),
    "the log cannot be read": ({"pow_logs_ok": until(START, 1, 0)}, {START + 4: ["pow-monitor"]}),
    "GitHub cannot be read": ({"pow_workflow_ok": until(START, 1, 0)}, {START + 4: ["pow-monitor"]}),
    "nothing is measured": ({name: None for name in ORDINARY}, {START: ["pow-monitor"]}),
}


def main(promtool):
    ids = [rule["id"] for rule in RULES]
    raised = {alert for _, moments in CASES.values() for alerts in moments.values() for alert in alerts}
    if raised != set(ids):
        sys.exit(f"no case raises {sorted(set(ids) - raised)}, or a case names an unknown alert {sorted(raised - set(ids))}")
    tests = []
    for name, (changes, moments) in CASES.items():
        gauges = {k: v for k, v in {**ORDINARY, **changes}.items() if v is not None}
        tests.append({
            "name": name, "interval": "1m",
            "input_series": [{"series": k, "values": " ".join(map(str, v))} for k, v in gauges.items()],
            "alert_rule_test": [{"eval_time": f"{minute}m", "alertname": id, "exp_alerts": [{}] if id in alerts else []}
                                for minute, alerts in moments.items() for id in ids],
        })
    rules = {"groups": [{"name": "pow", "interval": "1m",
                         "rules": [{"alert": r["id"], "expr": r["expr"], "for": r["for"]} for r in RULES]}]}
    with tempfile.TemporaryDirectory() as folder:
        # JSON is YAML.
        pathlib.Path(folder, "rules.yml").write_text(json.dumps(rules))
        pathlib.Path(folder, "tests.yml").write_text(json.dumps(
            {"rule_files": ["rules.yml"], "evaluation_interval": "1m", "tests": tests}))
        result = subprocess.run([promtool, "test", "rules", "tests.yml"], cwd=folder)
    if result.returncode == 0:
        print(f"{len(CASES)} cases, {len(ids)} alerts")
    sys.exit(result.returncode)


if __name__ == "__main__":
    main(str(pathlib.Path(sys.argv[1]).resolve()))

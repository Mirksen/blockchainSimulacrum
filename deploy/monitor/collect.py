"""Export bounded, private five-minute gauges from Loki and the public workflow.

Run as an unprivileged monitoring user. Publish stdout atomically to a node
exporter textfile. No secrets, database access or container socket required.
"""

import json
import math
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime

WORKFLOW = ("https://api.github.com/repos/Mirksen/blockchainSimulacrum/actions/"
            "workflows/monitor.yml/runs?branch=master&status=completed&per_page=10")
ROUTES = ("health", "leaderboard", "challenge", "shares", "rounds", "miner")
REQUEST = ('| regexp `^[^ ]+ (?P<verb>GET|POST) /api/(?P<route>' + "|".join(ROUTES) +
           ') (?P<status>[245][0-9]{2}) (?P<ms>[0-9]+)ms$` | route!=""')


def fetch(url):
    with urllib.request.urlopen(url, timeout=8) as response:
        return json.load(response)


def browser(runs):
    # A PR test or re-run of an old workflow cannot keep a stopped schedule green.
    eligible = [r for r in runs if r["event"] in ("schedule", "push", "workflow_dispatch")
                and r["head_branch"] == "master" and r["status"] == "completed"]
    latest = max(eligible, key=lambda r: r["created_at"])
    return {
        "browser_started_seconds": datetime.fromisoformat(latest["created_at"].replace("Z", "+00:00")).timestamp(),
        "browser_ok": int(latest["conclusion"] == "success"),
    }


def storage(line, timestamp):
    data = json.loads(line)
    if data["event"] != "leaderboard_storage":
        raise ValueError("unexpected report")
    free = data["freeBytes"]
    refresh = data["lastRefreshMs"]
    if any(n is not None and (type(n) is not int or n < 0) for n in (free, refresh)):
        raise ValueError("invalid storage measurement")
    return {
        "report_seconds": int(timestamp) / 1e9,
        "database_readable": int(data["database"] == "readable"),
        "free_bytes": -1 if free is None else free,
        "round_available": int(data["hasRound"] is True),
        "refresh_seconds": (refresh or 0) / 1000,
    }


def traffic(counts, durations):
    result = {"accepted_5m": 0, "write_errors_5m": 0}
    for item in counts:
        labels = item["metric"]
        route, status, method = (labels[k] for k in ("route", "status", "verb"))
        if route not in ROUTES or not re.fullmatch("[245][0-9]{2}", status) or method not in ("GET", "POST"):
            raise ValueError("unexpected request labels")
        count = int(item["value"][1])
        result[f'requests_5m{{route="{route}",method="{method}",status="{status}"}}'] = count
        if route == "shares" and method == "POST":
            if status == "200":
                result["accepted_5m"] += count
            if status.startswith("5"):
                result["write_errors_5m"] += count
    for item in durations:
        route = item["metric"]["route"]
        if route not in ROUTES:
            raise ValueError("unexpected route")
        result[f'duration_p95_ms_5m{{route="{route}"}}'] = float(item["value"][1])
    return result


def logs(now):
    base = os.environ["LOKI_URL"].rstrip("/") + "/loki/api/v1/"
    stream = os.environ["LOKI_STREAM"]

    def query(expr, **params):
        action = "query_range" if params else "query"
        url = base + action + "?" + urllib.parse.urlencode({"query": expr, **params})
        data = fetch(url)
        if data["status"] != "success":
            raise ValueError("log query failed")
        return data["data"]["result"]

    reports = query(stream + ' |= `"event":"leaderboard_storage"`', start=now-600, end=now,
                    limit=1, direction="backward")
    metrics = {}
    if reports:
        timestamp, line = reports[0]["values"][0]
        metrics.update(storage(line, timestamp))
    requests = stream + " " + REQUEST
    counts = query(f"sum by(route,status,verb) (count_over_time({requests} | drop ms [5m]))")
    durations = query(f'quantile_over_time(0.95, {requests} | unwrap ms | __error__="" [5m]) by(route)')
    metrics.update(traffic(counts, durations))
    for key, pattern in [("sqlite_errors", "internal error: sqlite"), ("fallbacks", "bitcoin blocks from ")]:
        values = query(f'sum(count_over_time({stream} |= "{pattern}" [5m]))')
        metrics[key + "_5m"] = int(values[0]["value"][1]) if values else 0
    return metrics


def collect(now):
    yield f"pow_collected_seconds {now}"
    for source, read in [("logs", lambda: logs(now)), ("workflow", lambda: browser(fetch(WORKFLOW)["workflow_runs"]))]:
        try:
            values = read()
            if not all(math.isfinite(v) for v in values.values()):
                raise ValueError("invalid sample")
        except (OSError, ValueError, KeyError, TypeError, IndexError, OverflowError):
            yield f"pow_{source}_ok 0"
        else:
            yield f"pow_{source}_ok 1"
            for key, value in values.items():
                yield f"pow_{key} {value}"


if __name__ == "__main__":
    print("\n".join(collect(int(time.time()))))

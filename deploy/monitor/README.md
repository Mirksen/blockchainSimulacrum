# Public site and leaderboard monitoring

The browser workflow runs independently of normal releases. See the [runtime notes](../lab/README.md#monitoring).
The operator can also monitor requests with an existing Loki, Prometheus and Grafana installation.
No extra endpoint, app credentials or real test blocks are needed.

1. Forward stdout to Loki. Select **only** the leaderboard server across container replacements.
   Review the collector independently before installation. Run it unprivileged on a monitoring
   host with Python 3.11+, no secrets, a read-only script, no container socket and an isolated
   output directory. Set `LOKI_URL` to the base URL and `LOKI_STREAM` to the complete label
   selector (for example `{service="leaderboard"}`). Do not use any request input in the selector.
2. Run `python3 -I collect.py` every 90 seconds with a 60-second timeout. Publish stdout
   on exit 0 via an atomic rename into a node exporter textfile. Scrape at least every minute.
   The collector performs one public GitHub request per run. Check available anonymous quota
   before sharing a network address. A stale collector timestamp is itself an incident.
3. After the first successful scheduled or push probe, verify `pow_logs_ok`, `pow_workflow_ok`,
   `pow_browser_ok` and `pow_database_readable` are 1 and both report and refresh timestamps
   are current. Provision each expression in `alerts.json` as an instant Prometheus query every
   minute. Each returned series (including a zero value) is a finding. For Grafana use a
   threshold above -1, no data OK for these filtered expressions, execution errors visible.
   Group by alert name and notify once per incident with recovery. Keep external liveness
   monitoring independent. Use a separate watchdog for the monitoring host itself.
   Changes to `alerts.json` reach the operator's installation only when they are provisioned again.
4. `pow_requests_5m` counts method, route and HTTP status. `pow_duration_p95_ms_5m` gives
   per-route p95 in milliseconds. `pow_accepted_5m`, `pow_write_errors_5m`,
   `pow_sqlite_errors_5m` and `pow_fallbacks_5m` are rolling five-minute gauges. Do not
   sum overlapping windows. Use the source logs for exact longer totals. Check 429 separately
   from expected client rejections. An empty route has no latency sample. The latency starts when
   the server turns to a request: under overload the wait before that is missing, sending a block
   still looks fast, and only the leaderboard shows it.
5. For recovery tests, use isolated fixtures. A read-only filesystem may accept SQL reads
   and report query_only off. Real failed writes therefore alert independently. Do not
   infer idle write availability from the absence of errors.

Run `python3 -m unittest discover -s deploy/monitor` for the collector tests, and
`python3 deploy/monitor/check_alerts.py <promtool>` with the tool from a Prometheus release for the
rules. It plays outages and ordinary days through `alerts.json`: a release or a night in which
GitHub starts the probe late must stay silent. A new rule needs a case there that raises it. Try a
new threshold on the recorded gauges of past weeks first.

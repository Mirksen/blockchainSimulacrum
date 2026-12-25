import json
import unittest
from unittest.mock import patch

import collect


class MonitorTest(unittest.TestCase):
    def test_only_submissions_count(self):
        def row(verb, status, count):
            return {"metric": {"route": "shares", "verb": verb, "status": status}, "value": [0, str(count)]}

        result = collect.traffic([row("GET", "200", 8), row("POST", "200", 4),
                                  row("POST", "429", 3), row("POST", "500", 1)], [])
        self.assertEqual(result["accepted_5m"], 4)
        self.assertEqual(result["write_errors_5m"], 1)
        self.assertEqual(result['requests_5m{route="shares",method="POST",status="429"}'], 3)
        with self.assertRaises(ValueError):
            collect.traffic([row("private", "200", 1)], [])

    def test_unknown_storage_and_missing_round(self):
        data = dict(event="leaderboard_storage", database="unavailable", freeBytes=None,
                    hasRound=False, lastRefreshMs=None)
        result = collect.storage(json.dumps(data), "1000000000")
        self.assertEqual(result, dict(report_seconds=1, database_readable=0, free_bytes=-1,
                                      round_available=0, refresh_seconds=0))

    def test_pr_success_does_not_mask_a_failed_schedule(self):
        run = dict(created_at="2026-01-01T00:00:00Z", head_branch="master", event="schedule",
                   status="completed", conclusion="failure")
        pr = dict(run, event="pull_request", conclusion="success", created_at="2026-01-02T00:00:00Z")
        self.assertEqual(collect.browser([pr, run])["browser_ok"], 0)
        with self.assertRaises(ValueError):
            collect.browser([pr])

    def test_independent_failures_never_look_healthy(self):
        with patch("collect.fetch", side_effect=TimeoutError), patch("collect.logs", return_value={"accepted_5m": 4}):
            self.assertEqual(list(collect.collect(100)), ["pow_collected_seconds 100", "pow_logs_ok 1",
                                                        "pow_accepted_5m 4", "pow_workflow_ok 0"])
        with patch("collect.logs", side_effect=ValueError), patch("collect.fetch", return_value={"workflow_runs": []}):
            self.assertEqual(list(collect.collect(100)), ["pow_collected_seconds 100", "pow_logs_ok 0", "pow_workflow_ok 0"])

"""Tests for the Tier 0 built-ins in runtime_support/db_access/builtin_retrievers.py.

Run from the repository root:  python3 -m unittest tests.test_builtin_retrievers
"""
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "runtime_support"))

from db_access import builtin_retrievers as br  # noqa: E402
from db_access import drona_db_retriever as retriever  # noqa: E402

RECORDS = [
    {"drona_id": "20", "name": "Python", "environment": "Python", "location": "/scratch/b",
     "start_time": "2026-10-03 11:00:00", "status": "running",
     "runtime_meta": '{"jobinfo": [{"id": 111}, {"id": 222}]}', "env_params": {"mode": "create"}},
    {"drona_id": "10", "name": "My job", "environment": "Python", "location": "/scratch/a",
     "start_time": "2026-09-20 08:30:00", "status": "done",
     "runtime_meta": None, "env_params": None},
]


def run(params, records=RECORDS):
    with mock.patch.object(br, "list_records_by_env", return_value=records) as lookup:
        return br.db_options(params), lookup


class DbOptionsTest(unittest.TestCase):
    def test_registered(self):
        self.assertIs(br.BUILTIN_REGISTRY["db_options"], br.db_options)

    def test_default_value_and_label(self):
        options, _ = run({"environment": "Python"})
        self.assertEqual(options, [
            {"value": "20", "label": "Python (drona_id: 20) submitted on 2026-10-03"},
            {"value": "10", "label": "My job (drona_id: 10) submitted on 2026-09-20"},
        ])

    def test_environment_defaults_to_drona_env_name(self):
        _, lookup = run({"DRONA_ENV_NAME": "Python"})
        self.assertEqual(lookup.call_args.args[0], "Python")

    def test_explicit_environment_wins(self):
        _, lookup = run({"environment": "Other", "DRONA_ENV_NAME": "Python"})
        self.assertEqual(lookup.call_args.args[0], "Other")

    def test_environment_required(self):
        with self.assertRaises(br.BuiltinRetrieverError):
            run({})

    def test_empty_result_is_an_empty_list(self):
        options, _ = run({"environment": "Python"}, records=[])
        self.assertEqual(options, [])

    def test_custom_templates(self):
        options, _ = run({
            "environment": "Python",
            "value": "{drona_id}:{location}",
            "label": "{name} [{status}] {{{start_time:4}}}",
        })
        self.assertEqual(options[0], {"value": "20:/scratch/b", "label": "Python [running] {2026}"})

    def test_json_key_path_and_wildcard(self):
        options, _ = run({"environment": "Python", "label": "{runtime_meta.jobinfo.*.id}|{runtime_meta.jobinfo.0.id}|{env_params.mode}"})
        self.assertEqual(options[0]["label"], "111,222|111|create")
        # Missing JSON data renders as empty text instead of failing
        self.assertEqual(options[1]["label"], "||")

    def test_record_with_empty_value_is_skipped(self):
        records = RECORDS + [{"drona_id": "", "name": "x", "start_time": None}]
        options, _ = run({"environment": "Python"}, records=records)
        self.assertEqual([o["value"] for o in options], ["20", "10"])

    def test_limit_and_time_window_are_passed_on(self):
        _, lookup = run({"environment": "Python", "limit": "5",
                         "start_time_after": "2026-09-01", "start_time_before": "2026-10-01"})
        self.assertEqual(lookup.call_args.kwargs,
                         {"limit": 5, "start_time_after": "2026-09-01", "start_time_before": "2026-10-01",
                          "with_env_params": False})

    def test_unset_bounds_are_none(self):
        _, lookup = run({"environment": "Python", "limit": "", "start_time_after": ""})
        self.assertEqual(lookup.call_args.kwargs,
                         {"limit": None, "start_time_after": None, "start_time_before": None, "with_env_params": False})

    def test_form_values_are_only_read_when_shown(self):
        path = os.path.join(tempfile.mkdtemp(), "job_history.db")
        self.addCleanup(shutil.rmtree, os.path.dirname(path))
        conn = retriever._connect(path)
        conn.executescript(retriever._BASE_SCHEMA_SQL)
        conn.execute("INSERT INTO job_history (drona_id, name, environment, env_params) VALUES (?, ?, ?, ?)",
                     ("1", "My job", "Python", '{"mode": "create"}'))
        conn.commit()
        conn.close()
        with mock.patch.dict(os.environ, DRONA_HISTORY_DB=path):
            for environment in ("Python", "*"):
                for where in ("label", "columns"):
                    with self.subTest(environment=environment, where=where):
                        template = "{name} {env_params.mode}"
                        result = br.db_options({"environment": environment, where:
                                                {"Mode": template} if where == "columns" else template})
                        row = result["rows"][0]["label"][0] if where == "columns" else result[0]["label"]
                        self.assertEqual(row, "My job create")
            self.assertNotIn("env_params", retriever.list_all_records(with_env_params=False)[0])
            self.assertEqual(retriever.list_records_by_env("Python")[0]["env_params"], {"mode": "create"})

    def test_invalid_parameters(self):
        for params in (
            {"environment": "Python", "limit": "abc"},
            {"environment": "Python", "limit": "0"},
            {"environment": "Python", "start_time_after": "x" * 100},
        ):
            with self.subTest(params=params), self.assertRaises(br.BuiltinRetrieverError):
                run(params)

    def test_invalid_templates_fail_even_without_records(self):
        for template in (
            "{password}",              # not an allowed column
            "{name.first}",            # key path on a non-JSON column
            "{0.__class__}",           # attribute access is not supported
            "{name!r}",                # no conversions
            "{name:x}",                # width must be a number
            "{name",                   # unmatched brace
            "name}",                   # unmatched brace
            "{}",                      # empty placeholder
            "{" + "runtime_meta" + ".a" * 11 + "}",  # too deep
            "x" * 501,                 # too long
        ):
            with self.subTest(template=template), self.assertRaises(br.BuiltinRetrieverError):
                run({"environment": "Python", "label": template}, records=[])

    def test_template_parameters_are_checked_before_the_lookup(self):
        with mock.patch.object(br, "list_records_by_env") as lookup:
            with self.assertRaises(br.BuiltinRetrieverError):
                br.db_options({"environment": "Python", "value": "{bogus}"})
            lookup.assert_not_called()


class DbJobOptionsTest(unittest.TestCase):
    def options(self, params, record=RECORDS[0]):
        with mock.patch.object(br, "get_record", return_value=record):
            return br.db_job_options(params)

    def test_registered(self):
        self.assertIs(br.BUILTIN_REGISTRY["db_job_options"], br.db_job_options)

    def test_one_option_per_job_in_order(self):
        self.assertEqual(
            self.options({"id": "20"}),
            [{"value": "111", "label": "Job 111"}, {"value": "222", "label": "Job 222"}],
        )

    def test_stage_label_from_jobinfo(self):
        record = {"drona_id": "30", "runtime_meta": {"jobinfo": [
            {"id": 111, "label": "MSA (CPU)"}, {"id": 222, "label": "  "}, {"id": 333}]}}
        self.assertEqual(
            [o["label"] for o in self.options({"id": "30"}, record)],
            ["MSA (CPU) \u00b7 Job 111", "Job 222", "Job 333"],
        )

    def test_unresolved_id_is_empty(self):
        self.assertEqual(self.options({"id": ""}), [])

    def test_missing_id_param_is_an_error(self):
        with self.assertRaises(br.BuiltinRetrieverError):
            br.db_job_options({})

    def test_workflow_without_jobs_or_record_is_empty(self):
        self.assertEqual(self.options({"id": "10"}, RECORDS[1]), [])
        self.assertEqual(self.options({"id": "99"}, None), [])

    def test_state_is_opt_in_and_adds_state_and_detail(self):
        states = {"111": {"state": "RUNNING", "elapsed": "01:02:03", "nodes": "2"},
                  "222": {"state": "COMPLETED", "elapsed": "00:10:00", "nodes": "1"}}
        with mock.patch.object(br, "_job_states", return_value=states) as lookup:
            self.assertEqual(self.options({"id": "20"})[0], {"value": "111", "label": "Job 111"})
            lookup.assert_not_called()
            opts = self.options({"id": "20", "state": "true"})
        self.assertEqual(opts[0], {"value": "111", "label": "Job 111", "state": "running",
                                   "detail": "2 nodes \u00b7 01:02:03"})
        self.assertEqual(opts[1]["detail"], "1 node \u00b7 00:10:00")

    def test_job_unknown_to_slurm_stays_plain(self):
        with mock.patch.object(br, "_job_states", return_value={}):
            self.assertEqual(self.options({"id": "20", "state": "true"})[0],
                             {"value": "111", "label": "Job 111"})


class JobStatesTest(unittest.TestCase):
    def test_job_states_come_from_the_configured_scheduler(self):
        fake = mock.Mock()
        fake.job_states.return_value = {"111": {"state": "RUNNING", "elapsed": "1:00", "nodes": "1"}}
        with mock.patch.object(br.drona_scheduler, "current", return_value=fake):
            self.assertEqual(br._job_states(["111"])["111"]["state"], "RUNNING")
        fake.job_states.assert_called_once_with(["111"])


if __name__ == "__main__":
    unittest.main()

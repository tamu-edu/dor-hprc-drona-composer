"""drona_info_workflow_result.sh: how a finished workflow ended (FAILED > CANCELLED > COMPLETED, else UNKNOWN),
from one sacct call; and db_access/drona_workflow.py: a workflow's jobs and directory from its record.
sacct is replaced by a fake that prints the states given in $STATES; the database is a temporary file."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_RUNTIME = os.path.join(_ROOT, "runtime_support")
_SCRIPT = os.path.join(_RUNTIME, "schedulers", "slurm", "retrievers", "drona_info_workflow_result.sh")
_HELPER = os.path.join(_RUNTIME, "db_access", "drona_workflow.py")

_FAKE_SACCT = r'''#!/bin/bash
echo "$*" > "$CALLS"
[[ -n "$FAIL" ]] && { echo "sacct: error: slurmdbd down" >&2; exit 1; }
printf '%b' "$STATES"
'''


class WorkflowResultTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        fake = os.path.join(cls.tmp.name, "sacct")
        with open(fake, "w") as f:
            f.write(_FAKE_SACCT)
        os.chmod(fake, 0o755)
        cls.calls = os.path.join(cls.tmp.name, "calls")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def _run(self, jobs, states="", fail=""):
        env = {"PATH": self.tmp.name + ":/usr/bin:/bin", "JOBS": jobs, "STATES": states,
               "FAIL": fail, "CALLS": self.calls}
        return subprocess.run(["bash", _SCRIPT], env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, universal_newlines=True)

    def test_all_completed(self):
        self.assertEqual(self._run("1 2", "COMPLETED\\nCOMPLETED\\n").stdout.strip(), "COMPLETED")

    def test_failure_wins_over_cancelled(self):
        out = self._run("1,2,3", "COMPLETED\\nTIMEOUT\\nCANCELLED by 123\\n").stdout.strip()
        self.assertEqual(out, "FAILED")

    def test_cancelled_by_user(self):
        self.assertEqual(self._run("1 2", "COMPLETED\\nCANCELLED by 50009\\n").stdout.strip(), "CANCELLED")

    def test_out_of_memory_is_failed(self):
        self.assertEqual(self._run("1", "OUT_OF_MEMORY\\n").stdout.strip(), "FAILED")

    def test_no_record_or_no_jobs_is_unknown(self):
        self.assertEqual(self._run("1", "").stdout.strip(), "UNKNOWN")
        self.assertEqual(self._run("", "COMPLETED\\n").stdout.strip(), "UNKNOWN")

    def test_one_call_for_all_jobs_and_bad_ids_dropped(self):
        self._run("11 12_3 13;rm", "COMPLETED\\n")
        with open(self.calls) as f:
            args = f.read()
        self.assertIn("-j 11,12_3 ", args)
        self.assertIn("-X", args)

    def test_sacct_failure_fails_the_retriever(self):
        res = self._run("1", "COMPLETED\\n", fail="1")
        self.assertNotEqual(res.returncode, 0)
        self.assertEqual(res.stdout.strip(), "")


class WorkflowHelperTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.db = os.path.join(cls.tmp.name, "job_history.db")
        sys.path.insert(0, os.path.join(_RUNTIME, "db_access"))
        import drona_db_retriever as db
        conn = db._connect(cls.db)
        conn.execute(
            "INSERT INTO job_history (drona_id, name, environment, location, runtime_meta, env_params) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            ("w1", "w1", "Generic", "/runs/w1",
             json.dumps({"jobinfo": [{"id": 101, "label": "CPU"}, {"id": "102"}, {"label": "no id"}]}), "{}"))
        conn.commit()
        conn.close()

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_python_api(self):
        import drona_workflow as wf
        self.assertEqual(wf.workflow_job_ids("w1", db_path=self.db), ["101", "102"])
        self.assertEqual(wf.workflow_jobs("w1", db_path=self.db)[0], {"id": "101", "label": "CPU"})
        self.assertEqual(wf.workflow_location("w1", db_path=self.db), "/runs/w1")
        self.assertIsInstance(wf.workflow_record("w1", db_path=self.db)["runtime_meta"], dict)
        self.assertEqual(wf.workflow_jobs("missing", db_path=self.db), [])
        self.assertIsNone(wf.workflow_record("", db_path=self.db))

    def _cli(self, *args):
        env = dict(os.environ, DRONA_HISTORY_DB=self.db)
        return subprocess.run([sys.executable, _HELPER] + list(args), env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, universal_newlines=True)

    def test_cli(self):
        self.assertEqual(self._cli("jobs", "w1").stdout.strip(), "101 102")
        self.assertEqual(self._cli("location", "w1").stdout.strip(), "/runs/w1")
        self.assertEqual(json.loads(self._cli("jobs-json", "w1").stdout)[1], {"id": "102"})
        self.assertEqual(self._cli("jobs", "missing").stdout.strip(), "")
        self.assertEqual(self._cli("nope", "w1").returncode, 2)


if __name__ == "__main__":
    unittest.main()

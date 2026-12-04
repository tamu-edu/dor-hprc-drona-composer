"""drona_slurm_outcome.sh: a step stopped when the job script ended (e.g. Drona's CPU/GPU monitor,
a background srun the script kills at the end) is not reported as a failed step; a real failed
step still is. sacct is replaced by a fake that prints fixed accounting lines."""
import os
import subprocess
import tempfile
import unittest

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_RUNTIME = os.path.join(_ROOT, "runtime_support")
_SCRIPT = os.path.join(_RUNTIME, "schedulers", "slurm", "retrievers", "drona_slurm_outcome.sh")

_FAKE_SACCT = r'''#!/bin/bash
if [[ " $* " == *" -X "* ]]; then
  echo "9001|COMPLETED|0:0|0:15|2026-11-30T00:00:00|2026-11-30T00:00:01|2026-11-30T00:10:00|00:10:00|01:00:00|cpu|n1|0|4G|/x/err|/x/out|/x|me|t"
  exit 0
fi
echo "9001|COMPLETED|0:0|||2026-11-30T00:10:00"
echo "9001.batch|COMPLETED|0:0|1M|n1|2026-11-30T00:10:00"
echo "9001.extern|COMPLETED|0:0|0|n1|2026-11-30T00:10:02"
echo "9001.0|CANCELLED|0:15|2M|n1|2026-11-30T00:10:02"
[[ "$CASE" == real ]] && echo "9001.1|FAILED|1:0|5M|n1|2026-11-30T00:05:00"
[[ "$CASE" == early ]] && echo "9001.1|CANCELLED|0:15|5M|n1|2026-11-30T00:04:00"
exit 0
'''


class OutcomeStepsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        fake = os.path.join(cls.tmp.name, "sacct")
        with open(fake, "w") as f:
            f.write(_FAKE_SACCT)
        os.chmod(fake, 0o755)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def _run(self, case):
        env = {"PATH": self.tmp.name + ":/usr/bin:/bin", "DRONA_RUNTIME_DIR": _RUNTIME,
               "JOBID": "9001", "CASE": case}
        return subprocess.run(["bash", _SCRIPT], env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, universal_newlines=True).stdout

    def test_step_stopped_at_the_end_is_not_an_error(self):
        out = self._run("monitor")
        self.assertIn("Finished successfully", out)
        self.assertNotIn("a step reported an error", out)

    def test_real_failed_step_still_warns_and_is_listed_alone(self):
        out = self._run("real")
        self.assertIn("a step reported an error", out)
        self.assertIn("exit 1", out)
        self.assertIn("step <b>1</b>", out)
        self.assertNotIn("step <b>0</b>", out)

    def test_step_cancelled_before_the_end_still_counts(self):
        out = self._run("early")
        self.assertIn("a step reported an error", out)
        self.assertIn("step <b>1</b>", out)


if __name__ == "__main__":
    unittest.main()

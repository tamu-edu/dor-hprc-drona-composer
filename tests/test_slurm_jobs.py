"""drona_slurm_jobs.sh (the shared JOBS card): compact rows, overall line, "< 1%" and the amber warning
near the time limit. squeue / sacct are replaced by fakes with fixed jobs."""
import os
import re
import subprocess
import tempfile
import unittest

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_RUNTIME = os.path.join(_ROOT, "runtime_support")
_SCRIPT = os.path.join(_RUNTIME, "schedulers", "slurm", "retrievers", "drona_slurm_jobs.sh")

# squeue -j <id> -h -o "%i|%M|%l|%T|%r|%S|%E|%j"
_FAKE_SQUEUE = r'''#!/bin/bash
case "$2" in
  7) echo "7|55:00|1:00:00|RUNNING|None|N/A|(null)|nearlimit" ;;
  8) echo "8|10:00|1:00:00|RUNNING|None|N/A|(null)|early" ;;
  9) echo "9|0:00|1:00:00|PENDING|Priority|N/A|(null)|waiting" ;;
esac
'''
# sacct -j <id> --format=JobID,Elapsed,Timelimit,State,ExitCode,JobName -n -X -p
_FAKE_SACCT = r'''#!/bin/bash
case "$2" in
  5) echo "5|00:07:51|2-00:00:00|COMPLETED|0:0|tiny|" ;;
  6) echo "6|00:59:00|01:00:00|COMPLETED|0:0|longdone|" ;;
esac
'''


class JobsCardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        for name, body in (("squeue", _FAKE_SQUEUE), ("sacct", _FAKE_SACCT)):
            path = os.path.join(cls.tmp.name, name)
            with open(path, "w") as f:
                f.write(body)
            os.chmod(path, 0o755)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def _run(self, jobs, **params):
        env = {"PATH": self.tmp.name + ":/usr/bin:/bin", "DRONA_RUNTIME_DIR": _RUNTIME, "JOBS": jobs}
        env.update(params)
        return subprocess.run(["bash", _SCRIPT], env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, universal_newlines=True).stdout

    def _time_label(self, out, text):
        m = re.search(r"<span class='time-labels' style='([^']*)'[^>]*>" + re.escape(text), out)
        self.assertIsNotNone(m, text)
        return m.group(1)

    def test_running_near_the_limit_is_amber(self):
        out = self._run("7 8", VIEW="lines")
        self.assertIn("#b45309", self._time_label(out, "55:00 / 1:00:00 (91%)"))
        self.assertNotIn("#b45309", self._time_label(out, "10:00 / 1:00:00 (16%)"))

    def test_finished_job_near_the_limit_is_not_amber(self):
        out = self._run("6", VIEW="lines")
        self.assertNotIn("#b45309", self._time_label(out, "00:59:00 / 01:00:00 (98%)"))

    def test_less_than_one_percent(self):
        out = self._run("5", VIEW="lines")
        self.assertIn("(&lt; 1%)", out)
        self.assertIn("width: 1%", out)

    def test_overall_line_only_with_several_jobs(self):
        self.assertIn("1 of 3 jobs done", re.sub(r"<[^>]+>", " ", self._run("5 8 9", VIEW="lines")))
        self.assertIn(">Running<", self._run("5 8 9", VIEW="lines"))
        self.assertNotIn("jobs done", self._run("8", VIEW="lines"))

    def test_without_params_the_table(self):
        out = self._run("7 8")
        self.assertIn("<table>", out)
        self.assertNotIn("jobs done", out)


if __name__ == "__main__":
    unittest.main()

"""drona_slurm_efficiency.sh: job efficiency from one sacct call (no seff). sacct is replaced by a
fake that prints fixed accounting lines, and records how it was called."""
import os
import re
import subprocess
import tempfile
import unittest

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_RUNTIME = os.path.join(_ROOT, "runtime_support")
_DIR = os.path.join(_RUNTIME, "schedulers", "slurm", "retrievers")

# JobID|State|ExitCode|ElapsedRaw|TotalCPU|AllocCPUS|NNodes|ReqMem|AllocTRES|MaxRSS|Timelimit
_FAKE_SACCT = r'''#!/bin/bash
echo "$*" >> "$CALLS"
cat <<'X'
101|COMPLETED|0:0|600|00:00:00|8|1|40G|cpu=8,mem=40G,node=1||04:00:00
101.batch|COMPLETED|0:0|600|10:00.000|8|1||cpu=8,mem=40G,node=1|2097152K|
101.extern|COMPLETED|0:0|600|00:00.010|8|1||cpu=8,mem=40G,node=1|1024K|
102|FAILED|1:0|3600|00:00:00|4|1|16G|cpu=4,mem=16G,node=1||02:00:00
102.batch|FAILED|1:0|3600|3:00:00|4|1||cpu=4,mem=16G,node=1|15G|
X
'''


class EfficiencyTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        with open(os.path.join(cls.tmp.name, "sacct"), "w") as f:
            f.write(_FAKE_SACCT)
        os.chmod(os.path.join(cls.tmp.name, "sacct"), 0o755)
        cls.calls = os.path.join(cls.tmp.name, "calls")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def _run(self, jobids, view="compact", script="drona_slurm_efficiency.sh"):
        open(self.calls, "w").close()
        env = {"PATH": self.tmp.name + ":/usr/bin:/bin", "DRONA_RUNTIME_DIR": _RUNTIME,
               "JOBIDS": jobids, "VIEW": view, "CALLS": self.calls}
        out = subprocess.run(["bash", os.path.join(_DIR, script)], env=env, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, universal_newlines=True)
        self.assertEqual(out.returncode, 0, out.stderr)
        return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", out.stdout)).replace("&middot;", "·")

    def test_numbers_and_next_run(self):
        out = self._run("101")
        # 10 min CPU of 10 min x 8 CPUs; 2 GiB of 40 GiB
        self.assertIn("CPU 12%", out)
        self.assertIn("00:10:00 of 01:20:00 core-time", out)
        self.assertIn("Memory 2.00 GB of 40.00 GB (5%)", out)
        self.assertIn("Next run:", out)
        self.assertIn("memory 3G instead of 40G", out)
        self.assertIn("CPUs 2 instead of 8", out)
        self.assertIn("time 00:15:00 instead of 04:00:00", out)

    def test_one_sacct_call_for_all_jobs(self):
        out = self._run("101 102")
        with open(self.calls) as f:
            calls = f.read().strip().splitlines()
        self.assertEqual(len(calls), 1)
        self.assertIn("-j 101,102", calls[0])
        # both jobs, with their ids; a failed job gets no "Next run"
        self.assertIn("#101", out)
        self.assertIn("#102", out)
        self.assertEqual(out.count("Next run:"), 1)
        self.assertIn("CPU 75%", out)                      # 3 h of 1 h x 4 CPUs
        self.assertIn("Memory 15.00 GB of 16.00 GB (94%)", out)

    def test_old_name_and_detailed_view(self):
        out = self._run("101", view="detailed", script="drona_slurm_seff.sh")
        self.assertIn("#101", out)
        self.assertIn("12.50%", out)
        self.assertIn("5.00%", out)

    def test_no_data(self):
        self.assertIn("No efficiency data", self._run("999"))


if __name__ == "__main__":
    unittest.main()

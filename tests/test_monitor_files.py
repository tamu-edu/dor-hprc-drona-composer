"""The monitors (job_helpers/) and the charts (retrievers/) must use the same file names, one per run and node."""
import json
import os
import subprocess
import sys
import tempfile
import unittest

RUNTIME = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "runtime_support")
HELPERS = os.path.join(RUNTIME, "job_helpers")
sys.path.insert(0, RUNTIME)

from db_access.builtin_retrievers import cpu_over, monitor_data  # noqa: E402, cpu_over

# Run ID the chart asks for -> environment of the monitor
RUNS = {
    "77": {"SLURM_JOB_ID": "77", "DRONA_WF_ID": "25920330548"},
    "88_2": {"SLURM_JOB_ID": "90", "SLURM_ARRAY_JOB_ID": "88", "SLURM_ARRAY_TASK_ID": "2"},
    "25920330548": {"DRONA_WF_ID": "25920330548"},
}

XPUMCLI = """#!/bin/bash
if [ "$1" = discovery ]; then echo '"memory_physical_size_byte": "104857600"'
else echo '2026-12-07T00:06:00.0,    0,  55.00, 50.00'; fi
"""

SAMPLER = """
import sys
sys.path.insert(0, sys.argv[1])
sys.dont_write_bytecode = True
import drona_gpu_nvml_sampler as s
class Nvml:
    def shutdown(self): pass
    def utilization(self, h): return 40
    def memory(self, h): return 50, 100
s.Nvml, s.select_devices = Nvml, lambda nvml: [(0, None)]
sys.argv = ["sampler", "5", "--count", "1"]
s.main()
"""


class MonitorFilesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="run dir ")
        self.addCleanup(tmp.cleanup)
        self.dir = os.path.join(tmp.name, " run")
        os.makedirs(os.path.join(self.dir, "drona_monitoring"))
        self.bin = os.path.join(tmp.name, "bin")
        os.mkdir(self.bin)
        with open(os.path.join(self.bin, "xpumcli"), "w") as f:
            f.write(XPUMCLI)
        os.chmod(f.name, 0o755)

    def env(self, **extra):
        env = {k: v for k, v in os.environ.items()
               if not k.startswith(("SLURM", "DRONA_")) and k not in ("RUN_ID", "NODE", "JOB_DIR", "MAX_POINTS")}
        return dict(env, PATH=self.bin + os.pathsep + env["PATH"], **extra)

    def monitor(self, command, env):
        return subprocess.check_output(command, cwd=self.dir, universal_newlines=True,
                                       env=self.env(SLURMD_NODENAME="n1", SLURM_JOB_GPUS="0", **env))

    def write(self, name, text):
        with open(os.path.join(self.dir, "drona_monitoring", name), "w") as f:
            f.write(text)

    def turn_on(self, helper):
        os.makedirs(os.path.join(self.dir, ".drona"), exist_ok=True)
        open(os.path.join(self.dir, ".drona", helper), "w").close()

    def chart(self, script, run_id, node="n1", **params):
        return subprocess.check_output(["bash", os.path.join(RUNTIME, "retrievers", script)], universal_newlines=True,
                                       env=self.env(JOB_DIR=self.dir, RUN_ID=run_id, NODE=node, **params)).strip()

    def samples(self, script, kind, run_id, node="n1", **params):
        """The script's samples; builtin:monitor_data must give the same."""
        rows = json.loads(self.chart(script, run_id, node=node, **params))
        self.assertEqual(monitor_data(dict(params, KIND=kind, JOB_DIR=self.dir, RUN_ID=run_id, NODE=node)), rows)
        return rows

    def cards(self, run_id, **kw):
        rows = self.samples("drona_gpu_chart_data.sh", "accelerator", run_id, **kw)
        return [{k: v for k, v in r.items() if k != "timestamp"} for r in rows]

    def cpu(self, run_id, **kw):
        return [r["cpu"] for r in self.samples("drona_cpu_chart_data.sh", "cpu", run_id, **kw)]

    def over(self, run_id):
        """The script's answer; builtin:cpu_over must give the same."""
        answer = self.chart("drona_cpu_chart_over.sh", run_id)
        self.assertEqual(cpu_over(dict(JOB_DIR=self.dir, RUN_ID=run_id, NODE="n1")), answer)
        return answer

    def test_cpu_over_reads_every_sample(self):
        for values, answer in (("105", "OK"), ("105.1", "OVER"), ("250 " + "1 " * 500, "OVER"), ("1 " * 500, "OK")):
            self.write("cpu_77_n1.jsonl", "".join('{"timestamp":1,"cpu": %s,"cores_used":300}\n' % v for v in values.split()))
            self.assertEqual(self.over("77"), answer, values[:12])
        self.write("cpu_88_1_n1.jsonl", '{"timestamp":1,"cpu":1}\n')
        self.write("cpu_88_2_n1.jsonl", '{"timestamp":1,"cpu":110}\nnoise\n{"timestamp":2,"cp')
        self.assertEqual((self.over("88"), self.over("88_1")), ("OVER", "OK"))

    def test_pvc_monitor_and_chart(self):
        self.turn_on("drona_start_pvc_monitor")
        for run_id, env in RUNS.items():
            self.assertEqual(self.chart("drona_gpu_chart_active.sh", run_id), "INACTIVE")
            self.monitor(["bash", os.path.join(HELPERS, "drona_start_pvc_monitor"), "--node", "10"], env)
            self.assertEqual(self.chart("drona_gpu_chart_active.sh", run_id), "ACTIVE")
            self.assertEqual(self.cards(run_id), [{"pvc0": 55, "pvc0_mem": 50}])
        self.assertEqual(self.cards("77", node="n2"), [])

    def test_gpu_monitor_and_chart(self):
        for run_id, env in RUNS.items():
            self.monitor([sys.executable, "-c", SAMPLER, HELPERS], env)
            self.assertEqual(self.cards(run_id), [{"gpu0": 40, "gpu0_mem": 50}])

    def test_cpu_monitor_and_chart(self):
        # The monitor itself needs a job's cgroup: take only the lines that make the name
        with open(os.path.join(HELPERS, "drona_start_cpu_monitor")) as f:
            name = "".join(line for line in f if line.startswith(("LOG_DIR=", "RUN_ID=", "LOG=")))
        for i, (run_id, env) in enumerate(RUNS.items()):
            path = self.monitor(["bash", "-c", name + 'echo "$LOG"'], env).strip()
            self.write(os.path.basename(path), '{"timestamp":1,"cpu":%d}\n' % (100 + 10 * i))
            self.assertEqual(self.cpu(run_id), [100 + 10 * i])
            self.assertEqual(self.over(run_id), "OVER" if i else "OK")
            self.assertEqual(self.chart("drona_cpu_chart_active.sh", run_id), "ACTIVE")
        self.assertEqual(self.chart("drona_cpu_chart_active.sh", "7"), "OFF")

    def test_whole_job_array(self):
        self.write("cpu_88_1_n1.jsonl", '{"timestamp":1,"cpu":1}\n{"timestamp":3,"cpu":3}\n')
        self.write("cpu_88_2_n1.jsonl", '{"timestamp":2,"cpu":2}\n')
        self.write("cpu_88_3_n2.jsonl", '{"timestamp":4,"cpu":4}\n')
        self.assertEqual(self.cpu("88"), [1, 2, 3])
        self.assertEqual(self.cpu("88", MAX_POINTS="1"), [3])
        self.assertEqual(self.cpu("88_1", MAX_POINTS="0"), [1, 3])

    def test_old_names_only_without_a_file_for_the_run(self):
        self.write("gpu_util_node_n1.csv", "2026/12/06 23:15:22, 0, 10, 50, 100\n")
        self.write("cpu_util_node_n1.jsonl", '{"timestamp":1,"cpu":1}\n')
        self.assertEqual((self.cards("77"), self.cpu("77")), ([{"gpu0": 10, "gpu0_mem": 50}], [1]))
        self.assertEqual(self.chart("drona_gpu_chart_active.sh", "77"), "ACTIVE")
        # The run's monitor has started but has no sample yet: no data, not the old data
        self.turn_on("drona_start_gpu_monitor_nvml")
        self.write("accelerator_77_n1.csv", "")
        self.write("cpu_77_n1.jsonl", "")
        self.assertEqual((self.cards("77"), self.cpu("77")), ([], []))
        self.assertEqual(self.chart("drona_gpu_chart_active.sh", "77"), "INACTIVE")

    def test_off_without_the_monitor_script(self):
        for script, helpers in (("drona_cpu_chart_active.sh", ["drona_start_cpu_monitor"]),
                                ("drona_gpu_chart_active.sh", ["drona_start_gpu_monitor_nvml", "drona_start_pvc_monitor"])):
            for helper in helpers:
                self.assertTrue(os.path.isfile(os.path.join(HELPERS, helper)))
                self.assertEqual(self.chart(script, "77"), "OFF")
                self.turn_on(helper)
                self.assertEqual(self.chart(script, "77"), "INACTIVE")
                os.remove(os.path.join(self.dir, ".drona", helper))
        # Data without the script (runs until 2026-11, or a monitor started by hand)
        self.write("cpu_77_n1.jsonl", '{"timestamp":1,"cpu":1}\n')
        self.assertEqual(self.chart("drona_cpu_chart_active.sh", "77"), "ACTIVE")

    def test_no_files(self):
        self.assertEqual((self.cards("77"), self.cpu("77")), ([], []))
        self.assertEqual(self.over("77"), "OK")


if __name__ == "__main__":
    unittest.main()

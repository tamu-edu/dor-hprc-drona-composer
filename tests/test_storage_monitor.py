"""Storage monitor (job_helpers/drona_start_storage_monitor) and what the Manage page reads from it."""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest

RUNTIME = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "runtime_support")
MONITOR = os.path.join(RUNTIME, "job_helpers", "drona_start_storage_monitor")
sys.path.insert(0, RUNTIME)
sys.path.insert(0, os.path.join(os.path.dirname(RUNTIME), "packages"))  # drona_utils, for the map functions

from db_access.builtin_retrievers import monitor_data, storage_issues  # noqa: E402

# Answers slowly for statfs (the check of the filesystems that are only read)
SLOW_STAT = """#!/bin/bash
[ "$1" = -f ] && sleep "${FAKE_STAT_SLEEP:-0}"
exec /usr/bin/stat "$@"
"""


class StorageMonitorTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="storage ")
        self.addCleanup(tmp.cleanup)
        self.dir = os.path.join(tmp.name, " run")
        os.makedirs(os.path.join(self.dir, ".drona"))
        self.cache = os.path.join(tmp.name, "cache")
        self.bin = os.path.join(tmp.name, "bin")
        os.mkdir(self.bin)
        with open(os.path.join(self.bin, "stat"), "w") as f:
            f.write(SLOW_STAT)
        os.chmod(f.name, 0o755)

    def env(self, **extra):
        env = {k: v for k, v in os.environ.items() if not k.startswith(("SLURM", "DRONA_"))}
        return dict(env, PATH=self.bin + os.pathsep + env["PATH"], DRONA_CACHE_DIR=self.cache,
                    SLURMD_NODENAME="n1", **extra)

    def sample(self, run_env=None, **extra):
        """Runs the monitor once; its last sample, for run 77."""
        subprocess.check_call(["bash", MONITOR, "--worker", "60", "--once"], cwd=self.dir,
                              env=self.env(**dict(run_env or {"SLURM_JOB_ID": "77"}, **extra)))
        rows = self.rows()
        return rows[-1] if rows else None

    def rows(self, run_id="77", node="n1"):
        return monitor_data({"KIND": "storage", "JOB_DIR": self.dir, "RUN_ID": run_id, "NODE": node, "MAX_POINTS": "0"})

    def retriever(self, script, run_id="77", **env):
        return subprocess.check_output(["bash", os.path.join(RUNTIME, "retrievers", script)], universal_newlines=True,
                                       env=self.env(JOB_DIR=self.dir, RUN_ID=run_id, **env)).strip()

    def write(self, rows, name="storage_77_n1.jsonl"):
        os.makedirs(os.path.join(self.dir, "drona_monitoring"), exist_ok=True)
        with open(os.path.join(self.dir, "drona_monitoring", name), "a") as f:
            for row in rows:
                f.write(json.dumps(row) + "\n")

    def test_sample(self):
        self.assertEqual(self.retriever("drona_storage_monitor_active.sh"), "OFF")
        open(os.path.join(self.dir, ".drona", "drona_start_storage_monitor"), "w").close()
        self.assertEqual(self.retriever("drona_storage_monitor_active.sh"), "INACTIVE")
        row = self.sample()
        self.assertEqual((row["status"], row["job"]), ("ok", "77"))
        self.assertEqual(self.retriever("drona_storage_monitor_active.sh"), "ACTIVE")
        # The working directory's filesystem is written to, and nothing is left behind
        self.assertEqual(os.listdir(os.path.join(self.dir, ".drona")), ["drona_start_storage_monitor"])
        self.assertTrue(all(isinstance(row[k], int) for k in row
                            if k not in ("timestamp", "job", "status", "worst_ms", "worst_fs", "detail")))
        # The same file name as the charts look for (drona_monitor_files.sh)
        found = subprocess.check_output(["bash", os.path.join(RUNTIME, "retrievers", "drona_monitor_files.sh"), "storage"],
                                        universal_newlines=True, env=self.env(JOB_DIR=self.dir, RUN_ID="77", NODE="n1"))
        self.assertEqual(found.strip(), os.path.join(self.dir, "drona_monitoring", "storage_77_n1.jsonl"))

    def fake_lustre(self, imports, code=0):
        """lfs and lctl of a client with these connections: [(target, state, flags)]."""
        text = "".join("import:\n    name: x\n    target: fs-%s_UUID\n    state: %s\n    import_flags: [ %s ]\n" % i
                       for i in imports)
        for name, script in (("lfs", "echo fs-ffff8800 /x"), ("lctl", "cat <<'EOF'\n%sEOF\nexit %d" % (text, code))):
            with open(os.path.join(self.bin, name), "w") as f:
                f.write("#!/bin/bash\n" + script + "\n")
            os.chmod(f.name, 0o755)

    def test_lustre_connections(self):
        slow = {"DRONA_STORAGE_SLOW_MS": "100000"}
        self.fake_lustre([("MDT0000", "FULL", "pingable"), ("OST0001", "IDLE", "pingable"),
                          ("OST0002", "DISCONN", "invalid, deactive, pingable")])
        self.assertEqual(self.sample(**slow)["status"], "ok")
        self.forget_results()
        self.fake_lustre([("MDT0000", "FULL", "pingable"), ("OST0012", "DISCONN", "invalid, pingable"),
                          ("OST0013", "CONNECTING", "pingable")])
        row = self.sample(**slow)
        self.assertEqual(row["status"], "slow")
        self.assertIn("OST0012:DISCONN OST0013:CONNECTING", row["detail"])
        self.forget_results()
        self.fake_lustre([], code=1)  # not allowed to read them
        self.assertEqual(self.sample(**slow)["status"], "ok")

    def test_which_filesystems(self):
        # Only what the job uses: not other mounts, one check per mount, plus the paths asked for
        def names(row):
            return {k for k in row if k not in ("timestamp", "job", "status",
                                                "worst_ms", "worst_fs", "detail")}
        base = {"SLURM_JOB_ID": "77", "HOME": self.dir, "SCRATCH": self.dir}
        self.assertEqual(len(names(self.sample(base))), 1)
        row = self.sample(base, DRONA_STORAGE_PATHS="/proc:relative:/proc/self")
        self.assertEqual(len(names(row)), 2)
        self.assertIn("proc", row)
        self.assertEqual(row["status"], "ok")

    def test_unreadable_directory_is_not_a_problem(self):
        # /proc/1/fd can't be listed by a normal user
        if os.access("/proc/1/fd", os.R_OK):
            self.skipTest("running as root")
        row = self.sample(DRONA_STORAGE_PATHS="/proc/1/fd")
        self.assertIn("proc", row)
        self.assertEqual(row["status"], "ok")

    def test_array_task_name(self):
        self.sample({"SLURM_JOB_ID": "90", "SLURM_ARRAY_JOB_ID": "88", "SLURM_ARRAY_TASK_ID": "2"})
        self.assertEqual(len(self.rows("88_2")), 1)
        self.assertEqual(len(self.rows("88")), 1)  # the whole array

    def forget_results(self):
        """Results younger than 30 s are used again: make the next sample check again."""
        storage = os.path.join(self.cache, "storage")
        for f in os.listdir(storage):
            if f.endswith(".res"):
                os.remove(os.path.join(storage, f))

    def test_slow_and_hung(self):
        row = self.sample(FAKE_STAT_SLEEP="1.2", DRONA_STORAGE_SLOW_MS="1000")
        self.assertEqual(row["status"], "slow")
        self.assertIn(" s", row["detail"])
        # Not answering: reported, and not checked a second time while the first check still runs
        self.forget_results()
        start = time.time()
        row = self.sample(FAKE_STAT_SLEEP="4", DRONA_STORAGE_TIMEOUT="1")
        self.assertLess(time.time() - start, 3.5)
        self.assertEqual(row["status"], "hung")
        self.assertIn("not answering", row["detail"])
        locks = [f for f in os.listdir(os.path.join(self.cache, "storage")) if f.endswith(".lock")]
        self.assertTrue(locks)
        row = self.sample(FAKE_STAT_SLEEP="0", DRONA_STORAGE_TIMEOUT="1")
        self.assertEqual(row["status"], "hung")  # still the first check
        time.sleep(3)
        row = self.sample(FAKE_STAT_SLEEP="0", DRONA_STORAGE_SLOW_MS="100000")
        self.assertEqual(row["status"], "ok")  # its result, about 4 s, under this limit

    def test_result_shared_between_runs(self):
        self.sample()
        storage = os.path.join(self.cache, "storage")
        before = {f: os.stat(os.path.join(storage, f)).st_mtime_ns for f in os.listdir(storage) if f.endswith(".res")}
        self.sample({"SLURM_JOB_ID": "78"}, FAKE_STAT_SLEEP="2", DRONA_STORAGE_SLOW_MS="1000")
        after = {f: os.stat(os.path.join(storage, f)).st_mtime_ns for f in os.listdir(storage) if f.endswith(".res")}
        self.assertEqual(before, after)
        self.assertEqual(self.rows("78")[-1]["status"], "ok")

    def test_issues(self):
        self.assertEqual(storage_issues({"JOB_DIR": self.dir, "RUN_ID": "77", "NODE": "n1"})["state"], "nodata")
        t = 1798100000
        self.write([{"timestamp": t, "status": "ok", "worst_ms": 5, "worst_fs": "/scratch"},
                    {"timestamp": t + 60, "status": "slow", "worst_ms": 1500, "worst_fs": "/scratch",
                     "detail": "/scratch 1.5 s"},
                    {"timestamp": t + 120, "status": "hung", "worst_ms": 30000, "worst_fs": "/home",
                     "detail": "/home not answering for 30 s"},
                    {"timestamp": t + 180, "status": "ok", "worst_ms": 4, "worst_fs": "/scratch"},
                    {"timestamp": t + 240, "status": "failed", "worst_ms": 3, "worst_fs": "/scratch",
                     "detail": "/scratch check failed"}])
        self.write([{"timestamp": t + 30, "status": "ok", "worst_ms": 5, "worst_fs": "/scratch"}],
                   name="storage_77_n2.jsonl")
        one = storage_issues({"JOB_DIR": self.dir, "RUN_ID": "77", "NODE": "n1"})
        self.assertEqual((one["state"], one["count"], one["checks"], one["last"]["status"], one["nodes"]),
                         ("issues", 2, 5, "failed", 0))
        first = one["periods"][0]
        self.assertEqual((first["status"], first["label"], first["length"]), ("hung", "Not answering", "1 min"))
        self.assertEqual(first["worst"], "no answer for 30.0 s on /home")
        self.assertIn("/scratch 1.5 s", first["detail"])
        both = storage_issues({"JOB_DIR": self.dir, "RUN_ID": "77", "NODE": ""})
        self.assertEqual((both["checks"], both["nodes"], both["count"]), (6, 2, 2))
        ok = storage_issues({"JOB_DIR": self.dir, "RUN_ID": "77", "NODE": "n2"})
        self.assertEqual((ok["state"], ok["ok"], ok["last"]["label"]), ("ok", True, "OK"))

    def test_issues_all_nodes(self):
        t = 1798100000
        def row(at, status, ms, fs):
            return {"timestamp": t + at, "status": status, "worst_ms": ms, "worst_fs": fs, "detail": fs + " " + status}
        # Tasks of a job array on two nodes: /scratch slow on both at the same time is one period
        self.write([row(0, "ok", 5, "/scratch"), row(60, "slow", 1500, "/scratch"), row(120, "ok", 4, "/scratch")],
                   name="storage_88_1_n1.jsonl")
        self.write([row(70, "slow", 2500, "/scratch"), row(130, "ok", 9, "/scratch"), row(300, "failed", 3, "/home")],
                   name="storage_88_2_n2.jsonl")
        found = storage_issues({"JOB_DIR": self.dir, "RUN_ID": "88"})
        self.assertEqual((found["checks"], found["nodes"], found["count"], found["slowest"], found["last"]["status"]),
                         (6, 2, 2, "2.5 s (/scratch)", "failed"))
        self.assertEqual([(p["node"], p["worst"]) for p in found["periods"]],
                         [("2 nodes", "2.5 s on /scratch"), ("n2", "3 ms on /home")])
        self.assertEqual(storage_issues({"JOB_DIR": self.dir, "RUN_ID": "88_1"})["count"], 1)

    def test_issue_details(self):
        t = 1798100000
        self.write([{"timestamp": t + 300 * i, "status": "hung", "worst_ms": 1000 * s, "worst_fs": "/home",
                     "detail": "/home not answering for %d s; /scratch OST0012:DISCONN" % s}
                    for i, s in enumerate((30, 330, 630))])
        period = storage_issues({"JOB_DIR": self.dir, "RUN_ID": "77"})["periods"][0]
        self.assertEqual(period["worst"], "no answer for 10.5 min on /home")
        self.assertEqual(period["detail"], "/home not answering for 630 s \u00b7 /scratch OST0012:DISCONN")

    def test_site_paths(self):
        from unittest import mock
        from drona_runtime_utils import monitoring
        site = os.path.join(self.dir, "site")
        os.makedirs(os.path.join(site, "aces"))
        with mock.patch.object(monitoring, "drona_add_additional_file", lambda *a, **k: None), \
                mock.patch.dict(os.environ, {"DRONA_SITE_DIR": site, "DRONA_CLUSTER": "ACES"}):
            self.assertTrue(monitoring.retrieve_storage_monitor_start("60").startswith("bash "))
            path = os.path.join(site, "aces", "storage_monitor.json")
            with open(path, "w") as f:
                json.dump({"paths": ["/project", "/my work", "relative", 5]}, f)
            self.assertTrue(monitoring.retrieve_storage_monitor_start("60").startswith(
                "DRONA_STORAGE_PATHS='/project:/my work' bash "))
            with open(path, "w") as f:
                f.write("{")
            self.assertTrue(monitoring.retrieve_storage_monitor_start("60").startswith("bash "))

    def test_map_functions(self):
        from drona_runtime_utils import monitoring
        added = []
        monitoring.drona_add_additional_file = lambda *a, **k: added.append(k["name"])
        self.assertEqual(monitoring.retrieve_storage_monitor_start(""), "")
        self.assertEqual(monitoring.retrieve_storage_monitor_start("$drona_storage_monitor"), "")
        self.assertIn("drona_start_storage_monitor 120 &", monitoring.retrieve_storage_monitor_start({"value": "120"}))
        self.assertIn(" 300 &", monitoring.retrieve_storage_monitor_start("7"))
        self.assertEqual(added, [".drona/drona_start_storage_monitor"] * 2)
        self.assertEqual(monitoring.retrieve_storage_monitor_stop(""), "")
        self.assertIn("DRONA_STORAGE_MONITOR_PID", monitoring.retrieve_storage_monitor_stop("60"))


if __name__ == "__main__":
    unittest.main()

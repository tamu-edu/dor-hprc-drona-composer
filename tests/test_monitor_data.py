"""builtin:monitor_data: limits on what it reads, and storage that hangs. That it gives the same
output as the chart scripts is checked in tests/test_monitor_files.py."""
import json
import os
import tempfile
import threading
import time
import unittest
from unittest import mock

from runtime_support.db_access import builtin_retrievers as br
from views import guard, schema_routes
from views.error_handler import APIError

FORMS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "runtime_support", "forms")


class MonitorDataTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.folder = os.path.join(self.dir, "drona_monitoring")
        os.mkdir(self.folder)

    def write(self, name, text):
        with open(os.path.join(self.folder, name), "w") as f:
            f.write(text)

    def read(self, kind="cpu", **params):
        return br.monitor_data({"KIND": kind, "JOB_DIR": self.dir, "RUN_ID": "77", "NODE": "n1", **params})

    def test_the_shared_forms_use_it(self):
        for part, kind in (("cpu", "cpu"), ("gpu", "accelerator")):
            with open(os.path.join(FORMS, f"drona_info_{part}_chart.json")) as f:
                chart = json.load(f)[f"drona_{part}_chart"]
            self.assertEqual((chart["retriever"], chart["retrieverParams"]["KIND"]), ("builtin:monitor_data", kind))
        self.assertIs(br.BUILTIN_REGISTRY["monitor_data"], br.monitor_data)

    def test_last_points_of_a_long_file(self):
        self.write("cpu_77_n1.jsonl", "".join('{"timestamp":%d,"cpu":1}\n' % i for i in range(20000)))
        self.assertEqual([r["timestamp"] for r in self.read(MAX_POINTS="3")], [19997, 19998, 19999])
        self.assertEqual([len(self.read(MAX_POINTS=n)) for n in ("", "x", "-1", "0")], [120, 120, 120, 20000])

    def test_broken_lines_are_skipped(self):
        self.write("cpu_77_n1.jsonl", '{"timestamp":1,"cpu":1}\nnoise\n[2]\n{"timestamp":3,"cpu":3}\n{"timestamp":4,"c')
        self.assertEqual([r["timestamp"] for r in self.read()], [1, 3])
        self.write("accelerator_77_n1.csv", "2026/12/07 00:08:40, gpu0, [N/A], 1, 2\n\n2026/12/07 00:08:50, gpu0, 5, 1, 2\n2026/1")
        self.assertEqual([r["gpu0"] for r in self.read("accelerator")], [5])

    def test_no_data(self):
        self.assertEqual(self.read(), [])
        for missing in ("JOB_DIR", "RUN_ID", "NODE"):
            self.assertEqual(self.read(**{missing: ""}), [])
        with self.assertRaises(br.BuiltinRetrieverError):
            self.read("../cpu")

    def test_only_regular_monitoring_files(self):
        secret = '{"timestamp":1,"secret":1}\n'
        os.mkdir(os.path.join(self.folder, "cpu_1"))
        for path in ("x_n1.jsonl", "drona_monitoring/cpu_1/x_n1.jsonl"):
            with open(os.path.join(self.dir, path), "w") as f:
                f.write(secret)
        for run_id in ("1/x", "1/../../x", "*", "[0-9]"):
            self.assertEqual(self.read(RUN_ID=run_id), [])
        self.assertEqual(self.read(NODE="n1.jsonl/.."), [])
        os.mkfifo(os.path.join(self.folder, "cpu_77_n1.jsonl"))
        start = time.monotonic()
        self.assertEqual(self.read(), [])
        self.assertEqual(br._monitor.last_lines(os.path.join(self.folder, "cpu_77_n1.jsonl"), 5), [])
        self.assertLess(time.monotonic() - start, 1)

    def test_size_limit(self):
        self.write("cpu_77_n1.jsonl", "".join('{"timestamp":%d}\n' % i for i in range(100, 200)))
        with mock.patch.object(br._monitor, "MAX_BYTES", 100):
            rows = self.read(MAX_POINTS="0")
        self.assertTrue(0 < len(rows) < 6)
        self.assertEqual(rows[-1]["timestamp"], 199)


class HangingStorageTest(unittest.TestCase):
    PARAMS = {"KIND": "cpu", "JOB_DIR": "/x", "RUN_ID": "77", "NODE": "n1"}

    def call(self):
        start = time.monotonic()
        with self.assertRaises(APIError) as caught:
            schema_routes.execute_builtin("builtin:monitor_data", dict(self.PARAMS))
        return caught.exception, time.monotonic() - start

    def test_worker_is_freed_and_reads_do_not_pile_up(self):
        storage_is_back = threading.Event()
        self.addCleanup(storage_is_back.set)
        before = threading.active_count()

        def hang(*args):
            storage_is_back.wait(30)
            return []

        with mock.patch.object(br, "_READ_SECONDS", 0.3), \
                mock.patch.object(schema_routes, "_log_retriever_failure") as log, \
                mock.patch.object(br._monitor, "read_samples", side_effect=hang) as read:
            error, seconds = self.call()
            self.assertEqual(error.status_code, 504)
            self.assertIn("did not answer", str(error))
            self.assertLess(seconds, 2)
            self.assertEqual(log.call_args[0][0], "timeout")
            for _ in range(3):
                error, seconds = self.call()
                self.assertEqual(error.status_code, 504)
                self.assertLess(seconds, 0.2)
            self.assertEqual((read.call_count, threading.active_count()), (1, before + 1))

            storage_is_back.set()
            br._stuck_read.join(5)
            self.assertEqual(schema_routes.execute_builtin("builtin:monitor_data", dict(self.PARAMS)), [])
        self.assertEqual(threading.active_count(), before)

    def test_error_while_reading_reaches_the_request(self):
        with mock.patch.object(br._monitor, "read_samples", side_effect=PermissionError("no")):
            with self.assertRaises(PermissionError):
                br.monitor_data(dict(self.PARAMS))

    def test_no_thread_is_left_for_the_guard(self):
        br.monitor_data(dict(self.PARAMS))
        self.assertEqual(guard.single_threaded(), threading.active_count() == 1)


if __name__ == "__main__":
    unittest.main()

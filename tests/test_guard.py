"""Resource limits for retrievers: machine_driver_scripts/drona_guard.py and its settings."""
import json
import os
import random
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

from flask import Flask

from views import guard, schema_routes
from views.error_handler import APIError
from views.guard import GUARD_SCRIPT, RETRIEVER_LIMITS, guard_supported, resolve_retriever_limits


def sleep_token():
    """A sleep time nobody else uses, to find our own process again."""
    return "20.%06d" % random.randrange(10 ** 6)


def running(token):
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                if f.read() == b"sleep\0" + token.encode() + b"\0":
                    return True
        except OSError:
            pass
    return False


@unittest.skipUnless(guard_supported(), "the guard needs Linux")
class GuardedRetrieverTest(unittest.TestCase):
    """The guard as a copy of the app, the normal case."""
    forked = True

    def setUp(self):
        patcher = mock.patch.object(guard, "single_threaded", return_value=self.forked)
        patcher.start()
        self.addCleanup(patcher.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.app = Flask(__name__)
        patcher = mock.patch.object(schema_routes, "_log_retriever_failure")
        self.log = patcher.start()
        self.addCleanup(patcher.stop)

    def run_script(self, text, **limits):
        self.app.config.update(retriever_limits={**RETRIEVER_LIMITS, **limits}, guard_enabled=True)
        path = os.path.join(self.dir, "retriever.sh")
        with open(path, "w") as f:
            f.write(text)
        start = time.monotonic()
        try:
            with self.app.app_context():
                return schema_routes.execute_script(path), time.monotonic() - start
        except APIError as e:
            return e, time.monotonic() - start

    def test_output_and_exit_code_pass_through(self):
        self.assertEqual(self.run_script("echo hello\n")[0], "hello\n")
        result, _ = self.run_script("echo oops >&2; exit 3\n")
        self.assertEqual(result.status_code, 500)
        self.assertIn("exit status 3", result.details["error"])
        self.assertEqual(result.details["stderr"], "oops\n")

    def test_run_time(self):
        result, seconds = self.run_script("sleep 12 | cat\n", run_time=1)
        self.assertEqual(result.status_code, 504)
        self.assertEqual(result.message, "Stopped because it ran longer than 1 second")
        self.assertLess(seconds, 3)

    def test_cpu_time_adds_up_over_processes(self):
        # Each process stays far below the limit; together they do not.
        result, seconds = self.run_script("while :; do timeout 0.2 bash -c 'while :; do :; done'; done\n", cpu_time=1)
        self.assertIn("more than 1 second of CPU time", result.message)
        self.assertLess(seconds, 8)
        self.assertEqual(self.log.call_args[0][0], "cpu_time")

    def test_memory_adds_up_over_processes(self):
        use = f"{sys.executable} -c 'import time; b = b\"x\" * (60 << 20); time.sleep(8)'"
        result, seconds = self.run_script(f"{use} & {use} & wait\n", memory_mb=100)
        self.assertIn("more than 100 MB of memory", result.message)
        self.assertLess(seconds, 8)

    def test_memory_shared_after_fork_counts_once(self):
        code = ("import os, time\nb = b'x' * (60 << 20)\n"
                "for _ in range(3):\n    if os.fork() == 0:\n        time.sleep(1); os._exit(0)\n"
                "time.sleep(1); print('done')")
        result, _ = self.run_script(f'{sys.executable} -c "{code}"\n', memory_mb=100)
        self.assertEqual(result, "done\n")

    def test_one_core(self):
        result, _ = self.run_script("nproc\n")
        self.assertEqual(result, "1\n")

    def test_detached_process_is_stopped_at_the_limit(self):
        token = sleep_token()
        result, seconds = self.run_script(f"(setsid bash -c 'sleep {token} & exit' &)\nsleep 12\n", run_time=1)
        self.assertEqual(result.status_code, 504)
        self.assertLess(seconds, 3)
        self.assertFalse(running(token))

    def test_detached_process_is_stopped_at_the_end(self):
        # It also keeps the output open, which would make the worker wait for it.
        token = sleep_token()
        result, seconds = self.run_script(f"setsid sleep {token} &\nsleep 0.3; echo done\n")
        self.assertEqual(result, "done\n")
        self.assertLess(seconds, 5)
        self.assertFalse(running(token))

    def test_environment_and_folder(self):
        with mock.patch.dict(os.environ, {"GUARD_TEST": "from the app"}):
            result, _ = self.run_script('echo "$GUARD_TEST"; pwd\n')
        self.assertEqual(result, f"from the app\n{os.path.realpath(self.dir)}\n")

    def test_broken_pipe_ends_a_program_quietly(self):
        result, _ = self.run_script("yes | head -1; echo ${PIPESTATUS[0]}\n")
        self.assertEqual(result, "y\n141\n")

    def test_files_of_the_app_are_closed(self):
        with open(os.path.join(self.dir, "app file"), "w") as f:
            os.set_inheritable(f.fileno(), True)
            result, _ = self.run_script("ls -l /proc/$PPID/fd /proc/$$/fd\n")
        self.assertNotIn("app file", result)

    def test_large_output(self):
        result, _ = self.run_script("head -c 3000000 /dev/zero | tr '\\0' x\n")
        self.assertEqual(len(result), 3000000)

    def test_too_much_output(self):
        token = sleep_token()
        result, seconds = self.run_script(f"setsid sleep {token} & yes\n", output_mb=1)
        self.assertEqual(result.message, "Stopped because it printed more than 1 MB of output")
        self.assertLess(seconds, 3)
        self.assertFalse(running(token))

    def test_output_closed_early(self):
        result, seconds = self.run_script("exec >&- 2>&-; sleep 12\n", run_time=1)
        self.assertEqual(result.status_code, 504)
        self.assertLess(seconds, 3)

    def test_stopping_the_guard_stops_the_script(self):
        token = sleep_token()
        process = subprocess.Popen([sys.executable, GUARD_SCRIPT, "--", "bash", "-c", f"setsid sleep {token} & sleep 20"])
        for _ in range(100):
            if running(token):
                break
            time.sleep(0.05)
        self.assertTrue(running(token))
        process.terminate()
        self.assertEqual(process.wait(5), 143)
        self.assertFalse(running(token))


class SeparateGuardTest(GuardedRetrieverTest):
    """The guard as a separate program: the fallback when the app has more than one thread."""
    forked = False


@unittest.skipUnless(guard_supported(), "the guard needs Linux")
class ReportOnlyTest(unittest.TestCase):
    """How drivers run: measured, never limited or stopped."""

    def run_script(self, text, *options, **kw):
        read, write = os.pipe()
        with open(read) as report:
            try:
                process = subprocess.Popen(
                    [sys.executable, "-S", "-E", GUARD_SCRIPT, "--report-only", "1", "--report-fd", str(write),
                     "--tag", '{"environment": "E"}', *options, "--", "bash", "-c", text],
                    pass_fds=(write,), stdout=subprocess.PIPE, text=True, **kw)
            finally:
                os.close(write)
            output = process.communicate()[0]
            return process.returncode, output, [json.loads(line) for line in report]

    def test_over_a_limit_keeps_running(self):
        code, output, reports = self.run_script("sleep 1.5; echo done; exit 3", "--run-time", "1")
        self.assertEqual(code, 3)
        self.assertIn("Warning: this script ran longer than 1 second.\nThis is only a warning", output)
        self.assertTrue(output.endswith("done\n"), output)  # at once: the script may never end
        self.assertEqual([r["kind"] for r in reports], ["near", "over", "end"])
        self.assertEqual((reports[1]["limit"], reports[1]["value"], reports[1]["environment"]), ("run_time", 1, "E"))

    def test_warning_comes_after_the_output(self):
        _, output, _ = self.run_script("timeout 1.5 sh -c 'while :; do :; done'; echo done", "--cpu-time", "1")
        self.assertEqual(output.splitlines()[:3],
                         ["done", "", "[Drona] Warning: this script used more than 1 second of CPU time."])
        self.assertEqual(output.count("Warning"), 1)

    def test_usage_of_all_processes(self):
        memory = "import time; x = bytearray(60 << 20); time.sleep(0.8)"
        code, _, reports = self.run_script(
            f"timeout 1 sh -c 'while :; do :; done' & python3 -c '{memory}' & python3 -c '{memory}' & wait")
        self.assertEqual((code, len(reports)), (0, 1))
        self.assertGreater(reports[0]["cpu_time"], 0.5)
        self.assertGreater(reports[0]["memory_mb"], 115)

    def test_background_process_is_left_alone(self):
        token = sleep_token()
        _, _, reports = self.run_script(f"setsid sleep {token} >/dev/null 2>&1 & sleep 0.3")
        try:
            self.assertTrue(running(token))
            self.assertEqual(reports[0]["left_running"], 1)
        finally:
            subprocess.run(["pkill", "-f", f"^sleep {token}$"])

    def test_limits_of_the_script_are_unchanged(self):
        show = "ulimit -a; grep Cpus_allowed: /proc/self/status; trap; kill -l TERM"
        plain = subprocess.run(["bash", "-c", show], stdout=subprocess.PIPE, text=True).stdout
        self.assertEqual(self.run_script(show, "--cpu-time", "60", "--memory-mb", "1024")[1], plain)

    def test_a_signal_reaches_the_script(self):
        timer = threading.Timer(0.5, lambda: subprocess.run(["pkill", "-TERM", "-f", f"report-only.*{token}"]))
        token = sleep_token()
        timer.start()
        code, output, _ = self.run_script(f"trap 'echo got it; exit 5' TERM; for i in $(seq 100); do sleep 0.1; done #{token}")
        self.assertEqual((code, output), (5, "got it\n"))


class SingleThreadedTest(unittest.TestCase):
    @unittest.skipUnless(guard_supported(), "the guard needs Linux")
    def test_a_second_thread_is_noticed(self):
        before = guard.single_threaded()
        done = threading.Event()
        thread = threading.Thread(target=done.wait)
        thread.start()
        try:
            self.assertFalse(guard.single_threaded())
        finally:
            done.set()
            thread.join()
        for _ in range(100):  # Linux can list an ended thread for a moment
            if guard.single_threaded() == before:
                break
            time.sleep(0.01)
        self.assertEqual(guard.single_threaded(), before)


class RetrieverLimitsTest(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.dict(os.environ)
        patcher.start()
        self.addCleanup(patcher.stop)
        os.environ.pop("DRONA_RETRIEVER_TIMEOUT", None)

    def test_defaults_and_single_change(self):
        self.assertEqual(resolve_retriever_limits({}), RETRIEVER_LIMITS)
        self.assertEqual(resolve_retriever_limits({"retriever_limits": {"memory_mb": 1024}}),
                         {**RETRIEVER_LIMITS, "memory_mb": 1024})

    def test_run_time_sources(self):
        os.environ["DRONA_RETRIEVER_TIMEOUT"] = "20"
        self.assertEqual(resolve_retriever_limits({})["run_time"], 20)
        self.assertEqual(resolve_retriever_limits({"retriever_timeout": 30})["run_time"], 30)
        self.assertEqual(resolve_retriever_limits(
            {"retriever_timeout": 30, "retriever_limits": {"run_time": 40}})["run_time"], 40)

    def test_mistakes_name_the_setting(self):
        for config, word in (({"retriever_timeout": "30s"}, "retriever_timeout"),
                             ({"retriever_limits": {"memory_mb": 0}}, "memory_mb"),
                             ({"retriever_limits": {"cores": True}}, "cores"),
                             ({"retriever_limits": {"memory": 5}}, "memory"),
                             ({"retriever_limits": 10}, "retriever_limits")):
            with self.assertRaisesRegex(ValueError, word):
                resolve_retriever_limits(config)


if __name__ == "__main__":
    unittest.main()

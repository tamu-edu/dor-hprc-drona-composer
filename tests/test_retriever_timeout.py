"""Without the guard, a retriever that runs too long must still free the web worker, even when the kill doesn't end it."""
import os
import signal
import tempfile
import time
import unittest
from unittest import mock

from flask import Flask

from views import guard, schema_routes
from views.error_handler import APIError
from views.guard import RETRIEVER_LIMITS


class RetrieverTimeoutTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.app = Flask(__name__)
        self.app.config.update(retriever_limits={**RETRIEVER_LIMITS, "run_time": 1}, guard_enabled=False)
        patcher = mock.patch.object(schema_routes, "_log_retriever_failure")
        self.log = patcher.start()
        self.addCleanup(patcher.stop)

    def run_script(self, text):
        path = os.path.join(self.dir, "retriever.sh")
        with open(path, "w") as f:
            f.write(text)
        start = time.monotonic()
        try:
            with self.app.app_context():
                return schema_routes.execute_script(path), time.monotonic() - start
        except APIError as e:
            return e, time.monotonic() - start

    def kill_pid_in(self, name):
        with open(os.path.join(self.dir, name)) as f:
            os.kill(int(f.read()), signal.SIGKILL)

    def test_fast_script_returns_its_output(self):
        result, _ = self.run_script("echo hello\n")
        self.assertEqual(result, "hello\n")

    def test_slow_script_is_killed(self):
        result, seconds = self.run_script("sleep 12 | cat\n")
        self.assertEqual(result.status_code, 504)
        self.assertLess(seconds, 3)

    def test_worker_is_freed_when_the_output_stays_open(self):
        # A detached process survives the kill and keeps the output pipes open: for the worker the same
        # as a process that ignores SIGKILL because its storage hangs.
        with mock.patch.object(guard, "KILL_GRACE_SECONDS", 1):
            result, seconds = self.run_script(
                "setsid bash -c 'echo $$ > left.pid; exec sleep 12' &\nsleep 12\n")
        self.kill_pid_in("left.pid")
        self.assertEqual(result.status_code, 504)
        self.assertLess(seconds, 5)
        self.assertIn("still running", self.log.call_args[0][-1])


if __name__ == "__main__":
    unittest.main()

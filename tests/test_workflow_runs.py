"""Tests for runs on an existing workflow (drona_target_wf): views/workflow_runs.py, the
PTY wrapper in views/socket_handler.py, and the self-cleanup guard in
runtime_support/drona_runtime_utils/workflow.py.

Run from the repository root:  python3 -m unittest tests.test_workflow_runs
"""
import importlib.util
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import types
import unittest
from datetime import datetime
from unittest import mock

from tests.test_history_manager import history_manager, _NoFiles

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


workflow_runs = _load("workflow_runs", os.path.join(_ROOT, "views", "workflow_runs.py"))


def _load_socket_handler():
    """views/socket_handler.py with stand-ins for Flask and views.utils (not installed here)."""
    flask = types.ModuleType("flask")
    flask.request = flask.current_app = None
    flask.jsonify = lambda *a, **k: (a, k)
    flask.Blueprint = object
    views = types.ModuleType("views")
    views.__path__ = []
    utils = types.ModuleType("views.utils")
    utils.get_drona_dir = lambda: {"ok": False}
    utils.get_runtime_dir = lambda: ""
    guard = _load("guard_under_test", os.path.join(_ROOT, "views", "guard.py"))
    stubs = {"flask": flask, "views": views, "views.utils": utils, "views.guard": guard}
    saved = {k: sys.modules.get(k) for k in stubs}
    sys.modules.update(stubs)
    try:
        return _load("socket_handler_under_test", os.path.join(_ROOT, "views", "socket_handler.py"))
    finally:
        for k, v in saved.items():
            if v is None:
                sys.modules.pop(k, None)
            else:
                sys.modules[k] = v


socket_handler = _load_socket_handler()


class TargetIdTest(unittest.TestCase):
    def test_values(self):
        self.assertEqual(workflow_runs.target_id({"drona_target_wf": " 61603899338 "}), "61603899338")
        for value in ("", None, "$drona_target_wf", "abc", "12 34", "../1"):
            self.assertEqual(workflow_runs.target_id({"drona_target_wf": value}), "", value)
        self.assertEqual(workflow_runs.target_id({}), "")


class ResolveTargetTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.manager = history_manager.JobHistoryManager()
        self.manager.db_path = os.path.join(self.tmp, "job_history.db")
        self.manager._ensure_database()
        self.wfdir = os.path.join(self.tmp, "runs", "test")
        os.makedirs(self.wfdir)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def _save(self, job_id, location):
        params = {"name": "test", "location": location, "runtime": "Generic", "env_dir": ""}
        self.assertTrue(self.manager.save_job(
            params, _NoFiles(), {"bash_script": "", "driver_script": ""}, job_id=job_id))

    def test_found(self):
        self._save("111", self.wfdir + "/")
        target = workflow_runs.resolve_target(self.manager, "111")
        self.assertEqual(target, {"id": "111", "name": "test", "location": self.wfdir})

    def test_missing_record(self):
        with self.assertRaises(workflow_runs.TargetError) as cm:
            workflow_runs.resolve_target(self.manager, "222")
        self.assertEqual(cm.exception.status, 404)

    def test_directory_gone(self):
        self._save("111", os.path.join(self.tmp, "gone"))
        with self.assertRaises(workflow_runs.TargetError) as cm:
            workflow_runs.resolve_target(self.manager, "111")
        self.assertEqual(cm.exception.status, 409)


class RunDirTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_new_folder_each_time(self):
        now = datetime(2026, 11, 7, 20, 15, 0)
        first = workflow_runs.new_run_dir(self.tmp, now)
        second = workflow_runs.new_run_dir(self.tmp, now)
        self.assertEqual(first, os.path.join(self.tmp, ".drona", "runs", "20261107-201500"))
        self.assertEqual(second, first + "-2")
        self.assertTrue(os.path.isdir(second))
        self.assertEqual(workflow_runs.run_id_for("111", second), "111-20261107-201500-2")


class WrapperTest(unittest.TestCase):
    """Runs the generated wrapper's command function in-process (not as __main__, so no
    background cleanup process is forked)."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.jobs = os.path.join(self.tmp, "jobs")
        self.wfdir = os.path.join(self.tmp, "wf")
        os.makedirs(self.jobs)
        os.makedirs(self.wfdir)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def _run(self, cmd, **kw):
        content = socket_handler.create_pty_wrapper_script(
            self.jobs, cmd, "111", self.wfdir, "/rt", "/envs/E", "E", **kw)
        path = os.path.join(self.jobs, "w.py")
        ns = {"__name__": "wrapper_under_test", "__file__": path}
        exec(compile(content, path, "exec"), ns)
        return ns["run_command_with_pty"](), ns["JOB_ID"]

    def _output(self, console_id):
        with open(os.path.join(self.jobs, console_id + ".out")) as f:
            return f.read()

    def test_run_on_existing_workflow(self):
        run_dir = workflow_runs.new_run_dir(self.wfdir)
        run_id = workflow_runs.run_id_for("111", run_dir)
        code, console = self._run(
            'echo "cwd=$PWD id=$DRONA_WF_ID dir=$DRONA_WF_DIR name=$DRONA_WF_NAME run=$DRONA_RUN_DIR"',
            console_id=run_id, wf_name="test", run_dir=run_dir)
        self.assertEqual(code, 0)
        self.assertEqual(console, run_id)
        out = self._output(run_id)
        self.assertIn(f"cwd={self.wfdir} id=111 dir={self.wfdir} name=test run={run_dir}", out)
        with open(os.path.join(self.wfdir, ".drona", "runs", "actions.log")) as f:
            fields = f.read().rstrip("\n").split("\t")
        self.assertEqual(fields[2:], [run_id, "exit=0", "E"])

    def test_new_workflow_unchanged(self):
        code, console = self._run('echo "cwd=$PWD id=$DRONA_WF_ID run=${DRONA_RUN_DIR:-none}"; exit 3')
        self.assertEqual((code, console), (3, "111"))
        self.assertIn(f"cwd={self.wfdir} id=111 run=none", self._output("111"))
        self.assertFalse(os.path.exists(os.path.join(self.wfdir, ".drona")))

    def _run_guarded(self, cmd, log="usage"):
        log = os.path.join(self.tmp, log)
        with mock.patch.object(socket_handler, "DRIVER_USAGE_LOG", log):
            code, _ = self._run(cmd, guard=socket_handler.driver_guard(environment="E's"))
        if not os.path.exists(log):
            return code, None
        with open(log) as f:
            return code, [json.loads(line) for line in f]

    @unittest.skipUnless(sys.platform.startswith("linux"), "the guard needs Linux")
    def test_guard_only_reports(self):
        code, usage = self._run_guarded('echo "cwd=$PWD id=$DRONA_WF_ID"; test -t 1 && echo terminal; exit 3')
        self.assertEqual(code, 3)
        self.assertIn(f"cwd={self.wfdir} id=111", self._output("111"))
        self.assertIn("terminal", self._output("111"))
        self.assertEqual([(u["kind"], u["environment"], u["exit_code"]) for u in usage], [("end", "E's", 3)])

    def _stop(self, cmd, guard):
        """Start the wrapper as a program, stop it, and return its status and the sleeps that still run."""
        sleeps = ["20.%06d" % random.randrange(10 ** 6) for _ in range(2)]
        path = os.path.join(self.jobs, "111_wrapper.py")
        with mock.patch.object(socket_handler, "DRIVER_USAGE_LOG", os.path.join(self.tmp, "usage")), \
                open(path, "w") as f:
            f.write(socket_handler.create_pty_wrapper_script(
                self.jobs, cmd.format(*sleeps), "111", self.wfdir, "/rt", "/envs/E", "E", guard=guard))
        find = lambda sleep: subprocess.run(["pgrep", "-f", f"^sleep {sleep}$"], stdout=subprocess.PIPE).stdout
        wrapper = subprocess.Popen([sys.executable, path])
        try:
            for _ in range(100):
                if all(map(find, sleeps)):
                    break
                time.sleep(0.05)
            else:
                self.fail("the driver did not start")
            replies = mock.Mock(side_effect=lambda body: body)
            with mock.patch.object(socket_handler, "get_jobs_dir", return_value=self.jobs), \
                    mock.patch.object(socket_handler, "jsonify", replies):
                self.assertEqual(socket_handler.kill_job_route("111"), {"message": "Job termination requested"})
                wrapper.wait(timeout=10)
                self.assertEqual(socket_handler.kill_job_route("111")[1], 404)
            with open(os.path.join(self.jobs, "111.json")) as f:
                return json.load(f)["status"], [bool(find(s)) for s in sleeps]
        finally:
            wrapper.kill()
            for sleep in sleeps:
                subprocess.run(["pkill", "-9", "-f", f"^sleep {sleep}$"])

    def test_stop_ends_the_driver(self):
        self.assertEqual(self._stop("sleep {} & sleep {}", None), ("killed", [False, False]))

    @unittest.skipUnless(sys.platform.startswith("linux"), "the guard needs Linux")
    def test_stop_with_the_guard_also_ends_detached_processes(self):
        for trap in ("", "trap '' TERM; "):
            with self.subTest(trap=trap):
                self.assertEqual(self._stop(trap + "setsid sleep {} & sleep {}", socket_handler.driver_guard()),
                                 ("killed", [False, False]))

    def test_runs_without_the_guard_when_the_log_cannot_be_written(self):
        code, usage = self._run_guarded("echo hello; exit 4", log="missing/usage")
        self.assertEqual((code, usage), (4, None))
        self.assertIn("hello", self._output("111"))

    def test_no_log_when_run_removed_the_workflow(self):
        run_dir = workflow_runs.new_run_dir(self.wfdir)
        code, _ = self._run(f"cd / && rm -rf {self.wfdir}", console_id="111-x", run_dir=run_dir)
        self.assertEqual(code, 0)
        self.assertFalse(os.path.exists(self.wfdir))


def tempfile_dir():
    """A directory deep enough for the delete guard (at least 4 path parts)."""
    import tempfile
    base = tempfile.mkdtemp()
    deep = os.path.join(base, "a", "b", "run-1")
    os.makedirs(deep)
    class _Ctx:
        def __enter__(self): return deep
        def __exit__(self, *exc):
            import shutil
            shutil.rmtree(base, ignore_errors=True)
    return _Ctx()


class CleanupGuardTest(unittest.TestCase):
    """retrieve_workflow_actions must not delete $DRONA_WF_ID in a run on an existing
    workflow, where it is the real workflow."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, os.path.join(_ROOT, "packages"))
        cls.workflow = _load("drona_workflow_under_test", os.path.join(
            _ROOT, "runtime_support", "drona_runtime_utils", "workflow.py"))

    def _run(self, script, extra_env):
        # The database call is replaced by a marker so the test never touches a database.
        script = re.sub(r"^python3 ", "echo DELETE-CALLED python3 ", script, flags=re.M)
        env = {"PATH": "/usr/bin:/bin", "DRONA_WF_ID": "111"}
        env.update(extra_env)
        return subprocess.run(["bash", "-c", script], env=env, stdout=subprocess.PIPE,
                              universal_newlines=True).stdout

    def test_cleanup_only_without_run_dir(self):
        script = self.workflow.retrieve_workflow_actions("manage", "", "", "111")
        self.assertIn("DELETE-CALLED", self._run(script, {}))
        self.assertNotIn("DELETE-CALLED", self._run(script, {"DRONA_RUN_DIR": "/x"}))

    def test_left_out_of_preview_for_existing_workflow(self):
        import drona_utils
        drona_utils.drona_set_run_target("111")
        try:
            self.assertEqual(self.workflow.retrieve_workflow_actions("manage", "", "", "111"), "")
            script = self.workflow.retrieve_workflow_actions("manage", "1", "", "111")
        finally:
            drona_utils.drona_set_run_target(None)
        self.assertNotIn("Cleaning up", script)
        self.assertNotIn("DRONA_RUN_DIR", script)
        self.assertEqual(self._run(script, {"DRONA_RUN_DIR": "/x"}).count("DELETE-CALLED python3"), 1)
        # the old path still gets it once the target is cleared
        self.assertIn("Cleaning up", self.workflow.retrieve_workflow_actions("manage", "", "", "111"))

    def _messages(self, *args):
        """The preview messages retrieve_workflow_actions adds, in a scratch preview dir."""
        import drona_utils, json, tempfile
        with tempfile.TemporaryDirectory() as d:
            drona_utils.drona_set_preview_dir(d)
            try:
                self.workflow.retrieve_workflow_actions(*args)
            finally:
                drona_utils.drona_set_preview_dir(None)
            path = os.path.join(d, "messages")
            return json.load(open(path))["messages"] if os.path.exists(path) else []

    def test_preview_warns_before_removing(self):
        msgs = self._messages("manage", "1", "", "111")
        self.assertEqual([m["type"] for m in msgs], ["warning"])
        self.assertIn("Workflow 111 will be removed from history", msgs[0]["text"])
        self.assertIn("kept", msgs[0]["text"])
        with tempfile_dir() as wfdir:
            msgs = self._messages("manage", "1", "1", "111", wfdir)
        self.assertEqual([m["type"] for m in msgs], ["warning"])
        self.assertIn("permanently deleted", msgs[0]["text"])
        # nothing ticked: no warning
        self.assertEqual(self._messages("manage", "", "", "111"), [])

    def test_remove_from_history_still_runs(self):
        script = self.workflow.retrieve_workflow_actions("manage", "1", "", "111")
        out = self._run(script, {"DRONA_RUN_DIR": "/x"})
        self.assertEqual(out.count("DELETE-CALLED python3"), 1)
        self.assertIn("--delete -i 111", out)


if __name__ == "__main__":
    unittest.main()

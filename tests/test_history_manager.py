"""Tests for views/history_manager.py (workflow records).

Run from the repository root:  python3 -m unittest tests.test_history_manager
"""
import importlib.util
import os
import shutil
import sqlite3
import sys
import tempfile
import types
import unittest

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load_history_manager():
    """Load views/history_manager.py without the views package: views/utils.py imports
    Flask, so a stub stands in for it (only get_drona_dir is used)."""
    pkg = types.ModuleType("hm_pkg")
    pkg.__path__ = []
    utils = types.ModuleType("hm_pkg.utils")
    utils.get_drona_dir = lambda: {"ok": False}
    sys.modules["hm_pkg"] = pkg
    sys.modules["hm_pkg.utils"] = utils
    spec = importlib.util.spec_from_file_location(
        "hm_pkg.history_manager", os.path.join(_ROOT, "views", "history_manager.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


history_manager = _load_history_manager()


class _NoFiles:
    """Stands in for Flask's request.files (a MultiDict) with no uploads."""
    def getlist(self, key):
        return []


class JobExistsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.manager = history_manager.JobHistoryManager()  # no drona dir → no db yet
        self.manager.db_path = os.path.join(self.tmp, "job_history.db")
        self.manager._ensure_database()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def _save(self, job_id):
        params = {"name": "t", "location": self.tmp, "runtime": "Generic", "env_dir": ""}
        return self.manager.save_job(params, _NoFiles(), {"bash_script": "", "driver_script": ""}, job_id=job_id)

    def test_unknown_id(self):
        self.assertFalse(self.manager.job_exists("12345"))

    def test_saved_id(self):
        self.assertTrue(self._save("12345"))
        self.assertTrue(self.manager.job_exists("12345"))
        self.assertTrue(self.manager.job_exists(12345))

    def test_second_save_with_same_id_fails(self):
        # The reason submit_job_route checks job_exists before writing any file.
        self.assertTrue(self._save("12345"))
        self.assertFalse(self._save("12345"))

    def test_empty_id_and_no_database(self):
        self.assertFalse(self.manager.job_exists(""))
        self.manager.db_path = None
        self.assertFalse(self.manager.job_exists("12345"))

    def test_unreadable_database(self):
        with open(self.manager.db_path, "w") as f:
            f.write("not a database")
        self.assertFalse(self.manager.job_exists("12345"))


class RerunFormDataTest(unittest.TestCase):
    """A rerun submits files, not the form; its record keeps the form values of the original run."""
    setUp, tearDown = JobExistsTest.setUp, JobExistsTest.tearDown

    def _save(self, job_id, **params):
        params = {"location": self.tmp, "runtime": "Generic", "env_dir": "", **params}
        self.assertTrue(self.manager.save_job(params, _NoFiles(), {}, job_id=job_id))
        return self.manager.get_job(job_id)["form_data"]

    def test_rerun_and_rerun_of_a_rerun(self):
        self._save("1", name="first", model="m", gpu="pvc", gpu_label="Intel PVC", driver="old")
        for job_id, original in (("2", "1"), ("3", "2")):
            form = self._save(job_id, name="again", driver="new", original_job_id=original)
            self.assertEqual(form["model"], "m")
            self.assertEqual(form["gpu"], {"value": "pvc", "label": "Intel PVC"})
            self.assertEqual((form["name"], form["driver"]), ("again", "new"))
        self.assertEqual(self.manager.get_job("1")["form_data"]["name"], "first")

    def test_original_is_gone(self):
        self.assertEqual(self._save("2", name="again", original_job_id="1")["name"], "again")

    def test_additional_files_keep_their_preview_info(self):
        form = self._save("1", additional_files='{"a.job": "A", ".drona/h": "H", "old": "O"}',
                          additional_files_preview='{"a.job": {"preview_name": "Job", "preview_order": 1},'
                                                   ' ".drona/h": {"preview_name": "h", "preview_order": -1}}')
        self.assertEqual(self.manager.get_job("1")["additional_files"], {
            "a.job": {"content": "A", "preview_name": "Job", "preview_order": 1},
            ".drona/h": {"content": "H", "preview_name": "h", "preview_order": -1},
            "old": "O"})
        self.assertNotIn("additional_files_preview", form)


if __name__ == "__main__":
    unittest.main()

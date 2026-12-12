"""Tests for create_directory in views/file_utils.py (the picker's New folder button).

Run from the repository root:  python3 -m unittest tests.test_create_directory
"""
import importlib.util
import os
import shutil
import sys
import tempfile
import types
import unittest
from unittest import mock

_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _load_file_utils():
    """Load views/file_utils.py without Flask or the views package."""
    flask = types.ModuleType("flask")
    flask.request = flask.jsonify = flask.send_file = flask.current_app = None
    pkg = types.ModuleType("fu_pkg")
    pkg.__path__ = []
    errors = types.ModuleType("fu_pkg.error_handler")
    errors.handle_api_error = lambda f: f
    errors.APIError = Exception
    stubs = {"flask": flask, "fu_pkg": pkg, "fu_pkg.error_handler": errors}
    with mock.patch.dict(sys.modules, stubs):
        spec = importlib.util.spec_from_file_location(
            "fu_pkg.file_utils", os.path.join(_ROOT, "views", "file_utils.py"))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    return module


file_utils = _load_file_utils()


class CreateDirectoryTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_creates_and_trims(self):
        body, status = file_utils.create_directory(self.tmp, " my runs ")
        self.assertEqual((body, status), ({"path": os.path.join(self.tmp, "my runs")}, 201))
        self.assertTrue(os.path.isdir(body["path"]))

    def test_rejects_bad_names(self):
        for name in [None, 3, "", "  ", ".", "..", "a/b", "../x", "/abs", "a\0b"]:
            with self.subTest(name=name):
                body, status = file_utils.create_directory(self.tmp, name)
                self.assertEqual(status, 400)
                self.assertIn("error", body)
        self.assertEqual(os.listdir(self.tmp), [])

    def test_rejects_bad_parents(self):
        for parent in [None, "", "relative", "/a\0b"]:
            with self.subTest(parent=parent):
                self.assertEqual(file_utils.create_directory(parent, "x")[1], 400)
        missing = os.path.join(self.tmp, "missing")
        self.assertEqual(file_utils.create_directory(missing, "x")[1], 404)
        self.assertFalse(os.path.exists(missing))

    def test_existing_name(self):
        os.mkdir(os.path.join(self.tmp, "x"))
        self.assertEqual(file_utils.create_directory(self.tmp, "x")[1], 409)

    def test_os_errors(self):
        with mock.patch.object(file_utils.os, "mkdir", side_effect=PermissionError()):
            self.assertEqual(file_utils.create_directory(self.tmp, "x")[1], 403)
        with mock.patch.object(file_utils.os, "mkdir", side_effect=OSError(122, "Disk quota exceeded")):
            body, status = file_utils.create_directory(self.tmp, "x")
        self.assertEqual(status, 500)
        self.assertIn("Disk quota exceeded", body["error"])


if __name__ == "__main__":
    unittest.main()

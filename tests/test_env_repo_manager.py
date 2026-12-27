"""Importing environments with git: views/env_repo_manager.py."""
import os
import subprocess
import tempfile
import time
import unittest
from unittest import mock

from flask import Flask

from views import env_repo_manager
from views.env_repo_manager import EnvironmentRepoManager
from views.error_handler import APIError


class EnvRepoManagerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.envs = os.path.join(self.dir, "envs")
        self.app = Flask(__name__)
        patcher = mock.patch.object(env_repo_manager, "get_envs_dir", return_value={"ok": True, "path": self.envs})
        patcher.start()
        self.addCleanup(patcher.stop)

    def manager(self, repo, **config):
        self.app.config.update(config)
        with self.app.app_context():
            return EnvironmentRepoManager(repo, os.path.join(self.dir, "clone"))

    def make_repo(self):
        repo = os.path.join(self.dir, "repo")
        os.makedirs(os.path.join(repo, "Demo"))
        for name, text in (("metadata.json", '{"Demo": {"version": "1.2.3"}}'), ("Demo/map.json", "{}")):
            with open(os.path.join(repo, name), "w") as f:
                f.write(text)
        git = ["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.org"]
        for command in (["init", "-q"], ["checkout", "-q", "-b", "drona-v2"], ["add", "."], ["commit", "-qm", "x"]):
            subprocess.run(git + command, check=True)
        return repo

    def test_list_and_import(self):
        manager = self.manager("file://" + self.make_repo())
        for _ in range(2):  # clone, then pull
            self.assertEqual([(e["env"], e["version"]) for e in manager.get_environments_info()], [("Demo", "1.2.3")])
        manager.copy_environment_to_user("Demo", self.envs)
        self.assertEqual(os.listdir(os.path.join(self.envs, "Demo")), ["map.json"])
        with self.assertRaises(FileNotFoundError):
            manager.copy_environment_to_user("Missing", self.envs)

    def test_failing_clone(self):
        with self.assertRaisesRegex(RuntimeError, "Git operation failed: .*"):
            self.manager("file://" + self.dir + "/nothing").copy_environment_to_user("Demo", self.envs)

    def test_hanging_git_is_stopped(self):
        git = os.path.join(self.dir, "git")
        with open(git, "w") as f:
            f.write("#!/bin/bash\nsleep 20 | cat\n")
        os.chmod(git, 0o755)
        start = time.monotonic()
        with mock.patch.dict(env_repo_manager.GIT_LIMITS, run_time=1), self.assertRaises(APIError) as caught:
            self.manager("x", git_path=git).get_environments_info()
        self.assertEqual(caught.exception.status_code, 504)
        self.assertLess(time.monotonic() - start, 4)


if __name__ == "__main__":
    unittest.main()

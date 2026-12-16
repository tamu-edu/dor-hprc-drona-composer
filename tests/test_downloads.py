"""views/downloads.py: path checks and enrichment for builtin:downloads."""
import json
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from views import downloads as d  # noqa: E402

BASE = "/app/jobs/composer/download"


class DownloadsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.run = os.path.join(self.tmp.name, "run")
        os.makedirs(os.path.join(self.run, "output"))
        with open(os.path.join(self.run, "results.csv"), "w") as f:
            f.write("a,b\n")
        self.outside = os.path.join(self.tmp.name, "secret.txt")
        with open(self.outside, "w") as f:
            f.write("no")

    def tearDown(self):
        self.tmp.cleanup()

    def enrich(self, data, file_app_url="/files/fs"):
        data = dict(data, _workflow="42")
        return d.enrich_downloads(data, self.run, BASE, file_app_url)

    def test_resolve_in_dir(self):
        real_run = os.path.realpath(self.run)
        self.assertEqual(d.resolve_in_dir(self.run, "results.csv"), os.path.join(real_run, "results.csv"))
        self.assertEqual(d.resolve_in_dir(self.run, os.path.join(self.run, "results.csv")),
                         os.path.join(real_run, "results.csv"))
        self.assertIsNone(d.resolve_in_dir(self.run, "../secret.txt"))
        self.assertIsNone(d.resolve_in_dir(self.run, self.outside))
        os.symlink(self.outside, os.path.join(self.run, "link.txt"))
        self.assertIsNone(d.resolve_in_dir(self.run, "link.txt"))

    def test_available_file_gets_size_date_url(self):
        out = self.enrich({"files": [{"path": "results.csv", "note": "the table"}]})
        f = out["files"][0]
        self.assertTrue(f["available"])
        self.assertEqual(f["label"], "results.csv")
        self.assertEqual(f["size_h"], "4 B")
        self.assertRegex(f["mtime_h"], r"^\d{4}-\d\d-\d\d \d\d:\d\d$")
        self.assertEqual(f["url"], BASE + "?workflow=42&path=results.csv")
        self.assertNotIn("_workflow", out)

    def test_missing_and_not_ready_are_greyed(self):
        out = self.enrich({"files": [{"path": "results.zip"}, {"path": "results.csv", "ready": False}]})
        self.assertEqual([f["available"] for f in out["files"]], [False, False])
        self.assertTrue(all("url" not in f for f in out["files"]))

    def test_outside_dir_and_directories(self):
        out = self.enrich({"files": [{"path": "../secret.txt"}, {"path": self.outside}, {"path": "output"}]})
        self.assertEqual(len(out["files"]), 1)  # outside dropped; a directory is shown but not downloadable
        self.assertFalse(out["files"][0]["available"])

    def test_retriever_url_is_ignored(self):
        out = self.enrich({"files": [{"path": "results.zip", "url": "javascript:alert(1)"}]})
        self.assertNotIn("url", out["files"][0])

    def test_folder_link(self):
        out = self.enrich({"files": [], "folder": {"path": "output", "note": "all files"}})
        self.assertEqual(out["folder"]["url"], "/files/fs" + os.path.join(os.path.realpath(self.run), "output"))
        self.assertEqual(out["folder"]["label"], "output")
        self.assertNotIn("folder", self.enrich({"folder": {"path": "output"}}, file_app_url=""))
        self.assertNotIn("folder", self.enrich({"folder": {"path": "missing"}}))
        self.assertNotIn("folder", self.enrich({"folder": {"path": ".."}}))

    def test_enrich_retriever_output_without_workflow(self):
        out = json.loads(d.enrich_retriever_output('{"files":[{"path":"x"}],"folder":{"path":"o"}}', "", BASE, "/f"))
        self.assertEqual(out["files"], [])
        self.assertNotIn("folder", out)
        self.assertEqual(d.enrich_retriever_output("not json", "1", BASE, ""), "not json")

    def test_human_size(self):
        self.assertEqual(d.human_size(999), "999 B")
        self.assertEqual(d.human_size(1500), "1.5 KB")
        self.assertEqual(d.human_size(2500000000), "2.5 GB")


if __name__ == "__main__":
    unittest.main()

"""A log that cannot be written must not break the request that is being logged."""
import contextlib
import io
import os
import tempfile
import unittest

from views.logger import Logger


class LoggerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name

    def test_creates_the_folder(self):
        path = os.path.join(self.dir, "logs", "drona_log")
        Logger(path).log("entry")
        with open(path) as f:
            self.assertEqual(f.read(), "entry\n")

    def test_folder_that_cannot_be_created(self):
        blocker = os.path.join(self.dir, "file")
        open(blocker, "w").close()
        route = Logger(os.path.join(blocker, "logs", "drona_log")).log_route()(lambda: "response")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(route(), "response")
        self.assertIn("Error writing to log file", out.getvalue())


if __name__ == "__main__":
    unittest.main()

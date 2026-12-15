"""find_template: lookup of staticText templates ("format": "json")."""
import os
import tempfile
import unittest

from runtime_support import drona_runtime_paths as paths


class FindTemplateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = self.tmp.name
        os.makedirs(os.path.join(self.env, "templates"))
        with open(os.path.join(self.env, "templates", "card.html"), "w") as f:
            f.write("<b>{{x}}</b>")
        with open(os.path.join(self.env, "secret.txt"), "w") as f:
            f.write("no")

    def tearDown(self):
        self.tmp.cleanup()

    def test_env_template_first(self):
        self.assertEqual(paths.find_template("templates/card.html", self.env),
                         os.path.realpath(os.path.join(self.env, "templates", "card.html")))

    def test_runtime_template(self):
        found = paths.find_template("slurm-jobs-json-template.html", self.env)
        self.assertTrue(found and found.endswith("schedulers/slurm/templates/slurm-jobs-json-template.html"))

    def test_only_html_templates(self):
        self.assertIsNone(paths.find_template("secret.txt", self.env))
        with open(os.path.join(self.env, "card.mustache"), "w") as f:
            f.write("{{x}}")
        self.assertIsNone(paths.find_template("card.mustache", self.env))

    def test_no_traversal_or_absolute(self):
        self.assertIsNone(paths.find_template("../" + os.path.basename(self.env) + "/templates/card.html",
                                              os.path.join(self.env, "templates")))
        self.assertIsNone(paths.find_template(os.path.join(self.env, "templates", "card.html"), self.env))
        self.assertIsNone(paths.find_template("../../../etc/passwd.html", self.env))

    def test_symlink_out_of_dir_refused(self):
        outside = tempfile.NamedTemporaryFile(suffix=".html", delete=False)
        outside.close()
        try:
            os.symlink(outside.name, os.path.join(self.env, "link.html"))
            self.assertIsNone(paths.find_template("link.html", self.env))
        finally:
            os.unlink(outside.name)

    def test_builtin_names(self):
        found = paths.find_template("builtin:downloads", self.env)
        self.assertTrue(found and found.endswith("templates/builtin/downloads.html"))
        self.assertIsNone(paths.find_template("builtin:../x", self.env))
        self.assertIsNone(paths.find_template("builtin:does-not-exist", self.env))


if __name__ == "__main__":
    unittest.main()

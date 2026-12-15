"""views/services.py: checks for builtin:service-frame."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from views import services as s  # noqa: E402

URL = "/rnode/{node}/{port}/"
NODES = {"123": ["c101", "c102"]}


def nodes(job):
    return NODES.get(job, [])


def ready(**over):
    data = {"state": "ready", "title": "TensorBoard", "job_id": "123", "node": "c101", "port": 6006}
    data.update(over)
    return data


class ServiceFrameTest(unittest.TestCase):
    def test_ready_gets_url_built_by_the_server(self):
        out = s.enrich_service(ready(), ["123"], nodes, URL)
        self.assertEqual(out["url"], "/rnode/c101/6006/")
        self.assertTrue(out["frame"] and out["is_ready"])
        self.assertEqual(out["height"], 600)

    def test_retriever_url_is_never_used(self):
        out = s.enrich_service(ready(url="javascript:alert(1)"), ["123"], nodes, URL)
        self.assertEqual(out["url"], "/rnode/c101/6006/")

    def test_job_of_another_workflow_or_node_is_refused(self):
        for data, ids in ((ready(job_id="999"), ["123"]), (ready(node="c999"), ["123"]),
                          (ready(node="c101/../x"), ["123"]), (ready(port="99999"), ["123"]),
                          (ready(port="80; x"), ["123"]), (ready(), [])):
            out = s.enrich_service(data, ids, nodes, URL)
            self.assertEqual(out["state"], "unavailable", data)
            self.assertNotIn("url", out)

    def test_no_service_url_configured(self):
        self.assertEqual(s.enrich_service(ready(), ["123"], nodes, "")["state"], "unavailable")

    def test_array_task_and_link_only(self):
        out = s.enrich_service(ready(job_id="123_4", height=0), ["123"], lambda j: ["c101"], URL)
        self.assertEqual(out["url"], "/rnode/c101/6006/")
        self.assertNotIn("frame", out)

    def test_other_states_and_bad_input(self):
        self.assertTrue(s.enrich_service({"state": "starting"}, [], nodes, URL)["is_starting"])
        self.assertEqual(s.enrich_service({"state": "<b>"}, [], nodes, URL)["state"], "unavailable")
        self.assertEqual(s.enrich_service("nonsense", [], nodes, URL)["state"], "unavailable")
        self.assertEqual(s.enrich_service(ready(height="9999"), ["123"], nodes, URL)["height"], 2000)


if __name__ == "__main__":
    unittest.main()

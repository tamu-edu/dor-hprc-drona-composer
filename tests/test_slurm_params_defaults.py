"""retrieve_slurm_params: a note with the memory and run time the job gets when the form left them empty.

Run from the repository root:  python3 -m unittest tests.test_slurm_params_defaults
"""
import importlib.util
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "runtime_support"))
sys.path.insert(0, os.path.join(ROOT, "packages"))

_spec = importlib.util.spec_from_file_location(
    "drona_slurm_params_test", os.path.join(ROOT, "runtime_support", "schedulers", "slurm", "params.py"))
params = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(params)


class DefaultsNoteTest(unittest.TestCase):
    def run_params(self, cluster, mem="", walltime="", cpus="8"):
        mappings, messages = {}, []
        with mock.patch.object(params, "drona_add_mapping", side_effect=lambda k, v: mappings.__setitem__(k, v)), \
             mock.patch.object(params, "drona_add_message", side_effect=lambda t, kind: messages.append((kind, t))), \
             mock.patch.object(params, "_retrieve_cluster_info", return_value=(cluster, params._load_cluster(cluster))):
            params.retrieve_slurm_params("", "1", cpus, mem, "none", "", walltime, "", "")
        return mappings, [t for kind, t in messages if kind == "note" and "not set" in t]

    def test_aces_memory_from_cores_and_default_run_time(self):
        mappings, notes = self.run_params("aces")
        self.assertEqual(mappings["MEM"], "40G")          # 480 GB / 96 cores x 8 cores
        self.assertIn("Memory not set: the job gets 40G per node", notes[0])
        self.assertEqual(notes[1], "Run time not set: the job may run 02:00 (hours:minutes), the default.")

    def test_no_note_for_values_the_user_set(self):
        _, notes = self.run_params("aces", mem="16G", walltime="01:30")
        self.assertEqual(notes, [])

    def test_fallback_profile_says_the_whole_node(self):
        mappings, notes = self.run_params("default")
        self.assertEqual(mappings["MEM"], "0G")
        self.assertIn("all the memory of each node", notes[0])


if __name__ == "__main__":
    unittest.main()

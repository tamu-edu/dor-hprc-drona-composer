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

    def test_fallback_profile_memory_per_core_not_whole_node(self):
        mappings, notes = self.run_params("default")
        self.assertEqual(mappings["MEM"], "16G")          # 8 cores x 2 GB, not --mem=0 (whole node)
        self.assertIn("Memory not set: the job gets 16G per node", notes[0])

    def test_fallback_profile_total_memory_split_over_nodes(self):
        mappings, messages = {}, []
        with mock.patch.object(params, "drona_add_mapping", side_effect=lambda k, v: mappings.__setitem__(k, v)), \
             mock.patch.object(params, "drona_add_message", side_effect=lambda t, kind: messages.append((kind, t))), \
             mock.patch.object(params, "_retrieve_cluster_info", return_value=("default", params._load_cluster("default"))):
            params.retrieve_slurm_params("2", "4", "1", "100G", "none", "", "", "", "")
        self.assertEqual(mappings["MEM"], "50G")          # --mem is per node: 100 GB total over 2 nodes


class FallbackGpuTypesTest(unittest.TestCase):
    """clusters/default.py takes --partition and --constraint from <site_dir>/<cluster>/slurm_gpu_types.json."""
    TYPES = [{"value": "h100", "vendor": "nvidia", "partitions": ["gpu", "gpu_debug"]},
             {"value": "a30", "vendor": "nvidia", "partitions": ["gpu"]},
             {"value": "pvc", "vendor": "intel", "partitions": ["pvc"], "constraints": {"4": "xelink4"}}]

    def partition_line(self, gpu, numgpu="1", types=TYPES):
        import json, tempfile
        mappings = {}
        with tempfile.TemporaryDirectory() as site:
            if types is not None:
                os.makedirs(os.path.join(site, "testcluster"))
                with open(os.path.join(site, "testcluster", "slurm_gpu_types.json"), "w") as f:
                    json.dump(types, f)
            with mock.patch.dict(os.environ, {"DRONA_SITE_DIR": site, "DRONA_CLUSTER": "TestCluster"}), \
                 mock.patch.object(params, "drona_add_mapping", side_effect=lambda k, v: mappings.__setitem__(k, v)), \
                 mock.patch.object(params, "drona_add_message"), \
                 mock.patch.object(params, "_retrieve_cluster_info", return_value=("default", params._load_cluster("default"))):
                params.retrieve_slurm_params("", "1", "1", "", gpu, numgpu, "", "", "")
                gpu_types = params.drona_slurm_gpu_types()
        return mappings["PARTITION"], gpu_types

    def test_typed_gpu_gets_its_partition(self):
        line, gpu_types = self.partition_line("a30", "2")
        self.assertEqual(line, "#SBATCH --partition=gpu --gres=gpu:a30:2")
        self.assertEqual([t["value"] for t in gpu_types], ["h100", "a30", "pvc"])

    def test_constraint_for_gpu_count(self):
        self.assertEqual(self.partition_line("pvc", "4")[0], "#SBATCH --partition=pvc --gres=gpu:pvc:4 --constraint=xelink4")
        self.assertEqual(self.partition_line("pvc", "1")[0], "#SBATCH --partition=pvc --gres=gpu:pvc:1")

    def test_any_gpu_uses_partition_shared_by_nvidia_types(self):
        self.assertEqual(self.partition_line("any")[0], "#SBATCH --partition=gpu --gres=gpu:1")

    def test_no_site_file_only_gres(self):
        line, gpu_types = self.partition_line("h100", types=None)
        self.assertEqual(line, "#SBATCH --gres=gpu:h100:1")
        self.assertEqual(gpu_types, [])

    def test_no_gpu_no_line(self):
        self.assertEqual(self.partition_line("none")[0], "")


if __name__ == "__main__":
    unittest.main()

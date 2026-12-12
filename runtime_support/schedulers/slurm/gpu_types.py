#!/usr/bin/env python3
"""GPU types of this Slurm cluster, from the site file written when Drona is set up
(scripts/site/slurm/generate_slurm_gpu_types.py in the Drona installation):

    $DRONA_SITE_DIR/<cluster>/slurm_gpu_types.json

    [ {"value": "h100", "label": "H100 GPU", "vendor": "nvidia", "partitions": ["gpu"]},
      {"value": "pvc", "label": "PVC (Intel Max 1100)", "vendor": "intel", "partitions": ["pvc"],
       "constraints": {"2": "xelink2", "4": "xelink4"}} ]

Used by retrievers/drona_slurm_gpu_types.sh (GPU dropdowns), clusters/default.py (--partition,
--constraint) and, through drona_slurm_gpu_types() in params.py, by environments.
Only reads a file: no Slurm call.
"""
import json
import os


def site_file(cluster=None):
    """Path of the cluster's slurm_gpu_types.json, or "" when DRONA_SITE_DIR or the cluster is not set."""
    site = os.environ.get("DRONA_SITE_DIR", "").strip()
    cluster = (cluster if cluster is not None else os.environ.get("DRONA_CLUSTER", "")).strip().lower()
    if not site or not cluster:
        return ""
    return os.path.join(os.path.expanduser(site), cluster, "slurm_gpu_types.json")


def read(cluster=None):
    """The GPU types as a list of dicts (each has "value"); [] without a site file.
    Raises ValueError/OSError only for a file that exists but can't be read."""
    path = site_file(cluster)
    if not path or not os.path.isfile(path):
        return []
    with open(path) as f:
        data = json.load(f)
    if not isinstance(data, list):
        raise ValueError("{}: expected a list".format(path))
    return [t for t in data if isinstance(t, dict) and t.get("value")]


def find(value, types):
    """The entry for GPU type value (case ignored), or None."""
    value = str(value).lower()
    return next((t for t in types if str(t["value"]).lower() == value), None)


def partition(entry):
    """First partition of an entry (where jobs for this type go), or ""."""
    parts = (entry.get("partitions") or []) if entry else []
    return parts[0] if parts else ""


def any_gpu_partition(types, vendor="nvidia"):
    """Partition for an untyped GPU request ("any"): the first partition shared by all types of
    this vendor, else the first type's partition; "" if there is no such type."""
    of_vendor = [t for t in types if str(t.get("vendor", "")).lower() == vendor]
    if not of_vendor:
        return ""
    shared = [p for p in (of_vendor[0].get("partitions") or [])
              if all(p in (t.get("partitions") or []) for t in of_vendor)]
    return shared[0] if shared else partition(of_vendor[0])
